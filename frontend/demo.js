/* Versão online (GitHub Pages) da Strongym.
   Como o GitHub Pages não corre PHP nem MySQL, esta versão imita a mesma API do backend
   (login, register, logout, state, action) e guarda os dados neste navegador.
   A base de dados começa a zero, apenas com os dois donos/administradores.
   Com o backend (../backend, PHP + MySQL no WampServer) o config.js desliga este modo e o site usa a API. */
window.StrongGymDemo = (() => {
  const key = 'stronggym-online-v2';
  const OWNERS = [['RodrigoAlmeida', 'Rodrigo Almeida'], ['GuilhermeSantos', 'Guilherme Santos']];
  /* Só o hash (PBKDF2-SHA256, 100 000 iterações, formato "sal:hash") fica no código público.
     A palavra-passe está em PALAVRA-PASSE-DONOS.txt, que não vai para o GitHub.
     Para a mudar, corre na consola do navegador (no site, com sessão terminada):
       await (async p=>{const s=[...crypto.getRandomValues(new Uint8Array(16))].map(b=>b.toString(16).padStart(2,'0')).join('');const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(p),'PBKDF2',false,['deriveBits']);const b=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:new TextEncoder().encode(s),iterations:100000},k,256);return s+':'+[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');})('NOVA-PALAVRA-PASSE')
     e cola aqui o resultado. Nota: o login dos donos precisa de HTTPS ou localhost (crypto.subtle). */
  const OWNER_PASSWORD_HASH = '0b7d054547275cc9d3a9b80b8becbf79:a07caf7ca747d75da411c99033a19cbd056d516b2c2cf4856cedf2761961b56a';
  const CATALOG = 2;
  const OWNER_PLAN = {id: 'owner', name: 'Dono', price: 0, hidden: true, features: ['Acesso total e gratuito', 'Área de membro e de administração', 'My Plan completo (ginásio e casa)', 'Leitor de comida no telemóvel, sem instalar a app']};
  let db = null;
  const today = () => new Date().toLocaleDateString('en-CA');
  const nowIso = () => new Date().toISOString();
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  const copy = x => JSON.parse(JSON.stringify(x));
  const fail = (message, status = 400, code) => { const e = new Error(message); e.status = status; if (code) e.code = code; throw e; };
  const need = (ok, message, status, code) => { if (!ok) fail(message, status, code); };
  const load = () => { try { return JSON.parse(localStorage.getItem(key)); } catch (_) { return null; } };
  const save = () => { try { localStorage.setItem(key, JSON.stringify(db)); } catch (_) {} };

  async function hash(password, salt) {
    salt = salt || Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
    if (crypto.subtle) {
      const keyMaterial = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
      const bits = await crypto.subtle.deriveBits({name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 100000}, keyMaterial, 256);
      return salt + ':' + Array.from(new Uint8Array(bits), b => b.toString(16).padStart(2, '0')).join('');
    }
    let h = 0; for (const c of salt + password) h = (h * 31 + c.charCodeAt(0)) | 0; return salt + ':' + h;
  }
  const checkPassword = async (password, stored) => (await hash(password, stored.split(':')[0])) === stored;
  const validUsername = value => {
    const name = String(value || '').trim();
    need(name.length >= 3 && name.length <= 30, 'Nome de utilizador: indique entre 3 e 30 caracteres.');
    need(/^[A-Za-z0-9._-]+$/.test(name), 'O nome de utilizador só pode ter letras, números, pontos, hífens e underscores (sem espaços).');
    return name;
  };
  const findUser = name => db.users.find(u => u.username.toLowerCase() === String(name).toLowerCase());

  async function init() {
    db = load();
    if (!db || db.version !== 2) {
      const response = await fetch('./demo-seed.json');
      if (!response.ok) throw new Error('Não foi possível carregar a aplicação.');
      const seed = await response.json();
      db = {version: 2, session: null, users: [], plans: seed.plans || [], challenges: (seed.challenges || []).map(c => ({...c, joined: undefined, progress: undefined})),
        classes: [], notices: [], leads: [], staff: [], shifts: [], bookings: [], visits: [], completions: [], workouts: {}, progress: [],
        tickets: [], noticeReads: [], challengeJoins: [], challengeRewards: {}, capacity: (seed.occupancy && seed.occupancy.capacity) || 80};
    }
    /* Catálogo (assinaturas e desafios) novo: atualiza também os navegadores que já tinham dados guardados. */
    if (db.catalog !== CATALOG) {
      try {
        const response = await fetch('./demo-seed.json');
        const seed = await response.json();
        db.plans = seed.plans || db.plans;
        db.challenges = (seed.challenges || db.challenges).map(c => ({...c, joined: undefined, progress: undefined}));
        db.catalog = CATALOG;
      } catch (_) {} // sem rede: fica para a próxima visita
    }
    db.plans = db.plans.filter(p => p.id !== 'owner').concat([OWNER_PLAN]);
    for (const [login, name] of OWNERS) {
      const owner = findUser(login);
      /* Também substitui a antiga palavra-passe '12345' nos navegadores que já tinham dados guardados. */
      if (owner) owner.password = OWNER_PASSWORD_HASH;
      else db.users.push({id: uid(), username: login, password: OWNER_PASSWORD_HASH,
        data: {username: login, name, email: '', phone: '', goal: 'Melhorar a forma física', plan: 'owner', role: 'admin', memberSince: today()}});
    }
    for (const u of db.users) u.data.id = u.id;
    save();
  }

  function currentUser() {
    const user = db.users.find(u => u.id === db.session);
    need(user, 'Inicia sessão para continuar.', 401);
    return user;
  }

  function newUser(login, passwordHash) {
    const plans = db.plans.filter(p => !p.hidden);
    const id = uid();
    const user = {id, username: login, password: passwordHash, data: {id, username: login, name: login, email: '', phone: '', goal: 'Melhorar a forma física', plan: plans[0] ? plans[0].id : 'basic', role: 'member', memberSince: today()}};
    db.users.push(user);
    return user;
  }

  function monthCounts(userId) {
    const month = today().slice(0, 7);
    const visits = new Set(db.visits.filter(v => v.userId === userId && v.entered.slice(0, 7) === month).map(v => v.entered.slice(0, 10))).size;
    const workouts = db.completions.filter(c => c.userId === userId && c.day.slice(0, 7) === month).length;
    return {month, visits, workouts};
  }
  function awardChallenges(userId) {
    const {month, visits, workouts} = monthCounts(userId);
    for (const c of db.challenges) {
      const current = ['treinos', 'workouts'].includes(c.unit) ? workouts : visits;
      const k = userId + '|' + c.id + '|' + month;
      if (db.challengeJoins.some(j => j.userId === userId && j.challengeId === c.id) && current >= c.target && !(k in db.challengeRewards)) db.challengeRewards[k] = c.points;
    }
  }

  function state() {
    const me = currentUser(), u = copy(me.data), id = me.id;
    const visits = db.visits.filter(v => v.userId === id).sort((a, b) => b.entered.localeCompare(a.entered)).map(v => ({id: v.id, date: v.entered.slice(0, 10), entered: v.entered, exited: v.exited}));
    const completed = db.completions.filter(c => c.userId === id).map(c => c.day).sort();
    const workout = copy(db.workouts[id] || {id: 'starter', title: 'Treino de adaptação', subtitle: 'Plano inicial · corpo inteiro', trainer: 'Equipa Strongym', exercises: [{name: 'Agachamento', sets: 3, reps: '12', rest: '60 s'}, {name: 'Remada', sets: 3, reps: '12', rest: '60 s'}, {name: 'Prancha', sets: 3, reps: '30 s', rest: '45 s'}]});
    workout.completedDates = completed;
    const visitDays = new Set(visits.map(v => v.date)), active = new Set([...visitDays, ...completed]);
    const start = new Date(today() + 'T12:00:00'); start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    const monday = start.toLocaleDateString('en-CA');
    let streak = 0; const cursor = new Date(today() + 'T12:00:00');
    if (!active.has(cursor.toLocaleDateString('en-CA'))) cursor.setDate(cursor.getDate() - 1);
    while (active.has(cursor.toLocaleDateString('en-CA'))) { streak++; cursor.setDate(cursor.getDate() - 1); }
    const month = today().slice(0, 7);
    let points = visitDays.size * 25 + completed.length * 50;
    for (const [k, v] of Object.entries(db.challengeRewards)) if (k.startsWith(id + '|')) points += v;
    const challenges = db.challenges.map(c => ({...copy(c), joined: db.challengeJoins.some(j => j.userId === id && j.challengeId === c.id),
      current: (['treinos', 'workouts'].includes(c.unit) ? completed : [...visitDays]).filter(d => d.slice(0, 7) === month).length}));
    const reads = new Set(db.noticeReads.filter(r => r.userId === id).map(r => r.noticeId));
    const result = {user: u, plans: copy(db.plans), classes: db.classes.map(c => ({...copy(c), booked: db.bookings.filter(b => b.classId === c.id).length})),
      bookings: db.bookings.filter(b => b.userId === id).map(b => b.classId), visits, workout,
      progress: db.progress.filter(p => p.userId === id).sort((a, b) => a.day.localeCompare(b.day)).map(p => copy(p.data)),
      products: [], orders: [], challenges, notices: db.notices.map(n => ({...copy(n), read: reads.has(n.id)})),
      tickets: db.tickets.filter(t => t.userId === id).slice().reverse().map(t => copy(t.data)),
      occupancy: {current: db.visits.filter(v => !v.exited).length, capacity: db.capacity},
      stats: {weeklyVisits: [...visitDays].filter(d => d >= monday && d <= today()).length, weeklyGoal: 4, points, streak}};
    if (u.role === 'admin') {
      const names = Object.fromEntries(db.users.map(x => [x.id, x.data.name]));
      result.admin = {members: db.users.map(x => copy(x.data)), leads: copy(db.leads), staff: copy(db.staff), shifts: copy(db.shifts),
        tickets: db.tickets.slice().reverse().map(t => ({...copy(t.data), memberId: t.userId, memberName: names[t.userId] || 'Membro'})),
        visits: db.visits.slice().sort((a, b) => b.entered.localeCompare(a.entered)).slice(0, 500).map(v => ({id: v.id, memberId: v.userId, name: names[v.userId] || 'Membro', date: v.entered.slice(0, 10), entered: v.entered, exited: v.exited})),
        revenue: []};
    }
    return result;
  }

  function overlaps(a, b) {
    const s1 = new Date(a.date + 'T' + a.time), s2 = new Date(b.date + 'T' + b.time);
    return s1 < new Date(s2.getTime() + b.duration * 60000) && s2 < new Date(s1.getTime() + a.duration * 60000);
  }
  const record = (list, id) => { const item = list.find(x => String(x.id) === String(id)); need(item, 'Registo não encontrado.', 404); return item; };
  const str = (v, label, min = 1, max = 500) => { const t = String(v ?? '').trim(); need(t.length >= min && t.length <= max, `${label}: indique entre ${min} e ${max} caracteres.`); return t; };

  function action(p) {
    const me = currentUser(), user = me.data, id = me.id, a = str(p.action, 'Ação', 1, 80);
    if (a.startsWith('admin.')) need(user.role === 'admin', 'Esta ação requer acesso de administração.', 403);
    switch (a) {
      case 'account.update': Object.assign(user, {name: str(p.name, 'Nome', 2, 100), phone: String(p.phone || '').trim(), goal: String(p.goal || '').trim()}); return 'Alteração guardada.';
      case 'subscription.change': { const plan = record(db.plans, p.plan); need(!plan.hidden || user.role === 'admin', 'Este plano não está disponível.', 403); user.plan = plan.id; return 'Plano atualizado. Não foi efetuada qualquer cobrança.'; }
      case 'class.book': {
        const c = record(db.classes, p.id);
        need(new Date(c.date + 'T' + c.time) > new Date(), 'Esta aula já começou.', 409);
        need(!db.bookings.some(b => b.userId === id && b.classId === c.id), 'Já tens uma reserva nesta aula.', 409);
        need(db.bookings.filter(b => b.classId === c.id).length < c.capacity, 'Esta aula está esgotada.', 409);
        need(!db.bookings.filter(b => b.userId === id).some(b => { const o = db.classes.find(x => x.id === b.classId); return o && overlaps(c, o); }), 'Já tens uma aula reservada neste horário.', 409);
        db.bookings.push({userId: id, classId: c.id}); return 'Lugar reservado. Bom treino!';
      }
      case 'class.cancel': db.bookings = db.bookings.filter(b => !(b.userId === id && b.classId === String(p.id))); return 'Reserva cancelada.';
      case 'checkin.toggle': {
        const activeVisit = db.visits.find(v => v.userId === id && !v.exited);
        if (activeVisit) { activeVisit.exited = nowIso(); return 'Check-out registado. Até ao próximo treino!'; }
        need(db.visits.filter(v => !v.exited).length < db.capacity, 'Lotação máxima atingida. Aguarda uma vaga.', 409);
        db.visits.push({id: uid(), userId: id, entered: nowIso(), exited: null}); awardChallenges(id); return 'Check-in registado. Bem-vindo à Strongym!';
      }
      case 'workout.complete': need(!db.completions.some(c => c.userId === id && c.day === today()), 'O treino de hoje já foi concluído.', 409); db.completions.push({userId: id, day: today()}); awardChallenges(id); return 'Treino concluído. Ganhaste 50 pontos!';
      case 'progress.add': {
        const d = str(p.date, 'Data', 10, 10); need(d <= today(), 'A data não pode ser futura.');
        const w = +p.weight, f = +p.bodyFat, wa = +p.waist;
        need(w >= 20 && w <= 400, 'Peso: indique um valor entre 20 e 400.'); need(f >= 1 && f <= 70, 'Gordura corporal: indique um valor entre 1 e 70.'); need(wa >= 30 && wa <= 250, 'Cintura: indique um valor entre 30 e 250.');
        const existing = db.progress.find(x => x.userId === id && x.day === d);
        const entry = {id: existing ? existing.id : uid(), date: d, weight: w, bodyFat: f, waist: wa};
        if (existing) existing.data = entry; else db.progress.push({id: entry.id, userId: id, day: d, data: entry});
        return 'Guardado com sucesso.';
      }
      case 'challenge.join': record(db.challenges, p.id); if (!db.challengeJoins.some(j => j.userId === id && j.challengeId === String(p.id))) db.challengeJoins.push({userId: id, challengeId: String(p.id)}); awardChallenges(id); return 'Estás no desafio. Vamos a isso!';
      case 'notifications.read': for (const n of db.notices) if (!db.noticeReads.some(r => r.userId === id && r.noticeId === n.id)) db.noticeReads.push({userId: id, noticeId: n.id}); return 'Guardado com sucesso.';
      case 'ticket.create': db.tickets.push({id: 'SUP-' + uid().slice(0, 8).toUpperCase(), userId: id, data: {id: '', subject: str(p.subject, 'Assunto', 3, 120), message: str(p.message, 'Mensagem', 5, 3000), status: 'Aberto', date: nowIso(), reply: ''}}); db.tickets[db.tickets.length - 1].data.id = db.tickets[db.tickets.length - 1].id; return 'Pedido enviado. A equipa irá responder aqui.';
      case 'admin.lead.add': db.leads.unshift({id: uid(), name: str(p.name, 'Nome', 2, 100), email: str(p.email, 'Email', 3, 254), interest: str(p.interest, 'Interesse', 2, 150), stage: 'Novo', date: today()}); return 'Guardado com sucesso.';
      case 'admin.lead.update': need(['Novo', 'Contactado', 'Visita marcada', 'Convertido', 'Perdido'].includes(p.stage), 'Estado de lead inválido.'); record(db.leads, p.id).stage = p.stage; return 'Guardado com sucesso.';
      case 'admin.staff.add': db.staff.push({id: uid(), name: str(p.name, 'Nome', 2, 100), email: str(p.email, 'Email', 3, 254), role: str(p.role, 'Função', 2, 80)}); return 'Guardado com sucesso.';
      case 'admin.shift.add': {
        record(db.staff, p.staffId); need(p.start < p.end, 'A hora de fim deve ser posterior à hora de início.');
        need(!db.shifts.some(s => s.staffId === p.staffId && s.date === p.date && p.start < s.end && s.start < p.end), 'Este funcionário já tem um turno neste horário.', 409);
        db.shifts.push({id: uid(), staffId: p.staffId, date: p.date, start: p.start, end: p.end}); return 'Guardado com sucesso.';
      }
      case 'admin.notice.add': db.notices.unshift({id: uid(), title: str(p.title, 'Título', 3, 120), body: str(p.body, 'Aviso', 3, 2000), date: nowIso()}); return 'Guardado com sucesso.';
      case 'admin.ticket.reply': { const t = db.tickets.find(x => x.id === String(p.id)); need(t, 'Pedido não encontrado.', 404); Object.assign(t.data, {reply: str(p.reply, 'Resposta', 3, 3000), status: 'Respondido'}); return 'Guardado com sucesso.'; }
      case 'admin.plan.assign': {
        need(db.users.some(x => x.id === p.memberId), 'Membro não encontrado.', 404);
        need(Array.isArray(p.exercises) && p.exercises.length >= 1 && p.exercises.length <= 30, 'Adiciona entre 1 e 30 exercícios.');
        db.workouts[p.memberId] = {id: uid(), title: str(p.title, 'Título', 3, 120), subtitle: String(p.subtitle || ''), trainer: user.name, exercises: p.exercises};
        return 'Guardado com sucesso.';
      }
      case 'admin.class.add': {
        const c = {id: uid(), title: str(p.title, 'Título', 2, 100), category: str(p.category, 'Categoria', 2, 50), trainer: str(p.trainer, 'Instrutor', 2, 100), date: str(p.date, 'Data', 10, 10), time: str(p.time, 'Hora', 5, 5), duration: +p.duration, capacity: +p.capacity, room: str(p.room, 'Sala', 1, 80)};
        need(c.duration >= 10 && c.duration <= 240, 'Duração: indique um valor entre 10 e 240.'); need(c.capacity >= 1 && c.capacity <= 200, 'Lotação: indique um valor entre 1 e 200.');
        need(new Date(c.date + 'T' + c.time) > new Date(), 'Não é possível criar uma aula no passado.');
        need(!db.classes.some(o => (o.room.toLowerCase() === c.room.toLowerCase() || o.trainer.toLowerCase() === c.trainer.toLowerCase()) && overlaps(c, o)), 'A sala ou o instrutor já tem uma aula neste horário.', 409);
        db.classes.push(c); return 'Guardado com sucesso.';
      }
      case 'admin.access.exit': { const v = db.visits.find(x => x.id === String(p.id) && !x.exited); need(v, 'Entrada ativa não encontrada.', 404); v.exited = nowIso(); return 'Guardado com sucesso.'; }
      default: fail('Ação não encontrada.', 404);
    }
  }

  async function request(path, body) {
    if (!db) await init();
    const snapshot = JSON.stringify(db);
    try {
      if (path === '/api/login' || path === '/api/register') {
        const login = validUsername(body && body.username);
        const password = String((body && body.password) || '');
        if (path === '/api/register') {
          need(password.length >= 5 && password.length <= 200, 'Palavra-passe: indique entre 5 e 200 caracteres.');
          need(!findUser(login), 'Já existe uma conta com este nome de utilizador. Escolhe outro.', 409);
          const user = newUser(login, await hash(password));
          db.session = user.id; save();
          return {user: copy(user.data), csrf: 'online'};
        }
        need(password.length >= 1, 'Palavra-passe: indique entre 1 e 200 caracteres.');
        const user = findUser(login);
        need(user, `O utilizador "${login}" não existe. Para entrares, tens primeiro de te registar com um nome de utilizador e uma palavra-passe.`, 404, 'user_not_found');
        need(await checkPassword(password, user.password), 'Palavra-passe incorreta.', 401, 'wrong_password');
        db.session = user.id; save();
        return {user: copy(user.data), csrf: 'online'};
      }
      if (path === '/api/state') { const result = state(); result.csrf = 'online'; save(); return result; }
      if (path === '/api/logout') { currentUser(); db.session = null; save(); return {ok: true}; }
      if (path === '/api/action') { const message = action(body || {}); save(); return {ok: true, message}; }
      fail('Endpoint não encontrado.', 404);
    } catch (error) {
      db = JSON.parse(snapshot);
      throw error;
    }
  }

  return {init, request};
})();
