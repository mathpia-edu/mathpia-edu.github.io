/* 새로고침했을 때 전에 내려 둔 위치로 돌아가 상단이 잘려 보이지 않도록, 항상 맨 위에서 시작합니다. */
try { history.scrollRestoration = 'manual'; window.scrollTo(0, 0); } catch (e) {}
// 매쓰피아수학학원 학부모 앱 — 화면과 동작
(function () {
'use strict';
var C = window.APP_CONFIG, API = window.API;
var ME = null, BOOT = { ready: false, err: '' };
var S = { students: new Map(), sessions: new Map(), days: new Map(), tuition: new Map(), plans: new Map(), months: new Set(), members: [], guardians: [], consults: [], notices: [], inquiries: [],
  settings: { start: '18:00', grace: 0, fees: {}, account: '', makeupDay: '' } };
var UI = { screen: 'welcome', date: today(), month: today().slice(0, 7), parentId: '', planId: '', classId: '', calSel: '', planMonth: today().slice(0, 7), editId: '', delId: '', padMode: 'in', padCode: '', padMsg: null, padBusy: false, formErr: '', busy: false, consultSent: false, lastLoad: 0 };
var root = document.getElementById('app'), toastEl = document.getElementById('toast'), toastT = 0, padT = 0, renderPending = false;
var STAT = ['출석', '지각', '사전결석', '당일결석'];
var DOW = '일월화수목금토';
var ADMIN_TABS = [['home', '홈'], ['today', '오늘 수업'], ['students', '학생'], ['fees', '수업료'], ['notices', '공지'], ['inbox', '신청함'], ['setup', '설정']];
var ADMIN_ROUTES = ['home', 'today', 'students', 'student', 'fees', 'notices', 'inbox', 'setup', 'parent', 'pad'];

/* ---------- 도구 ---------- */
function pad2(n) { return (n < 10 ? '0' : '') + n; }
function today() { var d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function mins(hm) { if (!/^\d\d:\d\d$/.test(hm || '')) return null; return +hm.slice(0, 2) * 60 + +hm.slice(3); }
function dayLabel(ds) { if (!ds) return ''; var p = ds.split('-'); var d = new Date(+p[0], +p[1] - 1, +p[2]); return (+p[1]) + '/' + (+p[2]) + '(' + '일월화수목금토'[d.getDay()] + ')'; }
function fmtPhone(p) { p = API.digits(p); return p.length === 11 ? p.slice(0, 3) + '-' + p.slice(3, 7) + '-' + p.slice(7) : p; }
function toast(t) { toastEl.textContent = t; clearTimeout(toastT); toastT = setTimeout(function () { toastEl.textContent = ''; }, 4500); }
function fail(e) { toast((e && e.message) || '처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.'); }
function h(tag, props) {
  var e = document.createElement(tag), k, v, i, c; props = props || {};
  for (k in props) { v = props[k]; if (v == null || v === false) continue;
    if (k === 'class') e.className = v; else if (k === 'value') e.value = v; else if (k === 'checked') e.checked = !!v;
    else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v); }
  for (i = 2; i < arguments.length; i++) { c = arguments[i]; if (c == null || c === false) continue;
    if (Array.isArray(c)) c.forEach(function (x) { if (x != null && x !== false) e.appendChild(typeof x === 'object' ? x : document.createTextNode(String(x))); });
    else e.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c))); }
  return e;
}
var fid = 0;
function field(label, input) { var id = input.id || ('f' + (++fid)); input.id = id; return h('div', { class: 'f' }, h('label', { for: id }, label), input); }
function isAdmin() { return ME && ME.status === 'approved' && ME.role === 'admin'; }
function isTeacher() { return ME && ME.status === 'approved' && ME.role === 'teacher'; }
function isStaff() { return isAdmin() || isTeacher(); }
var TEACHER_ROUTES = ['home', 'today', 'students', 'student', 'notices'];
function teachers() { return S.members.filter(function (m) { return m.role === 'teacher' && m.status === 'approved'; }); }
function teacherSelect(val) { return h('select', null, [h('option', { value: '' }, '담당 선생님 없음')].concat(teachers().map(function (m) { var o = h('option', { value: m.id }, m.name); if (val === m.id) o.selected = true; return o; }))); }

/* ---------- 불러오기 ---------- */
function loadMonth(ym, force) {
  if (S.months.has(ym) && !force) return Promise.resolve();
  return API.monthData(ym).then(function (d) {
    S.sessions.forEach(function (v, k) { if (v.date.slice(0, 7) === ym) S.sessions.delete(k); });
    S.days.forEach(function (v, k) { if (k.slice(0, 7) === ym) S.days.delete(k); });
    d.sessions.forEach(function (s) { S.sessions.set(s.date + '_' + s.sid, s); });
    d.days.forEach(function (x) { S.days.set(x.date, x); });
    S.months.add(ym);
  });
}
function loadAll() {
  if (!ME || ME.status !== 'approved' || ME.role === 'pad') return Promise.resolve();
  /* 공지·문의 표가 아직 서버에 없어도(업데이트 SQL 실행 전) 나머지 화면은 열리도록, 실패하면 빈 목록으로 둡니다. */
  var jobs = [API.students(ME.role), API.tuition(), API.settings(), API.plans(), API.notices().catch(function () { return []; }), API.inquiries().catch(function () { return []; })];
  if (isAdmin()) jobs.push(API.members(), API.guardians(), API.consults());
  return Promise.all(jobs).then(function (r) {
    S.students = new Map(r[0].map(function (s) { return [s.id, s]; }));
    S.tuition = new Map(r[1].map(function (t) { return [t.ym + '_' + t.sid, t]; }));
    for (var k in r[2]) S.settings[k] = r[2][k];
    S.plans = new Map(r[3].map(function (x) { return [x.sid + '_' + x.ym, x.data]; }));
    S.notices = r[4] || []; S.inquiries = r[5] || [];
    if (isAdmin()) { S.members = r[6]; S.guardians = r[7]; S.consults = r[8]; }
    var ms = Array.from(S.months); [UI.month, ymAdd(UI.month, 1), ymAdd(UI.month, -1), UI.date.slice(0, 7)].forEach(function (m) { if (ms.indexOf(m) < 0) ms.push(m); });
    return Promise.all(ms.map(function (m) { return loadMonth(m, true); }));
  }).then(function () { UI.lastLoad = Date.now(); });
}
function refresh() { return loadAll().then(function () { render(); }, fail); }
function boot() {
  window.addEventListener('hashchange', function () { render(true); });
  root.addEventListener('focusout', function () { if (renderPending) setTimeout(function () { if (renderPending) render(true); }, 0); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && ME && Date.now() - UI.lastLoad > 60000) refresh(); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});
  API.init().then(function () { return API.me(); }).then(function (m) { ME = m; return loadAll(); })
    .then(function () { BOOT.ready = true; render(true); }, function (e) { BOOT.ready = true; BOOT.err = (e && e.message) || '서버에 연결하지 못했습니다.'; render(true); });
}

/* ---------- 저장 ---------- */
var queue = new Map();
function chain(key, fn) { var prev = queue.get(key) || Promise.resolve(); var next = prev.then(fn).then(function () { return true; }, function (e) { fail(e); return false; }); queue.set(key, next); return next; }
function sessKey(date, sid) { return date + '_' + sid; }
function getSess(date, sid) { return S.sessions.get(sessKey(date, sid)) || null; }
function patchSess(date, sid, patch) {
  var cur = getSess(date, sid) || { sid: sid, date: date }, n = {}, k;
  for (k in cur) n[k] = cur[k]; for (k in patch) n[k] = patch[k];
  S.sessions.set(sessKey(date, sid), n);
  return chain('s' + sessKey(date, sid), function () { return API.saveSession(n); });
}
function ymAdd(ym, n) { var y = +ym.slice(0, 4), m = +ym.slice(5) - 1 + n; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return y + '-' + pad2(m + 1); }
function dim(ym) { return new Date(+ym.slice(0, 4), +ym.slice(5), 0).getDate(); }
function dowOf(ds) { var p = ds.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]).getDay(); }
function classOf(st) { var cs = S.settings.classes || []; for (var i = 0; i < cs.length; i++) if (st && st.klass && cs[i].id === st.klass) return cs[i]; return null; }
function normDays(p) { if (p.dayList) return p.dayList.map(function (x) { return { d: +x.d, time: x.time || '', from: x.from || '' }; }); return (p.days || []).map(function (d) { return { d: +d, time: p.start || '', from: '' }; }); }
// 그 달의 수업 스케줄: 그 달에 저장한 것이 없으면 가장 가까운 이전 달 것을 이어서 씁니다.
// 반에 속한 학생은 요일과 시각을 반 스케줄에서 가져옵니다.
function bestPlan(sid, ym) { var best = null, bym = '';
  S.plans.forEach(function (v, k) { var i = k.lastIndexOf('_'); if (k.slice(0, i) !== sid) return; var m = k.slice(i + 1); if (m <= ym && m > bym) { bym = m; best = v; } });
  return { data: best || {}, ym: bym }; }
// 테스트일: 학생의 월 스케줄 안에 날짜 목록으로 저장합니다.
function testOn(sid, date) { var hit = null; S.plans.forEach(function (v, k) { var i = k.lastIndexOf('_'); if (k.slice(0, i) !== sid) return; (v.tests || []).forEach(function (t) { if (t.date === date) hit = t; }); }); return hit; }
function setTest(sid, ym, date, name) {
  S.plans.forEach(function (v, k) { var i = k.lastIndexOf('_'); if (k.slice(0, i) !== sid || !(v.tests || []).some(function (t) { return t.date === date; })) return;
    var n = Object.assign({}, v, { tests: v.tests.filter(function (t) { return t.date !== date; }) }), m = k.slice(i + 1); S.plans.set(k, n); chain('p' + k, function () { return API.savePlan(sid, m, n); }); });
  if (name == null) return;
  var key = sid + '_' + ym, cur = S.plans.get(key) || Object.assign({}, bestPlan(sid, ym).data, { tests: [] });
  var next = Object.assign({}, cur, { tests: (cur.tests || []).concat([{ date: date, name: name }]) });
  S.plans.set(key, next); chain('p' + key, function () { return API.savePlan(sid, ym, next); });
}
function planFor(sid, ym) {
  var bp = bestPlan(sid, ym), bym = bp.ym;
  var p = bp.data, cl = classOf(S.students.get(sid)), def = S.settings.start || '18:00', dl = normDays(cl || p);
  dl.forEach(function (x) { if (!x.time) x.time = p.start || def; });
  var billing = p.billing === 'month' ? 'month' : 'cycle', sd = billing === 'month' ? 1 : Math.min(+p.startDay || 1, dim(ym));
  return { billing: billing, dayList: dl, days: dl.map(function (x) { return x.d; }), start: dl.length ? dl[0].time : (p.start || def), cycleStart: ym + '-' + pad2(sd), count: +p.count || 8, courses: p.courses || [], from: bym, cls: cl };
}
function timeOn(plan, dow) { for (var i = 0; i < plan.dayList.length; i++) if (plan.dayList[i].d === dow) return plan.dayList[i].time; return plan.start; }
function onDay(plan, ds) { var dow = dowOf(ds); return plan.dayList.some(function (x) { return x.d === dow && (!x.from || ds >= x.from); }); }
// 회차 기간: 회차 시작일부터 다음 달 회차 시작일 전날까지
function cycleEnd(sid, ym) { return planFor(sid, ymAdd(ym, 1)).cycleStart; }
function cycleYmOf(sid, date) { var ym = date.slice(0, 7); return date < planFor(sid, ym).cycleStart ? ymAdd(ym, -1) : ym; }
function scheduleDates(plan, sid, ym) { var out = [], end = cycleEnd(sid, ym), p = plan.cycleStart.split('-'), dt = new Date(+p[0], +p[1] - 1, +p[2]);
  for (var i = 0; i < 62 && out.length < plan.count; i++) { var ds = dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate()); if (ds >= end) break; if (onDay(plan, ds)) out.push(ds); dt.setDate(dt.getDate() + 1); } return out; }
function daysLabel(plan) { if (!plan.dayList.length) return '요일 미정';
  var l = [1, 2, 3, 4, 5, 6, 0].map(function (d) { return plan.dayList.filter(function (x) { return x.d === d; })[0]; }).filter(Boolean);
  return l.map(function (x) { return DOW[x.d] + '(' + x.time + ')'; }).join(', '); }
// 과정 단계: 학년이 아니라 수업 과정 이름으로 초등·중등·고등을 나눕니다. (화면 색이 단계에 따라 바뀝니다)
var LEVEL_NAME = { elem: '초등과정', mid: '중등과정', high: '고등과정' };
function levelOfCourse(n) { n = String(n || ''); if (/^\s*초/.test(n)) return 'elem'; if (/^\s*중/.test(n)) return 'mid'; if (/^\s*고|공통수학|대수|미적분|확률|기하|수능|수학\s*[ⅠⅡ12]/.test(n)) return 'high'; return ''; }
function levelOf(sid, ym) { var cs = planFor(sid, ym || cycleYmOf(sid, today())).courses; for (var i = 0; i < cs.length; i++) { var l = levelOfCourse(cs[i].name); if (l) return l; } return ''; }
/* 학교 이름 줄여 쓰기: ○○초등학교 → ○○초, ○○중학교 → ○○중, ○○고등학교 → ○○고 */
function sch(st) { return String((st && st.school) || '').trim().replace(/초등학교$/, '초').replace(/중학교$/, '중').replace(/고등학교$/, '고'); }
function levelChip(lv) { return lv ? h('span', { class: 'lvchip lv-' + lv }, LEVEL_NAME[lv]) : null; }
function ymdOf(dt) { return dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate()); }
// 보강: 수업일을 '사전결석'으로 두고 보강일을 적어 두면, 그 수업이 보강일로 옮겨진 것으로 봅니다.
function movedTo(sid, date) { var x = getSess(date, sid); return x && x.status === '사전결석' && x.makeupDate ? x.makeupDate : ''; }
function isMakeupDate(sid, date) { var hit = false; S.sessions.forEach(function (v) { if (v.sid === sid && v.status === '사전결석' && v.makeupDate === date) hit = true; }); return hit; }
function nextMakeupDay(date) { var dw = S.settings.makeupDow; if (dw === '' || dw == null) return ''; var p = date.split('-'), dt = new Date(+p[0], +p[1] - 1, +p[2]);
  for (var i = 0; i < 14; i++) { dt.setDate(dt.getDate() + 1); if (dt.getDay() === +dw) return ymdOf(dt); } return ''; }
function makeupLabel() { var dw = S.settings.makeupDow; return (dw === '' || dw == null) ? '' : '매주 ' + DOW[+dw] + '요일' + (S.settings.makeupTime ? ' ' + S.settings.makeupTime : ''); }
function feeOf(count) { var f = S.settings.fees || {}; return f[count] || ''; }
function lateInfo(st, inAt, date) { date = date || today(); var a = mins(inAt), b = mins(timeOn(planFor(st.id, cycleYmOf(st.id, date)), dowOf(date))); if (a == null || b == null) return 0; var d = a - b; return d > (+S.settings.grace || 0) ? d : 0; }

/* ---------- 계산 ---------- */
function studentList() { var a = Array.from(S.students.values()); a.sort(function (x, y) { return (x.name || '').localeCompare(y.name || '', 'ko'); }); return a; }
function monthSessions(sid, ym) { var a = [], from = planFor(sid, ym).cycleStart, to = cycleEnd(sid, ym); S.sessions.forEach(function (v) { if (v.sid === sid && v.date >= from && v.date < to && v.status) a.push(v); }); a.sort(function (x, y) { return x.date < y.date ? -1 : 1; }); return a; }
/* 회차로 세는 수업: 선생님(또는 원장님)이 확정한 수업만 셉니다. 확정 전은 "확인 대기", 자습은 회차에 넣지 않습니다. */
function counts(list) { var c = { done: 0, late: 0, pre: 0, makeup: 0, pending: 0, self: 0 }; list.forEach(function (s) {
  if (s.kind === '자습') { if (s.status === '출석' || s.status === '지각') c.self++; return; }
  if (s.status === '출석' || s.status === '지각' || s.status === '당일결석') { if (s.confirmed) c.done++; else c.pending++; }
  if (s.status === '지각') c.late++; if (s.status === '사전결석') c.pre++; if ((s.makeup || isMakeupDate(s.sid, s.date)) && s.status !== '사전결석') c.makeup++; }); return c; }
/* 결제 안내: 한 회차의 수업(기본 8회)을 모두 마쳤는데 다음 회차 수업료가 아직 확인되지 않았으면, 다음 수업 전에 결제를 알려 줍니다. */
function isPaid(sid, ym) { var t = S.tuition.get(ym + '_' + sid); return !!(t && t.paid); }
function nextClass(sid) { var p = today().split('-'), dt = new Date(+p[0], +p[1] - 1, +p[2]);
  for (var i = 0; i < 45; i++) { var ds = ymdOf(dt), se = getSess(ds, sid), pl = planFor(sid, cycleYmOf(sid, ds));
    if (!(i === 0 && se && se.status) && ((onDay(pl, ds) && !movedTo(sid, ds)) || isMakeupDate(sid, ds))) return { date: ds, time: isMakeupDate(sid, ds) && S.settings.makeupTime ? S.settings.makeupTime : timeOn(pl, dowOf(ds)) };
    dt.setDate(dt.getDate() + 1); } return null; }
function payDue(sid) {
  var cym = cycleYmOf(sid, today()), pl = planFor(sid, cym), done = counts(monthSessions(sid, cym)).done, due = null;
  if (done >= pl.count) { var nym = ymAdd(cym, 1); if (!isPaid(sid, nym)) due = { ym: nym, started: false, count: pl.count }; }
  else if (!isPaid(sid, cym)) { var pym = ymAdd(cym, -1), pp = planFor(sid, pym); if (counts(monthSessions(sid, pym)).done >= pp.count) due = { ym: cym, started: done > 0, count: pp.count }; }
  if (due) { due.next = nextClass(sid); due.fee = feeOf(planFor(sid, due.ym).count); }
  return due;
}
function payNote(st, forAdmin) { var d = payDue(st.id); if (!d) return null;
  var when = d.next ? dayLabel(d.next.date) + ' ' + d.next.time : '';
  return h('div', { class: 'paydue', role: 'status' }, h('b', null, (forAdmin ? st.name + ' · ' : '') + '수업료 결제 안내'),
    h('span', null, d.count + '회차 수업을 모두 마쳤습니다. ' + (d.started ? '다음 회차 수업이 이미 시작되었습니다. 수업료를 결제해 주세요.' : (when ? '다음 수업 ' + when + ' 전에' : '다음 수업 전에') + ' 수업료를 결제해 주세요.')),
    d.fee ? h('span', null, '수업료 ' + d.fee) : null,
    !forAdmin && S.settings.account ? h('span', null, '입금계좌 ' + (S.settings.accountName ? '(' + S.settings.accountName + ') ' : '') + S.settings.account) : null); }
function codeUsed(code, selfId) { var hit = false; S.students.forEach(function (v, id) { if (id !== selfId && v.code === code) hit = true; }); return hit; }

/* ---------- 화면 뼈대 ---------- */
function route() { var r = (location.hash || '').replace('#', ''); return (isTeacher() ? TEACHER_ROUTES : ADMIN_ROUTES).indexOf(r) >= 0 ? r : 'home'; }
function render(force) {
  var ae = document.activeElement;
  if (!force && ae && root.contains(ae) && /^(INPUT|SELECT|TEXTAREA)$/.test(ae.tagName) && ae.type !== 'checkbox') { renderPending = true; return; }
  renderPending = false;
  var head = [h('div', { class: 'brand' }, h('h1', null, h('img', { class: 'logo', src: 'icons/logo.png', alt: C.APP_NAME, width: '587', height: '101' })),
    /* 로고 줄과 이름·버튼 줄의 높이와 배치는 모든 화면에서 같습니다. */
    h('div', { class: 'who' }, h('span', { class: 'who-n' }, ME ? (ME.name || '') + (isAdmin() ? ' 원장님' : ME.role === 'teacher' ? ' 선생님' : ME.role === 'pad' ? ' (패드)' : ' 님') : (C.PHONE ? '문의 ' + C.PHONE : '')),
      ME ? h('div', { class: 'who-b' },
        ME.status === 'approved' && ME.role !== 'pad' ? h('button', { type: 'button', class: 'btn sm ghost', onclick: function () { toast('새로 불러오는 중입니다.'); refresh(); } }, '새로고침') : null,
        h('button', { type: 'button', class: 'btn sm ghost', onclick: signOut }, '로그아웃')) : null))];
  var kids;
  if (!BOOT.ready) kids = [h('div', { class: 'card' }, h('h2', null, '불러오는 중입니다'))];
  else if (BOOT.err) kids = [h('div', { class: 'note', role: 'alert' }, BOOT.err), h('div', null, h('button', { type: 'button', class: 'btn', onclick: function () { location.reload(); } }, '다시 시도'))];
  else if (!ME) kids = viewGuest();
  else if (ME.status !== 'approved') kids = viewPending();
  else if (ME.role === 'pad') kids = viewPad();
  else if (ME.role === 'admin' || ME.role === 'teacher') {
    var r = route();
    var cur = r === 'student' ? 'students' : (r === 'parent' || r === 'pad') ? 'setup' : r, pendN = S.members.filter(function (m) { return m.status === 'pending'; }).length + S.consults.filter(function (c) { return !c.done; }).length + openInq();
    head.push(h('nav', { class: 'tabs', 'aria-label': '화면 선택' }, ADMIN_TABS.filter(function (t) { return isAdmin() || TEACHER_ROUTES.indexOf(t[0]) >= 0; }).map(function (t) {
      var badge = !isAdmin() ? 0 : t[0] === 'inbox' ? pendN : t[0] === 'fees' ? dueCount() : 0;
      return h('a', { href: '#' + t[0], 'aria-current': t[0] === cur ? 'page' : null }, t[1], badge ? h('span', { class: 'badge' }, badge) : null); })));
    kids = ({ home: viewHome, today: viewToday, students: viewStudents, student: viewStudent, fees: viewFees, notices: viewNotices, inbox: viewInbox, parent: viewParent, pad: viewPad, setup: viewSetup })[r]();
    /* 홈이 아닌 화면에는 맨 위에 돌아가기 버튼과 화면 이름을 둡니다. */
    var bar = null, stName = (S.students.get(UI.planId) || {}).name;
    if (r === 'today') bar = backBar('홈', function () { go('home'); }, '오늘 수업');
    else if (r === 'students') bar = backBar('홈', function () { go('home'); }, '학생');
    else if (r === 'student' && !UI.stSec) bar = backBar('학생 목록', function () { go('students', { addStudent: false }); }, stName || '학생');
    else if (r === 'fees') bar = backBar('홈', function () { go('home'); }, '수업료');
    else if (r === 'notices' && (!UI.noticeEdit || !isAdmin())) bar = backBar('홈', function () { go('home'); }, '학원 공지');
    else if (r === 'inbox') bar = backBar('홈', function () { go('home'); }, '신청함');
    else if (r === 'setup' && !UI.setSec) bar = backBar('홈', function () { go('home'); }, '설정');
    else if (r === 'parent') bar = UI.fromStudent && stName ? backBar(stName, function () { go('student', { stSec: '' }); }, '학부모 화면') : backBar('설정', function () { go('setup', { setSec: '' }); }, '학부모 화면 보기');
    else if (r === 'pad') bar = backBar('설정', function () { go('setup', { setSec: '' }); }, '출결 패드');
    if (bar) kids = [bar].concat(kids);
  } else kids = viewParent();
  var lvClass = '';
  if (BOOT.ready && ME && ME.status === 'approved' && (ME.role === 'parent' || (ME.role === 'admin' && route() === 'parent')) && S.students.size) {
    var pst = S.students.has(UI.parentId) ? UI.parentId : (isAdmin() || studentList().length === 1) ? studentList()[0].id : '', plv = pst ? levelOf(pst, UI.month) : ''; if (plv) lvClass = ' lv-' + plv; }
  root.className = (isStaff() ? 'app has-nav' : 'app') + lvClass;
  root.replaceChildren(h('header', { class: 'top' }, h('div', { class: 'top-in' }, head)), h('main', null, kids));
}
function signOut() { API.signOut().then(function () { ME = null; UI.screen = 'welcome'; UI.parentId = ''; S.students.clear(); S.sessions.clear(); S.days.clear(); S.tuition.clear(); S.plans.clear(); S.months.clear(); S.members = []; S.guardians = []; S.consults = []; S.notices = []; S.inquiries = []; render(true); }, fail); }
function afterAuth(m) { ME = m; UI.busy = false; UI.formErr = ''; return loadAll().then(function () { render(true); }); }

/* ---------- 로그인 전 ---------- */
function viewGuest() {
  if (UI.screen === 'login') return viewLogin();
  if (UI.screen === 'signup') return viewSignup();
  if (UI.screen === 'consult') return viewConsultForm();
  function go(s) { return function () { UI.screen = s; UI.formErr = ''; UI.consultSent = false; render(true); }; }
  return [h('div', { class: 'narrow' },
    h('div', { class: 'card hero' }, h('h2', null, C.APP_NAME + ' 학부모 앱'), h('p', null, C.TAGLINE),
      h('p', { class: 'small' }, '자녀의 출석, 수업 참여, 테스트 결과, 학습 진도, 수업료를 확인할 수 있습니다.')),
    h('div', { class: 'card' }, h('h2', null, '재원생 학부모님'),
      h('button', { type: 'button', class: 'btn pri big', onclick: go('login') }, '로그인'),
      h('button', { type: 'button', class: 'btn big', onclick: go('signup') }, '학부모 가입 신청'),
      h('p', { class: 'small' }, '가입 신청 후 원장님이 승인하면 자녀 기록을 볼 수 있습니다.')),
    h('div', { class: 'card' }, h('h2', null, '처음 오신 분'),
      h('button', { type: 'button', class: 'btn big', onclick: go('consult') }, '상담 신청'),
      h('p', { class: 'small' }, '로그인 없이 신청할 수 있습니다. 확인 후 연락드립니다.')),
    h('div', { class: 'card' }, h('h2', null, '학원 안내'), h('p', null, '전화 ' + C.PHONE), h('p', null, C.ADDRESS)))];
}
function backBtn() { return h('button', { type: 'button', class: 'btn sm', onclick: function () { UI.screen = 'welcome'; UI.formErr = ''; render(true); } }, '← 처음 화면'); }
function viewLogin() {
  var phone = h('input', { type: 'tel', inputmode: 'numeric', autocomplete: 'username', placeholder: '01012345678' }), pw = h('input', { type: 'password', autocomplete: 'current-password' });
  return [h('div', { class: 'narrow' }, backBtn(), h('form', { class: 'card', onsubmit: function (e) { e.preventDefault(); if (UI.busy) return; UI.busy = true;
      API.signIn(phone.value, pw.value).then(afterAuth, function (er) { UI.busy = false; UI.formErr = er.message; render(true); }); } },
    h('h2', null, '로그인'), UI.formErr ? h('div', { class: 'note', role: 'alert' }, UI.formErr) : null,
    field('휴대폰 번호', phone), field('비밀번호', pw), h('button', { type: 'submit', class: 'btn pri big' }, '로그인'),
    h('p', { class: 'small' }, '비밀번호를 잊으셨으면 학원(' + C.PHONE + ')으로 연락해 주세요.')))];
}
function viewSignup() {
  var name = h('input', { type: 'text', placeholder: '예: 홍길동' }), school = h('input', { type: 'text', placeholder: '예: ○○중학교' }),
    phone = h('input', { type: 'tel', inputmode: 'numeric', autocomplete: 'username', placeholder: '01012345678' }),
    pw = h('input', { type: 'password', autocomplete: 'new-password', placeholder: '6자 이상' }), agree = h('input', { type: 'checkbox' });
  return [h('div', { class: 'narrow' }, backBtn(), h('form', { class: 'card', onsubmit: function (e) { e.preventDefault(); if (UI.busy) return;
      var ph = API.digits(phone.value), er = '', nm = name.value.trim(), sc = school.value.trim();
      if (!nm) er = '학생 이름을 입력해 주세요.'; else if (!sc) er = '학교를 입력해 주세요.'; else if (ph.length < 10) er = '휴대폰 번호를 확인해 주세요.'; else if (pw.value.length < 6) er = '비밀번호는 6자 이상이어야 합니다.'; else if (!agree.checked) er = '개인정보 수집·이용에 동의해 주세요.';
      if (er) { UI.formErr = er; render(true); return; }
      UI.busy = true;
      /* 회원 이름은 "학생명 학부모" 로, 자녀 메모는 "학생명 · 학교" 로 저장합니다. */
      API.signUp({ name: nm + ' 학부모', phone: ph, password: pw.value, child_note: nm + ' · ' + sc }).then(afterAuth, function (x) { UI.busy = false; UI.formErr = x.message; render(true); }); } },
    h('h2', null, '학부모 가입 신청'), UI.formErr ? h('div', { class: 'note', role: 'alert' }, UI.formErr) : null,
    field('학생 이름', name), field('학교', school), field('휴대폰 번호 (부모님 · 로그인할 때 씁니다)', phone), field('비밀번호', pw),
    h('details', null, h('summary', null, '개인정보 수집·이용 안내 보기'), h('p', { class: 'terms' }, C.TERMS_SIGNUP)),
    h('label', { class: 'chk' }, agree, '[필수] 개인정보 수집·이용에 동의합니다.'),
    h('button', { type: 'submit', class: 'btn pri big' }, '가입 신청')))];
}
function viewConsultForm() {
  if (UI.consultSent) return [h('div', { class: 'narrow' }, h('div', { class: 'card' }, h('h2', null, '상담 신청이 접수되었습니다'), h('p', null, '확인 후 남겨 주신 연락처로 연락드리겠습니다.'), h('p', { class: 'small' }, '급하신 경우 ' + C.PHONE + ' 로 전화 주세요.')), backBtn())];
  var name = h('input', { type: 'text', autocomplete: 'name' }), phone = h('input', { type: 'tel', inputmode: 'numeric', placeholder: '01012345678' }),
    grade = h('select', null, [h('option', { value: '' }, '선택')].concat(C.GRADES.map(function (g) { return h('option', { value: g }, g); }))),
    msg = h('textarea', { rows: '5', maxlength: '1000', placeholder: '예: 현재 진도, 궁금한 점, 통화하기 좋은 시간' }), agree = h('input', { type: 'checkbox' });
  return [h('div', { class: 'narrow' }, backBtn(), h('form', { class: 'card', onsubmit: function (e) { e.preventDefault(); if (UI.busy) return;
      var er = '';
      if (!name.value.trim()) er = '이름을 입력해 주세요.'; else if (API.digits(phone.value).length < 9) er = '연락처를 확인해 주세요.'; else if (!agree.checked) er = '개인정보 수집·이용에 동의해 주세요.';
      if (er) { UI.formErr = er; render(true); return; }
      UI.busy = true;
      API.consultSubmit({ name: name.value.trim(), phone: phone.value, grade: grade.value, message: msg.value.trim(), agreed: true }).then(function () { UI.busy = false; UI.formErr = ''; UI.consultSent = true; render(true); }, function (x) { UI.busy = false; UI.formErr = x.message; render(true); }); } },
    h('h2', null, '처음 오신 분 상담 신청'), UI.formErr ? h('div', { class: 'note', role: 'alert' }, UI.formErr) : null,
    field('이름 (학부모 또는 학생)', name), field('연락처', phone), field('학생 학년', grade), field('문의 내용', msg),
    h('p', { class: 'terms' }, C.TERMS_CONSULT),
    h('label', { class: 'chk' }, agree, '[필수] 개인정보 수집·이용에 동의합니다.'),
    h('button', { type: 'submit', class: 'btn pri big' }, '상담 신청 보내기')))];
}
function viewPending() {
  var rej = ME.status === 'rejected';
  return [h('div', { class: 'narrow' }, h('div', { class: 'card' }, h('h2', null, rej ? '가입이 승인되지 않았습니다' : '승인을 기다리고 있습니다'),
    h('p', null, rej ? '학원(' + C.PHONE + ')으로 문의해 주세요.' : '원장님이 확인한 뒤 승인하면 자녀 기록을 볼 수 있습니다.'),
    rej ? null : h('button', { type: 'button', class: 'btn pri big', onclick: function () { API.me().then(function (m) { ME = m; if (m.status !== 'approved') toast('아직 승인 전입니다.'); return loadAll(); }).then(function () { render(true); }, fail); } }, '승인 여부 다시 확인')))];
}

/* ---------- 원장님: 홈 (큰 버튼만 먼저 보이고, 세부 내용은 들어가서 입력) ---------- */
function go(hash, patch) { if (patch) Object.assign(UI, patch); UI.formErr = ''; UI.delId = ''; if ((location.hash || '') === '#' + hash) { render(true); window.scrollTo(0, 0); } else location.hash = '#' + hash; }
function dueCount() { return studentList().filter(function (st) { return payDue(st.id); }).length; }
function hubBtn(title, sub, badge, onclick) {
  return h('button', { type: 'button', class: 'hubbtn', onclick: onclick }, h('span', { class: 'hb-t' }, title, badge ? h('span', { class: 'badge' }, badge) : null), sub ? h('span', { class: 'hb-s' }, sub) : null); }
function backBar(label, onclick, title) { return h('div', { class: 'pagebar' }, h('button', { type: 'button', class: 'btn sm', onclick: onclick }, '← ' + label), h('h2', null, title)); }
function emptyStudents() { if (isTeacher()) return h('div', { class: 'card' }, h('h2', null, '담당 학생이 없습니다'), h('p', null, '원장님이 반이나 학생에 담당 선생님을 지정하면 여기에 보입니다.'));
  return h('div', { class: 'card' }, h('h2', null, '등록된 학생이 없습니다'), h('p', null, '먼저 학생을 등록해 주세요. 출결번호는 학생 휴대폰 끝 4자리가 기본입니다.'), h('div', null, h('a', { class: 'btn pri', href: '#students' }, '학생 등록하러 가기'))); }
function viewHome() {
  var list = studentList(), d = today(), todayN = 0, doneN = 0, waitN = 0;
  list.forEach(function (st) { var pl = planFor(st.id, cycleYmOf(st.id, d)); if ((onDay(pl, d) && !movedTo(st.id, d)) || isMakeupDate(st.id, d)) todayN++; var se = getSess(d, st.id); if (se && se.status) { doneN++; if (!se.confirmed) waitN++; } });
  if (isTeacher()) return [h('div', { class: 'hub' },
    hubBtn('오늘 수업', dayLabel(d) + ' · 수업 ' + todayN + '명 · 기록 ' + doneN + '명' + (waitN ? ' · 확정 전 ' + waitN + '명' : ''), waitN, function () { go('today', { date: d, openSid: '' }); }),
    hubBtn('학생', '담당 학생 ' + list.length + '명 · 수업 달력, 보강', 0, function () { go('students', { addStudent: false }); }),
    hubBtn('공지', S.notices.length ? '최근: ' + S.notices[0].title : '학원 공지 보기', 0, function () { go('notices', { noticeEdit: '' }); }))];
  var pend = S.members.filter(function (m) { return m.status === 'pending'; }).length, cons = S.consults.filter(function (c) { return !c.done; }).length, due = dueCount();
  return [h('div', { class: 'hub' },
    hubBtn('오늘 수업', dayLabel(d) + ' · 수업 ' + todayN + '명 · 기록 ' + doneN + '명' + (waitN ? ' · 확정 전 ' + waitN + '명' : ''), waitN, function () { go('today', { date: d, openSid: '' }); }),
    hubBtn('학생', list.length + '명 · 등록, 스케줄, 달력, 보강', 0, function () { go('students', { addStudent: false }); }),
    hubBtn('수업료', due ? '결제 안내 중 ' + due + '명' : '납부 확인', due, function () { go('fees'); }),
    hubBtn('공지', S.notices.length ? '최근: ' + S.notices[0].title : '학부모에게 알릴 글 쓰기', 0, function () { go('notices', { noticeEdit: '' }); }),
    hubBtn('신청함', '가입 승인 대기 ' + pend + ' · 새 상담 ' + cons + (S.settings.showInquiry ? ' · 새 문의 ' + openInq() : ''), pend + cons + openInq(), function () { go('inbox', { inboxTab: pend ? 'members' : cons ? 'consults' : openInq() ? 'inq' : 'members' }); }),
    hubBtn('설정', '기본 설정, 반, 교재, 계좌, 학부모 화면, 출결 패드', 0, function () { go('setup', { setSec: '' }); }))];
}

/* ---------- 원장님: 오늘 수업 (목록에서는 출석만, 세부 내용은 "자세히") ---------- */
function viewToday() {
  var list = studentList(); if (!list.length) return [emptyStudents()];
  var date = UI.date, day = S.days.get(date) || {}, dow = dowOf(date);
  function planOn(x) { return planFor(x.id, cycleYmOf(x.id, date)); }
  function isOn(x) { return (onDay(planOn(x), date) && !movedTo(x.id, date)) || isMakeupDate(x.id, date) || !!((getSess(date, x.id) || {}).status); }
  function dayInput(key, label, ph) { var inp = h('input', { type: 'text', value: day[key] || '', placeholder: ph, onchange: function () { var n = Object.assign({ date: date }, S.days.get(date) || {}); n[key] = inp.value.trim(); S.days.set(date, n); chain('d' + date, function () { return API.saveDay(date, n); }); } }); return field(label, inp); }
  var dateInp = h('input', { type: 'date', value: date, onchange: function () { if (!dateInp.value) return; UI.date = dateInp.value; UI.openSid = ''; loadMonth(UI.date.slice(0, 7)).then(function () { render(true); }, fail); } });
  var dayFilled = [day.unit, day.testName, day.hw].filter(Boolean).join(' · ');
  var head = h('div', { class: 'card' }, h('div', { class: 'row' }, field('날짜 · ' + dayLabel(date), dateInp),
      h('button', { type: 'button', class: 'btn', onclick: function () { UI.dayOpen = !UI.dayOpen; render(true); } }, UI.dayOpen ? '진도·숙제 접기' : '진도·테스트·숙제 입력')),
    !UI.dayOpen && dayFilled ? h('p', { class: 'small' }, dayFilled) : null,
    UI.dayOpen ? h('div', { class: 'col' }, dayInput('unit', '오늘 진도 (반 전체)', '예: 사각형의 성질'), dayInput('testName', '테스트 이름', '예: 주간 테스트'), dayInput('hw', '숙제', '예: 교재 84–87쪽')) : null);
  function card(st) {
    var s = getSess(date, st.id) || {}, pl = planOn(st), mk = isMakeupDate(st.id, date), sched = (onDay(pl, date) && !movedTo(st.id, date)) || mk, open = UI.openSid === st.id;
    function setStatus(v) { var p = { status: v }; if (mk && (v === '출석' || v === '지각')) p.makeup = true;
      if (v === '출석' || v === '지각') { if (s.lesson == null) p.lesson = true; if (s.solve == null) p.solve = true; if (s.test == null) p.test = true; p.lateMin = v === '지각' ? (lateInfo(st, s.inAt, date) || s.lateMin || 0) : 0; }
      else { p.lesson = false; p.solve = false; p.test = false; p.lateMin = 0; }
      patchSess(date, st.id, p); render(true); }
    function timeInp(key, label) { var inp = h('input', { type: 'time', value: s[key] || '', 'aria-label': st.name + ' ' + label, onchange: function () { var p = {}; p[key] = inp.value;
        if (key === 'inAt' && inp.value) { var lm = lateInfo(st, inp.value, date); if (!s.status || s.status === '출석' || s.status === '지각') { p.status = lm ? '지각' : '출석'; p.lateMin = lm; if (s.lesson == null) p.lesson = true; if (s.solve == null) p.solve = true; if (s.test == null) p.test = true; } }
        patchSess(date, st.id, p); render(true); } }); return inp; }
    function chk(key, label) { return h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: !!s[key], onchange: function (e) { var p = {}; p[key] = e.target.checked; patchSess(date, st.id, p); render(true); } }), label); }
    function txt(key, label, type, ph) { var inp = h('input', { type: type || 'text', value: s[key] == null ? '' : s[key], placeholder: ph || null, 'aria-label': st.name + ' ' + label, inputmode: type === 'number' ? 'numeric' : null, onchange: function () { var p = {}; p[key] = type === 'number' ? (inp.value === '' ? null : +inp.value) : inp.value.trim(); patchSess(date, st.id, p); } }); return inp; }
    var extra = [s.score != null && s.score !== '' ? s.score + '점' : '', s.memo ? '메모 있음' : '', s.reason ? '사유 있음' : ''].filter(Boolean).join(' · ');
    var kind = s.kind || (sched ? '수업' : '자습');
    function kindBtn(v) { return h('button', { type: 'button', class: 'btn sm', 'aria-pressed': kind === v ? 'true' : 'false', onclick: function () { patchSess(date, st.id, { kind: v }); render(true); } }, v); }
    return h('div', { class: 'card stu' },
      h('div', { class: 'between' },
        h('div', null, h('div', { class: 'sl' }, h('b', { class: 'stu-n' }, st.name), s.status ? h('span', { class: 'chip' + (s.confirmed ? '' : ' warn') }, (kind === '자습' ? '자습 · ' : '') + (s.confirmed ? '확정' : '확정 전')) : null), h('div', { class: 'small' }, [pl.cls ? pl.cls.name : sch(st), mk ? '보강 수업' : sched ? timeOn(pl, dow) + ' 수업' : movedTo(st.id, date) ? '보강일로 옮김' : '수업 요일 아님'].filter(Boolean).join(' · ')),
          s.inAt ? h('div', { class: 'small' }, '등원 ' + s.inAt + (s.outAt ? ' · 하원 ' + s.outAt : '')) : null, s.status === '지각' && s.lateMin ? h('div', { class: 'late' }, s.lateMin + '분 지각') : null,
          !open && extra ? h('div', { class: 'small' }, extra) : null),
        h('button', { type: 'button', class: 'btn sm', 'aria-expanded': open ? 'true' : 'false', onclick: function () { UI.openSid = open ? '' : st.id; render(true); } }, open ? '접기' : '자세히')),
      h('div', { class: 'seg' }, STAT.map(function (v) { return h('button', { type: 'button', class: 'btn sm', 'aria-pressed': s.status === v ? 'true' : 'false', onclick: function () { setStatus(v); } }, v); })),
      open ? h('div', { class: 'editor' },
        h('div', { class: 'lab' }, '수업 출석인지 자습인지'), h('div', { class: 'seg' }, kindBtn('수업'), kindBtn('자습'), h('span', { class: 'small' }, '자습은 회차에 넣지 않습니다.')),
        h('div', { class: 'row' }, field('등원 시각', timeInp('inAt', '등원 시각')), field('하원 시각', timeInp('outAt', '하원 시각')), field('테스트 점수', txt('score', '테스트 점수', 'number'))),
        h('div', { class: 'lab' }, '참여 확인'), h('div', { class: 'seg' }, chk('lesson', '수업'), chk('solve', '문제풀이'), chk('test', '테스트'),
          h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: !!(s.makeup || mk), onchange: function (e) { patchSess(date, st.id, { makeup: e.target.checked }); render(true); } }), '보강 수업으로 진행')),
        field('미참석 사유', txt('reason', '미참석 사유', 'text', '예: 학교 행사')), field('알림장 메모 (학부모에게 표시)', txt('memo', '알림장 메모')),
        s.status ? h('div', null, s.confirmed ? h('button', { type: 'button', class: 'btn sm', onclick: function () { patchSess(date, st.id, { confirmed: false, confirmedAt: '' }); render(true); } }, '확정 취소')
          : h('button', { type: 'button', class: 'btn sm pri', onclick: function () { patchSess(date, st.id, { confirmed: true, confirmedAt: new Date().toISOString(), kind: kind }); toast(st.name + ' 학생 기록을 확정했습니다.'); render(true); } }, '이 학생만 확정')) : null) : null);
  }
  var on = list.filter(isOn), off = list.filter(function (x) { return !isOn(x); });
  /* 수업 예정 인원과 기록 현황 */
  var sched = list.filter(function (x) { return (onDay(planOn(x), date) && !movedTo(x.id, date)) || isMakeupDate(x.id, date); }), cnt = { '출석': 0, '지각': 0, '사전결석': 0, '당일결석': 0 }, none = 0;
  sched.forEach(function (x) { var v = (getSess(date, x.id) || {}).status; if (v && cnt[v] != null) cnt[v]++; else none++; });
  var mkN = sched.filter(function (x) { return isMakeupDate(x.id, date); }).length;
  var sum = h('div', { class: 'tiles four' },
    h('div', { class: 'tile' }, h('span', { class: 'lab' }, '수업 예정'), h('b', null, sched.length + '명'), mkN ? h('span', { class: 'small' }, '보강 ' + mkN + '명 포함') : null),
    h('div', { class: 'tile' }, h('span', { class: 'lab' }, '출석'), h('b', null, (cnt['출석'] + cnt['지각']) + '명'), cnt['지각'] ? h('span', { class: 'late' }, '지각 ' + cnt['지각'] + '명') : null),
    h('div', { class: 'tile' }, h('span', { class: 'lab' }, '결석'), h('b', null, (cnt['사전결석'] + cnt['당일결석']) + '명')),
    h('div', { class: 'tile' }, h('span', { class: 'lab' }, '아직 기록 없음'), h('b', null, none + '명')));
  /* 수업 확정: 기록을 모두 확인한 뒤 눌러야 출석이 회차에 들어갑니다. */
  var recs = list.filter(function (x) { return (getSess(date, x.id) || {}).status; }), wait = recs.filter(function (x) { return !getSess(date, x.id).confirmed; });
  var cbtn = { type: 'button', class: 'btn pri big', onclick: function () {
      if (none) { toast('수업 예정인데 기록이 없는 학생이 ' + none + '명 있습니다. 출석 또는 결석을 먼저 골라 주세요.'); return; }
      var now = new Date().toISOString(); wait.forEach(function (x) { var se = getSess(date, x.id), isS = (onDay(planOn(x), date) && !movedTo(x.id, date)) || isMakeupDate(x.id, date); patchSess(date, x.id, { confirmed: true, confirmedAt: now, kind: se.kind || (isS ? '수업' : '자습') }); });
      toast(dayLabel(date) + ' 수업 ' + wait.length + '명을 확정했습니다.'); render(true); } };
  if (!wait.length) cbtn.disabled = true;
  var confirmBox = h('div', { class: 'card confirm' }, h('h2', null, '수업 확정'),
    h('p', { class: 'small' }, '출석, 수업·자습 구분, 점수, 알림장을 모두 확인한 뒤 확정해 주세요. 확정해야 출석이 회차에 들어가고, 그 전에는 학부모 화면에 "확인 대기"로 보입니다.'),
    h('p', null, recs.length ? '기록 ' + recs.length + '명 중 확정 ' + (recs.length - wait.length) + '명 · 확정 전 ' + wait.length + '명' : '아직 기록이 없습니다.'),
    h('div', null, h('button', cbtn, wait.length ? dayLabel(date) + ' 수업 확정 (' + wait.length + '명)' : recs.length ? '모두 확정되었습니다' : '확정할 기록이 없습니다')));
  return [head, sum].concat(on.length ? on.map(card) : [h('div', { class: 'card' }, h('p', null, dayLabel(date) + ' 에는 수업이 있는 학생이 없습니다.'))],
    off.length ? [h('button', { type: 'button', class: 'btn', onclick: function () { UI.showOff = !UI.showOff; render(true); } }, UI.showOff ? '수업 요일이 아닌 학생 접기' : '수업 요일이 아닌 학생 ' + off.length + '명 보기')] : [],
    UI.showOff ? off.map(card) : [], [confirmBox]);
}

/* ---------- 원장님: 학생 (목록 → 학생을 누르면 그 학생 화면) ---------- */
function payBox(st, ym, label) { var paid = S.tuition.get(ym + '_' + st.id);
  return h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: !!(paid && paid.paid), onchange: function (e) { var d = { sid: st.id, ym: ym, paid: e.target.checked, at: e.target.checked ? today() : '' }; S.tuition.set(ym + '_' + st.id, d); chain('t' + ym + st.id, function () { return API.saveTuition(d); }); render(true); } }), label + ' · ' + (paid && paid.paid ? ('납부 확인 ' + dayLabel(paid.at)) : '미납')); }
function dueCell(st) { var d = payDue(st.id); if (!d) return null;
  return h('div', { class: 'col' }, h('span', { class: 'chip warn' }, '결제 안내 중' + (d.next && !d.started ? ' · 다음 수업 ' + dayLabel(d.next.date) : '')), payBox(st, d.ym, (+d.ym.slice(5)) + '월 회차')); }
function studentForm(ed) {
  var v = ed || {}, editId = ed ? ed.id : '';
  var name = h('input', { type: 'text', value: v.name || '' }), school = h('input', { type: 'text', value: v.school || '', placeholder: '예: ○○중학교' }),
    sp = h('input', { type: 'tel', inputmode: 'numeric', value: v.sPhone ? fmtPhone(v.sPhone) : '', placeholder: '01012345678' }),
    gp = h('input', { type: 'tel', inputmode: 'numeric', value: v.gPhone ? fmtPhone(v.gPhone) : '', placeholder: '01012345678' }),
    rel = h('select', null, [['모', '어머니'], ['부', '아버지']].map(function (r) { var o = h('option', { value: r[0] }, r[1]); if ((v.gRel || '모') === r[0]) o.selected = true; return o; })),
    code = h('input', { type: 'text', inputmode: 'numeric', maxlength: '4', value: v.code || '', placeholder: '비우면 학생 번호 끝 4자리' }),
    tsel = teacherSelect(v.teacher || ''),
    klass = h('select', null, [h('option', { value: '' }, '반 없음 (개인 스케줄)')].concat((S.settings.classes || []).map(function (c) { var o = h('option', { value: c.id }, c.name); if (v.klass === c.id) o.selected = true; return o; })));
  function submit(e) { e.preventDefault(); if (UI.busy) return;
    var nm = name.value.trim(), spd = API.digits(sp.value), gpd = API.digits(gp.value), c = code.value.trim() || (spd.length >= 4 ? spd.slice(-4) : ''), er = '';
    if (!nm) er = '이름을 입력해 주세요.';
    else if (!/^\d{4}$/.test(c)) er = '출결번호 4자리를 입력해 주세요. 학생 휴대폰 번호를 넣으면 끝 4자리가 기본으로 들어갑니다.';
    else if (codeUsed(c, editId)) er = '출결번호 ' + c + ' 은(는) 다른 학생이 쓰고 있습니다. 출결번호 칸에 다른 4자리를 직접 지정해 주세요.';
    if (er) { UI.formErr = er; render(true); return; }
    var data = { name: nm, school: school.value.trim(), sPhone: spd, gPhone: gpd, gRel: rel.value, klass: klass.value, teacher: tsel.value, code: c, codeSrc: spd.slice(-4) === c ? '학생 휴대폰' : '직접 지정' };
    UI.busy = true;
    API.saveStudent(editId || null, data).then(function (id) { data.id = id; S.students.set(id, data); UI.busy = false; UI.formErr = ''; UI.addStudent = false; toast(nm + ' 학생 저장 완료 · 출결번호 ' + c); go('student', { planId: id, stSec: '' }); },
      function (x) { UI.busy = false; UI.formErr = x.message; render(true); }); }
  return h('form', { class: 'card', onsubmit: submit }, h('h2', null, ed ? '기본 정보' : '학생 추가'),
    UI.formErr ? h('div', { class: 'note', role: 'alert' }, UI.formErr) : null,
    field('이름', name), field('학교', school), field('학생 휴대폰 번호', sp),
    h('div', { class: 'row' }, field('대표 휴대폰 번호', gp), field('대표 번호 주인', rel)),
    h('div', { class: 'row' }, field('출결번호 4자리', code), field('반', klass)),
    teachers().length ? field('담당 선생님 (반이 없는 학생용 · 반 학생은 반의 담당을 따릅니다)', tsel) : null,
    h('p', { class: 'small' }, '출결번호는 학생 휴대폰 끝 4자리가 기본입니다. 다른 학생과 겹치면 직접 지정해 주세요. 반을 고르면 반의 수업 요일·시각을 따릅니다.'),
    h('div', { class: 'row' }, h('button', { type: 'submit', class: 'btn pri' }, ed ? '저장' : '학생 등록'), !ed ? h('button', { type: 'button', class: 'btn', onclick: function () { UI.addStudent = false; UI.formErr = ''; render(true); } }, '취소') : null));
}
function viewStudents() {
  var list = studentList();
  if (isTeacher()) { if (!list.length) return [emptyStudents()]; }
  else if (UI.addStudent || !list.length) return [list.length ? null : h('p', { class: 'small' }, '아직 등록된 학생이 없습니다. 첫 학생을 등록해 주세요.'), studentForm(null)];
  return [h('div', { class: 'between' }, h('b', null, (isTeacher() ? '담당 학생 ' : '학생 ') + list.length + '명'), isAdmin() ? h('button', { type: 'button', class: 'btn pri', onclick: function () { UI.addStudent = true; UI.formErr = ''; render(true); } }, '+ 학생 추가') : null),
    h('div', { class: 'col' }, list.map(function (st) { var ym = cycleYmOf(st.id, today()), pl = planFor(st.id, ym);
      return h('button', { type: 'button', class: 'btn big pick', onclick: function () { go('student', { planId: st.id, stSec: '', calSel: '' }); } },
        h('span', { class: 'sl' }, st.name, levelChip(levelOf(st.id, ym)), isAdmin() && payDue(st.id) ? h('span', { class: 'chip warn' }, '결제 안내') : null),
        h('span', { class: 'small' }, [sch(st), pl.cls ? pl.cls.name : '', daysLabel(pl)].filter(Boolean).join(' · '))); }))];
}
function viewStudent() {
  var st = S.students.get(UI.planId); if (!st) return viewStudents();
  var cym = cycleYmOf(st.id, today()), pl = planFor(st.id, cym), c = counts(monthSessions(st.id, cym)), sec = UI.stSec || '';
  var parents = S.guardians.filter(function (g) { return g.student_id === st.id; }).map(function (g) { var m = S.members.filter(function (x) { return x.id === g.member_id; })[0]; return m ? m.name : ''; }).filter(Boolean).join(', ');
  function open(k) { return function () { UI.stSec = k; UI.formErr = ''; UI.delId = ''; UI.calSel = ''; render(true); window.scrollTo(0, 0); }; }
  if (isTeacher()) { /* 선생님: 연락처와 수업료 없이 수업 달력과 과정만 봅니다. */
    if (sec === 'cal') { var tp = planParts(st); return [backBar(st.name, open(''), '수업 달력'), tp.month, tp.cal]; }
    return [h('div', { class: 'card hero lv-' + (levelOf(st.id, cym) || '') }, h('h2', null, st.name + ' 학생' + (st.school ? ' · ' + sch(st) : '')),
        h('div', { class: 'meta' }, [pl.cls ? pl.cls.name : '', daysLabel(pl), '이번 회차 ' + c.done + ' / ' + pl.count + '회' + (c.pending ? ' (확정 전 ' + c.pending + '회)' : '')].filter(Boolean).map(function (t) { return h('span', null, t); }))),
      h('div', { class: 'card' }, h('h2', null, '과정과 교재'), pl.courses.length ? h('ul', { class: 'sess' }, pl.courses.map(function (co) { return h('li', null, h('b', null, co.name || ''), h('span', { class: 'small' }, [co.book1, co.book2, co.book3].filter(Boolean).join(' · ') + (co.progress != null && co.progress !== '' ? ' · 진도율 ' + co.progress + '%' : ''))); })) : h('p', { class: 'small' }, '등록된 과정이 없습니다.')),
      h('div', { class: 'hub' }, hubBtn('수업 달력', '출석 기록 보기 · 보강일 지정', 0, open('cal')))]; }
  if (!sec) return [h('div', { class: 'card hero lv-' + (levelOf(st.id, cym) || '') }, h('h2', null, st.name + ' 학생' + (st.school ? ' · ' + sch(st) : '')),
      LEVEL_NAME[levelOf(st.id, cym)] ? h('div', null, h('span', { class: 'lvtag' }, LEVEL_NAME[levelOf(st.id, cym)])) : null,
      h('div', { class: 'meta' }, [pl.cls ? pl.cls.name : '', daysLabel(pl), '이번 회차 ' + c.done + ' / ' + pl.count + '회' + (c.pending ? ' (확정 전 ' + c.pending + '회)' : ''), '출결번호 ' + (st.code || '없음')].filter(Boolean).map(function (t) { return h('span', null, t); })),
      h('div', { class: 'meta' }, [st.sPhone ? '학생 ' + fmtPhone(st.sPhone) : '', st.gPhone ? (st.gRel === '부' ? '아버지 ' : '어머니 ') + fmtPhone(st.gPhone) : '', '학부모 계정 ' + (parents || '없음')].filter(Boolean).map(function (t) { return h('span', null, t); }))),
    payNote(st, true),
    h('div', { class: 'hub two' },
      hubBtn('수업 달력', '보강 · 테스트일 지정', 0, open('cal')),
      hubBtn('스케줄 · 교재', '요일, 시각, 과정, 진도율', 0, open('plan')),
      hubBtn('수업료', isPaid(st.id, cym) ? '이번 회차 납부 확인' : '이번 회차 미납', payDue(st.id) ? 1 : 0, open('fee')),
      hubBtn('기본 정보', '연락처, 출결번호, 반', 0, open('info')),
      hubBtn('학부모 화면', '학부모에게 보이는 모습', 0, function () { go('parent', { parentId: st.id, month: today().slice(0, 7), fromStudent: true }); }),
      hubBtn('학생 삭제', '', 0, open('del')))];
  var back = backBar(st.name, open(''), ({ cal: '수업 달력', plan: '스케줄 · 교재', fee: '수업료', info: '기본 정보', del: '학생 삭제' })[sec]);
  if (sec === 'info') return [back, studentForm(st)];
  if (sec === 'fee') return [back, h('div', { class: 'card' }, h('h2', null, '수업료'),
    h('p', null, (pl.billing === 'month' ? '매월 1일 결제' : '회차 기준 결제 · ' + dayLabel(pl.cycleStart) + ' 시작') + ' · 월 ' + pl.count + '회' + (feeOf(pl.count) ? ' · ' + feeOf(pl.count) : '')),
    h('p', { class: 'small' }, '이번 회차 수업 ' + c.done + ' / ' + pl.count + '회'), payBox(st, cym, (+cym.slice(5)) + '월 회차'), dueCell(st),
    h('p', { class: 'small' }, '결제 기준과 횟수는 "스케줄 · 교재"에서 바꿉니다.'))];
  if (sec === 'del') return [back, h('div', { class: 'card' }, h('h2', null, st.name + ' 학생을 삭제할까요?'), h('p', null, '출석·점수·스케줄 기록도 함께 지워지며 되돌릴 수 없습니다.'),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn pri', onclick: function () { API.deleteStudent(st.id).then(function () { S.students.delete(st.id); toast(st.name + ' 학생을 삭제했습니다.'); go('students', { planId: '', stSec: '' }); }, fail); } }, '삭제'),
      h('button', { type: 'button', class: 'btn', onclick: open('') }, '취소')))];
  var parts = planParts(st);
  return sec === 'cal' ? [back, parts.month, parts.cal] : [back, parts.month, parts.form];
}

/* ---------- 학원 공지 ---------- */
function dateOf(ts) { var d = new Date(ts); return isNaN(d) ? String(ts || '').slice(0, 10) : ymdOf(d); }
function openInq() { return S.settings.showInquiry ? S.inquiries.filter(function (q) { return !q.reply; }).length : 0; }
function viewNotices() {
  if (!isAdmin()) return [parentNotices() || h('div', { class: 'card' }, h('p', null, '아직 올라온 공지가 없습니다.'))];
  var ed = UI.noticeEdit || '';
  if (ed) { var cur = S.notices.filter(function (n) { return n.id === ed; })[0] || null;
    var title = h('input', { type: 'text', value: cur ? cur.title : '', placeholder: '예: 겨울방학 수업 시간 안내' }), body = h('textarea', { rows: '8', placeholder: '공지 내용을 적어 주세요.' }), pin = h('input', { type: 'checkbox', checked: !!(cur && cur.pinned) });
    body.value = cur ? (cur.body || '') : '';
    function close() { UI.noticeEdit = ''; UI.formErr = ''; UI.delId = ''; render(true); window.scrollTo(0, 0); }
    return [backBar('공지 목록', close, cur ? '공지 고치기' : '공지 쓰기'), h('form', { class: 'card', onsubmit: function (e) { e.preventDefault(); if (UI.busy) return;
        var t = title.value.trim(); if (!t) { UI.formErr = '제목을 입력해 주세요.'; render(true); return; }
        var n = { id: cur ? cur.id : '', title: t, body: body.value.trim(), pinned: pin.checked }; UI.busy = true;
        API.saveNotice(n).then(function () { return API.notices(); }).then(function (l) { S.notices = l; UI.busy = false; toast(cur ? '공지를 고쳤습니다.' : '공지를 올렸습니다. 학부모 화면에 바로 보입니다.'); close(); }, function (x) { UI.busy = false; UI.formErr = x.message; render(true); }); } },
      UI.formErr ? h('div', { class: 'note', role: 'alert' }, UI.formErr) : null,
      field('제목', title), field('내용', body), h('label', { class: 'chk' }, pin, '맨 위에 고정'),
      h('p', { class: 'small' }, '올린 공지는 승인된 학부모 화면 맨 위에 보입니다. 알림톡 발송은 아직 연결되지 않았습니다.'),
      h('div', { class: 'row' }, h('button', { type: 'submit', class: 'btn pri' }, cur ? '저장' : '공지 올리기'), h('button', { type: 'button', class: 'btn', onclick: close }, '취소'),
        cur ? h('button', { type: 'button', class: 'btn', onclick: function () { if (UI.delId !== cur.id) { UI.delId = cur.id; toast('한 번 더 누르면 이 공지를 삭제합니다.'); return; } UI.delId = ''; API.deleteNotice(cur.id).then(function () { S.notices = S.notices.filter(function (n) { return n.id !== cur.id; }); toast('공지를 삭제했습니다.'); close(); }, fail); } }, '삭제') : null))]; }
  return [h('div', { class: 'between' }, h('b', null, '공지 ' + S.notices.length + '건'), h('button', { type: 'button', class: 'btn pri', onclick: function () { UI.noticeEdit = 'new'; UI.formErr = ''; render(true); } }, '+ 공지 쓰기')),
    S.notices.length ? h('div', { class: 'col' }, S.notices.map(function (n) { return h('button', { type: 'button', class: 'btn big pick', onclick: function () { UI.noticeEdit = n.id; UI.formErr = ''; render(true); window.scrollTo(0, 0); } },
      h('span', { class: 'sl' }, n.title, n.pinned ? h('span', { class: 'chip' }, '고정') : null), h('span', { class: 'small' }, dayLabel(dateOf(n.created_at)))); })) : h('div', { class: 'card' }, h('p', null, '아직 올린 공지가 없습니다.'))];
}
/* 학부모 화면의 공지: 제목만 보이고, 누르면 내용이 펼쳐집니다. 새 공지에는 "새 글" 표시가 붙습니다. */
function noticeSeen() { try { return localStorage.getItem('mp_notice_seen') || ''; } catch (e) { return ''; } }
function parentNotices() {
  if (!S.notices.length) return null; var seen = noticeSeen(), list = S.notices.slice(0, UI.noticeAll ? 100 : 3);
  return h('div', { class: 'card' }, h('h2', null, '학원 공지'), h('ul', { class: 'sess' }, list.map(function (n) { var open = UI.noticeOpen === n.id, isNew = String(n.created_at) > seen;
      return h('li', null, h('button', { type: 'button', class: 'nrow', 'aria-expanded': open ? 'true' : 'false', onclick: function () { UI.noticeOpen = open ? '' : n.id;
          if (!open && String(n.created_at) > noticeSeen()) { try { localStorage.setItem('mp_notice_seen', String(S.notices.map(function (x) { return String(x.created_at); }).sort().pop())); } catch (e) {} } render(true); } },
        h('span', { class: 'sl' }, h('b', null, n.title), n.pinned ? h('span', { class: 'chip' }, '고정') : null, isNew ? h('span', { class: 'chip warn' }, '새 글') : null), h('span', { class: 'small' }, dayLabel(dateOf(n.created_at)))),
        open ? h('p', { class: 'pre' }, n.body || '(내용 없음)') : null); })),
    S.notices.length > 3 ? h('button', { type: 'button', class: 'btn sm', onclick: function () { UI.noticeAll = !UI.noticeAll; render(true); } }, UI.noticeAll ? '접기' : '지난 공지 ' + (S.notices.length - 3) + '건 더 보기') : null);
}
/* ---------- 1:1 문의 (설정에서 켰을 때만 학부모 화면에 보입니다) ---------- */
function parentInquiry(st) {
  if (!S.settings.showInquiry || isAdmin()) return null;
  var body = h('textarea', { rows: '4', placeholder: '원장님께 남길 내용을 적어 주세요.' });
  return h('div', { class: 'card' }, h('h2', null, '1:1 문의'),
    h('form', { class: 'col', onsubmit: function (e) { e.preventDefault(); var t = body.value.trim(); if (!t || UI.busy) return; UI.busy = true;
        API.inquirySubmit({ student_id: st ? st.id : null, body: t }).then(function () { return API.inquiries(); }).then(function (l) { S.inquiries = l; UI.busy = false; toast('문의를 남겼습니다. 원장님이 확인한 뒤 답변드립니다.'); render(true); }, function (x) { UI.busy = false; fail(x); }); } },
      field('문의 내용', body), h('div', null, h('button', { type: 'submit', class: 'btn pri' }, '문의 남기기'))),
    S.inquiries.length ? h('ul', { class: 'sess' }, S.inquiries.map(function (q) { return h('li', null, h('span', { class: 'small' }, dayLabel(dateOf(q.created_at)) + ' · ' + (q.reply ? '답변 완료' : '답변 대기')), h('p', { class: 'pre' }, q.body), q.reply ? h('p', { class: 'pre reply' }, '원장님 답변: ' + q.reply) : null); })) : null);
}
function viewInquiries() {
  if (!S.inquiries.length) return [h('div', { class: 'card' }, h('h2', null, '1:1 문의가 없습니다'), h('p', { class: 'small' }, S.settings.showInquiry ? '학부모가 남긴 문의가 여기에 보입니다.' : '지금은 학부모 화면에 문의 버튼이 숨겨져 있습니다. "설정 > 기본 설정"에서 켤 수 있습니다.'))];
  return S.inquiries.map(function (q) { var m = S.members.filter(function (x) { return x.id === q.member_id; })[0], st = S.students.get(q.student_id), rep = h('textarea', { rows: '3', placeholder: '답변을 적어 주세요.' }); rep.value = q.reply || '';
    return h('div', { class: 'card' }, h('div', { class: 'sl' }, h('h2', null, (m ? m.name : '학부모')), h('span', { class: 'chip' + (q.reply ? '' : ' warn') }, q.reply ? '답변 완료' : '새 문의'), h('span', { class: 'small' }, dayLabel(dateOf(q.created_at)) + (st ? ' · ' + st.name : ''))),
      h('p', { class: 'pre' }, q.body), field('답변', rep),
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn pri', onclick: function () { var t = rep.value.trim(); if (!t) { toast('답변을 적어 주세요.'); return; } API.inquiryReply(q.id, t).then(function () { q.reply = t; toast('답변을 저장했습니다.'); render(true); }, fail); } }, q.reply ? '답변 고치기' : '답변 저장'),
        h('button', { type: 'button', class: 'btn', onclick: function () { if (UI.delId !== q.id) { UI.delId = q.id; toast('한 번 더 누르면 이 문의를 삭제합니다.'); return; } UI.delId = ''; API.inquiryDelete(q.id).then(function () { S.inquiries = S.inquiries.filter(function (x) { return x.id !== q.id; }); render(true); }, fail); } }, '삭제'))); });
}

/* ---------- 원장님: 수업료 ---------- */
function viewFees() {
  var list = studentList(); if (!list.length) return [emptyStudents()];
  list.sort(function (a, b) { return (payDue(a.id) ? 0 : 1) - (payDue(b.id) ? 0 : 1); });
  return [h('p', { class: 'small' }, '체크하면 납부 확인으로 저장되고 학부모 화면에도 바로 반영됩니다.')].concat(list.map(function (st) { var ym = cycleYmOf(st.id, today()), pl = planFor(st.id, ym), c = counts(monthSessions(st.id, ym));
    return h('div', { class: 'card stu' }, h('div', { class: 'between' }, h('b', { class: 'stu-n' }, st.name), h('span', { class: 'small' }, c.done + ' / ' + pl.count + '회' + (feeOf(pl.count) ? ' · ' + feeOf(pl.count) : ''))),
      payBox(st, ym, (+ym.slice(5)) + '월 회차'), dueCell(st)); }));
}

/* ---------- 원장님: 신청함 (가입 승인 · 상담 신청) ---------- */
function viewInbox() {
  var pend = S.members.filter(function (m) { return m.status === 'pending'; }).length, cons = S.consults.filter(function (c) { return !c.done; }).length, tab = UI.inboxTab === 'consults' ? 'consults' : 'members';
  function t(k, label, n) { return h('button', { type: 'button', class: 'btn', 'aria-pressed': tab === k ? 'true' : 'false', onclick: function () { UI.inboxTab = k; UI.delId = ''; render(true); } }, label + (n ? ' ' + n : '')); }
  var inqOn = !!S.settings.showInquiry || S.inquiries.length > 0; if (UI.inboxTab === 'inq' && inqOn) tab = 'inq';
  return [h('div', { class: 'kids', role: 'group', 'aria-label': '신청 종류' }, t('members', '가입 승인', pend), t('consults', '상담 신청', cons), inqOn ? t('inq', '1:1 문의', openInq()) : null)].concat(tab === 'members' ? viewMembers() : tab === 'inq' ? viewInquiries() : viewConsults());
}

/* ---------- 수업 달력 (원장님: 날짜를 눌러 보강 지정 / 학부모: 보기 전용) ---------- */
function calendar(st, ym, onPick) {
  var plan = planFor(st.id, ym), base = scheduleDates(plan, st.id, ym), baseSet = {}, months = [ym];
  base.forEach(function (d) { baseSet[d] = 1; if (months.indexOf(d.slice(0, 7)) < 0) months.push(d.slice(0, 7)); });
  S.sessions.forEach(function (v) { if (v.sid === st.id && v.status === '사전결석' && v.makeupDate && baseSet[v.date] && months.indexOf(v.makeupDate.slice(0, 7)) < 0) months.push(v.makeupDate.slice(0, 7)); });
  months.sort();
  /* 몇 회차 수업인지: 보강으로 옮긴 수업은 보강일에 번호를 붙입니다. */
  var numOf = {}; base.map(function (d) { return movedTo(st.id, d) || d; }).sort().forEach(function (d, i) { numOf[d] = i + 1; });
  return h('div', { class: 'cals' }, months.map(function (m) {
    var first = dowOf(m + '-01'), n = dim(m), cells = [], i;
    for (i = 0; i < first; i++) cells.push(h('div', { class: 'cal-cell empty' }));
    for (i = 1; i <= n; i++) (function (ds) {
      var x = getSess(ds, st.id), moved = movedTo(st.id, ds), mk = isMakeupDate(st.id, ds), isBase = !!baseSet[ds], tags = [];
      if (ds === plan.cycleStart) tags.push(h('span', { class: 'tag start' }, '시작'));
      if (numOf[ds]) tags.push(h('span', { class: 'tag no' }, numOf[ds] + '회'));
      if (isBase && moved) tags.push(h('span', { class: 'tag moved' }, timeOn(plan, dowOf(ds))), h('span', { class: 'tag mk' }, '→' + (+moved.slice(5, 7)) + '/' + (+moved.slice(8))));
      else if (isBase) tags.push(h('span', { class: 'tag cls' }, timeOn(plan, dowOf(ds))));
      if (mk) tags.push(h('span', { class: 'tag mk' }, '보강'));
      if (testOn(st.id, ds)) tags.push(h('span', { class: 'tag test' }, '테스트'));
      if (x && (x.status === '출석' || x.status === '지각' || x.status === '당일결석')) tags.push(h('span', { class: 'tag ' + (x.status === '출석' ? 'ok' : 'late') }, x.kind === '자습' ? '자습' : x.status + (x.confirmed ? '' : '(대기)')));
      var cls = 'cal-cell' + (isBase || mk || testOn(st.id, ds) ? ' on' : '') + (ds === today() ? ' today' : '') + (UI.calSel === ds && onPick ? ' sel' : '');
      var kids = [h('span', { class: 'num' }, +ds.slice(8))].concat(tags);
      cells.push(onPick ? h('button', { type: 'button', class: cls, 'aria-label': dayLabel(ds), onclick: function () { onPick(ds); } }, kids) : h('div', { class: cls }, kids));
    })(m + '-' + pad2(i));
    return h('div', { class: 'cal' }, h('div', { class: 'cal-title' }, (+m.slice(0, 4)) + '년 ' + (+m.slice(5)) + '월'),
      h('div', { class: 'cal-grid head' }, DOW.split('').map(function (c) { return h('div', null, c); })), h('div', { class: 'cal-grid' }, cells));
  }));
}

/* ---------- 원장님: 수업 스케줄 (학생별 · 월 단위, 1주 설정이 매주 반복) ---------- */
function dayRows(dayList) {
  return [1, 2, 3, 4, 5, 6, 0].map(function (d) {
    var cur = dayList.filter(function (x) { return x.d === d; })[0];
    var box = h('input', { type: 'checkbox', checked: !!cur }), time = h('input', { type: 'time', value: cur ? cur.time : '', 'aria-label': DOW[d] + '요일 수업 시작 시각' });
    return { d: d, box: box, time: time, el: h('div', { class: 'dayrow' }, h('label', { class: 'chk' }, box, DOW[d] + '요일'), time) };
  });
}
function readDayRows(rows, defTime) { return rows.filter(function (r) { return r.box.checked; }).map(function (r) { return { d: r.d, time: r.time.value || defTime, from: '' }; }); }
/* ---------- 원장님: 한 학생의 수업 달력과 주간 스케줄 (학생 화면 안에서 씁니다) ---------- */
function planParts(st) {
  var ym = UI.planMonth, p = planFor(st.id, ym), own = p.from === ym, def = S.settings.start || '18:00';
  var mon = h('input', { type: 'month', value: ym, onchange: function () { if (!mon.value) return; UI.planMonth = mon.value; UI.calSel = ''; Promise.all([loadMonth(mon.value), loadMonth(ymAdd(mon.value, 1))]).then(function () { render(true); }, fail); } });
  var pick = h('div', { class: 'card' }, field('적용 월', mon));

  /* 달력 + 보강 지정 */
  var selDate = UI.calSel, editor = null;
  if (selDate) {
    var base = scheduleDates(p, st.id, ym).indexOf(selDate) >= 0, cur = getSess(selDate, st.id) || {}, moved = movedTo(st.id, selDate), tcur = testOn(st.id, selDate), parts = [];
    var tname = h('input', { type: 'text', value: tcur ? (tcur.name || '') : '', placeholder: '예: 단원 평가, 내신 대비 모의고사' });
    if (isAdmin()) parts.push(h('form', { class: 'editor', onsubmit: function (e) { e.preventDefault(); setTest(st.id, selDate.slice(0, 7) < ym ? ym : selDate.slice(0, 7), selDate, tname.value.trim()); toast(dayLabel(selDate) + ' 을(를) 테스트일로 지정했습니다.'); render(true); } },
      h('h3', null, dayLabel(selDate) + ' 테스트일 지정'),
      h('div', { class: 'row' }, field('테스트 이름 (비워도 됩니다)', tname),
        h('button', { type: 'submit', class: 'btn pri' }, tcur ? '테스트 이름 저장' : '테스트일로 지정'),
        tcur ? h('button', { type: 'button', class: 'btn', onclick: function () { setTest(st.id, ym, selDate, null); toast('테스트일 지정을 해제했습니다.'); render(true); } }, '테스트일 해제') : null)));
    if (base) {
      var reason = h('input', { type: 'text', value: cur.status === '사전결석' ? (cur.reason || '') : '', placeholder: '예: 학교 행사' }), to = h('input', { type: 'date', value: moved || '' }), auto = nextMakeupDay(selDate);
      parts.push(h('form', { class: 'editor', onsubmit: function (e) { e.preventDefault();
          if (!to.value) { toast('보강일을 정해 주세요.'); return; }
          if (to.value === selDate) { toast('보강일이 원래 수업일과 같습니다.'); return; }
          patchSess(selDate, st.id, { status: '사전결석', reason: reason.value.trim(), makeupDate: to.value, lesson: false, solve: false, test: false, lateMin: 0 });
          loadMonth(to.value.slice(0, 7)).catch(function () {}); toast(dayLabel(selDate) + ' 수업을 ' + dayLabel(to.value) + ' 보강으로 옮겼습니다.'); render(true); } },
        h('h3', null, dayLabel(selDate) + ' 수업 → 보강으로 옮기기'),
        h('div', { class: 'row' }, field('보강 사유', reason), field('보강일', to)),
        h('div', { class: 'row' },
          auto ? h('button', { type: 'button', class: 'btn', onclick: function () { to.value = auto; } }, '지정 보강일로 (' + dayLabel(auto) + ')') : h('span', { class: 'small' }, '지정 보강 요일은 "설정 > 기본 설정"에서 정할 수 있습니다.'),
          h('button', { type: 'submit', class: 'btn pri' }, moved ? '보강일 변경 저장' : '보강으로 옮기기'),
          moved ? h('button', { type: 'button', class: 'btn', onclick: function () { patchSess(selDate, st.id, { status: '', reason: '', makeupDate: '', lesson: null, solve: null, test: null }); toast('원래 수업일로 되돌렸습니다.'); render(true); } }, '원래대로') : null)));
    } else parts.push(h('p', { class: 'small' }, dayLabel(selDate) + ' 은(는) 수업일이 아니어서 보강으로 옮기기는 나오지 않습니다.'));
    editor = h('div', { class: 'col' }, parts);
  }
  var calCard = h('div', { class: 'card' }, h('h2', null, '수업 달력'),
    h('p', { class: 'small' }, '시각이 표시된 날이 수업일이고, "시작"은 회차 시작일입니다. 날짜를 누르면 테스트일로 지정하거나, 수업일이면 보강 사유와 보강일을 정할 수 있습니다.' + (makeupLabel() ? ' 지정 보강일: ' + makeupLabel() : '')),
    calendar(st, ym, function (ds) { UI.calSel = UI.calSel === ds ? '' : ds; render(true); }), editor);

  /* 주간 스케줄 */
  var cyc = h('input', { type: 'date', value: p.cycleStart, min: ym + '-01', max: ym + '-' + pad2(dim(ym)), disabled: p.billing === 'month' });
  var bill = h('select', { onchange: function () { var m = bill.value === 'month'; cyc.disabled = m; if (m) cyc.value = ym + '-01'; } }, [['cycle', '회차 기준 결제 (회차 시작일부터 한 달)'], ['month', '매월 1일 결제 (1일부터 말일까지)']].map(function (o) { var e = h('option', { value: o[0] }, o[1]); if (p.billing === o[0]) e.selected = true; return e; }));
  var rows = p.cls ? null : dayRows(p.dayList);
  var count = h('select', null, [4, 8, 12].map(function (n) { var f = feeOf(n), o = h('option', { value: n }, '월 ' + n + '회' + (n === 8 ? ' (기본)' : '') + (f ? ' · ' + f : '')); if (p.count === n) o.selected = true; return o; }));
  var cs = p.courses.concat([{}, {}, {}]).slice(0, 3);
  var cIn = cs.map(function (c) { var b = (c.books || []).concat(['', '', '']); return { name: h('input', { type: 'text', list: 'dl-courses', value: c.name || '', placeholder: '선택 또는 직접 입력' }), b1: h('input', { type: 'text', list: 'dl-books', value: b[0] || '' }), b2: h('input', { type: 'text', list: 'dl-books', value: b[1] || '' }), b3: h('input', { type: 'text', list: 'dl-books', value: b[2] || '' }), pct: h('input', { type: 'number', inputmode: 'numeric', min: '0', max: '100', value: c.pct == null ? '' : c.pct }) }; });
  function submit(e) { e.preventDefault();
    var data = { billing: bill.value, dayList: rows ? readDayRows(rows, def) : p.dayList, startDay: bill.value !== 'month' && cyc.value && cyc.value.slice(0, 7) === ym ? +cyc.value.slice(8) : 1, count: +count.value || 8,
      courses: cIn.map(function (c) { return { name: c.name.value.trim(), books: [c.b1.value.trim(), c.b2.value.trim(), c.b3.value.trim()].filter(Boolean), pct: c.pct.value === '' ? null : Math.max(0, Math.min(100, +c.pct.value)) }; }).filter(function (c) { return c.name; }) };
    S.plans.set(st.id + '_' + ym, data);
    API.savePlan(st.id, ym, data).then(function () { toast(st.name + ' 학생 ' + (+ym.slice(5)) + '월 스케줄을 저장했습니다.'); }, fail); render(true); }
  var form = h('form', { class: 'card', onsubmit: submit }, h('h2', null, (+ym.slice(5)) + '월 스케줄 · 과정 · 교재'),
    h('datalist', { id: 'dl-courses' }, (C.COURSES || []).map(function (x) { return h('option', { value: x }); })),
    h('datalist', { id: 'dl-books' }, (S.settings.books || []).map(function (x) { return h('option', { value: x }); })),
    h('div', { class: 'note' }, own ? '이 달 스케줄이 저장되어 있습니다.' : p.from ? ((+p.from.slice(5)) + '월 스케줄을 그대로 이어서 쓰는 중입니다. 저장하면 이 달부터 새 스케줄이 적용됩니다.') : '아직 저장된 스케줄이 없습니다.'),
    h('div', { class: 'row' }, field('수업료 결제 기준', bill), field('수업료 회차 시작일', cyc), field('월 수업 횟수 · 수업료', count)),
    h('p', { class: 'small' }, '회차 기준 결제는 정한 회차 시작일부터 다음 달 같은 날 전까지를 한 회차로 봅니다. 매월 1일 결제는 1일부터 말일까지 한 달 동안 정한 횟수를 진행합니다.'),
    h('div', { class: 'lab' }, '1주 수업 요일과 시작 시각 (매주 반복)'),
    p.cls ? h('div', { class: 'note' }, p.cls.name + ' 소속 학생입니다. 반 스케줄(' + daysLabel(p) + ')을 따릅니다. 반 스케줄은 "설정 > 반 설정"에서 바꿉니다.')
      : [h('div', { class: 'col' }, rows.map(function (r) { return r.el; })), h('p', { class: 'small' }, '한 주의 요일과 시각을 정하면 매주 반복됩니다. 시각을 비우면 기본 시각(' + def + ')을 씁니다.')],
    h('div', { class: 'lab' }, '수업 과정과 교재 (최대 3과정)'),
    cIn.map(function (c, i) { return h('div', { class: 'row' }, field('과정 ' + (i + 1), c.name), field('교재 1', c.b1), field('교재 2', c.b2), field('교재 3', c.b3), field('진도율 %', c.pct)); }),
    h('p', { class: 'small' }, '첫 번째로 적은 과정이 초등(초…)·중등(중…)·고등(공통수학, 대수, 미적분 등) 중 어디인지에 따라 학부모 화면의 색이 정해집니다. 과정과 교재는 목록에서 고르거나 직접 입력합니다. 교재 목록은 "설정 > 교재 목록"에서 미리 넣어 둡니다. 따로 저장하지 않은 달은 직전 달 스케줄을 그대로 씁니다.'),
    h('div', null, h('button', { type: 'submit', class: 'btn pri' }, (+ym.slice(5)) + '월 스케줄 저장')));
  return { month: pick, cal: calCard, form: form };
}

/* ---------- 원장님: 가입 승인 ---------- */
function viewMembers() {
  var order = { pending: 0, approved: 1, rejected: 2 }, list = S.members.slice().sort(function (a, b) { return order[a.status] - order[b.status]; }), studs = studentList();
  if (!list.length) return [h('div', { class: 'card' }, h('h2', null, '가입 신청이 없습니다'))];
  var cards = list.map(function (m) {
    var mine = m.id === ME.id, linked = S.guardians.filter(function (g) { return g.member_id === m.id; }).map(function (g) { return g.student_id; });
    var role = h('select', { 'aria-label': m.name + ' 역할' }, [['parent', '학부모'], ['teacher', '선생님'], ['pad', '패드 기기'], ['admin', '원장님(관리자)']].map(function (r) { var o = h('option', { value: r[0] }, r[1]); if (m.role === r[0]) o.selected = true; return o; }));
    var boxes = studs.map(function (st) { var b = h('input', { type: 'checkbox', checked: linked.indexOf(st.id) >= 0 }); return { id: st.id, box: b, el: h('label', { class: 'chk' }, b, st.name + (st.school ? ' (' + sch(st) + ')' : '')) }; });
    function approve() { var ids = boxes.filter(function (b) { return b.box.checked; }).map(function (b) { return b.id; });
      if (role.value === 'parent' && !ids.length) { toast('연결할 자녀를 한 명 이상 선택해 주세요.'); return; }
      API.approve(m.id, role.value, ids).then(function () { toast(m.name + ' 님을 승인했습니다.'); return refresh(); }, fail); }
    if (m.status !== 'pending' && UI.memOpen !== m.id) return h('div', { class: 'card stu' }, h('div', { class: 'between' },
      h('div', null, h('b', { class: 'stu-n' }, m.name || '(이름 없음)'), h('div', { class: 'small' }, (m.status === 'approved' ? ({ parent: '학부모', teacher: '선생님', pad: '패드 기기', admin: '원장님' })[m.role] || '' : '거절됨') + ' · ' + fmtPhone(m.phone) + (mine ? ' · 내 계정' : ''))),
      mine ? null : h('button', { type: 'button', class: 'btn sm', onclick: function () { UI.memOpen = m.id; render(true); } }, '변경')));
    return h('div', { class: 'card' },
      h('div', { class: 'sl' }, h('h2', null, m.name || '(이름 없음)'), h('span', { class: 'chip' + (m.status === 'pending' ? ' warn' : m.status === 'rejected' ? ' off' : '') }, m.status === 'pending' ? '승인 대기' : m.status === 'approved' ? '승인됨' : '거절됨'), mine ? h('span', { class: 'small' }, '내 계정') : null),
      h('p', { class: 'small' }, fmtPhone(m.phone) + ' · 신청 ' + String(m.created_at || '').slice(0, 10) + (m.child_note ? ' · 자녀: ' + m.child_note : '')),
      mine ? null : [h('div', { class: 'row' }, field('역할', role)),
        h('div', { class: 'lab' }, '연결할 자녀 (학부모일 때)'), studs.length ? h('div', { class: 'seg' }, boxes.map(function (b) { return b.el; })) : h('p', { class: 'small' }, '먼저 "학생"에서 학생을 등록해 주세요.'),
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn pri', onclick: approve }, m.status === 'approved' ? '변경 내용 저장' : '승인'),
          m.status !== 'rejected' ? h('button', { type: 'button', class: 'btn', onclick: function () { API.reject(m.id).then(function () { toast(m.name + ' 님을 거절 처리했습니다.'); return refresh(); }, fail); } }, m.status === 'approved' ? '승인 취소' : '거절') : null)]);
  });
  return [h('p', { class: 'small' }, '승인된 학부모는 연결된 자녀의 기록만 볼 수 있습니다. 선생님은 담당 학생의 수업 기록만 쓰고 연락처·수업료는 볼 수 없습니다. 패드 기기는 코드 입력 화면만 쓸 수 있습니다.')].concat(cards);
}

/* ---------- 원장님: 상담 신청 ---------- */
function viewConsults() {
  if (!S.consults.length) return [h('div', { class: 'card' }, h('h2', null, '상담 신청이 없습니다'), h('p', { class: 'small' }, '첫 화면의 "처음 오신 분 상담 신청"으로 들어온 내용이 여기에 보입니다.'))];
  return S.consults.map(function (c) {
    var memo = h('input', { type: 'text', value: c.memo || '', placeholder: '상담 메모', 'aria-label': c.name + ' 상담 메모', onchange: function () { c.memo = memo.value.trim(); API.consultUpdate(c.id, { memo: c.memo }).catch(fail); } });
    return h('div', { class: 'card' },
      h('div', { class: 'sl' }, h('h2', null, c.name), h('span', { class: 'chip' + (c.done ? '' : ' warn') }, c.done ? '처리 완료' : '새 신청'), h('span', { class: 'small' }, String(c.created_at || '').slice(0, 10))),
      h('p', null, fmtPhone(c.phone) + (c.grade ? ' · ' + c.grade : '')), c.message ? h('p', { class: 'pre' }, c.message) : null, memo,
      h('div', { class: 'row' }, h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: !!c.done, onchange: function (e) { c.done = e.target.checked; API.consultUpdate(c.id, { done: c.done }).then(function () { render(true); }, fail); } }), '처리 완료'),
        UI.delId === c.id ? h('div', { class: 'seg' }, h('button', { type: 'button', class: 'btn sm', onclick: function () { UI.delId = ''; API.consultDelete(c.id).then(function () { S.consults = S.consults.filter(function (x) { return x.id !== c.id; }); render(true); }, fail); } }, '삭제 확인'), h('button', { type: 'button', class: 'btn sm', onclick: function () { UI.delId = ''; render(true); } }, '취소'))
          : h('button', { type: 'button', class: 'btn sm', onclick: function () { UI.delId = c.id; render(true); } }, '삭제')));
  });
}

/* ---------- 패드 ---------- */
function padPress(k) {
  if (UI.padBusy) return;
  if (k === '지움') UI.padCode = UI.padCode.slice(0, -1); else if (k === '처음') UI.padCode = ''; else if (UI.padCode.length < 4) UI.padCode += k;
  UI.padMsg = null; UI.padWho = null; clearTimeout(padT);
  /* 4자리를 다 누르면 먼저 누구인지 찾아 아래에 보여 줍니다. 기록은 등원·하원 버튼을 눌러야 됩니다. */
  if (UI.padCode.length === 4) { var code = UI.padCode; UI.padBusy = true; render(true);
    API.padWho(code).then(function (r) {
      if (!r || !r.ok) { UI.padCode = ''; UI.padMsg = { err: true, t: '등록되지 않은 번호입니다', s: '번호를 다시 확인해 주세요.' }; padT = setTimeout(padReset, 5000); }
      else { UI.padWho = { code: code, name: r.name, school: r.school || '', inAt: r.in_at || '', outAt: r.out_at || '' }; padT = setTimeout(padReset, 20000); }
    }, function (e) { UI.padCode = ''; UI.padMsg = { err: true, t: '확인하지 못했습니다', s: (e && e.message) || '' }; padT = setTimeout(padReset, 5000); })
    .then(function () { UI.padBusy = false; render(true); });
    return; }
  render(true);
}
function padReset() { UI.padCode = ''; UI.padWho = null; UI.padMsg = null; render(true); }
function padRecord(mode) {
  if (UI.padBusy || !UI.padWho) return;
  var code = UI.padWho.code; UI.padBusy = true; clearTimeout(padT); render(true);
  API.padCheck(code, mode).then(function (r) {
    if (!r || !r.ok) UI.padMsg = { err: true, t: '등록되지 않은 번호입니다', s: '번호를 다시 확인해 주세요.' };
    else if (r.mode === 'out') UI.padMsg = { t: r.name + ' 학생 · 하원 ' + r.time, s: '하원 시각을 기록했습니다.' };
    else if (r.already) UI.padMsg = { t: r.name + ' 학생 · 이미 등원 기록이 있습니다', s: '등원 ' + r.time + ' 으로 기록되어 있습니다.' };
    else UI.padMsg = { t: r.name + ' 학생 · 등원 ' + r.time, s: r.late ? (r.late + '분 지각으로 기록했습니다.') : '출석으로 기록했습니다.' };
    if (isAdmin()) loadMonth(today().slice(0, 7), true).catch(function () {});
  }, function (e) { UI.padMsg = { err: true, t: '기록하지 못했습니다', s: (e && e.message) || '' }; })
  .then(function () { UI.padBusy = false; UI.padCode = ''; UI.padWho = null; render(true); padT = setTimeout(padReset, 5000); });
}
function viewPad() {
  var m = UI.padMsg, w = UI.padWho;
  function rec(mode, label) { var o = { type: 'button', class: 'btn' + (w ? ' pri' : ''), style: 'flex:1;min-height:64px;font-size:20px', onclick: function () { padRecord(mode); } }; if (!w || UI.padBusy) o.disabled = true; return h('button', o, label); }
  return [h('div', { class: 'padv' },
    h('h2', { class: 'padtitle' }, '출결번호 4자리를 눌러 주세요'),
    h('div', { class: 'dots', 'aria-label': '입력한 자리 수 ' + UI.padCode.length }, [0, 1, 2, 3].map(function (i) { return h('span', { class: i < UI.padCode.length ? 'on' : '' }); })),
    h('div', { class: 'keys' }, ['1', '2', '3', '4', '5', '6', '7', '8', '9', '지움', '0', '처음'].map(function (k) { return h('button', { type: 'button', onclick: function () { padPress(k); } }, k); })),
    h('div', { class: 'msg' + (w ? ' who' : ''), role: 'status' }, UI.padBusy ? h('span', { class: 'small' }, '확인하는 중입니다.')
      : w ? [h('b', null, w.name + ' 학생' + (w.school ? ' · ' + sch(w) : '')), h('span', { class: 'small' }, (w.inAt ? '오늘 등원 ' + w.inAt + (w.outAt ? ' · 하원 ' + w.outAt : '') + ' · ' : '') + '본인이 맞으면 등원 또는 하원을 눌러 주세요.')]
      : m ? [h('b', { class: m.err ? 'err' : '' }, m.t), h('span', { class: 'small' }, m.s)] : h('span', { class: 'small' }, '번호를 누르면 이름이 여기에 나옵니다. 확인한 뒤 등원 또는 하원을 눌러 주세요.')),
    h('div', { class: 'modes', role: 'group', 'aria-label': '등원 또는 하원' }, rec('in', '등원'), rec('out', '하원')))];
}

/* ---------- 학부모 화면 ---------- */
function viewParent() {
  var list = studentList(), admin = isAdmin();
  if (!list.length) return [admin ? emptyStudents() : h('div', { class: 'card' }, h('h2', null, '연결된 자녀가 없습니다'), h('p', null, '학원(' + C.PHONE + ')으로 문의해 주세요.'))];
  /* 자녀가 두 명 이상이면 먼저 자녀를 고르는 화면을 보여 줍니다. 한 명이면 바로 들어갑니다. */
  if (!admin && list.length > 1 && !S.students.has(UI.parentId)) {
    return [parentNotices(), h('div', { class: 'narrow' }, h('div', { class: 'card' }, h('h2', null, '어느 자녀를 보시겠어요?'), h('p', { class: 'small' }, '자녀를 누르면 수업 내용이 열립니다.'),
      list.map(function (x) { var lv = levelOf(x.id, UI.month); return h('button', { type: 'button', class: 'btn big pick', onclick: function () { UI.parentId = x.id; render(true); window.scrollTo(0, 0); } }, h('span', null, x.name + ' 학생', payDue(x.id) ? h('span', { class: 'chip warn', style: 'margin-left:8px' }, '결제 안내') : null), h('span', { class: 'small' }, [sch(x), LEVEL_NAME[lv] || ''].filter(Boolean).join(' · '))); })))];
  }
  if (!S.students.has(UI.parentId)) UI.parentId = list[0].id;
  var st = S.students.get(UI.parentId), ym = UI.month, plan = planFor(st.id, ym), per = plan.count;
  var sel = h('select', { onchange: function () { UI.parentId = sel.value; render(true); } }, list.map(function (x) { var o = h('option', { value: x.id }, x.name + (x.school ? ' (' + sch(x) + ')' : '')); if (x.id === st.id) o.selected = true; return o; }));
  var mon = h('input', { type: 'month', value: ym, onchange: function () { if (!mon.value) return; UI.month = mon.value; Promise.all([loadMonth(UI.month), loadMonth(ymAdd(UI.month, 1))]).then(function () { render(true); }, fail); } });
  var ss = monthSessions(st.id, ym), c = counts(ss), n = 0, tu = S.tuition.get(ym + '_' + st.id);
  var head = h('div', { class: 'card hero' }, h('h2', null, st.name + ' 학생' + (st.school ? ' · ' + sch(st) : '')), LEVEL_NAME[levelOf(st.id, ym)] ? h('div', null, h('span', { class: 'lvtag' }, LEVEL_NAME[levelOf(st.id, ym)])) : null,
    h('div', { class: 'row' }, admin ? field('학생 선택 (원장님 미리보기)', sel) : null, field('조회 월', mon)),
    h('div', { class: 'meta' }, [plan.cls ? plan.cls.name : '', daysLabel(plan), '수업 2시간' + (S.settings.showSolve ? ' → 문제풀이 60분' : '') + (S.settings.showTest ? ' → 테스트 40분+' : ''), '출결번호 ' + (st.code || '없음')].filter(Boolean).map(function (t) { return h('span', null, t); })),
    h('div', { class: 'meta' }, h('span', null, '회차 시작일 ' + dayLabel(plan.cycleStart))));
  var tiles = h('div', { class: 'tiles' }, h('div', { class: 'tile' }, h('span', { class: 'small' }, '이번 회차 수업'), h('b', null, c.done + ' / ' + per + '회'), c.pending ? h('span', { class: 'small' }, '확인 대기 ' + c.pending + '회') : null), h('div', { class: 'tile' }, h('span', { class: 'small' }, '지각'), h('b', null, c.late + '회')), h('div', { class: 'tile' }, h('span', { class: 'small' }, '보강 예정'), h('b', null, Math.max(0, c.pre - c.makeup) + '회')),
    h('div', { class: 'tile' }, h('span', { class: 'small' }, (+ym.slice(5)) + '월 수업료'), h('b', { style: 'font-size:17px' }, tu && tu.paid ? '납부 확인' : '납부 전')));
  var items = ss.map(function (s) { var self = s.kind === '자습', counted = s.status !== '사전결석' && !self; if (counted) n++; var att = s.status === '출석' || s.status === '지각';
    function stage(k, label) { return att ? h('span', { class: 'chip' + (s[k] ? '' : ' off') }, label + (s[k] ? '' : ' 미참석')) : null; }
    var day = S.days.get(s.date) || {};
    return h('li', null, h('div', { class: 'sl' }, h('b', { class: 'no' }, self ? '자습' : counted ? n + '회차' : '보강 대상'), h('b', null, dayLabel(s.date)), h('span', { class: 'small' }, s.inAt ? (s.inAt + (s.outAt ? '–' + s.outAt : ' 입실')) : ''), h('span', { class: 'chip' + (s.status === '출석' ? '' : s.status === '지각' ? ' warn' : ' mute') }, s.status + ((s.makeup || isMakeupDate(st.id, s.date)) && s.status !== '사전결석' ? ' · 보강' : '')), !self && !s.confirmed && s.status !== '사전결석' ? h('span', { class: 'chip warn' }, '확인 대기') : null),
      h('div', { class: 'sl' }, s.status === '지각' && s.lateMin ? h('span', { class: 'late' }, s.lateMin + '분 지각') : null, stage('lesson', '수업'), S.settings.showSolve ? stage('solve', '문제풀이') : null, S.settings.showTest ? stage('test', '테스트') : null),
      s.reason ? h('div', { class: 'small' }, '사유 · ' + s.reason) : null, s.status === '사전결석' && s.makeupDate ? h('div', { class: 'small' }, '보강일 · ' + dayLabel(s.makeupDate)) : null, day.unit ? h('div', { class: 'small' }, '진도 · ' + day.unit + (day.hw ? ' · 숙제 ' + day.hw : '')) : null, s.memo ? h('div', null, '알림장 · ' + s.memo) : null); });
  var seen = {}; ss.forEach(function (x) { seen[x.date] = 1; });
  var ups = scheduleDates(plan, st.id, ym).map(function (d) { return { d: d, mk: false }; });
  ss.forEach(function (x) { if (x.status === '사전결석' && x.makeupDate) ups.push({ d: x.makeupDate, mk: true }); });
  ups.sort(function (a, b) { return a.d < b.d ? -1 : 1; });
  ups.forEach(function (u) { var d = u.d; if (seen[d] || d < today() || n >= per) return; n++;
    items.push(h('li', null, h('div', { class: 'sl' }, h('b', { class: 'no' }, n + '회차'), h('b', null, dayLabel(d)), h('span', { class: 'small' }, u.mk ? (S.settings.makeupTime || '') + ' 보강' : timeOn(plan, dowOf(d)) + ' 수업'), h('span', { class: 'chip' + (u.mk ? ' warn' : ' mute') }, u.mk ? '보강 예정' : '예정'), testOn(st.id, d) ? h('span', { class: 'chip test' }, '테스트' + (testOn(st.id, d).name ? ' · ' + testOn(st.id, d).name : '')) : null))); });
  var sess = h('div', { class: 'card' }, h('h2', null, (+ym.slice(0, 4)) + '년 ' + (+ym.slice(5)) + '월 회차'), items.length ? h('ol', { class: 'sess' }, items) : h('p', { class: 'small' }, '이 회차에 기록된 수업이 없습니다.'),
    h('p', { class: 'small' }, '보강은 수업만 해당(문제풀이·테스트 제외). 시작 전 알림만 인정, 시작 후 결석은 출석 간주.'));
  var cs = plan.courses;
  var learn = h('div', { class: 'card' }, h('h2', null, '수업 과정과 교재'), cs.length ? cs.map(function (x) { var p = x.pct == null ? 0 : x.pct; return h('div', { class: 'col' }, h('div', { class: 'between' }, h('b', null, x.name), h('b', { class: 'acc' }, p + '%')), h('span', { class: 'small' }, '교재 · ' + ((x.books || []).length ? x.books.join(', ') : '미정')), h('div', { class: 'bar' }, h('i', { style: 'width:' + p + '%' }))); }) : h('p', { class: 'small' }, '등록된 수업 과정이 없습니다.'));
  var tests = ss.filter(function (s) { return s.score != null && s.score !== ''; });
  var test = h('div', { class: 'card' }, h('h2', null, '테스트 결과'), tests.length ? h('ol', { class: 'sess' }, tests.map(function (s) { var d = S.days.get(s.date) || {};
    return h('li', null, h('div', { class: 'sl' }, h('b', null, dayLabel(s.date)), h('span', null, d.testName || '테스트'), h('b', { class: 'score' }, s.score + '점'))); })) : h('p', { class: 'small' }, '이 달에 입력된 점수가 없습니다.'));
  var fee = h('div', { class: 'card' }, h('h2', null, '수업료'), h('p', null, (plan.billing === 'month' ? '매월 1일 결제' : '회차 기준 결제 (' + dayLabel(plan.cycleStart) + ' 시작)') + ' · 월 ' + per + '회' + (feeOf(per) ? ' · ' + feeOf(per) : '')), S.settings.account ? h('div', { class: 'acct' }, h('span', { class: 'lab' }, '입금계좌'), S.settings.accountName ? h('span', null, '(' + S.settings.accountName + ')') : null, h('b', null, S.settings.account), h('button', { type: 'button', class: 'btn sm', onclick: function () { try { navigator.clipboard.writeText(String(S.settings.account).replace(/[^0-9]/g, '')).then(function () { toast('계좌번호를 복사했습니다.'); }, function () { toast('복사하지 못했습니다. 번호를 길게 눌러 복사해 주세요.'); }); } catch (e) { toast('복사하지 못했습니다. 번호를 길게 눌러 복사해 주세요.'); } } }, '계좌번호 복사')) : null, makeupLabel() ? h('p', { class: 'small' }, '지정 보강일 · ' + makeupLabel()) : null,
    h('p', { class: 'small' }, tu && tu.paid ? ('납부 확인 ' + dayLabel(tu.at)) : '아직 납부 확인 전입니다.'));
  var cal = h('div', { class: 'card' }, h('h2', null, '수업 달력'), calendar(st, ym, null));
  /* 자녀가 두 명 이상이면 화면 맨 위에 자녀 버튼을 계속 둡니다. */
  var kidsBar = (!admin && list.length > 1) ? h('div', { class: 'kids', role: 'group', 'aria-label': '자녀 선택' }, list.map(function (x) {
    return h('button', { type: 'button', class: 'btn', 'aria-pressed': x.id === st.id ? 'true' : 'false', onclick: function () { UI.parentId = x.id; render(true); } }, x.name); })) : null;
  return [admin ? null : parentNotices(), kidsBar, payNote(st, false), head, tiles, cal, sess, learn, test, fee, parentInquiry(st)];
}

/* ---------- 원장님: 기본 설정 ---------- */
function viewSetup() {
  var s = S.settings, f = s.fees || {}, def = s.start || '18:00';
  var start = h('input', { type: 'time', value: def }), grace = h('input', { type: 'number', inputmode: 'numeric', min: '0', max: '60', value: s.grace == null ? 0 : s.grace }),
    f4 = h('input', { type: 'text', value: f[4] || '', placeholder: '예: 000,000원' }), f8 = h('input', { type: 'text', value: f[8] || '', placeholder: '예: 000,000원' }), f12 = h('input', { type: 'text', value: f[12] || '', placeholder: '예: 000,000원' }),
    acc = h('input', { type: 'text', value: s.account || '', placeholder: '예: 000-00000-00000' }), accName = h('input', { type: 'text', value: s.accountName || '', placeholder: '예: ○○은행 매쓰피아수학학원' }),
    mdow = h('select', null, [h('option', { value: '' }, '정하지 않음')].concat([1, 2, 3, 4, 5, 6, 0].map(function (d) { var o = h('option', { value: d }, '매주 ' + DOW[d] + '요일'); if (s.makeupDow !== '' && s.makeupDow != null && +s.makeupDow === d) o.selected = true; return o; }))),
    mtime = h('input', { type: 'time', value: s.makeupTime || '' }),
    shSolve = h('input', { type: 'checkbox', checked: !!s.showSolve }), shTest = h('input', { type: 'checkbox', checked: !!s.showTest }), shInq = h('input', { type: 'checkbox', checked: !!s.showInquiry });
  function saveSettings(patch, msg) { var d = Object.assign({}, S.settings, patch); S.settings = d; API.saveSettings(d).then(function () { toast(msg); }, fail); render(true); }
  var base = h('form', { class: 'card', onsubmit: function (e) { e.preventDefault(); saveSettings({ start: start.value || '18:00', grace: +grace.value || 0, fees: { 4: f4.value.trim(), 8: f8.value.trim(), 12: f12.value.trim() }, account: acc.value.trim(), accountName: accName.value.trim(), makeupDow: mdow.value === '' ? '' : +mdow.value, makeupTime: mtime.value, showSolve: shSolve.checked, showTest: shTest.checked, showInquiry: shInq.checked }, '기본 설정을 저장했습니다.'); } },
    h('h2', null, '기본 설정'), h('div', { class: 'row' }, field('기본 수업 시작 시각', start), field('지각 기준 (분까지는 출석)', grace)),
    h('div', { class: 'lab' }, '월 수업료 (학부모 화면과 수업 스케줄에 표시)'),
    h('div', { class: 'row' }, field('월 4회', f4), field('월 8회 (기본)', f8), field('월 12회', f12)),
    h('div', { class: 'row' }, field('지정 보강 요일', mdow), field('보강 시작 시각', mtime), field('입금 은행 · 예금주', accName), field('입금 계좌번호', acc)),
    h('p', { class: 'small' }, '지정 보강 요일을 정해 두면, 수업 달력에서 날짜를 눌렀을 때 "지정 보강일로" 버튼 한 번으로 보강일이 정해집니다.'),
    h('div', { class: 'lab' }, '학부모 화면에 보여 줄 수업 단계'),
    h('div', { class: 'seg' }, h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: true, disabled: true }), '수업 2시간 (항상 표시)'), h('label', { class: 'chk' }, shSolve, '문제풀이 60분'), h('label', { class: 'chk' }, shTest, '테스트 40분+')),
    h('p', { class: 'small' }, '체크한 단계만 학부모 화면에 참여 여부와 시간이 표시됩니다.'),
    h('div', { class: 'lab' }, '1:1 문의'), h('label', { class: 'chk' }, shInq, '학부모 화면에 1:1 문의 보이기 (지금은 꺼 둔 상태가 기본입니다)'),
    h('div', null, h('button', { type: 'submit', class: 'btn pri' }, '기본 설정 저장')));

  /* 반 설정 */
  var classes = s.classes || [], cur = classes.filter(function (c) { return c.id === UI.classId; })[0] || null;
  var csel = h('select', { onchange: function () { UI.classId = csel.value; render(true); } }, [h('option', { value: '' }, '새 반 만들기')].concat(classes.map(function (c) { var o = h('option', { value: c.id }, c.name); if (cur && c.id === cur.id) o.selected = true; return o; })));
  var ctsel = teacherSelect(cur ? (cur.teacher || '') : '');
  var cname = h('input', { type: 'text', value: cur ? cur.name : '', placeholder: '예: 중2 A반' }), crows = dayRows(cur ? normDays(cur) : []);
  var members = cur ? studentList().filter(function (x) { return x.klass === cur.id; }).map(function (x) { return x.name; }).join(', ') : '';
  var cform = h('form', { class: 'card', onsubmit: function (e) { e.preventDefault(); var nm = cname.value.trim(); if (!nm) { toast('반 이름을 입력해 주세요.'); return; }
      var item = { id: cur ? cur.id : 'c' + Date.now().toString(36), name: nm, dayList: readDayRows(crows, def), teacher: ctsel.value };
      UI.classId = item.id; saveSettings({ classes: cur ? classes.map(function (c) { return c.id === cur.id ? item : c; }) : classes.concat([item]) }, nm + ' 스케줄을 저장했습니다.'); } },
    h('h2', null, '반 설정'), h('p', { class: 'small' }, '반의 1주 수업 요일과 시각을 정하면 매주 반복됩니다. 반에 속한 학생은 이 스케줄을 따릅니다. 학생을 반에 넣는 것은 학생의 "기본 정보"에서 합니다.'),
    h('div', { class: 'row' }, field('반 선택', csel), field('반 이름', cname)),
    teachers().length ? field('담당 선생님', ctsel) : h('p', { class: 'small' }, '담당 선생님을 정하려면 먼저 선생님이 가입 신청을 하고, 신청함에서 역할을 "선생님"으로 승인해 주세요.'),
    cur ? h('p', { class: 'small' }, '소속 학생: ' + (members || '없음')) : null,
    h('div', { class: 'lab' }, '반 수업 요일 · 시작 시각'), h('div', { class: 'col' }, crows.map(function (r) { return r.el; })),
    h('div', { class: 'row' }, h('button', { type: 'submit', class: 'btn pri' }, cur ? '반 저장' : '반 만들기'),
      cur ? h('button', { type: 'button', class: 'btn', onclick: function () { if (UI.delId !== cur.id) { UI.delId = cur.id; toast('한 번 더 누르면 ' + cur.name + ' 을(를) 삭제합니다. 소속 학생은 개인 스케줄로 돌아갑니다.'); return; } UI.delId = ''; UI.classId = ''; saveSettings({ classes: classes.filter(function (c) { return c.id !== cur.id; }) }, '반을 삭제했습니다.'); } }, '반 삭제') : null));

  /* 교재 목록 */
  var btxt = h('textarea', { rows: '6', placeholder: '교재 이름을 한 줄에 하나씩' }); btxt.value = (s.books || []).join('\n');
  var bform = h('form', { class: 'card', onsubmit: function (e) { e.preventDefault(); var books = btxt.value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean); saveSettings({ books: books }, '교재 목록을 저장했습니다. (' + books.length + '권)'); } },
    h('h2', null, '교재 목록 (미리 입력)'), h('p', { class: 'small' }, '여기에 넣어 둔 교재는 수업 스케줄의 교재 칸에서 목록으로 고를 수 있습니다. 목록에 없는 교재는 칸에 직접 입력하면 됩니다.'),
    field('교재 이름 (한 줄에 하나)', btxt), h('div', null, h('button', { type: 'submit', class: 'btn pri' }, '교재 목록 저장')));
  var sec = UI.setSec || '';
  function open(k) { return function () { UI.setSec = k; UI.delId = ''; render(true); window.scrollTo(0, 0); }; }
  if (!sec) return [h('div', { class: 'hub' },
    hubBtn('기본 설정', '시작 시각, 지각 기준, 수업료, 보강 요일, 입금계좌', 0, open('base')),
    hubBtn('반 설정', (classes.length ? classes.map(function (c) { return c.name; }).join(', ') : '반 없음'), 0, open('class')),
    hubBtn('교재 목록', (s.books || []).length + '권', 0, open('books')),
    hubBtn('학부모 화면 보기', '학부모에게 보이는 모습 확인', 0, function () { go('parent', { fromStudent: false }); }),
    hubBtn('출결 패드', '등원 · 하원 번호 입력 화면', 0, function () { go('pad'); })),
    h('p', { class: 'small' }, '아직 없는 기능: 시험지 스캔 자동 채점, 내신 예상 성취도·등급, 휴대폰 알림(알림톡), 시험지 월 백업, PrismAi 연동')];
  return [backBar('설정', open(''), ({ base: '기본 설정', 'class': '반 설정', books: '교재 목록' })[sec]), sec === 'base' ? base : sec === 'class' ? cform : bform];
}

// 미리보기(체험) 화면에서 역할을 바꿀 때 쓰는 연결 고리. 실제 서버에서는 쓰이지 않습니다.
window.APP_reload = function () { UI.screen = 'welcome'; UI.calSel = ''; S.months.clear(); API.me().then(function (m) { ME = m; return loadAll(); }).then(function () { render(true); }, fail); };

boot(); render(true);
})();
