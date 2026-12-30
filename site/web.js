// Lets the pages run on an ordinary website. Documents stay in this browser, and descriptions come straight from the employer.
const KEY = location.pathname.replace(/[^/]*$/, ''), items = new Map(), listeners = new Set();
const opened = new Promise((ok, no) => { const r = indexedDB.open('shortlist:' + KEY, 1); r.onupgradeneeded = () => r.result.createObjectStore('items'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const tx = async f => { const d = await opened; return new Promise((ok, no) => { const t = d.transaction('items', 'readwrite'), r = f(t.objectStore('items')); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error); }); };
const tell = () => { const docs = [...items].map(([id, v]) => ({ id, data: () => v })); for (const f of listeners) f({ docs }); };
const put = async (id, v) => { v = JSON.parse(JSON.stringify(v)); await tx(s => s.put(v, id)); items.set(id, v); };
const db = {
  doc: p => { const id = p.split('/').pop(); return { set: async v => { await put(id, v); tell(); }, delete: async () => { await tx(s => s.delete(id)); items.delete(id); tell(); } }; },
  collection: () => ({ onSnapshot(f, bad) { listeners.add(f); tx(s => s.getAll()).then(all => { for (const v of all) items.set(v.id, v); tell(); }).catch(bad); navigator.storage?.persist?.().catch(() => {}); } }),
};
const downloads = { async save({ filename, data }) { const a = document.createElement('a'); a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data])); a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); } };
const parts = { db, downloads, user: { id: async () => 'here' } };
window.claude = { use: async n => parts[n] || null };

/** Employer HTML becomes plain text in a detached document, so nothing in it runs or loads. */
function toText(html) {
  const d = new DOMParser().parseFromString(html || '', 'text/html');
  d.querySelectorAll('script,style').forEach(x => x.remove()); d.querySelectorAll('li').forEach(x => x.prepend('\n- '));
  d.querySelectorAll('br').forEach(x => x.replaceWith('\n')); d.querySelectorAll('p,div,h1,h2,h3,h4,h5,ul,ol,tr').forEach(x => { x.prepend('\n'); x.append('\n'); });
  return d.body.textContent.replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/- \n+/g, '- ').replace(/\n{3,}/g, '\n\n').trim();
}
const json = async u => { const r = await fetch(u, { signal: AbortSignal.timeout(15000), referrerPolicy: 'no-referrer' }); if (!r.ok) throw new Error(r.status); return r.json(); };
const boards = {}, read = {};
const from = {
  async greenhouse(slug, j) { const id = (j.url.match(/gh_jid=(\d+)/) || j.url.match(/(\d{6,})(?!.*\d{6,})/))[1]; const d = await json(`https://boards-api.greenhouse.io/v1/boards/${slug}/jobs/${id}`); return toText(new DOMParser().parseFromString(d.content, 'text/html').body.textContent); },
  async lever(slug, j) { const d = await json(`https://api.lever.co/v0/postings/${slug}/${j.url.match(/[\da-f-]{36}/)[0]}`); return [d.descriptionPlain, ...(d.lists || []).map(l => `${l.text}\n${toText(l.content)}`), d.additionalPlain].filter(Boolean).join('\n\n'); },
  async ashby(slug, j) { const l = await (boards[slug] ||= json(`https://api.ashbyhq.com/posting-api/job-board/${slug}`)), id = j.url.match(/[\da-f-]{36}/)[0]; const d = l.jobs.find(x => x.id === id); return d.descriptionPlain || toText(d.descriptionHtml); },
  async smartrecruiters(slug, j) { const d = await json(`https://api.smartrecruiters.com/v1/companies/${slug}/postings/${j.url.match(/\/(\d{9,})/)[1]}`); return Object.values(d.jobAd?.sections || {}).filter(x => x?.text).map(x => `${x.title || ''}\n${toText(x.text)}`).join('\n\n'); },
};
window.SITE = {
  describe(j) { const [ats, slug] = (j.src || '').split(':'); if (!from[ats]) return ''; return read[j.id] ||= from[ats](slug, j).then(t => t.slice(0, 7000)).catch(() => { delete read[j.id]; delete boards[slug]; return ''; }); },
  backup: () => downloads.save({ filename: `shortlist-backup-${new Date().toLocaleDateString('en-CA')}.json`, data: new Blob([JSON.stringify([...items.values()])], { type: 'application/json' }) }),
  async restore(file) { let l; try { l = JSON.parse(await file.text()); } catch { l = null; } if (!Array.isArray(l) || !l.length || !l.every(x => x && typeof x.id === 'string' && ['me', 'doc', 'app', 'job'].includes(x.type))) throw new Error('That is not a backup from this page.'); for (const x of l) await put(x.id, x); tell(); },
};
