// Adapters for job feeds that are published for reuse. Each returns normalised jobs.
import crypto from 'node:crypto';
import { careersUrl } from './studios.js';

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', bull: '•', hellip: '…', pound: '£', euro: '€' };
const decode = s => s.replace(/&(#x?[\da-f]+|\w+);/gi, (m, c) => {
  if (c[0] !== '#') return ENT[c.toLowerCase()] ?? m;
  const n = /^#x/i.test(c) ? parseInt(c.slice(2), 16) : +c.slice(1);
  return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
});
export function htmlToText(html = '') {
  let s = String(html);
  if (!/<\w/.test(s) && /&lt;/.test(s)) s = decode(s); // Greenhouse double-encodes
  return decode(s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<li[^>]*>\s*/gi, '\n- ').replace(/<h\d[^>]*>/gi, '\n\n').replace(/<br\s*\/?>|<\/(p|div|h\d|ul|ol|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, '')).replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/^-\s*\n+/gm, '- ').replace(/\n{3,}/g, '\n\n').trim();
}
export const safeUrl = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch { return ''; } };
const date = d => { if (!d) return null; const x = new Date(typeof d === 'number' && d < 1e12 ? d * 1000 : d); return isNaN(x) ? null : x.toISOString(); };
const hash = s => crypto.createHash('sha1').update(s).digest('hex').slice(0, 14);
const isRemote = (...s) => /\bremote\b|work from home|anywhere/i.test(s.filter(Boolean).join(' '));

export function makeJob(source, o) {
  const url = safeUrl(o.url);
  if (!url || !o.title) return null;
  const description = o.text ?? htmlToText(o.html);
  return {
    id: hash(`${source}|${o.key || url}`), source, title: htmlToText(o.title), company: htmlToText(o.company || 'Unknown company'),
    location: (o.location || '').split(',').map(x => x.trim()).filter(x => x && x !== 'BLANK').join(', '), remote: o.remote ?? isRemote(o.location, o.title), salary: o.salary || '',
    url, applyUrl: safeUrl(o.applyUrl) || url, posted: date(o.posted), description, partial: !!o.partial,
    contact: (description.match(/[\w.+-]+@[\w-]+\.[\w.-]*\w/) || [''])[0],
  };
}

export async function getJson(url, opts = {}) {
  const r = await fetch(url, { ...opts, headers: { accept: 'application/json', 'user-agent': 'job-shortlist/1.0', ...opts.headers }, signal: AbortSignal.timeout(25000) });
  if (!r.ok) throw new Error(r.status === 404 ? 'Feed not found (404)' : r.status === 401 || r.status === 403 ? `Access refused (${r.status}), check the key` : `Site answered ${r.status}`);
  return r.json();
}

const ATS = {
  async greenhouse(s) {
    const d = await getJson(`https://boards-api.greenhouse.io/v1/boards/${s.slug}/jobs?content=true`);
    return d.jobs.map(j => makeJob(s.name, { key: j.id, title: j.title, company: s.name, location: j.location?.name, url: j.absolute_url, posted: j.first_published || j.updated_at, html: j.content }));
  },
  async lever(s) {
    const d = await getJson(`https://api.lever.co/v0/postings/${s.slug}?mode=json`);
    return d.map(j => makeJob(s.name, { key: j.id, title: j.text, company: s.name, location: j.categories?.location, remote: j.workplaceType === 'remote' || undefined, url: j.hostedUrl, applyUrl: j.applyUrl, posted: j.createdAt,
      text: [j.descriptionPlain, ...(j.lists || []).map(l => `${l.text}\n${htmlToText(l.content)}`), j.additionalPlain].filter(Boolean).join('\n\n') }));
  },
  async ashby(s) {
    const d = await getJson(`https://api.ashbyhq.com/posting-api/job-board/${s.slug}?includeCompensation=true`);
    return d.jobs.filter(j => j.isListed !== false).map(j => makeJob(s.name, { key: j.id, title: j.title, company: s.name, location: j.location, remote: j.isRemote ?? undefined, url: j.jobUrl, applyUrl: j.applyUrl, posted: j.publishedAt, html: j.descriptionHtml, salary: j.compensation?.compensationTierSummary }));
  },
  async smartrecruiters(s) {
    const d = await getJson(`https://api.smartrecruiters.com/v1/companies/${s.slug}/postings?limit=100`);
    return d.content.map(j => makeJob(s.name, { key: j.id, title: j.name, company: s.name, location: [j.location?.city, j.location?.country?.toUpperCase()].filter(Boolean).join(', '), remote: j.location?.remote, url: `https://jobs.smartrecruiters.com/${s.slug}/${j.id}`, posted: j.releasedDate, text: [j.name, j.department?.label, j.function?.label].filter(Boolean).join('\n'), partial: true }));
  },
};

/** SmartRecruiters lists omit the description; fetch it when a job is opened. */
export async function fillDescription(job) {
  const m = job.url.match(/^https:\/\/jobs\.smartrecruiters\.com\/([\w.-]+)\/(\w+)/);
  if (!job.partial || !m) return job;
  const d = await getJson(`https://api.smartrecruiters.com/v1/companies/${m[1]}/postings/${m[2]}`);
  const text = Object.values(d.jobAd?.sections || {}).filter(x => x?.text).map(x => `${x.title || ''}\n${htmlToText(x.text)}`).join('\n\n');
  if (text) { job.description = text; job.partial = false; }
  return job;
}

// General boards mention games in passing, so one stray mention in the text is not enough.
const GAME = /\b(games?|gaming|gameplay|unity|unreal|esports|level design|playstation|xbox|nintendo)\b/gi;
const gamey = j => !!j && ((`${j.title} ${j.company}`.match(GAME) || []).length > 0 || (j.description.match(GAME) || []).length >= (j.partial ? 1 : 3));
const money = (a, b, c = '') => a || b ? `${c}${[a, b].filter(Boolean).map(n => Math.round(n).toLocaleString('en-GB')).filter((x, i, l) => l.indexOf(x) === i).join(' – ')}` : '';

export const BOARDS = [
  { id: 'remotive', name: 'Remotive', about: 'Remote jobs', run: async () => (await getJson('https://remotive.com/api/remote-jobs?search=game')).jobs
    .map(j => makeJob('Remotive', { key: j.id, title: j.title, company: j.company_name, location: j.candidate_required_location, remote: true, url: j.url, posted: j.publication_date, html: j.description, salary: j.salary })).filter(gamey) },
  { id: 'remoteok', name: 'Remote OK', about: 'Remote jobs', run: async () => (await getJson('https://remoteok.com/api?tag=game')).filter(j => j.position)
    .map(j => makeJob('Remote OK', { key: j.id, title: j.position, company: j.company, location: j.location || 'Remote', remote: true, url: j.url, posted: j.date, html: j.description, salary: money(j.salary_min, j.salary_max, '$') })).filter(gamey) },
  { id: 'arbeitnow', name: 'Arbeitnow', about: 'Germany and Europe', run: async () => (await getJson('https://www.arbeitnow.com/api/job-board-api')).data
    .map(j => makeJob('Arbeitnow', { key: j.slug, title: j.title, company: j.company_name, location: j.location, remote: j.remote, url: j.url, posted: j.created_at, html: j.description })).filter(gamey) },
  { id: 'jobicy', name: 'Jobicy', about: 'Remote jobs', run: async () => (await getJson('https://jobicy.com/api/v2/remote-jobs?count=50&tag=game')).jobs
    .map(j => makeJob('Jobicy', { key: j.id, title: j.jobTitle, company: j.companyName, location: j.jobGeo, remote: true, url: j.url, posted: j.pubDate, html: j.jobDescription })).filter(gamey) },
  { id: 'adzuna', name: 'Adzuna', about: 'General job site covering many countries. Free key.', needs: ['adzunaId', 'adzunaKey'], signup: 'https://developer.adzuna.com/',
    run: async (s, q) => {
      const p = new URLSearchParams({ app_id: s.keys.adzunaId, app_key: s.keys.adzunaKey, results_per_page: '50', what: q, sort_by: 'date' });
      if (s.search.location && !s.search.remoteOk) p.set('where', s.search.location);
      return (await getJson(`https://api.adzuna.com/v1/api/jobs/${s.search.country}/search/1?${p}`)).results
        .map(j => makeJob('Adzuna', { key: j.id, title: j.title, company: j.company?.display_name, location: j.location?.display_name, url: j.redirect_url, posted: j.created, html: j.description, salary: j.salary_is_predicted === '1' ? '' : money(j.salary_min, j.salary_max), partial: true })).filter(gamey);
    } },
  { id: 'reed', name: 'Reed', about: 'UK job site. Free key.', needs: ['reed'], signup: 'https://www.reed.co.uk/developers',
    run: async (s, q) => (await getJson(`https://www.reed.co.uk/api/1.0/search?keywords=${encodeURIComponent(q)}`, { headers: { authorization: 'Basic ' + Buffer.from(s.keys.reed + ':').toString('base64') } })).results
      .map(j => makeJob('Reed', { key: j.jobId, title: j.jobTitle, company: j.employerName, location: j.locationName, url: j.jobUrl, posted: j.date?.split('/').reverse().join('-'), html: j.jobDescription, salary: money(j.minimumSalary, j.maximumSalary, '£'), partial: true })).filter(gamey) },
  { id: 'jsearch', name: 'JSearch', about: 'Google Jobs results, including LinkedIn, Indeed and Glassdoor postings. Free tier.', needs: ['rapidapi'], signup: 'https://rapidapi.com/letscrape-6bRBa3QguO5/api/jsearch',
    run: async (s, q) => (await getJson(`https://jsearch.p.rapidapi.com/search?${new URLSearchParams({ query: `${q} ${s.search.location ? 'in ' + s.search.location : ''}`.trim(), country: s.search.country, date_posted: 'week', num_pages: '1' })}`, { headers: { 'x-rapidapi-key': s.keys.rapidapi, 'x-rapidapi-host': 'jsearch.p.rapidapi.com' } })).data
      .map(j => makeJob(j.job_publisher || 'JSearch', { key: j.job_id, title: j.job_title, company: j.employer_name, location: [j.job_city, j.job_country].filter(Boolean).join(', '), remote: j.job_is_remote, url: j.job_apply_link, posted: j.job_posted_at_datetime_utc, text: j.job_description, salary: money(j.job_min_salary, j.job_max_salary) })).filter(gamey) },
];

export function listSources(settings) {
  return [
    ...settings.studios.map(s => ({ id: `${s.ats}:${s.slug}`, kind: 'studio', name: s.name, url: careersUrl(s), full: true, ready: true, run: () => ATS[s.ats](s) })),
    ...BOARDS.map(b => ({ ...b, kind: 'board', ready: !b.needs || b.needs.every(k => settings.keys[k]) })),
  ];
}

const norm = s => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export const dupKey = j => `${norm(j.title)}|${norm(j.company)}|${norm(j.location).split(' ')[0]}`;

/** Pull every ready source in parallel. One failing site never blocks the others. */
export async function refresh(store, sources = listSources(store.db.settings)) {
  const { db } = store;
  const roles = db.settings.search.roles;
  const q = /\bgame/i.test(roles[0] || '') ? roles[0] : `game ${roles[0] || 'developer'}`;
  const at = new Date().toISOString();
  const seen = new Map(Object.values(db.jobs).filter(j => !j.gone).map(j => [dupKey(j), j.id]));
  let added = 0;
  await Promise.all(sources.filter(s => s.ready).map(async s => {
    try {
      const jobs = (await s.run(db.settings, q)).filter(Boolean);
      const ids = new Set();
      for (const j of jobs) {
        ids.add(j.id);
        const old = db.jobs[j.id];
        if (!old) {
          const k = dupKey(j);
          if (seen.has(k)) continue; // same posting via another site
          seen.set(k, j.id); added++;
        }
        const keepText = old && !old.partial && j.partial ? { description: old.description, partial: false } : {};
        db.jobs[j.id] = { ...old, ...j, ...keepText, sourceId: s.id, firstSeen: old?.firstSeen || at, lastSeen: at, gone: false };
      }
      if (s.full) for (const j of Object.values(db.jobs)) if (j.sourceId === s.id && !ids.has(j.id)) j.gone = true;
      db.sources[s.id] = { ok: true, count: jobs.length, at };
    } catch (err) {
      const msg = err.name === 'TimeoutError' ? 'Timed out' : err.cause ? 'Could not reach the site' : err.message;
      db.sources[s.id] = { ok: false, error: msg, at, count: db.sources[s.id]?.count };
    }
  }));
  const used = new Set(db.applications.map(a => a.jobId));
  const cutoff = Date.now() - 21 * 864e5;
  for (const j of Object.values(db.jobs)) if (!used.has(j.id) && !j.saved && !j.manual && new Date(j.lastSeen) < cutoff) delete db.jobs[j.id];
  db.lastRefresh = at;
  store.save();
  return { added, at };
}
