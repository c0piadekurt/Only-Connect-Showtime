'use strict';
/* Servidor de "Conexiones" — sin dependencias externas (solo Node >= 18). */
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const C = require('./src/js/common.js');

const PORT = process.env.PORT || 3000;
const HOST_PIN = process.env.HOST_PIN || '';
const DATA = process.env.DATA_DIR || path.join(__dirname, 'data');
const ASSETS = path.join(DATA, 'assets');
const MEDIA = path.join(DATA, 'media');
const PUB = path.join(__dirname, 'public');
const DB = path.join(DATA, 'rooms.json');
fs.mkdirSync(ASSETS, { recursive: true });
fs.mkdirSync(MEDIA, { recursive: true });

const SCENES = ['lobby', 'intro', 'grid', 'question', 'wallpick', 'wall', 'vowels', 'tiebreak', 'scores', 'blank'];
const FX = ['buzz', 'correct', 'wrong', 'reveal', 'glyph', 'wallFound', 'wallComplete', 'wallStrike', 'wallLost', 'wallTap'];
const CAPTAIN_ROUNDS = [1, 2, 3, 5];   // en estas rondas (la 5 es el desempate) solo pulsa el capitán de cada equipo; en la 4 puede pulsar cualquiera
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ico': 'image/x-icon' };

const E = (msg, code) => Object.assign(new Error(msg), { status: code || 400 });
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const rid = n => crypto.randomBytes(n).toString('hex');

/* ---------- Estado ---------- */
const rooms = new Map();
const clients = new Map();   // code -> Set<{res, pid}>
const conns = new Map();     // pid -> nº de conexiones

function freshState() {
  return {
    scene: 'lobby', round: 0, turn: 1, start: { 1: 0, 2: 0 },   // start: equipo que empieza cada ronda (0 = sin decidir)
    teams: [{ name: 'Equipo 1', score: 0 }, { name: 'Equipo 2', score: 0 }],
    used: { 1: {}, 2: {}, 3: {} }, q: null, wall: null, vow: null, tie: null, buzzTurnOnly: false,
    buzz: { open: false, allow: [1, 2], first: null },
    timer: { duration: 40000, running: false, endsAt: 0, remaining: 40000 },
    audio: { music: true, volume: 0.7 },
    music: { slot: '', nonce: 0, state: 'off', pos: 0, at: 0 },   // música del reloj de la ronda (state: off | playing | paused)
    log: [], ev: { id: 0, type: '' }, ver: 0,
  };
}
function samplePack() {
  try { return C.normalizePack(JSON.parse(fs.readFileSync(path.join(PUB, 'sample-pack.json'), 'utf8'))); }
  catch (e) { return C.normalizePack({}); }
}
function newRoom() {
  let code;
  do { code = Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[crypto.randomInt(24)]).join(''); } while (rooms.has(code));
  const room = { code, hostToken: rid(12), created: Date.now(), touched: Date.now(), pack: samplePack(), packVer: 1, state: freshState(), players: {} };
  rooms.set(code, room);
  return room;
}

/* ---------- Persistencia ---------- */
let saveTimer = null;
function dirty() { if (!saveTimer) saveTimer = setTimeout(save, 1500); }
function save() {
  saveTimer = null;
  try {
    const tmp = DB + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify([...rooms.values()]));
    fs.renameSync(tmp, DB);
  } catch (e) { console.error('No se pudo guardar:', e.message); }
}
function load() {
  try {
    for (const r of JSON.parse(fs.readFileSync(DB, 'utf8'))) {
      const t = r.state.timer;
      if (t.running) { t.remaining = Math.max(0, t.endsAt - Date.now()); t.running = false; }
      migrate(r);
      rooms.set(r.code, r);
    }
  } catch (e) { /* primera ejecución */ }
}
function migrate(r) {
  r.pack = C.normalizePack(r.pack);
  const s = r.state;
  s.used = s.used || {}; for (const k of [1, 2, 3]) s.used[k] = s.used[k] || {};
  if (s.buzzTurnOnly == null) s.buzzTurnOnly = false;
  if (s.vow && s.vow.stage === undefined) { s.vow = null; if (s.scene === 'vowels') s.scene = 'lobby'; }
  if (s.q && !s.q.play) s.q.play = { i: -1, nonce: 0, on: false };
  if (s.wall && !r.pack.r3[s.wall.idx]) { s.wall = null; if (s.scene === 'wall') s.scene = 'lobby'; }
  if (s.ev && s.ev.type === 'timeup') s.ev.type = '';
  s.music = { slot: '', nonce: 0, state: 'off', pos: 0, at: 0 };   // tras un reinicio del servidor no queda nada sonando
}

/* ---------- Recursos (músicas / texturas) ---------- */
let assetCache = { t: 0, v: {} };
function assets() {
  if (Date.now() - assetCache.t > 2000) {
    const v = {};
    try {
      for (const f of fs.readdirSync(ASSETS)) {
        const m = /^([a-z0-9_]+)\.(mp3|ogg|wav|m4a|aac|png|jpe?g|webp|gif|svg)$/i.exec(f);
        if (m && C.ALL_SLOTS.includes(m[1])) v[m[1]] = '/assets/' + f + '?v=' + Math.floor(fs.statSync(path.join(ASSETS, f)).mtimeMs);
      }
    } catch (e) { /* vacío */ }
    assetCache = { t: Date.now(), v };
  }
  return assetCache.v;
}

/* ---------- Vista pública (lo único que reciben pantalla y jugadores) ---------- */
function qList(p, r) { return r === 1 ? p.r1 : r === 2 ? p.r2 : []; }
function view(room, host) {
  const s = room.state, p = room.pack, st = p.settings;
  const hideScores = !host && s.scene === 'vowels';   // en vocales solo el presentador ve el marcador y el reloj
  const v = {
    code: room.code, now: Date.now(), ver: s.ver, packVer: room.packVer, title: p.title,
    scene: s.scene, round: s.round, turn: s.turn, start: s.start || { 1: 0, 2: 0 },
    teams: hideScores ? s.teams.map(t => ({ name: t.name, score: null })) : s.teams,
    players: Object.values(room.players).map(pl => ({ id: pl.id, name: pl.name, team: pl.team, captain: !!pl.captain && (pl.team === 1 || pl.team === 2), online: (conns.get(pl.id) || 0) > 0 })),
    captainOnly: CAPTAIN_ROUNDS.includes(s.round),
    buzz: s.buzz, timer: hideScores ? { duration: 0, running: s.timer.running, endsAt: 0, remaining: 0 } : s.timer, audio: s.audio, music: s.music, ev: s.ev, buzzTurnOnly: s.buzzTurnOnly,
    settings: { wallFree: st.wallFree, wallLives: st.wallLives, vowelsPts: st.vowelsPts, vowelsPenalty: st.vowelsPenalty, scoring1: st.scoring1, scoring2: st.scoring2, steal: st.steal },
    rule: C.rules(s.round, st), roundName: C.ROUND_NAMES[s.round] || '',
    used: s.used, gridN: { 1: 6, 2: 6 },
    q: null, wall: null, vow: null, tie: null, assets: assets(),
  };
  if (s.q) {
    const qd = qList(p, s.q.round)[s.q.idx];
    if (qd) {
      const pc = c => ({ t: c.t, text: c.text, src: c.src });
      v.q = {
        round: s.q.round, idx: s.q.idx, glyph: s.q.idx % 6, shown: s.q.shown, total: qd.clues.length,
        clues: qd.clues.slice(0, s.q.shown).map(pc), revealed: s.q.revealed,
        connection: s.q.revealed ? qd.connection : null,
        answer: s.q.revealed && s.q.round === 2 && qd.answer ? pc(qd.answer) : null,
        points: s.q.round === 1 ? st.scoring1 : st.scoring2, play: s.q.play,
      };
    }
  }
  if (s.wall && p.r3[s.wall.idx]) {
    const w = s.wall, wd = p.r3[w.idx], hidden = w.status === 'hidden';
    const text = id => wd.groups[id >> 2].items[id & 3];
    const foundIds = new Set();
    const found = w.found.map((f, pos) => {
      const ids = [0, 1, 2, 3].map(i => f.g * 4 + i); ids.forEach(i => foundIds.add(i));
      return { pos, g: f.g, forced: f.forced, texts: ids.map(text), connection: w.shownConn[f.g] ? wd.groups[f.g].connection : null };
    });
    const tiles = w.order.filter(id => !foundIds.has(id)).map(id => ({ id, text: hidden ? null : text(id) }));
    const allFound = w.found.length === 4 && !w.found.some(f => f.forced);
    v.wall = {
      idx: w.idx, team: w.team, control: w.control, status: w.status, strikes: w.strikes,
      lives: st.wallLives, free: st.wallFree, found, tiles, selected: w.selected, flash: w.flash,
      connPts: w.connPts, scored: w.scored, shownConn: w.shownConn,
      bonusReady: allFound, bonusGiven: !!w.bonusGiven, bonusPts: st.wallBonus,
    };
  }
  if (s.vow && p.r4[s.vow.cat]) {
    const c = p.r4[s.vow.cat], it = c.items[s.vow.idx];
    v.vow = {
      cat: s.vow.cat, name: c.category, total: c.items.length, stage: s.vow.stage, idx: s.vow.idx,
      item: s.vow.stage === 'cat' || !it ? null : { display: C.vowelless(it.answer), hint: it.hint, answer: s.vow.stage === 'sol' ? it.answer : null },
    };
  }
  if (s.tie && p.r5[s.tie.idx]) {   // desempate: la pista solo se envía cuando está en pantalla; la respuesta, solo tras el veredicto
    const it = p.r5[s.tie.idx];
    v.tie = { stage: s.tie.stage, winner: s.tie.winner, item: s.tie.stage === 'intro' ? null : { display: C.vowelless(it.answer), hint: it.hint, answer: s.tie.stage === 'sol' ? it.answer : null } };
  }
  return v;
}
function broadcast(room) {
  const set = clients.get(room.code);
  if (!set || !set.size) return;
  const d = { true: 'data: ' + JSON.stringify(view(room, true)) + '\n\n', false: 'data: ' + JSON.stringify(view(room, false)) + '\n\n' };
  for (const c of set) { try { c.res.write(d[c.host]); } catch (e) { /* cerrado */ } }
}
function touch(room) { room.touched = Date.now(); room.state.ver++; dirty(); broadcast(room); }

/* ---------- Lógica de juego ---------- */
const fx = (s, type, team) => { s.ev = { id: s.ev.id + 1, type, team: team || 0 }; };
function addScore(s, team, delta, reason, flag) {
  s.teams[team - 1].score += delta;
  s.log.push({ team, delta, reason, flag: flag || null });
  if (s.log.length > 300) s.log.shift();
}
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function timerLeft(t) { return t.running ? Math.max(0, t.endsAt - Date.now()) : t.remaining; }
/* Música del reloj: empieza al arrancar el reloj y suena HASTA EL FINAL del archivo, aunque se acabe el tiempo
   (el aviso de fin de tiempo va dentro de la música). Solo se detiene si el presentador pausa el reloj
   (se reanuda al volver a arrancarlo), lo reinicia, cambia de escena o pulsa «Parar música». */
function musicSlot(s) {
  if (s.scene === 'question' && s.q) return 'music_round' + s.q.round;
  if (s.scene === 'wall') return 'music_wall';
  if (s.scene === 'vowels') return 'music_round4';
  return '';
}
function endQuestion(s) { if (s.q && !s.q.turnDone) { s.q.turnDone = true; s.turn = 3 - s.turn; } }   // al terminar una pregunta (respuesta revelada o puntuada) el turno pasa al otro equipo, una sola vez por pregunta
function turnRound(s) { return s.scene === 'question' && !!s.q && (s.q.round === 1 || s.q.round === 2); }   // rondas 1-2: música que se para al pulsar y solo pulsa el equipo con el turno
function buzzHalt(s) { const t = s.timer; if (t.running) { t.remaining = timerLeft(t); t.running = false; } musicPause(s); }   // pulsación en rondas 1-2: pausa reloj y música
function vowOpen(s, force) {   // ronda 4: pulsadores abiertos y reiniciados para ambos equipos mientras quede tiempo
  if (timerLeft(s.timer) <= 0) return;
  if (force || s.buzz.open || s.buzz.first) s.buzz = { open: true, allow: [1, 2], first: null };
}
function musicStop(s) { s.music = { slot: '', nonce: s.music ? s.music.nonce : 0, state: 'off', pos: 0, at: 0 }; }
function musicStart(s) {
  const slot = musicSlot(s), m = s.music;
  if (!slot) { musicStop(s); return; }
  if (m.slot === slot && m.state === 'playing') return;                                  // ya suena (p. ej. se añade tiempo tras acabar)
  if (m.slot === slot && m.state === 'paused') { m.state = 'playing'; m.at = Date.now(); return; }   // reanudar donde se quedó
  s.music = { slot, nonce: Date.now(), state: 'playing', pos: 0, at: Date.now() };
}
function musicPause(s) { const m = s.music; if (m.state === 'playing') { m.pos += Date.now() - m.at; m.state = 'paused'; } }
function finishWall(room) {
  const s = room.state; if (!s.wall) return;
  s.wall.status = 'done'; s.wall.selected = [];
  const t = s.timer; if (t.running) { t.remaining = timerLeft(t); t.running = false; }
}
function wallAuto(s, w, pts, reason) { if (pts > 0) { addScore(s, w.team, pts, reason, 'auto'); w.autoPts = (w.autoPts || 0) + pts; } }   // puntos que se suman solos
const WALL_REVEAL_MS = 300;      // pausa entre marcar la 4.ª ficha y revelar si es correcta
const wallBusy = new WeakSet();  // muros con una selección de 4 fichas esperando a revelarse (no se guarda en disco)
function wallTap(room, id, who) {
  const s = room.state, w = s.wall, st = room.pack.settings;
  if (!w || w.status !== 'playing' || !s.timer.running) throw E('El muro no está en juego ahora mismo');
  if (!Number.isInteger(id) || id < 0 || id > 15) throw E('Casilla no válida');
  if (who !== 'host') {   // los jugadores solo pueden tocar fichas si son el capitán del equipo que juega el muro
    if (w.control !== 'team') throw E('El presentador controla las fichas', 403);
    if (who.team !== w.team) throw E('Este muro lo juega el otro equipo', 403);
    if (!who.captain) throw E('En el muro solo toca las fichas el capitán', 403);
  }
  if (wallBusy.has(w)) return;     // mientras se espera a revelar la 4.ª ficha no se admiten más toques
  const g = id >> 2;
  if (w.found.some(f => f.g === g)) return;
  const k = w.selected.indexOf(id);
  if (k >= 0) w.selected.splice(k, 1); else if (w.selected.length < 4) { w.selected.push(id); fx(s, 'wallTap'); }
  if (w.selected.length < 4) return;
  wallBusy.add(w);                 // 4.ª ficha marcada: se deja medio segundo antes de revelar si es correcta o no
  setTimeout(() => { wallBusy.delete(w); if (room.state.wall === w && w.status === 'playing' && w.selected.length === 4) { wallResolve(room); touch(room); } }, WALL_REVEAL_MS);
}
function wallResolve(room) {
  const s = room.state, w = s.wall, st = room.pack.settings;
  const ids = w.selected.slice(); w.selected = [];
  const gs = new Set(ids.map(t => t >> 2));
  if (gs.size === 1) {
    w.found.push({ g: [...gs][0], forced: false }); wallAuto(s, w, st.wallGroupPts, 'Muro · grupo');
    w.flash = { n: w.flash.n + 1, kind: 'ok', ids }; fx(s, 'wallFound');
    if (w.found.length === 3) { const last = [0, 1, 2, 3].find(x => !w.found.some(f => f.g === x)); w.found.push({ g: last, forced: false }); wallAuto(s, w, st.wallGroupPts, 'Muro · grupo'); }
    if (w.found.length >= 4) {
      if (!w.found.some(f => f.forced)) { musicStop(s); fx(s, 'wallComplete'); }   // todos los grupos encontrados por los jugadores: se corta la música y suena la fanfarria
      finishWall(room);
    }
  } else {
    w.flash = { n: w.flash.n + 1, kind: 'bad', ids }; fx(s, 'wallStrike');
    if (w.found.length >= st.wallFree) { w.strikes++; if (w.strikes >= st.wallLives) { finishWall(room); musicStop(s); fx(s, 'wallLost'); } }   // se acabaron las vidas: se corta la música y suena el efecto
  }
}

function setCaptain(room, pl) {   // un solo capitán por equipo
  for (const o of Object.values(room.players)) if (o.team === pl.team) o.captain = false;
  pl.captain = true;
}

function autoPlay(s, qd) {   // si la pista recién mostrada es un sonido, se reproduce en pantalla
  const c = qd.clues[s.q.shown - 1];
  if (c && c.t === 'aud') s.q.play = { i: s.q.shown - 1, nonce: s.q.play.nonce + 1, on: true };
}

function hostAction(room, b) {
  const s = room.state, p = room.pack, st = p.settings;
  const team = +b.team === 2 ? 2 : 1;
  const needQ = () => { if (!s.q || !qList(p, s.q.round)[s.q.idx]) throw E('No hay pregunta activa'); return qList(p, s.q.round)[s.q.idx]; };
  const needWall = () => { if (!s.wall) throw E('No hay muro activo'); return s.wall; };
  const needVow = () => { if (!s.vow) throw E('No hay categoría activa'); return s.vow; };
  if (['scene', 'intro', 'grid', 'wallPick'].includes(b.type)) {   // al cambiar de escena: pulsadores cerrados y reloj parado
    s.buzz = { open: false, allow: [1, 2], first: null };
    if (s.timer.running) { s.timer.remaining = timerLeft(s.timer); s.timer.running = false; }
    musicStop(s); s.vowRun = false;
  }
  switch (b.type) {
    case 'scene':
      if (!SCENES.includes(b.scene)) throw E('Escena no válida');
      s.scene = b.scene; if (b.scene === 'lobby' || b.scene === 'blank' || b.scene === 'scores') s.round = 0; if (b.scene === 'wallpick') { s.round = 3; fx(s, 'glyph'); } if (b.scene === 'tiebreak') s.round = 5; break;
    case 'intro': s.scene = 'intro'; s.round = clamp(+b.round || 1, 1, 5); fx(s, 'reveal'); break;
    case 'grid': s.scene = 'grid'; s.round = b.round === 2 ? 2 : 1; s.q = null; break;
    case 'pick': {
      const r = +b.round === 2 ? 2 : 1, i = +b.idx, qd = qList(p, r)[i];
      if (!C.filled(qd)) throw E('Esa pregunta está vacía. Añádela en «Contenido».');
      s.scene = 'question'; s.round = r; s.q = { round: r, idx: i, shown: 0, revealed: false, play: { i: -1, nonce: 0, on: false } };
      s.used[r][i] = true; s.buzz = { open: false, allow: [1, 2], first: null }; musicStop(s);
      const d = st.connSeconds * 1000; s.timer = { duration: d, running: false, endsAt: 0, remaining: d };
      fx(s, 'glyph'); break;
    }
    case 'unuse': { const r = +b.round === 2 ? 2 : 1; delete s.used[r][+b.idx]; break; }
    case 'clue': {
      const q = needQ(); const total = Math.max(1, q.clues.length);
      const n = clamp(b.to != null ? +b.to : s.q.shown + (+b.delta || 0), 0, total);
      if (n > s.q.shown) { s.q.shown = n; fx(s, 'reveal'); autoPlay(s, q); }
      else if (n < s.q.shown) { s.q.shown = n; s.q.play.on = false; }
      if (n < total) s.q.revealed = false; break;
    }
    case 'clueAudio': {
      const q = needQ(), i = +b.i;
      if (b.op === 'stop') s.q.play.on = false;
      else { if (!(i >= 0 && i < s.q.shown && q.clues[i] && q.clues[i].t === 'aud')) throw E('Esa pista no es un sonido visible'); s.q.play = { i, nonce: s.q.play.nonce + 1, on: true }; }
      break;
    }
    case 'revealQ': { const q = needQ(); s.q.shown = Math.max(1, q.clues.length); s.q.revealed = true; fx(s, 'reveal'); endQuestion(s); break; }
    case 'hideQ': needQ(); s.q.revealed = false; break;
    case 'award': {
      const qd = needQ(); const tbl = s.q.round === 1 ? st.scoring1 : st.scoring2;
      const pts = b.kind === 'steal' ? st.steal : (tbl[Math.min(Math.max(1, s.q.shown), tbl.length) - 1] ?? tbl[tbl.length - 1]);
      addScore(s, team, pts, (C.ROUND_NAMES[s.q.round]) + (b.kind === 'steal' ? ' · robo' : ' · acierto')); fx(s, 'correct');
      s.q.shown = Math.max(1, qd.clues.length); s.q.revealed = true; endQuestion(s); break;   // al puntuar se revela la solución y el turno pasa al otro equipo
    }
    case 'score': {
      const delta = clamp(+b.delta || 0, -100, 100);
      addScore(s, team, delta, b.reason || 'Manual'); if (b.sound) fx(s, b.delta > 0 ? 'correct' : 'wrong');
      if (delta > 0 && s.scene === 'vowels' && s.vow && s.vow.stage === 'clue') { s.vow.stage = 'sol'; s.vow.seq++; fx(s, 'correct'); }   // ronda 4: al sumar puntos se revela la solución (al restar no pasa nada)
      break;
    }
    case 'undo': {
      const e = s.log.pop(); if (!e) break;
      s.teams[e.team - 1].score -= e.delta;
      if (e.flag && s.wall) { if (e.flag === 'bonus') s.wall.bonusGiven = false; else if (e.flag.startsWith('conn')) s.wall.connPts[+e.flag.slice(4)] = false; }
      break;
    }
    case 'team': s.teams[team - 1].name = String(b.name || '').slice(0, 30) || ('Equipo ' + team); break;
    case 'turn': s.turn = team; break;
    case 'startTeam': {              // rondas 1 y 2: quién empieza (0 = volver a decidir; random = sorteo)
      const r = +b.round === 2 ? 2 : 1; s.start = s.start || { 1: 0, 2: 0 };
      const t = b.random ? crypto.randomInt(2) + 1 : (+b.team === 1 || +b.team === 2 ? +b.team : 0);
      s.start[r] = t; if (t) { s.turn = t; fx(s, 'glyph'); } break;
    }

    case 'buzz':
      if (b.op === 'open') {
        let allow = Array.isArray(b.allow) && b.allow.length ? b.allow.map(Number).filter(x => x === 1 || x === 2) : [1, 2];
        if (!allow.length) allow = [1, 2];
        if (turnRound(s) && allow.length === 2) allow = [s.turn];   // rondas 1-2: «abrir a ambos» se limita al equipo con el turno (para un robo, abrir solo al otro equipo)
        s.buzz = { open: true, allow, first: null };
      }
      else if (b.op === 'close') s.buzz.open = false;
      else if (b.op === 'reset') s.buzz = { open: false, allow: [1, 2], first: null };
      else if (b.op === 'host') { if (!s.buzz.first) { s.buzz.first = { pid: 'host', name: 'Presentador', team }; s.buzz.open = false; fx(s, 'buzz', team); if (turnRound(s)) buzzHalt(s); } }
      break;

    case 'timer': {
      const t = s.timer;
      if (b.op === 'start') {
        if (!t.running && t.remaining > 0) {
          t.running = true; t.endsAt = Date.now() + t.remaining; musicStart(s);
          if (s.scene === 'wall' && s.wall && ['hidden', 'ready'].includes(s.wall.status)) s.wall.status = 'playing';
          if (s.scene === 'question' && s.q && qList(p, s.q.round)[s.q.idx]) {   // rondas 1-2: sale la 1.ª pista y se abren los pulsadores
            if (s.q.shown === 0) { s.q.shown = 1; fx(s, 'reveal'); autoPlay(s, qList(p, s.q.round)[s.q.idx]); }
            if (!s.buzz.first) s.buzz = { open: true, allow: [s.turn], first: null };
          }
        }
      } else if (b.op === 'pause') { if (t.running) { t.remaining = timerLeft(t); t.running = false; } musicPause(s); }
      else if (b.op === 'reset') { t.running = false; musicStop(s); if (b.seconds != null) t.duration = clamp(+b.seconds, 1, 3600) * 1000; t.remaining = t.duration; }
      else if (b.op === 'add') { const d = clamp(+b.ms || 0, -600000, 600000); if (t.running) t.endsAt += d; else t.remaining = Math.max(0, t.remaining + d); }
      break;
    }

    case 'wallPick': s.scene = 'wallpick'; s.round = 3; fx(s, 'glyph'); break;
    case 'wallStart': {
      const wi = +b.wall; if (!p.r3[wi]) throw E('Muro inexistente');
      if (!C.wallFilled(p.r3[wi])) throw E('Ese muro está incompleto (necesita 16 fichas). Complétalo en «Contenido».');
      s.used[3][wi] = true;
      s.wall = { idx: wi, team, control: b.control === 'host' ? 'host' : 'team', order: shuffle([...Array(16).keys()]), found: [], selected: [], strikes: 0, status: 'hidden', shownConn: [false, false, false, false], connPts: [false, false, false, false], scored: false, bonusGiven: false, flash: { n: 0, kind: '', ids: [] } };
      s.scene = 'wall'; s.round = 3;
      const d = st.wallSeconds * 1000; s.timer = { duration: d, running: false, endsAt: 0, remaining: d };
      s.buzz = { open: false, allow: [1, 2], first: null }; musicStop(s); break;
    }
    case 'wallShow': { const w = needWall(); if (w.status === 'hidden') { w.status = 'ready'; fx(s, 'reveal'); } break; }
    case 'wallHide': { const w = needWall(); if (w.status === 'ready') w.status = 'hidden'; break; }
    case 'wallControl': needWall().control = b.mode === 'host' ? 'host' : 'team'; break;
    case 'wallTeam': needWall().team = team; break;
    case 'wallTap': needWall(); wallTap(room, +b.tile, 'host'); break;
    case 'wallClear': needWall().selected = []; break;
    case 'wallEnd': finishWall(room); break;
    case 'wallShowGroup': {          // enseña las fichas de un grupo SIN su conexión
      const w = needWall(), g = +b.g; if (!(g >= 0 && g < 4)) throw E('Grupo no válido');
      if (!w.found.some(f => f.g === g)) w.found.push({ g, forced: true });
      if (w.found.length >= 4) finishWall(room);
      fx(s, 'reveal'); break;
    }
    case 'wallShowGroups': {         // enseña todos los grupos que faltan SIN conexiones
      const w = needWall(); for (let g = 0; g < 4; g++) if (!w.found.some(f => f.g === g)) w.found.push({ g, forced: true });
      finishWall(room); fx(s, 'reveal'); break;
    }
    case 'wallReveal': {             // muestra la conexión de un grupo (y sus fichas si aún no estaban)
      const w = needWall(), g = +b.g; if (!(g >= 0 && g < 4)) throw E('Grupo no válido');
      w.shownConn[g] = true; if (!w.found.some(f => f.g === g)) w.found.push({ g, forced: true });
      if (w.status !== 'done' && w.found.length >= 4) finishWall(room);
      fx(s, 'reveal'); break;
    }
    case 'wallRevealAll': {
      const w = needWall(); for (let g = 0; g < 4; g++) { w.shownConn[g] = true; if (!w.found.some(f => f.g === g)) w.found.push({ g, forced: true }); }
      finishWall(room); fx(s, 'reveal'); break;
    }
    case 'wallConn': {
      const w = needWall(), g = +b.g; if (!(g >= 0 && g < 4)) throw E('Grupo no válido');
      if (w.connPts[g]) throw E('Esa conexión ya se puntuó (usa Deshacer)');
      w.connPts[g] = true; w.shownConn[g] = true; addScore(s, w.team, st.wallConnPts, 'Muro · conexión', 'conn' + g); fx(s, 'correct'); break;
    }
    case 'wallBonus': {              // bonus por completar el muro (lo das tú con un botón)
      const w = needWall(), allFound = w.found.length === 4 && !w.found.some(f => f.forced);
      if (!allFound) throw E('El bonus es solo si los jugadores han encontrado los cuatro grupos');
      if (w.bonusGiven) throw E('El bonus ya se sumó (usa Deshacer)');
      w.bonusGiven = true; addScore(s, w.team, st.wallBonus, 'Muro · bonus', 'bonus'); fx(s, 'correct'); break;
    }

    case 'vstart': {                 // muestra solo la categoría
      const c = +b.cat; if (!p.r4[c] || !p.r4[c].items.length) throw E('Categoría vacía o inexistente');
      s.vow = { cat: c, stage: 'cat', idx: 0, seq: 0 }; s.scene = 'vowels'; s.round = 4;
      if (!s.vowRun) {   // primera categoría: reloj preparado y parado; al cambiar de categoría el reloj y la música siguen
        const d = st.vowelsSeconds * 1000; s.timer = { duration: d, running: false, endsAt: 0, remaining: d };
        s.buzz = { open: false, allow: [1, 2], first: null }; musicStop(s);
      } else { s.buzz.first = null; s.buzz.open = false; }
      fx(s, 'glyph'); break;
    }
    case 'vclue': {                  // muestra la pista actual (o pasa a la siguiente si ya se vio la solución)
      const v = needVow(), n = p.r4[v.cat].items.length; v.seq++;
      if (v.stage === 'cat') {
        v.stage = 'clue'; v.idx = 0; fx(s, 'reveal');
        const t = s.timer;
        if (!s.vowRun && !t.running && t.remaining > 0) { s.vowRun = true; t.running = true; t.endsAt = Date.now() + t.remaining; musicStart(s); }   // 1.ª pista de la ronda: arranca el reloj
        vowOpen(s, t.running);                                                                                                                      // y se abren los pulsadores
      }
      else if (v.stage === 'sol' && v.idx + 1 < n) { v.idx++; v.stage = 'clue'; fx(s, 'reveal'); vowOpen(s, false); }
      break;
    }
    case 'vsol': {                   // revela la solución (la siguiente pista la saca el presentador)
      const v = needVow();
      if (v.stage !== 'clue') throw E('Primero muestra una pista');
      v.stage = 'sol'; v.seq++; fx(s, 'reveal'); break;
    }
    case 'vback': {
      const v = needVow(); v.seq++;
      if (v.stage === 'sol') v.stage = 'clue'; else if (v.stage === 'clue') { if (v.idx > 0) v.idx--; else v.stage = 'cat'; }
      break;
    }
    case 'vjump': { const v = needVow(), i = +b.i; if (!(i >= 0 && i < p.r4[v.cat].items.length)) throw E('Pista inexistente'); v.seq++; v.idx = i; v.stage = 'clue'; fx(s, 'reveal'); vowOpen(s, false); break; }

    case 'tieStart': {               // desempate: elige la pista (aún no se ve) y muestra el título
      const i = +b.idx; if (!p.r5[i]) throw E('Esa pista de desempate no existe. Añádela en «Contenido».');
      s.scene = 'tiebreak'; s.round = 5; s.tie = { idx: i, stage: 'intro', winner: 0 };
      s.buzz = { open: false, allow: [1, 2], first: null }; musicStop(s); fx(s, 'glyph'); break;
    }
    case 'tieClue': {                // muestra la pista y abre los pulsadores (solo capitanes)
      if (!s.tie) throw E('Primero elige la pista de desempate');
      if (s.tie.stage !== 'intro') break;
      s.tie.stage = 'clue'; s.buzz = { open: true, allow: [1, 2], first: null }; fx(s, 'reveal'); break;
    }
    case 'tieJudge': {               // acierto: gana quien pulsó; fallo: gana el rival
      if (!s.tie || s.tie.stage !== 'clue') throw E('No hay pista de desempate en juego');
      if (!s.buzz.first) throw E('Todavía no ha pulsado nadie');
      const t = s.buzz.first.team, ok = !!b.ok;
      s.tie.winner = ok ? t : 3 - t; s.tie.stage = 'sol'; s.buzz.open = false; fx(s, ok ? 'correct' : 'wrong', s.tie.winner); break;
    }
    case 'tieBack': {                // deshacer el veredicto: vuelve a la pista con los pulsadores abiertos
      if (s.tie && s.tie.stage === 'sol') { s.tie.stage = 'clue'; s.tie.winner = 0; s.buzz = { open: true, allow: [1, 2], first: null }; }
      break;
    }
    case 'music': if (b.op === 'stop') musicStop(s); break;
    case 'fx': if (!FX.includes(b.fx)) throw E('Efecto no válido'); fx(s, b.fx, b.fx === 'buzz' ? team : 0); break;
    case 'audio':
      if (b.music != null) s.audio.music = !!b.music;
      if (b.volume != null) s.audio.volume = clamp(+b.volume, 0, 1); break;
    case 'movePlayer': { const pl = room.players[b.pid]; if (pl) { const to = [0, 1, 2].includes(+b.to) ? +b.to : pl.team; if (to !== pl.team) pl.captain = false; pl.team = to; } break; }
    case 'setCaptain': {
      const pl = room.players[b.pid]; if (!pl) throw E('Jugador desconocido');
      if (b.on) { if (pl.team !== 1 && pl.team !== 2) throw E('Un espectador no puede ser capitán'); setCaptain(room, pl); }
      else pl.captain = false;
      break;
    }
    case 'kick': delete room.players[b.pid]; break;
    case 'kickOffline': for (const id of Object.keys(room.players)) if (!(conns.get(id) > 0)) delete room.players[id]; break;
    case 'reset':
      room.state = Object.assign(freshState(), { teams: s.teams.map(t => ({ name: t.name, score: 0 })), audio: s.audio, ev: s.ev, ver: s.ver }); break;
    default: throw E('Acción desconocida: ' + b.type);
  }
}

function playerAction(room, pl, b) {
  const s = room.state;
  if (b.type === 'buzz') {
    if (!s.buzz.open || s.buzz.first) return;
    if (pl.team !== 1 && pl.team !== 2) throw E('Los espectadores no pueden pulsar', 403);
    if (CAPTAIN_ROUNDS.includes(s.round) && !pl.captain) throw E('En esta ronda solo pulsa el capitán del equipo', 403);
    if (!s.buzz.allow.includes(pl.team)) return;
    s.buzz.first = { pid: pl.id, name: pl.name, team: pl.team }; s.buzz.open = false; fx(s, 'buzz', pl.team);
    if (turnRound(s)) buzzHalt(s);   // rondas 1-2: al pulsar se paran el reloj y la música
  } else if (b.type === 'wallTap') {
    wallTap(room, +b.tile, pl);
  } else throw E('Acción no permitida', 403);
}

/* ---------- Reloj de fin de tiempo ---------- */
setInterval(() => {
  for (const room of rooms.values()) {
    const t = room.state.timer;
    if (t.running && t.endsAt <= Date.now()) {
      t.running = false; t.remaining = 0;
      if (room.state.scene === 'vowels') room.state.buzz.open = false;   // ronda 4: al acabarse el tiempo se cierran los pulsadores
      if (room.state.wall && room.state.wall.status === 'playing') { room.state.wall.status = 'done'; room.state.wall.selected = []; }
      touch(room);
    }
  }
}, 250);
setInterval(() => {
  for (const [code, room] of rooms) if (Date.now() - room.touched > 72 * 3600e3) rooms.delete(code);
}, 3600e3);
setInterval(() => { for (const room of rooms.values()) if ((clients.get(room.code) || { size: 0 }).size) broadcast(room); }, 15000); // latido

/* ---------- HTTP ---------- */
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []; let n = 0;
    req.on('data', c => { n += c.length; if (n > limit) { reject(E('Archivo demasiado grande', 413)); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
async function readJSON(req) {
  const b = await readBody(req, 2e6);
  try { return JSON.parse(b.toString() || '{}'); } catch (e) { throw E('JSON no válido'); }
}
function json(res, code, obj) { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); }
function getRoom(code) { const r = rooms.get(String(code || '').toUpperCase()); if (!r) throw E('Sala no encontrada', 404); return r; }
function authHost(room, token) { if (!token || token !== room.hostToken) throw E('Clave de control incorrecta', 403); }

function sendFile(req, res, file, cache) {
  fs.stat(file, (err, stat) => {
    if (err || !stat.isFile()) { res.writeHead(404); return res.end('No encontrado'); }
    const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
    const h = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': cache || 'no-cache' };
    const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
    if (m) {
      let a = m[1] === '' ? stat.size - +m[2] : +m[1], z = m[1] !== '' && m[2] !== '' ? +m[2] : stat.size - 1;
      if (a > z || a >= stat.size) { res.writeHead(416, { 'Content-Range': 'bytes */' + stat.size }); return res.end(); }
      res.writeHead(206, Object.assign(h, { 'Content-Range': `bytes ${a}-${z}/${stat.size}`, 'Content-Length': z - a + 1 }));
      return fs.createReadStream(file, { start: a, end: z }).pipe(res);
    }
    h['Content-Length'] = stat.size; res.writeHead(200, h);
    fs.createReadStream(file).pipe(res);
  });
}
function safeJoin(base, rel) {
  const f = path.normalize(path.join(base, decodeURIComponent(rel)));
  return f.startsWith(base + path.sep) || f === base ? f : null;
}

async function route(req, res) {
  const u = new URL(req.url, 'http://x'), P = u.pathname, q = Object.fromEntries(u.searchParams);

  if (P === '/api/config' && req.method === 'GET') return json(res, 200, { pin: !!HOST_PIN });
  if (P === '/healthz') return json(res, 200, { ok: true });

  if (P === '/api/create' && req.method === 'POST') {
    const b = await readJSON(req);
    if (HOST_PIN && b.pin !== HOST_PIN) throw E('PIN incorrecto', 403);
    const r = newRoom(); dirty();
    return json(res, 200, { code: r.code, token: r.hostToken });
  }

  if (P === '/api/join' && req.method === 'POST') {
    const b = await readJSON(req), room = getRoom(b.room);
    const name = String(b.name || '').trim().slice(0, 20) || 'Jugador';
    const team = [0, 1, 2].includes(+b.team) ? +b.team : 0;
    const wantsCaptain = !!b.captain && (team === 1 || team === 2);
    let pl = b.pid && room.players[b.pid];
    if (wantsCaptain) {   // si el equipo ya tiene un capitán conectado, no se puede ser otro
      const cur = Object.values(room.players).find(o => o.team === team && o.captain && (!pl || o.id !== pl.id));
      if (cur && (conns.get(cur.id) || 0) > 0) throw E('«' + cur.name + '» ya es el capitán de ' + room.state.teams[team - 1].name + '. Entra sin marcar la casilla o pídele al presentador que lo cambie.', 409);
    }
    if (!pl) { pl = { id: rid(6), name, team, captain: false }; room.players[pl.id] = pl; } else { pl.name = name; pl.team = team; }
    if (wantsCaptain) setCaptain(room, pl); else pl.captain = false;
    touch(room); return json(res, 200, { pid: pl.id });
  }

  if (P === '/api/action' && req.method === 'POST') {
    const b = await readJSON(req), room = getRoom(b.room);
    if (b.pid && !b.token) {
      const pl = room.players[b.pid]; if (!pl) throw E('Jugador desconocido', 403);
      playerAction(room, pl, b);
    } else { authHost(room, b.token); hostAction(room, b); }
    touch(room); return json(res, 200, { ok: true });
  }

  if (P === '/api/pack') {
    const room = getRoom(q.room); authHost(room, q.token);
    if (req.method === 'GET') return json(res, 200, room.pack);
    if (req.method === 'PUT') {
      room.pack = C.normalizePack(await readJSON(req)); room.packVer++;
      const s = room.state;
      if (s.q && !qList(room.pack, s.q.round)[s.q.idx]) { s.q = null; if (s.scene === 'question') s.scene = 'grid'; }
      if (s.wall && !room.pack.r3[s.wall.idx]) { s.wall = null; if (s.scene === 'wall') s.scene = 'lobby'; }
      if (s.vow && (!room.pack.r4[s.vow.cat] || s.vow.idx >= room.pack.r4[s.vow.cat].items.length)) { s.vow = null; if (s.scene === 'vowels') s.scene = 'lobby'; }
      if (s.vow && !room.pack.r4[s.vow.cat]) { s.vow = null; if (s.scene === 'vowels') s.scene = 'lobby'; }
      if (s.tie && !room.pack.r5[s.tie.idx]) s.tie = null;
      touch(room); return json(res, 200, room.pack);
    }
  }

  if (P === '/api/asset') {
    const room = getRoom(q.room); authHost(room, q.token);
    const slot = String(q.slot || '');
    if (!C.ALL_SLOTS.includes(slot)) throw E('Ranura desconocida');
    const clear = () => { for (const f of fs.readdirSync(ASSETS)) if (f.startsWith(slot + '.')) fs.unlinkSync(path.join(ASSETS, f)); };
    if (req.method === 'DELETE') { clear(); assetCache.t = 0; touch(room); return json(res, 200, { ok: true }); }
    if (req.method === 'POST') {
      const ext = String(q.ext || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      if (!['mp3', 'ogg', 'wav', 'm4a', 'aac', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'].includes(ext)) throw E('Formato no admitido');
      const isAudio = C.AUDIO_SLOTS.some(s => s[0] === slot);
      if (isAudio !== ['mp3', 'ogg', 'wav', 'm4a', 'aac'].includes(ext)) throw E(isAudio ? 'Esta ranura es de audio' : 'Esta ranura es de imagen');
      const body = await readBody(req, 30e6);
      clear(); fs.writeFileSync(path.join(ASSETS, slot + '.' + ext), body); assetCache.t = 0;
      touch(room); return json(res, 200, { ok: true });
    }
  }

  if (P === '/api/media' && req.method === 'POST') {   // imágenes y sonidos de las pistas
    const room = getRoom(q.room); authHost(room, q.token);
    const ext = String(q.ext || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!['png', 'jpg', 'jpeg', 'webp', 'gif', 'mp3', 'ogg', 'wav', 'm4a', 'aac'].includes(ext)) throw E('Formato no admitido (png, jpg, webp, gif, mp3, ogg, wav, m4a)');
    const body = await readBody(req, 30e6);
    const id = rid(6);
    fs.writeFileSync(path.join(MEDIA, id + '.' + ext), body);
    return json(res, 200, { url: '/media/' + id + '.' + ext });
  }

  if (P === '/api/stream' && req.method === 'GET') {
    const room = getRoom(q.room);
    if (q.role === 'host') authHost(room, q.token);
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('retry: 2000\n\n');
    const c = { res, pid: room.players[q.pid] ? q.pid : null, host: q.role === 'host' };
    if (!clients.has(room.code)) clients.set(room.code, new Set());
    clients.get(room.code).add(c);
    if (c.pid) conns.set(c.pid, (conns.get(c.pid) || 0) + 1);
    res.write('data: ' + JSON.stringify(view(room, c.host)) + '\n\n');
    if (c.pid) broadcast(room);
    req.on('close', () => {
      clients.get(room.code).delete(c);
      if (c.pid) { conns.set(c.pid, Math.max(0, (conns.get(c.pid) || 1) - 1)); broadcast(room); }
    });
    return;
  }

  if (P.startsWith('/media/')) {
    const f = safeJoin(MEDIA, P.slice(7)); if (!f) { res.writeHead(400); return res.end(); }
    return sendFile(req, res, f, 'public, max-age=86400');
  }
  // Archivos subidos
  if (P.startsWith('/assets/')) {
    const f = safeJoin(ASSETS, P.slice(8)); if (!f) { res.writeHead(400); return res.end(); }
    return sendFile(req, res, f, 'public, max-age=3600');
  }
  // Estáticos
  let rel = P === '/' ? 'index.html' : P.slice(1);
  const f = safeJoin(PUB, rel);
  if (!f) { res.writeHead(400); return res.end(); }
  return sendFile(req, res, f);
}

const server = http.createServer((req, res) => {
  route(req, res).catch(e => {
    if (!res.headersSent) json(res, e.status || 500, { error: e.message });
    if (!e.status) console.error(e);
  });
});
server.keepAliveTimeout = 65000;
load();
process.on('SIGTERM', () => { save(); process.exit(0); });
process.on('SIGINT', () => { save(); process.exit(0); });
server.listen(PORT, () => console.log('Conexiones escuchando en http://localhost:' + PORT + (HOST_PIN ? '  (PIN de presentador activo)' : '')));
