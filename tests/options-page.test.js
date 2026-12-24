/* 设置页测试：
 *   ① options.js 里引用的每个元素 id 都真的存在于 options.html
 *   ② 旧的自动模式设置载入后：手动配置区常显、服务商可编辑、apiModel:'auto' 回落到豆包默认模型
 *   ③ 切换每个常见厂商：Base URL / 模型自动匹配，说明和 Key 链接跟着换
 *   ④ 保存时尊重所选服务商，不再写入 autoMode
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { createAssert } = require('./helpers');
const ok = createAssert();

const ROOT = path.join(__dirname, '..');
const HTML = fs.readFileSync(path.join(ROOT, 'pages', 'options.html'), 'utf8');
const JS = fs.readFileSync(path.join(ROOT, 'pages', 'options.js'), 'utf8');

const SETTINGS = {
  enabled: true,
  autoMode: true, // 旧版遗留字段
  provider: 'doubao',
  apiBase: 'https://ark.cn-beijing.volces.com/api/v3',
  apiModel: 'auto', // 旧版遗留值
  apiKey: 'test-key',
  temperature: 0.2,
  maxTokens: 800,
  timeout: 45000,
  jsonMode: 'auto',
  thinkingMode: 'auto',
  siteMode: 'adaptive',
  blockedSites: [],
  courseHint: '',
  video: {},
  quiz: {}
};

const EXPECT = {
  doubao: { base: 'https://ark.cn-beijing.volces.com/api/v3', model: 'doubao-seed-2-2-turbo-261215' },
  deepseek: { base: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  qwen: { base: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
  kimi: { base: 'https://api.moonshot.cn/v1', model: 'kimi-k3.1-pro' },
  zhipu: { base: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-5.3-flash' },
  siliconflow: { base: 'https://api.siliconflow.cn/v1', model: 'deepseek-ai/DeepSeek-V4-Flash' },
  hunyuan: { base: 'https://api.hunyuan.cloud.tencent.com/v1', model: 'hy4' },
  openai: { base: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  custom: { base: '', model: '' }
};

(async () => {
  /* ---------------- ① id 完整性 ---------------- */
  const htmlIds = new Set(Array.from(HTML.matchAll(/id="([^"]+)"/g)).map((m) => m[1]));
  const used = new Set();
  for (const m of JS.matchAll(/\$\('([^']+)'\)/g)) used.add(m[1]);
  for (const m of JS.matchAll(/\['([a-zA-Z0-9_]+)',\s*'[a-zA-Z0-9_.]+',\s*'(?:check|text|number)'\]/g)) used.add(m[1]);
  const missing = Array.from(used).filter((x) => !htmlIds.has(x));
  ok.eq(missing, [], 'options.js 引用的元素 id 全部存在于 options.html（共 ' + used.size + ' 个）');

  /* ---------------- ②③④ 真实渲染 ---------------- */
  const dom = new JSDOM(HTML, { url: 'https://local.test/options.html', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  const saved = [];
  w.chrome = {
    storage: {
      local: {
        get: (keys, cb) => cb({ ch_settings: JSON.parse(JSON.stringify(SETTINGS)) }),
        set: (o, cb) => {
          saved.push(JSON.parse(JSON.stringify(o.ch_settings || {})));
          if (cb) cb();
        }
      }
    },
    tabs: { query: (q, cb) => cb([]), sendMessage: () => {} },
    runtime: { openOptionsPage() {}, lastError: null }
  };

  w.eval(JS);
  w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
  await new Promise((r) => setTimeout(r, 30));

  const $ = (id) => w.document.getElementById(id);

  ok.eq($('autoMode'), null, '② 设置页已删掉豆包自动模式开关');
  ok(!/autoMode|豆包自动模式/.test(HTML), '② options.html 不再出现 autoMode / 豆包自动模式');
  ok.eq($('manualBox').style.display, '', '② 手动配置区始终显示');
  ok.eq($('provider').disabled, false, '② 服务商下拉可编辑');
  ok.eq($('provider').value, 'doubao', '② 旧设置默认落在豆包');
  ok.eq($('apiModel').value, EXPECT.doubao.model, '② 旧的 apiModel:auto 迁移为豆包默认模型');
  ok.eq($('apiBase').value, EXPECT.doubao.base, '② Base URL 保持方舟地址');
  ok.eq($('apiKey').value, 'test-key', '② API Key 依然可见可编辑');
  ok.eq($('thinkingMode').value, 'auto', '② 思考模式默认 auto');

  const opts = Array.from($('provider').options).map((o) => o.value);
  ok.eq(opts, Object.keys(EXPECT), '② 服务商下拉包含全部 9 个预设（8 家厂商 + 自定义）');

  /* ③ 逐个切换厂商，URL / 模型 / 提示自动匹配 */
  for (const p of opts) {
    $('provider').value = p;
    $('provider').dispatchEvent(new w.Event('change'));
    ok.eq($('apiBase').value, EXPECT[p].base, '③ 切到 ' + p + ' 自动填 Base URL');
    ok.eq($('apiModel').value, EXPECT[p].model, '③ 切到 ' + p + ' 自动填默认模型');
    if (p !== 'custom') {
      ok(/^https:\/\//.test($('apiBase').value), '③ ' + p + ' 的 Base URL 是 https 地址');
      ok.eq($('keyHint'), null, '③ ' + p + ' 不再显示申请 Key 提示（按用户要求已删）');
    }
  }

  /* ④ 保存 DeepSeek：尊重所选，不再被拉回豆包，也不再写 autoMode */
  $('provider').value = 'deepseek';
  $('provider').dispatchEvent(new w.Event('change'));
  $('btnSave').click();
  await new Promise((r) => setTimeout(r, 30));
  const s1 = saved[saved.length - 1] || {};
  ok.eq(s1.provider, 'deepseek', '④ 保存时尊重所选 DeepSeek');
  ok.eq(s1.apiBase, EXPECT.deepseek.base, '④ 保存 DeepSeek 的 Base URL');
  ok.eq(s1.apiModel, 'deepseek-chat', '④ 保存 DeepSeek 的模型');
  ok.eq(Object.prototype.hasOwnProperty.call(s1, 'autoMode'), false, '④ 保存结果不再写入 autoMode');

  /* ⑤ 切 Kimi 再保存：Base URL / 模型跟着换 */
  $('provider').value = 'kimi';
  $('provider').dispatchEvent(new w.Event('change'));
  $('btnSave').click();
  await new Promise((r) => setTimeout(r, 30));
  const s2 = saved[saved.length - 1] || {};
  ok.eq(s2.provider, 'kimi', '⑤ 保存时尊重所选 Kimi');
  ok.eq(s2.apiBase, EXPECT.kimi.base, '⑤ 保存 Kimi 的 Base URL');
  ok.eq(s2.apiModel, EXPECT.kimi.model, '⑤ 保存 Kimi 的默认模型');

  /* ⑥ 视觉兜底设置：默认关闭、默认通义 VL 预设、切换自动匹配 URL/模型、保存写入 */
  const VISION_EXPECT = {
    deepseek: { base: 'https://api.deepseek.com/v1', model: 'deepseek-flash' },
    qwen: { base: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-vl-max' },
    doubao: { base: 'https://ark.cn-beijing.volces.com/api/v3', model: 'doubao-1-5-vision-pro-32k-250115' },
    openai: { base: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
    custom: { base: '', model: '' }
  };
  ok.eq($('visionEnabled').checked, false, '⑥ 视觉兜底默认关闭');
  ok.eq($('visionProvider').value, 'deepseek', '⑥ 视觉服务商默认 DeepSeek');
  ok.eq($('visionBase').value, VISION_EXPECT.deepseek.base, '⑥ 视觉 Base URL 默认 DeepSeek');
  ok.eq($('visionModel').value, VISION_EXPECT.deepseek.model, '⑥ 视觉模型默认 deepseek-flash');
  ok.eq(Array.from($('visionProvider').options).map((o) => o.value), Object.keys(VISION_EXPECT), '⑥ 视觉服务商下拉 5 项');
  for (const p of Object.keys(VISION_EXPECT)) {
    $('visionProvider').value = p;
    $('visionProvider').dispatchEvent(new w.Event('change'));
    ok.eq($('visionBase').value, VISION_EXPECT[p].base, '⑥ 切到 ' + p + ' 自动填视觉 Base URL');
    ok.eq($('visionModel').value, VISION_EXPECT[p].model, '⑥ 切到 ' + p + ' 自动填视觉模型');
  }
  $('visionProvider').value = 'deepseek';
  $('visionProvider').dispatchEvent(new w.Event('change'));
  $('visionEnabled').checked = true;
  $('visionApiKey').value = 'vis-key-xyz';
  $('btnSave').click();
  await new Promise((r) => setTimeout(r, 30));
  const s3 = saved[saved.length - 1] || {};
  ok.eq(s3.visionEnabled, true, '⑥ 保存视觉兜底开关');
  ok.eq(s3.visionProvider, 'deepseek', '⑥ 保存视觉服务商');
  ok.eq(s3.visionModel, 'deepseek-flash', '⑥ 保存视觉模型');
  ok.eq(s3.visionApiKey, 'vis-key-xyz', '⑦ 保存视觉 API Key');

  const res = ok.summary();
  module.exports = { fail: res.fail, pass: res.pass };
  process.exitCode = res.fail ? 1 : 0;
})().catch((e) => {
  console.log('CRASH ' + e.stack);
  process.exitCode = 99;
});