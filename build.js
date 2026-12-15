'use strict';
/* Genera las páginas de public/ como archivos HTML autónomos: el CSS y el JavaScript de src/ quedan dentro de cada .html.
   Uso:  node build.js   (o: npm run build) */
const fs = require('fs'), path = require('path');
const SRC = path.join(__dirname, 'src'), OUT = path.join(__dirname, 'public');
const read = f => fs.readFileSync(path.join(SRC, f), 'utf8');
fs.mkdirSync(OUT, { recursive: true });
for (const page of fs.readdirSync(path.join(SRC, 'pages')).filter(f => f.endsWith('.html'))) {
  let html = read('pages/' + page);
  html = html.replace(/<link rel="stylesheet" href="\/css\/([\w.-]+)">/g, (m, f) => '<style>\n' + read('css/' + f) + '\n</style>');
  html = html.replace(/<script src="\/js\/([\w.-]+)"><\/script>/g, (m, f) => '<script>\n' + read('js/' + f).replace(/<\/script/gi, '<\\/script') + '\n</script>');
  if (/(href|src)="\/(js|css)\//.test(html)) throw new Error(page + ': queda una referencia externa sin incrustar');
  fs.writeFileSync(path.join(OUT, page), html);
  console.log('public/' + page, (html.length / 1024).toFixed(0) + ' KB');
}
