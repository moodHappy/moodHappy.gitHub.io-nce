const main = (config) => {
  if (!config || typeof config !== "object") {
    return config;
  }

  // ================================================================
  // FlClash / Mihomo Hardened & Self-Contained Override v3.8
  // (Speed Tuned + Sub-Converter / Worker Compatibility Hardened)
  //
  // NOTE FOR FUTURE AI / MAINTAINERS:
  //   Service groups (#3 ~ #12) MUST be ordered strictly by group name length
  //   from SHORTEST to LONGEST (6 -> 7 -> 8 -> 9 -> 13 chars) for clean UI layout.
  //   When adding a new service group, place it according to its character length!
  //   (Only for proxy-groups display order; do NOT reorder Section 15 rules by length.)
  //
  // Group Order:
  //   1. 节点选择
  //   2. 自动选择
  //   3. TikTok        (6,  Default -> Preferred non-HK region -> 节点选择)
  //   4. Chrome        (6,  Default -> 节点选择)
  //   5. Gemini        (6,  Default -> Preferred non-HK region -> 节点选择)
  //   6. Twitter       (7,  Default -> 节点选择)
  //   7. YouTube       (7,  Default -> 节点选择)
  //   8. ChatGPT       (7,  Default -> Preferred non-HK region -> 节点选择)
  //   9. Telegram      (8,  Default -> 节点选择)
  //  10. FluxDown      (8,  Default -> 节点选择)
  //  11. Instagram     (9,  Default -> 节点选择)
  //  12. Google Photos (13, Default -> 节点选择)
  //  13. 美国
  //  14. 日本
  //  15. 香港
  //  16. 台湾
  //  17. 新加坡
  //  18. 广告拦截      (Default -> REJECT)
  //  19. 国内直连      (Default -> DIRECT)
  // ================================================================


  // ================================================================
  // 1. Basic configuration
  // ================================================================

  config["mixed-port"] = 7890;

  config["bind-address"] = "127.0.0.1";

  config["allow-lan"] = false;

  config["mode"] = "rule";

  config["unified-delay"] = true;

  config["tcp-concurrent"] = true;

  config["log-level"] = "error";

  config["ipv6"] = false;

  // On-demand process matching: skips costly OS process lookups for early IP/domain rules
  config["find-process-mode"] = "strict";

  // Android core forcibly disables keep-alive in Go for battery; Desktop keeps idle sockets alive to prevent stalls
  config["disable-keep-alive"] = false;

  config["keep-alive-interval"] = 15;

  config["keep-alive-idle"] = 60;

  // All routing/DNS relies on lightweight .mrs rule-providers below (no heavy .dat needed)
  config["geodata-mode"] = false;


  // ================================================================
  // 2. Profile
  // ================================================================

  config["profile"] = {
    "store-selected": true,
    "store-fake-ip": true
  };


  // ================================================================
  // 3. DNS (Strong Anti-Leak + Domestic Real-IP Hybrid)
  // ================================================================

  const domesticNameservers = [
    "https://223.5.5.5/dns-query",   // AliDNS IP-DoH
    "https://1.12.12.12/dns-query"   // DNSPod IP-DoH
  ];

  const foreignNameservers = [
    "https://1.1.1.1/dns-query",     // Cloudflare DoH
    "https://8.8.4.4/dns-query"      // Google DoH
  ];

  config["dns"] = {

    "enable": true,

    // Use unprivileged port 1053 so non-root Android (Pixel) never hits bind permission denied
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

      // Return real IPs for private & domestic domains to avoid banking/P2P/LAN issues
      "rule-set:PrivateDomain",
      "rule-set:CNDomain"
    ],

    "default-nameserver": [
      "223.5.5.5",
      "119.29.29.29"
    ],

    "nameserver": [...foreignNameservers],

    // Fast 1-RTT UDP lookup for proxy node hostnames on cold start / network handoff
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


  // ================================================================
  // 4. TUN
  // ================================================================

  config["tun"] = {

    "enable": true,

    "device": "FlClash",

    // Kernel TCP stack + gVisor UDP stack: much higher TCP throughput & lower CPU than pure gvisor
    "stack": "mixed",

    "dns-hijack": [
      "any:53",
      "tcp://any:53"
    ],

    "auto-route": true,

    "auto-detect-interface": true,

    // Prevents leaks and enables DNS hijacking on Android
    "strict-route": true,

    // Higher payload efficiency than 1400 while avoiding jumbo-frame (9000) blackholes on Android/cellular
    "mtu": 1480,

    // Generic Segmentation Offload on Linux (harmlessly ignored on other platforms)
    "gso": true,

    "inet4-address": [
      "198.19.0.1/30"
    ],

    "auto-redirect": false,

    "disable-icmp-forwarding": true

  };


  // ================================================================
  // 5. Sniffer
  // ================================================================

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


  // ================================================================
  // 6. NTP
  // ================================================================

  config["ntp"] = {
    "enable": true,
    "write-to-system": false,
    "server": "time.apple.com",
    "port": 123,
    "interval": 30
  };


  // ================================================================
  // 7. Inline Self-Contained SVG Icons (Zero External Dependencies)
  // ================================================================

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


  // ================================================================
  // 8. Original airport proxies: sanitize, deduplicate & filter info-nodes
  // ================================================================

  const rawProxiesInput = Array.isArray(config["proxies"])
    ? config["proxies"]
    : [];

  const originalProxies = [];
  const usedProxyNames = {};

  rawProxiesInput.forEach((proxy) => {
    if (!proxy || typeof proxy !== "object") return;
    if (!proxy.name || !proxy.type || !proxy.server) return;

    let cleanName = String(proxy.name).replace(/[\r\n]+/g, " ").trim();
    if (!cleanName) return;

    // Deduplicate proxy names so Mihomo never rejects merged/converted Worker subs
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

  // Ensure lightweight HTTP 204 health-check & info-node exclusion on proxy-providers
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


  // ================================================================
  // 9. Managed groups
  // ================================================================

  const managedGroups = {
    "GLOBAL": true, // Explicitly strip any upstream GLOBAL override so FlClash shows all groups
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


  // ================================================================
  // 10. Guaranteed "节点选择" & "自动选择" + Airport Basic Groups (Candidates)
  // ================================================================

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

  const hasExactAutoGroup = originalGroups.some(
    (g) => g && g.name === "自动选择"
  );
  const hasExactMainGroup = originalGroups.some(
    (g) => g && g.name === "节点选择"
  );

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

    // Deduplicate redundant url-test groups so Mihomo doesn't run duplicate probes
    if (isAuto) {
      if (autoGroupCreated || (hasExactAutoGroup && group.name !== "自动选择")) {
        renamedMap[group.name] = "自动选择";
        return;
      }
      if (group.name !== "自动选择" && !hasExactAutoGroup) {
        renamedMap[group.name] = "自动选择";
      }
      autoGroupCreated = true;
      const autoGroup = createAutoTestGroup("自动选择");
      candidatePreservedGroups.push(autoGroup);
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


  // ================================================================
  // 11. Region Groups & Final Preserved Group Pruning
  // ================================================================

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

  // RE2-compatible filters for proxy-providers fallback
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

  // Only actual active groups (existing regions + static service/policy groups) may be referenced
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

  // Pass 1: resolve renames, prevent self-reference & dangling region references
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

  // Pass 2: prune references to any candidate preserved group that became empty in Pass 1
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


  // ================================================================
  // 12. Official MetaCubeX Binary Rule Providers (.mrs)
  // ================================================================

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


  // ================================================================
  // 13. Proxy Groups
  // ================================================================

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

  // IMPORTANT (For Future AI / Maintainers):
  // Service proxy groups MUST stay sorted by name.length ASCENDING (shortest -> longest):
  //   6 chars: TikTok, Chrome, Gemini
  //   7 chars: Twitter, YouTube, ChatGPT
  //   8 chars: Telegram, FluxDown
  //   9 chars: Instagram
  //  13 chars: Google Photos
  // When adding any new app/AI group, keep it ordered by name length ascending
  // (also enforced at runtime by .sort() below).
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


  // ================================================================
  // 14. Self-Written Inline Ad-Block Rules (Zero External Lists)
  // ================================================================

  // Exact domains (strict match, zero collateral)
  const adBlockExactDomains = [
    // Bilibili / Zhihu / Weibo / NetEase ads
    "cm.bilibili.com",
    "ads.zhihu.com",
    "sugar.zhihu.com",
    "adimg.uve.weibo.com",
    "ads.weibocdn.com",
    "iadmusicmat.music.126.net",
    "iadmat.nosdn.127.net",
    "nex.163.com",

    // Tencent GDT (优量汇)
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

    // Baidu Ads (百青藤 / 联盟)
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

    // Alibaba / Taobao Ads
    "atanx.alicdn.com",
    "afp.alicdn.com",
    "adashx.m.taobao.com",
    "adashxgc.ut.taobao.com",
    "h-adashx.ut.taobao.com",
    "adashbc.ut.taobao.com",

    // ByteDance / Toutiao / Kwai
    "ad.toutiao.com",
    "pangolin.snssdk.com",
    "toblog.ctobsnssdk.com",
    "open.e.kuaishou.com",

    // Mobile OEM Ad SDKs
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

    // Global platforms & OS telemetry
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

  // Domain suffixes (major ad networks & mobile splash-screen mediation SDKs)
  const adBlockSuffixDomains = [
    // Domestic Splash / Mediation SDKs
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

    // Global Ad Exchanges & Mobile Ad SDKs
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

  // Single non-capturing compiled RE2 regex (avoids 3 sequential regex evaluations per connection)
  const adBlockRegexes = [
    "^(?:ad(?:service|server|click|track|sdk|vert)[0-9]*\\.|mobads(?:-logs|-pre-config)?\\.|pangolin-sdk-)"
  ];

  const adBlockRules = []
    .concat(adBlockExactDomains.map((d) => "DOMAIN," + d + ",广告拦截"))
    .concat(adBlockSuffixDomains.map((d) => "DOMAIN-SUFFIX," + d + ",广告拦截"))
    .concat(adBlockRegexes.map((r) => "DOMAIN-REGEX," + r + ",广告拦截"));


  // ================================================================
  // 15. Routing Rules
  // ================================================================

  config["rules"] = [

    // --------------------------------------------------------------
    // 1. Private / LAN, NTP, Domestic DNS Bootstrap & IPv6 Leak Guard
    // --------------------------------------------------------------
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

    // --------------------------------------------------------------
    // 2. Self-Written Ad-Block (Before service & CN rules)
    // --------------------------------------------------------------
    ...adBlockRules,

    // --------------------------------------------------------------
    // 3. IP / DNS Leak Test Sites (Follows 节点选择, prevents CNDomain leak)
    // --------------------------------------------------------------
    "DOMAIN-SUFFIX,browserleaks.com,节点选择",
    "DOMAIN-SUFFIX,ipleak.net,节点选择",
    "DOMAIN-SUFFIX,ip.sb,节点选择",
    "DOMAIN-SUFFIX,whoer.net,节点选择",

    // --------------------------------------------------------------
    // 4. FluxDown (Before CN rules so downloads obey FluxDown group)
    // --------------------------------------------------------------
    "DOMAIN-SUFFIX,fluxdown.com,FluxDown",
    "PROCESS-NAME,com.fluxdown.app,FluxDown",
    "PROCESS-NAME,fluxdown,FluxDown",
    "PROCESS-NAME,FluxDown,FluxDown",
    "PROCESS-NAME,fluxdown.exe,FluxDown",
    "PROCESS-NAME,FluxDown.exe,FluxDown",

    // --------------------------------------------------------------
    // 5. TikTok
    // --------------------------------------------------------------
    "PROCESS-NAME,com.zhiliaoapp.musically,TikTok",
    "PROCESS-NAME,com.ss.android.ugc.trill,TikTok",
    "RULE-SET,TikTok,TikTok",

    // --------------------------------------------------------------
    // 6. Twitter (X)
    // --------------------------------------------------------------
    "PROCESS-NAME,com.twitter.android,Twitter",
    "RULE-SET,Twitter,Twitter",

    // --------------------------------------------------------------
    // 7. Gemini
    // --------------------------------------------------------------
    "PROCESS-NAME,com.google.android.apps.bard,Gemini",
    "DOMAIN-SUFFIX,aistudio.google.com,Gemini",
    "DOMAIN-SUFFIX,ai.google.dev,Gemini",
    "DOMAIN-SUFFIX,notebooklm.google.com,Gemini",
    "DOMAIN,generativelanguage.googleapis.com,Gemini",
    "DOMAIN,proactivebackend-pa.googleapis.com,Gemini",
    "DOMAIN,robinfrontend-pa.googleapis.com,Gemini",
    "DOMAIN,alkalimakersuite-pa.clients6.google.com,Gemini",
    "RULE-SET,Gemini,Gemini",

    // --------------------------------------------------------------
    // 8. YouTube
    // --------------------------------------------------------------
    "PROCESS-NAME,com.google.android.youtube,YouTube",
    "PROCESS-NAME,com.google.android.apps.youtube.music,YouTube",
    "RULE-SET,YouTube,YouTube",

    // --------------------------------------------------------------
    // 9. ChatGPT
    // --------------------------------------------------------------
    "PROCESS-NAME,com.openai.chatgpt,ChatGPT",
    "PROCESS-NAME,ChatGPT,ChatGPT",
    "PROCESS-NAME,ChatGPT.exe,ChatGPT",
    "RULE-SET,ChatGPT,ChatGPT",

    // --------------------------------------------------------------
    // 10. Telegram
    // --------------------------------------------------------------
    "PROCESS-NAME,org.telegram.messenger,Telegram",
    "PROCESS-NAME,org.telegram.messenger.web,Telegram",
    "PROCESS-NAME,org.thunderdog.challegram,Telegram",
    "PROCESS-NAME,Telegram,Telegram",
    "PROCESS-NAME,Telegram.exe,Telegram",
    "RULE-SET,Telegram,Telegram",

    // --------------------------------------------------------------
    // 11. Instagram
    // --------------------------------------------------------------
    "PROCESS-NAME,com.instagram.android,Instagram",
    "RULE-SET,Instagram,Instagram",

    // --------------------------------------------------------------
    // 12. Google Photos
    // --------------------------------------------------------------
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

    // --------------------------------------------------------------
    // 13. Essential Domestic & Telegram IP Rules (.mrs)
    // --------------------------------------------------------------
    "RULE-SET,CNDomain,国内直连",
    "RULE-SET,TelegramIP,Telegram,no-resolve",
    "RULE-SET,CNIP,国内直连,no-resolve",

    // --------------------------------------------------------------
    // 14. Chrome (Android Pixel + Desktop; after CN & service rules)
    // --------------------------------------------------------------
    "PROCESS-NAME,com.android.chrome,Chrome",
    "PROCESS-NAME,com.chrome.beta,Chrome",
    "PROCESS-NAME,com.chrome.dev,Chrome",
    "PROCESS-NAME,com.chrome.canary,Chrome",
    "PROCESS-NAME,chrome.exe,Chrome",
    "PROCESS-NAME,Google Chrome,Chrome",
    "PROCESS-NAME,chrome,Chrome",

    // --------------------------------------------------------------
    // 15. Final Fallback (Follows 节点选择, which defaults to 自动选择)
    // --------------------------------------------------------------
    "MATCH,节点选择"

  ];

  return config;
};