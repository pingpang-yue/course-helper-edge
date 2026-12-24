/* iframe 内视频指令回归：
 * 超星章节详情页视频在内嵌 iframe，顶层面板「推到结尾」/设置变更需要广播到子框架。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { makeEnv, createAssert } = require('./helpers');
const ok = createAssert();

function bootMain(html, stored) {
  const env = makeEnv(html, { files: ['shared.js', 'dom.js', 'video.js', 'quiz.js'] });
  const w = env.window;
  const state = { sent: [], saved: null, listeners: [] };
  w.chrome = {
    runtime: {
      onMessage: { addListener: (fn) => state.listeners.push(fn) },
      sendMessage: (msg, cb) => {
        state.sent.push(msg);
        if (typeof cb === 'function') cb();
      },
      lastError: null
    },
    storage: {
      local: {
        get: (keys, cb) => cb(stored || {}),
        set: (obj, cb) => {
          state.saved = obj;
          if (typeof cb === 'function') cb();
        }
      }
    }
  };
  w.eval(fs.readFileSync(path.join(__dirname, '..', 'content', 'main.js'), 'utf8'));
  return Object.assign(env, state, { stored });
}

function send(env, msg) {
  return new Promise((resolve) => {
    let done = false;
    const cb = (r) => {
      done = true;
      resolve(r);
    };
    env.listeners.forEach((fn) => fn(msg, {}, cb));
    setTimeout(() => {
      if (!done) resolve(undefined);
    }, 30);
  });
}

(async () => {
  // ① 子框架里有 video：v-end 指令应执行并成功提示
  const child = bootMain('<video></video>', {});
  const r1 = await send(child, { type: 'CH_CMD', cmd: 'v-end' });
  const logs1 = child.CH.state.logs.map((l) => l.text).join('\n');
  ok(r1 && r1.ok === true, '子框架 v-end 指令返回 ok');
  ok(logs1.includes('已把视频进度推到结尾'), '子框架找到视频并推到结尾');
  ok(!logs1.includes('当前页面没有找到视频'), '子框架不出现找不到视频的误报');

  // ② 顶层没有 video：v-end 静默跳过，不再误报「找不到视频」
  const top = bootMain('<div>顶层页面</div>', {});
  const r2 = await send(top, { type: 'CH_CMD', cmd: 'v-end' });
  const logs2 = top.CH.state.logs.map((l) => l.text).join('\n');
  ok(r2 && r2.silent === true, '顶层无视频时 v-end 静默返回');
  ok(!logs2.includes('当前页面没有找到视频'), '顶层无视频时不打误报日志');

  // ③ 子框架收到 sync-settings 后从 storage 重新载入最新设置
  const stored = { ch_settings: { video: { rate: 1.5, autoplay: true } } };
  const sub = bootMain('<video></video>', stored);
  sub.CH.state.isTop = false;
  sub.CH.state.settings.video.rate = 1;
  stored.ch_settings.video.rate = 2;
  const r3 = await send(sub, { type: 'CH_CMD', cmd: 'sync-settings' });
  ok(r3 && r3.ok === true, '子框架处理 sync-settings');
  ok(sub.CH.state.settings.video.rate === 2, '子框架倍速同步为最新值 2');
  ok(sub.CH.state.logs.some((l) => /已同步面板设置/.test(l.text)), '子框架记录设置同步日志');

  // ④ 顶层收到 sync-settings 直接跳过，避免重复载入
  const top2 = bootMain('<div></div>', stored);
  const r4 = await send(top2, { type: 'CH_CMD', cmd: 'sync-settings' });
  ok(r4 && r4.skipped === true, '顶层跳过 sync-settings');

  // ⑤ 面板按钮接线：v-end 与设置保存都走 frameCmd 广播
  const uiSrc = fs.readFileSync(path.join(__dirname, '..', 'content', 'ui.js'), 'utf8');
  ok(uiSrc.includes("CH.frameCmd('v-end')"), '面板「推到结尾」通过 frameCmd 广播');
  ok(uiSrc.includes("CH.frameCmd('sync-settings')"), '面板保存设置后通过 frameCmd 广播');

  const s = ok.summary();
  process.exit(s.fail ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});