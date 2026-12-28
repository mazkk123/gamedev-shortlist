// Fictional studios and practice application forms, so the whole flow can be tried safely.
import http from 'node:http';
import { makeJob } from './sources.js';
import { normalise } from './docs.js';

const JOBS = [
  ['Gameplay Programmer', 'Tidewreck Games', 'Brighton, UK', 1, 'hybrid', `We are looking for a Gameplay Programmer to work on our second co-op adventure in Unreal Engine 5.\n\nWhat you will do\n- Build gameplay systems in C++ and expose them to designers through Blueprints\n- Own multiplayer replication for player abilities\n- Profile and optimise on console\n\nWhat you will bring\n- Strong C++ and 3D maths\n- Experience with Unreal Engine\n- Perforce, code review and working with a cross-discipline team\n- A shipped title is a plus`],
  ['Senior Unity Developer', 'Lanternfish', 'Remote, UK', 0, 'remote', `Join a small remote team making narrative puzzle games for mobile and Switch.\n\n- Expert in Unity and C#\n- UI programming with UI Toolkit\n- Shader work in HLSL\n- Git, continuous integration and unit testing\n- Mentoring junior developers`],
  ['Tools Programmer', 'Hollow Kiln', 'Guildford, UK', 3, 'on site', `Help our art and design teams move faster.\n\n- Tools development in C# and Python\n- Maya and Blender pipeline integration\n- Build pipelines with Jenkins\n- Perforce administration\n- Debugging and profiling`],
  ['Graphics Programmer', 'Bright Ferrous', 'Manchester, UK', 6, 'hybrid', `Work on our proprietary engine renderer.\n\n- C++ and HLSL\n- DirectX 12 or Vulkan\n- Optimisation on PlayStation and Xbox\n- Linear algebra`],
  ['Technical Artist', 'Moth & Mortar', 'London, UK', 2, 'hybrid', `Bridge art and code.\n\n- Shaders and VFX in Unreal Engine with Niagara\n- Houdini and Substance Designer\n- Python tooling for Maya\n- Rigging knowledge`],
  ['Game Designer, Systems', 'Tidewreck Games', 'Brighton, UK', 9, 'hybrid', `Design progression, combat and economy.\n\n- Systems design and balancing\n- Prototyping in Blueprints\n- Clear design documentation\n- Live service experience`],
  ['Junior Gameplay Engineer', 'Paper Comet', 'Leeds, UK', 1, 'hybrid', `Your first or second job in games.\n\n- C# or C++\n- Unity or Unreal projects you can show us\n- Git\n- Debugging and willingness to learn. Send your CV to jobs@papercomet.example`],
  ['Audio Designer', 'Lanternfish', 'Remote, EU', 12, 'remote', `- Sound design for puzzle games\n- Wwise or FMOD implementation in Unity\n- Reaper`],
  ['Producer', 'Hollow Kiln', 'Guildford, UK', 5, 'on site', `- Production planning and Jira\n- Agile delivery with outsourcing partners\n- Stakeholder management and a shipped game`],
];
export const CV = `Alex Rowan
Gameplay Programmer
alex.rowan@example.com | +44 7700 900123 | github.com/alexrowan-example

PROFILE
Gameplay programmer with four years of experience building player abilities, AI and tools for third-person games.

SKILLS
Python, Git, C++, Blender, Unreal Engine, C#, Unity, Blueprints, Perforce

EXPERIENCE
Gameplay Programmer, Saltglass Studio, 2022 to present
• Wrote onboarding documentation and ran code reviews for two new starters
• Built the ability system in C++ and exposed it to designers through Blueprints
• Implemented multiplayer replication for 14 player abilities
• Cut frame time by 3 ms on console through profiling and optimisation

Junior Programmer, Oddment Interactive, 2020 to 2022
• Made level editing tools in C# and Unity used by six designers
• Fixed bugs reported by QA before two shipped titles

EDUCATION
BSc Computer Games Technology, 2020`;
const COVER = `Dear hiring team,\n\nI like working close to designers, and the systems I am proudest of are the ones they changed without needing me.\n\nMost of my work has been on abilities and AI for third-person games, where small timing changes matter and quick iteration counts for more than clever code.\n\nKind regards,\nAlex Rowan`;

export const sources = port => [{ id: 'demo', kind: 'board', name: 'Demo studios (fictional)', about: 'Sample postings', ready: true, full: true, run: async () => JOBS.map(([title, company, location, days, mode, text], i) =>
  makeJob('Demo', { key: `demo${i}`, title, company, location, remote: mode === 'remote', url: `http://127.0.0.1:${port}/${i}`, posted: Date.now() - days * 864e5, text, salary: i % 3 ? '' : '£38,000 – £48,000' })) }];

export async function seed(store) {
  if (store.db.docs.length) return;
  store.addDoc({ kind: 'cv', name: 'Alex Rowan CV', text: normalise(CV) });
  store.addDoc({ kind: 'cover', name: 'General cover letter', text: COVER });
  Object.assign(store.db.settings.profile, { firstName: 'Alex', lastName: 'Rowan', email: 'alex.rowan@example.com', phone: '+44 7700 900123', location: 'Brighton, UK', github: 'https://github.com/alexrowan-example', workCountries: 'UK', notice: 'One month' });
  Object.assign(store.db.settings.search, { location: 'UK' });
  store.save();
}

const page = b => `<!doctype html><html lang="en"><meta charset="utf-8"><title>Practice application</title><style>body{font:16px system-ui;max-width:560px;margin:40px auto;padding:0 16px}label,fieldset{display:block;margin:14px 0}input:not([type=radio]),textarea,select{display:block;width:100%;padding:8px;box-sizing:border-box}</style><body>${b}`;
export const submissions = [];
export function serveForms(port) {
  return http.createServer((req, res) => {
    const i = +req.url.slice(1).split('/')[0], j = JOBS[i]; res.setHeader('content-type', 'text/html');
    if (!j) { res.statusCode = 404; return res.end(page('Not found')); }
    if (req.method === 'POST') { let n = 0; const c = []; req.on('data', d => { c.push(d); n += d.length; }); req.on('end', () => { submissions.push({ i, body: Buffer.concat(c).toString('latin1') }); res.end(page(`<h1>Thank you for applying</h1><p>This was a practice form (${n} bytes received). Nothing was sent anywhere.</p>`)); }); return; }
    if (!req.url.endsWith('/apply')) return res.end(page(`<h1>${j[0]}</h1><p>${j[1]}, ${j[2]}. This studio is fictional.</p><a href="/${i}/apply">Apply for this job</a>`));
    res.end(page(`<h1>Apply: ${j[0]}</h1><form method="post" enctype="multipart/form-data">
      <label>First name * <input name="first" required></label><label>Last name * <input name="last" required></label><label>Email * <input name="email" type="email" required></label><label>Phone <input name="phone"></label>
      <label>Resume/CV * <input type="file" name="resume" required></label><label>Cover letter <input type="file" name="cover"></label><label>GitHub <input name="gh"></label>
      <fieldset><legend>Are you authorised to work in the UK? *</legend><label><input type="radio" name="rtw" value="y" required style="display:inline;width:auto"> Yes</label><label><input type="radio" name="rtw" value="n" style="display:inline;width:auto"> No</label></fieldset>
      ${i % 2 ? '<label>Why do you want to work here? * <textarea name="why" required></textarea></label>' : ''}
      <label>Gender (optional) <select name="g"><option value="">Choose</option><option>Woman</option><option>Man</option><option>Another</option></select></label>
      <button type="submit">Submit application</button></form>`));
  }).listen(port, '127.0.0.1');
}
