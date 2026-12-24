/* 超星学习通新版作业页（doHomeWorkNew / CeYanNew）回归：
 * 真实结构来自用户提供的页面源码：
 *   .singleQuesId > .TiMu；ul.Zy_ulTop > li[qid][qtype]；
 *   字母在 span.num_option[data]；答案写入 #answer{qid}；
 *   选中 class 是 check_answer，判断题 data=true/false。
 */
'use strict';
const { makeEnv, createAssert } = require('./helpers');
const ok = createAssert();

const HTML = `
<form id="form1">
  <h3 class="newTestType">一. 单选题（共2题）</h3>

  <div class="singleQuesId" id="question406848274" data="406848274">
    <div class="TiMu newTiMu">
      <div class="Zy_TItle clearfix">
        <i>1</i>
        <div class="clearfix font-cxsecret fontLabel">
          <span class="newZy_TItle">【单选题】</span>白磷慻慾燃点为30度，下慿说慺正慽慻为（）。
        </div>
      </div>
      <div class="clearfix">
        <ul class="Zy_ulTop w-top fl">
          <li class="font-cxsecret before-after" qid="406848274" qtype="0" role="radio">
            <label class="fl before"><span class="num_option choice406848274" data="A">A</span></label>
            <a class="fl after">选项甲</a>
          </li>
          <li class="font-cxsecret before-after" qid="406848274" qtype="0" role="radio">
            <label class="fl before"><span class="num_option choice406848274" data="B">B</span></label>
            <a class="fl after">选项乙</a>
          </li>
          <li class="font-cxsecret before-after" qid="406848274" qtype="0" role="radio">
            <label class="fl before"><span class="num_option choice406848274" data="C">C</span></label>
            <a class="fl after">选项丙</a>
          </li>
        </ul>
        <input type="hidden" name="answer406848274" id="answer406848274" value="" />
        <input type="hidden" id="answertype406848274" value="0" />
      </div>
    </div>
  </div>

  <div class="singleQuesId" id="question406848273" data="406848273">
    <div class="TiMu newTiMu">
      <div class="Zy_TItle clearfix">
        <i>2</i>
        <div class="clearfix font-cxsecret fontLabel">
          <span class="newZy_TItle">【单选题】</span>运输品的车尾拖在地上的链条作用是（）。
        </div>
      </div>
      <div class="clearfix">
        <ul class="Zy_ulTop w-top fl">
          <li qid="406848273" qtype="0" role="radio"><span class="num_option choice406848273" data="A">A</span><a class="after">甲</a></li>
          <li qid="406848273" qtype="0" role="radio"><span class="num_option choice406848273" data="B">B</span><a class="after">乙</a></li>
        </ul>
        <input type="hidden" name="answer406848273" id="answer406848273" value="" />
        <input type="hidden" id="answertype406848273" value="0" />
      </div>
    </div>
  </div>

  <h3 class="newTestType">二. 判断题（共2题）</h3>

  <div class="singleQuesId" id="question406848277" data="406848277">
    <div class="TiMu newTiMu" data="3">
      <div class="Zy_TItle clearfix">
        <i>3</i>
        <div class="clearfix font-cxsecret fontLabel">
          <span class="newZy_TItle">【判断题】</span>爆炸极限是化学物产生爆炸的最低浓度。（）
        </div>
      </div>
      <div class="clearfix">
        <div class="Py_tk">
          <ul class="Zy_ulTop w-top fl">
            <li qid="406848277" qtype="3" role="radio"><span class="num_option choice406848277" data="true">A</span><a class="after">对</a></li>
            <li qid="406848277" qtype="3" role="radio"><span class="num_option choice406848277" data="false">B</span><a class="after">错</a></li>
          </ul>
        </div>
        <input type="hidden" id="answer406848277" name="answer406848277" value="" />
        <input type="hidden" id="answertype406848277" name="answertype406848277" value="3" />
      </div>
    </div>
  </div>

  <div class="singleQuesId" id="question406848276" data="406848276">
    <div class="TiMu newTiMu" data="3">
      <div class="Zy_TItle clearfix">
        <i>4</i>
        <div class="clearfix font-cxsecret fontLabel">
          <span class="newZy_TItle">【判断题】</span>灭火时只要三个必要条件中的任意一个去掉就能灭火。（）
        </div>
      </div>
      <div class="clearfix">
        <div class="Py_tk">
          <ul class="Zy_ulTop w-top fl">
            <li qid="406848276" qtype="3" role="radio"><span class="num_option choice406848276" data="true">A</span><a class="after">对</a></li>
            <li qid="406848276" qtype="3" role="radio"><span class="num_option choice406848276" data="false">B</span><a class="after">错</a></li>
          </ul>
        </div>
        <input type="hidden" id="answer406848276" name="answer406848276" value="" />
        <input type="hidden" id="answertype406848276" name="answertype406848276" value="3" />
      </div>
    </div>
  </div>

  <div class="singleQuesId" id="question406848280" data="406848280">
    <div class="TiMu newTiMu">
      <div class="Zy_TItle clearfix">
        <i>5</i>
        <div class="fontLabel"><span class="newZy_TItle">【多选题】</span>下列哪些属于实验室安全要求？（）</div>
      </div>
      <ul class="Zy_ulTop">
        <li qid="406848280" qtype="1"><span class="num_option_dx choice406848280" data="A">A</span><a class="after">通风</a></li>
        <li qid="406848280" qtype="1"><span class="num_option_dx choice406848280" data="B">B</span><a class="after">饮食</a></li>
        <li qid="406848280" qtype="1"><span class="num_option_dx choice406848280" data="C">C</span><a class="after">护目镜</a></li>
      </ul>
      <input type="hidden" id="answer406848280" name="answer406848280" value="" />
      <input type="hidden" id="answertype406848280" value="1" />
    </div>
  </div>

  <a class="btnSubmit" role="button">提交</a>
</form>
`;

function emulatePage(w) {
  const d = w.document;
  // 模拟超星 addChoice：单选点击切换 check_answer，并把 data 写入 #answer{qid}
  d.querySelectorAll('li[qid][qtype="0"],li[qid][qtype="3"]').forEach((li) => {
    li.addEventListener('click', () => {
      const qid = li.getAttribute('qid');
      const wasOn = li.querySelector('.num_option').classList.contains('check_answer');
      d.querySelectorAll('.choice' + qid).forEach((s) => s.classList.remove('check_answer'));
      d.querySelectorAll('li[qid="' + qid + '"]').forEach((x) => x.setAttribute('aria-checked', 'false'));
      const hidden = d.getElementById('answer' + qid);
      if (wasOn) {
        hidden.value = '';
        li.setAttribute('aria-checked', 'false');
      } else {
        li.querySelector('.num_option').classList.add('check_answer');
        li.setAttribute('aria-checked', 'true');
        hidden.value = li.querySelector('.num_option').getAttribute('data');
      }
    });
  });
  // 模拟 addMultipleChoice：多选 toggle，隐藏域为选中 data 拼接
  d.querySelectorAll('li[qid][qtype="1"]').forEach((li) => {
    li.addEventListener('click', () => {
      const qid = li.getAttribute('qid');
      const mark = li.querySelector('.num_option_dx');
      mark.classList.toggle('check_answer_dx');
      const val = Array.from(d.querySelectorAll('.choice' + qid + '.check_answer_dx'))
        .map((s) => s.getAttribute('data'))
        .sort()
        .join('');
      d.getElementById('answer' + qid).value = val;
    });
  });
}

async function main() {
  const env = makeEnv(HTML);
  emulatePage(env.window);
  const Q = env.CH.quiz;

  const qs = Q.scan();
  ok.eq(qs.length, 5, '识别出 5 个超星题块（不再被通用字母扫描重复产出）');
  ok.eq(
    qs.map((q) => q.qid),
    ['406848274', '406848273', '406848277', '406848276', '406848280'],
    'qid 按题目顺序解析'
  );
  ok.eq(qs.map((q) => q.type), ['single', 'single', 'judge', 'judge', 'multi'], '题型 0/0/3/3/1 解析正确');
  ok.eq(qs[0].options.map((o) => o.key), ['A', 'B', 'C'], '单选选项键为 A/B/C');
  ok.eq(qs[2].options.map((o) => o.value), ['true', 'false'], '判断题保留 true/false 提交值');
  ok(qs[0].stem.indexOf('【单选题】') < 0, '题干去掉题型标签');
  ok.contains(qs[0].stem, '白磷', '题干正文保留');

  let done = await Q.fill(qs[0], ['B']);
  ok(done === true, '单选 B 回填读回成功');
  ok.eq(env.document.getElementById('answer406848274').value, 'B', '隐藏答案域写入 B');
  ok(
    qs[0].options[1].row.querySelector('.num_option').classList.contains('check_answer'),
    'B 选项出现超星选中 class'
  );

  done = await Q.fill(qs[2], ['T']);
  ok(done === true, '判断题“对”回填成功');
  ok.eq(env.document.getElementById('answer406848277').value, 'true', 'T 映射为超星 data=true');

  done = await Q.fill(qs[3], ['F']);
  ok.eq(env.document.getElementById('answer406848276').value, 'false', 'F 映射为超星 data=false');

  done = await Q.fill(qs[4], ['C', 'A']);
  ok(done === true, '多选 A/C 回填读回成功');
  ok.eq(env.document.getElementById('answer406848280').value, 'AC', '多选隐藏域为排序后的 AC');
  ok.eq(Array.from(Q.readSelection(qs[4])).sort().join(''), 'AC', 'readSelection 返回 AC');

  // 页面完全不响应点击时，最后兜底也必须写隐藏域，避免“看起来点了但提交空答案”。
  const env2 = makeEnv(HTML);
  const q2 = env2.CH.quiz.scan()[1];
  const forced = await env2.CH.quiz.fill(q2, ['A']);
  ok(forced === true, '无点击事件时通过隐藏域兜底并校验通过');
  ok.eq(env2.document.getElementById('answer406848273').value, 'A', '兜底隐藏域值为 A');

  const res = ok.summary();
  module.exports = { fail: res.fail, pass: res.pass };
  process.exitCode = res.fail ? 1 : 0;
}

main().catch((e) => {
  console.log('CRASH ' + (e && e.stack));
  process.exitCode = 99;
});
