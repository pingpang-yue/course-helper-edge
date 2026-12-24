/* 个人主页：本机资料 + 微信扫码登录（Code 由用户自己的服务端换取） */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const PROFILE_KEY = 'ch_profile';
  const WECHAT_KEY = 'ch_wechat';

  const PROVIDER_LABEL = {
    doubao: '豆包（火山方舟）',
    deepseek: 'DeepSeek',
    qwen: '通义千问',
    kimi: 'Kimi',
    zhipu: '智谱 GLM',
    siliconflow: '硅基流动',
    hunyuan: '腾讯混元',
    openai: 'OpenAI',
    custom: '自定义'
  };

  function storageGet(keys) {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get(keys, (o) => resolve(o || {}));
      } catch (e) {
        resolve({});
      }
    });
  }

  function storageSet(obj) {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.set(obj, () => resolve(true));
      } catch (e) {
        resolve(false);
      }
    });
  }

  function storageRemove(key) {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.remove(key, () => resolve(true));
      } catch (e) {
        resolve(false);
      }
    });
  }

  function msg(el, text, cls) {
    if (!el) return;
    el.textContent = text || '';
    el.className = 'msg' + (cls ? ' ' + cls : '');
  }

  let profile = null;
  let wechat = { appId: '', redirect: '', tokenApi: '' };

  /* ------------------------------ 渲染 ------------------------------ */

  function paintProfile() {
    const name = (profile && profile.nickname) || '未登录';
    $('accName').textContent = name;

    const av = $('avatar');
    av.textContent = '';
    if (profile && profile.avatar && /^https?:\/\//.test(profile.avatar)) {
      const img = document.createElement('img');
      img.src = profile.avatar;
      img.alt = '';
      av.appendChild(img);
    } else {
      av.textContent = name.slice(0, 1) || '课';
    }

    const kind = profile && profile.kind;
    if (kind === 'wechat') $('accSub').textContent = '已用微信登录' + (profile.openid ? '（openid ' + String(profile.openid).slice(0, 8) + '…）' : '');
    else if (kind === 'local') $('accSub').textContent = '本机昵称（仅存在这台电脑）';
    else $('accSub').textContent = '用微信登录，或先在本机留个昵称';

    $('btnLogout').hidden = !profile;
    $('btnWechat').textContent = profile && profile.kind === 'wechat' ? '重新登录' : '微信登录';
  }

  function paintWechatForm() {
    $('wxAppId').value = wechat.appId || '';
    $('wxRedirect').value = wechat.redirect || '';
    $('wxTokenApi').value = wechat.tokenApi || '';
  }

  function paintSettings() {
    storageGet(['ch_settings']).then((o) => {
      const s = (o && o.ch_settings) || {};
      $('infoVersion').textContent = 'v' + ((chrome.runtime.getManifest && chrome.runtime.getManifest().version) || '1.4.0');
      $('infoProvider').textContent = PROVIDER_LABEL[s.provider] || s.provider || '未选择';
      $('infoModel').textContent = s.apiModel || '未填写';
      const quiz = s.quiz || {};
      $('infoQuiz').textContent = quiz.autoAnswer === false ? '关闭' : '开启';
      $('infoSubmit').textContent = quiz.autoSubmit ? '开启' : '关闭';
    });
  }

  /* ------------------------------ 微信 ------------------------------ */

  function qrUrl(appId, redirect) {
    const state = Math.random().toString(36).slice(2, 8);
    return (
      'https://open.weixin.qq.com/connect/qrconnect?appid=' +
      encodeURIComponent(appId) +
      '&redirect_uri=' +
      encodeURIComponent(redirect) +
      '&response_type=code&scope=snsapi_login&state=' +
      state +
      '#wechat_redirect'
    );
  }

  async function saveWechat() {
    wechat = {
      appId: $('wxAppId').value.trim(),
      redirect: $('wxRedirect').value.trim(),
      tokenApi: $('wxTokenApi').value.trim()
    };
    await storageSet({ ch_wechat: wechat });
    if (wechat.appId && wechat.redirect) msg($('wxMsg'), '已保存微信登录配置', 'ok');
    else msg($('wxMsg'), 'AppID 和授权回调地址都填上才能扫码登录', 'wait');
  }

  function startWechat() {
    const appId = $('wxAppId').value.trim();
    const redirect = $('wxRedirect').value.trim();
    if (!appId || !redirect) {
      msg($('wxMsg'), '先填 AppID 和授权回调地址', 'err');
      $('wxAppId').focus();
      return;
    }
    const url = qrUrl(appId, redirect);
    try {
      chrome.tabs.create({ url });
      msg($('wxMsg'), '已打开微信扫码页，授权后把回调地址里的 code 贴到下面', 'wait');
    } catch (e) {
      msg($('wxMsg'), '打开失败：' + e.message, 'err');
    }
  }

  async function finishWechat() {
    const code = $('wxCode').value.trim();
    if (!code) {
      msg($('wxMsg'), '先把回调地址里的 code 贴进来', 'err');
      $('wxCode').focus();
      return;
    }
    const api = $('wxTokenApi').value.trim();
    if (!api) {
      // 没有服务端：只记住 code，等以后配置了接口再换
      profile = { kind: 'wechat', nickname: '微信用户', openid: '', avatar: '', code, ts: Date.now() };
      await storageSet({ ch_profile: profile });
      paintProfile();
      msg($('wxMsg'), '已收到 code。要显示真实昵称头像，还需填「换取信息接口」', 'wait');
      return;
    }
    msg($('wxMsg'), '正在换取用户信息…', 'wait');
    try {
      const resp = await fetch(api, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code })
      });
      const text = await resp.text();
      let data = null;
      try {
        data = JSON.parse(text);
      } catch (e) {
        throw new Error('接口返回的不是 JSON：' + text.slice(0, 100));
      }
      if (!resp.ok) throw new Error('HTTP ' + resp.status + ' ' + text.slice(0, 100));
      profile = {
        kind: 'wechat',
        nickname: data.nickname || data.nickName || '微信用户',
        avatar: data.avatar || data.headimgurl || '',
        openid: data.openid || '',
        unionid: data.unionid || '',
        ts: Date.now()
      };
      await storageSet({ ch_profile: profile, ch_wechat: { appId: $('wxAppId').value.trim(), redirect: $('wxRedirect').value.trim(), tokenApi: api } });
      paintProfile();
      msg($('wxMsg'), '微信登录成功', 'ok');
    } catch (e) {
      msg($('wxMsg'), '失败：' + ((e && e.message) || e), 'err');
    }
  }

  /* ------------------------------ 本机 ------------------------------ */

  async function saveLocal() {
    const name = $('localName').value.trim();
    if (!name) {
      msg($('localMsg'), '先写个昵称', 'err');
      $('localName').focus();
      return;
    }
    profile = { kind: 'local', nickname: name.slice(0, 24), avatar: '', ts: Date.now() };
    await storageSet({ ch_profile: profile });
    paintProfile();
    msg($('localMsg'), '已保存', 'ok');
  }

  async function logout() {
    profile = null;
    await storageRemove(PROFILE_KEY);
    paintProfile();
    msg($('localMsg'), '已退出登录', 'ok');
    msg($('wxMsg'), '', '');
  }

  /* ------------------------------ 启动 ------------------------------ */

  async function boot() {
    const o = await storageGet([PROFILE_KEY, WECHAT_KEY]);
    profile = o[PROFILE_KEY] || null;
    wechat = o[WECHAT_KEY] || { appId: '', redirect: '', tokenApi: '' };
    paintProfile();
    paintWechatForm();
    paintSettings();
    if (profile && profile.kind === 'local' && profile.nickname) $('localName').value = profile.nickname;

    $('btnSaveWx').addEventListener('click', saveWechat);
    $('btnStartWx').addEventListener('click', startWechat);
    $('btnFinishWx').addEventListener('click', finishWechat);
    $('btnWechat').addEventListener('click', startWechat);
    $('btnSaveLocal').addEventListener('click', saveLocal);
    $('btnLocalFocus').addEventListener('click', () => {
      $('localName').focus();
      $('localName').scrollIntoView({ block: 'center' });
    });
    $('btnLogout').addEventListener('click', logout);
    $('btnOptions').addEventListener('click', () => chrome.runtime.openOptionsPage());
    $('btnOptionsTop').addEventListener('click', () => chrome.runtime.openOptionsPage());
    $('btnClose').addEventListener('click', () => window.close());
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();
