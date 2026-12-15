/* Código compartido entre servidor (Node) y navegador. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.OCC = factory();
})(typeof self !== 'undefined' ? self : this, function () {

  // Los seis jeroglíficos de las rondas 1 y 2 (ch = carácter Unicode, fb = emoji de respaldo).
  // Se pueden sustituir por imágenes (ranuras glyph_1..glyph_6).
  const GLYPHS = [
    { name: 'Dos juncos', ch: '\u{131CC}', fb: '🌾' },
    { name: 'León', ch: '\u{130ED}', fb: '🦁' },
    { name: 'Lino retorcido', ch: '\u{1339B}', fb: '🪢' },
    { name: 'Víbora cornuda', ch: '\u{13191}', fb: '🐍' },
    { name: 'Agua', ch: '\u{13217}', fb: '🌊' },
    { name: 'Ojo de Horus', ch: '\u{13080}', fb: '👁️' },
  ];
  // En la ronda 3 los dos muros son el león (izquierda) y el agua (derecha)
  const WALL_GLYPHS = [1, 4];

  // Ranuras de recursos que se pueden subir (o dejar como archivos en data/assets/<ranura>.<ext>)
  const AUDIO_SLOTS = [
    ['music_lobby', 'Música · sala de espera'],
    ['music_intro', 'Música · intro de ronda'],
    ['music_round1', 'Música del reloj · ronda 1 (arranca con el reloj y suena hasta el final)'],
    ['music_round2', 'Música del reloj · ronda 2 (arranca con el reloj y suena hasta el final)'],
    ['music_wall', 'Música del reloj · ronda 3, el muro (suena hasta el final)'],
    ['music_round4', 'Música del reloj · ronda 4, vocales (suena hasta el final)'],
    ['music_scores', 'Música · marcador final'],
    ['sfx_buzz_team1', 'Efecto · pulsador del EQUIPO 1'],
    ['sfx_buzz_team2', 'Efecto · pulsador del EQUIPO 2'],
    ['sfx_buzz', 'Efecto · pulsador genérico (solo si no hay uno por equipo)'],
    ['sfx_correct', 'Efecto · acierto'],
    ['sfx_wrong', 'Efecto · fallo'],
    ['sfx_reveal', 'Efecto · revelar pista'],
    ['sfx_glyph', 'Efecto · elegir jeroglífico / muro'],
    ['sfx_wall_tap', 'Efecto · marcar una ficha del muro'],
    ['sfx_wall_found', 'Efecto · grupo encontrado'],
    ['sfx_wall_complete', 'Efecto · muro completado (todos los grupos encontrados)'],
    ['sfx_wall_strike', 'Efecto · fallo en el muro'],
    ['sfx_wall_lost', 'Efecto · muro perdido (se acaban las 3 vidas)'],
  ];
  const IMAGE_SLOTS = [
    ['tex_background', 'Textura · fondo general'],
    ['tex_card', 'Textura · casillas de pista'],
    ['tex_wall_tile', 'Textura · fichas del muro'],
    ['tex_logo', 'Imagen · logo (sala de espera y pantalla en blanco)'],
  ].concat(GLYPHS.map(function (g, i) { return ['glyph_' + (i + 1), 'Jeroglífico ' + (i + 1) + ' · ' + g.name]; }));
  const ALL_SLOTS = AUDIO_SLOTS.concat(IMAGE_SLOTS).map(function (s) { return s[0]; });

  const DEFAULT_SETTINGS = {
    scoring1: [5, 3, 2, 1],   // puntos según nº de pistas vistas (ronda 1)
    scoring2: [5, 3, 2],      // idem ronda 2
    steal: 1,                 // puntos por robar al rival
    connSeconds: 40,          // tiempo para adivinar la conexión (rondas 1 y 2)
    wallSeconds: 150,         // solo ronda 3
    wallFree: 2,              // grupos que se pueden buscar sin límite de fallos
    wallLives: 3,             // fallos permitidos después
    wallGroupPts: 1,
    wallConnPts: 1,
    wallBonus: 2,
    vowelsSeconds: 90,
    vowelsPts: 1,
    vowelsPenalty: 1,
  };

  function rules(round, s) {
    s = s || DEFAULT_SETTINGS;
    var sc1 = s.scoring1.join(' · '), sc2 = s.scoring2.join(' · ');
    if (round === 1) return 'Cada equipo elige un jeroglífico. Las pistas aparecen una a una: cuantas menos necesites, más puntos (' + sc1 + '). Tenéis ' + s.connSeconds + ' segundos. Si falla, el rival puede robar por ' + s.steal + '.';
    if (round === 2) return 'Se muestran las primeras pistas de una secuencia y hay que adivinar la siguiente. Puntos según pistas vistas (' + sc2 + '). Tenéis ' + s.connSeconds + ' segundos. El rival puede robar por ' + s.steal + '.';
    if (round === 3) return 'Dieciséis pistas, cuatro grupos de cuatro. Tenéis ' + Math.floor(s.wallSeconds / 60) + ':' + String(s.wallSeconds % 60).padStart(2, '0') + '. ' + s.wallGroupPts + ' punto por grupo y ' + s.wallConnPts + ' por cada conexión explicada. Bonus de ' + s.wallBonus + ' si resolvéis el muro entero. Tras ' + s.wallFree + ' grupos, solo ' + s.wallLives + ' fallos.';
    if (round === 4) return 'Pistas sin vocales y con las letras mal separadas. Pulsad y responded: +' + s.vowelsPts + ' por acierto, −' + s.vowelsPenalty + ' por fallo.';
    if (round === 5) return 'Empate a puntos: una última pista de vocales perdidas, sin categoría. Solo pulsan los capitanes. Quien acierte gana; si falla, gana el rival.';
    return '';
  }
  const ROUND_NAMES = { 1: 'Conexiones', 2: 'Secuencias', 3: 'El muro', 4: 'Vocales perdidas', 5: 'Desempate' };

  // Quita vocales, elimina espacios y reagrupa las letras en trozos de 2-4 (determinista).
  function vowelless(ans) {
    var up = Array.from(String(ans || '').toUpperCase());
    var letters = up.filter(function (ch) {
      return /[\p{L}\p{N}]/u.test(ch) && !/[AEIOUÁÉÍÓÚÜÀÈÌÒÙÂÊÎÔÛÄËÏÖ]/.test(ch);
    });
    var h = 7;
    up.forEach(function (ch) { h = (h * 31 + ch.codePointAt(0)) >>> 0; });
    var out = [], i = 0;
    while (i < letters.length) {
      h = (Math.imul(h, 1103515245) + 12345) >>> 0;
      var n = 2 + ((h >>> 16) % 3);
      if (letters.length - i - n === 1) n++;
      out.push(letters.slice(i, i + n).join(''));
      i += n;
    }
    return out.join(' ');
  }

  function str(x, max) { return String(x == null ? '' : x).slice(0, max || 300); }
  function numArr(a, def) {
    if (!Array.isArray(a)) return def.slice();
    var r = a.map(Number).filter(function (n) { return isFinite(n); }).slice(0, 8);
    return r.length ? r : def.slice();
  }

  // Una pista puede ser texto, imagen o sonido: {t:'txt'|'img'|'aud', text, src}
  var MEDIA_RE = /^\/media\/[a-f0-9]{12}\.(png|jpe?g|webp|gif|mp3|ogg|wav|m4a|aac)$/i;
  function clue(c, allowAud) {
    if (c == null) return null;
    if (typeof c === 'string') c = { t: 'txt', text: c };
    var t = c.t === 'img' ? 'img' : c.t === 'aud' && allowAud !== false ? 'aud' : 'txt';
    var o = { t: t, text: str(c.text, 200), src: '' };
    if (t !== 'txt') { o.src = MEDIA_RE.test(c.src || '') ? c.src : ''; if (!o.src) return null; }
    else if (o.text.trim() === '') return null;
    return o;
  }
  function clueList(a, max) {
    return (Array.isArray(a) ? a : []).map(function (c) { return clue(c); }).filter(Boolean).slice(0, max);
  }
  var EMPTY_ANS = null;

  function normalizePack(p) {
    p = p || {};
    var s = Object.assign({}, DEFAULT_SETTINGS, p.settings || {});
    Object.keys(DEFAULT_SETTINGS).forEach(function (k) {
      if (Array.isArray(DEFAULT_SETTINGS[k])) s[k] = numArr(s[k], DEFAULT_SETTINGS[k]);
      else { s[k] = Number(s[k]); if (!isFinite(s[k])) s[k] = DEFAULT_SETTINGS[k]; }
    });
    ['connSeconds', 'wallSeconds', 'vowelsSeconds'].forEach(function (k) { s[k] = Math.max(5, Math.min(3600, Math.round(s[k]))); });

    function six(list, mk) { list = (Array.isArray(list) ? list : []).slice(0, 6).map(mk); while (list.length < 6) list.push(mk({})); return list; }
    var r1 = six(p.r1, function (q) { q = q || {}; return { connection: str(q.connection), clues: clueList(q.clues, 4), note: str(q.note) }; });
    var r2 = six(p.r2, function (q) { q = q || {}; return { connection: str(q.connection), clues: clueList(q.clues, 3), answer: clue(q.answer, false), note: str(q.note) }; });
    var r3 = (Array.isArray(p.r3) ? p.r3 : []).slice(0, 2);
    while (r3.length < 2) r3.push({});
    r3 = r3.map(function (w) {
      return {
        groups: [0, 1, 2, 3].map(function (i) {
          var g = (w && w.groups && w.groups[i]) || {};
          return { connection: str(g.connection), items: [0, 1, 2, 3].map(function (j) { return str((g.items || [])[j], 60); }) };
        }),
      };
    });
    return {
      title: str(p.title || 'Concurso', 80),
      settings: s, r1: r1, r2: r2, r3: r3,
      r5: (p.r5 || []).slice(0, 5).map(function (it) { it = it || {}; return { answer: str(it.answer, 80), hint: str(it.hint, 80) }; }).filter(function (it) { return it.answer.trim() !== ''; }),
      r4: (p.r4 || []).slice(0, 12).map(function (c) {
        return {
          category: str(c.category),
          items: (c.items || []).slice(0, 8).map(function (it) { return { answer: str(it.answer, 80), hint: str(it.hint, 80) }; }).filter(function (it) { return it.answer.trim() !== ''; }),
        };
      }),
    };
  }
  // ¿La pregunta/muro tiene contenido?
  function filled(q) { return !!(q && q.clues && q.clues.length); }
  function wallFilled(w) { return !!(w && w.groups.every(function (g) { return g.items.every(function (x) { return x.trim() !== ''; }); })); }

  return { GLYPHS: GLYPHS, WALL_GLYPHS: WALL_GLYPHS, AUDIO_SLOTS: AUDIO_SLOTS, IMAGE_SLOTS: IMAGE_SLOTS, ALL_SLOTS: ALL_SLOTS, DEFAULT_SETTINGS: DEFAULT_SETTINGS, ROUND_NAMES: ROUND_NAMES, rules: rules, vowelless: vowelless, normalizePack: normalizePack, filled: filled, wallFilled: wallFilled };
});
