/* v1.4.7 回归：
 * 1) 作业页（哪怕在 iframe 里）不能被当成视频弹题，否则每答一题就点交卷
 * 2) 确认弹窗点不到时广播给同标签页其它 frame
 * 3) 定时轮防重入（submit 要等好几秒，1.2s 定时器会叠出并发提交）
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { makeEnv, createAssert } = require('./helpers');
const ok = createAssert();

const QUIZ_SRC = fs.readFileSync(path.join(__dirname, '..', 'content', 'quiz.js'), 'utf8');
const MAIN_SRC = fs.readFileSync(path.join(__dirname, '..', 'content', 'main.js'), 'utf8');

console.log('\n== 作业页别当弹题 ==');

const WORK_HTML = `
  <div class="singleQuesId">
    <div class="TiMu newTiMu">
      <div class="Zy_TItle"><div class="fontLabel">1【单选题】下列()是预防电气火灾的基本措施?</div></div>
      <ul class="Zy_ulTop">
        <li qid="1" qtype="0"><span class="num_option" data="A">A</span><a class="after">禁止非电工</a></li>
        <li qid="1" qtype="0"><span class="num_option" data="B">B</span><a class="after">做电气类实验</a></li>
      </ul>
      <input type="hidden" id="answer1" value="" />
    </div>
  </div>
  <a id="save">暂时保存</a>
  <a id="sb">提交</a>
`;

const A = makeEnv(WORK_HTML, {
  url: 'https://mooc1.chaoxing.com/work/doHomeWorkNew?courseId=1',
  files: ['shared.js', 'dom.js', 'video.js', 'quiz.js']
});
ok.eq(A.CH.quiz.scan().length, 1, '作业题被识别');
ok(A.CH.quiz.isInlineQuiz() === false, '作业页 URL 不判为弹题');

const B = makeEnv('<div class="q"><div class="stem">判断题：某题干</div><label><input type="radio" name="x" value="A">A、对</label><label><input type="radio" name="x" value="B">B、错</label></div><a>暂时保存</a><a>提交</a>', {
  url: 'https://mooc1.chaoxing.com/video/index.html',
  files: ['shared.js', 'dom.js', 'video.js', 'quiz.js']
});
ok(B.CH.quiz.isInlineQuiz() === false, '有「暂时保存」按钮时不当弹题');

// 视频页真弹题仍然认
const C = makeEnv('<div class="q"><div class="stem">判断题：某题干</div><label><input type="radio" name="x" value="A">A、对</label><label><input type="radio" name="x" value="B">B、错</label></div><a>提交</a>', {
  url: 'https://mooc1.chaoxing.com/video/index.html',
  files: ['shared.js', 'dom.js', 'video.js', 'quiz.js']
});
ok(C.CH.quiz.isInlineQuiz() === true, '视频页的真弹题仍然识别');

// 静态锁
ok(/doHomeWork\|\\\/work\\\/\|homeWork\|exam\|chapterTest/.test(QUIZ_SRC), 'isInlineQuiz 排除作业/测验 URL');
ok(/暂时保存/.test(QUIZ_SRC), 'isInlineQuiz 识别「暂时保存」特征');
ok(/Q\.clickDialogYes = function/.test(QUIZ_SRC), '对外暴露确认点击');
ok(/CH\.frameCmd\('confirm-submit'\)/.test(QUIZ_SRC), '点不到确认弹窗时广播');
ok(/case 'confirm-submit'/.test(MAIN_SRC), '其它 frame 能响应 confirm-submit');
ok(/let ticking = false/.test(MAIN_SRC), '有定时轮防重入标记');
ok(/if \(ticking\) return;/.test(MAIN_SRC), 'onTick 进入前检查防重入');

const s = ok.summary();
process.exitCode = s.fail ? 1 : 0;
