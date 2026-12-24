/* v1.4.4 回归：
 * 1) 超星「确认提交？」弹窗里的确认按钮就叫「提交」，必须点得掉（layui / 自定义弹层）
 * 2) 页面主「提交」按钮不会被当成弹窗确认重复点击
 * 3) 已批阅的测验结果页不再答题，交卷/无题后自动点「下一节」
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { makeEnv, createAssert } = require('./helpers');
const ok = createAssert();

const QUIZ_SRC = fs.readFileSync(path.join(__dirname, '..', 'content', 'quiz.js'), 'utf8');
const VIDEO_SRC = fs.readFileSync(path.join(__dirname, '..', 'content', 'video.js'), 'utf8');

console.log('\n== 确认弹窗 / 下一节 ==');

/** boxClass: 弹层容器 class；btnYes/btnNo: 确认/取消按钮 class（layui 与普通两种） */
function makeDialogEnv(boxClass, btnYes, btnNo) {
  const env = makeEnv('<div id="sheet"><a class="btnSubmit" id="go">提交</a></div>', {
    files: ['shared.js', 'dom.js', 'quiz.js']
  });
  const d = env.document;
  const stat = { yes: 0, no: 0 };
  d.getElementById('go').addEventListener('click', () => {
    const box = d.createElement('div');
    box.className = boxClass;
    box.setAttribute('style', 'position:fixed;left:200px;top:100px;width:320px;height:180px;z-index:99999');
    box.innerHTML =
      '<div class="t">提示</div>' +
      '<div class="c">确认提交？</div>' +
      '<div class="b"><a id="no" class="' + btnNo + '">取消</a><a id="yes" class="' + btnYes + '">提交</a></div>';
    d.body.appendChild(box);
    box.querySelector('#yes').addEventListener('click', () => {
      stat.yes++;
      box.remove();
    });
    box.querySelector('#no').addEventListener('click', () => {
      stat.no++;
      box.remove();
    });
  });
  return { env, d, stat };
}

async function main() {
  // 1. layui 弹层（.layui-layer + .layui-layer-btn0）
  const A = makeDialogEnv('layui-layer layui-layer-dialog', 'layui-layer-btn0', 'layui-layer-btn1');
  await A.env.CH.quiz.submit(true, true);
  ok.eq(A.stat.yes, 1, 'layui 确认弹窗被点掉（按钮文案是「提交」）');
  ok.eq(A.stat.no, 0, '没有误点「取消」');
  ok(!A.d.querySelector('.layui-layer'), '点完弹层已从页面移除');
  ok(A.env.CH.state.logs.some((l) => /已确认提交/.test(l.text)), '日志记录已确认提交');

  // 2. 自定义弹层（没有任何 layui 类名，只靠"确认和取消同一按钮行"）
  const B = makeDialogEnv('cx-confirm-box', 'ok-btn', 'no-btn');
  await B.env.CH.quiz.submit(true, true);
  ok.eq(B.stat.yes, 1, '自定义弹层也能点掉确认');
  ok.eq(B.stat.no, 0, '自定义弹层没有误点取消');
  ok(B.env.CH.state.logs.some((l) => /已确认提交/.test(l.text)), '自定义弹层日志同样记录已确认提交');

  // 3. 没有弹层时：主提交按钮只点一次，不会被当成确认再点
  const env3 = makeEnv('<div id="sheet"><a class="btnSubmit" id="go">提交</a></div>', {
    files: ['shared.js', 'dom.js', 'quiz.js']
  });
  let mainClicks = 0;
  env3.document.getElementById('go').addEventListener('click', () => mainClicks++);
  await env3.CH.quiz.submit(true, true);
  ok.eq(mainClicks, 1, '没有弹层时主提交按钮只点一次');

  // 4. 已批阅结果页：不答题，直接点「下一节」
  const html = `
    <div class="q"><div>我的答案：A</div><span>25.0 分</span></div>
    <div class="q"><div>我的答案：对</div><span>0.0 分</span></div>
    <a id="prev" class="jb_btn">上一节</a><a id="next" class="jb_btn">下一节</a>
  `;
  const env4 = makeEnv(html, {
    url: 'https://mooc1.chaoxing.com/work/selectWorkQuestionYiPiYue?courseId=1&classId=2',
    files: ['shared.js', 'dom.js', 'video.js', 'quiz.js']
  });
  let nextClicks = 0;
  env4.document.getElementById('next').addEventListener('click', () => nextClicks++);
  ok(env4.CH.quiz.isReviewedPage() === true, 'URL 命中即判定为已批阅结果页');
  await env4.CH.quiz.autoLoop();
  ok.eq(nextClicks, 1, '结果页自动点了一次「下一节」');
  ok(env4.CH.state.logs.some((l) => /本章已完成/.test(l.text)), '日志说明已点击下一节');
  ok(env4.CH.state.stats.answered === 0, '结果页没有再重复作答');

  // 5. 普通答题页不会被误判成结果页
  const env5 = makeEnv('<div class="TiMu"><div class="Zy_TItle">1【单选题】题干（）</div><a class="after">A、甲</a></div>', {
    url: 'https://mooc1.chaoxing.com/work/doHomeWorkNew?x=1',
    files: ['shared.js', 'dom.js', 'quiz.js']
  });
  ok(env5.CH.quiz.isReviewedPage() === false, '作业答题页不误判为结果页');

  // 6. 静态锁
  ok(/layui-layer-btn0/.test(QUIZ_SRC), '确认点击里包含 layui 的 btn0');
  ok(/const CONFIRM_TEXTS = \[[^\]]*'提交'/.test(QUIZ_SRC), '确认文案集合包含「提交」');
  ok(/function nearCancel/.test(QUIZ_SRC), '确认按钮要求与「取消」成对出现');
  ok(/function clickDialogYes\(exclude\)/.test(QUIZ_SRC), '确认点击会排除已点过的主按钮');
  ok(/function dialogOpen/.test(QUIZ_SRC), '有弹层是否还在的判定');
  ok(/function isReviewedPage/.test(QUIZ_SRC), '有结果页识别');
  ok(/selectWorkQuestion/.test(QUIZ_SRC), '匹配超星阅卷页 URL');
  ok(/nextSectionFromQuiz/.test(QUIZ_SRC), '交卷/无题后会推进下一节');
  ok(/const why = o\.why/.test(VIDEO_SRC), '下一节支持自定义说明文案');

  const s = ok.summary();
  process.exitCode = s.fail ? 1 : 0;
}

main();
