/* ============================================================
 * 课程助手 - 超星 font-cxsecret 字体加密本地解密
 *
 * 原理：超星把题干/选项的汉字换成随机汉字码点，再用自定义字体把字形
 * 画回原字。字体文件仍内嵌在页面 <style> 的 base64 里，因此可以：
 *   1. 用 Typr.js 解析内嵌字体，取出每个码点的字形轮廓路径；
 *   2. 对 JSON.stringify(path) 做 MD5，取后 8 位作为字形指纹；
 *   3. 用指纹到 OCS 公开映射表反查原字（离线打包在 assets/）；
 *   4. 只替换 .font-cxsecret 容器内的文字，并移除该类避免二次映射。
 *
 * 字体解析 / MD5 来自 MIT 协议的 Typr.js 与 blueimp-md5，
 * 打包在 content/vendor/font-libs.js；映射表来自 cdn.ocsjs.com。
 * ============================================================ */
(function () {
  'use strict';
  const CH = window.__COURSE_HELPER__;
  if (!CH) return;

  const CJK_START = 0x4e00;
  const CJK_END = 0x9fff;
  let tablePromise = null;
  const mapCache = new Map(); // data 指纹 → 解密 Map（char → 原字）

  function tableUrl() {
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL) {
        return chrome.runtime.getURL('assets/ocs-font-table.json');
      }
    } catch (e) {
      /* ignore */
    }
    return '';
  }

  function loadTable() {
    if (tablePromise) return tablePromise;
    tablePromise = (async () => {
      const url = tableUrl();
      if (!url || typeof fetch !== 'function') return {};
      try {
        const r = await fetch(url);
        if (!r || !r.ok) return {};
        return await r.json();
      } catch (e) {
        return {};
      }
    })();
    return tablePromise;
  }

  /* ------------------------- 字体提取 ------------------------- */

  /** 从页面 <style> 里找出 font-cxsecret 的 @font-face，返回 {base64} / {url} */
  function extractFontSource(doc) {
    const d = doc || document;
    let styles = [];
    try {
      styles = Array.from(d.querySelectorAll('style'));
    } catch (e) {
      return null;
    }
    for (const st of styles) {
      const css = st.textContent || '';
      if (!/font-cxsecret/i.test(css)) continue;
      const re = /@font-face\s*\{([^}]*)\}/gi;
      let m;
      while ((m = re.exec(css))) {
        const block = m[1];
        if (!/font-family\s*:\s*['"]?font-cxsecret['"]?/i.test(block)) continue;
        const b64m = /base64\s*,\s*([^'")\s;]+)/i.exec(block);
        if (b64m && b64m[1]) return { base64: b64m[1].replace(/\s+/g, '') };
        const um = /url\(\s*['"]?([^'")]+)['"]?\s*\)/i.exec(block);
        if (um && um[1] && !/^data:/i.test(um[1])) {
          try {
            return { url: new URL(um[1], d.baseURI || location.href).href };
          } catch (e) {
            return { url: um[1] };
          }
        }
      }
    }
    return null;
  }

  function base64ToBytes(b64) {
    const bin = window.atob(String(b64 || '').replace(/\s+/g, ''));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  /** 校验字体头：TrueType / OpenType CFF / TTC，Typr 只认这几种 */
  function validFontHead(bytes) {
    if (!bytes || bytes.length < 12) return false;
    const v = ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0;
    return v === 0x00010000 || v === 0x4f54544f /* OTTO */ || v === 0x74746366 /* ttcf */;
  }

  async function loadFontBytes(source) {
    if (!source) return null;
    try {
      if (source.base64) {
        const bytes = base64ToBytes(source.base64);
        return validFontHead(bytes) ? bytes : null;
      }
      if (source.url && typeof fetch === 'function') {
        const r = await fetch(source.url);
        if (!r || !r.ok) return null;
        const bytes = new Uint8Array(await r.arrayBuffer());
        return validFontHead(bytes) ? bytes : null;
      }
    } catch (e) {
      return null;
    }
    return null;
  }

  /* ------------------------- 指纹映射 ------------------------- */

  /**
   * 解析字体并构建「密文码点 → 原字」映射。
   * @param {Uint8Array} bytes 字体二进制
   * @param {Object} table 指纹 → 原字码点（十进制）
   * @returns {Map<string,string>}
   */
  function buildMap(bytes, table) {
    const out = new Map();
    if (!bytes || !table || !window.Typr || !window.Typr.U || typeof window.md5 !== 'function') return out;
    let font = null;
    try {
      const parsed = window.Typr.parse(bytes);
      font = Array.isArray(parsed) ? parsed[0] : parsed;
    } catch (e) {
      return out;
    }
    if (!font) return out;
    for (let cp = CJK_START; cp <= CJK_END; cp++) {
      let gid = 0;
      try {
        gid = window.Typr.U.codeToGlyph(font, cp);
      } catch (e) {
        continue;
      }
      if (!gid) continue;
      let fp = '';
      try {
        fp = window.md5(JSON.stringify(window.Typr.U.glyphToPath(font, gid))).slice(24);
      } catch (e) {
        continue;
      }
      const orig = Number(table[fp]);
      if (Number.isInteger(orig) && orig >= CJK_START && orig <= CJK_END) {
        out.set(String.fromCharCode(cp), String.fromCharCode(orig));
      }
    }
    return out;
  }

  /** 纯函数：按映射表替换字符串里的密文字符 */
  function decryptText(text, map) {
    const s = String(text || '');
    if (!map || !map.size || !s) return s;
    let out = '';
    let changed = false;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      const rep = map.get(c);
      if (rep) {
        out += rep;
        changed = true;
      } else {
        out += c;
      }
    }
    return changed ? out : s;
  }

  function decryptTree(root, map) {
    let chars = 0;
    let nodes = 0;
    const doc = root.ownerDocument || document;
    let walker;
    try {
      walker = doc.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */, null);
    } catch (e) {
      return { chars: 0, nodes: 0 };
    }
    let node = walker.nextNode();
    while (node) {
      const raw = node.nodeValue || '';
      if (raw) {
        let out = '';
        let changed = false;
        for (let i = 0; i < raw.length; i++) {
          const c = raw[i];
          const rep = map.get(c);
          if (rep) {
            out += rep;
            changed = true;
            chars++;
          } else {
            out += c;
          }
        }
        if (changed) {
          node.nodeValue = out;
          nodes++;
        }
      }
      node = walker.nextNode();
    }
    return { chars, nodes };
  }

  function logOnce(doc, key, level, text) {
    try {
      if (!doc[key]) {
        doc[key] = true;
        if (CH.log) CH.log(level, text);
      }
    } catch (e) {
      /* ignore */
    }
  }

  /**
   * 解密当前文档中所有 .font-cxsecret 容器内的文字。
   * 解密成功后移除 font-cxsecret 类，页面本身也会显示为正常文字。
   * opts.bytes / opts.table 可注入，供离线单测使用。
   * @returns {Promise<{ok:boolean, chars:number, nodes:number, mapSize:number, reason?:string}>}
   */
  async function decryptDocument(doc, opts) {
    const o = opts || {};
    const d = doc || (typeof document !== 'undefined' ? document : null);
    if (!d) return { ok: false, chars: 0, nodes: 0, mapSize: 0, reason: 'no-document' };

    let roots = [];
    try {
      roots = Array.from(d.querySelectorAll('.font-cxsecret'));
    } catch (e) {
      roots = [];
    }
    // 没有待解密元素：直接返回，不加载映射表
    if (!roots.length) return { ok: true, chars: 0, nodes: 0, mapSize: 0, reason: 'no-target' };

    let bytes = o.bytes || null;
    let cacheKey = '';
    if (!bytes) {
      const source = extractFontSource(d);
      if (!source) {
        logOnce(d, '__chFontWarnLogged', 'warn', '检测到 .font-cxsecret 类，但页面未找到内嵌的 font-cxsecret 字体（可能是外链字体或仍在使用旧缓存）。');
        return { ok: false, chars: 0, nodes: 0, mapSize: 0, reason: 'no-font' };
      }
      cacheKey = source.base64
        ? 'b64:' + source.base64.length + ':' + source.base64.slice(0, 64)
        : 'url:' + source.url;
      bytes = await loadFontBytes(source);
      if (!bytes) {
        logOnce(d, '__chFontWarnLogged', 'warn', '已找到 font-cxsecret 字体声明，但字体数据无法解析（可能不是内嵌 base64 或格式不支持）。');
        return { ok: false, chars: 0, nodes: 0, mapSize: 0, reason: 'bad-font' };
      }
    }

    let map = null;
    if (cacheKey && mapCache.has(cacheKey)) {
      map = mapCache.get(cacheKey);
    } else {
      const table = o.table || (await loadTable());
      map = buildMap(bytes, table);
      if (cacheKey && map.size) mapCache.set(cacheKey, map);
    }
    if (!map || !map.size) {
      logOnce(d, '__chFontWarnLogged', 'warn', '已解析 font-cxsecret 字体，但映射表未命中（映射表未加载或超星更换了字体），将依赖模型/视觉兜底。');
      return { ok: false, chars: 0, nodes: 0, mapSize: 0, reason: 'empty-map' };
    }

    let chars = 0;
    let nodes = 0;
    for (const el of roots) {
      if (!el.classList || !el.classList.contains('font-cxsecret')) continue;
      const r = decryptTree(el, map);
      chars += r.chars;
      nodes += r.nodes;
      // 解密后的文字不能再套 font-cxsecret 字体，否则视觉上会再次错位
      el.classList.remove('font-cxsecret');
      try {
        el.querySelectorAll('.font-cxsecret').forEach((n) => n.classList.remove('font-cxsecret'));
      } catch (e) {
        /* ignore */
      }
    }
    const res = { ok: true, chars, nodes, mapSize: map.size };
    if (chars > 0) {
      logOnce(
        d,
        '__chFontDecryptLogged',
        'ok',
        '检测到超星字体加密：已本地解密 ' + chars + ' 个字符（字体映射），文本可直接识别，无需视觉兜底'
      );
    }
    return res;
  }

  CH.fontCipher = {
    extractFontSource,
    base64ToBytes,
    validFontHead,
    buildMap,
    decryptText,
    decryptDocument,
    _loadTable: loadTable
  };
})();