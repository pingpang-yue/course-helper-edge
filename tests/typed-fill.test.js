/* 题型块页面回填测试：
 *   当第一题所属题块带 active/current 类名（平台高亮当前题）时，
 *   不能被误判成“已经选中”，必须真的点到正确选项上。
 */
'use strict';
const { makeEnv, createAssert } = require('./helpers');
const ok = createAssert();

const HTML = `
<div class="chapter-detail">
  <div class="question-item active current">
    <div class="question-title">1【单选题】人体在电磁场作用下会受到不同程度的伤害，其原因是?</div>
    <div class="option-list">
      <div class="option-item"><span class="circle"><span>A</span></span><span class="content">电流</span></div>
      <div class="option-item"><span class="circle"><span>B</span></span><span class="content">电压</span></div>
      <div class="option-item"><span class="circle"><span>C</span></span><span class="content">电磁波辐射</span></div>
      <div class="option-item"><span class="circle"><span>D</span></span><span class="content">静电</span></div>
    </div>
  </div>
  <div class="question-item">
    <div class="question-title">2【单选题】火灾蔓延的途径是（）。</div>
    <div class="option-list">
      <div class="option-item"><span class="circle"><span>A</span></span><span class="content">热传导</span></div>
      <div class="option-item"><span class="circle"><span>B</span></span><span class="content">热对流</span></div>
      <div class="option-item"><span class="circle"><span>C</span></span><span class="content">热辐射</span></div>
    </div>
  </div>
</div>`;

(async () => {
  const env = makeEnv(HTML);
  const { CH, document } = env;
  document.querySelectorAll('.option-item').forEach((el) => {
    el.addEventListener('click', () => el.classList.add('selected'));
  });
  const qs = CH.quiz.scan();
  ok.eq(qs.length, 2, '识别出 2 道题型块题目');

  // 模拟真实链路：Q1 题块带 active，不能被当成已选
  const q1Rows = document.querySelectorAll('.question-item')[0].querySelectorAll('.option-item');
  ok.eq(CH.dom.markSelected(q1Rows[0]), false, 'Q1 未点击前不会被题块 active 误判为已选中');

  const ok1 = await CH.quiz.fill(qs[0], ['C']);
  ok.eq(ok1, true, 'Q1 回填返回成功');
  ok.eq(q1Rows[2].classList.contains('selected'), true, 'Q1 的 C 选项被真正点上');
  ok.eq(q1Rows[0].classList.contains('selected'), false, 'Q1 的 A 选项没被误点');

  const q2Rows = document.querySelectorAll('.question-item')[1].querySelectorAll('.option-item');
  const ok2 = await CH.quiz.fill(qs[1], ['B']);
  ok.eq(ok2, true, 'Q2 回填返回成功');
  ok.eq(q2Rows[1].classList.contains('selected'), true, 'Q2 的 B 选项被真正点上');

  const res = ok.summary();
  module.exports = { fail: res.fail, pass: res.pass };
  process.exitCode = res.fail ? 1 : 0;
})().catch((e) => {
  console.log('CRASH ' + e.stack);
  process.exitCode = 99;
});