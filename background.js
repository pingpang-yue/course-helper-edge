/* ============================================================
 * 课程助手 - 后台服务（MV3 Service Worker）
 * 负责：
 *   1. 调用大模型（豆包、DeepSeek、通义千问、Kimi、智谱、硅基流动、腾讯混元、OpenAI、自定义）
 *   2. 题目答案缓存
 *   3. 子 frame 日志转发到顶层 frame 面板
 *   4. 右键菜单 / 工具栏图标
 * ============================================================ */
(function () {
  'use strict';

  /* ------------------------------------------------------------------
   * 服务商预设：在设置页下拉选它，base / model 一键填好
   * ------------------------------------------------------------------ */
  const PROVIDERS = {
    doubao: {
      label: '豆包（火山方舟）',
      base: 'https://ark.cn-beijing.volces.com/api/v3',
      model: 'doubao-seed-2-2-turbo-261215',
      keyName: 'ARK_API_KEY',
      keyUrl: 'https://console.volcengine.com/ark/region:ark+cn-beijing/apiKey',
      note: '方舟控制台「API Key 管理」里创建；模型 ID 可在「开通管理」里查（如 doubao-seed-1-6-...）。'
    },
    deepseek: {
      label: 'DeepSeek（深度求索）',
      base: 'https://api.deepseek.com/v1',
      model: 'deepseek-chat',
      keyName: 'DEEPSEEK_API_KEY',
      keyUrl: 'https://platform.deepseek.com/api_keys',
      note: 'deepseek-chat 更快更便宜；deepseek-reasoner 推理更强但更慢。'
    },
    qwen: {
      label: '通义千问（阿里云百炼）',
      base: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      model: 'qwen-plus',
      keyName: 'DASHSCOPE_API_KEY',
      keyUrl: 'https://bailian.console.aliyun.com/',
      note: '百炼控制台创建 DashScope API Key；若给的是工作空间专属地址，按控制台显示的 {WorkspaceId} 域名替换 Base URL。'
    },
    kimi: {
      label: 'Kimi（月之暗面）',
      base: 'https://api.moonshot.cn/v1',
      model: 'kimi-k3.1-pro',
      keyName: 'MOONSHOT_API_KEY',
      keyUrl: 'https://platform.moonshot.cn/console/api-keys',
      note: 'kimi-k3.1-pro 为当前旗舰；kimi-k3.1-pro-highspeed 更快，kimi-k2.6 更便宜。'
    },
    zhipu: {
      label: '智谱 GLM',
      base: 'https://open.bigmodel.cn/api/paas/v4',
      model: 'glm-5.3-flash',
      keyName: 'ZHIPU_API_KEY',
      keyUrl: 'https://open.bigmodel.cn/usercenter/apikeys',
      note: 'glm-5.3-flash 便宜且快；glm-5.4 / glm-5.3 为旗舰。'
    },
    siliconflow: {
      label: '硅基流动 SiliconFlow',
      base: 'https://api.siliconflow.cn/v1',
      model: 'deepseek-ai/DeepSeek-V4-Flash',
      keyName: 'SILICONFLOW_API_KEY',
      keyUrl: 'https://cloud.siliconflow.cn/account/ak',
      note: '一个 Key 可调 DeepSeek、Qwen、GLM、Kimi 等开源模型；模型 ID 以官网「模型广场」为准。'
    },
    hunyuan: {
      label: '腾讯混元',
      base: 'https://api.hunyuan.cloud.tencent.com/v1',
      model: 'hy4',
      keyName: 'HUNYUAN_API_KEY',
      keyUrl: 'https://console.cloud.tencent.com/hunyuan/api-key',
      note: '混元提供 OpenAI 兼容接口；模型 ID 以控制台为准（如 hy4、hunyuan-turbos-latest）。'
    },
    openai: {
      label: 'OpenAI',
      base: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
      keyName: 'OPENAI_API_KEY',
      keyUrl: 'https://platform.openai.com/api-keys',
      note: '需要可访问 api.openai.com 的网络环境；gpt-4o-mini 便宜，gpt-5-mini / gpt-5.4 更强。'
    },
    custom: {
      label: '自定义（OpenAI 兼容）',
      base: '',
      model: '',
      keyName: 'API_KEY',
      keyUrl: '',
      note: '任何兼容 /chat/completions 的服务都能接：百度千帆、讯飞星火、MiniMax、Ollama 本地等。'
    }
  };

  /* ------------------------------------------------------------------
   * 视觉兜底预设（纯文本模型置信度过低时，截图让视觉模型再看一遍）
   * ------------------------------------------------------------------ */
  const VISION_PROVIDERS = {
    deepseek: {
      label: 'DeepSeek（深度求索）',
      base: 'https://api.deepseek.com/v1',
      model: 'deepseek-flash',
      keyName: 'DEEPSEEK_API_KEY',
      keyUrl: 'https://platform.deepseek.com/api_keys',
      note: 'deepseek-flash 支持图片输入（图像理解），和文本 deepseek-chat 用同一个 DeepSeek Key 即可；旧的 deepseek-v4-flash-vision-exp 已下线，由 deepseek-flash 承接。'
    },
    qwen: {
      label: '通义千问 VL（阿里云百炼）',
      base: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      model: 'qwen-vl-max',
      keyName: 'DASHSCOPE_API_KEY',
      keyUrl: 'https://bailian.console.aliyun.com/',
      note: '百炼的 qwen-vl-max / qwen-vl-plus 支持图片理解，用和文本千问同一个 DashScope Key 即可。'
    },
    doubao: {
      label: '豆包视觉（火山方舟）',
      base: 'https://ark.cn-beijing.volces.com/api/v3',
      model: 'doubao-1-5-vision-pro-32k-250115',
      keyName: 'ARK_API_KEY',
      keyUrl: 'https://console.volcengine.com/ark/region:ark+cn-beijing/apiKey',
      note: '方舟控制台开通视觉模型后直接填模型 ID（如 doubao-1-5-vision-pro-32k-250115）。'
    },
    openai: {
      label: 'OpenAI',
      base: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
      keyName: 'OPENAI_API_KEY',
      keyUrl: 'https://platform.openai.com/api-keys',
      note: 'gpt-4o-mini / gpt-4o 支持图片理解，需要可访问 api.openai.com 的网络环境。'
    },
    custom: {
      label: '自定义（OpenAI 兼容）',
      base: '',
      model: '',
      keyName: 'API_KEY',
      keyUrl: '',
      note: '任何兼容 /chat/completions 且支持 image_url 的视觉模型都行。'
    }
  };

  /** 把 base 规范成完整的 chat/completions 地址 */
  function endpointOf(base) {
    let b = String(base || '').trim().replace(/\/+$/, '');
    if (!b) return '';
    if (/\/chat\/completions$/.test(b)) return b;
    return b + '/chat/completions';
  }

  /* ------------------------------------------------------------------
   * 提示词
   * ------------------------------------------------------------------ */
  const RULES = `你是严谨的课程答题助手。用户会给你一道题（可能是单选、多选、判断或填空），你只输出 JSON，不要任何解释性前后缀。

输出格式（严格遵守）：
{"answer": ["A"], "confidence": 0.92, "reason": "不超过40字的关键依据"}

字段规则：
- answer：单选/判断给 1 个元素；多选给全部正确项；填空给若干填空内容（按空的顺序）。
- 单选题与判断题、选择题统一用选项字母大写表示（A/B/C/D...）。
- 多选题必须给出全部正确选项，少选或多选都算错，务必确认题干是否要求"全选"。
- 填空题 answer 里直接写要填的文字，不要带编号。
- confidence：0 到 1 的小数，表示你对该答案的把握。完全没头绪就给 0.2，不要为了好看虚报。
- 若题目信息不足、选项残缺或明显是乱码，answer 给空数组 []，confidence 给 0，reason 说明原因。

判断依据：优先用题干里的限定词（"最""不包括""错误的是""至少"）、教材通用知识、以及题目自带的暗示（如课程主题）。不要凭空编造冷门事实。`;

  function buildMessages(payload) {
    const typeName = {
      single: '单选题（只能选一个）',
      multi: '多选题（可能多个正确，需全选）',
      judge: '判断题（正确/错误二选一）',
      fill: '填空题（按空顺序给出内容）'
    }[payload.type] || '选择题';

    const lines = [];
    lines.push('题型：' + typeName);
    if (payload.hint) lines.push('课程/平台提示：' + payload.hint);
    if (payload.avoid && payload.avoid.length) {
      lines.push(
        '注意：选项 ' + payload.avoid.join('、') + ' 之前已经被判定为错误，请不要选这些，重新判断后给出其它选项。'
      );
    }
    lines.push('题干：' + payload.stem);
    if (payload.mustMulti) {
      lines.push(
        '注意：这是多选题，绝大多数情况下至少有 2 个正确选项，请务必给出全部正确项（answer 数组里放多个字母）。' +
          '如果你确信只有 1 个正确，也要在 reason 里说明理由。'
      );
    }

    if (payload.options && payload.options.length) {
      lines.push('选项：');
      for (const o of payload.options) {
        lines.push(o.key + '. ' + o.text);
      }
      lines.push('可选字母范围：' + payload.options.map((o) => o.key).join(' / '));
    } else {
      lines.push('（本题没有选项，是填空或简答）');
    }

    return [
      { role: 'system', content: RULES },
      { role: 'user', content: lines.join('\n') }
    ];
  }

  /* ------------------------------------------------------------------
   * 解析模型输出
   * ------------------------------------------------------------------ */
  const TRUE_WORDS = ['正确', '对', '是', '√', 'T', 'TRUE', '正确的', 'YES'];
  const FALSE_WORDS = ['错误', '错', '否', '×', 'F', 'FALSE', '错误的', 'NO'];

  function stripFence(text) {
    let t = String(text || '').trim();
    t = t.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
    return t.trim();
  }

  function pickJson(text) {
    const t = stripFence(text);
    const start = t.indexOf('{');
    const end = t.lastIndexOf('}');
    if (start >= 0 && end > start) {
      const seg = t.slice(start, end + 1);
      try {
        return JSON.parse(seg);
      } catch (e) {
        /* 继续尝试宽容解析 */
      }
    }
    return null;
  }

  function parseAnswer(rawText, type, options) {
    const validKeys = new Set((options || []).map((o) => String(o.key).toUpperCase()));
    const obj = pickJson(rawText);
    let answerRaw = null;
    let confidence = null;
    let reason = '';

    if (obj && typeof obj === 'object') {
      answerRaw = obj.answer !== undefined ? obj.answer : obj.answers;
      if (typeof obj.confidence === 'number') confidence = obj.confidence;
      else if (typeof obj.confidence === 'string' && obj.confidence.trim()) confidence = Number(obj.confidence);
      if (obj.reason) reason = String(obj.reason);
    } else {
      const t = stripFence(rawText);
      const m = t.match(/"?answer"?\s*[:：]\s*\[([^\]]*)\]/i) || t.match(/"?answer"?\s*[:：]\s*"([^"]*)"/i);
      if (m) answerRaw = m[1];
      else answerRaw = t;
    }

    let list = [];
    if (Array.isArray(answerRaw)) list = answerRaw.map((x) => String(x));
    else if (answerRaw != null) {
      const s = String(answerRaw);
      // "A、C" / "AC" / "A,C" 都拆开
      list = s.split(/[,，、;；\s]+/).filter(Boolean);
      if (list.length === 1 && /^[A-Ha-h]{1,8}$/.test(list[0])) list = list[0].toUpperCase().split('');
    }

    const keys = [];
    const texts = [];
    for (let item of list) {
      item = String(item).trim().replace(/^[（(【\[]|[)）】\]]$/g, '').replace(/[。.]$/, '');
      if (!item) continue;
      const up = item.toUpperCase();
      if (type === 'judge') {
        if (TRUE_WORDS.includes(up) || TRUE_WORDS.includes(item)) {
          if (!keys.includes('__T')) keys.push('__T');
          continue;
        }
        if (FALSE_WORDS.includes(up) || FALSE_WORDS.includes(item)) {
          if (!keys.includes('__F')) keys.push('__F');
          continue;
        }
      }
      if (/^[A-H]$/.test(up) && (!validKeys.size || validKeys.has(up))) {
        if (!keys.includes(up)) keys.push(up);
        continue;
      }
      if (/^[A-H]{2,8}$/.test(up) && !validKeys.size) {
        for (const c of up.split('')) if (!keys.includes(c)) keys.push(c);
        continue;
      }
      texts.push(item);
    }

    if (!keys.length && texts.length && (type === 'fill' || !validKeys.size)) {
      if (confidence == null) confidence = 0.6;
      return { answer: texts, confidence: Math.max(0, Math.min(1, confidence)), reason };
    }

    // 模型直接回了选项原文（多选尤其常见）→ 反查成字母
    if (!keys.length && texts.length && validKeys.size) {
      const nrm = (s) =>
        String(s)
          .replace(/[\s,.。、:：;；（）()【】\[\]"'“”]/g, '')
          .toUpperCase();
      for (const t of texts) {
        const tt = nrm(t);
        if (!tt) continue;
        const hit =
          (options || []).find((o) => nrm(o.text) === tt) ||
          (options || []).find((o) => nrm(o.text) && (nrm(o.text).includes(tt) || tt.includes(nrm(o.text))));
        if (!hit) continue;
        const k = String(hit.key).toUpperCase();
        if (!keys.includes(k)) keys.push(k);
      }
      if (keys.length && confidence == null) confidence = 0.6;
    }

    if (type === 'multi') keys.sort();
    else if (keys.length > 1 && type === 'single') keys.length = 1;

    let conf = confidence;
    if (conf == null || Number.isNaN(conf)) conf = keys.length ? 0.7 : 0;
    conf = Math.max(0, Math.min(1, Number(conf)));
    if (!keys.length) conf = 0; // 没有可用答案时，模型的自我评分没有意义

    return { answer: keys, confidence: conf, reason };
  }

  /* ------------------------------------------------------------------
   * 缓存
   * ------------------------------------------------------------------ */
  const cache = new Map();
  const CACHE_MAX = 400;

  /* ------------------------------------------------------------------
   * 标签页「已开始」状态：点「开始」后新加载的 iframe 要能继承
   * ------------------------------------------------------------------ */
  const tabStarted = new Map(); // tabId -> boolean

  function saveTabStarted() {
    try {
      if (chrome.storage && chrome.storage.session) {
        const o = {};
        tabStarted.forEach((v, k) => {
          if (v) o[k] = true;
        });
        chrome.storage.session.set({ ch_tab_started: o });
      }
    } catch (e) {
      /* ignore */
    }
  }
  try {
    chrome.tabs.onRemoved.addListener((id) => {
      if (tabStarted.delete(id)) saveTabStarted();
    });
  } catch (e) {
    /* ignore */
  }

  function hashStr(s) {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }

  function cacheKey(payload, settings) {
    const sig = [
      payload.type,
      payload.stem,
      (payload.options || []).map((o) => o.key + ':' + o.text).join('|'),
      (payload.avoid || []).join(','),
      settings.apiModel
    ].join('##');
    return hashStr(sig);
  }

  /* ------------------------------------------------------------------
   * 请求
   * ------------------------------------------------------------------ */
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function postChat(settings, messages, opts) {
    const o = typeof opts === 'boolean' ? { json: opts } : opts || {};
    const url = endpointOf(settings.apiBase);
    if (!url) throw new Error('接口地址为空，请在设置里填写 Base URL');

    const body = {
      model: o.model || settings.apiModel,
      messages,
      temperature: Number(settings.temperature) || 0.2,
      max_tokens: Number(settings.maxTokens) || 800,
      stream: false
    };
    if (o.json) body.response_format = { type: 'json_object' };
    if (o.thinking) body.thinking = o.thinking;

    const ctrl = new AbortController();
    const timeout = Math.max(5000, Math.min(120000, Number(settings.timeout) || 45000));
    const t = setTimeout(() => ctrl.abort(), timeout);

    try {
      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + settings.apiKey
        },
        body: JSON.stringify(body),
        signal: ctrl.signal
      });

      const text = await resp.text();
      if (!resp.ok) {
        const err = new Error('HTTP ' + resp.status + ' ' + text.slice(0, 200));
        err.status = resp.status;
        err.body = text;
        throw err;
      }
      let json;
      try {
        json = JSON.parse(text);
      } catch (e) {
        throw new Error('接口返回的不是 JSON：' + text.slice(0, 120));
      }
      const choice = (json.choices && json.choices[0]) || {};
      const msg = choice.message || {};
      let content = msg.content;
      if (Array.isArray(content)) content = content.map((c) => c.text || '').join('');
      if ((!content || !String(content).trim()) && msg.reasoning_content) {
        content = msg.reasoning_content; // 推理模型偶发 content 为空
      }
      if (!content || !String(content).trim()) throw new Error('模型返回内容为空');
      return String(content);
    } finally {
      clearTimeout(t);
    }
  }

  /* ------------------------------------------------------------------
   * 豆包模型自动排队（兜底）
   *   1. 模型自动：按「先快后稳」排队，第一个能用的模型用到底并记住
   *   2. 参数自动：JSON 模式 / 思考参数被 400 拒了，各自降级重试一次
   *   3. 全自动不等于全放开：Key 仍然必须自己填
   * ------------------------------------------------------------------ */
  const AUTO_MODELS = [
    'doubao-seed-2-2-turbo-261215',
    'doubao-seed-1-6-250615',
    'doubao-seed-1-6-flash-250615',
    'doubao-1-5-pro-32k-250115',
    'doubao-1-5-lite-32k-250115'
  ];

  let goodModel = null; // 上次调用成功的模型，下次优先排到队首
  let authFail = { key: '', ts: 0 }; // Key 被拒后短时间内不再空转

  function resetAutoState() {
    goodModel = null;
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.remove('ch_model_ok', () => void chrome.runtime.lastError);
      }
    } catch (e) {
      /* node 测试环境没有 chrome */
    }
  }

  /** 服务 worker 重启后，把上次成功的模型从本地存储读回来 */
  function loadRememberedModel() {
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local && chrome.runtime) {
        chrome.storage.local.get(['ch_model_ok'], (o) => {
          void chrome.runtime.lastError;
          if (o && o.ch_model_ok && o.ch_model_ok.model) goodModel = o.ch_model_ok.model;
        });
      }
    } catch (e) {
      /* node 测试环境没有 chrome */
    }
  }

  function rememberModel(m) {
    if (!m) return;
    goodModel = m;
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.set({ ch_model_ok: { model: m, ts: Date.now() } }, () => {
          void chrome.runtime.lastError;
        });
      }
    } catch (e) {
      /* node 测试环境没有 chrome */
    }
  }

  /** 待试模型列表：用户指定的排前面并按需追加豆包兜底队列；未填模型时回落到服务商预设模型 */
  function autoModelChain(settings) {
    const s = settings || {};
    const chain = [];
    const push = (m) => {
      const v = String(m == null ? '' : m).trim();
      if (!v || v.toLowerCase() === 'auto' || chain.indexOf(v) >= 0) return;
      chain.push(v);
    };
    const raw = String(s.apiModel == null ? '' : s.apiModel).trim();
    const isAuto = !raw || raw.toLowerCase() === 'auto';
    const isDoubao = !s.provider || s.provider === 'doubao';
    if (isDoubao && isAuto) {
      // 豆包没指定具体模型（含旧版自动模式遗留的 apiModel:'auto'）：按「先快后稳」自动排队
      for (const m of AUTO_MODELS) push(m);
    } else {
      push(raw);
      if (!chain.length) push((PROVIDERS[s.provider] || PROVIDERS.doubao).model);
    }
    if (goodModel && chain.indexOf(goodModel) > 0) {
      chain.splice(chain.indexOf(goodModel), 1);
      chain.unshift(goodModel);
    }
    return chain;
  }

  /** 判断错误是不是「这个模型不能用」，能用就换下一个继续 */
  function isModelUnavailable(e) {
    const status = e && e.status;
    const msg = String((e && e.body) || (e && e.message) || '');
    // 参数类错误不该触发换模型，交给参数降级处理
    if (/response_format|json_object|thinking|reasoning/i.test(msg) && !/model/i.test(msg)) return false;
    if (status === 404 || status === 403) return true;
    if (status === 400 && /model|模型|not\s*exist|does\s*not|not\s*activ|not\s*found|unsupported|invalid|access/i.test(msg)) {
      return true;
    }
    return /model[^\n]{0,40}(not|no)\s*(found|exist|available|activ)|模型[^\n]{0,30}(不存在|未开通|无权限|不支持)/i.test(msg);
  }

  /** 豆包才发 thinking 参数；自定义接口一律不发 */
  function wantThinking(settings) {
    const s = settings || {};
    if (s.thinkingMode === 'off') return false;
    if (s.provider && s.provider !== 'doubao') return false;
    return true;
  }

  /** 单个模型请求：JSON / 思考参数各自失败降级一次 */
  async function requestOnce(payload, settings, model) {
    const messages = buildMessages(payload);
    let json = (settings.jsonMode || 'auto') !== 'off';
    let think = wantThinking(settings);
    const thinkParam = { type: settings.thinkingMode === 'on' ? 'enabled' : 'auto' };
    let lastErr = null;

    for (let i = 0; i < 3; i++) {
      try {
        const content = await postChat(settings, messages, {
          model,
          json,
          thinking: think ? thinkParam : null
        });
        return { content, json, thinking: think };
      } catch (e) {
        lastErr = e;
        const msg = String((e && e.body) || (e && e.message) || '');
        if (json && e.status === 400 && /response_format|json/i.test(msg)) {
          json = false; // 这个模型不吃 JSON 模式
          continue;
        }
        if (think && /thinking|reasoning|不支持|unsupported/i.test(msg)) {
          think = false; // 这个模型不吃 thinking 参数
          continue;
        }
        throw e;
      }
    }
    throw lastErr || new Error('请求失败');
  }

  /**
   * 模型调用入口：模型链逐个试 + 参数逐项降级（豆包未指定模型时自动排队兜底）。
   * 返回值在 parseAnswer 结果上附带 model / jsonOff / thinkingOff，方便日志说明"这次用的哪个模型"。
   */
  async function askModel(payload, settings) {
    const chain = autoModelChain(settings);
    if (!chain.length) throw new Error('没有可用模型：请在设置里选择服务商并填写模型 ID');

    let lastErr = null;
    for (let i = 0; i < chain.length; i++) {
      const model = chain[i];
      try {
        const r = await requestOnce(payload, settings, model);
        const parsed = parseAnswer(r.content, payload.type, payload.options);
        parsed.model = model;
        if (!r.json) parsed.jsonOff = true;
        if (!r.thinking) parsed.thinkingOff = true;
        rememberModel(model);
        return parsed;
      } catch (e) {
        lastErr = e;
        if (isModelUnavailable(e) && i < chain.length - 1) continue; // 换下一个模型
        throw e;
      }
    }
    throw lastErr || new Error('调用失败');
  }

  /* ------------------------------------------------------------------
   * 答案键归一：判断题 T/F 映射成实际选项键
   * ------------------------------------------------------------------ */
  function resolveJudgeKeys(parsed, payload) {
    if (payload.type !== 'judge') return parsed;
    const opts = payload.options || [];
    if (!opts.length) {
      parsed.answer = parsed.answer.map((k) => (k === '__T' ? 'T' : k === '__F' ? 'F' : k));
      return parsed;
    }
    const find = (words) =>
      opts.find((o) => words.includes(String(o.text).replace(/\s/g, '').toUpperCase()) ||
        words.includes(String(o.text).replace(/\s/g, '')));
    parsed.answer = parsed.answer.map((k) => {
      if (k === '__T') {
        const o = find(TRUE_WORDS);
        return o ? o.key : opts[0] ? opts[0].key : 'T';
      }
      if (k === '__F') {
        const o = find(FALSE_WORDS);
        return o ? o.key : opts[1] ? opts[1].key : 'F';
      }
      return k;
    });
    return parsed;
  }

  /* ------------------------------------------------------------------
   * 视觉兜底：截图裁剪 + 多模态请求
   * ------------------------------------------------------------------ */

  function buildVisionPrompt(payload) {
    const typeName = {
      single: '单选题（只能选一个）',
      multi: '多选题（请选出全部正确项）',
      judge: '判断题（按图中选项字母作答，A/B 二选一）',
      fill: '填空题'
    }[payload.type] || '选择题';
    const lines = [];
    lines.push('题型：' + typeName);
    if (payload.hint) lines.push('课程/平台提示：' + payload.hint);
    if (payload.avoid && payload.avoid.length) {
      lines.push('注意：选项 ' + payload.avoid.join('、') + ' 之前已经被判定为错误，请不要选这些。');
    }
    const keys = (payload.options || []).map((o) => String(o.key).toUpperCase()).filter(Boolean);
    if (keys.length) lines.push('图中选项字母范围：' + keys.join(' / '));
    if (payload.mustMulti) lines.push('这是多选题，绝大多数情况下至少有 2 个正确选项，请给出全部正确项。');
    lines.push('图片只包含这一道题（可能是网课页面截图），请识别图中的题干与选项并作答，忽略边缘可能露出的其它题目。');
    lines.push('只输出 JSON，不要任何解释性前后缀。');
    return lines.join('\n');
  }

  const VISION_SYSTEM = `你是严谨的课程答题助手。用户会发一张网课题目截图（只包含一道题），请识别图中题干和全部选项后作答。你只输出 JSON，不要任何解释性前后缀。

输出格式（严格遵守）：
{"answer": ["A"], "confidence": 0.92, "reason": "不超过40字的关键依据"}

字段规则：
- answer：单选/判断给 1 个元素；多选给全部正确项；填空题给要填的文字（按空的顺序）。
- 选择题与判断题统一用选项字母大写表示（A/B/C/D...）。
- 多选题必须给出全部正确选项，少选或多选都算错。
- confidence：0 到 1 的小数。看不清、图片模糊或题目不完整就给 0 和空数组。
- reason：不超过 40 字。`;

  /** 视觉 Key：留空且视觉与文本是同一服务商时，直接复用文本 Key */
  function visionKeyOf(settings) {
    if (settings.visionApiKey) return settings.visionApiKey;
    if (settings.visionProvider && settings.visionProvider === settings.provider) return settings.apiKey || '';
    return '';
  }

  async function postVisionChat(settings, promptText, imageDataUrl) {
    const vInfo = VISION_PROVIDERS[settings.visionProvider] || VISION_PROVIDERS.deepseek;
    const url = endpointOf(settings.visionBase || vInfo.base);
    if (!url) throw new Error('视觉接口地址为空，请在设置里填写视觉 Base URL');
    const body = {
      model: settings.visionModel || vInfo.model,
      messages: [
        { role: 'system', content: VISION_SYSTEM },
        {
          role: 'user',
          content: [
            { type: 'text', text: promptText },
            { type: 'image_url', image_url: { url: imageDataUrl } }
          ]
        }
      ],
      temperature: 0.1,
      max_tokens: 800,
      stream: false
    };
    const ctrl = new AbortController();
    const timeout = Math.max(8000, Math.min(120000, Number(settings.timeout) || 45000));
    const t = setTimeout(() => ctrl.abort(), timeout);
    try {
      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + visionKeyOf(settings)
        },
        body: JSON.stringify(body),
        signal: ctrl.signal
      });
      const text = await resp.text();
      if (!resp.ok) {
        const err = new Error('HTTP ' + resp.status + ' ' + text.slice(0, 200));
        err.status = resp.status;
        err.body = text;
        throw err;
      }
      let json;
      try {
        json = JSON.parse(text);
      } catch (e) {
        throw new Error('视觉接口返回的不是 JSON：' + text.slice(0, 120));
      }
      const choice = (json.choices && json.choices[0]) || {};
      const msg = choice.message || {};
      let content = msg.content;
      if (Array.isArray(content)) content = content.map((c) => c.text || '').join('');
      if (!content || !String(content).trim()) throw new Error('视觉模型返回内容为空');
      return String(content);
    } finally {
      clearTimeout(t);
    }
  }

  /** 用 OffscreenCanvas 把整屏截图裁到题目区域（拿不到画布能力时退回整图） */
  async function cropDataUrl(dataUrl, rect, viewport) {
    if (!rect || typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') return dataUrl;
    try {
      const blob = await (await fetch(dataUrl)).blob();
      const bmp = await createImageBitmap(blob);
      const vw = (viewport && viewport.w) || bmp.width;
      const vh = (viewport && viewport.h) || bmp.height;
      const sx = bmp.width / vw;
      const sy = bmp.height / vh;
      const pad = 16;
      const x = Math.max(0, Math.floor((rect.x - pad) * sx));
      const y = Math.max(0, Math.floor((rect.y - pad) * sy));
      const w = Math.min(bmp.width - x, Math.ceil((rect.w + pad * 2) * sx));
      const h = Math.min(bmp.height - y, Math.ceil((rect.h + pad * 2) * sy));
      if (w < 24 || h < 24) return dataUrl;
      const canvas = new OffscreenCanvas(w, h);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(bmp, x, y, w, h, 0, 0, w, h);
      const out = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.86 });
      const buf = new Uint8Array(await out.arrayBuffer());
      let bin = '';
      const chunk = 0x8000;
      for (let i = 0; i < buf.length; i += chunk) {
        bin += String.fromCharCode.apply(null, buf.subarray(i, i + chunk));
      }
      return 'data:image/jpeg;base64,' + btoa(bin);
    } catch (e) {
      return dataUrl;
    }
  }

  /** 截当前可见标签页并按题目位置裁剪（只能在扩展后台调用） */
  async function captureVisible(rect, viewport, sender) {
    if (typeof chrome === 'undefined' || !chrome.tabs || !chrome.tabs.captureVisibleTab) {
      throw new Error('当前环境不支持截图');
    }
    if (!sender || !sender.tab) throw new Error('没有可截图的标签页');
    if (sender.tab.active === false) throw new Error('当前标签页不在前台，无法截图');
    const dataUrl = await new Promise((resolve, reject) => {
      try {
        chrome.tabs.captureVisibleTab(sender.tab.windowId, { format: 'jpeg', quality: 85 }, (u) => {
          const le = chrome.runtime && chrome.runtime.lastError;
          if (le || !u) reject(new Error((le && le.message) || '截图失败'));
          else resolve(u);
        });
      } catch (e) {
        reject(e);
      }
    });
    return cropDataUrl(dataUrl, rect, viewport);
  }

  /**
   * 视觉兜底：纯文本答案置信度低于阈值（或没给出答案）且已配置视觉模型时，
   * 截当前标签页 → 裁剪到题目区域 → 交给视觉模型作答。
   * opts.capture 可注入，供 node 单测使用。
   */
  async function maybeVisionFallback(parsed, payload, settings, opts) {
    const o = opts || {};
    const s = settings || {};
    const minConf =
      s.quiz && s.quiz.minConfidence != null ? Number(s.quiz.minConfidence) : 0.3;
    const hasAns = !!(parsed && parsed.answer && parsed.answer.length);
    const low = !parsed || !hasAns || Number(parsed.confidence || 0) < minConf;
    if (!low) return parsed;
    if (!s.visionEnabled || !visionKeyOf(s)) return parsed;
    if (!payload || !payload.visionRect) return parsed;
    try {
      const img = o.capture
        ? await o.capture(payload.visionRect, payload.visionViewport)
        : await captureVisible(payload.visionRect, payload.visionViewport, o.sender);
      const content = await postVisionChat(s, buildVisionPrompt(payload), img);
      let v = parseAnswer(content, payload.type, payload.options);
      v = resolveJudgeKeys(v, payload);
      v.answer = (v.answer || []).map((x) => String(x));
      v.model = (s.visionModel || '视觉模型') + '（视觉）';
      v.vision = true;
      if (v.answer.length) return v;
      parsed.visionError = '视觉模型也没给出可用答案';
      return parsed;
    } catch (e) {
      parsed.visionError = (e && e.message) || String(e);
      return parsed;
    }
  }

  /* ------------------------------------------------------------------
   * 对外暴露（供 node 单测）
   * ------------------------------------------------------------------ */
  const EXPORTS = {
    PROVIDERS,
    VISION_PROVIDERS,
    AUTO_MODELS,
    buildVisionPrompt,
    visionKeyOf,
    postVisionChat,
    maybeVisionFallback,
    endpointOf,
    buildMessages,
    parseAnswer,
    resolveJudgeKeys,
    cacheKey,
    hashStr,
    postChat,
    askModel,
    requestOnce,
    autoModelChain,
    isModelUnavailable,
    wantThinking,
    resetAutoState
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = EXPORTS;

  if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.onMessage) {
    return; // node 测试环境：只保留纯函数
  }

  loadRememberedModel();

  /* ------------------------------------------------------------------
   * 消息入口
   * ------------------------------------------------------------------ */
  function getSettings() {
    return new Promise((resolve) => {
      chrome.storage.local.get(['ch_settings'], (o) => {
        const s = (o && o.ch_settings) || {};
        // background 侧兜底默认值，避免设置没存过时报错
        const merged = Object.assign(
          {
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
            visionApiKey: ''
          },
          s
        );
        resolve(merged);
      });
    });
  }

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || !msg.type) return;

    if (msg.type === 'CH_ASK') {
      (async () => {
        try {
          const settings = await getSettings();
          if (!settings.apiKey) {
            sendResponse({ ok: false, error: '未配置 API Key，请点插件图标进设置填写' });
            return;
          }
          const payload = msg.payload || {};
          const authNow = Date.now();
          if (authFail.ts && authFail.key === settings.apiKey && authNow - authFail.ts < 120000) {
            const left = Math.ceil((120000 - (authNow - authFail.ts)) / 1000);
            sendResponse({
              ok: false,
              authError: true,
              error: 'API Key 无效，' + left + ' 秒内不再重试（到设置页换一把 Key 后立即恢复）'
            });
            return;
          }
          const key = cacheKey(payload, settings);
          const vOpts = { sender };
          if (cache.has(key)) {
            let cached = resolveJudgeKeys(cache.get(key), payload);
            cached.answer = (cached.answer || []).map((x) => String(x));
            cached = await maybeVisionFallback(cached, payload, settings, vOpts);
            cache.set(key, cached);
            sendResponse({ ok: true, data: cached, cache: true });
            return;
          }
          let parsed = await askModel(payload, settings);
          parsed = resolveJudgeKeys(parsed, payload);
          parsed.answer = (parsed.answer || []).map((x) => String(x));
          parsed = await maybeVisionFallback(parsed, payload, settings, vOpts);
          cache.set(key, parsed);
          if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
          sendResponse({ ok: true, data: parsed });
        } catch (e) {
          const emsg = (e && e.message) || String(e);
          const authBad =
            (e && (e.status === 401 || e.status === 403)) ||
            /authentication|invalid\s*api[\s_-]*key|api\s*key.*invalid|unauthorized/i.test(
              String((e && e.body) || emsg)
            );
          if (authBad) {
            authFail = { key: settings.apiKey, ts: Date.now() };
          }
          sendResponse({ ok: false, authError: !!authBad, error: emsg });
        }
      })();
      return true; // 异步
    }

    if (msg.type === 'CH_OPEN_OPTIONS') {
      try {
        chrome.runtime.openOptionsPage();
      } catch (e) {
        /* ignore */
      }
      sendResponse({ ok: true });
      return;
    }

    // 个人主页（新标签页打开）
    if (msg.type === 'CH_OPEN_ACCOUNT') {
      try {
        chrome.tabs.create({ url: chrome.runtime.getURL('pages/account.html') });
        sendResponse({ ok: true });
      } catch (e) {
        sendResponse({ ok: false, error: (e && e.message) || String(e) });
      }
      return;
    }

    // 重启插件：记下发起重启的标签页，扩展重载后由新的 service worker 把它刷新一遍
    if (msg.type === 'CH_RESTART') {
      const tabId = sender.tab && sender.tab.id != null ? sender.tab.id : null;
      try {
        chrome.storage.local.set(
          { ch_restart: { tabs: tabId == null ? [] : [tabId], ts: Date.now() } },
          () => {
            sendResponse({ ok: true });
            setTimeout(() => {
              try {
                chrome.runtime.reload();
              } catch (e) {
                /* 扩展上下文已失效 */
              }
            }, 150);
          }
        );
      } catch (e) {
        sendResponse({ ok: false, error: (e && e.message) || String(e) });
      }
      return true;
    }

    // 子 frame 的日志 → 顶层 frame
    if (msg.type === 'CH_LOG_FROM_FRAME' && sender.tab) {
      chrome.tabs.sendMessage(
        sender.tab.id,
        { type: 'CH_LOG_BC', payload: msg.payload },
        { frameId: 0 },
        () => {
          void chrome.runtime.lastError;
        }
      );
      sendResponse({ ok: true });
      return;
    }

    // 子框架启动时询问：这个标签页是不是已经点过「开始」
    if (msg.type === 'CH_TAB_STATE') {
      const tabId = sender.tab && sender.tab.id;
      const reply = (started) => {
        try {
          sendResponse({ ok: true, started: !!started });
        } catch (e) {
          /* ignore */
        }
      };
      if (tabId == null) {
        reply(false);
        return;
      }
      if (tabStarted.has(tabId)) {
        reply(tabStarted.get(tabId));
        return;
      }
      if (chrome.storage && chrome.storage.session) {
        chrome.storage.session.get(['ch_tab_started'], (o) => {
          const m = (o && o.ch_tab_started) || {};
          reply(!!m[tabId]);
        });
        return true; // 异步
      }
      reply(false);
      return;
    }

    // 面板按钮 → 广播到当前标签页的所有 frame（含嵌套 iframe）
    if (msg.type === 'CH_BCAST_CMD' && sender.tab && sender.tab.id != null) {
      const tabId = sender.tab.id;
      // 记住这个标签页是否已开始：后加载的 iframe 会来问
      if (msg.cmd === 'stop') tabStarted.set(tabId, false);
      else if (/^(start|solve|round|submit|resume|activate|v-play|v-end)$/.test(msg.cmd || '')) tabStarted.set(tabId, true);
      saveTabStarted();
      try {
        chrome.tabs.sendMessage(
          tabId,
          { type: 'CH_CMD', cmd: msg.cmd, payload: msg.payload || null },
          () => { void chrome.runtime.lastError; }
        );
      } catch (e) {
        /* 标签页可能正在关闭 */
      }
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === 'CH_CLEAR_CACHE') {
      cache.clear();
      sendResponse({ ok: true });
      return;
    }
  });

  /* ------------------------------------------------------------------
   * 图标徽标
   * ------------------------------------------------------------------ */
  function paintBadge(enabled) {
    try {
      chrome.action.setBadgeText({ text: enabled ? 'ON' : 'OFF' });
      chrome.action.setBadgeBackgroundColor({ color: enabled ? '#10603f' : '#6b7280' });
    } catch (e) {
      /* ignore */
    }
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.ch_settings) {
      const v = changes.ch_settings.newValue || {};
      paintBadge(v.enabled !== false);
    }
  });

  chrome.runtime.onInstalled.addListener(() => {
    chrome.storage.local.get(['ch_settings'], (o) => {
      if (!o || !o.ch_settings) {
        chrome.storage.local.set({
          ch_settings: {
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
          }
        });
      }
      paintBadge(true);
      try {
        chrome.contextMenus.create({
          id: 'ch-show',
          title: '打开课程助手面板',
          contexts: ['page', 'selection', 'video']
        });
      } catch (e) {
        /* ignore */
      }
    });
  });

  if (chrome.contextMenus) {
    chrome.contextMenus.onClicked.addListener((info, tab) => {
      if (info.menuItemId === 'ch-show' && tab && tab.id) {
        chrome.tabs.sendMessage(tab.id, { type: 'CH_CMD', cmd: 'show' }, { frameId: 0 }, () => {
          void chrome.runtime.lastError;
        });
      }
    });
  }

  chrome.storage.local.get(['ch_settings'], (o) => {
    paintBadge(!o || !o.ch_settings || o.ch_settings.enabled !== false);
  });

  /* ------------------------------------------------------------------
   * 「重启插件」收尾：service worker 起来后，把发起重启的标签页刷新一遍，
   * 让页面重新注入最新的 content script（否则旧页面里脚本已失效）
   * ------------------------------------------------------------------ */
  (function resumeAfterRestart() {
    try {
      chrome.storage.local.get(['ch_restart'], (o) => {
        const p = o && o.ch_restart;
        if (!p || !Array.isArray(p.tabs) || !p.tabs.length) return;
        chrome.storage.local.remove('ch_restart', () => void chrome.runtime.lastError);
        if (Date.now() - Number(p.ts || 0) > 60000) return; // 太旧了，可能是一次异常退出
        for (const id of p.tabs) {
          try {
            chrome.tabs.reload(id, {}, () => void chrome.runtime.lastError);
          } catch (e) {
            /* 标签页可能已关闭 */
          }
        }
      });
    } catch (e) {
      /* ignore */
    }
  })();
})();
