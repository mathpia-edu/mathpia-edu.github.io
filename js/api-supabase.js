// 서버 연결: Supabase 와 주고받는 부분입니다. 권한 검사는 서버의 규칙(schema.sql)이 최종적으로 합니다.
(function () {
  const C = window.APP_CONFIG;
  let sb = null, session = null;

  const digits = (s) => String(s || '').replace(/\D/g, '');
  // 휴대폰 번호를 로그인용 아이디로 바꿉니다. (문자 인증 비용 없이 휴대폰 번호로 로그인)
  const toEmail = (phone) => `p${digits(phone)}@example.com`;
  const korean = (m) => {
    if (/Invalid login credentials/i.test(m)) return '휴대폰 번호 또는 비밀번호가 맞지 않습니다.';
    if (/already registered|already been registered/i.test(m)) return '이미 가입된 휴대폰 번호입니다.';
    if (/Password should be at least/i.test(m)) return '비밀번호는 6자 이상이어야 합니다.';
    if (/permission denied for (table|function|schema)/i.test(m)) return '서버에 접근 허용 설정이 빠져 있습니다. 서버설정 폴더의 grants.sql 을 Supabase SQL Editor 에서 실행해 주세요.';
    if (/row-level security|permission denied/i.test(m)) return '권한이 없습니다.';
    if (/Email not confirmed|is invalid|not authorized|confirmation (mail|email)|sending/i.test(m)) return '서버 설정에서 "Confirm email" 을 꺼 주세요. (Supabase > Authentication > Sign In / Providers > Email)';
    if (/Database error saving new user/i.test(m)) return '서버에 schema.sql 이 아직 실행되지 않았거나, 이미 가입된 번호입니다.';
    if (/Signups not allowed/i.test(m)) return '서버 설정에서 "Allow new users to sign up" 을 켜 주세요.';
    if (/Failed to fetch|NetworkError/i.test(m)) return '서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.';
    if (/Invalid API key/i.test(m)) return 'config.js 의 SUPABASE_ANON_KEY 가 맞지 않습니다.';
    if (/duplicate key.*students_code/i.test(m)) return '다른 학생과 등원 코드가 겹칩니다.';
    return m;
  };
  const must = ({ data, error }) => { if (error) throw new Error(korean(error.message || String(error))); return data; };
  const uid = () => session && session.user && session.user.id;

  // 서버 표 모양 ↔ 앱에서 쓰는 모양
  const stIn = (r) => ({ id: r.id, name: r.name, school: r.school || '', sPhone: r.student_phone || '', gPhone: r.guardian_phone || '', gRel: r.guardian_rel || '모', klass: r.klass || '', teacher: r.teacher_id || '', code: r.code || '', codeSrc: r.code_src || '', consentReq: !!r.consent_req });
  const stOut = (d) => ({ name: d.name, school: d.school || null, student_phone: d.sPhone || null, guardian_phone: d.gPhone || null, guardian_rel: d.gRel || null, klass: d.klass || null, teacher_id: d.teacher || null, code: d.code, code_src: d.codeSrc || null, consent_req: !!d.consentReq });
  const seIn = (r) => ({ sid: r.student_id, date: r.date, status: r.status || '', inAt: r.in_at || '', outAt: r.out_at || '', lateMin: r.late_min || 0, lesson: r.lesson, solve: r.solve, test: r.test, makeup: !!r.makeup, score: r.score, reason: r.reason || '', memo: r.memo || '', makeupDate: r.makeup_date || '', kind: r.kind || '', note: r.note || {}, confirmed: !!r.confirmed, confirmedAt: r.confirmed_at || '' });
  const nb = (v) => (v === undefined ? null : v);
  const seOut = (s) => ({ student_id: s.sid, date: s.date, status: s.status || null, in_at: s.inAt || null, out_at: s.outAt || null, late_min: s.lateMin || 0, lesson: nb(s.lesson), solve: nb(s.solve), test: nb(s.test), makeup: !!s.makeup, score: (s.score === '' || s.score == null) ? null : s.score, reason: s.reason || null, memo: s.memo || null, makeup_date: s.makeupDate || null, kind: s.kind || null, note: s.note || {}, confirmed: !!s.confirmed, confirmed_at: s.confirmed ? (s.confirmedAt || new Date().toISOString()) : null, updated_at: new Date().toISOString() });

  window.API = {
    digits,
    async init() {
      if (!window.supabase) throw new Error('서버 연결 라이브러리를 불러오지 못했습니다.');
      sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
      session = must(await sb.auth.getSession()).session;
      sb.auth.onAuthStateChange((_e, s) => { session = s; });
    },
    async me() {
      if (!uid()) return null;
      const { data, error } = await sb.from('members').select('*').eq('id', uid()).maybeSingle();
      if (error) throw new Error(korean(error.message || String(error)));
      return data || { id: uid(), status: 'pending', role: 'parent', name: '' };
    },
    async signIn(phone, password) {
      const d = must(await sb.auth.signInWithPassword({ email: toEmail(phone), password }));
      session = d.session; return this.me();
    },
    async signUp(d) {
      const res = must(await sb.auth.signUp({
        email: toEmail(d.phone), password: d.password,
        options: { data: { name: d.name, phone: digits(d.phone), child_note: d.child_note, terms_version: C.TERMS_VERSION + (d.consent ? '+enroll' : ''), consent: d.consent || null } }
      }));
      if (!res.session) throw new Error('서버 설정에서 "Confirm email" 을 꺼 주세요. (안내서 참고)');
      session = res.session; return this.me();
    },
    // 가입 신청 때 한 등록 동의 (내 계정에 남아 있는 기록)
    async myConsent() { const u = await sb.auth.getUser(); const md = (u.data && u.data.user && u.data.user.user_metadata) || {}; return md.consent || null; },
    // 가입 전 화면에 보여 줄 등록 동의서 문구 (원장님이 고친 문구)
    async enrollDocsPublic() { return must(await sb.rpc('enroll_docs')) || {}; },
    async signOut() { await sb.auth.signOut(); session = null; },

    // 읽기
    async students(role) {
      // 선생님은 연락처를 뺀 담당 학생 목록만 받습니다.
      if (role === 'teacher') return (must(await sb.rpc('teacher_students')) || []).map(stIn);
      return must(await sb.from('students').select('*').order('name')).map(stIn); },
    async monthData(ym) {
      const from = ym + '-01', y = +ym.slice(0, 4), m = +ym.slice(5);
      const to = (m === 12 ? (y + 1) + '-01' : y + '-' + String(m + 1).padStart(2, '0')) + '-01';
      /* 학부모 계정은 한 달이 지난 수업 기록을 서버에서 받지 못합니다(서버 규칙).
         회차 계산에 필요한 출결(상태 · 보강 표시)만 sessions_light 로 따로 받습니다. 서버에 그 기능이 아직 없으면 그냥 건너뜁니다. */
      const [ss, ds, lt] = await Promise.all([
        sb.from('sessions').select('*').gte('date', from).lt('date', to),
        sb.from('days').select('*').gte('date', from).lt('date', to),
        sb.rpc('sessions_light', { d_from: from, d_to: to }).then((r) => (r && !r.error && Array.isArray(r.data)) ? r.data : [], () => [])
      ]);
      const full = must(ss).map(seIn), have = new Set(full.map((x) => x.sid + '_' + x.date));
      (lt || []).forEach((r) => { if (have.has(r.student_id + '_' + r.date)) return;
        full.push({ sid: r.student_id, date: r.date, status: r.status || '', inAt: r.in_at || '', outAt: r.out_at || '', lateMin: r.late_min || 0, lesson: null, solve: null, test: null, makeup: !!r.makeup, score: null, reason: '', memo: '', makeupDate: r.makeup_date || '', kind: r.kind || '', note: Object.assign({}, r.mark ? { mark: r.mark } : {}, r.mk_time ? { mkTime: r.mk_time } : {}, r.units ? { units: r.units } : {}, r.nje ? { nje: r.nje } : {}), confirmed: !!r.confirmed, confirmedAt: '', light: true }); });
      return { sessions: full, days: must(ds).map((r) => ({ date: r.date, unit: r.unit || '', testName: r.test_name || '', testRange: r.test_range || '', hw: r.hw || '' })) };
    },
    async tuition() { return must(await sb.from('tuition').select('*')).map((r) => ({ sid: r.student_id, ym: r.ym, paid: !!r.paid, at: r.paid_at || '' })); },
    async plans() { return must(await sb.from('plans').select('*')).map((r) => ({ sid: r.student_id, ym: r.ym, data: r.data || {} })); },
    async savePlan(sid, ym, data) { must(await sb.from('plans').upsert({ student_id: sid, ym, data })); },
    async settings() { const { data } = await sb.from('settings').select('data').eq('id', 1).maybeSingle(); return (data && data.data) || {}; },

    // 쓰기 (원장님만 통과)
    async saveStudent(id, d) {
      if (id) { must(await sb.from('students').update(stOut(d)).eq('id', id)); return id; }
      return must(await sb.from('students').insert(stOut(d)).select('id').single()).id;
    },
    async deleteStudent(id) { must(await sb.from('students').delete().eq('id', id)); },
    async saveSession(s) { const row = seOut(s); if (row.confirmed) { const u = await sb.auth.getUser(); row.confirmed_by = (u.data && u.data.user && u.data.user.id) || null; } else row.confirmed_by = null; must(await sb.from('sessions').upsert(row)); },
    async saveDay(date, d) { must(await sb.from('days').upsert({ date, unit: d.unit || null, test_name: d.testName || null, test_range: d.testRange || null, hw: d.hw || null })); },
    async saveTuition(t) { must(await sb.from('tuition').upsert({ student_id: t.sid, ym: t.ym, paid: !!t.paid, paid_at: t.at || null })); },
    async saveSettings(d) { must(await sb.from('settings').upsert({ id: 1, data: d })); },

    // 가입 승인
    async members() { return must(await sb.from('members').select('*').order('created_at', { ascending: false })); },
    async guardians() { return must(await sb.from('guardians').select('*')); },
    async approve(memberId, role, studentIds) {
      must(await sb.from('members').update({ status: 'approved', role, approved_at: new Date().toISOString() }).eq('id', memberId));
      must(await sb.from('guardians').delete().eq('member_id', memberId));
      if (role === 'parent' && studentIds.length) must(await sb.from('guardians').insert(studentIds.map((sid) => ({ member_id: memberId, student_id: sid }))));
    },
    async reject(memberId) {
      must(await sb.from('members').update({ status: 'rejected' }).eq('id', memberId));
      must(await sb.from('guardians').delete().eq('member_id', memberId));
    },

    // 상담 신청
    async consultSubmit(d) { must(await sb.rpc('submit_consult', { p_name: d.name, p_phone: d.phone, p_grade: d.grade, p_message: d.message, p_agreed: !!d.agreed })); },
    async consults() { return must(await sb.from('consults').select('*').order('created_at', { ascending: false }).limit(200)); },
    /* 원장님이 방문 상담을 직접 넣을 때 (원장 계정만 가능 · 서버 규칙 consults_admin) */
    async consultAdd(d) { must(await sb.from('consults').insert({ name: String(d.name || '').trim(), phone: digits(d.phone), grade: d.grade || null, message: d.message || null, record: d.record || {} })); },
    async consultUpdate(id, patch) { must(await sb.from('consults').update(patch).eq('id', id)); },
    /* 상담 기록에 붙이는 파일: 비공개 보관함 papers 의 "consult/상담ID/…" 아래에 둡니다(원장 계정만 올리고 볼 수 있음). 지울 때는 파일도 함께 지웁니다. */
    async consultFileUpload(cid, file) {
      const ext = (String(file.name || '').match(/\.([A-Za-z0-9]{1,5})$/) || [, 'jpg'])[1].toLowerCase();
      const path = 'consult/' + cid + '/' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + '.' + ext;
      must(await sb.storage.from('papers').upload(path, file, { contentType: file.type || undefined, upsert: false }));
      return path;
    },
    async consultFileRemove(path) { must(await sb.storage.from('papers').remove([path])); },
    async consultDelete(id) {
      try { const r = await sb.from('consults').select('record').eq('id', id).maybeSingle(); const fl = ((r.data && r.data.record && r.data.record.files) || []).map((f) => f.path).filter(Boolean); if (fl.length) await sb.storage.from('papers').remove(fl); } catch (e) {}
      must(await sb.from('consults').delete().eq('id', id)); },
    // 원장님·선생님만 보는 메모
    async privMonth(ym) { const from = ym + '-01', y = +ym.slice(0, 4), m = +ym.slice(5), to = (m === 12 ? (y + 1) + '-01' : y + '-' + String(m + 1).padStart(2, '0')) + '-01';
      return must(await sb.from('session_private').select('*').gte('date', from).lt('date', to)).map((r) => ({ sid: r.student_id, date: r.date, memo: r.memo || '' })); },
    async savePriv(sid, date, memo) { must(await sb.from('session_private').upsert({ student_id: sid, date, memo: memo || null, updated_at: new Date().toISOString() })); },
    // 앱 알림(푸시)
    pushSupported() { return !!(C.VAPID_PUBLIC_KEY && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window); },
    async pushState() { if (!this.pushSupported()) return 'unsupported'; if (Notification.permission === 'denied') return 'denied';
      const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription(); return sub ? 'on' : 'off'; },
    async pushSubscribe() {
      if (!this.pushSupported()) throw new Error('이 기기에서는 앱 알림을 쓸 수 없습니다. 아이폰은 사파리에서 "홈 화면에 추가"한 앱에서만 됩니다.');
      const perm = await Notification.requestPermission(); if (perm !== 'granted') throw new Error('알림이 허용되지 않았습니다. 휴대폰 설정에서 이 앱의 알림을 켜 주세요.');
      const raw = atob(C.VAPID_PUBLIC_KEY.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((C.VAPID_PUBLIC_KEY.length + 3) % 4)), key = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) key[i] = raw.charCodeAt(i);
      const reg = await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
      const j = sub.toJSON();
      must(await sb.from('push_subs').upsert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, ua: navigator.userAgent.slice(0, 200) }));
    },
    async pushUnsubscribe() { const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription(); if (!sub) return;
      await sb.from('push_subs').delete().eq('endpoint', sub.endpoint); await sub.unsubscribe(); },
    async sendPush(p) { const r = await sb.functions.invoke('send-push', { body: p });
      if (r.error) { let msg = r.error.message || '알림을 보내지 못했습니다.'; try { const j = await r.error.context.json(); if (j && j.error) msg = j.error; } catch (e) {} throw new Error(/not found|404|Failed to send/i.test(msg) ? '알림 보내는 기능(send-push)이 서버에 아직 없습니다. 서버설정 폴더의 "앱알림-설정안내.txt"를 따라 올려 주세요.' : msg); }
      if (r.data && r.data.error) throw new Error(r.data.error); return r.data || {}; },
    // 원장님·선생님 의견 교류
    async commentsMonth(ym) { const from = ym + '-01', y = +ym.slice(0, 4), m = +ym.slice(5), to = (m === 12 ? (y + 1) + '-01' : y + '-' + String(m + 1).padStart(2, '0')) + '-01';
      return must(await sb.from('staff_comments').select('*').gte('date', from).lt('date', to).order('created_at')).map((r) => ({ id: r.id, sid: r.student_id, date: r.date, authorId: r.author_id, name: r.author_name || '', role: r.author_role || '', body: r.body, createdAt: r.created_at })); },
    async addComment(sid, date, body, name, role) { const r = must(await sb.from('staff_comments').insert({ student_id: sid, date, body, author_name: name, author_role: role }).select('*').single());
      return { id: r.id, sid: r.student_id, date: r.date, authorId: r.author_id, name: r.author_name || '', role: r.author_role || '', body: r.body, createdAt: r.created_at }; },
    async deleteComment(id) { must(await sb.from('staff_comments').delete().eq('id', id)); },
    // 월말 종합 의견
    async reports() { return must(await sb.from('reports').select('*')).map((r) => ({ sid: r.student_id, ym: r.ym, body: r.body || '' })); },
    async saveReport(sid, ym, body) { must(await sb.from('reports').upsert({ student_id: sid, ym, body: body || null, updated_at: new Date().toISOString() })); },
    // 시험지 스캔: 파일은 공개하지 않는 보관함에 두고, 볼 때마다 5분짜리 주소를 받아서 엽니다.
    async papers() { return must(await sb.from('papers').select('*').order('created_at', { ascending: false }).limit(1000)).map((r) => ({ id: r.id, sid: r.student_id, date: r.date, path: r.path, name: r.name || '', size: r.size || 0, createdAt: r.created_at })); },
    async uploadPaper(sid, date, file) {
      const ext = (String(file.name || '').match(/\.([A-Za-z0-9]{1,5})$/) || [, 'jpg'])[1].toLowerCase();
      const path = sid + '/' + date + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + '.' + ext;
      must(await sb.storage.from('papers').upload(path, file, { contentType: file.type || undefined, upsert: false }));
      must(await sb.from('papers').insert({ student_id: sid, date, path, name: file.name || path, size: file.size || 0 }));
    },
    async paperUrl(path) { return must(await sb.storage.from('papers').createSignedUrl(path, 300)).signedUrl; },
    async paperBlob(path) { return must(await sb.storage.from('papers').download(path)); },
    async deletePaper(p) { must(await sb.storage.from('papers').remove([p.path])); must(await sb.from('papers').delete().eq('id', p.id)); },
    // 학원 공지
    async notices() { return must(await sb.from('notices').select('*').order('pinned', { ascending: false }).order('created_at', { ascending: false }).limit(100)); },
    async saveNotice(n) { const row = { title: n.title, body: n.body || '', pinned: !!n.pinned, updated_at: new Date().toISOString() };
      if (n.id) { must(await sb.from('notices').update(row).eq('id', n.id)); return n.id; }
      return must(await sb.from('notices').insert(row).select('id').single()).id; },
    async deleteNotice(id) { must(await sb.from('notices').delete().eq('id', id)); },
    // 1:1 문의
    async inquiries() { return must(await sb.from('inquiries').select('*').order('created_at', { ascending: false }).limit(200)); },
    async inquirySubmit(d) { must(await sb.from('inquiries').insert({ student_id: d.student_id || null, body: d.body })); },
    /* 원장님이 먼저 보내는 메시지: 받는 학부모의 대화에 답글만 있는 줄로 넣습니다 (서버 규칙 inquiries_insert_admin 필요) */
    async inquirySend(d) { must(await sb.from('inquiries').insert({ member_id: d.member_id, student_id: d.student_id || null, body: '', reply: d.text, replied_at: new Date().toISOString() })); },
    async inquiryReply(id, reply) { must(await sb.from('inquiries').update({ reply: reply, replied_at: new Date().toISOString() }).eq('id', id)); },
    async inquiryDelete(id) { must(await sb.from('inquiries').delete().eq('id', id)); },

    // 패드
    // 등원·하원 알림: 서버가 방금 기록된 출결을 확인하고 문구를 직접 만들어 보냅니다.
    async attendPush(code, mode) { const r = await sb.functions.invoke('send-push', { body: { kind: 'attend', code: code, mode: mode } }); if (r.error) throw new Error(r.error.message || '알림을 보내지 못했습니다.'); return r.data || {}; },
    async setAttendPush(on) { must(await sb.rpc('set_attend_push', { p_on: !!on })); },
    // 접속 기록(설치 여부·마지막 접속)과, 원장님 화면용 학부모별 알림 기기 수
    async touch(installed) { must(await sb.rpc('touch_me', { p_installed: !!installed })); },
    async pushCounts() { const rows = must(await sb.from('push_subs').select('member_id')); const n = {}; rows.forEach((r) => { n[r.member_id] = (n[r.member_id] || 0) + 1; }); return n; },
    // 등록 동의 기록: 학부모가 자기 자녀에 대해 남기고, 원장님이 봅니다.
    async consents() { return must(await sb.from('consents').select('id,student_id,who,items,snapshot,agreed_at')).map((r) => ({ id: r.id, sid: r.student_id, who: r.who || '', items: r.items || [], snapshot: r.snapshot || [], at: r.agreed_at })); },
    async saveConsent(sid, d) { must(await sb.from('consents').insert({ student_id: sid, who: d.who, items: d.items, snapshot: d.snapshot })); },
    async deleteConsents(sid) { must(await sb.from('consents').delete().eq('student_id', sid)); },
    async padWho(code) { return must(await sb.rpc('pad_who', { p_code: code })); },
    async padCheck(code, mode) { return must(await sb.rpc('pad_check', { p_code: code, p_mode: mode })); }
  };
})();
