/* 题库识别回归测试 ①：真实站点常见结构（label[for] + 类名标题 + 页面内答案 + 纯 div 选项 + 填空） */
'use strict';
const { makeEnv, createAssert } = require('./helpers');
const ok = createAssert();

const HTML = `
<div class="exam-wrap">
  <!-- 1. 标准单选：input + label[for] + question-title -->
  <div class="question-item" id="wrap1">
    <div class="question-title">1. 下列哪个是 TCP/IP 协议栈中传输层的协议？</div>
    <div class="options">
      <input type="radio" name="ans1" id="ans1a" value="A"><label for="ans1a">A. HTTP</label>
      <input type="radio" name="ans1" id="ans1b" value="B"><label for="ans1b">B. TCP</label>
      <input type="radio" name="ans1" id="ans1c" value="C"><label for="ans1c">C. IP</label>
      <input type="radio" name="ans1" id="ans1d" value="D"><label for="ans1d">D. ARP</label>
    </div>
    <div class="score">(2 分)</div>
  </div>

  <!-- 2. 判断题：两个 radio，选项文字就是正确/错误 -->
  <div class="question-item" id="wrap2">
    <div class="question-title">2. 判断：TCP 是面向连接的可靠传输协议。</div>
    <div class="options">
      <label><input type="radio" name="ans2" value="1">正确</label>
      <label><input type="radio" name="ans2" value="0">错误</label>
    </div>
  </div>

  <!-- 3. 页面里直接写了正确答案 -->
  <div class="question-item" id="wrap3">
    <div class="question-title">3. OSI 参考模型共分几层？</div>
    <div class="options">
      <label><input type="radio" name="ans3" value="A">A. 5 层</label>
      <label><input type="radio" name="ans3" value="B">B. 7 层</label>
      <label><input type="radio" name="ans3" value="C">C. 4 层</label>
      <label><input type="radio" name="ans3" value="D">D. 6 层</label>
    </div>
    <div class="analysis">正确答案：B</div>
  </div>

  <!-- 4. 多选题：checkbox -->
  <div class="question-item" id="wrap4">
    <div class="question-title">4. 下列哪些属于面向对象的三大特性？（多选）</div>
    <div class="options">
      <label><input type="checkbox" name="ans4" value="A">A. 封装</label>
      <label><input type="checkbox" name="ans4" value="B">B. 继承</label>
      <label><input type="checkbox" name="ans4" value="C">C. 编译</label>
      <label><input type="checkbox" name="ans4" value="D">D. 多态</label>
    </div>
  </div>

  <!-- 5. 纯 div 选项，字母在独立 span 里 -->
  <div class="question-item" id="wrap5">
    <div class="stem">5. 以下哪些是 HTTP 的请求方法？（多选题）</div>
    <div class="opts">
      <div class="opt"><span class="ltr">A.</span>GET</div>
      <div class="opt"><span class="ltr">B.</span>POST</div>
      <div class="opt"><span class="ltr">C.</span>SEND</div>
      <div class="opt"><span class="ltr">D.</span>PUT</div>
    </div>
  </div>

  <!-- 6. 填空题 -->
  <div class="fill-item" id="wrap6">
    <div class="stem-line">6. 请填写 TCP 建立连接需要几次握手（填数字）。</div>
    <input type="text" id="fill6">
  </div>
</div>
`;

(async function main() {
  const { CH, document } = makeEnv(HTML);

  // 模拟真实前端框架：点一下给纯 div 选项加 selected 类
  document.querySelectorAll('#wrap5 .opt').forEach((el) => {
    el.addEventListener('click', () => el.classList.toggle('selected'));
  });

  const qs = CH.quiz.scan();

  console.log('\n[quiz-scan] 识别到 ' + qs.length + ' 道题');
  qs.forEach((q, i) => {
    console.log('   #' + (i + 1) + ' ' + q.type + ' | ' + q.stem.slice(0, 46) + ' | ' + q.options.map((o) => o.key).join(''));
  });

  ok.eq(qs.length, 6, '应识别出 6 道题');

  /* ---- 1 单选 ---- */
  const q1 = qs.find((q) => q.stem.indexOf('传输层') >= 0);
  ok(!!q1, '找到第 1 题（单选）');
  if (q1) {
    ok.eq(q1.type, 'single', '第 1 题类型为单选');
    ok.eq(q1.options.length, 4, '第 1 题有 4 个选项');
    ok.eq(q1.options.map((o) => o.key), ['A', 'B', 'C', 'D'], '第 1 题选项字母 A-D');
    ok.eq(q1.options[1].text, 'TCP', '第 1 题 B 选项文本正确');
    ok.eq(q1.domAnswer, null, '第 1 题没有页面内答案');
    ok.contains(q1.stem, 'TCP/IP', '第 1 题题干包含完整主干');
    ok(q1.stem.indexOf('(2 分)') < 0 && q1.stem.indexOf('2 分') < 0, '第 1 题题干不含分数字样');
    ok(q1.stem.indexOf('HTTP') < 0, '第 1 题题干不吞选项');
  }

  /* ---- 2 判断 ---- */
  const q2 = qs.find((q) => q.stem.indexOf('面向连接') >= 0);
  ok(!!q2, '找到第 2 题（判断）');
  if (q2) {
    ok.eq(q2.type, 'judge', '第 2 题被识别为判断题');
    ok.eq(q2.options.map((o) => o.text), ['正确', '错误'], '第 2 题选项文本为 正确/错误');
  }

  /* ---- 3 页面内答案 ---- */
  const q3 = qs.find((q) => q.stem.indexOf('OSI') >= 0);
  ok(!!q3, '找到第 3 题');
  if (q3) {
    ok.eq(q3.domAnswer, ['B'], '第 3 题解析出页面内答案 B');
    ok.eq(q3.type, 'single', '第 3 题类型为单选');
  }

  /* ---- 4 多选 ---- */
  const q4 = qs.find((q) => q.stem.indexOf('面向对象的三大特性') >= 0);
  ok(!!q4, '找到第 4 题（多选）');
  if (q4) {
    ok.eq(q4.type, 'multi', '第 4 题被识别为多选题');
    ok.eq(q4.options.length, 4, '第 4 题有 4 个选项');
  }

  /* ---- 5 纯 div ---- */
  const q5 = qs.find((q) => q.stem.indexOf('请求方法') >= 0);
  ok(!!q5, '找到第 5 题（纯 div 选项）');
  if (q5) {
    ok.eq(q5.options.length, 4, '第 5 题识别出 4 个纯 div 选项');
    ok.eq(q5.options.map((o) => o.text), ['GET', 'POST', 'SEND', 'PUT'], '第 5 题选项文本正确（字母已剥离）');
    ok.eq(q5.options.map((o) => o.key), ['A', 'B', 'C', 'D'], '第 5 题选项字母 A-D');
    ok.eq(q5.options[0].input, null, '第 5 题选项没有 input');
    ok.eq(q5.type, 'multi', '第 5 题按题干判定为多选');
  }

  /* ---- 6 填空 ---- */
  const q6 = qs.find((q) => q.stem.indexOf('几次握手') >= 0);
  ok(!!q6, '找到第 6 题（填空）');
  if (q6) {
    ok.eq(q6.type, 'fill', '第 6 题类型为填空');
    ok(!!q6.fillEl && q6.fillEl.id === 'fill6', '第 6 题绑定了输入框');
  }

  /* ---- 去重 ---- */
  const hashes = qs.map((q) => q.hash);
  ok.eq(new Set(hashes).size, hashes.length, '题目 hash 无重复');

  /* ---- 回填：单选 ---- */
  if (q1) {
    const okFill = await CH.quiz.fill(q1, ['B']);
    ok(okFill === true, '单选回填返回成功');
    ok(document.getElementById('ans1b').checked === true, '单选：B 被勾上');
    ok(document.getElementById('ans1a').checked === false, '单选：A 没被误勾');
  }

  /* ---- 回填：多选（重点回归：不能一次点两下互相抵消） ---- */
  if (q4) {
    const okFill2 = await CH.quiz.fill(q4, ['A', 'D']);
    ok(okFill2 === true, '多选回填返回成功');
    ok(document.getElementById('wrap4').querySelectorAll('input')[0].checked === true, '多选：A 被勾上');
    ok(document.getElementById('wrap4').querySelectorAll('input')[1].checked === false, '多选：B 未被误勾');
    ok(document.getElementById('wrap4').querySelectorAll('input')[2].checked === false, '多选：C 未被误勾');
    ok(document.getElementById('wrap4').querySelectorAll('input')[3].checked === true, '多选：D 被勾上');
  }

  /* ---- 回填：纯 div（无 input，靠 class 判定选中） ---- */
  if (q5) {
    // 真正被点的是 row（整行）；字母可能在独立的 span 里，所以 class 变化要看 row
    const target = q5.options[1].row || q5.options[1].el;
    const before = target.className;
    await CH.quiz.fill(q5, ['B']);
    const after = target.className;
    ok(/select|active|checked|chosen/i.test(after) || after !== before, '纯 div 选项点击后出现选中态');
  }

  /* ---- 回填：填空 ---- */
  if (q6) {
    const okFill3 = await CH.quiz.fill(q6, ['三次']);
    ok(okFill3 === true, '填空回填返回成功');
    ok.eq(document.getElementById('fill6').value, '三次', '填空：值已写入');
  }

  const res = ok.summary();
  module.exports = { fail: res.fail, pass: res.pass };
  process.exitCode = res.fail ? 1 : 0;
})().catch((e) => {
  console.log('CRASH ' + e.stack);
  process.exitCode = 99;
});
