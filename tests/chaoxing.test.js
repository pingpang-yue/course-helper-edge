/* 超星（mooc1.chaoxing.com）视频弹题结构回归测试
 * 现场结构：题型标签「多选题」+ 题干结尾「（）」+ 纯 div 选项行（图标字形 + A、文字）
 *   ① 图标字形（iconfont 私用区 / 方框）在前时仍能认出 A、B、C
 *   ② 选项各占一层 wrapper（父节点不同）也能聚成一组
 *   ③ 只有「多选题」短标签、题干没有关键词 → 判 multi
 *   ④ 弹题在 Shadow DOM 里也能扫到
 *   ⑤ 两块相邻的 A-D 题不会被并成一道
 *   ⑥ 纯 div 多选回填后能读回
 */
'use strict';
const { makeEnv, createAssert } = require('./helpers');
const ok = createAssert();

const BOX = (tag, stem, letters) => `
<div class="videoquiz-box" id="${tag}">
  <div class="tk"><span class="tag">多选题</span></div>
  <div class="ans-title">${stem}</div>
  <div class="ans-list">
    ${letters
      .map((x) => `<div class="ans-item"><i class="iconfont">&#xe6a8;</i><span class="txt">${x[0]}、${x[1]}</span></div>`)
      .join('\n    ')}
  </div>
  <div class="submit-btn">提交</div>
</div>
`;

const HTML = `
<div class="chapter">
  ${BOX('vq1', '实验室火灾发生的常见原因有（　）。', [
    ['A', '电气'],
    ['B', '吸烟'],
    ['C', '实验操作不慎'],
    ['D', '实验习惯不良'],
    ['E', '防火以及雷击']
  ])}
</div>
`;

/* 两块相邻的纯 div 题：都是 A-D，不能并成一道 */
const TWO_HTML = `
<div class="paper">
  <div class="qbox" id="q1">
    <div class="ans-title">以下哪些属于关系型数据库？</div>
    <ul>
      <li>A、MySQL</li>
      <li>B、Redis</li>
      <li>C、Oracle</li>
      <li>D、MongoDB</li>
    </ul>
  </div>
  <div class="qbox" id="q2">
    <div class="ans-title">以下哪些属于非关系型数据库？</div>
    <ul>
      <li>A、MySQL</li>
      <li>B、Redis</li>
      <li>C、Oracle</li>
      <li>D、MongoDB</li>
    </ul>
  </div>
</div>
`;

(async () => {
  /* ---------------- ①②③ 超星弹题 ---------------- */
  const e1 = makeEnv(HTML);
  const qs1 = e1.CH.quiz.scan();
  const q1 = qs1.find((q) => q.stem.indexOf('实验室火灾') >= 0);
  ok.eq(qs1.length, 1, '① 弹题只识别出 1 道（没有把选项拆成多道）');
  ok(!!q1, '① 找到这道弹题');
  if (q1) {
    ok.eq(q1.options.length, 5, '① 认出 5 个选项 A-E');
    ok.eq(q1.options.map((o) => o.key), ['A', 'B', 'C', 'D', 'E'], '① 图标字形没有挡住字母识别');
    ok.eq(
      q1.options.map((o) => o.text),
      ['电气', '吸烟', '实验操作不慎', '实验习惯不良', '防火以及雷击'],
      '① 选项文本剥离干净（不含图标、不含 A、）'
    );
    ok.eq(q1.type, 'multi', '③ 题干无关键词、只靠「多选题」标签 → 判 multi');
    ok.contains(q1.stem, '实验室火灾发生的常见原因', '① 题干抽到了');
    ok(q1.stem.indexOf('A、') < 0, '① 题干里没有混进选项文本');
    ok.eq(q1.options[0].input, null, '① 这些选项没有 input');
    ok(q1.options[0].row && q1.options[0].row !== q1.options[0].el, '② 可点击的是整行（图标 + 文字的外层）');
  }

  /* ---------------- ⑥ 回填读回 ---------------- */
  if (q1) {
    const done = await e1.CH.quiz.fill(q1, ['A', 'B', 'E']);
    ok(done === true, '⑥ 纯 div 多选回填成功（读回校验通过）');
    ok.eq(Array.from(e1.CH.quiz.readSelection(q1)).sort().join(''), 'ABE', '⑥ 读回选中 A、B、E');
    const rowC = q1.options[2].row;
    ok(/selected/i.test(rowC.className) === false, '⑥ 没选的 C 没被误标');
  }

  /* ---------------- ④ Shadow DOM ---------------- */
  const e2 = makeEnv('<div id="host"></div>');
  const host = e2.document.getElementById('host');
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = BOX('vq2', '以下哪些属于实验室危险废物（　）。', [
    ['A', '废酸'],
    ['B', '废碱'],
    ['C', '过期试剂'],
    ['D', '普通纸张']
  ]);
  const q2 = e2.CH.quiz.scan().find((q) => q.stem.indexOf('危险废物') >= 0);
  ok(!!q2, '④ 影子树里的弹题也能扫到');
  if (q2) {
    ok.eq(q2.options.length, 4, '④ 影子树里认出 4 个选项');
    ok.eq(q2.type, 'multi', '④ 影子树里同样判为多选');
  }

  /* ---------------- ⑤ 相邻两题不合并 ---------------- */
  const e3 = makeEnv(TWO_HTML);
  const qs3 = e3.CH.quiz.scan();
  ok.eq(qs3.length, 2, '⑤ 两块 A-D 题被识别成 2 道，没有并成一道');
  ok.eq(qs3.filter((q) => q.options.length === 4).length, 2, '⑤ 每道题各 4 个选项');
  ok.eq(qs3.filter((q) => q.type === 'multi').length, 2, '⑤ 题干「哪些」都判成多选');

  const res = ok.summary();
  module.exports = { fail: res.fail, pass: res.pass };
  process.exitCode = res.fail ? 1 : 0;
})().catch((e) => {
  console.log('CRASH ' + e.stack);
  process.exitCode = 99;
});
