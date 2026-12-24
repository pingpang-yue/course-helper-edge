/* 模型链与降级测试：
 *   ① 模型链：豆包未指定模型（含旧版 auto）走队列 / 指定具体模型只试该模型 / 非豆包不加队列、空模型回落服务商预设
 *   ② 错误归类：哪些错误该换模型，哪些该降级参数、哪些直接抛
 *   ③ 端到端：404 换下一个模型、thinking 被拒降级、response_format 被拒降级、全部失败要报错
 */
'use strict';
const B = require('../background.js');
const { createAssert } = require('./helpers');
const ok = createAssert();

const BASE = {
  apiBase: 'https://ark.cn-beijing.volces.com/api/v3',
  apiKey: 'test-key',
  autoMode: true,
  provider: 'doubao',
  apiModel: 'auto',
  jsonMode: 'auto',
  thinkingMode: 'auto',
  temperature: 0.2,
  maxTokens: 800,
  timeout: 5000
};

const PAYLOAD = {
  type: 'single',
  stem: '以下哪个是中国的首都？',
  options: [
    { key: 'A', text: '上海' },
    { key: 'B', text: '北京' },
    { key: 'C', text: '广州' },
    { key: 'D', text: '成都' }
  ]
};

/** 打桩 fetch，记录每次请求体，按 handler 返回 */
function stubFetch(handler) {
  const calls = [];
  global.fetch = async (url, opt) => {
    const body = JSON.parse(opt.body || '{}');
    calls.push({ url, body });
    const r = handler(body, calls.length) || {};
    if (r.status === 200) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ choices: [{ message: { content: r.content } }] })
      };
    }
    return { ok: false, status: r.status || 500, text: async () => r.body || 'error' };
  };
  return calls;
}

const ANSWER = '{"answer":["B"],"confidence":0.93,"reason":"常识"}';

(async () => {
  /* ---------------- ① 模型链 ---------------- */
  const chainAuto = B.autoModelChain(Object.assign({}, BASE));
  ok(chainAuto.length === B.AUTO_MODELS.length, '① 豆包未指定模型：队列长度等于豆包候选模型数');
  ok.eq(chainAuto[0], B.AUTO_MODELS[0], '① 豆包未指定模型：队首是最快的 turbo 模型');

  const chainLocked = B.autoModelChain(Object.assign({}, BASE, { autoMode: false, apiModel: 'doubao-seed-1-6-250615' }));
  ok.eq(chainLocked, ['doubao-seed-1-6-250615'], '① 指定具体模型后只试该模型');

  const chainDS = B.autoModelChain(Object.assign({}, BASE, { provider: 'deepseek', apiModel: 'deepseek-chat' }));
  ok.eq(chainDS, ['deepseek-chat'], '① 非豆包服务商不追加豆包模型');

  const chainKimiEmpty = B.autoModelChain(Object.assign({}, BASE, { provider: 'kimi', apiModel: '' }));
  ok.eq(chainKimiEmpty, ['kimi-k3.1-pro'], '① 服务商没填模型时回落该厂商预设模型');
  const chainQwenAuto = B.autoModelChain(Object.assign({}, BASE, { provider: 'qwen', apiModel: 'auto' }));
  ok.eq(chainQwenAuto, ['qwen-plus'], '① 非豆包遗留 auto 不走豆包队列，回落该厂商预设模型');

  /* ---------------- ② 错误归类 ---------------- */
  const err = (status, body) => Object.assign(new Error('HTTP ' + status), { status, body });
  ok.eq(B.isModelUnavailable(err(404, '{"error":"not found"}')), true, '② 404 → 换模型');
  ok.eq(B.isModelUnavailable(err(403, '{"error":"no permission"}')), true, '② 403 → 换模型');
  ok.eq(B.isModelUnavailable(err(400, '{"message":"The model does not exist"}')), true, '② 400 模型不存在 → 换模型');
  ok.eq(B.isModelUnavailable(err(400, '{"message":"response_format is unsupported"}')), false, '② 400 JSON 模式不支持 → 不换模型');
  ok.eq(B.isModelUnavailable(err(401, '{"message":"invalid api key"}')), false, '② 401 Key 错 → 不换模型（白试）');

  ok.eq(B.wantThinking(Object.assign({}, BASE)), true, '② 豆包默认带 thinking');
  ok.eq(B.wantThinking(Object.assign({}, BASE, { thinkingMode: 'off' })), false, '② thinkingMode=off 时不发');
  ok.eq(B.wantThinking(Object.assign({}, BASE, { provider: 'custom' })), false, '② 自定义接口不发 thinking');

  /* ---------------- ③-a 404 自动换模型 ---------------- */
  B.resetAutoState();
  let calls = stubFetch((body, n) => (n === 1 ? { status: 404, body: 'model not found' } : { status: 200, content: ANSWER }));
  let parsed = await B.askModel(PAYLOAD, BASE);
  ok.eq(calls.length, 2, '③a 第一个模型 404 后自动换第二个');
  ok.eq(calls[0].body.model, B.AUTO_MODELS[0], '③a 第一次试的是队首模型');
  ok.eq(calls[1].body.model, B.AUTO_MODELS[1], '③a 第二次试的是队列第二个');
  ok.eq(parsed.answer, ['B'], '③a 换模型后拿到正确答案');
  ok.eq(parsed.model, B.AUTO_MODELS[1], '③a 返回值带上实际使用的模型');
  ok.eq(calls[0].body.thinking, { type: 'auto' }, '③a 豆包请求里带 thinking: auto');

  // 上次成功的模型要排到队首
  const chainReordered = B.autoModelChain(Object.assign({}, BASE));
  ok.eq(chainReordered[0], B.AUTO_MODELS[1], '③a 上次成功的模型下次排到队首');

  /* ---------------- ③-b thinking 被拒 → 降级 ---------------- */
  B.resetAutoState();
  calls = stubFetch((body, n) =>
    n === 1 ? { status: 400, body: '{"message":"thinking is not supported by this model"}' } : { status: 200, content: ANSWER }
  );
  parsed = await B.askModel(PAYLOAD, BASE);
  ok.eq(calls.length, 2, '③b thinking 被拒后重试一次');
  ok.eq(calls[1].body.thinking, undefined, '③b 重试时去掉了 thinking 参数');
  ok.eq(parsed.answer, ['B'], '③b 降级后仍然答对');
  ok.eq(parsed.thinkingOff, true, '③b 标记 thinkingOff，日志可说明降级');

  /* ---------------- ③-c response_format 被拒 → 降级 ---------------- */
  B.resetAutoState();
  calls = stubFetch((body, n) =>
    n === 1
      ? { status: 400, body: '{"message":"response_format json_object is unsupported"}' }
      : { status: 200, content: ANSWER }
  );
  parsed = await B.askModel(PAYLOAD, BASE);
  ok.eq(calls.length, 2, '③c JSON 模式被拒后重试一次');
  ok.eq(calls[0].body.response_format, { type: 'json_object' }, '③c 第一次带 response_format');
  ok.eq(calls[1].body.response_format, undefined, '③c 重试时去掉了 response_format');
  ok.eq(parsed.jsonOff, true, '③c 标记 jsonOff');

  /* ---------------- ③-d 全部失败要报错 ---------------- */
  B.resetAutoState();
  calls = stubFetch(() => ({ status: 404, body: 'model not found' }));
  let threw = '';
  try {
    await B.askModel(PAYLOAD, BASE);
  } catch (e) {
    threw = e.message;
  }
  ok.eq(calls.length, B.AUTO_MODELS.length, '③d 所有模型都试过一遍');
  ok.contains(threw, 'HTTP 404', '③d 全部失败时抛出最后一个错误');

  /* ---------------- ③-e Key 错不空转 ---------------- */
  B.resetAutoState();
  calls = stubFetch(() => ({ status: 401, body: '{"message":"invalid api key"}' }));
  threw = '';
  try {
    await B.askModel(PAYLOAD, BASE);
  } catch (e) {
    threw = e.message;
  }
  ok.eq(calls.length, 1, '③e 401 只试一次，不在 5 个模型上白转');
  ok.contains(threw, '401', '③e 401 原样抛出');

  const res = ok.summary();
  module.exports = { fail: res.fail, pass: res.pass };
  process.exitCode = res.fail ? 1 : 0;
})().catch((e) => {
  console.log('CRASH ' + e.stack);
  process.exitCode = 99;
});
