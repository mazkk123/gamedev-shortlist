// Everything lives in one local folder: a JSON file plus the uploaded originals.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DEFAULT_STUDIOS } from './studios.js';

export const id = () => crypto.randomBytes(6).toString('hex');
export const now = () => new Date().toISOString();

const DEFAULTS = () => ({
  settings: {
    search: { roles: [], location: '', country: 'gb', remoteOk: true, remoteOnly: false, autoPrepare: 3 },
    profile: { firstName: '', lastName: '', email: '', phone: '', location: '', linkedin: '', portfolio: '', github: '', workCountries: '', notice: '', salary: '' },
    keys: { anthropic: '', adzunaId: '', adzunaKey: '', reed: '', rapidapi: '' },
    smtp: { host: '', port: 465, user: '', pass: '' },
    studios: DEFAULT_STUDIOS,
  },
  docs: [], jobs: {}, applications: [], sources: {}, lastRefresh: null,
});

export class Store {
  constructor(dir) {
    this.dir = dir;
    this.files = path.join(dir, 'files');
    fs.mkdirSync(this.files, { recursive: true, mode: 0o700 });
    this.file = path.join(dir, 'db.json');
    const d = DEFAULTS();
    if (fs.existsSync(this.file)) {
      const saved = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      this.db = { ...d, ...saved, settings: { ...d.settings, ...saved.settings } };
      for (const k of ['search', 'profile', 'keys', 'smtp']) this.db.settings[k] = { ...d.settings[k], ...saved.settings?.[k] };
    } else this.db = d;
  }
  save() {
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.db), { mode: 0o600 }); // holds keys: owner-only
    fs.renameSync(tmp, this.file);
  }
  putFile(buf, ext) {
    const name = id() + ext;
    fs.writeFileSync(path.join(this.files, name), buf, { mode: 0o600 });
    return name;
  }
  filePath(name) { return path.join(this.files, path.basename(name)); }

  doc(docId) { return this.db.docs.find(d => d.id === docId); }
  app(appId) { return this.db.applications.find(a => a.id === appId); }
  text(doc) { return doc ? doc.versions.at(-1).text : ''; }
  /** The user's own base documents of a kind (not the per-job tailored copies). */
  base(kind) { return this.db.docs.filter(d => d.kind === kind && !d.jobId); }
  primary(kind) { const b = this.base(kind); return b.find(d => d.primary) || b[0]; }

  addDoc({ kind, name, text, note = 'Uploaded', file, fileName, jobId, parentId }) {
    const doc = { id: id(), kind, name, jobId, parentId, file, fileName, versions: [{ id: id(), at: now(), text, note }] };
    if (!jobId && !this.base(kind).length) doc.primary = true;
    this.db.docs.push(doc);
    return doc;
  }
  addVersion(doc, text, note) {
    if (this.text(doc) === text) return doc;
    doc.versions.push({ id: id(), at: now(), text, note });
    return doc;
  }
}
