/* 题库识别回归测试 ②：匿名 radio / checkbox（没有 name 属性）+ 翻页按钮 */
'use strict';
const { makeEnv, createAssert } = require('./helpers');
const ok = createAssert();

const HTML = `
<div class="quiz-box">
  <!-- 1. 匿名 radio，只有一层 div 包裹，选项文字为纯数字前缀 -->
  <div class="item">
    <div class="title">1. 下列哪个是 HTTP 默认端口？</div>
    <div class="opts">
      <div class="o"><input type="radio">A. 21</div>
      <div class="o"><input type="radio">B. 80</div>
      <div class="o"><input type="radio">C. 443</div>
      <div class="o"><input type="radio">D. 3306</div>
    </div>
  </div>

  <!-- 2. 匿名 radio 判断题 -->
  <div class="item">
    <div class="title">2. HTTP 是无状态协议。</div>
    <div class="opts">
      <div class="o"><input type="radio">对</div>
      <div class="o"><input type="radio">错</div>
    </div>
  </div>

  <!-- 3. 匿名 checkbox 多选 -->
  <div class="item">
    <div class="title">3. 以下哪些属于数据库事务的特性？（多选）</div>
    <div class="opts">
      <div class="o"><input type="checkbox">A. 原子性</div>
      <div class="o"><input type="checkbox">B. 一致性</div>
      <div class="o"><input type="checkbox">C. 可缓存性</div>
      <div class="o"><input type="checkbox">D. 隔离性</div>
    </div>
  </div>

  <button class="next">下一题</button>
  <button class="submit">提交答案</button>
</div>
`;

(async function main() {
  const { CH, document } = makeEnv(HTML);
  const qs = CH.quiz.scan();

  console.log('\n[quiz-anon] 识别到 ' + qs.length + ' 道题');
  qs.forEach((q, i) => {
    console.log('   #' + (i + 1) + ' ' + q.type + ' | ' + q.stem.slice(0, 46) + ' | ' + q.options.map((o) => o.key).join(''));
  });

  ok.eq(qs.length, 3, '匿名选项组：识别出 3 道题');

  const q1 = qs.find((q) => q.stem.indexOf('默认端口') >= 0);
  ok(!!q1, '找到第 1 题（匿名单选）');
  if (q1) {
    ok.eq(q1.type, 'single', '第 1 题类型为单选');
    ok.eq(q1.options.map((o) => o.key), ['A', 'B', 'C', 'D'], '第 1 题自动补全选项字母');
    ok.eq(q1.options.map((o) => o.text), ['21', '80', '443', '3306'], '第 1 题选项文本已剥离字母');
    ok.contains(q1.stem, 'HTTP 默认端口', '第 1 题题干正确');
  }

  const q2 = qs.find((q) => q.stem.indexOf('无状态') >= 0);
  ok(!!q2, '找到第 2 题（匿名判断）');
  if (q2) {
    ok.eq(q2.type, 'judge', '第 2 题被识别为判断题');
  }

  const q3 = qs.find((q) => q.stem.indexOf('事务的特性') >= 0);
  ok(!!q3, '找到第 3 题（匿名多选）');
  if (q3) {
    ok.eq(q3.type, 'multi', '第 3 题被识别为多选题');
    ok.eq(q3.options.length, 4, '第 3 题有 4 个选项');
  }

  /* 页面上是否有交卷按钮 */
  const submitBtn = CH.dom.byText(['提交答案'], { maxLen: 8 })[0];
  ok(!!submitBtn, '能定位到「提交答案」按钮');
  const nextBtn = CH.dom.byText(['下一题'], { maxLen: 8 })[0];
  ok(!!nextBtn, '能定位到「下一题」按钮');

  /* 回填匿名单选 */
  if (q1) {
    await CH.quiz.fill(q1, ['C']);
    const inputs = q1.options.map((o) => o.input);
    ok(inputs[2].checked === true, '匿名单选：C 被勾上');
    ok(inputs[0].checked === false && inputs[1].checked === false, '匿名单选：其它项未被误勾');
  }

  /* 回填匿名多选：先勾 A、C，再改成 B、D，验证能取消旧的 */
  if (q3) {
    await CH.quiz.fill(q3, ['A', 'C']);
    const ins = q3.options.map((o) => o.input);
    ok(ins[0].checked && ins[2].checked && !ins[1].checked && !ins[3].checked, '匿名多选：A、C 勾选成功');
    await CH.quiz.fill(q3, ['B', 'D']);
    ok(ins[1].checked && ins[3].checked && !ins[0].checked && !ins[2].checked, '匿名多选：改成 B、D 时旧选项被取消');
  }

  const res = ok.summary();
  module.exports = { fail: res.fail, pass: res.pass };
  process.exitCode = res.fail ? 1 : 0;
})().catch((e) => {
  console.log('CRASH ' + e.stack);
  process.exitCode = 99;
});
