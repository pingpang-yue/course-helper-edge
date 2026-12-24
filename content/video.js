/* ============================================================
 * 课程助手 - 视频模块
 * 负责：自动播放 / 静音 / 倍速 / 卡死重试 / 弹窗关闭 / 自动下一节
 * ============================================================ */
(function () {
  'use strict';
  const CH = window.__COURSE_HELPER__;
  const D = CH.dom;
  const V = (CH.video = {});

  const track = new WeakMap(); // video -> {lastTime, lastAt, warned, ended}

  /** 页面上所有有意义的 video 元素（主视频优先） */
  V.list = function () {
    const raw = Array.from(document.querySelectorAll('video'));
    if (!raw.length) return [];
    // 可见的优先；被弹题遮罩 / 播放器容器临时隐藏时也不要放弃，退一步用"有媒体数据"的那些
    const vis = raw.filter(D.visible);
    const hard = raw.filter((v) => v.duration > 0 || v.readyState >= 1);
    const all = vis.length ? vis : hard;
    if (!vis.length && hard.length && !V._warnedHidden) {
      V._warnedHidden = true;
      CH.log('info', '视频被页面隐藏显示，仍按隐藏元素接管播放');
    }
    all.sort((a, b) => {
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      return rb.width * rb.height - ra.width * ra.height;
    });
    return all;
  };

  V.hasVideo = function () {
    return document.querySelector('video') !== null;
  };

  /** 判断元素是否在弹层里（避免误点页面上的"确定"） */
  function inOverlay(el) {
    return !!D.climb(
      el,
      (n) => {
        const cls = (typeof n.className === 'string' ? n.className : '') + ' ' + (n.id || '');
        if (/dialog|modal|popup|pop-|mask|layer|alert|tips|toast/i.test(cls)) return true;
        const pos = getComputedStyle(n).position;
        if ((pos === 'fixed' || pos === 'absolute') && n !== document.body) return true;
        return false;
      },
      6
    );
  }

  /** 关闭"继续观看/长时间未操作"之类的遮挡弹窗 */
  function dismissDialogs() {
    const texts = ['继续观看', '继续播放', '继续学习', '我知道了', '知道了', '知道了，继续', '关闭', '不再提示'];
    const hits = D.byText(texts, { maxLen: 12 });
    for (const el of hits) {
      if (!inOverlay(el)) continue;
      if (D.click(el)) {
        CH.log('info', '已关闭遮挡弹窗：' + CH.oneline(el.textContent).slice(0, 12));
        return true;
      }
    }
    return false;
  }

  /** 视频播完后自动进入下一节；本框架找不到时交给同标签页其它框架找 */
  function nextSection(opts) {
    const o = opts || {};
    const why = o.why || '本节已播完';
    // 本章还有未完成任务：弹层里同时有「继续学习」和「下一章」，学习通会拦着不让跳
    const blocked = (function () {
      const conts = D.byText(['继续学习', '继续观看', '继续播放'], { maxLen: 10 });
      const nxts = D.byText(['下一章', '下一节', '下一课', '下一讲'], { maxLen: 10 });
      for (const c of conts) {
        if (!inOverlay(c)) continue;
        const layer = D.climb(c, (n) => nxts.some((x) => n.contains(x)), 6);
        if (layer) return c;
      }
      return null;
    })();
    if (blocked) {
      CH.log('warn', '本章还有未完成任务，先点「' + CH.oneline(blocked.textContent).slice(0, 10) + '」，不跳过');
      D.click(blocked);
      return false;
    }
    const texts = ['下一节', '下一章', '下一集', '下一课', '下一个', '继续学习', '下一节课程', '下一讲'];
    const el = D.clickByText(texts, { maxLen: 10 });
    if (el) {
      CH.log('ok', why + '，点击「' + CH.oneline(el.textContent).slice(0, 10) + '」');
      return true;
    }
    let isTop = true;
    try {
      isTop = window.top === window;
    } catch (e) {
      isTop = false; // 跨域说明自己是 iframe
    }
    if (!o.noFallback && !isTop && CH.frameCmd) {
      CH.log('info', '本框架没有「下一节」按钮，交给页面其它框架找');
      CH.frameCmd('next-section');
      return false;
    }
    CH.log('warn', why + '，但没找到「下一节」按钮，请手动切换');
    return false;
  }
  V.nextSection = nextSection;

  /** 单次同步：对每个 video 施加配置 */
  V.tick = function () {
    const cfg = CH.state.settings.video;
    const list = V.list();
    if (!list.length) return;

    for (const v of list) {
      let st = track.get(v);
      if (!st) {
        st = { lastTime: v.currentTime, lastAt: Date.now(), warned: false, ended: false };
        track.set(v, st);
        CH.state.stats.videos = list.length;
      }

      // 1) 静音 + 倍速（关掉静音开关时恢复声音）
      if (cfg.mute && !v.muted) {
        v.muted = true;
        v.setAttribute('muted', '');
        v.volume = 0;
      } else if (!cfg.mute && v.muted) {
        v.muted = false;
        v.removeAttribute('muted');
        v.volume = 1;
      }
      if (cfg.rate && Math.abs((v.playbackRate || 1) - cfg.rate) > 0.01) {
        try {
          v.playbackRate = cfg.rate;
        } catch (e) {
          /* ignore */
        }
      }

      // 2) 自动播放
      if (cfg.autoplay && v.paused && !v.ended) {
        const p = v.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            if (!st.warned) {
              st.warned = true;
              CH.log('warn', '浏览器拦截了自动播放，请在页面任意位置点一下鼠标');
            }
          });
        }
      }

      // 3) 卡死检测
      if (cfg.keepAlive && !v.paused && !v.ended && v.readyState >= 2) {
        if (Math.abs(v.currentTime - st.lastTime) > 0.05) {
          st.lastTime = v.currentTime;
          st.lastAt = Date.now();
        } else if (Date.now() - st.lastAt > cfg.stallTimeout * 1000) {
          st.lastAt = Date.now();
          CH.log('warn', '播放进度停滞，尝试重启播放');
          try {
            v.currentTime = Math.min(v.currentTime + 0.4, (v.duration || 0) - 0.5);
          } catch (e) {
            /* ignore */
          }
          const p = v.play();
          if (p && p.catch) p.catch(() => {});
        }
      }

      // 4) 播放结束
      if (v.ended) {
        if (!st.ended && cfg.autoNext) {
          st.ended = true;
          setTimeout(() => {
            if (CH.canRun()) nextSection();
          }, 1500);
        }
        continue;
      }
      st.ended = false;

      // 5) 可选：直接跳到结尾（部分平台按"播放时长"记进度，慎用）
      if (cfg.seekToEnd && v.duration > 10 && v.currentTime < v.duration - 3) {
        try {
          v.currentTime = Math.max(v.currentTime, v.duration - 2);
        } catch (e) {
          /* ignore */
        }
      }
    }

    // 6) 弹窗关闭（限流：每 3 秒最多查一次）
    if (cfg.dismissDialog) {
      const now = Date.now();
      if (!V._lastDialogAt || now - V._lastDialogAt > 3000) {
        V._lastDialogAt = now;
        dismissDialogs();
      }
    }
  };

  /** 面板「开始播放」：主动触发播放（应对自动播放拦截 / 平台暂停） */
  V.playNow = function () {
    const list = V.list();
    if (!list.length) {
      // 超星系播放器（video.js）常把 <video> 藏在播放器内部，外层只暴露大播放按钮
      const bigBtn = (function () {
        try {
          return document.querySelector('.vjs-big-play-button, .prism-big-play-btn, .vjs-play-control');
        } catch (e) {
          return null;
        }
      })();
      if (bigBtn) {
        try {
          bigBtn.click();
          CH.log('ok', '已点击播放器的大播放按钮');
          return true;
        } catch (e) {
          /* ignore */
        }
      }
      CH.log('warn', '当前页面没有找到视频');
      return false;
    }
    const cfg = (CH.state.settings && CH.state.settings.video) || {};
    let started = 0;
    for (const v of list) {
      try {
        if (cfg.mute) {
          v.muted = true;
          v.setAttribute('muted', '');
        }
        if (cfg.rate) {
          try {
            v.playbackRate = cfg.rate;
          } catch (e) {
            /* 平台不许改速度就跳过 */
          }
        }
        const p = v.play();
        if (p && typeof p.then === 'function') {
          p.catch((err) => {
            CH.log(
              'warn',
              '浏览器拦住了自动播放：先在页面空白处点一下鼠标，再点「开始播放」（' +
                ((err && err.name) || 'NotAllowedError') +
                '）'
            );
          });
        }
        started++;
      } catch (e) {
        CH.log('warn', '播放失败：' + ((e && e.message) || e));
      }
    }
    if (started) CH.log('ok', '已请求开始播放（' + started + ' 个视频）');
    return started > 0;
  };

  /** 立刻把当前视频推到头（面板按钮用） */
  V.forceEnd = function () {
    const list = V.list();
    if (!list.length) {
      CH.log('warn', '当前页面没有找到视频');
      return;
    }
    for (const v of list) {
      if (!v.duration) continue;
      try {
        v.currentTime = Math.max(0, v.duration - 1);
      } catch (e) {
        /* ignore */
      }
    }
    CH.log('ok', '已把视频进度推到结尾');
  };
})();
