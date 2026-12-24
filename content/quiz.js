/* ============================================================
 * 课程助手 - 答题模块
 * 题目识别走三条并行策略：
 *   A. 原生 radio / checkbox 分组
 *   B. 纯 div 选项（按 A./B./C. 字母前缀聚类）
 *   C. 页面里直接写死的「正确答案：X」
 * 识别出的题目交给 background 调大模型，再按题型回填
 *
 * 多选题是重点：题型判定 → 答案归一 → 逐项回填 → 读回校验 → 失败重试
 * ============================================================ */
(function () {
  'use strict';
  const CH = window.__COURSE_HELPER__;
  const D = CH.dom;
  const Q = (CH.quiz = {});

  const answered = new Set(); // 已处理过的题目 hash
  Q.answered = answered;
  const warnedOnce = new Set();

  /** 判断题词汇 */
  const JUDGE_TRUE = ['正确', '对', '是', '√', 'T', 'True', 'true', '正确的'];
  const JUDGE_FALSE = ['错误', '错', '否', '×', 'F', 'False', 'false', '错误的'];
  const JUDGE_ALL = JUDGE_TRUE.concat(JUDGE_FALSE);

  const OPT_PREFIX = /^\s*[(（【\[]?\s*([A-Ha-h])\s*[)）】\]]?\s*[.、．。:：)）]\s*/;
  const OPT_PREFIX_LOOSE = /^\s*([A-H])\s+/;

  const FILL_SEL = 'input[type="text"],input:not([type]),textarea,[contenteditable="true"]';

  /* 多选题线索：题干或页面标签里出现这些，基本可以认定是多选 */
  const MULTI_RE = /多\s*项?\s*选\s*择|多\s*选|不定项|多项选择|至少.{0,4}(两|2)\s*(项|个)|选出.{0,6}(全部|所有)|以下.{0,6}(哪些|哪几)/;
  /* 强单选线索：出现就不要再猜多选（"不属于""错误的是"是单选高频词） */
  const SINGLE_RE = /单\s*选|单项选择|唯一正确|最符合|最恰当|不属于|不正确|错误的是/;

  /* ------------------------------------------------------------------
   * 一、选项文本抽取
   * ------------------------------------------------------------------ */

  /** 从 input 找到它对应的 label 元素和文本 */
  function labelOf(input) {
    let labelEl = null;
    if (input.labels && input.labels.length) labelEl = input.labels[0];
    if (!labelEl && input.id) {
      try {
        labelEl = document.querySelector('label[for="' + CSS.escape(input.id) + '"]');
      } catch (e) {
        labelEl = null;
      }
    }
    if (!labelEl) labelEl = input.closest('label');
    if (!labelEl) {
      // 退化为"只管这一个 input 的容器"（超星/智慧树常见：div 包着 input + 文字）
      // 关键是允许选项文本很短（"对""错""1""2"），否则判断题会被判成普通单选
      let p = input.parentElement;
      for (let i = 0; i < 5 && p; i++) {
        const t = CH.oneline(p.textContent);
        const cnt = p.querySelectorAll('input,select,textarea').length;
        if (cnt === 1 && t && t.length <= 600) {
          labelEl = p;
          break;
        }
        if (cnt > 1) break; // 已经越过选项包装层，再往上就是整组选项了
        p = p.parentElement;
      }
    }
    const text = CH.oneline(labelEl ? labelEl.textContent : input.value || '');
    return { el: labelEl, text };
  }

  /** 从选项文本里剥离前缀字母 */
  function splitLetter(raw) {
    const s = CH.oneline(raw);
    let m = s.match(OPT_PREFIX);
    if (!m) m = s.match(OPT_PREFIX_LOOSE);
    // "A电气"：字母后直接跟中文（超星等平台字母和文字挤在一起）
    if (!m) m = s.match(/^\s*[(（【\[]?\s*([A-Ha-h])\s*(?=[\u4e00-\u9fff])/);
    if (m) return { key: m[1].toUpperCase(), text: CH.oneline(s.slice(m[0].length)) };
    return { key: '', text: s };
  }

  /* ------------------------------------------------------------------
   * 二、题目主干抽取
   * ------------------------------------------------------------------ */

  function isNoiseLine(line) {
    const t = CH.oneline(line);
    if (!t) return true;
    if (/^(单选|多选|判断|填空|简答|不定项)\s*题?$/.test(t)) return true;
    if (/^\(?\s*\d+(\.\d+)?\s*分\s*\)?$/.test(t)) return true;
    if (/^\d+\s*\/\s*\d+$/.test(t)) return true;
    if (/^(上一题|下一题|提交|交卷|收藏|标记)$/.test(t)) return true;
    return false;
  }

  /** 容器里长得像"题干"的子元素 */
  function pickStemBySelector(container) {
    const cands = container.querySelectorAll(
      '[class*="title"],[class*="stem"],[class*="subject"],[class*="question"],[class*="timu"],[class*="topic"]'
    );
    let best = null;
    let bestScore = 0;
    for (const el of cands) {
      const t = CH.oneline(el.textContent);
      if (t.length < 6 || t.length > 600) continue;
      // 题干里不应包含连续的多个选项字母
      const letterCount = (t.match(/[A-H][.、．]/g) || []).length;
      if (letterCount >= 2) continue;
      let score = t.length;
      if (/(title|stem|subject|question|timu|topic)/i.test(el.className + ' ' + el.id)) score += 40;
      if (el.querySelector('input,textarea')) score -= 200;
      if (score > bestScore) {
        bestScore = score;
        best = t;
      }
    }
    return best;
  }

  /** 用"容器全文 - 各选项文本"得到题干 */
  function pickStemByDiff(container, optionTexts) {
    let raw = CH.norm(container.innerText || container.textContent || '');
    for (const t of optionTexts) {
      if (!t) continue;
      const idx = raw.indexOf(t);
      if (idx >= 0) raw = raw.slice(0, idx) + '\n' + raw.slice(idx + t.length);
    }
    const lines = raw
      .split('\n')
      .map((l) => CH.oneline(l))
      .filter((l) => !isNoiseLine(l));
    const kept = [];
    for (const line of lines) {
      if (optionTexts.some((t) => t && line === t)) continue;
      if (/^[A-H][.、．:：)）]?\s*$/.test(line)) continue;
      kept.push(line);
    }
    let stem = kept.join(' ');
    if (stem.length > 600) stem = stem.slice(0, 600);
    return stem;
  }

  function extractStem(container, optionTexts) {
    let stem = pickStemBySelector(container);
    const diff = pickStemByDiff(container, optionTexts);
    if (!stem || stem.length < 6) stem = diff;
    else if (diff && diff.length > stem.length * 3 && stem.length < 15) stem = diff;
    return CH.oneline(stem || '').replace(/^\d+[.、．]\s*/, '');
  }

  /** 页面里写死的正确答案 */
  function findDomAnswer(container) {
    const t = CH.norm(container.innerText || container.textContent || '');
    const m =
      t.match(/正确答案\s*[:：]?\s*([A-H]{1,8})/) ||
      t.match(/参考答案\s*[:：]?\s*([A-H]{1,8})/) ||
      t.match(/答案\s*[:：]?\s*([A-H]{1,8})\b/);
    if (m) return m[1].split('');
    if (/正确答案\s*[:：]?\s*(正确|对|是|√)/.test(t)) return ['T'];
    if (/正确答案\s*[:：]?\s*(错误|错|否|×)/.test(t)) return ['F'];
    return null;
  }

  /**
   * 选项组容器向上扩张到"包含题干"的那一层。
   * 只用 commonAncestor 会停在选项外层（例如 div.options），题干就被漏掉了。
   * 扩张规则：上一级里没有掺进别的题目，且多出来的文字长度足够像一句题干。
   */
  function expandToStem(base, items, inputType, guard) {
    if (!base) return base;
    let c = base;
    const optLen = items.reduce((s, it) => s + (it.text || '').length, 0);
    for (let i = 0; i < 5; i++) {
      const p = c.parentElement;
      if (!p || p === document.body || p === document.documentElement) break;
      if (inputType) {
        const cnt = p.querySelectorAll('input[type="' + inputType + '"]').length;
        if (cnt > items.length) break; // 把隔壁题也吞进来了，停
      }
      if (guard && !guard(p)) break;
      const allLen = CH.oneline(p.textContent).length;
      c = p;
      if (allLen - optLen >= 6) break; // 多出来的这段就是题干
    }
    return c;
  }

  /** 统计容器里有几个"从 A 开始"的选项组（防止扩张时吞掉隔壁题） */
  function countAStarts(root) {
    const cands = root.querySelectorAll('li,div,p,span,label,dd,tr,td,a,section');
    const hits = [];
    for (const e of cands) {
      if (e.children.length > 6) continue;
      const t = CH.oneline(e.textContent);
      if (!/^[(（【\[]?\s*A\s*[)）】\]]?\s*[.、．。:：)）]/.test(t)) continue;
      hits.push(e);
    }
    return hits.filter((e) => !hits.some((o) => o !== e && o.contains(e))).length;
  }

  /**
   * 多选判定。很多平台把「多选题」写成一个题型标签，
   * 根本不在题干文本里，只靠题干正则一定会漏。
   */
  function detectMultiHint(container, stem) {
    const s = CH.oneline(stem || '');
    if (MULTI_RE.test(s)) return true; // "哪些""多选""不定项"在题干里，优先
    if (SINGLE_RE.test(s)) return false; // "最符合""不属于"这类，压住误判
    if (!container) return false;

    const scopes = [container];
    let p = container.parentElement;
    for (let i = 0; i < 2 && p && p !== document.body; i++, p = p.parentElement) scopes.push(p);
    for (const sc of scopes) {
      let n = 0;
      for (const el of sc.querySelectorAll('span,em,i,b,strong,label,div,p,li')) {
        if (++n > 140) break;
        if (el.children.length > 2) continue;
        const t = CH.oneline(el.textContent);
        if (!t || t.length > 8) continue; // 题型标签都很短
        if (MULTI_RE.test(t)) return true;
      }
    }
    return false;
  }

  /* ------------------------------------------------------------------
   * 三、策略 A：input[type=radio/checkbox]
   * ------------------------------------------------------------------ */

  function inputVisible(input) {
    if (D.visible(input)) return true;
    if (input.labels) {
      for (const l of input.labels) if (D.visible(l)) return true;
    }
    const p = input.parentElement;
    return !!(p && D.visible(p));
  }

  function scanInputs() {
    const inputs = Array.from(
      document.querySelectorAll('input[type="radio"], input[type="checkbox"]')
    ).filter((i) => inputVisible(i) && !D.disabled(i) && !i.closest('[data-ch-ignore]'));
    if (inputs.length < 2) return [];

    const groups = new Map(); // containerEl -> {type, items[], container}
    const claimed = new Set();

    // 1) 有 name 的按 name 分组
    const byName = new Map();
    for (const inp of inputs) {
      const n = inp.name;
      if (!n) continue;
      if (!byName.has(n)) byName.set(n, []);
      byName.get(n).push(inp);
    }
    for (const [, list] of byName) {
      if (list.length < 2) continue;
      const raw = D.commonAncestor(list);
      if (!raw) continue;
      const items = list.map((inp) => {
        claimed.add(inp);
        const { el, text } = labelOf(inp);
        const sp = splitLetter(text);
        return { key: sp.key, text: sp.text, el: el || inp, input: inp };
      });
      const type = list[0].type === 'checkbox' ? 'multi' : 'single';
      const container = expandToStem(raw, items, list[0].type);
      groups.set(container, { type, items, container });
    }

    // 2) 没有 name 的，按"最近的、含 ≥2 个同类 input 的祖先"聚类
    for (const inp of inputs) {
      if (claimed.has(inp)) continue;
      if (inp.name && byName.get(inp.name) && byName.get(inp.name).length > 1) continue;
      const sameType = (root) => root.querySelectorAll('input[type="' + inp.type + '"]').length;
      let c = inp.parentElement;
      let guard = 0;
      while (c && c !== document.body && sameType(c) < 2 && guard++ < 12) c = c.parentElement;
      if (!c || c === document.body) continue;
      if (sameType(c) > 10) continue; // 跨题了，放弃
      if (groups.has(c)) continue;
      const list = Array.from(c.querySelectorAll('input[type="' + inp.type + '"]')).filter(inputVisible);
      if (list.length < 2) continue;
      const items = list.map((x) => {
        claimed.add(x);
        const { el, text } = labelOf(x);
        const sp = splitLetter(text);
        return { key: sp.key, text: sp.text, el: el || x, input: x };
      });
      const container = expandToStem(c, items, inp.type);
      groups.set(container, {
        type: inp.type === 'checkbox' ? 'multi' : 'single',
        items,
        container
      });
    }

    // 3) 补全缺失的字母键，组装题目
    const out = [];
    for (const g of groups.values()) {
      const items = g.items.filter((it) => it.text && it.text.length <= 400);
      if (items.length < 2) continue;
      items.forEach((it, i) => {
        if (!it.key) it.key = String.fromCharCode(65 + i);
      });
      const optionTexts = items.map((it) => it.text);
      const stem = extractStem(g.container, optionTexts);
      if (!stem || stem.length < 2) continue;
      let type = g.type;
      if (type === 'single' && items.length === 2) {
        const both = items.every((it) => JUDGE_ALL.includes(it.text.replace(/\s/g, '')));
        if (both) type = 'judge';
      }
      // radio 天然只能选一个：即便页面标着「多选题」也别硬凑，否则永远对不上
      if (type === 'single' && detectMultiHint(g.container, stem)) {
        CH.log('warn', '页面标为多选，但控件是 radio（只能单选），按单选处理：' + stem.slice(0, 24));
      }
      out.push(
        makeQuestion({ type, stem, items, container: g.container, domAnswer: findDomAnswer(g.container), optionTexts })
      );
    }
    return out;
  }

  /* ------------------------------------------------------------------
   * 四、策略 B：纯 div 选项（无 input）
   * ------------------------------------------------------------------ */

  /**
   * 找出"文本带 A./B. 前缀"的最内层元素（穿过 Shadow DOM）
   * @param {boolean} [tight] 允许"字母直接贴中文"（A电气）这种没有分隔符的写法
   */
  function letterElements(tight) {
    const hits = [];
    D.walkAll((el) => {
      if (el.children.length > 6) return;
      const raw = D.cleanLead(CH.oneline(el.textContent));
      if (raw.length < 3 || raw.length > 400) return;
      let m = raw.match(OPT_PREFIX);
      if (!m && tight) m = raw.match(/^\s*[(（【\[]?\s*([A-Ha-h])\s*(?=[\u4e00-\u9fff])/);
      if (!m) return;
      // 关键：单独一个 "A." 的 span 要跳过，否则选项文本会被吃成空串
      const rest = CH.oneline(raw.slice(m[0].length));
      if (!rest) return;
      if (!D.visible(el)) return;
      // 图标 + 文字常在两个子节点里，真正响应点击的是"只多包了一个图标"的那层
      let row = el;
      const baseLen = CH.oneline(el.textContent).length;
      let p = el.parentElement;
      for (let i = 0; i < 2 && p; i++, p = p.parentElement) {
        if (CH.oneline(p.textContent).length - baseLen <= 4) row = p;
        else break;
      }
      hits.push({ el, row, letter: m[1].toUpperCase(), text: rest, raw });
    });
    // 去掉被其它命中项包含的外层元素，只留最内层
    return hits.filter((h) => !hits.some((o) => o !== h && h.el.contains(o.el)));
  }

  /**
   * 第二种布局：字母和选项文字分在两个节点里（`<span>A</span><span>电气</span>`）。
   * 此时没有任何一个元素的文本以「A、」开头，上面的正则全军覆没 —— 只能先找"孤零零的字母"，
   * 再把它的兄弟文字当选项文本，整行当可点击目标。
   */
  function letterMarkers() {
    const hits = [];
    D.walkAll((el) => {
      if (el.children.length > 0) return; // 只认叶子节点
      const raw = D.cleanLead(CH.oneline(el.textContent));
      if (!/^[A-Ha-h]\s*[.、．。:：)）]?$/.test(raw)) return;
      if (!D.visible(el)) return;
      const letter = raw[0].toUpperCase();
      const stemLike = (t) =>
        /^\d*\s*[.、．]?\s*[【\[（(]?\s*(单选题?|多选题?|判断题?|填空题?|简答题?|不定项)/.test(t) ||
        /^[一二三四五六七八九十]+\s*[、.．]\s*(单选|多选|判断|填空)/.test(t);

      let text = '';
      let row = el.parentElement || el;
      let anchor = el;
      let hitListLevel = false;
      // 字母可能被单独包了一层（如 <div class="circle"><span>A</span></div><div>电流</div>），向上找 1~3 层兄弟
      for (let depth = 0; depth < 3 && anchor && !text && !hitListLevel; depth++) {
        let sib = anchor.nextElementSibling;
        while (sib && !text) {
          const cand = CH.oneline(sib.textContent);
          if (cand && cand.length <= 200) {
            const lead = cand.match(/^[(（【\[]?\s*([A-Ha-h])\s*[)）】\]]?\s*[.、．。:：)）]?\s*(?=[\u4e00-\u9fffA-Za-z])/);
            // 爬到选项列表层时，下一个兄弟是别的选项行（B/C/D），必须停：回退到本行文本里自己剥离字母
            const otherOption = !!lead && lead[1].toUpperCase() !== letter;
            if (otherOption || stemLike(cand)) {
              hitListLevel = true;
              break;
            }
            text = cand;
          }
          sib = sib.nextElementSibling;
        }
        if (text) {
          row = anchor.parentElement || anchor;
          break;
        }
        if (hitListLevel) break;
        anchor = anchor.parentElement;
      }
      if (!text) text = CH.oneline(row.textContent).slice(raw.length);
      text = CH.oneline(D.cleanLead(text));
      if (!text || text.length > 400) return;
      // 行里除了字母还有别的选项字母，说明这层已经是整个选项列表，不能用
      if (text.replace(/[\s\u200b-\u200f]/g, '') === '') return;
      if (stemLike(text)) return;
      hits.push({ el, row, letter, text, raw });
    });
    return hits;
  }

  /** 三种布局依次试：字母独立节点 → 文本以字母开头 → 字母紧贴中文 */
  function collectLetterItems() {
    const split = letterMarkers();
    if (split.length >= 2) return split;
    const strict = letterElements();
    if (strict.length >= 2) return strict;
    return letterElements(true);
  }

  /* ------------------------------------------------------------------
   * 四·B、策略 D：靠「提交」按钮反推选项行（完全不看字母）
   * 适配字母由图标 / 图片 / 伪元素画出来的平台 —— DOM 里根本没有 A/B/C 文本。
   * ------------------------------------------------------------------ */

  /** 元素是否在我们自己的面板里（面板自己就有按钮，别被当成选项行） */
  function inPanel(el) {
    let n = el;
    for (let i = 0; i < 8 && n; i++) {
      if (n.nodeType !== 1) break;
      if (n.getAttribute && n.getAttribute('data-ch-ignore')) return true;
      if (n.id && /^ch-host-/.test(n.id)) return true;
      let root = null;
      try {
        root = n.getRootNode ? n.getRootNode() : null;
      } catch (e) {
        root = null;
      }
      n = (root && root.host) || n.parentElement;
    }
    return false;
  }

  /** 共用同一父节点、标签与 class 一致、文字短且互不相同的兄弟组 */
  function siblingGroups() {
    const out = [];
    D.walkAll((el) => {
      if (!el.children || el.children.length < 2 || el.children.length > 8) return;
      if (inPanel(el)) return;
      const kids = Array.from(el.children).filter((k) => D.visible(k) && !inPanel(k));
      if (kids.length < 2) return;
      const sig = (k) =>
        k.tagName + '|' + (typeof k.className === 'string' ? k.className : k.getAttribute('class') || '');
      const s0 = sig(kids[0]);
      if (!kids.every((k) => sig(k) === s0)) return;
      const texts = kids.map((k) => CH.oneline(k.textContent || ''));
      if (texts.some((t) => !t || t.length > 200)) return;
      if (new Set(texts).size !== texts.length) return;
      if (texts.join('').length > 1200) return;
      out.push({ parent: el, kids, texts });
    });
    return out;
  }


  /** 由兄弟选项行组装选项（不依赖字母文本） */
  function optsFromGroup(kids, texts) {
    const opts = [];
    kids.forEach((k, i) => {
      const sp = splitLetter(texts[i]);
      const text = CH.oneline(D.cleanLead(sp.text || texts[i]));
      if (!text) return;
      opts.push({ key: String.fromCharCode(65 + opts.length), text, el: k, row: k, input: null });
    });
    return opts;
  }


  /* 兜底聚类的"这真的是题吗"闸门：课程目录 / 左侧章节树也是一堆同类短行，
     没有提问线索时绝不能当成选项。 */
  const QUESTION_CUE_RE =
    /[?？]|[（(]\s*[　 ]*[）)]|_{2,}|下列|以下|哪[个些项一道]|什么|怎么|如何|为何|为什么|不属于|属于|正确的是|错误的是|多少|几个|是否|判断/;
  const TYPE_LABEL_RE = /单项选择|多项选择|不定项选择|单选题?|多选题?|判断题?|填空题?|简答题?/;
  const QUIZ_CONTROL_RE = /提交答案|提交试卷|确认提交|交卷|提交本卷|下一题|下一页|保存并继续|确认答案/;

  function hasTypeLabel(box) {
    if (!box || !box.querySelectorAll) return false;
    let n = 0;
    for (const el of box.querySelectorAll('span,em,i,b,strong,label,div,p,li')) {
      if (++n > 160) break;
      if (el.children.length > 2) continue;
      const t = CH.oneline(el.textContent);
      if (t && t.length <= 10 && TYPE_LABEL_RE.test(t)) return true;
    }
    return false;
  }

  function hasQuizControl(box) {
    if (!box || !box.querySelectorAll) return false;
    let n = 0;
    for (const el of box.querySelectorAll('button,a,[role="button"],input[type="button"],input[type="submit"],span,div')) {
      if (++n > 220) break;
      const t = CH.oneline(el.textContent || el.value || '');
      if (t && t.length <= 10 && QUIZ_CONTROL_RE.test(t)) return true;
    }
    return false;
  }

  function questionLike(stem, box) {
    const s = CH.oneline(stem || '');
    if (s.length < 4) return false;
    // 密集小节编号（1.1 / 2.3.4）且没有任何提问词 → 课程目录 / 章节大纲
    const nums = s.match(/\d+(?:\.\d+)+/g) || [];
    const cue = QUESTION_CUE_RE.test(s);
    if (nums.length >= 3 && !cue) return false;
    if (cue) return true;
    // 题干本身没有提问线索时，必须有题型标签或答题控件兜底
    return hasTypeLabel(box) || hasQuizControl(box);
  }

  /** 兜底：无字母、无提交按钮时，直接按同类兄弟行聚类成题（导航/按钮组自动跳过） */
  function scanGroupFallback() {
    const out = [];
    for (const g of siblingGroups()) {
      if (
        g.kids.some(
          (k) =>
            (k.closest && k.closest('a,button,[role="button"]')) ||
            (k.querySelector && k.querySelector('a,button,[role="button"]'))
        )
      )
        continue; // 导航 / 菜单：整行可点或行内带链接按钮
      const opts = optsFromGroup(g.kids, g.texts);
      if (opts.length < 2 || opts.length > 8) continue;
      let stemBox = null;
      let c = g.parent;
      for (let i = 0; i < 5 && c && c !== document.body; i++) {
        const t = extractStem(c, opts.map((o) => o.text));
        if (t && t.length >= 6) { stemBox = c; break; }
        c = c.parentElement;
      }
      if (!stemBox) continue;
      const optionTexts = opts.map((o) => o.text);
      const stem = extractStem(stemBox, optionTexts);
      if (!stem || stem.length < 4) continue;
      if (!questionLike(stem, stemBox)) continue; // 目录 / 大纲 / 普通列表不当成题
      let type = 'single';
      if (opts.length === 2 && opts.every((o) => JUDGE_ALL.includes(o.text.replace(/\s/g, '')))) type = 'judge';
      else if (detectMultiHint(stemBox, stem)) type = 'multi';
      out.push(
        makeQuestion({ type, stem, items: opts, container: stemBox, domAnswer: findDomAnswer(stemBox), optionTexts })
      );
    }
    return out;
  }

  function scanBySubmit() {
    const btn = D.byText(['提交答案', '提交试卷', '确认提交', '交卷', '提交'], { maxLen: 8 })[0];
    if (!btn) return [];
    const busy = (t) =>
      /^(提交|交卷|确定|取消|上一题|下一题|多选题?|单选题?|判断题?|不定项选择|多选|单选)/.test(CH.oneline(t));

    let best = null;
    for (const g of siblingGroups()) {
      if (g.kids.some((k) => k === btn || k.contains(btn))) continue;
      if (g.texts.some((t) => busy(t))) continue;
      const box = D.commonAncestor([g.parent, btn]);
      if (!box) continue;
      const boxLen = CH.oneline(box.textContent || '').length;
      if (boxLen < 12 || boxLen > 2500) continue;
      const depth = (a) => {
        let n = 0;
        let c = a;
        while (c && c !== box) {
          c = c.parentElement;
          n++;
        }
        return n;
      };
      const d = depth(g.parent) + depth(btn);
      if (d > 8) continue;
      const score = g.kids.length * 2 - d;
      if (!best || score > best.score) best = { g, box, score };
    }
    if (!best) return [];

    const opts = [];
    best.g.kids.forEach((k, i) => {
      const sp = splitLetter(best.g.texts[i]);
      const text = CH.oneline(D.cleanLead(sp.text || best.g.texts[i]));
      if (!text) return;
      opts.push({ key: String.fromCharCode(65 + opts.length), text, el: k, row: k, input: null });
    });
    if (opts.length < 2) return [];

    const optionTexts = opts.map((o) => o.text).concat([CH.oneline(btn.textContent)]);
    const stem = extractStem(best.box, optionTexts);
    if (!stem || stem.length < 4) return [];

    let type = 'single';
    if (opts.length === 2 && opts.every((o) => JUDGE_ALL.includes(o.text.replace(/\s/g, '')))) type = 'judge';
    else if (detectMultiHint(best.box, stem)) type = 'multi';

    CH.log('info', '按「提交」按钮反推出选项行：' + opts.length + ' 个选项（没用字母文本）');
    return [
      makeQuestion({
        type,
        stem,
        items: opts,
        container: best.box,
        domAnswer: findDomAnswer(best.box),
        optionTexts
      })
    ];
  }

  /* ------------------------------------------------------------------
   * 四·A2、策略 B2：按「【单选题】/【多选题】」题干块识别
   * 适配题面形如「1【单选题】xxx」「3.【多选题】xxx」+ 圆形/方形字母徽标选项，
   * 选项没有 input、字母可能是图标或伪元素、字母与文字分属两行两节点的平台。
   * ------------------------------------------------------------------ */
  const STEM_TAG_RE = /^\s*(\d{1,3})?\s*[.、．]?\s*[【\[（(]\s*(单选题?|单选项?|多项选择题?|多选题?|不定项选择题?|判断题?|填空题?|简答题?)\s*[】\]）)]\s*/;
  const SECTION_TYPE_RE = /^[一二三四五六七八九十]+\s*[、.．]\s*(单选题?|多选题?|多项选择题?|判断题?|填空题?)/;

  function typeFromLabel(label) {
    if (/多选|多项|不定项/.test(label)) return 'multi';
    if (/判断/.test(label)) return 'judge';
    if (/填空/.test(label)) return 'fill';
    return 'single';
  }

  /** 在 root 内（含影子树）找所有元素 */
  function allInside(root) {
    const res = [];
    const walk = (r, depth) => {
      if (!r || depth > 5) return;
      let all = [];
      try {
        all = Array.from(r.querySelectorAll('*'));
      } catch (e) {
        return;
      }
      for (const el of all) {
        res.push(el);
        if (el.shadowRoot) walk(el.shadowRoot, depth + 1);
      }
    };
    walk(root, 0);
    return res;
  }

  /** 把一行选项文本拆成 { key, text }：字母可能是 "A."、"A、"、"A " 或紧贴的 "A电流"，也可能根本没有字母 */
  function optionFromRow(k) {
    let raw = CH.oneline(k.textContent || '');
    let text = raw;
    let m = raw.match(/^[(（【\[]?\s*([A-Ha-h])\s*[)）】\]]?\s*[.、．。:：)）]\s*/);
    if (m) text = raw.slice(m[0].length);
    else if ((m = raw.match(/^([A-Ha-h])\s+(?=[\u4e00-\u9fff（(])/))) text = raw.slice(m[0].length);
    else if ((m = raw.match(/^([A-Ha-h])(?=[\u4e00-\u9fff（(])/))) text = raw.slice(m[0].length);
    text = CH.oneline(D.cleanLead(text));
    return text;
  }

  /**
   * 给定题干元素，找同一题里位于它后面的选项行。
   * 思路：在同一父节点下按「标签 + class」分桶，取位于题干之后、2~8 个、互不相同的短文本桶。
   */
  function typedOptionGroup(stemEl, stemList) {
    const depthOf = (el) => {
      let n = 0;
      let c = el;
      while (c) {
        c = c.parentElement;
        n++;
      }
      return n;
    };
    let best = null;
    let boxOfBest = null;

    let box = stemEl.parentElement;
    for (let up = 0; up < 5 && box && box !== document.body; up++, box = box.parentElement) {
      // 这一层不能混进别的【题型】题干
      const stemCount = stemList.filter((s) => box.contains(s.el)).length;
      if (stemCount > 1) break;

      const parents = [box].concat(allInside(box));
      for (const parent of parents) {
        let kids = [];
        try {
          kids = Array.from(parent.children || []);
        } catch (e) {
          kids = [];
        }
        if (kids.length < 2 || kids.length > 8) continue;
        const sig = (k) => k.tagName + '|' + (typeof k.className === 'string' ? k.className : k.getAttribute('class') || '');
        const buckets = new Map();
        for (const k of kids) {
          if (k === stemEl || k.contains(stemEl)) continue;
          const key = sig(k);
          if (!buckets.has(key)) buckets.set(key, []);
          buckets.get(key).push(k);
        }
        const BAD_ROW_RE = /^(提交|保存|上一题|下一题|返回|收藏|标记|答案解析|我的答案|重新答题)/;
        for (const rawVis of buckets.values()) {
          if (rawVis.length < 2 || rawVis.length > 8) continue;
          const vis = rawVis.filter((k) => D.visible(k) && !inPanel(k));
          if (vis.length < 2 || vis.length > 8) continue;
          const texts = vis.map((k) => CH.oneline(k.textContent || ''));
          if (texts.some((t) => !t || t.length > 200)) continue;
          if (new Set(texts).size !== texts.length) continue;
          if (texts.join('').length > 1200) continue;
          if (texts.some((t) => STEM_TAG_RE.test(t) || SECTION_TYPE_RE.test(t) || BAD_ROW_RE.test(t))) continue;
          // 整组选项要排在题干后面
          let pos = 0;
          try {
            pos = stemEl.compareDocumentPosition(vis[0]);
          } catch (e) {
            pos = 0;
          }
          if (!(pos & 4)) continue; // DOCUMENT_POSITION_FOLLOWING
          const score = depthOf(parent) * 10 + vis.length;
          if (!best || score > best.score) best = { score, parent, vis, texts };
        }
      }
      if (best) {
        // 首次（最靠近题干的）命中就是本题的选项组
        boxOfBest = box;
        break;
      }
    }
    if (!best) return null;

    const opts = [];
    for (const k of best.vis) {
      const text = optionFromRow(k);
      if (!text) return null;
      opts.push({ key: String.fromCharCode(65 + opts.length), text, el: k, row: k, input: null });
    }
    if (opts.length < 2 || opts.length > 8) return null;

    // 容器向上扩到同时包住题干与选项，且不再包含别的题干
    let container = best.parent;
    for (let i = 0; i < 3; i++) {
      if (container.contains(stemEl)) break;
      const p = container.parentElement;
      if (!p || p === document.body || !p.contains(stemEl)) break;
      const stemCount = stemList.filter((s) => p.contains(s.el)).length;
      if (stemCount > 1) break;
      container = p;
    }
    if (!container.contains(stemEl)) container = boxOfBest || best.parent;

    return { opts, container };
  }

  function scanTypedBlocks() {
    const stems = [];
    D.walkAll((el) => {
      if (el.children.length > 4) return;
      const t = CH.oneline(el.textContent);
      if (t.length < 6 || t.length > 700) return;
      if (!STEM_TAG_RE.test(t)) return;
      if (!D.visible(el)) return;
      if (inPanel(el)) return;
      stems.push({ el, text: t, label: (t.match(STEM_TAG_RE) || [])[2] || '' });
    });
    // 只留最内层，避免外层包装重复命中
    const uniq = stems.filter((s) => !stems.some((o) => o !== s && s.el.contains(o.el)));
    const out = [];
    for (const st of uniq) {
      const type = typeFromLabel(st.label);
      if (type === 'fill') continue;
      const info = typedOptionGroup(st.el, uniq);
      if (!info) continue;
      const stem = CH.oneline(st.text.replace(STEM_TAG_RE, '').trim());
      if (!stem || stem.length < 4) continue;
      out.push(
        makeQuestion({
          type,
          stem,
          items: info.opts,
          container: info.container,
          domAnswer: findDomAnswer(info.container),
          optionTexts: info.opts.map((o) => o.text)
        })
      );
    }
    return out;
  }

  function scanLetters() {
    const items = collectLetterItems();
    if (items.length < 2) return [];

    // 按「字母递增 + 还在一块题里」分簇。
    // 不能要求选项父节点相同：超星这类平台每个选项都自带一层 wrapper。
    const groups = [];
    let cur = null;
    for (const it of items) {
      const expected = cur ? String.fromCharCode(cur.last.letter.charCodeAt(0) + 1) : 'A';
      let join = false;
      if (cur && it.letter === expected && cur.list.length < 8) {
        const lca = D.commonAncestor([cur.last.el, it.el]);
        if (lca) {
          const len = CH.oneline(lca.textContent).length;
          join = len > 0 && len < 1500; // 同一题块的文字不可能太长
        }
      }
      if (join) {
        cur.list.push(it);
        cur.last = it;
      } else {
        cur = { list: [it], last: it };
        groups.push(cur);
      }
    }

    const out = [];
    for (const g of groups) {
      const list = g.list;
      if (list.length < 2) continue;
      if (list[0].letter !== 'A') continue; // 必须是完整的一组 A/B/C...
      const els = list.map((x) => x.el);
      const raw = D.commonAncestor(els) || list[0].el.parentElement;
      if (!raw) continue;
      const options = list.map((x) => ({
        key: x.letter,
        text: x.text,
        el: x.el,
        row: x.row || x.el,
        input: null
      }));
      const optionTexts = options.map((o) => o.text);
      // 选项的公共父节点通常只是选项列表，题干在上一层，需要扩上去
      const container = expandToStem(raw, options, null, (p) => {
        return countAStarts(p) <= 1 && CH.oneline(p.textContent).length < 1800;
      });
      const stem = extractStem(container, optionTexts);
      if (!stem || stem.length < 4) continue;
      let type = 'single';
      if (options.length === 2 && options.every((o) => JUDGE_ALL.includes(o.text.replace(/\s/g, '')))) {
        type = 'judge';
      } else if (detectMultiHint(container, stem)) {
        // 无 input 的题没有办法"只能选一个"，所以多选判定要放开
        type = 'multi';
      }
      out.push(
        makeQuestion({ type, stem, items: options, container, domAnswer: findDomAnswer(container), optionTexts })
      );
    }
    return out;
  }

  /* ------------------------------------------------------------------
   * 五、策略 C：填空题
   * ------------------------------------------------------------------ */

  function scanFills() {
    const out = [];
    for (const inp of document.querySelectorAll(FILL_SEL)) {
      if (!D.visible(inp) || D.disabled(inp)) continue;
      if (inp.closest('[data-ch-ignore]')) continue;
      const container = D.climb(
        inp,
        (n) => {
          const t = CH.oneline(n.textContent);
          return t.length > 8 && t.length < 900 && !n.querySelector('input[type=radio],input[type=checkbox]');
        },
        8
      );
      if (!container) continue;
      const stem = extractStem(container, []);
      if (!stem || stem.length < 6) continue;
      out.push(
        makeQuestion({ type: 'fill', stem, items: [], container, domAnswer: null, optionTexts: [], fillEl: inp })
      );
    }
    return out;
  }

  /* ------------------------------------------------------------------
   * 五·B、超星学习通新版作业页（doHomeWorkNew / CeYanNew）
   * 结构固定：.singleQuesId > .TiMu；选项 li[qid][qtype]，
   * 选中态是 .num_option.check_answer，答案写入隐藏域 #answer{qid}。
   * 不依赖选项文字（该站用 font-cxsecret 自定义字体混淆题干）。
   * ------------------------------------------------------------------ */

  function cxQid(box) {
    if (!box) return '';
    if (box.id && /^question\d+$/.test(box.id)) return box.id.replace(/^question/, '');
    const dataId = box.getAttribute('data');
    if (dataId && /^\d+$/.test(dataId)) return dataId;
    const row = box.querySelector('[qid]');
    if (row && row.getAttribute('qid')) return row.getAttribute('qid');
    const answer = box.querySelector('input[id^="answer"]');
    if (answer) return answer.id.replace(/^answer/, '');
    return '';
  }

  function cxType(box, qid) {
    const typeInput =
      (qid && document.getElementById('answertype' + qid)) ||
      box.querySelector('input[name="answertype' + qid + '"]') ||
      box.querySelector('input[name^="answertype"]');
    const v = typeInput ? String(typeInput.value || '') : '';
    if (v === '1') return 'multi';
    if (v === '3') return 'judge';
    if (v === '0' || v === '12') return 'single';

    const label = CH.oneline(
      (box.querySelector('.newZy_TItle') || box.querySelector('.Zy_TItle'))?.textContent || ''
    );
    if (/多选|不定项/.test(label)) return 'multi';
    if (/判断/.test(label)) return 'judge';
    return 'single';
  }

  function cxStem(box) {
    const el = box.querySelector('.fontLabel') || box.querySelector('.Zy_TItle') || box;
    let text = CH.oneline(el.textContent || '');
    // 去掉题号和【单选题】这类题型标签，题干本身交给模型 / 视觉通道
    text = text.replace(/^\d+\s*/, '');
    text = text.replace(/^【[^】]*(?:单选|多选|不定项|判断|填空|简答)[^】]*】\s*/, '');
    return CH.oneline(text);
  }

  function scanChaoxing() {
    const boxes = Array.from(
      document.querySelectorAll('.singleQuesId[id^="question"],.singleQuesId,.questionLi')
    );
    if (!boxes.length) return [];

    const out = [];
    for (const box of boxes) {
      const qid = cxQid(box);
      if (!qid) continue;
      const rows = Array.from(
        box.querySelectorAll(
          'ul.Zy_ulTop > li[qid], ul.Zy_ulTop > li[onclick*="Choice"], .Zy_ulTop li[role="radio"], .Zy_ulTop li[role="checkbox"]'
        )
      ).filter((li, i, arr) => arr.indexOf(li) === i);
      if (rows.length < 2) continue;

      const items = rows.map((row, i) => {
        const marker = row.querySelector('.num_option,.num_option_dx,[data]');
        const markerText = marker ? CH.oneline(marker.textContent) : '';
        const key = /^[A-H]$/.test(markerText)
          ? markerText.toUpperCase()
          : String.fromCharCode(65 + i);
        const value = marker && marker.getAttribute('data') != null ? marker.getAttribute('data') : key;
        const textEl = row.querySelector('a.after,.after');
        let text = CH.oneline((textEl || row).textContent || '');
        text = text.replace(/^[A-H]\s*[.、．。:：)）]?\s*/, '');
        return { key, text, el: row, row, input: null, value: String(value) };
      });

      const stem = cxStem(box);
      if (!stem || stem.length < 2) continue;

      const type = cxType(box, qid);
      const answerEl =
        document.getElementById('answer' + qid) ||
        box.querySelector('input[name="answer' + qid + '"]') ||
        box.querySelector('input[name^="answer"]');

      if (!warnedOnce.has('cx-font')) {
        const secret =
          document.getElementById('cxSecretStyle') || box.querySelector('.font-cxsecret');
        if (secret) {
          warnedOnce.add('cx-font');
          CH.log(
            'warn',
            '检测到尚未解密的超星自定义字体：题干/选项可能仍是混淆字；请确认设置页已更新到含字体解密的版本，仍无法识别时会走视觉兜底。'
          );
        }
      }

      out.push(
        makeQuestion({
          type,
          stem,
          items,
          container: box,
          domAnswer: null,
          optionTexts: items.map((o) => o.text),
          platform: 'chaoxing',
          qid,
          answerEl,
          optionValues: items.reduce((m, o) => {
            m[o.key] = o.value;
            return m;
          }, {})
        })
      );
    }
    return out;
  }

  function cxExpectedValue(q, key) {
    if (q.optionValues && q.optionValues[key] != null) return String(q.optionValues[key]);
    if (q.type === 'judge') return key === 'A' ? 'true' : 'false';
    return key;
  }

  function cxReadSelection(q) {
    const set = new Set();
    const raw = q.answerEl ? String(q.answerEl.value || '') : '';
    if (raw) {
      if (q.type === 'judge') {
        const v = raw.toLowerCase();
        const hit = q.options.find((o) => String(o.value).toLowerCase() === v);
        if (hit) set.add(hit.key);
        else set.add(v === 'true' ? 'A' : 'B');
      } else {
        const letters = raw.toUpperCase().match(/[A-H]/g);
        if (letters) letters.forEach((k) => set.add(k));
      }
    }
    // 隐藏域尚未更新时，用页面选中 class / aria 兜底
    if (!set.size) {
      for (const o of q.options) {
        const row = rowOf(o);
        if (!row) continue;
        const marked =
          row.getAttribute('aria-checked') === 'true' ||
          row.getAttribute('aria-pressed') === 'true' ||
          !!row.querySelector('.check_answer,.check_answer_dx,[aria-checked="true"]') ||
          // 视频弹题/新版的选中态可能是 .cur / .active / 行内小圆点高亮
          D.markSelected(row);
        if (marked) set.add(o.key);
      }
    }
    return set;
  }

  function cxClickRow(q, key) {
    const o = q.options.find((x) => x.key === key);
    const row = o && rowOf(o);
    if (!row) return false;
    // 不能直接调页面的 addChoice（内容脚本在隔离世界），但真实 click 会触发其行内 onclick。
    D.click(row);
    return true;
  }

  async function fillCx(q, wantedKeys) {
    const target = new Set(wantedKeys);
    const gap = Math.min(300, CH.state.settings.quiz.clickDelay || 220);
    const read = () => cxReadSelection(q);

    if (q.type === 'multi') {
      // addMultipleChoice 是 toggle：只点当前状态与目标不一致的项，最多两轮防止时序问题。
      for (let pass = 0; pass < 2; pass++) {
        const cur = read();
        for (const key of q.options.map((o) => o.key)) {
          const should = target.has(key);
          const on = cur.has(key);
          if (should !== on) {
            cxClickRow(q, key);
            await CH.sleep(gap);
          }
        }
        if (sameSet(read(), target)) return true;
      }
    } else {
      const key = wantedKeys[0];
      if (!read().has(key)) {
        cxClickRow(q, key);
        await CH.sleep(gap);
      }
      if (!read().has(key)) {
        const row = rowOf(q.options.find((o) => o.key === key));
        if (row) D.click(row);
        await CH.sleep(gap);
      }
    }

    let got = read();
    const ok = q.type === 'multi' ? sameSet(got, target) : got.has(wantedKeys[0]);
    if (ok) return true;

    // 最后兜底：超星提交校验只读 #answer{qid} 隐藏域；直接写值保证表单可提交，
    // 同时尽量补上选中 class，让页面状态与提交值一致。
    if (q.answerEl) {
      const value =
        q.type === 'multi'
          ? wantedKeys.slice().sort().join('')
          : cxExpectedValue(q, wantedKeys[0]);
      try {
        D.setValue(q.answerEl, value);
      } catch (e) {
        q.answerEl.value = value;
      }
      for (const key of wantedKeys) {
        const row = rowOf(q.options.find((o) => o.key === key));
        const marker = row && row.querySelector('.num_option,.num_option_dx');
        try {
          if (marker) marker.classList.add(q.type === 'multi' ? 'check_answer_dx' : 'check_answer');
          if (row) row.setAttribute('aria-checked', 'true');
        } catch (e) {
          /* ignore */
        }
      }
      await CH.sleep(80);
      got = read();
      const forced = q.type === 'multi' ? sameSet(got, target) : got.has(wantedKeys[0]);
      if (forced) CH.log('warn', '点击事件未回写，已直接写入超星答案隐藏域：' + value);
      return forced;
    }
    return false;
  }

  /** 超星提交后可能连续出现自定义弹窗：#workpop → #confirmSubWin；验证码则停下 */
  async function confirmCxDialogs() {
    for (let i = 0; i < 4; i++) {
      let acted = false;

      const workpop = document.getElementById('workpop');
      if (workpop && D.visible(workpop)) {
        const ok =
          document.getElementById('popok') ||
          workpop.querySelector('.popBottom .jb_btn,.popBottom .bluebtn,a');
        if (ok && D.visible(ok)) {
          D.click(ok);
          acted = true;
        }
      }

      const confirmWin = document.getElementById('confirmSubWin');
      if (confirmWin && D.visible(confirmWin)) {
        const ok = confirmWin.querySelector('.bluebtn') || confirmWin.querySelector('a[onclick]');
        if (ok && D.visible(ok)) {
          D.click(ok);
          acted = true;
        }
      }

      if (!acted) {
        const yes = clickDialogYes();
        if (yes) {
          acted = true;
          CH.log('info', '已点确认弹窗：' + CH.oneline(yes.textContent || '确定').slice(0, 10));
        }
      }

      const verify = document.getElementById('verifyCodeWin');
      if (verify && D.visible(verify)) {
        CH.log('warn', '超星要求输入验证码，已停止自动提交，请人工完成验证');
        return false;
      }

      if (!acted) break;
      await CH.sleep(750);
    }
    return true;
  }

  /* ------------------------------------------------------------------
   * 六、题目对象与扫描入口
   * ------------------------------------------------------------------ */

  function makeQuestion(p) {
    const norm = (p.optionTexts || []).map((t) => CH.oneline(t)).join('|');
    const hash = CH.hash(p.type + '::' + CH.oneline(p.stem) + '::' + norm);
    return {
      type: p.type,
      stem: CH.oneline(p.stem),
      options: (p.items || []).map((it) => ({
        key: it.key,
        text: it.text,
        el: it.el,
        row: it.row || it.el,
        input: it.input || null,
        value: it.value != null ? String(it.value) : it.key
      })),
      container: p.container,
      domAnswer: p.domAnswer,
      fillEl: p.fillEl || null,
      platform: p.platform || '',
      qid: p.qid || '',
      answerEl: p.answerEl || null,
      optionValues: p.optionValues || null,
      hash
    };
  }

  /** 扫描当前页面所有题目，去重后返回 */
  Q.scan = function () {
    let list = [];
    let cxCount = 0;
    try {
      list = scanChaoxing();
      cxCount = list.length;
    } catch (e) {
      CH.log('err', '扫描超星作业题出错：' + e.message);
    }

    // 已命中站点专用结构时，不再跑通用字母 / input 扫描，避免同一题重复产出。
    if (!cxCount) {
      try {
        list = scanInputs();
      } catch (e) {
        CH.log('err', '扫描选项型题目出错：' + e.message);
      }
      try {
        for (const q of scanTypedBlocks()) {
          if (
            list.some(
              (o) =>
                o.container === q.container ||
                o.container.contains(q.container) ||
                q.container.contains(o.container) ||
                (o.stem && q.stem && (o.stem.includes(q.stem) || q.stem.includes(o.stem)))
            )
          )
            continue;
          list.push(q);
        }
      } catch (e) {
        CH.log('err', '扫描题型块题目出错：' + e.message);
      }
      try {
        for (const q of scanLetters()) {
          // 与 input 结果重叠的丢弃（同一题改由 input 策略处理）
          if (
            list.some(
              (o) => o.container === q.container || o.container.contains(q.container) || q.container.contains(o.container)
            )
          )
            continue;
          list.push(q);
        }
      } catch (e) {
        CH.log('err', '扫描 div 型题目出错：' + e.message);
      }
    }
    try {
      for (const q of scanFills()) {
        if (list.some((o) => o.container === q.container)) continue;
        list.push(q);
      }
    } catch (e) {
      /* ignore */
    }
    // 没有任何"选项型"题目时，依次：提交按钮反推 → 同类兄弟行兜底（完全不看字母/按钮）
    if (!list.some((q) => q.type !== 'fill')) {
      try {
        for (const q of scanBySubmit()) list.push(q);
      } catch (e) {
        CH.log('err', '反推选项行出错：' + e.message);
      }
      if (!list.some((q) => q.type !== 'fill')) {
        try {
          for (const q of scanGroupFallback()) list.push(q);
        } catch (e) {
          CH.log('err', '兄弟行兜底识别出错：' + e.message);
        }
      }
    }
    const seen = new Set();
    return list.filter((q) => {
      if (seen.has(q.hash)) return false;
      seen.add(q.hash);
      return true;
    });
  };

  Q.hasQuizDOM = function () {
    if (document.querySelectorAll('input[type="radio"],input[type="checkbox"]').length >= 2) return true;
    if (document.querySelectorAll('.singleQuesId,.Zy_ulTop,.TiMu.newTiMu').length >= 1) return true;
    const t = D.allText ? D.allText() : (document.body ? document.body.innerText || document.body.textContent || '' : '');
    return /正确答案\s*[:：]/.test(t) || /章节测验|单选题|多选题|判断题|【\s*(?:单选|多选|判断)/.test(t);
  };

  function iframeBreakdown() {
    let total = 0;
    let reach = 0;
    let cross = 0;
    let inputs = 0;
    let nestedInputs = 0;
    let quizFrames = 0;

    const QUIZ_CUE = /单选题|多选题|不定项|判断题|章节测验|提交答案|交卷|下一题/;

    const walk = (doc, depth) => {
      let fs;
      try {
        fs = doc.querySelectorAll('iframe,frame');
      } catch (e) {
        return;
      }
      fs.forEach((f) => {
        total++;
        let d = null;
        try {
          d = f.contentDocument;
        } catch (e) {
          d = null;
        }
        if (!d) {
          cross++;
          return;
        }
        reach++;
        let n = 0;
        let text = '';
        try {
          n = d.querySelectorAll('input[type="radio"],input[type="checkbox"]').length;
          text = d.body ? d.body.innerText || d.body.textContent || '' : '';
        } catch (e) {
          /* 跨域文档访问异常 */
        }
        inputs += n;
        if (depth > 0) nestedInputs += n;
        if (n >= 2 || QUIZ_CUE.test(text)) quizFrames++;
        if (depth < 4) walk(d, depth + 1);
      });
    };

    walk(document, 0);
    return (
      total +
      ' iframe（可达 ' +
      reach +
      ' / 跨域或空 ' +
      cross +
      '，选框合计 ' +
      inputs +
      (nestedInputs ? '，深层嵌套 ' + nestedInputs : '') +
      '，疑似题帧 ' +
      quizFrames +
      '）'
    );
  }

  /** 扫描不到题时的排查信息：让你能一条日志看出这个页面到底长什么样 */
  Q.diagnose = function () {
    const n = (fn) => {
      try {
        return fn();
      } catch (e) {
        return '?';
      }
    };
    return [
      '本题框 radio/checkbox ' + n(() => document.querySelectorAll('input[type="radio"],input[type="checkbox"]').length) + ' 个',
      '题型块 ' + n(() => scanTypedBlocks().length) + ' 道',
      '字母选项 ' + n(() => letterElements().length) + ' 处',
      '独立字母 ' + n(() => letterMarkers().length) + ' 处',
      '提交按钮 ' + n(() => D.byText(['提交', '提交答案', '交卷'], { maxLen: 8 }).length) + ' 个',
      '超星题块 ' + n(() => document.querySelectorAll('.singleQuesId,.questionLi').length) + ' 个',
      '兄弟组 ' + n(() => siblingGroups().length) + ' 个',
      'video ' + n(() => document.querySelectorAll('video').length) + ' 个',
      iframeBreakdown()
    ].join(' / ');
  };

  /** 题目结构样本：字体 + 第一道题的精简 HTML，用于适配自定义选项 / 字体加密 */
  Q.structureSample = function () {
    const out = [];
    try {
      let box = document.querySelector(
        '.questionLi,.TiMu,.timu,[class*="question-item" i],[class*="TopicItem" i],[class*="topic-item" i],fieldset'
      );
      if (!box) {
        const candidates = Array.from(document.querySelectorAll('div,li,section'));
        let best = null;
        for (const el of candidates) {
          const t = el.textContent || '';
          // 整页会匹配「【单选题】」，只挑含题型标记、像单题块、且有 2 个以上同类子行的容器
          if (/【\s*(单选题?|多选题?|判断题?|填空题?)/.test(t) && t.length < 1500) {
            const kids = Array.from(el.children || []);
            const sig = (k) => k.tagName + '|' + (typeof k.className === 'string' ? k.className : k.getAttribute('class') || '');
            const groups = new Map();
            for (const k of kids) {
              const s = sig(k);
              groups.set(s, (groups.get(s) || 0) + 1);
            }
            let hasRows = false;
            for (const c of groups.values()) if (c >= 2) hasRows = true;
            if (hasRows && (!best || t.length < (best.textContent || '').length)) best = el;
          }
        }
        box = best || box;
      }
      if (!box) {
        out.push('结构样本：未找到题目容器');
        return out;
      }
      const stem =
        box.querySelector('[class*="stem" i],[class*="topic" i],[class*="mark_name" i],h3,.fontLabel') || box;
      let family = '';
      try { family = getComputedStyle(stem).fontFamily || ''; } catch (e) { /* ignore */ }
      out.push('结构字体：' + family.slice(0, 90));
      const html = (box.outerHTML || '').replace(/\s+/g, ' ').slice(0, 1400);
      out.push('HTML样本：' + html);
    } catch (e) {
      out.push('结构样本异常：' + (e && e.message));
    }
    return out;
  };

  /* ------------------------------------------------------------------
   * 七、回填答案（多选是重点）
   * ------------------------------------------------------------------ */

  /** 点一个选项，点在"能生效"的元素上 */
  function pickOption(opt) {
    const tries = [];
    if (opt.input) {
      if (opt.input.labels && opt.input.labels[0]) tries.push(opt.input.labels[0]);
      tries.push(opt.input);
    }
    if (opt.row && opt.row !== opt.el) tries.push(opt.row); // 整行才带点击事件
    if (opt.el) {
      tries.push(opt.el);
      const inner = opt.el.querySelector && opt.el.querySelector('input');
      if (inner) tries.push(inner);
    }
    for (const el of tries) {
      if (!el) continue;
      D.click(el);
      if (opt.input && opt.input.checked) return true;
      if (D.markSelected(opt.row || opt.el || el)) return true;
    }
    if (opt.input) return !!opt.input.checked;
    return D.markSelected(opt.row || opt.el);
  }

  /** 选项的"可点击行"：有 row 用 row，否则退回元素本身 */
  const rowOf = (o) => (o && (o.row || o.el)) || null;

  /**
   * 纯 div 选项没有 checked 可读。这里采用"点完看页面有没有真变化"的办法：
   * outerHTML 变了 = 页面接受了这次点击，按复选框语义记下目标状态。
   * 只记我们亲手点过、且页面确实响应过的行，不猜没点过的。
   */
  const divState = new WeakMap();

  function snap(el) {
    try {
      return el ? el.outerHTML : '';
    } catch (e) {
      return '';
    }
  }

  function domChanged(el, before) {
    try {
      return !!el && el.outerHTML !== before;
    } catch (e) {
      return false;
    }
  }

  /** 点一次 div 选项行，want 是期望的最终状态 */
  async function clickDivRow(o, want) {
    const row = rowOf(o);
    if (!row) return false;
    const gap = (CH.state.settings.quiz.clickDelay || 250);
    const before = snap(row);
    D.click(row);
    await CH.sleep(Math.min(200, gap));
    if (domChanged(row, before)) {
      if (!D.markSelected(row)) divState.set(row, want === true);
      return want === true;
    }
    return D.markSelected(row);
  }

  /** 直接改 checked 再派发事件：对付拦了 click 的顽固框架 */
  function forceCheck(input, want) {
    if (!input) return false;
    if (!!input.checked === want) return true;
    try {
      const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'checked');
      if (desc && desc.set) desc.set.call(input, want);
      else input.checked = want;
    } catch (e) {
      try {
        input.checked = want;
      } catch (e2) {
        return false;
      }
    }
    try {
      input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      input.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    } catch (e) {
      /* ignore */
    }
    return !!input.checked === want;
  }
  Q.forceCheck = forceCheck;

  /** 读回"页面上现在实际选中了哪些选项" —— 不猜，只读 */
  Q.readSelection = function (q) {
    if (q.platform === 'chaoxing') return cxReadSelection(q);
    const set = new Set();
    for (const o of q.options) {
      let on;
      if (o.input) on = !!o.input.checked;
      else {
        const row = rowOf(o);
        on = D.markSelected(row) || divState.get(row) === true;
      }
      if (on) set.add(o.key);
    }
    return set;
  };

  function sameSet(a, b) {
    if (a.size !== b.size) return false;
    for (const x of a) if (!b.has(x)) return false;
    return true;
  }

  function showSet(s) {
    return Array.from(s).sort().join('') || '空';
  }

  /** 把"答案里的文字"反查成选项字母（模型有时直接给选项原文） */
  function resolveByText(q, tokens) {
    const nrm = (s) => CH.oneline(s).replace(/[\s,.。、:：;；（）()【】\[\]"'“”]/g, '');
    const out = [];
    for (const tok of tokens) {
      const t = nrm(tok);
      if (!t || t.length < 1) continue;
      const hit =
        q.options.find((o) => nrm(o.text) === t) ||
        q.options.find((o) => nrm(o.text).includes(t)) ||
        q.options.find((o) => t.includes(nrm(o.text)));
      if (hit) out.push(hit.key);
    }
    return out;
  }

  /** 多选专项回填：点掉多余的 → 勾上缺的 → 读回校验 → 失败强制重试 */
  async function fillMulti(q, targetKeys) {
    const cfg = CH.state.settings.quiz;
    const target = new Set(targetKeys);
    const gap = cfg.clickDelay || 250;

    // 第一轮：常规点击
    for (const o of q.options) {
      const row = rowOf(o);
      const on = o.input ? o.input.checked : D.markSelected(row) || divState.get(row) === true;
      if (!target.has(o.key) && on) {
        if (o.input) {
          D.click(o.input);
          await CH.sleep(Math.min(150, gap));
        } else {
          await clickDivRow(o, false);
        }
      }
    }
    for (const key of Array.from(target)) {
      const o = q.options.find((x) => x.key === key);
      if (!o) continue;
      const row = rowOf(o);
      const on = o.input ? o.input.checked : D.markSelected(row) || divState.get(row) === true;
      if (on) continue;
      if (o.input) {
        pickOption(o);
        await CH.sleep(gap);
      } else {
        await clickDivRow(o, true);
      }
    }

    let got = Q.readSelection(q);
    if (sameSet(got, target)) return true;

    // 第二轮：读回不一致 → 逐个硬来
    CH.log('warn', '多选首次回填不齐（期望 ' + showSet(target) + '，实际 ' + showSet(got) + '），重试');
    for (const key of Array.from(target)) {
      if (got.has(key)) continue;
      const o = q.options.find((x) => x.key === key);
      if (!o) continue;
      if (o.input) {
        forceCheck(o.input, true);
      } else {
        const okDiv = await clickDivRow(o, true);
        if (!okDiv && !D.markSelected(rowOf(o))) {
          try {
            rowOf(o).classList.add('selected');
            divState.set(rowOf(o), true);
          } catch (e) {
            /* ignore */
          }
        }
      }
      await CH.sleep(Math.min(150, gap));
    }
    for (const o of q.options) {
      if (target.has(o.key)) continue;
      if (o.input && o.input.checked) forceCheck(o.input, false);
      else if (!o.input && divState.get(rowOf(o)) === true) await clickDivRow(o, false);
    }

    got = Q.readSelection(q);
    return sameSet(got, target);
  }

  /** 单选 / 判断回填：点一次 → 读回 → 不行就强制 */
  async function fillSingle(q, targetKey) {
    const o = q.options.find((x) => x.key === targetKey);
    if (!o) return false;
    if (o.input && o.input.checked) return true;
    if (!o.input && D.markSelected(rowOf(o))) return true;

    pickOption(o);
    let got = Q.readSelection(q);
    if (got.has(targetKey)) return true;

    CH.log('warn', '单选点击后没读回选中态，改用强制赋值重试');
    if (o.input) forceCheck(o.input, true);
    else {
      const okDiv = await clickDivRow(o, true);
      if (!okDiv && !D.markSelected(rowOf(o))) {
        try {
          rowOf(o).classList.add('selected');
          divState.set(rowOf(o), true);
        } catch (e) {
          /* ignore */
        }
      }
    }
    got = Q.readSelection(q);
    return got.has(targetKey);
  }

  /** 把答案写进页面，返回是否"读回验证通过" */
  Q.fill = async function (q, keys) {
    if (q.type === 'fill') {
      if (!q.fillEl || !keys.length) return false;
      const val = keys.join('；');
      const ok = D.setValue(q.fillEl, val);
      CH.log(ok ? 'ok' : 'warn', '填空题已填：' + val);
      return ok;
    }

    const raw = keys.map((k) => String(k).trim()).filter(Boolean);
    let wanted = raw
      .filter((k) => /^[A-H]$/i.test(k) || (q.type === 'judge' && /^[TF]$/i.test(k)))
      .map((k) => k.toUpperCase());

    // 模型直接给了选项文字 → 反查字母
    if (wanted.length < raw.length) {
      const extra = resolveByText(
        q,
        raw.filter((k) => !/^[A-H]$/i.test(k))
      );
      for (const k of extra) if (!wanted.includes(k)) wanted.push(k);
    }
    // 判断题的 T/F 也要落到实际选项上
    if (q.type === 'judge') {
      wanted = wanted.map((k) => {
        if (k !== 'T' && k !== 'F') return k;
        if (q.platform === 'chaoxing') {
          const v = k === 'T' ? 'true' : 'false';
          const hit = q.options.find((o) => String(o.value).toLowerCase() === v);
          return hit ? hit.key : k === 'T' ? 'A' : 'B';
        }
        return k === 'T' ? judgeKey(q, true) : judgeKey(q, false);
      });
    }
    // 只保留页面真实存在的选项
    wanted = wanted.filter((k) => q.options.some((o) => o.key === k));

    if (!wanted.length) {
      CH.log('warn', '答案 "' + raw.join(',') + '" 对不上任何选项，跳过');
      return false;
    }

    if (q.platform === 'chaoxing') {
      return await fillCx(q, wanted);
    }

    if (q.type === 'multi') {
      const uniq = Array.from(new Set(wanted));
      if (uniq.length === 1) CH.log('warn', '多选题只有 1 个答案，按 1 项填');
      const ok = await fillMulti(q, uniq);
      if (!ok) {
        CH.log('warn', '多选回填校验不通过（页面选中态与答案不一致），请人工核对：' + q.stem.slice(0, 24));
      }
      return ok;
    }

    return await fillSingle(q, wanted[0]);
  };

  /* ------------------------------------------------------------------
   * 八、翻页 / 交卷
   * ------------------------------------------------------------------ */

  const NEXT_TEXTS = ['下一题', '下一页', '保存并继续', '下一道', '继续答题', '下一步'];
  const SUBMIT_TEXTS = ['提交答案', '提交试卷', '交卷', '确认提交', '提交本卷', '提交作业', '完成答题', '提交'];
  /* 超星新版「确认提交？」弹窗里的按钮就是「提交 / 取消」，必须把它算作确认 */
  const CONFIRM_TEXTS = ['确定', '确认', '是', '提交', '确定提交', '确认提交', '提交答案', '提交试卷', '继续提交', '立即提交', '好的', 'OK'];
  const CANCEL_TEXTS = ['取消', '关闭', '返回', '再想想', '否'];

  /** 确认按钮旁边（同一按钮行）有没有「取消 / 关闭」——这才是对话框的按钮组 */
  function nearCancel(el) {
    let p = el.parentElement;
    for (let i = 0; i < 2 && p && p !== document.body; i++) {
      const own = CH.oneline(p.textContent || '').replace(/\s/g, '');
      if (own.length > 40) break;
      for (const x of p.children) {
        if (x === el) continue;
        const t = CH.oneline(x.textContent || '').replace(/\s/g, '');
        if (t && t.length <= 4 && CANCEL_TEXTS.indexOf(t) >= 0) return p;
      }
      p = p.parentElement;
    }
    return null;
  }

  /** 页面上还有没有"确认 + 取消"成对出现的弹层 */
  function dialogOpen() {
    for (const el of D.byText(CONFIRM_TEXTS, { maxLen: 8 })) {
      if (nearCancel(el)) return true;
    }
    return false;
  }

  /** 点确认弹层里的"确认/提交"，返回被点的元素（exclude：已经点过的主按钮） */
  function clickDialogYes(exclude) {
    const fixed = ['.layui-layer-btn0', '.layui-layer-page .layui-layer-btn0', '#popok', '#confirmSubWin .bluebtn'];
    for (const sel of fixed) {
      let el = null;
      try {
        el = document.querySelector(sel);
      } catch (e) {
        el = null;
      }
      if (el && el !== exclude && D.visible(el) && D.click(el)) return el;
    }
    for (const el of D.byText(CONFIRM_TEXTS, { maxLen: 8 })) {
      if (el === exclude) continue;
      if (!nearCancel(el)) continue;
      if (D.click(el)) return el;
    }
    return null;
  }

  /** 页面题目指纹，用于判断"换题了" */
  function fingerprint() {
    try {
      const qs = Q.scan();
      return qs.map((q) => q.hash).join(',') || 'empty';
    } catch (e) {
      return 'err';
    }
  }

  /** 点"下一题"，返回是否真的换题了 */
  async function goNext() {
    const before = fingerprint();
    const el = D.clickByText(NEXT_TEXTS, { maxLen: 10 });
    if (!el) return false;
    CH.log('info', '点击「' + CH.oneline(el.textContent).slice(0, 10) + '」');
    const changed = await D.waitFor(() => fingerprint() !== before, 9000, 350);
    if (!changed) CH.log('warn', '点了下一题但页面题目没变化，可能已到最后一题');
    return changed;
  }

  /* 自动交卷安全闸：回填校验失败 / AI 低置信度的题，不允许无人确认就交卷 */
  const badFill = new Set();
  const lowConf = new Set();
  const answerOverride = new Map(); // 答错后页面给出正确答案时记下来，重做直接用
  const retryCount = new Map(); // 同一题重试次数，避免无限重做
  let lastSubmitOutcome = '';
  const AUTO_SUBMIT_CONF = 0.6;

  /** 是否还有没选的题；多选题只勾了 1 项会提醒一句 */
  function hasUnanswered() {
    try {
      for (const q of Q.scan()) {
        if (q.type === 'fill') {
          if (!q.fillEl || !CH.oneline(q.fillEl.value)) return true;
          continue;
        }
        const sel = Q.readSelection(q);
        if (sel.size === 0) return true;
        if (q.type === 'multi' && sel.size === 1 && q.options.length >= 3 && !warnedOnce.has('m1' + q.hash)) {
          warnedOnce.add('m1' + q.hash);
          CH.log('warn', '多选题只勾了 1 项，交卷前建议核对：' + q.stem.slice(0, 24));
        }
      }
    } catch (e) {
      /* ignore */
    }
    return false;
  }

  function inOverlayLike(el) {
    return !!D.climb(
      el,
      (n) => {
        const cls = (typeof n.className === 'string' ? n.className : '') + ' ' + (n.id || '');
        if (/dialog|modal|popup|pop-|mask|layer|confirm|overlay|alert|tips|toast/i.test(cls)) return true;
        if (n.getAttribute && n.getAttribute('role') === 'dialog') return true;
        try {
          const pos = getComputedStyle(n).position;
          if ((pos === 'fixed' || pos === 'absolute') && n !== document.body) return true;
        } catch (e) {
          /* ignore */
        }
        return false;
      },
      8
    );
  }

  function forgetQuestions(qs) {
    for (const q of qs || []) {
      answered.delete(q.hash);
      badFill.delete(q.hash);
      lowConf.delete(q.hash);
    }
  }

  /**
   * 提交后处理：答错/未通过时，不原地卡死。
   * 优先点「重新作答」并记录页面给出的正确答案；否则关闭提示、继续播放/学习。
   */
  async function handleSubmitResult() {
    await CH.sleep(700);
    let qs = [];
    try {
      qs = Q.scan();
    } catch (e) {
      qs = [];
    }
    const bodyText = CH.oneline(document.body ? document.body.innerText || document.body.textContent || '' : '');
    const wrong = /回答错误|答错|答案错误|不正确|未通过|不及格|再接再厉/.test(bodyText);

    // 页面给出「正确答案：A」时记下来，重做时直接填
    if (qs.length === 1) {
      const m = /(?:正确答案|参考答案)\s*[:：]\s*([A-H](?:\s*[,，、和\/]?\s*[A-H])*)/.exec(bodyText);
      if (m) {
        const keys = m[1].match(/[A-H]/g) || [];
        if (keys.length) answerOverride.set(qs[0].hash, keys);
      }
    }

    // 1) 重新作答 / 重做 / 重新测验
    const redo = D.byText(
      ['重新作答', '重新答题', '再做一次', '重做', '重考', '重新测验', '重新测试', '重新考试', '再试一次'],
      { maxLen: 10 }
    ).filter((el) => D.visible(el))[0];
    if (redo) {
      const tooMany = qs.length > 0 && qs.every((q) => (retryCount.get(q.hash) || 0) >= 2);
      if (!tooMany) {
        qs.forEach((q) => retryCount.set(q.hash, (retryCount.get(q.hash) || 0) + 1));
        forgetQuestions(qs);
        if (D.click(redo)) {
          CH.log('warn', '答题未通过，已点击「' + CH.oneline(redo.textContent).slice(0, 10) + '」准备重试');
          await CH.sleep(900);
          return 'redo';
        }
      } else {
        CH.log('warn', '同一题已重试多次仍未通过，改为关闭提示并继续');
      }
    }

    // 2) 关闭错误/成绩提示，继续播放或继续学习
    const resultCue = wrong || /得分|成绩|正确率|(?:回答|答案)正确|提交成功|已完成/.test(bodyText);
    const contTexts = ['继续播放', '继续学习', '继续观看', '返回课程', '返回', '知道了', '确定', '关闭'];
    const candsAll = D.byText(contTexts, { maxLen: 10 }).filter((el) => D.visible(el));
    const cands = candsAll.filter((el) => inOverlayLike(el));
    let pick =
      cands.find((el) => /继续播放|继续学习|继续观看/.test(CH.oneline(el.textContent))) ||
      cands.find((el) => /知道了|确定|关闭/.test(CH.oneline(el.textContent))) ||
      cands[0];
    // 章节测验成绩页的「继续学习 / 返回」可能只是普通按钮，不在弹层里
    if (!pick && resultCue) {
      pick = candsAll.find((el) => /继续播放|继续学习|继续观看|返回课程|返回/.test(CH.oneline(el.textContent)));
    }
    if (pick && (resultCue || cands.length)) {
      if (D.click(pick)) {
        CH.log('info', '答题后已点击「' + CH.oneline(pick.textContent).slice(0, 10) + '」继续');
        await CH.sleep(400);
        return 'dismissed';
      }
    }
    return 'none';
  }

  /** 交卷（带可撤销倒计时） */
  async function submit(force, noWait, opts) {
    const cfg = CH.state.settings.quiz;
    /* inline：视频弹题。弹题不提交视频就一直停着，所以不能因为读不到选中态就拦下 */
    const inline = !!(opts && opts.inline);
    lastSubmitOutcome = '';
    if (!force && hasUnanswered()) {
      if (!inline) {
        CH.log('warn', '还有题目没作答，暂不提交（可点面板「强制交卷」）');
        return false;
      }
      CH.log('warn', '弹题里有选项没读到选中态，仍然提交（视频弹题不提交会卡住）');
    }
    if (!force && !inline) {
      let cur = [];
      try { cur = Q.scan(); } catch (e) { cur = []; }
      const bad = cur.filter((q) => badFill.has(q.hash));
      if (bad.length) {
        CH.log('warn', '有 ' + bad.length + ' 道题回填后没读到选中态，已阻止自动交卷；请人工确认后点「强制交卷」');
        return false;
      }
      const unsure = cur.filter((q) => lowConf.has(q.hash));
      if (unsure.length) {
        CH.log('warn', '有 ' + unsure.length + ' 道题置信度低于 ' + Math.round(AUTO_SUBMIT_CONF * 100) + '%，已阻止自动交卷；确认答案后可点「强制交卷」');
        return false;
      }
    } else if (!force && inline) {
      let cur = [];
      try { cur = Q.scan(); } catch (e) { cur = []; }
      if (cur.filter((x) => badFill.has(x.hash)).length) CH.log('info', '弹题回填没读到选中态，照样提交');
    }
    const btn = D.byText(SUBMIT_TEXTS, { maxLen: 10 })[0];
    if (!btn) {
      CH.log('info', '没找到交卷按钮');
      return false;
    }
    const wait = noWait ? 0 : Math.max(0, Number(cfg.submitCountdown) || 0);
    for (let i = wait; i > 0; i--) {
      if (!CH.canRun()) {
        CH.log('info', '已取消交卷');
        if (CH.ui && CH.ui.setCountdown) CH.ui.setCountdown(0);
        return false;
      }
      if (i === wait) CH.log('warn', wait + ' 秒后自动交卷，按 Alt+S 或面板「停止」可撤销');
      if (CH.ui && CH.ui.setCountdown) CH.ui.setCountdown(i);
      await CH.sleep(1000);
    }
    if (CH.ui && CH.ui.setCountdown) CH.ui.setCountdown(0);
    if (!CH.canRun()) return false;

    if (!D.click(btn)) return false;
    CH.state.stats.submitted++;
    CH.log('ok', '已点击交卷：' + CH.oneline(btn.textContent).slice(0, 10));

    // 点完「提交」通常弹「确认提交？」层：先等它出现，再点层里的「提交 / 确定」
    await CH.sleep(400);
    if (!dialogOpen()) await D.waitFor(() => dialogOpen(), 2500, 300);
    let yes = clickDialogYes(btn);
    // 确认框可能由另一层文档弹出，iframe 里看不见也点不到 → 让同标签页其它 frame 去点
    if (!yes && !isTopFrame() && CH.frameCmd) {
      CH.log('info', '本框架没找到确认弹窗，交给页面其它框架点');
      CH.frameCmd('confirm-submit');
      await CH.sleep(800);
    }
    if (yes) {
      CH.log('ok', '已确认提交：' + CH.oneline(yes.textContent || '提交').slice(0, 10));
      const closed = await D.waitFor(() => !dialogOpen(), 4000, 350);
      if (!closed) {
        const again = clickDialogYes();
        if (again) CH.log('info', '弹窗还在，又点了一次「' + CH.oneline(again.textContent || '提交').slice(0, 10) + '」');
        else CH.log('warn', '提交确认弹窗没点掉：弹窗里没找到可点的确认按钮，请手动点「提交」');
      }
    } else {
      CH.log('info', '没出现确认弹窗，按已直接提交处理');
    }
    // 超星新版用自定义 #workpop / #confirmSubWin，通用文本查找可能点不到。
    if (document.querySelector('#workpop,#confirmSubWin,#verifyCodeWin')) {
      await confirmCxDialogs();
    }
    await CH.sleep(1200);
    // 视频弹题：提交成功后弹题会消失；还在说明刚才那一下没生效，补点一次
    if (inline) {
      const stillThere = Q.scan().length > 0 && D.byText(SUBMIT_TEXTS, { maxLen: 10 }).length > 0;
      if (stillThere) {
        const againBtn = D.byText(SUBMIT_TEXTS, { maxLen: 10 }).find((el) => el !== btn) || btn;
        CH.log('warn', '弹题还在，再点一次「' + CH.oneline(againBtn.textContent || '提交').slice(0, 10) + '」');
        D.click(againBtn);
        await CH.sleep(900);
      }
    }
    // 交卷后可能出成绩/错误提示：记正确答案、重做或关掉继续
    lastSubmitOutcome = await handleSubmitResult();
    return true;
  }

  Q.submit = submit;
  Q.lastSubmitOutcome = () => lastSubmitOutcome;
  Q.consumeSubmitOutcome = () => {
    const o = lastSubmitOutcome;
    lastSubmitOutcome = '';
    return o;
  };
  Q.submitInline = function () {
    return submit(true, true, { inline: true });
  };

  /* 已批阅的结果页：分数都出来了，再扫题只会重复作答 */
  function hasVideoOnPage() {
    try {
      if (CH.video && CH.video.hasVideo && CH.video.hasVideo()) return true;
    } catch (e) {
      /* ignore */
    }
    try {
      return !!document.querySelector('video');
    } catch (e) {
      return false;
    }
  }

  function isTopFrame() {
    try {
      return window.top === window;
    } catch (e) {
      return false;
    }
  }

  /** 视频弹题：只有「提交」没有「下一题」，且处在视频页或子框架里 */
  function isInlineQuiz() {
    try {
      // 作业 / 测验 / 考试页即使被 iframe 包着，也只是普通答题页，不能当弹题
      // 只看路径：域名里的 example / exam 字样不代表考试页
      const u = location.pathname + location.search;
      if (/doHomeWork|\/work\/|homeWork|exam|chapterTest|selectWorkQuestion/i.test(u)) return false;
      if (D.byText(['暂时保存'], { maxLen: 6 }).length) return false;
      if (!Q.scan().length) return false;
      if (!D.byText(SUBMIT_TEXTS, { maxLen: 10 }).length) return false;
      if (D.byText(NEXT_TEXTS, { maxLen: 10 }).length) return false;
      if (hasVideoOnPage()) return true;
      // 视频在另一个 frame 时，弹题所在的子框架里没有 video
      if (!isTopFrame()) return true;
      return /\/video\/|video\/index|player/i.test(location.pathname + location.search);
    } catch (e) {
      return false;
    }
  }
  Q.isInlineQuiz = isInlineQuiz;
  Q.clickDialogYes = function (exclude) {
    return clickDialogYes(exclude);
  };
  Q.dialogOpen = function () {
    return dialogOpen();
  };

  function isReviewedPage() {
    try {
      const u = location.pathname + location.search;
      if (/selectWorkQuestion|viewWork|workLook|examResult|scoreDetail/i.test(u)) return true;
      if (D.byText(['我的答案'], { maxLen: 24 }).length >= 2) return true;
    } catch (e) {
      /* ignore */
    }
    return false;
  }

  /** 结果页 / 交卷后：接着去下一节（本框架没有就广播给同标签页其它框架） */
  function nextSectionFromQuiz() {
    if (dialogOpen()) {
      CH.log('warn', '页面上还有弹窗没关，先不跳下一节');
      return false;
    }
    if (!CH.video || !CH.video.nextSection) return false;
    return CH.video.nextSection({ why: '本章已完成' });
  }

  Q.isReviewedPage = isReviewedPage;
  Q.nextSectionFromQuiz = nextSectionFromQuiz;

  /* ------------------------------------------------------------------
   * 九、单题作答
   * ------------------------------------------------------------------ */

  function judgeKey(q, isTrue) {
    const pool = isTrue ? JUDGE_TRUE : JUDGE_FALSE;
    const opt = q.options.find((o) => pool.includes(CH.oneline(o.text).replace(/\s/g, '')));
    return opt ? opt.key : isTrue ? 'T' : 'F';
  }

  /** Key 被拒：只提示一次并暂停自动化，避免每题刷一轮 401 */
  let authWarnedAt = 0;
  function noteAuthFail(detail) {
    const now = Date.now();
    if (now - authWarnedAt < 30000) return;
    authWarnedAt = now;
    CH.log('err', 'API Key 无效：' + String(detail || '401 认证失败').slice(0, 120));
    CH.log('warn', '答题已暂停。到设置页换一把可用的 Key（并发一次「测试连接」），再点面板「继续」');
    if (CH.pause) CH.pause('API Key 无效');
  }

  function askModel(payload) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage({ type: 'CH_ASK', payload }, (r) => {
          if (chrome.runtime.lastError) resolve({ ok: false, error: chrome.runtime.lastError.message });
          else if (r && !r.ok && r.authError) {
            noteAuthFail(r.error);
            resolve(r);
          } else resolve(r || { ok: false, error: '无响应' });
        });
      } catch (e) {
        resolve({ ok: false, error: e.message });
      }
    });
  }

  function normKeys(arr) {
    return (arr || [])
      .map((x) => String(x).trim().toUpperCase())
      .filter(Boolean);
  }

  /** 元素在顶层窗口视口里的位置（供后台截图裁剪用；跨域 iframe 时退回本 frame 坐标） */
  function topRectOf(el) {
    const r = el.getBoundingClientRect();
    let x = r.left;
    let y = r.top;
    try {
      let win = window;
      while (win !== win.top && win.frameElement) {
        const fr = win.frameElement.getBoundingClientRect();
        x += fr.left;
        y += fr.top;
        win = win.parent;
      }
    } catch (e) {
      /* 跨域 iframe 读不到外层坐标 */
    }
    let vw = window.innerWidth;
    let vh = window.innerHeight;
    try {
      vw = window.top.innerWidth || vw;
      vh = window.top.innerHeight || vh;
    } catch (e) {
      /* ignore */
    }
    return { x: Math.max(0, x), y: Math.max(0, y), w: r.width, h: r.height, vw, vh };
  }

  async function solveOne(q) {
    const cfg = CH.state.settings.quiz;

    // 1) 页面上已有答案，直接用（多选也是直接照抄）
    if (q.domAnswer && q.domAnswer.length) {
      const keys = q.domAnswer.map((k) => {
        if (k === 'T') return judgeKey(q, true);
        if (k === 'F') return judgeKey(q, false);
        return k;
      });
      CH.log('ok', '命中页面内答案：' + keys.join('') + ' ｜ ' + q.stem.slice(0, 28));
      const ok0 = await Q.fill(q, keys);
      answered.add(q.hash);
      if (ok0) {
        CH.state.stats.answered++;
        badFill.delete(q.hash);
      } else {
        badFill.add(q.hash);
      }
      return ok0;
    }

    // 1.5) 上次答错后页面显示了正确答案：重做时直接使用
    const forced = answerOverride.get(q.hash);
    if (forced && forced.length) {
      CH.log('ok', '使用答错后页面显示的正确答案：' + forced.join('') + ' ｜ ' + q.stem.slice(0, 28));
      const okF = await Q.fill(q, forced);
      answered.add(q.hash);
      if (okF) {
        CH.state.stats.answered++;
        badFill.delete(q.hash);
      } else {
        badFill.add(q.hash);
      }
      return okF;
    }

    // 2) 问大模型
    if (!CH.state.settings.apiKey) {
      CH.log('err', '还没填 API Key，请在插件设置里填写');
      CH.pause('缺少 API Key');
      return false;
    }

    const payload = {
      type: q.type,
      stem: q.stem,
      options: q.options.map((o) => ({ key: o.key, text: o.text })),
      hint: CH.state.settings.courseHint || '',
      mustMulti: false
    };

    // 视觉兜底：开启且已有视觉 Key（或与文本同服务商可复用文本 Key）才做滚动定位
    const _vs = CH.state.settings;
    const _visionReady =
      _vs.visionEnabled &&
      (_vs.visionApiKey || (_vs.visionProvider && _vs.visionProvider === _vs.provider && _vs.apiKey));
    if (_visionReady && q.container && typeof q.container.getBoundingClientRect === 'function') {
      try {
        if (typeof q.container.scrollIntoView === 'function') {
          q.container.scrollIntoView({ block: 'center', inline: 'nearest' });
          await CH.sleep(350);
        }
        const tr = topRectOf(q.container);
        if (tr.w > 0 && tr.h > 0) {
          payload.visionRect = { x: tr.x, y: tr.y, w: tr.w, h: tr.h };
          payload.visionViewport = { w: tr.vw, h: tr.vh };
        }
      } catch (e) {
        /* 定位失败就不带位置，后台会跳过视觉兜底 */
      }
    }

    let res = await askModel(payload);
    if (!res || !res.ok) {
      CH.log('err', 'AI 请求失败：' + ((res && res.error) || '未知错误'));
      return false;
    }

    let data = res.data || {};
    if (data.vision) CH.log('info', '视觉兜底生效：' + (data.model || '视觉模型') + ' 给出了答案');
    if (data.visionError) CH.log('warn', '视觉兜底未成功：' + data.visionError);
    let keys = normKeys(data.answer);
    let conf = typeof data.confidence === 'number' ? data.confidence : 0;

    // 3) 多选题只回了 1 个答案 → 追问一次（多选至少 2 个正确项，单答案大概率漏了）
    if (q.type === 'multi' && keys.length === 1 && cfg.retryMultiOnce !== false) {
      CH.log('warn', '多选题只返回 1 个选项，追问一次要全部正确项');
      const res2 = await askModel(Object.assign({}, payload, { mustMulti: true }));
      if (res2 && res2.ok) {
        const keys2 = normKeys((res2.data || {}).answer);
        if (keys2.length > keys.length) {
          keys = keys2;
          if (typeof (res2.data || {}).confidence === 'number') conf = res2.data.confidence;
          CH.log('ok', '追问后拿到多个答案：' + keys.join(''));
        } else {
          CH.log('warn', '追问后仍只有 1 个答案，按 1 项填');
        }
        if ((res2.data || {}).reason) CH.log('info', '理由：' + String(res2.data.reason).slice(0, 90));
      }
    }

    const fromCache = res.cache ? '（缓存）' : '';
    const modelTag = data.model ? ' · 模型 ' + data.model : '';
    CH.log(
      conf < 0.6 ? 'warn' : 'ok',
      '答案 ' + keys.join('') + '（' + q.type + '）置信度 ' + Math.round(conf * 100) + '%' + fromCache + modelTag +
        ' ｜ ' + q.stem.slice(0, 28)
    );
    if (data.reason) CH.log('info', '理由：' + String(data.reason).slice(0, 90));

    if (conf < AUTO_SUBMIT_CONF) lowConf.add(q.hash);
    else lowConf.delete(q.hash);

    if (conf < cfg.minConfidence) {
      CH.log('warn', '置信度低于阈值，按设置不自动填写');
      return false;
    }

    const ok = await Q.fill(q, keys);
    answered.add(q.hash);
    if (ok) {
      CH.state.stats.answered++;
      badFill.delete(q.hash);
    } else {
      badFill.add(q.hash);
      CH.log('warn', '回填后校验未通过，请人工核对一下');
    }
    return ok;
  }

  /* ------------------------------------------------------------------
   * 十、主循环
   * ------------------------------------------------------------------ */

  let running = false;
  let solving = false; // 防止定时器轮次与自动循环并发处理同一批题
  Q.isRunning = () => running;
  Q.isBusy = () => running || solving;

  Q.solveRound = async function (opts) {
    if (solving) return 0;
    solving = true;
    try {
      // 超星 font-cxsecret 字体加密：先在本地按字体字形映射还原文字，
      // 成功后题干/选项直接可读，后续走文本模型即可，无需视觉兜底。
      if (CH.fontCipher && typeof CH.fontCipher.decryptDocument === 'function') {
        try {
          await CH.fontCipher.decryptDocument(document);
        } catch (e) {
          CH.log('warn', '字体解密异常：' + e.message);
        }
      }
      const cfg = CH.state.settings.quiz;
      const qs = Q.scan();
      if (!qs.length) {
        if (!(opts && opts.silentEmpty)) {
          CH.log('info', '当前页面没有识别到题目');
          CH.log('warn', '排查：' + Q.diagnose());
        }
        return 0;
      }
      const todo = qs.filter((q) => !answered.has(q.hash)).slice(0, cfg.maxPerRound || 60);
      if (!todo.length) {
        CH.log('info', '本页 ' + qs.length + ' 道题都已处理过');
        return 0;
      }
      const multiCount = todo.filter((q) => q.type === 'multi').length;
      CH.log(
        'info',
        '识别到 ' + qs.length + ' 道题（多选 ' + multiCount + ' 道），本次处理 ' + todo.length + ' 道'
      );
      let n = 0;
      for (const q of todo) {
        if (!CH.canRun() && !(opts && opts.force)) break;
        try {
          await solveOne(q);
          n++;
        } catch (e) {
          CH.log('err', '单题处理异常：' + e.message);
        }
        await CH.sleep(cfg.thinkDelay || 800);
      }
      return n;
    } finally {
      solving = false;
    }
  };

  /** 全自动主循环：答题 → 下一题 → … → 交卷 */
  Q.autoLoop = async function (loopOpts) {
    if (running) return;
    running = true;
    const silentEmpty = !!(loopOpts && loopOpts.silentEmpty);
    if (!silentEmpty) CH.log('ok', '=== 开始自动答题 ===');
    // 已批阅的测验结果页：不答题，直接去下一节
    if (!hasVideoOnPage() && isReviewedPage()) {
      CH.log('info', '这是已批阅的测验结果页，跳过答题');
      if (CH.state.settings.quiz.autoNext) nextSectionFromQuiz();
      running = false;
      if (CH.ui) CH.ui.syncStatus();
      return;
    }
    let step = 0;
    try {
      while (CH.canRun() && step++ < 120) {
        await Q.solveRound({ silentEmpty });
        const cfg = CH.state.settings.quiz;

        if (!cfg.autoNext) {
          CH.log('ok', '按设置不自动翻页，本轮结束');
          break;
        }

        const moved = await goNext();
        if (!moved) {
          const left = Q.scan();
          // 视频弹题：只有「提交」没有「下一题」，必须提交才能继续播放
          const inlineQuiz = left.length > 0 && isInlineQuiz();
          if (inlineQuiz && cfg.autoSubmitInline !== false) {
            CH.log('info', '识别到视频弹题（只有「提交」没有「下一题」），提交后继续播放');
            await submit(false, true, { inline: true });
          } else if (cfg.autoSubmit && left.length) await submit(false);
          else if (!left.length) CH.log('info', '本页没有题目，脚本结束');
          // 答错且页面给了「重新作答」：清掉记忆，重新走一轮
          if (consumeSubmitOutcome() === 'redo') {
            CH.log('info', '本轮未通过，已重置答案记忆，重新作答');
            await CH.sleep(900);
            continue;
          }
          // 卷子交完 / 本页没题：接着走下一节，不要停在结果页
          if (cfg.autoNext && !inlineQuiz && !hasVideoOnPage()) nextSectionFromQuiz();
          break;
        }
        await CH.sleep(600);
      }
    } catch (e) {
      CH.log('err', '主循环异常：' + e.message);
    } finally {
      running = false;
      if (!silentEmpty || CH.state.stats.answered > 0) {
        CH.log('info', '=== 自动化结束，已作答 ' + CH.state.stats.answered + ' 题 ===');
      }
      if (CH.ui) CH.ui.syncStatus();
    }
  };
})();
