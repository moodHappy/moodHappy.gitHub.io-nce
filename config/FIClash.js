// ================================================================
  // 10b. Load Balance Group (纯单层 round-robin，所有节点平等轮询)
  // ================================================================

  const extraHelperGroups = [];
  const loadBalanceGroup = proxyNames.length > 0
    ? {
        "name": "负载均衡",
        "type": "load-balance",
        "strategy": "round-robin",
        "proxies": proxyNames.slice(),
        "url": "https://www.gstatic.com/generate_204",
        "interval": 300,
        "timeout": 5000,
        "lazy": true,
        "max-failed-times": 3,
        "expected-status": 204,
        "icon": builtinIcons["_balance"]
      }
    : {
        "name": "负载均衡",
        "type": "select",
        "proxies": ["REJECT"],
        "icon": builtinIcons["_balance"]
      };