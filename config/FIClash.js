const main = (config) => {
  if (!config || typeof config !== "object") {
    return config;
  }

  // ================================================================
  // FlClash / Mihomo Minimal & Hardened Override v2.8
  //
  // Group Order:
  //   1. 节点选择
  //   2. 自动选择
  //   3. TikTok        (Default -> 美国)
  //   4. Twitter       (Default -> 香港)
  //   5. Gemini        (Default -> 美国)
  //   6. YouTube       (Default -> 香港)
  //   7. ChatGPT       (Default -> 美国)
  //   8. Telegram      (Default -> 新加坡)
  //   9. FluxDown      (Default -> 自动选择)
  //  10. Instagram     (Default -> 香港)
  //  11. Google Photos (Default -> 日本)
  //  12. 美国
  //  13. 日本
  //  14. 香港
  //  15. 台湾
  //  16. 新加坡
  //  17. 国内直连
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

  // Required for mobile/desktop PROCESS-NAME rules
  config["find-process-mode"] = "always";

  config["keep-alive-interval"] = 30;

  config["keep-alive-idle"] = 30;

  config["disable-keep-alive"] = false;

  config["geodata-mode"] = true;


  // ================================================================
  // 2. Profile
  // ================================================================

  config["profile"] = {
    "store-selected": true,
    "store-fake-ip": true
  };


  // ================================================================
  // 3. DNS (Strong Anti-Leak Architecture)
  // ================================================================

  const domesticNameservers = [
    "https://223.5.5.5/dns-query",   // AliDNS IP-DoH
    "https://1.12.12.12/dns-query"   // DNSPod IP-DoH
  ];

  const foreignNameservers = [
    "https://1.1.1.1/dns-query",       // Cloudflare DoH
    "https://8.8.4.4/dns-query",       // Google DoH
    "https://208.67.222.222/dns-query" // OpenDNS DoH
  ];

  config["dns"] = {

    "enable": true,

    // Bind strictly to loopback (if port 53 conflicts on Linux/macOS, change to "127.0.0.1:1053")
    "listen": "127.0.0.1:53",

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
      "pool.ntp.org",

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
      "localhost.work.weixin.qq.com"
    ],

    "default-nameserver": [
      "223.5.5.5",
      "119.29.29.29"
    ],

    "nameserver": [...foreignNameservers],

    "proxy-server-nameserver": [...domesticNameservers],

    "direct-nameserver": [...domesticNameservers],

    "nameserver-policy": {
      "time.*.com,time.*.gov,pool.ntp.org,captive.apple.com,+.msftconnecttest.com,+.msftncsi.com,localhost.ptlogin2.qq.com,localhost.sec.qq.com,localhost.work.weixin.qq.com": domesticNameservers,
      "geosite:private,cn": domesticNameservers
    }

  };


  // ================================================================
  // 4. TUN
  // ================================================================

  config["tun"] = {

    "enable": true,

    "device": "FlClash",

    "stack": "gvisor",

    "dns-hijack": [
      "any:53",
      "tcp://any:53"
    ],

    "auto-route": true,

    "auto-detect-interface": true,

    "strict-route": true,

    "mtu": 1280,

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
      "+.mijia.cloud"
    ],

    "skip-dst-address": [
      "0.0.0.0/8",
      "10.0.0.0/8",
      "127.0.0.0/8",
      "172.16.0.0/12",
      "192.168.0.0/16"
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

    // Region icons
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


  // ================================================================
  // 8. Original airport proxies & info-node filtering
  // ================================================================

  const originalProxies = Array.isArray(config["proxies"])
    ? config["proxies"]
    : [];

  originalProxies.forEach((proxy) => {
    if (proxy && proxy.udp === undefined) {
      proxy.udp = true;
    }
  });

  const infoNodePattern =
    /(官网|网址|套餐|流量|剩余|到期|过期|重置|续费|通知|公告|客服|群组|频道|异常|失联|订阅|说明)/i;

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
    "国内直连": true,
    "TikTok": true,
    "Twitter": true,
    "Gemini": true,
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
  // 10. Strict Whitelist for Airport Basic Groups + Guaranteed "自动选择"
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

  const hasExactAutoGroup = originalGroups.some(
    (g) => g && g.name === "自动选择"
  );

  const candidatePreservedGroups = [];
  const preservedGroupNameSet = {};
  const renamedAutoMap = {};
  let autoGroupCreated = false;

  originalGroups.forEach((group) => {
    if (!group || !group.name || managedGroups[group.name]) return;

    const isAuto = isAutoSelectGroup(group.name);
    const isFailover = isFailoverGroup(group.name);
    const isMainSel = isMainSelectorGroup(group.name);
    const isAll = isAllNodeName(group.name);

    if (!isAuto && !isFailover && !isMainSel && !isAll) return;

    const copied = JSON.parse(JSON.stringify(group));
    delete copied["hidden"];

    if (isAuto) {
      if (copied.name !== "自动选择" && !hasExactAutoGroup && !autoGroupCreated) {
        renamedAutoMap[copied.name] = "自动选择";
        copied.name = "自动选择";
      }

      if (copied.name === "自动选择") {
        autoGroupCreated = true;
      }

      if (proxyNames.length > 0) {
        copied.type = "url-test";
        copied.proxies = proxyNames.slice();
        copied.url = "https://www.gstatic.com/generate_204";
        copied.interval = 300;
        copied.timeout = 5000;
        copied.tolerance = 50;
        copied.lazy = true;
        copied["max-failed-times"] = 3;
        copied["expected-status"] = 204;
        delete copied["disable-udp"];
        delete copied["strategy"];
      } else {
        copied.type = "select";
        copied.proxies = ["REJECT"];
      }
    }

    if (isAuto) {
      copied["icon"] = builtinIcons["_auto"];
    } else if (isFailover) {
      copied["icon"] = builtinIcons["_failover"];
    } else if (isMainSel) {
      copied["icon"] = builtinIcons["_select"];
    } else {
      copied["icon"] = builtinIcons["_airport"];
    }

    candidatePreservedGroups.push(copied);
    preservedGroupNameSet[copied.name] = true;
  });

  if (!preservedGroupNameSet["自动选择"]) {
    const fallbackAutoGroup = proxyNames.length > 0
      ? {
          "name": "自动选择",
          "type": "url-test",
          "proxies": proxyNames.slice(),
          "url": "https://www.gstatic.com/generate_204",
          "interval": 300,
          "timeout": 5000,
          "tolerance": 50,
          "lazy": true,
          "max-failed-times": 3,
          "expected-status": 204,
          "icon": builtinIcons["_auto"]
        }
      : {
          "name": "自动选择",
          "type": "select",
          "proxies": ["REJECT"],
          "icon": builtinIcons["_auto"]
        };

    candidatePreservedGroups.push(fallbackAutoGroup);
    preservedGroupNameSet["自动选择"] = true;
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

  const finalPreservedGroups = [];
  candidatePreservedGroups.forEach((group) => {
    if (!Array.isArray(group.proxies)) return;
    const mapped = group.proxies
      .map((item) => renamedAutoMap[item] || item)
      .filter((item) => {
        return (
          proxyNameSet[item] ||
          builtinTargets[item] ||
          preservedGroupNameSet[item] ||
          managedGroups[item]
        );
      });

    if (isMainSelectorGroup(group.name) && proxyNames.length > 0) {
      group.proxies = uniqueList(["自动选择"].concat(mapped));
    } else {
      group.proxies = uniqueList(mapped);
    }

    if (group.proxies.length > 0) {
      finalPreservedGroups.push(group);
    }
  });

  function getPreservedRank(group) {
    if (!group || !group.name) return 99;
    if (isMainSelectorGroup(group.name)) return 1;
    if (group.name === "自动选择" || isAutoSelectGroup(group.name)) return 2;
    if (isFailoverGroup(group.name)) return 3;
    return 4;
  }

  finalPreservedGroups.sort((a, b) => getPreservedRank(a) - getPreservedRank(b));


  // ================================================================
  // 11. Region Groups (美国 / 日本 / 香港 / 台湾 / 新加坡)
  // ================================================================

  const regionOrder = ["美国", "日本", "香港", "台湾", "新加坡"];

  const regionPatterns = {
    "美国": [
      /美国/i, /\bUS\b/i, /\bUSA\b/i, /LAX/i, /SFO/i, /JFK/i, /SJC/i,
      /SEA/i, /ORD/i, /DFW/i, /IAD/i, /United\s*States/i, /America/i,
      /Los\s*Angeles/i, /San\s*Jose/i, /New\s*York/i, /Seattle/i, /Silicon\s*Valley/i
    ],
    "日本": [
      /日本/i, /\bJP\b/i, /NRT/i, /HND/i, /KIX/i, /CTS/i, /FUK/i, /TYO/i,
      /OSA/i, /Japan/i, /Tokyo/i, /Osaka/i
    ],
    "香港": [
      /香港/i, /\bHK\b/i, /HKG/i, /Hong\s*Kong/i, /HongKong/i
    ],
    "台湾": [
      /台湾/i, /台灣/i, /\bTW\b/i, /TPE/i, /KHH/i, /TSA/i, /Taiwan/i, /Taipei/i
    ],
    "新加坡": [
      /新加坡/i, /狮城/i, /\bSG\b/i, /SIN/i, /XSP/i, /Singapore/i
    ]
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
    if (!nodes || nodes.length === 0) return;

    const group = {
      "name": region,
      "type": "url-test",
      "proxies": nodes,
      "url": "https://www.gstatic.com/generate_204",
      "interval": 300,
      "timeout": 5000,
      "tolerance": 50,
      "lazy": true,
      "max-failed-times": 3,
      "expected-status": 204
    };

    const icon = getGroupIcon(region);
    if (icon) group["icon"] = icon;

    regionGroups.push(group);
    availableRegionSet[region] = true;
  });

  const availableRegions = regionGroups.map((g) => g.name);

  // Also expose the 5 regions at the top of 节点选择 for convenient manual switching
  finalPreservedGroups.forEach((group) => {
    if (isMainSelectorGroup(group.name) && proxyNames.length > 0) {
      group.proxies = uniqueList(["自动选择"].concat(availableRegions).concat(group.proxies));
    }
  });


  // ================================================================
  // 12. Minimal Official MetaCubeX Binary Rule Providers (.mrs)
  // ================================================================

  const geositeBaseURL =
    "https://cdn.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@meta/geo/geosite/";

  const geoipBaseURL =
    "https://cdn.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@meta/geo/geoip/";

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
    "TikTok": createDomainProvider("tiktok.mrs"),
    "Twitter": createDomainProvider("twitter.mrs"),
    "Gemini": createDomainProvider("google-gemini.mrs"),
    "YouTube": createDomainProvider("youtube.mrs"),
    "ChatGPT": createDomainProvider("openai.mrs"),
    "Telegram": createDomainProvider("telegram.mrs"),
    "Instagram": createDomainProvider("instagram.mrs"),
    "TelegramIP": createIpProvider("telegram.mrs")
  };


  // ================================================================
  // 13. Proxy Groups (Service Groups with Smart Default Regions)
  // ================================================================

  const hasValidProxies = proxyNames.length > 0;
  const preservedNames = finalPreservedGroups.map((g) => g.name);

  function buildServiceProxies(preferredTargets) {
    if (!hasValidProxies) {
      return ["REJECT"];
    }

    let defaultTarget = null;
    if (Array.isArray(preferredTargets)) {
      for (let i = 0; i < preferredTargets.length; i++) {
        const candidate = preferredTargets[i];
        if (
          availableRegionSet[candidate] ||
          candidate === "自动选择" ||
          candidate === "国内直连"
        ) {
          defaultTarget = candidate;
          break;
        }
      }
    }

    const head = defaultTarget ? [defaultTarget] : [];
    return uniqueList(
      head
        .concat(availableRegions)
        .concat(["自动选择"])
        .concat(preservedNames)
        .concat(["国内直连"])
        .concat(proxyNames)
        .concat(["REJECT"])
    );
  }

  function createBusinessGroup(name, preferredTargets) {
    const group = {
      "name": name,
      "type": "select",
      "proxies": buildServiceProxies(preferredTargets)
    };
    const icon = getGroupIcon(name);
    if (icon) group["icon"] = icon;
    return group;
  }

  const businessGroups = [
    createBusinessGroup("TikTok",        ["美国", "日本", "新加坡", "台湾"]),
    createBusinessGroup("Twitter",       ["香港", "新加坡", "日本", "美国"]),
    createBusinessGroup("Gemini",        ["美国", "日本", "新加坡", "台湾"]),
    createBusinessGroup("YouTube",       ["香港", "台湾", "新加坡", "日本", "美国"]),
    createBusinessGroup("ChatGPT",       ["美国", "日本", "新加坡", "台湾"]),
    createBusinessGroup("Telegram",      ["新加坡", "香港", "日本", "台湾", "美国"]),
    createBusinessGroup("FluxDown",      ["自动选择", "香港", "新加坡", "日本", "美国", "国内直连"]),
    createBusinessGroup("Instagram",     ["香港", "新加坡", "日本", "美国"]),
    createBusinessGroup("Google Photos", ["日本", "新加坡", "美国", "台湾", "香港"])
  ];

  const domesticDirectGroup = {
    "name": "国内直连",
    "type": "select",
    "proxies": ["DIRECT"],
    "icon": getGroupIcon("国内直连")
  };

  config["proxy-groups"] = finalPreservedGroups
    .concat(businessGroups)
    .concat(regionGroups)
    .concat([domesticDirectGroup]);


  // ================================================================
  // 14. Minimal & Essential Routing Rules
  // ================================================================

  config["rules"] = [

    // --------------------------------------------------------------
    // 1. Private / LAN (Always local direct; keeps NAS/LAN direct)
    // --------------------------------------------------------------
    "DOMAIN-SUFFIX,lan,DIRECT",
    "DOMAIN-SUFFIX,local,DIRECT",
    "DOMAIN-SUFFIX,localhost,DIRECT",
    "DOMAIN-SUFFIX,home.arpa,DIRECT",
    "IP-CIDR,127.0.0.0/8,DIRECT,no-resolve",
    "IP-CIDR,10.0.0.0/8,DIRECT,no-resolve",
    "IP-CIDR,172.16.0.0/12,DIRECT,no-resolve",
    "IP-CIDR,192.168.0.0/16,DIRECT,no-resolve",

    // --------------------------------------------------------------
    // 2. IP / DNS Leak Test Sites (Always forced through proxy)
    // --------------------------------------------------------------
    "DOMAIN-SUFFIX,browserleaks.com,自动选择",
    "DOMAIN-SUFFIX,ipleak.net,自动选择",
    "DOMAIN-SUFFIX,ip.sb,自动选择",
    "DOMAIN-SUFFIX,whoer.net,自动选择",

    // --------------------------------------------------------------
    // 3. FluxDown (Before CN rules so downloads obey FluxDown group)
    // --------------------------------------------------------------
    "PROCESS-NAME,com.fluxdown.app,FluxDown",
    "PROCESS-NAME,fluxdown,FluxDown",
    "PROCESS-NAME,FluxDown,FluxDown",
    "PROCESS-NAME,fluxdown.exe,FluxDown",
    "PROCESS-NAME,FluxDown.exe,FluxDown",
    "DOMAIN-SUFFIX,fluxdown.com,FluxDown",

    // --------------------------------------------------------------
    // 4. TikTok
    // --------------------------------------------------------------
    "PROCESS-NAME,com.zhiliaoapp.musically,TikTok",
    "PROCESS-NAME,com.ss.android.ugc.trill,TikTok",
    "RULE-SET,TikTok,TikTok",

    // --------------------------------------------------------------
    // 5. Twitter (X)
    // --------------------------------------------------------------
    "PROCESS-NAME,com.twitter.android,Twitter",
    "RULE-SET,Twitter,Twitter",

    // --------------------------------------------------------------
    // 6. Gemini
    // --------------------------------------------------------------
    "PROCESS-NAME,com.google.android.apps.bard,Gemini",
    "RULE-SET,Gemini,Gemini",

    // --------------------------------------------------------------
    // 7. YouTube
    // --------------------------------------------------------------
    "PROCESS-NAME,com.google.android.youtube,YouTube",
    "PROCESS-NAME,com.google.android.apps.youtube.music,YouTube",
    "RULE-SET,YouTube,YouTube",

    // --------------------------------------------------------------
    // 8. ChatGPT
    // --------------------------------------------------------------
    "PROCESS-NAME,com.openai.chatgpt,ChatGPT",
    "RULE-SET,ChatGPT,ChatGPT",

    // --------------------------------------------------------------
    // 9. Telegram
    // --------------------------------------------------------------
    "PROCESS-NAME,org.telegram.messenger,Telegram",
    "PROCESS-NAME,org.telegram.messenger.web,Telegram",
    "PROCESS-NAME,org.thunderdog.challegram,Telegram",
    "RULE-SET,Telegram,Telegram",

    // --------------------------------------------------------------
    // 10. Instagram
    // --------------------------------------------------------------
    "PROCESS-NAME,com.instagram.android,Instagram",
    "RULE-SET,Instagram,Instagram",

    // --------------------------------------------------------------
    // 11. Google Photos
    // --------------------------------------------------------------
    "PROCESS-NAME,com.google.android.apps.photos,Google Photos",
    "DOMAIN-SUFFIX,photos.google.com,Google Photos",
    "DOMAIN-SUFFIX,photos.app.goo.gl,Google Photos",
    "DOMAIN,photoslibrary.googleapis.com,Google Photos",
    "DOMAIN,photosdata-pa.googleapis.com,Google Photos",
    "DOMAIN,photos.googleapis.com,Google Photos",
    "DOMAIN,photos.fife.usercontent.google.com,Google Photos",
    "DOMAIN,photos-ugc.l.googleusercontent.com,Google Photos",
    "DOMAIN-SUFFIX,photospicker.googleapis.com,Google Photos",

    // --------------------------------------------------------------
    // 12. Essential Domestic & Private Rules
    // --------------------------------------------------------------
    "GEOSITE,private,国内直连",
    "GEOSITE,cn,国内直连",
    "RULE-SET,TelegramIP,Telegram,no-resolve",
    "GEOIP,private,国内直连,no-resolve",
    "GEOIP,cn,国内直连,no-resolve",

    // --------------------------------------------------------------
    // 13. Final Fallback
    // --------------------------------------------------------------
    "MATCH,自动选择"

  ];

  return config;
};