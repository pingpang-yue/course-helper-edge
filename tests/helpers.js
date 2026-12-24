/* 测试辅助：搭一个 jsdom 环境，把 content 脚本按真实顺序注入 */
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const CONTENT_DIR = path.join(__dirname, '..', 'content');

function makeEnv(html, opts) {
  opts = opts || {};
  const dom = new JSDOM('<!DOCTYPE html><html><head></head><body>' + html + '</body></html>', {
    url: opts.url || 'https://course.example.com/learn/chapter-1',
    pretendToBeVisual: true,
    runScripts: 'outside-only'
  });
  const w = dom.window;

  // jsdom 不排版：把盒模型打桩，否则所有元素都会被判定为不可见
  const RECT = { width: 120, height: 24, top: 0, left: 0, right: 120, bottom: 24, x: 0, y: 0 };
  w.Element.prototype.getClientRects = function () {
    return [{ width: 120, height: 24, top: 0, left: 0, right: 120, bottom: 24 }];
  };
  w.Element.prototype.getBoundingClientRect = function () {
    return Object.assign({ toJSON() {} }, RECT);
  };
  if (!w.CSS) w.CSS = {};
  if (!w.CSS.escape) {
    w.CSS.escape = (s) => String(s).replace(/[^a-zA-Z0-9_\u00a0-\uffff-]/g, (c) => '\\' + c);
  }

  const files = opts.files || ['shared.js', 'dom.js', 'quiz.js'];
  for (const f of files) {
    const code = fs.readFileSync(path.join(CONTENT_DIR, f), 'utf8');
    w.eval(code);
  }

  const CH = w.__COURSE_HELPER__;
  if (CH) {
    // 测试里没有 chrome.storage，直接给一份默认设置
    CH.state.settings = CH.deepMerge(CH.DEFAULTS, {});
    CH.state.enabled = true;
  }
  return { dom, window: w, document: w.document, CH };
}

/* 极简断言器 */
function createAssert() {
  const state = { pass: 0, fail: 0, fails: [] };
  const ok = (cond, name, extra) => {
    if (cond) {
      state.pass++;
      console.log('  PASS  ' + name);
    } else {
      state.fail++;
      state.fails.push(name + (extra ? ' :: ' + extra : ''));
      console.log('  FAIL  ' + name + (extra ? '  << ' + extra : ''));
    }
  };
  ok.eq = (actual, expected, name) => {
    const a = JSON.stringify(actual);
    const e = JSON.stringify(expected);
    ok(a === e, name, 'got ' + a + ' want ' + e);
  };
  ok.contains = (haystack, needle, name) => {
    ok(String(haystack || '').indexOf(needle) >= 0, name, 'got "' + String(haystack || '').slice(0, 120) + '"');
  };
  ok.summary = () => {
    console.log('  ---- 通过 ' + state.pass + ' / 失败 ' + state.fail + ' ----');
    return state;
  };
  return ok;
}

module.exports = { makeEnv, createAssert };
