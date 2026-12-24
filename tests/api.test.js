/* 接口层回归测试 ③：URL 规范化 + 提示词拼装 + 模型输出解析（豆包 / DeepSeek 共用这套逻辑） */
'use strict';
const { createAssert } = require('./helpers');
const B = require('../background.js');
const ok = createAssert();

const OPTS = [
  { key: 'A', text: '上海' },
  { key: 'B', text: '北京' },
  { key: 'C', text: '广州' },
  { key: 'D', text: '成都' }
];

/* ---------------- URL ---------------- */
ok.eq(
  B.endpointOf('https://ark.cn-beijing.volces.com/api/v3'),
  'https://ark.cn-beijing.volces.com/api/v3/chat/completions',
  '豆包 base 自动补 /chat/completions'
);
ok.eq(
  B.endpointOf('https://api.deepseek.com/v1/'),
  'https://api.deepseek.com/v1/chat/completions',
  'DeepSeek base（带尾斜杠）正确拼接'
);
ok.eq(
  B.endpointOf('https://x.com/v1/chat/completions'),
  'https://x.com/v1/chat/completions',
  '已含完整路径时不重复拼接'
);
ok.eq(B.endpointOf(''), '', '空 base 返回空串（调用处会报错提示）');

/* ---------------- 预设 ---------------- */
ok.eq(B.PROVIDERS.doubao.base, 'https://ark.cn-beijing.volces.com/api/v3', '豆包预设 base');
ok(B.PROVIDERS.doubao.model.length > 0, '豆包预设带默认模型');
ok.eq(B.PROVIDERS.deepseek.model, 'deepseek-chat', 'DeepSeek 预设模型');
const EXPECT_PRESETS = {
  qwen: ['https://dashscope.aliyuncs.com/compatible-mode/v1', 'qwen-plus'],
  kimi: ['https://api.moonshot.cn/v1', 'kimi-k3.1-pro'],
  zhipu: ['https://open.bigmodel.cn/api/paas/v4', 'glm-5.3-flash'],
  siliconflow: ['https://api.siliconflow.cn/v1', 'deepseek-ai/DeepSeek-V4-Flash'],
  hunyuan: ['https://api.hunyuan.cloud.tencent.com/v1', 'hy4'],
  openai: ['https://api.openai.com/v1', 'gpt-4o-mini']
};
for (const [k, [base, model]] of Object.entries(EXPECT_PRESETS)) {
  ok.eq(B.PROVIDERS[k] && B.PROVIDERS[k].base, base, k + ' 预设 base');
  ok.eq(B.PROVIDERS[k] && B.PROVIDERS[k].model, model, k + ' 预设模型');
}
ok.eq(Object.keys(B.PROVIDERS).length, 9, '预设共 9 项（8 家厂商 + 自定义）');

/* ---------------- 提示词 ---------------- */
const msgs = B.buildMessages({ type: 'single', stem: '中国的首都是？', options: OPTS, hint: '常识题' });
ok.eq(msgs.length, 2, '提示词为 system + user 两条');
ok.eq(msgs[0].role, 'system', '第一条是 system');
ok.contains(msgs[0].content, 'JSON', 'system 里要求输出 JSON');
ok.contains(msgs[1].content, '中国的首都是？', 'user 消息包含题干');
ok.contains(msgs[1].content, 'B. 北京', 'user 消息包含选项');
ok.contains(msgs[1].content, '常识题', 'user 消息带上课程提示');
ok.contains(msgs[1].content, '单选题', 'user 消息标注题型');

const msgsFill = B.buildMessages({ type: 'fill', stem: 'TCP 建立连接需要几次握手？', options: [] });
ok.contains(msgsFill[1].content, '填空', '填空题提示词标注填空');

/* ---------------- 解析：标准 JSON ---------------- */
let r = B.parseAnswer('{"answer":["B"],"confidence":0.93,"reason":"常识"}', 'single', OPTS);
ok.eq(r.answer, ['B'], '标准 JSON：解析出 B');
ok.eq(r.confidence, 0.93, '标准 JSON：置信度保留');
ok.eq(r.reason, '常识', '标准 JSON：理由保留');

/* 带 ``` 围栏 */
r = B.parseAnswer('```json\n{"answer": ["A", "C"], "confidence": 0.8}\n```', 'multi', OPTS);
ok.eq(r.answer, ['A', 'C'], '带代码围栏：多选解析出 A、C');

/* 答案写成连写字母 */
r = B.parseAnswer('{"answer":"AC","confidence":0.7}', 'multi', OPTS);
ok.eq(r.answer, ['A', 'C'], '连写字符串 AC 拆成两个选项');

/* 中文顿号分隔 */
r = B.parseAnswer('{"answer":"A、D"}', 'multi', OPTS);
ok.eq(r.answer, ['A', 'D'], '顿号分隔的答案能拆开');

/* 多选题结果排序 */
r = B.parseAnswer('{"answer":["D","A"]}', 'multi', OPTS);
ok.eq(r.answer, ['A', 'D'], '多选答案按字母排序');

/* 单选题给了多个 → 只留第一个 */
r = B.parseAnswer('{"answer":["A","B"]}', 'single', OPTS);
ok.eq(r.answer, ['A'], '单选只保留一个答案');

/* 置信度越界被夹紧 */
r = B.parseAnswer('{"answer":["B"],"confidence":1.7}', 'single', OPTS);
ok.eq(r.confidence, 1, '置信度大于 1 被夹到 1');
r = B.parseAnswer('{"answer":["B"],"confidence":-3}', 'single', OPTS);
ok.eq(r.confidence, 0, '置信度为负被夹到 0');

/* 没给置信度 → 默认 0.7 */
r = B.parseAnswer('{"answer":["B"]}', 'single', OPTS);
ok.eq(r.confidence, 0.7, '缺省置信度回落到 0.7');

/* 答案字母不在选项里 → 丢弃 */
r = B.parseAnswer('{"answer":["Z"]}', 'single', OPTS);
ok.eq(r.answer, [], '不属于选项的字母被丢弃');
ok.eq(r.confidence, 0, '没有有效答案时置信度为 0');

/* 完全不是 JSON 的兜底解析 */
r = B.parseAnswer('我认为答案是 B，因为北京是首都。', 'single', OPTS);
ok.eq(r.answer, ['B'], '纯文本回答也能抠出字母 B');

/* ---------------- 解析：判断题 ---------------- */
const JUDGE = [
  { key: 'A', text: '正确' },
  { key: 'B', text: '错误' }
];
let j = B.parseAnswer('{"answer":["正确"],"confidence":0.9}', 'judge', JUDGE);
ok.eq(j.answer, ['__T'], '判断题「正确」先标记为 __T');
j = B.resolveJudgeKeys(j, { type: 'judge', options: JUDGE });
ok.eq(j.answer, ['A'], '判断题「正确」映射到选项 A');

let j2 = B.parseAnswer('{"answer":"错误"}', 'judge', JUDGE);
j2 = B.resolveJudgeKeys(j2, { type: 'judge', options: JUDGE });
ok.eq(j2.answer, ['B'], '判断题「错误」映射到选项 B');

let j3 = B.parseAnswer('{"answer":["对"]}', 'judge', JUDGE);
j3 = B.resolveJudgeKeys(j3, { type: 'judge', options: JUDGE });
ok.eq(j3.answer, ['A'], '判断题「对」映射到选项 A');

let j4 = B.parseAnswer('{"answer":["T"]}', 'judge', [{ key: 'A', text: '√' }, { key: 'B', text: '×' }]);
j4 = B.resolveJudgeKeys(j4, { type: 'judge', options: [{ key: 'A', text: '√' }, { key: 'B', text: '×' }] });
ok.eq(j4.answer, ['A'], '判断题 T 映射到「√」');

/* 没有选项的判断题 → 保留 T/F */
let j5 = B.parseAnswer('{"answer":["正确"]}', 'judge', []);
j5 = B.resolveJudgeKeys(j5, { type: 'judge', options: [] });
ok.eq(j5.answer, ['T'], '无选项判断题退化为 T');

/* ---------------- 解析：填空 ---------------- */
r = B.parseAnswer('{"answer":["三次"],"confidence":0.85}', 'fill', []);
ok.eq(r.answer, ['三次'], '填空题保留原始文字');
ok.eq(r.confidence, 0.85, '填空题置信度保留');

r = B.parseAnswer('{"answer":["两次","第一次"]}', 'fill', []);
ok.eq(r.answer.length, 2, '填空题多空返回多个值');

/* ---------------- 缓存 key ---------------- */
const k1 = B.cacheKey({ type: 'single', stem: 'X', options: OPTS }, { apiModel: 'm1' });
const k2 = B.cacheKey({ type: 'single', stem: 'X', options: OPTS }, { apiModel: 'm1' });
const k3 = B.cacheKey({ type: 'single', stem: 'X', options: OPTS }, { apiModel: 'm2' });
ok.eq(k1, k2, '同样的题 + 同样的模型 → 相同缓存 key');
ok(k1 !== k3, '换模型后缓存 key 变化');

const res = ok.summary();
module.exports = { fail: res.fail, pass: res.pass };
process.exitCode = res.fail ? 1 : 0;
