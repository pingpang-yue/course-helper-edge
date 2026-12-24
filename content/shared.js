/* ============================================================
 * 课程助手 - 公共基础设施（每个 frame 各加载一份）
 * 该文件必须在 content_scripts 的最前面
 * ============================================================ */
(function () {
  'use strict';

  // 防止扩展重载后重复注入
  if (window.__COURSE_HELPER__) return;
  const CH = (window.__COURSE_HELPER__ = { version: '1.5.1' });

  /** 全部可配置项的默认值。settings 里的任何字段缺失都会回落到这里 */
  CH.DEFAULTS = {
    enabled: true,
    provider: 'doubao', // doubao | deepseek | qwen | kimi | zhipu | siliconflow | hunyuan | openai | custom
    siteMode: 'adaptive', // adaptive: 检测到视频/题目才工作 | always: 每个页面都工作
    blockedSites: [], // 黑名单（host 片段），命中就完全不动作
    apiKey: '',
    apiBase: 'https://ark.cn-beijing.volces.com/api/v3',
    apiModel: 'doubao-seed-2-2-turbo-261215', // 与所选服务商匹配，设置页切换服务商会自动改写
    temperature: 0.2,
    maxTokens: 800,
    timeout: 45000,
    jsonMode: 'auto', // auto: 先试 JSON 模式，不支持自动降级 | off: 从不使用 response_format
    thinkingMode: 'auto', // 豆包思考参数：auto 由模型自己决定 | on 强制开 | off 不发
    visionEnabled: false, // 视觉兜底：文本置信度低于阈值时截图让视觉模型重看
    visionProvider: 'deepseek', // deepseek | qwen | doubao | openai | custom
    visionBase: 'https://api.deepseek.com/v1',
    visionModel: 'deepseek-flash',
    visionApiKey: '',
    courseHint: '', // 专业背景补充，会拼进提示词

    video: {
      autoplay: true,
      mute: true,
      rate: 1.5,
      keepAlive: true,
      dismissDialog: true,
      autoNext: true,
      seekToEnd: false,
      stallTimeout: 20 // 秒；播放进度卡住多久算卡死
    },

    quiz: {
      autoAnswer: true,
      autoNext: true,
      autoSubmit: false, // 默认不自动交卷：需要时在面板/设置里打开
      submitCountdown: 10,
      thinkDelay: 800, // 每次请求 AI 的最小间隔（毫秒）
      minConfidence: 0.3, // 低于该置信度只记录不填（0 = 一律填）
      maxPerRound: 60, // 单轮最多处理题目数，防死循环
      clickDelay: 250, // 多选题逐项点击的间隔
      retryMultiOnce: true, // 多选只返回 1 个答案时，追问一次要全部正确项
      autoSubmitInline: true // 视频弹题只有「提交」没有「下一题」时，答完自动提交以继续播放
    }
  };

  CH.state = {
    settings: null,
    enabled: false,
    active: false, // 本 frame 是否已激活
    started: false, // 用户是否在悬浮窗点了「开始」；没点之前不做任何页面操作
    paused: false, // 用户手动停止
    isTop: window.top === window,
    logs: [],
    stats: { answered: 0, videos: 0, submitted: 0 }
  };

  /* ---------------------------- 工具函数 ---------------------------- */

  CH.sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /** FNV-1a 32 位哈希，用于题目去重 / 答案缓存 key */
  CH.hash = function (str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return h.toString(16).padStart(8, '0');
  };

  /** 文本归一化：去掉零宽字符、压缩空白 */
  CH.norm = function (s) {
    return String(s || '')
      .replace(/[\u200b-\u200f\u2028\u2029\ufeff]/g, '')
      .replace(/\u00a0/g, ' ')
      .replace(/[ \t]+/g, ' ')
      .replace(/\s*\n\s*/g, '\n')
      .trim();
  };

  /** 单行化（题目主干只用一行） */
  CH.oneline = function (s) {
    return CH.norm(s).replace(/\s*\n\s*/g, ' ');
  };

  CH.deepMerge = function (base, patch) {
    const out = Array.isArray(base) ? base.slice() : Object.assign({}, base);
    if (!patch || typeof patch !== 'object') return out;
    for (const k of Object.keys(patch)) {
      const v = patch[k];
      if (v && typeof v === 'object' && !Array.isArray(v) && base && typeof base[k] === 'object') {
        out[k] = CH.deepMerge(base[k], v);
      } else if (v !== undefined) {
        out[k] = v;
      }
    }
    return out;
  };

  /** 读取设置（默认值兜底） */
  CH.loadSettings = function () {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get(['ch_settings'], (res) => {
          const merged = CH.deepMerge(CH.DEFAULTS, res && res.ch_settings);
          CH.state.settings = merged;
          resolve(merged);
        });
      } catch (e) {
        CH.state.settings = CH.deepMerge(CH.DEFAULTS, {});
        resolve(CH.state.settings);
      }
    });
  };

  /** 当前站点是否允许工作 */
  CH.siteAllowed = function (settings) {
    const s = settings || CH.state.settings || CH.DEFAULTS;
    if (!s.enabled) return false;
    const host = location.hostname || '';
    const blocked = (s.blockedSites || []).some((d) => d && host.includes(String(d).trim()));
    if (blocked) return false;
    return true;
  };

  /* ---------------------------- 日志 ---------------------------- */

  /**
   * 写日志。子 frame 的日志通过 background 转发到顶层 frame 的面板里
   * @param {'info'|'ok'|'warn'|'err'} level
   */
  function frameTag() {
    try {
      const p = (location.pathname || '').split('/').filter(Boolean).slice(-2).join('/');
      return (location.host || 'frame') + (p ? '/' + p : '');
    } catch (e) {
      return 'frame';
    }
  }

  CH.log = function (level, text) {
    const item = { level, text: String(text), ts: Date.now() };
    if (!CH.state.isTop) item.frame = frameTag();
    CH.state.logs.push(item);
    if (CH.state.logs.length > 300) CH.state.logs.shift();
    if (CH.ui && CH.ui.renderLog) CH.ui.renderLog();
    if (!CH.state.isTop) {
      try {
        chrome.runtime.sendMessage({ type: 'CH_LOG_FROM_FRAME', payload: item }, () => void chrome.runtime.lastError);
      } catch (e) {
        /* 扩展上下文失效时忽略 */
      }
    }
  };

  /** 把面板指令广播到本标签页所有 frame（真正的测验可能在 iframe 里） */
  CH.frameCmd = function (cmd, payload) {
    try {
      chrome.runtime.sendMessage(
        { type: 'CH_BCAST_CMD', cmd, payload: payload || null },
        () => void chrome.runtime.lastError
      );
    } catch (e) {
      /* 扩展上下文失效时忽略 */
    }
  };

  /** 顶层 frame 接收子 frame 转发来的日志 */
  CH.acceptRemoteLog = function (item) {
    if (!item) return;
    item.remote = true;
    if (item.frame && !item._tagged) {
      item.text = '[' + item.frame + '] ' + item.text;
      item._tagged = true;
    }
    CH.state.logs.push(item);
    if (CH.state.logs.length > 300) CH.state.logs.shift();
    if (CH.ui && CH.ui.renderLog) CH.ui.renderLog();
  };

  /* ---------------------------- 运行期控制 ---------------------------- */

  CH.pause = function (reason) {
    CH.state.paused = true;
    CH.log('warn', '已停止自动化' + (reason ? '：' + reason : ''));
    if (CH.ui) CH.ui.syncStatus();
  };

  CH.resume = function () {
    const wasPaused = CH.state.paused;
    CH.state.paused = false;
    if (wasPaused) CH.log('info', '已恢复自动化');
    if (CH.ui) CH.ui.syncStatus();
  };

  CH.canRun = function () {
    return CH.state.enabled && !CH.state.paused;
  };
})();
