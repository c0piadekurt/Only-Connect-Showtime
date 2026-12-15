/* Renderizador de escenas: lo usan la pantalla pública, los mandos de jugador y la vista previa del control. */
window.Render = (function () {
  var G = OCC.GLYPHS, esc = OC.esc;

  function applyTextures(a) {
    var r = document.documentElement.style;
    r.setProperty('--tex-bg', a.tex_background ? 'url(' + a.tex_background + ')' : 'none');
    r.setProperty('--tex-card', a.tex_card ? 'url(' + a.tex_card + ')' : 'none');
    r.setProperty('--tex-wall', a.tex_wall_tile ? 'url(' + a.tex_wall_tile + ')' : 'none');
  }
  // ¿El dispositivo sabe dibujar jeroglíficos? Si no, se usa un emoji de respaldo.
  var hgOK = (function () {
    try {
      var c = document.createElement('canvas').getContext('2d');
      c.font = '64px "Noto Sans Egyptian Hieroglyphs","Segoe UI Historic","Segoe UI Symbol","Apple Symbols",sans-serif';
      return Math.abs(c.measureText('\u{13080}').width - c.measureText('\u{10FFFD}').width) > 0.5;
    } catch (e) { return false; }
  })();
  function glyph(i, a) {
    var u = a['glyph_' + (i + 1)];
    return u ? '<img src="' + u + '" alt="">' : '<span class="hg">' + (hgOK ? G[i].ch : G[i].fb) + '</span>';
  }
  function clueBox(c) {   // contenido de una pista: texto, imagen o sonido
    if (c.t === 'img') return '<img class="cimg" src="' + esc(c.src) + '" alt="">' + (c.text ? '<div class="ccap">' + esc(c.text) + '</div>' : '');
    if (c.t === 'aud') return '<div class="caud">🔊</div>' + (c.text ? '<div class="ccap">' + esc(c.text) + '</div>' : '');
    return esc(c.text);
  }
  function logo(a) { return a.tex_logo ? '<img class="logo" src="' + a.tex_logo + '" alt="">' : ''; }

  function lobby(st) {
    var col = function (t) {
      var ps = st.players.filter(function (p) { return p.team === t; });
      return '<div class="teamcol t' + t + '"><h3>' + esc(st.teams[t - 1].name) + '</h3>' +
        (ps.map(function (p) { return '<span class="' + (p.online ? '' : 'off') + '">' + (p.captain ? '⭐ ' : '') + esc(p.name) + '</span>'; }).join('') || '<span class="hint">—</span>') + '</div>';
    };
    var spect = st.players.filter(function (p) { return !p.team; }).length;
    return '<div class="scene">' + logo(st.assets) + '<div class="kicker">' + esc(st.title) + '</div>' +
      '<div class="mid">Entra desde tu dispositivo con el código</div><div class="code">' + st.code + '</div>' +
      '<div class="teamcols">' + col(1) + col(2) + '</div>' +
      (spect ? '<div class="hint">+ ' + spect + ' espectador' + (spect > 1 ? 'es' : '') + '</div>' : '') + '</div>';
  }
  function intro(st) {
    return '<div class="scene"><div class="kicker">Ronda ' + st.round + '</div><h1 class="big">' + esc(st.roundName) + '</h1><div class="mid">' + esc(st.rule) + '</div></div>';
  }
  function grid(st) {
    var n = st.gridN[st.round] || 0, h = '';
    for (var i = 0; i < Math.max(n, 0); i++) {
      h += '<div class="glyph' + (st.used[st.round][i] ? ' used' : '') + '">' + glyph(i, st.assets) + '<small>' + esc(G[i].name) + '</small></div>';
    }
    return '<div class="scene"><div class="kicker">Ronda ' + st.round + ' · ' + esc(st.roundName) + '</div><div class="glyphs">' + (h || '<div class="mid">No hay preguntas en esta ronda</div>') + '</div></div>';
  }
  function question(st, prev) {
    var q = st.q; if (!q) return '<div class="scene"></div>';
    var boxes = '', total = q.total, seq = q.round === 2, fresh = prev && prev.qkey === q.round + ':' + q.idx ? prev.shown : 99;
    for (var i = 0; i < total; i++) {
      if (i < q.shown) boxes += '<div class="clue' + (q.clues[i].t !== 'txt' ? ' media' : '') + (i === q.shown - 1 && q.shown > fresh ? ' fresh' : '') + '">' + clueBox(q.clues[i]) + '</div>';
      else boxes += '<div class="clue empty"><div>' + (i + 1) + '</div><small>' + (q.points[i] != null ? q.points[i] + ' pts' : '') + '</small></div>';
    }
    if (seq) boxes += '<div class="clue q4' + (q.answer ? (q.answer.t !== 'txt' ? ' media' : '') + ' fresh' : ' empty') + '">' + (q.answer ? clueBox(q.answer) : '?') + '</div>';
    return '<div class="scene"><div class="qhead"><span class="gl">' + glyph(q.glyph, st.assets) + '</span>' + esc(OCC.ROUND_NAMES[q.round]) + '</div>' +
      '<div class="clues">' + boxes + '</div><div class="conn">' + (q.connection ? esc(q.connection) : '') + '</div></div>';
  }
  function wallpick(st) {
    var used = st.used[3] || {};
    var h = OCC.WALL_GLYPHS.map(function (gi, k) {
      return '<div class="glyph pick' + (used[k] ? ' used' : '') + '">' + glyph(gi, st.assets) + '<small>' + esc(G[gi].name) + '</small></div>';
    }).join('');
    return '<div class="scene"><div class="kicker">Ronda 3 · El muro</div><div class="glyphs two">' + h + '</div></div>';
  }
  function wall(st, ctx) {
    var w = st.wall; if (!w) return '<div class="scene"><div class="mid">Esperando el muro…</div></div>';
    var rows = '', can = ctx.canTap && w.status === 'playing' && st.timer.running;
    var fl = ctx.prevFlash !== undefined && ctx.prevFlash < w.flash.n ? w.flash : null;
    w.found.forEach(function (f) {
      rows += '<div class="wrow found c' + f.pos + (f.forced ? ' forced' : '') + '"><div class="cap">' + (f.connection ? esc(f.connection) : '&nbsp;') + '</div><div class="items">' +
        f.texts.map(function (t) { return '<div class="tile' + (fl && fl.kind === 'ok' ? ' ok' : '') + '">' + esc(t) + '</div>'; }).join('') + '</div></div>';
    });
    for (var r = 0; r < 4 - w.found.length; r++) {
      rows += '<div class="wrow">';
      for (var c = 0; c < 4; c++) {
        var t = w.tiles[r * 4 + c]; if (!t) continue;
        var sel = w.selected.indexOf(t.id) >= 0, bad = fl && fl.kind === 'bad' && fl.ids.indexOf(t.id) >= 0;
        rows += '<' + (can ? 'button' : 'div') + ' class="tile' + (sel ? ' sel' : '') + (bad ? ' bad' : '') + (t.text == null ? ' blank' : '') + '" data-tile="' + t.id + '">' + esc(t.text == null ? '·' : t.text) + '</' + (can ? 'button' : 'div') + '>';
      }
      rows += '</div>';
    }
    var lives = '';
    if (w.found.length >= w.free || w.strikes) for (var i = 0; i < w.lives; i++) lives += i < w.strikes ? '✖' : '♥';
    var msg = { hidden: 'El muro está oculto', ready: 'Preparados…', playing: '', done: 'Fin del muro' }[w.status];
    var tn = esc(st.teams[w.team - 1].name);
    return '<div class="wallwrap"><div class="wallhead"><span class="t' + w.team + 'c">' + tn + '</span><span class="hint">' + msg + '</span><span class="lives">' + lives + '</span></div><div class="wall">' + rows + '</div></div>';
  }
  function vowels(st) {
    var v = st.vow; if (!v) return '<div class="scene"><div class="kicker">Ronda 4</div><h1 class="big">Vocales perdidas</h1></div>';
    var mid = '';
    if (v.item) {
      mid = '<div class="vbig' + (v.item.answer ? ' small' : '') + '">' + esc(v.item.display) + '</div>' +
        (v.item.hint ? '<div class="vhint">' + esc(v.item.hint) + '</div>' : '') +
        (v.item.answer ? '<div class="vans">' + esc(v.item.answer) + '</div>' : '');
    }
    return '<div class="scene vscene"><div class="vcat">' + esc(v.name) + '</div><div class="vmid">' + mid + '</div></div>';
  }
  function tiebreak(st) {
    var t = st.tie;
    if (!t || !t.item) return '<div class="scene"><div class="kicker">Ronda 5</div><h1 class="big">Desempate</h1><div class="mid">' + esc(st.rule) + '</div></div>';
    var it = t.item;
    return '<div class="scene vscene"><div class="vcat">Desempate</div><div class="vmid"><div class="vbig' + (it.answer ? ' small' : '') + '">' + esc(it.display) + '</div>' +
      (it.hint ? '<div class="vhint">' + esc(it.hint) + '</div>' : '') + (it.answer ? '<div class="vans">' + esc(it.answer) + '</div>' : '') +
      (t.winner ? '<div class="vwin t' + t.winner + 'c">🏆 Gana ' + esc(st.teams[t.winner - 1].name) + '</div>' : '') + '</div></div>';
  }
  function scores(st) {
    var a = st.teams[0], b = st.teams[1], w = a.score === b.score ? 0 : a.score > b.score ? 1 : 2;
    if (!w && st.tie && st.tie.winner) w = st.tie.winner;   // empate resuelto en el desempate
    return '<div class="scene"><div class="kicker">' + esc(st.title) + (st.tie && st.tie.winner && a.score === b.score ? ' · ganador por desempate' : '') + '</div><div class="final">' +
      '<div class="' + (w === 1 ? 'win' : '') + '"><b class="t1c">' + a.score + '</b><span class="nm">' + esc(a.name) + '</span></div>' +
      '<div class="' + (w === 2 ? 'win' : '') + '"><b class="t2c">' + b.score + '</b><span class="nm">' + esc(b.name) + '</span></div></div></div>';
  }
  function bar(st) {
    var showClock = st.scene === 'wall' || st.scene === 'question';
    var t1 = st.teams[0], t2 = st.teams[1];
    return '<div class="score"><div class="team t1' + (st.turn === 1 ? ' turn' : '') + '"><b>' + t1.score + '</b><span class="nm">' + esc(t1.name) + '</span></div>' +
      (showClock ? '<div class="clock" data-clock>0:00</div>' : '') +
      '<div class="team r t2' + (st.turn === 2 ? ' turn' : '') + '"><span class="nm">' + esc(t2.name) + '</span><b>' + t2.score + '</b></div></div>';
  }
  function buzz(st) {
    var h = '';
    if (st.buzz.first) h += '<div class="buzzban t' + st.buzz.first.team + '">🔔 ' + esc(st.teams[st.buzz.first.team - 1].name) + (st.buzz.first.pid !== 'host' ? ' · ' + esc(st.buzz.first.name) : '') + '</div>';
    else if (st.buzz.open) h += '<div class="buzzdot">● pulsadores abiertos' + (st.buzz.allow.length === 1 ? ' (' + esc(st.teams[st.buzz.allow[0] - 1].name) + ')' : '') + '</div>';
    return h;
  }

  function render(root, st, ctx) {
    ctx = ctx || {};
    var key = JSON.stringify(st, function (k, v) { return k === 'now' || k === 'ver' ? undefined : v; }) + '|' + (ctx.canTap ? 1 : 0);
    if (root._key !== key) {
      root._key = key; root._ctx = ctx;
      var prev = root._prev || {};
      var c2 = { canTap: ctx.canTap, prevFlash: prev.flash };
      var inner;
      switch (st.scene) {
        case 'lobby': inner = lobby(st); break;
        case 'intro': inner = intro(st); break;
        case 'grid': inner = grid(st); break;
        case 'question': inner = question(st, prev); break;
        case 'wallpick': inner = wallpick(st); break;
        case 'wall': inner = wall(st, c2); break;
        case 'vowels': inner = vowels(st); break;
        case 'tiebreak': inner = tiebreak(st); break;
        case 'scores': inner = scores(st); break;
        default: inner = '<div class="scene">' + logo(st.assets) + '</div>';
      }
      root.innerHTML = '<div class="stage-wrap"><div class="stage">' + inner + (st.scene === 'scores' || st.scene === 'blank' || st.scene === 'vowels' ? '' : bar(st)) + buzz(st) + '</div></div>';
      root._prev = { qkey: st.q ? st.q.round + ':' + st.q.idx : '', shown: st.q ? st.q.shown : 0, flash: st.wall ? st.wall.flash.n : undefined };
      if (!root._bound) {
        root._bound = true;
        root.addEventListener('click', function (e) {
          var t = e.target.closest('[data-tile]');
          if (t && root._ctx && root._ctx.canTap && root._ctx.onTap) root._ctx.onTap(+t.dataset.tile);
        });
      }
    }
    root._ctx = ctx; root._st = st;
  }

  // Reloj: se actualiza a 10 fps sin volver a pintar todo
  setInterval(function () {
    document.querySelectorAll('[data-clock]').forEach(function (el) {
      var root = el.closest('[data-render]'); if (!root || !root._st) return;
      var t = root._st.timer, ms = OC.left(t);
      el.textContent = OC.fmt(ms);
      el.classList.toggle('run', t.running);
      el.classList.toggle('low', ms <= 10000 && ms > 0 && t.running);
    });
  }, 100);

  return { render: render, applyTextures: applyTextures, hgChar: function (i) { return hgOK ? G[i].ch : G[i].fb; } };
})();
