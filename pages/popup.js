/* popup 逻辑 */
(function () {
  'use strict';

  const PROVIDER_LABEL = {
    doubao: '豆包（火山方舟）',
    deepseek: 'DeepSeek',
    qwen: '通义千问（阿里云百炼）',
    kimi: 'Kimi（月之暗面）',
    zhipu: '智谱 GLM',
    siliconflow: '硅基流动 SiliconFlow',
    hunyuan: '腾讯混元',
    openai: 'OpenAI',
    custom: '自定义接口'
  };

  const $ = (id) => document.getElementById(id);
  const statusBox = $('statusBox');

  function setStatus(html) {
    statusBox.innerHTML = html;
  }

  function sendToTab(tabId, msg) {
    return new Promise((resolve) => {
      chrome.tabs.sendMessage(tabId, msg, { frameId: 0 }, (r) => {
        void chrome.runtime.lastError;
        resolve(r || null);
      });
    });
  }

  function activeTab() {
    return new Promise((resolve) => {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => resolve(tabs && tabs[0]));
    });
  }

  function getSettings() {
    return new Promise((resolve) => {
      chrome.storage.local.get(['ch_settings', 'ch_model_ok'], (o) => {
        const s = Object.assign({}, (o && o.ch_settings) || {});
        // 只用于展示"上次实际用的模型"，保存前会剔除
        s.__lastModel = (o && o.ch_model_ok && o.ch_model_ok.model) || '';
        resolve(s);
      });
    });
  }

  function saveSettings(s) {
    const clean = Object.assign({}, s);
    delete clean.__lastModel;
    return new Promise((resolve) => chrome.storage.local.set({ ch_settings: clean }, resolve));
  }

  async function init() {
    const [tab, settings] = await Promise.all([activeTab(), getSettings()]);

    $('enabled').checked = settings.enabled !== false;
    const label = PROVIDER_LABEL[settings.provider] || PROVIDER_LABEL.doubao;
    const used = settings.__lastModel ? ' · 上次用 ' + settings.__lastModel : '';
    const model = settings.apiModel && settings.apiModel !== 'auto' ? ' · ' + settings.apiModel : '';
    $('providerLine').textContent = label + model + used;

    if (!settings.apiKey) {
      setStatus('<span class="warn">还没填 API Key</span>，点下方「设置」选个服务商（豆包 / DeepSeek / 通义千问 / Kimi …）贴个 Key 就能自动答题。');
    } else if (!tab) {
      setStatus('没有可用的标签页。');
    } else {
      const url = tab.url || '';
      if (/^(edge|chrome|about|edge-extension|chrome-extension):/i.test(url)) {
        setStatus('当前是浏览器内部页面，插件不在这里运行。<br>请切换到课程视频/答题页面。');
      } else {
        const pong = await sendToTab(tab.id, { type: 'CH_PING' });
        if (!pong) {
          setStatus('本页还没注入脚本。<br>请刷新页面后再试（首次安装后必须刷新）。');
        } else {
          const bits = [];
          bits.push(pong.active ? '<b>已启用</b>' : '待激活');
          if (pong.hasVideo) bits.push('检测到视频');
          bits.push('<span style="word-break:break-all">' + (pong.url || '').slice(0, 70) + '</span>');
          setStatus(bits.join(' · '));
        }
      }
    }

    $('enabled').addEventListener('change', async () => {
      const s = await getSettings();
      s.enabled = $('enabled').checked;
      await saveSettings(s);
      const t = await activeTab();
      if (t) await sendToTab(t.id, { type: 'CH_CMD', cmd: 'reload-settings' });
    });

    const wire = (id, cmd, needActive) => {
      $(id).addEventListener('click', async () => {
        const t = await activeTab();
        if (!t) return;
        let r = await sendToTab(t.id, { type: 'CH_CMD', cmd });
        if (!r && needActive) {
          // 脚本没注入：提示刷新
          setStatus('<span class="warn">本页没有响应</span>，请先刷新页面。');
          return;
        }
        if (cmd === 'scan' && r) setStatus('本页识别到 <b>' + (r.count || 0) + '</b> 道题，详情看页面面板日志。');
        window.setTimeout(() => window.close(), 420);
      });
    };

    wire('btnPanel', 'show', true);
    wire('btnScan', 'scan', true);
    wire('btnSolve', 'solve', true);
    wire('btnStop', 'stop', false);
    wire('btnSubmit', 'submit', true);

    $('btnOptions').addEventListener('click', () => chrome.runtime.openOptionsPage());

    $('btnClearCache').addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'CH_CLEAR_CACHE' }, () => {
        void chrome.runtime.lastError;
        setStatus('答案缓存已清空。');
      });
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
