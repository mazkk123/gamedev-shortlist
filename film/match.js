// Keyword analysis and ranking. Deterministic, so every score can be explained.
// term: aliases. A leading ~ marks a case-sensitive alias.
const LEX = {
  'VFX and 3D': "Nuke:nuke,nukex,nuke studio|Houdini|Maya|Blender|3ds Max:3ds max,3dsmax|Cinema 4D:cinema 4d,cinema4d,~C4D|ZBrush|Mari|Substance:substance painter,substance designer,substance|Arnold|RenderMan|V-Ray:v-ray,vray|Redshift|Karma:~Karma|Katana|USD:~USD,openusd,universal scene description,solaris|Compositing:compositing,compositor,compositors|Roto and prep:rotoscoping,rotoscope,roto,paint and prep,cleanup artist|Tracking and matchmove:matchmove,match move,matchmoving,3dequalizer,3d equalizer,camera tracking,syntheyes,pftrack|FX simulation:fx artist,fx td,simulation,simulations,pyro,vellum|CG lighting:lighting artist,lighting td,lookdev,look development,look dev|Modelling:modelling,modeling,modeller,modeler|Texturing:texturing,texture artist,textures|Rigging:rigging,rigger|Character effects:~CFX,grooming,creature fx,cloth simulation|Matte painting:matte painting,matte painter,~DMP|Environments:environment artist,environment generalist,environments artist|Previs:previs,previsualization,previsualisation,postvis,techvis|Virtual production:virtual production,led volume,in-camera vfx,icvfx|Unreal Engine:unreal,ue5,unreal engine|Motion capture:motion capture,mocap|On-set VFX:on-set supervision,on set supervision,on-set vfx,data wrangler,lidar|Pipeline tools:pipeline td,pipeline development,pipeline tools|Python|VEX:~VEX",
  Animation: 'Character animation:character animation,character animator,keyframe animation,animator|2D animation:2d animation,2d animator|3D animation:3d animation,3d animator|Stop motion:stop motion,stop-motion|Storyboarding:storyboard,storyboards,storyboarding,storyboard artist|Layout:layout artist,3d layout|Character design:character design,character designer|Concept art:concept art,concept artist|Toon Boom Harmony:toon boom,harmony|TVPaint|Storyboard Pro|Animatics:animatic,animatics|Motion graphics:motion graphics,motion design,motion designer,mograph',
  'Editing and post': 'Avid:avid,media composer|Premiere Pro:premiere,premiere pro|Final Cut Pro:final cut|DaVinci Resolve:davinci,resolve|After Effects|Photoshop|Illustrator|Figma|Video editing:video editor,video editing,film editor,offline edit,offline editor|Online editing:online editor,online edit,conform,conforming|Colour grading:colour grading,color grading,colourist,colorist,colour correction,color correction,baselight|Flame:~Flame|Assistant editing:assistant editor,edit assistant,syncing|Dailies:dailies,rushes|Deliverables:deliverables,~DCP,~IMF,mastering|Quality control:quality control,~QC|Post-production:post-production,post production,postproduction|Subtitling and dubbing:subtitling,subtitles,captioning,dubbing,localisation,localization|Trailers and promos:trailer,trailers,promos,promo',
  'Camera and lighting': 'Camera operating:camera operator,camera operating,self-shooting,shooter|Cinematography:cinematography,cinematographer,director of photography,~DOP|Camera assisting:focus puller,1st ac,2nd ac,camera assistant|~DIT:~DIT,digital imaging technician|ARRI|RED cameras:~RED camera,~RED Komodo|Sony cameras:~FX6,~FX9,~FS7,sony venice|Set lighting:gaffer,lighting technician,lighting desk,lighting director|Drone:drone,drones|Live multicamera:multicamera,multi-camera,vision mixer,vision mixing,technical director',
  Sound: 'Pro Tools:pro tools,protools|Sound design:sound design,sound designer|Sound mixing:re-recording mixer,dubbing mixer,sound mixer,audio mixing,sound mixing|Sound recording:sound recordist,boom operator,production sound|Dialogue editing:dialogue editing,dialogue editor|Foley|Dolby Atmos:atmos|Music supervision:music supervisor,music supervision,music licensing',
  Production: 'Scheduling:scheduling,schedules,production schedule|Budgeting:budgeting,budgets,budget management,cost reports|Movie Magic|ShotGrid:shotgrid,shotgun,flow production tracking,ftrack|Call sheets:call sheet,call sheets|Production coordination:production coordinator,production coordination|Line producing:line producer,line producing,production manager|Showrunning:showrunner,executive producer|Field producing:field producer,location producer|Live production:live production,live broadcast,live events,live television|Broadcast operations:broadcast operations,master control,playout,~MCR|Bidding:bidding,bids|Vendor management:vendor management,vendors|Health and safety:health and safety,risk assessments|Travel and logistics:logistics,travel arrangements|Asset management:asset management,media asset,~MAM,~DAM|Unscripted:unscripted,reality tv,factual|Scripted:scripted,drama series|Casting:~Casting,casting director,casting producer',
  'Art and costume': 'Art direction:art direction,art director|Production design:production design,production designer|Set building:set construction,set dresser,set decoration,prop maker,props|Costume:costume,costumes,wardrobe|Hair and make-up:make-up artist,makeup artist,hair stylist,prosthetics|Graphic design:graphic design,graphic designer|Locations:location manager,location scouting,locations manager',
  'Story and content': 'Screenwriting:screenwriting,screenwriter,script writing,scriptwriting|Script editing:script editor,script coverage,script notes|Development:development slate,creative development,development executive,development coordinator|Research:archive research,archive producer,story research,researcher|Journalism:journalism,journalist,reporter,newsroom,news gathering|Copywriting:copywriting,copywriter|Commissioning:commissioning,acquisitions,content acquisition|Programming:content programming,programming strategy|Social video:social video,short-form,short form,tiktok,youtube',
  Business: 'Rights and clearances:rights clearance,clearances,rights management,licensing|Distribution:film distribution,content distribution,theatrical distribution,theatrical|Marketing campaigns:campaign management,marketing campaigns,marketing campaign|Publicity:publicity,publicist,press releases|Analytics:analytics,tableau,data analysis|Production accounting:production accounting,production accountant,payroll|Contracts:contracts,contract negotiation|Partnerships:partnerships|Project management|Excel:excel,microsoft office,ms office',
  Technology: 'JavaScript|TypeScript|React|Java|C++:c++|SQL|~AWS:~AWS,amazon web services|Linux|Video streaming:video streaming,streaming technology,transcoding,video encoding|Machine learning:machine learning,generative ai,gen ai|Networking:network engineering,~SMPTE 2110|Systems administration:systems administrator,system administrator,it support',
  'Ways of working': 'Mentoring:mentoring,mentor,coaching|Team leadership:team leadership,lead a team,leading a team,people management|Client communication:client-facing,client facing,client communication,client relationships|Attention to detail|Jira',
};
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Names that are also everyday words count only through their aliases.
const AMBIGUOUS = new Set(['Layout', 'Programming', 'Development', 'Research', 'Casting', 'Locations', 'Contracts', 'Scheduling', 'Flame', 'Karma', 'Previs', 'Dailies', 'Networking', 'Environments', 'Distribution', 'Scripted']);
export const TERMS = Object.entries(LEX).flatMap(([group, line]) => line.split('|').map(t => {
  const [raw, a] = t.split(/:(?=[^/])/), name = raw.replace(/^~/, '');
  const alias = (a ? a.split(',') : [raw]).concat(a && !AMBIGUOUS.has(name) ? raw : []);
  const re = list => list.length ? new RegExp(`(?<![\\w+#])(?:${list.map(esc).join('|')})(?![\\w+#])`, '') : null;
  const cs = alias.filter(x => x[0] === '~').map(x => x.slice(1)), ci = alias.filter(x => x[0] !== '~');
  return { name, group, cs: re(cs), ci: ci.length ? new RegExp(re(ci).source, 'i') : null };
}));
export const hasTerm = (t, text) => !!(t.ci?.test(text) || t.cs?.test(text));
export const findTerms = text => TERMS.filter(t => hasTerm(t, text)).map(t => t.name);
const GROUP = Object.fromEntries(TERMS.map(t => [t.name, t.group]));
// Named tools say more about a match than general working habits.
const weight = n => ({ 'VFX and 3D': 3, Animation: 2.8, 'Editing and post': 2.8, 'Camera and lighting': 2.8, Sound: 2.8, 'Art and costume': 2.6, Production: 2.2, 'Story and content': 2.2, Technology: 2, Business: 1.5, 'Ways of working': 0.7 }[GROUP[n]] || 1);

// Order matters: the first match names the department a job is listed under.
const FAMILIES = {
  business: /\b(account (executive|manager|director|coordinator)|customer success|sales|counsel|finance|financial|accounting|marketing|payroll|recruit\w*|partnerships?|human resources|hr|licensing|merchandis\w+|compliance|legal|publicity|ad ops)\b/i,
  vfx: /\b(vfx|visual effects|composit(or|ors|ing|eur)|nuke|roto|paint artist|matchmove|tracking|lighting (artist|td|supervisor|lead|technical)|look ?dev|fx (artist|td|supervisor|lead)|cg|cgi|3d|modell?er|modell?ing|textur\w+|rigg\w+|groom\w*|matte|environment (artist|generalist)|houdini|pipeline|previs|creature|mmra|generalist|technical director|\btd\b|virtual production|digital artist|render|lighter|scene assembly|éclairag\w+|modélis\w+|unreal engine artist)(?![\p{L}])/iu,
  animation: /\b(animat\w+|storyboard|layout artist|character design\w*|concept artist|motion (graphics|design\w*)|stop.motion|background artist)\b/i,
  post: /\b(editor|editing|edit assistant|post.production|post (producer|supervisor|coordinator)|colou?rist|online|avid|conform|dailies|mastering|localization|localisation|dubbing|subtitl\w+)\b/i,
  camera: /\b(camera|cinematograph\w+|director of photography|dop|dit|gaffer|photograph\w+|videograph\w+|grip|lighting (technician|director|designer|operator)|shooter)\b/i,
  sound: /\b(audio|sound|music|composer|mixer|foley)\b/i,
  art: /\b(art director|production designer|set (designer|dresser)|costume|wardrobe|make.?up|props?|graphic design\w*|creative director|designer|illustrator|artist)\b/i,
  story: /\b(writer|script\w*|story|development (executive|coordinator|producer|assistant)|creative development|journalist|reporter|anchor|meteorologist|news|researcher|casting|correspondent)\b/i,
  production: /\b(producer|production|showrunner|runner|director of photography|broadcast|studio (manager|operations)|stage|master control|playout|coordinator, content|floor manager|assistant director|livestream|on.air)\b/i,
  tech: /\b(engineer\w*|developer|software|data (scientist|analyst|engineer)|it support|systems?|devops|architect|technolog\w+|security|qa)\b/i,
};
export const DEPARTMENTS = { vfx: 'VFX and 3D', animation: 'Animation', post: 'Editing and post', camera: 'Camera and lighting', sound: 'Sound', art: 'Art and design', story: 'Story and news', production: 'Production', tech: 'Technology', business: 'Business and other' };
/** `unit` is the employer's own department name, used when the title alone does not say. */
export const department = (title, unit = '') => Object.keys(FAMILIES).find(f => FAMILIES[f].test(title)) || Object.keys(FAMILIES).find(f => FAMILIES[f].test(unit)) || 'business';
// Everything made on screen or behind the camera, without office and software jobs.
export const isCraft = d => d !== 'business' && d !== 'tech';
export const families = t => Object.keys(FAMILIES).filter(f => FAMILIES[f].test(t));
const STOP = new Set('a an and the of for in at to with film tv television freelance temporary senior junior lead principal staff mid level associate remote hybrid contract permanent full time i ii iii uk us'.split(' '));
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
  else if (job.countries?.includes(p.search.country) || at((COUNTRY[p.search.country] || '').split('|').filter(Boolean))) place = 7;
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


// ---------- places
const names = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(['en'], { type: 'region' }) : null;
const SHORT = { us: 'US', gb: 'UK', ae: 'UAE', kr: 'South Korea', cz: 'Czechia', hk: 'Hong Kong', tr: 'Turkey' };
export const countryName = c => SHORT[c] || names?.of(c.toUpperCase()) || c.toUpperCase();
const ISO = 'ae ar at au ba be bg br by ca ch cl cn co cr cy cz de dk ee eg es fi fr gb ge gr hk hr hu id ie il in is it jo jp ke kr kz lt lu lv ma md me mk mt mx my ng nl no nz pe ph pk pl pt ro rs ru sa se sg si sk th tn tr tw ua us uy vn za'.split(' ');
const PLACE = new Map(ISO.map(c => [(names?.of(c.toUpperCase()) || c).toLowerCase(), c]));
for (const [c, l] of Object.entries({
  us: 'us|usa|u.s.|u.s|united states|united states of america', gb: 'uk|u.k.|united kingdom|great britain|england|scotland|wales|northern ireland', ae: 'uae|united arab emirates', kr: 'korea|south korea|republic of korea', cz: 'czech republic|czechia', tr: 'turkey|türkiye', sa: 'ksa|saudi arabia', hk: 'hong kong', nl: 'the netherlands|netherlands|holland', vn: 'vietnam|viet nam', cn: 'mainland china|china',
})) for (const n of l.split('|')) PLACE.set(n, c);
// Used only when no country is named.
const INSIDE = new Map();
for (const [c, l] of Object.entries({
  us: 'alabama|alaska|arizona|arkansas|california|colorado|connecticut|delaware|florida|georgia|hawaii|idaho|illinois|indiana|iowa|kansas|kentucky|louisiana|maine|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new hampshire|new jersey|new mexico|new york|north carolina|north dakota|ohio|oklahoma|oregon|pennsylvania|rhode island|south carolina|south dakota|tennessee|texas|utah|vermont|virginia|washington|west virginia|wisconsin|wyoming|san francisco bay area|bay area|san francisco|los angeles|new york city|seattle|bellevue|austin|boston|chicago|san diego|san mateo|novato|carlsbad|sparks|las vegas|irvine|culver city|sunnyvale|santa monica|cary|burbank|palo alto|palo alto hq|los gatos|glendale|orlando|hollywood|atlanta|nashville',
  ca: 'british columbia|ontario|quebec|québec|alberta|nova scotia|manitoba|saskatchewan|new brunswick|montreal|montréal|vancouver|toronto|quebec city|burnaby|edmonton|halifax|ottawa|waterloo',
  gb: 'london|guildford|brighton|manchester|leeds|edinburgh|glasgow|dundee|cambridge|oxford|leamington spa|liverpool|newcastle|sheffield|nottingham|birmingham|bristol', de: 'berlin|hamburg|munich|münchen|frankfurt|cologne|köln|düsseldorf', fr: 'paris|lyon|montpellier|bordeaux|annecy', es: 'barcelona|madrid|seville|malaga|málaga', pl: 'warsaw|krakow|kraków|wroclaw|wrocław', fi: 'helsinki|espoo', se: 'stockholm|malmö|malmo|gothenburg', nl: 'amsterdam|utrecht|rotterdam', ie: 'dublin|cork', it: 'milan|rome', cn: 'shanghai|beijing|guangzhou|shenzhen|chengdu', jp: 'tokyo|osaka|kyoto', kr: 'seoul', tw: 'taipei|hsinchu', in: 'bangalore|bengaluru|pune|hyderabad|mumbai|gurugram|noida|chennai|delhi', au: 'sydney|melbourne|brisbane|adelaide|perth', ae: 'dubai|abu dhabi', il: 'tel aviv|jerusalem', ro: 'bucharest', bg: 'sofia', ua: 'kyiv|kiev|lviv', pt: 'lisbon|porto', cz: 'prague|brno', mx: 'mexico city', br: 'são paulo|sao paulo', tr: 'istanbul', dk: 'copenhagen', no: 'oslo', be: 'brussels|ghent', at: 'vienna', hu: 'budapest', cy: 'limassol|nicosia', rs: 'belgrade', vn: 'ho chi minh city|hanoi', my: 'kuala lumpur',
})) for (const n of l.split('|')) if (n) INSIDE.set(n, c);
const STATES = new Set('al ak az ar ca co ct de fl ga hi id il in ia ks ky la me md ma mi mn ms mo mt ne nv nh nj nm ny nc nd oh ok or pa ri sc sd tn tx ut vt va wa wv wi wy dc'.split(' ')), PROVINCES = new Set('bc on qc ab ns mb sk nb'.split(' '));

/** "US - Culver City, California, United States" becomes { codes: ['us'], label: 'Culver City, US' }. `iso` means a trailing two-letter code is always a country; `first` puts that country's places first. */
export function readPlace(location, iso = false, first = '') {
  const parts = String(location || '').replace(/, XX\b/g, '').split(/;|\||\bor\b| & /).map(seg => {
    const toks = seg.replace(/[()]/g, ',').split(/,|\s[-–]\s|\//).map(t => t.trim()).filter(t => t && !/^republic of$/i.test(t)), low = toks.map(t => t.toLowerCase());
    // "Georgia" beside a US city or on its own is the state; the country always comes with Tbilisi or Batumi.
    const named = t => t === 'georgia' && !low.some(x => /tbilisi|batumi/.test(x)) ? null : PLACE.get(t);
    let code = low.map(named).find(Boolean) || low.map(t => iso && t.length === 2 && ISO.includes(t) ? t : null).find(Boolean) || low.map(t => INSIDE.get(t)).find(Boolean);
    const two = low.length > 1 ? low.at(-1) : '';
    if (!code && two.length === 2) code = PROVINCES.has(two) ? 'ca' : STATES.has(two) ? 'us' : ISO.includes(two) ? two : null;
    if (!code) code = /\bU\.?S\.?\b/.test(seg) ? 'us' : /\bcanada\b/i.test(seg) ? 'ca' : null;
    const remote = low.some(t => /\bremote\b/.test(t)), city = toks.find((t, i) => !named(low[i]) && !/^[A-Z]{2}$/.test(t) && !/\bremote\b|^(hybrid|anywhere)$/i.test(t));
    return { code, label: [remote && 'Remote', city, code && countryName(code)].filter((x, i, a) => x && a.indexOf(x) === i).join(', ') || seg.trim() };
  }).filter(p => p.label);
  if (first) parts.sort((a, b) => (b.code === first) - (a.code === first));
  const labels = [...new Set(parts.map(p => p.label))];
  return { codes: [...new Set(parts.map(p => p.code).filter(Boolean))], label: labels.length > 1 ? `${labels[0]} +${labels.length - 1}` : labels[0] || '' };
}

// ---------- skill gaps
const NICE = /\b(nice[- ]to[- ]haves?|bonus|pluses|a plus|preferred|desirable|desired|advantage(ous)?|ideally|extra credit)\b/i, MUST = /\b(requirements?|required|must|qualifications?|essential|minimum|what you.ll (need|bring)|what we.re looking for|you have|you bring|who you are|about you)\b/i;
/** Every skill the posting asks for: whether you show it, how firmly it is asked for, and the line that asks. */
export function skillCheck(title, description, terms, have) {
  const lines = []; let section = '';
  for (const raw of description.split('\n')) {
    const l = raw.trim(); if (!l) continue;
    const bullet = /^[-•*·]/.test(l), heading = !bullet && l.length < 80 && !/[.!;,]$/.test(l) && (/[:?]$/.test(l) || l.split(' ').length <= 8);
    if (heading) section = NICE.test(l) ? 'nice' : MUST.test(l) ? 'must' : /^skills:/i.test(l) ? section : '';
    if (/^skills: /i.test(l)) { lines.push({ s: l, kind: 'must', tag: true }); continue; }
    for (const s of l.replace(/^[-•*·]\s*/, '').split(/(?<=[.!?;])\s+(?=[A-Z])/)) lines.push({ s, kind: NICE.test(s) ? 'nice' : section === 'nice' ? 'nice' : section === 'must' || /\b(must|required)\b/i.test(s) ? 'must' : '', heading });
  }
  const order = { must: 0, '': 1, nice: 2 };
  return terms.map(name => {
    const t = TERMS.find(x => x.name === name), hits = t ? lines.filter(l => hasTerm(t, l.s)) : [], inTitle = !!t && hasTerm(t, title);
    const kind = inTitle ? 'must' : hits.map(l => l.kind).sort((a, b) => order[a] - order[b])[0] || '';
    const q = hits.filter(l => !l.tag && !l.heading).sort((a, b) => order[a.kind] - order[b.kind])[0]?.s || '';
    return { name, have: have.has(name), kind, inTitle, quote: q.length > 190 ? around(q, t) : q };
  }).sort((a, b) => order[a.kind] - order[b.kind] || weight(b.name) - weight(a.name));
}
function around(s, t) { const i = (t.ci?.exec(s) || t.cs?.exec(s))?.index || 0, a = Math.max(0, s.lastIndexOf(' ', Math.max(0, i - 80))), b = s.indexOf(' ', i + 95); return `${a ? '…' : ''}${s.slice(a, b < 0 ? undefined : b).trim()}${b < 0 ? '' : '…'}`; }
