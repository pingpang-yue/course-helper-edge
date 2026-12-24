/* 离线回归测试入口：逐个执行 tests/*.test.js，汇总退出码与断言数 */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const dir = __dirname;
const files = fs
  .readdirSync(dir)
  .filter((f) => f.endsWith('.test.js'))
  .sort();

let failed = 0;
for (const f of files) {
  process.stdout.write('\n=== ' + f + ' ===\n');
  const r = spawnSync(process.execPath, [path.join(dir, f)], { stdio: 'inherit' });
  if (r.status !== 0) {
    failed++;
    process.stdout.write('  !! 退出码 ' + r.status + '\n');
  }
}

process.stdout.write('\n----------------------------------------\n');
if (failed) {
  process.stdout.write('有 ' + failed + ' 个测试文件未通过\n');
  process.exit(1);
}
process.stdout.write('全部测试文件通过\n');
