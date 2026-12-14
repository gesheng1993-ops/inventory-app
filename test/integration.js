'use strict';
// 集成联调测试:直接读 Supabase 真实数据,验证积分表与库存表
// 运行: node test/integration.js
const PointsCore = require('../points-core.js');

const URL = 'https://uvrvlulyhaefsblypwxy.supabase.co';
const KEY = 'sb_publishable_vj6ZlrXKPcN3yao1qLNwrw_hNjv2kVd';

async function api(path, opts) {
  opts = opts || {};
  const res = await fetch(URL + '/rest/v1' + path, {
    method: opts.method || 'GET',
    headers: {
      'apikey': KEY,
      'Authorization': 'Bearer ' + KEY,
      'Content-Type': 'application/json',
      ...(opts.headers || {}),
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + (await res.text()));
  return res.json();
}

let passed = 0, failed = 0;
function check(name, fn) {
  return (async () => {
    try { await fn(); passed++; console.log('  ✓ ' + name); }
    catch (e) { failed++; console.log('  ✗ ' + name + '\n      ' + e.message); }
  })();
}

(async () => {
  console.log('\n[联调] 读取 Supabase 真实数据...\n');

  const employees = await api('/points_employees?select=*&order=sort_order.asc,name.asc');
  const events = await api('/points_events?select=*&order=id.asc');

  await check('员工表 8 名', () => {
    if (employees.length !== 8) throw new Error('实际 ' + employees.length);
  });
  await check('事件表 11 条', () => {
    if (events.length !== 11) throw new Error('实际 ' + events.length);
  });

  await check('所有员工均为 active', () => {
    const bad = employees.filter(e => !e.active);
    if (bad.length) throw new Error('非 active: ' + bad.map(e => e.name).join(','));
  });

  await check('2026-12 验收排名正确', () => {
    const names = employees.filter(e => e.active).map(e => e.name);
    const r = PointsCore.computeRanking(names, events, '2026-12');
    const got = r.list.map(x => x.rank + ':' + x.name + ':' + x.total).join(' | ');
    const expect = '1:小川:4 | 2:饭饭:0 | 2:小羊腿:0 | 2:周军:0 | 5:老张:-2 | 6:湛湛:-4 | 7:夏夏:-6 | 8:曹阿姨:-7';
    if (got !== expect) throw new Error('\n      实际: ' + got + '\n      期望: ' + expect);
    console.log('      排名: ' + got);
  });

  // 库存表完好性(迁移未破坏)
  const items = await api('/inventory_items?select=id');
  await check('库存食材 83 条(未受影响)', () => {
    if (items.length !== 83) throw new Error('实际 ' + items.length);
  });

  const logsHead = await fetch(URL + '/rest/v1/stock_logs?select=id', {
    headers: { 'apikey': KEY, 'Authorization': 'Bearer ' + KEY, 'Range': '0-0', 'Prefer': 'count=exact' },
  });
  const contentRange = logsHead.headers.get('content-range') || '';
  const total = parseInt(contentRange.split('/')[1], 10);
  await check('出入库记录无丢失(备份 2740 条,应 ≥2740)', () => {
    if (total < 2740) throw new Error('实际 ' + total + ' 少于备份,疑似数据丢失');
    console.log('      当前 ' + total + ' 条(备份后新增 ' + (total - 2740) + ' 条,线上仍在正常使用)');
  });

  console.log('\n========================================');
  console.log('联调通过 ' + passed + ' 项, 失败 ' + failed + ' 项');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('联调脚本异常:', e); process.exit(1); });
