/* Panel de control del presentador. Todo avanza solo cuando tú lo ordenas. */
(function () {
  var $ = function (i) { return document.getElementById(i); }, esc = OC.esc, G = OCC.GLYPHS;
  var room = (OC.qs.room || '').toUpperCase(), token = OC.qs.key;
  if (token) { try { localStorage.setItem('oc_host_' + room, token); } catch (e) {} history.replaceState(null, '', '/host.html?room=' + room); }
  else { try { token = localStorage.getItem('oc_host_' + room); } catch (e) {} }
  if (!room || !token) { document.body.innerHTML = '<div class="page"><h1>Sin acceso</h1><p>Falta la clave de control de esta sala. Crea una partida desde <a href="/">la página de inicio</a> o abre el enlace de control completo.</p></div>'; return; }
  $('rcode').textContent = room;

  var st = null, pack = null, packVer = -1, pending = false, GC = ['#e8c547', '#5fbf7f', '#4aa3e8', '#b36ae0'];

  /* ---------- Utilidades ---------- */
  function toast(m) { var t = $('toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(toast._t); toast._t = setTimeout(function () { t.style.display = 'none'; }, 3500); }
  function act(type, d) {
    return OC.api('/api/action', { body: Object.assign({ room: room, token: token, type: type }, d || {}) }).catch(function (e) { toast(e.message); });
  }
  function B(label, type, d, cls, extra) {
    return '<button class="btn sm ' + (cls || 'alt') + '" data-a="' + type + '" data-d=\'' + esc(JSON.stringify(d || {})) + '\' ' + (extra || '') + '>' + label + '</button>';
  }
  function tn(t) { return esc(st.teams[t - 1].name); }
  function loadPack() { return OC.api('/api/pack?room=' + room + '&token=' + encodeURIComponent(token), { method: 'GET' }).then(function (p) { pack = p; renderAll(); }).catch(function (e) { toast(e.message); }); }

  /* ---------- Conexión ---------- */
  OC.connect({
    room: room, role: 'host', token: token,
    onState: function (s) {
      st = s;
      if (s.packVer !== packVer) { packVer = s.packVer; loadPack(); }
      renderAll();
    },
    onStatus: function (s) { $('conn').textContent = s === 'ok' ? 'conectado' : s === 'closed' ? 'sala no encontrada / clave incorrecta' : 'reconectando…'; $('conn').style.background = s === 'ok' ? '#1f6b46' : '#7a3030'; },
  });

  /* ---------- Render ---------- */
  function renderAll() {
    if (!st) return;
    Render.applyTextures(st.assets);
    Render.render($('prev'), st, { canTap: !!(st.wall && st.wall.status === 'playing' && st.timer.running), onTap: function (id) { act('wallTap', { tile: id }); } });
    var ae = document.activeElement;
    if (ae && ae.matches && ae.matches('input[type=text],input[type=number],input[type=range]') && $('main').contains(ae) && ae.dataset.keep) { pending = true; return; }
    pending = false;
    nav(); ctx(); scores(); timer(); buzz(); sound(); players();
  }
  document.addEventListener('focusout', function () { if (pending) setTimeout(renderAll, 50); });

  function nav() {
    var sc = st.scene, r = st.round, on = function (c) { return c ? ' on' : ''; };
    $('nav').innerHTML =
      B('Sala de espera', 'scene', { scene: 'lobby' }, 'alt' + on(sc === 'lobby')) +
      [1, 2, 3, 4, 5].map(function (n) { return B('Intro R' + n, 'intro', { round: n }, 'alt' + on(sc === 'intro' && r === n)); }).join('') +
      '<span class="muted">|</span>' +
      B('R1 Conexiones', 'grid', { round: 1 }, 'alt' + on((sc === 'grid' || sc === 'question') && r === 1)) +
      B('R2 Secuencias', 'grid', { round: 2 }, 'alt' + on((sc === 'grid' || sc === 'question') && r === 2)) +
      B('R3 Muro', 'wallPick', {}, 'alt' + on(sc === 'wall' || sc === 'wallpick')) +
      B('R4 Vocales', 'scene', { scene: 'vowels' }, 'alt' + on(sc === 'vowels')) +
      B('R5 Desempate', 'scene', { scene: 'tiebreak' }, 'alt' + on(sc === 'tiebreak')) +
      '<span class="muted">|</span>' +
      B('Marcador final', 'scene', { scene: 'scores' }, 'alt' + on(sc === 'scores')) +
      B('Pantalla en blanco', 'scene', { scene: 'blank' }, 'alt' + on(sc === 'blank'));
  }

  function ctx() {
    var sc = st.scene, h = '', title = 'Escena';
    if (!pack) { $('ctx').innerHTML = '<div class="muted">Cargando contenido…</div>'; return; }
    if (sc === 'lobby' || sc === 'blank' || sc === 'scores') {
      title = { lobby: 'Sala de espera', blank: 'Pantalla en blanco', scores: 'Marcador final' }[sc];
      h = '<div class="muted">Todos los dispositivos ven la sala hasta que elijas una ronda en la barra superior. Nada avanza sin que lo ordenes.</div>';
    } else if (sc === 'intro') {
      title = 'Introducción · Ronda ' + st.round;
      h = '<div class="muted">' + esc(st.rule) + '</div><div class="row" style="margin-top:10px">' + (st.round <= 2 ? B('Ir a los jeroglíficos →', 'grid', { round: st.round }, 'good') : st.round === 3 ? B('Elegir muro →', 'wallPick', {}, 'good') : st.round === 5 ? B('Ir al desempate →', 'scene', { scene: 'tiebreak' }, 'good') : B('Elegir categoría →', 'scene', { scene: 'vowels' }, 'good')) + '</div>';
    } else if (sc === 'grid' && !(st.start && st.start[st.round === 2 ? 2 : 1])) {
      h = starterPanel(); title = 'Ronda ' + st.round + ' · ¿Quién empieza?';
    } else if (sc === 'grid' || sc === 'question' || ((sc === 'wall' || sc === 'vowels') && false)) {
      h = questionPanel(); title = 'Ronda ' + st.round + ' · ' + OCC.ROUND_NAMES[st.round];
    } else if (sc === 'wall' || sc === 'wallpick') { h = wallPanel(); title = 'Ronda 3 · El muro'; }
    else if (sc === 'vowels') { h = vowelsPanel(); title = 'Ronda 4 · Vocales perdidas'; }
    else if (sc === 'tiebreak') { h = tiePanel(); title = 'Ronda 5 · Desempate'; }
    $('ctxTitle').textContent = title; $('ctx').innerHTML = h;
  }

  var HG = function (i) { return '<span class="hg">' + Render.hgChar(i) + '</span>'; };
  function clueDesc(c) {
    if (!c) return '<i>(vacío)</i>';
    if (c.t === 'img') return '🖼 <img src="' + esc(c.src) + '" style="height:46px;vertical-align:middle;border-radius:4px"> ' + esc(c.text);
    if (c.t === 'aud') return '🔊 <audio controls preload="none" src="' + esc(c.src) + '" style="height:28px;vertical-align:middle"></audio> ' + esc(c.text);
    return esc(c.text);
  }

  function starterPanel() {   // pantalla previa a las rondas 1 y 2: decidir qué equipo empieza
    var r = st.round === 2 ? 2 : 1;
    return '<div class="muted" style="margin-bottom:10px">Elige qué equipo tiene el primer turno de la <b>Ronda ' + r + '</b>. Después de cada pregunta el turno pasa solo al otro equipo, y en estas rondas solo el equipo con el turno puede pulsar.</div>' +
      '<div class="row" style="gap:12px">' + [1, 2].map(function (t) { return B('<span class="' + (t === 1 ? 't1c' : 't2c') + '">■</span> Empieza ' + tn(t), 'startTeam', { round: r, team: t }, 'good'); }).join('') + B('🎲 Sortear', 'startTeam', { round: r, random: true }, 'alt') + '</div>' +
      '<div class="row" style="margin-top:12px">' + B('Mantener el turno actual (' + tn(st.turn) + ')', 'startTeam', { round: r, team: st.turn }, 'ghost') + '</div>';
  }

  function questionPanel() {
    var r = st.round === 2 ? 2 : 1, list = r === 1 ? pack.r1 : pack.r2, cur = st.q && st.q.round === r ? st.q.idx : -1, h = '';
    h += '<div class="row" style="margin-bottom:8px"><span class="muted">Empezó <b>' + tn(st.start[r] || 1) + '</b> · Turno ahora: <b>' + tn(st.turn) + '</b></span>' + B('Cambiar quién empieza', 'startTeam', { round: r, team: 0 }, 'ghost') + '</div>';
    h += '<div class="row">' + list.map(function (q, i) {
      var ok = OCC.filled(q);
      return '<button class="qbtn' + (st.used[r][i] ? ' used' : '') + (i === cur ? ' cur' : '') + '" ' + (ok ? '' : 'disabled') + ' data-a="pick" data-d=\'' + esc(JSON.stringify({ round: r, idx: i })) + '\'>' + HG(i) + ' ' + esc(G[i].name) +
        '<small>' + (ok ? esc(q.connection || '(sin título)') + (st.used[r][i] ? ' · hecha' : '') : 'vacía — añádela en «Contenido»') + '</small></button>';
    }).join('') + '</div>';
    if (st.scene === 'question' && st.q && st.q.round === r) {
      var qd = list[st.q.idx]; if (!qd) return h;
      var lines = qd.clues.map(function (c, i) {
        var vis = i < st.q.shown;
        return '<div class="ln' + (vis ? ' on' : '') + '">' + (i + 1) + '. ' + clueDesc(c) + (vis ? ' ✓' : '') +
          (c.t === 'aud' && vis ? ' ' + B('▶ Sonar en pantalla', 'clueAudio', { op: 'play', i: i }) + B('■', 'clueAudio', { op: 'stop' }, 'ghost') : '') + '</div>';
      }).join('');
      h += '<div class="secret"><div class="muted">Solo tú ves esto:</div>' + lines + (r === 2 ? '<div class="ln' + (st.q.revealed ? ' on' : '') + '">? → ' + clueDesc(qd.answer) + '</div>' : '') + '<div class="ln"><b>Conexión:</b> ' + esc(qd.connection) + '</div>' + (qd.note ? '<div class="muted">Nota: ' + esc(qd.note) + '</div>' : '') + '</div>';
      var total = st.q.total, pts = st.q.points[Math.min(Math.max(1, st.q.shown), st.q.points.length) - 1];
      var started = st.q.shown > 0;
      h += '<div class="row">' + B(st.timer.running ? '⏸ Pausar reloj' : (started ? '▶ Reanudar reloj' : '▶ Empezar (' + Math.round(st.timer.duration / 1000) + ' s): sale la 1.ª pista y se abren los pulsadores'), 'timer', { op: st.timer.running ? 'pause' : 'start' }, 'good') + '</div>';
      h += '<div class="row" style="margin-top:8px">' + B('← Pista anterior', 'clue', { delta: -1 }, 'alt', st.q.shown <= 0 ? 'disabled' : '') + B('Siguiente pista (' + st.q.shown + '/' + total + ') →', 'clue', { delta: 1 }, 'good', st.q.shown >= total ? 'disabled' : '') + B(st.q.revealed ? 'Ocultar respuesta' : 'Revelar respuesta y conexión', st.q.revealed ? 'hideQ' : 'revealQ', {}, 'alt') + '</div>';
      h += '<div class="muted" style="margin-top:10px">Puntuar (con ' + Math.max(1, st.q.shown) + ' pista' + (st.q.shown > 1 ? 's' : '') + ' vistas = ' + pts + ' pts):</div><div class="row">' +
        [1, 2].map(function (t) { return B('✔ ' + tn(t) + ' +' + pts, 'award', { team: t }, 'good') + B('🕵 Roba ' + tn(t) + ' +' + pack.settings.steal, 'award', { team: t, kind: 'steal' }); }).join('') + '</div>';
      h += '<div class="row" style="margin-top:10px">' + B('Turno: ' + tn(1), 'turn', { team: 1 }, st.turn === 1 ? 'on' : 'alt') + B('Turno: ' + tn(2), 'turn', { team: 2 }, st.turn === 2 ? 'on' : 'alt') +
        '<span class="muted">Los pulsadores solo los abre el equipo con el turno</span>' + B('Volver a los jeroglíficos', 'grid', { round: r }, 'ghost') + '</div>';
    } else {
      h += '<div class="muted" style="margin-top:10px">Elige el jeroglífico que pida el equipo. Al elegirlo la pantalla muestra las casillas vacías; la 1.ª pista sale cuando arrancas el reloj. Si te equivocas, puedes desmarcar una pregunta como hecha:</div><div class="row">' +
        list.map(function (q, i) { return st.used[r][i] ? B('↺ ' + HG(i), 'unuse', { round: r, idx: i }, 'ghost') : ''; }).join('') + '</div>';
    }
    return h;
  }

  // Selector de muro: siempre las dos opciones, león a la izquierda y agua a la derecha
  function wallPicker(w) {
    return '<div class="wallpick">' + OCC.WALL_GLYPHS.map(function (gi, k) {
      var wd = pack.r3[k], ok = OCC.wallFilled(wd), act = w && w.idx === k;
      return '<div class="wp' + (act ? ' cur' : '') + (st.used[3][k] ? ' used' : '') + '"><div class="wpg">' + HG(gi) + '</div><b>' + esc(G[gi].name) + ' · Muro ' + (k + 1) + '</b><div class="muted">' + (st.used[3][k] ? 'ya jugado · ' : '') + (ok ? esc(wd.groups.map(function (g) { return g.connection; }).join(' · ').slice(0, 70)) : 'incompleto: complétalo en «Contenido»') + '</div><div class="row" style="justify-content:center;margin-top:6px">' +
        [1, 2].map(function (t) { return B('→ ' + tn(t), 'wallStart', { wall: k, team: t, control: (w && w.control) || 'team' }, act && w.team === t ? 'on' : 'alt', ok ? '' : 'disabled'); }).join('') + '</div></div>';
    }).join('') + '</div>';
  }

  function wallPanel() {
    var h = '', w = st.wall;
    h += '<div class="muted" style="margin-bottom:6px">Elige el muro y qué equipo lo juega. Empieza oculto: tú decides cuándo mostrarlo y cuándo arrancar el reloj.</div>' + wallPicker(st.scene === 'wall' ? w : null);
    if (st.scene !== 'wall' || !w) return h;
    var wd = pack.r3[w.idx], unfound = 4 - w.found.length;
    h += '<hr style="border:0;border-top:1px solid var(--line);margin:12px 0">';
    h += '<div class="row"><span class="pill">Equipo: ' + tn(w.team) + '</span><span class="pill">Estado: ' + { hidden: 'oculto', ready: 'visible, parado', playing: 'en juego', done: 'terminado' }[w.status] + '</span><span class="pill">Fallos: ' + w.strikes + '/' + w.lives + '</span></div>';
    h += '<div class="row" style="margin:10px 0">' + (w.status === 'hidden' ? B('👁 Mostrar muro', 'wallShow', {}, 'good') : w.status === 'ready' ? B('Ocultar', 'wallHide') : '') +
      (w.status !== 'done' ? B(st.timer.running ? '⏸ Pausar reloj' : '▶ Empezar / reanudar reloj', 'timer', { op: st.timer.running ? 'pause' : 'start' }, 'good') : '') +
      B('Quién toca las fichas: ' + (w.control === 'team' ? 'el capitán' : 'solo yo'), 'wallControl', { mode: w.control === 'team' ? 'host' : 'team' }) +
      B('Quitar selección', 'wallClear') + (w.status !== 'done' ? B('Terminar muro', 'wallEnd', {}, 'bad') : '') + '</div>';
    if (w.status === 'done' && unfound > 0) h += '<div class="row" style="margin-bottom:8px">' + B('Mostrar los ' + unfound + ' grupos que faltan (sin decir las conexiones)', 'wallShowGroups', {}, 'good') + '</div>';
    h += '<div class="muted">Grupos (solo tú ves las soluciones). Fichas y conexión se muestran por separado:</div><table>';
    for (var g = 0; g < 4; g++) {
      var f = w.found.filter(function (x) { return x.g === g; })[0];
      h += '<tr><td><span class="sw" style="background:' + (f ? GC[f.pos] : '#555') + '"></span><b>' + esc(wd.groups[g].connection) + '</b><br><span class="muted">' + wd.groups[g].items.map(esc).join(' · ') + '</span></td><td>' +
        (f ? (f.forced ? 'fichas mostradas' : 'encontrado') : 'pendiente') + (w.shownConn[g] ? ' · conexión visible' : '') + '</td><td style="text-align:right">' +
        (f ? '' : B('Mostrar fichas', 'wallShowGroup', { g: g }) + ' ') +
        B('Mostrar conexión', 'wallReveal', { g: g }, 'alt', w.shownConn[g] ? 'disabled' : '') + ' ' +
        B('+' + pack.settings.wallConnPts + ' conexión', 'wallConn', { g: g }, 'good', w.connPts[g] ? 'disabled' : '') + '</td></tr>';
    }
    h += '</table><div class="row" style="margin-top:10px">' + B('+' + w.bonusPts + ' bonus por completar el muro', 'wallBonus', {}, 'good', !w.bonusReady || w.bonusGiven ? 'disabled' : '') + B('Mostrar todo (grupos y conexiones)', 'wallRevealAll') + B('↺ Reiniciar este muro', 'wallStart', { wall: w.idx, team: w.team, control: w.control }, 'ghost') + '</div>';
    return h;
  }

  function vowelsPanel() {
    var v = st.vow, h = '', s = pack.settings;
    h += '<div class="row">' + pack.r4.map(function (c, i) {
      return '<button class="qbtn' + (v && v.cat === i ? ' cur' : '') + '" ' + (c.items.length ? '' : 'disabled') + ' data-a="vstart" data-d=\'' + esc(JSON.stringify({ cat: i })) + '\'>' + (i + 1) + '. ' + esc(c.category || '(sin título)') + '<small>' + c.items.length + ' pistas</small></button>';
    }).join('') + (pack.r4.length ? '' : '<span class="muted">No hay categorías. Añádelas en «Contenido».</span>') + '</div>';
    if (v && pack.r4[v.cat]) {
      var c = pack.r4[v.cat], n = c.items.length;
      h += '<div class="muted" style="margin-top:10px">En pantalla ahora: <b>' + { cat: 'solo la categoría', clue: 'categoría + pista ' + (v.idx + 1) + '/' + n, sol: 'categoría + pista ' + (v.idx + 1) + '/' + n + ' + solución' }[v.stage] + '</b>. Los jugadores no ven ni el reloj ni el marcador en esta ronda.</div>';
      h += '<div class="secret">' + c.items.map(function (it, i) {
        return '<div class="ln' + (v.stage !== 'cat' && i === v.idx ? ' on' : '') + '">' + (i + 1) + '. ' + esc(OCC.vowelless(it.answer)) + ' → <b>' + esc(it.answer) + '</b> ' + B('Ir a esta', 'vjump', { i: i }, 'ghost') + '</div>';
      }).join('') + '</div>';
      h += '<div class="row">' +
        B(v.stage === 'cat' ? '② Mostrar la 1.ª pista' : v.stage === 'sol' ? '② Siguiente pista ya' : '② Pista en pantalla', 'vclue', {}, 'good', v.stage === 'clue' || (v.stage === 'sol' && v.idx + 1 >= n) ? 'disabled' : '') +
        B('③ Revelar solución', 'vsol', {}, 'good', v.stage !== 'clue' ? 'disabled' : '') +
        B('↶ Atrás', 'vback', {}, 'alt', v.stage === 'cat' ? 'disabled' : '') + '</div>';
      h += '<div class="row" style="margin-top:8px">' + B(st.timer.running ? '⏸ Pausar reloj' : '▶ Iniciar reloj', 'timer', { op: st.timer.running ? 'pause' : 'start' }, 'alt') + '<span class="muted">(el reloj solo lo ves tú)</span></div>';
      h += '<div class="muted" style="margin-top:10px">Puntos rápidos:</div><div class="row">' + [1, 2].map(function (t) { return B('+' + s.vowelsPts + ' ' + tn(t), 'score', { team: t, delta: s.vowelsPts, reason: 'Vocales', sound: 1 }, 'good') + B('−' + s.vowelsPenalty + ' ' + tn(t), 'score', { team: t, delta: -s.vowelsPenalty, reason: 'Vocales', sound: 1 }, 'bad'); }).join('') + '</div>';
    } else h += '<div class="muted" style="margin-top:10px">Elige una categoría: en pantalla aparece solo su nombre. El reloj (' + Math.round(s.vowelsSeconds / 60 * 10) / 10 + ' min) arranca solo, y se abren los pulsadores, al mostrar la 1.ª pista de la primera categoría; al cambiar de categoría sigue corriendo.</div>';
    return h;
  }

  function tiePanel() {
    var t = st.tie, a = st.teams[0].score, b = st.teams[1].score, f = st.buzz.first, h = '';
    h += '<div class="muted" style="margin-bottom:8px">' + (a === b ? '✔ Marcadores empatados (' + a + ' – ' + b + '): toca desempate.' : '⚠ Los marcadores <b>no</b> están empatados (' + a + ' – ' + b + ').') + ' Solo pulsan los capitanes. Un acierto da la victoria a ese equipo; un fallo se la da al rival.</div>';
    h += '<div class="row">' + (pack.r5.length ? pack.r5.map(function (it, i) {
      return '<button class="qbtn' + (t && t.idx === i ? ' cur' : '') + '" data-a="tieStart" data-d=\'' + esc(JSON.stringify({ idx: i })) + '\'>' + (i + 1) + '. ' + esc(OCC.vowelless(it.answer)) + '<small>' + esc(it.answer) + '</small></button>';
    }).join('') : '<span class="muted">No hay pistas de desempate. Añádelas en «Contenido» → «R5 Desempate».</span>') + '</div>';
    if (t) {
      h += '<div class="muted" style="margin-top:10px">En pantalla ahora: <b>' + { intro: 'solo el título', clue: 'la pista (pulsadores para capitanes)', sol: 'la pista + solución + ganador' }[t.stage] + '</b></div>';
      h += '<div class="row" style="margin-top:8px">' + B('② Mostrar pista y abrir pulsadores', 'tieClue', {}, 'good', t.stage !== 'intro' ? 'disabled' : '') + '</div>';
      var ok = t.stage === 'clue' && f && f.pid !== undefined;
      h += '<div class="row" style="margin-top:8px">' + (ok
        ? B('✔ Acierto de ' + tn(f.team) + ' → gana ' + tn(f.team), 'tieJudge', { ok: true }, 'good') + B('✘ Fallo de ' + tn(f.team) + ' → gana ' + tn(3 - f.team), 'tieJudge', { ok: false }, 'bad')
        : '<span class="muted">' + (t.stage === 'clue' ? 'Esperando a que pulse un capitán…' : t.stage === 'sol' ? '🏆 Gana ' + tn(t.winner) : '') + '</span>') +
        (t.stage === 'sol' ? B('↶ Deshacer veredicto', 'tieBack', {}, 'alt') + B('Ver marcador final', 'scene', { scene: 'scores' }, 'good') : '') + '</div>';
    }
    return h;
  }

  function scores() {
    $('scores').innerHTML = [1, 2].map(function (t) {
      return '<div class="sc"><span class="' + (t === 1 ? 't1c' : 't2c') + '">■</span><input type="text" data-keep="1" data-team="' + t + '" value="' + esc(st.teams[t - 1].name) + '"><b>' + st.teams[t - 1].score + '</b>' + B('−1', 'score', { team: t, delta: -1 }) + B('+1', 'score', { team: t, delta: 1 }) + B('+5', 'score', { team: t, delta: 5 }) + '</div>';
    }).join('') + '<div class="row">' + B('↶ Deshacer última puntuación', 'undo', {}, 'ghost', st.teams ? '' : '') + '</div>';
    $('scores').querySelectorAll('input[data-team]').forEach(function (i) { i.onchange = function () { act('team', { team: +i.dataset.team, name: i.value }); }; });
  }

  function timer() {
    var t = st.timer;
    $('timer').innerHTML = '<div class="row"><span id="hclock">0:00</span>' + B(t.running ? '⏸ Pausa' : '▶ Iniciar', 'timer', { op: t.running ? 'pause' : 'start' }, 'good') + B('+10 s', 'timer', { op: 'add', ms: 10000 }) + B('−10 s', 'timer', { op: 'add', ms: -10000 }) + B('↺ Reiniciar', 'timer', { op: 'reset' }, 'ghost') + '</div>' +
      '<div class="row" style="margin-top:8px"><span class="muted">Duración (s):</span><input type="number" min="1" max="3600" data-keep="1" id="tdur" value="' + Math.round(t.duration / 1000) + '" style="width:90px"><button class="btn sm alt" id="tdurGo">Aplicar</button></div>';
    $('tdurGo').onclick = function () { act('timer', { op: 'reset', seconds: +$('tdur').value }); };
  }
  setInterval(function () { var c = $('hclock'); if (c && st) { var ms = OC.left(st.timer); c.textContent = OC.fmt(ms); c.style.color = st.timer.running ? (ms < 10000 ? '#ff6b6b' : 'var(--teal)') : 'var(--ink)'; } }, 100);

  function buzz() {
    var b = st.buzz, who = b.first ? '<div class="pill" style="font-size:1rem;background:' + (b.first.team === 1 ? 'var(--t1)' : 'var(--t2)') + ';color:#111">🔔 ' + tn(b.first.team) + (b.first.pid !== 'host' ? ' · ' + esc(b.first.name) : '') + '</div>' : '<span class="pill">' + (b.open ? 'abiertos' + (b.allow.length === 1 ? ' solo ' + tn(b.allow[0]) : '') : 'cerrados') + '</span>';
    $('buzz').innerHTML = '<div class="row">' + who + '<span class="muted">' + (st.captainOnly ? '⭐ Ahora solo pulsan los capitanes' : 'Ahora puede pulsar cualquier jugador') + '</span></div><div class="row" style="margin-top:8px">' +
      B((st.scene === 'question' && (st.round === 1 || st.round === 2)) ? 'Abrir (equipo en turno)' : 'Abrir (ambos)', 'buzz', { op: 'open', allow: [1, 2] }, 'good') + B('Abrir solo ' + tn(1), 'buzz', { op: 'open', allow: [1] }) + B('Abrir solo ' + tn(2), 'buzz', { op: 'open', allow: [2] }) + B('Cerrar', 'buzz', { op: 'close' }) + B('Reiniciar', 'buzz', { op: 'reset' }, 'ghost') +
      '</div><div class="row" style="margin-top:8px"><span class="muted">Pulsar por ellos:</span>' + B(tn(1), 'buzz', { op: 'host', team: 1 }) + B(tn(2), 'buzz', { op: 'host', team: 2 }) + '</div>';
  }

  function sound() {
    var fxs = [['buzz:1', '🔔 ' + tn(1)], ['buzz:2', '🔔 ' + tn(2)], ['correct', 'Acierto'], ['wrong', 'Fallo'], ['reveal', 'Revelar'], ['wallTap', 'Ficha muro'], ['wallFound', 'Grupo'], ['wallComplete', 'Muro completo'], ['wallStrike', 'Fallo muro'], ['wallLost', 'Muro perdido']];
    $('sound').innerHTML = '<div class="row">' + B(st.audio.music ? '🎵 Música: sí' : '🔇 Música: no', 'audio', { music: !st.audio.music }, st.audio.music ? 'on' : 'alt') + B('⏹ Parar música del reloj' + (st.music && st.music.state === 'playing' ? ' (suena)' : st.music && st.music.state === 'paused' ? ' (en pausa)' : ''), 'music', { op: 'stop' }, st.music && st.music.state !== 'off' ? 'alt' : 'ghost') +
      '<span class="muted">Volumen</span><input type="range" min="0" max="1" step="0.05" data-keep="1" id="vol" value="' + st.audio.volume + '" style="width:130px;padding:0"></div>' +
      '<div class="row" style="margin-top:8px"><span class="muted">Lanzar efecto:</span>' + fxs.map(function (f) { var p = f[0].split(':'); return B(f[1], 'fx', p[1] ? { fx: p[0], team: +p[1] } : { fx: p[0] }, 'ghost'); }).join('') + '</div>' +
      '<div class="muted" style="margin-top:6px">La música del reloj arranca con el reloj y suena hasta el final del archivo aunque se acabe el tiempo (se pausa si pausas el reloj; se corta con «Parar música», al reiniciar el reloj o al cambiar de escena). El sonido sale por la pantalla pública y por los mandos de los jugadores (cada dispositivo tiene que activar el sonido una vez: en la pantalla con el botón y en el móvil con cualquier toque).</div>';
    $('vol').onchange = function () { act('audio', { volume: +$('vol').value }); };
  }

  function players() {
    var ps = st.players;
    var noCapt = [1, 2].filter(function (t) { return ps.some(function (p) { return p.team === t; }) && !ps.some(function (p) { return p.team === t && p.captain; }); });
    var warn = noCapt.length ? '<div class="err" style="margin:0 0 6px">⚠ Sin capitán: ' + noCapt.map(tn).join(', ') + ' (en las rondas 1-3 nadie de ese equipo podrá pulsar; márcalo con «☆ Capitán»)</div>' : '';
    $('players').innerHTML = ps.length ? warn + '<table>' + ps.map(function (p) {
      return '<tr><td>' + (p.online ? '🟢' : '⚪') + ' ' + (p.captain ? '⭐ ' : '') + esc(p.name) + '</td><td>' + (p.team ? B(p.captain ? '⭐ Capitán' : '☆ Capitán', 'setCaptain', { pid: p.id, on: !p.captain }, p.captain ? 'on' : 'ghost') + ' ' : '') + [1, 2, 0].map(function (t) { return B(t ? tn(t) : 'Espectador', 'movePlayer', { pid: p.id, to: t }, p.team === t ? 'on' : 'ghost'); }).join(' ') + '</td><td>' + B('✕', 'kick', { pid: p.id }, 'ghost') + '</td></tr>';
    }).join('') + '</table><div class="row" style="margin-top:8px">' + (ps.some(function (p) { return !p.online; }) ? B('Quitar desconectados', 'kickOffline', {}, 'ghost') : '') + '</div>' : '<div class="muted">Nadie se ha unido todavía. Comparte el enlace desde «🔗 Enlaces / QR».</div>';
  }

  /* ---------- Eventos ---------- */
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-a]');
    if (b && !b.disabled) { var d = {}; try { d = JSON.parse(b.dataset.d || '{}'); } catch (x) {} act(b.dataset.a, d); }
  });
  $('bReset').onclick = function () { if (confirm('¿Poner marcadores a cero y volver a la sala de espera?')) act('reset'); };
  document.addEventListener('keydown', function (e) {
    if (/input|textarea|select/i.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
    var open = document.querySelector('.modal.open');
    if (e.key === 'Escape') { document.querySelectorAll('.modal').forEach(function (m) { m.classList.remove('open'); }); return; }
    if (open || !st) return;
    var k = e.key.toLowerCase();
    var vowels = st.scene === 'vowels';
    if (e.key === 'ArrowRight' && st.scene === 'tiebreak') { e.preventDefault(); act('tieClue'); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); if (vowels) { var v = st.vow; if (v) act(v.stage === 'clue' ? 'vsol' : 'vclue'); } else act('clue', { delta: 1 }); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); vowels ? act('vback') : act('clue', { delta: -1 }); }
    else if (e.key === 'Enter') { vowels ? act('vsol') : act('revealQ'); }
    else if (k === 't') act('timer', { op: st.timer.running ? 'pause' : 'start' });
    else if (k === 'b') act('buzz', { op: st.buzz.open ? 'close' : 'open', allow: [1, 2] });
    else if (k === 'r') act('buzz', { op: 'reset' });
  });

  async function uploadMedia(file) {
    var ext = (file.name.split('.').pop() || '').toLowerCase();
    var r = await fetch('/api/media?room=' + room + '&token=' + encodeURIComponent(token) + '&ext=' + ext, { method: 'POST', body: file });
    var j = await r.json().catch(function () { return {}; });
    if (!r.ok) throw new Error(j.error || 'Error ' + r.status);
    return j.url;
  }

  /* ---------- Ventanas ---------- */
  function openModal(id) { $(id).classList.add('open'); }
  $('bEditor').onclick = function () {
    if (!pack) return;
    Editor.open($('editorIn'), pack, function (p) {
      return OC.api('/api/pack?room=' + room + '&token=' + encodeURIComponent(token), { method: 'PUT', body: p }).then(function () { $('mEditor').classList.remove('open'); toast('Contenido guardado'); document.getElementById('toast').style.background = '#1f6b46'; setTimeout(function () { document.getElementById('toast').style.background = ''; }, 3600); });
    }, function () { $('mEditor').classList.remove('open'); }, uploadMedia);
    openModal('mEditor');
  };
  $('bLinks').onclick = function () {
    var o = location.origin, scr = o + '/screen.html?room=' + room, ply = o + '/play.html?room=' + room, ctl = o + '/host.html?room=' + room + '&key=' + token;
    var row = function (t, u, extra) { return '<label>' + t + '</label><div class="row links"><input class="grow" readonly value="' + esc(u) + '" onclick="this.select()"><button class="btn sm alt" data-copy="' + esc(u) + '">Copiar</button>' + (extra || '') + '</div>'; };
    $('linksIn').innerHTML = '<h2 style="margin-top:0">Enlaces de la sala ' + room + '</h2>' +
      '<p class="muted">Para que entren dispositivos de <b>fuera de tu wifi</b> este servidor tiene que estar accesible desde internet (mira el README: despliegue en la nube o túnel). Los enlaces de abajo usan la dirección con la que estás abierto ahora: <b>' + esc(o) + '</b>.</p>' +
      row('Jugadores / mandos (pulsador y muro)', ply, '<a class="btn sm alt" target="_blank" href="' + ply + '">Abrir</a>') +
      row('Pantalla pública (proyector / TV)', scr, '<a class="btn sm alt" target="_blank" href="' + scr + '">Abrir</a>') +
      row('Control del presentador (con tu clave: no lo compartas)', ctl) +
      '<div style="text-align:center;margin:16px 0"><div class="muted">QR para jugadores</div><img alt="QR" width="200" height="200" style="background:#fff;padding:8px;border-radius:8px" src="https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=' + encodeURIComponent(ply) + '" onerror="this.style.display=\'none\'"></div>' +
      '<div class="row"><button class="btn alt" onclick="this.closest(\'.modal\').classList.remove(\'open\')">Cerrar</button></div>';
    openModal('mLinks');
  };
  document.addEventListener('click', function (e) {
    var c = e.target.closest('[data-copy]'); if (c) { navigator.clipboard && navigator.clipboard.writeText(c.dataset.copy); c.textContent = '¡Copiado!'; setTimeout(function () { c.textContent = 'Copiar'; }, 1500); }
  });

  /* Recursos: música y texturas */
  $('bAssets').onclick = function () { renderAssets(); openModal('mAssets'); };
  function renderAssets() {
    var a = (st && st.assets) || {};
    var slot = function (s, audio) {
      var u = a[s[0]];
      return '<tr><td>' + esc(s[1]) + '<br><span class="muted">' + s[0] + '</span></td><td>' + (u ? (audio ? '<audio controls preload="none" src="' + u + '" style="height:30px;width:200px"></audio>' : '<img src="' + u + '" style="height:36px;border-radius:4px;vertical-align:middle">') : '<span class="muted">sin archivo (sonido/estilo por defecto)</span>') + '</td><td style="text-align:right;white-space:nowrap"><label class="btn sm alt" style="display:inline-block;margin:0;color:var(--ink)">Subir<input type="file" hidden accept="' + (audio ? 'audio/*' : 'image/*') + '" data-slot="' + s[0] + '"></label> ' + (u ? '<button class="btn sm ghost" data-del="' + s[0] + '">Quitar</button>' : '') + '</td></tr>';
    };
    $('assetsIn').innerHTML = '<h2 style="margin-top:0">Música y texturas</h2><p class="muted">Sube los archivos cuando los tengas; se aplican al instante en la pantalla. Audio: mp3, ogg, wav, m4a. Imagen: png, jpg, webp, gif, svg. Máx. 30 MB por archivo. También puedes copiarlos directamente a la carpeta <code>data/assets/</code> del servidor con el nombre de la ranura (p. ej. <code>music_wall.mp3</code>).</p>' +
      '<h3 style="color:var(--gold)">Música y efectos</h3><table>' + OCC.AUDIO_SLOTS.map(function (s) { return slot(s, true); }).join('') + '</table>' +
      '<h3 style="color:var(--gold)">Texturas e imágenes</h3><table>' + OCC.IMAGE_SLOTS.map(function (s) { return slot(s, false); }).join('') + '</table>' +
      '<div class="err" id="aerr"></div><div class="row"><button class="btn alt" onclick="this.closest(\'.modal\').classList.remove(\'open\')">Cerrar</button></div>';
  }
  $('assetsIn').addEventListener('change', async function (e) {
    var inp = e.target.closest('input[type=file]'); if (!inp || !inp.files[0]) return;
    var f = inp.files[0], ext = (f.name.split('.').pop() || '').toLowerCase();
    $('aerr').textContent = 'Subiendo ' + f.name + '…';
    try {
      var r = await fetch('/api/asset?room=' + room + '&token=' + encodeURIComponent(token) + '&slot=' + inp.dataset.slot + '&ext=' + ext, { method: 'POST', body: f });
      var j = await r.json().catch(function () { return {}; });
      if (!r.ok) throw new Error(j.error || 'Error ' + r.status);
      $('aerr').textContent = '';
    } catch (err) { $('aerr').textContent = err.message; }
  });
  $('assetsIn').addEventListener('click', async function (e) {
    var d = e.target.closest('[data-del]'); if (!d) return;
    await fetch('/api/asset?room=' + room + '&token=' + encodeURIComponent(token) + '&slot=' + d.dataset.del, { method: 'DELETE' });
  });
  // Refresca la lista de recursos cuando llegan cambios con la ventana abierta
  var lastAssets = '';
  setInterval(function () {
    if (!st || !$('mAssets').classList.contains('open')) return;
    var k = JSON.stringify(st.assets); if (k !== lastAssets) { lastAssets = k; renderAssets(); }
  }, 600);
})();
