/* 跨 frame 广播与日志/恢复行为回归（v1.3.6） */
'use strict';
const { makeEnv, createAssert } = require('./helpers');

const env = makeEnv('<body></body>');
const { window: w, CH } = env;
const ok = createAssert();

/* ① frameCmd 通过 background 广播，而不是只在当前 frame 执行 */
const sent = [];
w.chrome = {
  runtime: {
    sendMessage: (msg, cb) => {
      sent.push(msg);
      if (typeof cb === 'function') cb();
    }
  }
};

CH.frameCmd('solve');
CH.frameCmd('scan');
ok.eq(sent.length, 2, '广播两条指令');
ok.eq(sent[0] && sent[0].type, 'CH_BCAST_CMD', '消息类型为 CH_BCAST_CMD');
ok.eq(sent[0] && sent[0].cmd, 'solve', '第一条是 solve');
ok.eq(sent[1] && sent[1].cmd, 'scan', '第二条是 scan');

/* ② resume 只在“从停止态恢复”时打日志，避免连点刷屏 */
CH.state.logs.length = 0;
CH.state.paused = false;
CH.resume();
ok.eq(CH.state.logs.some((l) => /已恢复自动化/.test(l.text)), false, '运行中重复 resume 不打日志');

CH.pause('测试停止');
CH.resume();
ok.eq(CH.state.logs.filter((l) => /已恢复自动化/.test(l.text)).length, 1, '停止后恢复只打一条');

/* ③ 子 frame 日志进入顶层面板时带来源前缀 */
CH.state.logs.length = 0;
CH.acceptRemoteLog({ text: '识别到 1 道题', frame: 'chaoxing.com/quiz' });
const last = CH.state.logs[CH.state.logs.length - 1];
ok(/\[chaoxing\.com\/quiz\]/.test(last.text), '远端日志带 frame 前缀');
ok.eq(last.remote, true, '标记为远端日志');

/* ④ 同一条日志对象再次进入时不重复叠加前缀 */
const textBefore = last.text;
CH.acceptRemoteLog(last);
ok.eq((last.text.match(/\[chaoxing\.com\/quiz\]/g) || []).length, 1, '前缀不重复叠加');
ok.eq(last.text, textBefore, '文本不被二次改写');

const s = ok.summary();
process.exit(s.fail ? 1 : 0);
