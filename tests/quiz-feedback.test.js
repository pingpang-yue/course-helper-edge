/* 视频弹题/章节检测答错不卡死 + 不自动跳过未完成任务回归 */
'use strict';
const fs = require('fs');
const path = require('path');
const { makeEnv, createAssert } = require('./helpers');
const ok = createAssert();

const QUIZ_HTML = (video, resultHtml) => `
  ${video ? '<video></video>' : ''}
  <div class="question-item" id="q1">
    <div class="question-title">1. 下列哪项是正确选项？</div>
    <div class="options">
      <label><input type="radio" name="ans1" id="a1a" value="A">A. 甲选项</label>
      <label><input type="radio" name="ans1" id="a1b" value="B">B. 乙选项</label>
      <label><input type="radio" name="ans1" id="a1c" value="C">C. 丙选项</label>
      <label><input type="radio" name="ans1" id="a1d" value="D">D. 丁选项</label>
    </div>
  </div>
  <button id="sub">提交</button>
  <div id="result" class="dialog" style="display:none">${resultHtml}</div>
`;

(async () => {
  /* ① 视频弹题答错 + 有「重新作答」+ 页面显示正确答案：重做应填正确答案 */
  const env1 = makeEnv(
    QUIZ_HTML(
      true,
      '回答错误 正确答案：B <button id="redo">重新作答</button>'
    ),
    { files: ['shared.js', 'dom.js', 'quiz.js'] }
  );
  const d1 = env1.document;
  let redoClicked = 0;
  d1.getElementById('sub').addEventListener('click', () => {
    d1.getElementById('result').style.display = 'block';
  });
  d1.getElementById('redo').addEventListener('click', () => {
    redoClicked++;
    d1.getElementById('result').style.display = 'none';
  });

  ok(env1.CH.quiz.isInlineQuiz() === true, '视频页弹题识别为 inline quiz');
  const qs1 = env1.CH.quiz.scan();
  ok.eq(qs1.length, 1, '识别到 1 道弹题');

  await env1.CH.quiz.submitInline();
  ok.eq(env1.CH.quiz.consumeSubmitOutcome(), 'redo', '答错后点击重新作答并返回 redo');
  ok.eq(redoClicked, 1, '重新作答按钮被点击');
  ok(
    env1.CH.state.logs.some((l) => /准备重试/.test(l.text)),
    '日志记录准备重试'
  );

  await env1.CH.quiz.solveRound({ force: true });
  ok.eq(d1.getElementById('a1b').checked, true, '重做时直接用页面给出的正确答案 B 回填');
  ok(
    env1.CH.state.logs.some((l) => /正确答案：B/.test(l.text)),
    '日志记录使用页面给出的正确答案'
  );

  /* ② 视频弹题答错 + 只有「继续播放」：应点掉提示继续播放，不能卡住 */
  const env2 = makeEnv(
    QUIZ_HTML(true, '回答错误，请继续观看 <button id="cont">继续播放</button>'),
    { files: ['shared.js', 'dom.js', 'quiz.js'] }
  );
  const d2 = env2.document;
  let contClicked = 0;
  d2.getElementById('sub').addEventListener('click', () => {
    d2.getElementById('result').style.display = 'block';
  });
  d2.getElementById('cont').addEventListener('click', () => {
    contClicked++;
    d2.getElementById('result').style.display = 'none';
  });
  await env2.CH.quiz.submitInline();
  ok.eq(env2.CH.quiz.consumeSubmitOutcome(), 'dismissed', '答错后点继续播放并返回 dismissed');
  ok.eq(contClicked, 1, '继续播放按钮被点击');
  ok(
    env2.CH.state.logs.some((l) => /继续播放/.test(l.text) && /继续/.test(l.text)),
    '日志记录点击继续播放'
  );

  /* ③ 未完成任务提示框（继续学习 / 下一章）：必须点继续学习，不能点下一章或页面跳过 */
  const navHtml = `
    <button id="pageNext">下一节</button>
    <div class="dialog" style="position:fixed">
      <button id="cont">继续学习</button>
      <button id="next">下一章</button>
    </div>`;
  const env3 = makeEnv(navHtml, { files: ['shared.js', 'dom.js', 'video.js'] });
  const d3 = env3.document;
  const counts = { cont: 0, next: 0, page: 0 };
  d3.getElementById('cont').addEventListener('click', () => counts.cont++);
  d3.getElementById('next').addEventListener('click', () => counts.next++);
  d3.getElementById('pageNext').addEventListener('click', () => counts.page++);
  const r3 = await env3.CH.video.nextSection();
  ok.eq(r3, false, '有未完成任务提示时 nextSection 不判定为已切换');
  ok.eq(counts.cont, 1, '点击「继续学习」');
  ok.eq(counts.next, 0, '绝不点击提示框里的「下一章」');
  ok.eq(counts.page, 0, '提示框存在时不点页面「下一节」');
  ok(
    env3.CH.state.logs.some((l) => /未完成任务/.test(l.text)),
    '日志提示本章还有未完成任务'
  );

  /* ④ 没有提示框时，页面「下一节」可以正常点击 */
  const env4 = makeEnv('<button id="pageNext">下一节</button>', { files: ['shared.js', 'dom.js', 'video.js'] });
  const d4 = env4.document;
  let page4 = 0;
  d4.getElementById('pageNext').addEventListener('click', () => page4++);
  const r4 = await env4.CH.video.nextSection();
  ok.eq(r4, true, '无未完成提示时正常进入下一节');
  ok.eq(page4, 1, '页面「下一节」被点击');

  /* ⑤ 章节测验成绩页：普通「继续学习」按钮（不在弹层里）也要能点，不能卡在成绩页 */
  const env5 = makeEnv(QUIZ_HTML(false, ''), { files: ['shared.js', 'dom.js', 'quiz.js'] });
  const d5 = env5.document;
  let back5 = 0;
  d5.getElementById('sub').addEventListener('click', () => {
    d5.body.innerHTML = '<div class="score-page">本次得分：60 不及格</div><button id="back">继续学习</button>';
    d5.getElementById('back').addEventListener('click', () => back5++);
  });
  await env5.CH.quiz.submitInline();
  ok.eq(env5.CH.quiz.consumeSubmitOutcome(), 'dismissed', '成绩页点击继续学习并返回 dismissed');
  ok.eq(back5, 1, '成绩页普通「继续学习」按钮被点击');

  /* ⑥ 面板/主循环接线：视频弹题自动提交、答错重做清空签名继续重试 */
  const mainSrc = fs.readFileSync(path.join(__dirname, '..', 'content', 'main.js'), 'utf8');
  const quizSrc = fs.readFileSync(path.join(__dirname, '..', 'content', 'quiz.js'), 'utf8');
  ok(mainSrc.includes('CH.quiz.submitInline()'), '主定时器检测到弹题会调用 submitInline 自动提交');
  ok(quizSrc.includes('Q.submitInline = function () {'), 'quiz 模块暴露 submitInline');
  ok(quizSrc.includes("lastSubmitOutcome = await handleSubmitResult()"), '提交后统一处理答错提示');

  const s = ok.summary();
  process.exit(s.fail ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});