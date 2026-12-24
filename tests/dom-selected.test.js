/* 选中态识别增强回归（v1.3.7）：超星自定义选项的选中 class 可能在多层祖先或内部图标上 */
'use strict';
const { makeEnv, createAssert } = require('./helpers');

const ok = createAssert();

/* ① 选中 class 在第 2~4 层祖先 */
{
  const env = makeEnv(
    '<ul>' +
      '<li class="answer-item active"><label><span class="dot"></span>' +
      '<input type="radio" name="q1"></label></li>' +
      '</ul>'
  );
  const input = env.document.querySelector('input');
  ok.eq(env.CH.dom.markSelected(input), true, '祖先 li.active 识别为选中');
}

/* ② 选中 class 直接落在选项行上 */
{
  const env = makeEnv(
    '<div class="option-row selected"><span class="check-icon"></span><span class="txt">对</span></div>'
  );
  const row = env.document.querySelector('.option-row');
  ok.eq(env.CH.dom.markSelected(row), true, '选项行 .selected 识别为选中');
}

/* ③ aria-checked 在祖先上 */
{
  const env = makeEnv(
    '<div role="radio" aria-checked="true"><div><i class="dot"></i>错</div></div>'
  );
  const i = env.document.querySelector('i');
  ok.eq(env.CH.dom.markSelected(i), true, '祖先 aria-checked=true 识别为选中');
}

/* ④ 普通未选中行不能误判（option 类名里不能被当成 on/sel） */
{
  const env = makeEnv('<div class="option"><span class="letter">A</span>不到30度</div>');
  const row = env.document.querySelector('.option');
  ok.eq(env.CH.dom.markSelected(row), false, '未选中的普通 option 行不误判');
}

/* ⑤ 题块容器带 active/current：不能把第一题未选中的选项误判成已选中 */
{
  const env = makeEnv(
    '<div class="question-item active current">' +
      '<div class="question-title">1【单选题】人体在电磁场作用下会受到不同程度的伤害，其原因是?</div>' +
      '<div class="option-list">' +
        '<div class="option-item"><span class="circle"><span>A</span></span><span class="content">电流</span></div>' +
        '<div class="option-item"><span class="circle"><span>B</span></span><span class="content">电压</span></div>' +
      '</div>' +
    '</div>'
  );
  const rows = env.document.querySelectorAll('.option-item');
  ok.eq(env.CH.dom.markSelected(rows[0]), false, '题块容器 active/current 不会让未选中的选项误判');
  rows[1].classList.add('active');
  ok.eq(env.CH.dom.markSelected(rows[1]), true, '选项行自身 active 仍识别为选中');
  rows[1].classList.remove('active');
  rows[1].querySelector('.circle').classList.add('active');
  ok.eq(env.CH.dom.markSelected(rows[1]), true, '选项行内圆圈 active 仍识别为选中');
}

const s = ok.summary();
process.exit(s.fail ? 1 : 0);
