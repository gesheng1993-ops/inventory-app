'use strict';
// 本地自检脚本:校验 points.html / points.js 元素对齐、写操作、种子数据数量
const fs = require('fs');
const path = require('path');

const js = fs.readFileSync(path.join(__dirname, '..', 'points.js'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '..', 'points.html'), 'utf8');
const sql = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'points-migration.sql'), 'utf8');

let ok = 0, bad = 0;
function check(name, cond, detail) {
  if (cond) { ok++; console.log('  ✓ ' + name); }
  else { bad++; console.log('  ✗ ' + name + (detail ? '  → ' + detail : '')); }
}

console.log('\n[1] points.js 引用的元素 id 是否都存在于 points.html');
const ids = new Set();
let m;
const re1 = /\$\('#([A-Za-z0-9_]+)'\)/g;
while ((m = re1.exec(js))) ids.add(m[1]);
// 登录相关走 getElementById
const re3 = /getElementById\('([A-Za-z0-9_]+)'\)/g;
while ((m = re3.exec(js))) ids.add(m[1]);

const missing = [];
for (const id of ids) if (!html.includes('id="' + id + '"')) missing.push(id);
check('所有引用 id 均存在 (' + ids.size + ' 个)', missing.length === 0, '缺失: ' + missing.join(', '));

console.log('\n[2] 无物理删除(所有写操作应为 INSERT/PATCH)');
const deletes = js.match(/\.delete\(|method:\s*['"]DELETE/i);
check('points.js 无 DELETE 调用', !deletes, JSON.stringify(deletes));
const methods = [...js.matchAll(/method:\s*['"]([A-Z]+)['"]/g)].map(x => x[1]);
console.log('    写操作方法:', [...new Set(methods)].join(', '));
check('写操作仅 POST/PATCH', methods.every(x => x === 'POST' || x === 'PATCH'), methods.join(','));

console.log('\n[3] 撤销/恢复为状态标记,非物理删除');
check('撤销用 status:revoked', js.includes("status: 'revoked'"));
check('恢复用 status:active', js.includes("status: 'active'"));

console.log('\n[4] 迁移脚本幂等性');
check('CREATE TABLE IF NOT EXISTS', /CREATE TABLE IF NOT EXISTS/i.test(sql));
check('DROP POLICY IF EXISTS', /DROP POLICY IF EXISTS/i.test(sql));
check('ON CONFLICT ... DO NOTHING(员工)', /ON CONFLICT \(name\) DO NOTHING/.test(sql));
check('ON CONFLICT ... DO NOTHING(事件)', /ON CONFLICT \(idempotency_key\) DO NOTHING/.test(sql));

console.log('\n[5] 种子数据数量核对');
const empMatches = sql.match(/INSERT INTO points_employees[\s\S]*?ON CONFLICT \(name\) DO NOTHING/);
const empRows = empMatches ? (empMatches[0].match(/^\s*\('/gm) || []).length : 0;
const evMatches = sql.match(/INSERT INTO points_events[\s\S]*?ON CONFLICT \(idempotency_key\) DO NOTHING/);
const evRows = evMatches ? (evMatches[0].match(/^\s*\('/gm) || []).length : 0;
check('员工 8 名', empRows === 8, '实际 ' + empRows);
check('历史事件 11 条', evRows === 11, '实际 ' + evRows);

console.log('\n[6] RLS 与库存表一致(allow_all)');
check('points_employees 启用 RLS', /ALTER TABLE points_employees ENABLE ROW LEVEL SECURITY/.test(sql));
check('points_events 启用 RLS', /ALTER TABLE points_events ENABLE ROW LEVEL SECURITY/.test(sql));
check('不修改 inventory 表', !/inventory_items|stock_logs|shifts|shift_duties|placement_standards/.test(sql));

console.log('\n[7] 幂等键 / 重复提交防护');
check('前端生成幂等键', js.includes('idempotency_key'));
check('重复键错误处理', js.includes('isDuplicateKey') && js.includes('23505'));

console.log('\n========================================');
console.log('通过 ' + ok + ' 项, 失败 ' + bad + ' 项');
process.exit(bad ? 1 : 0);
