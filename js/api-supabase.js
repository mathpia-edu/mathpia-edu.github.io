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
  const stIn = (r) => ({ id: r.id, name: r.name, school: r.school || '', sPhone: r.student_phone || '', gPhone: r.guardian_phone || '', gRel: r.guardian_rel || '모', klass: r.klass || '', teacher: r.teacher_id || '', code: r.code || '', codeSrc: r.code_src || '' });
  const stOut = (d) => ({ name: d.name, school: d.school || null, student_phone: d.sPhone || null, guardian_phone: d.gPhone || null, guardian_rel: d.gRel || null, klass: d.klass || null, teacher_id: d.teacher || null, code: d.code, code_src: d.codeSrc || null });
  const seIn = (r) => ({ sid: r.student_id, date: r.date, status: r.status || '', inAt: r.in_at || '', outAt: r.out_at || '', lateMin: r.late_min || 0, lesson: r.lesson, solve: r.solve, test: r.test, makeup: !!r.makeup, score: r.score, reason: r.reason || '', memo: r.memo || '', makeupDate: r.makeup_date || '', kind: r.kind || '', confirmed: !!r.confirmed, confirmedAt: r.confirmed_at || '' });
  const nb = (v) => (v === undefined ? null : v);
  const seOut = (s) => ({ student_id: s.sid, date: s.date, status: s.status || null, in_at: s.inAt || null, out_at: s.outAt || null, late_min: s.lateMin || 0, lesson: nb(s.lesson), solve: nb(s.solve), test: nb(s.test), makeup: !!s.makeup, score: (s.score === '' || s.score == null) ? null : s.score, reason: s.reason || null, memo: s.memo || null, makeup_date: s.makeupDate || null, kind: s.kind || null, confirmed: !!s.confirmed, confirmed_at: s.confirmed ? (s.confirmedAt || new Date().toISOString()) : null, updated_at: new Date().toISOString() });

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
        options: { data: { name: d.name, phone: digits(d.phone), child_note: d.child_note, terms_version: C.TERMS_VERSION } }
      }));
      if (!res.session) throw new Error('서버 설정에서 "Confirm email" 을 꺼 주세요. (안내서 참고)');
      session = res.session; return this.me();
    },
    async signOut() { await sb.auth.signOut(); session = null; },

    // 읽기
    async students(role) {
      // 선생님은 연락처를 뺀 담당 학생 목록만 받습니다.
      if (role === 'teacher') return (must(await sb.rpc('teacher_students')) || []).map(stIn);
      return must(await sb.from('students').select('*').order('name')).map(stIn); },
    async monthData(ym) {
      const from = ym + '-01', y = +ym.slice(0, 4), m = +ym.slice(5);
      const to = (m === 12 ? (y + 1) + '-01' : y + '-' + String(m + 1).padStart(2, '0')) + '-01';
      const [ss, ds] = await Promise.all([
        sb.from('sessions').select('*').gte('date', from).lt('date', to),
        sb.from('days').select('*').gte('date', from).lt('date', to)
      ]);
      return { sessions: must(ss).map(seIn), days: must(ds).map((r) => ({ date: r.date, unit: r.unit || '', testName: r.test_name || '', hw: r.hw || '' })) };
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
    async saveDay(date, d) { must(await sb.from('days').upsert({ date, unit: d.unit || null, test_name: d.testName || null, hw: d.hw || null })); },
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
    async consultUpdate(id, patch) { must(await sb.from('consults').update(patch).eq('id', id)); },
    async consultDelete(id) { must(await sb.from('consults').delete().eq('id', id)); },
    // 학원 공지
    async notices() { return must(await sb.from('notices').select('*').order('pinned', { ascending: false }).order('created_at', { ascending: false }).limit(100)); },
    async saveNotice(n) { const row = { title: n.title, body: n.body || '', pinned: !!n.pinned, updated_at: new Date().toISOString() };
      if (n.id) { must(await sb.from('notices').update(row).eq('id', n.id)); return n.id; }
      return must(await sb.from('notices').insert(row).select('id').single()).id; },
    async deleteNotice(id) { must(await sb.from('notices').delete().eq('id', id)); },
    // 1:1 문의
    async inquiries() { return must(await sb.from('inquiries').select('*').order('created_at', { ascending: false }).limit(200)); },
    async inquirySubmit(d) { must(await sb.from('inquiries').insert({ student_id: d.student_id || null, body: d.body })); },
    async inquiryReply(id, reply) { must(await sb.from('inquiries').update({ reply: reply, replied_at: new Date().toISOString() }).eq('id', id)); },
    async inquiryDelete(id) { must(await sb.from('inquiries').delete().eq('id', id)); },

    // 패드
    async padWho(code) { return must(await sb.rpc('pad_who', { p_code: code })); },
    async padCheck(code, mode) { return must(await sb.rpc('pad_check', { p_code: code, p_mode: mode })); }
  };
})();
