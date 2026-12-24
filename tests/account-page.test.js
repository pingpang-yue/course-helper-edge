/* 个人主页：本机昵称、微信登录两步流程、配置概览 */
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { createAssert } = require('./helpers');

const ok = createAssert();
const ROOT = path.join(__dirname, '..');
const HTML = fs.readFileSync(path.join(ROOT, 'pages', 'account.html'), 'utf8');
const SRC = fs.readFileSync(path.join(ROOT, 'pages', 'account.js'), 'utf8');

function makeStorage(seed) {
  const data = Object.assign({}, seed || {});
  return {
    data,
    api: {
      get: (keys, cb) => {
        const out = {};
        const list = typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : keys && Object.keys(keys);
        (list || []).forEach((k) => {
          if (Object.prototype.hasOwnProperty.call(data, k)) out[k] = data[k];
        });
        cb(out);
      },
      set: (obj, cb) => {
        Object.assign(data, obj);
        if (cb) cb();
      },
      remove: (key, cb) => {
        delete data[key];
        if (cb) cb();
      }
    }
  };
}

function boot(seed) {
  const dom = new JSDOM(HTML, { url: 'chrome-extension://abc/account.html', runScripts: 'outside-only' });
  const w = dom.window;
  const store = makeStorage(seed);
  const tabs = [];
  let optionsOpened = 0;
  w.chrome = {
    storage: { local: store.api },
    runtime: {
      getManifest: () => ({ version: '1.4.0' }),
      openOptionsPage: () => {
        optionsOpened++;
      }
    },
    tabs: { create: (o) => tabs.push(o) }
  };
  w.eval(SRC);
  return { w, d: w.document, store, tabs, optionsOpened: () => optionsOpened };
}

const wait = () => new Promise((r) => setTimeout(r, 40));

(async () => {
  console.log('\n== 个人主页 ==');

  // 结构完整性：account.js 引用的每个 id 都要在 HTML 里
  const IDS = [
    'avatar', 'accName', 'accSub', 'btnWechat', 'btnLocalFocus', 'btnLogout',
    'wxAppId', 'wxRedirect', 'wxTokenApi', 'btnSaveWx', 'btnStartWx', 'wxMsg',
    'wxCode', 'btnFinishWx', 'localName', 'btnSaveLocal', 'localMsg',
    'infoVersion', 'infoProvider', 'infoModel', 'infoQuiz', 'infoSubmit',
    'btnOptions', 'btnOptionsTop', 'btnClose'
  ];
  const E = boot({ ch_settings: { provider: 'deepseek', apiModel: 'deepseek-chat', quiz: { autoAnswer: true, autoSubmit: true } } });
  const missing = IDS.filter((id) => !E.d.getElementById(id));
  ok.eq(missing, [], 'HTML 包含 account.js 引用的全部节点');
  ok(E.d.querySelectorAll('script[src="account.js"]').length === 1, '页面加载 account.js');

  await wait();
  ok.eq(E.d.getElementById('accName').textContent, '未登录', '初始未登录');
  ok(E.d.getElementById('btnLogout').hidden === true, '未登录时隐藏退出按钮');
  ok.eq(E.d.getElementById('infoVersion').textContent, 'v1.4.0', '显示当前版本');
  ok.eq(E.d.getElementById('infoProvider').textContent, 'DeepSeek', '显示服务商');
  ok.eq(E.d.getElementById('infoModel').textContent, 'deepseek-chat', '显示模型');
  ok.eq(E.d.getElementById('infoSubmit').textContent, '开启', '显示自动交卷状态');
  ok.eq(E.d.getElementById('infoQuiz').textContent, '开启', '显示自动答题状态');

  // 微信登录：没填 AppID 就点，要拦住
  E.d.getElementById('btnStartWx').click();
  await wait();
  ok.contains(E.d.getElementById('wxMsg').textContent, 'AppID', '缺 AppID 时给出提示');
  ok.eq(E.tabs.length, 0, '缺配置不打开微信页');

  // 填好再点：打开扫码页
  E.d.getElementById('wxAppId').value = 'wx1234567890abcdef';
  E.d.getElementById('wxRedirect').value = 'https://example.com/wechat/callback';
  E.d.getElementById('wxCode').value = 'CODE_FROM_CALLBACK';
  E.d.getElementById('btnStartWx').click();
  await wait();
  ok.eq(E.tabs.length, 1, '打开微信扫码页');
  const url = E.tabs[0].url || '';
  ok.contains(url, 'open.weixin.qq.com/connect/qrconnect', '地址是微信扫码授权页');
  ok.contains(url, 'appid=wx1234567890abcdef', '带上 AppID');
  ok.contains(url, 'scope=snsapi_login', '使用网站应用扫码 scope');

  // 保存配置落盘
  E.d.getElementById('btnSaveWx').click();
  await wait();
  ok(!!E.store.data.ch_wechat && E.store.data.ch_wechat.appId === 'wx1234567890abcdef', '微信配置写入 storage');

  // 无换取接口时：收到 code 也能登录成本地微信用户
  E.d.getElementById('btnFinishWx').click();
  await wait();
  ok.eq(E.d.getElementById('accName').textContent, '微信用户', '拿到 code 后进入已登录态');
  ok.contains(E.d.getElementById('wxMsg').textContent, '换取信息接口', '提示补配置才能显示真实昵称');
  ok.eq(E.d.getElementById('btnLogout').hidden, false, '登录后出现退出按钮');

  // 退出
  E.d.getElementById('btnLogout').click();
  await wait();
  ok.eq(E.d.getElementById('accName').textContent, '未登录', '退出后回到未登录');
  ok.eq(E.store.data.ch_profile, undefined, '退出清掉本地资料');

  // 本机登录
  E.d.getElementById('localName').value = '小王';
  E.d.getElementById('btnSaveLocal').click();
  await wait();
  ok.eq(E.d.getElementById('accName').textContent, '小王', '本机昵称生效');
  ok.eq(E.d.getElementById('avatar').textContent, '小', '头像取昵称首字');
  ok.eq(E.store.data.ch_profile.kind, 'local', '本机登录类型为 local');
  ok.contains(E.d.getElementById('accSub').textContent, '本机', '副标题说明本机登录');

  // 打开设置
  E.d.getElementById('btnOptions').click();
  ok.eq(E.optionsOpened(), 1, '打开设置页');

  // 已有微信资料时启动即渲染
  const F = boot({ ch_profile: { kind: 'wechat', nickname: '阿豆', avatar: 'https://x.test/a.png', openid: 'o1234567890' } });
  await wait();
  ok.eq(F.d.getElementById('accName').textContent, '阿豆', '读取已有微信资料');
  ok.eq(F.d.getElementById('avatar').querySelectorAll('img').length, 1, '有头像 URL 时渲染图片');
  ok.contains(F.d.getElementById('accSub').textContent, '微信', '副标题标明微信登录');

  const s = ok.summary();
  process.exitCode = s.fail ? 1 : 0;
})().catch((e) => {
  console.error('测试崩溃：', e);
  process.exitCode = 1;
});
