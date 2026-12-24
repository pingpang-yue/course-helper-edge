/* Key 失效与跨框架「下一节」的回归锁：只检查关键实现是否还在 */
'use strict';
const fs = require('fs');
const path = require('path');
const { createAssert } = require('./helpers');
const ok = createAssert();

const ROOT = path.join(__dirname, '..');
const bg = fs.readFileSync(path.join(ROOT, 'background.js'), 'utf8');
const quiz = fs.readFileSync(path.join(ROOT, 'content', 'quiz.js'), 'utf8');
const video = fs.readFileSync(path.join(ROOT, 'content', 'video.js'), 'utf8');
const main = fs.readFileSync(path.join(ROOT, 'content', 'main.js'), 'utf8');

console.log('\n== Key 失效与下一节 ==');

// 后台：Key 被拒后短时间不再打网络
ok(/let authFail = \{ key: ''/.test(bg), '后台记录失效 Key');
ok(/authFail\.ts && authFail\.key === settings\.apiKey/.test(bg), '同一把 Key 命中失效记录时快速返回');
ok(/authError: true/.test(bg), '返回结果带 authError 标记');
ok(/e\.status === 401 \|\| e\.status === 403/.test(bg), '401/403 判为 Key 失效');
ok(/authentication\|invalid/.test(bg), 'authentication 文本错误也判为 Key 失效');

// 内容脚本：收到 authError 只提示一次并暂停
ok(/function noteAuthFail/.test(quiz), 'quiz 有 noteAuthFail 提示函数');
ok(/r\.authError/.test(quiz), 'askModel 检查 authError');
ok(/CH\.pause\('API Key 无效'\)/.test(quiz), 'Key 失效时暂停自动化，避免刷屏');

// 下一节：本框架找不到时广播到其它框架，接收方不再转发
ok(/V\.nextSection = nextSection/.test(video), 'video 导出 nextSection');
ok(/CH\.frameCmd\('next-section'\)/.test(video), '找不到「下一节」时广播');
ok(/noFallback/.test(video), '接收方不重复广播');
ok(/case 'next-section'/.test(main), 'main 处理 next-section 指令');
ok(/nextSection\(\{ noFallback: true \}\)/.test(main), '接收方以 noFallback 执行');

const s = ok.summary();
process.exitCode = s.fail ? 1 : 0;
