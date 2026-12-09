/* Cliente común: conexión en tiempo real (SSE), API y reloj sincronizado. */
window.OC = (function () {
  var O = { off: 0 };
  O.qs = Object.fromEntries(new URLSearchParams(location.search));

  O.api = async function (path, opts) {
    opts = opts || {};
    var r = await fetch(path, {
      method: opts.method || 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });
    var j = {};
    try { j = await r.json(); } catch (e) { /* sin cuerpo */ }
    if (!r.ok) throw new Error(j.error || ('Error ' + r.status));
    return j;
  };

  O.connect = function (o) {
    var es, wd, closed = false;
    var url = '/api/stream?room=' + encodeURIComponent(o.room) + '&role=' + o.role +
      (o.token ? '&token=' + encodeURIComponent(o.token) : '') +
      (o.pid ? '&pid=' + encodeURIComponent(o.pid) : '');
    function arm() { clearTimeout(wd); wd = setTimeout(function () { try { es.close(); } catch (e) {} open(); }, 40000); }
    function open() {
      if (closed) return;
      es = new EventSource(url);
      es.onopen = function () { o.onStatus && o.onStatus('ok'); };
      es.onmessage = function (e) {
        var st; try { st = JSON.parse(e.data); } catch (err) { return; }
        O.off = st.now - Date.now();
        arm(); o.onStatus && o.onStatus('ok'); o.onState(st);
      };
      es.onerror = function () { o.onStatus && o.onStatus(es.readyState === 2 ? 'closed' : 'retry'); };
    }
    open(); arm();
    return { close: function () { closed = true; clearTimeout(wd); try { es.close(); } catch (e) {} } };
  };

  O.left = function (t) { return t.running ? Math.max(0, t.endsAt - (Date.now() + O.off)) : t.remaining; };
  O.fmt = function (ms) { var s = Math.ceil(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  O.esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  return O;
})();
