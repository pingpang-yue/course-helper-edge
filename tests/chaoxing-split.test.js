/* 超星（及同类平台）两种"字母与文字分离"的选项布局回归测试
 * 现场：题干在一层，选项行里字母和文字各占一个 span，中间连顿号都没有
 *   ① <span>A</span><span>电气</span> —— 字母独立节点
 *   ② <li>A电气</li>          —— 字母紧贴中文、无任何分隔符
 *   ③ 读回校验：纯 div 多选能勾上并读回
 *   ④ 诊断信息：认不出题时能报出页面里有什么
 */
'use strict';
const { makeEnv, createAssert } = require('./helpers');
const ok = createAssert();

/* ① 字母独立成节点：<span class="num">A</span><span class="txt">电气</span> */
const SPLIT = `
<div class="videoquiz-box" id="vq">
  <div class="tk"><span class="tag">多选题</span></div>
  <div class="ans-title">实验室火灾发生的常见原因有（　）。</div>
  <ul class="ans-list">
    <li class="ans-item"><span class="num">A</span><span class="txt">电气</span></li>
    <li class="ans-item"><span class="num">B</span><span class="txt">吸烟</span></li>
    <li class="ans-item"><span class="num">C</span><span class="txt">实验操作不慎</span></li>
    <li class="ans-item"><span class="num">D</span><span class="txt">实验习惯不良</span></li>
    <li class="ans-item"><span class="num">E</span><span class="txt">防火以及雷击</span></li>
  </ul>
  <div class="submit-btn">提交</div>
</div>
`;

/* ② 字母紧贴中文：<li>A电气</li> */
const TIGHT = `
<div class="qbox">
  <div class="ans-title">以下哪些属于实验室危险废物（　）。</div>
  <div class="ans-list">
    <div class="ans-item">A废酸</div>
    <div class="ans-item">B废碱</div>
    <div class="ans-item">C过期试剂</div>
    <div class="ans-item">D普通纸张</div>
  </div>
</div>
`;

const LETTERS = ['A', 'B', 'C', 'D', 'E'];

async function main() {
  /* ---------------- ① 字母独立节点 ---------------- */
  const e1 = makeEnv(SPLIT);
  const qs1 = e1.CH.quiz.scan();
  const q1 = qs1.find((q) => q.stem.indexOf('实验室火灾') >= 0);
  ok.eq(qs1.length, 1, '① 只认出 1 道题（没有把每个字母当一道题）');
  ok(!!q1, '① 找到这道弹题');
  if (q1) {
    ok.eq(q1.options.length, 5, '① 认出 5 个选项 A-E');
    ok.eq(q1.options.map((o) => o.key), LETTERS, '① 字母识别正确');
    ok.eq(
      q1.options.map((o) => o.text),
      ['电气', '吸烟', '实验操作不慎', '实验习惯不良', '防火以及雷击'],
      '① 选项文字取的是字母的兄弟节点'
    );
    ok.eq(q1.type, 'multi', '① 「多选题」标签 → 判 multi');
    ok(q1.stem.indexOf('电气') < 0, '① 题干没混进选项文字');
    ok.contains(q1.stem, '实验室火灾发生的常见原因', '① 题干抽取正确');
    ok(q1.options[0].row && q1.options[0].row !== q1.options[0].el, '① 可点击的是整行 li，而不是字母本身');
  }

  /* ---------------- ③ 回填读回 ---------------- */
  if (q1) {
    const done = await e1.CH.quiz.fill(q1, ['A', 'B', 'E']);
    ok(done === true, '③ 字母分栏的多选能填上并读回通过');
    ok.eq(Array.from(e1.CH.quiz.readSelection(q1)).sort().join(''), 'ABE', '③ 读回 A、B、E');
    const un = q1.options.filter((o) => ['C', 'D'].indexOf(o.key) >= 0);
    ok(
      un.every((o) => !/selected|checked|active/i.test(String((o.row && o.row.className) || '') + String((o.el && o.el.className) || ''))),
      '③ 没选的 C、D 没被误标'
    );
  }

  /* ---------------- ② 字母紧贴中文 ---------------- */
  const e2 = makeEnv(TIGHT);
  const q2 = e2.CH.quiz.scan().find((q) => q.stem.indexOf('危险废物') >= 0);
  ok(!!q2, '② 字母紧贴中文（A废酸）也能认出题目');
  if (q2) {
    ok.eq(q2.options.length, 4, '② 认出 4 个选项');
    ok.eq(q2.options.map((o) => o.key), ['A', 'B', 'C', 'D'], '② 字母没有被当成选项文字');
    ok.eq(q2.options.map((o) => o.text), ['废酸', '废碱', '过期试剂', '普通纸张'], '② 选项文字切干净');
    ok.eq(q2.type, 'multi', '② 题干「哪些」→ 判 multi');
  }

  /* ---------------- ④ 诊断信息 ---------------- */
  const e3 = makeEnv('<div class="empty">这一页什么都没有</div>');
  const diag = e3.CH.quiz.diagnose();
  ok(typeof diag === 'string' && diag.indexOf('radio') >= 0, '④ 诊断信息能报出 radio 数量');
  ok(diag.indexOf('iframe') >= 0 && diag.indexOf('video') >= 0, '④ 诊断信息包含 video / iframe 数量');
  ok.eq(e3.CH.quiz.scan().length, 0, '④ 空页面扫描结果为 0（不误报）');

  const res = ok.summary();
  module.exports = { fail: res.fail, pass: res.pass };
  process.exitCode = res.fail ? 1 : 0;
}

main().catch((e) => {
  console.log('CRASH ' + e.stack);
  process.exitCode = 99;
});
