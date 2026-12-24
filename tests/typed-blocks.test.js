/* 题型块识别测试（【单选题】/【多选题】+ 圆形/方形字母徽标选项）：
 *   ① 字母被多包一层容器（<span class="circle"><span>A</span></span>）也能认出
 *   ② 字母是伪元素/图标、DOM 里没有 A/B/C 文本时，靠题干【题型】块仍能认出
 *   ③ 题干、选项文本、题型（单选/多选）正确，且不会重复产出
 */
'use strict';
const { makeEnv } = require('./helpers');
const { createAssert } = require('./helpers');
const ok = createAssert();

/* ---------------- ① 字母嵌套 + 圆形徽标 + 题干带题号 ---------------- */
const HTML1 = `
<div class="chapter-detail">
  <div class="section-title">一、单选题（共2题）</div>
  <div class="question-item">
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
      <div class="option-item"><span class="circle"><span>D</span></span><span class="content">以上都是</span></div>
    </div>
  </div>
  <div class="section-title">二、多选题（共1题）</div>
  <div class="question-item">
    <div class="question-title">3.【多选题】内照射防护的一般措施有（）。</div>
    <div class="option-list">
      <div class="option-item"><span class="circle"><span>A</span></span><span class="content">包容</span></div>
      <div class="option-item"><span class="circle"><span>B</span></span><span class="content">隔离</span></div>
      <div class="option-item"><span class="circle"><span>C</span></span><span class="content">净化</span></div>
      <div class="option-item"><span class="circle"><span>D</span></span><span class="content">稀释</span></div>
    </div>
  </div>
</div>`;

const env1 = makeEnv(HTML1);
const qs1 = env1.CH.quiz.scan();
ok.eq(qs1.length, 3, '① 识别出 3 道题（无重复）');
ok.eq(qs1[0].type, 'single', '① 第 1 题是单选');
ok.contains(qs1[0].stem, '人体在电磁场作用下', '① 第 1 题题干正确');
ok.eq(qs1[0].options.map((o) => o.key), ['A', 'B', 'C', 'D'], '① 第 1 题选项字母 A-D');
ok.eq(qs1[0].options.map((o) => o.text), ['电流', '电压', '电磁波辐射', '静电'], '① 第 1 题选项文本正确');
ok.contains(qs1[1].stem, '火灾蔓延的途径', '① 第 2 题题干正确（没有问号也能认）');
ok.eq(qs1[2].type, 'multi', '① 第 3 题识别为多选');
ok.contains(qs1[2].stem, '内照射防护的一般措施有', '① 第 3 题题干正确');
ok.eq(qs1[2].options.map((o) => o.text), ['包容', '隔离', '净化', '稀释'], '① 第 3 题选项文本正确');

/* ---------------- ② 字母是伪元素（DOM 无 A/B/C 文本）仍能识别 ---------------- */
const HTML2 = `
<div class="chapter-detail">
  <div class="question-item">
    <div class="stem">2【单选题】火灾蔓延的途径是（）。</div>
    <div class="opt">热传导</div>
    <div class="opt">热对流</div>
    <div class="opt">热辐射</div>
    <div class="opt">以上都是</div>
  </div>
  <div class="question-item">
    <div class="stem">3.【多选题】内照射防护的一般措施有（）。</div>
    <div class="opt">包容</div>
    <div class="opt">隔离</div>
    <div class="opt">净化</div>
  </div>
</div>`;

const env2 = makeEnv(HTML2);
const qs2 = env2.CH.quiz.scan();
ok.eq(qs2.length, 2, '② 没有字母文本也能识别 2 道题');
ok.eq(qs2[0].type, 'single', '② 第 1 题是单选');
ok.eq(qs2[0].options.map((o) => o.text), ['热传导', '热对流', '热辐射', '以上都是'], '② 伪元素字母：选项文本正确');
ok.eq(qs2[0].options.map((o) => o.key), ['A', 'B', 'C', 'D'], '② 伪元素字母：按顺序补 A-D');
ok.eq(qs2[1].type, 'multi', '② 第 2 题是检测为多选');
ok.eq(qs2[1].options.length, 3, '② 第 2 题 3 个选项');

/* ---------------- ③ 目录/导航不会被误判成题 ---------------- */
const HTML3 = `
<div class="catalog">
  <div class="catalog-item">一、单选题（共2题）</div>
  <div class="catalog-item">二、多选题（共1题）</div>
  <div class="catalog-item">三、判断题（共1题）</div>
</div>`;
const env3 = makeEnv(HTML3);
ok.eq(env3.CH.quiz.scan().length, 0, '③ 只有目录标题时不会误识别出题');

/* ---------------- ④ 字母跨一层容器的 letterMarkers ---------------- */
const HTML4 = `
<div class="q">
  <p class="s">1.【单选题】以下哪个是中国的首都?</p>
  <div class="rows">
    <div class="row"><div class="badge"><span>A</span></div><div class="txt">上海</div></div>
    <div class="row"><div class="badge"><span>B</span></div><div class="txt">北京</div></div>
    <div class="row"><div class="badge"><span>C</span></div><div class="txt">广州</div></div>
  </div>
</div>`;
const env4 = makeEnv(HTML4);
const qs4 = env4.CH.quiz.scan();
ok.eq(qs4.length, 1, '④ 字母多包一层也能识别出 1 道题');
ok.eq(qs4[0].options.map((o) => o.text), ['上海', '北京', '广州'], '④ 选项文本正确');
ok.contains(qs4[0].stem, '以下哪个是中国的首都', '④ 题干正确');

const res = ok.summary();
module.exports = { fail: res.fail, pass: res.pass };
process.exitCode = res.fail ? 1 : 0;