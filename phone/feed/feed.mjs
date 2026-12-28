// Collects postings from every feed and writes ../data. Run: node feed/feed.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { listSources, fillDescription, makeJob, dupKey } from './sources.js';
import { DEFAULT_STUDIOS } from './studios.js';
import { findTerms, isForeign } from './match.js';

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const SHARDS = 16, UA = { 'user-agent': 'job-shortlist/1.0' };
const read = f => { try { return JSON.parse(fs.readFileSync(path.join(out, f), 'utf8')); } catch { return null; } };
const old = new Map();
const oldIndex = read('index.json');
if (oldIndex) { const text = {}; for (let i = 0; i < SHARDS; i++) Object.assign(text, read(`d${i}.json`)); for (const j of oldIndex.jobs) if (text[j.id]) old.set(j.id, { ...j, description: text[j.id] }); }

// Hitmarker publishes a Markdown copy of each posting for assistants (hitmarker.net/llms.txt).
// New postings only, one at a time.
const CRAFT = /programmer|engineer|developer|artist|animator|designer|design|producer|audio|sound|qa|tester|writer|technical|art-director|vfx|gameplay|graphics|level|narrative|build/;
async function hitmarker() {
  const text = async u => { const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(`Site answered ${r.status}`); return r.text(); };
  const map = await text('https://hitmarker.net/sitemap-jobs.xml/p1');
  const recent = [...map.matchAll(/<loc>(https:\/\/hitmarker\.net\/jobs\/[\w.%-]+)<\/loc>\s*<lastmod>([^<]+)/g)].filter(m => CRAFT.test(m[1]) && Date.now() - new Date(m[2]) < 14 * 864e5).slice(0, 400);
  const jobs = []; let fetched = 0;
  for (const [, url] of recent) {
    const id = crypto.createHash('sha1').update(`Hitmarker|${url}`).digest('hex').slice(0, 14);
    if (old.has(id)) { jobs.push(old.get(id)); continue; }
    if (fetched++ >= 150) continue;
    try {
      const md = (await text(url + '.md')).replace(/\\([^\w\s])/g, '$1');
      const f = n => (md.match(new RegExp(`\\*\\*${n}:\\*\\* (.+)`)) || [])[1]?.trim() || '';
      jobs.push(makeJob('Hitmarker', { key: url, url, title: (md.match(/^# (.+)/m) || [])[1], company: f('Company').replace(/^\[(.+?)\]\(.*/, '$1'), location: f('Location'), posted: f('Posted'), salary: f('Salary'),
        text: [f('Skills') && `Skills: ${f('Skills')}`, md.split(/^## Description\s*$/m)[1]].filter(Boolean).join('\n\n').replace(/\*\*(.+?)\*\*/g, '$1').replace(/^#+ /gm, '').replace(/\[(.+?)\]\(.+?\)/g, '$1').trim() }));
    } catch { /* closed between the sitemap and now */ }
    await new Promise(r => setTimeout(r, 120));
  }
  return jobs.filter(Boolean);
}

const settings = { studios: DEFAULT_STUDIOS, keys: {}, search: { roles: [], country: 'gb' } };
const sources = [...listSources(settings).filter(s => s.ready), { id: 'hitmarker', name: 'Hitmarker', kind: 'board', url: 'https://hitmarker.net/jobs', run: hitmarker }];
const results = await Promise.all(sources.map(async s => {
  try {
    let jobs = (await s.run(settings, 'game developer')).filter(Boolean);
    if (s.id.startsWith('smartrecruiters')) for (let i = 0; i < jobs.length; i += 5) await Promise.all(jobs.slice(i, i + 5).map(j => old.has(j.id) ? Object.assign(j, { description: old.get(j.id).description, partial: false }) : fillDescription(j).catch(() => {})));
    return { s, jobs, ok: true };
  } catch (e) {
    // A site that is down keeps yesterday's postings.
    return { s, jobs: [...old.values()].filter(j => j.src === s.id), ok: false, error: e.cause ? 'Could not reach the site' : e.message };
  }
}));
const seen = new Set(), jobs = [], text = Array.from({ length: SHARDS }, () => ({}));
for (const { s, jobs: list } of results) for (const j of list) {
  const k = dupKey(j); if (seen.has(k)) continue; seen.add(k);
  const description = j.description.slice(0, 7000);
  text[parseInt(j.id.slice(0, 4), 16) % SHARDS][j.id] = description;
  jobs.push({ id: j.id, src: s.id, source: j.source, title: j.title, company: j.company, location: j.location, remote: j.remote, salary: j.salary, url: j.url, applyUrl: j.applyUrl, posted: j.posted, contact: j.contact, terms: j.terms || findTerms(`${j.title}\n${j.description}`), foreign: j.foreign ?? isForeign(j.description) });
}
if (jobs.length < 200) { console.error(`Only ${jobs.length} jobs collected, so nothing was written.`, results.filter(r => !r.ok).map(r => `${r.s.name}: ${r.error}`)); process.exit(1); }
fs.mkdirSync(out, { recursive: true });
const feeds = results.map(r => ({ name: r.s.name, url: r.s.url || '', ok: r.ok, error: r.error, count: r.jobs.length }));
fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify({ at: new Date().toISOString(), feeds, jobs }));
text.forEach((t, i) => fs.writeFileSync(path.join(out, `d${i}.json`), JSON.stringify(t)));
const fresh = jobs.filter(j => !old.has(j.id)).length;
console.log(`${jobs.length} jobs, ${fresh} new since the last run.`); feeds.forEach(f => console.log(f.ok ? 'ok  ' : 'FAIL', f.name, f.count, f.error || ''));
