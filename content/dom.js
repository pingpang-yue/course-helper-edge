/* ============================================================
 * 课程助手 - DOM 工具层
 * 所有"点一下 / 填个值"的动作都集中在这里，方便统一处理
 * 各类前端框架（Vue/React/原生）不同的事件监听方式
 * ============================================================ */
(function () {
  'use strict';
  const CH = window.__COURSE_HELPER__;
  const D = (CH.dom = {});

  /** 元素是否真正可见（不看 OCR，只看盒模型与样式） */
  D.visible = function (el) {
    if (!el || el.nodeType !== 1) return false;
    if (!el.getClientRects().length) return false;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') return false;
    if (parseFloat(cs.opacity || '1') < 0.05) return false;
    if (el.getAttribute('aria-hidden') === 'true') return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    return true;
  };

  /** 取元素文本（归一化后的 textContent，比 innerText 稳） */
  D.txt = function (el) {
    if (!el) return '';
    return CH.norm(el.textContent || '');
  };

  /** 元素是否被禁用（原生 disabled / aria-disabled / 常见灰化 class） */
  D.disabled = function (el) {
    if (!el) return true;
    if (el.disabled === true) return true;
    if (el.getAttribute && el.getAttribute('aria-disabled') === 'true') return true;
    const cls = (el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className) || '';
    if (typeof cls === 'string' && /(^|[\s_-])(disabled|is-disabled|ban|forbid)([\s_-]|$)/i.test(cls)) return true;
    return false;
  };

  /**
   * 模拟一次"真人级"点击：pointer + mouse 全序列，兼容几乎所有框架。
   * 注意：只调用一次原生 el.click()，绝不再手工 dispatch click，
   * 否则 label / checkbox 会被激活两次 —— 勾上又被取消。
   */
  D.click = function (el) {
    if (!el || !el.dispatchEvent) return false;
    try {
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const base = {
        bubbles: true,
        cancelable: true,
        composed: true,
        view: window,
        clientX: cx,
        clientY: cy,
        screenX: cx,
        screenY: cy,
        button: 0,
        buttons: 1
      };
      const fire = (Ctor, type, extra) => {
        try {
          el.dispatchEvent(new Ctor(type, Object.assign({}, base, extra || {})));
        } catch (e) {
          /* 某些环境不支持 PointerEvent，忽略 */
        }
      };
      if (window.PointerEvent) {
        fire(PointerEvent, 'pointerover');
        fire(PointerEvent, 'pointerenter', { bubbles: false });
        fire(PointerEvent, 'pointerdown');
        fire(PointerEvent, 'pointerup', { buttons: 0 });
      }
      fire(MouseEvent, 'mouseover');
      fire(MouseEvent, 'mouseenter', { bubbles: false });
      fire(MouseEvent, 'mousedown');
      fire(MouseEvent, 'mouseup', { buttons: 0 });
      if (typeof el.click === 'function') {
        try {
          el.click();
        } catch (e) {
          /* ignore */
        }
      }
      return true;
    } catch (e) {
      return false;
    }
  };

  /** 设置输入框的值（绕过 React/Vue 的受控组件拦截） */
  D.setValue = function (el, value) {
    if (!el) return false;
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value');
    try {
      el.focus();
      if (setter && setter.set) setter.set.call(el, value);
      else el.value = value;
    } catch (e) {
      el.value = value;
    }
    ['input', 'change', 'blur'].forEach((t) => {
      el.dispatchEvent(new Event(t, { bubbles: true, composed: true }));
    });
    try {
      el.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: 'a' }));
    } catch (e) {
      /* ignore */
    }
    return el.value === value;
  };

  /** 向上爬：返回第一个满足条件的祖先（含自身） */
  D.climb = function (el, fn, maxDepth) {
    let cur = el;
    let i = 0;
    while (cur && cur.nodeType === 1) {
      if (fn(cur)) return cur;
      cur = cur.parentElement;
      if (maxDepth && ++i > maxDepth) break;
    }
    return null;
  };

  /** 最近公共祖先 */
  D.commonAncestor = function (nodes) {
    if (!nodes || !nodes.length) return null;
    let cur = nodes[0];
    while (cur) {
      if (nodes.every((n) => cur.contains(n))) return cur;
      cur = cur.parentElement;
    }
    return null;
  };

  /**
   * 按可见文本找可点击元素
   * @param {string[]} texts 精确或包含匹配的文本
   * @param {object} opt { exact:boolean, maxLen:number, root:Element }
   */
  D.byText = function (texts, opt) {
    opt = opt || {};
    const root = opt.root || document.body;
    if (!root) return [];
    const maxLen = opt.maxLen || 24;
    const want = texts.map((t) => CH.oneline(t));
    const hits = [];
    const cands = root.querySelectorAll(
      'button,a,[role="button"],input[type="button"],input[type="submit"],span,div,li,p,label,i,em,strong'
    );
    for (const el of cands) {
      const t = CH.oneline(el.textContent || '');
      if (!t || t.length > maxLen) continue;
      const hit = want.some((w) => (opt.exact ? t === w : t.includes(w)));
      if (!hit) continue;
      if (D.disabled(el)) continue;
      if (!D.visible(el)) continue;
      hits.push(el);
    }
    // 取最内层：过滤掉包含其它命中项的祖先
    return hits.filter((el) => !hits.some((o) => o !== el && el.contains(o)));
  };

  /** 在指定文本集合里点第一个能点的，返回被点的元素 */
  D.clickByText = function (texts, opt) {
    const list = D.byText(texts, opt);
    for (const el of list) {
      if (D.click(el)) return el;
    }
    return null;
  };

  /** 等待条件成立 */
  D.waitFor = async function (fn, timeout, interval) {
    const step = interval || 200;
    const end = Date.now() + (timeout || 8000);
    while (Date.now() < end) {
      let v = false;
      try {
        v = fn();
      } catch (e) {
        v = false;
      }
      if (v) return v;
      await CH.sleep(step);
    }
    return false;
  };

  /**
   * 深度遍历：把 Shadow DOM 里的元素也一起交出来。
   * 有的播放器把弹题放进自定义元素的影子树里，普通 querySelectorAll 完全看不到。
   */
  D.walkAll = function (visit) {
    const walk = (root, depth) => {
      if (!root || depth > 6) return;
      let all;
      try {
        all = root.querySelectorAll('*');
      } catch (e) {
        return;
      }
      for (const el of all) {
        try {
          visit(el);
        } catch (e) {
          /* 单个元素出错不影响整体 */
        }
      }
      for (const el of all) if (el.shadowRoot) walk(el.shadowRoot, depth + 1);
    };
    walk(document, 0);
  };

  /**
   * 清掉选项文本前面的图标字形：
   * iconfont 私用区字符、方框/圆点符号、空白。留着它「A、」就匹配不上了。
   */
  D.cleanLead = function (t) {
    return String(t == null ? '' : t)
      .replace(/[\ue000-\uf8ff]/g, '')
      .replace(/^[\s\u200b-\u200f☐☑□■▢▣◻◼◯○●✓✔✗✘·•_]+/, '');
  };

  /** 点击后判断是否出现了选中态 */
  D.markSelected = function (el) {
    if (!el) return false;
    const CLASS_RE = /(^|[\s_-])(active|selected|checked|chosen|cur|current|on|sel|is-checked|radio-checked|zx_sel)([\s_-]|$)/i;
    const clsOf = (p) => (typeof p.className === 'string' ? p.className : (p.getAttribute && p.getAttribute('class')) || '');
    const selfMarked = (p, deep) => {
      if (CLASS_RE.test(clsOf(p))) return true;
      if (p.getAttribute && (p.getAttribute('aria-checked') === 'true' || p.getAttribute('aria-selected') === 'true' || p.getAttribute('aria-pressed') === 'true')) return true;
      if (!deep) return false;
      try {
        if (p.querySelector) {
          if (p.querySelector('input:checked')) return true;
          if (p.querySelector('[aria-checked="true"],[aria-selected="true"]')) return true;
          // 选中态有时加在行内的小元素上（如圆圈/对勾图标）
          const kids = p.querySelectorAll('[class]');
          for (let i = 0; i < kids.length && i < 12; i++) {
            if (CLASS_RE.test(clsOf(kids[i]))) return true;
          }
        }
      } catch (e) {
        /* 选择器异常时忽略 */
      }
      return false;
    };

    const rowLen = CH.oneline(el.textContent || '').length;
    let p = el;
    for (let depth = 0; p && depth < 3; depth++, p = p.parentElement) {
      if (depth === 0) {
        if (selfMarked(p, true)) return true;
        continue;
      }
      // 只向上看「单个选项的包装层」：多出来的文字很少。
      // 到了选项列表 / 题块层就停 —— 很多平台给当前题块加 active/current，爬上去会把整题选项都误判成已选中。
      const extra = CH.oneline(p.textContent || '').length - rowLen;
      if (extra > 8) break;
      if (selfMarked(p, false)) return true;
    }
    return false;
  };
})();
