/* ============================================================
   逃跑抄手 · 积分接龙 — 规则与排名核心(纯逻辑,无 DOM)
   同时供浏览器(<script> 全局 PointsCore)和 Node(require)使用
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PointsCore = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- 规则定义(固定选项) ----------
  // type: bonus=加分 / deduct=扣分; redLine: 是否红线; variable: 分值区间(仅店长评分)
  var RULES = [
    // 加分
    { key: 'appeal_bad_review',  name: '中差评申诉成功',        score: 3, redLine: false, type: 'bonus' },
    { key: 'suggestion_adopted', name: '有效经营建议被采纳',     score: 3, redLine: false, type: 'bonus' },
    { key: 'found_defect',       name: '主动发现产品异常避免损失', score: 3, redLine: false, type: 'bonus' },
    { key: 'innovation_adopted', name: '有效创新被采纳',         score: 3, redLine: false, type: 'bonus' },
    { key: 'manager_rating',     name: '店长综合评分',          score: 0, redLine: false, type: 'bonus', variable: [0, 5] },
    // 扣分
    { key: 'miss_item',          name: '漏放(含整份餐品)',      score: -2, redLine: false, type: 'deduct' },
    { key: 'production_error',   name: '制作错误',              score: -2, redLine: false, type: 'deduct' },
    { key: 'miss_note',          name: '遗漏顾客备注',          score: -2, redLine: false, type: 'deduct' },
    { key: 'duty_failure',       name: '岗位职责失误(经营问题/卡餐)', score: -3, redLine: false, type: 'deduct' },
    { key: 'foreign_object',     name: '异物',                 score: -5, redLine: true,  type: 'deduct' },
    { key: 'attitude_complaint', name: '服务态度导致投诉',       score: -6, redLine: true,  type: 'deduct' },
    { key: 'undercooked',        name: '未煮熟',                score: -8, redLine: true,  type: 'deduct' }
  ];

  function rulesByType(type) {
    return RULES.filter(function (r) { return r.type === type; });
  }
  function ruleByKey(key) {
    for (var i = 0; i < RULES.length; i++) if (RULES[i].key === key) return RULES[i];
    return null;
  }

  // ---------- 北京时区工具 ----------
  function beijingDateStr(now) {
    now = now || new Date();
    try {
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
    } catch (e) {
      // 兜底:本地按 UTC+8 偏移
      var d = new Date(now.getTime() + 8 * 3600000);
      var m = String(d.getUTCMonth() + 1).padStart(2, '0');
      var day = String(d.getUTCDate()).padStart(2, '0');
      return d.getUTCFullYear() + '-' + m + '-' + day;
    }
  }
  function monthOf(dateStr) { return (dateStr || '').slice(0, 7); }
  function beijingMonth() { return monthOf(beijingDateStr()); }

  // ---------- 单员工月度统计 ----------
  function computeStats(employeeNames, events, month) {
    var stats = {};
    (employeeNames || []).forEach(function (n) {
      if (n == null) return;
      stats[n] = { name: n, total: 0, red: 0, ded: 0, count: 0 };
    });
    (events || []).forEach(function (e) {
      if (e.status && e.status !== 'active') return;   // 只统计有效事件
      if (month && e.month !== month) return;
      var name = e.employee_name;
      if (name == null) return;
      if (!stats[name]) stats[name] = { name: name, total: 0, red: 0, ded: 0, count: 0 };
      var s = stats[name];
      var score = Number(e.score) || 0;
      s.total += score;
      s.count += 1;
      if (score < 0) s.ded += Math.abs(score);
      if (e.red_line === true || e.red_line === 'true') s.red += 1;
    });
    return stats;
  }

  // ---------- 排序比较器:总分降序 → 红线升序 → 扣分绝对值升序 → 姓名(仅稳定展示) ----------
  function compare(a, b) {
    if (b.total !== a.total) return b.total - a.total;
    if (a.red !== b.red) return a.red - b.red;
    if (a.ded !== b.ded) return a.ded - b.ded;
    return String(a.name || '').localeCompare(String(b.name || ''), 'zh');
  }

  // 是否完全并列(总分/红线/扣分绝对值三者相同,姓名不算排名条件)
  function tied(a, b) {
    return a.total === b.total && a.red === b.red && a.ded === b.ded;
  }

  // ---------- 计算排名 ----------
  // 返回 { list: [{name,total,red,ded,rank}], firstVacant: bool, isBottom: fn }
  function computeRanking(employeeNames, events, month) {
    var statsMap = computeStats(employeeNames, events, month);
    var all = Object.keys(statsMap).map(function (k) { return statsMap[k]; });
    all.sort(compare);

    var normal = all.filter(function (s) { return s.red < 3; });
    var bottom = all.filter(function (s) { return s.red >= 3; });
    var ordered = normal.concat(bottom);

    var firstVacant = false;
    // 榜首调整:首位若有红线,把最高位无红线者(含完全并列)移到首位;无人无红线则第一名空缺
    if (ordered.length && ordered[0].red > 0) {
      var firstCleanIdx = -1;
      for (var i = 0; i < ordered.length; i++) { if (ordered[i].red === 0) { firstCleanIdx = i; break; } }
      if (firstCleanIdx === -1) {
        firstVacant = true;
      } else {
        var head = ordered[firstCleanIdx];
        var tieGroup = ordered.filter(function (s) { return s.red === 0 && tied(s, head); });
        var others = ordered.filter(function (s) { return !(s.red === 0 && tied(s, head)); });
        ordered = tieGroup.concat(others);
      }
    }

    // 竞赛排名(1,2,2,2,5);第一名空缺时从 2 开始
    var rankStart = firstVacant ? 2 : 1;
    var result = [];
    var idx = 0;
    while (idx < ordered.length) {
      var j = idx;
      while (j < ordered.length && tied(ordered[j], ordered[idx])) j++;
      for (var k = idx; k < j; k++) {
        result.push({
          name: ordered[k].name,
          total: ordered[k].total,
          red: ordered[k].red,
          ded: ordered[k].ded,
          count: ordered[k].count,
          rank: rankStart,
          isBottom: ordered[k].red >= 3
        });
      }
      rankStart += (j - idx);
      idx = j;
    }

    return { list: result, firstVacant: firstVacant };
  }

  return {
    RULES: RULES,
    rulesByType: rulesByType,
    ruleByKey: ruleByKey,
    computeStats: computeStats,
    computeRanking: computeRanking,
    compare: compare,
    tied: tied,
    beijingDateStr: beijingDateStr,
    beijingMonth: beijingMonth,
    monthOf: monthOf
  };
});
