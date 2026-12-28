import express from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { diffWordsWithSpace, diffLines } from 'diff';
import { Store, now, id } from './store.js';
import { refresh, listSources, makeJob, fillDescription, safeUrl } from './sources.js';
import { directory, studioFromUrl, careersUrl } from './studios.js';
import { rank, grouped, scoreJob, buildProfile, keywordReport } from './match.js';
import { extract, toPdf, toDocx } from './docs.js';
import { tailor, draftReply, aiReady } from './tailor.js';
import { mailReady, validEmail, toEml, send } from './mail.js';
import * as autofill from './autofill.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const slug = s => s.normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').slice(0, 80) || 'document';
const SECRET = '••••••••';

export function createApp({ store, port, sources, ai, transport, demo = false }) {
  const app = express(), { db } = store;
  const s = () => db.settings;
  let refreshing = null, preparing = false;

  // Only this machine's own browser tab may talk to the app: blocks other websites and DNS rebinding.
  const hosts = new Set([`localhost:${port}`, `127.0.0.1:${port}`]);
  app.use((req, res, next) => {
    if (!hosts.has(req.headers.host)) return res.status(403).send('Forbidden');
    const o = req.headers.origin;
    if (req.method !== 'GET' && !(o && hosts.has(o.replace(/^http:\/\//, '')))) return res.status(403).json({ error: 'Forbidden' });
    res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'" });
    next();
  });
  app.use(express.json({ limit: '4mb' }));
  app.use(express.static(path.join(ROOT, 'public')));
  app.use('/fonts', express.static(path.join(ROOT, 'node_modules/@fontsource-variable/instrument-sans/files')));
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15e6, files: 10 } });
  const need = (x, what) => { if (!x) throw bad(`${what} not found`, 404); return x; };
  const job = i => need(db.jobs[i], 'Job'), doc = i => need(store.doc(i), 'Document'), appl = i => need(store.app(i), 'Application');

  // ---- refresh and daily drafts
  const runRefresh = () => refreshing ||= (async () => {
    try {
      const r = await refresh(store, sources?.() || listSources(s()));
      prepareTop().catch(e => console.error('Preparing drafts:', e.message)); // drafts continue after the list is ready
      return r;
    } finally { refreshing = null; }
  })();
  async function prepareTop() {
    const today = new Date().toDateString();
    if (preparing || !store.primary('cv') || !+s().search.autoPrepare || db.lastPrepared === today) return;
    preparing = true;
    try {
      db.lastPrepared = today;
      const top = grouped(rank(store)).filter(r => !r.application && r.score.total >= 50).slice(0, Math.min(10, +s().search.autoPrepare));
      for (const r of top) await prepare(r.job, true);
    } finally { preparing = false; store.save(); }
  }
  const dueToday = () => !db.lastRefresh || new Date(db.lastRefresh).toDateString() !== new Date().toDateString();

  async function prepare(j, auto = false) {
    const existing = db.applications.find(a => a.jobId === j.id);
    if (existing) return existing;
    const cvDoc = store.primary('cv'); if (!cvDoc) throw bad('Upload your CV first, on the Documents page.');
    await fillDescription(j).catch(() => {});
    const coverDoc = store.primary('cover'), cv = store.text(cvDoc), cover = store.text(coverDoc);
    const extra = store.base('other').map(d => `${d.name}:\n${store.text(d)}`).join('\n\n');
    const t = await tailor({ settings: s(), job: j, cv, cover, extra, call: ai });
    const again = db.applications.find(a => a.jobId === j.id); if (again) return again; // prepared meanwhile
    const tag = `${j.company}, ${j.title}`;
    const newCv = store.addDoc({ kind: 'cv', name: `CV for ${tag}`, text: cv, note: `Copied from ${cvDoc.name}`, jobId: j.id, parentId: cvDoc.id });
    store.addVersion(newCv, t.cv.trim(), 'Tailored to the posting');
    const newCover = store.addDoc({ kind: 'cover', name: `Cover letter for ${tag}`, text: t.cover.trim(), note: 'First draft', jobId: j.id, parentId: coverDoc?.id });
    const a = { id: id(), jobId: j.id, at: now(), auto, status: 'draft', cvId: newCv.id, coverId: newCover.id, extras: [], baseText: cv,
      email: { to: j.contact || '', subject: t.subject, body: t.body }, changes: t.changes, gaps: t.gaps, warnings: t.warnings, engine: t.engine, notice: t.notice, log: [{ at: now(), text: auto ? 'Drafted from today\'s top picks' : 'Drafted' }] };
    db.applications.push(a); store.save();
    return a;
  }

  // ---- views
  const card = ({ job: j, score, application, also = [] }) => ({ also: also.length, id: j.id, title: j.title, company: j.company, location: j.location, remote: j.remote, salary: j.salary, source: j.source, posted: j.posted, saved: !!j.saved, url: j.url,
    isNew: new Date(j.firstSeen).toDateString() === new Date().toDateString(), score, applicationId: application?.id, status: application?.status });
  const docView = d => ({ id: d.id, kind: d.kind, name: d.name, jobId: d.jobId, primary: !!d.primary, fileName: d.fileName, hasFile: !!d.file, text: store.text(d), versions: d.versions.map((v, i) => ({ id: v.id, at: v.at, note: v.note, n: i + 1 })).reverse() });
  const appView = a => {
    const j = db.jobs[a.jobId], jt = `${j.title}\n${j.description}`;
    const { baseText, ...rest } = a;
    return { ...rest, job: { id: j.id, title: j.title, company: j.company, location: j.location, url: j.url, applyUrl: j.applyUrl, contact: j.contact, partial: j.partial }, cv: docView(store.doc(a.cvId)), cover: docView(store.doc(a.coverId)),
      keywords: { before: keywordReport(jt, baseText).coverage, after: keywordReport(jt, store.text(store.doc(a.cvId))) } };
  };

  app.get('/api/state', (req, res) => {
    const p = buildProfile(store);
    res.json({ demo, lastRefresh: db.lastRefresh, refreshing: !!refreshing, preparing, ai: !!ai || aiReady(s()), mail: !!transport || mailReady(s()), hasCv: p.hasCv, roles: p.roles, skills: [...p.terms],
      drafts: db.applications.filter(a => a.status === 'draft').length, jobs: Object.values(db.jobs).filter(j => !j.gone && !j.dismissed).length });
  });
  app.post('/api/refresh', async (req, res) => res.json(await runRefresh()));
  app.get('/api/jobs', (req, res) => {
    let list = rank(store); const q = String(req.query.q || '').toLowerCase();
    if (q) list = list.filter(r => `${r.job.title} ${r.job.company} ${r.job.location} ${r.job.source}`.toLowerCase().includes(q));
    if (req.query.saved) list = list.filter(r => r.job.saved);
    list = grouped(list);
    res.json({ total: list.length, jobs: list.slice(0, 150).map(card) });
  });
  app.post('/api/jobs', (req, res) => {
    const { url, title, company, location, description } = req.body;
    if (!safeUrl(url)) throw bad('Enter the full link to the posting, starting with https://');
    if (!title?.trim() || !(description?.trim().length > 40)) throw bad('Add the job title and paste the job description.');
    const j = makeJob(new URL(url).hostname.replace(/^www\./, ''), { url, title, company, location, text: description });
    db.jobs[j.id] = { ...j, manual: true, saved: true, firstSeen: now(), lastSeen: now() }; store.save();
    res.json({ id: j.id });
  });
  app.get('/api/jobs/:id', async (req, res) => {
    const j = job(req.params.id);
    if (j.partial) { await fillDescription(j).catch(() => {}); store.save(); }
    const cv = store.primary('cv'), all = [cv, ...store.base('other')].filter(Boolean).map(d => store.text(d)).join('\n');
    res.json({ ...card({ job: j, score: scoreJob(j, buildProfile(store)), application: db.applications.find(a => a.jobId === j.id) }), places: rank(store).filter(r => r.job.id !== j.id && r.job.title === j.title && r.job.company === j.company).map(r => ({ id: r.job.id, location: r.job.location || 'Location not given' })), description: j.description, partial: j.partial, applyUrl: j.applyUrl, keywords: keywordReport(`${j.title}\n${j.description}`, all) });
  });
  app.post('/api/jobs/:id', (req, res) => { const j = job(req.params.id); for (const k of ['saved', 'dismissed']) if (k in req.body) j[k] = !!req.body[k]; store.save(); res.json({ ok: true }); });

  // ---- documents
  app.get('/api/docs', (req, res) => res.json(db.docs.map(d => ({ ...docView(d), job: d.jobId && db.jobs[d.jobId] ? `${db.jobs[d.jobId].title}, ${db.jobs[d.jobId].company}` : null }))));
  app.post('/api/docs', upload.array('files'), async (req, res) => {
    const kind = ['cv', 'cover', 'other'].includes(req.body.kind) ? req.body.kind : 'other', made = [];
    if (!req.files?.length) throw bad('Choose a file to upload.');
    for (const f of req.files) {
      const fileName = Buffer.from(f.originalname, 'latin1').toString('utf8');
      const text = await extract(f.buffer, fileName, kind), file = store.putFile(f.buffer, path.extname(fileName).toLowerCase());
      const old = req.body.replace && store.doc(req.body.replace);
      if (old) { store.addVersion(old, text, `Uploaded ${fileName}`); Object.assign(old, { file, fileName }); made.push(old); }
      else made.push(store.addDoc({ kind, name: path.basename(fileName, path.extname(fileName)), text, note: `Uploaded ${fileName}`, file, fileName }));
      const p = s().profile;
      if (kind === 'cv') { // save the user retyping contact details
        const m = re => (text.match(re) || [''])[0], nm = (text.match(/^# (.+)/) || [])[1]?.trim().split(/\s+/) || [];
        p.email ||= m(/[\w.+-]+@[\w-]+\.[\w.-]*\w/); p.phone ||= m(/\+?\d[\d ()-]{8,}\d/).trim();
        p.linkedin ||= m(/(https?:\/\/)?(www\.)?linkedin\.com\/in\/[\w-]+/i); p.github ||= m(/(https?:\/\/)?github\.com\/[\w-]+/i);
        if (nm.length > 1 && nm.length < 5) { p.firstName ||= nm[0]; p.lastName ||= nm.slice(1).join(' '); }
      }
    }
    store.save(); res.json(made.map(docView));
    if (kind === 'cv' && db.lastRefresh) prepareTop().catch(e => console.error(e.message));
  });
  app.put('/api/docs/:id', (req, res) => {
    const d = doc(req.params.id), b = req.body;
    if (typeof b.name === 'string' && b.name.trim()) d.name = b.name.trim();
    if (typeof b.text === 'string') store.addVersion(d, b.text.replace(/\r/g, '').trim(), 'Edited');
    if (b.restore) { const v = need(d.versions.find(x => x.id === b.restore), 'Revision'); store.addVersion(d, v.text, `Restored revision ${d.versions.indexOf(v) + 1}`); }
    if (b.primary && !d.jobId) { store.base(d.kind).forEach(x => { x.primary = x === d; }); }
    store.save(); res.json(docView(d));
  });
  app.delete('/api/docs/:id', (req, res) => {
    const d = doc(req.params.id);
    if (d.jobId && db.applications.some(a => [a.cvId, a.coverId].includes(d.id))) throw bad('An application uses this document. Delete the application instead.');
    db.docs.splice(db.docs.indexOf(d), 1);
    db.applications.forEach(a => { a.extras = a.extras.filter(x => x !== d.id); });
    if (d.file) fs.rmSync(store.filePath(d.file), { force: true });
    if (d.primary && store.base(d.kind)[0]) store.base(d.kind)[0].primary = true;
    store.save(); res.json({ ok: true });
  });
  app.get('/api/docs/:id/diff', (req, res) => {
    const d = doc(req.params.id), at = v => need(d.versions.find(x => x.id === v), 'Revision').text;
    const parts = [];
    const lines = diffLines(at(req.query.a), at(req.query.b));
    for (let i = 0; i < lines.length; i++) { // word-level detail where a block was rewritten in place
      const x = lines[i], y = lines[i + 1];
      if (x.removed && y?.added && x.count === 1 && y.count === 1) { parts.push(...diffWordsWithSpace(x.value, y.value)); i++; } else parts.push(x);
    }
    res.json(parts.map(p => ({ t: p.added ? 'add' : p.removed ? 'del' : 'same', s: p.value })));
  });
  app.get('/api/docs/:id/preview', async (req, res) => {
    const d = doc(req.params.id);
    res.set({ 'X-Frame-Options': 'SAMEORIGIN', 'Content-Security-Policy': "frame-ancestors 'self'" }).type('pdf').send(await toPdf(store.text(d), d.name));
  });
  app.get('/api/docs/:id/download', async (req, res) => {
    const d = doc(req.params.id), f = req.query.format;
    const text = req.query.v ? need(d.versions.find(x => x.id === req.query.v), 'Revision').text : store.text(d);
    let buf, ext = f;
    if (f === 'pdf') buf = await toPdf(text, d.name); else if (f === 'docx') buf = await toDocx(text); else if (f === 'txt') buf = Buffer.from(text.replace(/^#+ /gm, '').replace(/\*\*/g, ''));
    else if (f === 'original' && d.file) { buf = fs.readFileSync(store.filePath(d.file)); ext = path.extname(d.file).slice(1); } else throw bad('Unknown format');
    res.type(ext).attachment(`${slug(d.name)}.${ext}`).send(buf);
  });

  // ---- applications
  app.get('/api/applications', (req, res) => res.json(db.applications.filter(a => db.jobs[a.jobId]).map(appView).reverse()));
  app.post('/api/applications', async (req, res) => {
    const made = [];
    for (const i of [].concat(req.body.jobIds || []).slice(0, 15)) made.push((await prepare(job(i))).id);
    res.json(made);
  });
  app.put('/api/applications/:id', (req, res) => {
    const a = appl(req.params.id), b = req.body;
    if (b.email) for (const k of ['to', 'subject', 'body']) if (typeof b.email[k] === 'string') a.email[k] = b.email[k];
    if (Array.isArray(b.extras)) a.extras = b.extras.filter(x => store.doc(x)?.kind === 'other');
    if (['draft', 'applied', 'interview', 'offer', 'closed'].includes(b.status) && b.status !== a.status) { a.status = b.status; a.log.push({ at: now(), text: `Marked as ${b.status}` }); }
    store.save(); res.json(appView(a));
  });
  app.delete('/api/applications/:id', (req, res) => {
    const a = appl(req.params.id);
    db.applications.splice(db.applications.indexOf(a), 1); db.docs = db.docs.filter(d => ![a.cvId, a.coverId].includes(d.id));
    store.save(); res.json({ ok: true });
  });
  const who = () => slug([s().profile.firstName, s().profile.lastName].filter(Boolean).join(' '));
  const pdfs = async a => ({
    cv: { filename: `${who()}-CV.pdf`, content: await toPdf(store.text(store.doc(a.cvId)), 'CV') },
    cover: { filename: `${who()}-Cover-Letter.pdf`, content: await toPdf(store.text(store.doc(a.coverId)), 'Cover letter') },
  });
  const mailFor = async a => {
    const p = await pdfs(a), ex = [];
    for (const d of a.extras.map(x => store.doc(x)).filter(Boolean)) ex.push(d.file ? { filename: d.fileName, content: fs.readFileSync(store.filePath(d.file)) } : { filename: `${slug(d.name)}.pdf`, content: await toPdf(store.text(d), d.name) });
    return { ...a.email, attachments: [p.cv, p.cover, ...ex] };
  };
  app.get('/api/applications/:id/eml', async (req, res) => { const a = appl(req.params.id); res.type('message/rfc822').attachment(`${slug(a.email.subject)}.eml`).send(await toEml(s(), await mailFor(a))); });
  app.post('/api/applications/:id/send', async (req, res) => {
    const a = appl(req.params.id);
    if (!validEmail(a.email.to)) throw bad('Enter the address to send this application to.');
    if (req.body.confirmTo !== a.email.to) throw bad('The address changed. Review the email and send it again.', 409);
    if (a.sentAt && !req.body.again) throw bad('This application was already emailed.', 409);
    if (/\[[^\]]+\]/.test(a.email.body)) throw bad('The email still has a [placeholder]. Fill it in first.');
    if (demo) throw bad('Demo mode does not send email.');
    if (!transport && !mailReady(s())) throw bad('Add your email account in Settings first, or download the email draft.');
    try { await send(s(), await mailFor(a), transport); } catch (e) { throw bad(`The email was not sent: ${e.message}`, 502); }
    a.status = 'applied'; a.sentAt = now(); a.log.push({ at: now(), text: `Emailed to ${a.email.to}` }); store.save();
    res.json(appView(a));
  });
  app.post('/api/applications/:id/reply', async (req, res) => {
    const a = appl(req.params.id), msg = String(req.body.message || '').trim();
    if (msg.length < 10) throw bad('Paste the message you received.');
    res.json(await draftReply({ settings: s(), job: db.jobs[a.jobId], message: msg.slice(0, 20000), cv: store.text(store.doc(a.cvId)), call: ai }));
  });

  // ---- batch autofill (experimental)
  app.post('/api/batch/fill', async (req, res) => {
    const out = [];
    if (!s().profile.email) throw bad('Add your contact details in Settings first. They are what gets filled in.');
    for (const i of [].concat(req.body.ids || []).slice(0, 10)) {
      const a = appl(i), p = await pdfs(a), file = f => ({ name: f.filename, mimeType: 'application/pdf', buffer: f.content });
      let r;
      try { r = await autofill.fill({ dir: store.dir, key: a.id, url: db.jobs[a.jobId].applyUrl, profile: s().profile, letter: store.text(store.doc(a.coverId)), files: { cv: file(p.cv), cover: file(p.cover) } }); }
      catch (e) { r = { status: 'failed', filled: [], left: [], note: e.message.split('\n')[0] }; }
      a.form = { ...r, at: now() }; out.push({ id: a.id, ...a.form });
    }
    store.save(); res.json(out);
  });
  app.post('/api/batch/submit', async (req, res) => {
    if (req.body.confirm !== true) throw bad('Confirm the submission first.');
    const out = [];
    for (const i of [].concat(req.body.ids || []).slice(0, 10)) {
      const a = appl(i);
      if (a.form?.status === 'submitted') { out.push({ id: a.id, ...a.form }); continue; } // never apply twice
      let r; try { r = await autofill.submit(a.id); } catch (e) { r = { status: 'failed', note: e.message.split('\n')[0] }; }
      a.form = { ...a.form, ...r, at: now() };
      if (r.status === 'submitted') { a.status = 'applied'; a.log.push({ at: now(), text: 'Submitted on the application site' }); }
      out.push({ id: a.id, ...a.form });
    }
    store.save(); res.json(out);
  });

  // ---- job sites and settings
  app.get('/api/sites', (req, res) => {
    const p = buildProfile(store), role = p.roles[0] || 'game developer', q = /\bgame/i.test(role) ? role : `${role} games`;
    res.json({ query: q, directory: directory({ q, location: s().search.location, country: s().search.country }),
      feeds: listSources(s()).map(({ id, kind, name, about, url, signup, ready }) => ({ id, kind, name, about, url, signup, ready, ...db.sources[id] })) });
  });
  app.post('/api/studios', (req, res) => {
    const st = studioFromUrl(req.body.url); if (!st) throw bad('Paste a careers link hosted on greenhouse.io, lever.co, ashbyhq.com or smartrecruiters.com.');
    if (req.body.name?.trim()) st.name = req.body.name.trim();
    if (!s().studios.some(x => x.ats === st.ats && x.slug === st.slug)) s().studios.push(st);
    store.save(); res.json({ ...st, url: careersUrl(st) });
  });
  app.delete('/api/studios/:id', (req, res) => { s().studios = s().studios.filter(x => `${x.ats}:${x.slug}` !== req.params.id); store.save(); res.json({ ok: true }); });
  const mask = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v ? SECRET : '']));
  app.get('/api/settings', (req, res) => res.json({ search: s().search, profile: s().profile, keys: mask(s().keys), smtp: { ...s().smtp, pass: s().smtp.pass ? SECRET : '' } }));
  app.put('/api/settings', (req, res) => {
    for (const g of ['search', 'profile', 'keys', 'smtp']) for (const [k, v] of Object.entries(req.body[g] || {}))
      if (k in s()[g] && Object.hasOwn(s()[g], k) && v !== SECRET) s()[g][k] = Array.isArray(s()[g][k]) ? [].concat(v).map(String).filter(Boolean) : typeof s()[g][k] === 'boolean' ? !!v : typeof s()[g][k] === 'number' ? +v || 0 : String(v).trim();
    if (!/^[a-z]{2}$/.test(s().search.country)) s().search.country = 'gb';
    store.save(); res.json({ ok: true });
  });

  app.use((err, req, res, next) => {
    const status = err.status || (err instanceof multer.MulterError ? 400 : 500);
    if (status === 500) console.error(err);
    res.status(status).json({ error: status === 500 ? 'Something went wrong in the app. The terminal window has the details.' : err.message });
  });
  return { app, runRefresh, dueToday };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const demo = process.argv.includes('--demo'), port = +process.env.PORT || (demo ? 4801 : 4800);
  const dir = process.env.SHORTLIST_DATA || path.join(os.homedir(), demo ? '.gamedev-shortlist-demo' : '.gamedev-shortlist');
  const store = new Store(dir);
  let sources;
  if (demo) { const d = await import('./demo.js'); d.serveForms(port + 1); sources = () => d.sources(port + 1); await d.seed(store); }
  const { app, runRefresh, dueToday } = createApp({ store, port, sources, demo });
  const openPage = () => {
    if (!process.argv.includes('--open')) return;
    const url = `http://localhost:${port}`;
    const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : [process.platform === 'darwin' ? 'open' : 'xdg-open', [url]];
    spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => console.log(`  Open ${url} in your browser.`)).unref();
  };
  app.listen(port, '127.0.0.1', err => {
    if (err?.code === 'EADDRINUSE') { console.log(`\n  Already running: http://localhost:${port}\n`); openPage(); return; }
    if (err) throw err;
    openPage();
    console.log(`\n  Gamedev Shortlist${demo ? ' (demo)' : ''} is running: http://localhost:${port}\n  Your documents are stored in ${dir}\n  Press Ctrl+C to stop.\n`);
    const tick = () => dueToday() && runRefresh().catch(e => console.error('Refresh:', e.message));
    tick(); setInterval(tick, 15 * 60e3); // refreshes once each day while the app is open
  });
}
