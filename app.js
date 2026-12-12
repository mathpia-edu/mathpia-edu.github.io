// 매쓰피아수학학원 학부모 앱 — 화면과 동작
(function () {
'use strict';
var C = window.APP_CONFIG, API = window.API;
var ME = null, BOOT = { ready: false, err: '' };
var S = { students: new Map(), sessions: new Map(), days: new Map(), tuition: new Map(), plans: new Map(), months: new Set(), members: [], guardians: [], consults: [],
  settings: { start: '18:00', grace: 0, fees: {}, account: '', makeupDay: '' } };
var UI = { screen: 'welcome', date: today(), month: today().slice(0, 7), parentId: '', planId: '', classId: '', planMonth: today().slice(0, 7), editId: '', delId: '', padMode: 'in', padCode: '', padMsg: null, padBusy: false, formErr: '', busy: false, consultSent: false, lastLoad: 0 };
var root = document.getElementById('app'), toastEl = document.getElementById('toast'), toastT = 0, padT = 0, renderPending = false;
var STAT = ['출석', '지각', '사전결석', '당일결석'];
var DOW = '일월화수목금토';
var ADMIN_TABS = [['today', '오늘 수업'], ['students', '학생 관리'], ['plan', '수업 스케줄'], ['members', '가입 승인'], ['consults', '상담 신청'], ['parent', '학부모 화면'], ['pad', '등원·퇴원 패드'], ['setup', '기본 설정']];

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
  var jobs = [API.students(), API.tuition(), API.settings(), API.plans()];
  if (isAdmin()) jobs.push(API.members(), API.guardians(), API.consults());
  return Promise.all(jobs).then(function (r) {
    S.students = new Map(r[0].map(function (s) { return [s.id, s]; }));
    S.tuition = new Map(r[1].map(function (t) { return [t.ym + '_' + t.sid, t]; }));
    for (var k in r[2]) S.settings[k] = r[2][k];
    S.plans = new Map(r[3].map(function (x) { return [x.sid + '_' + x.ym, x.data]; }));
    if (isAdmin()) { S.members = r[4]; S.guardians = r[5]; S.consults = r[6]; }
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
function planFor(sid, ym) {
  var best = null, bym = '';
  S.plans.forEach(function (v, k) { var i = k.lastIndexOf('_'); if (k.slice(0, i) !== sid) return; var m = k.slice(i + 1); if (m <= ym && m > bym) { bym = m; best = v; } });
  var p = best || {}, cl = classOf(S.students.get(sid)), def = S.settings.start || '18:00', dl = normDays(cl || p);
  dl.forEach(function (x) { if (!x.time) x.time = p.start || def; });
  var sd = Math.min(+p.startDay || 1, dim(ym));
  return { dayList: dl, days: dl.map(function (x) { return x.d; }), start: dl.length ? dl[0].time : (p.start || def), cycleStart: ym + '-' + pad2(sd), count: +p.count || 8, courses: p.courses || [], from: bym, cls: cl };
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
  var same = l.every(function (x) { return x.time === l[0].time; });
  return same ? l.map(function (x) { return DOW[x.d]; }).join('·') + ' ' + l[0].time : l.map(function (x) { return DOW[x.d] + ' ' + x.time; }).join(' · '); }
function feeOf(count) { var f = S.settings.fees || {}; return f[count] || ''; }
function lateInfo(st, inAt, date) { date = date || today(); var a = mins(inAt), b = mins(timeOn(planFor(st.id, cycleYmOf(st.id, date)), dowOf(date))); if (a == null || b == null) return 0; var d = a - b; return d > (+S.settings.grace || 0) ? d : 0; }

/* ---------- 계산 ---------- */
function studentList() { var a = Array.from(S.students.values()); a.sort(function (x, y) { return (x.name || '').localeCompare(y.name || '', 'ko'); }); return a; }
function monthSessions(sid, ym) { var a = [], from = planFor(sid, ym).cycleStart, to = cycleEnd(sid, ym); S.sessions.forEach(function (v) { if (v.sid === sid && v.date >= from && v.date < to && v.status) a.push(v); }); a.sort(function (x, y) { return x.date < y.date ? -1 : 1; }); return a; }
function counts(list) { var c = { done: 0, late: 0, pre: 0, makeup: 0 }; list.forEach(function (s) {
  if (s.status === '출석' || s.status === '지각' || s.status === '당일결석') c.done++;
  if (s.status === '지각') c.late++; if (s.status === '사전결석') c.pre++; if (s.makeup && s.status !== '사전결석') c.makeup++; }); return c; }
function codeUsed(code, selfId) { var hit = false; S.students.forEach(function (v, id) { if (id !== selfId && v.code === code) hit = true; }); return hit; }

/* ---------- 화면 뼈대 ---------- */
function route() { var r = (location.hash || '').replace('#', ''); return ADMIN_TABS.some(function (t) { return t[0] === r; }) ? r : 'today'; }
function render(force) {
  var ae = document.activeElement;
  if (!force && ae && root.contains(ae) && /^(INPUT|SELECT|TEXTAREA)$/.test(ae.tagName) && ae.type !== 'checkbox') { renderPending = true; return; }
  renderPending = false;
  var head = [h('div', { class: 'brand' }, h('h1', null, C.APP_NAME),
    ME ? h('div', { class: 'who' }, h('span', null, (ME.name || '') + (isAdmin() ? ' 원장님' : ME.role === 'pad' ? ' (패드)' : ' 님')),
      ME.status === 'approved' && ME.role !== 'pad' ? h('button', { type: 'button', class: 'btn sm ghost', onclick: function () { toast('새로 불러오는 중입니다.'); refresh(); } }, '새로고침') : null,
      h('button', { type: 'button', class: 'btn sm ghost', onclick: signOut }, '로그아웃')) : null)];
  var kids;
  if (!BOOT.ready) kids = [h('div', { class: 'card' }, h('h2', null, '불러오는 중입니다'))];
  else if (BOOT.err) kids = [h('div', { class: 'note', role: 'alert' }, BOOT.err), h('div', null, h('button', { type: 'button', class: 'btn', onclick: function () { location.reload(); } }, '다시 시도'))];
  else if (!ME) kids = viewGuest();
  else if (ME.status !== 'approved') kids = viewPending();
  else if (ME.role === 'pad') kids = viewPad();
  else if (ME.role === 'admin') {
    var r = route();
    head.push(h('nav', { class: 'tabs', 'aria-label': '화면 선택' }, ADMIN_TABS.map(function (t) {
      var badge = t[0] === 'members' ? S.members.filter(function (m) { return m.status === 'pending'; }).length : t[0] === 'consults' ? S.consults.filter(function (c) { return !c.done; }).length : 0;
      return h('a', { href: '#' + t[0], 'aria-current': t[0] === r ? 'page' : null }, t[1], badge ? h('span', { class: 'badge' }, badge) : null); })));
    kids = ({ today: viewToday, students: viewStudents, plan: viewPlan, members: viewMembers, consults: viewConsults, parent: viewParent, pad: viewPad, setup: viewSetup })[r]();
  } else kids = viewParent();
  root.replaceChildren(h('header', { class: 'top' }, h('div', { class: 'top-in' }, head)), h('main', null, kids));
}
function signOut() { API.signOut().then(function () { ME = null; UI.screen = 'welcome'; S.students.clear(); S.sessions.clear(); S.days.clear(); S.tuition.clear(); S.plans.clear(); S.months.clear(); S.members = []; S.guardians = []; S.consults = []; render(true); }, fail); }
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
  var name = h('input', { type: 'text', autocomplete: 'name' }), phone = h('input', { type: 'tel', inputmode: 'numeric', autocomplete: 'username', placeholder: '01012345678' }),
    pw = h('input', { type: 'password', autocomplete: 'new-password', placeholder: '6자 이상' }), child = h('input', { type: 'text', placeholder: '예: 홍길동 중2' }), agree = h('input', { type: 'checkbox' });
  return [h('div', { class: 'narrow' }, backBtn(), h('form', { class: 'card', onsubmit: function (e) { e.preventDefault(); if (UI.busy) return;
      var ph = API.digits(phone.value), er = '';
      if (!name.value.trim()) er = '이름을 입력해 주세요.'; else if (ph.length < 10) er = '휴대폰 번호를 확인해 주세요.'; else if (pw.value.length < 6) er = '비밀번호는 6자 이상이어야 합니다.'; else if (!agree.checked) er = '개인정보 수집·이용에 동의해 주세요.';
      if (er) { UI.formErr = er; render(true); return; }
      UI.busy = true;
      API.signUp({ name: name.value.trim(), phone: ph, password: pw.value, child_note: child.value.trim() }).then(afterAuth, function (x) { UI.busy = false; UI.formErr = x.message; render(true); }); } },
    h('h2', null, '학부모 가입 신청'), UI.formErr ? h('div', { class: 'note', role: 'alert' }, UI.formErr) : null,
    field('학부모 이름', name), field('휴대폰 번호 (로그인할 때 씁니다)', phone), field('비밀번호', pw), field('자녀 이름과 학년', child),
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

/* ---------- 원장님: 오늘 수업 ---------- */
function emptyStudents() { return h('div', { class: 'card' }, h('h2', null, '등록된 학생이 없습니다'), h('p', null, '먼저 학생을 등록해 주세요. 출결번호는 학생 휴대폰 끝 4자리가 기본입니다.'), h('div', null, h('a', { class: 'btn pri', href: '#students' }, '학생 등록하러 가기'))); }
function viewToday() {
  var list = studentList(); if (!list.length) return [emptyStudents()];
  var date = UI.date, day = S.days.get(date) || {}, dow = dowOf(date);
  function planOn(x) { return planFor(x.id, cycleYmOf(x.id, date)); }
  list.sort(function (x, y) { return (onDay(planOn(x), date) ? 0 : 1) - (onDay(planOn(y), date) ? 0 : 1); });
  function dayInput(key, label, ph) { var inp = h('input', { type: 'text', value: day[key] || '', placeholder: ph, onchange: function () { var n = Object.assign({ date: date }, S.days.get(date) || {}); n[key] = inp.value.trim(); S.days.set(date, n); chain('d' + date, function () { return API.saveDay(date, n); }); } }); return field(label, inp); }
  var dateInp = h('input', { type: 'date', value: date, onchange: function () { if (!dateInp.value) return; UI.date = dateInp.value; loadMonth(UI.date.slice(0, 7)).then(function () { render(true); }, fail); } });
  var head = h('div', { class: 'card' }, h('h2', null, '오늘 수업 입력 · ' + dayLabel(date)),
    h('div', { class: 'row' }, field('날짜', dateInp), dayInput('unit', '오늘 진도 (반 전체)', '예: 사각형의 성질'), dayInput('testName', '테스트 이름', '예: 주간 테스트'), dayInput('hw', '숙제', '예: 교재 84–87쪽')),
    h('p', { class: 'small' }, '수업 2시간 → 문제풀이 60분 → 테스트 40분+. 패드에서 코드를 누르면 입실·퇴실 시각과 지각 여부가 자동으로 채워집니다. 보강은 수업만 해당합니다.'));
  var rows = list.map(function (st) {
    var s = getSess(date, st.id) || {}, pl = planOn(st), sched = onDay(pl, date);
    function setStatus(v) { var p = { status: v };
      if (v === '출석' || v === '지각') { if (s.lesson == null) p.lesson = true; if (s.solve == null) p.solve = true; if (s.test == null) p.test = true; p.lateMin = v === '지각' ? (lateInfo(st, s.inAt, date) || s.lateMin || 0) : 0; }
      else { p.lesson = false; p.solve = false; p.test = false; p.lateMin = 0; }
      patchSess(date, st.id, p); render(true); }
    function timeInp(key, label) { var inp = h('input', { type: 'time', value: s[key] || '', 'aria-label': st.name + ' ' + label, onchange: function () { var p = {}; p[key] = inp.value;
        if (key === 'inAt' && inp.value) { var lm = lateInfo(st, inp.value, date); if (!s.status || s.status === '출석' || s.status === '지각') { p.status = lm ? '지각' : '출석'; p.lateMin = lm; if (s.lesson == null) p.lesson = true; if (s.solve == null) p.solve = true; if (s.test == null) p.test = true; } }
        patchSess(date, st.id, p); render(true); } }); return inp; }
    function chk(key, label) { return h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: !!s[key], onchange: function (e) { var p = {}; p[key] = e.target.checked; patchSess(date, st.id, p); render(true); } }), label); }
    function txt(key, label, type) { var inp = h('input', { type: type || 'text', value: s[key] == null ? '' : s[key], 'aria-label': st.name + ' ' + label, inputmode: type === 'number' ? 'numeric' : null, onchange: function () { var p = {}; p[key] = type === 'number' ? (inp.value === '' ? null : +inp.value) : inp.value.trim(); patchSess(date, st.id, p); } }); return inp; }
    return h('tr', null,
      h('th', { scope: 'row' }, h('div', null, st.name), h('div', { class: 'small' }, (st.school ? st.school + ' · ' : '') + (pl.cls ? pl.cls.name + ' · ' : '') + (sched ? timeOn(pl, dow) + ' 수업' : '수업 요일 아님')), s.inAt ? h('div', { class: 'small' }, '입실 ' + s.inAt + (s.outAt ? ' · 퇴실 ' + s.outAt : '')) : null, s.status === '지각' && s.lateMin ? h('div', { class: 'late' }, s.lateMin + '분 지각') : null),
      h('td', null, h('div', { class: 'seg' }, STAT.map(function (v) { return h('button', { type: 'button', class: 'btn sm', 'aria-pressed': s.status === v ? 'true' : 'false', onclick: function () { setStatus(v); } }, v); })), h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: !!s.makeup, onchange: function (e) { patchSess(date, st.id, { makeup: e.target.checked }); render(true); } }), '보강 수업으로 진행')),
      h('td', null, h('div', { class: 'col' }, timeInp('inAt', '입실 시각'), timeInp('outAt', '퇴실 시각'))),
      h('td', null, chk('lesson', '수업'), chk('solve', '문제풀이'), chk('test', '테스트')),
      h('td', null, txt('score', '테스트 점수', 'number')),
      h('td', null, txt('reason', '미참석 사유')),
      h('td', null, txt('memo', '알림장 메모')));
  });
  var widths = [14, 22, 12, 11, 8, 14, 19];
  var table = h('div', { class: 'card' }, h('div', { class: 'scroll' }, h('table', null,
    h('thead', null, h('tr', null, ['학생', '출석', '입실 · 퇴실', '참여 확인', '점수', '미참석 사유', '알림장 메모 (학부모에게 표시)'].map(function (t, i) { return h('th', { scope: 'col', style: 'width:' + widths[i] + '%' }, t); }))),
    h('tbody', null, rows))));
  return [head, table];
}

/* ---------- 원장님: 학생 관리 ---------- */
function viewStudents() {
  var list = studentList(), ed = UI.editId ? S.students.get(UI.editId) : null, v = ed || {};
  var name = h('input', { type: 'text', value: v.name || '' }), school = h('input', { type: 'text', value: v.school || '', placeholder: '예: ○○중학교' }),
    sp = h('input', { type: 'tel', inputmode: 'numeric', value: v.sPhone ? fmtPhone(v.sPhone) : '', placeholder: '01012345678' }),
    gp = h('input', { type: 'tel', inputmode: 'numeric', value: v.gPhone ? fmtPhone(v.gPhone) : '', placeholder: '01012345678' }),
    rel = h('select', null, [['모', '어머니'], ['부', '아버지']].map(function (r) { var o = h('option', { value: r[0] }, r[1]); if ((v.gRel || '모') === r[0]) o.selected = true; return o; })),
    code = h('input', { type: 'text', inputmode: 'numeric', maxlength: '4', value: v.code || '', placeholder: '비우면 학생 번호 끝 4자리' }),
    klass = h('select', null, [h('option', { value: '' }, '반 없음 (개인 스케줄)')].concat((S.settings.classes || []).map(function (c) { var o = h('option', { value: c.id }, c.name); if (v.klass === c.id) o.selected = true; return o; })));
  function submit(e) { e.preventDefault(); if (UI.busy) return;
    var nm = name.value.trim(), spd = API.digits(sp.value), gpd = API.digits(gp.value), c = code.value.trim() || (spd.length >= 4 ? spd.slice(-4) : ''), er = '';
    if (!nm) er = '이름을 입력해 주세요.';
    else if (!/^\d{4}$/.test(c)) er = '출결번호 4자리를 입력해 주세요. 학생 휴대폰 번호를 넣으면 끝 4자리가 기본으로 들어갑니다.';
    else if (codeUsed(c, UI.editId)) er = '출결번호 ' + c + ' 은(는) 다른 학생이 쓰고 있습니다. 출결번호 칸에 다른 4자리를 직접 지정해 주세요.';
    if (er) { UI.formErr = er; render(true); return; }
    var data = { name: nm, school: school.value.trim(), sPhone: spd, gPhone: gpd, gRel: rel.value, klass: klass.value, code: c, codeSrc: spd.slice(-4) === c ? '학생 휴대폰' : '직접 지정' };
    UI.busy = true;
    API.saveStudent(UI.editId || null, data).then(function (id) { data.id = id; S.students.set(id, data); UI.busy = false; UI.editId = ''; UI.formErr = ''; toast(nm + ' 학생 저장 완료 · 출결번호 ' + c); render(true); },
      function (x) { UI.busy = false; UI.formErr = x.message; render(true); }); }
  var form = h('form', { class: 'card', onsubmit: submit }, h('h2', null, ed ? (v.name + ' 학생 수정') : '학생 등록'),
    UI.formErr ? h('div', { class: 'note', role: 'alert' }, UI.formErr) : null,
    h('div', { class: 'row' }, field('이름', name), field('학교', school), field('학생 휴대폰 번호', sp)),
    h('div', { class: 'row' }, field('대표 휴대폰 번호', gp), field('대표 번호 주인', rel), field('출결번호 4자리', code), field('반', klass)),
    h('p', { class: 'small' }, '출결번호는 학생 휴대폰 끝 4자리가 기본입니다. 다른 학생과 겹치면 직접 지정해 주세요. 반을 고르면 반의 수업 요일·시각을 따릅니다. 반과 과정·교재·수업료는 "수업 스케줄" 탭에서 정합니다.'),
    h('div', { class: 'row' }, h('button', { type: 'submit', class: 'btn pri' }, ed ? '수정 내용 저장' : '학생 등록'), ed ? h('button', { type: 'button', class: 'btn', onclick: function () { UI.editId = ''; UI.formErr = ''; render(true); } }, '취소') : null));
  var rows = list.map(function (st) { var ym = cycleYmOf(st.id, today()), paid = S.tuition.get(ym + '_' + st.id), c = counts(monthSessions(st.id, ym)), pl = planFor(st.id, ym), confirm = UI.delId === st.id;
    var parents = S.guardians.filter(function (g) { return g.student_id === st.id; }).map(function (g) { var m = S.members.filter(function (x) { return x.id === g.member_id; })[0]; return m ? m.name : ''; }).filter(Boolean).join(', ');
    return h('tr', null, h('th', { scope: 'row' }, st.name, h('div', { class: 'small' }, [st.school, pl.cls ? pl.cls.name : ''].filter(Boolean).join(' · '))),
      h('td', null, h('span', { class: 'chip' }, st.code || '없음')),
      h('td', null, h('div', null, st.sPhone ? '학생 ' + fmtPhone(st.sPhone) : ''), h('div', null, st.gPhone ? (st.gRel === '부' ? '아버지 ' : '어머니 ') + fmtPhone(st.gPhone) : '')),
      h('td', null, parents || h('span', { class: 'small' }, '연결된 계정 없음')),
      h('td', null, h('div', null, daysLabel(pl)), h('div', { class: 'small' }, dayLabel(pl.cycleStart) + ' 시작 · ' + c.done + ' / ' + pl.count + '회')),
      h('td', null, h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: !!(paid && paid.paid), onchange: function (e) { var d = { sid: st.id, ym: ym, paid: e.target.checked, at: e.target.checked ? today() : '' }; S.tuition.set(ym + '_' + st.id, d); chain('t' + ym + st.id, function () { return API.saveTuition(d); }); render(true); } }), paid && paid.paid ? ('납부 확인 ' + dayLabel(paid.at)) : '미납')),
      h('td', null, confirm ? h('div', { class: 'seg' }, h('span', { class: 'small' }, '출석·점수·스케줄 기록도 함께 지워집니다. 삭제할까요?'), h('button', { type: 'button', class: 'btn sm', onclick: function () { UI.delId = ''; API.deleteStudent(st.id).then(function () { S.students.delete(st.id); render(true); }, fail); } }, '삭제'), h('button', { type: 'button', class: 'btn sm', onclick: function () { UI.delId = ''; render(true); } }, '취소'))
        : h('div', { class: 'seg' }, h('button', { type: 'button', class: 'btn sm', onclick: function () { UI.editId = st.id; UI.formErr = ''; render(true); window.scrollTo(0, 0); } }, '수정'), h('button', { type: 'button', class: 'btn sm', onclick: function () { UI.planId = st.id; location.hash = '#plan'; } }, '스케줄'), h('button', { type: 'button', class: 'btn sm', onclick: function () { UI.delId = st.id; render(true); } }, '삭제'))));
  });
  var table = list.length ? h('div', { class: 'card' }, h('h2', null, '학생 ' + list.length + '명'), h('div', { class: 'scroll' }, h('table', { style: 'min-width:860px' },
    h('thead', null, h('tr', null, ['학생', '출결번호', '연락처', '학부모 계정', '이번 회차 수업', '이번 회차 수업료', '관리'].map(function (t) { return h('th', { scope: 'col' }, t); }))), h('tbody', null, rows)))) : null;
  return [form, table];
}

/* ---------- 원장님: 수업 스케줄 (월 단위) ---------- */
function dayRows(dayList, withFrom) {
  return [1, 2, 3, 4, 5, 6, 0].map(function (d) {
    var cur = dayList.filter(function (x) { return x.d === d; })[0];
    var box = h('input', { type: 'checkbox', checked: !!cur }), time = h('input', { type: 'time', value: cur ? cur.time : '', 'aria-label': DOW[d] + '요일 수업 시작 시각' }),
      from = withFrom ? h('input', { type: 'date', value: cur ? cur.from : '', 'aria-label': DOW[d] + '요일 수업 시작일' }) : null;
    return { d: d, box: box, time: time, from: from, el: h('div', { class: 'dayrow' }, h('label', { class: 'chk' }, box, DOW[d] + '요일'), time, from) };
  });
}
function readDayRows(rows, defTime) {
  return rows.filter(function (r) { return r.box.checked; }).map(function (r) { return { d: r.d, time: r.time.value || defTime, from: r.from ? r.from.value : '' }; });
}
function viewPlan() {
  var list = studentList(); if (!list.length) return [emptyStudents()];
  if (!S.students.has(UI.planId)) UI.planId = list[0].id;
  var st = S.students.get(UI.planId), ym = UI.planMonth, p = planFor(st.id, ym), own = p.from === ym, def = S.settings.start || '18:00';
  var sel = h('select', { onchange: function () { UI.planId = sel.value; render(true); } }, list.map(function (x) { var o = h('option', { value: x.id }, x.name + (x.school ? ' (' + x.school + ')' : '')); if (x.id === st.id) o.selected = true; return o; }));
  var mon = h('input', { type: 'month', value: ym, onchange: function () { if (mon.value) { UI.planMonth = mon.value; render(true); } } });
  var cyc = h('input', { type: 'date', value: p.cycleStart, min: ym + '-01', max: ym + '-' + pad2(dim(ym)) });
  var rows = p.cls ? null : dayRows(p.dayList, true);
  var count = h('select', null, [4, 8, 12].map(function (n) { var f = feeOf(n), o = h('option', { value: n }, '월 ' + n + '회' + (n === 8 ? ' (기본)' : '') + (f ? ' · ' + f : '')); if (p.count === n) o.selected = true; return o; }));
  var cs = p.courses.concat([{}, {}, {}]).slice(0, 3);
  var cIn = cs.map(function (c) { var b = (c.books || []).concat(['', '', '']); return { name: h('input', { type: 'text', list: 'dl-courses', value: c.name || '', placeholder: '선택 또는 직접 입력' }), b1: h('input', { type: 'text', list: 'dl-books', value: b[0] || '' }), b2: h('input', { type: 'text', list: 'dl-books', value: b[1] || '' }), b3: h('input', { type: 'text', list: 'dl-books', value: b[2] || '' }), pct: h('input', { type: 'number', inputmode: 'numeric', min: '0', max: '100', value: c.pct == null ? '' : c.pct }) }; });
  function submit(e) { e.preventDefault();
    var data = { dayList: rows ? readDayRows(rows, def) : p.dayList, startDay: cyc.value && cyc.value.slice(0, 7) === ym ? +cyc.value.slice(8) : 1, count: +count.value || 8,
      courses: cIn.map(function (c) { return { name: c.name.value.trim(), books: [c.b1.value.trim(), c.b2.value.trim(), c.b3.value.trim()].filter(Boolean), pct: c.pct.value === '' ? null : Math.max(0, Math.min(100, +c.pct.value)) }; }).filter(function (c) { return c.name; }) };
    S.plans.set(st.id + '_' + ym, data);
    API.savePlan(st.id, ym, data).then(function () { toast(st.name + ' 학생 ' + (+ym.slice(5)) + '월 스케줄을 저장했습니다.'); }, fail); render(true); }
  var form = h('form', { class: 'card', onsubmit: submit }, h('h2', null, st.name + ' 학생 · ' + (+ym.slice(0, 4)) + '년 ' + (+ym.slice(5)) + '월 수업 스케줄'),
    h('datalist', { id: 'dl-courses' }, (C.COURSES || []).map(function (x) { return h('option', { value: x }); })),
    h('datalist', { id: 'dl-books' }, (S.settings.books || []).map(function (x) { return h('option', { value: x }); })),
    h('div', { class: 'row' }, field('학생', sel), field('적용 월', mon)),
    h('div', { class: 'note' }, own ? '이 달 스케줄이 저장되어 있습니다.' : p.from ? ((+p.from.slice(5)) + '월 스케줄을 그대로 이어서 쓰는 중입니다. 저장하면 이 달부터 새 스케줄이 적용됩니다.') : '아직 저장된 스케줄이 없습니다.'),
    h('div', { class: 'row' }, field('수업료 회차 시작일', cyc), field('월 수업 횟수 · 수업료', count)),
    h('p', { class: 'small' }, '회차 시작일부터 다음 달 같은 날 전까지가 한 회차 기간입니다. 이 기간 안에 정한 횟수(보강 포함)를 진행합니다.'),
    h('div', { class: 'lab' }, '수업 요일 · 시작 시각 · 시작일'),
    p.cls ? h('div', { class: 'note' }, p.cls.name + ' 소속 학생입니다. 반 스케줄(' + daysLabel(p) + ')을 따릅니다. 요일과 시간은 아래 "반 설정"에서 바꿉니다.')
      : [h('div', { class: 'col' }, rows.map(function (r) { return r.el; })), h('p', { class: 'small' }, '요일을 체크하고 시작 시각을 넣습니다. 시각을 비우면 기본 시각(' + def + ')을 씁니다. 시작일은 그 요일 수업이 달 중간부터 시작될 때만 넣습니다.')],
    h('div', { class: 'lab' }, '수업 과정과 교재 (최대 3과정)'),
    cIn.map(function (c, i) { return h('div', { class: 'row' }, field('과정 ' + (i + 1), c.name), field('교재 1', c.b1), field('교재 2', c.b2), field('교재 3', c.b3), field('진도율 %', c.pct)); }),
    h('p', { class: 'small' }, '과정과 교재는 목록에서 고르거나 직접 입력할 수 있습니다. 교재 목록은 아래 "교재 목록"에서 미리 넣어 둡니다. 따로 저장하지 않은 달은 직전 달 스케줄을 그대로 씁니다.'),
    h('div', null, h('button', { type: 'submit', class: 'btn pri' }, (+ym.slice(5)) + '월 스케줄 저장')));
  var trs = list.map(function (x) { var q = planFor(x.id, ym);
    return h('tr', null, h('th', { scope: 'row' }, x.name, h('div', { class: 'small' }, (q.cls ? q.cls.name : '') || x.school || '')), h('td', null, daysLabel(q)), h('td', null, dayLabel(q.cycleStart) + ' 시작'), h('td', null, '월 ' + q.count + '회' + (feeOf(q.count) ? ' · ' + feeOf(q.count) : '')),
      h('td', null, q.courses.length ? q.courses.map(function (c) { return h('div', null, c.name + ((c.books || []).length ? ' — ' + c.books.join(', ') : '')); }) : h('span', { class: 'small' }, '미정')),
      h('td', null, h('button', { type: 'button', class: 'btn sm', onclick: function () { UI.planId = x.id; render(true); window.scrollTo(0, 0); } }, '수정'))); });
  var table = h('div', { class: 'card' }, h('h2', null, (+ym.slice(5)) + '월 전체 스케줄'), h('div', { class: 'scroll' }, h('table', { style: 'min-width:820px' },
    h('thead', null, h('tr', null, ['학생', '요일 · 시각', '회차', '횟수 · 수업료', '과정 — 교재', '관리'].map(function (t) { return h('th', { scope: 'col' }, t); }))), h('tbody', null, trs))));

  /* 반 설정 */
  var classes = S.settings.classes || [], cur = classes.filter(function (c) { return c.id === UI.classId; })[0] || null;
  var csel = h('select', { onchange: function () { UI.classId = csel.value; render(true); } }, [h('option', { value: '' }, '새 반 만들기')].concat(classes.map(function (c) { var o = h('option', { value: c.id }, c.name); if (cur && c.id === cur.id) o.selected = true; return o; })));
  var cname = h('input', { type: 'text', value: cur ? cur.name : '', placeholder: '예: 중2 A반' }), crows = dayRows(cur ? normDays(cur) : [], false);
  function saveClasses(next, msg) { var d = Object.assign({}, S.settings, { classes: next }); S.settings = d; API.saveSettings(d).then(function () { toast(msg); }, fail); render(true); }
  var cform = h('form', { class: 'card', onsubmit: function (e) { e.preventDefault(); var nm = cname.value.trim(); if (!nm) { toast('반 이름을 입력해 주세요.'); return; }
      var item = { id: cur ? cur.id : 'c' + Date.now().toString(36), name: nm, dayList: readDayRows(crows, def) };
      UI.classId = item.id; saveClasses(cur ? classes.map(function (c) { return c.id === cur.id ? item : c; }) : classes.concat([item]), nm + ' 스케줄을 저장했습니다.'); } },
    h('h2', null, '반 설정'), h('p', { class: 'small' }, '반에 속한 학생은 반의 수업 요일과 시각을 따릅니다. 학생을 반에 넣는 것은 "학생 관리"에서 합니다.'),
    h('div', { class: 'row' }, field('반 선택', csel), field('반 이름', cname)),
    h('div', { class: 'lab' }, '반 수업 요일 · 시작 시각'), h('div', { class: 'col' }, crows.map(function (r) { return r.el; })),
    h('div', { class: 'row' }, h('button', { type: 'submit', class: 'btn pri' }, cur ? '반 저장' : '반 만들기'),
      cur ? h('button', { type: 'button', class: 'btn', onclick: function () { if (UI.delId !== cur.id) { UI.delId = cur.id; toast('한 번 더 누르면 ' + cur.name + ' 을(를) 삭제합니다. 소속 학생은 개인 스케줄로 돌아갑니다.'); return; } UI.delId = ''; UI.classId = ''; saveClasses(classes.filter(function (c) { return c.id !== cur.id; }), '반을 삭제했습니다.'); } }, '반 삭제') : null));

  /* 교재 목록 */
  var btxt = h('textarea', { rows: '6', placeholder: '교재 이름을 한 줄에 하나씩' }); btxt.value = (S.settings.books || []).join('\n');
  var bform = h('form', { class: 'card', onsubmit: function (e) { e.preventDefault(); var books = btxt.value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
      var d = Object.assign({}, S.settings, { books: books }); S.settings = d; API.saveSettings(d).then(function () { toast('교재 목록을 저장했습니다. (' + books.length + '권)'); }, fail); render(true); } },
    h('h2', null, '교재 목록 (미리 입력)'), h('p', { class: 'small' }, '여기에 넣어 둔 교재는 위 교재 칸에서 목록으로 고를 수 있습니다. 목록에 없는 교재는 칸에 직접 입력하면 됩니다.'),
    field('교재 이름 (한 줄에 하나)', btxt), h('div', null, h('button', { type: 'submit', class: 'btn pri' }, '교재 목록 저장')));
  return [form, table, cform, bform];
}

/* ---------- 원장님: 가입 승인 ---------- */
function viewMembers() {
  var order = { pending: 0, approved: 1, rejected: 2 }, list = S.members.slice().sort(function (a, b) { return order[a.status] - order[b.status]; }), studs = studentList();
  if (!list.length) return [h('div', { class: 'card' }, h('h2', null, '가입 신청이 없습니다'))];
  var cards = list.map(function (m) {
    var mine = m.id === ME.id, linked = S.guardians.filter(function (g) { return g.member_id === m.id; }).map(function (g) { return g.student_id; });
    var role = h('select', { 'aria-label': m.name + ' 역할' }, [['parent', '학부모'], ['pad', '패드 기기'], ['admin', '원장님(관리자)']].map(function (r) { var o = h('option', { value: r[0] }, r[1]); if (m.role === r[0]) o.selected = true; return o; }));
    var boxes = studs.map(function (st) { var b = h('input', { type: 'checkbox', checked: linked.indexOf(st.id) >= 0 }); return { id: st.id, box: b, el: h('label', { class: 'chk' }, b, st.name + (st.school ? ' (' + st.school + ')' : '')) }; });
    function approve() { var ids = boxes.filter(function (b) { return b.box.checked; }).map(function (b) { return b.id; });
      if (role.value === 'parent' && !ids.length) { toast('연결할 자녀를 한 명 이상 선택해 주세요.'); return; }
      API.approve(m.id, role.value, ids).then(function () { toast(m.name + ' 님을 승인했습니다.'); return refresh(); }, fail); }
    return h('div', { class: 'card' },
      h('div', { class: 'sl' }, h('h2', null, m.name || '(이름 없음)'), h('span', { class: 'chip' + (m.status === 'pending' ? ' warn' : m.status === 'rejected' ? ' off' : '') }, m.status === 'pending' ? '승인 대기' : m.status === 'approved' ? '승인됨' : '거절됨'), mine ? h('span', { class: 'small' }, '내 계정') : null),
      h('p', { class: 'small' }, fmtPhone(m.phone) + ' · 신청 ' + String(m.created_at || '').slice(0, 10) + (m.child_note ? ' · 자녀: ' + m.child_note : '')),
      mine ? null : [h('div', { class: 'row' }, field('역할', role)),
        h('div', { class: 'lab' }, '연결할 자녀 (학부모일 때)'), studs.length ? h('div', { class: 'seg' }, boxes.map(function (b) { return b.el; })) : h('p', { class: 'small' }, '먼저 학생 관리에서 학생을 등록해 주세요.'),
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn pri', onclick: approve }, m.status === 'approved' ? '변경 내용 저장' : '승인'),
          m.status !== 'rejected' ? h('button', { type: 'button', class: 'btn', onclick: function () { API.reject(m.id).then(function () { toast(m.name + ' 님을 거절 처리했습니다.'); return refresh(); }, fail); } }, m.status === 'approved' ? '승인 취소' : '거절') : null)]);
  });
  return [h('p', { class: 'small' }, '승인된 학부모는 연결된 자녀의 기록만 볼 수 있습니다. 패드 기기는 코드 입력 화면만 쓸 수 있습니다.')].concat(cards);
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
  UI.padMsg = null;
  if (UI.padCode.length === 4) { var code = UI.padCode, mode = UI.padMode; UI.padBusy = true; render(true);
    API.padCheck(code, mode).then(function (r) {
      if (!r || !r.ok) UI.padMsg = { err: true, t: '등록되지 않은 코드입니다', s: '번호를 다시 확인해 주세요.' };
      else if (r.mode === 'out') UI.padMsg = { t: r.name + ' 학생 · 퇴원 ' + r.time, s: '퇴실 시각을 기록했습니다.' };
      else if (r.already) UI.padMsg = { t: r.name + ' 학생 · 이미 등원 기록이 있습니다', s: '입실 ' + r.time + ' 으로 기록되어 있습니다.' };
      else UI.padMsg = { t: r.name + ' 학생 · 등원 ' + r.time, s: r.late ? (r.late + '분 지각으로 기록했습니다.') : '출석으로 기록했습니다.' };
      if (isAdmin()) loadMonth(today().slice(0, 7), true).catch(function () {});
    }, function (e) { UI.padMsg = { err: true, t: '기록하지 못했습니다', s: (e && e.message) || '' }; })
    .then(function () { UI.padBusy = false; UI.padCode = ''; render(true); clearTimeout(padT); padT = setTimeout(function () { UI.padMsg = null; render(true); }, 5000); });
    return; }
  render(true);
}
function viewPad() {
  function mode(m, label) { return h('button', { type: 'button', class: 'btn', 'aria-pressed': UI.padMode === m ? 'true' : 'false', style: 'flex:1;min-height:52px;font-size:17px', onclick: function () { UI.padMode = m; UI.padCode = ''; UI.padMsg = null; render(true); } }, label); }
  var m = UI.padMsg;
  return [h('div', { class: 'padv' },
    h('div', { class: 'card' }, h('h2', { style: 'font-size:20px' }, '등원 · 퇴원 코드 입력'), h('div', { class: 'modes' }, mode('in', '등원'), mode('out', '퇴원'))),
    h('div', { class: 'dots', 'aria-label': '입력한 자리 수 ' + UI.padCode.length }, [0, 1, 2, 3].map(function (i) { return h('span', { class: i < UI.padCode.length ? 'on' : '' }); })),
    h('div', { class: 'keys' }, ['1', '2', '3', '4', '5', '6', '7', '8', '9', '지움', '0', '처음'].map(function (k) { return h('button', { type: 'button', onclick: function () { padPress(k); } }, k); })),
    h('div', { class: 'msg', role: 'status' }, UI.padBusy ? h('span', { class: 'small' }, '기록하는 중입니다.') : m ? [h('b', { class: m.err ? 'err' : '' }, m.t), h('span', { class: 'small' }, m.s)] : h('span', { class: 'small' }, '출결번호 4자리를 누르면 자동으로 기록됩니다.')))];
}

/* ---------- 학부모 화면 ---------- */
function viewParent() {
  var list = studentList(), admin = isAdmin();
  if (!list.length) return [admin ? emptyStudents() : h('div', { class: 'card' }, h('h2', null, '연결된 자녀가 없습니다'), h('p', null, '학원(' + C.PHONE + ')으로 문의해 주세요.'))];
  if (!S.students.has(UI.parentId)) UI.parentId = list[0].id;
  var st = S.students.get(UI.parentId), ym = UI.month, plan = planFor(st.id, ym), per = plan.count;
  var sel = h('select', { onchange: function () { UI.parentId = sel.value; render(true); } }, list.map(function (x) { var o = h('option', { value: x.id }, x.name + (x.school ? ' (' + x.school + ')' : '')); if (x.id === st.id) o.selected = true; return o; }));
  var mon = h('input', { type: 'month', value: ym, onchange: function () { if (!mon.value) return; UI.month = mon.value; Promise.all([loadMonth(UI.month), loadMonth(ymAdd(UI.month, 1))]).then(function () { render(true); }, fail); } });
  var ss = monthSessions(st.id, ym), c = counts(ss), n = 0, tu = S.tuition.get(ym + '_' + st.id);
  var head = h('div', { class: 'card' }, h('h2', null, st.name + ' 학생' + (st.school ? ' · ' + st.school : '')),
    h('div', { class: 'row' }, (admin || list.length > 1) ? field(admin ? '학생 선택 (원장님 미리보기)' : '자녀 선택', sel) : null, field('조회 월', mon)),
    h('p', { class: 'small' }, (plan.cls ? plan.cls.name + ' · ' : '') + daysLabel(plan) + ' 수업 · 수업 2시간 → 문제풀이 60분 → 테스트 40분+ · 출결번호 ' + (st.code || '없음')),
    h('p', { class: 'small' }, '회차 기간 ' + dayLabel(plan.cycleStart) + ' 부터 ' + dayLabel(cycleEnd(st.id, ym)) + ' 전까지'));
  var tiles = h('div', { class: 'tiles' }, h('div', { class: 'tile' }, h('span', { class: 'small' }, '이번 회차 수업'), h('b', null, c.done + ' / ' + per + '회')), h('div', { class: 'tile' }, h('span', { class: 'small' }, '지각'), h('b', null, c.late + '회')), h('div', { class: 'tile' }, h('span', { class: 'small' }, '보강 예정'), h('b', null, Math.max(0, c.pre - c.makeup) + '회')),
    h('div', { class: 'tile' }, h('span', { class: 'small' }, (+ym.slice(5)) + '월 수업료'), h('b', { style: 'font-size:17px' }, tu && tu.paid ? '납부 확인' : '납부 전')));
  var items = ss.map(function (s) { var counted = s.status !== '사전결석'; if (counted) n++; var att = s.status === '출석' || s.status === '지각';
    function stage(k, label) { return att ? h('span', { class: 'chip' + (s[k] ? '' : ' off') }, label + (s[k] ? '' : ' 미참석')) : null; }
    var day = S.days.get(s.date) || {};
    return h('li', null, h('div', { class: 'sl' }, h('b', { class: 'no' }, counted ? n + '회차' : '보강 대상'), h('b', null, dayLabel(s.date)), h('span', { class: 'small' }, s.inAt ? (s.inAt + (s.outAt ? '–' + s.outAt : ' 입실')) : ''), h('span', { class: 'chip' + (s.status === '출석' ? '' : s.status === '지각' ? ' warn' : ' mute') }, s.status + (s.makeup ? ' · 보강' : ''))),
      h('div', { class: 'sl' }, s.status === '지각' && s.lateMin ? h('span', { class: 'late' }, s.lateMin + '분 지각') : null, stage('lesson', '수업'), stage('solve', '문제풀이'), stage('test', '테스트')),
      s.reason ? h('div', { class: 'small' }, '사유 · ' + s.reason) : null, day.unit ? h('div', { class: 'small' }, '진도 · ' + day.unit + (day.hw ? ' · 숙제 ' + day.hw : '')) : null, s.memo ? h('div', null, '알림장 · ' + s.memo) : null); });
  var seen = {}; ss.forEach(function (x) { seen[x.date] = 1; });
  scheduleDates(plan, st.id, ym).forEach(function (d) { if (seen[d] || d < today() || n >= per) return; n++;
    items.push(h('li', null, h('div', { class: 'sl' }, h('b', { class: 'no' }, n + '회차'), h('b', null, dayLabel(d)), h('span', { class: 'small' }, timeOn(plan, dowOf(d)) + ' 수업'), h('span', { class: 'chip mute' }, '예정')))); });
  var sess = h('div', { class: 'card' }, h('h2', null, (+ym.slice(0, 4)) + '년 ' + (+ym.slice(5)) + '월 회차'), items.length ? h('ol', { class: 'sess' }, items) : h('p', { class: 'small' }, '이 회차에 기록된 수업이 없습니다.'),
    h('p', { class: 'small' }, '보강은 수업만 해당(문제풀이·테스트 제외). 시작 전 알림만 인정, 시작 후 결석은 출석 간주.'));
  var cs = plan.courses;
  var learn = h('div', { class: 'card' }, h('h2', null, '수업 과정과 교재'), cs.length ? cs.map(function (x) { var p = x.pct == null ? 0 : x.pct; return h('div', { class: 'col' }, h('div', { class: 'between' }, h('b', null, x.name), h('b', { class: 'acc' }, p + '%')), h('span', { class: 'small' }, '교재 · ' + ((x.books || []).length ? x.books.join(', ') : '미정')), h('div', { class: 'bar' }, h('i', { style: 'width:' + p + '%' }))); }) : h('p', { class: 'small' }, '등록된 수업 과정이 없습니다.'));
  var tests = ss.filter(function (s) { return s.score != null && s.score !== ''; });
  var test = h('div', { class: 'card' }, h('h2', null, '테스트 결과'), tests.length ? h('ol', { class: 'sess' }, tests.map(function (s) { var d = S.days.get(s.date) || {};
    return h('li', null, h('div', { class: 'sl' }, h('b', null, dayLabel(s.date)), h('span', null, d.testName || '테스트'), h('b', { class: 'score' }, s.score + '점'))); })) : h('p', { class: 'small' }, '이 달에 입력된 점수가 없습니다.'));
  var fee = h('div', { class: 'card' }, h('h2', null, '수업료'), h('p', null, '월 ' + per + '회 수업 기준' + (feeOf(per) ? ' · ' + feeOf(per) : '')), S.settings.account ? h('p', null, '입금 계좌 · ' + S.settings.account) : null, S.settings.makeupDay ? h('p', { class: 'small' }, '지정 보강일 · ' + S.settings.makeupDay) : null,
    h('p', { class: 'small' }, tu && tu.paid ? ('납부 확인 ' + dayLabel(tu.at)) : '아직 납부 확인 전입니다.'));
  return [head, tiles, sess, learn, test, fee];
}

/* ---------- 원장님: 기본 설정 ---------- */
function viewSetup() {
  var s = S.settings, f = s.fees || {};
  var start = h('input', { type: 'time', value: s.start || '18:00' }), grace = h('input', { type: 'number', inputmode: 'numeric', min: '0', max: '60', value: s.grace == null ? 0 : s.grace }),
    f4 = h('input', { type: 'text', value: f[4] || '', placeholder: '예: 000,000원' }), f8 = h('input', { type: 'text', value: f[8] || '', placeholder: '예: 000,000원' }), f12 = h('input', { type: 'text', value: f[12] || '', placeholder: '예: 000,000원' }),
    acc = h('input', { type: 'text', value: s.account || '', placeholder: '은행 · 계좌번호 · 예금주' }), mk = h('input', { type: 'text', value: s.makeupDay || '', placeholder: '예: 매주 토요일 14:00' });
  return [h('form', { class: 'card', onsubmit: function (e) { e.preventDefault(); var d = Object.assign({}, S.settings, { start: start.value || '18:00', grace: +grace.value || 0, fees: { 4: f4.value.trim(), 8: f8.value.trim(), 12: f12.value.trim() }, account: acc.value.trim(), makeupDay: mk.value.trim() }); S.settings = d; API.saveSettings(d).then(function () { toast('기본 설정을 저장했습니다.'); }, fail); render(true); } },
    h('h2', null, '기본 설정'), h('div', { class: 'row' }, field('기본 수업 시작 시각', start), field('지각 기준 (분까지는 출석)', grace)),
    h('div', { class: 'lab' }, '월 수업료 (학부모 화면과 수업 스케줄에 표시)'),
    h('div', { class: 'row' }, field('월 4회', f4), field('월 8회 (기본)', f8), field('월 12회', f12)),
    h('div', { class: 'row' }, field('입금 계좌 안내', acc), field('지정 보강일', mk)),
    h('div', null, h('button', { type: 'submit', class: 'btn pri' }, '설정 저장'))),
   h('div', { class: 'card' }, h('h2', null, '이 버전에 아직 없는 것'), h('p', null, '시험지 스캔 자동 채점, 내신 예상 성취도·등급, 학부모 알림(알림톡·푸시), 시험지 월 백업, PrismAi 연동은 다음 단계입니다.'))];
}

boot(); render(true);
})();
