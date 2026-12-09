
/**
 * ============================================================================
 * 单文件完整版 Cloudflare Worker（Worker 后端 + Clash/FlClash 策略组与规则）
 *   - 已合并：worker.js（严格 YAML 转义 / inline 文件名 / 兜底保护）+ main(config) v3.9
 *   - Clash 订阅输出自带全部 19 个策略组、SVG 图标、提速 TUN/DNS 与分流规则
 *   - sing-box 订阅输出自动转换节点、规则集与 JustMySocks 流量展示条
 * ============================================================================
 */

const NODE_LINK_RE = /^(vmess|vless|trojan|ss|hy2|hysteria2|tuic|anytls):\/\//i;
const INFO_NODE_RE = /(官网|网址|套餐|流量|剩余|到期|过期|重置|续费|通知|公告|客服|群组|频道|异常|失联|订阅|说明|邀请|返利|维护|expire|traffic)/i;
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type'
};

function jsonCors(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...CORS_HEADERS }
  });
}

async function makeShortId(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf).slice(0, 4))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

// JustMySocks 流量接口与重置时间计算
async function fetchJmsUsage(subUrl) {
  try {
    const u = new URL(subUrl);
    if (!/(^|\.)(jmssub\.net|justmysocks\d*\.net)$/i.test(u.hostname)) return null;
    const service = u.searchParams.get('service');
    const id = u.searchParams.get('id');
    if (!service || !id) return null;

    const api = `https://justmysocks6.net/members/getbwcounter.php?service=${encodeURIComponent(service)}&id=${encodeURIComponent(id)}`;
    const r = await fetch(api, { signal: AbortSignal.timeout(3000) });
    if (!r.ok) return null;
    const d = await r.json();
    const total = Number(d.monthly_bw_limit_b || 0);
    const used = Number(d.bw_counter_b || 0);
    const resetDay = Number(d.bw_reset_day_of_month || 1);
    if (!(total > 0)) return null;

    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric'
    }).formatToParts(new Date());
    const curY = Number(parts.find(x => x.type === 'year').value);
    const curM = Number(parts.find(x => x.type === 'month').value);
    const curD = Number(parts.find(x => x.type === 'day').value);

    let ny = curY, nm = curM;
    if (curD >= resetDay) {
      nm += 1;
      if (nm > 12) { nm = 1; ny += 1; }
    }
    const maxDay = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
    const nd = Math.min(Math.max(1, resetDay), maxDay);
    const expire = Math.floor(Date.UTC(ny, nm - 1, nd, 8, 0, 0) / 1000);
    const scale = 1.073741824;

    return {
      used,
      total,
      nextMonth: nm,
      nextDay: nd,
      header: `upload=0; download=${Math.round(used * scale)}; total=${Math.round(total * scale)}; expire=${expire}`
    };
  } catch {
    return null;
  }
}

export default {
  async fetch(request, env) {
    const reqUrl = new URL(request.url);
    if (reqUrl.pathname === '/favicon.ico') {
      return new Response(null, { status: 204 });
    }

    if (request.method === 'OPTIONS' && reqUrl.pathname === '/short') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (request.method === 'POST' && reqUrl.pathname === '/short') {
      try {
        const body = JSON.parse(await request.text() || '{}');
        if (env.TOKEN && (body.token || '') !== env.TOKEN) {
          return jsonCors({ ok: false, error: 'Invalid token' }, 401);
        }
        if (!env.SUB_KV) {
          return jsonCors({ ok: false, error: 'KV not bound' }, 501);
        }
        const raw = String(body.url || '').trim();
        if (!raw) {
          return jsonCors({ ok: false, error: 'Empty url' }, 400);
        }
        const id = await makeShortId(raw);
        const key = 's:' + id;
        const existing = await env.SUB_KV.get(key);
        if (existing !== raw) {
          await env.SUB_KV.put(key, raw);
        }
        return jsonCors({ ok: true, id });
      } catch (e) {
        return jsonCors({ ok: false, error: e.message }, 400);
      }
    }

    const token = reqUrl.searchParams.get('token') || '';
    if (env.TOKEN && token !== env.TOKEN) {
      return new Response('Unauthorized: Invalid token', { status: 401 });
    }

    let rawSubParam = reqUrl.searchParams.get('url') || '';
    const shortMatch = reqUrl.pathname.match(/^\/s\/([a-zA-Z0-9_-]+)$/);
    if (shortMatch) {
      if (!env.SUB_KV) {
        return new Response('KV not configured', { status: 500 });
      }
      const kvVal = await env.SUB_KV.get('s:' + shortMatch[1]);
      if (!kvVal) {
        return new Response('Short link not found', { status: 404 });
      }
      rawSubParam = kvVal;
    } else if (!rawSubParam) {
      rawSubParam = env.SUB_URL || '';
    }

    const entries = String(rawSubParam)
      .split(/[\r\n]+/)
      .flatMap(l => l.split(/\|(?=(?:https?|vmess|vless|trojan|ss|hy2|hysteria2|tuic|anytls):\/\/)/i))
      .map(s => s.trim())
      .filter(Boolean);

    const subUrls = entries.filter(s => /^https?:\/\//i.test(s));
    const directLines = entries.filter(s => NODE_LINK_RE.test(s));

    const ua = (request.headers.get('user-agent') || '').toLowerCase();
    let target = (reqUrl.searchParams.get('target') || '').toLowerCase();
    if (target !== 'singbox' && target !== 'clash') {
      target = /sing-box|sfa|sfm|sfi/.test(ua) ? 'singbox' : 'clash';
    }
    const forceSkipCert = reqUrl.searchParams.get('skipCert') === '1';

    try {
      const rawProxies = [];
      let subUserInfoHeader = '';
      let jmsUsage = null;

      if (directLines.length) {
        rawProxies.push(...parseTextToProxies(directLines.join('\n')));
      }

      if (subUrls.length) {
        const [results, usages] = await Promise.all([
          Promise.all(
            subUrls.map(async (u) => {
              const r = await fetch(u, { headers: { 'User-Agent': 'FlClash/1.0 clash-meta' } });
              if (!r.ok) throw new Error(`上游订阅返回 HTTP ${r.status}`);
              const info = r.headers.get('subscription-userinfo');
              const text = await r.text();
              return { info, text };
            })
          ),
          Promise.all(subUrls.map(u => fetchJmsUsage(u)))
        ]);

        for (const item of results) {
          if (!subUserInfoHeader && item.info) subUserInfoHeader = item.info;
          rawProxies.push(...parseTextToProxies(item.text));
        }

        jmsUsage = usages.find(Boolean) || null;
        if (!subUserInfoHeader && jmsUsage) {
          subUserInfoHeader = jmsUsage.header;
        }
      }

      if (!subUrls.length && !directLines.length && rawSubParam.trim()) {
        try {
          const decoded = b64DecodeUtf8(rawSubParam.trim());
          if (decoded.includes('://')) rawProxies.push(...parseTextToProxies(decoded));
        } catch {}
      }

      if (!subUrls.length && !directLines.length && !rawProxies.length) {
        return new Response('Missing SUB_URL or ?url= parameter', { status: 400 });
      }

      const proxies = [];
      const fpIndex = new Map();

      for (const p of rawProxies) {
        if (!p || !p.server || !p.port) continue;
        if (forceSkipCert && (p.tls === true || ['trojan', 'hysteria2', 'tuic', 'anytls'].includes(p.type))) {
          p['skip-cert-verify'] = true;
        }
        const fp = getProxyFingerprint(p);
        if (fpIndex.has(fp)) {
          const idx = fpIndex.get(fp);
          if (INFO_NODE_RE.test(proxies[idx].name || '') && !INFO_NODE_RE.test(p.name || '')) {
            proxies[idx] = p;
          }
          continue;
        }
        fpIndex.set(fp, proxies.length);
        proxies.push(p);
      }

      const seenNames = new Set();
      for (const p of proxies) {
        const base = cleanInvisible(p.name)
          .replace(/["'\\]/g, '')
          .replace(/^JMS[-_]\d+@/i, '')
          .replace(/\.(jamjams|justmysocks\d*)\.net/gi, '')
          .trim() || 'Node';
        let nm = base, i = 1;
        while (seenNames.has(nm)) nm = `${base}_${i++}`;
        seenNames.add(nm);
        p.name = nm;
      }

      if (!proxies.length) {
        return new Response('未从订阅中解析出任何有效节点', { status: 502 });
      }

      const allNames = proxies.map(p => p.name);
      const baseConfig = {
        mode: 'rule',
        proxies,
        'proxy-groups': [
          { name: '节点选择', type: 'select', proxies: ['自动选择', ...allNames] },
          { name: '自动选择', type: 'url-test', proxies: [...allNames] }
        ],
        rules: ['MATCH,节点选择']
      };

      let finalConfig = baseConfig;
      if (typeof main === 'function') {
        const out = main(baseConfig);
        if (out && typeof out === 'object') {
          finalConfig = out;
        }
      }
      if (!Array.isArray(finalConfig['proxy-groups']) || !finalConfig['proxy-groups'].length) {
        finalConfig['proxy-groups'] = baseConfig['proxy-groups'];
      }
      if (!Array.isArray(finalConfig.rules) || !finalConfig.rules.length) {
        finalConfig.rules = baseConfig.rules;
      }

      const respHeaders = new Headers();
      if (subUserInfoHeader) respHeaders.set('subscription-userinfo', subUserInfoHeader);
      respHeaders.set('profile-update-interval', '24');

      if (target === 'singbox') {
        let sbConfig = await buildSingBoxConfig(finalConfig);
        if (typeof patchSingBox === 'function') {
          sbConfig = patchSingBox(sbConfig, finalConfig) || sbConfig;
        }
        if (jmsUsage && Array.isArray(sbConfig.outbounds)) {
          const used = jmsUsage.used;
          const usedStr = used >= 1e9 ? `${(used / 1e9).toFixed(1)}G` : `${Math.round(used / 1e6)}MB`;
          const totG = (jmsUsage.total / 1e9).toFixed(0);
          sbConfig.outbounds.unshift({
            type: 'selector',
            tag: `📊 ${usedStr}/${totG}G · ${jmsUsage.nextMonth}/${jmsUsage.nextDay}重置`,
            outbounds: ['direct'],
            default: 'direct'
          });
        }
        respHeaders.set('content-type', 'application/json; charset=utf-8');
        respHeaders.set('content-disposition', 'inline; filename="Worker-Sub.json"');
        return new Response(JSON.stringify(sbConfig, null, 2), { status: 200, headers: respHeaders });
      } else {
        const yamlContent = toYaml(finalConfig);
        respHeaders.set('content-type', 'text/yaml; charset=utf-8');
        respHeaders.set('content-disposition', 'inline; filename="Worker-Sub.yaml"');
        return new Response(yamlContent, { status: 200, headers: respHeaders });
      }
    } catch (err) {
      return new Response(`转换失败: ${err.message}`, { status: 500 });
    }
  }
};

function cleanInvisible(str) {
  return String(str || '').replace(/[\u200b-\u200f\u202a-\u202e\ufeff\x00-\x1f\x7f]/g, '').trim();
}
function safeDecode(str) {
  try { return decodeURIComponent(str || ''); } catch { return str || ''; }
}
function b64DecodeUtf8(str) {
  let s = String(str || '').replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder('utf-8').decode(bytes);
}
function stripBrackets(h) { return cleanInvisible(h).replace(/^\[|\]$/g, '').trim(); }
function isIpAddress(h) { const s = stripBrackets(h); return /^(\d{1,3}\.){3}\d{1,3}$/.test(s) || s.includes(':'); }
function parsePort(p, fb = 443) { const n = parseInt(p, 10); return n > 0 && n <= 65535 ? n : fb; }
function isTruthyParam(v) { const s = String(v || '').trim().toLowerCase(); return s === '1' || s === 'true' || v === true || v === 1; }
function hasSkipCertParam(q) {
  return ['allowInsecure', 'allow_insecure', 'insecure', 'skip-cert-verify', 'skip_cert_verify'].some(k => isTruthyParam(q.get(k)));
}
function normalizeUuid(u) {
  const s = cleanInvisible(u).replace(/^\{|\}$/g, '');
  return /^[0-9a-fA-F]{32}$/.test(s) ? `${s.slice(0,8)}-${s.slice(8,12)}-${s.slice(12,16)}-${s.slice(16,20)}-${s.slice(20)}` : s;
}
function parseListParam(v) {
  if (!v) return [];
  return Array.isArray(v) ? v.map(cleanInvisible).filter(Boolean) : String(v).split(',').map(cleanInvisible).filter(Boolean);
}
function normalizeWsPath(p) { const s = String(p || '').trim(); return !s ? '/' : (s.startsWith('/') ? s : `/${s}`); }
function normalizeClientFingerprint(rawFp, isReality = false) {
  const fp = cleanInvisible(rawFp).toLowerCase();
  if (!fp) return 'chrome';
  const ok = new Set(['chrome', 'firefox', 'safari', 'ios', 'android', 'edge', '360', 'qq', 'random']);
  if (ok.has(fp)) return fp;
  if (fp === 'none' || fp === 'unsafe') return isReality ? 'chrome' : '';
  return 'chrome';
}
function splitHostPort(hp) {
  const s = cleanInvisible(hp).replace(/\/+$/, '');
  if (s.startsWith('[')) {
    const idx = s.indexOf(']');
    if (idx !== -1) return { server: s.slice(1, idx), port: s[idx + 1] === ':' ? parsePort(s.slice(idx + 2), 443) : 443 };
  }
  const l = s.lastIndexOf(':');
  return l === -1 ? { server: stripBrackets(s), port: 443 } : { server: stripBrackets(s.slice(0, l)), port: parsePort(s.slice(l + 1), 443) };
}
function getProxyFingerprint(p) {
  return [p.type, String(p.server).toLowerCase(), p.port, p.uuid || p.password || p.token || '', p.network || '', (p['ws-opts'] && p['ws-opts'].path) || ''].join('|');
}
function isAndroidPackageName(val) {
  return /^(com|org|net|io|cn|me|tv|app|dev|xyz)\.[a-z0-9_]+(\.[a-z0-9_]+)+$/i.test(val) && !/\.(exe|msi|dmg)$/i.test(val);
}

// 严格 YAML 标量转义，防止以 @ / - 开头、科学计数法格式或保留词导致 Mihomo 解析失败
function yamlScalar(v) {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '0';
  const s = String(v);
  if (
    s === '' ||
    /^(true|false|yes|no|on|off|y|n|null|~)$/i.test(s) ||
    /^[+-]?(\d+(\.\d+)?([eE][+-]?\d+)?|0[xXoObB][0-9a-fA-F_]+|\.inf|\.nan)$/i.test(s) ||
    !/^[a-zA-Z_][a-zA-Z0-9._/:@-]*$/.test(s) ||
    s.includes(': ') ||
    s.includes('#')
  ) {
    return JSON.stringify(s);
  }
  return s;
}
function cleanObject(val) {
  if (Array.isArray(val)) return val.map(cleanObject).filter(v => v !== undefined);
  if (val !== null && typeof val === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) { const cv = cleanObject(v); if (cv !== undefined) out[k] = cv; }
    }
    return out;
  }
  return val;
}
function toYaml(rawVal, indent = 0) {
  const val = indent === 0 ? cleanObject(rawVal) : rawVal;
  const pad = ' '.repeat(indent);
  if (Array.isArray(val)) {
    if (!val.length) return `${pad}[]`;
    return val.map(item => {
      if (item !== null && typeof item === 'object') {
        const entries = Object.entries(item).filter(([, v]) => v !== undefined);
        if (!entries.length) return `${pad}- {}`;
        return entries.map(([k, v], idx) => {
          const prefix = idx === 0 ? `${pad}- ` : `${pad}  `;
          const ks = yamlScalar(k);
          if (v !== null && typeof v === 'object') {
            if (Array.isArray(v) && !v.length) return `${prefix}${ks}: []`;
            if (!Array.isArray(v) && !Object.keys(v).length) return `${prefix}${ks}: {}`;
            return `${prefix}${ks}:\n${toYaml(v, indent + 4)}`;
          }
          return `${prefix}${ks}: ${yamlScalar(v)}`;
        }).join('\n');
      }
      return `${pad}- ${yamlScalar(item)}`;
    }).join('\n');
  }
  if (val !== null && typeof val === 'object') {
    const entries = Object.entries(val).filter(([, v]) => v !== undefined);
    if (!entries.length) return `${pad}{}`;
    return entries.map(([k, v]) => {
      const ks = yamlScalar(k);
      if (v !== null && typeof v === 'object') {
        if (Array.isArray(v) && !v.length) return `${pad}${ks}: []`;
        if (!Array.isArray(v) && !Object.keys(v).length) return `${pad}${ks}: {}`;
        return `${pad}${ks}:\n${toYaml(v, indent + 2)}`;
      }
      return `${pad}${ks}: ${yamlScalar(v)}`;
    }).join('\n');
  }
  return `${pad}${yamlScalar(val)}`;
}

function stripYamlComment(line) {
  let q = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) { if (q === '"' && ch === '\\') { i++; continue; } if (ch === q) q = null; }
    else { if (ch === '"' || ch === "'") q = ch; else if (ch === '#' && (i === 0 || /\s/.test(line[i - 1]))) return line.slice(0, i).trimEnd(); }
  }
  return line;
}
function parseYamlScalarValue(raw) {
  const s = String(raw || '').trim();
  if (!s || s === 'null' || s === '~') return null;
  if (s === 'true') return true;
  if (s === 'false') return false;
  if (/^-?\d+$/.test(s)) return Number(s);
  if (/^-?\d+\.\d+$/.test(s)) return Number(s);
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    if (s.startsWith('"')) { try { return JSON.parse(s); } catch { return s.slice(1, -1); } }
    return s.slice(1, -1).replace(/''/g, "'");
  }
  return s;
}
function findUnquotedColon(str) {
  let q = null, b1 = 0, b2 = 0;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (q) { if (q === '"' && ch === '\\') { i++; continue; } if (ch === q) q = null; continue; }
    if (ch === '"' || ch === "'") q = ch;
    else if (ch === '{') b1++; else if (ch === '}') b1 = Math.max(0, b1 - 1);
    else if (ch === '[') b2++; else if (ch === ']') b2 = Math.max(0, b2 - 1);
    else if (ch === ':' && b1 === 0 && b2 === 0 && (i + 1 === str.length || /\s/.test(str[i + 1]))) return i;
  }
  return -1;
}
function splitFlowItems(inner) {
  const items = []; let cur = '', q = null, b1 = 0, b2 = 0;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (q) { cur += ch; if (q === '"' && ch === '\\' && i + 1 < inner.length) { cur += inner[++i]; continue; } if (ch === q) q = null; continue; }
    if (ch === '"' || ch === "'") { q = ch; cur += ch; }
    else if (ch === '{') { b1++; cur += ch; } else if (ch === '}') { b1 = Math.max(0, b1 - 1); cur += ch; }
    else if (ch === '[') { b2++; cur += ch; } else if (ch === ']') { b2 = Math.max(0, b2 - 1); cur += ch; }
    else if (ch === ',' && b1 === 0 && b2 === 0) { if (cur.trim()) items.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  if (cur.trim()) items.push(cur.trim());
  return items;
}
function parseYamlInlineValue(raw) {
  const s = String(raw || '').trim();
  if (s.startsWith('{') && s.endsWith('}')) {
    const obj = {};
    for (const part of splitFlowItems(s.slice(1, -1))) {
      const c = findUnquotedColon(part);
      if (c !== -1) obj[String(parseYamlScalarValue(part.slice(0, c)))] = parseYamlInlineValue(part.slice(c + 1));
    }
    return obj;
  }
  if (s.startsWith('[') && s.endsWith(']')) return splitFlowItems(s.slice(1, -1)).map(parseYamlInlineValue);
  return parseYamlScalarValue(s);
}
function parseYamlBlock(lines, startIdx, minIndent) {
  const items = []; let obj = null, isSeq = null, i = startIdx;
  while (i < lines.length) {
    const entry = lines[i];
    if (entry.indent < minIndent) break;
    if (isSeq === null) isSeq = entry.text.startsWith('- ') || entry.text === '-';
    if (isSeq) {
      if (entry.indent > minIndent || !(entry.text.startsWith('- ') || entry.text === '-')) break;
      const afterDash = entry.text.slice(1).trim(); i++;
      if (!afterDash) {
        if (i < lines.length && lines[i].indent > entry.indent) { const sub = parseYamlBlock(lines, i, lines[i].indent); items.push(sub.value); i = sub.nextIdx; }
        else items.push(null);
      } else if (afterDash.startsWith('{') || afterDash.startsWith('[')) {
        items.push(parseYamlInlineValue(afterDash));
      } else {
        const c = findUnquotedColon(afterDash);
        if (c !== -1) {
          const vi = entry.indent + 2, syn = [{ indent: vi, text: afterDash }];
          let j = i;
          while (j < lines.length && (lines[j].indent > entry.indent || (lines[j].indent === entry.indent && !lines[j].text.startsWith('-')))) {
            if (lines[j].indent < vi) break; syn.push(lines[j]); j++;
          }
          items.push(parseYamlBlock(syn, 0, vi).value); i = j;
        } else items.push(parseYamlInlineValue(afterDash));
      }
    } else {
      if (!obj) obj = {};
      if (entry.indent > minIndent) { i++; continue; }
      const c = findUnquotedColon(entry.text);
      if (c === -1) { i++; continue; }
      const key = String(parseYamlScalarValue(entry.text.slice(0, c)));
      const rest = entry.text.slice(c + 1).trim(); i++;
      if (rest) obj[key] = parseYamlInlineValue(rest);
      else if (i < lines.length && lines[i].indent > entry.indent) { const sub = parseYamlBlock(lines, i, lines[i].indent); obj[key] = sub.value; i = sub.nextIdx; }
      else obj[key] = null;
    }
  }
  return { value: isSeq ? items : (obj || {}), nextIdx: i };
}
function extractProxiesFromClashYaml(yamlText) {
  const rawLines = String(yamlText || '').split(/\r?\n/);
  let inSec = false; const blockLines = [];
  for (const rawLine of rawLines) {
    const cleaned = stripYamlComment(rawLine);
    if (!cleaned.trim()) continue;
    const indent = cleaned.search(/\S/), text = cleaned.trim();
    if (!inSec) {
      if (indent === 0 && /^proxies\s*:/.test(text)) {
        inSec = true;
        const rest = text.replace(/^proxies\s*:/, '').trim();
        if (rest) { const v = parseYamlInlineValue(rest); return Array.isArray(v) ? v : []; }
      }
      continue;
    }
    if (indent === 0) break;
    blockLines.push({ indent, text });
  }
  if (!inSec || !blockLines.length) return [];
  const res = parseYamlBlock(blockLines, 0, blockLines[0].indent).value;
  return Array.isArray(res) ? res : [];
}

function applyTransport(p, netRaw, q, server) {
  let net = cleanInvisible(netRaw || 'tcp').toLowerCase();
  if (net === 'websocket') net = 'ws';
  const pathRaw = safeDecode(q.get('path') || '');
  const hostRaw = cleanInvisible(q.get('host') || '');
  if (net === 'ws' || net === 'httpupgrade') {
    p.network = 'ws';
    p['ws-opts'] = { path: normalizeWsPath(pathRaw) };
    if (hostRaw) p['ws-opts'].headers = { Host: hostRaw.split(',')[0].trim() };
    if (net === 'httpupgrade') p['ws-opts']['v2ray-http-upgrade'] = true;
  } else if (net === 'grpc') {
    p.network = 'grpc';
    p['grpc-opts'] = { 'grpc-service-name': safeDecode(q.get('serviceName') || '') || pathRaw || '' };
  } else if (net === 'h2' || net === 'http') {
    p.network = 'h2';
    p['h2-opts'] = { path: normalizeWsPath(pathRaw), host: parseListParam(hostRaw || server) };
  } else {
    p.network = 'tcp';
  }
}

function parseLine(line) {
  if (line.startsWith('vmess://')) {
    const body = line.slice(8).trim();
    const d = JSON.parse(b64DecodeUtf8(body.split('#')[0].split('?')[0]));
    const server = stripBrackets(d.add), port = parsePort(d.port, 443);
    const hasTls = String(d.tls || '').toLowerCase() === 'tls' || d.tls === true || d.tls === 1;
    const p = {
      name: cleanInvisible(d.ps || '') || `${server}:${port}`,
      type: 'vmess', server, port, uuid: normalizeUuid(d.id || ''),
      alterId: parseInt(d.aid || 0, 10) || 0, cipher: d.scy || 'auto', udp: true
    };
    if (hasTls) {
      p.tls = true;
      p.servername = cleanInvisible(d.sni || d.host || (!isIpAddress(server) ? server : ''));
      if (isTruthyParam(d.allowInsecure || d.insecure)) p['skip-cert-verify'] = true;
      if (d.alpn) { const alpn = parseListParam(d.alpn); if (alpn.length) p.alpn = alpn; }
    }
    const net = cleanInvisible(d.net || 'tcp').toLowerCase();
    if (net === 'ws' || net === 'websocket') {
      p.network = 'ws';
      p['ws-opts'] = { path: normalizeWsPath(d.path) };
      if (d.host) p['ws-opts'].headers = { Host: cleanInvisible(d.host) };
    } else if (net === 'grpc') {
      p.network = 'grpc';
      p['grpc-opts'] = { 'grpc-service-name': cleanInvisible(d.path || '') };
    } else p.network = 'tcp';
    return p;
  }
  if (line.startsWith('vless://')) {
    const u = new URL(line), q = u.searchParams, server = stripBrackets(u.hostname), port = parsePort(u.port, 443);
    const sec = cleanInvisible(q.get('security') || '').toLowerCase();
    const hasTls = sec === 'tls' || sec === 'reality';
    const p = { name: cleanInvisible(safeDecode(u.hash.slice(1))) || `${server}:${port}`, type: 'vless', server, port, uuid: normalizeUuid(safeDecode(u.username)), udp: true };
    if (hasTls) p.tls = true;
    applyTransport(p, q.get('type') || 'tcp', q, server);
    if (q.get('flow') && p.network === 'tcp') p.flow = q.get('flow');
    if (hasTls) {
      p.servername = cleanInvisible(q.get('sni') || q.get('host') || (!isIpAddress(server) ? server : ''));
      const fp = normalizeClientFingerprint(q.get('fp'), sec === 'reality');
      if (fp) p['client-fingerprint'] = fp;
      const alpn = parseListParam(safeDecode(q.get('alpn') || ''));
      if (alpn.length) p.alpn = alpn;
      if (hasSkipCertParam(q)) p['skip-cert-verify'] = true;
      if (sec === 'reality') p['reality-opts'] = { 'public-key': cleanInvisible(q.get('pbk') || ''), 'short-id': cleanInvisible(q.get('sid') || '') };
    }
    return p;
  }
  if (line.startsWith('trojan://')) {
    const u = new URL(line), q = u.searchParams, server = stripBrackets(u.hostname), port = parsePort(u.port, 443);
    const p = {
      name: cleanInvisible(safeDecode(u.hash.slice(1))) || `${server}:${port}`, type: 'trojan', server, port,
      password: u.password ? `${safeDecode(u.username)}:${safeDecode(u.password)}` : safeDecode(u.username),
      udp: true, sni: cleanInvisible(q.get('sni') || q.get('host') || (!isIpAddress(server) ? server : ''))
    };
    const alpn = parseListParam(safeDecode(q.get('alpn') || ''));
    if (alpn.length) p.alpn = alpn;
    if (hasSkipCertParam(q)) p['skip-cert-verify'] = true;
    applyTransport(p, q.get('type') || 'tcp', q, server);
    return p;
  }
  if (line.startsWith('anytls://')) {
    const u = new URL(line), q = u.searchParams, server = stripBrackets(u.hostname), port = parsePort(u.port, 443);
    const p = {
      name: cleanInvisible(safeDecode(u.hash.slice(1))) || `${server}:${port}`, type: 'anytls', server, port,
      password: u.password ? `${safeDecode(u.username)}:${safeDecode(u.password)}` : safeDecode(u.username),
      udp: true
    };
    if (q.get('sni')) p.sni = cleanInvisible(q.get('sni'));
    const alpn = parseListParam(safeDecode(q.get('alpn') || ''));
    if (alpn.length) p.alpn = alpn;
    if (hasSkipCertParam(q)) p['skip-cert-verify'] = true;
    return p;
  }
  if (line.startsWith('hy2://') || line.startsWith('hysteria2://')) {
    const u = new URL(line), q = u.searchParams, server = stripBrackets(u.hostname), port = parsePort(u.port, 443);
    const p = { name: cleanInvisible(safeDecode(u.hash.slice(1))) || `${server}:${port}`, type: 'hysteria2', server, port, password: safeDecode(u.username) };
    if (q.get('sni')) p.sni = cleanInvisible(q.get('sni'));
    const obfs = cleanInvisible(q.get('obfs') || '');
    if (obfs && obfs !== 'none') {
      p.obfs = obfs;
      if (q.get('obfs-password')) p['obfs-password'] = safeDecode(q.get('obfs-password'));
    }
    const alpn = parseListParam(safeDecode(q.get('alpn') || ''));
    if (alpn.length) p.alpn = alpn;
    if (hasSkipCertParam(q)) p['skip-cert-verify'] = true;
    return p;
  }
  if (line.startsWith('tuic://')) {
    const u = new URL(line), q = u.searchParams, server = stripBrackets(u.hostname), port = parsePort(u.port, 443);
    const p = { name: cleanInvisible(safeDecode(u.hash.slice(1))) || `${server}:${port}`, type: 'tuic', server, port, uuid: normalizeUuid(safeDecode(u.username)), password: safeDecode(u.password) };
    if (q.get('sni')) p.sni = cleanInvisible(q.get('sni'));
    if (q.get('congestion_control')) p['congestion-controller'] = cleanInvisible(q.get('congestion_control'));
    if (q.get('udp_relay_mode')) p['udp-relay-mode'] = cleanInvisible(q.get('udp_relay_mode'));
    const alpn = parseListParam(safeDecode(q.get('alpn') || ''));
    if (alpn.length) p.alpn = alpn;
    if (hasSkipCertParam(q)) p['skip-cert-verify'] = true;
    return p;
  }
  if (line.startsWith('ss://')) {
    const hashIdx = line.indexOf('#');
    const name = hashIdx !== -1 ? cleanInvisible(safeDecode(line.slice(hashIdx + 1))) : '';
    const mainPart = (hashIdx !== -1 ? line.slice(5, hashIdx) : line.slice(5)).split('?')[0];
    let method = '', password = '', server = '', port = 443;
    const atIdx = mainPart.lastIndexOf('@');
    if (atIdx !== -1) {
      const info = mainPart.slice(0, atIdx).includes(':') ? safeDecode(mainPart.slice(0, atIdx)) : b64DecodeUtf8(mainPart.slice(0, atIdx));
      const c = info.indexOf(':'); method = info.slice(0, c); password = info.slice(c + 1);
      ({ server, port } = splitHostPort(mainPart.slice(atIdx + 1)));
    } else {
      const raw = b64DecodeUtf8(mainPart); const rAt = raw.lastIndexOf('@');
      const info = raw.slice(0, rAt); const c = info.indexOf(':');
      method = info.slice(0, c); password = info.slice(c + 1);
      ({ server, port } = splitHostPort(raw.slice(rAt + 1)));
    }
    return { name: name || `${server}:${port}`, type: 'ss', server, port, cipher: method, password, udp: true };
  }
  return null;
}

function parseTextToProxies(text) {
  const list = [], trimmed = String(text || '').trim();
  if (!trimmed) return list;
  if (/^proxies\s*:/m.test(trimmed)) {
    for (const item of extractProxiesFromClashYaml(trimmed)) {
      if (item && item.server && item.port) list.push({ ...item, server: stripBrackets(item.server), port: parsePort(item.port, 443) });
    }
    if (list.length) return list;
  }
  let content = trimmed;
  if (!content.includes('://')) { try { content = b64DecodeUtf8(content); } catch {} }
  if (/^proxies\s*:/m.test(content)) {
    for (const item of extractProxiesFromClashYaml(content)) {
      if (item && item.server && item.port) list.push({ ...item, server: stripBrackets(item.server), port: parsePort(item.port, 443) });
    }
    if (list.length) return list;
  }
  for (const l of content.split(/\r?\n/).map(s => s.trim()).filter(Boolean)) {
    if (l.includes('://')) { try { const p = parseLine(l); if (p) list.push(p); } catch {} }
  }
  return list;
}

function clashRegexToJs(pattern) {
  if (!pattern) return null;
  let flags = '', src = String(pattern).trim();
  if (/\(\?i\)/.test(src)) { flags = 'i'; src = src.replace(/\(\?i\)/g, ''); }
  src = src.replace(/\(\?[msu-]+\)/g, '');
  try { return new RegExp(src, flags); } catch { return null; }
}

function mapKnownRuleProviderUrlToSrs(url) {
  const u = String(url || '').trim();
  if (!u) return null;
  if (/\.srs(\?|$)/i.test(u)) return { url: u, format: 'binary' };
  if (/\.json(\?|$)/i.test(u)) return { url: u, format: 'source' };
  if (/MetaCubeX\/meta-rules-dat/i.test(u) && /\.(mrs|yaml|yml)(\?|$)/i.test(u)) {
    const m = u.replace(/(@|\/refs\/heads\/|\/)meta(\/geo(?:-lite)?\/)/i, '$1sing$2').replace(/\.(mrs|yaml|yml)(\?|$)/i, '.srs$2');
    if (/\.srs(\?|$)/i.test(m) && m !== u) return { url: m, format: 'binary' };
  }
  if (/DustinWin\/ruleset_geodata/i.test(u) && /\.mrs(\?|$)/i.test(u)) {
    const m = u.replace(/mihomo-ruleset/i, 'sing-box-ruleset').replace(/\.mrs(\?|$)/i, '.srs$1');
    if (/\.srs(\?|$)/i.test(m) && m !== u) return { url: m, format: 'binary' };
  }
  return null;
}

function parseClashRuleTextToInlineRules(text, behavior = 'classical') {
  const domain = [], domain_suffix = [], domain_keyword = [], domain_regex = [], ip_cidr = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    let line = raw.trim();
    if (!line || line.startsWith('#') || /^payload\s*:/i.test(line)) continue;
    if (line.startsWith('- ')) line = line.slice(2).trim();
    line = line.replace(/^['"]|['"]$/g, '').trim();
    if (!line) continue;
    if (line.includes(',')) {
      const [t, val] = line.split(',').map(s => s.trim());
      if (!val) continue;
      if (t === 'DOMAIN') domain.push(val);
      else if (t === 'DOMAIN-SUFFIX') domain_suffix.push(val);
      else if (t === 'DOMAIN-KEYWORD') domain_keyword.push(val);
      else if (t === 'DOMAIN-REGEX') domain_regex.push(val);
      else if (t === 'IP-CIDR' || t === 'IP-CIDR6') ip_cidr.push(val);
    } else if (behavior === 'ipcidr' || /^(\d{1,3}\.){3}\d{1,3}(\/\d+)?$/.test(line)) {
      ip_cidr.push(line);
    } else if (line.startsWith('+.')) domain_suffix.push(line.slice(2));
    else if (line.startsWith('.')) domain_suffix.push(line);
    else if (behavior === 'domain') domain.push(line);
    else domain_suffix.push(line);
  }
  const rules = [];
  if (domain.length) rules.push({ domain });
  if (domain_suffix.length) rules.push({ domain_suffix });
  if (domain_keyword.length) rules.push({ domain_keyword });
  if (domain_regex.length) rules.push({ domain_regex });
  if (ip_cidr.length) rules.push({ ip_cidr });
  return { rules, hasDomain: !!(domain.length || domain_suffix.length || domain_keyword.length), hasIp: !!ip_cidr.length };
}

function convertProxyToSb(p) {
  const t = String(p.type || '').toLowerCase();
  const base = { tag: p.name, server: p.server, server_port: Number(p.port) };
  const buildTls = (force = false) => {
    if (!force && !p.tls) return null;
    const tls = { enabled: true };
    if (p.servername || p.sni) tls.server_name = p.servername || p.sni;
    if (p['skip-cert-verify']) tls.insecure = true;
    if (Array.isArray(p.alpn) && p.alpn.length) tls.alpn = p.alpn;
    if (p['client-fingerprint']) tls.utls = { enabled: true, fingerprint: p['client-fingerprint'] };
    if (p['reality-opts']) tls.reality = { enabled: true, public_key: p['reality-opts']['public-key'] || '', short_id: p['reality-opts']['short-id'] || '' };
    return tls;
  };
  const buildTr = () => {
    const net = (p.network || 'tcp').toLowerCase();
    if (net === 'ws') {
      const o = p['ws-opts'] || {};
      if (o['v2ray-http-upgrade']) return { type: 'httpupgrade', path: o.path || '/', ...(o.headers && o.headers.Host ? { host: o.headers.Host } : {}) };
      const ws = { type: 'ws', path: o.path || '/' };
      if (o.headers && Object.keys(o.headers).length) ws.headers = o.headers;
      return ws;
    }
    if (net === 'grpc') return { type: 'grpc', service_name: (p['grpc-opts'] && p['grpc-opts']['grpc-service-name']) || '' };
    if (net === 'h2') return { type: 'http', path: (p['h2-opts'] && p['h2-opts'].path) || '/', ...(p['h2-opts'] && p['h2-opts'].host ? { host: p['h2-opts'].host } : {}) };
    return null;
  };
  if (t === 'vmess') return { type: 'vmess', ...base, uuid: p.uuid, security: p.cipher || 'auto', alter_id: Number(p.alterId || 0), ...(buildTls() ? { tls: buildTls() } : {}), ...(buildTr() ? { transport: buildTr() } : {}) };
  if (t === 'vless') return { type: 'vless', ...base, uuid: p.uuid, ...(p.flow ? { flow: p.flow } : {}), ...(buildTls() ? { tls: buildTls() } : {}), ...(buildTr() ? { transport: buildTr() } : {}) };
  if (t === 'trojan') return { type: 'trojan', ...base, password: p.password, tls: buildTls(true), ...(buildTr() ? { transport: buildTr() } : {}) };
  if (t === 'ss' || t === 'shadowsocks') return { type: 'shadowsocks', ...base, method: p.cipher, password: p.password };
  if (t === 'hysteria2' || t === 'hy2') {
    const hy2 = { type: 'hysteria2', ...base, password: p.password, tls: buildTls(true) };
    if (p.obfs && p.obfs !== 'none') hy2.obfs = { type: p.obfs, ...(p['obfs-password'] ? { password: p['obfs-password'] } : {}) };
    return hy2;
  }
  if (t === 'tuic') {
    const tuic = { type: 'tuic', ...base, uuid: p.uuid || '', password: p.password || '', tls: buildTls(true) };
    if (p['congestion-controller']) tuic.congestion_control = p['congestion-controller'];
    if (p['udp-relay-mode']) tuic.udp_relay_mode = p['udp-relay-mode'];
    return tuic;
  }
  if (t === 'anytls') return { type: 'anytls', ...base, password: p.password, tls: buildTls(true) };
  return null;
}

function mergeConsecutiveRules(rules) {
  const mergeableKeys = ['domain', 'domain_suffix', 'domain_keyword', 'domain_regex', 'ip_cidr', 'process_name', 'package_name'];
  const out = [];
  for (const r of rules) {
    const prev = out[out.length - 1];
    if (prev && prev.action === r.action && prev.outbound === r.outbound) {
      const rKeys = Object.keys(r).filter(k => k !== 'action' && k !== 'outbound');
      const pKeys = Object.keys(prev).filter(k => k !== 'action' && k !== 'outbound');
      if (rKeys.length === 1 && pKeys.length === 1 && rKeys[0] === pKeys[0] && mergeableKeys.includes(rKeys[0])) {
        prev[rKeys[0]].push(...r[rKeys[0]]);
        continue;
      }
    }
    out.push(r);
  }
  return out;
}

async function buildSingBoxConfig(clashConfig) {
  const sbNodes = [], validNodeTags = new Set();
  for (const p of (clashConfig.proxies || [])) {
    const out = convertProxyToSb(p);
    if (out) { sbNodes.push(out); validNodeTags.add(out.tag); }
  }
  const rejectGroups = new Set(), rawGroups = [];
  for (const g of (clashConfig['proxy-groups'] || [])) {
    if (!g || !g.name) continue;
    let members = Array.isArray(g.proxies) ? [...g.proxies] : [];
    if (g['include-all'] || g['include-all-proxies']) {
      let matched = sbNodes.map(n => n.tag);
      const re = clashRegexToJs(g.filter), exRe = clashRegexToJs(g['exclude-filter']);
      if (re) matched = matched.filter(t => re.test(t));
      if (exRe) matched = matched.filter(t => !exRe.test(t));
      for (const m of matched) if (!members.includes(m)) members.push(m);
    }
    if (members.length && (members[0] === 'REJECT' || members[0] === 'REJECT-DROP')) { rejectGroups.add(g.name); continue; }
    rawGroups.push({ raw: g, members });
  }
  const groupMap = new Map(rawGroups.map(x => [x.raw.name, x]));
  let changed = true;
  while (changed) {
    changed = false;
    for (const [gName, item] of groupMap.entries()) {
      const cleaned = [];
      for (const m of item.members) {
        if (m === 'DIRECT') { if (!cleaned.includes('direct')) cleaned.push('direct'); }
        else if (m === 'REJECT' || m === 'REJECT-DROP' || m === 'PASS' || m === 'COMPATIBLE' || rejectGroups.has(m)) continue;
        else if (validNodeTags.has(m) || groupMap.has(m)) { if (!cleaned.includes(m)) cleaned.push(m); }
      }
      item.cleaned = cleaned;
      if (!cleaned.length) { groupMap.delete(gName); changed = true; }
    }
  }
  const sbGroups = []; let firstSelector = '';
  for (const item of groupMap.values()) {
    const g = item.raw, gt = String(g.type || 'select').toLowerCase();
    if (gt === 'url-test' || gt === 'fallback' || gt === 'load-balance') {
      sbGroups.push({ type: 'urltest', tag: g.name, outbounds: item.cleaned, url: g.url || 'http://www.gstatic.com/generate_204', interval: `${Number(g.interval) > 0 ? Number(g.interval) : 300}s`, tolerance: typeof g.tolerance === 'number' ? g.tolerance : 30 });
    } else {
      if (!firstSelector) firstSelector = g.name;
      sbGroups.push({ type: 'selector', tag: g.name, outbounds: item.cleaned, default: item.cleaned[0] });
    }
  }
  const mainSelectorTag = firstSelector || (sbGroups[0] && sbGroups[0].tag) || sbNodes[0].tag;

  const sbRuleSets = [], validRsTags = new Set(), providerInfo = {}, inlineTasks = [];
  const pickClient = u => /jsdelivr\.net/i.test(String(u || '')) ? 'direct-http' : 'proxy-http';
  for (const [rpName, rp] of Object.entries(clashConfig['rule-providers'] || {})) {
    if (!rp || typeof rp !== 'object') continue;
    const beh = String(rp.behavior || 'classical').toLowerCase();
    if (rp.url) {
      const mapped = mapKnownRuleProviderUrlToSrs(rp.url);
      if (mapped) {
        sbRuleSets.push({ tag: rpName, type: 'remote', format: mapped.format, url: mapped.url, http_client: pickClient(mapped.url) });
        validRsTags.add(rpName);
        providerInfo[rpName] = { isIpOnly: beh === 'ipcidr' };
      } else if (!/\.mrs(\?|$)/i.test(rp.url)) {
        inlineTasks.push({ rpName, url: rp.url, beh });
      }
    }
  }
  if (inlineTasks.length) {
    const fetched = await Promise.all(inlineTasks.map(async t => {
      try { const r = await fetch(t.url); return { ...t, txt: r.ok ? await r.text() : '' }; } catch { return { ...t, txt: '' }; }
    }));
    for (const item of fetched) {
      if (!item.txt) continue;
      const parsed = parseClashRuleTextToInlineRules(item.txt, item.beh);
      if (parsed.rules.length) {
        sbRuleSets.push({ tag: item.rpName, type: 'inline', rules: parsed.rules });
        validRsTags.add(item.rpName);
        providerInfo[item.rpName] = { isIpOnly: parsed.hasIp && !parsed.hasDomain };
      }
    }
  }
  const ensureRs = (tag, repo, file) => {
    if (validRsTags.has(tag)) return;
    sbRuleSets.push({ tag, type: 'remote', format: 'binary', url: `https://cdn.jsdelivr.net/gh/SagerNet/${repo}@rule-set/${file}`, http_client: 'direct-http' });
    validRsTags.add(tag); providerInfo[tag] = { isIpOnly: repo === 'sing-geoip' };
  };
  const resolveTarget = t => {
    if (!t) return null;
    if (t === 'DIRECT') return { action: 'route', outbound: 'direct' };
    if (t === 'REJECT' || t === 'REJECT-DROP' || rejectGroups.has(t)) return { action: 'reject' };
    if (t === 'PASS') return null;
    return (groupMap.has(t) || validNodeTags.has(t))
      ? { action: 'route', outbound: t }
      : { action: 'route', outbound: mainSelectorTag };
  };

  const rawSbRules = [{ action: 'sniff' }, { protocol: 'dns', action: 'hijack-dns' }];
  let finalOut = mainSelectorTag, finalReject = false;
  for (const rawRule of (clashConfig.rules || [])) {
    if (typeof rawRule !== 'string') continue;
    const parts = rawRule.split(',').map(s => s.trim());
    const rt = (parts[0] || '').toUpperCase();
    if (rt === 'MATCH') {
      const tObj = resolveTarget(parts[1]);
      if (tObj) { if (tObj.action === 'reject') finalReject = true; else finalOut = tObj.outbound; }
      continue;
    }
    if (parts.length < 3) continue;
    const val = parts[1], targetStr = (parts[2] && !/^(no-resolve|src)$/i.test(parts[2])) ? parts[2] : parts[3];
    const tObj = resolveTarget(targetStr);
    if (!tObj) continue;
    if (rt === 'DOMAIN') rawSbRules.push({ domain: [val], ...tObj });
    else if (rt === 'DOMAIN-SUFFIX') rawSbRules.push({ domain_suffix: [val], ...tObj });
    else if (rt === 'DOMAIN-KEYWORD') rawSbRules.push({ domain_keyword: [val], ...tObj });
    else if (rt === 'DOMAIN-REGEX') rawSbRules.push({ domain_regex: [val], ...tObj });
    else if (rt === 'IP-CIDR' || rt === 'IP-CIDR6') rawSbRules.push({ ip_cidr: [val], ...tObj });
    else if (rt === 'DST-PORT') { const ps = val.split('/').map(Number).filter(n => n > 0 && n <= 65535); if (ps.length) rawSbRules.push({ port: ps, ...tObj }); }
    else if (rt === 'NETWORK') rawSbRules.push({ network: val.toLowerCase(), ...tObj });
    else if (rt === 'PROCESS-NAME') {
      if (isAndroidPackageName(val)) rawSbRules.push({ package_name: [val], ...tObj });
      else rawSbRules.push({ process_name: [val], ...tObj });
    } else if (rt === 'GEOIP') {
      const c = val.toLowerCase();
      if (c === 'lan' || c === 'private') rawSbRules.push({ ip_is_private: true, ...tObj });
      else { ensureRs(`geoip-${c}`, 'sing-geoip', `geoip-${c}.srs`); rawSbRules.push({ rule_set: [`geoip-${c}`], ...tObj }); }
    } else if (rt === 'GEOSITE') {
      const c = val.toLowerCase();
      ensureRs(`geosite-${c}`, 'sing-geosite', `geosite-${c}.srs`);
      rawSbRules.push({ rule_set: [`geosite-${c}`], ...tObj });
    } else if (rt === 'RULE-SET' && validRsTags.has(val)) {
      rawSbRules.push({ rule_set: [val], ...tObj });
    }
  }
  if (finalReject) rawSbRules.push({ action: 'reject' });
  const sbRules = mergeConsecutiveRules(rawSbRules);

  const cnDnsRs = [];
  for (const tag of validRsTags) {
    if (providerInfo[tag] && providerInfo[tag].isIpOnly) continue;
    if (/^(geosite-cn|cn|direct|private|geosite-private|geolocation-cn|cn-domain|cndomain|privatedomain)$/i.test(tag)) cnDnsRs.push(tag);
  }
  if (!cnDnsRs.length) { ensureRs('geosite-cn', 'sing-geosite', 'geosite-cn.srs'); cnDnsRs.push('geosite-cn'); }

  const usedClients = new Set(sbRuleSets.filter(r => r.type === 'remote').map(r => r.http_client));
  const httpClients = [];
  if (usedClients.has('direct-http')) httpClients.push({ tag: 'direct-http' });
  if (usedClients.has('proxy-http')) httpClients.push({ tag: 'proxy-http', detour: mainSelectorTag });

  return {
    log: { level: 'warn', timestamp: true },
    ...(httpClients.length ? { http_clients: httpClients } : {}),
    dns: {
      servers: [
        { tag: 'proxy-dns', type: 'https', server: '1.1.1.1', detour: mainSelectorTag },
        { tag: 'direct-dns', type: 'udp', server: '223.5.5.5' }
      ],
      rules: [{ rule_set: cnDnsRs, server: 'direct-dns' }],
      final: 'proxy-dns',
      strategy: 'ipv4_only'
    },
    inbounds: [{ type: 'tun', tag: 'tun-in', address: ['172.19.0.1/30'], auto_route: true }],
    outbounds: [...sbGroups, ...sbNodes, { type: 'direct', tag: 'direct' }],
    route: {
      ...(httpClients.length ? { default_http_client: httpClients[0].tag } : {}),
      default_domain_resolver: 'direct-dns',
      ...(sbRuleSets.length ? { rule_set: sbRuleSets } : {}),
      rules: sbRules,
      final: finalOut,
      auto_detect_interface: true
    },
    experimental: { cache_file: { enabled: true } }
  };
}


// ============================================================================
// 内置 Clash / FlClash 配置生成器 main(config) v3.9
// ============================================================================

function main(config) {
  if (!config || typeof config !== "object") {
    return config;
  }

  config["mixed-port"] = 7890;
  config["bind-address"] = "127.0.0.1";
  config["allow-lan"] = false;
  config["mode"] = "rule";
  config["unified-delay"] = true;
  config["tcp-concurrent"] = true;
  config["log-level"] = "error";
  config["ipv6"] = false;
  config["find-process-mode"] = "strict";
  config["disable-keep-alive"] = false;
  config["keep-alive-interval"] = 15;
  config["keep-alive-idle"] = 60;
  config["geodata-mode"] = false;

  config["profile"] = {
    "store-selected": true,
    "store-fake-ip": true
  };

  const domesticNameservers = [
    "https://223.5.5.5/dns-query",
    "https://1.12.12.12/dns-query"
  ];

  const foreignNameservers = [
    "https://1.1.1.1/dns-query",
    "https://8.8.4.4/dns-query"
  ];

  config["dns"] = {
    "enable": true,
    "listen": "127.0.0.1:1053",
    "ipv6": false,
    "prefer-h3": false,
    "respect-rules": true,
    "use-system-hosts": false,
    "cache-algorithm": "arc",
    "enhanced-mode": "fake-ip",
    "fake-ip-range": "198.18.0.1/16",
    "fake-ip-filter": [
      "+.lan",
      "+.local",
      "+.localhost",
      "+.home.arpa",
      "+.in-addr.arpa",
      "+.ip6.arpa",
      "time.*.com",
      "time.*.gov",
      "time.apple.com",
      "time.*.apple.com",
      "time.android.com",
      "ntp.*.com",
      "+.ntp.org",
      "+.pool.ntp.org",
      "+.stun.*.*",
      "+.stun.*.*.*",
      "stun.*.*",
      "stun.*.*.*",
      "+.push.apple.com",
      "mesu.apple.com",
      "swscan.apple.com",
      "captive.apple.com",
      "connectivitycheck.gstatic.com",
      "connectivitycheck.android.com",
      "+.msftconnecttest.com",
      "+.msftncsi.com",
      "localhost.ptlogin2.qq.com",
      "localhost.sec.qq.com",
      "localhost.work.weixin.qq.com",
      "rule-set:PrivateDomain",
      "rule-set:CNDomain"
    ],
    "default-nameserver": [
      "223.5.5.5",
      "119.29.29.29"
    ],
    "nameserver": [...foreignNameservers],
    "proxy-server-nameserver": [
      "223.5.5.5",
      "119.29.29.29"
    ],
    "direct-nameserver": [...domesticNameservers],
    "nameserver-policy": {
      "+.lan,+.local,+.localhost,+.home.arpa,+.in-addr.arpa,+.ip6.arpa,+.stun.*.*,stun.*.*,+.push.apple.com,mesu.apple.com,swscan.apple.com,connectivitycheck.android.com,time.*.com,time.*.gov,time.apple.com,time.*.apple.com,time.android.com,ntp.*.com,+.ntp.org,+.pool.ntp.org,captive.apple.com,+.msftconnecttest.com,+.msftncsi.com,localhost.ptlogin2.qq.com,localhost.sec.qq.com,localhost.work.weixin.qq.com": domesticNameservers,
      "rule-set:PrivateDomain": domesticNameservers,
      "rule-set:CNDomain": domesticNameservers
    }
  };

  config["tun"] = {
    "enable": true,
    "device": "FlClash",
    "stack": "mixed",
    "dns-hijack": [
      "any:53",
      "tcp://any:53"
    ],
    "auto-route": true,
    "auto-detect-interface": true,
    "strict-route": true,
    "mtu": 1480,
    "gso": true,
    "inet4-address": [
      "198.19.0.1/30"
    ],
    "auto-redirect": false,
    "disable-icmp-forwarding": true
  };

  config["sniffer"] = {
    "enable": true,
    "parse-pure-ip": true,
    "force-dns-mapping": true,
    "override-destination": true,
    "sniff": {
      "HTTP": { "ports": [80, "8080-8880"] },
      "TLS": { "ports": [443, 8443] },
      "QUIC": { "ports": [443, 8443] }
    },
    "skip-domain": [
      "+.push.apple.com",
      "+.mijia.cloud",
      "dlg.io.mi.com"
    ],
    "skip-dst-address": [
      "0.0.0.0/8",
      "10.0.0.0/8",
      "100.64.0.0/10",
      "127.0.0.0/8",
      "169.254.0.0/16",
      "172.16.0.0/12",
      "192.168.0.0/16",
      "224.0.0.0/4"
    ]
  };

  config["ntp"] = {
    "enable": true,
    "write-to-system": false,
    "server": "time.apple.com",
    "port": 123,
    "interval": 30
  };

  function toUtf8Bytes(str) {
    const bytes = [];
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      if (c < 0x80) {
        bytes.push(c);
      } else if (c < 0x800) {
        bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
        const c2 = str.charCodeAt(++i);
        const cp = 0x10000 + (((c & 0x3ff) << 10) | (c2 & 0x3ff));
        bytes.push(
          0xf0 | (cp >> 18),
          0x80 | ((cp >> 12) & 0x3f),
          0x80 | ((cp >> 6) & 0x3f),
          0x80 | (cp & 0x3f)
        );
      } else {
        bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      }
    }
    return bytes;
  }

  function base64Encode(str) {
    const table = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    const bytes = toUtf8Bytes(str);
    let out = "";
    for (let i = 0; i < bytes.length; i += 3) {
      const b1 = bytes[i];
      const hasB2 = i + 1 < bytes.length;
      const hasB3 = i + 2 < bytes.length;
      const b2 = hasB2 ? bytes[i + 1] : 0;
      const b3 = hasB3 ? bytes[i + 2] : 0;
      const n = (b1 << 16) | (b2 << 8) | b3;
      out += table[(n >> 18) & 63];
      out += table[(n >> 12) & 63];
      out += hasB2 ? table[(n >> 6) & 63] : "=";
      out += hasB3 ? table[n & 63] : "=";
    }
    return out;
  }

  function makeSvgUri(body) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${body}</svg>`;
    return "data:image/svg+xml;base64," + base64Encode(svg);
  }

  const builtinIcons = {
    "广告拦截": makeSvgUri(
      '<defs><linearGradient id="adb" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#EF4444"/><stop offset="100%" stop-color="#F97316"/></linearGradient></defs>' +
      '<rect width="64" height="64" rx="14" fill="url(#adb)"/>' +
      '<path d="M32 13l16 6v13c0 10-7 17-16 20-9-3-16-10-16-20V19l16-6z" fill="none" stroke="#fff" stroke-width="4" stroke-linejoin="round"/>' +
      '<path d="M23 23l18 18" stroke="#fff" stroke-width="4" stroke-linecap="round"/>'
    ),
    "国内直连": makeSvgUri(
      '<rect width="64" height="64" rx="14" fill="#DC2626"/>' +
      '<path d="M16 32l16-14 16 14" fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M21 30v17h22V30" fill="none" stroke="#fff" stroke-width="4" stroke-linejoin="round"/>' +
      '<rect x="28" y="36" width="8" height="11" rx="1" fill="#fff"/>'
    ),
    "TikTok": makeSvgUri(
      '<rect width="64" height="64" rx="14" fill="#111111"/>' +
      '<path d="M37 14v23a8.5 8.5 0 1 1-6-8.1v5.8a3.2 3.2 0 1 0 2 3V14h4c.7 4.7 4.3 8.3 9 9v4.5c-3.5 0-6.7-1.2-9-3.3z" transform="translate(-2,-1.5)" fill="#25F4EE"/>' +
      '<path d="M37 14v23a8.5 8.5 0 1 1-6-8.1v5.8a3.2 3.2 0 1 0 2 3V14h4c.7 4.7 4.3 8.3 9 9v4.5c-3.5 0-6.7-1.2-9-3.3z" transform="translate(2,1.5)" fill="#FE2C55"/>' +
      '<path d="M37 14v23a8.5 8.5 0 1 1-6-8.1v5.8a3.2 3.2 0 1 0 2 3V14h4c.7 4.7 4.3 8.3 9 9v4.5c-3.5 0-6.7-1.2-9-3.3z" fill="#fff"/>'
    ),
    "Twitter": makeSvgUri(
      '<rect x="1" y="1" width="62" height="62" rx="13" fill="#0F1419" stroke="#2F3336" stroke-width="2"/>' +
      '<path d="M45 16L19 48" stroke="#fff" stroke-width="4.5" stroke-linecap="round"/>' +
      '<polygon points="17,16 26,16 47,48 38,48" fill="#fff"/>' +
      '<polygon points="21.5,19 25.5,19 42.5,45 38.5,45" fill="#0F1419"/>'
    ),
    "Gemini": makeSvgUri(
      '<defs><linearGradient id="gm" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1A73E8"/><stop offset="55%" stop-color="#6B4CE6"/><stop offset="100%" stop-color="#A142F4"/></linearGradient></defs>' +
      '<rect width="64" height="64" rx="14" fill="url(#gm)"/>' +
      '<path d="M32 10c1.6 13.4 8.6 20.4 22 22-13.4 1.6-20.4 8.6-22 22-1.6-13.4-8.6-20.4-22-22 13.4-1.6 20.4-8.6 22-22z" fill="#fff"/>'
    ),
    "YouTube": makeSvgUri(
      '<rect width="64" height="64" rx="14" fill="#FF0000"/>' +
      '<polygon points="25,20 25,44 46,32" fill="#fff"/>'
    ),
    "ChatGPT": makeSvgUri(
      '<rect width="64" height="64" rx="14" fill="#10A37F"/>' +
      '<g fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">' +
      '<polygon points="32,14 47.6,23 47.6,41 32,50 16.4,41 16.4,23"/>' +
      '<polygon points="32,22 40.7,27 40.7,37 32,42 23.3,37 23.3,27"/>' +
      '<path d="M32 14v8M47.6 23l-6.9 4M47.6 41l-6.9-4M32 50v-8M16.4 41l6.9-4M16.4 23l6.9 4"/>' +
      '</g>'
    ),
    "Telegram": makeSvgUri(
      '<rect width="64" height="64" rx="14" fill="#2AABEE"/>' +
      '<path d="M49 17L13 31c-2 .8-2 2.1-.3 2.7l9.2 2.9 21.3-13.4c1-.6 1.9-.3 1.2.4L27.1 39.2l-.7 9.5c1 0 1.4-.5 2-1l4.9-4.7 10.2 7.5c1.9 1 3.2.5 3.7-1.7L53 19.9c.5-2.4-1-3.7-4-2.9z" fill="#fff"/>'
    ),
    "FluxDown": makeSvgUri(
      '<defs><linearGradient id="fd" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#2563EB"/><stop offset="100%" stop-color="#06B6D4"/></linearGradient></defs>' +
      '<rect width="64" height="64" rx="14" fill="url(#fd)"/>' +
      '<path d="M32 14v23m0 0l-10-10m10 10l10-10M17 47h30" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>'
    ),
    "Instagram": makeSvgUri(
      '<defs><linearGradient id="ig" x1="0" y1="1" x2="1" y2="0"><stop offset="0%" stop-color="#F58529"/><stop offset="45%" stop-color="#DD2A7B"/><stop offset="75%" stop-color="#8134AF"/><stop offset="100%" stop-color="#515BD4"/></linearGradient></defs>' +
      '<rect width="64" height="64" rx="14" fill="url(#ig)"/>' +
      '<rect x="15" y="15" width="34" height="34" rx="9.5" fill="none" stroke="#fff" stroke-width="4"/>' +
      '<circle cx="32" cy="32" r="7.5" fill="none" stroke="#fff" stroke-width="4"/>' +
      '<circle cx="42" cy="22" r="2.5" fill="#fff"/>'
    ),
    "Google Photos": makeSvgUri(
      '<rect x="1" y="1" width="62" height="62" rx="13" fill="#fff" stroke="#E5E7EB" stroke-width="2"/>' +
      '<path d="M13 32a9.5 9.5 0 0 1 19 0z" fill="#EA4335"/>' +
      '<path d="M32 13a9.5 9.5 0 0 1 0 19z" fill="#FBBC04"/>' +
      '<path d="M51 32a9.5 9.5 0 0 1-19 0z" fill="#34A853"/>' +
      '<path d="M32 51a9.5 9.5 0 0 1 0-19z" fill="#4285F4"/>'
    ),
    "Chrome": makeSvgUri(
      '<defs><clipPath id="chr"><circle cx="32" cy="32" r="25"/></clipPath></defs>' +
      '<rect x="1" y="1" width="62" height="62" rx="13" fill="#fff" stroke="#E5E7EB" stroke-width="2"/>' +
      '<g clip-path="url(#chr)">' +
      '<rect width="64" height="64" fill="#34A853"/>' +
      '<path d="M32 32L21.17 38.25L-3.83 -5.05H64V19.5H32Z" fill="#EA4335"/>' +
      '<path d="M32 32V19.5H64V82H17.83L42.83 38.25Z" fill="#FBBC05"/>' +
      '</g>' +
      '<circle cx="32" cy="32" r="12.5" fill="#fff"/>' +
      '<circle cx="32" cy="32" r="9.5" fill="#4285F4"/>'
    ),
    "美国": makeSvgUri(
      '<defs><clipPath id="us"><rect width="64" height="64" rx="14"/></clipPath></defs>' +
      '<g clip-path="url(#us)">' +
      '<rect width="64" height="64" fill="#fff"/>' +
      '<path d="M0 4h64M0 14h64M0 24h64M0 34h64M0 44h64M0 54h64M0 62h64" stroke="#B22234" stroke-width="5"/>' +
      '<rect width="32" height="34" fill="#3C3B6E"/>' +
      '<circle cx="9" cy="9" r="2.2" fill="#fff"/><circle cx="17" cy="9" r="2.2" fill="#fff"/><circle cx="25" cy="9" r="2.2" fill="#fff"/>' +
      '<circle cx="13" cy="17" r="2.2" fill="#fff"/><circle cx="21" cy="17" r="2.2" fill="#fff"/>' +
      '<circle cx="9" cy="25" r="2.2" fill="#fff"/><circle cx="17" cy="25" r="2.2" fill="#fff"/><circle cx="25" cy="25" r="2.2" fill="#fff"/>' +
      '</g>'
    ),
    "日本": makeSvgUri(
      '<rect x="1" y="1" width="62" height="62" rx="13" fill="#fff" stroke="#E5E7EB" stroke-width="2"/>' +
      '<circle cx="32" cy="32" r="14" fill="#BC002D"/>'
    ),
    "香港": makeSvgUri(
      '<rect width="64" height="64" rx="14" fill="#DE2910"/>' +
      '<g fill="#fff" transform="translate(32,32)">' +
      '<ellipse cx="0" cy="-10" rx="4" ry="8"/>' +
      '<ellipse cx="0" cy="-10" rx="4" ry="8" transform="rotate(72)"/>' +
      '<ellipse cx="0" cy="-10" rx="4" ry="8" transform="rotate(144)"/>' +
      '<ellipse cx="0" cy="-10" rx="4" ry="8" transform="rotate(216)"/>' +
      '<ellipse cx="0" cy="-10" rx="4" ry="8" transform="rotate(288)"/>' +
      '<circle r="3.5" fill="#DE2910"/>' +
      '</g>'
    ),
    "台湾": makeSvgUri(
      '<rect width="64" height="64" rx="14" fill="#FE0000"/>' +
      '<rect width="32" height="32" rx="4" fill="#000095"/>' +
      '<circle cx="16" cy="16" r="6.5" fill="#fff"/>' +
      '<circle cx="16" cy="16" r="4.2" fill="#000095"/>' +
      '<circle cx="16" cy="16" r="3.2" fill="#fff"/>'
    ),
    "新加坡": makeSvgUri(
      '<rect x="1" y="1" width="62" height="62" rx="13" fill="#fff" stroke="#E5E7EB" stroke-width="2"/>' +
      '<path d="M1 14a13 13 0 0 1 13-13h36a13 13 0 0 1 13 13v18H1z" fill="#EF3340"/>' +
      '<circle cx="21" cy="17" r="7.5" fill="#fff"/>' +
      '<circle cx="24" cy="17" r="6.5" fill="#EF3340"/>' +
      '<circle cx="31" cy="13" r="1.7" fill="#fff"/>' +
      '<circle cx="35" cy="17" r="1.7" fill="#fff"/>' +
      '<circle cx="33" cy="22" r="1.7" fill="#fff"/>' +
      '<circle cx="27" cy="22" r="1.7" fill="#fff"/>' +
      '<circle cx="26" cy="17" r="1.7" fill="#fff"/>'
    ),
    "_auto": makeSvgUri(
      '<rect width="64" height="64" rx="14" fill="#F59E0B"/>' +
      '<path d="M35 12L17 35h13l-2 17 19-24H34l1-16z" fill="#fff"/>'
    ),
    "_failover": makeSvgUri(
      '<rect width="64" height="64" rx="14" fill="#0284C7"/>' +
      '<path d="M32 13l16 6v13c0 10-7 17-16 20-9-3-16-10-16-20V19l16-6z" fill="none" stroke="#fff" stroke-width="4" stroke-linejoin="round"/>' +
      '<path d="M24 32l6 6 11-11" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>'
    ),
    "_select": makeSvgUri(
      '<rect width="64" height="64" rx="14" fill="#3B82F6"/>' +
      '<path d="M18 22h28M18 42h28" stroke="#fff" stroke-width="4" stroke-linecap="round"/>' +
      '<circle cx="26" cy="22" r="4.5" fill="#fff"/>' +
      '<circle cx="38" cy="42" r="4.5" fill="#fff"/>'
    ),
    "_airport": makeSvgUri(
      '<rect width="64" height="64" rx="14" fill="#475569"/>' +
      '<rect x="16" y="16" width="32" height="10" rx="3" fill="#fff"/>' +
      '<rect x="16" y="30" width="32" height="10" rx="3" fill="#fff"/>' +
      '<rect x="16" y="44" width="32" height="7" rx="3" fill="#CBD5E1"/>'
    )
  };

  function getGroupIcon(name) {
    return builtinIcons[name];
  }

  function mergeObj(base, extra) {
    const out = {};
    let k;
    if (base && typeof base === "object") {
      for (k in base) {
        if (Object.prototype.hasOwnProperty.call(base, k)) {
          out[k] = base[k];
        }
      }
    }
    if (extra && typeof extra === "object") {
      for (k in extra) {
        if (Object.prototype.hasOwnProperty.call(extra, k)) {
          out[k] = extra[k];
        }
      }
    }
    return out;
  }

  const rawProxiesInput = Array.isArray(config["proxies"]) ? config["proxies"] : [];
  const originalProxies = [];
  const usedProxyNames = {};

  rawProxiesInput.forEach((proxy) => {
    if (!proxy || typeof proxy !== "object") return;
    if (!proxy.name || !proxy.type || !proxy.server) return;

    let cleanName = String(proxy.name).replace(/[\r\n]+/g, " ").trim();
    if (!cleanName) return;

    if (usedProxyNames[cleanName]) {
      let idx = 2;
      while (usedProxyNames[cleanName + " #" + idx]) {
        idx++;
      }
      cleanName = cleanName + " #" + idx;
    }
    usedProxyNames[cleanName] = true;
    proxy.name = cleanName;

    if (proxy.udp === undefined) {
      proxy.udp = true;
    }
    originalProxies.push(proxy);
  });

  config["proxies"] = originalProxies;

  const infoKeywordCore =
    "官网|网址|域名|发布页|防失联|备用|套餐|流量|剩余|到期|过期|重置|续费|通知|公告|客服|群组|频道|异常|失联|订阅|说明|邀请|返利|维护|教程|充值|expire|traffic";

  const infoNodePattern = new RegExp("(" + infoKeywordCore + ")", "i");
  const infoNodeExcludeFilter = "(?i)(" + infoKeywordCore + ")";

  const providerNames =
    config["proxy-providers"] && typeof config["proxy-providers"] === "object"
      ? Object.keys(config["proxy-providers"])
      : [];

  providerNames.forEach((key) => {
    const provider = config["proxy-providers"][key];
    if (provider && typeof provider === "object") {
      if (!provider["health-check"] || typeof provider["health-check"] !== "object") {
        provider["health-check"] = {
          "enable": true,
          "url": "http://www.gstatic.com/generate_204",
          "interval": 300,
          "timeout": 2500,
          "lazy": true
        };
      } else {
        if (provider["health-check"]["enable"] === undefined) {
          provider["health-check"]["enable"] = true;
        }
        if (
          !provider["health-check"]["url"] ||
          provider["health-check"]["url"] === "https://www.gstatic.com/generate_204"
        ) {
          provider["health-check"]["url"] = "http://www.gstatic.com/generate_204";
        }
        if (
          provider["health-check"]["timeout"] === undefined ||
          provider["health-check"]["timeout"] > 2500
        ) {
          provider["health-check"]["timeout"] = 2500;
        }
        if (provider["health-check"]["lazy"] === undefined) {
          provider["health-check"]["lazy"] = true;
        }
      }

      if (!provider["exclude-filter"]) {
        provider["exclude-filter"] = infoNodeExcludeFilter;
      } else if (String(provider["exclude-filter"]).indexOf("官网|网址|域名") === -1) {
        provider["exclude-filter"] = provider["exclude-filter"] + "`" + infoNodeExcludeFilter;
      }
    }
  });

  const rawProxyNames = [];
  originalProxies.forEach((proxy) => {
    if (proxy && proxy.name) {
      rawProxyNames.push(proxy.name);
    }
  });

  const filteredProxyNames = rawProxyNames.filter(
    (name) => !infoNodePattern.test(String(name))
  );

  const proxyNames = filteredProxyNames.length > 0
    ? filteredProxyNames
    : rawProxyNames;

  const proxyNameSet = {};
  proxyNames.forEach((name) => {
    proxyNameSet[name] = true;
  });

  const originalGroups = Array.isArray(config["proxy-groups"])
    ? config["proxy-groups"]
    : [];

  const managedGroups = {
    "GLOBAL": true,
    "广告拦截": true,
    "国内直连": true,
    "TikTok": true,
    "Chrome": true,
    "Gemini": true,
    "Twitter": true,
    "YouTube": true,
    "ChatGPT": true,
    "Telegram": true,
    "FluxDown": true,
    "Instagram": true,
    "Google Photos": true,
    "美国": true,
    "日本": true,
    "香港": true,
    "台湾": true,
    "新加坡": true
  };

  const builtinTargets = {
    "DIRECT": true,
    "REJECT": true,
    "REJECT-DROP": true,
    "PASS": true,
    "COMPATIBLE": true,
    "GLOBAL": true
  };

  function isAutoSelectGroup(name) {
    if (!name) return false;
    return (
      /自动选择/i.test(name) ||
      /auto[\s_-]*select/i.test(name) ||
      /auto[\s_-]*test/i.test(name) ||
      /测速/i.test(name) ||
      /最低延迟/i.test(name)
    );
  }

  function isFailoverGroup(name) {
    if (!name) return false;
    return (
      /故障转移/i.test(name) ||
      /failover/i.test(name) ||
      /fallback/i.test(name) ||
      /自动切换/i.test(name)
    );
  }

  function isMainSelectorGroup(name) {
    if (!name) return false;
    return (
      /节点选择/i.test(name) ||
      /手动选择/i.test(name) ||
      /手动切换/i.test(name) ||
      /代理选择/i.test(name) ||
      /^proxy$/i.test(name.trim()) ||
      /^select$/i.test(name.trim())
    );
  }

  function isAllNodeName(name) {
    if (!name) return false;
    return (
      /全部节点/i.test(name) ||
      /所有节点/i.test(name) ||
      /^全部$/i.test(name.trim()) ||
      /^节点$/i.test(name.trim()) ||
      /all[\s_-]*nodes?/i.test(name) ||
      /all[\s_-]*proxies?/i.test(name)
    );
  }

  function uniqueList(list) {
    const seen = {};
    const result = [];
    list.forEach((item) => {
      if (item && !seen[item]) {
        seen[item] = true;
        result.push(item);
      }
    });
    return result;
  }

  const fastUrlTestOpts = {
    "url": "http://www.gstatic.com/generate_204",
    "interval": 300,
    "timeout": 2500,
    "tolerance": 30,
    "lazy": true,
    "max-failed-times": 2,
    "expected-status": 204
  };

  function createAutoTestGroup(name) {
    if (proxyNames.length > 0) {
      return mergeObj({
        "name": name,
        "type": "url-test",
        "proxies": proxyNames.slice(),
        "icon": builtinIcons["_auto"]
      }, fastUrlTestOpts);
    }
    if (providerNames.length > 0) {
      return mergeObj({
        "name": name,
        "type": "url-test",
        "use": providerNames.slice(),
        "icon": builtinIcons["_auto"]
      }, fastUrlTestOpts);
    }
    return {
      "name": name,
      "type": "select",
      "proxies": ["REJECT"],
      "icon": builtinIcons["_auto"]
    };
  }

  const hasExactAutoGroup = originalGroups.some((g) => g && g.name === "自动选择");
  const hasExactMainGroup = originalGroups.some((g) => g && g.name === "节点选择");

  const candidatePreservedGroups = [];
  const preservedGroupNameSet = {};
  const renamedMap = {};
  let autoGroupCreated = false;
  let mainGroupCreated = false;

  originalGroups.forEach((group) => {
    if (!group || !group.name || managedGroups[group.name]) return;

    const isAuto = isAutoSelectGroup(group.name);
    const isFailover = isFailoverGroup(group.name);
    const isMainSel = isMainSelectorGroup(group.name);
    const isAll = isAllNodeName(group.name);

    if (!isAuto && !isFailover && !isMainSel && !isAll) return;

    if (isAuto) {
      if (autoGroupCreated || (hasExactAutoGroup && group.name !== "自动选择")) {
        renamedMap[group.name] = "自动选择";
        return;
      }
      if (group.name !== "自动选择" && !hasExactAutoGroup) {
        renamedMap[group.name] = "自动选择";
      }
      autoGroupCreated = true;
      candidatePreservedGroups.push(createAutoTestGroup("自动选择"));
      preservedGroupNameSet["自动选择"] = true;
      return;
    }

    const copied = JSON.parse(JSON.stringify(group));
    delete copied["hidden"];

    if (isMainSel) {
      if (copied.name !== "节点选择" && !hasExactMainGroup && !mainGroupCreated) {
        renamedMap[copied.name] = "节点选择";
        copied.name = "节点选择";
      }
      if (copied.name === "节点选择") {
        mainGroupCreated = true;
      }
      copied["type"] = "select";
      copied["icon"] = builtinIcons["_select"];
    } else if (isFailover) {
      copied["icon"] = builtinIcons["_failover"];
    } else {
      copied["icon"] = builtinIcons["_airport"];
    }

    candidatePreservedGroups.push(copied);
    preservedGroupNameSet[copied.name] = true;
  });

  if (!preservedGroupNameSet["自动选择"]) {
    candidatePreservedGroups.push(createAutoTestGroup("自动选择"));
    preservedGroupNameSet["自动选择"] = true;
  }

  if (!preservedGroupNameSet["节点选择"]) {
    const mainGroup = {
      "name": "节点选择",
      "type": "select",
      "proxies": proxyNames.length > 0
        ? ["自动选择"].concat(proxyNames)
        : (providerNames.length > 0 ? ["自动选择"] : ["REJECT"]),
      "icon": builtinIcons["_select"]
    };
    if (proxyNames.length === 0 && providerNames.length > 0) {
      mainGroup["use"] = providerNames.slice();
    }
    candidatePreservedGroups.push(mainGroup);
    preservedGroupNameSet["节点选择"] = true;
  }

  const regionOrder = ["美国", "日本", "香港", "台湾", "新加坡"];

  function codeBoundary(codes) {
    return new RegExp("(?:^|[^a-zA-Z])(?:" + codes.join("|") + ")(?:[^a-zA-Z]|$)", "i");
  }

  const regionPatterns = {
    "美国": [
      /🇺🇸/, /美国/, /美区/, /美[东西南北]/, /洛杉矶/, /圣何塞/, /西雅图/, /硅谷/, /纽约/, /芝加哥/, /达拉斯/, /凤凰城/, /阿什本/,
      /United\s*States/i, /America/i,
      /Los\s*Angeles/i, /San\s*Jose/i, /New\s*York/i, /Seattle/i, /Silicon\s*Valley/i,
      /Chicago/i, /Dallas/i, /Ashburn/i, /Phoenix/i,
      codeBoundary(["US", "USA", "LAX", "SFO", "JFK", "SJC", "SEA", "ORD", "DFW", "IAD", "EWR", "ATL", "MIA", "PHX"])
    ],
    "日本": [
      /🇯🇵/, /日本/, /日区/, /东京/, /大阪/, /埼玉/, /名古屋/, /福冈/,
      /Japan/i, /Tokyo/i, /Osaka/i,
      codeBoundary(["JP", "JPN", "NRT", "HND", "KIX", "CTS", "FUK", "TYO", "OSA"])
    ],
    "香港": [
      /🇭🇰/, /香港/, /港区/, /广港/, /深港/, /沪港/, /港\d+/,
      /Hong\s*Kong/i, /HongKong/i,
      codeBoundary(["HK", "HKG"])
    ],
    "台湾": [
      /🇹🇼/, /台湾/, /台灣/, /台区/, /台北/, /臺北/, /新北/, /高雄/, /台中/, /彰化/,
      /Taiwan/i, /Taipei/i, /Kaohsiung/i, /Taichung/i,
      codeBoundary(["TW", "TWN", "TPE", "KHH", "TSA"])
    ],
    "新加坡": [
      /🇸🇬/, /新加坡/, /狮城/, /獅城/, /坡县/, /星洲/,
      /Singapore/i,
      codeBoundary(["SG", "SGP", "SIN", "XSP"])
    ]
  };

  const regionFilterPatterns = {
    "美国": "(?i)(🇺🇸|美国|美区|美[东西南北]|洛杉矶|圣何塞|西雅图|硅谷|纽约|芝加哥|达拉斯|凤凰城|阿什本|United\\s*States|America|Los\\s*Angeles|San\\s*Jose|New\\s*York|Seattle|Silicon\\s*Valley|Chicago|Dallas|Ashburn|Phoenix|(?:^|[^a-zA-Z])(?:US|USA|LAX|SFO|JFK|SJC|SEA|ORD|DFW|IAD|EWR|ATL|MIA|PHX)(?:[^a-zA-Z]|$))",
    "日本": "(?i)(🇯🇵|日本|日区|东京|大阪|埼玉|名古屋|福冈|Japan|Tokyo|Osaka|(?:^|[^a-zA-Z])(?:JP|JPN|NRT|HND|KIX|CTS|FUK|TYO|OSA)(?:[^a-zA-Z]|$))",
    "香港": "(?i)(🇭🇰|香港|港区|广港|深港|沪港|港\\d+|Hong\\s*Kong|HongKong|(?:^|[^a-zA-Z])(?:HK|HKG)(?:[^a-zA-Z]|$))",
    "台湾": "(?i)(🇹🇼|台湾|台灣|台区|台北|臺北|新北|高雄|台中|彰化|Taiwan|Taipei|Kaohsiung|Taichung|(?:^|[^a-zA-Z])(?:TW|TWN|TPE|KHH|TSA)(?:[^a-zA-Z]|$))",
    "新加坡": "(?i)(🇸🇬|新加坡|狮城|獅城|坡县|星洲|Singapore|(?:^|[^a-zA-Z])(?:SG|SGP|SIN|XSP)(?:[^a-zA-Z]|$))"
  };

  const regionNodes = {
    "美国": [],
    "日本": [],
    "香港": [],
    "台湾": [],
    "新加坡": []
  };

  proxyNames.forEach((name) => {
    for (let r = 0; r < regionOrder.length; r++) {
      const region = regionOrder[r];
      const patterns = regionPatterns[region];
      let matched = false;
      for (let i = 0; i < patterns.length; i++) {
        if (patterns[i].test(String(name))) {
          regionNodes[region].push(name);
          matched = true;
          break;
        }
      }
      if (matched) break;
    }
  });

  const regionGroups = [];
  const availableRegionSet = {};

  regionOrder.forEach((region) => {
    const nodes = regionNodes[region];
    let group = null;

    if (nodes && nodes.length > 0) {
      group = mergeObj({
        "name": region,
        "type": "url-test",
        "proxies": nodes
      }, fastUrlTestOpts);
    } else if (proxyNames.length === 0 && providerNames.length > 0) {
      group = mergeObj({
        "name": region,
        "type": "url-test",
        "use": providerNames.slice(),
        "filter": regionFilterPatterns[region]
      }, fastUrlTestOpts);
    }

    if (!group) return;

    const icon = getGroupIcon(region);
    if (icon) group["icon"] = icon;

    regionGroups.push(group);
    availableRegionSet[region] = true;
  });

  const availableRegions = regionGroups.map((g) => g.name);

  const activeManagedSet = {
    "广告拦截": true,
    "国内直连": true,
    "TikTok": true,
    "Chrome": true,
    "Gemini": true,
    "Twitter": true,
    "YouTube": true,
    "ChatGPT": true,
    "Telegram": true,
    "FluxDown": true,
    "Instagram": true,
    "Google Photos": true
  };
  availableRegions.forEach((region) => {
    activeManagedSet[region] = true;
  });

  const draftPreservedGroups = [];
  const activePreservedSet = {};

  candidatePreservedGroups.forEach((group) => {
    const rawGroupProxies = Array.isArray(group.proxies) ? group.proxies : [];
    const hasUse = Array.isArray(group.use) && group.use.length > 0;
    if (rawGroupProxies.length === 0 && !hasUse) return;

    const mapped = rawGroupProxies
      .map((item) => renamedMap[item] || item)
      .filter((item) => {
        if (!item || item === group.name) return false;
        return (
          proxyNameSet[item] ||
          builtinTargets[item] ||
          preservedGroupNameSet[item] ||
          activeManagedSet[item]
        );
      });

    if (isMainSelectorGroup(group.name) && (proxyNames.length > 0 || providerNames.length > 0)) {
      group.proxies = uniqueList(
        ["自动选择"]
          .concat(availableRegions)
          .concat(mapped)
          .concat(proxyNames)
      );
    } else if (mapped.length > 0 || !hasUse) {
      group.proxies = uniqueList(mapped);
    }

    if ((Array.isArray(group.proxies) && group.proxies.length > 0) || hasUse) {
      draftPreservedGroups.push(group);
      activePreservedSet[group.name] = true;
    }
  });

  const finalPreservedGroups = [];
  draftPreservedGroups.forEach((group) => {
    const hasUse = Array.isArray(group.use) && group.use.length > 0;
    if (Array.isArray(group.proxies)) {
      group.proxies = group.proxies.filter((item) => {
        if (!item || item === group.name) return false;
        return (
          proxyNameSet[item] ||
          builtinTargets[item] ||
          activePreservedSet[item] ||
          activeManagedSet[item]
        );
      });
    }
    if ((Array.isArray(group.proxies) && group.proxies.length > 0) || hasUse) {
      finalPreservedGroups.push(group);
    }
  });

  function getPreservedRank(group) {
    if (!group || !group.name) return 99;
    if (group.name === "节点选择") return 1;
    if (isMainSelectorGroup(group.name)) return 2;
    if (group.name === "自动选择") return 3;
    if (isFailoverGroup(group.name)) return 4;
    return 5;
  }

  finalPreservedGroups.sort((a, b) => getPreservedRank(a) - getPreservedRank(b));

  const geositeBaseURL =
    "https://testingcf.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@meta/geo/geosite/";
  const geoipBaseURL =
    "https://testingcf.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@meta/geo/geoip/";

  function createDomainProvider(filename) {
    return {
      "type": "http",
      "behavior": "domain",
      "format": "mrs",
      "url": geositeBaseURL + filename,
      "path": "./rules/geosite-" + filename,
      "interval": 86400
    };
  }

  function createIpProvider(filename) {
    return {
      "type": "http",
      "behavior": "ipcidr",
      "format": "mrs",
      "url": geoipBaseURL + filename,
      "path": "./rules/geoip-" + filename,
      "interval": 86400
    };
  }

  config["rule-providers"] = {
    "TikTok":        createDomainProvider("tiktok.mrs"),
    "Twitter":       createDomainProvider("twitter.mrs"),
    "Gemini":        createDomainProvider("google-gemini.mrs"),
    "YouTube":       createDomainProvider("youtube.mrs"),
    "ChatGPT":       createDomainProvider("openai.mrs"),
    "Telegram":      createDomainProvider("telegram.mrs"),
    "Instagram":     createDomainProvider("instagram.mrs"),
    "PrivateDomain": createDomainProvider("private.mrs"),
    "CNDomain":      createDomainProvider("cn.mrs"),
    "TelegramIP":    createIpProvider("telegram.mrs"),
    "PrivateIP":     createIpProvider("private.mrs"),
    "CNIP":          createIpProvider("cn.mrs")
  };

  const hasValidProxies = proxyNames.length > 0 || providerNames.length > 0;
  const preservedNames = finalPreservedGroups.map((g) => g.name);

  function buildServiceProxies(preferredTargets, defaultToPreferred) {
    if (!hasValidProxies) {
      return ["REJECT"];
    }

    const preferredAvailable = [];
    if (Array.isArray(preferredTargets)) {
      preferredTargets.forEach((candidate) => {
        if (
          availableRegionSet[candidate] ||
          candidate === "自动选择" ||
          candidate === "国内直连"
        ) {
          preferredAvailable.push(candidate);
        }
      });
    }

    const orderedHead = (defaultToPreferred && preferredAvailable.length > 0)
      ? preferredAvailable.concat(["节点选择"])
      : ["节点选择"].concat(preferredAvailable);

    return uniqueList(
      orderedHead
        .concat(availableRegions)
        .concat(["自动选择"])
        .concat(preservedNames)
        .concat(["国内直连"])
        .concat(proxyNames)
        .concat(["REJECT"])
    );
  }

  function createBusinessGroup(name, preferredTargets, defaultToPreferred) {
    const group = {
      "name": name,
      "type": "select",
      "proxies": buildServiceProxies(preferredTargets, Boolean(defaultToPreferred))
    };
    const icon = getGroupIcon(name);
    if (icon) group["icon"] = icon;
    return group;
  }

  const businessGroups = [
    createBusinessGroup("TikTok",        ["美国", "日本", "新加坡", "台湾"], true),
    createBusinessGroup("Chrome",        ["自动选择", "香港", "新加坡", "日本", "美国", "台湾", "国内直连"]),
    createBusinessGroup("Gemini",        ["美国", "日本", "新加坡", "台湾"], true),
    createBusinessGroup("Twitter",       ["香港", "新加坡", "日本", "美国"]),
    createBusinessGroup("YouTube",       ["香港", "台湾", "新加坡", "日本", "美国"]),
    createBusinessGroup("ChatGPT",       ["美国", "日本", "新加坡", "台湾"], true),
    createBusinessGroup("Telegram",      ["新加坡", "香港", "日本", "台湾", "美国"]),
    createBusinessGroup("FluxDown",      ["自动选择", "香港", "新加坡", "日本", "美国", "国内直连"]),
    createBusinessGroup("Instagram",     ["香港", "新加坡", "日本", "美国"]),
    createBusinessGroup("Google Photos", ["日本", "新加坡", "美国", "台湾", "香港"])
  ].sort((a, b) => a.name.length - b.name.length);

  const adBlockGroup = {
    "name": "广告拦截",
    "type": "select",
    "proxies": ["REJECT", "REJECT-DROP", "DIRECT"],
    "icon": getGroupIcon("广告拦截")
  };

  const domesticDirectGroup = {
    "name": "国内直连",
    "type": "select",
    "proxies": ["DIRECT"],
    "icon": getGroupIcon("国内直连")
  };

  config["proxy-groups"] = finalPreservedGroups
    .concat(businessGroups)
    .concat(regionGroups)
    .concat([adBlockGroup, domesticDirectGroup]);

  const adBlockExactDomains = [
    "cm.bilibili.com",
    "ads.zhihu.com",
    "sugar.zhihu.com",
    "adimg.uve.weibo.com",
    "ads.weibocdn.com",
    "iadmusicmat.music.126.net",
    "iadmat.nosdn.127.net",
    "nex.163.com",
    "mi.gdt.qq.com",
    "v.gdt.qq.com",
    "c.gdt.qq.com",
    "t.gdt.qq.com",
    "win.gdt.qq.com",
    "pgdt.gtimg.cn",
    "adsmind.gdtimg.com",
    "qzs.gdtimg.com",
    "adsfile.qq.com",
    "adping.qq.com",
    "adpm.app.qq.com",
    "ad.qq.com",
    "l.qq.com",
    "mobads.baidu.com",
    "mobads-logs.baidu.com",
    "mobads-pre-config.cdn.bcebos.com",
    "cpro.baidustatic.com",
    "cpro.baidu.com",
    "pos.baidu.com",
    "eclick.baidu.com",
    "nadvideo2.baidu.com",
    "duclick.baidu.com",
    "union.baidu.com",
    "atanx.alicdn.com",
    "afp.alicdn.com",
    "adashx.m.taobao.com",
    "adashxgc.ut.taobao.com",
    "h-adashx.ut.taobao.com",
    "adashbc.ut.taobao.com",
    "ad.toutiao.com",
    "pangolin.snssdk.com",
    "toblog.ctobsnssdk.com",
    "open.e.kuaishou.com",
    "sdkconfig.ad.xiaomi.com",
    "sdkconfig.ad.intl.xiaomi.com",
    "ad.xiaomi.com",
    "ad1.xiaomi.com",
    "ad.mi.com",
    "adx.ads.heytapmobi.com",
    "adx.ads.oppomobile.com",
    "ads.vivo.com.cn",
    "adreq.vivo.com.cn",
    "adlog.vivo.com.cn",
    "open.ads.huawei.com",
    "adservice.google.com",
    "ads.youtube.com",
    "ads-api.twitter.com",
    "static.ads-twitter.com",
    "ads.x.com",
    "ads.tiktok.com",
    "ads-sg.tiktok.com",
    "analytics.tiktok.com",
    "an.facebook.com",
    "ads.linkedin.com",
    "ads.reddit.com",
    "alb.reddit.com",
    "ads.pinterest.com",
    "ads.msn.com",
    "bat.bing.com",
    "unityads.unity3d.com",
    "iadsdk.apple.com",
    "advertising.apple.com",
    "metrics.icloud.com",
    "telemetry.mozilla.org",
    "incoming.telemetry.mozilla.org",
    "telemetry.microsoft.com",
    "watson.telemetry.microsoft.com",
    "vortex.data.microsoft.com"
  ];

  const adBlockSuffixDomains = [
    "pangolin-sdk-toutiao.com",
    "pangolin-sdk-toutiao-b.com",
    "pangolin-sdk-toutiao1.com",
    "pglstatp-toutiao.com",
    "tanx.com",
    "alimama.com",
    "adukwai.com",
    "sigmob.cn",
    "sigmob.com",
    "anythinktech.com",
    "toponad.com",
    "beizi.biz",
    "adscope.com",
    "doubleclick.net",
    "googlesyndication.com",
    "googleadservices.com",
    "ads-twitter.com",
    "amazon-adsystem.com",
    "aaxads.com",
    "criteo.com",
    "criteo.net",
    "taboola.com",
    "outbrain.com",
    "applovin.com",
    "applvn.com",
    "vungle.com",
    "chartboost.com",
    "adcolony.com",
    "inmobi.com",
    "pubmatic.com",
    "rubiconproject.com",
    "openx.net",
    "casalemedia.com",
    "adnxs.com",
    "adsrvr.org",
    "bidswitch.net",
    "smaato.net",
    "adform.net",
    "serving-sys.com",
    "ironsource.mobi",
    "supersonicads.com"
  ];

  const adBlockRegexes = [
    "^(?:ad(?:service|server|click|track|sdk|vert)[0-9]*\\.|mobads(?:-logs|-pre-config)?\\.|pangolin-sdk-)"
  ];

  const adBlockRules = []
    .concat(adBlockExactDomains.map((d) => "DOMAIN," + d + ",广告拦截"))
    .concat(adBlockSuffixDomains.map((d) => "DOMAIN-SUFFIX," + d + ",广告拦截"))
    .concat(adBlockRegexes.map((r) => "DOMAIN-REGEX," + r + ",广告拦截"));

  config["rules"] = [
    "DOMAIN-SUFFIX,lan,DIRECT",
    "DOMAIN-SUFFIX,local,DIRECT",
    "DOMAIN-SUFFIX,localhost,DIRECT",
    "DOMAIN-SUFFIX,home.arpa,DIRECT",
    "DOMAIN,time.apple.com,DIRECT",
    "IP-CIDR,127.0.0.0/8,DIRECT,no-resolve",
    "IP-CIDR,10.0.0.0/8,DIRECT,no-resolve",
    "IP-CIDR,100.64.0.0/10,DIRECT,no-resolve",
    "IP-CIDR,169.254.0.0/16,DIRECT,no-resolve",
    "IP-CIDR,172.16.0.0/12,DIRECT,no-resolve",
    "IP-CIDR,192.168.0.0/16,DIRECT,no-resolve",
    "IP-CIDR,224.0.0.0/4,DIRECT,no-resolve",
    "IP-CIDR,223.5.5.5/32,DIRECT,no-resolve",
    "IP-CIDR,1.12.12.12/32,DIRECT,no-resolve",
    "IP-CIDR,119.29.29.29/32,DIRECT,no-resolve",
    "IP-CIDR6,::1/128,DIRECT,no-resolve",
    "IP-CIDR6,fe80::/10,DIRECT,no-resolve",
    "IP-CIDR6,::/0,REJECT,no-resolve",
    "RULE-SET,PrivateDomain,DIRECT",
    "RULE-SET,PrivateIP,DIRECT,no-resolve",
    ...adBlockRules,
    "DOMAIN-SUFFIX,browserleaks.com,节点选择",
    "DOMAIN-SUFFIX,ipleak.net,节点选择",
    "DOMAIN-SUFFIX,ip.sb,节点选择",
    "DOMAIN-SUFFIX,whoer.net,节点选择",
    "DOMAIN-SUFFIX,fluxdown.com,FluxDown",
    "PROCESS-NAME,com.fluxdown.app,FluxDown",
    "PROCESS-NAME,fluxdown,FluxDown",
    "PROCESS-NAME,FluxDown,FluxDown",
    "PROCESS-NAME,fluxdown.exe,FluxDown",
    "PROCESS-NAME,FluxDown.exe,FluxDown",
    "PROCESS-NAME,com.zhiliaoapp.musically,TikTok",
    "PROCESS-NAME,com.ss.android.ugc.trill,TikTok",
    "RULE-SET,TikTok,TikTok",
    "PROCESS-NAME,com.twitter.android,Twitter",
    "RULE-SET,Twitter,Twitter",
    "PROCESS-NAME,com.google.android.apps.bard,Gemini",
    "DOMAIN-SUFFIX,aistudio.google.com,Gemini",
    "DOMAIN-SUFFIX,ai.google.dev,Gemini",
    "DOMAIN-SUFFIX,notebooklm.google.com,Gemini",
    "DOMAIN,generativelanguage.googleapis.com,Gemini",
    "DOMAIN,proactivebackend-pa.googleapis.com,Gemini",
    "DOMAIN,robinfrontend-pa.googleapis.com,Gemini",
    "DOMAIN,alkalimakersuite-pa.clients6.google.com,Gemini",
    "RULE-SET,Gemini,Gemini",
    "PROCESS-NAME,com.google.android.youtube,YouTube",
    "PROCESS-NAME,com.google.android.apps.youtube.music,YouTube",
    "RULE-SET,YouTube,YouTube",
    "PROCESS-NAME,com.openai.chatgpt,ChatGPT",
    "PROCESS-NAME,ChatGPT,ChatGPT",
    "PROCESS-NAME,ChatGPT.exe,ChatGPT",
    "RULE-SET,ChatGPT,ChatGPT",
    "PROCESS-NAME,org.telegram.messenger,Telegram",
    "PROCESS-NAME,org.telegram.messenger.web,Telegram",
    "PROCESS-NAME,org.thunderdog.challegram,Telegram",
    "PROCESS-NAME,Telegram,Telegram",
    "PROCESS-NAME,Telegram.exe,Telegram",
    "RULE-SET,Telegram,Telegram",
    "PROCESS-NAME,com.instagram.android,Instagram",
    "RULE-SET,Instagram,Instagram",
    "PROCESS-NAME,com.google.android.apps.photos,Google Photos",
    "DOMAIN-SUFFIX,photos.google.com,Google Photos",
    "DOMAIN-SUFFIX,photos.app.goo.gl,Google Photos",
    "DOMAIN,photoslibrary.googleapis.com,Google Photos",
    "DOMAIN,photosdata-pa.googleapis.com,Google Photos",
    "DOMAIN,photos-pa.clients6.google.com,Google Photos",
    "DOMAIN,photos.googleapis.com,Google Photos",
    "DOMAIN,photos.fife.usercontent.google.com,Google Photos",
    "DOMAIN,photos-ugc.l.googleusercontent.com,Google Photos",
    "DOMAIN-SUFFIX,photospicker.googleapis.com,Google Photos",
    "RULE-SET,CNDomain,国内直连",
    "RULE-SET,TelegramIP,Telegram,no-resolve",
    "RULE-SET,CNIP,国内直连,no-resolve",
    "PROCESS-NAME,com.android.chrome,Chrome",
    "PROCESS-NAME,com.chrome.beta,Chrome",
    "PROCESS-NAME,com.chrome.dev,Chrome",
    "PROCESS-NAME,com.chrome.canary,Chrome",
    "PROCESS-NAME,chrome.exe,Chrome",
    "PROCESS-NAME,Google Chrome,Chrome",
    "PROCESS-NAME,chrome,Chrome",
    "MATCH,节点选择"
  ];

  return config;
}