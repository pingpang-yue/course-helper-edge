/* v1.4.6 回归：视频弹题必须由定时轮直接提交
 * 弹题 frame 常常没有 <video>（视频在另一个 frame），URL 也不像答题页，
 * 原来定时器只作答、不提交，autoLoop 也不会启动 → 弹题永远停在那儿。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { makeEnv, createAssert } = require('./helpers');
const ok = createAssert();

const QUIZ_SRC = fs.readFileSync(path.join(__dirname, '..', 'content', 'quiz.js'), 'utf8');
const MAIN_SRC = fs.readFileSync(path.join(__dirname, '..', 'content', 'main.js'), 'utf8');

console.log('\n== 弹题定时提交 ==');

const HTML = `
  <div class="question">
    <div class="stem">判断题：在洗眼器的1.5米半径范围之内，不能有电气开关，以免发生电器短路。</div>
    <label class="opt"><input type="radio" name="q1" value="A">A、对</label>
    <label class="opt"><input type="radio" name="q1" value="B">B、错</label>
  </div>
  <a id="sb" class="submit">提交</a>
`;

const HTML_WITH_NEXT = HTML + '<a id="nx">下一题</a>';

function envWith(url, html) {
  return makeEnv(html || HTML, {
    url: url,
    files: ['shared.js', 'dom.js', 'video.js', 'quiz.js']
  });
}

// 1. 弹题 frame（没有 video）：靠 URL 认出来
const A = envWith('https://mooc1.chaoxing.com/video/index.html');
ok.eq(A.CH.quiz.scan().length, 1, '弹题被识别为 1 道题');
ok(A.CH.video.hasVideo() === false, '这个 frame 里确实没有 video');
ok(A.CH.quiz.isInlineQuiz() === true, '没有 video 的弹题 frame 也认作视频弹题');

// 2. 普通作业页：绝不能被当成弹题（否则会放宽校验乱交卷）
const B = envWith('https://mooc1.chaoxing.com/work/doHomeWorkNew');
ok(B.CH.quiz.isInlineQuiz() === false, '作业答题页不判为视频弹题');

// 3. 有「下一题」的是普通答题页，不是弹题
const C = envWith('https://mooc1.chaoxing.com/video/index.html', HTML_WITH_NEXT);
ok(C.CH.quiz.isInlineQuiz() === false, '有「下一题」时不判为弹题');

// 4. 顶层视频页 + 有 video：仍是弹题
const D = envWith('https://mooc1.chaoxing.com/video/index.html', '<video></video>' + HTML);
ok(D.CH.quiz.isInlineQuiz() === true, '顶层视频页的弹题也能认出来');

// 5. 定时轮：作答后直接 inline 提交，且带次数上限
ok(/CH\.quiz\.isInlineQuiz\(\) && inlineTries < 3/.test(MAIN_SRC), '定时轮会识别弹题并提交');
ok(/CH\.quiz\.submit\(false, true, \{ inline: true \}\)/.test(MAIN_SRC), '定时轮用 inline 提交');
ok(/if \(!inlineNow && !quickQuizHint\(\)\) return;/.test(MAIN_SRC), '弹题 frame 不会被 quickQuizHint 挡掉');
ok(/if \(CH\.quiz\.isInlineQuiz\(\)\) lastQuizSig = ''/.test(MAIN_SRC), '没关掉时重置去重标记，下轮再试');
ok(/Q\.isInlineQuiz = isInlineQuiz/.test(QUIZ_SRC), 'quiz.js 暴露 isInlineQuiz');
ok(/return \/\\\/video\\\/\|video\\\/index\|player\/i\.test/.test(QUIZ_SRC), 'isInlineQuiz 认视频页 URL');

const s = ok.summary();
process.exitCode = s.fail ? 1 : 0;
