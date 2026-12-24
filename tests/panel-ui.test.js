/* 悬浮面板：拖动、个人主页入口、重启插件 */
'use strict';
const fs = require('fs');
const path = require('path');
const { makeEnv, createAssert } = require('./helpers');

const ok = createAssert();
const UI_SRC = fs.readFileSync(path.join(__dirname, '..', 'content', 'ui.js'), 'utf8');

function build(top) {
  const isTop = top !== false;
  const env = makeEnv('', { files: ['shared.js', 'dom.js'] });
  const w = env.window;
  const CH = env.CH;

  const sent = [];
  const stored = [];
  w.chrome = {
    storage: {
      local: {
        get: (keys, cb) => cb({}),
        set: (obj, cb) => {
          stored.push(obj);
          if (cb) cb();
        }
      }
    },
    runtime: {
      lastError: null,
      sendMessage: (m, cb) => {
        sent.push(m);
        if (cb) cb({ ok: true });
      }
    }
  };

  CH.state.isTop = isTop;
  CH.state.paused = false;
  CH.state.stats = { answered: 0 };
  CH.state.logs = [];
  CH.log = (level, text) => CH.state.logs.push({ level: level, text: text, ts: Date.now() });
  const frameCmds = [];
  CH.frameCmd = (cmd) => frameCmds.push(cmd);
  CH.resume = () => {};
  const calls = { play: 0 };
  CH.video = {
    hasVideo: () => false,
    forceEnd: () => {},
    playNow: () => {
      calls.play++;
      return true;
    }
  };
  CH.quiz = { scan: () => [], autoLoop: () => {}, submit: async () => true };
  w.eval(UI_SRC);
  if (!isTop) return { w: w, CH: CH, UI: CH.ui, frameCmds, calls };

  const host = CH.ui.ensure();
  const root = host.shadowRoot;
  const wrap = root.querySelector('.wrap');
  const head = root.querySelector('.head');

  // jsdom 不排版：让位置读回能反映实际写入的 left/top
  wrap.getBoundingClientRect = () => ({
    width: 340,
    height: 460,
    left: parseFloat(wrap.style.left) || 0,
    top: parseFloat(wrap.style.top) || 0,
    right: 0,
    bottom: 0
  });

  return { w, CH, UI: CH.ui, host, root, wrap, head, sent, stored, frameCmds, calls };
}

function pointer(w, el, type, x, y) {
  el.dispatchEvent(new w.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 }));
}

console.log('\n== 悬浮面板 ==');
const A = build();

ok(!!A.host && A.host.id.indexOf('ch-host-') === 0, '面板宿主已注入');
ok(A.UI.ensure() === A.host, '重复 ensure 不重复创建');
ok(!!A.root.querySelector('[data-act=account]'), '有个人主页按钮');
ok(!!A.root.querySelector('[data-act=restart]'), '有重启插件按钮');
ok(A.root.querySelector('[data-act=account]').closest('.head') !== null, '个人主页按钮在标题栏（右上角）');
ok(A.root.querySelector('[data-act=restart]').closest('.foot') !== null, '重启按钮在底部操作栏');

// 收起态：显示图标，单击展开，整块可拖
ok(A.wrap.classList.contains('mini'), '默认收起');
const ico = A.root.querySelector('.mini-ico');
ok(!!ico && ico.textContent.trim() === '课', '收起态显示图标');
ok(!!A.root.querySelector('[data-act=toggle]'), '展开态仍有折叠按钮');
pointer(A.w, A.head, 'pointerdown', 500, 500);
pointer(A.w, A.head, 'pointerup', 500, 500);
ok(!A.wrap.classList.contains('mini'), '收起态单击图标即展开');
A.UI.hide();
ok(A.wrap.classList.contains('mini'), 'hide 后回到收起态');

// 展开：点 toggle
A.root.querySelector('[data-act=toggle]').click();
ok(!A.wrap.classList.contains('mini'), '点一下展开');
ok(A.root.querySelector('.body').hidden === false, '展开后正文可见');
ok(A.root.querySelector('.foot').hidden === false, '展开后底部可见');

// 展开态拖动
pointer(A.w, A.head, 'pointerdown', 100, 100);
ok(A.head.classList.contains('dragging'), '按下标题栏进入拖动');
pointer(A.w, A.head, 'pointermove', 160, 150);
ok.eq(A.wrap.style.left, '60px', '展开态水平拖动生效');
ok.eq(A.wrap.style.top, '50px', '展开态垂直拖动生效');
ok.eq(A.wrap.style.right, 'auto', '拖动后解除 right 定位');
pointer(A.w, A.head, 'pointerup', 160, 150);
ok(!A.head.classList.contains('dragging'), '松手结束拖动');
const posSaved = A.stored.some((o) => o && o.ch_panel_pos);
ok(posSaved, '松手后写入 ch_panel_pos');

// 收起态拖动（图标本身也能拖）
A.UI.hide();
pointer(A.w, A.head, 'pointerdown', 200, 200);
pointer(A.w, A.head, 'pointermove', 260, 240);
ok.eq(A.wrap.style.left, '120px', '收起态也能拖动（水平）');
ok.eq(A.wrap.style.top, '90px', '收起态也能拖动（垂直）');
pointer(A.w, A.head, 'pointerup', 260, 240);
ok(A.wrap.classList.contains('mini'), '收起态拖动后不会误展开');

// 越界夹紧
pointer(A.w, A.head, 'pointerdown', 100, 100);
pointer(A.w, A.head, 'pointermove', -500, -500);
ok.eq(A.wrap.style.left, '0px', '左越界夹到 0');
ok.eq(A.wrap.style.top, '0px', '上越界夹到 0');
pointer(A.w, A.head, 'pointerup', -500, -500);

// 双击复位
A.head.dispatchEvent(new A.w.MouseEvent('dblclick', { bubbles: true }));
ok.eq(A.wrap.style.left, '', '双击标题栏复位');

// 展开态点按钮不会触发拖动
A.UI.show();
pointer(A.w, A.head, 'pointerdown', 10, 10);
pointer(A.w, A.root.querySelector('[data-act=account]'), 'pointerdown', 12, 12);
ok.eq(A.wrap.style.left, '', '按在按钮上不拖动');
pointer(A.w, A.head, 'pointerup', 12, 12);

// 个人主页
A.root.querySelector('[data-act=account]').click();
ok(A.sent.some((m) => m.type === 'CH_OPEN_ACCOUNT'), '点个人主页发送 CH_OPEN_ACCOUNT');

// 重启：两步确认
const rb = A.root.querySelector('[data-act=restart]');
rb.click();
ok.eq(rb.textContent, '再点一次确认', '第一次点重启要确认');
ok(rb.classList.contains('danger'), '确认态标红');
ok(!A.sent.some((m) => m.type === 'CH_RESTART'), '第一次点不发消息');
rb.click();
ok(A.sent.some((m) => m.type === 'CH_RESTART'), '第二次点发送 CH_RESTART');
ok.eq(rb.textContent, '重启中…', '重启中状态文案');

// 开始播放
const vp = A.root.querySelector('[data-act=v-play]');
ok(!!vp, '视频区有「开始播放」按钮');
ok.eq(vp.textContent, '开始播放', '按钮文案是「开始播放」');
A.CH.video.hasVideo = () => true;
A.calls.play = 0;
vp.click();
ok.eq(A.calls.play, 1, '本框架有视频时直接播放');
A.CH.video.hasVideo = () => false;
A.frameCmds.length = 0;
vp.click();
ok(A.frameCmds.indexOf('v-play') >= 0, '视频在子框架时广播 v-play');

// 非顶层 frame 不渲染面板
const B = build(false);
ok(B.CH.ui.ensure() === null, '子 frame 不渲染面板');

const s = ok.summary();
process.exitCode = s.fail ? 1 : 0;
