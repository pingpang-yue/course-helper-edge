/* 回归：全程手动启动 —— 未点悬浮窗「开始」之前，不得自动播放/答题/点击 */
'use strict';
const fs = require('fs');
const path = require('path');
const { makeEnv, createAssert } = require('./helpers');
const ok = createAssert();

const ROOT = path.join(__dirname, '..');
const MAIN = fs.readFileSync(path.join(ROOT, 'content', 'main.js'), 'utf8');
const UI = fs.readFileSync(path.join(ROOT, 'content', 'ui.js'), 'utf8');

/* ① 状态默认未启动 */
const env = makeEnv('<div>nothing</div>', { files: ['shared.js'] });
ok.eq(env.CH.state.started, false, '① 初始状态为「未启动」');
ok.eq(env.CH.state.paused, false, '① 初始不是暂停态');

/* ② 定时轮有启动闸门，且在视频/答题之前 */
ok(/if \(!CH\.state\.started\) return;/.test(MAIN), '② 定时轮有「未启动就直接返回」的闸门');
const gateIdx = MAIN.indexOf('if (!CH.state.started) return;');
const videoIdx = MAIN.indexOf('CH.video.tick();');
ok(gateIdx > 0 && videoIdx > gateIdx, '② 闸门在视频处理之前');

/* ③ 不再有旧的自动开跑逻辑 */
ok(!/autoStarted/.test(MAIN), '③ 旧的自启动变量已移除');
ok(!/检测到答题页，启动全自动流程/.test(MAIN), '③ 不再出现「自动启动全自动流程」');
const bootBlock = MAIN.slice(MAIN.indexOf('async function boot()'), MAIN.indexOf('/* -------------------------- 快捷键'));
ok(!/autoLoop/.test(bootBlock), '③ 启动函数里不再调用 autoLoop');
ok(!/setTimeout\(\(\) => \{\s*if \(CH\.video\.hasVideo\(\) \|\| quickQuizHint\(\)\) activate/.test(bootBlock), '③ 不再按 quickQuizHint 自动激活');

/* ④ 面板有「开始」按钮，且会广播 start */
ok(/data-act="start"/.test(UI), '④ 面板有「开始」按钮');
ok(/CH\.state\.started = true/.test(UI), '④ 点「开始」会置位启动状态');
ok(/frameCmd\('start'\)/.test(UI), '④ 点「开始」会广播到各 iframe');

/* ⑤ 主流程有 start 命令，会置位并分发 */
ok(/case 'start': \{/.test(MAIN), '⑤ 主流程支持 start 命令');
const startBlock = MAIN.slice(MAIN.indexOf("case 'start': {"), MAIN.indexOf("case 'solve':") > 0 ? MAIN.indexOf("case 'scan': {") : MAIN.length);
ok(/CH\.state\.started = true/.test(MAIN.slice(MAIN.indexOf("case 'start': {"), MAIN.indexOf("case 'start': {") + 600)), '⑤ start 命令置位启动状态');

/* ⑥ 停止会退回未启动 */
const stopIdx = MAIN.indexOf("case 'stop':");
ok(stopIdx > 0 && MAIN.slice(stopIdx, stopIdx + 160).includes('CH.state.started = false'), '⑥ 停止会清掉启动状态');

/* ⑦ 普通页面不自动弹面板：面板条件要求视频 / 明确答题容器 / 课程页结构 */
ok(/looksLikeCoursePage\(\)/.test(MAIN), '⑦ 用课程页结构判断是否挂面板');
ok(/function looksLikeCoursePage\(\)/.test(MAIN), '⑦ 课程页识别函数存在');
ok(/#mainid/.test(MAIN) && /\.ans-job-icon/.test(MAIN), '⑦ 识别含 mooc-ans 定制平台结构');

const s = ok.summary();
process.exit(s.fail ? 1 : 0);
