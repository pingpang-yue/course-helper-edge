/* 超星 font-cxsecret 字体解密回归：
 * 用真实加密字体（tests/fixtures/cx-font.b64）+ 对应的 OCS 映射子集，
 * 验证「解析字体 → 字形路径 MD5 → 反查映射 → 还原 DOM → 扫描题目」链路。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { makeEnv, createAssert } = require('./helpers');
const ok = createAssert();

const b64 = fs.readFileSync(path.join(__dirname, 'fixtures', 'cx-font.b64'), 'utf8').trim();
const table = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'cx-font-table.json'), 'utf8'));
const bytes = Uint8Array.from(Buffer.from(b64, 'base64'));

const HTML = `
<style id="cxSecretStyle">
  @font-face{font-family:'font-cxsecret';src:url('data:application/font-ttf;charset=utf-8;base64,${b64}') format('truetype');}
  .font-cxsecret{font-family:'font-cxsecret' !important;}
</style>
<form id="form1">
  <div class="singleQuesId" id="question405178435" data="405178435">
    <div class="TiMu newTiMu">
      <div class="Zy_TItle clearfix">
        <i>1</i>
        <div class="clearfix font-cxsecret fontLabel">
          <span class="newZy_TItle">【单选题】</span>关于嵦度和嵧本，下列说法正确的是（）。
        </div>
      </div>
      <ul class="Zy_ulTop">
        <li class="font-cxsecret" qid="405178435" qtype="0" role="radio">
          <span class="num_option" data="A">A</span><a class="fl after">嵦度</a>
        </li>
        <li class="font-cxsecret" qid="405178435" qtype="0" role="radio">
          <span class="num_option" data="B">B</span><a class="fl after">嵧本</a>
        </li>
        <li class="font-cxsecret" qid="405178435" qtype="0" role="radio">
          <span class="num_option" data="C">C</span><a class="fl after">嵨藏</a>
        </li>
        <li class="font-cxsecret" qid="405178435" qtype="0" role="radio">
          <span class="num_option" data="D">D</span><a class="fl after">嵪嵩兰嵫</a>
        </li>
      </ul>
      <input type="hidden" name="answer405178435" id="answer405178435" value="" />
      <input type="hidden" id="answertype405178435" value="0" />
    </div>
  </div>
</form>`;

(async () => {
  const { window: w, document, CH } = makeEnv(HTML, {
    files: ['shared.js', 'vendor/font-libs.js', 'font-decrypt.js', 'dom.js', 'quiz.js']
  });

  ok(!!w && !!CH.fontCipher, '字体解密模块已挂载到 CH.fontCipher');
  ok(!!w.Typr && !!w.Typr.U && typeof w.md5 === 'function', 'Typr.js / Typr.U / md5 已加载');

  const src = CH.fontCipher.extractFontSource(document);
  ok(!!(src && src.base64), '能从 <style> 的 @font-face 中提取 base64 字体');
  ok(CH.fontCipher.validFontHead(bytes), '字体头校验通过（TrueType）');

  const map = CH.fontCipher.buildMap(bytes, table);
  ok.eq(map.size, Object.keys(table).length, '字体指纹全部命中映射表');
  ok.eq(CH.fontCipher.decryptText('嵦度和嵧本', map), '印度和日本', '纯函数解密字符串');
  ok.eq(CH.fontCipher.decryptText('普通文字不变', map), '普通文字不变', '不含密文字符的文本保持不变');

  // 解密前扫描到的是乱码
  const before = CH.quiz.scan();
  ok.eq(before.length, 1, '解密前能扫描到 1 道超星题');
  ok.contains(before[0].stem, '嵦度', '解密前题干包含密文字符');

  const res = await CH.fontCipher.decryptDocument(document, { table });
  ok(res.ok && res.chars > 0, 'decryptDocument 成功并统计替换字符数', JSON.stringify(res));
  ok.eq(document.querySelectorAll('.font-cxsecret').length, 0, '解密后移除所有 font-cxsecret 类');
  ok.contains(document.querySelector('.fontLabel').textContent, '印度和日本', '题干 DOM 已还原为正常文字');
  ok.eq(document.querySelector('a.after').textContent, '印度', '选项 DOM 已还原为正常文字');

  const qs = CH.quiz.scan();
  ok.eq(qs.length, 1, '解密后仍能扫描到 1 道题');
  ok.eq(qs[0].type, 'single', '题型识别为单选');
  ok.eq(qs[0].stem, '关于印度和日本，下列说法正确的是（）。', '扫描到的题干为正常中文');
  ok.eq(qs[0].options.map((o) => o.text), ['印度', '日本', '西藏', '斯里兰卡'], '扫描到的选项为正常中文');

  const again = await CH.fontCipher.decryptDocument(document, { table });
  ok(again.ok && again.chars === 0 && again.reason === 'no-target', '再次调用无待解密元素时直接跳过');

  // 没有加密字体的页面：不应误伤普通文字
  const plain = makeEnv('<div class="singleQuesId" id="question1"><div class="fontLabel">普通题目</div></div>', {
    files: ['shared.js', 'vendor/font-libs.js', 'font-decrypt.js', 'dom.js', 'quiz.js']
  });
  const noFont = await plain.CH.fontCipher.decryptDocument(plain.document, { table });
  ok(noFont.ok && noFont.reason === 'no-target', '无加密容器页面直接跳过');
  ok.eq(plain.document.querySelector('.fontLabel').textContent, '普通题目', '普通题目文字保持不变');

  // 有 .font-cxsecret 但页面没有字体声明：返回 no-font，不误改文字
  const noFont2 = makeEnv('<div class="font-cxsecret">嵦度</div>', {
    files: ['shared.js', 'vendor/font-libs.js', 'font-decrypt.js', 'dom.js', 'quiz.js']
  });
  const r2 = await noFont2.CH.fontCipher.decryptDocument(noFont2.document, { table });
  ok(r2.ok === false && r2.reason === 'no-font', '缺少字体声明时返回 no-font');
  ok.eq(noFont2.document.querySelector('.font-cxsecret').textContent, '嵦度', '失败时不改动页面文字');

  const s = ok.summary();
  process.exit(s.fail ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});