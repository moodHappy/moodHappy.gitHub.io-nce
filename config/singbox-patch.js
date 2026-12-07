/*
 * sing-box 专用扩展补丁（建议保存为 singbox-patch.js 上传至 GitHub）
 * 约定入口函数名：patchSingBox(sbConfig, clashConfig)
 */
function patchSingBox(sbConfig, clashConfig) {
  if (!sbConfig || typeof sbConfig !== 'object') {
    return sbConfig;
  }

  /* ==================== 1. 可自定义开关区 ==================== */
  var PATCH_OPTIONS = {
    /* 屏蔽 QUIC (UDP 443)，提升代理稳定性与油管加载速度 */
    blockQuic: true,

    /* 调整自动测速分组 (urltest) 的测速频率与延迟容差 */
    urltestInterval: '3m',
    urltestTolerance: 50,

    /* DNS IP 策略：'ipv4_only' | 'prefer_ipv4' | 'prefer_ipv6' | 'ipv6_only' */
    dnsStrategy: 'ipv4_only',

    /* 自定义强制直连域名后缀（例如：['company.com', 'nas.local']） */
    customDirectDomains: [],

    /* 自定义强制走代理域名后缀（例如：['openai.com', 'claude.ai']） */
    customProxyDomains: [],

    /* 是否开启本地调试面板 API（普通用户保持 false 即可） */
    enableClashApi: false,
    clashApiController: '127.0.0.1:9090',
    clashApiSecret: ''
  };

  /* ==================== 2. 查找主策略组 Tag ==================== */
  var outbounds = Array.isArray(sbConfig.outbounds) ? sbConfig.outbounds : [];
  var mainSelectorTag = 'direct';
  for (var i = 0; i < outbounds.length; i++) {
    if (outbounds[i] && outbounds[i].type === 'selector' && outbounds[i].tag) {
      mainSelectorTag = outbounds[i].tag;
      break;
    }
  }

  /* ==================== 3. 调整测速组参数 ==================== */
  for (var j = 0; j < outbounds.length; j++) {
    var ob = outbounds[j];
    if (ob && ob.type === 'urltest') {
      ob.interval = PATCH_OPTIONS.urltestInterval;
      ob.tolerance = PATCH_OPTIONS.urltestTolerance;
    }
  }

  /* ==================== 4. DNS 与 TUN 规范清理 ==================== */
  if (sbConfig.dns && typeof sbConfig.dns === 'object') {
    sbConfig.dns.strategy = PATCH_OPTIONS.dnsStrategy;
    delete sbConfig.dns.independent_cache;
  }

  if (Array.isArray(sbConfig.inbounds)) {
    for (var k = 0; k < sbConfig.inbounds.length; k++) {
      var inb = sbConfig.inbounds[k];
      if (inb && inb.type === 'tun') {
        delete inb.stack;
      }
    }
  }

  if (sbConfig.experimental && sbConfig.experimental.cache_file) {
    delete sbConfig.experimental.cache_file.store_rdrc;
  }

  if (PATCH_OPTIONS.enableClashApi) {
    if (!sbConfig.experimental) sbConfig.experimental = {};
    sbConfig.experimental.clash_api = {
      external_controller: PATCH_OPTIONS.clashApiController
    };
    if (PATCH_OPTIONS.clashApiSecret) {
      sbConfig.experimental.clash_api.secret = PATCH_OPTIONS.clashApiSecret;
    }
  }

  /* ==================== 5. 路由规则注入与规范检查 ==================== */
  if (sbConfig.route && Array.isArray(sbConfig.route.rules)) {
    var rules = sbConfig.route.rules;

    /* 确保所有带 outbound 的规则都显式包含 action: "route" */
    for (var r = 0; r < rules.length; r++) {
      if (rules[r] && rules[r].outbound && !rules[r].action) {
        rules[r].action = 'route';
      }
    }

    /* 找到 hijack-dns 之后的插入点 */
    var insertIdx = 0;
    for (var idx = 0; idx < rules.length; idx++) {
      if (rules[idx] && (rules[idx].action === 'sniff' || rules[idx].action === 'hijack-dns')) {
        insertIdx = idx + 1;
      }
    }

    var injected = [];

    if (PATCH_OPTIONS.blockQuic) {
      var hasQuicBlock = false;
      for (var q = 0; q < rules.length; q++) {
        if (
          rules[q] &&
          rules[q].network === 'udp' &&
          rules[q].action === 'reject' &&
          Array.isArray(rules[q].port) &&
          rules[q].port.indexOf(443) !== -1
        ) {
          hasQuicBlock = true;
          break;
        }
      }
      if (!hasQuicBlock) {
        injected.push({
          network: 'udp',
          port: [443],
          action: 'reject'
        });
      }
    }

    if (PATCH_OPTIONS.customDirectDomains.length > 0) {
      injected.push({
        domain_suffix: PATCH_OPTIONS.customDirectDomains,
        action: 'route',
        outbound: 'direct'
      });
    }

    if (PATCH_OPTIONS.customProxyDomains.length > 0 && mainSelectorTag !== 'direct') {
      injected.push({
        domain_suffix: PATCH_OPTIONS.customProxyDomains,
        action: 'route',
        outbound: mainSelectorTag
      });
    }

    if (injected.length > 0) {
      Array.prototype.splice.apply(rules, [insertIdx, 0].concat(injected));
    }
  }

  return sbConfig;
}