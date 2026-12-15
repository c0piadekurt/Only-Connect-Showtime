/* Editor de contenido: preguntas de las 4 rondas, reglas de puntuación, importar/exportar JSON. */
window.Editor = (function () {
  var esc = OC.esc, G = OCC.GLYPHS;
  var root, P, tab = 'general', onSave, onClose, upload;
  var HG = function (i) { return '<span class="hg">' + Render.hgChar(i) + '</span>'; };

  function get(path) { return path.split('.').reduce(function (o, k) { return o == null ? o : o[k]; }, P); }
  function set(path, val) {
    var ks = path.split('.'), o = P;
    for (var i = 0; i < ks.length - 1; i++) o = o[ks[i]];
    o[ks[ks.length - 1]] = val;
  }
  function inp(path, label, opts) {
    opts = opts || {};
    var v = get(path);
    return '<div' + (opts.cls ? ' class="' + opts.cls + '"' : '') + '>' + (label ? '<label>' + label + '</label>' : '') + '<input data-p="' + path + '"' + (opts.num ? ' data-t="num" type="number"' : opts.arr ? ' data-t="arr"' : '') + ' value="' + esc(opts.arr ? (v || []).join(', ') : v) + '"' + (opts.ph ? ' placeholder="' + esc(opts.ph) + '"' : '') + '></div>';
  }
  function lines(path, label, rows) {
    var v = get(path) || [];
    return '<label>' + label + '</label><textarea data-p="' + path + '" data-t="lines" rows="' + (rows || 4) + '">' + esc(v.join('\n')) + '</textarea>';
  }
  function tools(list, i, extra) {
    return '<span class="row"><button class="btn sm ghost" data-e="up" data-l="' + list + '" data-i="' + i + '">↑</button><button class="btn sm ghost" data-e="down" data-l="' + list + '" data-i="' + i + '">↓</button><button class="btn sm bad" data-e="del" data-l="' + list + '" data-i="' + i + '">Borrar</button></span>';
  }

  function slotTools(list, i) {
    return '<span class="row"><button class="btn sm ghost" data-e="up" data-l="' + list + '" data-i="' + i + '">↑</button><button class="btn sm ghost" data-e="down" data-l="' + list + '" data-i="' + i + '">↓</button><button class="btn sm bad" data-e="clear" data-l="' + list + '" data-i="' + i + '">Vaciar</button></span>';
  }
  // Una pista: texto, imagen o sonido
  function clueRow(path, canDel, allowAud) {
    var c = get(path) || { t: 'txt', text: '', src: '' }, o = function (v, l) { return '<option value="' + v + '"' + (c.t === v ? ' selected' : '') + '>' + l + '</option>'; };
    var body;
    if (c.t === 'txt') body = '<input class="grow" data-p="' + path + '.text" value="' + esc(c.text) + '" placeholder="Texto de la pista">';
    else {
      var prev = c.src ? (c.t === 'img' ? '<img src="' + esc(c.src) + '" style="height:42px;border-radius:4px">' : '<audio controls preload="none" src="' + esc(c.src) + '" style="height:32px;width:180px"></audio>') : '<span class="muted">sin archivo</span>';
      body = prev + '<label class="btn sm alt" style="margin:0;color:var(--ink)">' + (c.src ? 'Cambiar' : 'Subir') + (c.t === 'img' ? ' imagen' : ' sonido') + '<input type="file" hidden accept="' + (c.t === 'img' ? 'image/*' : 'audio/*') + '" data-cup="' + path + '"></label>' +
        '<input class="grow" data-p="' + path + '.text" value="' + esc(c.text) + '" placeholder="Texto bajo la pista (opcional)">';
    }
    return '<div class="row crow" style="margin:4px 0"><select data-ct="' + path + '" style="width:auto">' + o('txt', 'Texto') + o('img', 'Imagen') + (allowAud ? o('aud', 'Sonido') : '') + '</select>' + body +
      (canDel ? '<button class="btn sm ghost" data-e="cdel" data-l="' + path + '">✕</button>' : '') + '</div>';
  }
  function clueList(path, max) {
    var list = get(path) || [], h = '<label>Pistas (texto, imagen o sonido · máx. ' + max + ')</label>';
    list.forEach(function (c, i) { h += clueRow(path + '.' + i, true, true); });
    if (list.length < max) h += '<button class="btn sm alt" data-e="cadd" data-l="' + path + '">+ Añadir pista</button>';
    return h;
  }

  function tabGeneral() {
    var s = 'settings.';
    return '<div class="ecard"><h4>Concurso</h4>' + inp('title', 'Título (se ve en la sala de espera y el marcador)') + '</div>' +
      '<div class="ecard"><h4>Puntuación y tiempos</h4><p class="muted">Valores por defecto según lo que recuerdo de las reglas del programa; ajústalos a vuestra versión.</p><div class="g4">' +
      inp(s + 'scoring1', 'R1: puntos según pistas vistas', { arr: 1, ph: '5, 3, 2, 1' }) +
      inp(s + 'scoring2', 'R2: puntos según pistas vistas', { arr: 1, ph: '5, 3, 2' }) +
      inp(s + 'steal', 'Puntos por robo', { num: 1 }) +
      inp(s + 'connSeconds', 'R1 y R2: segundos para adivinar la conexión', { num: 1 }) +
      inp(s + 'wallSeconds', 'R3 Muro: segundos', { num: 1 }) +
      inp(s + 'wallFree', 'Muro: grupos sin límite de fallos', { num: 1 }) +
      inp(s + 'wallLives', 'Muro: fallos permitidos después', { num: 1 }) +
      inp(s + 'wallGroupPts', 'Muro: puntos por grupo', { num: 1 }) +
      inp(s + 'wallConnPts', 'Muro: puntos por conexión explicada', { num: 1 }) +
      inp(s + 'wallBonus', 'Muro: bonus por resolverlo entero', { num: 1 }) +
      inp(s + 'vowelsSeconds', 'Vocales: segundos (el reloj no se ve en pantalla)', { num: 1 }) +
      inp(s + 'vowelsPts', 'Vocales: puntos por acierto', { num: 1 }) +
      inp(s + 'vowelsPenalty', 'Vocales: puntos que resta un fallo', { num: 1 }) +
      '</div></div>';
  }
  function tabR(n) {
    var key = 'r' + n, list = P[key];
    var h = '<p class="muted">Seis huecos, uno por jeroglífico (los huecos vacíos no se pueden elegir en el juego). ' + (n === 1 ? 'Normalmente 4 pistas por pregunta.' : 'Normalmente 3 pistas; el cuarto elemento es lo que hay que adivinar.') + ' Cada pista puede ser texto, una imagen o un sonido.</p>';
    list.forEach(function (q, i) {
      h += '<div class="ecard"><h4><span>' + HG(i) + ' ' + esc(G[i].name) + '</span>' + slotTools(key, i) + '</h4>' + inp(key + '.' + i + '.connection', 'Conexión (la respuesta)') + clueList(key + '.' + i + '.clues', n === 1 ? 4 : 3) +
        (n === 2 ? '<label>Cuarto elemento (lo que hay que adivinar)</label>' + clueRow(key + '.' + i + '.answer', false, false) : '') + inp(key + '.' + i + '.note', 'Nota para ti (opcional, solo la ves en el control)') + '</div>';
    });
    return h;
  }
  function tabR3() {
    var h = '<p class="muted">Dos muros de 4 grupos × 4 fichas: el del león (izquierda) y el del agua (derecha). El juego mezcla las 16 fichas al empezar.</p>';
    P.r3.forEach(function (w, i) {
      var gi = OCC.WALL_GLYPHS[i];
      h += '<div class="ecard"><h4><span>' + HG(gi) + ' ' + esc(G[gi].name) + ' · Muro ' + (i + 1) + '</span><button class="btn sm bad" data-e="clear" data-l="r3" data-i="' + i + '">Vaciar</button></h4>';
      w.groups.forEach(function (g, j) {
        h += '<div style="margin:8px 0;padding:8px;border-left:4px solid ' + ['#e8c547', '#5fbf7f', '#4aa3e8', '#b36ae0'][j] + '">' + inp('r3.' + i + '.groups.' + j + '.connection', 'Grupo ' + (j + 1) + ' · conexión') + '<div class="g4" style="margin-top:6px">' + [0, 1, 2, 3].map(function (k) { return inp('r3.' + i + '.groups.' + j + '.items.' + k, '', { ph: 'Ficha ' + (k + 1) }); }).join('') + '</div></div>';
      });
      h += '</div>';
    });
    return h;
  }
  function tabR4() {
    var h = '<p class="muted">Escribe las respuestas normales, una por línea (opcional: <code>respuesta | pista</code>). El sistema quita las vocales y reagrupa las letras solo.</p>';
    P.r4.forEach(function (c, i) {
      var txt = c.items.map(function (it) { return it.answer + (it.hint ? ' | ' + it.hint : ''); }).join('\n');
      h += '<div class="ecard"><h4><span>Categoría ' + (i + 1) + '</span>' + tools('r4', i) + '</h4>' + inp('r4.' + i + '.category', 'Categoría') +
        '<label>Respuestas</label><textarea data-v4="' + i + '" rows="5">' + esc(txt) + '</textarea>' +
        '<div class="muted" style="margin-top:4px">Vista previa: ' + c.items.map(function (it) { return '<code>' + esc(OCC.vowelless(it.answer)) + '</code>'; }).join(' · ') + '</div></div>';
    });
    if (P.r4.length < 12) h += '<button class="btn alt" data-e="add" data-l="r4">+ Añadir categoría</button>';
    return h;
  }
  function tabR5() {
    var txt = P.r5.map(function (it) { return it.answer + (it.hint ? ' | ' + it.hint : ''); }).join('\n');
    return '<p class="muted">Pistas del <b>desempate</b> (vocales perdidas, sin categoría). Una por línea, máx. 5, por si quieres tener varias de reserva: <code>respuesta | pista</code> (la pista es opcional). El presentador elige cuál jugar.</p>' +
      '<textarea data-v5="1" rows="6">' + esc(txt) + '</textarea>' +
      '<div class="muted" style="margin-top:4px">Vista previa: ' + P.r5.map(function (it) { return '<code>' + esc(OCC.vowelless(it.answer)) + '</code>'; }).join(' · ') + '</div>';
  }
  function tabJson() {
    return '<p class="muted">Copia de seguridad o edición masiva. Puedes guardar este JSON en tu ordenador y pegarlo en otra sala.</p><textarea id="jsonbox" rows="16" style="font-family:ui-monospace,monospace;font-size:.8rem">' + esc(JSON.stringify(P, null, 2)) + '</textarea>' +
      '<div class="row" style="margin-top:8px"><button class="btn alt" data-e="applyjson">Aplicar JSON</button><button class="btn alt" data-e="download">Descargar .json</button><label class="btn alt" style="margin:0;color:var(--ink)">Cargar archivo<input type="file" hidden accept=".json,application/json" id="jfile"></label><button class="btn ghost" data-e="sample">Cargar contenido de ejemplo</button></div><div class="err" id="jerr"></div>';
  }

  function draw() {
    var tabs = [['general', 'Reglas'], ['r1', 'R1 Conexiones'], ['r2', 'R2 Secuencias'], ['r3', 'R3 Muros (león / agua)'], ['r4', 'R4 Vocales'], ['r5', 'R5 Desempate'], ['json', 'Importar / exportar']];
    var body = { general: tabGeneral, r1: function () { return tabR(1); }, r2: function () { return tabR(2); }, r3: tabR3, r4: tabR4, r5: tabR5, json: tabJson }[tab]();
    root.innerHTML = '<h2 style="margin-top:0">Contenido del concurso</h2><div class="tabs">' + tabs.map(function (t) { return '<button class="btn sm ' + (tab === t[0] ? '' : 'alt') + '" data-e="tab" data-l="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>' + body +
      '<div class="row" style="margin-top:16px;position:sticky;bottom:0;background:var(--bg2);padding:10px 0"><button class="btn good" data-e="save">Guardar y publicar</button><button class="btn ghost" data-e="close">Cerrar sin guardar</button><span class="muted">Se puede guardar con la partida en marcha.</span><span class="err" id="eerr"></span></div>';
  }

  function blank(key) {
    if (key === 'r1') return { connection: '', clues: [], note: '' };
    if (key === 'r2') return { connection: '', clues: [], answer: { t: 'txt', text: '', src: '' }, note: '' };
    if (key === 'r3') return { groups: [0, 1, 2, 3].map(function () { return { connection: '', items: ['', '', '', ''] }; }) };
    return { category: '', items: [] };
  }
  function fixAnswers() { P.r2.forEach(function (q) { if (!q.answer) q.answer = { t: 'txt', text: '', src: '' }; }); }

  function onInput(e) {
    var t = e.target;
    if (t.dataset.v5 != null) {
      P.r5 = t.value.split('\n').map(function (l) { return l.trim(); }).filter(Boolean).slice(0, 5).map(function (l) { var p = l.split('|'); return { answer: p[0].trim(), hint: (p[1] || '').trim() }; });
      return;
    }
    if (t.dataset.v4 != null) {
      P.r4[+t.dataset.v4].items = t.value.split('\n').map(function (l) { return l.trim(); }).filter(Boolean).map(function (l) { var p = l.split('|'); return { answer: p[0].trim(), hint: (p[1] || '').trim() }; });
      return;
    }
    var path = t.dataset.p; if (!path) return;
    var k = t.dataset.t;
    set(path, k === 'num' ? Number(t.value) : k === 'arr' ? t.value.split(',').map(Number).filter(function (n) { return isFinite(n); }) : k === 'lines' ? t.value.split('\n').map(function (l) { return l.trim(); }).filter(Boolean) : t.value);
  }

  async function onClick(e) {
    var b = e.target.closest('[data-e]'); if (!b) return;
    var a = b.dataset.e, l = b.dataset.l, i = +b.dataset.i;
    if (a === 'tab') { tab = l; draw(); }
    else if (a === 'add') { P[l].push(blank(l)); draw(); }
    else if (a === 'clear') { if (confirm('¿Vaciar este hueco?')) { P[l][i] = blank(l); fixAnswers(); draw(); } }
    else if (a === 'cadd') { get(l).push({ t: 'txt', text: '', src: '' }); draw(); }
    else if (a === 'cdel') { var k = l.lastIndexOf('.'); get(l.slice(0, k)).splice(+l.slice(k + 1), 1); draw(); }
    else if (a === 'del') { if (confirm('¿Borrar este elemento?')) { P[l].splice(i, 1); draw(); } }
    else if (a === 'up' && i > 0) { var x = P[l]; x.splice(i - 1, 0, x.splice(i, 1)[0]); draw(); }
    else if (a === 'down' && i < P[l].length - 1) { var y = P[l]; y.splice(i + 1, 0, y.splice(i, 1)[0]); draw(); }
    else if (a === 'close') onClose && onClose();
    else if (a === 'save') {
      try { await onSave(OCC.normalizePack(P)); } catch (err) { document.getElementById('eerr').textContent = err.message; }
    } else if (a === 'applyjson') {
      try { P = OCC.normalizePack(JSON.parse(document.getElementById('jsonbox').value)); fixAnswers(); draw(); } catch (err) { document.getElementById('jerr').textContent = 'JSON no válido: ' + err.message; }
    } else if (a === 'download') {
      var blob = new Blob([JSON.stringify(P, null, 2)], { type: 'application/json' }), el = document.createElement('a');
      el.href = URL.createObjectURL(blob); el.download = 'concurso.json'; el.click();
    } else if (a === 'sample') {
      try { P = OCC.normalizePack(await (await fetch('/sample-pack.json')).json()); fixAnswers(); draw(); } catch (err) { document.getElementById('jerr').textContent = err.message; }
    }
  }

  return {
    open: function (el, pack, save, close, uploadFn) {
      root = el; P = JSON.parse(JSON.stringify(pack)); onSave = save; onClose = close; upload = uploadFn; tab = 'general'; fixAnswers();
      if (!root._bound) {
        root._bound = true;
        root.addEventListener('input', onInput);
        root.addEventListener('click', onClick);
        root.addEventListener('change', async function (e) {
          var t = e.target;
          if (t.dataset && t.dataset.ct) { var c = get(t.dataset.ct); c.t = t.value; c.src = ''; draw(); return; }
          if (t.dataset && t.dataset.cup && t.files[0]) {
            var err = document.getElementById('eerr'); err.textContent = 'Subiendo ' + t.files[0].name + '…';
            try { var url = await upload(t.files[0]); get(t.dataset.cup).src = url; draw(); }
            catch (ex) { err.textContent = ex.message; }
            return;
          }
          if (e.target.id === 'jfile' && e.target.files[0]) {
            var r = new FileReader();
            r.onload = function () { try { P = OCC.normalizePack(JSON.parse(r.result)); fixAnswers(); draw(); } catch (err) { document.getElementById('jerr').textContent = 'Archivo no válido: ' + err.message; } };
            r.readAsText(e.target.files[0]);
          }
        });
      }
      draw();
    },
  };
})();
