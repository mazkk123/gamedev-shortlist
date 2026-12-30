// Collects postings from every feed and writes ../data. Run: node feed/feed.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { listSources, fillDescription, makeJob, dupKey } from './sources.js';
import { DEFAULT_STUDIOS } from './studios.js';
import { findTerms, isForeign, readPlace, skillCheck, department, isCraft } from './match.js';

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const dept = j => j.dept || department(j.title.replace(/[-–] Netflix Animation Studios/i, ''), (j.unit || '').replace(/animation studios?/i, ''));
const SHARDS = 16, UA = { 'user-agent': 'job-shortlist/1.0' };
const read = f => { try { return JSON.parse(fs.readFileSync(path.join(out, f), 'utf8')); } catch { return null; } };
const old = new Map();
const oldIndex = read('index.json');
if (oldIndex) { const text = {}; for (let i = 0; i < SHARDS; i++) Object.assign(text, read(`d${i}.json`)); for (const j of oldIndex.jobs) if (text[j.id]) old.set(j.id, { ...j, description: text[j.id] }); }

// Placeholders, and theme park and shop roles that a few media groups list on the same feed.
const SKIP = /\b(test|general application|expression of interest|stay in touch|future opportunities|talent (pool|community)|closure|dream job|theme park|ride & show|attractions?|ride (operator|engineer)|lifeguard|housekeep\w*|custodia\w*|cashier|bartender|cook|culinary|food (service|&)|warehouse)\b|^prospecting/i;

const settings = { studios: DEFAULT_STUDIOS, keys: {}, search: { roles: [], country: 'gb' } };
const sources = [...listSources(settings).filter(s => s.ready)];
const results = await Promise.all(sources.map(async s => {
  try {
    let jobs = (await s.run(settings, 'film production')).filter(j => j && !SKIP.test(j.title) && !(Date.parse(j.posted) < Date.now() - 2 * 365 * 864e5)); // adverts open for over two years are rarely real openings
    const kept = j => { const o = old.get(j.id); return o && o.description.length > 300 ? Object.assign(j, { description: o.description, partial: false }) : null; };
    if (s.id.startsWith('smartrecruiters')) for (let i = 0; i < jobs.length; i += 5) await Promise.all(jobs.slice(i, i + 5).map(j => kept(j) || fillDescription(j).catch(() => {})));
    // Netflix limits how fast it may be read: one at a time, film crafts first, and the rest on a later run.
    if (s.id.startsWith('netflix')) {
      const todo = jobs.filter(j => !kept(j)).sort((a, b) => isCraft(dept(b)) - isCraft(dept(a))), end = Date.now() + 90000; let misses = 0;
      for (const j of todo) {
        if (misses > 1 || Date.now() > end) break;
        try { await fillDescription(j); misses = 0; } catch { misses++; await new Promise(r => setTimeout(r, 4000)); }
        await new Promise(r => setTimeout(r, 1500));
      }
    }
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
  const place = readPlace(j.location, s.id.startsWith('smartrecruiters'));
  const terms = j.terms || findTerms(`${j.title}\n${j.description}`);
  jobs.push({ id: j.id, src: s.id, source: j.source, title: j.title, company: j.company, location: j.location, place: place.label, countries: place.codes, remote: j.remote, salary: j.salary, url: j.url, applyUrl: j.applyUrl, posted: j.posted, contact: j.contact, terms, dept: dept(j), key: skillCheck(j.title, description, terms, new Set()).filter(x => x.kind === 'must').map(x => x.name), foreign: j.foreign ?? isForeign(j.description) });
}
if (jobs.length < 200) { console.error(`Only ${jobs.length} jobs collected, so nothing was written.`, results.filter(r => !r.ok).map(r => `${r.s.name}: ${r.error}`)); process.exit(1); }
fs.mkdirSync(out, { recursive: true });
const feeds = results.map(r => ({ name: r.s.name, url: r.s.url || '', ok: r.ok, error: r.error, count: r.jobs.length }));
fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify({ at: new Date().toISOString(), feeds, jobs }));
text.forEach((t, i) => fs.writeFileSync(path.join(out, `d${i}.json`), JSON.stringify(t)));

// Logos: Hitmarker's company page when its name matches exactly, else the logo recorded on Wikidata.
const slug = c => c.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const WIKI = { 'Wattpad WEBTOON Studios': 'Webtoon (platform)', Runway: 'Runway (company)', LAIKA: 'Laika (company)', Pika: 'Pika (company)', 'LTX Studio': 'Lightricks', Tubi: 'Tubi', Luminate: 'Luminate (company)' };
const HM = { 'Beast Industries': 'mrbeast', Disney: 'the-walt-disney-company', 'Warner Bros. Discovery': 'warner-bros' };
const MEDIA = /film|television|tv|studio|visual effects|vfx|media|video|animation|entertainment|broadcast|streaming|production|publishing|software|artificial intelligence|company|website|webcomic|photo/i;
// A few logos drawn from the open Simple Icons set.
const BASE = JSON.parse(fs.readFileSync(new URL('./logos-base.json', import.meta.url), 'utf8'));
const had = { ...read('logos.json'), ...BASE }, logos = {}, want = [], count = {};
for (const j of jobs) count[j.company] = (count[j.company] || 0) + 1;
for (const c of Object.keys(count).sort((a, b) => count[b] - count[a])) had[c] ? logos[c] = had[c] : want.push(c);
const get = u => fetch(u, { headers: UA, signal: AbortSignal.timeout(12000) });
const wd = async q => (await get(`https://www.wikidata.org/w/api.php?format=json&${new URLSearchParams(q)}`)).json();
async function findLogo(c) {
  const page = process.env.PUBLIC_SITE ? {} : await get(`https://hitmarker.net/companies/${HM[c] || slug(c)}`);
  if (page.ok) {
    const html = (await page.text()).replace(/\\\//g, '/'), src = html.match(/https:\/\/hitmarker\.net\/imager\/company\/logo\/[\w./-]+/)?.[0];
    if (src && slug((html.match(/<title>(.+?) Careers/) || [])[1] || '') === (HM[c] || slug(c))) return src;
  }
  const name = (WIKI[c] || c).replace(/ \(.*/, '');
  const found = (await wd({ action: 'wbsearchentities', search: name, language: 'en', limit: '7' })).search || [];
  const ids = found.filter(x => [x.label, ...(x.aliases || [])].some(l => slug(l || '') === slug(name)) && MEDIA.test(x.description || '')).map(x => x.id);
  if (!ids.length) return '';
  const { entities } = await wd({ action: 'wbgetentities', ids: ids.join('|'), props: 'claims' });
  const file = ids.map(i => entities[i].claims?.P154?.at(-1)?.mainsnak?.datavalue?.value).find(Boolean);
  return file ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=250` : '';
}
// One at a time and slowly: Wikimedia limits how fast it may be asked.
await Promise.all([0].map(async () => {
  for (let c, n = 0; n < 12 && (c = want.shift()); n++) try {
    const src = await findLogo(c); if (!src) continue;
    const img = await get(src), type = (img.headers.get('content-type') || '').split(';')[0], data = Buffer.from(await img.arrayBuffer());
    if (img.ok && /^image\/(webp|png|jpeg)$/.test(type) && data.length < 60000) logos[c] = `data:${type};base64,${data.toString('base64')}`;
    await new Promise(r => setTimeout(r, 1500));
  } catch { /* the page shows initials instead */ }
}));
fs.writeFileSync(path.join(out, 'logos.json'), JSON.stringify(logos));
const fresh = jobs.filter(j => !old.has(j.id)).length;
console.log(`${jobs.length} jobs, ${fresh} new since the last run.`); feeds.forEach(f => console.log(f.ok ? 'ok  ' : 'FAIL', f.name, f.count, f.error || ''));
