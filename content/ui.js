/* ============================================================
 * 课程助手 - 页面内悬浮面板（Shadow DOM，避免被站点样式污染）
 * 只在顶层 frame 渲染；子 frame 的日志由 background 转发过来
 * ============================================================ */
(function () {
  'use strict';
  const CH = window.__COURSE_HELPER__;
  const UI = (CH.ui = {});

  let host = null;
  let root = null;
  let els = {};
  let collapsed = true;
  let countdownTimer = null;
  let restartTimer = null;
  const POS_KEY = 'ch_panel_pos';

  const CSS = `
  :host { all: initial; }
  * { box-sizing: border-box; font-family: -apple-system, "Segoe UI", "Microsoft YaHei", sans-serif; }
  [hidden] { display: none !important; }
  .wrap {
    position: fixed; right: 18px; bottom: 1px; width: 340px; height: 460px;
    max-width: calc(100vw - 24px); max-height: calc(100vh - 24px);
    z-index: 2147483647;
    background: #14181f; color: #e6e9ef; border: 1px solid #2a313c; border-radius: 0;
    box-shadow: 0 12px 32px rgba(0,0,0,.42); overflow: hidden; font-size: 12px;
    display: flex; flex-direction: column;
  }
  .wrap.mini { width: 44px; height: 44px; border-radius: 0; }
  .wrap.mini .title, .wrap.mini .badge { display: none; }
  .wrap.mini .icon { display: none; }
  .wrap.mini .head { position: relative; justify-content: center; padding: 0; height: 100%; }
  .mini-ico { display: none; }
  .wrap.mini .mini-ico {
    display: grid; place-items: center; width: 100%; height: 100%;
    font-size: 15px; font-weight: 700; color: #4ade80;
  }
  .wrap.mini .dot { position: absolute; right: 5px; top: 5px; width: 6px; height: 6px; }
  .head {
    display: flex; align-items: center; gap: 8px; padding: 9px 10px;
    background: #1b212b; user-select: none;
    cursor: move; touch-action: none;
  }
  .head.dragging { opacity: .86; }
  .dot { width: 7px; height: 7px; border-radius: 50%; background: #6b7280; flex: none; }
  .dot.on { background: #10b981; box-shadow: 0 0 0 3px rgba(16,185,129,.18); }
  .dot.off { background: #f59e0b; }
  .title { font-weight: 600; font-size: 12px; letter-spacing: .3px; }
  .badge { margin-left: auto; color: #8b95a5; font-size: 11px; }
  .icon {
    width: 22px; height: 22px; border: 0; border-radius: 0; background: #242c38; color: #cfd6e2;
    cursor: pointer; font-size: 12px; line-height: 1; display: grid; place-items: center;
  }
  .icon:hover { background: #2f3949; }
  .body { padding: 10px; display: flex; flex-direction: column; gap: 9px; flex: 1 1 auto; min-height: 0; overflow: hidden; }
  .sec-log { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
  .row { display: flex; align-items: center; gap: 7px; }
  .row .lab { color: #b6bfcd; }
  .row .grow { flex: 1; }
  .sec { border-top: 1px solid #232a35; padding-top: 9px; margin-top: 1px; }
  .sec:first-child { border-top: 0; padding-top: 0; }
  .sech { color: #7f8b9c; font-size: 11px; margin-bottom: 6px; letter-spacing: .5px; }
  button.act {
    flex: 1; padding: 4px 8px; border-radius: 0; border: 1px solid #2f3949; background: #1e2632;
    color: #dbe2ec; cursor: pointer; font-size: 11px; white-space: nowrap;
  }
  button.act:hover { background: #27313f; border-color: #3b4658; }
  button.act.primary { background: #10603f; border-color: #17835a; color: #c9f7e0; }
  button.act.primary:hover { background: #12805a; }
  button.act.danger { background: #4a1f22; border-color: #6d2c31; color: #ffd7d7; }
  button.act:disabled { opacity: .45; cursor: not-allowed; }
  select {
    background: #1e2632; color: #dbe2ec; border: 1px solid #2f3949; border-radius: 0;
    padding: 3px 6px; font-size: 11px; outline: none;
  }
  .sw { display: flex; align-items: center; gap: 5px; cursor: pointer; }
  .sw input { accent-color: #10b981; }
  .log {
    flex: 1 1 auto; min-height: 60px; overflow-y: auto; overflow-x: hidden; background: #0e1218; border: 1px solid #222a35;
    border-radius: 0; padding: 6px 7px; font-family: Consolas, Menlo, monospace;
    font-size: 10.5px; line-height: 1.55; color: #98a3b3; white-space: pre-wrap; word-break: break-all;
  }
  .log .ok { color: #4ade80; }
  .log .warn { color: #fbbf24; }
  .log .err { color: #f87171; }
  .log .info { color: #94a3b8; }
  .log .rm { color: #64748b; }
  .foot { flex: none; padding: 8px 10px; border-top: 1px solid #232a35; display: flex; gap: 6px; }
  .cd { color: #fbbf24; font-weight: 600; }
  `;

  const HTML = `
  <div class="wrap mini" data-ch-ignore>
    <div class="head">
      <span class="dot"></span>
      <span class="mini-ico" title="展开面板">课</span>
      <span class="title">课程助手</span>
      <span class="badge">待机</span>
      <button class="icon" data-act="account" title="个人主页">我</button>
      <button class="icon" data-act="toggle" title="展开/收起">▴</button>
    </div>
    <div class="body" hidden>
      <div class="sec">
        <div class="row">
          <button class="act primary" data-act="start" style="width:100%">▶ 开始（自动观看与答题）</button>
        </div>
      </div>

      <div class="sec">
        <div class="sech">视频</div>
        <div class="row">
          <label class="sw"><input type="checkbox" data-set="video.autoplay">自动播放</label>
          <label class="sw"><input type="checkbox" data-set="video.mute">静音</label>
          <label class="sw"><input type="checkbox" data-set="video.dismissDialog">关弹窗</label>
        </div>
        <div class="row" style="margin-top:6px">
          <span class="lab">倍速</span>
          <select data-set="video.rate" data-type="number">
            <option value="1">1.0x</option>
            <option value="1.25">1.25x</option>
            <option value="1.5">1.5x</option>
            <option value="2">2.0x</option>
            <option value="3">3.0x</option>
            <option value="4">4.0x</option>
            <option value="8">8.0x</option>
            <option value="16">16x</option>
          </select>
          <span class="grow"></span>
          <button class="act primary" data-act="v-play">开始播放</button>
          <button class="act" data-act="v-end">推到结尾</button>
        </div>
      </div>

      <div class="sec">
        <div class="sech">答题</div>
        <div class="row">
          <label class="sw"><input type="checkbox" data-set="quiz.autoAnswer">自动答</label>
          <label class="sw"><input type="checkbox" data-set="quiz.autoNext">自动翻页</label>
          <label class="sw"><input type="checkbox" data-set="quiz.autoSubmit">自动交卷</label>
        </div>
        <div class="row" style="margin-top:6px">
          <button class="act" data-act="scan">扫描本页</button>
          <button class="act" data-act="diag">诊断本页</button>
          <button class="act primary" data-act="solve">立即作答</button>
        </div>
        <div class="row" style="margin-top:6px">
          <button class="act" data-act="submit">强制交卷</button>
          <button class="act danger" data-act="stop">停止</button>
          <button class="act" data-act="resume">继续</button>
        </div>
      </div>

      <div class="sec sec-log">
        <div class="sech">运行日志 <span class="cd"></span></div>
        <div class="log"></div>
      </div>
    </div>
    <div class="foot" hidden>
      <button class="act" data-act="options">设置</button>
      <button class="act" data-act="restart">重启插件</button>
      <button class="act" data-act="clearlog">清日志</button>
      <button class="act" data-act="copylog">复制日志</button>
    </div>
  </div>
  `;

  function get(obj, path) {
    return path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
  }

  function set(obj, path, val) {
    const ks = path.split('.');
    let cur = obj;
    for (let i = 0; i < ks.length - 1; i++) cur = cur[ks[i]] = cur[ks[i]] || {};
    cur[ks[ks.length - 1]] = val;
  }

  function save() {
    try {
      chrome.storage.local.set({ ch_settings: CH.state.settings }, () => {
        // 通知页面内嵌 iframe（视频常在 iframe 里）重新载入最新设置
        if (CH.frameCmd) CH.frameCmd('sync-settings');
      });
    } catch (e) {
      /* ignore */
    }
  }

  /** 创建面板 */
  UI.ensure = function () {
    if (!CH.state.isTop) return null;
    if (host) return host;

    host = document.createElement('div');
    host.id = 'ch-host-' + Math.random().toString(36).slice(2, 8);
    host.setAttribute('data-ch-ignore', '1');
    (document.documentElement || document.body).appendChild(host);
    root = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = CSS;
    root.appendChild(style);

    const box = document.createElement('div');
    box.innerHTML = HTML;
    root.appendChild(box.firstElementChild);

    els.wrap = root.querySelector('.wrap');
    els.body = root.querySelector('.body');
    els.foot = root.querySelector('.foot');
    els.log = root.querySelector('.log');
    els.dot = root.querySelector('.dot');
    els.badge = root.querySelector('.badge');
    els.cd = root.querySelector('.cd');
    els.toggleBtn = root.querySelector('[data-act=toggle]');

    bind();
    makeDraggable(els.wrap.querySelector('.head'));
    restorePos();
    try {
      window.addEventListener('resize', () => {
        if (!els.wrap || !els.wrap.style.left) return;
        applyPos(parseFloat(els.wrap.style.left) || 0, parseFloat(els.wrap.style.top) || 0);
      });
    } catch (e) {
      /* ignore */
    }
    syncFromSettings();
    renderLog();
    syncStatus();
    return host;
  };

  UI.show = function () {
    UI.ensure();
    if (!els.wrap) return;
    collapsed = false;
    els.wrap.classList.remove('mini');
    els.body.hidden = false;
    els.foot.hidden = false;
    els.toggleBtn.textContent = '▾';
  };

  UI.hide = function () {
    if (!els.wrap) return;
    collapsed = true;
    els.wrap.classList.add('mini');
    els.body.hidden = true;
    els.foot.hidden = true;
    els.toggleBtn.textContent = '▴';
  };

  /* ------------------------ 面板拖动 ------------------------ */

  function clampPos(left, top, w, h) {
    const vw = Math.max(0, window.innerWidth || 0);
    const vh = Math.max(0, window.innerHeight || 0);
    const maxL = Math.max(0, vw - w);
    const maxT = Math.max(0, vh - h);
    return {
      left: Math.min(Math.max(0, left), maxL),
      top: Math.min(Math.max(0, top), maxT)
    };
  }

  /** 把面板放到指定坐标（自动夹在视口内） */
  function applyPos(left, top) {
    if (!els.wrap) return;
    const r = els.wrap.getBoundingClientRect();
    const p = clampPos(left, top, r.width || 340, r.height || 44);
    els.wrap.style.left = p.left + 'px';
    els.wrap.style.top = p.top + 'px';
    els.wrap.style.right = 'auto';
    els.wrap.style.bottom = 'auto';
  }

  /** 回到默认的右下角 */
  function resetPos() {
    if (!els.wrap) return;
    els.wrap.style.left = '';
    els.wrap.style.top = '';
    els.wrap.style.right = '';
    els.wrap.style.bottom = '';
  }

  function restorePos() {
    try {
      chrome.storage.local.get([POS_KEY], (o) => {
        const pos = o && o[POS_KEY];
        if (!pos || typeof pos.left !== 'number' || typeof pos.top !== 'number') return;
        applyPos(pos.left, pos.top);
      });
    } catch (e) {
      /* 扩展上下文失效时忽略 */
    }
  }

  function savePos() {
    if (!els.wrap) return;
    try {
      const r = els.wrap.getBoundingClientRect();
      const patch = {};
      patch[POS_KEY] = { left: Math.round(r.left), top: Math.round(r.top) };
      chrome.storage.local.set(patch, () => void chrome.runtime.lastError);
    } catch (e) {
      /* ignore */
    }
  }

  function makeDraggable(head) {
    if (!head) return;
    let dragging = false;
    let moved = false;
    let miniStart = false;
    let sx = 0;
    let sy = 0;
    let ox = 0;
    let oy = 0;

    head.addEventListener('pointerdown', (e) => {
      if (e.button != null && e.button !== 0) return;
      // 收起成图标时可以整块拖动；展开态只在标题栏空白处拖动，按钮留给点击
      const mini = els.wrap.classList.contains('mini');
      if (!mini && e.target.closest('button, a, input, select, label')) return;
      const r = els.wrap.getBoundingClientRect();
      dragging = true;
      moved = false;
      miniStart = mini;
      sx = e.clientX || 0;
      sy = e.clientY || 0;
      ox = r.left;
      oy = r.top;
      head.classList.add('dragging');
      try {
        head.setPointerCapture(e.pointerId);
      } catch (err) {
        /* ignore */
      }
      e.preventDefault();
    });

    head.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = (e.clientX || 0) - sx;
      const dy = (e.clientY || 0) - sy;
      if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
      applyPos(ox + dx, oy + dy);
    });

    function endDrag(e) {
      if (!dragging) return;
      dragging = false;
      head.classList.remove('dragging');
      try {
        head.releasePointerCapture(e.pointerId);
      } catch (err) {
        /* ignore */
      }
      if (moved) savePos();
      else if (miniStart) UI.show(); // 收起态单击图标 = 展开
      miniStart = false;
    }
    head.addEventListener('pointerup', endDrag);
    head.addEventListener('pointercancel', endDrag);

    // 双击标题栏：回到默认位置
    head.addEventListener('dblclick', (e) => {
      if (e.target.closest('button')) return;
      resetPos();
      savePos();
      CH.log('info', '面板位置已复位到右下角');
    });
  }

  function disarmRestart() {
    if (!els.wrap) return;
    const btn = els.wrap.querySelector('[data-act=restart]');
    if (!btn || btn.dataset.armed !== '1') return;
    delete btn.dataset.armed;
    btn.classList.remove('danger');
    btn.textContent = '重启插件';
  }

  function bind() {
    els.toggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (collapsed) UI.show();
      else UI.hide();
    });
    els.wrap.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-act]');
      if (!btn || btn.dataset.act === 'toggle') return;
      const act = btn.dataset.act;
      if (act === 'options') {
        try {
          chrome.runtime.sendMessage({ type: 'CH_OPEN_OPTIONS' });
        } catch (err) {
          /* ignore */
        }
        return;
      }
      if (act === 'account') {
        try {
          chrome.runtime.sendMessage({ type: 'CH_OPEN_ACCOUNT' }, () => void chrome.runtime.lastError);
        } catch (err) {
          /* ignore */
        }
        return;
      }
      if (act === 'restart') {
        if (btn.dataset.armed !== '1') {
          btn.dataset.armed = '1';
          btn.classList.add('danger');
          btn.textContent = '再点一次确认';
          if (restartTimer) clearTimeout(restartTimer);
          restartTimer = setTimeout(disarmRestart, 4000);
          return;
        }
        if (restartTimer) clearTimeout(restartTimer);
        btn.disabled = true;
        btn.textContent = '重启中…';
        CH.log('warn', '正在重启插件，本页会自动刷新');
        try {
          chrome.runtime.sendMessage({ type: 'CH_RESTART' }, (r) => {
            void chrome.runtime.lastError;
            if (r && r.ok === false) {
              btn.disabled = false;
              btn.classList.remove('danger');
              btn.textContent = '重启插件';
              delete btn.dataset.armed;
              CH.log('err', '重启失败：' + (r.error || '未知原因'));
            }
          });
        } catch (err) {
          btn.disabled = false;
          btn.classList.remove('danger');
          btn.textContent = '重启插件';
          delete btn.dataset.armed;
          CH.log('err', '重启失败：' + err.message);
        }
        return;
      }
      if (act === 'scan') {
        UI.show();
        if (CH.frameCmd) CH.frameCmd('scan');
        else {
          const qs = CH.quiz.scan();
          CH.log('info', '扫描结果：识别到 ' + qs.length + ' 道题');
        }
        return;
      }
      if (act === 'start') {
        UI.show();
        CH.resume();
        CH.state.started = true;
        CH.log('ok', '手动启动：自动观看与答题');
        if (CH.frameCmd) CH.frameCmd('start');
        else {
          try {
            if (CH.video.hasVideo()) CH.video.playNow();
          } catch (e) {
            /* ignore */
          }
        }
        return;
      }
      if (act === 'diag') {
        UI.show();
        CH.log('info', '开始诊断：把下面几行发给我即可定位问题');
        if (CH.frameCmd) CH.frameCmd('diag');
        return;
      }
      if (act === 'solve') {
        UI.show();
        if (CH.frameCmd) CH.frameCmd('solve');
        else {
          CH.resume();
          CH.quiz.autoLoop();
        }
        return;
      }
      if (act === 'submit') {
        if (CH.frameCmd) CH.frameCmd('submit');
        else {
          CH.resume();
          await CH.quiz.submit(true);
        }
        return;
      }
      if (act === 'stop') {
        if (CH.frameCmd) CH.frameCmd('stop');
        else CH.pause('手动停止');
        return;
      }
      if (act === 'resume') {
        if (CH.frameCmd) CH.frameCmd('resume');
        else CH.resume();
        return;
      }
      if (act === 'v-play') {
        if (CH.video.hasVideo()) {
          CH.video.playNow();
        } else if (CH.frameCmd) {
          CH.log('info', '视频在页面内嵌框架里，正在广播「开始播放」…');
          CH.frameCmd('v-play');
        } else {
          CH.video.playNow();
        }
        return;
      }
      if (act === 'v-end') {
        if (CH.video.hasVideo()) {
          CH.video.forceEnd();
        } else if (CH.frameCmd) {
          CH.log('info', '视频在页面内嵌框架里，正在广播「推到结尾」…');
          CH.frameCmd('v-end');
        } else {
          CH.video.forceEnd();
        }
        return;
      }
      if (act === 'clearlog') {
        CH.state.logs.length = 0;
        renderLog();
        return;
      }
      if (act === 'copylog') {
        const text = CH.state.logs.map((l) => '[' + new Date(l.ts).toLocaleTimeString() + '] ' + l.text).join('\n');
        try {
          await navigator.clipboard.writeText(text);
          CH.log('ok', '日志已复制到剪贴板');
        } catch (err) {
          CH.log('err', '复制失败：' + err.message);
        }
        return;
      }
    });

    els.wrap.addEventListener('change', (e) => {
      const el = e.target.closest('[data-set]');
      if (!el) return;
      const path = el.dataset.set;
      let val;
      if (el.type === 'checkbox') val = el.checked;
      else if (el.dataset.type === 'number') val = Number(el.value);
      else val = el.value;
      set(CH.state.settings, path, val);
      save();
      CH.log('info', '设置已更新：' + path + ' = ' + val);
    });
  }

  function syncFromSettings() {
    if (!els.wrap || !CH.state.settings) return;
    els.wrap.querySelectorAll('[data-set]').forEach((el) => {
      const v = get(CH.state.settings, el.dataset.set);
      if (el.type === 'checkbox') el.checked = !!v;
      else el.value = String(v);
    });
  }

  UI.syncSettings = function () {
    syncFromSettings();
  };

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
    );
  }

  function renderLog() {
    if (!els.log) return;
    const items = CH.state.logs.slice(-150);
    els.log.innerHTML = items
      .map((l) => {
        const t = new Date(l.ts);
        const pad = (n) => String(n).padStart(2, '0');
        const cls = (l.level || 'info') + (l.remote ? ' rm' : '');
        const tag = l.remote ? '·' : ' ';
        return (
          '<div class="' + cls + '">' + tag + '[' + pad(t.getHours()) + ':' + pad(t.getMinutes()) + ':' +
          pad(t.getSeconds()) + '] ' + escapeHtml(l.text) + '</div>'
        );
      })
      .join('');
    els.log.scrollTop = els.log.scrollHeight;
  }
  UI.renderLog = renderLog;

  function syncStatus() {
    if (!els.dot) return;
    const running = CH.state.enabled && !CH.state.paused;
    els.dot.className = 'dot ' + (running ? 'on' : 'off');
    const parts = [];
    if (!CH.state.enabled) parts.push('未启用');
    else if (CH.state.paused) parts.push('已停止');
    else parts.push('运行中');
    if (CH.state.stats.answered) parts.push('已答' + CH.state.stats.answered);
    els.badge.textContent = parts.join(' · ');
  }
  UI.syncStatus = syncStatus;

  UI.setCountdown = function (n) {
    if (!els.cd) return;
    els.cd.textContent = n > 0 ? n + 's 后交卷' : '';
    if (countdownTimer) clearTimeout(countdownTimer);
    if (n > 0) {
      countdownTimer = setTimeout(() => {
        if (els.cd) els.cd.textContent = '';
      }, (n + 2) * 1000);
    }
  };
})();
