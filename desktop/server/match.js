// Keyword analysis and ranking. Deterministic, so every score can be explained.
// term: aliases. A leading ~ marks a case-sensitive alias.
const LEX = {
  Engines: 'Unreal Engine:unreal,ue4,ue5,ue 5|Unity:unity,unity3d|Godot|CryEngine|Proprietary engine:in-house engine,custom engine,own engine|Blueprints:blueprint,blueprints|GameMaker|Frostbite|Phaser|Roblox Studio:roblox,luau',
  Languages: 'C++:c++,cpp|C#:c#,csharp|Python|Lua|Java|JavaScript|TypeScript|Rust|Golang:golang,go lang|HLSL|GLSL|SQL|Swift|Kotlin|PHP|Node.js:node.js,nodejs|React',
  Programming: 'Gameplay programming:gameplay programming,gameplay programmer,gameplay engineer,gameplay systems,gameplay code|Engine programming:engine programmer,engine programming,engine development|Graphics programming:graphics programmer,graphics programming,rendering,render pipeline|Shaders:shader,shaders|Multiplayer:multiplayer,netcode,replication|Networking:networking,network programming|Physics|AI programming:ai programmer,ai programming,behaviour trees,behavior trees,game ai,pathfinding|Tools development:tools programmer,tools programming,tools development,editor tools,tooling|Optimisation:optimisation,optimization,optimise,optimize,performance tuning|Profiling:profiling,profiler|Memory management|Multithreading:multithreading,multi-threading,concurrency,multithreaded|Data-oriented design:data-oriented,data oriented,~ECS,entity component|3D maths:3d math,3d maths,linear algebra,vector math|Animation systems:animation systems,animation programming,state machines,anim graph|UI programming:ui programming,ui programmer,~UMG,ui toolkit,slate|Unit testing:unit tests,unit testing,automated tests,automated testing,test automation|Backend services:backend,back-end,server-side,microservices|REST APIs:rest api,rest apis,restful|Build pipelines:ci/cd,continuous integration,jenkins,teamcity,build pipeline|Debugging|Object-oriented design:object-oriented,object oriented,~OOP|Design patterns|Procedural generation:procedural generation,procedurally generated',
  Platforms: 'Console:console,consoles,playstation,xbox,~PS5,~PS4,nintendo switch|Mobile:mobile,~iOS,android|PC|VR/AR:~VR,~AR,~XR,virtual reality,augmented reality|WebGL|DirectX:directx,direct3d,d3d12,dx12|Vulkan|OpenGL|Metal:~Metal api|Steam:steam,steamworks',
  Art: 'Maya|Blender|3ds Max:3ds max,3dsmax|ZBrush|Substance:substance painter,substance designer,substance|Photoshop|Houdini|3D modelling:3d modelling,3d modeling,modelling,modeling|Texturing|Rigging|Character art:character art,character artist|Environment art:environment art,environment artist|Concept art:concept art,concept artist|VFX:~VFX,visual effects,niagara|Lighting|Technical art:technical art,technical artist,tech art|Animation|Motion capture:motion capture,mocap|Illustrator|After Effects|Figma|PBR:~PBR,physically based',
  Design: 'Game design:game design,game designer|Level design:level design,level designer|Systems design:systems design,systems designer,system design|Combat design|Narrative design:narrative design,narrative designer|Quest design|UX design:~UX,user experience|UI design:ui design,ui artist,ui/ux|Economy design:economy design,game economy|Balancing|Prototyping:prototyping,prototype,prototypes|Scripting|Design documentation:design documents,design documentation,~GDD|Monetisation:monetisation,monetization|Free-to-play:free-to-play,free to play,~F2P|Live service:live service,live ops,liveops,live operations,games as a service',
  Audio: 'Sound design:sound design,sound designer|Wwise|FMOD|Audio implementation|Reaper',
  Production: 'Agile:agile,scrum,kanban|Jira|Confluence|Production planning:production planning,roadmap,roadmaps,milestone planning|Project management|Stakeholder management|Outsourcing|Analytics:analytics,telemetry,a/b testing|QA:~QA,quality assurance,game testing|Test plans:test plans,test cases|Bug tracking:bug tracking,bug reports|Localisation:localisation,localization|Community management|Certification:~TRC,~TCR,~XR requirements,lotcheck,console certification',
  'Ways of working': 'Git:git,github,gitlab|Perforce:perforce,p4v|Mentoring:mentoring,mentor,mentored,coaching|Code review:code review,code reviews|Cross-discipline work:cross-discipline,cross-functional,cross functional,interdisciplinary,multidisciplinary|Technical leadership:technical leadership,tech lead,technical lead|Shipped titles:shipped title,shipped titles,shipped game,shipped games,shipped at least,shipped a',
};
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const TERMS = Object.entries(LEX).flatMap(([group, line]) => line.split('|').map(t => {
  const [name, a] = t.split(/:(?=[^/])/);
  const alias = (a ? a.split(',') : [name]).concat(a && name !== 'Metal' ? name : []);
  const re = list => list.length ? new RegExp(`(?<![\\w+#])(?:${list.map(esc).join('|')})(?![\\w+#])`, '') : null;
  const cs = alias.filter(x => x[0] === '~').map(x => x.slice(1)), ci = alias.filter(x => x[0] !== '~');
  return { name, group, cs: re(cs), ci: ci.length ? new RegExp(re(ci).source, 'i') : null };
}));
export const hasTerm = (t, text) => !!(t.ci?.test(text) || t.cs?.test(text));
export const findTerms = text => TERMS.filter(t => hasTerm(t, text)).map(t => t.name);
const GROUP = Object.fromEntries(TERMS.map(t => [t.name, t.group]));
// Named tools say more about a match than general working habits.
const weight = n => ({ Engines: 3, Languages: 3, Programming: 2.5, Art: 2.5, Design: 2.5, Audio: 2.5, Platforms: 1.2, Production: 1.5, 'Ways of working': 0.8 }[GROUP[n]] || 1);

const FAMILIES = {
  engineering: /\b(programmer|engineer|engineering|developer|programming|architect|sdet)\b/i,
  art: /\b(artist|animator|art director|illustrator|rigger|modeller|modeler|vfx|animation)\b/i,
  design: /\b(designer|design director|writer|narrative)\b/i,
  audio: /\b(audio|sound|composer|music)\b/i,
  production: /\b(producer|production|project manager|product manager|scrum master|development director)\b/i,
  qa: /\b(qa|tester|quality assurance|test analyst)\b/i,
  data: /\b(data (scientist|analyst|engineer)|analyst|analytics)\b/i,
  community: /\b(community|marketing|social media|support|recruiter|talent|hr|finance|legal|counsel|accountant)\b/i,
};
// Specialist families win over generic words: "Audio Programmer" is both; "Technical Artist" is art.
export const families = t => Object.keys(FAMILIES).filter(f => FAMILIES[f].test(t));
const STOP = new Set('a an and the of for in at to with game games senior junior lead principal staff mid level associate remote hybrid contract permanent full time i ii iii uk us'.split(' '));
const words = s => [...new Set(s.toLowerCase().replace(/[^a-z0-9+#]+/g, ' ').split(' ').filter(w => w.length > 1 && !STOP.has(w)))];
export const level = t => /\b(intern|internship|graduate|junior|entry|trainee|placement)\b/i.test(t) ? 1 : /\b(principal|director|head of|staff|vp|chief)\b/i.test(t) ? 5 : /\b(lead|manager)\b/i.test(t) ? 4 : /\b(senior|sr\.?)\b/i.test(t) ? 3 : 2;

export const isForeign = text => {
  const letters = text.match(/\p{L}/gu)?.length || 0, latin = text.match(/\p{Script=Latin}/gu)?.length || 0;
  return letters > 40 && latin < letters * 0.6;
};

// Place names that count as being in the user's chosen country.
const COUNTRY = {
  gb: 'united kingdom|uk|england|scotland|wales|northern ireland|london|guildford|brighton|manchester|leeds|edinburgh|glasgow|dundee|cambridge|oxford|leamington spa|liverpool|newcastle|sheffield|nottingham|birmingham|bristol',
  us: 'united states|usa|us|california|los angeles|san francisco|san mateo|san diego|seattle|bellevue|austin|new york|north carolina|texas|washington', ca: 'canada|toronto|montreal|vancouver|quebec',
  au: 'australia|melbourne|sydney|brisbane', de: 'germany|deutschland|berlin|hamburg|munich|frankfurt|cologne', fr: 'france|paris|lyon|montpellier|bordeaux', nl: 'netherlands|amsterdam|utrecht|rotterdam',
  pl: 'poland|warsaw|krakow|kraków|wroclaw|wrocław', es: 'spain|barcelona|madrid', it: 'italy|milan|rome', in: 'india|bangalore|bengaluru|pune|hyderabad|mumbai',
};

/** Without saved roles, the job title nearest the top of the CV is the best signal. */
export function guessRoles(cv) {
  const lines = cv.split('\n').map(l => l.replace(/^#+\s*/, '').trim()).filter(Boolean);
  const guess = lines.filter(l => l.length < 90 && !/[.!]$/.test(l) && families(l).length)
    .map(l => l.split(/[|,–—•·@]| - | at |\(/).find(p => families(p).length)?.trim()).filter(Boolean);
  return guess.slice(0, 1);
}

/** What the user's documents say about them. Tailored copies are excluded. */
export function buildProfile(store) {
  const { search, profile } = store.db.settings;
  const cv = store.text(store.primary('cv'));
  const all = [cv, ...store.db.docs.filter(d => !d.jobId && d.kind !== 'cover').map(d => store.text(d))].join('\n');
  const roles = search.roles.length ? search.roles : guessRoles(cv);
  return { hasCv: !!cv, terms: new Set(findTerms(all)), roles, search, home: search.location || profile.location };
}

export function keywordReport(jobText, docText) {
  const want = findTerms(jobText), have = new Set(findTerms(docText));
  const by = n => ({ name: n, group: GROUP[n] });
  const matched = want.filter(n => have.has(n)), missing = want.filter(n => !have.has(n));
  const tot = want.reduce((s, n) => s + weight(n), 0);
  return { matched: matched.map(by), missing: missing.map(by), coverage: tot ? Math.round(100 * matched.reduce((s, n) => s + weight(n), 0) / tot) : null };
}

export function scoreJob(job, p) {
  const want = job.terms || findTerms(`${job.title}\n${job.description}`);
  const tot = want.reduce((s, n) => s + weight(n), 0);
  const got = want.reduce((s, n) => s + (p.terms.has(n) ? weight(n) : 0), 0);
  // A posting naming two skills proves little, so short lists are pulled toward the middle.
  const skills = p.hasCv ? Math.round(55 * (got + 2) / (tot + 6)) : 0;

  let role = 0;
  const jf = families(job.title), jw = words(job.title), jl = level(job.title);
  for (const r of p.roles) {
    const rf = families(r), rw = words(r);
    const fam = rf.some(f => jf.includes(f)) ? 13 : 0;
    const overlap = rw.length ? rw.filter(w => jw.includes(w)).length / rw.length : 0;
    const gap = Math.abs(level(r) - jl);
    role = Math.max(role, fam + Math.round(12 * overlap) + (fam ? Math.max(0, 5 - 2 * gap) : 0));
  }

  const notes = []; let penalty = 0;
  const loc = job.location.toLowerCase(), at = list => list.some(x => new RegExp(`(?<!\\p{L})${esc(x)}(?!\\p{L})`, 'u').test(loc));
  // "Manchester, UK": the first part is the town, the rest is as broad as the country.
  const town = p.home?.toLowerCase().split(/[,/]/)[0].trim();
  let place;
  if (town && at([town])) place = 9;
  else if (job.remote && p.search.remoteOk) place = 8;
  else if (at((COUNTRY[p.search.country] || '').split('|').filter(Boolean))) place = 7;
  else if (!loc || /multiple|various|worldwide|global/.test(loc)) place = 5;
  else { place = 0; penalty += 14; notes.push('outside your country'); }
  const age = (Date.now() - new Date(job.posted || job.firstSeen)) / 864e5;
  const fresh = age < 2 ? 6 : age < 7 ? 5 : age < 21 ? 3 : age < 60 ? 1 : 0;
  if (age > 180) { penalty += 8; notes.push('posted over six months ago'); }
  if (job.foreign ?? isForeign(job.description)) { penalty += 15; notes.push('not in a Latin-script language'); }
  return { total: Math.max(0, skills + role + place + fresh - penalty), skills, role, fit: place + fresh, penalty, notes };
}

/** One entry per role: studios often post the same job once per city. The best-placed one leads. */
export function grouped(list) {
  const by = new Map();
  for (const r of list) {
    const k = `${r.job.company}|${r.job.title}`.toLowerCase(), first = by.get(k);
    if (!first) by.set(k, { ...r, also: [] });
    else { first.also.push(r.job); if (r.application && !first.application) by.set(k, { ...r, also: [first.job, ...first.also.filter(j => j !== r.job)] }); }
  }
  return [...by.values()].sort((a, b) => b.score.total - a.score.total);
}

export function rank(store) {
  const p = buildProfile(store);
  const applied = new Map(store.db.applications.map(a => [a.jobId, a]));
  return Object.values(store.db.jobs)
    .filter(j => !j.dismissed && !j.gone && !(p.search.remoteOnly && !j.remote && !j.manual))
    .map(j => ({ job: j, score: scoreJob(j, p), application: applied.get(j.id) }))
    .sort((a, b) => b.score.total - a.score.total || (b.job.posted || '').localeCompare(a.job.posted || ''));
}
