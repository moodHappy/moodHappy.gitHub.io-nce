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

function extractSingBoxVersion(ua, reqUrl) {
  const override = cleanInvisible(reqUrl.searchParams.get('sbVer') || '');
  if (override) return override.replace(/^v/i, '');
  const s = String(ua || '');
  const m1 = s.match(/sing-box[\s/]+v?(\d+\.\d+(?:\.\d+)?(?:-[a-zA-Z0-9.]+)?)/i);
  if (m1) return m1[1];
  const m2 = s.match(/\b(?:sfa|sfi|sfm)\/v?(\d+\.\d+(?:\.\d+)?)/i);
  return m2 ? m2[1] : '';
}

async function applyRemoteSingBoxPatch(sbConfig, clashConfig, ctx, env) {
  const hasBinding = Boolean(env && env.SB_PATCH && typeof env.SB_PATCH.fetch === 'function');
  const patchUrl = env && env.PATCH_URL ? String(env.PATCH_URL).trim() : '';
  if (!hasBinding && !patchUrl) {
    return { config: sbConfig, status: 'none' };
  }

  const headers = { 'content-type': 'application/json; charset=utf-8' };
  if (env && env.PATCH_TOKEN) {
    headers['authorization'] = `Bearer ${env.PATCH_TOKEN}`;
  }

  const payload = JSON.stringify({ sbConfig, clashConfig, ctx });
  const init = {
    method: 'POST',
    headers,
    body: payload,
    signal: AbortSignal.timeout(3000)
  };

  try {
    const resp = hasBinding
      ? await env.SB_PATCH.fetch('https://sb-patch.internal/patch', init)
      : await fetch(patchUrl, init);

    if (!resp.ok) {
      return { config: sbConfig, status: `fallback:http_${resp.status}` };
    }

    const data = await resp.json();
    const patched = (data && typeof data === 'object' && data.sbConfig && typeof data.sbConfig === 'object')
      ? data.sbConfig
      : data;

    if (!patched || typeof patched !== 'object' || !Array.isArray(patched.outbounds) || !patched.route) {
      return { config: sbConfig, status: 'fallback:invalid_payload' };
    }

    return { config: patched, status: hasBinding ? 'remote:binding' : 'remote:url' };
  } catch (err) {
    return { config: sbConfig, status: `fallback:${err && err.name ? err.name : 'error'}` };
  }
}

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

    const rawUa = request.headers.get('user-agent') || '';
    const ua = rawUa.toLowerCase();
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
        proxies,
        'proxy-groups': [
          { name: '节点选择', type: 'select', proxies: ['自动选择', ...allNames] },
          { name: '自动选择', type: 'url-test', proxies: [...allNames] }
        ]
      };
      const finalConfig = main(baseConfig);

      const respHeaders = new Headers();
      if (subUserInfoHeader) respHeaders.set('subscription-userinfo', subUserInfoHeader);
      respHeaders.set('profile-update-interval', '24');

      if (target === 'singbox') {
        let sbConfig = await buildSingBoxConfig(finalConfig);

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

        const safeQuery = {};
        for (const [k, v] of reqUrl.searchParams.entries()) {
          if (k !== 'token') safeQuery[k] = v;
        }
        const patchCtx = {
          ua,
          rawUa,
          sbVersion: extractSingBoxVersion(rawUa, reqUrl),
          skipCert: forceSkipCert,
          query: safeQuery,
          jmsUsage: jmsUsage
            ? {
                used: jmsUsage.used,
                total: jmsUsage.total,
                nextMonth: jmsUsage.nextMonth,
                nextDay: jmsUsage.nextDay
              }
            : null
        };

        let patchStatus = 'none';
        if (reqUrl.searchParams.get('noPatch') === '1') {
          patchStatus = 'skipped';
        } else {
          if (typeof patchSingBox === 'function') {
            try {
              const localPatched = patchSingBox(sbConfig, finalConfig, patchCtx);
              if (localPatched && typeof localPatched === 'object') {
                sbConfig = localPatched;
                patchStatus = 'local';
              }
            } catch {}
          }
          const remoteRes = await applyRemoteSingBoxPatch(sbConfig, finalConfig, patchCtx, env);
          sbConfig = remoteRes.config;
          if (remoteRes.status !== 'none') {
            patchStatus = patchStatus === 'local' ? `local+${remoteRes.status}` : remoteRes.status;
          }
        }

        respHeaders.set('x-singbox-patch', patchStatus);
        respHeaders.set('content-type', 'application/json; charset=utf-8');
        return new Response(JSON.stringify(sbConfig, null, 2), { status: 200, headers: respHeaders });
      } else {
        const yamlContent = toYaml(finalConfig);
        respHeaders.set('content-type', 'text/yaml; charset=utf-8');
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

function yamlScalar(v) {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '0';
  const s = String(v);
  if (s === '' || /^(true|false|yes|no|null|~)$/i.test(s) || /^[+-]?\d+(\.\d+)?$/.test(s) || !/^[a-zA-Z0-9._/:@-]+$/.test(s) || s.includes(': ') || s.includes('#')) {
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
    const main = (hashIdx !== -1 ? line.slice(5, hashIdx) : line.slice(5)).split('?')[0];
    let method = '', password = '', server = '', port = 443;
    const atIdx = main.lastIndexOf('@');
    if (atIdx !== -1) {
      const info = main.slice(0, atIdx).includes(':') ? safeDecode(main.slice(0, atIdx)) : b64DecodeUtf8(main.slice(0, atIdx));
      const c = info.indexOf(':'); method = info.slice(0, c); password = info.slice(c + 1);
      ({ server, port } = splitHostPort(main.slice(atIdx + 1)));
    } else {
      const raw = b64DecodeUtf8(main); const rAt = raw.lastIndexOf('@');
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
      sbGroups.push({ type: 'urltest', tag: g.name, outbounds: item.cleaned, url: g.url || 'https://www.gstatic.com/generate_204', interval: `${Number(g.interval) > 0 ? Number(g.interval) : 300}s`, tolerance: typeof g.tolerance === 'number' ? g.tolerance : 50 });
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