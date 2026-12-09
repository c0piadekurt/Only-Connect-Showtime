/* Audio de la pantalla: música del reloj por ronda + efectos + pistas de sonido.
   Sin archivos subidos, usa sonidos sintéticos para los efectos. */
window.OCAudio = (function () {
  var ctx, enabled = false, muted = false, lastEv = -1, assets = {}, vol = 0.7, musicOn = true;
  var el = null, curUrl = null;
  var clip = null, clipKey = '', clipPlaying = false;
  var SLOT = { buzz: 'sfx_buzz', correct: 'sfx_correct', wrong: 'sfx_wrong', reveal: 'sfx_reveal', glyph: 'sfx_glyph', wallTap: 'sfx_wall_tap', wallFound: 'sfx_wall_found', wallComplete: 'sfx_wall_complete', wallStrike: 'sfx_wall_strike', wallLost: 'sfx_wall_lost' };

  function ac() { if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)(); return ctx; }
  function tone(f, d, type, v, at, f2) {
    var c = ac(), o = c.createOscillator(), g = c.createGain(), t = c.currentTime + (at || 0);
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime((v || 0.3) * vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + d + 0.05);
  }
  var SYN = {
    buzz1: function () { tone(440, 0.35, 'square', 0.35, 0, 330); tone(660, 0.25, 'square', 0.2, 0.05); },   // equipo 1: zumbido grave
    buzz2: function () { tone(1046, 0.12, 'sine', 0.4); tone(1568, 0.12, 'sine', 0.4, 0.12); tone(1046, 0.3, 'sine', 0.3, 0.24); },   // equipo 2: «ding-ding» agudo
    correct: function () { tone(523, 0.15, 'triangle', 0.4); tone(659, 0.15, 'triangle', 0.4, 0.14); tone(784, 0.35, 'triangle', 0.4, 0.28); },
    wrong: function () { tone(180, 0.5, 'sawtooth', 0.3, 0, 110); },
    reveal: function () { tone(880, 0.09, 'sine', 0.25); },
    glyph: function () { tone(300, 0.2, 'triangle', 0.35, 0, 600); },
    wallTap: function () { tone(660, 0.07, 'triangle', 0.3); },
    wallFound: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, 0.18, 'triangle', 0.35, i * 0.08); }); },
    wallComplete: function () {   // fanfarria: arpegio ascendente + acorde final
      [523, 659, 784, 1047, 1319].forEach(function (f, i) { tone(f, 0.22, 'triangle', 0.35, i * 0.1); });
      [523, 659, 784, 1047].forEach(function (f) { tone(f, 1.1, 'triangle', 0.28, 0.55); });
      tone(2093, 0.9, 'sine', 0.15, 0.55);
    },
    wallStrike: function () { tone(140, 0.4, 'square', 0.3, 0, 70); },
    wallLost: function () {   // melodía descendente y triste: el muro se ha perdido
      [392, 349, 330, 262].forEach(function (f, i) { tone(f, 0.35, 'sawtooth', 0.28, i * 0.28); });
      tone(131, 1.2, 'sawtooth', 0.3, 1.1, 65);
    },
  };
  function sfx(name, team) {
    if (muted) return;
    team = team === 2 ? 2 : 1;
    var slot = SLOT[name], url = assets[slot];
    if (name === 'buzz') {   // cada equipo tiene su sonido; si no hay archivo del equipo, el genérico; si no hay ninguno, silencio
      slot = 'sfx_buzz_team' + team; url = assets[slot] || assets[SLOT.buzz]; if (!assets[slot] && assets[SLOT.buzz]) slot = SLOT.buzz;
    }
    if (url) {   // sin archivo subido no suena nada
      var a = new Audio(url); a.volume = vol;
      var p = a.play();
      if (p && p.catch) p.catch(function (e) { problem(e, slot); });
    }
  }

  // Música de escena (en bucle): sala de espera, intro de ronda y marcador.
  function sceneSlot(st) {
    switch (st.scene) {
      case 'lobby': return 'music_lobby';
      case 'intro': return 'music_intro';
      case 'scores': return 'music_scores';
    }
    return null;
  }
  // Música del reloj de la ronda: la controla el servidor (st.music), se reproduce UNA vez hasta el final
  // y no se corta cuando se acaba el tiempo. Devuelve qué debe sonar ahora.
  function wanted(st) {
    var m = st.music;
    if (m && m.state !== 'off' && m.slot) {
      var url = assets[m.slot];
      return url ? { slot: m.slot, url: url, clock: true, paused: m.state === 'paused', m: m, key: 'c' + m.nonce } : null;   // sin archivo: silencio
    }
    var s = sceneSlot(st);
    return s && assets[s] ? { slot: s, url: assets[s], clock: false, paused: false, key: 's' + s } : null;
  }
  // Un único <audio> para la música: se «desbloquea» con el clic del botón de activar y después
  // solo se le cambia el archivo (Safari y otros navegadores estrictos bloquean los nuevos <audio>
  // creados fuera de un gesto del usuario).
  var SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
  var onProblem = null, lastProblem = '';
  function problem(e, slot) {
    var msg = '';
    if (e && e.name === 'NotAllowedError') msg = 'blocked';
    else if (e) msg = 'file:' + (slot || '');
    if (msg === lastProblem) return;
    lastProblem = msg; if (onProblem) onProblem(msg ? { kind: msg.split(':')[0], slot: slot || '' } : null);
  }
  function musicEl() {
    if (!el) {
      el = new Audio(); el.loop = true; el.preload = 'auto';
      el.addEventListener('playing', function () { problem(null); });
      el.addEventListener('ended', function () { ended = true; });   // la música del reloj no se repite
      el.addEventListener('error', function () { problem({ name: 'MediaError' }, curSlot); });
    }
    return el;
  }
  var curSlot = '', curKey = null, ended = false;
  function stopMusic() { if (el && !el.paused) el.pause(); curUrl = null; curKey = null; }
  // Al entrar a mitad de una pista (recarga, jugador que llega tarde) salta a la posición que le corresponde
  function seekTo(m) {
    var pos = (m.pos + (m.state === 'playing' ? Date.now() + ((window.OC && OC.off) || 0) - m.at : 0)) / 1000, a = el, key = curKey;
    if (pos < 1.5) return;
    var go = function () { if (curKey !== key) return; if (isFinite(a.duration) && pos >= a.duration) ended = true; else try { a.currentTime = pos; } catch (e) {} };
    if (a.readyState >= 1) go(); else a.addEventListener('loadedmetadata', go, { once: true });
  }
  function music(st) {
    var w = musicOn && enabled && !muted ? wanted(st) : null;
    if (!w) { stopMusic(); return; }
    var a = musicEl();
    if (curKey !== w.key || curUrl !== w.url) {
      curKey = w.key; curUrl = w.url; curSlot = w.slot; ended = false;
      a.loop = !w.clock; a.src = w.url;
      if (w.clock) seekTo(w.m);
    }
    a.volume = Math.min(1, Math.max(0, vol * (clipPlaying ? 0.15 : 0.6)));   // baja la música mientras suena una pista de audio
    if (w.paused) { if (!a.paused) a.pause(); return; }
    if (a.paused && !ended) { var p = a.play(); if (p && p.catch) p.catch(function (e) { if (!e || e.name !== 'AbortError') problem(e, w.slot); }); }
  }

  // Pistas de sonido de las preguntas (las dispara el presentador)
  function clipUpdate(st) {
    var q = st.q, pl = q && st.scene === 'question' ? q.play : null;
    if (!pl) { stopClip(); clipKey = ''; return; }
    var key = q.round + ':' + q.idx + ':' + pl.nonce;
    if (key !== clipKey) {
      clipKey = key;
      stopClip();
      if (pl.on && enabled && !muted && q.clues[pl.i] && q.clues[pl.i].src) {
        clip = new Audio(q.clues[pl.i].src); clip.volume = Math.min(1, vol + 0.2); clipPlaying = true;
        clip.onended = clip.onpause = function () { clipPlaying = false; };
        clip.play().catch(function () { clipPlaying = false; });
      }
    } else if (!pl.on) stopClip();
  }
  function stopClip() { if (clip) { try { clip.pause(); } catch (e) {} clip = null; } clipPlaying = false; }

  return {
    isEnabled: function () { return enabled; },
    enable: function () {
      enabled = true; ac().resume(); lastProblem = '';
      var a = musicEl();   // desbloqueo dentro del clic
      try { a.src = SILENT; curUrl = null; curKey = null; var p = a.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
    },
    setMuted: function (m) { muted = !!m; if (muted) { stopMusic(); stopClip(); } },
    isMuted: function () { return muted; },
    test: function () { enabled = true; ac().resume(); SYN.correct(); },
    status: function (st) {
      var w = st ? wanted(st) : null, slot = w ? w.slot : (st && st.music && st.music.slot) || null;
      return {
        enabled: enabled, muted: muted, ctx: ctx ? ctx.state : 'sin crear', musicOn: musicOn, vol: vol, lastEv: lastEv,
        scene: st && st.scene, round: st && st.round, clock: st ? (st.timer.running ? 'corriendo' : 'parado') : '', music: st && st.music ? st.music.state : '', ended: ended,
        wantsSlot: slot || '(ninguna ahora)', hasFile: !!(slot && assets[slot]),
        files: Object.keys(assets).filter(function (k) { return /^(music|sfx)_/.test(k); }).join(', ') || '(ninguno)',
        playing: !!(el && !el.paused), elErr: el && el.error ? el.error.code + ' ' + (el.error.message || '') : '', src: el ? (el.src || '').slice(-40) : '',
      };
    },
    retry: function () { lastProblem = ''; curUrl = null; curKey = null; },
    onProblem: function (cb) { onProblem = cb; },
    update: function (st) {
      assets = st.assets || {}; vol = st.audio.volume; musicOn = st.audio.music;
      if (st.ev.id !== lastEv) { if (lastEv !== -1 && enabled) sfx(st.ev.type, st.ev.team); lastEv = st.ev.id; }
      clipUpdate(st); music(st);
    },
  };
})();
