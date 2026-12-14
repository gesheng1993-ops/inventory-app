// ==================== 逃跑抄手 · 积分接龙 ====================
var PC = window.PointsCore;

function $(s) { return document.querySelector(s); }
function $$(s) { return document.querySelectorAll(s); }

var state = {
  employees: [],      // 全部员工(含停用)
  events: [],         // 全部事件
  selectedName: localStorage.getItem('pointsSelectedName') || '',
  selectedMonth: PC.beijingMonth(),
  currentType: 'deduct',
  pendingKey: null,   // 当前提交幂等键(重试复用)
  revokeId: null,
  editingId: null     // 正在编辑的事件 id
};

var el = {
  selfNameSelect: $('#selfNameSelect'), monthSelect: $('#monthSelect'), refreshBtn: $('#refreshBtn'),
  offlineBanner: $('#offlineBanner'),
  leaderboard: $('#leaderboard'), pointsSelf: $('#pointsSelf'),
  pointsDetail: $('#pointsDetail'), pointsRules: $('#pointsRules'),
  btnAddBonus: $('#btnAddBonus'), btnAddDeduct: $('#btnAddDeduct'),
  modalOverlay: $('#modalOverlay'), modalClose: $('#modalClose'), modalTitle: $('#modalTitle'),
  typeTabs: $('#typeTabs'), empSelect: $('#empSelect'), ruleSelect: $('#ruleSelect'),
  scoreGroup: $('#scoreGroup'), scoreInput: $('#scoreInput'),
  descInput: $('#descInput'), dateInput: $('#dateInput'),
  btnSubmit: $('#btnSubmit'), modalError: $('#modalError'),
  revokeOverlay: $('#revokeOverlay'), revokeReason: $('#revokeReason'),
  revokeConfirm: $('#revokeConfirm'), revokeCancel: $('#revokeCancel'),
  toast: $('#toast')
};

function escHtml(str) {
  var d = document.createElement('div'); d.textContent = (str == null ? '' : String(str)); return d.innerHTML;
}
function showToast(msg, type) {
  var t = el.toast; t.textContent = msg; t.className = 'toast ' + (type || '') + ' show';
  clearTimeout(t._timer); t._timer = setTimeout(function () { t.className = 'toast'; }, 2000);
}
function activeNames() { return state.employees.filter(function (e) { return e.active; }).map(function (e) { return e.name; }); }

// ==================== 登录(沿用统一密码,不新增) ====================
(function initLogin() {
  if (checkLogin()) { document.getElementById('loginOverlay').style.display = 'none'; return; }
  document.getElementById('loginOverlay').style.display = 'flex';
  document.getElementById('loginBtn').addEventListener('click', function () {
    if (doLogin(document.getElementById('loginPwd').value)) {
      document.getElementById('loginOverlay').style.display = 'none';
    } else {
      document.getElementById('loginError').textContent = '密码错误';
    }
  });
  document.getElementById('loginPwd').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') document.getElementById('loginBtn').click();
  });
})();

// ==================== 数据获取 ====================
async function fetchEmployees() {
  state.employees = await api('/points_employees?select=*&order=sort_order.asc,name.asc');
}
async function fetchEvents() {
  var all = [], from = 0, size = 1000;
  while (true) {
    var page = await api('/points_events?select=*&order=id.asc', { headers: { Range: from + '-' + (from + size - 1) } });
    all = all.concat(page || []);
    if ((page || []).length < size) break;
    from += size;
  }
  state.events = all;
}

// ==================== 渲染 ====================
function renderMonthSelect() {
  var months = {};
  state.events.forEach(function (e) { if (e.month) months[e.month] = true; });
  var cur = PC.beijingMonth();
  months[cur] = true;
  var list = Object.keys(months).sort().reverse();
  if (!months[state.selectedMonth]) state.selectedMonth = cur;
  el.monthSelect.innerHTML = list.map(function (m) {
    return '<option value="' + m + '"' + (m === state.selectedMonth ? ' selected' : '') + '>' + m + (m === cur ? ' (本月)' : '') + '</option>';
  }).join('');
}

function renderSelfSelect() {
  var actives = state.employees.filter(function (e) { return e.active; });
  el.selfNameSelect.innerHTML = '<option value="">选择姓名</option>' +
    actives.map(function (e) {
      return '<option value="' + escHtml(e.name) + '"' + (e.name === state.selectedName ? ' selected' : '') + '>' + escHtml(e.name) + '</option>';
    }).join('');
}

function ranking() {
  return PC.computeRanking(activeNames(), state.events, state.selectedMonth);
}

function renderSelf() {
  var r = ranking();
  var me = null;
  for (var i = 0; i < r.list.length; i++) if (r.list[i].name === state.selectedName) { me = r.list[i]; break; }
  if (!me) {
    el.pointsSelf.innerHTML = '<div class="empty-state">请在上方选择姓名</div>';
    return;
  }
  var score = me.total > 0 ? '+' + me.total : String(me.total);
  el.pointsSelf.innerHTML =
    '<div class="self-grid">' +
      '<div class="self-cell"><div class="self-num">' + score + '</div><div class="self-label">本月积分</div></div>' +
      '<div class="self-cell"><div class="self-num">' + me.rank + '</div><div class="self-label">排名</div></div>' +
      '<div class="self-cell"><div class="self-num">' + me.red + '</div><div class="self-label">红线次数</div></div>' +
      '<div class="self-cell"><div class="self-num">' + me.count + '</div><div class="self-label">记录数</div></div>' +
    '</div>' +
    (r.firstVacant ? '<div class="self-vacant">本月第一名空缺(全员有红线)</div>' : '');
}

function renderLeaderboard() {
  var r = ranking();
  if (!r.list.length) { el.leaderboard.innerHTML = '<div class="empty-state">本月暂无记录</div>'; return; }
  var html = r.firstVacant ? '<div class="lb-vacant">第一名空缺(全员有红线)</div>' : '';
  html += r.list.map(function (p) {
    var cls = 'lb-row' + (p.name === state.selectedName ? ' lb-me' : '') + (p.isBottom ? ' lb-bottom' : '');
    var medal = p.rank === 1 ? '🥇' : p.rank === 2 ? '🥈' : p.rank === 3 ? '🥉' : p.rank;
    var score = p.total > 0 ? '+' + p.total : String(p.total);
    var redBadge = p.red > 0 ? '<span class="lb-red">红线×' + p.red + '</span>' : '';
    return '<div class="' + cls + '">' +
      '<span class="lb-rank">' + medal + '</span>' +
      '<span class="lb-name">' + escHtml(p.name) + redBadge + '</span>' +
      '<span class="lb-score">' + score + '</span>' +
    '</div>';
  }).join('');
  el.leaderboard.innerHTML = html;
}

function editHistoryHtml(e) {
  var log = Array.isArray(e.edit_log) ? e.edit_log : [];
  if (!log.length) return '';
  return '<div class="d-edits">' + log.map(function (item, i) {
    var before = item.before || {};
    var after = item.after || {};
    var changes = [];
    if (before.employee_name !== after.employee_name) changes.push('员工 ' + (before.employee_name || '') + '→' + (after.employee_name || ''));
    if (before.rule_name !== after.rule_name) changes.push('事项 ' + (before.rule_name || '') + '→' + (after.rule_name || ''));
    if (Number(before.score) !== Number(after.score)) changes.push('分值 ' + before.score + '→' + after.score);
    if (before.occurrence_date !== after.occurrence_date) changes.push('日期 ' + (before.occurrence_date || '') + '→' + (after.occurrence_date || ''));
    if (before.description !== after.description) changes.push('说明已修改');
    var time = (item.edited_at || '').slice(0, 16).replace('T', ' ');
    return '<div class="d-edit-item">' +
      '<span class="d-edit-tag">改' + (log.length > 1 ? (i + 1) : '') + '</span>' +
      '<span class="d-edit-body">' + escHtml(changes.join('；') || '内容已更新') + '</span>' +
      '<span class="d-edit-meta">' + (item.operator ? escHtml(item.operator) + ' · ' : '') + escHtml(time) + '</span>' +
    '</div>';
  }).join('') + '</div>';
}

function renderDetail() {
  var list = state.events.filter(function (e) { return e.month === state.selectedMonth; })
    .sort(function (a, b) { return a.occurrence_date < b.occurrence_date ? 1 : (a.occurrence_date > b.occurrence_date ? -1 : (a.id < b.id ? 1 : -1)); });
  if (!list.length) { el.pointsDetail.innerHTML = '<div class="empty-state">本月暂无记录</div>'; return; }
  el.pointsDetail.innerHTML = list.map(function (e) {
    var sign = Number(e.score) > 0 ? '+' : '';
    var revoked = e.status === 'revoked';
    var redTag = e.red_line ? '<span class="d-red">红线</span>' : '';
    return '<div class="d-item' + (revoked ? ' d-revoked' : '') + '" data-id="' + e.id + '">' +
      '<div class="d-head">' +
        '<span class="d-name">' + escHtml(e.employee_name) + '</span>' + redTag +
        '<span class="d-score">' + sign + e.score + '</span>' +
      '</div>' +
      '<div class="d-rule">' + escHtml(e.rule_name) + (e.description ? ' · ' + escHtml(e.description) : '') + '</div>' +
      '<div class="d-meta">' + e.occurrence_date +
        (e.operator ? ' · 登记:' + escHtml(e.operator) : '') +
        (revoked ? ' · <span class="d-revoked-tag">已撤销(' + escHtml(e.revoke_reason || '未填原因') + ')</span>' : '') +
      '</div>' +
      '<div class="d-actions">' +
        (revoked
          ? '<button class="d-btn" data-act="restore">恢复</button>'
          : '<button class="d-btn" data-act="edit">编辑</button><button class="d-btn d-btn-danger" data-act="revoke">撤销</button>') +
      '</div>' +
      editHistoryHtml(e) +
    '</div>';
  }).join('');
  el.pointsDetail.querySelectorAll('.d-btn').forEach(function (btn) {
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var id = parseInt(btn.closest('.d-item').dataset.id, 10);
      if (btn.dataset.act === 'revoke') openRevoke(id);
      else if (btn.dataset.act === 'restore') restoreEvent(id);
      else if (btn.dataset.act === 'edit') openEdit(id);
    });
  });
}

function renderRules() {
  var bonus = PC.rulesByType('bonus'), deduct = PC.rulesByType('deduct');
  function row(r) {
    var score = r.variable ? '0~5' : (r.score > 0 ? '+' + r.score : r.score);
    return '<div class="rule-row"><span class="rule-name">' + escHtml(r.name) + (r.redLine ? ' <span class="rule-red">红线</span>' : '') + '</span><span class="rule-score">' + score + '</span></div>';
  }
  el.pointsRules.innerHTML =
    '<div class="rules-col"><h4 class="rules-head">加分</h4>' + bonus.map(row).join('') + '</div>' +
    '<div class="rules-col"><h4 class="rules-head">扣分</h4>' + deduct.map(row).join('') + '</div>' +
    '<p class="rules-note">异物、未煮熟、服务态度投诉计入红线。店长综合评分每人每月仅一条有效(0~5分,须填理由)。非个人责任不扣,同一事件不重复扣,重大食品安全单独处理。</p>';
}

// ==================== 登记表单 ====================
function openForm(type) {
  state.currentType = type === 'bonus' ? 'bonus' : 'deduct';
  state.pendingKey = null; state.editingId = null;
  el.modalTitle.textContent = '登记积分'; el.modalError.textContent = '';
  renderEmpSelect(); setType(state.currentType);
  el.dateInput.value = PC.beijingDateStr(); el.descInput.value = ''; el.scoreInput.value = '';
  el.btnSubmit.textContent = '确认登记';
  el.modalOverlay.classList.add('active');
  setTimeout(function () { el.descInput.focus(); }, 200);
}
function openEdit(id) {
  var ev = null;
  for (var i = 0; i < state.events.length; i++) if (state.events[i].id === id) { ev = state.events[i]; break; }
  if (!ev) return;
  var rule = PC.ruleByKey(ev.rule_key);
  state.editingId = id; state.pendingKey = null;
  el.modalTitle.textContent = '编辑积分'; el.modalError.textContent = '';
  renderEmpSelect();
  state.currentType = (rule && rule.type) || (Number(ev.score) > 0 ? 'bonus' : 'deduct');
  setType(state.currentType);
  el.empSelect.value = ev.employee_name;
  el.ruleSelect.value = ev.rule_key;
  updateScoreGroup();
  if (rule && rule.variable) el.scoreInput.value = ev.score;
  el.descInput.value = ev.description || '';
  el.dateInput.value = ev.occurrence_date || PC.beijingDateStr();
  el.btnSubmit.textContent = '保存修改';
  el.modalOverlay.classList.add('active');
}
function closeForm() { el.modalOverlay.classList.remove('active'); }
function setType(type) {
  state.currentType = type;
  $$('#typeTabs .mode-tab').forEach(function (t) { t.classList.toggle('active', t.dataset.type === type); });
  renderRuleSelect();
}
function renderEmpSelect() {
  var actives = state.employees.filter(function (e) { return e.active; });
  el.empSelect.innerHTML = actives.map(function (e) {
    return '<option value="' + escHtml(e.name) + '"' + (e.name === state.selectedName ? ' selected' : '') + '>' + escHtml(e.name) + '</option>';
  }).join('');
}
function renderRuleSelect() {
  var rules = PC.rulesByType(state.currentType);
  el.ruleSelect.innerHTML = rules.map(function (r) {
    var score = r.variable ? '0~5' : (r.score > 0 ? '+' + r.score : r.score);
    return '<option value="' + r.key + '">' + escHtml(r.name) + ' (' + score + ')</option>';
  }).join('');
  updateScoreGroup();
}
function updateScoreGroup() {
  var rule = PC.ruleByKey(el.ruleSelect.value);
  if (rule && rule.variable) { el.scoreGroup.style.display = 'block'; }
  else { el.scoreGroup.style.display = 'none'; }
}

function isDuplicateKey(err) {
  var m = (err && err.message) || '';
  return /duplicate|unique|23505|already exist/i.test(m);
}

async function submitEvent() {
  if (state.editingId) { await submitEdit(); return; }
  var name = el.empSelect.value;
  var rule = PC.ruleByKey(el.ruleSelect.value);
  var desc = el.descInput.value.trim();
  var date = el.dateInput.value || PC.beijingDateStr();
  var score;
  if (!name) { el.modalError.textContent = '请选择姓名'; return; }
  if (!desc) { el.modalError.textContent = '请填写事件说明'; return; }
  if (rule && rule.variable) {
    score = parseFloat(el.scoreInput.value);
    if (isNaN(score) || score < 0 || score > 5) { el.modalError.textContent = '店长评分需为 0~5 分'; return; }
  } else {
    score = rule ? rule.score : 0;
  }

  if (!state.pendingKey) {
    state.pendingKey = (window.crypto && crypto.randomUUID)
      ? crypto.randomUUID()
      : ('id-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10));
  }

  var month = PC.monthOf(date);
  var emp = state.employees.find(function (e) { return e.name === name; });
  var body = {
    employee_name: name,
    store: (emp && emp.store) || '总店',
    occurrence_date: date,
    month: month,
    rule_key: rule.key,
    rule_name: rule.name,
    score: score,
    description: desc,
    red_line: !!rule.redLine,
    operator: state.selectedName || '',
    status: 'active',
    idempotency_key: state.pendingKey
  };

  el.btnSubmit.disabled = true; el.btnSubmit.textContent = '提交中...';
  try {
    if (rule.key === 'manager_rating') {
      await revokePriorManagerRatings(name, month);
    }
    try {
      await api('/points_events', { method: 'POST', body: body, headers: { Prefer: 'return=minimal' } });
    } catch (err) {
      if (isDuplicateKey(err)) { showToast('已提交(重复操作已忽略)', 'success'); closeForm(); await refresh(); return; }
      throw err;
    }
    showToast('登记成功', 'success');
    closeForm(); await refresh();
  } catch (err) {
    el.modalError.textContent = err.message; showToast(err.message, 'error');
  } finally {
    el.btnSubmit.disabled = false; el.btnSubmit.textContent = '确认登记';
  }
}

async function submitEdit() {
  var name = el.empSelect.value;
  var rule = PC.ruleByKey(el.ruleSelect.value);
  var desc = el.descInput.value.trim();
  var date = el.dateInput.value || PC.beijingDateStr();
  var score;
  if (!name) { el.modalError.textContent = '请选择姓名'; return; }
  if (!desc) { el.modalError.textContent = '请填写事件说明'; return; }
  if (rule && rule.variable) {
    score = parseFloat(el.scoreInput.value);
    if (isNaN(score) || score < 0 || score > 5) { el.modalError.textContent = '店长评分需为 0~5 分'; return; }
  } else {
    score = rule ? rule.score : 0;
  }
  var old = null;
  for (var i = 0; i < state.events.length; i++) if (state.events[i].id === state.editingId) { old = state.events[i]; break; }
  if (!old) { el.modalError.textContent = '记录不存在'; return; }

  var month = PC.monthOf(date);
  var emp = state.employees.find(function (e) { return e.name === name; });
  var after = {
    employee_name: name,
    store: (emp && emp.store) || '总店',
    occurrence_date: date,
    month: month,
    rule_key: rule.key,
    rule_name: rule.name,
    score: score,
    description: desc,
    red_line: !!rule.redLine
  };
  var before = {
    employee_name: old.employee_name,
    occurrence_date: old.occurrence_date,
    month: old.month,
    rule_key: old.rule_key,
    rule_name: old.rule_name,
    score: old.score,
    description: old.description,
    red_line: old.red_line
  };
  var editLog = Array.isArray(old.edit_log) ? old.edit_log : [];
  editLog = editLog.concat([{
    edited_at: new Date().toISOString(),
    operator: state.selectedName || '',
    before: before,
    after: after
  }]);

  el.btnSubmit.disabled = true; el.btnSubmit.textContent = '保存中...';
  try {
    await api('/points_events?id=eq.' + state.editingId, {
      method: 'PATCH',
      body: Object.assign({}, after, { edit_log: editLog })
    });
    showToast('已保存', 'success');
    closeForm(); await refresh();
  } catch (err) {
    el.modalError.textContent = err.message; showToast(err.message, 'error');
  } finally {
    el.btnSubmit.disabled = false; el.btnSubmit.textContent = '保存修改';
  }
}

async function revokePriorManagerRatings(name, month) {
  var prior = state.events.filter(function (e) {
    return e.rule_key === 'manager_rating' && e.employee_name === name && e.month === month && e.status === 'active';
  });
  for (var i = 0; i < prior.length; i++) {
    await api('/points_events?id=eq.' + prior[i].id, {
      method: 'PATCH',
      body: { status: 'revoked', revoke_reason: '被新的店长评分替代', revoked_at: new Date().toISOString() }
    });
  }
}

// ==================== 撤销/恢复 ====================
function openRevoke(id) { state.revokeId = id; el.revokeReason.value = ''; el.revokeOverlay.classList.add('active'); }
function closeRevoke() { el.revokeOverlay.classList.remove('active'); state.revokeId = null; }
async function revokeEvent() {
  if (!el.revokeReason.value.trim()) { showToast('请填写撤销原因', 'error'); return; }
  el.revokeConfirm.disabled = true;
  try {
    await api('/points_events?id=eq.' + state.revokeId, {
      method: 'PATCH',
      body: { status: 'revoked', revoke_reason: el.revokeReason.value.trim(), revoked_at: new Date().toISOString() }
    });
    showToast('已撤销', 'success'); closeRevoke(); await refresh();
  } catch (err) { showToast(err.message, 'error'); }
  finally { el.revokeConfirm.disabled = false; }
}
async function restoreEvent(id) {
  try {
    await api('/points_events?id=eq.' + id, {
      method: 'PATCH', body: { status: 'active', revoke_reason: '', revoked_at: null }
    });
    showToast('已恢复', 'success'); await refresh();
  } catch (err) { showToast(err.message, 'error'); }
}

// ==================== 刷新 ====================
async function refresh() {
  try {
    await Promise.all([fetchEmployees(), fetchEvents()]);
    renderMonthSelect(); renderSelfSelect(); renderSelf(); renderLeaderboard(); renderDetail(); renderRules();
    setOnline(true);
  } catch (e) {
    console.error('refresh:', e); setOnline(false);
  }
}
function setOnline(ok) {
  el.offlineBanner.style.display = ok ? 'none' : 'block';
}

// ==================== 事件绑定 ====================
el.selfNameSelect.addEventListener('change', function () {
  state.selectedName = el.selfNameSelect.value;
  if (state.selectedName) localStorage.setItem('pointsSelectedName', state.selectedName);
  else localStorage.removeItem('pointsSelectedName');
  renderSelf(); renderLeaderboard();
});
el.monthSelect.addEventListener('change', function () { state.selectedMonth = el.monthSelect.value; renderSelf(); renderLeaderboard(); renderDetail(); });
el.refreshBtn.addEventListener('click', refresh);
el.btnAddBonus.addEventListener('click', function () { openForm('bonus'); });
el.btnAddDeduct.addEventListener('click', function () { openForm('deduct'); });
el.modalClose.addEventListener('click', closeForm);
el.modalOverlay.addEventListener('click', function (e) { if (e.target === el.modalOverlay) closeForm(); });
el.typeTabs.addEventListener('click', function (e) {
  if (e.target.classList.contains('mode-tab')) setType(e.target.dataset.type);
});
el.ruleSelect.addEventListener('change', updateScoreGroup);
el.btnSubmit.addEventListener('click', submitEvent);
el.revokeConfirm.addEventListener('click', revokeEvent);
el.revokeCancel.addEventListener('click', closeRevoke);
el.revokeOverlay.addEventListener('click', function (e) { if (e.target === el.revokeOverlay) closeRevoke(); });

// ==================== 初始化 ====================
async function init() {
  await refresh();
  setInterval(refresh, 10000);   // 准实时:10 秒轮询(跨设备刷新)
}
init();
