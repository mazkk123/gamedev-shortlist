// Read uploads into light Markdown, and render that back out as PDF and Word files.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mammoth from 'mammoth';
import PDFDocument from 'pdfkit';
import { Document, Packer, Paragraph, TextRun, HeadingLevel, BorderStyle } from 'docx';
import { htmlToText } from './sources.js';

const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets');
const SECTION = /^(professional |personal |work |career |key |technical |core |relevant |additional |selected )*(summary|profile|objective|about( me)?|experience|employment( history)?|history|education|skills|projects|games|shipped titles|credits|certifications?|awards|achievements|interests|hobbies|references|languages|tools|software|publications|volunteering|contact|portfolio|qualifications|training)( (and|&) \w+)?:?$/i;

/** Turn raw extracted text into the "# Name / ## Section / - bullet" form the editor uses. */
export function normalise(raw, kind = 'cv') {
  const out = [];
  let first = true;
  for (let line of raw.replace(/\r/g, '').split('\n')) {
    line = line.replace(/[\u00a0\t]+/g, ' ').replace(/ {2,}/g, ' ').trim();
    if (!line) { if (out.length && out.at(-1) !== '') out.push(''); continue; }
    const bullet = line.match(/^[•●▪◦‣■○\u00b7\uf0b7*–-]\s+(.*)/);
    const heading = kind === 'cv' && !bullet && !/^#/.test(line) && (SECTION.test(line) || (line.length < 40 && /[A-Z]{3}/.test(line) && line === line.toUpperCase() && !/[\d@]/.test(line)));
    if (bullet) out.push('- ' + bullet[1]);
    else if (first && kind === 'cv' && !/^#/.test(line) && line.length < 60) out.push('# ' + line);
    else if (heading) { if (out.at(-1) !== '') out.push(''); out.push('## ' + (line === line.toUpperCase() ? line[0] + line.slice(1).toLowerCase() : line).replace(/:$/, '')); }
    else if (/^[a-z(]/.test(line) && !/[@|]|https?:|\.(com|net|dev|io|org)\b/i.test(line) && out.length && out.at(-1) && !out.at(-1).startsWith('#')) out[out.length - 1] += ' ' + line; // wrapped line
    else out.push(line);
    first = false;
  }
  return out.join('\n').trim();
}

async function pdfText(buf) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(buf), verbosity: 0, isEvalSupported: false }).promise;
  let out = '';
  for (let p = 1; p <= pdf.numPages; p++) {
    let y = null, x = 0;
    for (const it of (await (await pdf.getPage(p)).getTextContent()).items) {
      if (!it.str && !it.hasEOL) continue;
      const ny = it.transform[5], nx = it.transform[4], h = it.height || 10;
      if (y !== null && Math.abs(ny - y) > h * 0.5) out += Math.abs(ny - y) > h * 2.2 ? '\n\n' : '\n';
      else if (y !== null && nx - x > h * 0.2 && !/\s$/.test(out)) out += ' ';
      out += it.str; if (it.str) { y = ny; x = nx + it.width; }
    }
    out += '\n';
  }
  await pdf.loadingTask.destroy();
  return out;
}

export async function extract(buf, fileName, kind) {
  const ext = path.extname(fileName).toLowerCase();
  let text;
  if (ext === '.pdf') text = await pdfText(buf);
  else if (ext === '.docx') text = htmlToText((await mammoth.convertToHtml({ buffer: buf })).value);
  else if (['.txt', '.md', '.csv', '.json'].includes(ext)) text = buf.toString('utf8');
  else throw Object.assign(new Error('Use a PDF, Word (.docx), text, Markdown, CSV or JSON file.'), { status: 400 });
  if (text.trim().length < 20) throw Object.assign(new Error('No readable text in that file. If it is a scan, export a text PDF or a Word file instead.'), { status: 400 });
  return ['.csv', '.json', '.md'].includes(ext) ? text.trim() : normalise(text, kind);
}

export function blocks(text) {
  return text.split('\n').map(l => l.trim()).map(l => {
    if (!l) return { t: 'gap' };
    const h = l.match(/^(#{1,3})\s+(.*)/);
    if (h) return { t: 'h' + h[1].length, s: h[2].replace(/\*\*/g, '') };
    if (/^[-*]\s+/.test(l)) return { t: 'li', s: l.replace(/^[-*]\s+/, '') };
    return { t: 'p', s: l };
  });
}
const runs = s => s.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map(x => x.startsWith('**') ? { s: x.slice(2, -2), b: true } : { s: x, b: false });

export function toPdf(text, title = '') {
  return new Promise((resolve, reject) => {
    const d = new PDFDocument({ size: 'A4', margins: { top: 48, bottom: 48, left: 54, right: 54 }, info: { Title: title } });
    const parts = []; d.on('data', c => parts.push(c)); d.on('end', () => resolve(Buffer.concat(parts))); d.on('error', reject);
    d.registerFont('r', path.join(ASSETS, 'Inter_400Regular.ttf')); d.registerFont('b', path.join(ASSETS, 'Inter_600SemiBold.ttf'));
    const L = 54, W = d.page.width - 108;
    const rich = (s, x, w, size, color = '#1d2125') => {
      const rs = runs(s); d.fontSize(size).fillColor(color); d.x = x;
      rs.forEach((r, i) => d.font(r.b ? 'b' : 'r').text(r.s, { width: w, continued: i < rs.length - 1, lineGap: 2.2 }));
    };
    const room = n => { if (d.y + n > d.page.height - 48) d.addPage(); };
    blocks(text).forEach(b => {
      if (b.t === 'gap') { if (d.y > 50) d.y += 5; }
      else if (b.t === 'h1') { d.font('b').fontSize(20).fillColor('#111').text(b.s, L, d.y, { width: W }); d.y += 2; }
      else if (b.t === 'h2') {
        room(56); d.y += 7; d.font('b').fontSize(11.5).fillColor('#111').text(b.s, L, d.y, { width: W });
        d.moveTo(L, d.y + 1.5).lineTo(L + W, d.y + 1.5).lineWidth(0.6).strokeColor('#9aa1a8').stroke(); d.y += 7;
      } else if (b.t === 'h3') { room(36); d.y += 3; d.font('b').fontSize(10.5).fillColor('#111').text(b.s, L, d.y, { width: W }); d.y += 1; }
      else if (b.t === 'li') { room(16); const y = d.y; d.font('r').fontSize(10).fillColor('#1d2125').text('•', L + 2, y, { lineBreak: false }); d.y = y; rich(b.s, L + 14, W - 14, 10); d.y += 1.5; }
      else { room(16); rich(b.s, L, W, 10); d.y += 1; }
    });
    d.end();
  });
}

export function toDocx(text) {
  const font = 'Calibri';
  const kids = s => runs(s).map(r => new TextRun({ text: r.s, bold: r.b, font, size: 21 }));
  const head = (s, size) => [new TextRun({ text: s, bold: true, font, size, color: '111111' })];
  const children = blocks(text).filter((b, i, l) => !(b.t === 'gap' && /^h/.test(l[i + 1]?.t || ''))).map(b =>
    b.t === 'gap' ? new Paragraph({ spacing: { after: 60 } })
    : b.t === 'h1' ? new Paragraph({ heading: HeadingLevel.TITLE, children: head(b.s, 40), spacing: { after: 40 } })
    : b.t === 'h2' ? new Paragraph({ heading: HeadingLevel.HEADING_1, children: head(b.s, 24), spacing: { before: 200, after: 80 }, border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: '9AA1A8', space: 2 } } })
    : b.t === 'h3' ? new Paragraph({ heading: HeadingLevel.HEADING_2, children: head(b.s, 21), spacing: { before: 80, after: 20 } })
    : b.t === 'li' ? new Paragraph({ bullet: { level: 0 }, children: kids(b.s), spacing: { after: 30 } })
    : new Paragraph({ children: kids(b.s), spacing: { after: 60 } }));
  return Packer.toBuffer(new Document({ sections: [{ properties: { page: { margin: { top: 960, bottom: 960, left: 1080, right: 1080 } } }, children }] }));
}
