// Experimental. Opens application forms in a real browser window, fills what the user has
// saved, and stops. Submitting is a separate step the user confirms.
import path from 'node:path';
import fs from 'node:fs';

// These sites forbid automated applications and can suspend accounts, so they are only opened.
const OPEN_ONLY = /(^|\.)(linkedin\.com|indeed\.com|glassdoor\.[a-z.]+)$/i;
const NEVER = /gender|\brace\b|ethnic|veteran|disab|pronoun|orientation|date of birth|\bage\b|consent|\bagree|privacy|criminal|sponsor|visa|referr|hear about|password/i;
const COUNTRY = { 'united kingdom': /\b(uk|united kingdom|great britain|england)\b/i, 'united states': /\b(us|usa|u\.s\.?|united states)\b/i, 'european union': /\b(eu|european union)\b/i };

export function answerFor(label, type, p, letter) {
  const l = label.replace(/[*\s]+/g, ' ').trim();
  if (NEVER.test(l)) return null;
  if (/(authori[sz]ed|right|eligible|permitted|legally).{0,30}work|work.{0,20}(authori[sz]ation|permit)/i.test(l)) {
    // Only answered when the question names a country the user listed.
    const mine = p.workCountries.split(/[,;/]/).map(s => s.trim()).filter(Boolean);
    const hit = mine.some(c => { const k = Object.values(COUNTRY).find(re => re.test(c)); return k ? k.test(l) : new RegExp(`\\b${c.replace(/[^\w ]/g, '')}\\b`, 'i').test(l); });
    return hit ? { yes: true } : null;
  }
  const full = [p.firstName, p.lastName].filter(Boolean).join(' ');
  const table = [
    [/first name|given name|forename/i, p.firstName], [/last name|surname|family name/i, p.lastName],
    [/e-?mail/i, p.email], [/phone|mobile|telephone/i, p.phone], [/linked ?in/i, p.linkedin], [/github|gitlab/i, p.github],
    [/portfolio|website|personal site|showreel|\burls?\b/i, p.portfolio], [/notice period/i, p.notice], [/salary|compensation/i, p.salary],
    [/cover ?letter/i, type === 'textarea' ? letter : ''],
    [/^(current )?(location|city|address)|where are you (based|located)/i, p.location],
    [/^(your |full |legal |candidate )*name$/i, full],
  ];
  const row = table.find(([re]) => re.test(l));
  return row?.[1] ? { value: row[1] } : null;
}

let ctx = null;
const pages = new Map();
async function browser(dir) {
  if (ctx) return ctx;
  const { chromium } = await import('playwright');
  const opts = { headless: process.env.SHORTLIST_HEADLESS === '1', viewport: null };
  let last;
  for (const channel of [undefined, 'chrome', 'msedge']) {
    try { ctx = await chromium.launchPersistentContext(path.join(dir, 'browser'), channel ? { ...opts, channel } : opts); break; } catch (e) { last = e; }
  }
  if (!ctx) throw new Error(`Could not open a browser. Install Chrome, or run "npm run setup-browser". (${last.message.split('\n')[0]})`);
  ctx.on('close', () => { ctx = null; pages.clear(); });
  return ctx;
}

/** Runs in the page: tag each visible field and describe it. */
function scan() {
  const txt = e => (e?.innerText || e?.textContent || '').replace(/\s+/g, ' ').trim();
  const byId = ids => (ids || '').split(' ').map(i => txt(document.getElementById(i))).join(' ').trim();
  const own = e => (e.labels?.[0] && txt(e.labels[0])) || e.getAttribute('aria-label') || byId(e.getAttribute('aria-labelledby')) || '';
  const out = [];
  document.querySelectorAll('input,textarea,select').forEach((e, i) => {
    const type = e.tagName === 'INPUT' ? e.type : e.tagName.toLowerCase();
    if (['hidden', 'submit', 'button', 'reset', 'image', 'search'].includes(type) || e.disabled) return;
    const vis = e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
    if (!vis && type !== 'file') return;
    e.dataset.slId = i;
    const group = e.closest('fieldset,[role=radiogroup],[role=group]');
    const option = own(e);
    let label = option || e.placeholder || e.name || '';
    if (type === 'radio' || type === 'checkbox') label = (group && (txt(group.querySelector('legend')) || byId(group.getAttribute('aria-labelledby')) || group.getAttribute('aria-label'))) || option;
    if (type === 'file' && !/resume|cv|cover/i.test(label)) label = `${txt(group || e.closest('div')).slice(0, 120)} ${e.id} ${e.name}`;
    const required = e.required || e.getAttribute('aria-required') === 'true' || /\*\s*$/.test(label);
    const filled = type === 'radio' ? !!(e.name ? document.querySelector(`input[type=radio][name="${CSS.escape(e.name)}"]:checked`) : e.checked) : type === 'checkbox' ? e.checked : type === 'file' ? e.files.length > 0 : !!e.value;
    out.push({ i, type, label, option, name: e.name, required, filled, combo: e.getAttribute('role') === 'combobox', options: type === 'select' ? [...e.options].map(o => ({ v: o.value, t: o.text })) : [] });
  });
  return out;
}
const fieldsIn = async page => {
  const all = [];
  for (const frame of page.frames()) for (const f of await frame.evaluate(scan).catch(() => [])) all.push({ ...f, frame });
  return all;
};
const clean = l => l.replace(/[*\s]+/g, ' ').trim().slice(0, 90);
async function leftToDo(page) {
  const f = await fieldsIn(page);
  return [...new Set(f.filter(x => x.required && !x.filled).map(x => clean(x.label)))];
}
const captcha = page => page.frames().some(f => /recaptcha\/(api2|enterprise)\/anchor(?!.*size=invisible)|hcaptcha\.com.*frame=checkbox|challenges\.cloudflare\.com/.test(f.url()));
const isForm = f => f.some(x => x.type === 'file' || x.type === 'email' || /e-?mail/i.test(x.label));

/** files: { cv, cover } as { name, mimeType, buffer } */
export async function fill({ dir, key, url, profile, letter, files }) {
  const c = await browser(dir);
  const page = pages.get(key) && !pages.get(key).isClosed() ? pages.get(key) : await c.newPage();
  pages.set(key, page);
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
  if (OPEN_ONLY.test(new URL(page.url()).hostname)) return { status: 'manual', filled: [], left: [], note: 'This site does not allow automated applications, so it was only opened. Finish it in the browser window.' };
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
  let f = await fieldsIn(page);
  if (!isForm(f)) {
    const apply = page.locator('a:visible,button:visible').filter({ hasText: /^\s*(apply|apply now|apply for this job|i'm interested)\b/i }).first();
    if (await apply.count()) {
      const popup = page.waitForEvent('popup', { timeout: 4000 }).catch(() => null);
      await apply.click().catch(() => {});
      const next = await popup;
      if (next) { pages.set(key, next); return fillPage(next, key, { profile, letter, files }); }
      await page.waitForTimeout(1500);
    }
  }
  return fillPage(page, key, { profile, letter, files });
}

async function fillPage(page, key, { profile, letter, files }) {
  await page.waitForLoadState('domcontentloaded').catch(() => {});
  const fields = await fieldsIn(page);
  if (!isForm(fields)) return { status: 'manual', filled: [], left: [], note: 'No application form was found on this page. It is open in the browser window for you.' };
  const filled = [];
  for (const f of fields) {
    const el = f.frame.locator(`[data-sl-id="${f.i}"]`).first();
    try {
      if (f.type === 'file') {
        const which = /cover/i.test(f.label) ? files.cover : /resume|\bcv\b|curriculum/i.test(f.label.replace(/_/g, ' ')) ? files.cv : null;
        if (!which || f.filled) continue;
        await el.setInputFiles(which); filled.push(`${/cover/i.test(f.label) ? 'Cover letter' : 'CV'} file`); continue;
      }
      if (f.filled) continue;
      const a = answerFor(f.label, f.type, profile, letter);
      if (!a) continue;
      if (a.yes) {
        if (f.type === 'radio' && /^yes\b/i.test(f.option)) await el.check();
        else if (f.type === 'select') { const o = f.options.find(x => /^yes\b/i.test(x.t)); if (!o) continue; await el.selectOption(o.v); } else continue;
      } else if (f.type === 'select') {
        const o = f.options.find(x => x.t.trim().toLowerCase() === a.value.toLowerCase()); if (!o) continue; await el.selectOption(o.v);
      } else if (['radio', 'checkbox'].includes(f.type) || f.combo) continue;
      else await el.fill(a.value, { timeout: 4000 });
      filled.push(clean(f.label));
    } catch { /* leave the field for the user */ }
  }
  const left = await leftToDo(page), robot = captcha(page);
  return { status: left.length || robot ? 'needs-you' : 'ready', filled: [...new Set(filled)], left: robot ? [...left, 'Robot check'] : left, note: '' };
}

export async function submit(key) {
  const page = pages.get(key);
  if (!page || page.isClosed()) return { status: 'not-filled', note: 'The form is no longer open. Fill it again first.' };
  const left = await leftToDo(page);
  if (captcha(page)) left.push('Robot check');
  if (left.length) return { status: 'needs-you', left, note: 'Not submitted. Finish the remaining fields in the browser window.' };
  let button;
  for (const fr of page.frames()) {
    const b = fr.locator('button:visible,input[type=submit]:visible').filter({ hasText: /^\s*(submit|send|apply)\b/i }).last();
    const i = fr.locator('input[type=submit]:visible').last();
    if (await b.count()) button = b; else if (await i.count()) button = i;
  }
  if (!button) return { status: 'needs-you', left: [], note: 'No submit button found. Finish in the browser window.' };
  await button.click();
  for (let t = 0; t < 20; t++) {
    await page.waitForTimeout(500);
    for (const fr of page.frames()) {
      const body = await fr.evaluate(() => document.body?.innerText || '').catch(() => '');
      if (/thank(s| you) for (applying|your (application|interest))|application (has been |was )?(received|submitted|sent)|successfully (applied|submitted)/i.test(body)) return { status: 'submitted', left: [], note: 'The site confirmed your application.' };
    }
  }
  return { status: 'check', left: await leftToDo(page), note: 'The submit button was pressed but the site showed no confirmation. Check the browser window.' };
}
export async function closeBrowser() { await ctx?.close().catch(() => {}); }
