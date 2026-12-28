const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
class Html extends String {}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`);
const val = v => v instanceof Html ? v : Array.isArray(v) ? v.map(val).join('') : v === false || v == null ? '' : esc(v);
const h = (s, ...v) => new Html(s.reduce((a, x, i) => a + val(v[i - 1]) + x)); // escapes every value by default
const main = $('#main'), dialog = $('#dialog');

async function api(method, url, body) {
  const form = body instanceof FormData;
  let r;
  try { r = await fetch('/api' + url, { method, headers: body && !form ? { 'content-type': 'application/json' } : {}, body: form ? body : body && JSON.stringify(body) }); }
  catch { throw new Error('The app is not running. Start it again in the terminal.'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'That did not work.');
  return d;
}
let timer; const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(timer); timer = setTimeout(() => t.classList.remove('show'), 5000); };
const ago = d => { if (!d) return 'Date not given'; const n = Math.floor((Date.now() - new Date(d)) / 864e5); return n < 1 ? 'Today' : n === 1 ? 'Yesterday' : n < 60 ? `${n} days ago` : `${Math.round(n / 30)} months ago`; };
const when = d => new Date(d).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

let state = {}, jobs = { jobs: [] }, picked = new Set(), query = '', savedOnly = false, apps = [], tab = 'overview', batch = new Set(), docs = [], openDoc = null, dirty = false;
const PAGES = [['jobs', 'Top picks'], ['applications', 'Applications'], ['documents', 'Documents'], ['sites', 'Job sites'], ['settings', 'Settings']];
const route = () => { const [p, i] = location.hash.slice(2).split('/'); return { page: PAGES.some(x => x[0] === p) ? p : 'jobs', id: i }; };

async function loadState() {
  const before = state.lastRefresh, d0 = state.drafts;
  state = await api('GET', '/state');
  const { page } = route();
  $('#nav').innerHTML = PAGES.map(([p, n]) => h`<a href="#/${p}" ${page === p ? h`aria-current="page"` : ''}>${n}${p === 'applications' && state.drafts ? h`<span class="count" title="Drafts to review">${state.drafts}</span>` : ''}</a>`).join('');
  $('#sync').textContent = state.refreshing ? 'Checking job sites…' : state.preparing ? 'Drafting applications…' : state.lastRefresh ? `Updated ${when(state.lastRefresh)}` : '';
  $('#refresh').disabled = state.refreshing;
  return (before !== undefined && before !== state.lastRefresh) || (d0 !== undefined && state.drafts > d0);
}

// ---------- top picks
const axis = s => h`<div class="axis" aria-hidden="true"><i class="ax" style="width:${s.skills}%"></i><i class="ay" style="width:${s.role}%"></i><i class="az" style="width:${s.fit}%"></i></div>`;
const jobItem = (j, sel) => h`<li class="item ${j.id === sel ? 'on' : ''}">
  <input type="checkbox" data-pick="${j.id}" aria-label="Select ${j.title}" ${picked.has(j.id) ? 'checked' : ''}>
  <div class="body"><a class="title" href="#/jobs/${j.id}" ${j.id === sel ? h`aria-current="true"` : ''}>${j.title}</a><div>${j.company}</div>
  <div class="small soft">${[j.location || 'Location not given', j.remote && !/remote/i.test(j.location) ? 'Remote' : '', j.also ? `and ${j.also} more ${j.also === 1 ? 'place' : 'places'}` : '', j.source !== j.company && j.source].filter(Boolean).join(' · ')}</div>
  <div class="small soft">${j.isNew ? h`<span class="new">New</span> · ` : ''}${ago(j.posted)}${j.saved ? ' · Saved' : ''}${j.status ? ` · ${STATUS[j.status]}` : ''}</div></div>
  <div class="score num"><b>${j.score.total}</b>${axis(j.score)}</div></li>`;
const STATUS = { draft: 'Draft ready', applied: 'Applied', interview: 'Interview', offer: 'Offer', closed: 'Closed' };

function jobList(sel) {
  const filtered = query || savedOnly, l = jobs.jobs, top = filtered ? [] : l.filter(j => !j.applicationId || j.status === 'draft').slice(0, 10), rest = l.filter(j => !top.includes(j));
  if (!l.length) return h`<div class="empty stack">${filtered ? h`<p>No jobs match. Clear the search to see everything.</p>` : state.refreshing || !state.lastRefresh ? h`<p>Checking the job sites. This usually takes under a minute.</p>` : h`<h2>No jobs found yet</h2><p>None of the job feeds returned a posting. See which ones responded on the Job sites page.</p><a class="btn" href="#/sites">Open Job sites</a>`}</div>`;
  return h`<ul class="list">${top.length ? h`<li><h2>Today's top picks</h2></li>` : ''}${top.map(j => jobItem(j, sel))}${rest.length ? h`<li><h2>${filtered ? `${jobs.total} found` : 'More jobs, best match first'}</h2></li>` : ''}${rest.map(j => jobItem(j, sel))}</ul>`;
}
const pickBar = () => picked.size ? h`<div class="row between"><b>${picked.size} selected</b><span class="row"><button class="quiet" data-act="unpick">Clear</button><button class="primary" data-act="prepare-picked">Prepare applications</button></span></div>` : h`<div class="row" style="flex-wrap:nowrap"><input type="search" id="q" value="${query}" placeholder="Search title, company or place" aria-label="Search jobs"><button data-act="saved" aria-pressed="${savedOnly}">${savedOnly ? 'Show all' : 'Saved'}</button></div>`;

async function viewJobs(sel) {
  jobs = await api('GET', `/jobs?q=${encodeURIComponent(query)}${savedOnly ? '&saved=1' : ''}`);
  const wide = innerWidth > 860, show = sel || (wide && jobs.jobs[0]?.id);
  main.innerHTML = h`<div class="split ${sel ? 'open' : ''}"><div class="pane side"><div class="bar" id="bar">${pickBar()}</div><div id="list">${jobList(show)}</div></div><div class="pane detail" id="detail"></div></div>`;
  if (!state.hasCv) { $('#detail').innerHTML = h`<div class="inspect stack"><h1>Upload your CV to rank these jobs</h1><p>Your CV sets the order of this list, and is the starting point for each tailored application. It stays on this computer.</p><a class="btn primary" href="#/documents">Upload documents</a></div>`; if (!sel) return; }
  if (show) await viewJob(show);
}
async function viewJob(i) {
  const j = await api('GET', '/jobs/' + i), s = j.score, k = j.keywords;
  $('#detail').innerHTML = h`<article class="inspect"><a class="btn back" href="#/jobs">Back to list</a>
    <h1>${j.title}</h1><p>${j.company}</p><p class="soft">${[j.location, j.remote && !/remote/i.test(j.location) && 'Remote', j.salary, ago(j.posted), `via ${j.source}`].filter(Boolean).join(' · ')}</p>${j.places.length ? h`<p class="soft">Also posted in ${j.places.map((x, i) => h`${i ? '; ' : ''}<a href="#/jobs/${x.id}">${x.location}</a>`)}</p>` : ''}
    <div class="row" style="margin-top:14px">${j.applicationId ? h`<a class="btn primary" href="#/applications/${j.applicationId}">Open application</a>` : h`<button class="primary" data-act="prepare" data-id="${j.id}">Prepare application</button>`}
      <a class="btn" href="${j.applyUrl}" target="_blank" rel="noopener noreferrer">Open application page</a><button data-act="save" data-id="${j.id}" data-on="${j.saved ? '' : 1}">${j.saved ? 'Remove from saved' : 'Save'}</button><button class="quiet" data-act="dismiss" data-id="${j.id}">Not interested</button></div>
    ${state.hasCv ? h`<section><h2>Match: ${s.total} out of 100</h2><div class="props num" style="margin-top:10px">
      ${[['Skills', s.skills, 55, 'ax', `${k.matched.length} of ${k.matched.length + k.missing.length} keywords are in your CV`], ['Role', s.role, 30, 'ay', state.roles.length ? `Compared with ${state.roles.join(', ')}` : 'Add target roles in Settings'], ['Fit', s.fit, 15, 'az', 'Location and how recent it is']].map(([n, v, m, c, w]) => h`<b>${n}</b><div class="axis"><i class="${c}" style="width:${100 * v / m}%"></i></div><span>${v}/${m}</span><span class="soft small why">${w}</span>`)}</div>${s.penalty ? h`<p class="small" style="margin-top:8px">Lowered by ${s.penalty}: ${s.notes.join(', ')}.</p>` : ''}</section>` : ''}
    <section><h2>Keywords</h2>${k.matched.length + k.missing.length ? h`${k.matched.length ? h`<p style="margin-top:8px">In your CV</p><ul class="chips">${k.matched.map(x => h`<li>${x.name}</li>`)}</ul>` : ''}${k.missing.length ? h`<p style="margin-top:12px">In the posting, not in your CV</p><ul class="chips miss">${k.missing.map(x => h`<li>${x.name}</li>`)}</ul>` : ''}` : h`<p class="soft">No specific skills were recognised in this posting.</p>`}</section>
    <section><h2>Job description</h2>${j.partial ? h`<p class="soft" style="margin:6px 0">This site only shares an extract. Open the application page for the full text.</p>` : ''}<div class="desc" style="margin-top:8px">${j.description || 'No description was supplied.'}</div></section></article>`;
}

// ---------- applications
const FORM = { ready: 'Filled, ready to submit', 'needs-you': 'Needs you', manual: 'Opened for you', submitted: 'Submitted', check: 'Check the browser', failed: 'Failed', 'not-filled': 'Not filled' };
async function viewApps(i) {
  apps = await api('GET', '/applications');
  if (!apps.length) { main.innerHTML = h`<div class="page"><h1>Applications</h1><p>Nothing here yet. Choose a job from Top picks and select Prepare application. You will get a tailored CV, a cover letter and an email draft to review.</p><p style="margin-top:14px"><a class="btn primary" href="#/jobs">See top picks</a></p></div>`; return; }
  const a = apps.find(x => x.id === i) || (innerWidth > 860 ? apps[0] : null);
  main.innerHTML = h`<div class="split ${i ? 'open' : ''}"><div class="pane side"><div class="bar" id="bbar">${batchBar()}</div><ul class="list">${apps.map(x => h`<li class="item ${x === a ? 'on' : ''}"><input type="checkbox" data-batch="${x.id}" aria-label="Select ${x.job.title}" ${batch.has(x.id) ? 'checked' : ''}><div class="body"><a class="title" href="#/applications/${x.id}">${x.job.title}</a><div>${x.job.company}</div><div class="small soft">${x.status === 'draft' ? 'Draft to review' : STATUS[x.status]}${x.auto && x.status === 'draft' ? ', from today\'s picks' : ''} · ${when(x.at)}</div>${x.form ? h`<div class="small ${x.form.status === 'submitted' || x.form.status === 'ready' ? 'good' : x.form.status === 'failed' ? 'bad' : ''}">Form: ${FORM[x.form.status]}</div>` : ''}</div></li>`)}</ul></div><div class="pane detail" id="detail"></div></div>`;
  if (a) showApp(a);
}
const batchBar = () => {
  const ready = apps.filter(a => batch.has(a.id) && a.form?.status === 'ready').length;
  return h`<div class="stack"><p class="small soft"><b>Batch apply (experimental).</b> Select applications to fill their forms in a browser window. Nothing is submitted until you confirm.</p><div class="row"><button data-act="fill" ${batch.size ? '' : 'disabled'}>Fill ${batch.size || ''} ${batch.size === 1 ? 'form' : 'forms'}</button><button class="primary" data-act="submit-batch" ${ready ? '' : 'disabled'}>Submit ${ready || ''} ready</button></div></div>`;
};
function showApp(a) {
  const k = a.keywords, T = [['overview', 'Review'], ['cv', 'CV'], ['cover', 'Cover letter'], ['email', 'Email'], ['reply', 'Replies']];
  $('#detail').innerHTML = h`<article class="inspect" data-app="${a.id}"><a class="btn back" href="#/applications">Back to list</a><div class="row between"><div><h1>${a.job.title}</h1><p>${a.job.company}${a.job.location ? `, ${a.job.location}` : ''}</p></div>
    <label class="row small">Status <select id="status" style="width:auto">${Object.entries(STATUS).map(([v, n]) => h`<option value="${v}" ${v === a.status ? 'selected' : ''}>${v === 'draft' ? 'Draft' : n}</option>`)}</select></label></div>
    <div class="tabs" role="tablist" style="margin-top:14px">${T.map(([v, n]) => h`<button role="tab" data-tab="${v}" aria-selected="${tab === v}">${n}</button>`)}</div><div id="tab"></div></article>`;
  const box = $('#tab');
  if (tab === 'cv' || tab === 'cover') return docEditor(box, a[tab], () => viewApps(a.id));
  if (tab === 'email') {
    box.innerHTML = h`<form id="mail" class="stack"><label class="field">To<input name="to" type="email" value="${a.email.to}" placeholder="jobs@studio.com"><small>${a.job.contact ? 'Found in the job posting. Check it is the right address.' : 'This posting gives no email address. Most studios want the form on their site instead.'}</small></label>
      <label class="field">Subject<input name="subject" value="${a.email.subject}"></label><label class="field">Message<textarea name="body" rows="12">${a.email.body}</textarea></label>
      <div><b>Attachments</b><p class="soft">CV and cover letter as PDF</p>${docs.filter(d => d.kind === 'other').map(d => h`<label class="check"><input type="checkbox" name="extra" value="${d.id}" ${a.extras.includes(d.id) ? 'checked' : ''}> ${d.fileName || d.name}</label>`)}</div>
      ${a.sentAt ? h`<p class="good">Sent ${when(a.sentAt)}</p>` : ''}<div class="row"><button type="button" class="primary" data-act="review-mail" ${a.sentAt ? 'disabled' : ''}>Review and send</button><button type="button" data-act="eml">Download as email draft</button></div>
      ${state.mail ? '' : h`<p class="small soft">To send from here, <a href="#/settings">add your email account</a>. The downloaded draft opens in Outlook, Apple Mail or Thunderbird with the PDFs attached.</p>`}</form>`;
    return;
  }
  if (tab === 'reply') { box.innerHTML = h`<form id="reply" class="stack"><label class="field">Message you received<textarea name="message" rows="8" placeholder="Paste the studio's email here"></textarea></label><button class="primary">Draft a reply</button></form><div id="replyout" style="margin-top:20px"></div>`; return; }
  box.innerHTML = h`<div class="stack">${a.notice ? h`<p class="notice">${a.notice}</p>` : ''}
    ${a.warnings.length ? h`<div class="notice"><b>Check these before you send</b><p>They are in the draft but not in your own documents: ${a.warnings.join(', ')}.</p></div>` : ''}
    <div class="row"><a class="btn primary" href="${a.job.applyUrl}" target="_blank" rel="noopener noreferrer">Open application page</a><button data-act="dl" data-doc="${a.cv.id}" data-f="pdf">Download CV</button><button data-act="dl" data-doc="${a.cover.id}" data-f="pdf">Download cover letter</button></div>
    ${a.form ? h`<div><h2>Application form</h2><p>${FORM[a.form.status]}. ${a.form.note}</p>${a.form.filled?.length ? h`<p class="soft">Filled: ${a.form.filled.join(', ')}</p>` : ''}${a.form.left?.length ? h`<p>Left for you:</p><ul>${a.form.left.map(x => h`<li>${x}</li>`)}</ul>` : ''}</div>` : ''}
    <div><h2>What changed in your CV</h2><ul>${a.changes.map(c => h`<li>${c}</li>`)}</ul><button data-act="tab" data-tab="cv">See the revisions</button></div>
    <div><h2>Keywords</h2>${k.after.coverage == null ? h`<p class="soft">No specific skills were recognised in this posting.</p>` : h`<p class="num">Your tailored CV covers ${k.after.coverage}% of the posting's keywords by weight${k.before !== k.after.coverage ? `, up from ${k.before}% in your original` : ''}.</p><ul class="chips">${k.after.matched.map(x => h`<li>${x.name}</li>`)}</ul>`}
    ${a.gaps.length ? h`<p style="margin-top:12px">Asked for, but not in your documents. Add one only if you have done it.</p><ul class="chips miss">${a.gaps.map(x => h`<li>${x}</li>`)}</ul>` : ''}</div>
    <div><h2>History</h2>${a.log.map(l => h`<p class="small"><span class="soft">${when(l.at)}</span> ${l.text}</p>`)}</div>
    <p class="small soft">Drafted ${a.engine === 'claude' ? 'with Claude' : 'with the built-in rules, which only reorder what you wrote'}.</p><button class="quiet" data-act="del-app" data-id="${a.id}">Delete this application</button></div>`;
}

// ---------- documents and revisions
function docEditor(box, d, reload, mode = 'edit') {
  openDoc = { d, reload, box }; dirty = false;
  const v = d.versions, m = [['edit', 'Edit'], ['preview', 'PDF preview'], ['diff', `Revisions (${v.length})`]];
  box.innerHTML = h`<div class="row between" style="margin-bottom:12px"><div class="row" role="group" aria-label="View">${m.map(([x, n]) => h`<button data-act="mode" data-mode="${x}" ${x === mode ? h`class="primary" aria-pressed="true"` : ''}>${n}</button>`)}</div><div class="row"><button data-act="dl" data-doc="${d.id}" data-f="pdf">PDF</button><button data-act="dl" data-doc="${d.id}" data-f="docx">Word</button>${d.hasFile ? h`<button data-act="dl" data-doc="${d.id}" data-f="original">Original</button>` : ''}</div></div><div id="docbody"></div>`;
  const b = $('#docbody', box);
  if (mode === 'edit') b.innerHTML = h`<div class="stack"><textarea class="editor" id="doctext" aria-label="${d.name}" spellcheck="true">${d.text}</textarea><div class="row between"><p class="small soft"># is your name, ## a section, ### a job line, and - a bullet.</p><button class="primary" data-act="savedoc">Save revision</button></div></div>`;
  if (mode === 'preview') b.innerHTML = h`<iframe class="sheet" title="PDF preview" src="/api/docs/${d.id}/preview?t=${v[0].id}"></iframe>`;
  if (mode === 'diff') {
    const opt = s => v.map(x => h`<option value="${x.id}" ${x.id === s ? 'selected' : ''}>${x.n}. ${x.note}, ${when(x.at)}</option>`);
    b.innerHTML = h`<div class="stack"><div class="row"><label class="field grow">Compare<select id="va">${opt((v[1] || v[0]).id)}</select></label><label class="field grow">With<select id="vb">${opt(v[0].id)}</select></label></div><div class="diff" id="diff"></div><button data-act="restore">Restore the first one selected</button></div>`;
    showDiff();
  }
}
async function showDiff() {
  const p = await api('GET', `/docs/${openDoc.d.id}/diff?a=${$('#va').value}&b=${$('#vb').value}`);
  $('#diff').innerHTML = p.some(x => x.t !== 'same') ? h`${p.map(x => x.t === 'add' ? h`<ins>${x.s}</ins>` : x.t === 'del' ? h`<del>${x.s}</del>` : h`${x.s}`)}` : 'These two revisions are the same.';
}
const KIND = { cv: 'CVs', cover: 'Cover letters', other: 'Supporting documents' };
async function viewDocs(i) {
  docs = await api('GET', '/docs'); const d = docs.find(x => x.id === i);
  if (d) { main.innerHTML = h`<div class="page"><a href="#/documents">All documents</a><h1 style="margin:8px 0 16px">${d.name}</h1><div id="ed"></div></div>`; return docEditor($('#ed'), d, () => viewDocs(i)); }
  const row = x => h`<div><div class="grow"><a href="#/documents/${x.id}"><b>${x.name}</b></a><div class="small soft">${x.versions.length} ${x.versions.length === 1 ? 'revision' : 'revisions'}, last changed ${when(x.versions[0].at)}</div></div>
    ${x.jobId || x.kind === 'other' ? '' : x.primary ? h`<span class="small">${x.kind === 'cv' ? 'Used for matching and tailoring' : 'Used for tailoring'}</span>` : h`<button data-act="primary" data-id="${x.id}">Use this one</button>`}
    <button data-act="dl" data-doc="${x.id}" data-f="pdf">PDF</button>${x.jobId ? '' : h`<button class="quiet" data-act="del-doc" data-id="${x.id}">Delete</button>`}</div>`;
  const tailored = docs.filter(x => x.jobId).reverse();
  main.innerHTML = h`<div class="page"><h1>Documents</h1><p class="soft">PDF, Word or text files. They are stored on this computer${state.ai ? ', and sent to Claude only when an application or reply is drafted' : ''}.</p>
    <div class="drop" id="drop">${[['cv', 'CV', 'Sets your job ranking'], ['cover', 'Cover letter', 'Used as a starting point'], ['other', 'Supporting documents', 'Portfolio, credits, references, data']].map(([k, n, s]) => h`<label class="field">${n}<small>${s}</small><input type="file" data-upload="${k}" accept=".pdf,.docx,.txt,.md,.csv,.json" ${k === 'other' ? 'multiple' : ''}></label>`)}</div>
    ${Object.entries(KIND).map(([k, n]) => { const l = docs.filter(x => x.kind === k && !x.jobId); return l.length ? h`<section><h2>${n}</h2><div class="table">${l.map(row)}</div></section>` : ''; })}
    ${state.skills.length ? h`<section><h2>Skills found in your documents</h2><ul class="chips">${state.skills.map(x => h`<li>${x}</li>`)}</ul></section>` : ''}
    ${tailored.length ? h`<section><h2>Tailored for applications</h2><div class="table">${tailored.map(row)}</div></section>` : ''}</div>`;
}

// ---------- job sites
async function viewSites() {
  const s = await api('GET', '/sites');
  const feed = f => h`<div><div class="grow">${f.url ? h`<a href="${f.url}" target="_blank" rel="noopener noreferrer"><b>${f.name}</b></a>` : h`<b>${f.name}</b>`}${f.about ? h`<div class="small soft">${f.about}</div>` : ''}</div>
    <span class="small num ${f.ready && f.ok === false ? 'bad' : ''}">${!f.ready ? 'Needs a key' : f.ok == null ? 'Not checked yet' : f.ok ? `${f.count} ${f.count === 1 ? 'job' : 'jobs'}` : f.error}</span>${!f.ready ? h`<a class="btn" href="${f.signup}" target="_blank" rel="noopener noreferrer">Get a key</a>` : ''}${f.kind === 'studio' ? h`<button class="quiet" data-act="del-studio" data-id="${f.id}">Remove</button>` : ''}</div>`;
  main.innerHTML = h`<div class="page"><h1>Job sites</h1><p class="soft">Some sites publish their jobs for apps to read, so those are searched for you every day. The others open in your browser.</p>
    <section><div class="row between"><h2>Found a job somewhere else?</h2><button class="primary" data-act="add-job">Add a posting</button></div><p class="soft">Paste it in from LinkedIn, Hitmarker or anywhere else, and it is ranked and tailored like the rest.</p></section>
    ${s.directory.map(g => h`<section><h2>${g.group}</h2><div class="table">${g.items.map(x => h`<div><div class="grow"><b>${x.name}</b><div class="small soft">${x.note}${x.prefilled ? h`. Searches for “${s.query}”` : ''}</div></div><a class="btn" href="${x.url}" target="_blank" rel="noopener noreferrer" aria-label="Open ${x.name}">Open site</a></div>`)}</div></section>`)}
    <section><h2>Searched every day: job boards</h2><div class="table">${s.feeds.filter(f => f.kind === 'board').map(feed)}</div></section>
    <section><h2>Searched every day: studios</h2><form id="studio" class="row" style="margin-top:10px"><input class="grow" style="width:auto" name="url" placeholder="https://job-boards.greenhouse.io/studio-name" aria-label="Studio careers link"><button>Add studio</button></form><p class="small soft">Works with careers pages on Greenhouse, Lever, Ashby and SmartRecruiters.</p><div class="table">${s.feeds.filter(f => f.kind === 'studio').map(feed)}</div></section></div>`;
}

// ---------- settings
async function viewSettings() {
  const s = await api('GET', '/settings'), f = (g, k, label, o = {}) => h`<label class="field ${o.wide ? 'wide' : ''}">${label}<input name="${g}.${k}" type="${o.type || 'text'}" value="${s[g][k]}" autocomplete="off" placeholder="${o.ph}">${o.hint ? h`<small>${o.hint}</small>` : ''}</label>`;
  const C = { gb: 'United Kingdom', us: 'United States', ca: 'Canada', au: 'Australia', de: 'Germany', fr: 'France', nl: 'Netherlands', pl: 'Poland', es: 'Spain', it: 'Italy', in: 'India' };
  main.innerHTML = h`<div class="page"><form id="settings"><h1>Settings</h1>
    <section><h2 style="margin-top:20px">Job search</h2><div class="form"><label class="field wide">Target roles<input name="search.roles" value="${s.search.roles.join(', ')}" placeholder="${state.roles.join(', ') || 'Gameplay Programmer, Tools Programmer'}"><small>Separate with commas. Left empty, the job titles in your CV are used.</small></label>
      ${f('search', 'location', 'Preferred location', { ph: 'Manchester, UK' })}<label class="field">Country<select name="search.country">${Object.entries(C).map(([v, n]) => h`<option value="${v}" ${s.search.country === v ? 'selected' : ''}>${n}</option>`)}</select></label>
      <label class="check"><input type="checkbox" name="search.remoteOk" ${s.search.remoteOk ? 'checked' : ''}> Remote jobs count as a match</label><label class="check"><input type="checkbox" name="search.remoteOnly" ${s.search.remoteOnly ? 'checked' : ''}> Only show remote jobs</label>
      ${f('search', 'autoPrepare', 'Applications to draft each day', { type: 'number', wide: true, hint: 'Your best matches are drafted after the daily refresh, for you to review. 0 turns this off, 10 is the most.' })}</div></section>
    <section><h2 style="margin-top:28px">Your details</h2><p class="soft">Used in letters and to fill in application forms.</p><div class="form">${f('profile', 'firstName', 'First name')}${f('profile', 'lastName', 'Last name')}${f('profile', 'email', 'Email', { type: 'email' })}${f('profile', 'phone', 'Phone')}${f('profile', 'location', 'Where you live')}${f('profile', 'portfolio', 'Portfolio link')}${f('profile', 'linkedin', 'LinkedIn link')}${f('profile', 'github', 'GitHub link')}${f('profile', 'notice', 'Notice period')}${f('profile', 'salary', 'Salary expectation')}${f('profile', 'workCountries', 'Countries you can already work in', { wide: true, ph: 'UK, Ireland', hint: 'Autofill answers yes only when a form names one of these. Visa, diversity and consent questions are always left to you.' })}</div></section>
    <section><h2 style="margin-top:28px">Claude</h2><p class="soft">${state.ai ? 'Claude is set up and writes your tailored drafts.' : 'Optional. With a key, Claude rewrites your CV and cover letter for each posting. Without one, the app only reorders what you wrote.'} Drafting is billed to your Claude Console account.</p><div class="form">${f('keys', 'anthropic', 'Claude API key', { type: 'password', wide: true, hint: 'Create one at platform.claude.com. Your documents and the job posting are sent to Claude when drafting.' })}</div></section>
    <section><h2 style="margin-top:28px">Sending email</h2><p class="soft">Lets the app send applications from your own address after you confirm each one.</p><div class="form">${f('smtp', 'host', 'Mail server', { ph: 'smtp.gmail.com' })}${f('smtp', 'port', 'Port', { type: 'number', hint: '465 or 587' })}${f('smtp', 'user', 'Email address')}${f('smtp', 'pass', 'App password', { type: 'password', hint: 'Gmail and iCloud need an app password from your account\'s security page, not your normal one.' })}</div></section>
    <section><h2 style="margin-top:28px">Job site keys</h2><p class="soft">Free keys that add more sites to the daily search. Sign-up links are on the <a href="#/sites">Job sites</a> page.</p><div class="form">${f('keys', 'adzunaId', 'Adzuna app ID', { type: 'password' })}${f('keys', 'adzunaKey', 'Adzuna app key', { type: 'password' })}${f('keys', 'reed', 'Reed key', { type: 'password' })}${f('keys', 'rapidapi', 'RapidAPI key for JSearch', { type: 'password' })}</div></section>
    <p style="margin-top:20px"><button class="primary">Save settings</button></p></form></div>`;
}

// ---------- plumbing
const ask = (title, body, ok) => new Promise(res => {
  dialog.innerHTML = h`<form method="dialog" class="stack"><h2>${title}</h2>${body}<div class="row" style="justify-content:flex-end"><button value="">Cancel</button><button class="primary" value="ok">${ok}</button></div></form>`;
  dialog.returnValue = ''; dialog.showModal(); dialog.onclose = () => res(dialog.returnValue === 'ok' ? new FormData($('form', dialog)) : null);
});
async function render() {
  const { page, id } = route(); await loadState();
  if (page === 'applications') docs = await api('GET', '/docs');
  await ({ jobs: viewJobs, applications: viewApps, documents: viewDocs, sites: viewSites, settings: viewSettings })[page](id);
}
const run = async (f, el) => { const old = el?.textContent; try { if (el) el.disabled = true; await f(); } catch (e) { toast(e.message); } finally { if (el?.isConnected) { el.disabled = false; if (el.dataset.busy) { el.textContent = old; delete el.dataset.busy; } } } };
const busy = (el, t) => { el.dataset.busy = 1; el.textContent = t; };

/** Ask where to save when the browser supports it; otherwise use the Downloads folder. */
async function saveFile(url) {
  const r = await fetch(url); if (!r.ok) throw new Error((await r.json()).error);
  const name = r.headers.get('content-disposition').match(/filename="?([^";]+)/)[1], blob = await r.blob();
  if (window.showSaveFilePicker) {
    try { const w = await (await showSaveFilePicker({ suggestedName: name })).createWritable(); await w.write(blob); await w.close(); return toast(`Saved ${name}`); }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); toast(`Downloaded ${name}`);
}
const curApp = () => apps.find(a => a.id === $('[data-app]')?.dataset.app);
async function saveMail() {
  const f = $('#mail'), a = curApp(); if (!f) return a;
  const n = await api('PUT', `/applications/${a.id}`, { email: { to: f.to.value.trim(), subject: f.subject.value, body: f.body.value }, extras: $$('[name=extra]:checked', f).map(x => x.value) });
  Object.assign(a, n); return a;
}
async function prepare(ids, el) { busy(el, state.ai ? 'Drafting with Claude, about a minute each…' : 'Drafting…'); const made = await api('POST', '/applications', { jobIds: ids }); picked.clear(); tab = 'overview'; location.hash = `#/applications/${made[0]}`; toast(`${made.length} ${made.length === 1 ? 'application' : 'applications'} ready to review`); }

const ACT = {
  async refresh(el) { busy(el, 'Checking…'); $('#sync').textContent = 'Checking job sites…'; const r = await api('POST', '/refresh'); toast(r.added ? `${r.added} new ${r.added === 1 ? 'job' : 'jobs'} found` : 'No new jobs since the last check'); if (!dirty && ['jobs', 'sites'].includes(route().page)) await render(); else await loadState(); },
  unpick() { picked.clear(); return render(); },
  'prepare-picked': el => prepare([...picked], el), prepare: el => prepare([el.dataset.id], el),
  saved() { savedOnly = !savedOnly; return render(); },
  async save(el) { await api('POST', `/jobs/${el.dataset.id}`, { saved: !!el.dataset.on }); await render(); },
  async dismiss(el) { await api('POST', `/jobs/${el.dataset.id}`, { dismissed: true }); location.hash = '#/jobs'; await render(); toast('Hidden from your list'); },
  dl: el => saveFile(`/api/docs/${el.dataset.doc}/download?format=${el.dataset.f}`),
  async eml() { const a = await saveMail(); await saveFile(`/api/applications/${a.id}/eml`); },
  tab(el) { if (dirty && !confirm('Leave without saving your changes?')) return; dirty = false; tab = el.dataset.tab; showApp(curApp()); },
  mode(el) { if (dirty && !confirm('Leave without saving your changes?')) return; docEditor(openDoc.box, openDoc.d, openDoc.reload, el.dataset.mode); },
  async savedoc() { await api('PUT', `/docs/${openDoc.d.id}`, { text: $('#doctext').value }); dirty = false; await openDoc.reload(); toast('Revision saved'); },
  async restore() { await api('PUT', `/docs/${openDoc.d.id}`, { restore: $('#va').value }); await openDoc.reload(); toast('Restored as a new revision'); },
  async primary(el) { await api('PUT', `/docs/${el.dataset.id}`, { primary: true }); await render(); },
  async 'del-doc'(el) { if (await ask('Delete this document?', h`<p>Its revisions and the uploaded file are deleted from this app.</p>`, 'Delete')) { await api('DELETE', `/docs/${el.dataset.id}`); await render(); } },
  async 'del-app'(el) { if (await ask('Delete this application?', h`<p>The tailored CV, cover letter and email draft are deleted too.</p>`, 'Delete')) { await api('DELETE', `/applications/${el.dataset.id}`); batch.delete(el.dataset.id); location.hash = '#/applications'; await render(); } },
  async 'del-studio'(el) { await api('DELETE', `/studios/${encodeURIComponent(el.dataset.id)}`); await render(); },
  async 'review-mail'() {
    const a = await saveMail(), files = ['CV (PDF)', 'Cover letter (PDF)', ...a.extras.map(x => docs.find(d => d.id === x)?.name)];
    if (!await ask('Send this application?', h`<p><b>To</b> ${a.email.to || 'No address yet'}<br><b>Subject</b> ${a.email.subject}<br><b>Attached</b> ${files.join(', ')}</p><div class="diff" style="max-height:260px">${a.email.body}</div>`, 'Send email')) return;
    await api('POST', `/applications/${a.id}/send`, { confirmTo: a.email.to }); await render(); toast(`Sent to ${a.email.to}`);
  },
  async fill(el) { busy(el, 'Filling forms…'); const r = await api('POST', '/batch/fill', { ids: [...batch] }); await render(); const n = r.filter(x => x.status === 'ready').length; toast(`${n} ready to submit, ${r.length - n} need you. Check them in the browser window.`); },
  async 'submit-batch'(el) {
    const l = apps.filter(a => batch.has(a.id) && a.form?.status === 'ready');
    if (!await ask(`Submit ${l.length} ${l.length === 1 ? 'application' : 'applications'}?`, h`<p>This presses the submit button on each site and cannot be undone. Look over the filled forms in the browser window first.</p><ul>${l.map(a => h`<li>${a.job.title}, ${a.job.company}</li>`)}</ul>`, 'Submit')) return;
    busy(el, 'Submitting…'); const r = await api('POST', '/batch/submit', { ids: l.map(a => a.id), confirm: true }); r.filter(x => x.status === 'submitted').forEach(x => batch.delete(x.id)); await render(); toast(`${r.filter(x => x.status === 'submitted').length} of ${r.length} confirmed by the site`);
  },
  async 'add-job'() {
    const f = await ask('Add a posting', h`<label class="field">Link<input name="url" type="url" placeholder="https://"></label><label class="field">Job title<input name="title"></label><label class="field">Company<input name="company"></label><label class="field">Location<input name="location"></label><label class="field">Job description<textarea name="description" rows="7"></textarea></label>`, 'Add posting');
    if (f) { const r = await api('POST', '/jobs', Object.fromEntries(f)); location.hash = `#/jobs/${r.id}`; }
  },
};
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act],[data-tab]'); if (!el) return;
  run(() => (ACT[el.dataset.act] || ACT.tab)(el), el);
});
document.addEventListener('change', e => {
  const t = e.target, d = t.dataset;
  if (d.pick) { t.checked ? picked.add(d.pick) : picked.delete(d.pick); $('#bar').innerHTML = pickBar(); }
  else if (d.batch) { t.checked ? batch.add(d.batch) : batch.delete(d.batch); $('#bbar').innerHTML = batchBar(); }
  else if (d.upload) uploadFiles(t.files, d.upload);
  else if (t.id === 'status') run(async () => { await api('PUT', `/applications/${curApp().id}`, { status: t.value }); await render(); });
  else if (t.id === 'va' || t.id === 'vb') run(showDiff);
});
const uploadFiles = (files, kind) => files.length && run(async () => { const f = new FormData(); f.append('kind', kind); [...files].forEach(x => f.append('files', x)); toast('Reading your file…'); await api('POST', '/docs', f); await render(); toast(kind === 'cv' ? 'CV added. Your jobs are now ranked against it.' : 'Added'); });
let typing;
document.addEventListener('input', e => {
  if (e.target.id === 'doctext') dirty = true;
  if (e.target.id === 'q') { clearTimeout(typing); typing = setTimeout(() => run(async () => { query = e.target.value; jobs = await api('GET', `/jobs?q=${encodeURIComponent(query)}${savedOnly ? '&saved=1' : ''}`); $('#list').innerHTML = jobList(route().id); }), 200); }
});
document.addEventListener('submit', e => {
  const f = e.target; if (f.method === 'dialog') return; e.preventDefault();
  const b = $('button:not([type=button])', f);
  if (f.id === 'studio') run(async () => { await api('POST', '/studios', { url: f.url.value }); await render(); toast('Added. Refresh jobs to search it.'); }, b);
  if (f.id === 'settings') run(async () => {
    const o = {}; $$('input,select', f).forEach(x => { const [g, k] = x.name.split('.'); (o[g] ||= {})[k] = x.type === 'checkbox' ? x.checked : k === 'roles' ? x.value.split(',').map(s => s.trim()).filter(Boolean) : x.value; });
    await api('PUT', '/settings', o); await loadState(); toast('Settings saved');
  }, b);
  if (f.id === 'reply') run(async () => { busy(b, 'Drafting…'); const r = await api('POST', `/applications/${curApp().id}/reply`, { message: f.message.value });
    $('#replyout').innerHTML = h`<div class="stack">${r.check.length ? h`<div class="notice"><b>Fill in or confirm</b><ul>${r.check.map(x => h`<li>${x}</li>`)}</ul></div>` : ''}<label class="field">Your reply<textarea rows="10" id="rtext">${r.body}</textarea></label><button data-act="copy">Copy reply</button></div>`; }, b);
});
ACT.copy = async () => { await navigator.clipboard.writeText($('#rtext').value); toast('Copied'); };
document.addEventListener('dragover', e => { if ($('#drop')) { e.preventDefault(); $('#drop').classList.add('over'); } });
document.addEventListener('drop', e => { const d = $('#drop'); if (!d) return; e.preventDefault(); d.classList.remove('over'); const t = e.target.closest('label')?.querySelector('[data-upload]'); t ? uploadFiles(e.dataTransfer.files, t.dataset.upload) : toast('Drop the file onto CV, Cover letter or Supporting documents.'); });
addEventListener('beforeunload', e => { if (dirty) e.preventDefault(); });
let last = location.hash;
addEventListener('hashchange', () => { if (dirty && !confirm('Leave without saving your changes?')) { history.replaceState(0, '', last); return; } dirty = false; last = location.hash; run(async () => { await render(); main.focus(); }); });
await run(render);
// Picks up the daily refresh and new drafts without interrupting typing.
setInterval(async () => { try { const changed = await loadState(); if (changed && !dirty && !dialog.open && !document.activeElement?.matches('input,textarea,select') && ['jobs', 'applications'].includes(route().page)) await render(); } catch { $('#sync').textContent = 'App not running'; } }, 5000);
