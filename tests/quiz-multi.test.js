/* 多选题专项回归测试：
 *   ① 题干没有关键词，只靠容器里的「多选题」短标签 → 判 multi
 *   ② 纯 div 选项 + 短标签 → 判 multi
 *   ③ 初始勾错一项，目标另两项 → 最终恰好等于目标
 *   ④ click 被 preventDefault 拦掉的顽固 input → forceCheck 兜底
 *   ⑤ readSelection 只读真实选中态
 *   ⑥ 模型只给 1 个答案时多选仍能正确落 1 项
 *   ⑦ 答案给的是选项原文（封装/多态）→ 反查成 A、D
 *   ⑧ radio 组即便标着多选，也只能按单选处理
 */
'use strict';
const { makeEnv, createAssert } = require('./helpers');
const ok = createAssert();

const BOX_HTML = `
<div class="exam">
  <div class="q" id="m1">
    <span class="kind">多选题</span>
    <div class="question-title">1. 关于面向对象特性，下列说法正确的是：</div>
    <div class="options">
      <label><input type="checkbox" name="m1" value="A">A. 封装</label>
      <label><input type="checkbox" name="m1" value="B">B. 编译</label>
      <label><input type="checkbox" name="m1" value="C">C. 继承</label>
      <label><input type="checkbox" name="m1" value="D">D. 多态</label>
    </div>
  </div>
</div>
`;

const DIV_HTML = `
<div class="exam">
  <div class="paper" id="p2">
    <div class="bar"><em class="type-tag">多选题</em></div>
    <p class="stem">下列属于面向对象三大特性的有哪些</p>
    <ul>
      <li>A. 封装</li>
      <li>B. 继承</li>
      <li>C. 多态</li>
      <li>D. 编译</li>
    </ul>
  </div>
</div>
`;

const RADIO_HTML = `
<div class="exam">
  <div class="q" id="r4">
    <span class="kind">多项选择题</span>
    <div class="question-title">4. 以下关于线程的说法正确的是：</div>
    <div class="options">
      <label><input type="radio" name="r4" value="A">A. 线程共享进程的堆</label>
      <label><input type="radio" name="r4" value="B">B. 线程有独立地址空间</label>
      <label><input type="radio" name="r4" value="C">C. 线程切换比进程慢</label>
      <label><input type="radio" name="r4" value="D">D. 一个进程只能有一个线程</label>
    </div>
  </div>
</div>
`;

(async () => {
  /* ---------------- ①② 题型判定 ---------------- */
  const e1 = makeEnv(BOX_HTML);
  const q1 = e1.CH.quiz.scan().find((q) => q.stem.indexOf('面向对象特性') >= 0);
  ok(!!q1, '① 找到 checkbox 题');
  if (q1) {
    ok.eq(q1.type, 'multi', '① 题干无「多选」字样、只有短标签 → 判为 multi');
    ok.eq(q1.options.map((o) => o.key), ['A', 'B', 'C', 'D'], '① 选项字母 A-D');
    ok.eq(q1.options.map((o) => o.text), ['封装', '编译', '继承', '多态'], '① 选项文本已剥离字母');
    ok.eq(e1.CH.quiz.readSelection(q1).size, 0, '⑤ 初始 0 项选中（readSelection 返回空集）');
  }

  const e2 = makeEnv(DIV_HTML);
  const q2 = e2.CH.quiz.scan().find((q) => q.stem.indexOf('三大特性') >= 0);
  ok(!!q2, '② 找到纯 div 题');
  if (q2) {
    ok.eq(q2.type, 'multi', '② 纯 div + 短标签 → 判为 multi');
    ok.eq(q2.options.length, 4, '② 识别出 4 个 div 选项');
    ok.eq(q2.options[0].input, null, '② div 选项没有 input');
  }

  /* ---------------- ③ 初始勾错一项 ---------------- */
  if (q1) {
    const boxes = Array.from(e1.document.querySelectorAll('#m1 input'));
    boxes[1].checked = true; // 先错勾 B
    ok.eq(Array.from(e1.CH.quiz.readSelection(q1)).join(''), 'B', '③ 前置：只有 B 被勾上');
    const done = await e1.CH.quiz.fill(q1, ['A', 'D']);
    ok(done === true, '③ 多选回填返回成功（读回校验通过）');
    ok.eq(
      boxes.map((b) => (b.checked ? '1' : '0')).join(''),
      '1001',
      '③ 最终选中态恰好是 A、D（B 被清掉，C 未被误勾）'
    );
    ok.eq(Array.from(e1.CH.quiz.readSelection(q1)).sort().join(''), 'AD', '③ readSelection 读回 AD');
  }

  /* ---------------- ⑥ 只给 1 个答案 ---------------- */
  if (q1) {
    const boxes = Array.from(e1.document.querySelectorAll('#m1 input'));
    const done1 = await e1.CH.quiz.fill(q1, ['C']);
    ok(done1 === true, '⑥ 多选只给 1 个答案时也能落位');
    ok.eq(boxes.map((b) => (b.checked ? '1' : '0')).join(''), '0010', '⑥ 只勾 C，A/D 被清掉');
  }

  /* ---------------- ⑦ 文字答案反查字母 ---------------- */
  const e3 = makeEnv(BOX_HTML);
  const q3 = e3.CH.quiz.scan().find((q) => q.stem.indexOf('面向对象特性') >= 0);
  if (q3) {
    const boxes = Array.from(e3.document.querySelectorAll('#m1 input'));
    const done2 = await e3.CH.quiz.fill(q3, ['封装', '多态']);
    ok(done2 === true, '⑦ 文字答案「封装/多态」回填成功');
    ok.eq(boxes.map((b) => (b.checked ? '1' : '0')).join(''), '1001', '⑦ 文字答案被反查成 A、D');
  }

  /* ---------------- ④ click 被拦掉的顽固 input ---------------- */
  const e4 = makeEnv(BOX_HTML);
  const q4b = e4.CH.quiz.scan().find((q) => q.stem.indexOf('面向对象特性') >= 0);
  const stubborn = Array.from(e4.document.querySelectorAll('#m1 input'));
  stubborn.forEach((inp) =>
    inp.addEventListener('click', (ev) => {
      ev.preventDefault(); // 模拟框架拦截：点了不生效
    })
  );
  stubborn[1].checked = true; // B
  if (q4b) {
    const ok4 = await e4.CH.quiz.fill(q4b, ['A', 'D']);
    ok(ok4 === true, '④ 点击被拦截后仍能靠 forceCheck 完成回填');
    ok.eq(stubborn.map((b) => (b.checked ? '1' : '0')).join(''), '1001', '④ 顽固 input 最终选中 A、D');
  }

  /* ---------------- 纯 div 的多选回填 ---------------- */
  if (q2) {
    const done3 = await e2.CH.quiz.fill(q2, ['B', 'C']);
    ok(done3 === true, '② 纯 div 多选回填返回成功');
    const picked = q2.options.filter((o) => /select|active|checked|chosen/i.test(o.el.className || '')).map((o) => o.key);
    ok.eq(picked.sort().join(''), 'BC', '② 纯 div 多选只选中 B、C');
  }

  /* ---------------- ⑧ radio + 多选标签 ---------------- */
  const e5 = makeEnv(RADIO_HTML);
  const q5 = e5.CH.quiz.scan().find((q) => q.stem.indexOf('线程') >= 0);
  ok(!!q5, '⑧ 找到 radio 题');
  if (q5) {
    ok.eq(q5.type, 'single', '⑧ radio 即便标着「多项选择题」也按单选处理');
    const done4 = await e5.CH.quiz.fill(q5, ['A']);
    ok(done4 === true, '⑧ 单选回填成功');
    const radios = Array.from(e5.document.querySelectorAll('#r4 input'));
    ok.eq(radios.map((b) => (b.checked ? '1' : '0')).join(''), '1000', '⑧ 只有 A 被选中');
  }

  /* ---------------- background：mustMulti 提示 + 文字→字母 ---------------- */
  const bg = require('../background.js');
  const OPTS = [
    { key: 'A', text: '封装' },
    { key: 'B', text: '继承' },
    { key: 'C', text: '多态' }
  ];
  const withHint = bg.buildMessages({ type: 'multi', stem: '测试题干', options: OPTS, mustMulti: true });
  ok.contains(withHint[1].content, '这是多选题', '追问时提示词里带「这是多选题」');
  const noHint = bg.buildMessages({ type: 'multi', stem: '测试题干', options: OPTS });
  ok(noHint[1].content.indexOf('这是多选题') < 0, '首次提问不带 mustMulti 提示');

  const pText = bg.parseAnswer('{"answer":["封装","多态"],"confidence":0.8}', 'multi', OPTS);
  ok.eq(pText.answer.join(''), 'AC', 'background 把选项原文反查成字母 A、C');
  ok.eq(pText.confidence, 0.8, '反查后保留模型给的置信度');

  const pBad = bg.parseAnswer('{"answer":["Z"],"confidence":0.9}', 'single', OPTS);
  ok.eq(pBad.answer.length, 0, '对不上任何选项的答案仍返回空');
  ok.eq(pBad.confidence, 0, '空答案置信度归零');

  const res = ok.summary();
  module.exports = { fail: res.fail, pass: res.pass };
  process.exitCode = res.fail ? 1 : 0;
})().catch((e) => {
  console.log('CRASH ' + e.stack);
  process.exitCode = 99;
});
