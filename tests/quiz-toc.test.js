/* 目录 / 章节大纲误报回归：
 * 现场日志把左侧章节树（1.1、1.2… 一串小节名）识别成 11 道"单选题"，
 * 模型只能回答"题干为课程目录，无明确问题"，点击也没有选中态。
 *   ① 带链接的章节导航（li > a）不被当成题
 *   ② 纯 div、密集小节编号的大纲（无提问词）不被当成题
 *   ③ 同样无字母的真实题目（有提问句）仍能被兜底识别
 */
'use strict';
const { makeEnv, createAssert } = require('./helpers');
const ok = createAssert();

/* ① 超星左侧章节树：每行是 li > a，文本是小节名 */
const NAV_TREE = `
<div class="catalog">
  <ul>
    <li class="chapter"><a href="javascript:;">1 高校实验室概述</a></li>
    <li class="section"><a href="javascript:;">1.2 高校实验室安全基本知识</a></li>
    <li class="section"><a href="javascript:;">1.3 高校实验室安全隐患来源</a></li>
    <li class="section"><a href="javascript:;">1.4 高校实验室安全事故类型</a></li>
    <li class="section"><a href="javascript:;">1.5 章节测验</a></li>
  </ul>
</div>
`;

/* ② 纯 div 大纲，没有链接，但题干是一串小节编号、没有任何提问词 */
const OUTLINE_DIV = `
<div class="catalogue">
  <div class="title">1 实验室用水安全 2.1 实验室安全用电常识 2.2 章节测验 2.3</div>
  <div class="items">
    <div class="item">2.1 实验室用水安全</div>
    <div class="item">2.2 实验室安全用电常识</div>
    <div class="item">2.3 章节测验</div>
  </div>
</div>
`;

/* ③ 对照组：同样没有字母 / input / 提交按钮，但题干是明确提问句 */
const REAL_Q = `
<div class="q">
  <div class="stem">发现有人触电时，首先应该怎么做？</div>
  <div class="opts">
    <div class="opt">直接用手拉开触电者</div>
    <div class="opt">立即切断电源</div>
    <div class="opt">向触电者泼水</div>
    <div class="opt">大声呼喊等待</div>
  </div>
</div>
`;

function main() {
  const e1 = makeEnv(NAV_TREE);
  ok.eq(e1.CH.quiz.scan().length, 0, '① 章节导航树不被识别成题目');

  const e2 = makeEnv(OUTLINE_DIV);
  ok.eq(e2.CH.quiz.scan().length, 0, '② 密集编号大纲不被识别成题目');

  const e3 = makeEnv(REAL_Q);
  const qs = e3.CH.quiz.scan();
  ok.eq(qs.length, 1, '③ 真正的提问句仍被兜底识别为 1 道题');
  if (qs[0]) {
    ok.eq(qs[0].options.length, 4, '③ 认出 4 个选项');
    ok.contains(qs[0].stem, '触电', '③ 题干正确');
  }

  const res = ok.summary();
  module.exports = { fail: res.fail, pass: res.pass };
  process.exitCode = res.fail ? 1 : 0;
}

main();
