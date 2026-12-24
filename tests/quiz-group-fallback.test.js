/* 兜底聚类回归：页面里既没有 radio/checkbox，也没有字母文本，更没有「提交」按钮时，
 * 仍能按"同类兄弟行"把纯 div 选项聚成一道题；导航链接组不应被误判。
 *   ① 无字母/无按钮/无提交的纯 div 单选题，识别出 1 道、4 选项 A-D
 *   ② 选项文本、题干抽取正确，题型判为 single
 *   ③ 纯 div 选项能回填并读回
 *   ④ 导航链接组（a 标签）不误报
 */
'use strict';
const { makeEnv, createAssert } = require('./helpers');
const ok = createAssert();

const NO_LETTER = `
<div class="paper">
  <div class="q" id="q1">
    <div class="title">特种设备发生事故后，下列做法错误的是？</div>
    <div class="opts">
      <div class="opt"><i class="ck"></i><span>立即停机、切断电源</span></div>
      <div class="opt"><i class="ck"></i><span>撤离现场无关人员</span></div>
      <div class="opt"><i class="ck"></i><span>隐瞒事故不上报</span></div>
      <div class="opt"><i class="ck"></i><span>按规程上报并配合处置</span></div>
    </div>
  </div>
</div>
`;

const NAV = `
<nav class="menu">
  <a href="#">首页</a>
  <a href="#">课程</a>
  <a href="#">考试</a>
  <a href="#">我的</a>
</nav>
`;

async function main() {
  /* ---------------- ①② ---------------- */
  const e1 = makeEnv(NO_LETTER);
  e1.document.querySelectorAll('#q1 .opt').forEach((el) => {
    el.addEventListener('click', () => el.classList.toggle('selected'));
  });

  const qs1 = e1.CH.quiz.scan();
  ok.eq(qs1.length, 1, '① 兜底聚类识别出 1 道题');
  const q1 = qs1[0];
  if (q1) {
    ok.eq(q1.options.length, 4, '① 认出 4 个选项');
    ok.eq(q1.options.map((o) => o.key), ['A', 'B', 'C', 'D'], '① 按顺序编号 A-D');
    ok.eq(
      q1.options.map((o) => o.text),
      ['立即停机、切断电源', '撤离现场无关人员', '隐瞒事故不上报', '按规程上报并配合处置'],
      '① 选项文本正确'
    );
    ok.eq(q1.type, 'single', '② 题干无多选线索 → 判 single');
    ok.contains(q1.stem, '特种设备发生事故后', '② 题干抽到');
    ok(q1.stem.indexOf('隐瞒事故') < 0, '② 题干没混进选项文本');
  }

  /* ---------------- ③ 回填读回 ---------------- */
  if (q1) {
    const done = await e1.CH.quiz.fill(q1, ['C']);
    ok(done === true, '③ 兜底聚类题回填返回成功');
    ok.eq(Array.from(e1.CH.quiz.readSelection(q1)).join(''), 'C', '③ 读回选中 C');
  }

  /* ---------------- ④ 导航不误报 ---------------- */
  const e2 = makeEnv(NAV);
  ok.eq(e2.CH.quiz.scan().length, 0, '④ 导航链接组不误报为题目');

  const res = ok.summary();
  module.exports = { fail: res.fail, pass: res.pass };
  process.exitCode = res.fail ? 1 : 0;
}

main().catch((e) => {
  console.log('CRASH ' + e.stack);
  process.exitCode = 99;
});
