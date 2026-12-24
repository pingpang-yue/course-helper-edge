/* v1.4.5 回归：视频弹题的「提交」必须点得动
 * - 弹题没读到选中态时，普通交卷会拦；inline（视频弹题）必须照样提交
 * - 提交后弹题没消失，补点一次
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { makeEnv, createAssert } = require('./helpers');
const ok = createAssert();

const QUIZ_SRC = fs.readFileSync(path.join(__dirname, '..', 'content', 'quiz.js'), 'utf8');

console.log('\n== 视频弹题提交 ==');

const HTML = `
  <video id="v"></video>
  <div class="question">
    <div class="stem">判断题：实验室安全防护装备是指用于防止实验人员受到物理、化学和生物等有害因子伤害的装备和设备。</div>
    <label class="opt"><input type="radio" name="q1" value="A">A、对</label>
    <label class="opt"><input type="radio" name="q1" value="B">B、错</label>
  </div>
  <a id="sb" class="submit">提交</a>
`;

function setup(removeAfterClick) {
  const env = makeEnv(HTML, { files: ['shared.js', 'dom.js', 'video.js', 'quiz.js'] });
  const d = env.document;
  const stat = { clicks: 0 };
  d.getElementById('sb').addEventListener('click', () => {
    stat.clicks++;
    if (!removeAfterClick) return;
    const q = d.querySelector('.question');
    if (q) q.remove();
    const b = d.getElementById('sb');
    if (b) b.remove();
  });
  return { env, d, stat };
}

async function main() {
  // 场景 1：未勾选（读不到选中态），普通交卷应被拦住
  const A = setup(true);
  ok.eq(A.env.CH.quiz.scan().length, 1, '视频弹题被识别为 1 道题');
  const r1 = await A.env.CH.quiz.submit(false, true);
  ok.eq(r1, false, '普通交卷被"没作答"拦住');
  ok.eq(A.stat.clicks, 0, '普通交卷没有点提交');

  // 场景 2：同样是未勾选，inline（视频弹题）照样提交
  const B = setup(true);
  const r2 = await B.env.CH.quiz.submit(false, true, { inline: true });
  ok.eq(r2, true, 'inline 提交返回成功');
  ok.eq(B.stat.clicks, 1, '视频弹题点到了「提交」');
  ok(
    B.env.CH.state.logs.some((l) => /仍然提交|照样提交/.test(l.text)),
    '日志说明读不到选中态仍继续提交'
  );

  // 场景 3：提交后弹题没消失 → 补点一次
  const C = setup(false);
  await C.env.CH.quiz.submit(false, true, { inline: true });
  ok(C.stat.clicks >= 2, '弹题没消失时会补点一次（点了 ' + C.stat.clicks + ' 次）');
  ok(C.env.CH.state.logs.some((l) => /弹题还在/.test(l.text)), '日志记录补点');

  // 静态锁
  ok(/async function submit\(force, noWait, opts\)/.test(QUIZ_SRC), 'submit 支持 opts');
  ok(/const inline = !!\(opts && opts\.inline\)/.test(QUIZ_SRC), '有 inline 标记');
  ok(/submit\(false, true, \{ inline: true \}\)/.test(QUIZ_SRC), '主循环用 inline 提交弹题');
  ok(/D\.markSelected\(row\)/.test(QUIZ_SRC), '超星读回兜底复用 markSelected（.cur/.active 等）');

  const s = ok.summary();
  process.exitCode = s.fail ? 1 : 0;
}

main();
