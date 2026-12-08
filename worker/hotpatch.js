const PATCH_VERSION = '1.0.0';

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' }
  });
}

function parseSemver(v) {
  const clean = String(v || '').trim().replace(/^v/i, '').split('-')[0];
  if (!clean) return null;
  const parts = clean.split('.').map(n => parseInt(n, 10));
  if (parts.some(n => !Number.isFinite(n))) return null;
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

// 比较版本号：a >= b 返回 >= 0，a < b 返回 < 0，无法解析返回 null
function cmpVer(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return null;
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

/**
 * 在这里编写面向未来 sing-box 版本的热补丁逻辑
 *
 * @param {object} sbConfig     主 Worker 生成的完整 sing-box JSON（含 outbounds/dns/route/inbounds）
 * @param {object} clashConfig  经过 main() 处理后的 Clash 配置对象
 * @param {object} ctx          上下文：{ ua, rawUa, sbVersion, skipCert, query, jmsUsage }
 * @param {object} env          副 Worker 环境变量
 * @returns {object}            修改后的 sbConfig
 */
function patchSingBox(sbConfig, clashConfig, ctx, env) {
  // 当前主 Worker 已适配 1.12+ / 1.13+ 语法，默认直接透传不做破坏性修改。
  // 未来 sing-box 升级淘汰旧语法时，按下面模式在此处追加迁移规则即可：

  const ver = ctx && ctx.sbVersion ? ctx.sbVersion : '';

  // 示例 1：针对特定及更高版本（如未来 >= 1.15.0）做字段迁移
  // if (ver && cmpVer(ver, '1.15.0') >= 0) {
  //   // 例：清理或迁移废弃的字段
  //   if (sbConfig.dns && 'strategy' in sbConfig.dns) {
  //     // sbConfig.dns.domain_strategy = sbConfig.dns.strategy;
  //     // delete sbConfig.dns.strategy;
  //   }
  // }

  // 示例 2：向下兼容旧客户端（如 < 1.12.0，没有新版 dns type / http_clients）
  // if (ver && cmpVer(ver, '1.12.0') < 0) {
  //   // 可按旧版格式转换 dns.servers / route.rule_set
  // }

  // 示例 3：按节点/出站/规则批量修复
  // if (Array.isArray(sbConfig.outbounds)) {
  //   for (const out of sbConfig.outbounds) {
  //     // ...
  //   }
  // }

  return sbConfig;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/health')) {
      return json({
        ok: true,
        service: 'singbox-hotpatch',
        patchVersion: PATCH_VERSION
      });
    }

    if (request.method === 'POST' && (url.pathname === '/' || url.pathname === '/patch')) {
      if (env && env.PATCH_TOKEN) {
        const auth = request.headers.get('authorization') || '';
        const xToken = request.headers.get('x-patch-token') || '';
        const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
        if (bearer !== env.PATCH_TOKEN && xToken !== env.PATCH_TOKEN) {
          return json({ ok: false, error: 'Unauthorized' }, 401);
        }
      }

      try {
        const body = await request.json();
        const sbConfig = body && body.sbConfig;
        const clashConfig = (body && body.clashConfig) || {};
        const ctx = (body && body.ctx) || {};

        if (!sbConfig || typeof sbConfig !== 'object') {
          return json({ ok: false, error: 'Missing sbConfig' }, 400);
        }

        const patched = patchSingBox(sbConfig, clashConfig, ctx, env) || sbConfig;
        return json({
          ok: true,
          patchVersion: PATCH_VERSION,
          sbConfig: patched
        });
      } catch (err) {
        return json({ ok: false, error: err && err.message ? err.message : 'Bad Request' }, 400);
      }
    }

    return json({ ok: false, error: 'Not Found' }, 404);
  }
};