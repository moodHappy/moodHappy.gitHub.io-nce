const main = (config) => {
  if (!config || typeof config !== "object") return config;

  const names = (config.proxies || [])
    .map((p) => p && p.name)
    .filter(Boolean);

  const proxies = names.length ? names : ["DIRECT"];

  config["mode"] = "rule";
  config["ipv6"] = false;
  config["log-level"] = "error";
  config["geodata-mode"] = false;

  config["dns"] = {
    "enable": true,
    "ipv6": false,
    "respect-rules": true,
    "enhanced-mode": "fake-ip",
    "fake-ip-range": "198.18.0.1/16",
    "default-nameserver": ["223.5.5.5"],
    "nameserver": ["https://1.1.1.1/dns-query"],
    "proxy-server-nameserver": ["https://223.5.5.5/dns-query"]
  };

  config["tun"] = {
    "enable": true,
    "stack": "gvisor",
    "auto-route": true,
    "auto-detect-interface": true,
    "dns-hijack": ["any:53", "tcp://any:53"]
  };

  config["proxy-groups"] = [
    {
      "name": "节点选择",
      "type": "select",
      "proxies": ["自动选择", ...proxies]
    },
    {
      "name": "自动选择",
      "type": "url-test",
      "proxies": proxies,
      "url": "https://www.gstatic.com/generate_204",
      "interval": 300,
      "tolerance": 50
    },
    {
      "name": "YouTube",
      "type": "select",
      "proxies": ["节点选择", "自动选择", ...proxies, "DIRECT"]
    }
  ];

  config["rule-providers"] = {
    "YouTube": {
      "type": "http",
      "behavior": "domain",
      "format": "mrs",
      "url": "https://cdn.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@meta/geo/geosite/youtube.mrs",
      "path": "./rules/geosite-youtube.mrs",
      "interval": 86400
    }
  };

  config["rules"] = [
    "IP-CIDR,1.1.1.1/32,节点选择,no-resolve",
    "RULE-SET,YouTube,YouTube",
    "MATCH,DIRECT"
  ];

  return config;
};