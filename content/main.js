/* ============================================================
 * 课程助手 - 启动与调度
 * 职责：判断本页要不要干活 → 起定时器 → 分发到 video / quiz 模块
 * ============================================================ */
(function () {
  'use strict';
  const CH = window.__COURSE_HELPER__;
  const D = CH.dom;

  let timer = null;
  let tickCount = 0;
  let lastQuizSig = '';
  let booted = false;

  /** 快速判断"这页可能有题目"，用于降低扫描频率 */
  function quickQuizHint() {
    if (document.querySelectorAll('input[type="radio"],input[type="checkbox"]').length >= 2) return true;
    if (document.querySelectorAll('.singleQuesId,.Zy_ulTop,.TiMu.newTiMu').length >= 1) return true;
    if (document.querySelectorAll('textarea').length >= 1) return true;
    const t = D.allText ? D.allText() : (document.body && (document.body.innerText || document.body.textContent)) || '';
    if (!t) return false;
    if (/正确答案\s*[:：]/.test(t)) return true;
    // 纯 div 弹题（超星等）：一个 input 都没有，只能靠题型关键词 + 选项字母判断
    if (!/多选题|单选题|不定项|判断题|单项选择|多项选择|以下.{0,12}哪些|【\s*(?:单选|多选|判断)/.test(t)) return false;
    // 字母与选项文字可能分处两个节点/两行：innerText 会呈现为「A\n电流」或「A 电流」
    return (
      /[A-H]\s*[、.．:：)）]/.test(t) ||
      /[A-H][\u4e00-\u9fff]/.test(t) ||
      /(?:^|[\n\r])\s*[A-H]\s*[、.．:：)）]?\s*[\n]?\s*[\u4e00-\u9fff]/.test(t) ||
      /[A-H]\s+[\u4e00-\u9fff]/.test(t)
    );
  }

  /**
   * 更严格地判断"这真的是答题页"，避免在普通表单里乱点
   * @param {Array} [loaded] 已经扫好的题目，避免重复扫描
   */
  function looksLikeQuiz(loaded) {
    const qs = loaded || CH.quiz.scan();
    if (!qs.length) return false;
    const hasLetterOptions = qs.some((q) => q.options.length >= 2 && q.options.every((o) => /^[A-H]$/.test(o.key)));
    const hasSubmitBtn = !!D.byText(['提交', '交卷', '提交答案', '下一题'], { maxLen: 8 })[0];
    const hasDomAnswer = qs.some((q) => q.domAnswer);
    return hasLetterOptions || hasSubmitBtn || hasDomAnswer;
  }

  /**
   * 这是不是课程页（只用来决定要不要挂悬浮窗，不触发任何点击）。
   * 覆盖：超星 mooc1、mooc-ans 定制版（#mainid / #iframe / .ans-job-icon）、作业与考试页。
   */
  function looksLikeCoursePage() {
    try {
      if (
        document.querySelector(
          '#mainid,#iframe,.ans-job-icon,.ans-insertvideo-online,.vjs-big-play-button,.prev_next,#prevNextFocusNext,video,.TiMu.newTiMu,.Zy_ulTop,.singleQuesId,.question-item,.ans-videoquiz-option'
        )
      ) {
        return true;
      }
    } catch (e) {
      /* ignore */
    }
    return /mycourse|studentstudy|knowledge\/cards|mooc-ans|\/work\/|doHomeWork|chapter|exam|video/i.test(
      location.pathname + location.search
    );
  }

  /** 明确的答题容器（比 quickQuizHint 严）：只用来决定要不要挂面板，不触发任何点击 */
  function strongQuizDom() {
    try {
      return !!document.querySelector('.TiMu.newTiMu,.Zy_ulTop,.singleQuesId,.question-item,.questionLi,#question,.examPaper');
    } catch (e) {
      return false;
    }
  }

  /** 广播扫描时，只有顶层 / 真有题 / 像答题页的 frame 需要出声，避免一堆 about:blank 刷屏 */
  function frameInteresting(qs) {
    if (CH.state.isTop) return true;
    if (qs && qs.length) return true;
    try {
      if (CH.quiz.hasQuizDOM && CH.quiz.hasQuizDOM()) return true;
    } catch (e) { /* ignore */ }
    return /doHomeWork|\/work\/|\/exam|test|quiz|chapterTest|homework/i.test(location.pathname + location.search);
  }

  let inlineTries = 0; // 视频弹题提交重试次数，避免死循环
  let ticking = false; // onTick 防重入：submit 里要等好几秒，1.2s 定时器会叠出并发提交

  function startTimer() {
    if (timer) return;
    timer = setInterval(onTick, 1200);
  }

  function stopTimer() {
    if (timer) clearInterval(timer);
    timer = null;
  }

  async function onTick() {
    if (ticking) return;
    ticking = true;
    try {
      await tickBody();
    } finally {
      ticking = false;
    }
  }

  async function tickBody() {
    if (!CH.state.settings) return;
    tickCount++;
    if (!CH.state.settings.enabled || !CH.siteAllowed()) return;

    // 手动模式：用户在悬浮窗点「开始」之前，不播放、不点选项、不提交
    if (!CH.state.started) return;

    // 1) 视频
    try {
      CH.video.tick();
    } catch (e) {
      CH.log('err', '视频模块异常：' + e.message);
    }

    // 2) 答题（每 2 个 tick 扫一次，降低开销）
    if (tickCount % 2 !== 0) return;
    if (!CH.state.settings.quiz.autoAnswer) return;
    if (CH.quiz.isBusy()) return;
    let inlineNow = false;
    try {
      inlineNow = !!(CH.quiz.isInlineQuiz && CH.quiz.isInlineQuiz());
    } catch (e) {
      inlineNow = false;
    }
    // 视频弹题的 frame 常常没有 video、URL 也不像答题页，单靠 quickQuizHint 会一直漏掉
    if (!inlineNow && !quickQuizHint()) return;

    let qs = [];
    try {
      qs = CH.quiz.scan();
    } catch (e) {
      return;
    }
    if (!qs.length) return;
    const sig = qs
      .map((q) => q.hash)
      .sort()
      .join(',');
    if (sig === lastQuizSig) return;
    if (!looksLikeQuiz(qs)) {
      lastQuizSig = ''; // 不像题，不记忆
      return;
    }
    lastQuizSig = sig;

    if (!CH.canRun()) return;
    CH.log('info', '检测到新题目，开始处理');
    await CH.quiz.solveRound();

    // 视频弹题：作答完必须提交，否则视频一直停在那里（autoLoop 不一定会启动）
    try {
      if (CH.quiz.isInlineQuiz && CH.quiz.isInlineQuiz() && inlineTries < 3) {
        inlineTries++;
        CH.log('info', '这是视频弹题，作答后提交（第 ' + inlineTries + ' 次）');
        // 等价于 CH.quiz.submit(false, true, { inline: true })
        await CH.quiz.submitInline();
        // 答错且页面给了「重新作答」：清掉签名，下一轮重新作答
        if (CH.quiz.consumeSubmitOutcome && CH.quiz.consumeSubmitOutcome() === 'redo') lastQuizSig = '';
        if (CH.quiz.isInlineQuiz()) lastQuizSig = ''; // 没关掉就下轮再试
      }
    } catch (e) {
      CH.log('warn', '弹题提交异常：' + e.message);
    }
  }

  /** 首次激活：创建面板、起定时器、必要时自动开跑 */
  function activate(reason) {
    if (CH.state.active) return;
    CH.state.active = true;
    if (CH.state.isTop) {
      CH.ui.ensure();
      if (reason === 'user') CH.ui.show();
    }
    startTimer();
    CH.log('ok', '已在本页启用（' + reason + '）· v' + (CH.version || '?') + (CH.state.isTop ? ' · 顶层页' : ' · 子框架'));
    // 只挂面板与定时器，不自动执行任何操作；等用户在悬浮窗点「开始」
  }

  /* -------------------------- 消息处理 -------------------------- */

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || !msg.type) return;

    if (msg.type === 'CH_PING') {
      sendResponse({
        ok: true,
        active: CH.state.active,
        top: CH.state.isTop,
        hasVideo: CH.video.hasVideo(),
        url: location.href
      });
      return;
    }

    if (msg.type === 'CH_LOG_BC') {
      if (CH.state.isTop) {
        if (!document.querySelector('[id^="ch-host-"]')) CH.ui.ensure();
        CH.acceptRemoteLog(msg.payload);
      }
      return;
    }

    if (msg.type === 'CH_CMD') {
      // 每个 frame 独立判断：只有收到「开始」之后才允许操作页面

      handleCmd(msg.cmd).then((r) => sendResponse(r || { ok: true }));
      return true; // 异步响应
    }
  });

  async function handleCmd(cmd) {
    switch (cmd) {
      case 'start': {
        CH.state.started = true;
        CH.state.paused = false;
        if (!CH.state.active) activate('user');
        startTimer();
        let qs = [];
        try {
          qs = CH.quiz.scan();
        } catch (e) {
          qs = [];
        }
        if (CH.video.hasVideo()) {
          CH.log('ok', '手动启动：自动播放视频');
          try {
            CH.video.playNow();
          } catch (e) {
            /* ignore */
          }
        }
        if (qs.length && looksLikeQuiz(qs)) {
          CH.log('ok', '手动启动：识别到 ' + qs.length + ' 道题，开始自动作答');
          if (!CH.quiz.isBusy()) CH.quiz.autoLoop({ silentEmpty: true });
        } else if (!CH.video.hasVideo()) {
          CH.log('info', '已启动，等待视频或题目出现');
        }
        return { ok: true, count: qs.length };
      }
      case 'show':
        if (CH.state.isTop) CH.ui.show();
        if (!CH.state.active) activate('user');
        return { ok: true };
      case 'confirm-submit': {
        if (!CH.quiz.clickDialogYes) return { ok: true, silent: true };
        const hit = CH.quiz.clickDialogYes();
        if (hit) CH.log('ok', '已点确认弹窗：' + CH.oneline(hit.textContent || '提交').slice(0, 10));
        return { ok: true, silent: !hit };
      }
      case 'next-section':
        if (CH.video && CH.video.nextSection) CH.video.nextSection({ noFallback: true });
        return { ok: true };
      case 'diag': {
        const host = (function () {
          try {
            return location.host + location.pathname;
          } catch (e) {
            return '?';
          }
        })();
        let vids = 0;
        let ifr = 0;
        let qn = -1;
        try {
          vids = document.querySelectorAll('video').length;
        } catch (e) {
          /* ignore */
        }
        try {
          ifr = document.querySelectorAll('iframe').length;
        } catch (e) {
          /* ignore */
        }
        try {
          qn = CH.quiz.scan().length;
        } catch (e) {
          qn = -1;
        }
        CH.log('info', '——— 诊断：' + host.slice(0, 90));
        CH.log(
          'info',
          '角色：' + (CH.state.isTop ? '顶层' : '子框架') + ' · 已激活 ' + (CH.state.active ? '是' : '否') + ' · 已启动 ' + (CH.state.started ? '是' : '否')
        );
        CH.log('info', 'video ' + vids + ' 个 · iframe ' + ifr + ' 个 · 识别题目 ' + qn + ' 道');
        const marks = [
          '#mainid',
          '#iframe',
          '.ans-job-icon',
          '.ans-insertvideo-online',
          '.vjs-big-play-button',
          '.prev_next',
          '#prevNextFocusNext',
          '.TiMu.newTiMu',
          '.Zy_ulTop',
          '.singleQuesId',
          '.ans-videoquiz-option',
          '.ans-job-finished'
        ];
        const hit = marks.filter((sel) => {
          try {
            return !!document.querySelector(sel);
          } catch (e) {
            return false;
          }
        });
        CH.log('info', 'DOM 命中：' + (hit.length ? hit.join(' ') : '无'));
        return { ok: true };
      }
      case 'scan': {
        const qs = CH.quiz.scan();
        if (!frameInteresting(qs)) return { ok: true, count: 0, silent: true };
        qs.forEach((q, i) => CH.log('info', '#' + (i + 1) + ' [' + q.type + '] ' + q.stem.slice(0, 60)));
        if (!qs.length) {
          CH.log('warn', '没识别到题目，可先点「复制日志」反馈');
          CH.log('warn', '排查：' + CH.quiz.diagnose());
        }
        if (qs.length || /doHomeWork|\/work\/|exam|homework/i.test(location.pathname)) {
          if (CH.quiz.structureSample) {
            CH.quiz.structureSample().forEach((line) => CH.log('info', '  ' + line));
          }
        } else if (CH.quiz.structureSample) {
          // 没识别到时也输出结构样本，方便直接把题目 DOM 发回来适配
          CH.quiz.structureSample().forEach((line) => CH.log('info', '  ' + line));
        }
        if (CH.state.isTop) CH.ui.show();
        return { ok: true, count: qs.length };
      }
      case 'solve':
        CH.state.started = true;
        CH.resume();
        if (CH.state.isTop) CH.ui.show();
        if (!CH.quiz.isBusy()) CH.quiz.autoLoop({ silentEmpty: true });
        return { ok: true };
      case 'round':
        CH.state.started = true;
        CH.resume();
        await CH.quiz.solveRound({ force: true });
        return { ok: true };
      case 'submit':
        CH.state.started = true;
        CH.resume();
        await CH.quiz.submit(true);
        return { ok: true };
      case 'stop':
        CH.state.started = false;
        CH.pause('手动停止');
        return { ok: true };
      case 'resume':
        CH.state.started = true;
        CH.resume();
        if (!CH.state.active) activate('user');
        return { ok: true };
      case 'v-play': {
        if (!CH.video.hasVideo()) return { ok: true, silent: true };
        CH.state.started = true;
        CH.video.playNow();
        return { ok: true };
      }
      case 'v-end': {
        // 顶层页通常没有 video（超星视频在内嵌 iframe），没视频的 frame 静默跳过
        if (!CH.video.hasVideo()) return { ok: true, silent: true };
        CH.state.started = true;
        CH.video.forceEnd();
        return { ok: true };
      }
      case 'sync-settings': {
        // 顶层面板保存设置后，iframe 子框架需要重新从 storage 读取
        if (CH.state.isTop) return { ok: true, skipped: true };
        await CH.loadSettings();
        CH.state.enabled = !!CH.state.settings.enabled;
        if (CH.state.enabled && CH.state.started && CH.siteAllowed() && !CH.state.active) {
          if (CH.video.hasVideo() || strongQuizDom() || CH.state.settings.siteMode === 'always') {
            activate('设置同步');
          }
        }
        CH.log('info', '已同步面板设置');
        return { ok: true };
      }
      case 'reload-settings':
        await CH.loadSettings();
        CH.state.enabled = !!CH.state.settings.enabled;
        if (CH.state.isTop) CH.ui.syncSettings();
        if (CH.state.enabled && CH.siteAllowed()) {
          if (!CH.state.active) {
            if (CH.state.started && (CH.video.hasVideo() || strongQuizDom() || CH.state.settings.siteMode === 'always')) {
              activate('设置变更');
            }
          } else {
            startTimer();
          }
        } else {
          CH.state.active = false;
          stopTimer();
        }
        CH.log('info', '设置已重新载入');
        return { ok: true };
      case 'activate':
        CH.state.started = true;
        activate('user');
        return { ok: true };
      default:
        return { ok: false, error: 'unknown cmd' };
    }
  }

  /* -------------------------- 启动 -------------------------- */
  async function boot() {
    if (booted) return;
    booted = true;

    await CH.loadSettings();
    const s = CH.state.settings;
    CH.state.enabled = !!s.enabled;

    if (!CH.siteAllowed()) return;

    const hasVideo = CH.video.hasVideo();
    const hasQuiz = quickQuizHint();

    // 顶层页：课程页通常有 iframe（播放器/题目在子框架），据此挂面板；
    // 其它页面不自动出现悬浮窗，用户可点工具栏图标或右键菜单打开。
    if (s.siteMode === 'always') {
      activate('siteMode=always');
    } else if (hasVideo || looksLikeCoursePage()) {
      setTimeout(() => {
        if (CH.video.hasVideo() || looksLikeCoursePage()) activate('自动检测');
      }, 800);
    }

    // 监听 DOM 变化：单页应用切题/切课时能及时反应
    let moTimer = null;
    const mo = new MutationObserver(() => {
      if (moTimer) return;
      moTimer = setTimeout(() => {
        moTimer = null;
        if (CH.state.active || !CH.canRun()) return;
        if (CH.video.hasVideo() || looksLikeCoursePage()) activate('DOM 变化');
      }, 1200);
    });
    try {
      mo.observe(document.documentElement, { childList: true, subtree: true });
    } catch (e) {
      /* ignore */
    }
  }

  /* -------------------------- 快捷键 -------------------------- */
  window.addEventListener(
    'keydown',
    (e) => {
      if (!e.altKey) return;
      const k = (e.key || '').toLowerCase();
      if (k === 's') {
        CH.pause('快捷键');
        e.preventDefault();
      } else if (k === 'a') {
        CH.state.started = true;
        CH.resume();
        if (!CH.state.active) activate('user');
        CH.quiz.autoLoop();
        e.preventDefault();
      } else if (k === 'q') {
        if (CH.state.isTop) CH.ui.show();
        e.preventDefault();
      }
    },
    true
  );

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
