/* 视觉兜底测试：
 *   ① 视觉服务商预设完整（qwen / doubao / openai / custom）
 *   ② postVisionChat 发送 OpenAI 兼容的多模态请求（text + image_url），用视觉 Key
 *   ③ maybeVisionFallback：高置信度不触发；未开启/没 Key/没位置不触发；
 *      低置信度触发 → 截图回调 → 视觉答案替换；失败时保留原答案并带 visionError
 */
'use strict';
const { createAssert } = require('./helpers');
const B = require('../background.js');
const ok = createAssert();

const OPTS = [
  { key: 'A', text: '禁止非电工接线' },
  { key: 'B', text: '用铜丝代替保险丝' },
  { key: 'C', text: '乱拉电线' },
  { key: 'D', text: '带电作业' }
];

(async () => {
  /* ① 预设 */
  ok.eq(Object.keys(B.VISION_PROVIDERS), ['deepseek', 'qwen', 'doubao', 'openai', 'custom'], '视觉预设 5 项');
  ok.eq(B.VISION_PROVIDERS.deepseek.base, 'https://api.deepseek.com/v1', 'deepseek 视觉 base 正确');
  ok.eq(B.VISION_PROVIDERS.deepseek.model, 'deepseek-flash', 'deepseek 默认视觉模型 deepseek-flash');
  ok.contains(B.VISION_PROVIDERS.deepseek.note, 'deepseek-flash', 'deepseek 视觉说明提到 deepseek-flash');
  ok.contains(B.VISION_PROVIDERS.qwen.base, 'dashscope.aliyuncs.com', 'qwen 视觉 base 正确');
  ok.eq(B.VISION_PROVIDERS.qwen.model, 'qwen-vl-max', 'qwen 默认视觉模型');
  ok.eq(B.VISION_PROVIDERS.openai.base, 'https://api.openai.com/v1', 'openai 视觉 base 正确');
  ok.eq(B.VISION_PROVIDERS.doubao.base, 'https://ark.cn-beijing.volces.com/api/v3', 'doubao 视觉 base 正确');

  /* ② postVisionChat */
  const settings = {
    visionEnabled: true,
    visionProvider: 'qwen',
    visionBase: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    visionModel: 'qwen-vl-max',
    visionApiKey: 'vis-key-123',
    timeout: 10000,
    quiz: { minConfidence: 0.3 }
  };
  const calls = [];
  const realFetch = global.fetch;
  global.fetch = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ choices: [{ message: { content: '{"answer":["B"],"confidence":0.92,"reason":"视觉识别"}' } }] })
    };
  };

  const prompt = B.buildVisionPrompt({ type: 'single', stem: '乱码', options: OPTS, hint: '安全用电' });
  ok.contains(prompt, '单选题', '视觉提示词标注题型');
  ok.contains(prompt, 'A / B / C / D', '视觉提示词给出选项字母范围');
  ok.contains(prompt, '安全用电', '视觉提示词带课程提示');
  ok(!/乱码/.test(prompt), '视觉提示词不带乱码题干，避免干扰模型');

  const content = await B.postVisionChat(settings, prompt, 'data:image/jpeg;base64,AAAA');
  ok.contains(content, '"answer"', 'postVisionChat 返回模型文本');
  ok.eq(calls.length, 1, 'postVisionChat 发了一次请求');
  const c0 = calls[0];
  ok.contains(c0.url, 'dashscope.aliyuncs.com/compatible-mode/v1/chat/completions', '视觉请求发到视觉 Base URL');
  ok.eq(c0.init.headers.Authorization, 'Bearer vis-key-123', '视觉请求使用视觉 API Key');
  ok.eq(B.visionKeyOf({ visionApiKey: '', visionProvider: 'deepseek', provider: 'deepseek', apiKey: 'ds-key' }), 'ds-key', '同一服务商且视觉 Key 留空时复用文本 Key');
  ok.eq(B.visionKeyOf({ visionApiKey: '', visionProvider: 'qwen', provider: 'deepseek', apiKey: 'ds-key' }), '', '不同服务商不复用文本 Key');
  ok.eq(c0.body.model, 'qwen-vl-max', '视觉请求使用视觉模型');
  const userContent = c0.body.messages[1].content;
  ok(Array.isArray(userContent), '视觉 user 消息是多模态数组');
  ok.eq(userContent[0].type, 'text', '第一段是文字');
  ok.eq(userContent[1].type, 'image_url', '第二段是图片');
  ok.eq(userContent[1].image_url.url, 'data:image/jpeg;base64,AAAA', '图片以 data URL 传入');
  ok.eq(c0.body.response_format, undefined, '视觉请求不强制 response_format');

  /* ③ maybeVisionFallback */
  const payload = {
    type: 'single',
    stem: '尨发尢气尦尣的初尥尩尠是（）',
    options: OPTS,
    visionRect: { x: 10, y: 20, w: 300, h: 180 },
    visionViewport: { w: 1280, h: 720 }
  };
  const low = { answer: [], confidence: 0, reason: '', model: 'deepseek-chat' };

  // 高置信度不触发
  let capCount = 0;
  const cap = async () => {
    capCount++;
    return 'data:image/jpeg;base64,AAAA';
  };
  let out = await B.maybeVisionFallback({ answer: ['A'], confidence: 0.9, model: 'deepseek-chat' }, payload, settings, { capture: cap });
  ok.eq(capCount, 0, '高置信度不调用截图');
  ok.eq(out.answer, ['A'], '高置信度原样返回');

  // 未开启不触发
  out = await B.maybeVisionFallback(low, payload, Object.assign({}, settings, { visionEnabled: false }), { capture: cap });
  ok.eq(capCount, 0, '未开启视觉兜底不截图');
  ok.eq(out.vision, undefined, '未开启视觉兜底不加 vision 标记');

  // 没视觉 Key 且与文本不同服务商不触发
  out = await B.maybeVisionFallback(low, payload, Object.assign({}, settings, { visionApiKey: '', provider: 'openai', apiKey: 'sk-openai' }), { capture: cap });
  ok.eq(capCount, 0, '没视觉 Key 且不同服务商不截图');

  // 视觉 Key 留空但同服务商（deepseek）→ 复用文本 Key 触发
  calls.length = 0;
  global.fetch = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ choices: [{ message: { content: '{"answer":["C"],"confidence":0.9,"reason":"复用 Key"}' } }] })
    };
  };
  out = await B.maybeVisionFallback(
    { answer: [], confidence: 0, model: 'deepseek-chat' },
    payload,
    Object.assign({}, settings, { visionProvider: 'deepseek', visionBase: 'https://api.deepseek.com/v1', visionModel: 'deepseek-flash', visionApiKey: '', provider: 'deepseek', apiKey: 'ds-key' }),
    { capture: cap }
  );
  ok.eq(out.vision, true, '视觉 Key 留空但同服务商时也能触发');
  ok.eq(out.answer, ['C'], '复用 Key 的视觉答案生效');
  ok.eq(calls[0].init.headers.Authorization, 'Bearer ds-key', '复用文本 DeepSeek Key 发送视觉请求');
  ok.eq(calls[0].body.model, 'deepseek-flash', '复用 Key 时使用 deepseek-flash 模型');
  capCount = 0;
  global.fetch = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ choices: [{ message: { content: '{"answer":["B"],"confidence":0.92,"reason":"视觉识别"}' } }] })
    };
  };

  // 没位置不触发
  out = await B.maybeVisionFallback(low, Object.assign({}, payload, { visionRect: null }), settings, { capture: cap });
  ok.eq(capCount, 0, '没有题目位置不截图');

  // 低置信度触发 → 用视觉答案
  calls.length = 0;
  out = await B.maybeVisionFallback(low, payload, settings, { capture: cap });
  ok.eq(capCount, 1, '低置信度触发一次截图');
  ok.eq(out.vision, true, '结果带 vision 标记');
  ok.eq(out.answer, ['B'], '视觉答案替换文本答案');
  ok.eq(out.confidence, 0.92, '视觉置信度保留');
  ok.contains(out.model, '（视觉）', '模型标记标明视觉');
  ok.contains(out.model, 'qwen-vl-max', '模型标记带视觉模型名');
  ok.eq(calls.length, 1, '触发时请求了一次视觉接口');

  // 判断题：视觉返回“正确” → 映射到选项键
  global.fetch = async () => ({
    ok: true,
    status: 200,
    text: async () => JSON.stringify({ choices: [{ message: { content: '{"answer":["正确"],"confidence":0.88,"reason":"常识"}' } }] })
  });
  out = await B.maybeVisionFallback(
    { answer: [], confidence: 0, model: 'deepseek-chat' },
    Object.assign({}, payload, {
      type: 'judge',
      options: [
        { key: 'A', text: '正确' },
        { key: 'B', text: '错误' }
      ]
    }),
    settings,
    { capture: cap }
  );
  ok.eq(out.answer, ['A'], '视觉判断题「正确」映射为选项 A');

  // 视觉请求失败：保留原答案并附 visionError
  global.fetch = async () => {
    throw new Error('network down');
  };
  const lowCopy = { answer: [], confidence: 0, model: 'deepseek-chat' };
  out = await B.maybeVisionFallback(lowCopy, payload, settings, { capture: cap });
  ok.eq(out.vision, undefined, '视觉失败不标 vision');
  ok.contains(out.visionError, 'network down', '视觉失败带上 visionError 供日志提示');

  // 截图失败同样只记错误
  global.fetch = realFetch;
  out = await B.maybeVisionFallback({ answer: [], confidence: 0 }, payload, settings, {
    capture: async () => {
      throw new Error('截图失败');
    }
  });
  ok.contains(out.visionError, '截图失败', '截图失败带回 visionError');

  global.fetch = realFetch;
  const res = ok.summary();
  module.exports = { fail: res.fail, pass: res.pass };
  process.exitCode = res.fail ? 1 : 0;
})().catch((e) => {
  console.log('CRASH ' + e.stack);
  process.exitCode = 99;
});