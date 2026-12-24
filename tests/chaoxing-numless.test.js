/* 策略 D 回归：DOM 里没有 A/B/C 文本（字母靠图标或伪元素画出来）时，
 * 仍能靠「提交」按钮 + 重复兄弟行反推出选项，并完成多选回填。
 *   ① 5 个无字母选项能认出，并按 A-E 编号
 *   ② 题型靠「多选题」标签判定
 *   ③ 回填读回 ABE
 *   ④ 只有「提交」没有选项行的页面不误报
 *   ⑤ 我们自己的面板（#ch-host-*）里的按钮不会被当成选项
 */
'use strict';
const { makeEnv, createAssert } = require('./helpers');
const ok = createAssert();

const NUMLESS = `
<div class="videoquiz">
  <div class="quiz-type">多选题</div>
  <div class="quiz-title">实验室火灾发生的常见原因有（　）。</div>
  <div class="opt-list">
    <div class="opt"><i class="ck"></i><span>电气</span></div>
    <div class="opt"><i class="ck"></i><span>吸烟</span></div>
    <div class="opt"><i class="ck"></i><span>实验操作不慎</span></div>
    <div class="opt"><i class="ck"></i><span>实验习惯不良</span></div>
    <div class="opt"><i class="ck"></i><span>防火以及雷击</span></div>
  </div>
  <div class="btn-wrap"><a class="submit" href="javascript:;">提交</a></div>
</div>
`;

const NO_OPTS = `
<div class="card">
  <p class="desc">本节课程介绍实验室安全规范，请看完后继续。</p>
  <button class="submit">提交</button>
</div>
`;

async function main() {
  /* ---------------- ①② ---------------- */
  const e1 = makeEnv(NUMLESS);
  const panelHost = e1.document.createElement('div');
  panelHost.id = 'ch-host-test1';
  panelHost.setAttribute('data-ch-ignore', '1');
  panelHost.innerHTML = '<div class="b">开始</div><div class="b">扫描本页</div><div class="b">停止</div>';
  e1.document.body.appendChild(panelHost);

  e1.document.querySelectorAll('.opt').forEach((el) => {
    el.addEventListener('click', () => el.classList.toggle('selected'));
  });

  const qs1 = e1.CH.quiz.scan();
  ok.eq(qs1.length, 1, '① 无字母 DOM 也识别出 1 道题（没把面板按钮当选项）');
  const q1 = qs1[0];
  if (q1) {
    ok.eq(q1.options.length, 5, '① 认出 5 个选项');
    ok.eq(q1.options.map((o) => o.key), ['A', 'B', 'C', 'D', 'E'], '① 按顺序编号 A-E');
    ok.eq(
      q1.options.map((o) => o.text),
      ['电气', '吸烟', '实验操作不慎', '实验习惯不良', '防火以及雷击'],
      '① 选项文字正确'
    );
    ok.eq(q1.type, 'multi', '② 「多选题」标签 → 判 multi');
    ok.contains(q1.stem, '实验室火灾发生的常见原因', '② 题干抽到');
    ok(q1.stem.indexOf('电气') < 0 && q1.stem.indexOf('提交') < 0, '② 题干没混进选项 / 按钮文字');
  }

  /* ---------------- ③ ---------------- */
  if (q1) {
    const done = await e1.CH.quiz.fill(q1, ['A', 'B', 'E']);
    ok(done === true, '③ 多选回填读回校验通过');
    ok.eq(Array.from(e1.CH.quiz.readSelection(q1)).sort().join(''), 'ABE', '③ 读回 ABE');
    const cls = q1.options.map((o) => (o.row || o.el).className);
    ok(/selected/.test(cls[0]) && /selected/.test(cls[1]) && /selected/.test(cls[4]), '③ A、B、E 行真的被点上了');
    ok(!/selected/.test(cls[2]) && !/selected/.test(cls[3]), '③ C、D 没被误点');
  }

  /* ---------------- ④ ---------------- */
  const e2 = makeEnv(NO_OPTS);
  const qs2 = e2.CH.quiz.scan();
  ok.eq(qs2.length, 0, '④ 只有提交按钮、没有选项行的页面不误报');

  /* ---------------- ⑤ ---------------- */
  const e3 = makeEnv('<div id="ch-host-x" data-ch-ignore="1"><div class="b">开始</div><div class="b">停止</div></div>' + NUMLESS);
  const qs3 = e3.CH.quiz.scan();
  ok.eq(qs3.length, 1, '⑤ 面板里的按钮组不会被当成一道题');
  ok.eq(qs3[0] && qs3[0].options.length, 5, '⑤ 找到的仍是 5 个真实选项');

  const res = ok.summary();
  module.exports = { fail: res.fail, pass: res.pass };
  process.exitCode = res.fail ? 1 : 0;
}

main().catch((e) => {
  console.log('CRASH ' + e.stack);
  process.exitCode = 99;
});
