/* 새로고침했을 때 전에 내려 둔 위치로 돌아가 상단이 잘려 보이지 않도록, 항상 맨 위에서 시작합니다. */
try { history.scrollRestoration = 'manual'; window.scrollTo(0, 0); } catch (e) {}
// 매쓰피아수학학원 학부모 앱 — 화면과 동작
(function () {
'use strict';
var C = window.APP_CONFIG, API = window.API;
var ME = null, BOOT = { ready: false, err: '' };
var S = { students: new Map(), sessions: new Map(), days: new Map(), tuition: new Map(), plans: new Map(), months: new Set(), members: [], guardians: [], consults: [], notices: [], inquiries: [], priv: new Map(), comments: [], reports: new Map(), papers: [],
  settings: { start: '18:00', grace: 0, fees: {}, account: '', makeupDay: '' } };
var UI = { screen: 'welcome', date: today(), month: today().slice(0, 7), parentId: '', planId: '', classId: '', calSel: '', planMonth: today().slice(0, 7), editId: '', delId: '', padMode: 'in', padCode: '', padMsg: null, padBusy: false, formErr: '', busy: false, consultSent: false, lastLoad: 0 };
var root = document.getElementById('app'), toastEl = document.getElementById('toast'), toastT = 0, padT = 0, renderPending = false;
var STAT = ['출석', '지각', '사전결석', '당일결석'];
var DOW = '일월화수목금토';
var ADMIN_TABS = [['home', '홈'], ['today', '오늘 수업'], ['talk', '의견 교류'], ['students', '학생'], ['fees', '수업료'], ['notices', '공지'], ['inbox', '신청함'], ['setup', '설정']];
var ADMIN_ROUTES = ['home', 'today', 'talk', 'students', 'student', 'fees', 'notices', 'inbox', 'setup', 'parent', 'pad'];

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
var TEACHER_ROUTES = ['home', 'today', 'talk', 'students', 'student', 'notices'];
/* 담당으로 지정할 수 있는 사람: 선생님 계정과, 직접 수업하는 원장님 */
function teachers() { return S.members.filter(function (m) { return (m.role === 'teacher' || m.role === 'admin') && m.status === 'approved'; }); }
function teacherOf(st) { var c = classOf(st); return (c && c.teacher) || st.teacher || ''; }
function teacherName(id) { var m = S.members.filter(function (x) { return x.id === id; })[0]; return m ? m.name + (m.role === 'admin' ? ' 원장님' : ' 선생님') : ''; }
function teacherSelect(val) { return h('select', null, [h('option', { value: '' }, '담당 선생님 없음')].concat(teachers().map(function (m) { var o = h('option', { value: m.id }, m.name + (m.role === 'admin' ? ' (원장님)' : '')); if (val === m.id) o.selected = true; return o; }))); }

/* ---------- 불러오기 ---------- */
function loadMonth(ym, force) {
  if (S.months.has(ym) && !force) return Promise.resolve();
  return API.monthData(ym).then(function (d) {
    S.sessions.forEach(function (v, k) { if (v.date.slice(0, 7) === ym) (cyClear(), S.sessions).delete(k); });
    S.days.forEach(function (v, k) { if (k.slice(0, 7) === ym) S.days.delete(k); });
    d.sessions.forEach(function (s) { (cyClear(), S.sessions).set(s.date + '_' + s.sid, s); });
    d.days.forEach(function (x) { S.days.set(x.date, x); });
    S.months.add(ym);
    /* 원장님·선생님만 보는 메모는 따로 불러옵니다. 서버에 표가 아직 없으면 조용히 넘어갑니다. */
    if (isStaff()) return API.commentsMonth(ym).then(function (l) { S.comments = S.comments.filter(function (c) { return c.date.slice(0, 7) !== ym; }).concat(l); }, function () {});
  });
}
function loadAll() {
  if (!ME || ME.status !== 'approved' || ME.role === 'pad') return Promise.resolve();
  /* 공지·문의 표가 아직 서버에 없어도(업데이트 SQL 실행 전) 나머지 화면은 열리도록, 실패하면 빈 목록으로 둡니다. */
  var jobs = [API.students(ME.role), API.tuition(), API.settings(), API.plans(), API.notices().catch(function () { return []; }), API.inquiries().catch(function () { return []; }), API.reports().catch(function () { return []; }), API.papers().catch(function () { return []; }), API.consents ? API.consents().catch(function () { return []; }) : []];
  if (isAdmin()) jobs.push(API.members(), API.guardians(), API.consults(), API.pushCounts ? API.pushCounts().catch(function () { return {}; }) : {});
  /* 접속 기록: 설치한 앱으로 열었는지와 마지막 접속 시각을 남깁니다. (원장님 화면의 학부모 목록에 표시) */
  if (API.touch && !UI.touched) { UI.touched = true; API.touch(isInstalled()).catch(function () {}); }
  return Promise.all(jobs).then(function (r) {
    S.students = new Map(r[0].map(function (s) { return [s.id, s]; }));
    S.tuition = new Map(r[1].map(function (t) { return [t.ym + '_' + t.sid, t]; }));
    for (var k in r[2]) S.settings[k] = r[2][k];
    cyClear(); S.plans = new Map(r[3].map(function (x) { return [x.sid + '_' + x.ym, x.data]; }));
    S.notices = r[4] || []; S.inquiries = r[5] || [];
    S.reports = new Map((r[6] || []).map(function (x) { return [x.sid + '_' + x.ym, x.body]; })); S.papers = r[7] || []; S.consents = r[8] || [];
    if (isAdmin()) { S.members = r[9]; S.guardians = r[10]; S.consults = r[11]; S.pushN = r[12] || {}; }
    var ms = Array.from(S.months); [UI.month, ymAdd(UI.month, 1), ymAdd(UI.month, -1), UI.date.slice(0, 7)].forEach(function (m) { if (ms.indexOf(m) < 0) ms.push(m); });
    /* 회차가 달과 상관없이 이어지므로, 첫 스케줄 달부터 지금까지의 수업 기록을 모두 불러옵니다(최대 24달). */
    var nowYm = today().slice(0, 7), lo = nowYm; S.plans.forEach(function (v, k) { var m = k.slice(k.lastIndexOf('_') + 1); if (/^\d{4}-\d\d$/.test(m) && m < lo) lo = m; });
    if (lo < ymAdd(nowYm, -24)) lo = ymAdd(nowYm, -24);
    for (var mm = lo; mm <= ymAdd(nowYm, 1); mm = ymAdd(mm, 1)) if (ms.indexOf(mm) < 0) ms.push(mm);
    return applyPreConsent().then(function () { return Promise.all(ms.map(function (m) { return loadMonth(m, true); })); });
  }).then(function () { UI.lastLoad = Date.now(); draftRestore(); });
}
function refresh() { return loadAll().then(function () { render(); }, fail); }
function boot() {
  window.addEventListener('hashchange', function () { render(true); });
  root.addEventListener('focusout', function () { if (renderPending) setTimeout(function () { if (renderPending) render(true); }, 0); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && ME && Date.now() - UI.lastLoad > 60000) refresh(); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});
  API.init().then(function () { return API.me(); }).then(function (m) { ME = m; return loadAll(); })
    .then(function () { BOOT.ready = true; render(true); setTimeout(installPopup, 600); }, function (e) { BOOT.ready = true; BOOT.err = (e && e.message) || '서버에 연결하지 못했습니다.'; render(true); });
}

/* ---------- 저장 ---------- */
var queue = new Map();
function chain(key, fn) { var prev = queue.get(key) || Promise.resolve(); var next = prev.then(fn).then(function () { return true; }, function (e) { fail(e); return false; }); queue.set(key, next); return next; }
function sessKey(date, sid) { return date + '_' + sid; }
function getSess(date, sid) { return S.sessions.get(sessKey(date, sid)) || null; }
/* 학생의 현재 상황: 등원해 있는 동안만 보입니다. 직접 고르면 그 값을, 아니면 수업 시작 시각부터 지난 시간으로 자동 계산합니다.
   (진도수업 2시간 → 문제풀이 60분 → 테스트 40분 → 이후 자습) */
var STAGES = ['진도수업 중', '문제풀이 중', '테스트 중', '자습 중'];
function nowMin() { var d = new Date(); return d.getHours() * 60 + d.getMinutes(); }
function autoStage(st, se, date) {
  if ((se.kind || '') === '자습') return '자습 중';
  var pl = planFor(st.id, cycleYmOf(st.id, date)), sched = onDay(pl, date) || isMakeupDate(st.id, date);
  if (!se.kind && !sched) return '자습 중';
  var start = sched ? mins(timeOn(pl, dowOf(date), date)) : null, a = mins(se.inAt); if (start == null || (a != null && a > start)) start = a; if (start == null) return '';
  var el = nowMin() - start; return el < 0 ? '수업 대기 중' : el < 120 ? STAGES[0] : el < 180 ? STAGES[1] : el < 220 ? STAGES[2] : STAGES[3];
}
function stageOf(st, date) {
  var se = getSess(date, st.id); if (!se || date !== today() || !se.inAt || se.outAt || se.status === '결석' || se.status === '사전결석') return '';
  var m = se.note && se.note.stage; return STAGES.indexOf(m) >= 0 ? m : autoStage(st, se, date);
}
function stageForParent(st, date) { var v = stageOf(st, date); if ((v === STAGES[1] && !S.settings.showSolve) || (v === STAGES[2] && !S.settings.showTest)) return '수업 중'; return v; }
/* 수업 달력에서 날짜별로 고르는 상태. 출석·지각·결석은 회차에 들어가고, 휴강·보강 예정·병결·기타는 회차에 들어가지 않습니다.
   (휴강 = 그날 수업 없음, 보강 대상 아님 / 보강 예정·병결 = 보강 대상) 구분은 note.mark 에 적습니다. */
var DAY_MARKS = [['출석', '출석', ''], ['지각', '지각', ''], ['결석', '당일결석', ''], ['휴강', '사전결석', '휴강'], ['보강 예정', '사전결석', '보강예정'], ['병결', '사전결석', '병결'], ['기타', '사전결석', '기타']];
function markOf(s) { return (s && s.note && s.note.mark) || ''; }
/* 표시 나누기: '휴강보강' · '병결보강' · '기타보강' 은 (휴강/병결/기타) + 보강 예정을 함께 켠 것입니다. */
function markParts(m) { m = m || ''; if (m === '보강예정') return { base: '', mk: true }; if (/^(휴강|병결|기타)보강$/.test(m)) return { base: m.slice(0, 2), mk: true }; return { base: m, mk: false }; }
function statLabel(s) { if (!s || !s.status) return ''; var m = markOf(s); if (s.status === '사전결석' && m) { var mp = markParts(m); return mp.base && mp.mk ? mp.base + ' · 보강 예정' : mp.mk ? '보강 예정' : m; } return s.status === '당일결석' ? '결석' : s.status; }
/* 수업 기록은 고칠 때마다 서버에 저장하고, 동시에 이 기기에도 임시로 남겨 둡니다.
   서버 저장이 끝나면 임시본을 지우고, 저장이 안 된 채 앱이 닫혔으면 다음에 열 때 되살립니다. */
/* 학생 한 명의 과정 · 교재 고르기 (홈 > 교재 의 목록과 학생 화면의 "교재"에서 같이 씁니다) */
function stuBookRow(st, solo) {
    var bp = bestPlan(st.id, cycleYmOf(st.id, today())), raw = bp.data || {}, cur = (raw.courses || []), openIt = solo || UI.bkSid === st.id;
    var sum = cur.length ? cur.map(function (c) { return c.name + (c.books && c.books.length ? ': ' + c.books.join(', ') : ': 교재 없음'); }).join(' / ') : (bp.ym ? '과정 · 교재가 아직 없습니다' : '스케줄이 아직 없습니다');
    var headRow = h('div', { class: 'between' }, h('span', null, h('b', null, st.name), st.school ? h('span', { class: 'small' }, ' ' + sch(st)) : null),
      solo && bp.ym ? null : bp.ym ? h('button', { type: 'button', class: 'btn sm' + (cur.length ? '' : ' pri'), onclick: function () { UI.bkSid = openIt ? '' : st.id; render(true); } }, openIt ? '닫기' : (cur.length ? '교재 고치기' : '교재 넣기'))
        : h('button', { type: 'button', class: 'btn sm', onclick: function () { go('student', { planId: st.id, stSec: 'plan' }); } }, '스케줄 먼저 만들기'));
    if (!openIt || !bp.ym) return h(solo ? 'div' : 'li', null, headRow, h('p', { class: 'small' }, sum));
    var cs3 = cur.concat([{}, {}, {}]).slice(0, 3), ins = cs3.map(function (c) { var b = (c.books || []).concat(['', '', '']); return { name: h('input', { type: 'text', list: 'dl-courses2', value: c.name || '', placeholder: '과정 (선택 또는 직접 입력)' }), b: [0, 1].map(function (i) { return h('input', { type: 'text', list: 'dl-books2', value: b[i] || '', placeholder: '교재 ' + (i + 1) }); }), pct: c.pct }; });
    function saveIt(e) { e.preventDefault();
      var miss = ins.filter(function (c) { return !c.name.value.trim() && c.b.some(function (x) { return x.value.trim(); }); });
      if (miss.length) { toast('교재를 넣은 줄에는 과정 이름도 적어 주세요.'); return; }
      var courses = ins.map(function (c) { return { name: c.name.value.trim(), books: c.b.map(function (x) { return x.value.trim(); }).filter(Boolean), pct: c.pct == null ? null : c.pct }; }).filter(function (c) { return c.name; });
      var data = Object.assign({}, raw, { courses: courses }), key = st.id + '_' + bp.ym;
      (cyClear(), S.plans).set(key, data); UI.bkSid = '';
      API.savePlan(st.id, bp.ym, data).then(function () { toast(st.name + ' 학생 교재를 저장했습니다.'); }, fail); render(true); }
    return h(solo ? 'div' : 'li', null, solo ? h('p', { class: 'small' }, '지금: ' + sum) : headRow, h('form', { class: 'sbform', onsubmit: saveIt },
      ins.map(function (c, i) { return h('div', { class: 'sbrow' }, h('div', { class: 'lab' }, '과정 ' + (i + 1)), c.name, h('div', { class: 'sbbooks' }, c.b)); }),
      h('p', { class: 'small' }, '교재 칸을 누르면 등록된 교재 목록이 나옵니다. 목차가 있는 교재를 고르면 수업 기록에서 목차가 자동으로 뜹니다.'),
      h('div', { class: 'row' }, h('button', { type: 'submit', class: 'btn pri' }, '저장'), h('button', { type: 'button', class: 'btn', onclick: function () { go('student', { planId: st.id, stSec: 'plan' }); } }, '수업 요일 · 횟수까지 고치기'))));
}
/* 학생 한눈에 보기 (원장님 · 선생님용): 과정별 현재 진도, 지금까지 본 테스트, 최근 수업 기록을 한 화면에 모읍니다. */
function stuOverview(st) {
  var mine = []; S.sessions.forEach(function (v) { if (v.sid === st.id) mine.push(v); }); mine.sort(function (a, b) { return a.date < b.date ? 1 : -1; });
  var pl = planFor(st.id, cycleYmOf(st.id, today())), cs = (pl.courses || []).filter(function (c) { return c && c.name; });
  var od = openDay(), lastProg = mine.filter(function (v) { return v.date >= od && v.note && v.note.progress; })[0];
  function edit(d) { return function () { go('today', { date: d, openSid: st.id, pickSid: st.id, showOff: true }); window.scrollTo(0, 0); }; }
  var courses = h('div', { class: 'ovsec' }, h('h3', null, '과정별 현재 진도'),
    lastProg ? h('p', { class: 'small' }, '최근 진도 (' + dayLabel(lastProg.date) + '): ', h('b', null, lastProg.note.progress)) : null,
    cs.length ? cs.map(function (c, i) { var cp = coursePct(st.id, c), bs = (c.books || []).filter(Boolean);
      return h('div', { class: 'ovcourse' }, h('div', { class: 'between' }, h('span', null, h('span', { class: 'chip' }, '과정 ' + (i + 1)), ' ', h('b', null, c.name)), cp.pct != null ? h('b', { class: 'ovpct' }, cp.pct + '%') : null),
        cp.pct != null ? h('div', { class: 'bar' }, h('i', { style: 'width:' + cp.pct + '%' })) : null,
        bs.length ? h('ul', { class: 'ovbooks' }, bs.map(function (b) { var bp = bookProg(st.id, b), r = bp ? null : njeLast(st.id, njeKey(c.name, b));
          var next = bp && bp.done < bp.total ? (function () { var d = unitsDone(st.id, true)[b] || {}, u = tocOf(b).filter(function (x) { return !d[x.k]; })[0]; return u ? ' · 다음: ' + [u.l2, u.t].filter(Boolean).join(' › ') : ''; })() : '';
          return h('li', null, h('b', null, b), h('span', { class: 'small' }, bp ? ' 완료 ' + bp.done + ' / ' + bp.total + '단원 (' + (bp.total ? Math.round(bp.done * 100 / bp.total) : 0) + '%)' + next : r ? ' ' + njeText(b, r) + ' (' + dayLabel(r.date) + ')' : ' 아직 기록이 없습니다')); })) : h('p', { class: 'small' }, '교재가 아직 없습니다.')); })
      : h('p', { class: 'small' }, '과정이 아직 없습니다. 아래 "교재"에서 과정과 교재를 정해 주세요.'));
  var tl = []; mine.forEach(function (v) { var n = v.note || {}, d = S.days.get(v.date) || {};
    if (v.score != null && v.score !== '') tl.push({ date: v.date, name: n.testName || d.testName || '테스트', lv: n.testLv || '', score: +v.score, goal: n.testGoal, ok: v.confirmed });
    (Array.isArray(n.moreTests) ? n.moreTests : []).forEach(function (m) { if (m && m.score != null && m.score !== '') tl.push({ date: v.date, name: m.name || '테스트', lv: m.lv || '', score: +m.score, goal: m.goal, ok: v.confirmed }); }); });
  var avg = tl.length ? Math.round(tl.reduce(function (a, t) { return a + t.score; }, 0) / tl.length * 10) / 10 : null, showAll = UI.ovAll === st.id, shown = showAll ? tl : tl.slice(0, 5);
  var tests = h('div', { class: 'ovsec' }, h('div', { class: 'between' }, h('h3', null, '테스트 결과'), tl.length ? h('span', { class: 'small' }, tl.length + '회 · 평균 ' + avg + '점 · 최고 ' + Math.max.apply(null, tl.map(function (t) { return t.score; })) + '점') : null),
    tl.length ? h('ul', { class: 'ovtests' }, shown.map(function (t) { var g = t.goal != null && t.goal !== '' ? +t.goal : null;
        return h('li', null, h('button', { type: 'button', class: 'ovgo', title: '이 날 수업 기록 고치기', onclick: edit(t.date) }, h('span', { class: 'small' }, dayLabel(t.date)), h('span', { class: 'ovtn' }, t.name + (t.lv ? ' · ' + t.lv : '')), h('b', null, t.score + '점'), g != null ? h('span', { class: 'chip ' + (t.score >= g ? 'ok' : 'mute') }, '목표 ' + g) : null, t.ok ? null : h('span', { class: 'chip mute' }, '확정 전'), h('span', { class: 'ovarrow' }, '고치기 ›'))); }))
      : h('p', { class: 'small' }, '아직 입력된 테스트 점수가 없습니다.'),
    tl.length > 5 ? h('button', { type: 'button', class: 'btn sm', onclick: function () { UI.ovAll = showAll ? '' : st.id; render(true); } }, showAll ? '최근 5개만 보기' : '전체 ' + tl.length + '개 보기') : null);
  var rec = mine.filter(function (v) { return v.date >= od && (v.status || (v.note && (v.note.progress || v.note.nextHw)) || v.memo); }).slice(0, 5);
  var lessons = h('div', { class: 'ovsec' }, h('h3', null, '최근 수업 기록'),
    rec.length ? h('ul', { class: 'ovrec' }, rec.map(function (v) { var n = v.note || {};
        return h('li', null, h('button', { type: 'button', class: 'ovgo col', title: '이 날 수업 기록 고치기', onclick: edit(v.date) }, h('div', { class: 'sl' }, h('b', null, dayLabel(v.date)), h('span', { class: 'chip' + (v.status === '출석' ? ' ok' : ' mute') }, v.status || '기록'), n.attitude ? h('span', { class: 'small' }, '태도 ' + n.attitude) : null, n.homework ? h('span', { class: 'small' }, '과제 ' + n.homework) : null, v.confirmed ? null : h('span', { class: 'chip mute' }, '확정 전')),
          n.progress ? h('div', { class: 'small' }, '진도 · ' + n.progress) : null, n.nextHw ? h('div', { class: 'small' }, '과제 · ' + n.nextHw) : null, v.memo ? h('div', { class: 'small' }, '의견 · ' + v.memo) : null, h('span', { class: 'ovarrow' }, '고치기 ›'))); }))
      : h('p', { class: 'small' }, od > today() ? '앱 정식 사용 시작일(' + dayLabel(od) + ')부터의 수업 기록이 여기에 나옵니다.' : '아직 수업 기록이 없습니다.'));
  return h('div', { class: 'card ovcard' }, h('h2', null, '한눈에 보기'), od ? h('p', { class: 'small' }, '최근 수업 기록은 앱 정식 사용 시작일(' + dayLabel(od) + ')부터의 것만 보여 줍니다. 진도율과 테스트 점수는 그 전 기록도 포함합니다. 줄을 누르면 그날 수업 기록을 고칠 수 있습니다.') : null, courses, tests, lessons);
}
/* 문제 확인용 정보: 이 학생의 스케줄 저장 내용과 계산된 회차를 글로 보여 줍니다. (이름 · 연락처는 넣지 않습니다) */
function diagCard(st) {
  if (UI.diagSid !== st.id) return h('div', { class: 'card' }, h('div', { class: 'between' }, h('span', { class: 'small' }, '회차나 달력이 이상하게 보일 때, 확인용 정보를 복사해 보내 주세요.'), h('button', { type: 'button', class: 'btn sm', onclick: function () { UI.diagSid = st.id; render(true); } }, '문제 확인용 정보 보기')));
  var out = { app: (window.C && C.APP_NAME) || '', today: today(), klass: st.klass || '', plans: {}, cycles: [], sessions: [] }, keys = [];
  S.plans.forEach(function (v, k) { var i = k.lastIndexOf('_'); if (k.slice(0, i) !== st.id) return; var c = JSON.parse(JSON.stringify(v)); (c.courses || []).forEach(function (x) { delete x.pct; }); out.plans[k.slice(i + 1)] = c; keys.push(k.slice(i + 1)); });
  var f = firstPlanYm(st.id), cur = cycleYmOf(st.id, today());
  try { for (var m = f || cur, n = 0; n < 6 && m <= ymAdd(cur, 1); m = ymAdd(m, 1), n++) { var pl = planFor(st.id, m), ms = monthSessions(st.id, m), c = counts(ms);
      out.cycles.push({ key: m, start: pl.cycleStart, end: cycleEnd(st.id, m), count: pl.count, billing: pl.billing, days: listLabel(pl.dayList), alt: pl.alt ? pl.alt.from + ' ' + listLabel(pl.alt.dayList) : '', cls: pl.cls ? 'Y' : '', done: c.done, pending: c.pending, text: cycleText(c, pl), cur: m === cur ? 'Y' : '' }); } } catch (e) { out.error = String(e && e.message || e); }
  S.sessions.forEach(function (v) { if (v.sid !== st.id) return; out.sessions.push([v.date, v.status || '', v.confirmed ? '확정' : '', v.kind || '', v.makeup ? '보강' : '', v.makeupDate || '', markOf(v) || ''].join('/')); }); out.sessions.sort();
  var ta = h('textarea', { rows: '10', readonly: 'readonly', class: 'toctxt' }); ta.value = JSON.stringify(out);
  return h('div', { class: 'card' }, h('h2', null, '문제 확인용 정보'), h('p', { class: 'small' }, '아래 글 전체를 복사해서 보내 주시면 원인을 찾을 수 있습니다. 학생 이름과 연락처는 들어 있지 않습니다.'), ta,
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn pri', onclick: function () { ta.select(); try { if (navigator.clipboard) navigator.clipboard.writeText(ta.value).then(function () { toast('복사했습니다. 채팅에 붙여 넣어 주세요.'); }, function () { document.execCommand('copy'); toast('복사했습니다.'); }); else { document.execCommand('copy'); toast('복사했습니다.'); } } catch (e) { toast('글을 길게 눌러 직접 복사해 주세요.'); } } }, '전체 복사'),
      h('button', { type: 'button', class: 'btn', onclick: function () { UI.diagSid = ''; render(true); } }, '닫기')));
}
function draftKey(date, sid) { return 'mp-draft-' + sessKey(date, sid); }
function draftPut(n) { try { localStorage.setItem(draftKey(n.date, n.sid), JSON.stringify({ t: Date.now(), s: n })); } catch (e) {} }
function draftDrop(n, t) { try { var k = draftKey(n.date, n.sid), v = JSON.parse(localStorage.getItem(k) || 'null'); if (v && (!t || v.t <= t)) localStorage.removeItem(k); } catch (e) {} }
function draftRestore() { if (!isStaff()) return; var n = 0;
  try { for (var i = localStorage.length - 1; i >= 0; i--) { var k = localStorage.key(i); if (!k || k.indexOf('mp-draft-') !== 0) continue;
      var v = JSON.parse(localStorage.getItem(k) || 'null'); if (!v || !v.s || !v.s.sid || Date.now() - v.t > 14 * 864e5 || !S.students.get(v.s.sid)) { localStorage.removeItem(k); i = Math.min(i, localStorage.length); continue; }
      var cur = getSess(v.s.date, v.s.sid); if (cur && cur.confirmed) { localStorage.removeItem(k); continue; }
      (function (rec, t) { (cyClear(), S.sessions).set(sessKey(rec.date, rec.sid), rec); n++; chain('s' + sessKey(rec.date, rec.sid), function () { return API.saveSession(rec); }).then(function (ok) { if (ok) draftDrop(rec, t); }); })(v.s, v.t); } } catch (e) {}
  if (n) toast('저장되지 않았던 수업 기록 ' + n + '건을 되살려 다시 저장했습니다.'); }
function patchSess(date, sid, patch) {
  var cur = getSess(date, sid) || { sid: sid, date: date }, n = {}, k;
  for (k in cur) n[k] = cur[k]; for (k in patch) n[k] = patch[k];
  (cyClear(), S.sessions).set(sessKey(date, sid), n); var t = Date.now(); draftPut(n);
  return chain('s' + sessKey(date, sid), function () { return API.saveSession(n); }).then(function (ok) { if (ok) draftDrop(n, t + 5); return ok; });
}
/* 임시 저장: 적고 있던 칸까지 반영하고, 그날의 확정 전 기록을 모두 서버에 다시 저장합니다. */
function tempSave(date) { var a = document.activeElement; if (a && a.blur && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) a.blur();
  setTimeout(function () { var jobs = [];
    S.sessions.forEach(function (v) { if (v.date !== date || v.confirmed) return; var sid = v.sid; jobs.push(chain('s' + sessKey(date, sid), function () { var c = getSess(date, sid); return c ? API.saveSession(c) : null; }).then(function (ok) { var c = getSess(date, sid); if (ok && c) draftDrop(c); return ok; })); });
    if (!jobs.length) { toast('아직 저장할 기록이 없습니다. 출석이나 수업 내용을 먼저 적어 주세요.'); return; }
    Promise.all(jobs).then(function (r) { var bad = r.filter(function (x) { return !x; }).length; UI.tmpAt = bad ? '' : date + ' ' + nowHM();
      toast(bad ? '저장하지 못한 기록이 ' + bad + '건 있습니다. 인터넷 연결을 확인하고 다시 눌러 주세요. (적은 내용은 이 기기에 남아 있습니다)' : '임시 저장했습니다 · ' + nowHM() + ' · ' + r.length + '명'); render(true); }); }, 60); }
function tempBtn(date, big) { var at = UI.tmpAt && UI.tmpAt.indexOf(date) === 0 ? UI.tmpAt.slice(11) : '';
  return h('div', { class: 'tmpsave' }, h('button', { type: 'button', class: 'btn' + (big ? ' big' : ''), onclick: function () { tempSave(date); } }, '임시 저장 (확정 전)'),
    h('span', { class: 'small' }, at ? '마지막 임시 저장 ' + at : '확정하기 전까지 몇 번이든 눌러도 됩니다. 학부모에게는 "확인 대기"로 보입니다.')); }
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
/* 테스트 이름 고르기: 정해진 이름 두 가지 또는 "기타(직접 입력)". get() 이 최종 이름을 돌려줍니다. */
var TEST_NAMES = ['수학능력 진단평가', '입학진단평가'];
function testNameInput(value, onChange) {
  var v = value || '', isOther = !!v && TEST_NAMES.indexOf(v) < 0;
  var sel = h('select', { 'aria-label': '테스트 이름' }, [h('option', { value: '' }, '선택 안 함')].concat(TEST_NAMES.map(function (n) { var o = h('option', { value: n }, n); if (v === n) o.selected = true; return o; }), (function () { var o = h('option', { value: '__other' }, '기타 (직접 입력)'); if (isOther) o.selected = true; return [o]; })()));
  var other = h('input', { type: 'text', value: isOther ? v : '', placeholder: '테스트 이름 직접 입력', 'aria-label': '테스트 이름 직접 입력' });
  other.style.display = isOther ? '' : 'none';
  function get() { return sel.value === '__other' ? other.value.trim() : sel.value; }
  sel.addEventListener('change', function () { other.style.display = sel.value === '__other' ? '' : 'none'; if (sel.value === '__other') other.focus(); else if (onChange) onChange(get()); });
  other.addEventListener('change', function () { if (onChange) onChange(get()); });
  return { el: h('div', { class: 'col' }, sel, other), get: get };
}
/* 추가 수업: 정해진 요일이 아닌 날에 넣는 수업. 학생의 월 스케줄 안에 { date, time, free }로 저장합니다. free 가 true 이면 회차에 넣지 않는 보충 수업입니다. */
function extraOn(sid, date) { var hit = null; S.plans.forEach(function (v, k) { var i = k.lastIndexOf('_'); if (k.slice(0, i) !== sid) return; (v.extras || []).forEach(function (t) { if (t.date === date) hit = t; }); }); return hit; }
function setExtra(sid, ym, date, ex) {
  S.plans.forEach(function (v, k) { var i = k.lastIndexOf('_'); if (k.slice(0, i) !== sid || !(v.extras || []).some(function (t) { return t.date === date; })) return;
    var n = Object.assign({}, v, { extras: v.extras.filter(function (t) { return t.date !== date; }) }), m = k.slice(i + 1); (cyClear(), S.plans).set(k, n); chain('p' + k, function () { return API.savePlan(sid, m, n); }); });
  if (!ex) return;
  var key = sid + '_' + ym, bp = bestPlan(sid, ym), cur = S.plans.get(key);
  if (!cur) { cur = Object.assign({}, bp.data); delete cur.tests; delete cur.extras; delete cur.leaves; delete cur.startDate; }
  var next = Object.assign({}, cur, { extras: (cur.extras || []).concat([{ date: date, time: ex.time || '', free: !!ex.free }]) });
  (cyClear(), S.plans).set(key, next); chain('p' + key, function () { return API.savePlan(sid, ym, next); });
}
function setTest(sid, ym, date, name, range) {
  S.plans.forEach(function (v, k) { var i = k.lastIndexOf('_'); if (k.slice(0, i) !== sid || !(v.tests || []).some(function (t) { return t.date === date; })) return;
    var n = Object.assign({}, v, { tests: v.tests.filter(function (t) { return t.date !== date; }) }), m = k.slice(i + 1); (cyClear(), S.plans).set(k, n); chain('p' + k, function () { return API.savePlan(sid, m, n); }); });
  if (name == null) return;
  var key = sid + '_' + ym, cur = S.plans.get(key); if (!cur) { cur = Object.assign({}, bestPlan(sid, ym).data, { tests: [] }); delete cur.startDate; delete cur.extras; delete cur.leaves; }
  var next = Object.assign({}, cur, { tests: (cur.tests || []).concat([{ date: date, name: name, range: range || '' }]) });
  (cyClear(), S.plans).set(key, next); chain('p' + key, function () { return API.savePlan(sid, ym, next); });
}
function planFor(sid, ym, nominal) {
  var bp = bestPlan(sid, ym), bym = bp.ym;
  var p = bp.data, cl = classOf(S.students.get(sid)), def = S.settings.start || '18:00', dl = normDays(cl || p);
  dl.forEach(function (x) { if (!x.time) x.time = p.start || def; });
  /* 지정일부터 요일 변경: next = { from: 'YYYY-MM-DD', dayList: [...] }. 그 날짜부터는 새 요일을 씁니다.
     변경일이 이 달 1일 이전이면 이 달은 처음부터 새 요일이므로 기본 요일로 바꿔 둡니다. */
  var src = cl || p, alt = null, rawNext = null;
  if (src.next && /^\d{4}-\d\d-\d\d$/.test(src.next.from || '') && src.next.dayList) {
    var nl = normDays({ dayList: src.next.dayList }); nl.forEach(function (x) { if (!x.time) x.time = p.start || def; });
    /* 회차는 달과 상관없이 이어지므로, 변경일이 이 회차의 시작일 이전이면 이 회차는 처음부터 새 요일입니다. */
    var cs0 = p.billing === 'month' || nominal || cl ? ym + '-01' : effStart(sid, ym);
    if (src.next.from <= cs0) dl = nl; else { alt = { from: src.next.from, dayList: nl }; rawNext = src.next; }
  }
  var billing = p.billing === 'month' ? 'month' : 'cycle', sd = billing === 'month' ? 1 : Math.min(+p.startDay || 1, dim(ym));
  return { billing: billing, dayList: dl, days: dl.map(function (x) { return x.d; }), start: dl.length ? dl[0].time : (p.start || def), cycleStart: nominal || billing === 'month' ? ym + '-' + pad2(sd) : effStart(sid, ym), count: +p.count || 8, feeId: p.feeId || '', courses: p.courses || [], from: bym, cls: cl, alt: alt, rawNext: rawNext, sid: sid };
}
function listOn(plan, ds) { return plan.alt && ds && ds >= plan.alt.from ? plan.alt.dayList : plan.dayList; }
/* 보강 시각: 보강으로 옮길 때 정한 시각(수업 기록의 note.mkTime)이 먼저, 없으면 설정의 보강 시작 시각 */
function makeupTimeOn(sid, date) { var t = '', hit = false; S.sessions.forEach(function (v) { if (v.sid === sid && v.status === '사전결석' && v.makeupDate === date) { hit = true; if (v.note && v.note.mkTime) t = v.note.mkTime; } }); return hit ? (t || S.settings.makeupTime || '') : ''; }
function timeOn(plan, dow, ds) { var ex = ds && plan.sid ? extraOn(plan.sid, ds) : null; if (ex && ex.time) return ex.time; var mt = ds && plan.sid ? makeupTimeOn(plan.sid, ds) : ''; if (mt) return mt; var l = listOn(plan, ds); for (var i = 0; i < l.length; i++) if (l[i].d === dow) return l[i].time; return plan.start; }
function onDayRaw(plan, ds) { var dow = dowOf(ds); return listOn(plan, ds).some(function (x) { return x.d === dow && (!x.from || ds >= x.from); }); }
/* 방학 · 휴원 기간: 설정에 { from, to, name }으로 넣어 두면 그 기간은 모든 학생의 수업일에서 빠지고, 회차는 기간이 끝난 뒤 이어집니다. */
function breakList() { return (S.settings.breaks || []).filter(function (b) { return b && /^\d{4}-\d\d-\d\d$/.test(b.from || '') && /^\d{4}-\d\d-\d\d$/.test(b.to || '') && b.from <= b.to; }).sort(function (a, b) { return a.from < b.from ? -1 : 1; }); }
function breakOn(ds) { var l = breakList(); for (var i = 0; i < l.length; i++) if (ds >= l[i].from && ds <= l[i].to) return l[i]; return null; }
function breakName(b) { return String((b && b.name) || '').trim() || '방학'; }
function breakLabel(b) { return breakName(b) + ' ' + dayLabel(b.from) + (b.to !== b.from ? ' ~ ' + dayLabel(b.to) : ''); }
/* 학생별 휴원(휴가) 기간: 학생의 월 스케줄 안에 leaves: [{ from, to, name }]로 저장합니다. 그 학생만 그 기간 수업일 · 회차에서 빠집니다. */
function leaveList(sid) { var a = []; S.plans.forEach(function (v, k) { var i = k.lastIndexOf('_'); if (k.slice(0, i) !== sid) return; (v.leaves || []).forEach(function (b) { if (b && /^\d{4}-\d\d-\d\d$/.test(b.from || '') && /^\d{4}-\d\d-\d\d$/.test(b.to || '') && b.from <= b.to) a.push(b); }); }); a.sort(function (x, y) { return x.from < y.from ? -1 : 1; }); return a; }
function leaveOn(sid, ds) { var l = leaveList(sid); for (var i = 0; i < l.length; i++) if (ds >= l[i].from && ds <= l[i].to) return l[i]; return null; }
function leaveName(b) { return String((b && b.name) || '').trim() || '휴원'; }
function leaveLabel(b) { return leaveName(b) + ' ' + dayLabel(b.from) + (b.to !== b.from ? ' ~ ' + dayLabel(b.to) : ''); }
function setLeave(sid, b, add) {
  S.plans.forEach(function (v, k) { var i = k.lastIndexOf('_'); if (k.slice(0, i) !== sid || !(v.leaves || []).some(function (t) { return t.from === b.from && t.to === b.to; })) return;
    var n = Object.assign({}, v, { leaves: v.leaves.filter(function (t) { return !(t.from === b.from && t.to === b.to); }) }), m = k.slice(i + 1); (cyClear(), S.plans).set(k, n); chain('p' + k, function () { return API.savePlan(sid, m, n); }); });
  if (!add) return;
  var ym = b.from.slice(0, 7), key = sid + '_' + ym, cur = S.plans.get(key);
  if (!cur) { cur = Object.assign({}, bestPlan(sid, ym).data); delete cur.tests; delete cur.extras; delete cur.leaves; delete cur.startDate; }
  var next = Object.assign({}, cur, { leaves: (cur.leaves || []).concat([{ from: b.from, to: b.to, name: b.name || '휴원' }]) });
  (cyClear(), S.plans).set(key, next); chain('p' + key, function () { return API.savePlan(sid, ym, next); });
}
/* 그 학생이 쉬는 날인지: 학생 휴원 기간이 먼저, 없으면 학원 방학 기간 */
function offOn(sid, ds) { return (sid && leaveOn(sid, ds)) || breakOn(ds); }
function offName(b) { return breakList().indexOf(b) >= 0 ? breakName(b) : leaveName(b); }
function onDay(plan, ds) { if (plan.sid && extraOn(plan.sid, ds)) return true; return !offOn(plan.sid, ds) && onDayRaw(plan, ds); }
/* 회차에 들어가는 수업일인지: 회차에 넣지 않는 추가 수업(보충)은 빠집니다. */
function onCycleDay(plan, ds) { var ex = plan.sid ? extraOn(plan.sid, ds) : null; return ex ? !ex.free : onDay(plan, ds); }
/* ===== 회차 기준 결제: 달과 상관없이, 정해진 횟수(예: 8회)가 끝난 다음 날부터 다음 회차가 이어집니다. =====
   - 첫 회차 시작일은 처음 넣은 스케줄의 회차 시작일입니다.
   - 그다음 회차부터는 앞 회차의 마지막 수업일 다음 날이 시작일입니다. (휴강 · 방학 · 휴원으로 밀리면 그만큼 뒤로 갑니다)
   - 스케줄에 startDate(날짜)를 직접 넣어 둔 회차는 그 날짜에서 새로 시작합니다.
   ym 은 회차를 구분하는 번호로만 씁니다(수업료 납부 기록 · 스케줄 저장 위치). */
var CY = {};
function cyClear() { CY = {}; }
function addDay(ds, n) { var q = ds.split('-'), d = new Date(+q[0], +q[1] - 1, +q[2] + n); return ymdOf(d); }
function scheduleRun(plan, sid, start, end) { var out = [], q = start.split('-'), dt = new Date(+q[0], +q[1] - 1, +q[2]), skip = 0;
  for (var i = 0; i < 240 && out.length - skip < plan.count; i++) { var ds = ymdOf(dt); if (end && ds >= end) break; if (onCycleDay(plan, ds)) { out.push(ds); if (offDay(sid, ds)) skip++; } dt.setDate(dt.getDate() + 1); }
  return { dates: out, full: out.length - skip >= plan.count }; }
function effStart(sid, ym, depth) { var key = 's' + sid + ym; if (CY[key]) return CY[key];
  var bp = bestPlan(sid, ym), p = bp.data, month = p.billing === 'month', r = ym + '-' + pad2(month ? 1 : Math.min(+p.startDay || 1, dim(ym)));
  if (!month) {
    if (bp.ym === ym && /^\d{4}-\d\d-\d\d$/.test(p.startDate || '')) r = p.startDate;
    else { var f = firstPlanYm(sid), prev = ymAdd(ym, -1), pbp = bestPlan(sid, prev);
      /* 예전 방식으로 그 달의 시작일(며칠)을 따로 바꿔 둔 회차는 그 날짜를 그대로 씁니다. */
      var legacy = bp.ym === ym && (+p.startDay || 1) !== (+pbp.data.startDay || 1);
      if (f && ym > f && !legacy && pbp.data.billing !== 'month' && (depth || 0) < 60) {
        var ps = effStart(sid, prev, (depth || 0) + 1), pp = planFor(sid, prev, true); pp.cycleStart = ps;
        var run = scheduleRun(pp, sid, ps, '');
        r = run.full ? addDay(run.dates[run.dates.length - 1], 1) : (r > ps ? r : addDay(ps, 28)); } } }
  CY[key] = r; return r; }
function cycleEnd(sid, ym) { return effStart(sid, ymAdd(ym, 1)); }
/* 회차 고르기: 매월 결제 학생은 달을, 회차 결제 학생은 앞 · 뒤 회차를 고릅니다. */
function cycleNav(st, ym, label, monInput, set, minEnd) { var pl = planFor(st.id, ym); if (pl.billing === 'month') return field(label, monInput);
  var f = firstPlanYm(st.id), cur = cycleYmOf(st.id, today());
  return h('div', { class: 'cycnav' }, h('div', { class: 'lab' }, '회차 (' + pl.count + '회가 끝나면 다음 회차로 이어집니다)'),
    h('div', { class: 'between' }, h('button', { type: 'button', class: 'btn sm', disabled: !!((f && ym <= f) || (minEnd && cycleEnd(st.id, ymAdd(ym, -1)) <= minEnd)), onclick: function () { set(ymAdd(ym, -1)); } }, '‹ 이전'),
      h('b', null, cycleRange(st.id, ym) + (ym === cur ? ' · 이번 회차' : '')),
      h('button', { type: 'button', class: 'btn sm', onclick: function () { set(ymAdd(ym, 1)); } }, '다음 ›')),
    ym !== cur ? h('button', { type: 'button', class: 'btn sm', onclick: function () { set(cur); } }, '이번 회차로') : null); }
function cycleMonths(sid, ym) { var a = effStart(sid, ym).slice(0, 7), b = addDay(cycleEnd(sid, ym), -1).slice(0, 7), out = []; for (var m = a; m <= b && out.length < 8; m = ymAdd(m, 1)) out.push(m); return out; }
/* 회차 이름: 매월 결제는 "12월", 회차 결제는 "12/20 시작 회차" */
function cycleName(sid, ym) { var pl = planFor(sid, ym); return pl.billing === 'month' ? (+ym.slice(5)) + '월' : dayLabel(pl.cycleStart) + ' 시작 회차'; }
function cycleRange(sid, ym) { return dayLabel(effStart(sid, ym)) + ' ~ ' + dayLabel(addDay(cycleEnd(sid, ym), -1)); }
/* 처음 등록한 학생: 첫 스케줄 달보다 앞 달은 회차가 없으므로, 첫 회차 시작일 전이라도 그 첫 회차를 보여 줍니다. (예: 12/21 시작인 새 학생을 12/18에 볼 때 11월 회차로 넘어가지 않게) */
function firstPlanYm(sid) { var f = ''; S.plans.forEach(function (v, k) { var i = k.lastIndexOf('_'); if (k.slice(0, i) !== sid) return; var m = k.slice(i + 1); if (!f || m < f) f = m; }); return f; }
function cycleYmOf(sid, date) { var key = 'y' + sid + date; if (CY[key]) return CY[key];
  var ym = date.slice(0, 7), f = firstPlanYm(sid), r;
  if (!f) r = date >= effStart(sid, ym) ? ym : ymAdd(ym, -1);
  else { r = f; for (var i = 0; i < 240 && effStart(sid, ymAdd(r, 1)) <= date; i++) r = ymAdd(r, 1); }
  CY[key] = r; return r; }
/* 미리 알린 결석(휴강 · 병결 · 기타 · 보강 예정)으로 수업을 하지 않았고 보강 날짜도 아직 없는 날은 회차 횟수를 쓰지 않습니다.
   그만큼 뒤의 수업일이 이 회차에 더 들어가서, 정한 횟수를 실제로 다 해야 회차가 끝납니다. 보강 날짜를 정하면 그 보강일이 그 회의 수업이 됩니다. */
function offDay(sid, ds) { var x = getSess(ds, sid); return !!(x && x.status === '사전결석' && !x.makeupDate); }
function scheduleDates(plan, sid, ym) { return scheduleRun(plan, sid, plan.cycleStart, cycleEnd(sid, ym)).dates; }
function listLabel(list) { if (!list.length) return '요일 미정';
  var l = [1, 2, 3, 4, 5, 6, 0].map(function (d) { return list.filter(function (x) { return x.d === d; })[0]; }).filter(Boolean);
  return l.map(function (x) { return DOW[x.d] + '(' + x.time + ')'; }).join(', '); }
function daysLabel(plan) { var t = today(), cur = listLabel(listOn(plan, t));
  return plan.alt && t < plan.alt.from ? cur + ' → ' + (+plan.alt.from.slice(5, 7)) + '/' + (+plan.alt.from.slice(8)) + '부터 ' + listLabel(plan.alt.dayList) : cur; }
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
/* 송금 버튼: 토스는 은행·계좌·금액이 채워진 채로 앱이 열리고, 카카오페이는 원장님이 설정에 넣어 둔 송금 링크를 엽니다. */
function tossUrl(amount) { var st = S.settings, acc = String(st.account || '').replace(/[^0-9]/g, ''), bank = String(st.accountName || '').trim().split(/\s+/)[0] || '', amt = String(amount || '').replace(/[^0-9]/g, '');
  if (!acc || !bank) return ''; return 'supertoss://send?' + (amt ? 'amount=' + amt + '&' : '') + 'bank=' + encodeURIComponent(bank) + '&accountNo=' + acc + '&origin=qr'; }
function kakaoPayUrl() { var u = String(S.settings.kakaoPay || '').trim(); return /^https:\/\/qr\.kakaopay\.com\/[A-Za-z0-9]+$/.test(u) ? u : ''; }
function acctLabel() { var n = String(S.settings.accountName || '').trim().replace(/\s+/, ', '); return '입금계좌' + (n ? '(' + n + ')' : ''); }
function payButtons(amount) { var t = tossUrl(amount), k = kakaoPayUrl(), acc = String(S.settings.account || '').replace(/[^0-9]/g, ''); if (!acc) return null;
  /* 카카오뱅크는 계좌를 채워서 여는 주소가 없어, 계좌번호를 먼저 복사한 뒤 앱을 엽니다. */
  function kbank() { var open = function () { location.href = 'kakaobank://'; };
    try { navigator.clipboard.writeText(acc).then(function () { toast('계좌번호를 복사했습니다. 카카오뱅크 이체 화면에 붙여 넣어 주세요.'); open(); }, open); } catch (e) { open(); } }
  return h('div', { class: 'col paybtns' }, h('div', { class: 'row' },
      t ? h('a', { class: 'btn pri', href: t }, '토스로 보내기') : null,
      h('button', { type: 'button', class: 'btn pri', onclick: kbank }, '카뱅으로 보내기'),
      k ? h('a', { class: 'btn pri', href: k, target: '_blank', rel: 'noopener' }, '카카오페이로 보내기') : null,
      h('button', { type: 'button', class: 'btn', disabled: true }, '온라인 결제 (준비 중)')),
    h('span', { class: 'small' }, '해당 앱이 설치된 휴대폰에서 열립니다. 보낸 뒤 원장님이 확인하면 "납부 확인"으로 바뀝니다.')); }
function feeOf(count) { var f = S.settings.fees || {}; return f[count] || ''; }
/* 과정별 수업료 표(설정에서 미리 입력) → 학생마다 하나를 골라 지정합니다. 지정이 없으면 예전 방식(횟수별 금액)을 씁니다. */
/* 과정 목록: 설정에서 고친 목록이 있으면 그것을, 없으면 기본 목록을 씁니다. */
function courseList() { var l = S.settings.courses; return Array.isArray(l) && l.length ? l : (C.COURSES || []); }
var TOC_PRESET = {"중1-1": "# Ⅰ. 수와 연산\n## 1. 소인수분해\n소수와 합성수\n소인수분해\n최대공약수와 최소공배수\n## 2. 정수와 유리수\n정수와 유리수\n수의 대소 관계\n정수와 유리수의 덧셈과 뺄셈\n정수와 유리수의 곱셈과 나눗셈\n# Ⅱ. 문자와 식\n## 1. 문자의 사용과 식\n문자의 사용\n식의 값\n일차식과 그 계산\n## 2. 일차방정식\n방정식과 그 해\n일차방정식의 풀이\n일차방정식의 활용\n# Ⅲ. 좌표평면과 그래프\n## 1. 좌표평면과 그래프\n순서쌍과 좌표\n그래프와 그 해석\n## 2. 정비례와 반비례\n정비례\n반비례", "중1-2": "# Ⅰ. 기본 도형\n## 1. 기본 도형\n점, 선, 면\n각\n위치 관계\n평행선의 성질\n## 2. 작도와 합동\n삼각형의 작도\n삼각형의 합동\n# Ⅱ. 평면도형\n## 1. 다각형\n다각형\n다각형의 내각과 외각\n## 2. 원과 부채꼴\n원과 부채꼴\n부채꼴의 호의 길이와 넓이\n# Ⅲ. 입체도형\n## 1. 다면체와 회전체\n다면체\n정다면체\n회전체\n## 2. 입체도형의 겉넓이와 부피\n기둥의 겉넓이와 부피\n뿔의 겉넓이와 부피\n구의 겉넓이와 부피\n# Ⅳ. 통계\n## 1. 대푯값\n평균, 중앙값, 최빈값\n## 2. 도수분포표와 상대도수\n줄기와 잎 그림, 도수분포표\n히스토그램과 도수분포다각형\n상대도수", "중2-1": "# Ⅰ. 수와 식\n## 1. 유리수와 순환소수\n유한소수와 순환소수\n순환소수의 분수 표현\n## 2. 식의 계산\n지수법칙\n단항식의 곱셈과 나눗셈\n다항식의 덧셈과 뺄셈\n단항식과 다항식의 곱셈과 나눗셈\n# Ⅱ. 부등식과 연립방정식\n## 1. 일차부등식\n부등식과 그 해\n부등식의 성질\n일차부등식의 풀이\n일차부등식의 활용\n## 2. 연립일차방정식\n미지수가 2개인 일차방정식\n연립방정식의 풀이\n연립방정식의 활용\n# Ⅲ. 일차함수\n## 1. 일차함수와 그 그래프\n함수\n일차함수와 그 그래프\n일차함수의 그래프의 기울기와 절편\n일차함수의 식 구하기\n일차함수의 활용\n## 2. 일차함수와 일차방정식의 관계\n일차함수와 일차방정식\n연립방정식의 해와 그래프", "중2-2": "# Ⅰ. 도형의 성질\n## 1. 삼각형의 성질\n이등변삼각형\n직각삼각형의 합동\n삼각형의 외심\n삼각형의 내심\n## 2. 사각형의 성질\n평행사변형\n여러 가지 사각형\n평행선과 넓이\n# Ⅱ. 도형의 닮음\n## 1. 도형의 닮음\n닮은 도형\n삼각형의 닮음 조건\n## 2. 평행선과 선분의 길이의 비\n삼각형에서 평행선과 선분의 길이의 비\n삼각형의 두 변의 중점을 연결한 선분\n평행선 사이의 선분의 길이의 비\n삼각형의 무게중심\n## 3. 닮음의 활용\n닮은 도형의 넓이의 비와 부피의 비\n# Ⅲ. 피타고라스 정리\n## 1. 피타고라스 정리\n피타고라스 정리\n피타고라스 정리의 활용\n# Ⅳ. 확률\n## 1. 경우의 수\n경우의 수\n## 2. 확률\n확률의 뜻과 성질\n확률의 계산", "중3-1": "# Ⅰ. 실수와 그 계산\n## 1. 제곱근과 실수\n제곱근의 뜻과 성질\n무리수와 실수\n## 2. 근호를 포함한 식의 계산\n근호를 포함한 식의 곱셈과 나눗셈\n근호를 포함한 식의 덧셈과 뺄셈\n# Ⅱ. 다항식의 곱셈과 인수분해\n## 1. 다항식의 곱셈\n곱셈 공식\n곱셈 공식의 활용\n## 2. 인수분해\n인수분해 공식\n인수분해의 활용\n# Ⅲ. 이차방정식\n## 1. 이차방정식\n이차방정식과 그 해\n인수분해를 이용한 풀이\n완전제곱식을 이용한 풀이\n근의 공식\n이차방정식의 활용\n# Ⅳ. 이차함수\n## 1. 이차함수와 그 그래프\n이차함수 y=ax²의 그래프\n이차함수 y=a(x-p)²+q의 그래프\n## 2. 이차함수 y=ax²+bx+c의 그래프\n이차함수 y=ax²+bx+c의 그래프\n이차함수의 식 구하기", "중3-2": "# Ⅰ. 삼각비\n## 1. 삼각비\n삼각비의 뜻\n삼각비의 값\n## 2. 삼각비의 활용\n길이 구하기\n넓이 구하기\n# Ⅱ. 원의 성질\n## 1. 원과 직선\n원의 현\n원의 접선\n## 2. 원주각\n원주각\n원주각의 활용\n# Ⅲ. 통계\n## 1. 산포도\n분산과 표준편차\n## 2. 상자그림과 산점도\n사분위수와 상자그림\n산점도와 상관관계", "공통수학1": "# Ⅰ. 다항식\n## 1. 다항식의 연산\n다항식의 덧셈과 뺄셈\n다항식의 곱셈\n다항식의 나눗셈\n## 2. 나머지정리와 인수분해\n항등식\n나머지정리\n인수분해\n# Ⅱ. 방정식과 부등식\n## 1. 복소수와 이차방정식\n복소수\n이차방정식의 판별식\n이차방정식의 근과 계수의 관계\n## 2. 이차방정식과 이차함수\n이차방정식과 이차함수의 관계\n이차함수의 최대, 최소\n## 3. 여러 가지 방정식과 부등식\n삼차방정식과 사차방정식\n연립이차방정식\n연립일차부등식\n이차부등식과 연립이차부등식\n# Ⅲ. 경우의 수\n## 1. 합의 법칙과 곱의 법칙\n합의 법칙과 곱의 법칙\n## 2. 순열과 조합\n순열\n조합\n# Ⅳ. 행렬\n## 1. 행렬과 그 연산\n행렬의 뜻\n행렬의 덧셈, 뺄셈과 실수배\n행렬의 곱셈", "공통수학2": "# Ⅰ. 도형의 방정식\n## 1. 평면좌표\n두 점 사이의 거리\n선분의 내분점\n## 2. 직선의 방정식\n직선의 방정식\n두 직선의 위치 관계\n점과 직선 사이의 거리\n## 3. 원의 방정식\n원의 방정식\n원과 직선의 위치 관계\n## 4. 도형의 이동\n평행이동\n대칭이동\n# Ⅱ. 집합과 명제\n## 1. 집합\n집합의 뜻과 표현\n집합 사이의 포함 관계\n집합의 연산\n## 2. 명제\n명제와 조건\n명제의 역과 대우\n충분조건과 필요조건\n명제의 증명\n절대부등식\n# Ⅲ. 함수와 그래프\n## 1. 함수\n함수\n합성함수\n역함수\n## 2. 유리함수와 무리함수\n유리함수\n무리함수", "대수": "# Ⅰ. 지수함수와 로그함수\n## 1. 지수와 로그\n거듭제곱과 거듭제곱근\n지수의 확장\n로그\n상용로그\n## 2. 지수함수와 로그함수\n지수함수\n로그함수\n지수함수와 로그함수의 활용\n# Ⅱ. 삼각함수\n## 1. 삼각함수\n일반각과 호도법\n삼각함수\n삼각함수의 그래프\n삼각함수가 포함된 방정식과 부등식\n## 2. 사인법칙과 코사인법칙\n사인법칙\n코사인법칙\n# Ⅲ. 수열\n## 1. 등차수열과 등비수열\n등차수열\n등비수열\n## 2. 수열의 합\n합의 기호 Σ\n여러 가지 수열의 합\n## 3. 수학적 귀납법\n수열의 귀납적 정의\n수학적 귀납법", "미적분Ⅰ": "# Ⅰ. 함수의 극한과 연속\n## 1. 함수의 극한\n함수의 극한\n함수의 극한값의 계산\n## 2. 함수의 연속\n함수의 연속\n연속함수의 성질\n# Ⅱ. 미분\n## 1. 미분계수와 도함수\n미분계수\n도함수\n## 2. 도함수의 활용\n접선의 방정식\n평균값 정리\n함수의 증가와 감소, 극대와 극소\n함수의 그래프와 최대, 최소\n방정식과 부등식에의 활용\n속도와 가속도\n# Ⅲ. 적분\n## 1. 부정적분과 정적분\n부정적분\n정적분\n## 2. 정적분의 활용\n넓이\n속도와 거리", "확률과 통계": "# Ⅰ. 경우의 수\n## 1. 순열과 조합\n중복순열\n같은 것이 있는 순열\n중복조합\n## 2. 이항정리\n이항정리\n# Ⅱ. 확률\n## 1. 확률의 뜻과 활용\n확률의 뜻\n확률의 덧셈정리\n여사건의 확률\n## 2. 조건부확률\n조건부확률\n사건의 독립과 종속\n독립시행의 확률\n# Ⅲ. 통계\n## 1. 확률분포\n이산확률변수와 확률분포\n이항분포\n연속확률변수와 확률분포\n정규분포\n## 2. 통계적 추정\n모집단과 표본\n모평균의 추정\n모비율의 추정", "미적분Ⅱ": "# Ⅰ. 수열의 극한\n## 1. 수열의 극한\n수열의 수렴과 발산\n수열의 극한값의 계산\n등비수열의 극한\n## 2. 급수\n급수\n등비급수\n# Ⅱ. 미분법\n## 1. 여러 가지 함수의 미분\n지수함수와 로그함수의 극한과 미분\n삼각함수의 덧셈정리\n삼각함수의 극한과 미분\n## 2. 여러 가지 미분법\n함수의 몫의 미분법\n합성함수의 미분법\n매개변수로 나타낸 함수와 음함수의 미분법\n역함수의 미분법\n이계도함수\n## 3. 도함수의 활용\n접선의 방정식\n함수의 그래프\n방정식과 부등식에의 활용\n속도와 가속도\n# Ⅲ. 적분법\n## 1. 여러 가지 적분법\n여러 가지 함수의 적분\n치환적분법\n부분적분법\n## 2. 정적분의 활용\n급수와 정적분\n넓이\n부피\n속도와 거리", "기하": "# Ⅰ. 이차곡선\n## 1. 이차곡선\n포물선\n타원\n쌍곡선\n## 2. 이차곡선과 직선\n이차곡선과 직선의 위치 관계\n이차곡선의 접선\n# Ⅱ. 공간도형과 공간좌표\n## 1. 공간도형\n직선과 평면의 위치 관계\n삼수선의 정리\n정사영\n## 2. 공간좌표\n공간에서 점의 좌표\n구의 방정식\n# Ⅲ. 벡터\n## 1. 벡터의 연산\n벡터의 뜻\n벡터의 덧셈, 뺄셈과 실수배\n## 2. 평면벡터의 성분과 내적\n평면벡터의 성분\n평면벡터의 내적\n직선과 원의 방정식"};
/* ===== 교재 목차와 진도율 =====
   · 설정의 toc 에 { 교재명: 목차 글 }로 둡니다. 목차 글은 "# 대단원", "## 중단원", 그냥 적은 줄 = 소단원 입니다. (들여쓰기로 구분해도 됩니다)
   · 끝낸 단원은 그날 수업 기록의 note.units = { 교재명: [단원 키, …] }에 남습니다. 학생의 진도율 = 끝낸 소단원 수 ÷ 전체 소단원 수 */
/* 원장님이 차례 사진을 보내 주신 교재의 실제 목차 (앱에 미리 등록). 설정에서 같은 이름으로 목차를 저장하면 그쪽이 우선합니다. */
var TOC_BOOKS = {"수학의 바이블 개념ON 중학수학 2-1": "# Ⅰ. 수와 식\n## 01. 유리수와 순환소수\n유한소수와 무한소수\n순환소수\n유한소수로 나타낼 수 있는 분수\n순환소수를 분수로 나타내기 (1)\n순환소수를 분수로 나타내기 (2)\n## 02. 단항식의 계산\n지수법칙 (1)\n지수법칙 (2)\n단항식의 곱셈\n단항식의 나눗셈\n단항식의 곱셈과 나눗셈의 혼합 계산\n## 03. 다항식의 계산\n다항식의 덧셈과 뺄셈\n이차식의 덧셈과 뺄셈\n단항식과 다항식의 곱셈\n다항식과 단항식의 나눗셈\n다항식의 혼합 계산\n식의 값, 식의 대입\n# Ⅱ. 일차부등식\n## 04. 일차부등식의 풀이\n부등식과 그 해\n부등식의 성질\n일차부등식의 풀이\n여러 가지 일차부등식의 풀이\n## 05. 일차부등식의 활용\n일차부등식의 활용 (1)\n일차부등식의 활용 (2)\n일차부등식의 활용 (3)\n# Ⅲ. 연립일차방정식\n## 06. 연립일차방정식의 풀이\n미지수가 2개인 일차방정식\n미지수가 2개인 연립일차방정식\n연립일차방정식의 풀이 - 대입법\n연립일차방정식의 풀이 - 가감법\n여러 가지 연립방정식의 풀이\n해가 특수한 연립방정식\n## 07. 연립일차방정식의 활용\n연립일차방정식의 활용 (1)\n연립일차방정식의 활용 (2)\n연립일차방정식의 활용 (3)\n연립일차방정식의 활용 (4)\n# Ⅳ. 일차함수\n## 08. 일차함수와 그래프 (1)\n함수\n함숫값\n일차함수\n일차함수 y=ax+b의 그래프 (1)\n일차함수 y=ax+b의 그래프 (2)\n일차함수의 그래프의 x절편, y절편\n일차함수의 그래프의 기울기\n## 09. 일차함수와 그래프 (2)\n일차함수 y=ax+b의 그래프의 성질\n일차함수의 그래프의 평행과 일치\n일차함수의 식 구하기 (1)\n일차함수의 식 구하기 (2)\n일차함수의 활용\n## 10. 일차함수와 일차방정식의 관계\n일차함수와 일차방정식\n직선의 방정식\n일차함수의 그래프와 연립일차방정식의 해\n연립방정식의 해의 개수와 그래프의 위치 관계", "개념+유형 중학수학 3-1 개념편": "# Ⅰ. 실수와 그 계산\n## 1. 제곱근과 실수\n01 제곱근의 뜻과 성질\n02 무리수와 실수\n단원 다지기 / 서술형 완성하기\n개념 리뷰 / 마인드맵\n## 2. 근호를 포함한 식의 계산\n01 근호를 포함한 식의 곱셈과 나눗셈\n02 근호를 포함한 식의 덧셈과 뺄셈\n단원 다지기 / 서술형 완성하기\n개념 리뷰 / 마인드맵\n# Ⅱ. 인수분해와 이차방정식\n## 3. 다항식의 곱셈\n01 곱셈 공식\n02 곱셈 공식의 활용\n단원 다지기 / 서술형 완성하기\n개념 리뷰 / 마인드맵\n## 4. 인수분해\n01 인수분해 공식\n02 인수분해 공식의 응용\n단원 다지기 / 서술형 완성하기\n개념 리뷰 / 마인드맵\n## 5. 이차방정식\n01 이차방정식과 그 해\n02 이차방정식의 풀이\n03 이차방정식의 활용\n단원 다지기 / 서술형 완성하기\n개념 리뷰 / 마인드맵\n# Ⅲ. 이차함수\n## 6. 이차함수와 그 그래프\n01 이차함수의 뜻\n02 이차함수 y=ax²의 그래프\n03 이차함수 y=a(x-p)²+q의 그래프\n단원 다지기 / 서술형 완성하기\n개념 리뷰 / 마인드맵\n## 7. 이차함수 y=ax²+bx+c의 그래프\n01 이차함수 y=ax²+bx+c의 그래프\n02 이차함수의 식 구하기\n03 이차함수의 최댓값과 최솟값\n단원 다지기 / 서술형 완성하기\n개념 리뷰 / 마인드맵", "개념+유형 중학수학 3-1 유형편 파워": "# Ⅰ. 실수와 그 계산\n## 1. 제곱근과 실수\n01 제곱근의 뜻과 성질\n02 무리수와 실수\n실력 UP 문제\n실전 테스트\n## 2. 근호를 포함한 식의 계산\n01 근호를 포함한 식의 곱셈과 나눗셈\n02 근호를 포함한 식의 덧셈과 뺄셈\n실력 UP 문제\n실전 테스트\n# Ⅱ. 인수분해와 이차방정식\n## 3. 다항식의 곱셈\n01 곱셈 공식\n02 곱셈 공식의 활용\n실력 UP 문제\n실전 테스트\n## 4. 인수분해\n01 인수분해 공식\n02 인수분해 공식의 응용\n실력 UP 문제\n실전 테스트\n## 5. 이차방정식\n01 이차방정식과 그 해\n02 이차방정식의 풀이\n03 이차방정식의 활용\n실력 UP 문제\n실전 테스트\n# Ⅲ. 이차함수\n## 6. 이차함수와 그 그래프\n01 이차함수의 뜻\n02 이차함수 y=ax²의 그래프\n03 이차함수 y=a(x-p)²+q의 그래프\n실력 UP 문제\n실전 테스트\n## 7. 이차함수 y=ax²+bx+c의 그래프\n01 이차함수 y=ax²+bx+c의 그래프\n02 이차함수의 식 구하기\n03 이차함수의 최댓값과 최솟값\n실력 UP 문제\n실전 테스트", "개념+유형 중학수학 3-1 유형편 라이트": "# Ⅰ. 실수와 그 계산\n## 1. 제곱근과 실수\n쌍둥이 기출문제 1 (8쪽)\n쌍둥이 기출문제 2 (14쪽)\n쌍둥이 기출문제 3 (18쪽)\n쌍둥이 기출문제 4 (24쪽)\n단원 마무리\n## 2. 근호를 포함한 식의 계산\n쌍둥이 기출문제 1 (33쪽)\n쌍둥이 기출문제 2 (37쪽)\n쌍둥이 기출문제 3 (41쪽)\n단원 마무리\n# Ⅱ. 인수분해와 이차방정식\n## 3. 다항식의 곱셈\n쌍둥이 기출문제 1 (53쪽)\n쌍둥이 기출문제 2 (60쪽)\n단원 마무리\n## 4. 인수분해\n쌍둥이 기출문제 1 (72쪽)\n쌍둥이 기출문제 2 (79쪽)\n단원 마무리\n## 5. 이차방정식\n쌍둥이 기출문제 1 (87쪽)\n쌍둥이 기출문제 2 (90쪽)\n쌍둥이 기출문제 3 (96쪽)\n쌍둥이 기출문제 4 (100쪽)\n쌍둥이 기출문제 5 (104쪽)\n단원 마무리\n# Ⅲ. 이차함수\n## 6. 이차함수와 그 그래프\n쌍둥이 기출문제 1 (111쪽)\n쌍둥이 기출문제 2 (115쪽)\n쌍둥이 기출문제 3 (119쪽)\n쌍둥이 기출문제 4 (124쪽)\n단원 마무리\n## 7. 이차함수 y=ax²+bx+c의 그래프\n쌍둥이 기출문제 1 (133쪽)\n쌍둥이 기출문제 2 (139쪽)\n쌍둥이 기출문제 3 (144쪽)\n단원 마무리", "큐브수학 유형(6-2)": "## 1. 분수의 나눗셈\n유형 다잡기 01~09 (011~016쪽)\n유형 다잡기 10~24 (019~027쪽)\n응용 해결하기 (028~030쪽)\n## 2. 소수의 나눗셈\n유형 다잡기 01~13 (040~047쪽)\n유형 다잡기 14~34 (052~063쪽)\n응용 해결하기 (064~066쪽)\n## 3. 공간과 입체\n유형 다잡기 01~12 (076~083쪽)\n유형 다잡기 13~22 (087~093쪽)\n응용 해결하기 (094~096쪽)\n## 4. 비례식과 비례배분\n유형 다잡기 01~09 (104~108쪽)\n유형 다잡기 10~25 (112~121쪽)\n응용 해결하기 (122~124쪽)\n## 5. 원의 넓이\n유형 다잡기 01~08 (133~137쪽)\n유형 다잡기 09~21 (141~149쪽)\n응용 해결하기 (150~152쪽)\n## 6. 원기둥, 원뿔, 구\n유형 다잡기 01~10 (160~165쪽)\n유형 다잡기 11~19 (168~173쪽)\n응용 해결하기 (174~176쪽)", "개념+유형 공통수학1 개념편": "# Ⅰ. 다항식\n## 1. 다항식\n01 다항식의 연산\n## 2. 나머지 정리와 인수분해\n01 나머지 정리\n02 인수분해\n# Ⅱ. 방정식과 부등식\n## 1. 복소수와 이차방정식\n01 복소수의 뜻과 사칙연산\n02 이차방정식의 판별식\n03 이차방정식의 근과 계수의 관계\n## 2. 이차방정식과 이차함수\n01 이차방정식과 이차함수의 관계\n02 이차함수의 최대, 최소\n## 3. 여러 가지 방정식\n01 삼차방정식과 사차방정식\n02 연립이차방정식\n## 4. 여러 가지 부등식\n01 연립일차부등식\n02 이차부등식\n03 연립이차부등식\n# Ⅲ. 경우의 수\n## 1. 경우의 수\n01 합의 법칙과 곱의 법칙\n02 순열\n03 조합\n# Ⅳ. 행렬\n## 1. 행렬\n01 행렬의 덧셈, 뺄셈과 실수배\n02 행렬의 곱셈", "개념+유형 공통수학2 개념편": "# Ⅰ. 도형의 방정식\n## 1. 평면좌표\n01 두 점 사이의 거리\n02 선분의 내분점\n## 2. 직선의 방정식\n01 두 직선의 위치 관계\n02 점과 직선 사이의 거리\n## 3. 원의 방정식\n01 원의 방정식\n02 원과 직선의 위치 관계\n## 4. 도형의 이동\n01 평행이동\n02 대칭이동\n# Ⅱ. 집합과 명제\n## 1. 집합\n01 집합의 뜻과 집합 사이의 포함 관계\n02 집합의 연산\n## 2. 명제\n01 명제와 조건\n02 명제의 역과 대우\n03 명제의 증명\n# Ⅲ. 함수와 그래프\n## 1. 함수\n01 함수의 뜻과 그래프\n02 합성함수\n03 역함수\n## 2. 유리함수와 무리함수\n01 유리함수\n02 무리함수", "개념+유형 대수 개념편": "# Ⅰ. 지수함수와 로그함수\n## 1. 지수와 로그\n01 지수\n02 로그\n03 상용로그\n## 2. 지수함수와 로그함수\n01 지수함수\n02 지수함수의 활용\n03 로그함수\n04 로그함수의 활용\n# Ⅱ. 삼각함수\n## 1. 삼각함수\n01 삼각함수\n02 삼각함수의 그래프\n03 삼각함수의 그래프의 활용\n## 2. 사인법칙과 코사인법칙\n01 사인법칙과 코사인법칙\n# Ⅲ. 수열\n## 1. 등차수열과 등비수열\n01 등차수열\n02 등비수열\n## 2. 수열의 합과 수학적 귀납법\n01 수열의 합\n02 수학적 귀납법", "개념+유형 미적분Ⅰ 개념편": "# Ⅰ. 함수의 극한과 연속\n## 1. 함수의 극한\n01 함수의 극한\n02 함수의 극한값의 계산\n## 2. 함수의 연속\n01 함수의 연속\n# Ⅱ. 미분\n## 1. 미분계수와 도함수\n01 미분계수\n02 도함수\n## 2. 도함수의 활용\n01 접선의 방정식과 평균값 정리\n02 함수의 증가와 감소, 극대와 극소\n03 함수의 그래프\n04 방정식과 부등식에의 활용\n05 속도와 가속도\n# Ⅲ. 적분\n## 1. 부정적분과 정적분\n01 부정적분\n02 정적분 (1)\n03 정적분 (2)\n## 2. 정적분의 활용\n01 정적분의 활용", "개념+유형 미적분Ⅱ 개념편": "# Ⅰ. 수열의 극한\n## 1. 수열의 극한\n01 수열의 극한\n02 등비수열의 극한\n## 2. 급수\n01 급수\n02 등비급수\n# Ⅱ. 미분법\n## 1. 여러 가지 함수의 미분\n01 지수함수와 로그함수의 미분\n02 삼각함수의 덧셈정리\n03 삼각함수의 미분\n## 2. 여러 가지 미분법\n01 여러 가지 미분법 (1)\n02 여러 가지 미분법 (2)\n## 3. 도함수의 활용\n01 도함수의 활용 (1)\n02 도함수의 활용 (2)\n03 도함수의 활용 (3)\n04 도함수의 활용 (4)\n# Ⅲ. 적분법\n## 1. 여러 가지 함수의 적분법\n01 여러 가지 함수의 적분\n02 치환적분법과 부분적분법\n## 2. 정적분의 활용\n01 정적분의 활용 (1)\n02 정적분의 활용 (2)", "개념+유형 기하 개념편": "# Ⅰ. 이차곡선\n## 1. 이차곡선\n01 포물선\n02 타원\n03 쌍곡선\n## 2. 이차곡선의 접선\n01 이차곡선의 접선\n# Ⅱ. 공간도형과 공간좌표\n## 1. 공간도형\n01 직선과 평면의 위치 관계\n02 삼수선 정리와 정사영\n## 2. 공간좌표\n01 공간에서 점의 좌표\n02 구의 방정식\n# Ⅲ. 벡터\n## 1. 벡터의 연산\n01 벡터의 연산\n## 2. 벡터의 성분과 내적\n01 벡터의 성분\n02 벡터의 내적\n## 3. 도형의 방정식\n01 직선의 방정식\n02 평면과 구의 방정식", "개념+유형 확률과 통계 개념편": "# Ⅰ. 경우의 수\n## 1. 순열과 조합\n01 여러 가지 순열과 중복조합\n02 이항정리\n# Ⅱ. 확률\n## 1. 확률의 개념과 활용\n01 확률의 개념과 활용\n## 2. 조건부확률\n01 조건부확률\n# Ⅲ. 통계\n## 1. 확률분포\n01 이산확률변수와 이항분포\n02 연속확률변수와 정규분포\n## 2. 통계적 추정\n01 통계적 추정"};
function tocText(book) { var t = (S.settings.toc || {})[book]; return typeof t === 'string' && t.trim() ? t : (TOC_BOOKS[book] || ''); }
function bookList() { var out = (S.settings.books || []).slice(); Object.keys(S.settings.toc || {}).concat(Object.keys(TOC_BOOKS), NJE_BOOKS).forEach(function (b) { if (out.indexOf(b) < 0) out.push(b); }); return out; }
function parseToc(text) {
  var lines = String(text || '').split('\n').map(function (l) { return l.replace(/\s+$/, ''); }).filter(function (l) { return l.trim(); }), lv;
  if (lines.some(function (l) { return /^\s*#/.test(l); })) lv = lines.map(function (l) { var m = l.trim().match(/^(#{1,3})\s*(.*)$/); return m ? [Math.min(2, m[1].length - 1), m[2].trim()] : [2, l.trim().replace(/^[-·•]\s*/, '')]; });
  else { var ws = lines.map(function (l) { return l.match(/^[ \t\u3000]*/)[0].replace(/\t/g, '  ').replace(/\u3000/g, '  ').length; }), set = [];
    ws.forEach(function (w) { if (set.indexOf(w) < 0) set.push(w); }); set.sort(function (a, b) { return a - b; });
    lv = lines.map(function (l, i) { var d = set.indexOf(ws[i]); return [set.length === 1 ? 2 : set.length === 2 ? (d ? 2 : 0) : Math.min(2, d), l.trim().replace(/^[-·•]\s*/, '')]; }); }
  var out = [], seen = {}, l1 = '', l2 = '';
  lv.forEach(function (x, i) { var nx = lv[i + 1], leaf = x[0] === 2 || !nx || nx[0] <= x[0], o = null; if (!x[1]) return;
    if (x[0] === 0) { l1 = x[1]; l2 = ''; if (leaf) o = { k: l1, l1: l1, l2: '', t: l1 }; }
    else if (x[0] === 1) { l2 = x[1]; if (leaf) { o = { k: [l1, l2].filter(Boolean).join('›'), l1: l1, l2: '', t: l2 }; } }
    else o = { k: [l1, l2, x[1]].filter(Boolean).join('›'), l1: l1, l2: l2, t: x[1] };
    if (o && !seen[o.k]) { seen[o.k] = 1; out.push(o); } });
  return out;
}
function tocOf(book) { if (!book) return []; var key = 't' + book; if (!CY[key]) CY[key] = parseToc(tocText(book)); return CY[key]; }
/* 앱 정식 사용 시작일: 이 날짜 전의 기록은 테스트 점수와 교재 진도(진도율 · 완료 단원 · 문제 풀이 기록)만 보여 주고, 진도 메모 · 태도 · 과제 · 의견은 화면에서 뺍니다. (출결과 회차 계산은 그대로) */
function openDay() { var d = S.settings.openDate; return d === undefined || d === null ? '2027-01-04' : d; }
function unitsDone(sid, vis) { var key = (vis ? 'U' : 'u') + sid; if (CY[key]) return CY[key]; var o = {}, od = '';
  S.sessions.forEach(function (v) { if (v.sid !== sid || !v.note || !v.note.units || v.date < od) return; Object.keys(v.note.units).forEach(function (b) { var m = o[b] || (o[b] = {}); (v.note.units[b] || []).forEach(function (k) { if (!m[k] || v.date < m[k]) m[k] = v.date; }); }); });
  CY[key] = o; return o; }
function bookProg(sid, book) { var l = tocOf(book); if (!l.length) return null; var d = unitsDone(sid, true)[book] || {}; return { done: l.filter(function (x) { return d[x.k]; }).length, total: l.length }; }
/* 과정의 진도율: 목차가 있는 교재가 있으면 자동 계산, 없으면 직접 넣은 숫자 */
function coursePct(sid, x) { var parts = (x.books || []).map(function (b) { var p = bookProg(sid, b); return p ? { book: b, done: p.done, total: p.total } : null; }).filter(Boolean);
  if (!parts.length) return { pct: x.pct == null ? null : x.pct, auto: false, parts: [] };
  var d = 0, t = 0; parts.forEach(function (p) { d += p.done; t += p.total; }); return { pct: t ? Math.round(d * 100 / t) : 0, auto: true, parts: parts }; }
function planBooks(sid, date) { var pl = planFor(sid, cycleYmOf(sid, date)), out = []; (pl.courses || []).forEach(function (c) { (c.books || []).forEach(function (b) { if (b && out.indexOf(b) < 0) out.push(b); }); }); return out; }
function toggleUnits(sids, date, book, keys, on) { var names = {}; tocOf(book).forEach(function (l) { names[l.k] = l.t; });
  sids.forEach(function (sid) {
    if (on) { var dn = unitsDone(sid, date >= openDay())[book] || {}, add = keys.filter(function (k) { return !dn[k]; }); if (!add.length) return;
      var n = Object.assign({}, (getSess(date, sid) || {}).note || {}), u = Object.assign({}, n.units || {}); u[book] = (u[book] || []).concat(add); n.units = u;
      var pr = n.progress || ''; add.forEach(function (k) { var t = names[k] || k; if (pr.indexOf(t) < 0) pr = pr ? pr + ', ' + t : t; }); n.progress = pr.slice(0, 300);
      patchSess(date, sid, { note: n }); }
    else { var hits = []; S.sessions.forEach(function (v) { if (v.sid === sid && v.note && v.note.units && (v.note.units[book] || []).some(function (k) { return keys.indexOf(k) >= 0; })) hits.push(v); });
      hits.forEach(function (v) { var n = Object.assign({}, v.note), u = Object.assign({}, n.units); u[book] = (u[book] || []).filter(function (k) { return keys.indexOf(k) < 0; }); if (!u[book].length) delete u[book]; if (Object.keys(u).length) n.units = u; else delete n.units; patchSess(v.date, sid, { note: n }); }); } });
}
/* 수업 기록에서 쓰는 목차 고르기: 끝낸 소단원을 누르면 완료 표시, 진도 칸에도 자동으로 들어갑니다. */
/* 오늘 수업: 학생의 과정 1 · 2 · 3 을 모두 보여 주고, 과정마다 교재(목차가 있으면 진도 고르기)를 붙입니다. */
/* ===== N제 교재 (과제 · 문제풀이 수업용) =====
   이름에 "N제"가 들어간 교재는 목차 대신 "몇 번까지 풀었는지"와 "누적 정답율"만 적습니다.
   그날 수업 기록의 note.nje = { "과정›교재": { to, rate, unit } } 에 남고, 가장 최근 기록이 현재 상태입니다. */
var NJE_BOOKS = ['MKTI 내신 N제(단원별, 100제)', 'MKTI 내신 N제(과정별 100제)', 'MKTI 내신 N제(과정별 200제)', 'MKTI 내신 N제(중1, 100제)', 'MKTI 내신 N제(중2, 100제)', 'MKTI 내신 N제(중3, 100제)', 'MKTI 내신 N제(100제)', 'MKTI 유형 N제(100제)'];
/* 학년별 N제(이름에 "(중3, …" 처럼 학년이 들어간 것)는 난이도 · 권수 · 푼 문항 수 · 맞은 문항 수를 한 줄로 적습니다. */
function njeLevel(book) { return /\((초|중|고)\s*\d/.test(book || ''); }
function isNje(book) { return /N\s*제/i.test(book || ''); }
function njeTotal(book) { var m = /(\d+)\s*제/.exec(book || ''); return m ? +m[1] : 0; }
/* "MKTI 내신 N제(100제)" · "MKTI 유형 N제(100제)" 처럼 괄호 안에 문제 수만 있는 N제: 단원 또는 과정명 · 난이도 · 몇 번까지 · 오늘 맞은 수 · 오늘 정답율 */
function njeGeneric(book) { return /N\s*제\s*\(\s*\d+\s*제\s*\)/i.test(book || ''); }
function njeByUnit(book) { return /단원별/.test(book || '') || njeGeneric(book); }
function njeKey(course, book) { return (course || '') + '›' + book; }
/* 누적 정답율 = (날마다 적은 맞은 문제 수의 합) ÷ (그날들에 푼 문제 수의 합). 그날 푼 문제 수 = 오늘 번호 − 그 단원의 지난번 번호.
   단원별 교재는 하루에 단원을 3줄까지 적을 수 있고(rows), 번호는 단원마다 따로 이어집니다. */
function njeRows(r) { return (r && Array.isArray(r.rows) ? r.rows : r ? [{ unit: r.unit || '', to: r.to, ok: r.ok }] : []).filter(function (x) { return x && (+x.to || 0) > 0; }); }
function njeStats(sid, key, vis) { var ck = (vis ? 'N' : 'n') + sid + '|' + key; if (CY[ck] !== undefined) return CY[ck]; var recs = [];
  /* vis: 학부모 화면 · 한눈에 보기용(정식 사용 시작일부터만). 입력 화면은 전부 봅니다. */
  var od = ''; S.sessions.forEach(function (v) { if (v.sid !== sid || v.date < od || !v.note || !v.note.nje || !v.note.nje[key]) return; recs.push({ date: v.date, r: v.note.nje[key] }); });
  recs.sort(function (x, y) { return x.date < y.date ? -1 : 1; });
  var prev = {}, acc = {}, order = [], sumOk = 0, sumN = 0, by = {}, last = null;
  recs.forEach(function (rc) {
    var lr = rc.r && Array.isArray(rc.r.lrows) ? rc.r.lrows : (rc.r && rc.r.n !== undefined ? [rc.r] : null);
    if (lr) { var dOk = 0, dN = 0, list = lr.filter(function (x) { return x && ((+x.n || 0) > 0 || x.lv || x.vol); }).map(function (x) { var n0 = +x.n || 0, has0 = x.ok !== undefined && x.ok !== null && x.ok !== '', ok0 = has0 ? Math.min(+x.ok || 0, n0) : null;
        if (has0 && n0) { sumOk += ok0; sumN += n0; dOk += ok0; dN += n0; }
        return { lv: x.lv || '', vol: x.vol || '', n: n0, ok: has0 ? +x.ok : null, drate: has0 && n0 ? Math.round(ok0 * 100 / n0) : null }; });
      if (!list.length) return;
      last = by[rc.date] = { date: rc.date, lrows: list, drate: dN ? Math.round(dOk * 100 / dN) : null, rate: sumN ? Math.round(sumOk * 100 / sumN) : null, rows: [], units: [] }; return; }
    var rows = njeRows(rc.r).map(function (x) { var u = (x.lv ? x.lv + ' ' : '') + (x.unit || ''), to = +x.to || 0, base = prev[u] || 0; if (to < base) base = 0; var n = to - base;
      var has = x.ok !== undefined && x.ok !== null && x.ok !== ''; var a = acc[u] || (acc[u] = { ok: 0, n: 0 }); if (has && n) { sumOk += Math.min(+x.ok || 0, n); sumN += n; a.ok += Math.min(+x.ok || 0, n); a.n += n; }
      if (!(u in prev)) order.push(u); prev[u] = to; return { unit: u, to: to, base: base, n: n, ok: has ? +x.ok : null, urate: a.n ? Math.round(a.ok * 100 / a.n) : null }; });
    if (!rows.length) return;
    var rate = sumN ? Math.round(sumOk * 100 / sumN) : (rc.r.rate != null && rc.r.rate !== '' ? +rc.r.rate : null);
    last = by[rc.date] = { date: rc.date, rows: rows, rate: rate, to: rows[rows.length - 1].to, unit: rows[rows.length - 1].unit, units: order.map(function (u) { return { unit: u, to: prev[u], rate: acc[u] && acc[u].n ? Math.round(acc[u].ok * 100 / acc[u].n) : null }; }) }; });
  return (CY[ck] = { last: last, by: by }); }
function njeLast(sid, key) { return njeStats(sid, key, true).last; }
function njeText(book, r) { if (!r) return '';
  if (r.lrows) return r.lrows.map(function (x) { return [x.lv ? '난이도 ' + x.lv : '', x.vol ? x.vol + (/권$/.test(x.vol) ? '' : '권') : '', x.n ? x.n + '문항' + (x.ok != null ? ' 중 ' + Math.min(x.ok, x.n) + '개 맞음' : '') : '', x.drate != null ? '정답율 ' + x.drate + '%' : ''].filter(Boolean).join(' · '); }).join(' / ') + (r.rate != null && (r.lrows.length > 1 || r.rate !== r.drate) ? ' · 누적 정답율 ' + r.rate + '%' : '');
  var tot = njeTotal(book), us = (r.units || []).filter(function (u) { return u.unit; });
  var where = us.length ? us.map(function (u) { return u.unit + ' ' + u.to + '번까지' + (u.rate != null ? ' (정답율 ' + u.rate + '%)' : ''); }).join(', ') + (tot ? ' (단원마다 ' + tot + '문제)' : '') : (r.to ? r.to + '번까지' + (tot ? ' / ' + tot + '문제' : '') : '');
  return [where, r.rate != null && r.rate !== '' ? (us.length ? '전체 ' : '누적 ') + '정답율 ' + r.rate + '%' : ''].filter(Boolean).join(' · '); }
/* 줄 수: 저장된 줄 수와 "줄 추가"로 늘린 수 중 큰 쪽 */
function njeRowN(key, date, have, base) { UI.njeN = UI.njeN || {}; return Math.max(base, have, UI.njeN[key + '|' + date] || 0); }
function njeAddBtn(key, date, n) { return h('button', { type: 'button', class: 'btn sm njeadd', onclick: function () { var a = document.activeElement; if (a && a.blur) a.blur(); UI.njeN = UI.njeN || {}; UI.njeN[key + '|' + date] = n + 1; setTimeout(function () { render(true); }, 30); } }, '+ 줄 추가'); }
function njeLvBox(sids, date, course, book, plain) {
  var key = njeKey(course, book), raw = (((getSess(date, sids[0]) || {}).note || {}).nje || {})[key] || {}, curRows = Array.isArray(raw.lrows) ? raw.lrows : (raw.n !== undefined ? [raw] : []);
  var st0 = njeStats(sids[0], key), prev = null; Object.keys(st0.by).sort().forEach(function (d) { if (d < date) prev = st0.by[d]; });
  var pl = prev && prev.lrows && prev.lrows[prev.lrows.length - 1], N = njeRowN(key, date, curRows.length, 1), lines = [];
  for (var i = 0; i < N; i++) (function (i) { var c = curRows[i] || {};
    lines.push({ lv: h('input', { type: 'text', maxlength: '10', value: c.lv || (i === 0 && !curRows.length && pl ? pl.lv : ''), placeholder: '예: 상', 'aria-label': '난이도 ' + (i + 1) }),
      vol: h('input', { type: 'text', maxlength: '10', value: c.vol || (i === 0 && !curRows.length && pl ? pl.vol : ''), placeholder: '예: 2', 'aria-label': '권수 ' + (i + 1) }),
      nn: h('input', { type: 'number', inputmode: 'numeric', min: '0', value: c.n || '', placeholder: '예: 30', 'aria-label': '푼 문항 수 ' + (i + 1) }),
      ok: h('input', { type: 'number', inputmode: 'numeric', min: '0', value: c.ok == null ? '' : c.ok, placeholder: '예: 24', 'aria-label': '맞은 문항 수 ' + (i + 1) }),
      rate: h('output', { class: 'njerate', 'aria-label': '정답율 ' + (i + 1) }, '–') }); })(i);
  var total = h('p', { class: 'njeinfo' });
  function show() { var r = njeStats(sids[0], key).by[date], qi = 0;
    lines.forEach(function (l) { var has = l.nn.value !== '' || l.ok.value !== '', x = has && r && r.lrows ? r.lrows[qi++] : null; l.rate.textContent = x && x.drate != null ? x.drate + '%' : '–'; });
    total.textContent = r && r.lrows && r.lrows.length > 1 && r.drate != null ? '오늘 전체 정답율 ' + r.drate + '%' : ''; }
  function save() { var bad = null, rows = lines.map(function (l) { var n = l.nn.value === '' ? '' : Math.max(0, +l.nn.value || 0), k = l.ok.value === '' ? '' : Math.max(0, +l.ok.value || 0);
      if (n === '' && k === '') return null; if (n !== '' && k !== '' && k > n) bad = [k, n]; return { lv: l.lv.value.trim(), vol: l.vol.value.trim(), n: n === '' ? 0 : n, ok: k }; }).filter(Boolean);
    sids.forEach(function (sid) { var nt = Object.assign({}, (getSess(date, sid) || {}).note || {}), m = Object.assign({}, nt.nje || {});
      if (!rows.length) delete m[key]; else m[key] = { lrows: rows };
      if (Object.keys(m).length) nt.nje = m; else delete nt.nje; patchSess(date, sid, { note: nt }); });
    cyClear(); show();
    if (bad) toast('맞은 문항 수(' + bad[0] + ')가 푼 문항 수(' + bad[1] + ')보다 많습니다. 숫자를 확인해 주세요.'); else if (rows.length) toast(book + ' 저장'); }
  lines.forEach(function (l) { [l.lv, l.vol, l.nn, l.ok].forEach(function (x) { x.onchange = save; }); }); show();
  return h('div', { class: 'njebox' + (plain ? ' plain' : '') }, h('div', { class: 'between' }, h('b', null, book), h('span', { class: 'chip mute' }, plain ? '목차 없는 교재' : '과제 · 문제풀이용')),
    h('div', { class: 'njegrid ' + (plain ? 'p4' : 'lv') }, h('span', { class: 'lab' }, '난이도'), plain ? null : h('span', { class: 'lab' }, '권수'), h('span', { class: 'lab' }, plain ? '문항 수' : '푼 문항 수'), h('span', { class: 'lab' }, '맞은 문항 수'), h('span', { class: 'lab' }, '정답율'),
      lines.reduce(function (acc, l) { return acc.concat(plain ? [l.lv, l.nn, l.ok, l.rate] : [l.lv, l.vol, l.nn, l.ok, l.rate]); }, [])),
    h('div', { class: 'between' }, total, njeAddBtn(key, date, N)),
    sids.length > 1 ? h('p', { class: 'small' }, '반 학생 ' + sids.length + '명에게 같은 값이 들어갑니다. 학생마다 다르면 학생별 화면에서 고쳐 주세요.') : null);
}
function njeBox(sids, date, course, book) {
  if (njeLevel(book)) return njeLvBox(sids, date, course, book);
  var key = njeKey(course, book), tot = njeTotal(book), multi = njeByUnit(book), gen = njeGeneric(book), todayRows = njeRows((((getSess(date, sids[0]) || {}).note || {}).nje || {})[key]);
  var st0 = njeStats(sids[0], key), prev = null; Object.keys(st0.by).sort().forEach(function (d) { if (d < date) prev = st0.by[d]; });
  var rowN = multi ? njeRowN(key, date, todayRows.length, 3) : 1;
  var lines = []; for (var i = 0; i < rowN; i++) { (function (i) { var tr = todayRows[i] || {}, pu = prev && prev.units && prev.units.filter(function (u) { return u.unit; })[i];
      lines.push({ lv: multi ? h('input', { type: 'text', maxlength: '10', value: tr.lv || '', placeholder: '예: 상', 'aria-label': '난이도 ' + (i + 1) }) : null,
        unit: multi ? h('input', { type: 'text', value: tr.unit || '', placeholder: pu ? '지난번: ' + pu.unit : (gen ? '예: 2단원 / 공통수학1' : '예: ' + (i + 1) + '단원'), 'aria-label': (gen ? '단원 또는 과정명 ' : '단원 ') + (i + 1) }) : null,
        to: h('input', { type: 'number', inputmode: 'numeric', min: '0', max: tot || '9999', value: tr.to || '', placeholder: multi ? (pu ? '지난번 ' + pu.to + '번' : '예: 35') : (prev && prev.to ? '지난번 ' + prev.to + '번' : '예: 35'), 'aria-label': '몇 번까지 ' + (i + 1) }),
        ok: h('input', { type: 'number', inputmode: 'numeric', min: '0', value: tr.ok == null ? '' : tr.ok, placeholder: '예: 10', 'aria-label': '맞은 문제 수 ' + (i + 1) }),
        rate: h('output', { class: 'njerate', 'aria-label': '정답율 ' + (i + 1) }, '–') }); })(i); }
  var info = h('p', { class: 'njeinfo' }), total = h('b', { class: 'njetotal' }, '누적 정답율 –');
  function pctOf(x) { return x && x.ok != null && x.n ? Math.round(Math.min(x.ok, x.n) * 100 / x.n) + '%' : '–'; }
  function show() { var r = njeStats(sids[0], key).by[date];
    /* 줄마다 정답율: 화면에 적힌 순서대로, 번호가 있는 줄만 계산 결과와 짝지어 보여 줍니다. */
    var qi = 0; lines.forEach(function (l) { var has = (+l.to.value || 0) > 0, x = has && r ? r.rows[qi++] : null; l.rate.textContent = multi && !gen ? (x && x.urate != null ? x.urate + '%' : '–') : pctOf(x); });
    total.textContent = (gen ? '누적 정답율 (전체) ' : multi ? '전체 단원 합계 정답율 ' : '누적 정답율 ') + (r && r.rate != null ? r.rate + '%' : '–');
    info.textContent = !r ? '번호와 맞은 문제 수를 적으면 누적 정답율이 자동으로 계산됩니다.'
      : r.rows.map(function (x) { return (x.unit ? x.unit + ' ' : '오늘 ') + (x.base + 1) + '~' + x.to + '번 (' + x.n + '문제)' + (x.ok == null ? ' · 맞은 문제 수를 적어 주세요' : ' 중 ' + Math.min(x.ok, x.n) + '개 맞음 (오늘 ' + pctOf(x) + ')'); }).join(' / ') + (!multi && r.rate != null ? ' · 누적 정답율 ' + r.rate + '%' : ''); }
  function save() { var rows = lines.map(function (l) { var t = l.to.value === '' ? '' : Math.max(0, Math.min(tot || 9999, +l.to.value || 0)), k = l.ok.value === '' ? '' : Math.max(0, +l.ok.value || 0), u = l.unit ? l.unit.value.trim().slice(0, 40) : '', v = l.lv ? l.lv.value.trim().slice(0, 10) : '';
      return t === '' && k === '' ? null : (v ? { lv: v, unit: u, to: t, ok: k } : { unit: u, to: t, ok: k }); }).filter(Boolean);
    if (multi && rows.some(function (x) { return !x.unit; })) { toast(gen ? '단원 또는 과정명도 적어 주세요. (예: 2단원, 공통수학1)' : '단원 이름도 적어 주세요. (예: 2단원)'); }
    sids.forEach(function (sid) { var n = Object.assign({}, (getSess(date, sid) || {}).note || {}), m = Object.assign({}, n.nje || {});
      if (!rows.length) delete m[key]; else m[key] = multi ? { rows: rows } : { to: rows[0].to, ok: rows[0].ok };
      if (Object.keys(m).length) n.nje = m; else delete n.nje; patchSess(date, sid, { note: n }); });
    cyClear(); var r = njeStats(sids[0], key).by[date], over = r && r.rows.filter(function (x) { return x.ok != null && x.ok > x.n; })[0];
    if (over) toast('맞은 문제 수(' + over.ok + ')가 푼 문제 수(' + over.n + ')보다 많습니다. 번호를 확인해 주세요.');
    else if (!(multi && rows.some(function (x) { return !x.unit; }))) toast(!rows.length ? book + ' 기록을 지웠습니다.' : book + ' 저장' + (r && r.rate != null && !multi ? ' · 누적 정답율 ' + r.rate + '%' : ''));
    show(); }
  lines.forEach(function (l) { [l.lv, l.unit, l.to, l.ok].forEach(function (x) { if (x) x.onchange = save; }); }); show();
  return h('div', { class: 'njebox' }, h('div', { class: 'between' }, h('b', null, book), h('span', { class: 'chip mute' }, '과제 · 문제풀이용')),
    prev ? h('p', { class: 'small' }, '지난 기록 ' + dayLabel(prev.date) + ' · ' + njeText(book, prev)) : null,
    gen ? h('div', { class: 'njegrid g5' }, h('span', { class: 'lab' }, '단원 또는 과정명'), h('span', { class: 'lab' }, '난이도'), h('span', { class: 'lab' }, '몇 번까지 풀었나요?'), h('span', { class: 'lab' }, '오늘 맞은 문제 수'), h('span', { class: 'lab' }, '오늘 정답율'),
        lines.reduce(function (acc, l) { return acc.concat([l.unit, l.lv, l.to, l.ok, l.rate]); }, []))
    : multi ? h('div', { class: 'njegrid u5' }, h('span', { class: 'lab' }, '난이도'), h('span', { class: 'lab' }, '단원'), h('span', { class: 'lab' }, '몇 번까지'), h('span', { class: 'lab' }, '맞은 수'), h('span', { class: 'lab' }, '정답율'),
        lines.reduce(function (acc, l) { return acc.concat([l.lv, l.unit, l.to, l.ok, l.rate]); }, []))
      : h('div', { class: 'row' }, field('몇 번까지 풀었나요' + (tot ? ' (전체 ' + tot + '문제)' : ''), lines[0].to), field('오늘 맞은 문제 수', lines[0].ok), field('오늘 정답율', lines[0].rate)), h('div', { class: 'njesum' }, total), info,
    multi ? h('div', { class: 'njeaddrow' }, njeAddBtn(key, date, rowN)) : null,
    gen ? h('p', { class: 'small' }, '오늘 푼 것만 적으면 됩니다. 쓰지 않는 줄은 비워 두세요. 번호는 단원(과정명) · 난이도가 같은 것끼리 이어지고, 오늘 정답율은 오늘 푼 문제만으로 계산합니다.' + (tot ? ' 단원(과정)마다 ' + tot + '문제 기준입니다.' : ''))
    : multi ? h('p', { class: 'small' }, '오늘 푼 단원만 적으면 됩니다. 쓰지 않는 줄은 비워 두세요. 번호와 정답율은 난이도 · 단원이 같은 것끼리 이어서 계산합니다(처음 푼 날부터 지금까지 합친 값).' + (tot ? ' 단원마다 ' + tot + '문제 기준입니다.' : '')) : null,
    sids.length > 1 ? h('p', { class: 'small' }, '반 학생 ' + sids.length + '명에게 같은 값이 들어갑니다. 학생마다 다르면 학생별 화면에서 고쳐 주세요.') : null);
}
function courseToc(sids, date, sid) {
  var cs = (planFor(sid, cycleYmOf(sid, date)).courses || []).filter(function (c) { return c && c.name; }); if (!cs.length) return null;
  return h('div', { class: 'crsbox' }, date < openDay() ? h('p', { class: 'small prenote' }, '앱 정식 사용 시작일(' + dayLabel(openDay()) + ') 전의 기록입니다. 여기에 적은 교재 진도는 진도율에 반영됩니다. (진도 메모 · 태도 · 과제 · 의견은 정식 사용일부터 학부모 화면에 보입니다)') : null, cs.map(function (c, i) { var bs = (c.books || []).filter(Boolean);
    return h('div', { class: 'crs' }, h('div', { class: 'crsh' }, h('span', { class: 'chip' }, '과정 ' + (i + 1)), h('b', null, c.name)),
      bs.length ? bs.map(function (b) { return isNje(b) ? njeBox(sids, date, c.name, b) : tocOf(b).length ? tocPicker(sids, date, [b]) : njeLvBox(sids, date, c.name, b, true); }) : h('p', { class: 'small crsnob' }, '교재가 아직 없습니다.')); }));
}
function tocPicker(sids, date, books) {
  var bl = (books || []).filter(function (b, i) { return b && books.indexOf(b) === i && tocOf(b).length; }); if (!bl.length || !sids.length) return null;
  UI.tocOpen = UI.tocOpen || {};
  return h('div', { class: 'tocpick' }, bl.map(function (b) { var leaves = tocOf(b), dn = sids.map(function (x) { return unitsDone(x, date >= openDay())[b] || {}; });
    function st(l) { if (!dn.every(function (d) { return d[l.k]; })) return ''; return dn.every(function (d) { return d[l.k] === date; }) ? 'today' : 'done'; }
    var done = leaves.filter(st).length, open = !!UI.tocOpen[b];
    var head = h('button', { type: 'button', class: 'btn tochead', 'aria-expanded': open ? 'true' : 'false', onclick: function () { UI.tocOpen[b] = !open; render(true); } }, h('span', null, h('b', null, b), ' 목차에서 진도 고르기'), h('span', { class: 'small' }, '완료 ' + done + ' / ' + leaves.length + ' · ' + Math.round(done * 100 / leaves.length) + '% ' + (open ? '▲' : '▼')));
    if (!open) return h('div', { class: 'tocbook' }, head);
    var g1 = []; leaves.forEach(function (l) { var a = g1[g1.length - 1]; if (!a || a.t !== l.l1) { a = { t: l.l1, g: [] }; g1.push(a); } var m = a.g[a.g.length - 1]; if (!m || m.t !== l.l2) { m = { t: l.l2, l: [] }; a.g.push(m); } m.l.push(l); });
    var cur = (leaves.filter(function (l) { return !st(l); })[0] || leaves[leaves.length - 1]).l1;
    return h('div', { class: 'tocbook' }, head, h('p', { class: 'small' }, '오늘 끝낸 소단원을 누르세요. 진하게 표시된 것은 오늘, 연하게 표시된 것은 전에 끝낸 단원입니다. 다시 누르면 취소됩니다.' + (sids.length > 1 ? ' 반 학생 ' + sids.length + '명에게 함께 적용됩니다.' : '')),
      g1.map(function (a) { var al = []; a.g.forEach(function (m) { al = al.concat(m.l); }); var ad = al.filter(st).length, k = b + '|' + a.t, op = UI.tocOpen[k] == null ? a.t === cur : UI.tocOpen[k];
        return h('div', { class: 'tocl1' }, a.t ? h('button', { type: 'button', class: 'tocl1h', 'aria-expanded': op ? 'true' : 'false', onclick: function () { UI.tocOpen[k] = !op; render(true); } }, h('b', null, a.t), h('span', { class: 'small' }, ad + ' / ' + al.length + (op ? ' ▲' : ' ▼'))) : null,
          (op || !a.t) ? a.g.map(function (m) { var allOn = m.l.every(st);
            return h('div', { class: 'tocl2' }, m.t ? h('div', { class: 'between' }, h('span', { class: 'tocl2h' }, m.t), h('button', { type: 'button', class: 'btn sm', onclick: function () { toggleUnits(sids, date, b, m.l.map(function (l) { return l.k; }), !allOn); render(true); } }, allOn ? '모두 취소' : '모두 완료')) : null,
              h('div', { class: 'tocchips' }, m.l.map(function (l) { var x = st(l); return h('button', { type: 'button', class: 'tocchip' + (x ? ' ' + x : ''), 'aria-pressed': x ? 'true' : 'false', onclick: function () { toggleUnits(sids, date, b, [l.k], !x); render(true); } }, (x ? '✓ ' : '') + l.t); }))); }) : null); })); }));
}
function feeList() { return (S.settings.feeList || []).filter(function (x) { return x && x.name; }); }
function feeItem(pl) { var id = pl && pl.feeId; if (!id) return null; return feeList().filter(function (x) { return x.id === id; })[0] || null; }
function planFee(pl) { var it = feeItem(pl); return it ? (it.amount || '') : feeOf(pl ? pl.count : 8); }
function wonText(v) { v = String(v || '').trim(); if (/^\d[\d,]*$/.test(v)) { var n = +v.replace(/,/g, ''); return n ? n.toLocaleString('ko-KR') + '원' : ''; } return v; }
function lateInfo(st, inAt, date) { date = date || today(); var a = mins(inAt), b = mins(timeOn(planFor(st.id, cycleYmOf(st.id, date)), dowOf(date), date)); if (a == null || b == null) return 0; var d = a - b; return d > (+S.settings.grace || 0) ? d : 0; }

/* 지나간 날짜에 기록은 있는데 아직 확정하지 않은 수업 (자기가 볼 수 있는 학생만) */
function pastPending(ids) { var t = today(), out = {};
  S.sessions.forEach(function (v) { if (v.date < t && !v.confirmed && (v.status === '출석' || v.status === '지각' || v.status === '당일결석') && S.students.has(v.sid) && (!ids || ids[v.sid])) (out[v.date] = out[v.date] || []).push(v); });
  return Object.keys(out).sort().reverse().map(function (d) { return { date: d, list: out[d] }; }); }
function confirmSess(v) { var st = S.students.get(v.sid), pl = planFor(v.sid, cycleYmOf(v.sid, v.date)), isS = (onDay(pl, v.date) && !movedTo(v.sid, v.date)) || isMakeupDate(v.sid, v.date);
  return patchSess(v.date, v.sid, { confirmed: true, confirmedAt: new Date().toISOString(), kind: v.kind || (isS ? '수업' : '자습') }); }
/* ---------- 계산 ---------- */
/* 퇴원 학생: 설정의 left 에 { 학생ID: 퇴원일 }로 적어 둡니다. 퇴원 학생은 수업 · 수업료 · 학부모 화면에서 빠지고, 원장님의 "퇴원 학생" 목록에만 남습니다. */
function leftMap() { return (S.settings && S.settings.left) || {}; }
function isLeft(sid) { return !!leftMap()[sid]; }
function leftList() { var a = Array.from(S.students.values()).filter(function (x) { return isLeft(x.id); }); a.sort(function (x, y) { return String(leftMap()[y.id]).localeCompare(String(leftMap()[x.id])); }); return a; }
function setLeft(sid, date, msg) { var m = Object.assign({}, leftMap()); if (date) m[sid] = date; else delete m[sid]; S.settings = Object.assign({}, S.settings, { left: m }); cyClear(); API.saveSettings(S.settings).then(function () { if (msg) toast(msg); }, fail); }
function studentList() { var a = Array.from(S.students.values()).filter(function (x) { return !isLeft(x.id); }); a.sort(function (x, y) { return (x.name || '').localeCompare(y.name || '', 'ko'); }); return a; }
function monthSessions(sid, ym) { var a = [], from = planFor(sid, ym).cycleStart, to = cycleEnd(sid, ym); S.sessions.forEach(function (v) { if (v.sid === sid && v.date >= from && v.date < to && v.status) a.push(v); }); a.sort(function (x, y) { return x.date < y.date ? -1 : 1; }); return a; }
/* 회차로 세는 수업: 선생님(또는 원장님)이 확정한 수업만 셉니다. 확정 전은 "확인 대기", 자습은 회차에 넣지 않습니다. */
function freeExtra(s) { var ex = s && s.sid ? extraOn(s.sid, s.date) : null; return !!(ex && ex.free); }
function counts(list) { var c = { done: 0, late: 0, pre: 0, makeup: 0, pending: 0, self: 0, extra: 0 }; list.forEach(function (s) {
  if (s.kind === '자습') { if (s.status === '출석' || s.status === '지각') c.self++; return; }
  if (freeExtra(s)) { if (s.status === '출석' || s.status === '지각') c.extra++; return; }
  if (s.status === '출석' || s.status === '지각' || s.status === '당일결석') { if (s.confirmed) c.done++; else c.pending++; }
  if (s.status === '지각') c.late++; if (s.status === '사전결석' && markOf(s) !== '휴강' && markOf(s) !== '기타') c.pre++; if ((s.makeup || isMakeupDate(s.sid, s.date)) && s.status !== '사전결석') c.makeup++; }); return c; }
/* 결제 안내: 한 회차의 수업(기본 8회)을 모두 마쳤는데 다음 회차 수업료가 아직 확인되지 않았으면, 다음 수업 전에 결제를 알려 줍니다. */
function isPaid(sid, ym) { var t = S.tuition.get(ym + '_' + sid); return !!(t && t.paid); }
function nextClass(sid) { var p = today().split('-'), dt = new Date(+p[0], +p[1] - 1, +p[2]);
  for (var i = 0; i < 45; i++) { var ds = ymdOf(dt), se = getSess(ds, sid), pl = planFor(sid, cycleYmOf(sid, ds));
    if (!(i === 0 && se && se.status) && ((onDay(pl, ds) && !movedTo(sid, ds)) || isMakeupDate(sid, ds))) return { date: ds, time: timeOn(pl, dowOf(ds), ds) };
    dt.setDate(dt.getDate() + 1); } return null; }
function payDue(sid) {
  var cym = cycleYmOf(sid, today()), pl = planFor(sid, cym), done = counts(monthSessions(sid, cym)).done, due = null;
  if (done >= pl.count) { var nym = ymAdd(cym, 1); if (!isPaid(sid, nym)) due = { ym: nym, started: false, count: pl.count }; }
  else if (!isPaid(sid, cym)) { var pym = ymAdd(cym, -1), pp = planFor(sid, pym); if (counts(monthSessions(sid, pym)).done >= pp.count) due = { ym: cym, started: done > 0, count: pp.count }; }
  if (due) { due.next = nextClass(sid); due.fee = planFee(planFor(sid, due.ym)); }
  return due;
}
function payText(d) { return d.count + '회차 수업을 모두 마쳤습니다. ' + (d.started ? '다음 회차 수업이 이미 시작되었습니다. 수업료를 결제해 주세요.' : '다음 수업일' + (d.next ? '(' + dayLabel(d.next.date) + ' ' + d.next.time + ')' : '') + ' 전에 결제해 주세요.'); }
function openPay(st) { UI.payPage = st.id; render(true); window.scrollTo(0, 0); }
/* 결제 안내 띠: 마지막 회차 수업을 마친 뒤부터 다음 회차 수업료가 확인될 때까지 보입니다. */
function payNote(st, forAdmin) { var d = payDue(st.id); if (!d) return null;
  return h('div', { class: 'paydue', role: 'status' }, h('b', null, (forAdmin ? st.name + ' · ' : '') + '수업료 결제 안내'), h('span', null, payText(d)), d.fee ? h('span', null, '수업료 ' + d.fee) : null,
    !forAdmin ? h('div', null, h('button', { type: 'button', class: 'btn pri', onclick: function () { openPay(st); } }, '결제하기')) : null); }
/* 결제 안내 페이지: 금액, 입금계좌, 송금 버튼을 한 화면에 모았습니다. */
function viewPay(st) { var d = payDue(st.id), ym = d ? d.ym : cycleYmOf(st.id, today()), fee = d ? d.fee : planFee(planFor(st.id, ym));
  function close() { UI.payPage = ''; render(true); window.scrollTo(0, 0); }
  return [backBar(st.name, close, '수업료 결제 안내'),
    h('div', { class: 'card' }, h('h2', null, st.name + ' 학생 · ' + (+ym.slice(5)) + '월 회차 수업료'),
      d ? h('p', null, payText(d)) : h('p', null, isPaid(st.id, ym) ? '이번 회차 수업료는 납부 확인되었습니다.' : '이번 회차 수업료 안내입니다.'),
      fee ? h('div', { class: 'tile' }, h('span', { class: 'lab' }, '결제 금액'), h('b', null, fee)) : null,
      S.settings.account ? h('div', { class: 'acct' }, h('span', { class: 'lab' }, acctLabel()), h('b', { class: 'acctno' }, S.settings.account),
        h('button', { type: 'button', class: 'btn sm', onclick: function () { try { navigator.clipboard.writeText(String(S.settings.account).replace(/[^0-9]/g, '')).then(function () { toast('계좌번호를 복사했습니다.'); }, function () { toast('복사하지 못했습니다. 번호를 길게 눌러 복사해 주세요.'); }); } catch (e) { toast('복사하지 못했습니다. 번호를 길게 눌러 복사해 주세요.'); } } }, '계좌번호 복사')) : h('p', { class: 'small' }, '입금계좌는 학원으로 문의해 주세요.'),
      payButtons(fee),
      h('p', { class: 'small' }, '입금자 이름은 학생 이름으로 적어 주시면 확인이 빠릅니다.'))];
}
function codeUsed(code, selfId) { var hit = false; S.students.forEach(function (v, id) { if (id !== selfId && v.code === code) hit = true; }); return hit; }

/* ---------- 화면 뼈대 ---------- */
/* QR로 들어오는 상담 신청 전용 주소: 주소 끝이 #consult 이면 로그인·설치 안내 없이 상담 신청서만 보여 줍니다. */
function consultMode() { return (location.hash || '') === '#consult'; }
function route() { var r = (location.hash || '').replace('#', ''); return (isTeacher() ? TEACHER_ROUTES : ADMIN_ROUTES).indexOf(r) >= 0 ? r : 'home'; }
function render(force) { cyClear();
  var ae = document.activeElement;
  if (!force && ae && root.contains(ae) && /^(INPUT|SELECT|TEXTAREA)$/.test(ae.tagName) && ae.type !== 'checkbox') { renderPending = true; return; }
  renderPending = false;
  var head = [h('div', { class: 'brand' }, h('h1', null, h('img', { class: 'logo', src: 'icons/logo.png', alt: C.APP_NAME, width: '587', height: '101' })),
    /* 로고 줄과 이름·버튼 줄의 높이와 배치는 모든 화면에서 같습니다. */
    !ME ? null : h('div', { class: 'who' }, h('span', { class: 'who-n' }, (ME.name || '') + (isAdmin() ? ' 원장님' : ME.role === 'teacher' ? ' 선생님' : ME.role === 'pad' ? ' (패드)' : ' 님')),
      h('div', { class: 'who-b' },
        ME.status === 'approved' && ME.role !== 'pad' ? h('button', { type: 'button', class: 'btn sm ghost', onclick: function () { toast('새로 불러오는 중입니다.'); refresh(); } }, '새로고침') : null,
        h('button', { type: 'button', class: 'btn sm ghost', onclick: signOut }, '로그아웃')))),
    { guest: !ME }];
  var isGuest = head.pop().guest;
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
      var badge = t[0] === 'talk' ? newComments() : !isAdmin() ? 0 : t[0] === 'inbox' ? pendN : t[0] === 'fees' ? dueCount() : 0;
      return h('a', { href: '#' + t[0], 'aria-current': t[0] === cur ? 'page' : null }, t[1], badge ? h('span', { class: 'badge' }, badge) : null); })));
    kids = ({ home: viewHome, today: viewToday, students: viewStudents, student: viewStudent, fees: viewFees, talk: viewTalk, notices: viewNotices, inbox: viewInbox, parent: viewParent, pad: viewPad, setup: viewSetup })[r]();
    /* 홈이 아닌 화면에는 맨 위에 돌아가기 버튼과 화면 이름을 둡니다. */
    var bar = null, stName = (S.students.get(UI.planId) || {}).name;
    if (r === 'today') bar = backBar('홈', function () { go('home'); }, '오늘 수업');
    else if (r === 'students') bar = backBar('홈', function () { go('home'); }, '학생');
    else if (r === 'student' && !UI.stSec) bar = backBar('학생 목록', function () { go('students', { addStudent: false }); }, stName || '학생');
    else if (r === 'talk') bar = backBar('홈', function () { go('home'); }, '의견 교류');
    else if (r === 'fees') bar = backBar('홈', function () { go('home'); }, '수업료');
    else if (r === 'notices' && (!UI.noticeEdit || !isAdmin())) bar = backBar('홈', function () { go('home'); }, '학원 공지');
    else if (r === 'inbox') bar = backBar('홈', function () { go('home'); }, '신청함');
    else if (r === 'setup' && !UI.setSec) bar = backBar('홈', function () { go('home'); }, '설정');
    else if (r === 'parent') bar = UI.fromStudent && stName ? backBar(stName, function () { go('student', { stSec: '' }); }, '학부모 화면') : backBar('설정', function () { go('setup', { setSec: '' }); }, '학부모 화면 보기');
    else if (r === 'pad') bar = backBar('설정', function () { go('setup', { setSec: '' }); }, '출결 패드');
    if (bar) kids = [bar].concat(kids);
  } else kids = viewParent();
  var cmode = consultMode() && BOOT.ready && !BOOT.err;
  if (cmode) { kids = viewConsultForm(true); isGuest = true; head = [h('div', { class: 'brand' }, h('h1', null, h('img', { class: 'logo', src: 'icons/logo.png', alt: C.APP_NAME, width: '587', height: '101' })))]; }
  var lvClass = '';
  if (!cmode && BOOT.ready && ME && ME.status === 'approved' && (ME.role === 'parent' || (ME.role === 'admin' && route() === 'parent')) && S.students.size) {
    var pst = S.students.has(UI.parentId) ? UI.parentId : (isAdmin() || studentList().length === 1) ? studentList()[0].id : '', plv = pst ? levelOf(pst, UI.month) : ''; if (plv) lvClass = ' lv-' + plv; }
  root.className = cmode ? 'app' : (isStaff() ? 'app has-nav' : 'app') + lvClass + (BOOT.ready && !BOOT.err && ME && ME.status === 'approved' && ME.role === 'pad' ? ' padmode' : '');
  var rootKids = [h('header', { class: 'top' + (isGuest ? ' guest' : '') }, h('div', { class: 'top-in' }, head)), h('main', null, kids)], pv = paperViewer(); if (pv) rootKids.push(pv);
  root.replaceChildren.apply(root, rootKids);
}
function signOut() { API.signOut().then(function () { ME = null; UI.screen = 'welcome'; UI.parentId = ''; UI.payPage = ''; S.students.clear(); S.sessions.clear(); S.days.clear(); S.tuition.clear(); S.plans.clear(); S.months.clear(); S.members = []; S.guardians = []; S.consults = []; S.notices = []; S.inquiries = []; S.priv.clear(); S.comments = []; S.reports.clear(); S.papers = []; render(true); }, fail); }
function afterAuth(m) { ME = m; UI.busy = false; UI.formErr = ''; return loadAll().then(function () { render(true); }); }

/* ---------- 앱 설치(홈 화면에 추가) ---------- */
var INSTALL = { evt: null, help: false };
window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); INSTALL.evt = e; if (BOOT.ready) { render(true); installPopup(); } });
/* 설치 전 첫 화면에서는 화면 어디를 처음 눌러도 휴대폰의 설치 창이 바로 뜹니다. ("나중에"를 누른 경우만 제외) */
document.addEventListener('click', function (e) {
  if (!INSTALL.evt || ME || consultMode() || isInstalled() || INSTALL.seen || installSeen()) return;
  if (e.target && e.target.closest && e.target.closest('[data-later]')) return;
  var ev = INSTALL.evt; INSTALL.evt = null; installClose();
  try { ev.prompt(); if (ev.userChoice) ev.userChoice.then(function () { render(true); }, function () {}); } catch (er) {}
}, true);
window.addEventListener('appinstalled', function () { INSTALL.evt = null; INSTALL.done = true; installClose(); if (BOOT.ready) render(true); });
function isInstalled() { try { return INSTALL.done || window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches; } catch (e) { return false; } }
function installSteps() {
  var ua = navigator.userAgent || '', ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  /* 카카오톡·네이버 앱 안에서 열린 화면은 설치가 안 되므로 기본 브라우저로 다시 열도록 안내 */
  if (/KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|Line\//i.test(ua)) return ios
    ? ['지금은 다른 앱 안에서 열린 화면이라 설치할 수 없습니다.', '화면의 메뉴에서 "Safari로 열기"를 누릅니다.', '사파리에서 공유 버튼 → "홈 화면에 추가"를 누릅니다.']
    : ['지금은 다른 앱 안에서 열린 화면이라 설치할 수 없습니다.', '오른쪽 위 점 세 개(⋮) → "다른 브라우저로 열기"를 누릅니다.', '크롬이나 삼성 인터넷에서 다시 열면 설치 버튼이 나옵니다.'];
  if (ios) return ['아이폰은 사파리(Safari)에서 설치합니다.', '화면 아래 공유 버튼(네모에 위쪽 화살표)을 누릅니다.', '목록을 내려 "홈 화면에 추가"를 누르고 "추가"를 누릅니다.'];
  if (/SamsungBrowser/i.test(ua)) return ['화면 아래 오른쪽 메뉴(줄 세 개 ≡)를 누릅니다.', '"현재 페이지 추가"를 누릅니다.', '"홈 화면"을 고르고 "추가"를 누릅니다.'];
  return ['오른쪽 위 점 세 개(⋮) 메뉴를 누릅니다.', '"홈 화면에 추가" 또는 "앱 설치"를 누릅니다.', '"설치"를 누릅니다.'];
}
/* 처음 열면 설치 안내 창이 저절로 뜹니다. (브라우저 규칙상 설치 자체는 사람이 한 번 눌러야 시작됩니다) */
function installSeen() { try { return localStorage.getItem('mp-install-seen') === '1'; } catch (e) { return !!INSTALL.seen; } }
function installClose() { INSTALL.seen = true; try { localStorage.setItem('mp-install-seen', '1'); } catch (e) {} var el = document.getElementById('install-pop'); if (el) el.remove(); }
function installPopup() {
  var old = document.getElementById('install-pop'); if (old) old.remove();
  if (ME || consultMode() || isInstalled() || installSeen() || INSTALL.seen) return;
  var body = INSTALL.evt ? h('p', null, '화면을 누르면 설치 창이 뜹니다. "설치"를 누르면 홈 화면에 매쓰피아 아이콘이 생깁니다.')
    : h('ol', { class: 'steps' }, installSteps().map(function (t) { return h('li', null, t); }));
  document.body.appendChild(h('div', { id: 'install-pop', class: 'pop-back', role: 'dialog', 'aria-modal': 'true', 'aria-label': '앱 설치 안내' },
    h('div', { class: 'pop card install' }, h('h2', null, '매쓰피아 앱 설치'), h('p', { class: 'small' }, '홈 화면에 추가하면 아이콘으로 바로 열 수 있습니다.'), body,
      INSTALL.evt ? h('button', { type: 'button', class: 'btn pri big', onclick: function () { var ev = INSTALL.evt; INSTALL.evt = null; installClose(); if (ev) ev.prompt(); } }, '지금 설치') : null,
      h('button', { type: 'button', class: 'btn big', 'data-later': '1', onclick: installClose }, INSTALL.evt ? '나중에' : '확인'))));
}
function installCard() {
  if (isInstalled()) return null;
  var steps = installSteps();
  return h('div', { class: 'card install' }, h('h2', null, '앱 설치'),
    h('button', { type: 'button', class: 'btn pri big', onclick: function () {
      if (INSTALL.evt) { var ev = INSTALL.evt; INSTALL.evt = null; ev.prompt(); if (ev.userChoice) ev.userChoice.then(function () { render(true); }, function () {}); return; }
      INSTALL.help = !INSTALL.help; render(true); } }, '홈 화면에 추가 (앱 설치)'),
    INSTALL.help ? h('ol', { class: 'steps' }, steps.map(function (t) { return h('li', null, t); }))
      : h('p', { class: 'small' }, '설치하면 홈 화면 아이콘으로 바로 열 수 있습니다.'));
}

/* ---------- 로그인 전 ---------- */
function viewGuest() {
  /* 선생님 가입은 첫 화면에 버튼이 없습니다. 주소 끝에 #staff 를 붙여 들어온 사람에게만 보입니다. */
  if ((location.hash || '') === '#staff' && UI.screen !== 'login') return viewStaffSignup();
  if (UI.screen === 'login') return viewLogin();
  if (UI.screen === 'signup') return viewSignup();
  if (UI.screen === 'consult') return viewConsultForm();
  function go(s) { return function () { UI.screen = s; UI.formErr = ''; UI.consultSent = false; render(true); }; }
  return [h('div', { class: 'narrow' }, installCard(),
    h('div', { class: 'card hero' }, h('h2', null, C.APP_NAME + ' 학부모 앱'), h('p', null, C.TAGLINE),
      h('p', { class: 'small' }, '자녀의 출석, 수업 참여, 테스트 결과, 학습 진도, 수업료를 확인할 수 있습니다.')),
    h('div', { class: 'card' }, h('h2', null, '재원생 학부모님'),
      h('button', { type: 'button', class: 'btn pri big', onclick: go('login') }, '로그인'),
      h('button', { type: 'button', class: 'btn big', onclick: go('signup') }, '학부모 가입 신청'),
      h('p', { class: 'small' }, '가입 신청 후 원장님이 승인하면 자녀 기록을 볼 수 있습니다.')),
    h('div', { class: 'card' }, h('h2', null, '처음 오신 분'),
      h('button', { type: 'button', class: 'btn big', onclick: go('consult') }, '상담 신청'),
      h('p', { class: 'small' }, '로그인 없이 신청할 수 있습니다. 확인 후 연락드립니다.')),
    h('div', { class: 'card info' }, h('h2', null, '학원 안내'), h('p', null, C.ADDRESS), h('p', null, '문의 : ' + C.PHONE)))];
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
function viewStaffSignup() {
  var name = h('input', { type: 'text', placeholder: '예: 홍길동' }), phone = h('input', { type: 'tel', inputmode: 'numeric', autocomplete: 'username', placeholder: '01012345678' }),
    pw = h('input', { type: 'password', autocomplete: 'new-password', placeholder: '6자 이상' }), agree = h('input', { type: 'checkbox' });
  return [h('div', { class: 'narrow' }, h('form', { class: 'card', onsubmit: function (e) { e.preventDefault(); if (UI.busy) return;
      var ph = API.digits(phone.value), er = '', nm = name.value.trim();
      if (!nm) er = '이름을 입력해 주세요.'; else if (ph.length < 10) er = '휴대폰 번호를 확인해 주세요.'; else if (pw.value.length < 6) er = '비밀번호는 6자 이상이어야 합니다.'; else if (!agree.checked) er = '개인정보 수집·이용에 동의해 주세요.';
      if (er) { UI.formErr = er; render(true); return; }
      UI.busy = true;
      API.signUp({ name: nm, phone: ph, password: pw.value, child_note: '선생님 가입 신청' }).then(afterAuth, function (x) { UI.busy = false; UI.formErr = x.message; render(true); }); } },
    h('h2', null, '선생님 가입 신청'), h('p', { class: 'small' }, '원장님이 승인하면 담당 반의 수업 기록을 쓸 수 있습니다.'),
    UI.formErr ? h('div', { class: 'note', role: 'alert' }, UI.formErr) : null,
    field('이름', name), field('휴대폰 번호 (로그인할 때 씁니다)', phone), field('비밀번호', pw),
    h('label', { class: 'chk' }, agree, '이름과 휴대폰 번호를 계정 관리 목적으로 수집·이용하는 데 동의합니다.'),
    h('button', { type: 'submit', class: 'btn pri big' }, '가입 신청')),
    h('button', { type: 'button', class: 'btn', onclick: function () { UI.screen = 'login'; UI.formErr = ''; render(true); } }, '이미 가입했다면 로그인'))];
}
function docHash(docs) { var t = docs.map(function (d) { return d.title + '\n' + d.body; }).join('\n\n'), x = 5381; for (var i = 0; i < t.length; i++) x = ((x * 33) ^ t.charCodeAt(i)) >>> 0; return x.toString(36) + '.' + t.length; }
/* 가입 신청 때 미리 받은 등록 동의를, 승인되어 자녀와 연결된 뒤 학생별 동의 기록으로 옮깁니다. (동의서 문구가 그 사이 바뀌었으면 옮기지 않고 다시 받습니다) */
function applyPreConsent() {
  if (!ME || ME.role !== 'parent' || !API.myConsent) return Promise.resolve();
  var need = Array.from(S.students.values()).filter(function (st) { return !consentOf(st.id); });
  if (!need.length) return Promise.resolve();
  return API.myConsent().then(function (pc) {
    if (!pc || !pc.who) return; var docs = enrollDocs(); if (pc.hash !== docHash(docs)) return;
    var when = pc.at ? dayLabel(kstDate(pc.at)) : '';
    return Promise.all(need.map(function (st) {
      var rec = { who: pc.who, items: docs.map(function (d) { return d.title; }), snapshot: docs.map(function (d) { return { title: d.title, facts: ['가입 신청 때 동의' + (when ? ' · ' + when : '')], body: d.body }; }) };
      return API.saveConsent(st.id, rec).then(function () { S.consents = (S.consents || []).concat([{ sid: st.id, who: rec.who, items: rec.items, snapshot: rec.snapshot, at: pc.at || new Date().toISOString() }]); }, function () {}); }));
  }).catch(function () {});
}
function viewSignup() {
  if (!UI.pubDocs && API.enrollDocsPublic) { UI.pubDocs = true; API.enrollDocsPublic().then(function (d) { if (d && typeof d === 'object' && Object.keys(d).length) { S.settings.enrollDocs = d; render(true); } }, function () {}); }
  var keep = UI.su || {}, docs = enrollDocs(), boxes = {};
  var who = h('input', { type: 'text', placeholder: '예: 홍길동', value: keep.who || '' }),
    name = h('input', { type: 'text', placeholder: '예: 홍길동', value: keep.name || '' }), school = h('input', { type: 'text', placeholder: '예: ○○중학교', value: keep.school || '' }),
    phone = h('input', { type: 'tel', inputmode: 'numeric', autocomplete: 'username', placeholder: '01012345678', value: keep.phone || '' }),
    pw = h('input', { type: 'password', autocomplete: 'new-password', placeholder: '6자 이상' });
  function submit(e) { e.preventDefault(); if (UI.busy) return;
    var ph = API.digits(phone.value), er = '', nm = name.value.trim(), sc = school.value.trim(), wn = who.value.trim();
    var miss = docs.filter(function (d) { return !boxes[d.id].checked; });
    if (miss.length) er = '"' + miss[0].title + '" 내용을 확인하고 동의해 주세요.'; else if (!wn) er = '동의하는 분의 성함을 적어 주세요.';
    else if (!nm) er = '학생 이름을 입력해 주세요.'; else if (!sc) er = '학교를 입력해 주세요.'; else if (ph.length < 10) er = '휴대폰 번호를 확인해 주세요.'; else if (pw.value.length < 6) er = '비밀번호는 6자 이상이어야 합니다.';
    if (er) { toast(er); return; }
    UI.busy = true; UI.su = { who: wn, name: nm, school: sc, phone: ph, agreed: true };
    /* 회원 이름은 "학생명 학부모" 로, 자녀 메모는 "학생명 · 학교" 로 저장합니다. 등록 동의(동의한 분 · 일시 · 문구 확인값)도 함께 남깁니다. */
    API.signUp({ name: nm + ' 학부모', phone: ph, password: pw.value, child_note: nm + ' · ' + sc, consent: { who: wn, items: docs.map(function (d) { return d.title; }), hash: docHash(docs), at: new Date().toISOString() } })
      .then(function (m) { UI.su = null; return afterAuth(m); }, function (x) { UI.busy = false; UI.formErr = x.message; render(true); }); }
  return [h('div', { class: 'narrow' }, backBtn(), h('form', { class: 'card consent', onsubmit: submit },
    h('h2', null, '학부모 가입 신청'), UI.formErr ? h('div', { class: 'note', role: 'alert' }, UI.formErr) : null,
    h('ol', { class: 'wsteps sustep' }, h('li', { class: 'wstep now' }, h('span', { class: 'wnum' }, '1'), h('span', null, '등록 동의')), h('li', { class: 'wstep now' }, h('span', { class: 'wnum' }, '2'), h('span', null, '가입 신청')), h('li', { class: 'wstep todo' }, h('span', { class: 'wnum' }, '3'), h('span', null, '원장님 승인 후 열람'))),
    h('h3', { class: 'suh' }, '1. 등록 동의'),
    h('div', { class: 'note' }, '아래 두 가지(수업료 반환 기준표, 개인정보 활용 동의서)를 읽고 모두 동의해 주셔야 가입 신청을 할 수 있습니다.'),
    docs.map(function (d) { var box = h('input', { type: 'checkbox', checked: keep.agreed ? 'checked' : null }); boxes[d.id] = box;
      return h('div', { class: 'doc' }, h('h3', null, d.title), h('div', { class: 'docbody' }, d.body), h('label', { class: 'chk agree' }, box, '[필수] "' + d.title + '" 내용을 확인했고 동의합니다.')); }),
    field('동의하는 분 성함 (보호자)', who),
    h('h3', { class: 'suh' }, '2. 가입 정보'),
    field('학생 이름', name), field('학교', school), field('휴대폰 번호 (부모님 · 로그인할 때 씁니다)', phone), field('비밀번호', pw),
    h('details', null, h('summary', null, '앱 계정에 쓰이는 개인정보 안내 보기'), h('p', { class: 'terms' }, C.TERMS_SIGNUP)),
    h('button', { type: 'submit', class: 'btn pri big' }, '모두 동의하고 가입 신청'),
    h('p', { class: 'small' }, '신청하면 원장님이 확인하고 승인합니다. 승인되는 대로 화면을 보실 수 있습니다.')))];
}
function viewConsultForm(qr) {
  /* qr = true: QR 전용 화면 (돌아가기 버튼 없음, 학원 소개와 '소개해 주신 분' 칸 있음) */
  var info = h('div', { class: 'card info' }, h('h2', null, C.APP_NAME), h('p', null, C.TAGLINE), h('p', { class: 'small' }, C.ADDRESS + ' · 문의 ' + C.PHONE));
  if (UI.consultSent) return [h('div', { class: 'narrow' }, h('div', { class: 'card' }, h('h2', null, '상담 신청이 접수되었습니다'), h('p', null, '확인 후 남겨 주신 연락처로 연락드리겠습니다.'), h('p', { class: 'small' }, '급하신 경우 ' + C.PHONE + ' 로 전화 주세요.')), qr ? info : backBtn())];
  var name = h('input', { type: 'text', autocomplete: 'name' }), phone = h('input', { type: 'tel', inputmode: 'numeric', placeholder: '01012345678' }),
    grade = h('select', null, [h('option', { value: '' }, '선택')].concat(C.GRADES.map(function (g) { return h('option', { value: g }, g); }))),
    refer = h('input', { type: 'text', maxlength: '30', placeholder: '예: ○○ 어머니 (없으면 비워 두세요)' }),
    msg = h('textarea', { rows: '6', maxlength: '900', placeholder: '예) 현재 진도,\n최근 사용한 교재명,\n궁금한 점,\n통화하기 좋은 시간 등을 남겨 주세요' }), agree = h('input', { type: 'checkbox' });
  return [h('div', { class: 'narrow' }, qr ? h('div', { class: 'card hero' }, h('h2', null, C.APP_NAME + ' 상담 신청'), h('p', null, C.TAGLINE), h('p', { class: 'small' }, '아래 내용을 남겨 주시면 확인 후 연락드립니다. 가입이나 앱 설치는 필요 없습니다.')) : backBtn(),
    h('form', { class: 'card', onsubmit: function (e) { e.preventDefault(); if (UI.busy) return;
      var er = '';
      if (!name.value.trim()) er = '이름을 입력해 주세요.'; else if (API.digits(phone.value).length < 9) er = '연락처를 확인해 주세요.'; else if (!agree.checked) er = '개인정보 수집·이용에 동의해 주세요.';
      if (er) { UI.formErr = er; render(true); return; }
      UI.busy = true;
      var rf = refer.value.trim(), body = (rf ? '[소개해 주신 분: ' + rf + ']\n' : '') + (qr ? '[QR 상담 신청]\n' : '') + msg.value.trim();
      API.consultSubmit({ name: name.value.trim(), phone: phone.value, grade: grade.value, message: body.trim(), agreed: true }).then(function () { UI.busy = false; UI.formErr = ''; UI.consultSent = true; window.scrollTo(0, 0); render(true); }, function (x) { UI.busy = false; UI.formErr = x.message; render(true); }); } },
    h('h2', null, qr ? '상담 신청서' : '처음 오신 분 상담 신청'), UI.formErr ? h('div', { class: 'note', role: 'alert' }, UI.formErr) : null,
    field('이름 (학부모 또는 학생)', name), field('연락처', phone), field('학생 학년', grade), field('소개해 주신 분 (선택)', refer), field('문의 내용', msg),
    h('p', { class: 'terms' }, C.TERMS_CONSULT),
    h('label', { class: 'chk' }, agree, '[필수] 개인정보 수집·이용에 동의합니다.'),
    h('button', { type: 'submit', class: 'btn pri big' }, '상담 신청 보내기')),
    qr ? h('div', { class: 'card info' }, h('h2', null, '학원 안내'), h('p', null, C.ADDRESS), h('p', null, '문의 : ' + C.PHONE)) : null)];
}
function viewPending() {
  var rej = ME.status === 'rejected', teacher = /^선생님/.test((ME && ME.child_note) || '');
  if (rej) return [h('div', { class: 'narrow' }, h('div', { class: 'card' }, h('h2', null, '가입이 승인되지 않았습니다'), h('p', null, '학원(' + C.PHONE + ')으로 문의해 주세요.')))];
  function step(n, t, state) { return h('li', { class: 'wstep ' + state }, h('span', { class: 'wnum' }, state === 'done' ? '✓' : String(n)), h('span', null, t), state === 'now' ? h('span', { class: 'chip' }, '진행 중') : null); }
  var who = String((ME && ME.name) || '').replace(/ ?학부모$/, '');
  return [h('div', { class: 'narrow' }, h('div', { class: 'card waitcard' },
    h('div', { class: 'waithero' }, h('div', { class: 'waitring' }, h('span', null, '⏳')), h('h2', null, teacher ? '승인을 기다리고 있습니다' : '등록 대기 중입니다'),
      h('p', null, teacher ? '원장님이 확인한 뒤 승인하면 담당 반의 수업 기록을 쓸 수 있습니다.' : '승인되는 대로 화면을 보실 수 있습니다.'),
      !teacher && openDay() > today() ? h('p', { class: 'waitopen' }, '정식 오픈 ' + (+openDay().slice(5, 7)) + '월 ' + (+openDay().slice(8, 10)) + '일(' + '일월화수목금토'.charAt(new Date(openDay() + 'T00:00:00').getDay()) + ')') : null),
    h('div', { class: 'waitbody' },
      h('p', null, (who ? who + '님, ' : '') + (teacher ? '가입 신청이 잘 접수되었습니다.' : (/enroll/.test((ME && ME.terms_version) || '') ? '등록 동의와 가입 신청이 잘 접수되었습니다.' : '가입 신청이 잘 접수되었습니다.') + ' 원장님이 확인하고 자녀와 연결해 드리면 바로 이용하실 수 있습니다.')),
      teacher ? null : (/enroll/.test((ME && ME.terms_version) || '') ? h('ol', { class: 'wsteps' }, step(1, '등록 동의 (수업료 반환 기준표 · 개인정보 활용 동의서)', 'done'), step(2, '가입 신청', 'done'), step(3, '원장님 확인 · 승인', 'now'), step(4, '출결 · 수업료 결제일 · 학습 데이터 열람', 'todo')) : h('ol', { class: 'wsteps' }, step(1, '가입 신청', 'done'), step(2, '원장님 확인 · 승인', 'now'), step(3, '등록 동의 (수업료 반환 기준표 · 개인정보 활용 동의서)', 'todo'), step(4, '출결 · 수업료 결제일 · 학습 데이터 열람', 'todo'))),
      h('button', { type: 'button', class: 'btn pri big', onclick: function () { API.me().then(function (m) { ME = m; if (m.status !== 'approved') toast('아직 승인 전입니다. 조금만 기다려 주세요.'); return loadAll(); }).then(function () { render(true); }, fail); } }, '승인 여부 다시 확인'),
      h('p', { class: 'small' }, '보통 당일 안에 승인됩니다. 급하시면 학원(' + C.PHONE + ')으로 연락해 주세요.'))))];
}

/* ---------- 원장님: 홈 (큰 버튼만 먼저 보이고, 세부 내용은 들어가서 입력) ---------- */
function go(hash, patch) { UI.planPicked = ''; UI.monthPicked = ''; if (patch) Object.assign(UI, patch); UI.formErr = ''; UI.delId = ''; if ((location.hash || '') === '#' + hash) { render(true); window.scrollTo(0, 0); } else location.hash = '#' + hash; }
function dueCount() { return studentList().filter(function (st) { return payDue(st.id); }).length; }
function hubBtn(title, sub, badge, onclick) {
  return h('button', { type: 'button', class: 'hubbtn', onclick: onclick }, h('span', { class: 'hb-t' }, title, badge ? h('span', { class: 'badge' }, badge) : null), sub ? h('span', { class: 'hb-s' }, sub) : null); }
function backBar(label, onclick, title) { return h('div', { class: 'pagebar' }, h('button', { type: 'button', class: 'btn sm', onclick: onclick }, '← ' + label), h('h2', null, title)); }
function emptyStudents() { if (isTeacher()) return h('div', { class: 'card' }, h('h2', null, '담당 학생이 없습니다'), h('p', null, '원장님이 반이나 학생에 담당 선생님을 지정하면 여기에 보입니다.'));
  return h('div', { class: 'card' }, h('h2', null, '등록된 학생이 없습니다'), h('p', null, '먼저 학생을 등록해 주세요. 출결번호는 휴대폰 끝 4자리가 기본입니다.'), h('div', null, h('a', { class: 'btn pri', href: '#students' }, '학생 등록하러 가기'))); }
function viewHome() {
  var list = studentList(), d = today(), todayN = 0, doneN = 0, waitN = 0;
  list.forEach(function (st) { var pl = planFor(st.id, cycleYmOf(st.id, d)); if ((onDay(pl, d) && !movedTo(st.id, d)) || isMakeupDate(st.id, d)) todayN++; var se = getSess(d, st.id); if (se && se.status) { doneN++; if (!se.confirmed) waitN++; } });
  var pastN = 0; pastPending().forEach(function (g) { pastN += g.list.length; });
  if (isTeacher()) return [h('div', { class: 'hub' },
    hubBtn('오늘 수업', dayLabel(d) + ' · 수업 ' + todayN + '명 · 기록 ' + doneN + '명' + (waitN ? ' · 확정 전 ' + waitN + '명' : '') + (pastN ? ' · 지난 수업 확정 전 ' + pastN + '건' : ''), waitN + pastN, function () { go('today', { date: d, openSid: '', pickSid: '' }); }),
    hubBtn('의견 교류', newComments() ? '원장님의 새 의견 ' + newComments() + '건' : '원장님과 주고받는 학생별 의견', newComments(), function () { go('talk'); }),
    hubBtn('학생', '담당 학생 ' + list.length + '명 · 수업 달력, 보강', 0, function () { go('students', { addStudent: false }); }),
    hubBtn('공지', S.notices.length ? '최근: ' + S.notices[0].title : '학원 공지 보기', 0, function () { go('notices', { noticeEdit: '' }); }))];
  var pend = S.members.filter(function (m) { return m.status === 'pending'; }).length, cons = S.consults.filter(function (c) { return !c.done; }).length, due = dueCount();
  backupAuto(); syncCyc();
  return [backupBanner(), h('div', { class: 'hub' },
    hubBtn('오늘 수업', dayLabel(d) + ' · 수업 ' + todayN + '명 · 기록 ' + doneN + '명' + (waitN ? ' · 확정 전 ' + waitN + '명' : '') + (pastN ? ' · 지난 수업 확정 전 ' + pastN + '건' : ''), waitN + pastN, function () { go('today', { date: d, openSid: '', pickSid: '' }); }),
    hubBtn('의견 교류', newComments() ? '선생님의 새 의견 ' + newComments() + '건' : '선생님과 주고받는 학생별 의견', newComments(), function () { go('talk'); }),
    hubBtn('학생', list.length + '명 · 등록, 스케줄, 달력, 보강' + (list.filter(needConsent).length ? ' · 등록 동의 대기 ' + list.filter(needConsent).length + '명' : ''), list.filter(needConsent).length, function () { go('students', { addStudent: false, prefill: null }); }),
    hubBtn('수업료', due ? '결제 안내 중 ' + due + '명' : '납부 확인', due, function () { go('fees'); }),
    hubBtn('교재', '학생별 교재 · 교재 목록 · 목차를 한곳에서', 0, function () { go('setup', { setSec: 'books', tocBook: '', bkSid: '', bkHome: true }); }),
    hubBtn('공지', S.notices.length ? '최근: ' + S.notices[0].title : '학부모에게 알릴 글 쓰기', 0, function () { go('notices', { noticeEdit: '' }); }),
    hubBtn('신청함', '가입 승인 대기 ' + pend + ' · 새 상담 ' + cons + (inqOn() ? ' · 새 마음 나누기 ' + openInq() : ''), pend + cons + openInq(), function () { go('inbox', { inboxTab: pend ? 'members' : cons ? 'consults' : openInq() ? 'inq' : 'members' }); }),
    hubBtn('설정', '기본 설정, 수업료 표, 반, 학부모 화면, 출결 패드', 0, function () { go('setup', { setSec: '' }); }))];
}

/* ---------- 원장님: 오늘 수업 (목록에서는 출석만, 세부 내용은 "자세히") ---------- */
function viewToday() {
  var list = studentList(); if (!list.length) return [emptyStudents()];
  /* 원장님도 직접 수업하는 반이 있으면 "내 담당만" 으로 선생님과 같은 화면에서 입력합니다. */
  var hasMine = isAdmin() && list.some(function (x) { return teacherOf(x) === ME.id; }), allN = list.length;
  if (hasMine && UI.mineOnly) list = list.filter(function (x) { return teacherOf(x) === ME.id; });
  var date = UI.date, day = S.days.get(date) || {}, dow = dowOf(date);
  function planOn(x) { return planFor(x.id, cycleYmOf(x.id, date)); }
  function isOn(x) { return (onDay(planOn(x), date) && !movedTo(x.id, date)) || isMakeupDate(x.id, date) || !!((getSess(date, x.id) || {}).status); }
  function dayInput(key, label, ph) { var inp = h('input', { type: 'text', value: day[key] || '', placeholder: ph, onchange: function () { var n = Object.assign({ date: date }, S.days.get(date) || {}); n[key] = inp.value.trim(); S.days.set(date, n); chain('d' + date, function () { return API.saveDay(date, n); }); } }); return field(label, inp); }
  var dateInp = h('input', { type: 'date', value: date, onchange: function () { if (!dateInp.value) return; UI.date = dateInp.value; UI.openSid = ''; loadMonth(UI.date.slice(0, 7)).then(function () { render(true); }, fail); } });
  function saveDayKey(key, val) { var n = Object.assign({ date: date }, S.days.get(date) || {}); n[key] = val; S.days.set(date, n); chain('d' + date, function () { return API.saveDay(date, n); }); }
  var dayTest = testNameInput(day.testName || '', function (v) { saveDayKey('testName', v); });
  var dayFilled = [day.unit, day.testName ? day.testName + (day.testRange ? ' (' + day.testRange + ')' : '') : '', day.hw].filter(Boolean).join(' · ');
  var head = h('div', { class: 'card' }, breakOn(date) ? h('p', { class: 'brkbar' }, breakLabel(breakOn(date)) + ' 기간입니다. 정규 수업이 없는 날입니다.') : null, h('div', { class: 'row' }, field('날짜 · ' + dayLabel(date), dateInp),
      h('button', { type: 'button', class: 'btn', onclick: function () { UI.dayOpen = !UI.dayOpen; render(true); } }, UI.dayOpen ? '진도·숙제 접기' : '진도·테스트·숙제 입력')),
    !UI.dayOpen && dayFilled ? h('p', { class: 'small' }, dayFilled) : null,
    UI.dayOpen ? h('div', { class: 'col' }, dayInput('unit', '오늘 진도 (반 전체)', '예: 사각형의 성질'), field('테스트 이름', dayTest.el), dayInput('testRange', '테스트 범위', '예: 중2-1 전 범위, 일차함수'), dayInput('hw', '숙제', '예: 교재 84–87쪽')) : null);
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
    var extra = [s.score != null && s.score !== '' ? s.score + '점' : '', s.note && Object.keys(s.note).length ? '수업 내용 입력됨' : '', s.memo ? '의견 있음' : '', papersOf(st.id, date).length ? '시험지 ' + papersOf(st.id, date).length + '개' : '', commentsOf(st.id, date).length ? '의견 ' + commentsOf(st.id, date).length + '건' : '', s.reason ? '사유 있음' : ''].filter(Boolean).join(' · ');
    var kind = s.kind || (sched ? '수업' : '자습'), note = s.note || {};
    function setNote(k, v) { var n = Object.assign({}, (getSess(date, st.id) || {}).note || {}); if (Array.isArray(v) ? v.length : v) n[k] = v; else delete n[k]; patchSess(date, st.id, { note: n }); }
    function noteNum(k, ph) { var inp = h('input', { type: 'number', inputmode: 'numeric', value: note[k] == null ? '' : note[k], placeholder: ph, onchange: function () { setNote(k, inp.value === '' ? '' : +inp.value); } }); return inp; }
    function noteTxt(k, ph) { var inp = h('input', { type: 'text', value: note[k] || '', placeholder: ph, onchange: function () { setNote(k, inp.value.trim()); } }); return inp; }
    function noteSel(k, opts) { var sel = h('select', { onchange: function () { setNote(k, sel.value); } }, [h('option', { value: '' }, '선택 안 함')].concat(opts.map(function (o) { var e = h('option', { value: o }, o); if (note[k] === o) e.selected = true; return e; }))); return sel; }
    function kindBtn(v) { return h('button', { type: 'button', class: 'btn sm', 'aria-pressed': kind === v ? 'true' : 'false', onclick: function () { patchSess(date, st.id, { kind: v }); render(true); } }, v); }
    var stage = stageOf(st, date), stageSel = null;
    if (stage) { var se0 = getSess(date, st.id) || {}; stageSel = h('select', { 'aria-label': st.name + ' 현재 상황', onchange: function () { setNote('stage', stageSel.value); render(true); } },
      [h('option', { value: '' }, '자동 (' + autoStage(st, se0, date) + ')')].concat(STAGES.map(function (o) { var e = h('option', { value: o }, o); if (note.stage === o) e.selected = true; return e; }))); }
    return h('div', { class: 'card stu' },
      h('div', { class: 'between' },
        h('div', null, h('div', { class: 'sl' }, h('b', { class: 'stu-n' }, st.name), s.status ? h('span', { class: 'chip' + (s.confirmed ? '' : ' warn') }, (kind === '자습' ? '자습 · ' : '') + (s.confirmed ? '확정' : '확정 전')) : null, stage ? h('span', { class: 'chip stage' }, stage) : null), h('div', { class: 'small' }, [pl.cls ? pl.cls.name : sch(st), mk ? (makeupTimeOn(st.id, date) ? makeupTimeOn(st.id, date) + ' ' : '') + '보강 수업' : sched ? timeOn(pl, dow, date) + ' 수업' : movedTo(st.id, date) ? '보강일로 옮김' : '수업 요일 아님'].filter(Boolean).join(' · ')),
          s.inAt ? h('div', { class: 'small' }, '등원 ' + s.inAt + (s.outAt ? ' · 하원 ' + s.outAt : '')) : null, s.status === '지각' && s.lateMin ? h('div', { class: 'late' }, s.lateMin + '분 지각') : null,
          !open && (note.progress || extra) ? h('div', { class: 'small' }, [note.progress ? '진도 ' + note.progress : '', extra].filter(Boolean).join(' · ')) : null),
        h('button', { type: 'button', class: 'btn sm', 'aria-expanded': open ? 'true' : 'false', onclick: function () { UI.openSid = open ? '' : st.id; render(true); } }, open ? '접기' : '자세히')),
      h('div', { class: 'seg' }, STAT.map(function (v) { return h('button', { type: 'button', class: 'btn sm', 'aria-pressed': s.status === v ? 'true' : 'false', onclick: function () { setStatus(v); } }, v); })),
      stageSel ? h('div', { class: 'row stagerow' }, field('현재 상황 (자동 또는 직접 선택)', stageSel)) : null,
      isAdmin() ? h('div', { class: 'row timerow' }, field('등원 시각', timeInp('inAt', '등원 시각')), field('하원 시각', timeInp('outAt', '하원 시각'))) : null,
      field('특이사항 (이 학생만 · 학부모 화면에 표시)', noteTxt('special', '예: 서술형 풀이가 좋아졌습니다')),
      open ? h('div', { class: 'editor' },
        h('div', { class: 'lab' }, '수업 출석인지 자습인지'), h('div', { class: 'seg' }, kindBtn('수업'), kindBtn('자습'), h('span', { class: 'small' }, '자습은 회차에 넣지 않습니다.')),
        h('div', { class: 'testbox' }, h('div', { class: 'lab' }, '테스트'),
          h('div', { class: 'testgrid' }, field('시험지명', noteTxt('testName', '예: 2단원 단원평가')), field('난이도', noteTxt('testLv', '예: 상')), field('점수', txt('score', '테스트 점수', 'number', '예: 85')), field('목표 점수', noteNum('testGoal', '예: 90'))),
          (function () { /* 같은 날 테스트를 더 본 경우: 줄을 추가해 적습니다 (note.moreTests) */
            var more = Array.isArray(note.moreTests) ? note.moreTests : [], tk = 'test|' + st.id, N = njeRowN(tk, date, more.length, 0), rows = [];
            function saveMore() { setNote('moreTests', rows.map(function (r) { var sc = r.score.value === '' ? null : +r.score.value, g = r.goal.value === '' ? null : +r.goal.value, nm = r.name.value.trim(), lv = r.lv.value.trim();
                return nm || lv || sc != null || g != null ? { name: nm, lv: lv, score: sc, goal: g } : null; }).filter(Boolean)); }
            for (var i = 0; i < N; i++) (function (i) { var m = more[i] || {}, r = { name: h('input', { type: 'text', value: m.name || '', placeholder: '시험지명', 'aria-label': '시험지명 ' + (i + 2) }), lv: h('input', { type: 'text', value: m.lv || '', placeholder: '난이도', 'aria-label': '난이도 ' + (i + 2) }),
                score: h('input', { type: 'number', inputmode: 'numeric', value: m.score == null ? '' : m.score, placeholder: '점수', 'aria-label': '점수 ' + (i + 2) }), goal: h('input', { type: 'number', inputmode: 'numeric', value: m.goal == null ? '' : m.goal, placeholder: '목표 점수', 'aria-label': '목표 점수 ' + (i + 2) }) };
              [r.name, r.lv, r.score, r.goal].forEach(function (x) { x.onchange = saveMore; }); rows.push(r); })(i);
            return h('div', null, rows.map(function (r, i) { return h('div', { class: 'testgrid more' }, r.name, r.lv, r.score, r.goal); }), h('div', { class: 'njeaddrow' }, njeAddBtn(tk, date, N))); })(),
          h('div', { class: 'lab' }, '시험지 스캔본 올리기 (사진 · PDF, 학부모는 올린 날부터 ' + PAPER_DAYS + '일 동안 볼 수 있습니다)'),
        (function () { var list = papersOf(st.id, date), file = h('input', { type: 'file', accept: 'image/*,application/pdf', multiple: true, 'aria-label': st.name + ' 시험지 파일' });
            file.addEventListener('change', function () { var fs = Array.prototype.slice.call(file.files || []); if (!fs.length) return;
              var big = fs.filter(function (f) { return f.size > 15 * 1024 * 1024; }); if (big.length) { toast('파일 하나는 15MB 이하여야 합니다: ' + big[0].name); file.value = ''; return; }
              toast('시험지 ' + fs.length + '개를 올리는 중입니다.'); var i = 0;
              (function next() { if (i >= fs.length) { toast('시험지 ' + fs.length + '개를 올렸습니다.'); reloadPapers(); return; } API.uploadPaper(st.id, date, fs[i++]).then(next, function (e) { fail(e); reloadPapers(); }); })(); });
            return h('div', { class: 'col' }, file, list.length ? h('ul', { class: 'sess' }, list.map(function (p) { return h('li', null, h('div', { class: 'between' }, h('span', { class: 'small' }, (p.name || '시험지') + (paperAge(p) >= PAPER_DAYS ? ' · 공개 기간 지남' : '')),
              h('div', { class: 'seg' }, h('button', { type: 'button', class: 'btn sm', onclick: function () { openPaper(p); } }, '보기'), h('button', { type: 'button', class: 'btn sm', onclick: function () { if (UI.delId !== p.id) { UI.delId = p.id; toast('한 번 더 누르면 이 시험지를 지웁니다.'); return; } UI.delId = ''; API.deletePaper(p).then(reloadPapers, fail); } }, '삭제')))); })) : null); })()),
        isAdmin() ? null : h('p', { class: 'small' }, '등원 · 하원 시각은 원장님만 고칠 수 있습니다.'),
        h('div', { class: 'lab' }, '참여 확인'), h('div', { class: 'seg' }, chk('lesson', '수업'), chk('solve', '문제풀이'), chk('test', '테스트'),
          h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: !!(s.makeup || mk), onchange: function (e) { patchSess(date, st.id, { makeup: e.target.checked }); render(true); } }), '보강 수업으로 진행')),
        field('미참석 사유', txt('reason', '미참석 사유', 'text', '예: 학교 행사')),
        h('div', { class: 'lab' }, '오늘 수업 내용 (학부모 화면에 표시됩니다)'),
        field('오늘 진도', noteTxt('progress', '예: 일차함수의 그래프 2단원')), courseToc([st.id], date, st.id),
        h('div', { class: 'row' }, field('학습 태도', noteSel('attitude', ['매우 좋음', '좋음', '보통', '노력 필요'])), field('과제 수행 여부', noteSel('homework', ['완료', '일부 완료', '미제출', '과제 없음']))),
        field('과제', noteTxt('nextHw', '예: 교재 84–87쪽')),
        field('선생님 의견', txt('memo', '선생님 의견')),
        s.confirmed ? null : tempBtn(date, true),
        h('div', { class: 'lab' }, '원장님·선생님 의견 교류 (학부모에게 보이지 않습니다)'),
        staffThread(st, date),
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
  /* 지나간 수업 확정: 날짜를 바꾸지 않고 여기서 바로 확정할 수 있습니다. */
  if (!UI.pastLoaded) { UI.pastLoaded = true; loadMonth(ymAdd(today().slice(0, 7), -1)).then(function () { render(); }, function () {}); }
  var vis = {}; list.forEach(function (x) { vis[x.id] = 1; });
  var pastG = pastPending(vis), pastTotal = 0; pastG.forEach(function (g) { pastTotal += g.list.length; });
  var pastBox = pastG.length ? h('div', { class: 'card confirm past' }, h('h2', null, '지나간 수업 확정'),
    h('p', { class: 'small' }, '기록은 있는데 아직 확정하지 않은 지난 수업입니다. 확정해야 회차에 들어갑니다. 내용을 먼저 보려면 "보기"를 누르세요.'),
    h('ul', { class: 'pastlist' }, pastG.map(function (g) { return h('li', null,
      h('div', { class: 'pl-main' }, h('b', null, dayLabel(g.date)), h('span', { class: 'small' }, g.list.length + '명 · ' + g.list.map(function (v) { return S.students.get(v.sid).name + '(' + statLabel(v) + ')'; }).join(', '))),
      h('div', { class: 'pl-btns' }, h('button', { type: 'button', class: 'btn sm', onclick: function () { UI.date = g.date; UI.pickSid = ''; loadMonth(g.date.slice(0, 7)).then(function () { render(true); window.scrollTo(0, 0); }, fail); } }, '보기'),
        h('button', { type: 'button', class: 'btn sm pri', onclick: function () { g.list.forEach(confirmSess); toast(dayLabel(g.date) + ' 수업 ' + g.list.length + '명을 확정했습니다.'); render(true); } }, '이 날 확정'))); })),
    pastG.length > 1 ? h('div', null, h('button', { type: 'button', class: 'btn pri', onclick: function () { if (UI.delId !== 'pastall') { UI.delId = 'pastall'; toast('한 번 더 누르면 지난 수업 ' + pastTotal + '건을 모두 확정합니다.'); return; } UI.delId = ''; pastG.forEach(function (g) { g.list.forEach(confirmSess); }); toast('지난 수업 ' + pastTotal + '건을 모두 확정했습니다.'); render(true); } }, '지난 수업 모두 확정 (' + pastTotal + '건)')) : null) : null;
  var confirmBox = h('div', { class: 'card confirm' }, h('h2', null, '수업 확정'),
    h('p', { class: 'small' }, '출석, 수업·자습 구분, 점수, 알림장을 모두 확인한 뒤 확정해 주세요. 확정해야 출석이 회차에 들어가고, 그 전에는 학부모 화면에 "확인 대기"로 보입니다.'),
    h('p', null, recs.length ? '기록 ' + recs.length + '명 중 확정 ' + (recs.length - wait.length) + '명 · 확정 전 ' + wait.length + '명' : '아직 기록이 없습니다.'),
    wait.length ? tempBtn(date, false) : null,
    h('div', null, h('button', cbtn, wait.length ? dayLabel(date) + ' 수업 확정 (' + wait.length + '명)' : recs.length ? '모두 확정되었습니다' : '확정할 기록이 없습니다')));
  /* 목록에는 학생을 한 줄씩만 보여 주고, 누르면 그 학생 창이 열립니다. */
  function row(st) {
    var se = getSess(date, st.id) || {}, pl = planOn(st), mk = isMakeupDate(st.id, date), sc = (onDay(pl, date) && !movedTo(st.id, date)) || mk, sg = stageOf(st, date);
    return h('button', { type: 'button', class: 'sturow', onclick: function () { UI.pickSid = st.id; UI.openSid = st.id; window.scrollTo(0, 0); render(true); } },
      h('span', { class: 'sturow-main' }, h('b', { class: 'stu-n' }, st.name),
        h('span', { class: 'small' }, [pl.cls ? pl.cls.name : sch(st), mk ? (makeupTimeOn(st.id, date) ? makeupTimeOn(st.id, date) + ' ' : '') + '보강 수업' : sc ? timeOn(pl, dow, date) + ' 수업' : '수업 요일 아님', se.inAt ? '등원 ' + se.inAt + (se.outAt ? ' · 하원 ' + se.outAt : '') : ''].filter(Boolean).join(' · '))),
      h('span', { class: 'sturow-tags' }, se.status ? h('span', { class: 'chip' + (se.status === '출석' ? '' : ' warn') }, statLabel(se) + (se.status === '지각' && se.lateMin ? ' ' + se.lateMin + '분' : '')) : h('span', { class: 'chip mute' }, '기록 없음'),
        sg ? h('span', { class: 'chip stage' }, sg) : null, se.status ? h('span', { class: 'chip' + (se.confirmed ? '' : ' warn') }, se.confirmed ? '확정' : '확정 전') : null, h('span', { class: 'sturow-go', 'aria-hidden': 'true' }, '›')));
  }
  var picked = UI.pickSid ? S.students.get(UI.pickSid) : null;
  if (picked) { var order = on.concat(off), pi = -1; order.forEach(function (x, i) { if (x.id === picked.id) pi = i; });
    var nav = function (st2, label) { return st2 ? h('button', { type: 'button', class: 'btn sm', onclick: function () { UI.pickSid = st2.id; UI.openSid = st2.id; window.scrollTo(0, 0); render(true); } }, label) : h('span', null, ''); };
    return [h('div', { class: 'between pickbar' }, h('button', { type: 'button', class: 'btn', onclick: function () { UI.pickSid = ''; UI.openSid = ''; render(true); } }, '← 오늘 수업 목록'), h('span', { class: 'small' }, dayLabel(date))),
      card(picked),
      h('div', { class: 'between pickbar' }, nav(pi > 0 ? order[pi - 1] : null, '‹ 이전 학생'), nav(pi >= 0 && pi < order.length - 1 ? order[pi + 1] : null, '다음 학생 ›'))]; }
  /* 반별로 묶어서, 반 진도와 숙제는 한 번에 넣습니다. */
  function classBox(cls, mem) {
    function common(k) { var v = ((getSess(date, mem[0].id) || {}).note || {})[k] || ''; return mem.every(function (x) { return (((getSess(date, x.id) || {}).note || {})[k] || '') === v; }) ? v : ''; }
    var prog = h('input', { type: 'text', value: common('progress'), placeholder: '예: 일차함수의 그래프 2단원', 'aria-label': cls.name + ' 오늘 진도' }), hw = h('input', { type: 'text', value: common('nextHw'), placeholder: '예: 교재 84–87쪽', 'aria-label': cls.name + ' 과제' });
    return h('form', { class: 'card classbox', onsubmit: function (e) { e.preventDefault(); var p = prog.value.trim(), w = hw.value.trim(); if (!p && !w) { toast('진도나 과제를 입력해 주세요.'); return; }
        mem.forEach(function (x) { var n = Object.assign({}, (getSess(date, x.id) || {}).note || {}); if (p) n.progress = p; if (w) n.nextHw = w; patchSess(date, x.id, { note: n }); });
        toast(cls.name + ' ' + mem.length + '명에게 진도' + (w ? '와 과제' : '') + '를 넣었습니다.'); render(true); } },
      h('div', { class: 'between' }, h('h2', null, cls.name), h('span', { class: 'small' }, mem.length + '명 · ' + timeOn(planOn(mem[0]), dow, date) + (isAdmin() && teacherName(cls.teacher) ? ' · 담당 ' + teacherName(cls.teacher) : ''))),
      h('div', { class: 'row' }, field('오늘 진도 (반 전체)', prog), field('과제 (반 전체)', hw)), courseToc(mem.map(function (x) { return x.id; }), date, mem[0].id),
      h('div', { class: 'between' }, h('span', { class: 'small' }, '반 학생 모두에게 한 번에 들어갑니다. 학생별 특이사항은 아래에서 학생을 눌러 적어 주세요.'), h('button', { type: 'submit', class: 'btn pri' }, '반 전체에 넣기')));
  }
  var groups = [], gmap = {};
  on.forEach(function (x) { var c = planOn(x).cls, k = c ? c.id : ''; if (!gmap[k]) { gmap[k] = { cls: c, mem: [] }; groups.push(gmap[k]); } gmap[k].mem.push(x); });
  groups.sort(function (a, b) { return (a.cls ? 0 : 1) - (b.cls ? 0 : 1); });
  var onNodes = []; groups.forEach(function (g) { if (g.cls) onNodes.push(classBox(g.cls, g.mem)); else if (groups.length > 1) onNodes.push(h('div', { class: 'lab' }, '반이 없는 학생')); onNodes.push(h('div', { class: 'stulist' }, g.mem.map(row))); });
  var mineBar = hasMine ? h('div', { class: 'kids', role: 'group', 'aria-label': '보는 범위' }, h('button', { type: 'button', class: 'btn', 'aria-pressed': UI.mineOnly ? 'false' : 'true', onclick: function () { UI.mineOnly = false; render(true); } }, '전체 학생 ' + allN + '명'), h('button', { type: 'button', class: 'btn', 'aria-pressed': UI.mineOnly ? 'true' : 'false', onclick: function () { UI.mineOnly = true; render(true); } }, '내 담당만')) : null;
  return [mineBar, head, sum].concat(on.length ? onNodes : [h('div', { class: 'card' }, h('p', null, dayLabel(date) + ' 에는 수업이 있는 학생이 없습니다.'))],
    off.length ? [h('button', { type: 'button', class: 'btn', onclick: function () { UI.showOff = !UI.showOff; render(true); } }, UI.showOff ? '수업 요일이 아닌 학생 접기' : '수업 요일이 아닌 학생 ' + off.length + '명 보기')] : [],
    UI.showOff ? [h('div', { class: 'stulist' }, off.map(row))] : [], [confirmBox, pastBox]);
}

/* ---------- 원장님: 학생 (목록 → 학생을 누르면 그 학생 화면) ---------- */
function payBox(st, ym, label) { var paid = S.tuition.get(ym + '_' + st.id), on = !!(paid && paid.paid);
  function save(d) { S.tuition.set(ym + '_' + st.id, d); chain('t' + ym + st.id, function () { return API.saveTuition(d); }); render(true); }
  /* 납부 확인을 체크하면 오늘 날짜가 들어가고, 옆의 날짜 칸에서 실제 결제일로 고칠 수 있습니다. */
  var box = h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: on, onchange: function (e) { save({ sid: st.id, ym: ym, paid: e.target.checked, at: e.target.checked ? today() : '' }); } }), label + ' · ' + (on ? ('납부 확인 ' + (paid.at ? dayLabel(paid.at) : '')) : '미납'));
  if (!on || !isAdmin()) return box;
  var dt = h('input', { type: 'date', class: 'paydate', value: paid.at || '', max: today(), 'aria-label': st.name + ' ' + label + ' 결제일', onchange: function () { if (!dt.value) { dt.value = paid.at || ''; return; } save({ sid: st.id, ym: ym, paid: true, at: dt.value }); toast(st.name + ' ' + label + ' 결제일을 ' + dayLabel(dt.value) + '(으)로 바꿨습니다.'); } });
  return h('div', { class: 'payline' }, box, h('label', { class: 'paydt' }, h('span', { class: 'small' }, '결제일'), dt)); }
/* 수업료 화면에서 회차 시작일 고치기: 그 달 스케줄의 시작일(며칠)을 바꿉니다. 이후 달에도 같은 날짜가 이어집니다. */
function cycleBox(st, ym) { var pl = planFor(st.id, ym); if (!isAdmin()) return null;
  if (pl.billing === 'month') return h('div', { class: 'payline cyc' }, h('span', { class: 'small' }, '회차 시작일 · 매월 1일 결제 (학생 > 스케줄에서 "회차 기준 결제"로 바꾸면 날짜를 정할 수 있습니다)'));
  var dt = h('input', { type: 'date', class: 'paydate', value: pl.cycleStart, 'aria-label': st.name + ' 회차 시작일', onchange: function () {
    if (!dt.value) { dt.value = pl.cycleStart; return; }
    if (dt.value === pl.cycleStart) return;
    var f0 = firstPlanYm(st.id); if (f0 && ym > f0 && dt.value <= effStart(st.id, ymAdd(ym, -1))) { dt.value = pl.cycleStart; toast('앞 회차 시작일(' + dayLabel(effStart(st.id, ymAdd(ym, -1))) + ')보다 뒤 날짜로 정해 주세요.'); return; }
    var bp = bestPlan(st.id, ym), raw = Object.assign({}, bp.data || {}); if (bp.ym !== ym) { delete raw.tests; delete raw.extras; delete raw.leaves; }
    raw.billing = 'cycle'; raw.startDate = dt.value; if (!raw.startDay) raw.startDay = +dt.value.slice(8);
    (cyClear(), S.plans).set(st.id + '_' + ym, raw); chain('p' + st.id + '_' + ym, function () { return API.savePlan(st.id, ym, raw); });
    toast(st.name + ' 회차 시작일을 ' + dayLabel(dt.value) + '(으)로 바꿨습니다.'); render(true); } });
  return h('div', { class: 'payline cyc' }, h('label', { class: 'paydt' }, h('span', { class: 'small' }, '회차 시작일'), dt), h('span', { class: 'small' }, '~ ' + dayLabel(addDay(cycleEnd(st.id, ym), -1)) + '까지 (' + pl.count + '회가 끝나는 날)')); }
/* 수업료 결제 여부 표시 (원장만) */
function paidChip(st) { if (!isAdmin()) return null; var on = isPaid(st.id, cycleYmOf(st.id, today())); return h('span', { class: 'chip paychip' + (on ? ' paid' : ' unpaid') }, on ? '결제' : '미결제'); }
/* "이번 회차 5 / 8회 (6회차 예정)" : 다음에 할 수업이 몇 회차인지 함께 보여 줍니다. */
/* 학생 화면 요약: 수업 차수 · 보강 예정 · 지각 · 다음 수업 */
function stuStats(st, ym) { var pl = planFor(st.id, ym), ss = monthSessions(st.id, ym), c = counts(ss), used = c.done + (c.pending || 0);
  var owed = ss.filter(function (x) { if (x.status !== '사전결석' || x.kind === '자습') return false; var mp = markParts(markOf(x)); return !((mp.base === '휴강' || mp.base === '기타') && !mp.mk) || !!x.makeupDate; });
  var noDate = owed.filter(function (x) { return !x.makeupDate; }), set = owed.filter(function (x) { return x.makeupDate && !(getSess(x.makeupDate, st.id) && /출석|지각/.test(getSess(x.makeupDate, st.id).status || '')); });
  var absent = ss.filter(function (x) { return x.status === '당일결석'; }).length, nx = nextClass(st.id);
  function tile(lab, big, sub, cls) { return h('div', { class: 'tile' + (cls ? ' ' + cls : '') }, h('span', { class: 'small' }, lab), h('b', null, big), sub ? h('span', { class: 'small' }, sub) : null); }
  return h('div', { class: 'tiles four stustat' },
    tile('수업 차수', c.done + ' / ' + pl.count + '회', used >= pl.count ? '이번 회차 완료' : '다음 ' + (used + 1) + '회차' + (c.pending ? ' · 확정 전 ' + c.pending : '')),
    tile('보강 예정', (noDate.length + set.length) + '회', noDate.length || set.length ? [noDate.length ? '날짜 미정 ' + noDate.length : '', set.length ? set.map(function (x) { return dayLabel(x.makeupDate); }).join(', ') : ''].filter(Boolean).join(' · ') : '없음', noDate.length ? 'warn' : ''),
    tile('지각 · 결석', c.late + ' · ' + absent + '회', (c.extra ? '추가 수업(보충) ' + c.extra + '회' : '') || (c.self ? '자습 ' + c.self + '회' : '')),
    tile('다음 수업', nx ? dayLabel(nx.date) : '없음', nx ? (nx.time || '') + (isMakeupDate(st.id, nx.date) ? ' 보강' : '') : ''),
    h('div', { class: 'small stuper' }, (pl.billing === 'month' ? (+ym.slice(5)) + '월' : '이번 회차 ' + cycleRange(st.id, ym)) + (pl.billing === 'month' ? '' : ' · 남은 수업 ' + Math.max(0, pl.count - used) + '회'))); }
function cycleText(c, pl) { var used = c.done + (c.pending || 0), bits = [];
  bits.push(used >= pl.count ? '회차 완료' : (used + 1) + '회차 예정'); if (c.pending) bits.push('확정 전 ' + c.pending + '회');
  return '이번 회차 ' + c.done + ' / ' + pl.count + '회 (' + bits.join(' · ') + ')'; }
function dueCell(st) { var d = payDue(st.id); if (!d) return null;
  return h('div', { class: 'col' }, h('span', { class: 'chip warn' }, '결제 안내 중' + (d.next && !d.started ? ' · 다음 수업 ' + dayLabel(d.next.date) : '')), payBox(st, d.ym, cycleName(st.id, d.ym))); }
/* ---------- 등록 동의 (수업료 반환 기준표 · 개인정보 활용 동의서) ----------
   원장님이 학생에게 '등록 동의 받기'를 켜 두면, 학부모가 앱에서 두 가지를 확인하고 동의해야 자녀 화면이 열립니다.
   문구는 "설정 > 등록 동의서"에서 고칠 수 있습니다. */
var ENROLL_DEFAULT = [
  { id: 'refund', title: '수업료 반환 기준표', body: '「학원의 설립·운영 및 과외교습에 관한 법률 시행령」 제18조 및 별표 4의 교습비등 반환기준에 따릅니다.\n\n1. 학원이 교습을 할 수 없거나 교습 장소를 제공할 수 없게 된 경우: 이미 납부한 교습비를 일할 계산한 금액을 반환합니다.\n\n2. 학습자가 본인의 의사로 수강을 포기한 경우 (교습기간이 1개월 이내일 때)\n· 교습 시작 전: 이미 납부한 교습비 전액\n· 총 교습시간의 1/3 경과 전: 이미 납부한 교습비의 2/3\n· 총 교습시간의 1/2 경과 전: 이미 납부한 교습비의 1/2\n· 총 교습시간의 1/2 경과 후: 반환하지 않음\n\n3. 교습기간이 1개월을 넘는 경우: 반환 사유가 생긴 달의 반환 대상 교습비(위 2번 기준으로 계산한 금액)와 나머지 달의 교습비 전액을 합한 금액을 반환합니다.\n\n반환 사유가 생긴 날부터 5일 이내에 반환합니다.' },
  { id: 'privacy', title: '개인정보 활용 동의서', body: '1. 수집 항목: 학생 이름, 학교, 학생 · 보호자 휴대폰 번호, 출결 기록, 수업 · 테스트 기록, 수강료 납부 기록\n2. 이용 목적: 수업 관리, 출결 · 학습 상황 안내, 수강료 안내, 학부모 상담과 연락\n3. 보유 기간: 재원 기간과 퇴원 후 1년 (법령에서 따로 정한 경우 그 기간)\n4. 동의를 거부할 수 있으며, 거부하면 등록과 앱 이용이 어렵습니다.\n\n만 14세 미만 학생의 개인정보는 법정대리인(보호자)이 동의합니다.' }
];
function enrollDocs() { var saved = S.settings.enrollDocs || {}; return ENROLL_DEFAULT.map(function (d) { return { id: d.id, title: d.title, body: typeof saved[d.id] === 'string' && saved[d.id].trim() ? saved[d.id] : d.body }; }); }
function consentOf(sid) { var l = (S.consents || []).filter(function (c) { return c.sid === sid; }); l.sort(function (a, b) { return String(b.at || '').localeCompare(String(a.at || '')); }); return l[0] || null; }
function needConsent(st) { return !!(st && st.consentReq && !consentOf(st.id)); }
function enrollFacts(st, id) { /* 학생별로 자동으로 채워지는 내용 */
  var ym = cycleYmOf(st.id, today()), pl = planFor(st.id, ym);
  if (id === 'fee') return ['학생: ' + st.name, '수강료: ' + (feeItem(pl) ? feeItem(pl).name + ' · ' : '월 ' + pl.count + '회 · ') + (planFee(pl) || '금액은 학원에서 따로 안내'), '결제 기준: ' + (pl.billing === 'month' ? '매월 1일 결제' : '회차 기준 결제 (회차 시작일 ' + dayLabel(pl.cycleStart) + ')')];
  if (id === 'time') return ['수업 요일 · 시간: ' + daysLabel(pl), '한 달 수업 횟수: ' + pl.count + '회'];
  return [];
}
function consentCard(st, preview) {
  var docs = enrollDocs(), boxes = {}, who = h('input', { type: 'text', value: (!preview && ME && ME.role === 'parent' && ME.name ? String(ME.name).replace(/ ?학부모$/, '') : ''), placeholder: '예: 홍길동' });
  function submit(e) { e.preventDefault(); if (preview || UI.busy) return;
    var miss = docs.filter(function (d) { return !boxes[d.id].checked; });
    if (miss.length) { toast('"' + miss[0].title + '" 항목을 확인하고 동의해 주세요.'); return; }
    if (!who.value.trim()) { toast('동의하는 분의 성함을 적어 주세요.'); return; }
    UI.busy = true;
    var rec = { who: who.value.trim(), items: docs.map(function (d) { return d.title; }), snapshot: docs.map(function (d) { return { title: d.title, facts: enrollFacts(st, d.id), body: d.body }; }) };
    API.saveConsent(st.id, rec).then(function () { UI.busy = false; S.consents = (S.consents || []).concat([{ sid: st.id, who: rec.who, items: rec.items, snapshot: rec.snapshot, at: new Date().toISOString() }]); toast(st.name + ' 학생 등록이 완료되었습니다.'); render(true); }, function (x) { UI.busy = false; fail(x); });
  }
  return h('form', { class: 'card consent', onsubmit: submit }, h('h2', null, st.name + ' 학생 등록 동의'),
    h('div', { class: 'note' }, '아래 두 가지(수업료 반환 기준표, 개인정보 활용 동의서)를 확인하고 동의해 주셔야 등록이 완료됩니다. 동의 전에는 수업 내용 화면이 열리지 않습니다.'),
    docs.map(function (d) { var box = h('input', { type: 'checkbox', disabled: preview ? 'disabled' : null }); boxes[d.id] = box; var facts = enrollFacts(st, d.id);
      return h('div', { class: 'doc' }, h('h3', null, d.title), facts.length ? h('ul', { class: 'facts' }, facts.map(function (t) { return h('li', null, t); })) : null, h('div', { class: 'docbody' }, d.body),
        h('label', { class: 'chk agree' }, box, '"' + d.title + '" 내용을 확인했고 동의합니다.')); }),
    field('동의하는 분 성함 (보호자)', who),
    preview ? h('p', { class: 'small' }, '원장님 미리보기입니다. 학부모 화면에서는 체크하고 동의할 수 있습니다.') : h('button', { type: 'submit', class: 'btn pri big' }, '동의하고 등록 완료'),
    h('p', { class: 'small' }, '동의한 날짜와 내용은 학원에 기록으로 남습니다. 궁금한 점은 ' + (C.PHONE || '학원') + ' 으로 문의해 주세요.'));
}
function consentAdmin(st) { /* 원장님: 등록 동의 요청 · 상태 · 기록 */
  var c = consentOf(st.id);
  function setReq(v) { var d = Object.assign({}, st, { consentReq: v }); API.saveStudent(st.id, d).then(function () { S.students.set(st.id, d); toast(v ? '등록 동의 받기를 켰습니다. 학부모가 앱에서 동의해야 화면이 열립니다.' : '등록 동의 받기를 껐습니다.'); render(true); }, fail); }
  var linked = (S.guardians || []).filter(function (g) { return g.student_id === st.id; }).length;
  return [h('div', { class: 'card' }, h('h2', null, '등록 동의'),
      h('p', null, c ? '동의 완료 · ' + dayLabel(kstDate(c.at)) + ' · ' + (c.who || '') : st.consentReq ? '동의 대기 중입니다. 학부모가 가입 신청 때 한 동의는, 승인 후 처음 앱에 들어올 때 이곳에 기록됩니다.' : '등록 동의를 받지 않는 학생입니다.'),
      !c && st.consentReq && !linked ? h('div', { class: 'note' }, '아직 연결된 학부모 계정이 없습니다. 학부모가 앱에서 가입 신청을 하면 "신청함"에서 승인하고 이 학생과 연결해 주세요.') : null,
      h('div', { class: 'row' },
        c ? null : h('button', { type: 'button', class: 'btn' + (st.consentReq ? '' : ' pri'), onclick: function () { setReq(!st.consentReq); } }, st.consentReq ? '동의 받기 끄기' : '등록 동의 받기 켜기'),
        !c && st.consentReq && linked && API.sendPush ? h('button', { type: 'button', class: 'btn pri', onclick: function () { API.sendPush({ title: C.APP_NAME + ' 등록 동의 안내', body: st.name + ' 학생 등록을 위해 앱에서 수업료 반환 기준표와 개인정보 활용 동의서를 확인해 주세요.', student_ids: [st.id] }).then(function (r) { pushResult(r, '등록 동의 안내'); }, fail); } }, '동의 요청 알림 보내기') : null,
        c ? h('button', { type: 'button', class: 'btn', onclick: function () { if (UI.delId !== 'cons' + st.id) { UI.delId = 'cons' + st.id; toast('한 번 더 누르면 동의 기록을 지우고 다시 받습니다.'); return; } UI.delId = ''; API.deleteConsents(st.id).then(function () { S.consents = (S.consents || []).filter(function (x) { return x.sid !== st.id; }); var d = Object.assign({}, st, { consentReq: true }); return API.saveStudent(st.id, d).then(function () { S.students.set(st.id, d); toast('동의 기록을 지웠습니다. 학부모가 다시 동의해야 합니다.'); render(true); }); }, fail); } }, '동의 다시 받기 (내용이 바뀐 경우)') : null),
      h('p', { class: 'small' }, '동의서 문구는 "설정 > 등록 동의서"에서 고칩니다.')),
    c ? h('div', { class: 'card' }, h('h2', null, '동의한 내용 (' + dayLabel(kstDate(c.at)) + ')'), (c.snapshot || []).map(function (d) { return h('div', { class: 'doc' }, h('h3', null, d.title), (d.facts || []).length ? h('ul', { class: 'facts' }, d.facts.map(function (t) { return h('li', null, t); })) : null, h('div', { class: 'docbody' }, d.body || '')); }))
      : consentCard(st, true)];
}
function studentForm(ed) {
  var pre = !ed && UI.prefill ? UI.prefill : null, v = ed || pre || {}, editId = ed ? ed.id : '';
  var creq = h('input', { type: 'checkbox', checked: ed ? !!ed.consentReq : true });
  var name = h('input', { type: 'text', value: v.name || '' }), school = h('input', { type: 'text', value: v.school || '', placeholder: '예: ○○중학교' }),
    sp = h('input', { type: 'tel', inputmode: 'numeric', value: v.sPhone ? fmtPhone(v.sPhone) : '', placeholder: '01012345678' }),
    gp = h('input', { type: 'tel', inputmode: 'numeric', value: v.gPhone ? fmtPhone(v.gPhone) : '', placeholder: '01012345678' }),
    rel = h('select', null, [['모', '어머니'], ['부', '아버지']].map(function (r) { var o = h('option', { value: r[0] }, r[1]); if ((v.gRel || '모') === r[0]) o.selected = true; return o; })),
    code = h('input', { type: 'text', inputmode: 'numeric', maxlength: '4', value: v.code || '', placeholder: '비우면 휴대폰 끝 4자리' }),
    swap = h('input', { type: 'checkbox' }),
    tsel = teacherSelect(v.teacher || ''),
    klass = h('select', null, [h('option', { value: '' }, '반 없음 (개인 스케줄)')].concat((S.settings.classes || []).map(function (c) { var o = h('option', { value: c.id }, c.name); if (v.klass === c.id) o.selected = true; return o; })));
  function submit(e) { e.preventDefault(); if (UI.busy) return;
    var nm = name.value.trim(), spd = API.digits(sp.value), gpd = API.digits(gp.value), c = code.value.trim() || (spd.length >= 4 ? spd.slice(-4) : (gpd.length >= 4 ? gpd.slice(-4) : '')), er = '';
    if (ed && swap.checked) { if (spd.length >= 4) c = spd.slice(-4); else { UI.formErr = '학생 휴대폰 번호를 먼저 입력해 주세요.'; render(true); return; } }
    if (!nm) er = '이름을 입력해 주세요.';
    else if (!/^\d{4}$/.test(c)) er = '출결번호 4자리를 입력해 주세요. 휴대폰 번호를 넣으면 끝 4자리가 기본으로 들어갑니다.';
    else if (codeUsed(c, editId)) er = '출결번호 ' + c + ' 은(는) 다른 학생이 쓰고 있습니다. 출결번호 칸에 다른 4자리를 직접 지정해 주세요.';
    if (er) { UI.formErr = er; render(true); return; }
    var data = { name: nm, school: school.value.trim(), sPhone: spd, gPhone: gpd, gRel: rel.value, klass: klass.value, teacher: tsel.value, code: c, codeSrc: spd.slice(-4) === c ? '학생 휴대폰' : '직접 지정', consentReq: creq.checked };
    UI.busy = true;
    API.saveStudent(editId || null, data).then(function (id) { data.id = id; S.students.set(id, data); UI.busy = false; UI.formErr = ''; UI.addStudent = false;
      if (pre && pre.consultId) { var cc = (S.consults || []).filter(function (x) { return x.id === pre.consultId; })[0]; if (cc) { var rr = Object.assign({}, cc.record || {}, { studentId: id }); if (!rr.result) rr.result = '등록 예정'; cc.record = rr; API.consultUpdate(cc.id, { record: rr }).catch(function () {}); } }
      UI.prefill = null;
      toast(nm + ' 학생 저장 완료 · 출결번호 ' + c + (data.consentReq && !editId ? ' · 학부모 등록 동의가 필요합니다' : '')); go('student', { planId: id, stSec: '' }); },
      function (x) { UI.busy = false; UI.formErr = x.message; render(true); }); }
  return h('form', { class: 'card', onsubmit: submit }, h('h2', null, ed ? '기본 정보' : '학생 추가'),
    pre ? h('div', { class: 'note' }, '상담 신청 내용에서 이름과 연락처를 가져왔습니다. 확인하고 저장해 주세요.') : null,
    UI.formErr ? h('div', { class: 'note', role: 'alert' }, UI.formErr) : null,
    field('이름', name), field('학교', school), field('학생 휴대폰 번호', sp),
    h('div', { class: 'row' }, field('대표 휴대폰 번호', gp), field('대표 번호 주인', rel)),
    h('div', { class: 'row' }, field('출결번호 4자리', code), field('반', klass)),
    ed ? h('label', { class: 'chk' }, swap, '출결번호를 학생 휴대폰 끝 4자리로 바꾸기 (체크하고 저장)') : null,
    h('label', { class: 'chk' }, creq, '등록 동의 받기 (학부모가 앱에서 수업료 반환 기준표 · 개인정보 활용 동의서에 동의해야 등록 완료)'),
    teachers().length ? field('담당 선생님 (반이 없는 학생용 · 반 학생은 반의 담당을 따릅니다)', tsel) : null,
    h('p', { class: 'small' }, '출결번호는 학생 휴대폰 끝 4자리가 기본이고, 학생 번호가 없으면 대표(어머니) 휴대폰 끝 4자리로 정해집니다. 나중에 학생 번호를 넣고 위 칸에 체크하면 학생 번호 끝 4자리로 바뀝니다. 다른 학생과 겹치면 직접 지정해 주세요. 반을 고르면 반의 수업 요일·시각을 따릅니다.'),
    h('div', { class: 'row' }, h('button', { type: 'submit', class: 'btn pri' }, ed ? '저장' : '학생 등록'), !ed ? h('button', { type: 'button', class: 'btn', onclick: function () { UI.addStudent = false; UI.formErr = ''; render(true); } }, '취소') : null));
}
function leftView() {
  var list = leftList(), back = backBar('학생', function () { UI.leftView = false; UI.delId = ''; render(true); window.scrollTo(0, 0); }, '퇴원 학생');
  if (!list.length) return [back, h('div', { class: 'card' }, h('h2', null, '퇴원 학생이 없습니다'), h('p', { class: 'small' }, '학생 화면의 "퇴원 처리"를 누르면 여기로 옮겨집니다.'))];
  return [back, h('div', { class: 'card' }, h('h2', null, '퇴원 학생 ' + list.length + '명'),
      h('p', { class: 'small' }, '퇴원 처리한 학생의 기록을 보관하는 곳입니다. 수업 · 수업료 · 학부모 화면에는 나오지 않습니다. "완전 삭제"를 하면 출석 · 수업 기록 · 스케줄 · 수업료 납부 · 시험지 · 등록 동의까지 서버에서 모두 지워지고 되돌릴 수 없습니다. 지우기 전에 백업 파일을 받아 두세요.'),
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', 'data-nobackup': '1', onclick: function () { exportDetail(true); render(true); } }, '삭제 전 백업 파일 받기')))]
    .concat(list.map(function (st) { var all = []; S.sessions.forEach(function (v) { if (v.sid === st.id && v.status) all.push(v); }); all.sort(function (a, b) { return a.date < b.date ? -1 : 1; });
      var att = all.filter(function (v) { return v.status === '출석' || v.status === '지각'; }), f = firstPlanYm(st.id), unpaid = 0, paidN = 0;
      if (f) { var lastYm = cycleYmOf(st.id, leftMap()[st.id]); for (var m = f, g = 0; m <= lastYm && g < 60; m = ymAdd(m, 1), g++) { if (isPaid(st.id, m)) paidN++; else if (monthSessions(st.id, m).length) unpaid++; } }
      var pl = f ? planFor(st.id, cycleYmOf(st.id, leftMap()[st.id])) : null, arm = UI.delId === 'left' + st.id;
      return h('div', { class: 'card leftcard' }, h('div', { class: 'between' }, h('h2', null, st.name + (st.school ? ' · ' + sch(st) : '')), h('span', { class: 'chip mute' }, '퇴원 ' + dayLabel(leftMap()[st.id]))),
        h('div', { class: 'meta' }, [st.sPhone ? '학생 ' + fmtPhone(st.sPhone) : '', st.gPhone ? (st.gRel === '부' ? '아버지 ' : '어머니 ') + fmtPhone(st.gPhone) : '', pl && pl.courses.length ? '과정 ' + pl.courses.map(function (c) { return c.name; }).filter(Boolean).join(', ') : '', pl ? daysLabel(pl) : ''].filter(Boolean).map(function (t) { return h('span', null, t); })),
        h('div', { class: 'meta' }, [f ? '첫 회차 시작 ' + dayLabel(effStart(st.id, f)) : '스케줄 없음', '출석 ' + att.length + '회', att.length ? '마지막 출석 ' + dayLabel(att[att.length - 1].date) : '', '납부 확인 ' + paidN + '회차', unpaid ? '미납 ' + unpaid + '회차' : ''].filter(Boolean).map(function (t) { return h('span', null, t); })),
        arm ? h('div', { class: 'note warnbox' }, h('b', null, st.name + ' 학생의 모든 기록을 완전히 삭제합니다.'), h('div', { class: 'small' }, '출석 · 수업 기록 ' + all.length + '건, 스케줄, 수업료 납부, 시험지, 등록 동의가 서버에서 지워지고 되돌릴 수 없습니다. 연결된 학부모 계정에서도 이 학생이 사라집니다.'),
          h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn danger', 'data-nobackup': '1', onclick: function () { if (UI.busy) return; UI.busy = true; API.deleteStudent(st.id).then(function () { UI.busy = false; UI.delId = ''; S.students.delete(st.id); var kill = []; S.sessions.forEach(function (v, k) { if (v.sid === st.id) kill.push(k); }); kill.forEach(function (k) { S.sessions.delete(k); }); setLeft(st.id, '', ''); toast(st.name + ' 학생의 기록을 완전히 삭제했습니다.'); render(true); }, function (x) { UI.busy = false; fail(x); }); } }, '네, 완전히 삭제합니다'),
            h('button', { type: 'button', class: 'btn', onclick: function () { UI.delId = ''; render(true); } }, '취소'))) :
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn sm', onclick: function () { go('student', { planId: st.id, stSec: '', calSel: '' }); } }, '기록 자세히 보기'),
          h('button', { type: 'button', class: 'btn sm', onclick: function () { setLeft(st.id, '', st.name + ' 학생을 다시 등록 상태로 돌렸습니다.'); render(true); } }, '재등록 (퇴원 취소)'),
          h('button', { type: 'button', class: 'btn sm danger', onclick: function () { UI.delId = 'left' + st.id; render(true); } }, '완전 삭제'))); }));
}
function viewStudents() {
  var list = studentList();
  if (isAdmin() && UI.leftView) return leftView();
  var leftBtn = isAdmin() && leftList().length ? h('button', { type: 'button', class: 'btn big pick leftbtn', onclick: function () { UI.leftView = true; UI.delId = ''; render(true); window.scrollTo(0, 0); } }, h('span', { class: 'sl' }, '퇴원 학생 ' + leftList().length + '명'), h('span', { class: 'small' }, '기록 보기 · 재등록 · 완전 삭제')) : null;
  if (isTeacher()) { if (!list.length) return [emptyStudents()]; }
  else if (UI.addStudent || !list.length) return [list.length ? null : h('p', { class: 'small' }, '아직 등록된 학생이 없습니다. 첫 학생을 등록해 주세요.'), studentForm(null), UI.addStudent ? null : leftBtn];
  return [h('div', { class: 'between' }, h('b', null, (isTeacher() ? '담당 학생 ' : '학생 ') + list.length + '명'), isAdmin() ? h('button', { type: 'button', class: 'btn pri', onclick: function () { UI.addStudent = true; UI.formErr = ''; render(true); } }, '+ 학생 추가') : null),
    h('div', { class: 'col' }, list.map(function (st) { var ym = cycleYmOf(st.id, today()), pl = planFor(st.id, ym);
      return h('button', { type: 'button', class: 'btn big pick', onclick: function () { go('student', { planId: st.id, stSec: '', calSel: '' }); } },
        h('span', { class: 'sl' }, st.name, levelChip(levelOf(st.id, ym)), isAdmin() && payDue(st.id) ? h('span', { class: 'chip warn' }, '결제 안내') : null, paidChip(st)),
        h('span', { class: 'small' }, [sch(st), pl.cls ? pl.cls.name : '', daysLabel(pl)].filter(Boolean).join(' · '))); })), leftBtn];
}
function viewStudent() {
  var st = S.students.get(UI.planId); if (!st) return viewStudents();
  var cym = cycleYmOf(st.id, today()), pl = planFor(st.id, cym), c = counts(monthSessions(st.id, cym)), sec = UI.stSec || '';
  var parents = S.guardians.filter(function (g) { return g.student_id === st.id; }).map(function (g) { var m = S.members.filter(function (x) { return x.id === g.member_id; })[0]; return m ? m.name : ''; }).filter(Boolean).join(', ');
  function open(k) { return function () { UI.stSec = k; UI.formErr = ''; UI.delId = ''; UI.calSel = ''; render(true); window.scrollTo(0, 0); }; }
  if (isTeacher()) { /* 선생님: 연락처와 수업료 없이 수업 달력과 과정만 봅니다. */
    if (sec === 'cal') { var tp = planParts(st); return [backBar(st.name, open(''), '수업 달력'), tp.month, tp.cal]; }
    if (sec === 'report') return [backBar(st.name, open(''), '월말 종합 의견'), reportForm(st)];
    return [h('div', { class: 'card hero lv-' + (levelOf(st.id, cym) || '') }, h('h2', null, st.name + ' 학생' + (st.school ? ' · ' + sch(st) : '')),
        h('div', { class: 'meta' }, [pl.cls ? pl.cls.name : '', daysLabel(pl), cycleText(c, pl)].filter(Boolean).map(function (t) { return h('span', null, t); })), stuStats(st, cym)),
      h('div', { class: 'card' }, h('h2', null, '과정과 교재'), pl.courses.length ? h('ul', { class: 'sess' }, pl.courses.map(function (co) { return h('li', null, h('b', null, co.name || ''), h('span', { class: 'small' }, [co.book1, co.book2, co.book3].filter(Boolean).join(' · ') + (co.progress != null && co.progress !== '' ? ' · 진도율 ' + co.progress + '%' : ''))); })) : h('p', { class: 'small' }, '등록된 과정이 없습니다.')),
      h('div', { class: 'hub' }, hubBtn('오늘 수업 기록', '출석, 진도, 태도, 과제, 의견, 시험지', 0, function () { go('today', { date: today(), openSid: st.id, pickSid: st.id, showOff: true }); }), hubBtn('수업 달력', '출석 기록 보기 · 보강일 지정', 0, open('cal')), hubBtn('월말 종합 의견', '학부모에게 보이는 한 달 총평', 0, open('report')))]; }
  if (!sec) return [h('div', { class: 'card hero lv-' + (levelOf(st.id, cym) || '') }, h('h2', { class: 'between herohead' }, h('span', null, st.name + ' 학생' + (st.school ? ' · ' + sch(st) : '')), paidChip(st)),
      LEVEL_NAME[levelOf(st.id, cym)] ? h('div', null, h('span', { class: 'lvtag' }, LEVEL_NAME[levelOf(st.id, cym)])) : null,
      h('div', { class: 'meta' }, [pl.cls ? pl.cls.name : '', daysLabel(pl), cycleText(c, pl), '출결번호 ' + (st.code || '없음')].filter(Boolean).map(function (t) { return h('span', null, t); })),
      h('div', { class: 'meta' }, [st.sPhone ? '학생 ' + fmtPhone(st.sPhone) : '', st.gPhone ? (st.gRel === '부' ? '아버지 ' : '어머니 ') + fmtPhone(st.gPhone) : '', '학부모 계정 ' + (parents || '없음')].filter(Boolean).map(function (t) { return h('span', null, t); })),
      stuStats(st, cym),
      isAdmin() ? S.guardians.filter(function (g) { return g.student_id === st.id; }).map(function (g) { var m = S.members.filter(function (x) { return x.id === g.member_id; })[0]; return m ? h('div', { class: 'parentapp' }, h('span', { class: 'small' }, m.name), memberApp(m)) : null; }) : null),
    payNote(st, true),
    stuOverview(st),
    h('div', { class: 'hub two' },
      hubBtn('오늘 수업 기록', '출석, 진도, 태도, 의견', 0, function () { go('today', { date: today(), openSid: st.id, pickSid: st.id, showOff: true }); }),
      hubBtn('수업 달력', '보강 · 테스트일 지정', 0, open('cal')),
      hubBtn('교재', (function () { var cs = (planFor(st.id, cycleYmOf(st.id, today())).courses || []).filter(function (c) { return c && c.name; }); return cs.length ? cs.map(function (c) { return c.name + (c.books && c.books.length ? ': ' + c.books.join(', ') : ''); }).join(' / ') : '과정 · 교재 고르기'; })(), 0, open('book')),
      hubBtn('스케줄 · 교재', '요일, 시각, 과정, 진도율', 0, open('plan')),
      hubBtn('휴원 기간', leaveList(st.id).filter(function (b) { return b.to >= today(); }).length ? leaveList(st.id).filter(function (b) { return b.to >= today(); }).map(leaveLabel).slice(0, 2).join(' · ') : '휴가 · 일정 기간 쉬는 날 지정', 0, open('leave')),
      hubBtn('요일 · 시간 변경', pl.alt ? (+pl.alt.from.slice(5, 7)) + '/' + (+pl.alt.from.slice(8)) + '부터 ' + listLabel(pl.alt.dayList) : '회차 중간에 요일 · 시각 바꾸기 (회차는 이어짐)', 0, open('chg')),
      hubBtn('수업료', isPaid(st.id, cym) ? '이번 회차 납부 확인' : '이번 회차 미납', payDue(st.id) ? 1 : 0, open('fee')),
      hubBtn('등록 동의', consentOf(st.id) ? '동의 완료 · ' + dayLabel(kstDate(consentOf(st.id).at)) : st.consentReq ? '동의 대기 중' : '받지 않음', needConsent(st) ? 1 : 0, open('agree')),
      hubBtn('기본 정보', '연락처, 출결번호, 반', 0, open('info')),
      hubBtn('학부모 화면', '학부모에게 보이는 모습', 0, function () { go('parent', { parentId: st.id, month: today().slice(0, 7), fromStudent: true }); }),
      hubBtn('월말 종합 의견', '학부모에게 보이는 한 달 총평', 0, open('report')),
      isLeft(st.id) ? hubBtn('퇴원 학생 목록으로', '퇴원 ' + dayLabel(leftMap()[st.id]) + ' · 재등록 · 완전 삭제', 0, function () { go('students', { planId: '', stSec: '', leftView: true }); }) : hubBtn('퇴원 처리', '기록은 보관하고 수업 목록에서 뺍니다', 0, open('del')))];
  var back = backBar(st.name, open(''), ({ cal: '수업 달력', book: '교재', plan: '스케줄 · 교재', chg: '요일 · 시간 변경', leave: '휴원 기간', agree: '등록 동의', fee: '수업료', info: '기본 정보', del: '퇴원 처리', report: '월말 종합 의견' })[sec]);
  if (sec === 'report') return [back, reportForm(st)];
  if (sec === 'info') return [back, studentForm(st)];
  if (sec === 'leave') { var lvName = h('input', { type: 'text', maxlength: '12', placeholder: '예: 가족 여행, 휴가, 휴원' }), lvFrom = h('input', { type: 'date' }), lvTo = h('input', { type: 'date' }), lvs = leaveList(st.id);
    var lvDays = function (a, b) { var x = a.split('-'), y = b.split('-'); return Math.round((new Date(+y[0], +y[1] - 1, +y[2]) - new Date(+x[0], +x[1] - 1, +x[2])) / 86400000) + 1; };
    return [back, h('div', { class: 'card' }, h('h2', null, st.name + ' 학생 휴원 기간'),
      h('p', { class: 'small' }, '이 학생만 쉬는 기간입니다. 그 기간은 수업일과 회차에서 빠지고, 끝난 뒤 첫 수업일부터 회차가 이어집니다. 학부모 달력에도 표시됩니다. 모든 학생이 함께 쉬는 방학은 "설정 > 방학 · 휴원 기간"에서 넣습니다.'),
      lvs.length ? h('ul', { class: 'list brklist' }, lvs.map(function (b) { return h('li', null, h('div', { class: 'between' }, h('span', null, h('b', null, leaveName(b)), ' ' + dayLabel(b.from) + ' ~ ' + dayLabel(b.to) + ' · ' + lvDays(b.from, b.to) + '일' + (b.to < today() ? ' (지남)' : '')),
        h('button', { type: 'button', class: 'btn sm', onclick: function () { setLeave(st.id, b, false); toast(leaveName(b) + ' 기간을 지웠습니다. 수업일이 원래대로 돌아갑니다.'); render(true); } }, '지우기'))); })) : h('p', { class: 'small' }, '정해 둔 휴원 기간이 없습니다.'),
      h('form', { class: 'editor', onsubmit: function (e) { e.preventDefault();
          if (!lvFrom.value || !lvTo.value) { toast('시작일과 마지막 날을 정해 주세요.'); return; }
          if (lvTo.value < lvFrom.value) { toast('마지막 날이 시작일보다 앞입니다.'); return; }
          if (lvDays(lvFrom.value, lvTo.value) > 92) { toast('한 번에 92일(약 3개월)까지 넣을 수 있습니다.'); return; }
          if (leaveList(st.id).some(function (x) { return x.from === lvFrom.value && x.to === lvTo.value; })) { toast('같은 기간이 이미 있습니다.'); return; }
          var nb = { from: lvFrom.value, to: lvTo.value, name: lvName.value.trim() || '휴원' }; setLeave(st.id, nb, true);
          loadMonth(nb.to.slice(0, 7)).catch(function () {}); toast(st.name + ' 학생 ' + leaveLabel(nb) + ' 기간을 넣었습니다.'); render(true); } },
        h('h3', null, '기간 추가'), h('div', { class: 'row' }, field('이름', lvName), field('시작일', lvFrom), field('마지막 날 (이날까지 쉼)', lvTo)),
        h('div', { class: 'row' }, h('button', { type: 'submit', class: 'btn pri' }, '기간 추가'))),
      h('p', { class: 'small' }, '이미 출석 기록이 있는 날은 기록이 그대로 남습니다. 휴원 때문에 다음 회차 시작일 전까지 정해진 횟수가 다 들어가지 않으면, 수업 달력에 몇 회가 남는지 안내가 나옵니다. 그때는 수업료 화면에서 다음 회차 시작일을 늦추면 됩니다.'))]; }
  if (sec === 'agree') return [back].concat(consentAdmin(st));
  if (sec === 'fee') return [back, h('div', { class: 'card' }, h('h2', null, '수업료'),
    h('p', null, (pl.billing === 'month' ? '매월 1일 결제' : '회차 기준 결제 · ' + dayLabel(pl.cycleStart) + ' 시작') + ' · 월 ' + pl.count + '회' + (feeItem(pl) ? ' · ' + feeItem(pl).name : '') + (planFee(pl) ? ' · ' + planFee(pl) : '')),
    h('p', { class: 'small' }, '이번 회차 수업 ' + c.done + ' / ' + pl.count + '회'), payBox(st, cym, cycleName(st.id, cym)), dueCell(st),
    h('p', { class: 'small' }, '결제 기준과 횟수는 "스케줄 · 교재"에서 바꿉니다.'))];
  if (sec === 'del') { var lvDate = h('input', { type: 'date', value: today(), max: today() });
    return [back, h('div', { class: 'card' }, h('h2', null, st.name + ' 학생 퇴원 처리'),
      h('p', null, '퇴원 처리하면 오늘 수업 · 수업료 · 학생 목록 · 학부모 화면에서 빠집니다. 출석 · 수업 기록 · 수업료 납부 기록은 지워지지 않고 "학생 > 퇴원 학생"에 보관됩니다.'),
      h('p', { class: 'small' }, '기록까지 완전히 지우려면 퇴원 처리 뒤 "퇴원 학생" 목록에서 "완전 삭제"를 누르면 됩니다. 언제든 "재등록"으로 되돌릴 수 있습니다. 출결 패드의 출결번호는 퇴원 뒤에도 서버에 남아 있으니, 다시 쓰지 않게 하려면 기본 정보에서 번호를 바꿔 주세요.'),
      h('div', { class: 'row' }, field('퇴원일', lvDate)),
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn pri', onclick: function () { var d = lvDate.value || today(); setLeft(st.id, d, st.name + ' 학생을 퇴원 처리했습니다.'); go('students', { planId: '', stSec: '', leftView: true }); } }, '퇴원 처리'),
        h('button', { type: 'button', class: 'btn', onclick: open('') }, '취소')))]; }
  var parts = planParts(st);
  if (sec === 'book') return [back, h('div', { class: 'card' }, h('h2', null, st.name + ' 학생 교재'),
    h('p', { class: 'small' }, '과정과 교재를 고르고 저장하면 바로 적용됩니다. 교재 칸을 누르면 등록된 교재 목록이 나옵니다.'),
    h('datalist', { id: 'dl-courses2' }, courseList().map(function (x) { return h('option', { value: x }); })), h('datalist', { id: 'dl-books2' }, bookList().map(function (x) { return h('option', { value: x }); })),
    stuBookRow(st, true))];
  return sec === 'cal' ? [back, parts.month, parts.cal] : sec === 'chg' ? [back, parts.month, parts.change, parts.cal] : [back, parts.month, parts.form, isAdmin() ? diagCard(st) : null];
}

/* ---------- 앱 알림(푸시) ---------- */
function pushCheck() { if (!API.pushSupported || UI.pushChecked) return; UI.pushChecked = true; API.pushState().then(function (v) { UI.pushState = v; render(); }, function () { UI.pushState = 'unsupported'; }); }
function pushCard() { /* 학부모 화면 맨 위: 아직 알림을 켜지 않은 기기에만 보입니다. */
  if (!API.pushSupported) return null; pushCheck(); var v = UI.pushState;
  if (v === 'on' || !v) return null;
  if (v === 'unsupported') return (/iPhone|iPad/.test(navigator.userAgent) && C.VAPID_PUBLIC_KEY) ? h('p', { class: 'small' }, '수업료 안내와 공지를 알림으로 받으려면, 사파리의 공유 버튼에서 "홈 화면에 추가"로 앱을 설치한 뒤 그 앱에서 열어 주세요.') : null;
  if (v === 'denied') return h('p', { class: 'small' }, '이 앱의 알림이 꺼져 있습니다. 수업료 안내와 공지를 받으려면 휴대폰 설정에서 알림을 켜 주세요.');
  return h('div', { class: 'card pushcard' }, h('div', { class: 'between' }, h('div', null, h('b', null, '앱 알림 받기'), h('div', { class: 'small' }, '등원 · 하원, 수업료 결제 안내, 학원 공지를 알림으로 받습니다.')),
    h('button', { type: 'button', class: 'btn pri sm', onclick: function () { if (UI.busy) return; UI.busy = true; API.pushSubscribe().then(function () { UI.busy = false; UI.pushState = 'on'; toast('앱 알림을 켰습니다.'); render(true); }, function (e) { UI.busy = false; UI.pushChecked = false; fail(e); render(true); }); } }, '알림 켜기')));
}
function attendToggle() { /* 학부모 화면: 등원·하원 알림을 받을지 고릅니다. 알림을 켠 기기에서만 보입니다. */
  if (!ME || ME.role !== 'parent' || UI.pushState !== 'on' || S.settings.attendPush === false) return null;
  var on = ME.attend_push !== false, box = h('input', { type: 'checkbox', checked: on, onchange: function () { var v = box.checked; ME.attend_push = v;
    API.setAttendPush(v).then(function () { toast(v ? '등원 · 하원 알림을 받습니다.' : '등원 · 하원 알림을 받지 않습니다.'); }, function (e) { ME.attend_push = !v; fail(e); render(true); }); } });
  return h('div', { class: 'card pushcard attendopt' }, h('label', { class: 'chk' }, box, h('span', null, h('b', null, '등원 · 하원 알림 받기'), h('span', { class: 'small', style: 'display:block' }, '자녀가 출결 패드에 번호를 누르면 알림이 옵니다. 끄면 오지 않습니다.'))));
}
function pushResult(r, what) { toast(what + ' · 학부모 ' + (r.parents || 0) + '명 · 기기 ' + (r.devices || 0) + '대 중 ' + (r.sent || 0) + '대 전송' + (r.devices ? '' : ' (아직 알림을 켠 학부모가 없습니다)')); }
function sendDuePush(list) { if (UI.busy || !list.length) return; UI.busy = true; var i = 0, tot = { parents: 0, devices: 0, sent: 0 };
  (function next() { if (i >= list.length) { UI.busy = false; pushResult(tot, '결제 안내 알림 ' + list.length + '명'); render(true); return; }
    var st = list[i++], d = payDue(st.id); if (!d) return next();
    API.sendPush({ student_ids: [st.id], title: C.APP_NAME + ' 수업료 안내', body: st.name + ' 학생 ' + payText(d) + (d.fee ? ' (' + d.fee + ')' : ''), url: './' }).then(function (r) { tot.parents += r.parents || 0; tot.devices += r.devices || 0; tot.sent += r.sent || 0; next(); }, function (e) { UI.busy = false; fail(e); render(true); }); })(); }

/* ---------- 원장님·선생님 의견 교류 (학부모에게 보이지 않습니다) ---------- */
function cmtSeen() { try { return localStorage.getItem('mp_cmt_seen_' + (ME ? ME.id : '')) || ''; } catch (e) { return ''; } }
function newComments() { var seen = cmtSeen(); return S.comments.filter(function (c) { return c.authorId !== (ME && ME.id) && String(c.createdAt) > seen; }).length; }
function markComments() { var last = S.comments.map(function (c) { return String(c.createdAt); }).sort().pop(); if (!last) return; try { localStorage.setItem('mp_cmt_seen_' + (ME ? ME.id : ''), last); } catch (e) {} }
function commentsOf(sid, date) { return S.comments.filter(function (c) { return c.sid === sid && c.date === date; }).sort(function (a, b) { return String(a.createdAt) < String(b.createdAt) ? -1 : 1; }); }
function cmtWho(c) { return (c.name || '') + (c.role === 'admin' ? ' 원장님' : ' 선생님'); }
function cmtTime(c) { var d = new Date(c.createdAt); return isNaN(d) ? '' : (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
function staffThread(st, date) {
  var list = commentsOf(st.id, date), ta = h('textarea', { rows: '2', placeholder: isAdmin() ? '선생님에게 남길 의견' : '원장님에게 남길 의견', 'aria-label': st.name + ' 의견' });
  function send() { var t = ta.value.trim(); if (!t || UI.busy) return; UI.busy = true;
    API.addComment(st.id, date, t, ME.name || '', ME.role).then(function (c) { UI.busy = false; S.comments.push(c); markComments(); render(true); }, function (e) { UI.busy = false; fail(e); }); }
  return h('div', { class: 'thread' }, list.length ? h('ul', { class: 'cmts' }, list.map(function (c) { var mine = c.authorId === ME.id;
      return h('li', { class: mine ? 'mine' : '' }, h('div', { class: 'small' }, cmtWho(c) + ' · ' + cmtTime(c)), h('p', { class: 'pre' }, c.body),
        (mine || isAdmin()) ? h('button', { type: 'button', class: 'linkbtn', onclick: function () { if (UI.delId !== c.id) { UI.delId = c.id; toast('한 번 더 누르면 이 의견을 지웁니다.'); return; } UI.delId = ''; API.deleteComment(c.id).then(function () { S.comments = S.comments.filter(function (x) { return x.id !== c.id; }); render(true); }, fail); } }, '지우기') : null); })) : h('p', { class: 'small' }, '아직 주고받은 의견이 없습니다.'),
    ta, h('div', null, h('button', { type: 'button', class: 'btn sm pri', onclick: send }, '의견 남기기')));
}
function viewTalk() {
  var keys = {}, threads = []; S.comments.forEach(function (c) { var k = c.date + '_' + c.sid; if (!keys[k]) { keys[k] = { sid: c.sid, date: c.date, list: [] }; threads.push(keys[k]); } keys[k].list.push(c); });
  threads.forEach(function (t) { t.list.sort(function (a, b) { return String(a.createdAt) < String(b.createdAt) ? -1 : 1; }); t.last = String(t.list[t.list.length - 1].createdAt); });
  threads.sort(function (a, b) { return a.last < b.last ? 1 : -1; });
  var seen = cmtSeen(), me = ME.id; setTimeout(markComments, 0);
  var intro = h('p', { class: 'small' }, '학생·날짜별로 원장님과 선생님이 주고받은 의견입니다. 학부모에게는 보이지 않습니다. 새 의견은 "오늘 수업"에서 학생의 "자세히"를 열어 남깁니다. 최근 석 달 치가 보입니다.');
  if (!threads.length) return [intro, h('div', { class: 'card' }, h('p', null, '아직 주고받은 의견이 없습니다.'))];
  return [intro].concat(threads.map(function (t) { var st = S.students.get(t.sid), lastC = t.list[t.list.length - 1], isNew = t.list.some(function (c) { return c.authorId !== me && String(c.createdAt) > seen; }), waiting = lastC.authorId !== me;
    return h('div', { class: 'card stu' }, h('div', { class: 'between' },
        h('div', null, h('div', { class: 'sl' }, h('b', { class: 'stu-n' }, st ? st.name : '(삭제된 학생)'), isNew ? h('span', { class: 'chip warn' }, '새 의견') : null, waiting ? h('span', { class: 'chip mute' }, '답할 차례') : null), h('div', { class: 'small' }, dayLabel(t.date) + ' 수업' + (st && teacherName(teacherOf(st)) ? ' · 담당 ' + teacherName(teacherOf(st)) : ''))),
        st ? h('button', { type: 'button', class: 'btn sm', onclick: function () { go('today', { date: t.date, openSid: t.sid, showOff: true }); loadMonth(t.date.slice(0, 7)).then(function () { render(true); }, fail); } }, '열기') : null),
      h('ul', { class: 'cmts' }, t.list.slice(-3).map(function (c) { return h('li', { class: c.authorId === me ? 'mine' : '' }, h('div', { class: 'small' }, cmtWho(c) + ' · ' + cmtTime(c)), h('p', { class: 'pre' }, c.body)); })),
      t.list.length > 3 ? h('p', { class: 'small' }, '이전 의견 ' + (t.list.length - 3) + '건은 "열기"에서 볼 수 있습니다.') : null); }));
}

/* ---------- 시험지 스캔 ---------- */
var PAPER_DAYS = 7;
function paperAge(p) { return (Date.now() - new Date(p.createdAt).getTime()) / 864e5; }
function papersOf(sid, date) { return S.papers.filter(function (p) { return p.sid === sid && (!date || p.date === date); }); }
function isPdf(p) { return /\.pdf$/i.test(p.name || p.path || ''); }
function openPaper(p) { API.paperUrl(p.path).then(function (url) { UI.viewer = { url: url, name: p.name, pdf: isPdf(p) }; render(true); }, fail); }
function paperViewer() { var v = UI.viewer; if (!v) return null;
  function close() { UI.viewer = null; render(true); }
  return h('div', { class: 'viewer', role: 'dialog', 'aria-label': '시험지 보기' }, h('div', { class: 'viewer-bar' }, h('b', null, v.name || '시험지'), h('button', { type: 'button', class: 'btn sm', onclick: close }, '닫기')),
    v.pdf ? h('div', { class: 'viewer-body' }, h('a', { class: 'btn pri', href: v.url, target: '_blank', rel: 'noopener' }, 'PDF 열기')) : h('div', { class: 'viewer-body' }, h('img', { src: v.url, alt: v.name || '시험지' }))); }
function paperLinks(list) { return list.length ? h('div', { class: 'seg' }, list.map(function (p, i) { return h('button', { type: 'button', class: 'btn sm', onclick: function () { openPaper(p); } }, '시험지 보기' + (list.length > 1 ? ' ' + (i + 1) : '')); })) : null; }
function reloadPapers() { return API.papers().then(function (l) { S.papers = l; render(true); }); }
/* 원장님: 7일 지난 시험지를 PC로 내려받고, 확인한 뒤 서버에서 지웁니다. 점수는 그대로 남습니다. */
function saveBlob(blob, name) { var a = document.createElement('a'), u = URL.createObjectURL(blob); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 4000); }
function viewBackup() {
  var old = S.papers.filter(function (p) { return paperAge(p) >= PAPER_DAYS; }), fresh = S.papers.length - old.length, done = UI.backupDone || {};
  var got = old.filter(function (p) { return done[p.id]; });
  function fname(p, i) { var st = S.students.get(p.sid), ext = (String(p.name || p.path).match(/\.([A-Za-z0-9]{1,5})$/) || [, 'jpg'])[1]; return ((st ? st.name : '학생') + '_' + p.date + '_' + (i + 1) + '.' + ext).replace(/[^0-9A-Za-z가-힣._-]/g, ''); }
  function download() { if (UI.busy || !old.length) return; UI.busy = true; UI.backupDone = done; var i = 0;
    (function next() { if (i >= old.length) { UI.busy = false; toast('시험지 ' + old.length + '개를 내려받았습니다. PC의 다운로드 폴더를 확인해 주세요.'); render(true); return; }
      var p = old[i], n = i; i++; UI.backupMsg = (n + 1) + ' / ' + old.length + ' 내려받는 중'; render(true);
      API.paperBlob(p.path).then(function (b) { saveBlob(b, fname(p, n)); done[p.id] = true; setTimeout(next, 500); }, function (e) { UI.busy = false; UI.backupMsg = ''; fail(e); render(true); }); })(); }
  function remove() { if (UI.busy || !got.length) return; if (UI.delId !== 'backup') { UI.delId = 'backup'; toast('PC에 저장된 것을 확인하셨다면 한 번 더 눌러 주세요. 서버에서 ' + got.length + '개를 지우며 되돌릴 수 없습니다.'); return; }
    UI.delId = ''; UI.busy = true; var i = 0;
    (function next() { if (i >= got.length) { UI.busy = false; UI.backupDone = {}; UI.backupMsg = ''; toast('서버에서 시험지 ' + got.length + '개를 지웠습니다. 점수는 그대로 남아 있습니다.'); reloadPapers(); return; }
      API.deletePaper(got[i++]).then(next, function (e) { UI.busy = false; fail(e); reloadPapers(); }); })(); }
  var dl = { type: 'button', class: 'btn pri big', onclick: download }, rm = { type: 'button', class: 'btn big', onclick: remove };
  if (!old.length || UI.busy) dl.disabled = true; if (!got.length || UI.busy) rm.disabled = true;
  return [h('div', { class: 'card' }, h('h2', null, '시험지 백업'),
    h('p', null, '서버에 있는 시험지 ' + S.papers.length + '개 · 학부모가 볼 수 있는 기간(' + PAPER_DAYS + '일) 안 ' + fresh + '개 · 기간이 지난 것 ' + old.length + '개'),
    h('p', { class: 'small' }, '기간이 지난 시험지는 학부모 화면에서 이미 보이지 않습니다. 아래 순서대로 PC에 내려받은 뒤 서버에서 지우면 점수만 남습니다. 파일 이름은 "학생이름_날짜_번호"로 저장됩니다.'),
    UI.busy && UI.backupMsg ? h('div', { class: 'note', role: 'status' }, UI.backupMsg) : null,
    h('button', dl, '1. 기간 지난 시험지 ' + old.length + '개 PC로 내려받기'),
    h('button', rm, '2. 내려받은 ' + got.length + '개 서버에서 지우기'),
    h('p', { class: 'small' }, '브라우저가 "여러 파일 다운로드 허용"을 물으면 허용해 주세요. 내려받은 파일을 PC에서 확인한 뒤 2번을 눌러 주세요.'))];
}
/* ---------- 월말 종합 의견 ---------- */
function reportForm(st) {
  var ym = UI.planMonth, mon = h('input', { type: 'month', value: ym, onchange: function () { if (mon.value) { UI.planMonth = mon.value; render(true); } } });
  var body = h('textarea', { rows: '8', placeholder: '한 달 동안의 진도, 성취, 태도, 다음 달 계획 등을 적어 주세요.' }); body.value = S.reports.get(st.id + '_' + ym) || '';
  return h('form', { class: 'card', onsubmit: function (e) { e.preventDefault(); var t = body.value.trim(); if (UI.busy) return; UI.busy = true;
      API.saveReport(st.id, ym, t).then(function () { UI.busy = false; if (t) S.reports.set(st.id + '_' + ym, t); else S.reports.delete(st.id + '_' + ym); toast((+ym.slice(5)) + '월 종합 의견을 저장했습니다.'); render(true); }, function (x) { UI.busy = false; fail(x); }); } },
    h('h2', null, '월말 종합 의견'), h('p', { class: 'small' }, '저장하면 학부모 화면의 해당 월에 "종합 의견"으로 보입니다. 비우고 저장하면 사라집니다.'),
    field('월', mon), field((+ym.slice(5)) + '월 종합 의견', body), h('div', null, h('button', { type: 'submit', class: 'btn pri' }, '저장')));
}

/* ---------- 학원 공지 ---------- */
function dateOf(ts) { var d = new Date(ts); return isNaN(d) ? String(ts || '').slice(0, 10) : ymdOf(d); }
function openInq() { return inqOn() ? inqThreads().filter(function (t) { return t.fresh; }).length : 0; }
function viewNotices() {
  if (!isAdmin()) return [parentNotices() || h('div', { class: 'card' }, h('p', null, '아직 올라온 공지가 없습니다.'))];
  var ed = UI.noticeEdit || '';
  if (ed) { var cur = S.notices.filter(function (n) { return n.id === ed; })[0] || null;
    var title = h('input', { type: 'text', value: cur ? cur.title : '', placeholder: '예: 겨울방학 수업 시간 안내' }), body = h('textarea', { rows: '8', placeholder: '공지 내용을 적어 주세요.' }), pin = h('input', { type: 'checkbox', checked: !!(cur && cur.pinned) }), psh = h('input', { type: 'checkbox', checked: !cur });
    body.value = cur ? (cur.body || '') : '';
    function close() { UI.noticeEdit = ''; UI.formErr = ''; UI.delId = ''; render(true); window.scrollTo(0, 0); }
    return [backBar('공지 목록', close, cur ? '공지 고치기' : '공지 쓰기'), h('form', { class: 'card', onsubmit: function (e) { e.preventDefault(); if (UI.busy) return;
        var t = title.value.trim(); if (!t) { UI.formErr = '제목을 입력해 주세요.'; render(true); return; }
        var n = { id: cur ? cur.id : '', title: t, body: body.value.trim(), pinned: pin.checked }; UI.busy = true;
        var wantPush = psh.checked && API.pushSupported;
        API.saveNotice(n).then(function () { return API.notices(); }).then(function (l) { S.notices = l; UI.busy = false; toast(cur ? '공지를 고쳤습니다.' : '공지를 올렸습니다. 학부모 화면에 바로 보입니다.'); close();
          if (wantPush) API.sendPush({ all: true, title: C.APP_NAME + ' 공지', body: t, url: './' }).then(function (r) { pushResult(r, '공지 알림'); }, fail); }, function (x) { UI.busy = false; UI.formErr = x.message; render(true); }); } },
      UI.formErr ? h('div', { class: 'note', role: 'alert' }, UI.formErr) : null,
      field('제목', title), field('내용', body), h('label', { class: 'chk' }, pin, '맨 위에 고정'), API.pushSupported ? h('label', { class: 'chk' }, psh, '학부모에게 앱 알림 보내기') : null,
      h('p', { class: 'small' }, '올린 공지는 승인된 학부모 화면 맨 위에 보입니다. 앱 알림은 알림을 켠 학부모에게만 갑니다.'),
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
/* ---------- 마음 나누기 (예전 이름: 1:1 문의 · 설정에서 켰을 때만 학부모 화면에 보입니다) ---------- */
/* 마음 나누기는 기본으로 켜져 있습니다. (예전 'showInquiry' 값은 쓰지 않고, 원장님이 직접 끈 경우에만 inquiryOff 로 숨깁니다) */
function inqOn() { return S.settings.inquiryOff !== true; }
function inqAsc(l) { return l.slice().sort(function (a, b) { return String(a.created_at) < String(b.created_at) ? -1 : 1; }); }
/* 대화 말풍선: mine 이 'parent' 이면 학부모 글이 오른쪽, 'admin' 이면 원장님 글이 오른쪽 */
function chatBubbles(list, mine) { var out = [];
  inqAsc(list).forEach(function (q) {
    if (q.body) out.push(h('div', { class: 'bub ' + (mine === 'parent' ? 'me' : 'you') }, h('p', { class: 'pre' }, q.body), h('span', { class: 'small' }, (mine === 'parent' ? '' : '학부모 · ') + dayLabel(dateOf(q.created_at)))));
    if (q.reply) out.push(h('div', { class: 'bub ' + (mine === 'admin' ? 'me' : 'you') }, h('p', { class: 'pre' }, q.reply), h('span', { class: 'small' }, (mine === 'admin' ? '' : '원장님 · ') + dayLabel(dateOf(q.replied_at || q.created_at))))); });
  return out; }
function inqJump() { /* 학부모 화면 위쪽의 '마음 나누기' 버튼: 누르면 아래 대화 칸으로 내려갑니다 */
  if (!inqOn()) return null;
  var last = inqAsc(S.inquiries.slice(0, 40)).slice(-1)[0], fresh = !isStaff() && last && last.reply;
  return h('button', { type: 'button', class: 'btn inqjump', onclick: function () { var el = document.getElementById('inq-card'); if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); var ta = el.querySelector('textarea'); if (ta) setTimeout(function () { ta.focus({ preventScroll: true }); }, 400); } } },
    h('span', null, '💬 마음 나누기'), h('span', { class: 'small' }, fresh ? '원장님 답장이 있습니다 ›' : '원장님께 메시지 보내기 ›'));
}
function parentInquiry(st) {
  if (!inqOn()) return null;
  if (isStaff()) { /* 원장님 · 선생님 미리보기: 이 학생 학부모와 주고받은 내용만 보여 줍니다 */
    var pv = chatBubbles(S.inquiries.filter(function (q) { return st && q.student_id === st.id; }).slice(0, 40), 'parent');
    return h('div', { class: 'card', id: 'inq-card' }, h('h2', null, '마음 나누기'), h('p', { class: 'small' }, '학부모 화면에는 이 자리에 메시지를 적어 보내는 칸이 나옵니다. (미리보기)'),
      pv.length ? h('div', { class: 'chat' }, pv) : h('p', { class: 'small' }, '아직 주고받은 메시지가 없습니다.'),
      isAdmin() ? h('button', { type: 'button', class: 'btn', onclick: function () { go('inbox', { inboxTab: 'inq' }); } }, '신청함에서 답하기 · 먼저 보내기') : null); }
  var body = h('textarea', { rows: '2', maxlength: '500', placeholder: '원장님께 전할 말을 적어 주세요.' }), bubs = chatBubbles(S.inquiries.slice(0, 40), 'parent');
  return h('div', { class: 'card', id: 'inq-card' }, h('h2', null, '마음 나누기'), h('p', { class: 'small' }, '원장님과 간단한 메시지를 주고받는 곳입니다.'),
    bubs.length ? h('div', { class: 'chat' }, bubs) : h('p', { class: 'small' }, '아직 주고받은 메시지가 없습니다.'),
    h('form', { class: 'chatform', onsubmit: function (e) { e.preventDefault(); var t = body.value.trim(); if (!t || UI.busy) return; UI.busy = true;
        API.inquirySubmit({ student_id: st ? st.id : null, body: t }).then(function () { return API.inquiries(); }).then(function (l) { S.inquiries = l; UI.busy = false; toast('메시지를 보냈습니다.'); render(true); }, function (x) { UI.busy = false; fail(x); }); } },
      body, h('button', { type: 'submit', class: 'btn pri' }, '보내기')));
}
function inqThreads() { var map = {}, out = []; S.inquiries.forEach(function (q) { var t = map[q.member_id]; if (!t) { t = map[q.member_id] = { mid: q.member_id, list: [] }; out.push(t); } t.list.push(q); });
  out.forEach(function (t) { t.list = inqAsc(t.list); t.last = t.list[t.list.length - 1]; t.fresh = !!(t.last.body && !t.last.reply); });
  out.sort(function (a, b) { return a.fresh !== b.fresh ? (a.fresh ? -1 : 1) : (String(a.last.created_at) < String(b.last.created_at) ? 1 : -1); }); return out; }
function adminSend(mid, sid, text, pending) {
  return (pending ? API.inquiryReply(pending.id, text) : API.inquirySend({ member_id: mid, student_id: sid || null, text: text })).then(function () { return API.inquiries(); }).then(function (l) { S.inquiries = l; }); }
function viewInquiries() {
  var parents = S.members.filter(function (m) { return m.status === 'approved' && m.role === 'parent'; }), psel = h('select', null, [h('option', { value: '' }, '학부모 선택')].concat(parents.map(function (m) { return h('option', { value: m.id }, m.name); }))), ntxt = h('textarea', { rows: '2', maxlength: '500', placeholder: '보낼 메시지' });
  function sendErr(x) { UI.busy = false; var msg = String((x && x.message) || x || ''); toast(/권한|security|policy|denied/i.test(msg) ? '먼저 보내기는 서버 설정(update-06)을 적용한 뒤에 쓸 수 있습니다. 지금은 학부모 글에 답글만 보낼 수 있습니다.' : (msg || '보내지 못했습니다.')); }
  var starter = h('form', { class: 'card', onsubmit: function (e) { e.preventDefault(); var t = ntxt.value.trim(); if (!psel.value) { toast('학부모를 골라 주세요.'); return; } if (!t || UI.busy) return; UI.busy = true;
      adminSend(psel.value, null, t, null).then(function () { UI.busy = false; toast('메시지를 보냈습니다.'); render(true); }, sendErr); } },
    h('h2', null, '학부모에게 먼저 메시지 보내기'), h('div', { class: 'row' }, field('받는 분', psel)), h('div', { class: 'chatform' }, ntxt, h('button', { type: 'submit', class: 'btn pri' }, '보내기')),
    h('p', { class: 'small' }, inqOn() ? '학부모 화면의 "마음 나누기"에 대화로 나타납니다.' : '지금은 학부모 화면에 마음 나누기가 숨겨져 있습니다. "설정 > 기본 설정"에서 켤 수 있습니다.'));
  var th = inqThreads();
  if (!th.length) return [starter, h('div', { class: 'card' }, h('h2', null, '주고받은 메시지가 없습니다'), h('p', { class: 'small' }, '학부모가 보낸 글이 여기에 대화로 보입니다.'))];
  return [starter].concat(th.map(function (t) { var m = S.members.filter(function (x) { return x.id === t.mid; })[0], st = S.students.get(t.last.student_id), rep = h('textarea', { rows: '2', maxlength: '500', placeholder: '답글' });
    var pend = t.list.filter(function (q) { return q.body && !q.reply; }).pop() || null;
    return h('div', { class: 'card' }, h('div', { class: 'sl' }, h('h2', null, m ? m.name : '학부모'), t.fresh ? h('span', { class: 'chip warn' }, '새 글') : null, h('span', { class: 'small' }, (st ? st.name + ' · ' : '') + '마지막 ' + dayLabel(dateOf(t.last.replied_at || t.last.created_at)))),
      h('div', { class: 'chat' }, chatBubbles(t.list.slice(-30), 'admin')),
      h('form', { class: 'chatform', onsubmit: function (e) { e.preventDefault(); var x = rep.value.trim(); if (!x || UI.busy) return; UI.busy = true;
          adminSend(t.mid, t.last.student_id, x, pend).then(function () { UI.busy = false; toast('메시지를 보냈습니다.'); render(true); }, sendErr); } }, rep, h('button', { type: 'submit', class: 'btn pri' }, '보내기')),
      h('div', null, h('button', { type: 'button', class: 'btn sm', onclick: function () { if (UI.delId !== 'th' + t.mid) { UI.delId = 'th' + t.mid; toast('한 번 더 누르면 이 대화 ' + t.list.length + '건을 모두 지웁니다. 되돌릴 수 없습니다.'); return; } UI.delId = '';
          Promise.all(t.list.map(function (q) { return API.inquiryDelete(q.id); })).then(function () { S.inquiries = S.inquiries.filter(function (x) { return x.member_id !== t.mid; }); toast('대화를 지웠습니다.'); render(true); }, fail); } }, '대화 지우기'))); }));
}

/* ---------- 원장님: 수업료 ---------- */
/* ---------- 엑셀(.xlsx) 내려받기: 다른 프로그램 없이 이 앱 안에서 파일을 만듭니다 ---------- */
function xlsxBlob(sheetName, rows, widths) {
  /* xlsxBlob([{ name, rows, widths }, ...]) 처럼 시트를 여러 장 넣을 수 있습니다. */
  var sheets = Array.isArray(sheetName) ? sheetName : [{ name: sheetName, rows: rows, widths: widths }];
  var enc = new TextEncoder(), crcT = [], n, k, c;
  for (n = 0; n < 256; n++) { c = n; for (k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; }
  function crc(b) { var x = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) x = crcT[(x ^ b[i]) & 255] ^ (x >>> 8); return (x ^ 0xFFFFFFFF) >>> 0; }
  function esc(v) { return String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function col(i) { var t = ''; i++; while (i > 0) { var m = (i - 1) % 26; t = String.fromCharCode(65 + m) + t; i = (i - m - 1) / 26; } return t; }
  var X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006/relationships';
  function sheetXml(sh) {
    var body = sh.rows.map(function (r, ri) { return '<row r="' + (ri + 1) + '">' + r.map(function (v, ci) { var ref = col(ci) + (ri + 1), st = ri === 0 ? ' s="1"' : '';
      if (v == null || v === '') return '';
      if (typeof v === 'number' && isFinite(v)) return '<c r="' + ref + '"' + (ri === 0 ? st : ' s="2"') + '><v>' + v + '</v></c>';
      return '<c r="' + ref + '"' + st + ' t="inlineStr"><is><t xml:space="preserve">' + esc(String(v).slice(0, 32000)) + '</t></is></c>'; }).join('') + '</row>'; }).join('');
    var w = sh.widths || [], cols = w.length ? '<cols>' + w.map(function (x, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + x + '" customWidth="1"/>'; }).join('') + '</cols>' : '';
    return X + '<worksheet xmlns="' + NS + '"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' + cols + '<sheetData>' + body + '</sheetData></worksheet>'; }
  function nameOf(sh, i) { return esc(String(sh.name || ('시트' + (i + 1))).replace(/[\\\/\?\*\[\]:]/g, ' ').slice(0, 31)); }
  var files = [
    ['[Content_Types].xml', X + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' + sheets.map(function (sh, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
    ['_rels/.rels', X + '<Relationships xmlns="' + P + '"><Relationship Id="rId1" Type="' + R + '/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', X + '<workbook xmlns="' + NS + '" xmlns:r="' + R + '"><sheets>' + sheets.map(function (sh, i) { return '<sheet name="' + nameOf(sh, i) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') + '</sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', X + '<Relationships xmlns="' + P + '">' + sheets.map(function (sh, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="' + R + '/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') + '<Relationship Id="rId' + (sheets.length + 1) + '" Type="' + R + '/styles" Target="styles.xml"/></Relationships>'],
    ['xl/styles.xml', X + '<styleSheet xmlns="' + NS + '"><fonts count="2"><font><sz val="11"/><name val="맑은 고딕"/></font><font><b/><sz val="11"/><name val="맑은 고딕"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEDF2FF"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>']
  ].concat(sheets.map(function (sh, i) { return ['xl/worksheets/sheet' + (i + 1) + '.xml', sheetXml(sh)]; }));
  var parts = [], cen = [], off = 0;
  function u16(v) { return [v & 255, (v >>> 8) & 255]; } function u32(v) { return [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]; }
  files.forEach(function (f) { var nm = enc.encode(f[0]), d = enc.encode(f[1]), cr = crc(d);
    var lh = new Uint8Array([].concat([0x50, 0x4B, 3, 4], u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(cr), u32(d.length), u32(d.length), u16(nm.length), u16(0)));
    parts.push(lh, nm, d);
    cen.push(new Uint8Array([].concat([0x50, 0x4B, 1, 2], u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(cr), u32(d.length), u32(d.length), u16(nm.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(off))), nm);
    off += lh.length + nm.length + d.length; });
  var csz = cen.reduce(function (a, b) { return a + b.length; }, 0);
  var end = new Uint8Array([].concat([0x50, 0x4B, 5, 6], u16(0), u16(0), u16(files.length), u16(files.length), u32(csz), u32(off), u16(0)));
  return new Blob(parts.concat(cen, [end]), { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
/* 모든 학생의 이번 회차 · 수업료 · 납부 · 연락처를 한 장으로 */
function exportRows() {
  var head = ['이름', '학교', '반', '과정', '수업 요일', '결제 기준', '회차', '회차 시작일', '회차 마지막 날', '월 횟수', '진행 회차', '확인 대기', '지각', '보강 대상', '수업료', '수업료(원)', '납부', '결제일', '학생 휴대폰', '대표 보호자', '대표 휴대폰'];
  var rows = [head];
  studentList().forEach(function (st) { var ym = cycleYmOf(st.id, today()), pl = planFor(st.id, ym), c = counts(monthSessions(st.id, ym)), tu = S.tuition.get(ym + '_' + st.id), paid = !!(tu && tu.paid);
    var ce = cycleEnd(st.id, ym), last = ymdOf(new Date(+ce.slice(0, 4), +ce.slice(5, 7) - 1, +ce.slice(8) - 1)), fee = String(planFee(pl) || ''), num = +fee.replace(/[^0-9]/g, '');
    rows.push([st.name || '', sch(st), pl.cls ? pl.cls.name : '', pl.courses.map(function (x) { return x.name; }).filter(Boolean).join(', '), daysLabel(pl), pl.billing === 'month' ? '매월 1일' : '회차 기준', pl.billing === 'month' ? (+ym.slice(0, 4)) + '년 ' + (+ym.slice(5)) + '월' : cycleName(st.id, ym), pl.cycleStart, last, pl.count, c.done, c.pending || 0, c.late, c.pre, fee, num || '', paid ? '납부' : '미납', paid ? (tu.at || '') : '', st.sPhone ? fmtPhone(st.sPhone) : '', st.gPhone ? (st.gRel === '부' ? '아버지' : '어머니') : '', st.gPhone ? fmtPhone(st.gPhone) : '']); });
  return rows;
}
function exportExcel() { if (!isAdmin()) return;
  try { var rows = exportRows(); saveBlob(xlsxBlob('학생 현황', rows, [10, 10, 10, 18, 22, 10, 14, 12, 13, 8, 9, 9, 6, 9, 12, 11, 7, 12, 15, 11, 15]), '매쓰피아_학생현황_' + today() + '.xlsx');
    toast('학생 ' + (rows.length - 1) + '명의 엑셀 파일을 내려받았습니다. 연락처가 들어 있으니 보관에 주의해 주세요.'); } catch (e) { toast('엑셀 파일을 만들지 못했습니다.'); }
}
/* 전체 학생의 상세 자료: 학생 현황 · 회차별 요약 · 수업 기록 · 수업료 납부 · 스케줄 · 상담 신청 · 등록 동의 · 복원용 원본 */
function detailSheets() {
  var names = {}; S.students.forEach(function (st) { names[st.id] = st.name; });
  function nm(id) { return names[id] || '(삭제된 학생)'; }
  function yn(v) { return v === true ? '함' : v === false ? '안 함' : ''; }
  var sheets = [{ name: '학생 현황', rows: exportRows(), widths: [10, 10, 10, 18, 22, 10, 16, 12, 13, 8, 9, 9, 6, 9, 12, 11, 7, 12, 15, 11, 15] }];
  if (leftList().length) { var lf = [['이름', '학교', '퇴원일', '학생 휴대폰', '대표 보호자', '대표 휴대폰', '출석 횟수', '마지막 출석']];
    leftList().forEach(function (st) { var at = []; S.sessions.forEach(function (v) { if (v.sid === st.id && (v.status === '출석' || v.status === '지각')) at.push(v.date); }); at.sort();
      lf.push([st.name || '', sch(st), leftMap()[st.id], st.sPhone ? fmtPhone(st.sPhone) : '', st.gPhone ? (st.gRel === '부' ? '아버지' : '어머니') : '', st.gPhone ? fmtPhone(st.gPhone) : '', at.length, at.length ? at[at.length - 1] : '']); });
    sheets.push({ name: '퇴원 학생', rows: lf, widths: [10, 10, 12, 15, 11, 15, 9, 12] }); }
  /* 회차별 요약 */
  var cyc = [['이름', '회차', '시작일', '마지막 날', '정한 횟수', '출석(확정)', '확인 대기', '지각', '보강 대상', '보강 완료', '추가 수업(보충)', '자습', '수업료', '납부', '결제일']];
  studentList().forEach(function (st) { var f = firstPlanYm(st.id) || cycleYmOf(st.id, today()), cur = cycleYmOf(st.id, today());
    for (var m = f, g = 0; m <= cur && g < 60; m = ymAdd(m, 1), g++) { var pl = planFor(st.id, m), c = counts(monthSessions(st.id, m)), tu = S.tuition.get(m + '_' + st.id);
      cyc.push([st.name, cycleName(st.id, m), pl.cycleStart, addDay(cycleEnd(st.id, m), -1), pl.count, c.done, c.pending || 0, c.late, c.pre, c.makeup, c.extra || 0, c.self || 0, String(planFee(pl) || ''), tu && tu.paid ? '납부' : '미납', tu && tu.paid ? (tu.at || '') : '']); } });
  sheets.push({ name: '회차별 요약', rows: cyc, widths: [10, 18, 12, 12, 9, 10, 9, 6, 9, 9, 13, 6, 12, 7, 12] });
  /* 수업 기록 */
  var se = [['날짜', '요일', '이름', '구분', '상태', '확정', '지각(분)', '등원', '하원', '보강일', '보강 시각', '사유', '진도수업', '문제풀이', '테스트', '점수', '진도', '태도', '과제 수행', '특이사항', '다음 과제', '선생님 의견', '현재 상황(수동)']];
  var all = []; S.sessions.forEach(function (v) { all.push(v); }); all.sort(function (a, b) { return a.date === b.date ? (nm(a.sid) < nm(b.sid) ? -1 : 1) : (a.date < b.date ? -1 : 1); });
  all.forEach(function (x) { var nt = x.note || {}; se.push([x.date, DOW.charAt(dowOf(x.date)), nm(x.sid), x.kind || '수업', statLabel(x) || x.status || '', x.confirmed ? '확정' : (x.status ? '확정 전' : ''), x.lateMin || '', kstTime(x.inAt), kstTime(x.outAt), x.makeupDate || '', nt.mkTime || '', x.reason || '', yn(x.lesson), yn(x.solve), yn(x.test), (x.score == null || x.score === '') ? '' : (isFinite(+x.score) ? +x.score : String(x.score)), nt.progress || '', nt.attitude || '', nt.homework || '', nt.special || '', nt.nextHw || '', x.memo || '', nt.stage || '']); });
  sheets.push({ name: '수업 기록', rows: se, widths: [12, 5, 10, 7, 14, 8, 8, 8, 8, 12, 9, 16, 9, 9, 8, 7, 24, 8, 10, 24, 24, 30, 12] });
  /* 수업료 납부 */
  var tu = [['이름', '회차', '회차 시작일', '납부', '결제일', '수업료']]; var tl = []; S.tuition.forEach(function (t) { tl.push(t); }); tl.sort(function (a, b) { return nm(a.sid) === nm(b.sid) ? (a.ym < b.ym ? -1 : 1) : (nm(a.sid) < nm(b.sid) ? -1 : 1); });
  tl.forEach(function (t) { var has = S.students.has(t.sid); tu.push([nm(t.sid), has ? cycleName(t.sid, t.ym) : t.ym, has ? effStart(t.sid, t.ym) : '', t.paid ? '납부' : '미납', t.paid ? (t.at || '') : '', has ? String(planFee(planFor(t.sid, t.ym)) || '') : '']); });
  sheets.push({ name: '수업료 납부', rows: tu, widths: [10, 18, 12, 7, 12, 12] });
  /* 스케줄 */
  var pr = [['이름', '저장 위치(회차 번호)', '결제 기준', '회차 시작일', '한 회차 횟수', '수업 요일 · 시각', '과정', '교재', '수업료', '테스트일', '추가 수업', '휴원 기간']]; var pk = []; S.plans.forEach(function (v, k) { pk.push(k); }); pk.sort();
  pk.forEach(function (k) { var i = k.lastIndexOf('_'), sid = k.slice(0, i), m = k.slice(i + 1), v = S.plans.get(k) || {}; if (!S.students.has(sid)) return; var pl = planFor(sid, m);
    pr.push([nm(sid), m, pl.billing === 'month' ? '매월 1일' : '회차 기준', pl.cycleStart, pl.count, daysLabel(pl), pl.courses.map(function (c) { return c.name; }).filter(Boolean).join(', '), pl.courses.map(function (c) { return (c.books || []).filter(Boolean).join('/'); }).filter(Boolean).join(', '), String(planFee(pl) || ''),
      (v.tests || []).map(function (t) { return t.date + (t.name ? ' ' + t.name : ''); }).join(', '), (v.extras || []).map(function (t) { return t.date + ' ' + (t.time || '') + (t.free ? ' 보충' : ' 회차 포함'); }).join(', '), (v.leaves || []).map(function (t) { return (t.name || '휴원') + ' ' + t.from + '~' + t.to; }).join(', ')]); });
  sheets.push({ name: '스케줄', rows: pr, widths: [10, 12, 10, 12, 9, 26, 20, 26, 12, 26, 30, 26] });
  /* 상담 신청 */
  if (S.consults && S.consults.length) { var cr = [['신청일', '학생 이름', '학교 · 학년', '연락처', '문의 내용', '처리', '상담 기록 요약']];
    S.consults.forEach(function (c) { cr.push([String(c.at || c.created_at || '').slice(0, 10), c.name || c.student || '', [c.school, c.grade].filter(Boolean).join(' '), c.phone ? fmtPhone(c.phone) : '', c.message || c.body || '', c.done ? '완료' : '대기', (function () { try { return consultSummary(c) || ''; } catch (e) { return ''; } })()]); });
    sheets.push({ name: '상담 신청', rows: cr, widths: [12, 10, 14, 15, 50, 7, 40] }); }
  /* 등록 동의 */
  if (S.consents && S.consents.length) { var co = [['이름', '동의한 분', '동의 일시', '동의 항목']];
    S.consents.forEach(function (c) { co.push([nm(c.sid), c.who || '', String(c.at || '').replace('T', ' ').slice(0, 16), (c.items || []).map(function (x) { return x.title || x.id || x; }).join(', ')]); });
    sheets.push({ name: '등록 동의', rows: co, widths: [10, 12, 18, 40] }); }
  /* 복원용 원본: 문제가 생겼을 때 이 시트로 자료를 되살릴 수 있습니다. 고치지 마세요. */
  var dump = { at: new Date().toISOString(), app: C.APP_NAME, students: [], plans: {}, sessions: [], tuition: [], settings: S.settings, reports: {}, consults: S.consults || [], consents: S.consents || [], notices: S.notices || [], inquiries: S.inquiries || [] };
  S.students.forEach(function (v) { dump.students.push(v); }); S.plans.forEach(function (v, k) { dump.plans[k] = v; }); S.sessions.forEach(function (v) { dump.sessions.push(v); }); S.tuition.forEach(function (v) { dump.tuition.push(v); }); S.reports.forEach(function (v, k) { dump.reports[k] = v; });
  var raw = JSON.stringify(dump), rr = [['복원용 원본 (고치지 마세요) · 조각 ' + Math.ceil(raw.length / 30000) + '개']]; for (var q = 0; q < raw.length; q += 30000) rr.push([raw.slice(q, q + 30000)]);
  sheets.push({ name: '복원용 원본', rows: rr, widths: [120] });
  return sheets;
}
function kstTime(iso) { if (!iso) return ''; var d = new Date(iso); if (isNaN(d)) return String(iso); var k = new Date(d.getTime() + 9 * 3600000); return pad2(k.getUTCHours()) + ':' + pad2(k.getUTCMinutes()); }
function exportDetail(asBackup) { if (!isAdmin()) return false;
  try { var sh = detailSheets(); saveBlob(xlsxBlob(sh), (asBackup ? '매쓰피아_백업_' : '매쓰피아_전체자료_') + today() + '.xlsx');
    if (asBackup) { S.settings = Object.assign({}, S.settings, { backupAt: today() }); API.saveSettings(S.settings).catch(function () {}); try { localStorage.setItem('mp-backup-at', today()); } catch (e) {} }
    toast((asBackup ? '백업 파일을 내려받았습니다.' : '전체 자료 엑셀 파일을 내려받았습니다.') + ' 연락처와 수업 기록이 들어 있으니 보관에 주의해 주세요.'); return true;
  } catch (e) { toast('파일을 만들지 못했습니다.'); return false; }
}
/* 자동 백업: 정한 주기(기본 7일)가 되면 원장 계정으로 PC에서 앱을 열었을 때 백업 파일을 내려받습니다. 하루 전부터 홈 화면에 미리 알립니다. */
function backupInfo() { var every = S.settings.backupDays == null ? 7 : +S.settings.backupDays, last = S.settings.backupAt || '';
  if (!every) return { every: 0, last: last, left: null, next: '' };
  if (!last) return { every: every, last: '', left: 0, next: today() };
  var next = addDay(last, every), a = today().split('-'), b = next.split('-'), left = Math.round((new Date(+b[0], +b[1] - 1, +b[2]) - new Date(+a[0], +a[1] - 1, +a[2])) / 86400000);
  return { every: every, last: last, left: left, next: next }; }
function isPc() { try { return window.innerWidth >= 900 && !(window.matchMedia && window.matchMedia('(pointer: coarse)').matches); } catch (e) { return false; } }
function backupBanner() { if (!isAdmin()) return null; var b = backupInfo(); if (!b.every || b.left == null || b.left > 1) return null;
  var msg = !b.last ? '아직 백업한 적이 없습니다.' : b.left === 1 ? '내일(' + dayLabel(b.next) + ') 자동 백업 예정입니다.' : b.left === 0 ? '오늘은 백업하는 날입니다.' : '백업할 날이 ' + (-b.left) + '일 지났습니다.';
  return h('div', { class: 'card bkbar' }, h('div', { class: 'between' }, h('div', null, h('b', null, '자료 백업 알림'), h('div', { class: 'small' }, msg + (b.last ? ' 마지막 백업 ' + dayLabel(b.last) + ' · ' + b.every + '일마다' : '') + (b.left <= 0 ? (isPc() ? ' PC에서는 화면을 한 번 누르면 백업 파일이 자동으로 내려받아집니다.' : ' 휴대폰에서는 자동으로 받지 않습니다. PC에서 앱을 열거나 아래 버튼을 눌러 주세요.') : ''))),
    h('button', { type: 'button', class: 'btn sm pri', 'data-nobackup': '1', onclick: function () { exportDetail(true); render(true); } }, '지금 백업'))); }
var BK_ARMED = false;
function backupAuto() { if (BK_ARMED || !isAdmin() || !isPc()) return; var b = backupInfo(); if (!b.every || b.left == null || b.left > 0) return;
  try { if (localStorage.getItem('mp-backup-at') === today()) return; } catch (e) {}
  BK_ARMED = true;
  document.addEventListener('click', function once(ev) { document.removeEventListener('click', once, true); BK_ARMED = false;
    if (!isAdmin()) return; var t = ev.target; if (t && t.closest && t.closest('[data-nobackup]')) return; var bb = backupInfo(); if (!bb.every || bb.left > 0) return;
    setTimeout(function () { if (exportDetail(true)) render(true); }, 300); }, true); }
function viewFees() {
  var list = studentList(); if (!list.length) return [emptyStudents()];
  list.sort(function (a, b) { return (payDue(a.id) ? 0 : 1) - (payDue(b.id) ? 0 : 1); });
  var dues = list.filter(function (st) { return payDue(st.id); });
  var pushAll = dues.length && API.pushSupported ? h('div', { class: 'card' }, h('div', { class: 'between' }, h('div', null, h('b', null, '결제 안내 대상 ' + dues.length + '명'), h('div', { class: 'small' }, '학부모 휴대폰으로 결제 안내 알림을 보냅니다. 누를 때마다 한 번씩 갑니다.')),
    h('button', { type: 'button', class: 'btn pri sm', onclick: function () { if (UI.delId !== 'pushall') { UI.delId = 'pushall'; toast('한 번 더 누르면 대상 ' + dues.length + '명의 학부모에게 알림을 보냅니다.'); return; } UI.delId = ''; sendDuePush(dues); } }, '대상 전체에 보내기'))) : null;
  var xl = isAdmin() ? h('div', { class: 'card' }, h('div', { class: 'between' }, h('div', null, h('b', null, '엑셀로 내려받기'), h('div', { class: 'small' }, '"학생 현황"은 이번 회차 요약 한 장, "전체 자료(상세)"는 학생 현황 · 회차별 요약 · 수업 기록 · 수업료 납부 · 스케줄 · 상담 · 등록 동의까지 모두 담습니다.')),
    h('div', { class: 'seg' }, h('button', { type: 'button', class: 'btn sm', onclick: exportExcel }, '학생 현황'), h('button', { type: 'button', class: 'btn sm pri', onclick: function () { exportDetail(false); } }, '전체 자료(상세)')))) : null;
  return [xl, h('p', { class: 'small' }, '체크하면 납부 확인으로 저장되고 학부모 화면에도 바로 반영됩니다. 회차 시작일을 바꾸면 그 날짜부터 한 달이 한 회차가 되고, 정해진 횟수가 끝나면 그다음 날부터 다음 회차가 저절로 이어집니다.'), pushAll].concat(list.map(function (st) { var ym = cycleYmOf(st.id, today()), pl = planFor(st.id, ym), c = counts(monthSessions(st.id, ym));
    return h('div', { class: 'card stu' }, h('div', { class: 'between' }, h('b', { class: 'stu-n' }, st.name), h('span', { class: 'small' }, c.done + ' / ' + pl.count + '회' + (planFee(pl) ? ' · ' + planFee(pl) : ''))),
      cycleBox(st, ym), payBox(st, ym, cycleName(st.id, ym)), dueCell(st),
      payDue(st.id) && API.pushSupported ? h('div', null, h('button', { type: 'button', class: 'btn sm', onclick: function () { sendDuePush([st]); } }, '앱 알림 보내기')) : null); }));
}

/* ---------- 원장님: 신청함 (가입 승인 · 상담 신청) ---------- */
function viewInbox() {
  var pend = S.members.filter(function (m) { return m.status === 'pending'; }).length, cons = S.consults.filter(function (c) { return !c.done; }).length, tab = UI.inboxTab === 'consults' ? 'consults' : 'members';
  function t(k, label, n) { return h('button', { type: 'button', class: 'btn', 'aria-pressed': tab === k ? 'true' : 'false', onclick: function () { UI.inboxTab = k; UI.delId = ''; render(true); } }, label + (n ? ' ' + n : '')); }
  var inqTab = true; if (UI.inboxTab === 'inq') tab = 'inq';
  return [h('div', { class: 'kids', role: 'group', 'aria-label': '신청 종류' }, t('members', '가입 승인', pend), t('consults', '상담 신청', cons), inqTab ? t('inq', '마음 나누기', openInq()) : null)].concat(tab === 'members' ? viewMembers() : tab === 'inq' ? viewInquiries() : viewConsults());
}

/* ---------- 수업 달력 (원장님: 날짜를 눌러 보강 지정 / 학부모: 보기 전용) ---------- */
function calendar(st, ym, onPick) {
  var plan = planFor(st.id, ym), base = scheduleDates(plan, st.id, ym), baseSet = {}, months = [plan.cycleStart.slice(0, 7)];
  base.forEach(function (d) { baseSet[d] = 1; if (months.indexOf(d.slice(0, 7)) < 0) months.push(d.slice(0, 7)); });
  S.sessions.forEach(function (v) { if (v.sid === st.id && v.status === '사전결석' && v.makeupDate && baseSet[v.date] && months.indexOf(v.makeupDate.slice(0, 7)) < 0) months.push(v.makeupDate.slice(0, 7)); });
  months.sort();
  /* 몇 회차 수업인지: 보강으로 옮긴 수업은 보강일에 번호를 붙입니다. */
  var numOf = {}; base.filter(function (d) { var x = getSess(d, st.id); return !(x && x.status === '사전결석' && !x.makeupDate); }).map(function (d) { return movedTo(st.id, d) || d; }).sort().forEach(function (d, i) { numOf[d] = i + 1; });
  var baseN = base.filter(function (d) { return !offDay(st.id, d); }).length, cEnd = cycleEnd(st.id, ym), hits = breakList().filter(function (b) { return b.to >= plan.cycleStart && b.from < cEnd; }).map(breakLabel).concat(leaveList(st.id).filter(function (b) { return b.to >= plan.cycleStart && b.from < cEnd; }).map(leaveLabel)), bnote = null;
  if (hits.length) bnote = h('p', { class: 'small brknote' }, hits.join(' · ') + ' 기간은 수업이 없고, 끝난 뒤 이어서 수업합니다.' +
    (isAdmin() && baseN < plan.count ? ' 이 기간 때문에 다음 회차 시작일 전까지 ' + plan.count + '회 중 ' + baseN + '회만 들어갑니다. 남은 ' + (plan.count - baseN) + '회는 스케줄에서 다음 달 회차 시작일을 늦추거나 보강일로 잡아 주세요.' : ''));
  return h('div', { class: 'cals' }, [bnote].concat(months.map(function (m) {
    var first = dowOf(m + '-01'), n = dim(m), cells = [], i;
    for (i = 0; i < first; i++) cells.push(h('div', { class: 'cal-cell empty' }));
    for (i = 1; i <= n; i++) (function (ds) {
      var x = getSess(ds, st.id), moved = movedTo(st.id, ds), mk = isMakeupDate(st.id, ds), isBase = !!baseSet[ds], tags = [];
      if (ds === (base.length ? base[0] : plan.cycleStart)) tags.push(h('span', { class: 'tag start' }, '시작'));
      if (numOf[ds]) tags.push(h('span', { class: 'tag no' }, numOf[ds] + '회'));
      if (isBase && moved) tags.push(h('span', { class: 'tag moved' }, timeOn(plan, dowOf(ds), ds)), h('span', { class: 'tag mk' }, '→' + (+moved.slice(5, 7)) + '/' + (+moved.slice(8))));
      else if (isBase) tags.push(h('span', { class: 'tag cls' }, timeOn(plan, dowOf(ds), ds)));
      var exd = extraOn(st.id, ds); if (exd) { tags.push(h('span', { class: 'tag ex' }, '추가')); if (!isBase) tags.push(h('span', { class: 'tag cls' }, exd.time || plan.start)); }
      if (mk) { tags.push(h('span', { class: 'tag mk' }, '보강')); if (!isBase && !exd && makeupTimeOn(st.id, ds)) tags.push(h('span', { class: 'tag cls' }, makeupTimeOn(st.id, ds))); }
      if (testOn(st.id, ds)) tags.push(h('span', { class: 'tag test' }, '테스트'));
      if (x && (x.status === '출석' || x.status === '지각' || x.status === '당일결석')) tags.push(h('span', { class: 'tag ' + (x.status === '출석' ? 'ok' : 'late') }, x.kind === '자습' ? '자습' : statLabel(x) + (x.confirmed ? '' : '(대기)')));
      else if (x && x.status === '사전결석' && markParts(markOf(x)).base && markParts(markOf(x)).mk) { tags.push(h('span', { class: 'tag off' }, markParts(markOf(x)).base)); if (!x.makeupDate) tags.push(h('span', { class: 'tag mk' }, '보강 예정')); }
      else if (x && x.status === '사전결석' && !x.makeupDate) tags.push(h('span', { class: 'tag off' }, statLabel(x)));
      var bk = offOn(st.id, ds); if (bk && !mk && !exd && !(x && x.status)) tags.push(h('span', { class: 'tag brk' }, offName(bk).slice(0, 5)));
      var cls = 'cal-cell' + (isBase || mk || exd || testOn(st.id, ds) ? ' on' : '') + (bk ? ' brk' : '') + (ds === today() ? ' today' : '') + (UI.calSel === ds && onPick ? ' sel' : '');
      var kids = [h('span', { class: 'num' }, +ds.slice(8))].concat(tags);
      cells.push(onPick ? h('button', { type: 'button', class: cls, 'aria-label': dayLabel(ds), onclick: function () { onPick(ds); } }, kids) : h('div', { class: cls }, kids));
    })(m + '-' + pad2(i));
    return h('div', { class: 'cal' }, h('div', { class: 'cal-title' }, (+m.slice(0, 4)) + '년 ' + (+m.slice(5)) + '월'),
      h('div', { class: 'cal-grid head' }, DOW.split('').map(function (c) { return h('div', null, c); })), h('div', { class: 'cal-grid' }, cells));
  })));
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
  if (UI.planPicked !== st.id) UI.planMonth = cycleYmOf(st.id, today());
  var ym = UI.planMonth, p = planFor(st.id, ym), own = p.from === ym, def = S.settings.start || '18:00';
  var mon = h('input', { type: 'month', value: ym, onchange: function () { if (!mon.value) return; UI.planMonth = mon.value; UI.planPicked = st.id; UI.calSel = ''; Promise.all([loadMonth(mon.value), loadMonth(ymAdd(mon.value, 1))]).then(function () { render(true); }, fail); } });
  var pick = h('div', { class: 'card' }, cycleNav(st, ym, '적용 월', mon, function (v) { UI.planMonth = v; UI.planPicked = st.id; UI.calSel = ''; Promise.all(cycleMonths(st.id, v).map(function (m) { return loadMonth(m); })).then(function () { render(true); }, fail); }));

  /* 달력 + 보강 지정 */
  var selDate = UI.calSel, editor = null;
  if (selDate) {
    var base = scheduleDates(p, st.id, ym).indexOf(selDate) >= 0, cur = getSess(selDate, st.id) || {}, moved = movedTo(st.id, selDate), tcur = testOn(st.id, selDate), parts = [];
    var tname = testNameInput(tcur ? (tcur.name || '') : ''), trange = h('input', { type: 'text', value: tcur ? (tcur.range || '') : '', placeholder: '예: 중2-1 전 범위, 일차함수' });
    if (isAdmin()) parts.push(h('form', { class: 'editor', onsubmit: function (e) { e.preventDefault(); setTest(st.id, selDate.slice(0, 7) < ym ? ym : selDate.slice(0, 7), selDate, tname.get(), trange.value.trim()); toast(dayLabel(selDate) + ' 을(를) 테스트일로 지정했습니다.'); render(true); } },
      h('h3', null, dayLabel(selDate) + ' 테스트일 지정'),
      h('div', { class: 'row' }, field('테스트 이름', tname.el), field('테스트 범위', trange)),
      h('div', { class: 'row' },
        h('button', { type: 'submit', class: 'btn pri' }, tcur ? '테스트 내용 저장' : '테스트일로 지정'),
        tcur ? h('button', { type: 'button', class: 'btn', onclick: function () { setTest(st.id, ym, selDate, null); toast('테스트일 지정을 해제했습니다.'); render(true); } }, '테스트일 해제') : null)));
    if (isAdmin()) {
      var curLab = statLabel(cur), memo = h('input', { type: 'text', value: cur.reason || '', placeholder: '예: 독감, 가족 행사, 학원 휴무', 'aria-label': '사유 · 메모' }),
        inT = h('input', { type: 'time', value: cur.inAt || '', 'aria-label': '등원 시각' }), outT = h('input', { type: 'time', value: cur.outAt || '', 'aria-label': '하원 시각' });
      var setDay = function (lab, status, mark) { var nt = Object.assign({}, cur.note || {}); if (mark) nt.mark = mark; else delete nt.mark;
        var att = status === '출석' || status === '지각', lm = 0;
        if (status === '지각' && inT.value) lm = lateInfo(st, inT.value, selDate) || 0;
        var pt = { status: status, note: nt, reason: memo.value.trim(), inAt: att ? inT.value : '', outAt: att ? outT.value : '', lateMin: lm };
        if (att) { pt.kind = cur.kind === '자습' ? '자습' : '수업'; pt.makeupDate = ''; if (cur.lesson == null) pt.lesson = true; }
        if (status === '당일결석') { pt.kind = '수업'; pt.makeupDate = ''; pt.lesson = false; pt.solve = false; pt.test = false; }
        if (status === '사전결석') { pt.lesson = false; pt.solve = false; pt.test = false; if (mark === '휴강' || mark === '기타') pt.makeupDate = ''; }
        if (status !== '사전결석') { pt.confirmed = true; pt.confirmedAt = new Date().toISOString(); }
        patchSess(selDate, st.id, pt); toast(dayLabel(selDate) + ' · ' + lab + '(으)로 저장했습니다.'); render(true); };
      parts.unshift(h('div', { class: 'editor daystat' }, h('h3', null, dayLabel(selDate) + ' 수업 상태' + (curLab ? ' · 지금: ' + curLab : base ? ' · 기록 없음' : offOn(st.id, selDate) ? ' · ' + offName(offOn(st.id, selDate)) + ' 기간' : ' · 수업일 아님')),
        h('div', { class: 'row' }, field('등원 시각', inT), field('하원 시각', outT), field('사유 · 메모', memo)),
        h('div', { class: 'seg marks', role: 'group', 'aria-label': '수업 상태' }, DAY_MARKS.map(function (m) { var cp = markParts(cur.status === '사전결석' ? markOf(cur) : ''), isMk = m[2] === '보강예정', isBase = m[2] === '휴강' || m[2] === '병결' || m[2] === '기타';
          var on = isMk ? cp.mk : isBase ? cp.base === m[2] : (cur.status === m[1] && m[1] !== '사전결석');
          return h('button', { type: 'button', class: 'btn', 'aria-pressed': on ? 'true' : 'false', onclick: function () {
            if (isMk) { if (cp.base && cp.mk) setDay(cp.base, '사전결석', cp.base); else if (cp.base) setDay(cp.base + ' · 보강 예정', '사전결석', cp.base + '보강'); else setDay(m[0], m[1], m[2]); }
            else if (isBase) { if (cp.base === m[2] && cp.mk) setDay('보강 예정', '사전결석', '보강예정'); else if (cp.mk) setDay(m[2] + ' · 보강 예정', '사전결석', m[2] + '보강'); else setDay(m[0], m[1], m[2]); }
            else setDay(m[0], m[1], m[2]); } }, m[0]); })),
        h('div', { class: 'row' }, cur.status ? h('button', { type: 'button', class: 'btn', onclick: function () { var nt = Object.assign({}, cur.note || {}); delete nt.mark; patchSess(selDate, st.id, { status: '', reason: '', makeupDate: '', inAt: '', outAt: '', lateMin: 0, lesson: null, solve: null, test: null, confirmed: false, note: nt }); toast(dayLabel(selDate) + ' 기록을 지웠습니다.'); render(true); } }, '기록 지우기') : null,
          cur.status ? h('button', { type: 'button', class: 'btn', onclick: function () { var pt = { reason: memo.value.trim() }; if (cur.status === '출석' || cur.status === '지각') { pt.inAt = inT.value; pt.outAt = outT.value; } patchSess(selDate, st.id, pt); toast('시각과 메모를 저장했습니다.'); render(true); } }, '시각 · 메모만 저장') : null),
        h('p', { class: 'small' }, '출석 · 지각 · 결석은 회차에 들어갑니다. 휴강 · 보강 예정 · 병결 · 기타는 회차에 들어가지 않고, 보강 예정과 병결은 보강 대상으로 표시됩니다. 휴강 · 병결 · 기타는 보강 예정과 함께 누르면 둘 다 표시되고 보강 대상이 됩니다(다시 누르면 그 표시만 빠집니다). 지난 날짜도 고칠 수 있고, 수업일이 아닌 날에 출석을 고르면 추가 수업으로 기록됩니다.')));
    }
    if (base) {
      var reason = h('input', { type: 'text', value: cur.status === '사전결석' ? (cur.reason || '') : '', placeholder: '예: 학교 행사' }), to = h('input', { type: 'date', value: moved || '' }), auto = nextMakeupDay(selDate), mkT = h('input', { type: 'time', value: (moved && cur.note && cur.note.mkTime) || S.settings.makeupTime || timeOn(p, dowOf(selDate), selDate) || '' });
      parts.push(h('form', { class: 'editor', onsubmit: function (e) { e.preventDefault();
          if (!to.value) { toast('보강일을 정해 주세요.'); return; }
          if (to.value === selDate) { toast('보강일이 원래 수업일과 같습니다.'); return; }
          var mnt = Object.assign({}, cur.note || {}); if (mkT.value) mnt.mkTime = mkT.value; else delete mnt.mkTime;
          patchSess(selDate, st.id, { status: '사전결석', reason: reason.value.trim(), makeupDate: to.value, lesson: false, solve: false, test: false, lateMin: 0, note: mnt });
          loadMonth(to.value.slice(0, 7)).catch(function () {}); toast(dayLabel(selDate) + ' 수업을 ' + dayLabel(to.value) + (mkT.value ? ' ' + mkT.value : '') + ' 보강으로 옮겼습니다.'); render(true); } },
        h('h3', null, dayLabel(selDate) + ' 수업 → 보강으로 옮기기'),
        h('div', { class: 'row' }, field('보강 사유', reason), field('보강일', to), field('보강 시각', mkT)),
        h('div', { class: 'row' },
          auto ? h('button', { type: 'button', class: 'btn', onclick: function () { to.value = auto; if (S.settings.makeupTime) mkT.value = S.settings.makeupTime; } }, '지정 보강일로 (' + dayLabel(auto) + ')') : h('span', { class: 'small' }, '지정 보강 요일은 "설정 > 기본 설정"에서 정할 수 있습니다.'),
          h('button', { type: 'submit', class: 'btn pri' }, moved ? '보강일 변경 저장' : '보강으로 옮기기'),
          moved ? h('button', { type: 'button', class: 'btn', onclick: function () { patchSess(selDate, st.id, { status: '', reason: '', makeupDate: '', lesson: null, solve: null, test: null }); toast('원래 수업일로 되돌렸습니다.'); render(true); } }, '원래대로') : null)));
    } else parts.push(h('p', { class: 'small' }, dayLabel(selDate) + ' 은(는) 수업일이 아니어서 보강으로 옮기기는 나오지 않습니다.'));
    var exCur = extraOn(st.id, selDate);
    if (isAdmin() && (exCur || (!onDayRaw(p, selDate) || offOn(st.id, selDate)) && !isMakeupDate(st.id, selDate))) {
      var exT = h('input', { type: 'time', value: exCur ? (exCur.time || p.start) : p.start, 'aria-label': '추가 수업 시작 시각' }), exIn = h('input', { type: 'checkbox', checked: exCur ? !exCur.free : false });
      parts.splice(1, 0, h('form', { class: 'editor exbox', onsubmit: function (e) { e.preventDefault(); setExtra(st.id, selDate.slice(0, 7), selDate, { time: exT.value || p.start, free: !exIn.checked });
          toast(dayLabel(selDate) + ' ' + (exT.value || p.start) + ' 추가 수업을 ' + (exCur ? '저장했습니다.' : '넣었습니다.') + (exIn.checked ? ' (회차에 포함)' : ' (회차에 넣지 않는 보충)')); render(true); } },
        h('h3', null, dayLabel(selDate) + ' 추가 수업' + (exCur ? ' · 지정됨' : '')),
        h('div', { class: 'row' }, field('시작 시각', exT), h('label', { class: 'chk' }, exIn, '회차(수업 횟수)에 포함')),
        h('div', { class: 'row' }, h('button', { type: 'submit', class: 'btn pri' }, exCur ? '추가 수업 저장' : '추가 수업 넣기'),
          exCur ? h('button', { type: 'button', class: 'btn', onclick: function () { setExtra(st.id, selDate.slice(0, 7), selDate, null); toast(dayLabel(selDate) + ' 추가 수업을 뺐습니다.'); render(true); } }, '추가 수업 빼기') : null),
        h('p', { class: 'small' }, '시험 기간 보충처럼 정해진 요일이 아닌 날에 수업을 넣습니다. "회차에 포함"을 체크하지 않으면 수업 횟수에 들어가지 않는 보충 수업이 되고, 체크하면 그 달 회차 중 한 번으로 셉니다. 넣은 날은 오늘 수업 목록과 학부모 달력에도 나옵니다.')));
    }
    editor = h('div', { class: 'col' }, parts);
  }
  var calCard = h('div', { class: 'card' }, h('h2', null, '수업 달력'),
    h('p', { class: 'small' }, '시각이 표시된 날이 수업일이고, "시작"은 회차 시작일입니다. 날짜를 누르면 그날의 수업 상태(출석 · 결석 · 휴강 · 보강 예정 · 병결 · 기타)를 고치거나, 테스트일 · 보강일을 정할 수 있습니다. 지난 날짜도 고칠 수 있습니다.' + (makeupLabel() ? ' 지정 보강일: ' + makeupLabel() : '')),
    calendar(st, ym, function (ds) { UI.calSel = UI.calSel === ds ? '' : ds; render(true); }), editor);

  /* 주간 스케줄 */
  var cyc = h('input', { type: 'date', value: p.cycleStart, disabled: p.billing === 'month' });
  var bill = h('select', { onchange: function () { var m = bill.value === 'month'; cyc.disabled = m; if (m) cyc.value = ym + '-01'; } }, [['cycle', '회차 기준 결제 (정한 횟수가 끝나면 다음 회차)'], ['month', '매월 1일 결제 (1일부터 말일까지)']].map(function (o) { var e = h('option', { value: o[0] }, o[1]); if (p.billing === o[0]) e.selected = true; return e; }));
  var rows = p.cls ? null : dayRows(p.dayList);
  var count = h('select', null, [4, 8, 12, 16].map(function (n) { var o = h('option', { value: n }, n + '회' + (n === 8 ? ' (기본)' : '')); if (p.count === n) o.selected = true; return o; }));
  var fl = feeList(), feeSel = h('select', null, [h('option', { value: '' }, fl.length ? '선택 안 함' : '수업료 표가 비어 있습니다')].concat(fl.map(function (x) { var o = h('option', { value: x.id }, x.name + (x.amount ? ' · ' + x.amount : '')); if (p.feeId === x.id) o.selected = true; return o; })));
  var cs = p.courses.concat([{}, {}, {}]).slice(0, 3);
  var cIn = cs.map(function (c) { var b = (c.books || []).concat(['', '', '']); return { name: h('input', { type: 'text', list: 'dl-courses', value: c.name || '', placeholder: '선택 또는 직접 입력' }), b1: h('input', { type: 'text', list: 'dl-books', value: b[0] || '' }), b2: h('input', { type: 'text', list: 'dl-books', value: b[1] || '' }), b3: h('input', { type: 'text', list: 'dl-books', value: b[2] || '' }), pct: h('input', { type: 'number', inputmode: 'numeric', min: '0', max: '100', value: c.pct == null ? '' : c.pct }) }; });
  function submit(e) { e.preventDefault();
    var data = { billing: bill.value, dayList: rows ? readDayRows(rows, def) : p.dayList, startDay: bill.value === 'month' ? 1 : (+(bestPlan(st.id, ymAdd(ym, -1)).data || {}).startDay || +(bestPlan(st.id, ym).data || {}).startDay || (cyc.value ? +cyc.value.slice(8) : 1)), count: +count.value || 8, feeId: feeSel.value, next: p.rawNext || undefined,
      courses: cIn.map(function (c) { return { name: c.name.value.trim(), books: [c.b1.value.trim(), c.b2.value.trim()].filter(Boolean), pct: c.pct.value === '' ? null : Math.max(0, Math.min(100, +c.pct.value)) }; }).filter(function (c) { return c.name; }) };
    /* 이 회차에 따로 넣어 둔 테스트일 · 추가 수업 · 휴원 기간은 그대로 둡니다. */
    var ownP = S.plans.get(st.id + '_' + ym) || {}; ['tests', 'extras', 'leaves'].forEach(function (k) { if (ownP[k]) data[k] = ownP[k]; });
    var f1 = firstPlanYm(st.id);
    if (bill.value !== 'month' && cyc.value && (cyc.value !== p.cycleStart || ownP.startDate || !f1 || ym <= f1)) data.startDate = cyc.value;
    (cyClear(), S.plans).set(st.id + '_' + ym, data);
    API.savePlan(st.id, ym, data).then(function () { toast(st.name + ' 학생 스케줄을 저장했습니다.'); }, fail); render(true); }
  /* 지정일부터 수업 요일 변경 */
  var chg = null;
  if (!p.cls && isAdmin()) {
    var cur0 = p.alt, month0 = p.billing === 'month', lastDay = month0 ? ym + '-' + pad2(dim(ym)) : addDay(cycleEnd(st.id, ym), -1), minDay = month0 ? ym + '-02' : addDay(p.cycleStart, 1);
    var cFrom = h('input', { type: 'date', value: cur0 ? cur0.from : '', min: minDay, max: lastDay }), cRows = dayRows(cur0 ? cur0.dayList : p.dayList);
    var saveChg = function (nx, msg) { var raw = Object.assign({}, bestPlan(st.id, ym).data || {}); if (bestPlan(st.id, ym).ym !== ym) { delete raw.startDate; delete raw.tests; delete raw.extras; delete raw.leaves; } if (!raw.dayList) raw.dayList = p.dayList; if (!raw.count) raw.count = p.count; if (nx) raw.next = nx; else delete raw.next;
      (cyClear(), S.plans).set(st.id + '_' + ym, raw); API.savePlan(st.id, ym, raw).then(function () { toast(msg); }, fail); render(true); };
    chg = h('form', { class: 'card', onsubmit: function (e) { e.preventDefault();
        if (!cFrom.value) { toast('바꿀 날짜를 정해 주세요.'); return; }
        if (cFrom.value < minDay || cFrom.value > lastDay) { toast('이 회차 안의 날짜(' + dayLabel(minDay) + ' ~ ' + dayLabel(lastDay) + ')를 골라 주세요. 다른 회차는 위의 "‹ 이전 · 다음 ›"으로 옮긴 뒤 정합니다.'); return; }
        var nl = readDayRows(cRows, def); if (!nl.length) { toast('새 수업 요일을 하나 이상 골라 주세요.'); return; }
        saveChg({ from: cFrom.value, dayList: nl }, dayLabel(cFrom.value) + '부터 수업 요일 · 시각을 ' + listLabel(nl) + '(으)로 바꿨습니다. 회차는 그대로 이어집니다.'); } },
      h('h2', null, '회차 중간에 수업 요일 · 시각 변경'),
      cur0 ? h('div', { class: 'note' }, dayLabel(cur0.from) + '부터 ' + listLabel(cur0.dayList) + ' (으)로 바뀌도록 저장되어 있습니다. 그 전까지는 ' + listLabel(p.dayList) + ' 입니다.')
        : h('p', { class: 'small' }, '회차가 진행되는 중간에 요일이나 시작 시각이 바뀔 때 씁니다. 정한 날짜 전까지는 지금 요일(' + listLabel(p.dayList) + ')로, 그 날짜부터는 새 요일 · 시각으로 수업 달력이 잡힙니다. 회차 횟수는 끊기지 않고 이어지고(예: 3회까지 하고 바꾸면 새 요일의 첫 수업이 4회), 다음 회차부터는 새 요일이 그대로 쓰입니다. 이 회차: ' + dayLabel(p.cycleStart) + ' ~ ' + dayLabel(lastDay)),
      field('바꿀 날짜 (이 날부터 새 요일)', cFrom),
      h('div', { class: 'lab' }, '새 수업 요일과 시작 시각'), h('div', { class: 'col' }, cRows.map(function (r) { return r.el; })),
      h('div', { class: 'row' }, h('button', { type: 'submit', class: 'btn pri' }, cur0 ? '변경 내용 저장' : '요일 · 시각 변경 저장'),
        cur0 ? h('button', { type: 'button', class: 'btn', onclick: function () { saveChg(null, '요일 변경을 취소했습니다.'); } }, '변경 취소') : null),
      h('p', { class: 'small' }, (p.billing === 'month' ? '달의 1일부터 바꾸려면 이 칸 대신 아래 "' + (+ym.slice(5)) + '월 스케줄"에서 요일을 고쳐 저장하면 됩니다.' : '이 회차 처음부터 바꾸려면 이 칸 대신 아래 "스케줄"에서 요일을 고쳐 저장하면 됩니다.') + ' 이미 기록한 출결은 바뀌지 않습니다.'));
  } else if (p.cls && isAdmin()) chg = h('div', { class: 'card' }, h('h2', null, '회차 중간에 수업 요일 · 시각 변경'), h('p', { class: 'small' }, p.cls.name + ' 소속 학생은 반 스케줄을 따릅니다. 이 학생만 요일을 바꾸려면 학생 정보에서 반을 "반 없음"으로 바꾼 뒤 이곳에서 정해 주세요.'));
  var form = h('form', { class: 'card', onsubmit: submit }, h('h2', null, (p.billing === 'month' ? (+ym.slice(5)) + '월 ' : '') + '스케줄 · 과정 · 교재'),
    h('datalist', { id: 'dl-courses' }, courseList().map(function (x) { return h('option', { value: x }); })),
    h('datalist', { id: 'dl-books' }, bookList().map(function (x) { return h('option', { value: x }); })),
    h('div', { class: 'note' }, p.billing === 'month' ? (own ? '이 달 스케줄이 저장되어 있습니다.' : p.from ? ((+p.from.slice(5)) + '월 스케줄을 그대로 이어서 쓰는 중입니다. 저장하면 이 달부터 새 스케줄이 적용됩니다.') : '아직 저장된 스케줄이 없습니다.') : (own ? '이 회차(' + cycleRange(st.id, ym) + ') 스케줄이 저장되어 있습니다.' : p.from ? '앞 회차 스케줄을 그대로 이어서 쓰는 중입니다. 저장하면 이 회차(' + cycleRange(st.id, ym) + ')부터 새 스케줄이 적용됩니다.' : '아직 저장된 스케줄이 없습니다.')),
    h('div', { class: 'row' }, field('수업료 결제 기준', bill), field('수업료 회차 시작일', cyc), field(p.billing === 'month' ? '월 수업 횟수' : '한 회차 수업 횟수', count), field('수업료 (과정별 수업료 표에서 선택)', feeSel)),
    fl.length ? null : h('p', { class: 'small' }, '고를 수업료가 없습니다. "설정 > 수업료 표"에서 과정별 수업료를 먼저 입력해 주세요.'),
    h('p', { class: 'small' }, '회차 기준 결제는 달과 상관없이, 정한 횟수가 끝나면 그다음 날부터 다음 회차가 이어집니다. 매월 1일 결제는 1일부터 말일까지 한 달 동안 정한 횟수를 진행합니다.'),
    h('div', { class: 'lab' }, '1주 수업 요일과 시작 시각 (매주 반복)'),
    p.cls ? h('div', { class: 'note' }, p.cls.name + ' 소속 학생입니다. 반 스케줄(' + daysLabel(p) + ')을 따릅니다. 반 스케줄은 "설정 > 반 설정"에서 바꿉니다.')
      : [h('div', { class: 'col' }, rows.map(function (r) { return r.el; })), h('p', { class: 'small' }, '한 주의 요일과 시각을 정하면 매주 반복됩니다. 시각을 비우면 기본 시각(' + def + ')을 씁니다.')],
    h('div', { class: 'lab' }, '수업 과정과 교재 (최대 3과정)'),
    cIn.map(function (c, i) { return h('div', { class: 'row' }, field('과정 ' + (i + 1), c.name), field('교재 1', c.b1), field('교재 2', c.b2), field('진도율 % (목차 있는 교재는 자동)', c.pct)); }),
    h('p', { class: 'small' }, '첫 번째로 적은 과정이 초등(초…)·중등(중…)·고등(공통수학, 대수, 미적분 등) 중 어디인지에 따라 학부모 화면의 색이 정해집니다. 과정과 교재는 목록에서 고르거나 직접 입력합니다. 교재 목록은 "설정 > 교재 목록"에서 미리 넣어 둡니다. 따로 저장하지 않은 달은 직전 달 스케줄을 그대로 씁니다.'),
    h('div', null, h('button', { type: 'submit', class: 'btn pri' }, (p.billing === 'month' ? (+ym.slice(5)) + '월 ' : '') + '스케줄 저장')));
  return { month: pick, cal: calCard, form: form, change: chg };
}

/* 학부모가 앱을 설치했는지, 알림을 켰는지 (원장님만 봅니다) */
function memberApp(m) {
  var n = (S.pushN || {})[m.id] || 0, out = [];
  out.push(h('span', { class: 'chip' + (m.installed ? '' : ' mute') }, m.installed ? '앱 설치함' : '설치 기록 없음'));
  out.push(h('span', { class: 'chip' + (n ? '' : ' mute') }, n ? '알림 켬' + (n > 1 ? ' · 기기 ' + n + '대' : '') : '알림 안 켬'));
  if (n && m.attend_push === false) out.push(h('span', { class: 'chip warn' }, '등원 · 하원 알림 받지 않음'));
  out.push(h('span', { class: 'small' }, m.last_seen ? '마지막 접속 ' + dayLabel(kstDate(m.last_seen)) : '접속 기록 없음'));
  return h('div', { class: 'sl appstat' }, out);
}
function kstDate(iso) { var d = new Date(new Date(iso).getTime() + 9 * 3600000); return d.toISOString().slice(0, 10); }
/* ---------- 원장님: 가입 승인 ---------- */
function viewMembers() {
  var order = { pending: 0, approved: 1, rejected: 2 }, list = S.members.slice().sort(function (a, b) { return order[a.status] - order[b.status]; }), studs = studentList();
  if (!list.length) return [h('div', { class: 'card' }, h('h2', null, '가입 신청이 없습니다'))];
  var cards = list.map(function (m) {
    var mine = m.id === ME.id, linked = S.guardians.filter(function (g) { return g.member_id === m.id; }).map(function (g) { return g.student_id; });
    var role = h('select', { 'aria-label': m.name + ' 역할' }, [['parent', '학부모'], ['teacher', '선생님'], ['pad', '패드 기기'], ['admin', '원장님(관리자)']].map(function (r) { var o = h('option', { value: r[0] }, r[1]); if ((m.status === 'pending' && /^선생님/.test(m.child_note || '') ? 'teacher' : m.role) === r[0]) o.selected = true; return o; }));
    var boxes = studs.map(function (st) { var b = h('input', { type: 'checkbox', checked: linked.indexOf(st.id) >= 0 }); return { id: st.id, box: b, el: h('label', { class: 'chk' }, b, st.name + (st.school ? ' (' + sch(st) + ')' : '')) }; });
    function approve() { var ids = boxes.filter(function (b) { return b.box.checked; }).map(function (b) { return b.id; });
      if (role.value === 'parent' && !ids.length) { toast('연결할 자녀를 한 명 이상 선택해 주세요.'); return; }
      API.approve(m.id, role.value, ids).then(function () { toast(m.name + ' 님을 승인했습니다.'); return refresh(); }, fail); }
    if (m.status !== 'pending' && UI.memOpen !== m.id) return h('div', { class: 'card stu' }, h('div', { class: 'between' },
      h('div', null, h('b', { class: 'stu-n' }, m.name || '(이름 없음)'), h('div', { class: 'small' }, (m.status === 'approved' ? ({ parent: '학부모', teacher: '선생님', pad: '패드 기기', admin: '원장님' })[m.role] || '' : '거절됨') + ' · ' + fmtPhone(m.phone) + (mine ? ' · 내 계정' : '')), m.status === 'approved' && m.role === 'parent' ? memberApp(m) : null),
      mine ? null : h('button', { type: 'button', class: 'btn sm', onclick: function () { UI.memOpen = m.id; render(true); } }, '변경')));
    return h('div', { class: 'card' },
      h('div', { class: 'sl' }, h('h2', null, m.name || '(이름 없음)'), h('span', { class: 'chip' + (m.status === 'pending' ? ' warn' : m.status === 'rejected' ? ' off' : '') }, m.status === 'pending' ? '승인 대기' : m.status === 'approved' ? '승인됨' : '거절됨'), mine ? h('span', { class: 'small' }, '내 계정') : null),
      h('p', { class: 'small' }, fmtPhone(m.phone) + ' · 신청 ' + String(m.created_at || '').slice(0, 10) + (m.child_note ? ' · 자녀: ' + m.child_note : '')),
      /enroll/.test(m.terms_version || '') ? h('p', null, h('span', { class: 'chip ok' }, '등록 동의 완료'), h('span', { class: 'small' }, ' 수업료 반환 기준표 · 개인정보 활용 동의서' + (m.agreed_at ? ' · ' + dayLabel(kstDate(m.agreed_at)) : ''))) : (m.role === 'parent' && !/^선생님/.test(m.child_note || '') ? h('p', { class: 'small' }, '등록 동의 전 (예전 방식으로 가입) · 승인하면 앱에서 동의 화면이 먼저 나옵니다.') : null),
      mine ? null : [h('div', { class: 'row' }, field('역할', role)),
        h('div', { class: 'lab' }, '연결할 자녀 (학부모일 때)'), studs.length ? h('div', { class: 'seg' }, boxes.map(function (b) { return b.el; })) : h('p', { class: 'small' }, '먼저 "학생"에서 학생을 등록해 주세요.'),
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn pri', onclick: approve }, m.status === 'approved' ? '변경 내용 저장' : '승인'),
          m.status !== 'rejected' ? h('button', { type: 'button', class: 'btn', onclick: function () { API.reject(m.id).then(function () { toast(m.name + ' 님을 거절 처리했습니다.'); return refresh(); }, fail); } }, m.status === 'approved' ? '승인 취소' : '거절') : null)]);
  });
  return [h('p', { class: 'small' }, '승인된 학부모는 연결된 자녀의 기록만 볼 수 있습니다. 선생님은 담당 학생의 수업 기록만 쓰고 연락처·수업료는 볼 수 없습니다. 패드 기기는 코드 입력 화면만 쓸 수 있습니다.')].concat(cards);
}

/* ---------- 원장님: 상담 신청 ---------- */
/* 상담 신청자의 최초 상담 기록지 · 테스트 기록 · 확인 사항 (원장님만 봅니다. consults.record 에 저장) */
var CONSULT_CHECKS = [['privacy', '개인정보 수집 · 이용 동의 확인'], ['fee', '수업료 · 결제 기준 안내'], ['makeup', '보강 규정 안내 (사전 알림, 수업 시작 후 결석은 출석 간주)'], ['time', '수업 구성 · 시간 안내 (수업 2시간 + 문제풀이 + 테스트)'], ['course', '과정 · 교재 · 커리큘럼 안내'], ['schedule', '수업 요일 · 시간 · 시작일 협의'], ['app', '학부모 앱 설치 · 가입 · 알림 켜기 안내'], ['pad', '출결 패드 사용법 · 출결번호 안내'], ['contact', '연락 가능 시간 · 비상 연락처 확인'], ['goal', '목표와 학부모 요청 사항 확인'], ['result', '테스트 결과 상담 완료']];
var CONSULT_RESULT = ['등록 예정', '보류 (재연락 필요)', '등록 완료', '미등록'];
function consultRecord(c) {
  var rec = c.record && typeof c.record === 'object' ? c.record : {}, timer = null;
  function save() { c.record = rec; clearTimeout(timer); timer = setTimeout(function () { API.consultUpdate(c.id, { record: rec }).catch(fail); }, 500); }
  function put(k, v) { if (v === '' || v == null || v === false) delete rec[k]; else rec[k] = v; save(); }
  function txt(k, ph, type) { var i = h('input', { type: type || 'text', value: rec[k] || '', placeholder: ph || null, onchange: function () { put(k, i.value.trim()); } }); return i; }
  function area(k, ph, rows) { var t = h('textarea', { rows: rows || 3, placeholder: ph || null, onchange: function () { put(k, t.value.trim()); } }); t.value = rec[k] || ''; return t; }
  function sel(k, opts) { var e = h('select', { onchange: function () { put(k, e.value); render(true); } }, [h('option', { value: '' }, '선택 안 함')].concat(opts.map(function (o) { var x = h('option', { value: o }, o); if (rec[k] === o) x.selected = true; return x; }))); return e; }
  var checks = rec.checks && typeof rec.checks === 'object' ? rec.checks : {};
  /* 테스트 결과지 · 시험지 스캔본: 파일은 비공개 보관함에, 목록은 이 상담 기록에 둡니다. 원장 계정만 올리고 볼 수 있습니다. */
  var files = Array.isArray(rec.files) ? rec.files : [];
  function setFiles(l) { files = l; rec.files = l; if (!l.length) delete rec.files; c.record = rec; return API.consultUpdate(c.id, { record: rec }); }
  var fin = h('input', { type: 'file', accept: 'image/*,application/pdf', multiple: true, 'aria-label': '테스트 결과지 · 시험지 파일' }), fkind = h('select', null, ['테스트 결과지', '시험지 스캔본', '기타'].map(function (o) { return h('option', { value: o }, o); }));
  fin.addEventListener('change', function () { var fs = Array.prototype.slice.call(fin.files || []); if (!fs.length) return;
    var big = fs.filter(function (f) { return f.size > 15 * 1024 * 1024; }); if (big.length) { toast('파일 하나는 15MB까지 올릴 수 있습니다: ' + big[0].name); fin.value = ''; return; }
    if (UI.busy) return; UI.busy = true; toast('파일 ' + fs.length + '개를 올리는 중입니다.'); var i = 0, kind = fkind.value, added = files.slice();
    (function next() { if (i >= fs.length) { setFiles(added).then(function () { UI.busy = false; toast('파일 ' + fs.length + '개를 올렸습니다.'); render(true); }, function (e) { UI.busy = false; fail(e); render(true); }); return; }
      var f = fs[i++]; API.consultFileUpload(c.id, f).then(function (path) { added.push({ path: path, name: f.name || '파일', size: f.size || 0, kind: kind, at: today() }); next(); }, function (e) { UI.busy = false; fail(e); if (added.length > files.length) setFiles(added).then(function () { render(true); }, function () {}); }); })(); });
  var fileBox = h('div', { class: 'consfiles' }, h('div', { class: 'lab' }, '테스트 결과지 · 시험지 스캔본'),
    h('p', { class: 'small' }, '사진(JPG · PNG)이나 PDF를 올려 두면 상담할 때 패드나 PC에서 크게 볼 수 있습니다. 패드에서는 "파일 선택"을 누르면 바로 사진을 찍어 올릴 수도 있습니다. 원장 계정에서만 보이고 학부모 · 선생님에게는 보이지 않습니다.'),
    h('div', { class: 'row' }, field('종류', fkind), field('파일 올리기 (여러 개 가능)', fin)),
    files.length ? h('ul', { class: 'sess' }, files.map(function (f, i) { return h('li', null, h('div', { class: 'between' }, h('span', null, h('b', null, f.kind || '파일'), ' ', h('span', { class: 'small' }, (f.name || '') + (f.at ? ' · ' + dayLabel(f.at) : ''))),
      h('div', { class: 'seg' }, h('button', { type: 'button', class: 'btn sm pri', onclick: function () { openPaper({ path: f.path, name: f.name }); } }, '크게 보기'),
        h('button', { type: 'button', class: 'btn sm', onclick: function () { if (UI.delId !== 'cf' + f.path) { UI.delId = 'cf' + f.path; toast('한 번 더 누르면 이 파일을 지웁니다.'); return; } UI.delId = ''; API.consultFileRemove(f.path).then(function () { return setFiles(files.filter(function (x) { return x.path !== f.path; })); }).then(function () { toast('파일을 지웠습니다.'); render(true); }, fail); } }, '삭제')))); })) : h('p', { class: 'small' }, '아직 올린 파일이 없습니다.'));
  var nmIn = h('input', { type: 'text', maxlength: '40', value: c.name || '', placeholder: '예: 홍길동', onchange: function () { var v = nmIn.value.trim(); if (!v) { nmIn.value = c.name || ''; return; } c.name = v; API.consultUpdate(c.id, { name: v }).then(function () { render(true); }, fail); } });
  var atIn = h('input', { type: 'datetime-local', value: rec.at || (rec.date ? rec.date + 'T10:00' : ''), onchange: function () { put('at', atIn.value); if (atIn.value) put('date', atIn.value.slice(0, 10)); } });
  return h('div', { class: 'editor consrec' },
    h('h3', null, '최초 상담 기록지'), fileBox,
    h('div', { class: 'row' }, field('방문 일시', atIn), field('방문하신 분', sel('who', ['어머니', '아버지', '학생 본인', '학생과 학부모', '기타'])), field('상담한 사람', txt('by', '예: 원장'))),
    h('div', { class: 'row' }, field('학생 이름', nmIn), field('학교', txt('school', '예: ○○중')), field('학년', txt('grade', c.grade || '예: 중2'))),
    h('h3', null, '상담 내용'),
    h('div', { class: 'row' }, field('현재(선행) 진도', txt('progress', '예: 중2-2 도형 / 중3-1 선행 중')), field('선행 교재', txt('books', '예: 개념원리, 쎈'))),
    h('div', { class: 'row' }, field('시험 점수', txt('score', '예: 입학 테스트 72/100')), field('최근 내신 점수', txt('naesin', '예: 2학기 중간 78점 / B')), field('목표 학교', txt('goal', '예: ○○고'))),
    field('상담 내용', area('note', '상담하며 나눈 이야기를 자유롭게 적어 주세요.', 10)),
    field('수업 희망 요일 · 횟수', txt('wish', '예: 화 · 목 18시 / 월 8회')),
    h('h3', null, '확인 사항'),
    h('div', { class: 'col checks' }, CONSULT_CHECKS.map(function (ck) { return h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: !!checks[ck[0]], onchange: function (e) { var n = Object.assign({}, checks); if (e.target.checked) n[ck[0]] = true; else delete n[ck[0]]; checks = n; rec.checks = n; if (!Object.keys(n).length) delete rec.checks; save(); } }), ck[1]); })),
    h('h3', null, '상담 결과'),
    h('div', { class: 'row' }, field('결과', sel('result', CONSULT_RESULT)), field('다시 연락할 날', txt('recall', '', 'date'))),
    field('결과 메모', area('resultMemo', '예: 기말고사 끝나고 시작하기로 함', 4)),
    h('p', { class: 'small' }, '입력하면 바로 저장됩니다. 이 기록은 원장님만 볼 수 있고 학부모 · 선생님 화면에는 나오지 않습니다.'));
}
function consultSummary(c) { var r = c.record || {}, t = Array.isArray(r.tests) ? r.tests : [], n = r.checks ? Object.keys(r.checks).length : 0, out = [];
  if (r.at || r.date) out.push('상담 ' + dayLabel((r.at || r.date).slice(0, 10))); if (t.length) out.push('테스트 ' + t.length + '건' + (t[t.length - 1].score !== undefined && t[t.length - 1].score !== '' ? ' · ' + t[t.length - 1].score + (t[t.length - 1].full ? '/' + t[t.length - 1].full : '') + '점' : ''));
  if (n) out.push('확인 ' + n + '/' + CONSULT_CHECKS.length); if (r.recall && r.result !== '등록 완료' && r.result !== '미등록') out.push('재연락 ' + dayLabel(r.recall)); return out; }
/* 방문 상담: 원장님이 직접 최초 상담 학생을 넣습니다. (학부모가 앱에서 신청하지 않아도 됨) */
function nowHM() { var d = new Date(); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
function consultAddCard() {
  if (!UI.consultAdd) return h('div', { class: 'between' }, h('b', null, '상담 신청 ' + S.consults.length + '건'), h('button', { type: 'button', class: 'btn pri', onclick: function () { UI.consultAdd = true; render(true); } }, '+ 방문 상담 직접 입력'));
  var nm = h('input', { type: 'text', maxlength: '40', placeholder: '예: 홍길동', autocomplete: 'off' }), ph = h('input', { type: 'tel', inputmode: 'numeric', maxlength: '13', placeholder: '예: 010-1234-5678 (모르면 비워 두세요)', autocomplete: 'off' }),
    gr = h('input', { type: 'text', maxlength: '20', placeholder: '예: ○○중 2학년' }), ref = h('input', { type: 'text', maxlength: '30', placeholder: '예: 김○○ 어머니 소개' }), msg = h('textarea', { rows: '3', maxlength: '900', placeholder: '예) 현재 진도,\n최근 사용한 교재명,\n상담에서 나눈 이야기' });
  return h('form', { class: 'card', onsubmit: function (e) { e.preventDefault(); if (UI.busy) return;
      var name = nm.value.trim(), phone = String(ph.value || '').replace(/\D/g, ''); if (!name) { toast('학생 이름을 적어 주세요.'); return; }
      if (phone && (phone.length < 9 || phone.length > 11)) { toast('연락처를 확인해 주세요. 모르면 비워 두셔도 됩니다.'); return; }
      UI.busy = true; var body = (ref.value.trim() ? '[소개해 주신 분: ' + ref.value.trim() + ']\n' : '') + '[방문 상담 · 원장 입력]' + (msg.value.trim() ? '\n' + msg.value.trim() : '');
      API.consultAdd({ name: name, phone: phone, grade: gr.value.trim(), message: body, record: { at: today() + 'T' + nowHM(), date: today(), by: '원장' } }).then(function () { return API.consults(); }).then(function (l) { S.consults = l; UI.busy = false; UI.consultAdd = false; toast(name + ' 학생을 상담 목록에 넣었습니다. 아래에서 상담 기록지와 시험지를 이어서 입력하세요.'); render(true); }, function (x) { UI.busy = false; fail(x); }); } },
    h('h2', null, '방문 상담 직접 입력'), h('p', { class: 'small' }, '학원에 직접 오신 분을 원장님이 바로 등록합니다. 저장하면 상담 목록 맨 위에 생기고, 상담 기록지 · 테스트 기록 · 시험지 스캔본을 이어서 넣을 수 있습니다.'),
    h('div', { class: 'row' }, field('학생 이름', nm), field('연락처 (보호자 또는 학생)', ph)),
    h('div', { class: 'row' }, field('학교 · 학년', gr), field('소개해 주신 분', ref)), field('상담 내용 · 메모', msg),
    h('div', { class: 'row' }, h('button', { type: 'submit', class: 'btn pri' }, '상담 목록에 넣기'), h('button', { type: 'button', class: 'btn', onclick: function () { UI.consultAdd = false; render(true); } }, '취소')));
}
function viewConsults() {
  if (!S.consults.length) return [consultAddCard(), UI.consultAdd ? null : h('div', { class: 'card' }, h('h2', null, '상담 신청이 없습니다'), h('p', { class: 'small' }, '첫 화면의 "처음 오신 분 상담 신청"이나 QR로 들어온 내용이 여기에 보입니다. 방문 상담은 위의 "+ 방문 상담 직접 입력"으로 넣을 수 있습니다.'))];
  return [consultAddCard()].concat(S.consults.map(function (c) {
    var memo = h('input', { type: 'text', value: c.memo || '', placeholder: '상담 메모', 'aria-label': c.name + ' 상담 메모', onchange: function () { c.memo = memo.value.trim(); API.consultUpdate(c.id, { memo: c.memo }).catch(fail); } });
    return h('div', { class: 'card' },
      h('div', { class: 'sl' }, h('h2', null, c.name), h('span', { class: 'chip' + (c.done ? '' : ' warn') }, c.done ? '처리 완료' : '새 신청'), (c.record || {}).result ? h('span', { class: 'chip' }, c.record.result) : null, h('span', { class: 'small' }, String(c.created_at || '').slice(0, 10))),
      h('p', null, (c.phone ? fmtPhone(c.phone) : '연락처 없음') + (c.grade ? ' · ' + c.grade : '')), c.message ? h('p', { class: 'pre' }, c.message) : null, memo,
      consultSummary(c).length ? h('p', { class: 'small' }, consultSummary(c).join(' · ')) : null,
      h('div', null, h('button', { type: 'button', class: 'btn', 'aria-expanded': UI.consOpen === c.id ? 'true' : 'false', onclick: function () { UI.consOpen = UI.consOpen === c.id ? '' : c.id; render(true); } }, UI.consOpen === c.id ? '상담 기록지 접기' : '상담 기록지 · 테스트 기록')),
      UI.consOpen === c.id ? consultRecord(c) : null,
      (c.record || {}).studentId && S.students.get(c.record.studentId) ? h('p', { class: 'small' }, '학생으로 등록됨: ' + S.students.get(c.record.studentId).name + (needConsent(S.students.get(c.record.studentId)) ? ' · 학부모 등록 동의 대기 중' : consentOf(c.record.studentId) ? ' · 등록 동의 완료' : ''))
        : h('div', null, h('button', { type: 'button', class: 'btn pri', onclick: function () { UI.prefill = { name: c.name, gPhone: c.phone, school: (c.record || {}).school || '', consultId: c.id }; UI.formErr = ''; go('students', { addStudent: true }); } }, '학생으로 등록'),
          h('p', { class: 'small' }, '등록하면 학부모가 앱에서 수업료 반환 기준표 · 개인정보 활용 동의서에 동의해야 등록이 완료됩니다.')),
      h('div', { class: 'row' }, h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: !!c.done, onchange: function (e) { c.done = e.target.checked; API.consultUpdate(c.id, { done: c.done }).then(function () { render(true); }, fail); } }), '처리 완료'),
        UI.delId === c.id ? h('div', { class: 'seg' }, h('button', { type: 'button', class: 'btn sm', onclick: function () { UI.delId = ''; API.consultDelete(c.id).then(function () { S.consults = S.consults.filter(function (x) { return x.id !== c.id; }); render(true); }, fail); } }, '삭제 확인'), h('button', { type: 'button', class: 'btn sm', onclick: function () { UI.delId = ''; render(true); } }, '취소'))
          : h('button', { type: 'button', class: 'btn sm', onclick: function () { UI.delId = c.id; render(true); } }, '삭제')));
  }));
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
/* 출결 패드 음성 안내: 등원·하원을 누르면 소리 내어 알려 줍니다. 패드 화면의 '음성' 버튼으로 끄고 켭니다(이 기기에만 저장). */
function voiceOn() { try { return localStorage.getItem('mp-pad-voice') !== '0'; } catch (e) { return UI.voiceOff !== true; } }
function voiceSet(on) { UI.voiceOff = !on; try { localStorage.setItem('mp-pad-voice', on ? '1' : '0'); } catch (e) {} if (!on) { try { window.speechSynthesis.cancel(); } catch (e2) {} } }
function voicePrime() { /* 아이폰·아이패드는 버튼을 누른 순간에 한 번 소리를 열어 두어야 뒤이은 안내가 나옵니다 */
  if (!voiceOn() || UI.voicePrimed || !window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
  try { var u = new SpeechSynthesisUtterance(' '); u.volume = 0; u.lang = 'ko-KR'; window.speechSynthesis.speak(u); UI.voicePrimed = true; } catch (e) {}
}
function say(text) {
  if (!voiceOn() || !text || !window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
  try { var ss = window.speechSynthesis; ss.cancel(); var u = new SpeechSynthesisUtterance(text); u.lang = 'ko-KR'; u.rate = 1; u.pitch = 1;
    var v = (ss.getVoices() || []).filter(function (x) { return /^ko/i.test(x.lang || ''); })[0]; if (v) u.voice = v; ss.speak(u); } catch (e) {}
}
function padRecord(mode) {
  if (UI.padBusy || !UI.padWho) return;
  voicePrime();
  var code = UI.padWho.code; UI.padBusy = true; clearTimeout(padT); render(true);
  API.padCheck(code, mode).then(function (r) {
    if (!r || !r.ok) { UI.padMsg = { err: true, t: '등록되지 않은 번호입니다', s: '번호를 다시 확인해 주세요.' }; say('등록되지 않은 번호입니다.'); }
    else if (r.mode === 'out') UI.padMsg = { t: r.name + ' 학생 · 하원 ' + r.time, s: '하원 시각을 기록했습니다.' };
    else if (r.already) UI.padMsg = { t: r.name + ' 학생 · 이미 등원 기록이 있습니다', s: '등원 ' + r.time + ' 으로 기록되어 있습니다.' };
    else UI.padMsg = { t: r.name + ' 학생 · 등원 ' + r.time, s: r.late ? (r.late + '분 지각으로 기록했습니다.') : '출석으로 기록했습니다.' };
    if (r && r.ok) say(r.mode === 'out' ? r.name + ' 학생, 하원했습니다. 안녕히 가세요.' : r.already ? r.name + ' 학생, 이미 등원 기록이 있습니다.' : r.name + ' 학생, 등원했습니다.' + (r.late ? ' ' + r.late + '분 지각입니다.' : ''));
    if (isAdmin()) loadMonth(today().slice(0, 7), true).catch(function () {});
    /* 등원·하원이 실제로 기록됐을 때만 학부모에게 앱 알림을 보냅니다. (설정에서 끌 수 있고, 학부모도 끌 수 있습니다) */
    if (r && r.ok && !r.already && S.settings.attendPush !== false && API.attendPush) API.attendPush(code, r.mode === 'out' ? 'out' : 'in').catch(function () {});
  }, function (e) { UI.padMsg = { err: true, t: '기록하지 못했습니다', s: (e && e.message) || '' }; say('기록하지 못했습니다. 다시 눌러 주세요.'); })
  .then(function () { UI.padBusy = false; UI.padCode = ''; UI.padWho = null; render(true); padT = setTimeout(padReset, 5000); });
}
function viewPad() {
  var m = UI.padMsg, w = UI.padWho;
  function rec(mode, label) { var o = { type: 'button', class: 'btn' + (w ? ' pri' : ''), style: 'flex:1;min-height:64px;font-size:20px', onclick: function () { padRecord(mode); } }; if (!w || UI.padBusy) o.disabled = true; return h('button', o, label); }
  return [h('div', { class: 'padv' },
    h('div', { class: 'padhead' }, h('h2', { class: 'padtitle' }, '출결번호 4자리를 눌러 주세요'),
      window.speechSynthesis ? h('button', { type: 'button', class: 'btn sm voicebtn', 'aria-pressed': voiceOn() ? 'true' : 'false', onclick: function () { var on = !voiceOn(); voiceSet(on); if (on) { UI.voicePrimed = false; say('음성 안내를 켰습니다.'); } render(true); } }, voiceOn() ? '음성 켬' : '음성 끔') : null),
    h('div', { class: 'dots', 'aria-label': '입력한 자리 수 ' + UI.padCode.length }, [0, 1, 2, 3].map(function (i) { return h('span', { class: i < UI.padCode.length ? 'on' : '' }); })),
    h('div', { class: 'keys' }, ['1', '2', '3', '4', '5', '6', '7', '8', '9', '지움', '0', '처음'].map(function (k) { return h('button', { type: 'button', onclick: function () { padPress(k); } }, k); })),
    h('div', { class: 'msg' + (w ? ' who' : ''), role: 'status' }, UI.padBusy ? h('span', { class: 'small' }, '확인하는 중입니다.')
      : w ? [h('b', null, w.name + ' 학생' + (w.school ? ' · ' + sch(w) : '')), h('span', { class: 'small' }, (w.inAt ? '오늘 등원 ' + w.inAt + (w.outAt ? ' · 하원 ' + w.outAt : '') + ' · ' : '') + '본인이 맞으면 등원 또는 하원을 눌러 주세요.')]
      : m ? [h('b', { class: m.err ? 'err' : '' }, m.t), h('span', { class: 'small' }, m.s)] : h('span', { class: 'small' }, '번호를 누르면 이름이 여기에 나옵니다. 확인한 뒤 등원 또는 하원을 눌러 주세요.')),
    h('div', { class: 'modes', role: 'group', 'aria-label': '등원 또는 하원' }, rec('in', '등원'), rec('out', '하원')))];
}

/* ---------- 학부모 화면 ---------- */
/* 학부모에게 보여 주는 학습 데이터의 가장 오래된 날짜: 오늘부터 한 달 전. 그 이전 것은 화면에 나오지 않습니다. */
function parentSince() { var q = today().split('-'), d = new Date(+q[0], +q[1] - 2, +q[2]); if (d.getDate() !== +q[2]) d = new Date(+q[0], +q[1] - 1, 0); return ymdOf(d); }
/* 학부모 열람 기간: 회차 기준 결제(8 · 12 · 16회 등)는 이번 회차 시작일부터, 매월 결제는 최근 한 달 */
function parentSinceOf(st) { var ym = cycleYmOf(st.id, today()), pl = planFor(st.id, ym); return pl.billing === 'month' ? parentSince() : pl.cycleStart; }
/* 서버가 같은 기준으로 막을 수 있도록, 회차 결제 학생의 이번 회차 시작일을 설정에 적어 둡니다(원장 계정으로 홈을 열 때). */
function syncCyc() { if (!isAdmin()) return; var m = {}; Array.from(S.students.values()).forEach(function (st) { if (!firstPlanYm(st.id)) return; var pl = planFor(st.id, cycleYmOf(st.id, today())); if (pl.billing !== 'month') m[st.id] = pl.cycleStart; });
  if (JSON.stringify(m) === JSON.stringify(S.settings.cyc || {})) return; S.settings = Object.assign({}, S.settings, { cyc: m }); API.saveSettings(S.settings).catch(function () {}); }
function viewParent() {
  var list = studentList(), admin = isAdmin();
  if (!list.length) return [admin ? emptyStudents() : h('div', { class: 'card' }, h('h2', null, '연결된 자녀가 없습니다'), h('p', null, '학원(' + C.PHONE + ')으로 문의해 주세요.'))];
  /* 자녀가 두 명 이상이면 먼저 자녀를 고르는 화면을 보여 줍니다. 한 명이면 바로 들어갑니다. */
  if (!admin && list.length > 1 && !S.students.has(UI.parentId)) {
    return [pushCard(), attendToggle(), parentNotices(), h('div', { class: 'narrow' }, h('div', { class: 'card' }, h('h2', null, '어느 자녀를 보시겠어요?'), h('p', { class: 'small' }, '자녀를 누르면 수업 내용이 열립니다.'),
      list.map(function (x) { var lv = levelOf(x.id, UI.month); return h('button', { type: 'button', class: 'btn big pick', onclick: function () { UI.parentId = x.id; render(true); window.scrollTo(0, 0); } }, h('span', null, x.name + ' 학생', payDue(x.id) ? h('span', { class: 'chip warn', style: 'margin-left:8px' }, '결제 안내') : null), h('span', { class: 'small' }, [sch(x), LEVEL_NAME[lv] || ''].filter(Boolean).join(' · '))); })))];
  }
  if (!S.students.has(UI.parentId)) UI.parentId = list[0].id;
  if (!admin && UI.payPage && S.students.has(UI.payPage)) return viewPay(S.students.get(UI.payPage));
  var st = S.students.get(UI.parentId); if (UI.monthPicked !== st.id) UI.month = cycleYmOf(st.id, today());
  var since = parentSinceOf(st), byCycle = planFor(st.id, cycleYmOf(st.id, today())).billing !== 'month';
  /* 한 달보다 앞에 끝난 회차는 열지 않습니다. */
  if (cycleEnd(st.id, UI.month) <= since) UI.month = cycleYmOf(st.id, today());
  var ym = UI.month, plan = planFor(st.id, ym), per = plan.count;
  var sel = h('select', { onchange: function () { UI.parentId = sel.value; render(true); } }, list.map(function (x) { var o = h('option', { value: x.id }, x.name + (x.school ? ' (' + sch(x) + ')' : '')); if (x.id === st.id) o.selected = true; return o; }));
  var mon = h('input', { type: 'month', value: ym, min: since.slice(0, 7), onchange: function () { if (!mon.value) return; if (mon.value < since.slice(0, 7)) { mon.value = ym; toast('이전 기간의 학습 데이터는 볼 수 없습니다.'); return; } UI.month = mon.value; UI.monthPicked = st.id; Promise.all([loadMonth(UI.month), loadMonth(ymAdd(UI.month, 1))]).then(function () { render(true); }, fail); } });
  var ss = monthSessions(st.id, ym), c = counts(ss), n = 0, tu = S.tuition.get(ym + '_' + st.id);
  var head = h('div', { class: 'card hero' }, h('h2', null, st.name + ' 학생' + (st.school ? ' · ' + sch(st) : '')), h('div', { class: 'between herorow' }, LEVEL_NAME[levelOf(st.id, ym)] ? h('span', { class: 'lvtag' }, LEVEL_NAME[levelOf(st.id, ym)]) : h('span', null, ''), !admin && payDue(st.id) ? h('button', { type: 'button', class: 'btn pri sm', onclick: function () { openPay(st); } }, '결제하기') : null),
    (function () { var sg = stageForParent(st, today()), se = getSess(today(), st.id); if (!se || !se.inAt) return null; return h('div', { class: 'nowrow' }, sg ? h('span', { class: 'chip stage' }, '지금 ' + sg) : null, h('span', { class: 'small' }, '오늘 등원 ' + se.inAt + (se.outAt ? ' · 하원 ' + se.outAt : ''))); })(),
    h('div', { class: 'row' }, admin ? field('학생 선택 (원장님 미리보기)', sel) : null, cycleNav(st, ym, '조회 월', mon, function (v) { UI.month = v; UI.monthPicked = st.id; Promise.all(cycleMonths(st.id, v).map(function (m) { return loadMonth(m); })).then(function () { render(true); }, fail); }, since)),
    h('div', { class: 'meta' }, [plan.cls ? plan.cls.name : '', daysLabel(plan), '수업 2시간' + (S.settings.showSolve ? ' → 문제풀이 60분' : '') + (S.settings.showTest ? ' → 테스트 40분+' : ''), '출결번호 ' + (st.code || '없음')].filter(Boolean).map(function (t) { return h('span', null, t); })),
    h('div', { class: 'meta' }, h('span', null, '회차 시작일 ' + dayLabel(plan.cycleStart))));
  var tiles = h('div', { class: 'tiles' }, h('div', { class: 'tile' }, h('span', { class: 'small' }, '이번 회차 수업'), h('b', null, c.done + ' / ' + per + '회'), c.pending ? h('span', { class: 'small' }, '확인 대기 ' + c.pending + '회') : null), h('div', { class: 'tile' }, h('span', { class: 'small' }, '지각'), h('b', null, c.late + '회')), h('div', { class: 'tile' }, h('span', { class: 'small' }, '보강 예정'), h('b', null, Math.max(0, c.pre - c.makeup) + '회')),
    h('div', { class: 'tile' }, h('span', { class: 'small' }, plan.billing === 'month' ? (+ym.slice(5)) + '월 수업료' : '이 회차 수업료'), h('b', { style: 'font-size:17px' }, tu && tu.paid ? '납부 확인' : '납부 전')));
  var items = ss.map(function (s) { var old = s.date < since || s.date < openDay(); var self = s.kind === '자습', fx = freeExtra(s), counted = s.status !== '사전결석' && !self && !fx; if (counted) n++; var att = s.status === '출석' || s.status === '지각';
    function stage(k, label) { return att && !old ? h('span', { class: 'chip' + (s[k] ? '' : ' off') }, label + (s[k] ? '' : ' 미참석')) : null; }
    var day = old ? {} : (S.days.get(s.date) || {}), nt = old ? {} : (s.note || {});
    return h('li', null, h('div', { class: 'sl' }, h('b', { class: 'no' }, self ? '자습' : fx ? '추가 수업' : counted ? n + '회차' : markOf(s) === '휴강' ? '휴강' : markOf(s) === '기타' ? '기타' : '보강 대상'), h('b', null, dayLabel(s.date)), h('span', { class: 'small' }, s.inAt ? (s.inAt + (s.outAt ? '–' + s.outAt : ' 입실')) : ''), h('span', { class: 'chip' + (s.status === '출석' ? '' : s.status === '지각' ? ' warn' : ' mute') }, statLabel(s) + ((s.makeup || isMakeupDate(st.id, s.date)) && s.status !== '사전결석' ? ' · 보강' : '')), !self && !s.confirmed && s.status !== '사전결석' ? h('span', { class: 'chip warn' }, '확인 대기') : null),
      h('div', { class: 'sl' }, s.status === '지각' && s.lateMin ? h('span', { class: 'late' }, s.lateMin + '분 지각') : null, stage('lesson', '수업'), S.settings.showSolve ? stage('solve', '문제풀이') : null, S.settings.showTest ? stage('test', '테스트') : null),
      s.reason ? h('div', { class: 'small' }, '사유 · ' + s.reason) : null, s.status === '사전결석' && s.makeupDate ? h('div', { class: 'small' }, '보강일 · ' + dayLabel(s.makeupDate)) : null, day.unit ? h('div', { class: 'small' }, '반 진도 · ' + day.unit + (day.hw ? ' · 숙제 ' + day.hw : '')) : null,
      nt.progress ? h('div', null, '진도 · ' + nt.progress) : null,
      (nt.attitude || nt.homework) ? h('div', { class: 'sl' }, [['태도', nt.attitude], ['과제 수행', nt.homework]].filter(function (x) { return x[1]; }).map(function (x) { return h('span', { class: 'chip mute' }, x[0] + ' ' + x[1]); })) : null,
      nt.special ? h('div', null, '특이사항 · ' + nt.special) : null, nt.nextHw ? h('div', null, '과제 · ' + nt.nextHw) : null,
      !old && s.memo ? h('div', null, '선생님 의견 · ' + s.memo) : null); });
  var seen = {}; ss.forEach(function (x) { seen[x.date] = 1; });
  var ups = scheduleDates(plan, st.id, ym).map(function (d) { return { d: d, mk: false }; });
  ss.forEach(function (x) { if (x.status === '사전결석' && x.makeupDate) ups.push({ d: x.makeupDate, mk: true }); });
  ups.sort(function (a, b) { return a.d < b.d ? -1 : 1; });
  ups.forEach(function (u) { var d = u.d; if (seen[d] || d < today() || n >= per) return; n++;
    items.push(h('li', null, h('div', { class: 'sl' }, h('b', { class: 'no' }, n + '회차'), h('b', null, dayLabel(d)), h('span', { class: 'small' }, u.mk ? (makeupTimeOn(st.id, d) || '') + ' 보강' : timeOn(plan, dowOf(d), d) + ' 수업'), h('span', { class: 'chip' + (u.mk ? ' warn' : ' mute') }, u.mk ? '보강 예정' : '예정'), testOn(st.id, d) ? h('span', { class: 'chip test' }, '테스트' + (testOn(st.id, d).name ? ' · ' + testOn(st.id, d).name : '')) : null),
      testOn(st.id, d) && testOn(st.id, d).range ? h('div', { class: 'small' }, '테스트 범위 · ' + testOn(st.id, d).range) : null)); });
  var sess = h('div', { class: 'card' }, h('h2', null, plan.billing === 'month' ? (+ym.slice(0, 4)) + '년 ' + (+ym.slice(5)) + '월 회차' : cycleRange(st.id, ym) + ' 회차'), items.length ? h('ol', { class: 'sess' }, items) : h('p', { class: 'small' }, '이 회차에 기록된 수업이 없습니다.'),
    h('p', { class: 'small' }, '보강은 수업만 해당(문제풀이·테스트 제외). 시작 전 알림만 인정, 시작 후 결석은 출석 간주.'));
  var cs = plan.courses;
  var learn = h('div', { class: 'card' }, h('h2', null, '수업 과정과 교재'), cs.length ? cs.map(function (x) { var cp = coursePct(st.id, x), p = cp.pct == null ? 0 : cp.pct; return h('div', { class: 'col' }, h('div', { class: 'between' }, h('b', null, x.name), h('b', { class: 'acc' }, p + '%')), h('span', { class: 'small' }, '교재 · ' + ((x.books || []).length ? x.books.join(', ') : '미정')), cp.auto ? h('span', { class: 'small' }, cp.parts.map(function (q) { return (cp.parts.length > 1 ? q.book + ' ' : '') + '완료한 단원 ' + q.done + ' / ' + q.total; }).join(' · ')) : null, h('div', { class: 'bar' }, h('i', { style: 'width:' + p + '%' })),
      (x.books || []).filter(function (b) { return isNje(b) || (!tocOf(b).length && njeLast(st.id, njeKey(x.name, b))); }).map(function (b) { var r = njeLast(st.id, njeKey(x.name, b)); return h('div', { class: 'njeline' }, h('b', null, b), h('span', { class: 'small' }, r ? ' ' + njeText(b, r) + ' (' + dayLabel(r.date) + ' 기준)' : ' 아직 기록이 없습니다')); })); }) : h('p', { class: 'small' }, '등록된 수업 과정이 없습니다.'));
  var tests = []; ss.forEach(function (s) { if (s.date < since) return; var tn = s.note || {}, d = S.days.get(s.date) || {};
    if (s.score != null && s.score !== '') tests.push({ s: s, name: tn.testName || d.testName || '테스트', range: d.testRange || '', lv: tn.testLv || '', score: s.score, goal: tn.testGoal, first: true });
    (Array.isArray(tn.moreTests) ? tn.moreTests : []).forEach(function (m) { if (m && m.score != null && m.score !== '') tests.push({ s: s, name: m.name || '테스트', range: '', lv: m.lv || '', score: m.score, goal: m.goal }); }); });
  var seenP = {}, test = h('div', { class: 'card' }, h('h2', null, '테스트 결과'), tests.length ? h('ol', { class: 'sess' }, tests.map(function (t) { var s = t.s, goal = t.goal != null && t.goal !== '' ? +t.goal : null, showP = !seenP[s.date]; seenP[s.date] = 1;
    var tp = showP ? papersOf(st.id, s.date).filter(function (p) { return admin || paperAge(p) < PAPER_DAYS; }) : [];
    return h('li', null, h('div', { class: 'sl' }, h('b', null, dayLabel(s.date)), h('span', null, t.name + (t.range ? ' · ' + t.range : '') + (t.lv ? ' · 난이도 ' + t.lv : '')), h('b', { class: 'score' }, t.score + '점'), goal != null ? h('span', { class: 'chip ' + (t.score >= goal ? 'ok' : 'mute') }, '목표 ' + goal + '점' + (t.score >= goal ? ' 달성' : '')) : null), paperLinks(tp)); })) : h('p', { class: 'small' }, (byCycle ? '이번 회차에 입력된 점수가 없습니다.' : '최근 1개월 안에 입력된 점수가 없습니다.')));
  var fee = h('div', { class: 'card' }, h('h2', null, '수업료'), h('p', null, (plan.billing === 'month' ? '매월 1일 결제' : '회차 기준 결제 (' + dayLabel(plan.cycleStart) + ' 시작)') + ' · 월 ' + per + '회' + (planFee(plan) ? ' · ' + planFee(plan) : '')), S.settings.account ? h('div', { class: 'acct' }, h('span', { class: 'lab' }, acctLabel()), h('b', { class: 'acctno' }, S.settings.account), h('button', { type: 'button', class: 'btn sm', onclick: function () { try { navigator.clipboard.writeText(String(S.settings.account).replace(/[^0-9]/g, '')).then(function () { toast('계좌번호를 복사했습니다.'); }, function () { toast('복사하지 못했습니다. 번호를 길게 눌러 복사해 주세요.'); }); } catch (e) { toast('복사하지 못했습니다. 번호를 길게 눌러 복사해 주세요.'); } } }, '계좌번호 복사'), payButtons(feeOf(plan.count))) : null, makeupLabel() ? h('p', { class: 'small' }, '지정 보강일 · ' + makeupLabel()) : null,
    h('p', { class: 'small' }, tu && tu.paid ? ('납부 확인 ' + dayLabel(tu.at)) : '아직 납부 확인 전입니다.'));
  var cal = h('div', { class: 'card' }, h('h2', null, '수업 달력'), calendar(st, ym, null));
  /* 자녀가 두 명 이상이면 화면 맨 위에 자녀 버튼을 계속 둡니다. */
  var kidsBar = (!admin && list.length > 1) ? h('div', { class: 'kids', role: 'group', 'aria-label': '자녀 선택' }, list.map(function (x) {
    return h('button', { type: 'button', class: 'btn', 'aria-pressed': x.id === st.id ? 'true' : 'false', onclick: function () { UI.parentId = x.id; render(true); } }, x.name); })) : null;
  var rep = ym < openDay().slice(0, 7) ? null : S.reports.get(st.id + '_' + ym), report = rep ? h('div', { class: 'card' }, h('h2', null, (+ym.slice(5)) + '월 종합 의견'), h('p', { class: 'pre' }, rep)) : null;
  var myPapers = papersOf(st.id).filter(function (p) { return admin || paperAge(p) < PAPER_DAYS; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; });
  var paperNote = myPapers.length ? h('div', { class: 'card' }, h('h2', null, '채점한 시험지'), h('p', { class: 'small' }, '올린 날부터 ' + PAPER_DAYS + '일 동안 볼 수 있습니다. 그 뒤에는 점수만 남습니다.'),
    h('ul', { class: 'sess' }, myPapers.map(function (p) { var left = Math.max(0, Math.ceil(PAPER_DAYS - paperAge(p))); return h('li', null, h('div', { class: 'between' }, h('div', null, h('b', null, dayLabel(p.date)), h('div', { class: 'small' }, left ? left + '일 남음' : '기간 지남')), h('button', { type: 'button', class: 'btn sm', onclick: function () { openPaper(p); } }, '시험지 보기'))); }))) : null;
  var pnote = h('div', { class: 'card pnote' }, openDay() > today() ? h('p', null, h('b', null, '이 앱은 ' + dayLabel(openDay()) + '부터 정식으로 사용합니다.'), ' 그 전까지는 출결, 테스트 점수, 교재 진도율만 보이고, 과제 · 수업 내용은 정식 사용일부터 기록됩니다.') : null, h('p', { class: 'small' }, '이 앱은 궁금해하시는 학부모님께 꼭 필요한 최소한의 정보(출결 현황, 수업료 결제일, 학습 데이터)를 알려 드리기 위해 만들었습니다. ' + (byCycle ? '학습 데이터는 수업료 결제 기준인 이번 회차(' + plan.count + '회, ' + dayLabel(since) + ' 시작) 것만 볼 수 있고, 지난 회차 기록은 확인할 수 없습니다.' : '학습 데이터는 최근 1개월(' + dayLabel(since) + ' 이후) 것만 볼 수 있고, 그 이전 기록은 확인할 수 없습니다.')));
  /* 동의 전이라도 원장 · 선생님은 학부모 화면을 그대로 볼 수 있습니다. 학부모 계정에서만 동의 화면으로 막습니다. */
  if (needConsent(st) && !isStaff()) return [pushCard(), parentNotices(), kidsBar, h('div', { class: 'narrow' }, consentCard(st, admin))];
  /* 과제 · 특이사항: 최근 1개월 수업 기록에서 선생님이 적은 것만 모아 보여 줍니다. 특이사항은 적힌 것이 있을 때만 나옵니다. */
  var recent = ss.filter(function (x) { return x.date >= since && x.date >= openDay() && x.note; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; });
  var hwL = recent.filter(function (x) { return x.note.nextHw; }), spL = recent.filter(function (x) { return x.note.special; });
  var hwCard = h('div', { class: 'card' }, h('h2', null, '과제'), hwL.length ? h('ol', { class: 'sess' }, hwL.slice(0, 5).map(function (x, i) { return h('li', null, h('div', { class: 'sl' }, h('b', { class: 'no' }, dayLabel(x.date)), i === 0 ? h('span', { class: 'chip' }, '최근') : null, x.note.homework ? h('span', { class: 'chip mute' }, '수행 ' + x.note.homework) : null), h('div', null, x.note.nextHw)); })) : h('p', { class: 'small' }, '등록된 과제가 없습니다.'));
  var spCard = spL.length ? h('div', { class: 'card' }, h('h2', null, '특이사항'), h('ol', { class: 'sess' }, spL.slice(0, 5).map(function (x) { return h('li', null, h('div', { class: 'sl' }, h('b', { class: 'no' }, dayLabel(x.date))), h('div', null, x.note.special)); }))) : null;
  var cwait = (isStaff() && needConsent(st)) ? h('div', { class: 'card bkbar' }, h('div', { class: 'between' },
    h('div', null, h('b', null, '등록 동의 대기 중'), h('div', { class: 'small' }, st.name + ' 학생은 아직 학부모 동의를 받지 않았습니다. 학부모가 열면 아래 내용 대신 동의 화면이 먼저 보입니다. 원장님 · 선생님 화면에서는 그대로 보실 수 있습니다.')),
    h('button', { type: 'button', class: 'btn sm', onclick: function () { go('student', { planId: st.id, stSec: 'agree', calSel: '' }); } }, '동의 화면 보기'))) : null;
  return [admin ? null : pushCard(), admin ? null : attendToggle(), admin ? null : parentNotices(), kidsBar, cwait, payNote(st, false), head, inqJump(), tiles, learn, hwCard, test, spCard, report, cal, sess, paperNote, fee, pnote, parentInquiry(st)];
}

/* ---------- 원장님: 기본 설정 ---------- */
function viewSetup() {
  var s = S.settings, f = s.fees || {}, def = s.start || '18:00';
  var start = h('input', { type: 'time', value: def }), grace = h('input', { type: 'number', inputmode: 'numeric', min: '0', max: '60', value: s.grace == null ? 0 : s.grace }),
    f4 = h('input', { type: 'text', value: f[4] || '', placeholder: '예: 000,000원' }), f8 = h('input', { type: 'text', value: f[8] || '', placeholder: '예: 000,000원' }), f12 = h('input', { type: 'text', value: f[12] || '', placeholder: '예: 000,000원' }),
    acc = h('input', { type: 'text', value: s.account || '', placeholder: '예: 000-00000-00000' }), accName = h('input', { type: 'text', value: s.accountName || '', placeholder: '예: ○○은행 매쓰피아수학학원' }), kpay = h('input', { type: 'text', value: s.kakaoPay || '', placeholder: 'https://qr.kakaopay.com/...' }),
    mdow = h('select', null, [h('option', { value: '' }, '정하지 않음')].concat([1, 2, 3, 4, 5, 6, 0].map(function (d) { var o = h('option', { value: d }, '매주 ' + DOW[d] + '요일'); if (s.makeupDow !== '' && s.makeupDow != null && +s.makeupDow === d) o.selected = true; return o; }))),
    mtime = h('input', { type: 'time', value: s.makeupTime || '' }),
    shSolve = h('input', { type: 'checkbox', checked: !!s.showSolve }), shTest = h('input', { type: 'checkbox', checked: !!s.showTest }), shInq = h('input', { type: 'checkbox', checked: s.inquiryOff !== true }), opn = h('input', { type: 'date', value: openDay() }), attPush = h('input', { type: 'checkbox', checked: s.attendPush !== false });
  function saveSettings(patch, msg) { var d = Object.assign({}, S.settings, patch); S.settings = d; API.saveSettings(d).then(function () { toast(msg); }, fail); render(true); }
  var base = h('form', { class: 'card', onsubmit: function (e) { e.preventDefault(); saveSettings({ start: start.value || '18:00', grace: +grace.value || 0, account: acc.value.trim(), accountName: accName.value.trim(), kakaoPay: kpay.value.trim(), makeupDow: mdow.value === '' ? '' : +mdow.value, makeupTime: mtime.value, showSolve: shSolve.checked, showTest: shTest.checked, showInquiry: shInq.checked, inquiryOff: !shInq.checked, openDate: opn.value || '', attendPush: attPush.checked }, '기본 설정을 저장했습니다.'); } },
    h('h2', null, '기본 설정'), h('div', { class: 'row' }, field('기본 수업 시작 시각', start), field('지각 기준 (분까지는 출석)', grace)),
    h('p', { class: 'small' }, '수업료 금액은 "설정 > 수업료 표"에서 과정별로 입력하고, 학생의 스케줄에서 골라 지정합니다.'),
    h('div', { class: 'row' }, field('지정 보강 요일', mdow), field('보강 시작 시각', mtime), field('입금 은행 · 예금주', accName), field('입금 계좌번호', acc)),
    field('카카오페이 송금 링크 (선택 · 넣으면 학부모 화면에 버튼이 생깁니다)', kpay),
    field('앱 정식 사용 시작일 (이 날짜 전의 기록은 테스트 점수와 교재 진도율만 보이고, 수업 내용 · 과제 · 의견은 보이지 않습니다. 비우면 모두 보입니다)', opn),
    h('p', { class: 'small' }, '"입금 은행 · 예금주"는 은행 이름을 맨 앞에 적어 주세요(예: 하나은행 매쓰피아수학학원). 토스 송금 버튼이 이 은행 이름과 계좌번호로 만들어집니다.'),
    h('p', { class: 'small' }, '지정 보강 요일을 정해 두면, 수업 달력에서 날짜를 눌렀을 때 "지정 보강일로" 버튼 한 번으로 보강일이 정해집니다.'),
    h('div', { class: 'lab' }, '등원 · 하원 앱 알림'),
    h('div', { class: 'seg' }, h('label', { class: 'chk' }, attPush, '출결 패드에서 등원 · 하원하면 학부모에게 앱 알림 보내기')),
    h('p', { class: 'small' }, '체크를 끄면 아무에게도 가지 않습니다. 켜 두어도 학부모가 자기 화면에서 받지 않기로 고를 수 있습니다.'),
    h('div', { class: 'lab' }, '학부모 화면에 보여 줄 수업 단계'),
    h('div', { class: 'seg' }, h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: true, disabled: true }), '수업 2시간 (항상 표시)'), h('label', { class: 'chk' }, shSolve, '문제풀이 60분'), h('label', { class: 'chk' }, shTest, '테스트 40분+')),
    h('p', { class: 'small' }, '체크한 단계만 학부모 화면에 참여 여부와 시간이 표시됩니다.'),
    h('div', { class: 'lab' }, '마음 나누기'), h('label', { class: 'chk' }, shInq, '학부모 화면에 마음 나누기 보이기 (기본으로 켜져 있습니다)'),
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
  /* 학생별 교재: 학생마다 지금 쓰는 과정과 교재를 한곳에서 보고 고칩니다. (학생 > 스케줄 · 교재 와 같은 자료) */
  var sbRows = studentList().map(function (st) { return stuBookRow(st, false); });
  var sbCard = h('div', { class: 'card' }, h('h2', null, '학생별 교재'),
    h('p', { class: 'small' }, '학생마다 쓰는 과정과 교재를 여기서 한 번에 정합니다. 교재 이름, 목차도 이 화면 아래에서 함께 관리합니다.'),
    h('datalist', { id: 'dl-courses2' }, courseList().map(function (x) { return h('option', { value: x }); })), h('datalist', { id: 'dl-books2' }, bookList().map(function (x) { return h('option', { value: x }); })),
    sbRows.length ? h('ul', { class: 'list brklist' }, sbRows) : h('p', { class: 'small' }, '등록된 학생이 없습니다.'));
  var tocAll = s.toc || {}, tocNames = bookList(); Object.keys(tocAll).forEach(function (b) { if (tocNames.indexOf(b) < 0) tocNames.push(b); });
  var tocCard;
  if (UI.tocBook) { var tb = UI.tocBook, tta = h('textarea', { rows: '18', class: 'toctxt', placeholder: '# Ⅰ. 대단원\n## 1. 중단원\n소단원\n소단원\n## 2. 중단원\n소단원' }); tta.value = tocText(tb);
    var guess = Object.keys(TOC_PRESET).filter(function (k) { return tb.replace(/\s/g, '').indexOf(k.replace(/\s/g, '')) >= 0 || tb.replace(/1$/, 'Ⅰ').replace(/2$/, 'Ⅱ').indexOf(k) >= 0; })[0] || '';
    var psel = h('select', null, [h('option', { value: '' }, '과정 선택')].concat(Object.keys(TOC_PRESET).map(function (k) { var e = h('option', { value: k }, k + ' (2022 개정 교육과정)'); if (k === guess) e.selected = true; return e; })));
    var cnt = parseToc(tocText(tb));
    tocCard = h('form', { class: 'card', onsubmit: function (e) { e.preventDefault(); var t = tta.value.replace(/\s+$/, ''), n = parseToc(t), m = Object.assign({}, tocAll); if (t) m[tb] = t; else delete m[tb];
        /* 목차를 넣은 교재는 교재 목록에도 자동으로 올립니다. */
        var bl = (s.books || []).slice(); if (t && bl.indexOf(tb) < 0) bl.push(tb); UI.tocBook = '';
        saveSettings({ toc: m, books: bl }, t ? tb + ' 목차를 저장했습니다. (소단원 ' + n.length + '개) 교재 목록과 학생별 교재 칸에도 올렸습니다.' : tb + ' 목차를 지웠습니다.'); } },
      h('h2', null, tb + ' 목차'),
      h('p', { class: 'small' }, '한 줄에 하나씩 적습니다. 대단원은 줄 앞에 #, 중단원은 ##, 소단원은 그냥 적습니다. 진도율은 소단원 개수로 계산합니다. (중단원 아래에 소단원이 없으면 중단원 하나를 한 단원으로 셉니다)'),
      h('div', { class: 'row' }, field('기본 목차 불러오기', psel), h('button', { type: 'button', class: 'btn', onclick: function () { if (!psel.value) { toast('과정을 골라 주세요.'); return; } tta.value = TOC_PRESET[psel.value]; toast(psel.value + ' 기본 목차를 불러왔습니다. 교재에 맞게 고친 뒤 저장해 주세요.'); } }, '불러오기')),
      field('목차 (대단원 # · 중단원 ## · 소단원)', tta),
      h('p', { class: 'small' }, cnt.length ? '지금 저장된 목차: 소단원 ' + cnt.length + '개. 단원 이름을 바꾸면 그 단원의 완료 표시는 풀립니다. 순서를 바꾸거나 단원을 더하는 것은 괜찮습니다.' : '아직 저장된 목차가 없습니다.'),
      h('div', { class: 'row' }, h('button', { type: 'submit', class: 'btn pri' }, '목차 저장'), h('button', { type: 'button', class: 'btn', onclick: function () { UI.tocBook = ''; render(true); } }, '닫기'))); }
  else tocCard = h('div', { class: 'card' }, h('h2', null, '교재 목차'),
    h('p', { class: 'small' }, '교재마다 목차(대단원 · 중단원 · 소단원)를 넣어 두면, 수업 기록에서 그 학생 교재의 목차가 자동으로 뜨고 끝낸 단원을 눌러 진도율이 계산됩니다. 목차가 없는 교재는 진도율을 직접 넣습니다.'),
    tocNames.length ? h('ul', { class: 'list brklist' }, tocNames.map(function (b) { var n = parseToc(tocText(b)).length; return h('li', null, h('div', { class: 'between' }, h('span', null, h('b', null, b), ' ', h('span', { class: 'small' }, isNje(b) ? '번호 · 누적 정답율로 기록 (목차 필요 없음)' : n ? '소단원 ' + n + '개' + (TOC_BOOKS[b] && !(tocAll[b] || '').trim() ? ' · 차례 사진으로 등록' : '') : '목차 없음')), isNje(b) ? null : h('button', { type: 'button', class: 'btn sm' + (n ? '' : ' pri'), onclick: function () { UI.tocBook = b; render(true); window.scrollTo(0, 0); } }, n ? '목차 고치기' : '목차 넣기'))); })) : h('p', { class: 'small' }, '아직 등록된 교재가 없습니다.'),
    (function () { var nn = h('input', { type: 'text', placeholder: '예: 쎈 중학수학 2-1' });
      return h('form', { class: 'sbform', onsubmit: function (e) { e.preventDefault(); var v = nn.value.trim(); if (!v) { toast('교재 이름을 적어 주세요.'); return; } UI.tocBook = v; render(true); window.scrollTo(0, 0); } },
        h('div', { class: 'lab' }, '새 교재 목차 넣기'), h('p', { class: 'small' }, '교재 이름을 적고 목차를 넣어 저장하면, 교재 목록과 학생별 교재 고르기 칸에 자동으로 올라갑니다.'),
        h('div', { class: 'row' }, nn, h('button', { type: 'submit', class: 'btn pri' }, '새 교재 추가'))); })());
  var bki = backupInfo(), bkSel = h('select', { onchange: function () { saveSettings({ backupDays: +bkSel.value }, +bkSel.value ? bkSel.value + '일마다 자동 백업합니다.' : '자동 백업을 껐습니다.'); } }, [[1, '매일'], [3, '3일마다'], [7, '7일마다 (권장)'], [14, '14일마다'], [30, '30일마다'], [0, '자동 백업 끔']].map(function (o) { var e = h('option', { value: String(o[0]) }, o[1]); if (o[0] === bki.every) e.selected = true; return e; }));
  var bkform = h('div', { class: 'card' }, h('h2', null, '자료 백업'),
    h('p', { class: 'small' }, '전체 자료(학생 현황, 회차별 요약, 수업 기록, 수업료 납부, 스케줄, 상담, 등록 동의, 복원용 원본)를 엑셀 파일 하나로 내려받아 보관합니다. 정한 주기가 되면 원장 계정으로 PC에서 앱을 열었을 때 자동으로 내려받고, 하루 전부터 홈 화면에 알림이 뜹니다.'),
    h('div', { class: 'row' }, field('자동 백업 주기', bkSel)),
    h('p', null, h('b', null, '마지막 백업: '), bki.last ? dayLabel(bki.last) : '아직 없음', bki.every && bki.next ? ' · 다음 백업: ' + dayLabel(bki.next) : ''),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn pri', 'data-nobackup': '1', onclick: function () { exportDetail(true); render(true); } }, '지금 백업 파일 받기'),
      h('button', { type: 'button', class: 'btn', 'data-nobackup': '1', onclick: function () { exportDetail(false); } }, '전체 자료(상세) 받기')),
    h('p', { class: 'small' }, '백업 파일에는 학생 · 보호자 연락처와 수업 기록이 들어 있습니다. 공용 PC나 메신저에 두지 말고, 원장님 PC나 외장 저장장치에 보관해 주세요. 앱을 열지 않으면 자동 백업도 되지 않습니다. 휴대폰에서는 자동으로 받지 않고 알림만 뜹니다.'));
  var ctxt = h('textarea', { rows: '10', placeholder: '과정 이름을 한 줄에 하나씩' }); ctxt.value = courseList().join('\n');
  var coform = h('form', { class: 'card', onsubmit: function (e) { e.preventDefault(); var cl = ctxt.value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean); saveSettings({ courses: cl }, cl.length ? '과정 목록을 저장했습니다. (' + cl.length + '개)' : '과정 목록을 비워서 기본 목록으로 돌아갑니다.'); } },
    h('h2', null, '과정 목록'), h('p', { class: 'small' }, '학생 스케줄의 "과정" 칸에서 고르는 목록입니다. 한 줄에 하나씩 적고, 위에서부터 순서대로 보입니다. 이름이 "초"로 시작하면 초등과정, "중"으로 시작하면 중등과정, "고" · 공통수학 · 대수 · 미적분 · 확률 · 기하 · 수능은 고등과정 색으로 표시됩니다. 이미 학생에게 넣어 둔 과정 이름은 바뀌지 않습니다.'),
    field('과정 이름 (한 줄에 하나)', ctxt), h('div', { class: 'row' }, h('button', { type: 'submit', class: 'btn pri' }, '과정 목록 저장'),
      h('button', { type: 'button', class: 'btn', onclick: function () { ctxt.value = (C.COURSES || []).join('\n'); toast('기본 목록을 불러왔습니다. 저장을 눌러야 적용됩니다.'); } }, '기본 목록 불러오기')));
  /* 수업료 표 (과정별 수업료 미리 입력) */
  var fOld = feeList(), fN = Math.max(fOld.length + 2, 4, UI.feeRows || 0);
  var fRows = []; for (var fi = 0; fi < fN; fi++) { var fo = fOld[fi] || {}; fRows.push({ id: fo.id || '', name: h('input', { type: 'text', value: fo.name || '', placeholder: '예: 중등과정 월 8회', 'aria-label': '과정 이름 ' + (fi + 1) }), amount: h('input', { type: 'text', inputmode: 'numeric', value: fo.amount || '', placeholder: '예: 300000', 'aria-label': '수업료 ' + (fi + 1) }) }); }
  function readFees() { return fRows.map(function (r, i) { return { id: r.id || ('f' + Date.now().toString(36) + i), name: r.name.value.trim(), amount: wonText(r.amount.value) }; }).filter(function (x) { return x.name; }); }
  var feeForm = h('form', { class: 'card', onsubmit: function (e) { e.preventDefault(); var list = readFees(); UI.feeRows = 0; saveSettings({ feeList: list }, '수업료 표를 저장했습니다. (' + list.length + '개)'); } },
    h('h2', null, '수업료 표 (과정별)'), h('p', { class: 'small' }, '과정 이름과 한 달 수업료를 미리 넣어 두면, 학생의 "스케줄 · 과정"에서 골라 지정할 수 있습니다. 숫자만 넣으면 "300,000원"처럼 바뀝니다. 과정 이름을 비우고 저장하면 그 줄은 지워집니다.'),
    h('div', { class: 'col feerows' }, fRows.map(function (r) { return h('div', { class: 'row feerow' }, field('과정 이름', r.name), field('월 수업료', r.amount)); })),
    h('div', { class: 'row' }, h('button', { type: 'submit', class: 'btn pri' }, '수업료 표 저장'),
      h('button', { type: 'button', class: 'btn', onclick: function () { var cur = readFees(); S.settings = Object.assign({}, S.settings, { feeList: cur }); UI.feeRows = Math.max(cur.length, fN) + 3; render(true); } }, '줄 추가')),
    h('p', { class: 'small' }, '이미 학생에게 지정한 수업료의 금액을 여기서 바꾸면, 그 학생들의 화면에도 바뀐 금액이 나옵니다.'));
  var eDocs = enrollDocs(), eIn = eDocs.map(function (d) { var t = h('textarea', { rows: 8, 'aria-label': d.title + ' 문구' }); t.value = d.body; return { id: d.id, title: d.title, el: t }; });
  var enrollForm = h('form', { class: 'card consrec', onsubmit: function (e) { e.preventDefault(); var o = {}; eIn.forEach(function (x) { var def = ENROLL_DEFAULT.filter(function (d) { return d.id === x.id; })[0]; if (x.el.value.trim() && x.el.value.trim() !== def.body) o[x.id] = x.el.value.trim(); }); saveSettings({ enrollDocs: o }, '등록 동의서 문구를 저장했습니다.'); } },
    h('h2', null, '등록 동의서'), h('p', { class: 'small' }, '학부모가 등록할 때 확인하고 동의하는 두 가지 문구(수업료 반환 기준표, 개인정보 활용 동의서)입니다. 칸을 비우고 저장하면 기본 문구로 돌아갑니다.'),
    h('div', { class: 'note' }, '수강료 반환 기준과 개인정보 동의 문구는 기본 예시입니다. 학원에 게시한 내용, 교육청 안내와 맞는지 확인한 뒤 써 주세요.'),
    eIn.map(function (x) { return field(x.title, x.el); }),
    h('div', null, h('button', { type: 'submit', class: 'btn pri' }, '등록 동의서 저장')),
    h('p', { class: 'small' }, '문구를 바꿔도 이미 동의한 학부모의 기록은 동의 당시 문구 그대로 남습니다. 바뀐 문구로 다시 받으려면 학생의 "등록 동의"에서 "동의 다시 받기"를 누릅니다.'));
  var qrUrl = location.origin + location.pathname + '#consult';
  var qrCard = h('div', { class: 'card qrcard' }, h('h2', null, '상담 신청 QR'),
    h('p', { class: 'small' }, '이 QR을 찍으면 로그인이나 앱 설치 안내 없이 상담 신청서가 바로 열립니다. 소개해 주시는 학부모께 그림을 보내 드리거나, 명함 · 전단에 넣어 쓰세요.'),
    h('img', { class: 'qrimg', src: 'icons/consult-qr-card.png', alt: '매쓰피아수학학원 상담 신청 QR', width: '900', height: '1200' }),
    h('div', { class: 'row' }, h('a', { class: 'btn pri', href: 'icons/consult-qr-card.png', download: '매쓰피아_상담신청_QR_안내.png' }, '안내 그림 저장'),
      h('a', { class: 'btn', href: 'icons/consult-qr.png', download: '매쓰피아_상담신청_QR.png' }, 'QR만 저장 (인쇄용)'),
      h('button', { type: 'button', class: 'btn', onclick: function () { try { navigator.clipboard.writeText(qrUrl).then(function () { toast('상담 신청 주소를 복사했습니다.'); }, function () { toast(qrUrl); }); } catch (e) { toast(qrUrl); } } }, '주소 복사'),
      h('a', { class: 'btn', href: '#consult', target: '_blank', rel: 'noopener' }, '상담 신청 화면 열어 보기')),
    h('p', { class: 'small' }, '주소: ' + qrUrl), h('p', { class: 'small' }, '들어온 신청은 "신청함 > 상담 신청"에 보이고, 소개해 주신 분을 적었으면 문의 내용 맨 위에 함께 나옵니다.'));
  var bkName = h('input', { type: 'text', maxlength: '12', placeholder: '예: 겨울방학, 여름방학, 설 연휴' }), bkFrom = h('input', { type: 'date' }), bkTo = h('input', { type: 'date' }), bks = breakList();
  function daysBetween(a, b) { var x = a.split('-'), y = b.split('-'); return Math.round((new Date(+y[0], +y[1] - 1, +y[2]) - new Date(+x[0], +x[1] - 1, +x[2])) / 86400000) + 1; }
  var breakForm = h('div', { class: 'card' }, h('h2', null, '방학 · 휴원 기간'),
    h('p', { class: 'small' }, '기간을 넣으면 모든 학생이 그 기간 동안 휴강으로 처리됩니다. 수업일과 회차에서 빠지고, 기간이 끝난 뒤 첫 수업일부터 회차가 이어집니다. 학부모 달력에도 표시됩니다.'),
    bks.length ? h('ul', { class: 'list brklist' }, bks.map(function (b) { return h('li', null, h('div', { class: 'between' }, h('span', null, h('b', null, breakName(b)), ' ' + dayLabel(b.from) + ' ~ ' + dayLabel(b.to) + ' · ' + daysBetween(b.from, b.to) + '일' + (b.to < today() ? ' (지남)' : '')),
      h('button', { type: 'button', class: 'btn sm', onclick: function () { saveSettings({ breaks: breakList().filter(function (x) { return !(x.from === b.from && x.to === b.to && breakName(x) === breakName(b)); }) }, breakName(b) + ' 기간을 지웠습니다. 수업일이 원래대로 돌아갑니다.'); } }, '지우기'))); })) : h('p', { class: 'small' }, '정해 둔 기간이 없습니다.'),
    h('form', { class: 'editor', onsubmit: function (e) { e.preventDefault();
        if (!bkFrom.value || !bkTo.value) { toast('시작일과 마지막 날을 정해 주세요.'); return; }
        if (bkTo.value < bkFrom.value) { toast('마지막 날이 시작일보다 앞입니다.'); return; }
        if (daysBetween(bkFrom.value, bkTo.value) > 60) { toast('한 번에 60일까지 넣을 수 있습니다.'); return; }
        var nb = { from: bkFrom.value, to: bkTo.value, name: bkName.value.trim() || '방학' };
        saveSettings({ breaks: breakList().concat([nb]) }, breakLabel(nb) + ' 기간을 넣었습니다. 모든 학생이 이 기간 휴강입니다.'); } },
      h('h3', null, '기간 추가'), h('div', { class: 'row' }, field('이름', bkName), field('시작일', bkFrom), field('마지막 날 (이날까지 쉼)', bkTo)),
      h('div', { class: 'row' }, h('button', { type: 'submit', class: 'btn pri' }, '기간 추가'))),
    h('p', { class: 'small' }, '이미 출석 기록이 있는 날은 기록이 그대로 남습니다. 방학 때문에 다음 회차 시작일 전까지 정해진 횟수가 다 들어가지 않으면, 학생의 수업 달력에 몇 회가 남는지 안내가 나옵니다.'));
  var sec = UI.setSec || '';
  function open(k) { return function () { UI.setSec = k; UI.bkHome = false; UI.tocBook = ''; UI.delId = ''; render(true); window.scrollTo(0, 0); }; }
  if (!sec) return [h('div', { class: 'hub' },
    hubBtn('기본 설정', '시작 시각, 지각 기준, 보강 요일, 입금계좌, 알림', 0, open('base')),
    hubBtn('등록 동의서', '수업료 반환 기준표 · 개인정보 활용 동의서 문구', 0, open('enroll')),
    hubBtn('수업료 표', feeList().length ? feeList().length + '개 · ' + feeList().slice(0, 2).map(function (x) { return x.name; }).join(', ') : '과정별 수업료 미리 입력', 0, open('fees')),
    hubBtn('방학 · 휴원 기간', breakList().filter(function (b) { return b.to >= today(); }).length ? breakList().filter(function (b) { return b.to >= today(); }).map(breakLabel).slice(0, 2).join(' · ') : '기간을 정하면 모든 학생이 휴강 처리', 0, open('breaks')),
    hubBtn('반 설정', (classes.length ? classes.map(function (c) { return c.name; }).join(', ') : '반 없음'), 0, open('class')),
    hubBtn('자료 백업', (bki.every ? bki.every + '일마다 자동' : '자동 백업 끔') + ' · 마지막 ' + (bki.last ? dayLabel(bki.last) : '없음'), bki.every && bki.left != null && bki.left <= 0 ? 1 : 0, open('backup')),
    hubBtn('과정 목록', courseList().length + '개 · ' + courseList().slice(0, 3).join(', ') + ' …', 0, open('courses')),
    hubBtn('교재', '학생별 교재 · 교재 목록 ' + bookList().length + '권 · 목차', 0, open('books')),
    hubBtn('학부모 화면 보기', '학부모에게 보이는 모습 확인', 0, function () { go('parent', { fromStudent: false }); }),
    hubBtn('출결 패드', '등원 · 하원 번호 입력 화면', 0, function () { go('pad'); }),
    hubBtn('시험지 백업', '기간 지난 시험지 ' + S.papers.filter(function (p) { return paperAge(p) >= PAPER_DAYS; }).length + '개 · PC로 내려받고 서버에서 지우기', S.papers.filter(function (p) { return paperAge(p) >= PAPER_DAYS; }).length, open('backup')),
    hubBtn('상담 신청 QR', '찍으면 상담 신청서가 바로 열리는 QR · 저장 · 주소 복사', 0, open('qr')),
    hubBtn('선생님 가입 주소', '첫 화면에는 없는 숨은 주소 · 눌러서 복사', 0, function () { var url = location.origin + location.pathname + '#staff';
      try { navigator.clipboard.writeText(url).then(function () { toast('선생님 가입 주소를 복사했습니다. 선생님에게만 보내 주세요.'); }, function () { toast(url); }); } catch (e) { toast(url); } })),
    h('p', { class: 'small' }, '아직 없는 기능: 시험지 자동 채점, 내신 예상 성취도·등급, 카카오 알림톡, 카드 결제, PrismAi 연동')];
  if (sec === 'backup') return [backBar('설정', open(''), '시험지 백업')].concat(viewBackup());
  return [sec === 'books' && UI.bkHome ? backBar('홈', function () { UI.bkHome = false; go('home'); }, '교재') : backBar('설정', open(''), ({ base: '기본 설정', fees: '수업료 표', enroll: '등록 동의서', qr: '상담 신청 QR', breaks: '방학 · 휴원 기간', 'class': '반 설정', backup: '자료 백업', courses: '과정 목록', books: '교재' })[sec]), sec === 'base' ? base : sec === 'breaks' ? breakForm : sec === 'fees' ? feeForm : sec === 'enroll' ? enrollForm : sec === 'qr' ? qrCard : sec === 'class' ? cform : sec === 'courses' ? coform : sec === 'backup' ? bkform : UI.tocBook ? tocCard : sbCard, sec === 'books' && !UI.tocBook ? bform : null, sec === 'books' && !UI.tocBook ? tocCard : null];
}

// 미리보기(체험) 화면에서 역할을 바꿀 때 쓰는 연결 고리. 실제 서버에서는 쓰이지 않습니다.
window.APP_reload = function () { UI.screen = 'welcome'; UI.calSel = ''; S.months.clear(); API.me().then(function (m) { ME = m; return loadAll(); }).then(function () { render(true); }, fail); };

setInterval(function () { if (!BOOT.ready || !ME) return; var r = route(), el = document.activeElement, tag = el && el.tagName; if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return; if (r === 'today' || r === 'home' || ME.role === 'parent') render(true); }, 60000);
boot(); render(true);
})();
