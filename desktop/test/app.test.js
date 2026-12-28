process.env.SHORTLIST_HEADLESS = '1';
process.env.SHORTLIST_NO_AI = '1';
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import nodemailer from 'nodemailer';
import { Store } from '../server/store.js';
import { createApp } from '../server/index.js';
import { htmlToText, listSources, refresh } from '../server/sources.js';
import { studioFromUrl } from '../server/studios.js';
import { findTerms, grouped, scoreJob, keywordReport } from '../server/match.js';
import { normalise, toPdf, toDocx, extract } from '../server/docs.js';
import { reorderCv, unsupported, tailor } from '../server/tailor.js';
import { answerFor, closeBrowser } from '../server/autofill.js';
import * as demo from '../server/demo.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sl-'));
const settings = () => new Store(tmp()).db.settings;

test('keywords match whole skills, not fragments', () => {
  assert.deepEqual(findTerms('C++ and C#. JavaScript. Work in a unified team, react quickly to ux.').sort(), ['C#', 'C++', 'JavaScript', 'React'].sort());
  assert.ok(!findTerms('Java Script').includes('JavaScript'));
  assert.ok(!findTerms('opportunity community immunity').includes('Unity'));
  const r = keywordReport('Unreal, C++, Houdini', 'UE5 and C++');
  assert.deepEqual(r.missing.map(x => x.name), ['Houdini']);
});
test('html descriptions become safe text, including double-encoded ones', () => {
  assert.equal(htmlToText('&lt;p&gt;Hi &amp;amp; bye&lt;/p&gt;&lt;ul&gt;&lt;li&gt;C++&lt;/li&gt;&lt;/ul&gt;'), 'Hi & bye\n\n- C++');
  assert.equal(htmlToText('<script>alert(1)</script><b>x</b>'), 'x');
});
test('careers links are recognised', () => {
  assert.equal(studioFromUrl('https://job-boards.greenhouse.io/rushdownstudios/jobs/43').slug, 'rushdownstudios');
  assert.equal(studioFromUrl('https://boards.greenhouse.io/embed/job_board?for=abc').slug, 'abc');
  assert.equal(studioFromUrl('https://evil.example/greenhouse.io'), null);
});
test('PDF and Word files round-trip, with accented names', async () => {
  const t = normalise('Zoë Świątek\nGameplay Programmer\n\nSKILLS\nC++, Unity\n\nEXPERIENCE\n• Built a very long ability system for designers that wraps across more than one single line of the page when printed out in full\n• Second');
  assert.equal(normalise('Al Ro\nArtist\nal@ro.com | 0123').split('\n').length, 3);
  assert.match(t, /^# Zoë Świątek\nGameplay Programmer\n\n## Skills/);
  for (const [n, b] of [['a.pdf', await toPdf(t)], ['a.docx', await toDocx(t)]]) {
    const back = await extract(b, n, 'cv');
    for (const x of ['# Zoë Świątek', '## Skills', '- Built a very long', 'printed out in full', '- Second']) assert.ok(back.includes(x), `${n}: ${x}\n${back}`);
  }
});
test('rule-based tailoring only reorders', () => {
  const cv = normalise(demo.CV), out = reorderCv(cv, new Set(['C++', 'Unreal Engine', 'Blueprints', 'Multiplayer'])).cv;
  const bag = s => s.replace(/,/g, '').split(/\s+/).sort().join(' ');
  assert.equal(bag(out), bag(cv)); assert.notEqual(out, cv);
});
test('claims missing from the user\'s documents are flagged', () => {
  assert.deepEqual(unsupported('Used Houdini for 9 years with C++', 'C++ for 4 years'), ['Houdini', '9']);
});
test('Claude request: shape, and fallback to rules when it fails', async () => {
  const job = { title: 'Gameplay Programmer', company: 'X', location: '', description: 'C++' }; let sent;
  const ok = { beta: { messages: { parse: async r => { sent = r; return { stop_reason: 'end_turn', parsed_output: { cv: '# A\nHoudini', cover_letter: 'c', email_subject: 's', email_body: 'b', changes: [], gaps: [] } }; } } } };
  const r = await tailor({ settings: settings(), job, cv: '# A\nC++', cover: '', extra: '', call: ok });
  assert.equal(r.engine, 'claude'); assert.deepEqual(r.warnings, ['Houdini']); assert.equal(sent.output_config.format.type, 'json_schema');
  const f = await tailor({ settings: settings(), job, cv: '# A\nC++', cover: '', extra: '', call: { beta: { messages: { parse: async () => { throw new Error('nope'); } } } } });
  assert.equal(f.engine, 'rules'); assert.match(f.notice, /nope/);
});
test('autofill never answers sensitive or unknown questions', () => {
  const p = { ...settings().profile, firstName: 'A', lastName: 'B', email: 'a@b.co', workCountries: 'UK' };
  assert.deepEqual(answerFor('Email *', 'email', p), { value: 'a@b.co' });
  assert.deepEqual(answerFor('Are you authorised to work in the United Kingdom?', 'radio', p), { yes: true });
  for (const q of ['Are you authorized to work in the US?', 'Will you need visa sponsorship?', 'Gender', 'I agree to the privacy policy', 'Company name']) assert.equal(answerFor(q, 'text', p), null, q);
});
test('feeds: normalised, de-duplicated, closed postings hidden, one failure isolated', async () => {
  const store = new Store(tmp()); store.db.settings.studios = [{ ats: 'greenhouse', slug: 'ok', name: 'OK' }, { ats: 'lever', slug: 'dead', name: 'Dead' }];
  const real = globalThis.fetch; let gh = [{ id: 1, title: 'Dev', absolute_url: 'https://x.co/1', location: { name: 'Leeds' }, content: '&lt;p&gt;Unity&lt;/p&gt;', updated_at: '2026-01-01' }, { id: 2, title: 'Dev', absolute_url: 'https://x.co/2', location: { name: 'Leeds' } }, { id: 3, title: 'Bad', absolute_url: 'javascript:alert(1)' }];
  globalThis.fetch = async u => String(u).includes('greenhouse') ? Response.json({ jobs: gh }) : new Response('', { status: 404 });
  try {
    const src = () => listSources(store.db.settings).filter(x => x.kind === 'studio');
    assert.equal((await refresh(store, src())).added, 1);
    assert.equal(store.db.sources['lever:dead'].ok, false);
    gh = []; await refresh(store, src());
    assert.ok(Object.values(store.db.jobs).every(j => j.gone));
  } finally { globalThis.fetch = real; }
});

test('distant, stale and foreign-language postings rank below a local one', () => {
  const p = { hasCv: true, terms: new Set(['C++', 'Unity']), roles: ['Gameplay Programmer'], home: '', search: { country: 'gb', remoteOk: true } };
  const s = (location, description, days) => scoreJob({ title: 'Gameplay Programmer', location, description, remote: false, posted: new Date(Date.now() - days * 864e5).toISOString() }, p).total;
  const local = s('London, England', 'C++ and Unity', 5);
  assert.ok(local > s('Shanghai, China', 'C++ and Unity', 5) + 14); assert.ok(local > s('London, England', 'C++ and Unity', 300)); assert.ok(local > s('London, England', 'C++ Unity ' + '游戏玩法功能的开发'.repeat(9), 5));
});
test('the same role in several cities is listed once', () => {
  const j = (id, title, location) => ({ job: { id, title, company: 'E', location }, score: { total: 50 } });
  const g = grouped([j(1, 'Dev', 'A'), j(2, 'Dev', 'B'), j(3, 'Artist', 'A')]);
  assert.deepEqual(g.map(x => [x.job.id, x.also.length]), [[1, 1], [3, 0]]);
});
test('whole flow over HTTP', async t => {
  const store = new Store(tmp()); const forms = demo.serveForms(4911), sent = [];
  const transport = { sendMail: async m => { sent.push(m); return {}; } };
  const { app } = createApp({ store, port: 4910, sources: () => demo.sources(4911), transport });
  const srv = app.listen(4910, '127.0.0.1'); await new Promise(r => srv.once('listening', r));
  const O = 'http://localhost:4910';
  const api = async (m, u, b) => { const r = await fetch('http://127.0.0.1:4910' + u, { method: m, headers: { origin: O, ...(b && !(b instanceof FormData) ? { 'content-type': 'application/json' } : {}) }, body: b instanceof FormData ? b : b && JSON.stringify(b) }); return { status: r.status, body: r.headers.get('content-type')?.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()) }; };
  try {
    assert.equal((await fetch('http://127.0.0.1:4910/api/refresh', { method: 'POST', headers: { origin: 'https://evil.example' } })).status, 403);
    store.db.settings.search.autoPrepare = 2;
    const fd = new FormData(); fd.append('kind', 'cv'); fd.append('files', new Blob([await toPdf(normalise(demo.CV))]), 'my cv.pdf');
    assert.equal((await api('POST', '/api/docs', fd)).status, 200);
    assert.equal(store.db.settings.profile.firstName, 'Alex'); assert.equal(store.db.settings.profile.email, 'alex.rowan@example.com');
    await api('POST', '/api/refresh');
    const { jobs } = (await api('GET', '/api/jobs')).body;
    assert.equal(jobs[0].title, 'Gameplay Programmer'); assert.ok(jobs[0].score.total > jobs.at(-1).score.total + 25);
    for (let i = 0; i < 50 && store.db.applications.length < 2; i++) await new Promise(r => setTimeout(r, 100));
    assert.equal(store.db.applications.length, 2, 'drafts prepared for top picks');
    await api('POST', '/api/applications', { jobIds: jobs.map(j => j.id) });
    const apps = (await api('GET', '/api/applications')).body; assert.equal(apps.length, 9);
    const a = apps.find(x => x.job.company === 'Paper Comet'); assert.equal(a.email.to, 'jobs@papercomet.example');
    const d = (await api('GET', `/api/docs/${a.cv.id}/diff?a=${a.cv.versions.at(-1).id}&b=${a.cv.versions[0].id}`)).body; assert.ok(d.some(x => x.t === 'add'));
    assert.equal((await api('GET', `/api/docs/${a.cv.id}/download?format=pdf`)).body.subarray(0, 4).toString(), '%PDF');
    assert.match((await api('GET', `/api/applications/${a.id}/eml`)).body.toString(), /X-Unsent: 1[\s\S]*Alex-Rowan-CV\.pdf/);
    assert.equal((await api('POST', `/api/applications/${a.id}/send`, { confirmTo: 'other@x.co' })).status, 409); assert.equal(sent.length, 0);
    assert.equal((await api('POST', `/api/applications/${a.id}/send`, { confirmTo: a.email.to })).status, 200);
    assert.equal(sent[0].attachments.length, 2);
    assert.equal((await api('POST', `/api/applications/${a.id}/send`, { confirmTo: a.email.to })).status, 409, 'no accidental second send');
    await api('PUT', '/api/settings', { keys: { anthropic: 'sk-secret' }, profile: { workCountries: 'UK' } });
    assert.ok(!JSON.stringify((await api('GET', '/api/settings')).body).includes('sk-secret')); store.db.settings.keys.anthropic = '';

    const easy = apps.find(x => x.job.title === 'Gameplay Programmer'), hard = apps.find(x => x.job.title === 'Senior Unity Developer');
    const filled = (await api('POST', '/api/batch/fill', { ids: [easy.id, hard.id] })).body;
    assert.equal(filled[0].status, 'ready', JSON.stringify(filled[0])); assert.equal(filled[1].status, 'needs-you'); assert.match(filled[1].left[0], /Why do you want/);
    assert.equal(demo.submissions.length, 0, 'filling never submits');
    assert.equal((await api('POST', '/api/batch/submit', { ids: [easy.id] })).status, 400);
    const done = (await api('POST', '/api/batch/submit', { ids: [easy.id, hard.id], confirm: true })).body;
    assert.deepEqual(done.map(x => x.status), ['submitted', 'needs-you']);
    assert.equal(demo.submissions.length, 1);
    assert.match(demo.submissions[0].body, /Alex-Rowan-CV\.pdf[\s\S]*Alex-Rowan-Cover-Letter\.pdf/); assert.match(demo.submissions[0].body, /name="rtw"\r\n\r\ny/);
    await api('POST', '/api/batch/submit', { ids: [easy.id], confirm: true }); assert.equal(demo.submissions.length, 1);
  } finally { await closeBrowser(); srv.close(); srv.closeAllConnections(); forms.close(); forms.closeAllConnections(); }
});
