// Writes the public site to _site/: the pages, a job index without descriptions or contact addresses, and logos.
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..'), out = path.join(root, '_site');
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out);
fs.copyFileSync(path.join(root, 'site/index.html'), path.join(out, 'index.html'));
for (const [src, to] of [['phone', 'games'], ['film', 'film']]) {
  const from = path.join(root, src), dest = path.join(out, to), read = f => JSON.parse(fs.readFileSync(path.join(from, 'data', f), 'utf8'));
  fs.mkdirSync(path.join(dest, 'data'), { recursive: true });
  for (const f of ['app.js', 'style.css', 'match.js', 'write.js']) fs.copyFileSync(path.join(from, f), path.join(dest, f));
  fs.cpSync(path.join(from, 'fonts'), path.join(dest, 'fonts'), { recursive: true });
  fs.copyFileSync(path.join(root, 'site/web.js'), path.join(dest, 'web.js'));
  const html = fs.readFileSync(path.join(from, 'index.html'), 'utf8').replace(/<meta name="claude:search" content="([^"]*)">/, '<meta name="description" content="$1">\n<meta name="robots" content="noindex">');
  fs.writeFileSync(path.join(dest, 'index.html'), html.replace('<script type="module" src="app.js">', '<script type="module" src="web.js"></script>\n<script type="module" src="app.js">'));
  const { at, feeds, jobs } = read('index.json'), listed = jobs.filter(j => j.src !== 'hitmarker');
  fs.writeFileSync(path.join(dest, 'data/index.json'), JSON.stringify({ at, feeds: feeds.filter(f => f.name !== 'Hitmarker'), jobs: listed.map(({ contact, ...j }) => j) }));
  fs.copyFileSync(path.join(from, 'data/logos.json'), path.join(dest, 'data/logos.json'));
  console.log(to, listed.length, 'jobs');
}
