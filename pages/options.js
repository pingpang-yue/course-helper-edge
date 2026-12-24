/* 设置页逻辑 */
(function () {
  'use strict';

  const PROVIDERS = {
    doubao: {
      label: '豆包（火山方舟）',
      base: 'https://ark.cn-beijing.volces.com/api/v3',
      model: 'doubao-seed-2-2-turbo-261215',
      keyName: 'ARK_API_KEY',
      keyUrl: 'https://console.volcengine.com/ark/region:ark+cn-beijing/apiKey',
      note: '豆包 = 火山引擎方舟平台，模型需先在「开通管理」里开通。'
    },
    deepseek: {
      label: 'DeepSeek（深度求索）',
      base: 'https://api.deepseek.com/v1',
      model: 'deepseek-chat',
      keyName: 'DEEPSEEK_API_KEY',
      keyUrl: 'https://platform.deepseek.com/api_keys',
      note: 'deepseek-chat 快且便宜，适合答题；deepseek-reasoner 更准但慢。'
    },
    qwen: {
      label: '通义千问（阿里云百炼）',
      base: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      model: 'qwen-plus',
      keyName: 'DASHSCOPE_API_KEY',
      keyUrl: 'https://bailian.console.aliyun.com/',
      note: '百炼控制台创建 DashScope API Key。'
    },
    kimi: {
      label: 'Kimi（月之暗面）',
      base: 'https://api.moonshot.cn/v1',
      model: 'kimi-k3.1-pro',
      keyName: 'MOONSHOT_API_KEY',
      keyUrl: 'https://platform.moonshot.cn/console/api-keys',
      note: 'kimi-k3.1-pro 为当前旗舰；kimi-k3.1-pro-highspeed 输出更快，kimi-k2.6 更便宜。'
    },
    zhipu: {
      label: '智谱 GLM',
      base: 'https://open.bigmodel.cn/api/paas/v4',
      model: 'glm-5.3-flash',
      keyName: 'ZHIPU_API_KEY',
      keyUrl: 'https://open.bigmodel.cn/usercenter/apikeys',
      note: 'glm-5.3-flash 便宜且快；glm-5.4 / glm-5.3 为旗舰，更准但更贵。'
    },
    siliconflow: {
      label: '硅基流动 SiliconFlow',
      base: 'https://api.siliconflow.cn/v1',
      model: 'deepseek-ai/DeepSeek-V4-Flash',
      keyName: 'SILICONFLOW_API_KEY',
      keyUrl: 'https://cloud.siliconflow.cn/account/ak',
      note: '模型 ID 以官网「模型广场」为准。'
    },
    hunyuan: {
      label: '腾讯混元',
      base: 'https://api.hunyuan.cloud.tencent.com/v1',
      model: 'hy4',
      keyName: 'HUNYUAN_API_KEY',
      keyUrl: 'https://console.cloud.tencent.com/hunyuan/api-key',
      note: '混元提供 OpenAI 兼容接口；模型 ID 以控制台为准（如 hy4、hy4-preview）。'
    },
    openai: {
      label: 'OpenAI',
      base: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
      keyName: 'OPENAI_API_KEY',
      keyUrl: 'https://platform.openai.com/api-keys',
      note: '需要可访问 api.openai.com 的网络环境。'
    },
    custom: {
      label: '自定义（OpenAI 兼容）',
      base: '',
      model: '',
      keyName: '',
      keyUrl: '',
      note: '任何兼容 /chat/completions 的服务都能接。'
    }
  };

  const MODELS = {
    doubao: [
      'doubao-seed-2-2-turbo-261215',
      'doubao-seed-1-6-250615',
      'doubao-seed-1-6-flash-250615',
      'doubao-1-5-pro-32k-250115',
      'doubao-1-5-lite-32k-250115'
    ],
    deepseek: ['deepseek-chat', 'deepseek-reasoner'],
    qwen: ['qwen-plus', 'qwen-turbo', 'qwen-max', 'qwen3.8-flash', 'qwen-flash'],
    kimi: ['kimi-k3.1-pro', 'kimi-k3.1-pro-highspeed', 'kimi-k3', 'kimi-k2.6'],
    zhipu: ['glm-5.3-flash', 'glm-5.4', 'glm-5.3', 'glm-4-flash'],
    siliconflow: ['deepseek-ai/DeepSeek-V4-Flash', 'deepseek-ai/DeepSeek-V4-Pro', 'Pro/zai-org/GLM-5.1'],
    hunyuan: ['hy4', 'hy4-preview', 'hunyuan-turbos-latest'],
    openai: ['gpt-4o-mini', 'gpt-4o', 'gpt-5-mini', 'gpt-5.4'],
    custom: []
  };

  /* 视觉兜底预设：纯文本模型置信度过低时截图让视觉模型重看 */
  const VISION_PROVIDERS = {
    deepseek: {
      label: 'DeepSeek（深度求索）',
      base: 'https://api.deepseek.com/v1',
      model: 'deepseek-flash',
      keyName: 'DEEPSEEK_API_KEY',
      keyUrl: 'https://platform.deepseek.com/api_keys',
      note: '和文本 deepseek-chat 用同一个 DeepSeek Key 即可。'
    },
    qwen: {
      label: '通义千问 VL（阿里云百炼）',
      base: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      model: 'qwen-vl-max',
      keyName: 'DASHSCOPE_API_KEY',
      keyUrl: 'https://bailian.console.aliyun.com/',
      note: '用和文本千问同一个 DashScope Key 即可。'
    },
    doubao: {
      label: '豆包视觉（火山方舟）',
      base: 'https://ark.cn-beijing.volces.com/api/v3',
      model: 'doubao-1-5-vision-pro-32k-250115',
      keyName: 'ARK_API_KEY',
      keyUrl: 'https://console.volcengine.com/ark/region:ark+cn-beijing/apiKey',
      note: '用方舟 Key，模型需先在「开通管理」里开通视觉模型。'
    },
    openai: {
      label: 'OpenAI',
      base: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
      keyName: 'OPENAI_API_KEY',
      keyUrl: 'https://platform.openai.com/api-keys',
      note: '需要可访问 api.openai.com 的网络环境。'
    },
    custom: {
      label: '自定义（OpenAI 兼容）',
      base: '',
      model: '',
      keyName: '',
      keyUrl: '',
      note: '任何支持 image_url 的 OpenAI 兼容视觉模型都行。'
    }
  };

  const VISION_MODELS = {
    deepseek: ['deepseek-flash'],
    qwen: ['qwen-vl-max', 'qwen-vl-plus'],
    doubao: ['doubao-1-5-vision-pro-32k-250115', 'doubao-1-5-vision-lite-250315'],
    openai: ['gpt-4o-mini', 'gpt-4o', 'gpt-5.4'],
    custom: []
  };

  const DEFAULTS = {
    enabled: true,
    provider: 'doubao',
    apiBase: PROVIDERS.doubao.base,
    apiModel: PROVIDERS.doubao.model,
    apiKey: '',
    temperature: 0.2,
    maxTokens: 800,
    timeout: 45000,
    jsonMode: 'auto',
    thinkingMode: 'auto',
    visionEnabled: false,
    visionProvider: 'deepseek',
    visionBase: VISION_PROVIDERS.deepseek.base,
    visionModel: VISION_PROVIDERS.deepseek.model,
    visionApiKey: '',
    siteMode: 'adaptive',
    blockedSites: [],
    courseHint: '',
    video: {
      autoplay: true,
      mute: true,
      rate: 1.5,
      keepAlive: true,
      dismissDialog: true,
      autoNext: true,
      seekToEnd: false,
      stallTimeout: 20
    },
    quiz: {
      autoAnswer: true,
      autoNext: true,
      autoSubmit: false,
      minConfidence: 0.3,
      thinkDelay: 800,
      clickDelay: 250,
      submitCountdown: 10,
      maxPerRound: 60,
      retryMultiOnce: true,
      autoSubmitInline: true
    }
  };

  const $ = (id) => document.getElementById(id);
  const get = (o, p) => p.split('.').reduce((x, k) => (x == null ? x : x[k]), o);
  const set = (o, p, v) => {
    const ks = p.split('.');
    let c = o;
    for (let i = 0; i < ks.length - 1; i++) c = c[ks[i]] = c[ks[i]] || {};
    c[ks[ks.length - 1]] = v;
  };

  function deepMerge(base, over) {
    const out = JSON.parse(JSON.stringify(base));
    if (!over || typeof over !== 'object') return out;
    for (const k of Object.keys(over)) {
      const v = over[k];
      if (v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object') {
        Object.assign(out[k], v);
      } else if (v !== undefined) {
        out[k] = v;
      }
    }
    return out;
  }

  let settings = JSON.parse(JSON.stringify(DEFAULTS));

  /* ------------------------ 表单 ↔ 设置 ------------------------ */

  const MAP = [
    ['thinkingMode', 'thinkingMode', 'text'],
    ['provider', 'provider', 'text'],
    ['apiKey', 'apiKey', 'text'],
    ['apiBase', 'apiBase', 'text'],
    ['apiModel', 'apiModel', 'text'],
    ['temperature', 'temperature', 'number'],
    ['timeout', 'timeout', 'number'],
    ['jsonMode', 'jsonMode', 'text'],
    ['visionEnabled', 'visionEnabled', 'check'],
    ['visionProvider', 'visionProvider', 'text'],
    ['visionBase', 'visionBase', 'text'],
    ['visionModel', 'visionModel', 'text'],
    ['visionApiKey', 'visionApiKey', 'text'],
    ['courseHint', 'courseHint', 'text'],
    ['siteMode', 'siteMode', 'text'],
    ['v_autoplay', 'video.autoplay', 'check'],
    ['v_mute', 'video.mute', 'check'],
    ['v_rate', 'video.rate', 'number'],
    ['v_dismissDialog', 'video.dismissDialog', 'check'],
    ['v_autoNext', 'video.autoNext', 'check'],
    ['q_autoAnswer', 'quiz.autoAnswer', 'check'],
    ['q_autoNext', 'quiz.autoNext', 'check'],
    ['q_autoSubmit', 'quiz.autoSubmit', 'check'],
    ['q_minConfidence', 'quiz.minConfidence', 'number'],
    ['q_submitCountdown', 'quiz.submitCountdown', 'number'],
    ['q_thinkDelay', 'quiz.thinkDelay', 'number'],
    ['q_clickDelay', 'quiz.clickDelay', 'number'],
    ['q_retryMulti', 'quiz.retryMultiOnce', 'check']
  ];

  function normalizeSettings(s) {
    delete s.autoMode;
    if (!PROVIDERS[s.provider]) s.provider = 'doubao';
    const info = PROVIDERS[s.provider];
    const base = String(s.apiBase == null ? '' : s.apiBase).trim();
    const model = String(s.apiModel == null ? '' : s.apiModel).trim();
    if (!base || base.toLowerCase() === 'auto') s.apiBase = info.base;
    if (!model || model.toLowerCase() === 'auto') s.apiModel = info.model;
    // 视觉
    if (!VISION_PROVIDERS[s.visionProvider]) s.visionProvider = 'deepseek';
    const vInfo = VISION_PROVIDERS[s.visionProvider];
    const vBase = String(s.visionBase == null ? '' : s.visionBase).trim();
    const vModel = String(s.visionModel == null ? '' : s.visionModel).trim();
    if (!vBase || vBase.toLowerCase() === 'auto') s.visionBase = vInfo.base;
    if (!vModel || vModel.toLowerCase() === 'auto') s.visionModel = vInfo.model;
    s.visionEnabled = !!s.visionEnabled;
    s.visionApiKey = String(s.visionApiKey == null ? '' : s.visionApiKey).trim();
    return s;
  }

  function fillForm() {
    normalizeSettings(settings);
    for (const [id, path, kind] of MAP) {
      const el = $(id);
      if (!el) continue;
      const v = get(settings, path);
      if (kind === 'check') el.checked = !!v;
      else el.value = v == null ? '' : String(v);
    }
    $('blockedSites').value = (settings.blockedSites || []).join('\n');
    paintProvider(settings.provider || 'doubao');
    paintVision(settings.visionProvider || 'deepseek');
  }

  function readForm() {
    for (const [id, path, kind] of MAP) {
      const el = $(id);
      if (!el) continue;
      if (kind === 'check') set(settings, path, el.checked);
      else if (kind === 'number') {
        const n = el.value.trim() === '' ? 0 : Number(el.value);
        set(settings, path, Number.isFinite(n) ? n : 0);
      } else set(settings, path, el.value.trim());
    }
    settings.blockedSites = $('blockedSites')
      .value.split('\n')
      .map((s) => s.trim().replace(/^https?:\/\//, '').replace(/\/.*$/, ''))
      .filter(Boolean);
    normalizeSettings(settings);
  }

  function paintVision(p) {
    const info = VISION_PROVIDERS[p] || VISION_PROVIDERS.deepseek;
    if ($('visionBase')) $('visionBase').placeholder = info.base || 'https://xxx/v1';
    if ($('visionModel')) $('visionModel').placeholder = info.model || '视觉模型 ID';
    if ($('visionApiKey')) {
      $('visionApiKey').placeholder = info.label ? '粘贴 ' + info.label + ' 的 Key' : '粘贴视觉模型 Key';
    }
  }

  function paintProvider(p) {
    const info = PROVIDERS[p] || PROVIDERS.doubao;
    $('apiBase').placeholder = info.base || 'https://xxx/v1';
    $('apiModel').placeholder = info.model || '服务商文档里的模型名';
    $('apiKey').placeholder = info.label ? '粘贴 ' + info.label + ' 的 Key' : '粘贴 API Key';
  }

  function showMsg(el, text, cls) {
    el.textContent = text;
    el.className = 'msg ' + (cls || '');
  }

  /* ------------------------ 存储 ------------------------ */

  function load() {
    return new Promise((resolve) => {
      chrome.storage.local.get(['ch_settings'], (o) => {
        settings = deepMerge(DEFAULTS, (o && o.ch_settings) || {});
        fillForm();
        resolve(settings);
      });
    });
  }

  function save() {
    return new Promise((resolve) => chrome.storage.local.set({ ch_settings: settings }, resolve));
  }

  /** 通知所有标签页重载设置 */
  function broadcast() {
    chrome.tabs.query({}, (tabs) => {
      (tabs || []).forEach((t) => {
        chrome.tabs.sendMessage(t.id, { type: 'CH_CMD', cmd: 'reload-settings' }, { frameId: 0 }, () => {
          void chrome.runtime.lastError;
        });
      });
    });
  }

  /* ------------------------ 事件 ------------------------ */

  function bind() {
    // 顶部：个人主页 / 打开页面面板
    if ($('btnAccount')) {
      $('btnAccount').addEventListener('click', () => {
        chrome.tabs.create({ url: chrome.runtime.getURL('pages/account.html') });
      });
    }

    if ($('btnOpenPanel')) {
      $('btnOpenPanel').addEventListener('click', () => {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
          const t = tabs && tabs[0];
          if (!t) {
            showMsg($('saveMsg'), '没有找到当前标签页', 'err');
            return;
          }
          chrome.tabs.sendMessage(t.id, { type: 'CH_CMD', cmd: 'show' }, { frameId: 0 }, () => {
            if (chrome.runtime.lastError) showMsg($('saveMsg'), '这个页面还没注入脚本，刷新一下再点', 'err');
          });
        });
      });
    }

    $('provider').addEventListener('change', () => {
      const p = $('provider').value;
      const info = PROVIDERS[p] || PROVIDERS.doubao;
      $('apiBase').value = info.base;
      $('apiModel').value = info.model;
      paintProvider(p);
    });

    $('btnModelList').addEventListener('click', () => {
      const p = $('provider').value;
      const list = MODELS[p] || [];
      if (!list.length) {
        showMsg($('testMsg'), '自定义服务商没有预置型号，直接填服务商文档里的模型名。', 'wait');
        return;
      }
      const cur = $('apiModel').value.trim();
      const idx = list.indexOf(cur);
      const next = list[(idx + 1) % list.length];
      $('apiModel').value = next;
      showMsg($('testMsg'), '已切换型号：' + next, 'ok');
    });

    $('toggleKey').addEventListener('click', () => {
      const el = $('apiKey');
      const show = el.type === 'password';
      el.type = show ? 'text' : 'password';
      $('toggleKey').textContent = show ? '隐藏' : '显示';
    });

    $('visionProvider').addEventListener('change', () => {
      const p = $('visionProvider').value;
      const info = VISION_PROVIDERS[p] || VISION_PROVIDERS.deepseek;
      $('visionBase').value = info.base;
      $('visionModel').value = info.model;
      paintVision(p);
    });

    $('toggleVisionKey').addEventListener('click', () => {
      const el = $('visionApiKey');
      const show = el.type === 'password';
      el.type = show ? 'text' : 'password';
      $('toggleVisionKey').textContent = show ? '隐藏' : '显示';
    });

    if ($('btnVisionModelList')) {
      $('btnVisionModelList').addEventListener('click', () => {
        const p = $('visionProvider').value;
        const list = VISION_MODELS[p] || [];
        if (!list.length) {
          showMsg($('testMsg'), '自定义视觉服务商没有预置型号，直接填模型名。', 'wait');
          return;
        }
        const cur = $('visionModel').value.trim();
        const idx = list.indexOf(cur);
        $('visionModel').value = list[(idx + 1) % list.length];
      });
    }

    $('btnSave').addEventListener('click', async () => {
      readForm();
      await save();
      broadcast();
      showMsg($('saveMsg'), '已保存，并已通知打开的页面重新载入设置。', 'ok');
      window.setTimeout(() => showMsg($('saveMsg'), ''), 4000);
    });

    $('btnReset').addEventListener('click', async () => {
      settings = JSON.parse(JSON.stringify(DEFAULTS));
      fillForm();
      await save();
      broadcast();
      showMsg($('saveMsg'), '已恢复默认（豆包）。', 'ok');
    });

    $('btnTest').addEventListener('click', async () => {
      readForm();
      await save();
      const msg = $('testMsg');
      if (!settings.apiKey) {
        showMsg(msg, '先填 API Key 再测。', 'err');
        return;
      }
      showMsg(msg, '正在请求…', 'wait');
      const payload = {
        type: 'single',
        stem: '以下哪个是中国的首都？',
        options: [
          { key: 'A', text: '上海' },
          { key: 'B', text: '北京' },
          { key: 'C', text: '广州' },
          { key: 'D', text: '成都' }
        ],
        hint: '连通性测试'
      };
      chrome.runtime.sendMessage({ type: 'CH_ASK', payload }, (r) => {
        if (chrome.runtime.lastError) {
          showMsg(msg, '失败：' + chrome.runtime.lastError.message, 'err');
          return;
        }
        if (!r || !r.ok) {
          showMsg(msg, '失败：' + ((r && r.error) || '无响应') + '（检查 Key、模型 ID、余额）', 'err');
          return;
        }
        const d = r.data || {};
        const ans = (d.answer || []).join('');
        const conf = Math.round((d.confidence || 0) * 100);
        if (ans === 'B') showMsg(msg, '连接正常，答对了（B，置信度 ' + conf + '%）', 'ok');
        else showMsg(msg, '连接成功，但答案异常（' + (ans || '空') + '），可能模型 ID 填错了', 'wait');
      });
    });
  }

  document.addEventListener('DOMContentLoaded', async () => {
    await load();
    bind();
  });
})();
