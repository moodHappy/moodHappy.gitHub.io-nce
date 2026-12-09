const main = (config) => {
  if (!config || typeof config !== "object") return config;

  // ================================================================
  // 1. Basic & Profile & NTP
  // ================================================================
  Object.assign(config, {
    "mixed-port": 7890,
    "bind-address": "127.0.0.1",
    "allow-lan": false,
    "mode": "rule",
    "unified-delay": true,
    "tcp-concurrent": true,
    "log-level": "error",
    "ipv6": false,
    "find-process-mode": "always",
    "disable-keep-alive": false,
    "keep-alive-interval": 30,
    "keep-alive-idle": 60,
    "geodata-mode": false,
    "profile": { "store-selected": true, "store-fake-ip": true },
    "ntp": { "enable": true, "write-to-system": false, "server": "time.apple.com", "port": 123, "interval": 30 }
  });

  // ================================================================
  // 2. DNS (Anti-Leak + Domestic Real-IP Hybrid, Zero Bypass Detour)
  // ================================================================
  const cnDoH = ["https://223.5.5.5/dns-query", "https://1.12.12.12/dns-query"];
  const directSys = [
    "+.lan", "+.local", "+.localhost", "+.home.arpa", "+.in-addr.arpa", "+.ip6.arpa",
    "time.*.com", "time.*.gov", "time.apple.com", "time.*.apple.com", "time.android.com",
    "ntp.*.com", "+.ntp.org", "+.pool.ntp.org",
    "+.stun.*.*", "+.stun.*.*.*", "stun.*.*", "stun.*.*.*",
    "+.push.apple.com", "mesu.apple.com", "swscan.apple.com", "captive.apple.com",
    "connectivitycheck.android.com", "+.msftconnecttest.com", "+.msftncsi.com",
    "localhost.ptlogin2.qq.com", "localhost.sec.qq.com", "localhost.work.weixin.qq.com"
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
    "fake-ip-filter": [...directSys, "connectivitycheck.gstatic.com", "rule-set:PrivateDomain", "rule-set:CNDomain"],
    "default-nameserver": ["223.5.5.5", "119.29.29.29"],
    "nameserver": ["https://1.1.1.1/dns-query", "https://8.8.4.4/dns-query"],
    "proxy-server-nameserver": ["223.5.5.5", "119.29.29.29"],
    "direct-nameserver": cnDoH,
    "nameserver-policy": {
      [directSys.join(",")]: cnDoH,
      "rule-set:PrivateDomain": cnDoH,
      "rule-set:CNDomain": cnDoH
    }
  };

  // ================================================================
  // 3. TUN & Sniffer
  // ================================================================
  config["tun"] = {
    "enable": true,
    "device": "FlClash",
    "stack": "mixed",
    "dns-hijack": ["any:53", "tcp://any:53"],
    "auto-route": true,
    "auto-detect-interface": true,
    "strict-route": true,
    "mtu": 1480,
    "gso": true,
    "inet4-address": ["198.19.0.1/30"],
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
    "skip-domain": ["+.push.apple.com", "+.mijia.cloud", "dlg.io.mi.com"],
    "skip-dst-address": ["0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16", "172.16.0.0/12", "192.168.0.0/16", "224.0.0.0/4"]
  };

  // ================================================================
  // 4. Inline Self-Contained SVG Icons
  // ================================================================
  const b64 = (s) => {
    const t = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/", b = [];
    for (let i = 0; i < s.length; i++) {
      let c = s.charCodeAt(i);
      if (c < 0x80) b.push(c);
      else if (c < 0x800) b.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
        c = 0x10000 + (((c & 0x3ff) << 10) | (s.charCodeAt(++i) & 0x3ff));
        b.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 0x3f), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      } else b.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
    let o = "";
    for (let i = 0; i < b.length; i += 3) {
      const n = (b[i] << 16) | ((b[i + 1] || 0) << 8) | (b[i + 2] || 0);
      o += t[(n >> 18) & 63] + t[(n >> 12) & 63] + (i + 1 < b.length ? t[(n >> 6) & 63] : "=") + (i + 2 < b.length ? t[n & 63] : "=");
    }
    return o;
  };
  const svg = (body) => "data:image/svg+xml;base64," + b64(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${body}</svg>`);

  const icons = {
    "广告拦截": svg('<defs><linearGradient id="adb" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#EF4444"/><stop offset="100%" stop-color="#F97316"/></linearGradient></defs><rect width="64" height="64" rx="14" fill="url(#adb)"/><path d="M32 13l16 6v13c0 10-7 17-16 20-9-3-16-10-16-20V19l16-6z" fill="none" stroke="#fff" stroke-width="4" stroke-linejoin="round"/><path d="M23 23l18 18" stroke="#fff" stroke-width="4" stroke-linecap="round"/>'),
    "国内直连": svg('<rect width="64" height="64" rx="14" fill="#DC2626"/><path d="M16 32l16-14 16 14" fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M21 30v17h22V30" fill="none" stroke="#fff" stroke-width="4" stroke-linejoin="round"/><rect x="28" y="36" width="8" height="11" rx="1" fill="#fff"/>'),
    "TikTok": svg('<rect width="64" height="64" rx="14" fill="#111111"/><path d="M37 14v23a8.5 8.5 0 1 1-6-8.1v5.8a3.2 3.2 0 1 0 2 3V14h4c.7 4.7 4.3 8.3 9 9v4.5c-3.5 0-6.7-1.2-9-3.3z" transform="translate(-2,-1.5)" fill="#25F4EE"/><path d="M37 14v23a8.5 8.5 0 1 1-6-8.1v5.8a3.2 3.2 0 1 0 2 3V14h4c.7 4.7 4.3 8.3 9 9v4.5c-3.5 0-6.7-1.2-9-3.3z" transform="translate(2,1.5)" fill="#FE2C55"/><path d="M37 14v23a8.5 8.5 0 1 1-6-8.1v5.8a3.2 3.2 0 1 0 2 3V14h4c.7 4.7 4.3 8.3 9 9v4.5c-3.5 0-6.7-1.2-9-3.3z" fill="#fff"/>'),
    "Twitter": svg('<rect x="1" y="1" width="62" height="62" rx="13" fill="#0F1419" stroke="#2F3336" stroke-width="2"/><path d="M45 16L19 48" stroke="#fff" stroke-width="4.5" stroke-linecap="round"/><polygon points="17,16 26,16 47,48 38,48" fill="#fff"/><polygon points="21.5,19 25.5,19 42.5,45 38.5,45" fill="#0F1419"/>'),
    "Gemini": svg('<defs><linearGradient id="gm" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1A73E8"/><stop offset="55%" stop-color="#6B4CE6"/><stop offset="100%" stop-color="#A142F4"/></linearGradient></defs><rect width="64" height="64" rx="14" fill="url(#gm)"/><path d="M32 10c1.6 13.4 8.6 20.4 22 22-13.4 1.6-20.4 8.6-22 22-1.6-13.4-8.6-20.4-22-22 13.4-1.6 20.4-8.6 22-22z" fill="#fff"/>'),
    "YouTube": svg('<rect width="64" height="64" rx="14" fill="#FF0000"/><polygon points="25,20 25,44 46,32" fill="#fff"/>'),
    "ChatGPT": svg('<rect width="64" height="64" rx="14" fill="#10A37F"/><g fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="32,14 47.6,23 47.6,41 32,50 16.4,41 16.4,23"/><polygon points="32,22 40.7,27 40.7,37 32,42 23.3,37 23.3,27"/><path d="M32 14v8M47.6 23l-6.9 4M47.6 41l-6.9-4M32 50v-8M16.4 41l6.9-4M16.4 23l6.9 4"/></g>'),
    "Telegram": svg('<rect width="64" height="64" rx="14" fill="#2AABEE"/><path d="M49 17L13 31c-2 .8-2 2.1-.3 2.7l9.2 2.9 21.3-13.4c1-.6 1.9-.3 1.2.4L27.1 39.2l-.7 9.5c1 0 1.4-.5 2-1l4.9-4.7 10.2 7.5c1.9 1 3.2.5 3.7-1.7L53 19.9c.5-2.4-1-3.7-4-2.9z" fill="#fff"/>'),
    "FluxDown": svg('<defs><linearGradient id="fd" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#2563EB"/><stop offset="100%" stop-color="#06B6D4"/></linearGradient></defs><rect width="64" height="64" rx="14" fill="url(#fd)"/><path d="M32 14v23m0 0l-10-10m10 10l10-10M17 47h30" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>'),
    "Instagram": svg('<defs><linearGradient id="ig" x1="0" y1="1" x2="1" y2="0"><stop offset="0%" stop-color="#F58529"/><stop offset="45%" stop-color="#DD2A7B"/><stop offset="75%" stop-color="#8134AF"/><stop offset="100%" stop-color="#515BD4"/></linearGradient></defs><rect width="64" height="64" rx="14" fill="url(#ig)"/><rect x="15" y="15" width="34" height="34" rx="9.5" fill="none" stroke="#fff" stroke-width="4"/><circle cx="32" cy="32" r="7.5" fill="none" stroke="#fff" stroke-width="4"/><circle cx="42" cy="22" r="2.5" fill="#fff"/>'),
    "Google Photos": svg('<rect x="1" y="1" width="62" height="62" rx="13" fill="#fff" stroke="#E5E7EB" stroke-width="2"/><path d="M13 32a9.5 9.5 0 0 1 19 0z" fill="#EA4335"/><path d="M32 13a9.5 9.5 0 0 1 0 19z" fill="#FBBC04"/><path d="M51 32a9.5 9.5 0 0 1-19 0z" fill="#34A853"/><path d="M32 51a9.5 9.5 0 0 1 0-19z" fill="#4285F4"/>'),
    "Chrome": svg('<defs><clipPath id="chr"><circle cx="32" cy="32" r="25"/></clipPath></defs><rect x="1" y="1" width="62" height="62" rx="13" fill="#fff" stroke="#E5E7EB" stroke-width="2"/><g clip-path="url(#chr)"><rect width="64" height="64" fill="#34A853"/><path d="M32 32L21.17 38.25L-3.83 -5.05H64V19.5H32Z" fill="#EA4335"/><path d="M32 32V19.5H64V82H17.83L42.83 38.25Z" fill="#FBBC05"/></g><circle cx="32" cy="32" r="12.5" fill="#fff"/><circle cx="32" cy="32" r="9.5" fill="#4285F4"/>'),
    "美国": svg('<defs><clipPath id="us"><rect width="64" height="64" rx="14"/></clipPath></defs><g clip-path="url(#us)"><rect width="64" height="64" fill="#fff"/><path d="M0 4h64M0 14h64M0 24h64M0 34h64M0 44h64M0 54h64M0 62h64" stroke="#B22234" stroke-width="5"/><rect width="32" height="34" fill="#3C3B6E"/><circle cx="9" cy="9" r="2.2" fill="#fff"/><circle cx="17" cy="9" r="2.2" fill="#fff"/><circle cx="25" cy="9" r="2.2" fill="#fff"/><circle cx="13" cy="17" r="2.2" fill="#fff"/><circle cx="21" cy="17" r="2.2" fill="#fff"/><circle cx="9" cy="25" r="2.2" fill="#fff"/><circle cx="17" cy="25" r="2.2" fill="#fff"/><circle cx="25" cy="25" r="2.2" fill="#fff"/></g>'),
    "日本": svg('<rect x="1" y="1" width="62" height="62" rx="13" fill="#fff" stroke="#E5E7EB" stroke-width="2"/><circle cx="32" cy="32" r="14" fill="#BC002D"/>'),
    "香港": svg('<rect width="64" height="64" rx="14" fill="#DE2910"/><g fill="#fff" transform="translate(32,32)"><ellipse cx="0" cy="-10" rx="4" ry="8"/><ellipse cx="0" cy="-10" rx="4" ry="8" transform="rotate(72)"/><ellipse cx="0" cy="-10" rx="4" ry="8" transform="rotate(144)"/><ellipse cx="0" cy="-10" rx="4" ry="8" transform="rotate(216)"/><ellipse cx="0" cy="-10" rx="4" ry="8" transform="rotate(288)"/><circle r="3.5" fill="#DE2910"/></g>'),
    "台湾": svg('<rect width="64" height="64" rx="14" fill="#FE0000"/><rect width="32" height="32" rx="4" fill="#000095"/><circle cx="16" cy="16" r="6.5" fill="#fff"/><circle cx="16" cy="16" r="4.2" fill="#000095"/><circle cx="16" cy="16" r="3.2" fill="#fff"/>'),
    "新加坡": svg('<rect x="1" y="1" width="62" height="62" rx="13" fill="#fff" stroke="#E5E7EB" stroke-width="2"/><path d="M1 14a13 13 0 0 1 13-13h36a13 13 0 0 1 13 13v18H1z" fill="#EF3340"/><circle cx="21" cy="17" r="7.5" fill="#fff"/><circle cx="24" cy="17" r="6.5" fill="#EF3340"/><circle cx="31" cy="13" r="1.7" fill="#fff"/><circle cx="35" cy="17" r="1.7" fill="#fff"/><circle cx="33" cy="22" r="1.7" fill="#fff"/><circle cx="27" cy="22" r="1.7" fill="#fff"/><circle cx="26" cy="17" r="1.7" fill="#fff"/>'),
    "_auto": svg('<rect width="64" height="64" rx="14" fill="#F59E0B"/><path d="M35 12L17 35h13l-2 17 19-24H34l1-16z" fill="#fff"/>'),
    "_failover": svg('<rect width="64" height="64" rx="14" fill="#0284C7"/><path d="M32 13l16 6v13c0 10-7 17-16 20-9-3-16-10-16-20V19l16-6z" fill="none" stroke="#fff" stroke-width="4" stroke-linejoin="round"/><path d="M24 32l6 6 11-11" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>'),
    "_select": svg('<rect width="64" height="64" rx="14" fill="#3B82F6"/><path d="M18 22h28M18 42h28" stroke="#fff" stroke-width="4" stroke-linecap="round"/><circle cx="26" cy="22" r="4.5" fill="#fff"/><circle cx="38" cy="42" r="4.5" fill="#fff"/>'),
    "_airport": svg('<rect width="64" height="64" rx="14" fill="#475569"/><rect x="16" y="16" width="32" height="10" rx="3" fill="#fff"/><rect x="16" y="30" width="32" height="10" rx="3" fill="#fff"/><rect x="16" y="44" width="32" height="7" rx="3" fill="#CBD5E1"/>')
  };

  // ================================================================
  // 5. Proxies, Providers & Info-Node Filtering
  // ================================================================
  const originalProxies = Array.isArray(config["proxies"]) ? config["proxies"] : [];
  const rawProxyNames = [];
  for (const p of originalProxies) {
    if (!p) continue;
    if (p.udp === undefined) p.udp = true;
    if (p.name) rawProxyNames.push(p.name);
  }

  const infoCore = "官网|网址|域名|发布页|防失联|备用|套餐|流量|剩余|到期|过期|重置|续费|通知|公告|客服|群组|频道|异常|失联|订阅|说明|邀请|返利|维护|教程|充值|expire|traffic";
  const infoRegex = new RegExp(`(${infoCore})`, "i");
  const infoExclude = `(?i)(${infoCore})`;
  const probeUrl = "http://www.gstatic.com/generate_204";
  const probeBase = { "url": probeUrl, "interval": 300, "timeout": 2500, "tolerance": 30, "lazy": true, "max-failed-times": 3, "expected-status": 204 };

  const providerNames = config["proxy-providers"] && typeof config["proxy-providers"] === "object"
    ? Object.keys(config["proxy-providers"]) : [];
  for (const k of providerNames) {
    const p = config["proxy-providers"][k];
    if (!p || typeof p !== "object") continue;
    if (!p["health-check"] || typeof p["health-check"] !== "object") p["health-check"] = { "enable": true, "url": probeUrl, "interval": 300 };
    else if (p["health-check"]["enable"] === undefined) p["health-check"]["enable"] = true;
    if (!p["exclude-filter"]) p["exclude-filter"] = infoExclude;
    else if (!String(p["exclude-filter"]).includes("官网|网址|域名")) p["exclude-filter"] += "`" + infoExclude;
  }

  const filtered = rawProxyNames.filter((n) => !infoRegex.test(String(n)));
  const proxyNames = filtered.length ? filtered : rawProxyNames;
  const proxyNameSet = new Set(proxyNames);
  const originalGroups = Array.isArray(config["proxy-groups"]) ? config["proxy-groups"] : [];

  // ================================================================
  // 6. Core / Region / Service Groups (Order Preserved)
  // ================================================================
  const managedStatic = new Set(["广告拦截", "国内直连", "TikTok", "Chrome", "Gemini", "Twitter", "YouTube", "ChatGPT", "Telegram", "FluxDown", "Instagram", "Google Photos"]);
  const managedAll = new Set([...managedStatic, "美国", "日本", "香港", "台湾", "新加坡"]);
  const builtins = new Set(["DIRECT", "REJECT", "REJECT-DROP", "PASS", "COMPATIBLE", "GLOBAL"]);

  const isAuto = (n) => !!n && (/自动选择|测速|最低延迟/i.test(n) || /auto[\s_-]*(select|test)/i.test(n));
  const isFail = (n) => !!n && /故障转移|failover|fallback|自动切换/i.test(n);
  const isMain = (n) => !!n && (/节点选择|手动选择|手动切换|代理选择/i.test(n) || /^(proxy|select)$/i.test(n.trim()));
  const isAll = (n) => !!n && (/全部节点|所有节点/i.test(n) || /^(全部|节点)$/i.test(n.trim()) || /all[\s_-]*(nodes?|proxies?)/i.test(n));
  const uniq = (arr) => [...new Set(arr.filter(Boolean))];

  const makeAuto = (name) => proxyNames.length
    ? { "name": name, "type": "url-test", "proxies": [...proxyNames], ...probeBase, "icon": icons._auto }
    : providerNames.length
      ? { "name": name, "type": "url-test", "use": [...providerNames], ...probeBase, "icon": icons._auto }
      : { "name": name, "type": "select", "proxies": ["REJECT"], "icon": icons._auto };

  const hasExactAuto = originalGroups.some((g) => g?.name === "自动选择");
  const hasExactMain = originalGroups.some((g) => g?.name === "节点选择");
  const candidates = [], preservedSet = new Set(), renamed = {};
  let autoDone = false, mainDone = false;

  for (const g of originalGroups) {
    if (!g?.name || managedAll.has(g.name)) continue;
    const auto = isAuto(g.name), fail = isFail(g.name), mainSel = isMain(g.name), all = isAll(g.name);
    if (!auto && !fail && !mainSel && !all) continue;
    if (auto) {
      if (autoDone || (hasExactAuto && g.name !== "自动选择")) { renamed[g.name] = "自动选择"; continue; }
      if (g.name !== "自动选择" && !hasExactAuto) renamed[g.name] = "自动选择";
      autoDone = true;
      candidates.push(makeAuto("自动选择"));
      preservedSet.add("自动选择");
      continue;
    }
    const c = { ...g };
    if (Array.isArray(g.proxies)) c.proxies = [...g.proxies];
    if (Array.isArray(g.use)) c.use = [...g.use];
    delete c.hidden;
    if (mainSel) {
      if (c.name !== "节点选择" && !hasExactMain && !mainDone) { renamed[c.name] = "节点选择"; c.name = "节点选择"; }
      if (c.name === "节点选择") mainDone = true;
      c.type = "select";
      c.icon = icons._select;
    } else c.icon = fail ? icons._failover : icons._airport;
    candidates.push(c);
    preservedSet.add(c.name);
  }

  if (!preservedSet.has("自动选择")) { candidates.push(makeAuto("自动选择")); preservedSet.add("自动选择"); }
  if (!preservedSet.has("节点选择")) {
    const m = {
      "name": "节点选择", "type": "select",
      "proxies": proxyNames.length ? ["自动选择", ...proxyNames] : (providerNames.length ? ["自动选择"] : ["REJECT"]),
      "icon": icons._select
    };
    if (!proxyNames.length && providerNames.length) m.use = [...providerNames];
    candidates.push(m);
    preservedSet.add("节点选择");
  }

  // Region regexes compiled once for both JS matching & RE2 provider filters
  const regionDefs = [
    ["美国", "🇺🇸|美国|美区|美[东西南北]|洛杉矶|圣何塞|西雅图|硅谷|纽约|芝加哥|达拉斯|凤凰城|阿什本|United\\s*States|America|Los\\s*Angeles|San\\s*Jose|New\\s*York|Seattle|Silicon\\s*Valley|Chicago|Dallas|Ashburn|Phoenix", "US|USA|LAX|SFO|JFK|SJC|SEA|ORD|DFW|IAD|EWR|ATL|MIA|PHX"],
    ["日本", "🇯🇵|日本|日区|东京|大阪|埼玉|名古屋|福冈|Japan|Tokyo|Osaka", "JP|JPN|NRT|HND|KIX|CTS|FUK|TYO|OSA"],
    ["香港", "🇭🇰|香港|港区|广港|深港|沪港|港\\d+|Hong\\s*Kong|HongKong", "HK|HKG"],
    ["台湾", "🇹🇼|台湾|台灣|台区|台北|臺北|新北|高雄|台中|彰化|Taiwan|Taipei|Kaohsiung|Taichung", "TW|TWN|TPE|KHH|TSA"],
    ["新加坡", "🇸🇬|新加坡|狮城|獅城|坡县|星洲|Singapore", "SG|SGP|SIN|XSP"]
  ].map(([name, kw, codes]) => {
    const expr = `${kw}|(?:^|[^a-zA-Z])(?:${codes})(?:[^a-zA-Z]|$)`;
    return { name, re: new RegExp(expr, "i"), filter: `(?i)(${expr})`, nodes: [] };
  });

  for (const n of proxyNames) {
    const hit = regionDefs.find((r) => r.re.test(String(n)));
    if (hit) hit.nodes.push(n);
  }

  const regionGroups = [], availRegionSet = new Set();
  for (const r of regionDefs) {
    let g = null;
    if (r.nodes.length) g = { "name": r.name, "type": "url-test", "proxies": r.nodes, ...probeBase, "icon": icons[r.name] };
    else if (!proxyNames.length && providerNames.length) g = { "name": r.name, "type": "url-test", "use": [...providerNames], "filter": r.filter, ...probeBase, "icon": icons[r.name] };
    if (g) { regionGroups.push(g); availRegionSet.add(r.name); }
  }
  const availRegions = regionGroups.map((g) => g.name);
  const activeManaged = new Set([...managedStatic, ...availRegions]);

  // Two-pass prune on preserved groups
  const draft = [], activePreserved = new Set();
  for (const g of candidates) {
    const raw = Array.isArray(g.proxies) ? g.proxies : [], hasUse = Array.isArray(g.use) && g.use.length > 0;
    if (!raw.length && !hasUse) continue;
    const mapped = raw.map((x) => renamed[x] || x).filter((x) => x && x !== g.name && (proxyNameSet.has(x) || builtins.has(x) || preservedSet.has(x) || activeManaged.has(x)));
    if (isMain(g.name) && (proxyNames.length || providerNames.length)) g.proxies = uniq(["自动选择", ...availRegions, ...mapped, ...proxyNames]);
    else if (mapped.length || !hasUse) g.proxies = uniq(mapped);
    if ((Array.isArray(g.proxies) && g.proxies.length) || hasUse) { draft.push(g); activePreserved.add(g.name); }
  }

  const finalPreserved = draft.filter((g) => {
    const hasUse = Array.isArray(g.use) && g.use.length > 0;
    if (Array.isArray(g.proxies)) g.proxies = g.proxies.filter((x) => x && x !== g.name && (proxyNameSet.has(x) || builtins.has(x) || activePreserved.has(x) || activeManaged.has(x)));
    return (Array.isArray(g.proxies) && g.proxies.length) || hasUse;
  }).sort((a, b) => {
    const rank = (g) => g.name === "节点选择" ? 1 : isMain(g.name) ? 2 : g.name === "自动选择" ? 3 : isFail(g.name) ? 4 : 5;
    return rank(a) - rank(b);
  });

  // ================================================================
  // 7. Rule Providers (.mrs) & Proxy Groups Assembly
  // ================================================================
  const mrs = (behavior, file) => ({
    "type": "http", behavior, "format": "mrs",
    "url": `https://testingcf.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@meta/geo/${behavior === "domain" ? "geosite" : "geoip"}/${file}`,
    "path": `./rules/${behavior === "domain" ? "geosite" : "geoip"}-${file}`,
    "interval": 86400
  });

  config["rule-providers"] = {
    "TikTok": mrs("domain", "tiktok.mrs"),
    "Twitter": mrs("domain", "twitter.mrs"),
    "Gemini": mrs("domain", "google-gemini.mrs"),
    "YouTube": mrs("domain", "youtube.mrs"),
    "ChatGPT": mrs("domain", "openai.mrs"),
    "Telegram": mrs("domain", "telegram.mrs"),
    "Instagram": mrs("domain", "instagram.mrs"),
    "PrivateDomain": mrs("domain", "private.mrs"),
    "CNDomain": mrs("domain", "cn.mrs"),
    "TelegramIP": mrs("ipcidr", "telegram.mrs"),
    "PrivateIP": mrs("ipcidr", "private.mrs"),
    "CNIP": mrs("ipcidr", "cn.mrs")
  };

  const hasValid = proxyNames.length > 0 || providerNames.length > 0;
  const preservedNames = finalPreserved.map((g) => g.name);
  const mkBiz = (name, prefs, defPref = false) => {
    let proxies = ["REJECT"];
    if (hasValid) {
      const ok = prefs.filter((c) => availRegionSet.has(c) || c === "自动选择" || c === "国内直连");
      const head = defPref && ok.length ? [...ok, "节点选择"] : ["节点选择", ...ok];
      proxies = uniq([...head, ...availRegions, "自动选择", ...preservedNames, "国内直连", ...proxyNames, "REJECT"]);
    }
    return { "name": name, "type": "select", proxies, "icon": icons[name] };
  };

  const businessGroups = [
    mkBiz("TikTok", ["美国", "日本", "新加坡", "台湾"], true),
    mkBiz("Chrome", ["自动选择", "香港", "新加坡", "日本", "美国", "台湾", "国内直连"]),
    mkBiz("Gemini", ["美国", "日本", "新加坡", "台湾"], true),
    mkBiz("Twitter", ["香港", "新加坡", "日本", "美国"]),
    mkBiz("YouTube", ["香港", "台湾", "新加坡", "日本", "美国"]),
    mkBiz("ChatGPT", ["美国", "日本", "新加坡", "台湾"], true),
    mkBiz("Telegram", ["新加坡", "香港", "日本", "台湾", "美国"]),
    mkBiz("FluxDown", ["自动选择", "香港", "新加坡", "日本", "美国", "国内直连"]),
    mkBiz("Instagram", ["香港", "新加坡", "日本", "美国"]),
    mkBiz("Google Photos", ["日本", "新加坡", "美国", "台湾", "香港"])
  ].sort((a, b) => a.name.length - b.name.length);

  config["proxy-groups"] = [
    ...finalPreserved,
    ...businessGroups,
    ...regionGroups,
    { "name": "广告拦截", "type": "select", "proxies": ["REJECT", "REJECT-DROP", "DIRECT"], "icon": icons["广告拦截"] },
    { "name": "国内直连", "type": "select", "proxies": ["DIRECT"], "icon": icons["国内直连"] }
  ];

  // ================================================================
  // 8. Inline Ad-Block & Routing Rules
  // ================================================================
  const adExact = "cm.bilibili.com,ads.zhihu.com,sugar.zhihu.com,adimg.uve.weibo.com,ads.weibocdn.com,iadmusicmat.music.126.net,iadmat.nosdn.127.net,nex.163.com,mi.gdt.qq.com,v.gdt.qq.com,c.gdt.qq.com,t.gdt.qq.com,win.gdt.qq.com,pgdt.gtimg.cn,adsmind.gdtimg.com,qzs.gdtimg.com,adsfile.qq.com,adping.qq.com,adpm.app.qq.com,ad.qq.com,l.qq.com,mobads.baidu.com,mobads-logs.baidu.com,mobads-pre-config.cdn.bcebos.com,cpro.baidustatic.com,cpro.baidu.com,pos.baidu.com,eclick.baidu.com,nadvideo2.baidu.com,duclick.baidu.com,union.baidu.com,atanx.alicdn.com,afp.alicdn.com,adashx.m.taobao.com,adashxgc.ut.taobao.com,h-adashx.ut.taobao.com,adashbc.ut.taobao.com,ad.toutiao.com,pangolin.snssdk.com,toblog.ctobsnssdk.com,open.e.kuaishou.com,sdkconfig.ad.xiaomi.com,sdkconfig.ad.intl.xiaomi.com,ad.xiaomi.com,ad1.xiaomi.com,ad.mi.com,adx.ads.heytapmobi.com,adx.ads.oppomobile.com,ads.vivo.com.cn,adreq.vivo.com.cn,adlog.vivo.com.cn,open.ads.huawei.com,adservice.google.com,ads.youtube.com,ads-api.twitter.com,static.ads-twitter.com,ads.x.com,ads.tiktok.com,ads-sg.tiktok.com,analytics.tiktok.com,an.facebook.com,ads.linkedin.com,ads.reddit.com,alb.reddit.com,ads.pinterest.com,ads.msn.com,bat.bing.com,unityads.unity3d.com,iadsdk.apple.com,advertising.apple.com,metrics.icloud.com,telemetry.mozilla.org,incoming.telemetry.mozilla.org,telemetry.microsoft.com,watson.telemetry.microsoft.com,vortex.data.microsoft.com";
  const adSuffix = "pangolin-sdk-toutiao.com,pangolin-sdk-toutiao-b.com,pangolin-sdk-toutiao1.com,pglstatp-toutiao.com,tanx.com,alimama.com,adukwai.com,sigmob.cn,sigmob.com,anythinktech.com,toponad.com,beizi.biz,adscope.com,doubleclick.net,googlesyndication.com,googleadservices.com,ads-twitter.com,amazon-adsystem.com,aaxads.com,criteo.com,criteo.net,taboola.com,outbrain.com,applovin.com,applvn.com,vungle.com,chartboost.com,adcolony.com,inmobi.com,pubmatic.com,rubiconproject.com,openx.net,casalemedia.com,adnxs.com,adsrvr.org,bidswitch.net,smaato.net,adform.net,serving-sys.com,ironsource.mobi,supersonicads.com";
  const adRegex = ["^ad(service|server|click|track|sdk|vert)[0-9]*\\.", "^mobads(-logs|-pre-config)?\\.", "^pangolin-sdk-"];
  const procs = (g, arr) => arr.map((p) => `PROCESS-NAME,${p},${g}`);

  config["rules"] = [
    ...["lan", "local", "localhost", "home.arpa"].map((d) => `DOMAIN-SUFFIX,${d},DIRECT`),
    "DOMAIN,time.apple.com,DIRECT",
    ...["127.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "169.254.0.0/16", "172.16.0.0/12", "192.168.0.0/16", "224.0.0.0/4", "223.5.5.5/32", "1.12.12.12/32", "119.29.29.29/32"].map((c) => `IP-CIDR,${c},DIRECT,no-resolve`),
    "IP-CIDR6,::1/128,DIRECT,no-resolve", "IP-CIDR6,fe80::/10,DIRECT,no-resolve", "IP-CIDR6,::/0,REJECT,no-resolve",

    ...adExact.split(",").map((d) => `DOMAIN,${d},广告拦截`),
    ...adSuffix.split(",").map((d) => `DOMAIN-SUFFIX,${d},广告拦截`),
    ...adRegex.map((r) => `DOMAIN-REGEX,${r},广告拦截`),

    ...["browserleaks.com", "ipleak.net", "ip.sb", "whoer.net"].map((d) => `DOMAIN-SUFFIX,${d},节点选择`),

    ...procs("FluxDown", ["com.fluxdown.app", "fluxdown", "FluxDown", "fluxdown.exe", "FluxDown.exe"]), "DOMAIN-SUFFIX,fluxdown.com,FluxDown",
    ...procs("TikTok", ["com.zhiliaoapp.musically", "com.ss.android.ugc.trill"]), "RULE-SET,TikTok,TikTok",
    ...procs("Twitter", ["com.twitter.android"]), "RULE-SET,Twitter,Twitter",
    ...procs("Gemini", ["com.google.android.apps.bard"]),
    ...["aistudio.google.com", "ai.google.dev", "notebooklm.google.com"].map((d) => `DOMAIN-SUFFIX,${d},Gemini`),
    ...["generativelanguage.googleapis.com", "proactivebackend-pa.googleapis.com", "robinfrontend-pa.googleapis.com", "alkalimakersuite-pa.clients6.google.com"].map((d) => `DOMAIN,${d},Gemini`),
    "RULE-SET,Gemini,Gemini",
    ...procs("YouTube", ["com.google.android.youtube", "com.google.android.apps.youtube.music"]), "RULE-SET,YouTube,YouTube",
    ...procs("ChatGPT", ["com.openai.chatgpt", "ChatGPT", "ChatGPT.exe"]), "RULE-SET,ChatGPT,ChatGPT",
    ...procs("Telegram", ["org.telegram.messenger", "org.telegram.messenger.web", "org.thunderdog.challegram", "Telegram", "Telegram.exe"]), "RULE-SET,Telegram,Telegram",
    ...procs("Instagram", ["com.instagram.android"]), "RULE-SET,Instagram,Instagram",
    ...procs("Google Photos", ["com.google.android.apps.photos"]),
    "DOMAIN-SUFFIX,photos.google.com,Google Photos", "DOMAIN-SUFFIX,photos.app.goo.gl,Google Photos",
    ...["photoslibrary.googleapis.com", "photosdata-pa.googleapis.com", "photos-pa.clients6.google.com", "photos.googleapis.com", "photos.fife.usercontent.google.com", "photos-ugc.l.googleusercontent.com"].map((d) => `DOMAIN,${d},Google Photos`),
    "DOMAIN-SUFFIX,photospicker.googleapis.com,Google Photos",

    "RULE-SET,PrivateDomain,DIRECT",
    "RULE-SET,CNDomain,国内直连",
    "RULE-SET,TelegramIP,Telegram,no-resolve",
    "RULE-SET,PrivateIP,DIRECT,no-resolve",
    "RULE-SET,CNIP,国内直连,no-resolve",

    ...procs("Chrome", ["com.android.chrome", "com.chrome.beta", "com.chrome.dev", "com.chrome.canary", "chrome.exe", "Google Chrome", "chrome"]),
    "MATCH,节点选择"
  ];

  return config;
};