// 积分排名算法单元测试(Node 运行: node test/points-core.test.js)
'use strict';
const assert = require('assert');
const PointsCore = require('../points-core.js');

const R = PointsCore;
let passed = 0, failed = 0;

function check(name, fn) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (e) { failed++; console.log('  ✗ ' + name + '\n      ' + e.message); }
}

function ev(name, month, score, red, key) {
  return { employee_name: name, month, score, red_line: red, status: 'active', rule_key: key || 'x' };
}

console.log('\n[1] 2026年12月历史导入验收排名');
check('排名与预期一致', () => {
  const names = ['小川', '饭饭', '小羊腿', '周军', '老张', '湛湛', '夏夏', '曹阿姨'];
  const events = [
    ev('曹阿姨', '2026-12', -2, false), ev('湛湛', '2026-12', -2, false),
    ev('小川', '2026-12', 3, false), ev('小川', '2026-12', 3, false),
    ev('曹阿姨', '2026-12', -5, false), ev('湛湛', '2026-12', -2, false),
    ev('老张', '2026-12', -2, false), ev('夏夏', '2026-12', -2, false),
    ev('夏夏', '2026-12', -2, false), ev('夏夏', '2026-12', -2, false),
    ev('小川', '2026-12', -2, false)
  ];
  const r = R.computeRanking(names, events, '2026-12');
  const got = r.list.map(x => x.rank + ':' + x.name + ':' + x.total).join(' | ');
  const expect = '1:小川:4 | 2:饭饭:0 | 2:小羊腿:0 | 2:周军:0 | 5:老张:-2 | 6:湛湛:-4 | 7:夏夏:-6 | 8:曹阿姨:-7';
  assert.strictEqual(got, expect);
  assert.strictEqual(r.firstVacant, false);
});

console.log('\n[2] 榜首有红线 → 无红线最高者递补');
check('有红线者不得第一', () => {
  const names = ['A', 'B', 'C'];
  const events = [
    ev('A', '2026-12', 12, true),   // 总分最高但有红线
    ev('B', '2026-12', 10, false),
    ev('C', '2026-12', 8, false)
  ];
  const r = R.computeRanking(names, events, '2026-12');
  const got = r.list.map(x => x.rank + ':' + x.name).join(' | ');
  assert.strictEqual(got, '1:B | 2:A | 3:C');
});

console.log('\n[3] 全员有红线 → 第一名空缺');
check('第一名空缺,从第二名开始', () => {
  const names = ['A', 'B', 'C'];
  const events = [
    ev('A', '2026-12', 20, true),
    ev('B', '2026-12', 10, true),
    ev('C', '2026-12', 5, true)
  ];
  const r = R.computeRanking(names, events, '2026-12');
  assert.strictEqual(r.firstVacant, true);
  assert.strictEqual(r.list[0].rank, 2);
  const got = r.list.map(x => x.rank + ':' + x.name).join(' | ');
  assert.strictEqual(got, '2:A | 3:B | 4:C');
});

console.log('\n[4] 红线 ≥3 进末尾组');
check('末尾组排在普通员工之后', () => {
  const names = ['高分红线', '正常', '普通红线'];
  const events = [
    ev('高分红线', '2026-12', 100, true), ev('高分红线', '2026-12', 1, true), ev('高分红线', '2026-12', 1, true), // 红线3次
    ev('正常', '2026-12', 5, false),
    ev('普通红线', '2026-12', 2, true)
  ];
  const r = R.computeRanking(names, events, '2026-12');
  const got = r.list.map(x => x.rank + ':' + x.name + '(red' + x.red + ')').join(' | ');
  // 正常(red0)第一;普通红线(red1)第二;高分红线(red3)末尾
  assert.strictEqual(got, '1:正常(red0) | 2:普通红线(red1) | 3:高分红线(red3)');
});

console.log('\n[5] 完全相同并列 → 竞赛排名');
check('1,2,2,2,5 式排名', () => {
  const names = ['A', 'B', 'C', 'D', 'E'];
  const events = [
    ev('A', '2026-12', 10, false),
    ev('B', '2026-12', 5, false), ev('C', '2026-12', 5, false), ev('D', '2026-12', 5, false),
    ev('E', '2026-12', 0, false)
  ];
  const r = R.computeRanking(names, events, '2026-12');
  const got = r.list.map(x => x.rank).join(',');
  assert.strictEqual(got, '1,2,2,2,5');
});

console.log('\n[6] 撤销(revoked)不参与计分');
check('revoked 事件被排除', () => {
  const names = ['A', 'B'];
  const events = [
    ev('A', '2026-12', 5, false),
    { employee_name: 'A', month: '2026-12', score: -20, red_line: true, status: 'revoked' },
    ev('B', '2026-12', 3, false)
  ];
  const r = R.computeRanking(names, events, '2026-12');
  const a = r.list.find(x => x.name === 'A');
  assert.strictEqual(a.total, 5);
  assert.strictEqual(a.red, 0);
});

console.log('\n[7] 跨月统计(只统计当月)');
check('只累计目标月事件', () => {
  const names = ['A'];
  const events = [
    ev('A', '2026-11', 100, false),
    ev('A', '2026-12', 4, false)
  ];
  const r = R.computeRanking(names, events, '2026-12');
  assert.strictEqual(r.list[0].total, 4);
});

console.log('\n[8] 北京时区工具');
check('beijingDateStr 返回 YYYY-MM-DD', () => {
  assert.match(R.beijingDateStr(new Date('2026-12-14T00:00:00Z')), /^\d{4}-\d{2}-\d{2}$/);
});
check('beijingMonth 返回 YYYY-MM', () => {
  assert.match(R.beijingMonth(), /^\d{4}-\d{2}$/);
});

console.log('\n========================================');
console.log('通过 ' + passed + ' 项,失败 ' + failed + ' 项');
process.exit(failed ? 1 : 0);
