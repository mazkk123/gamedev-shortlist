// Studios whose careers pages run on a hiring system with a public job feed.
// Slugs change when studios switch provider; the Job sites page shows which ones respond.
export const DEFAULT_STUDIOS = [
  ['greenhouse', 'epicgames', 'Epic Games'],
  ['greenhouse', 'riotgames', 'Riot Games'],
  ['greenhouse', 'roblox', 'Roblox'],
  ['greenhouse', 'bungie', 'Bungie'],
  ['greenhouse', 'insomniac', 'Insomniac Games'],
  ['greenhouse', 'sonyinteractiveentertainmentglobal', 'PlayStation Studios'],
  ['greenhouse', 'rockstargames', 'Rockstar Games'],
  ['greenhouse', 'scopely', 'Scopely'],
  ['greenhouse', 'rushdownstudios', 'Rushdown Studios'],
  ['greenhouse', '2k', '2K'],
  ['greenhouse', 'naughtydog', 'Naughty Dog'],
  ['greenhouse', 'gearbox', 'Gearbox'],
  ['greenhouse', 'discord', 'Discord'],
  ['lever', 'kabam', 'Kabam'],
  ['ashby', 'supercell', 'Supercell'],
  ['smartrecruiters', 'Ubisoft2', 'Ubisoft'],
  ['smartrecruiters', 'CDPROJEKTRED', 'CD PROJEKT RED'],
].map(([ats, slug, name]) => ({ ats, slug, name }));

export const careersUrl = s => ({
  greenhouse: `https://job-boards.greenhouse.io/${s.slug}`,
  lever: `https://jobs.lever.co/${s.slug}`,
  ashby: `https://jobs.ashbyhq.com/${s.slug}`,
  smartrecruiters: `https://careers.smartrecruiters.com/${s.slug}`,
}[s.ats]);

/** Work out the feed from a pasted careers link. */
export function studioFromUrl(raw) {
  let u; try { u = new URL(raw); } catch { return null; }
  const seg = u.pathname.split('/').filter(Boolean);
  const h = u.hostname;
  let ats, slug = seg[0];
  if (h.endsWith('greenhouse.io')) { ats = 'greenhouse'; slug = u.searchParams.get('for') || (seg[0] === 'v1' ? seg[2] : seg[0]); }
  else if (h.endsWith('lever.co')) ats = 'lever';
  else if (h.endsWith('ashbyhq.com')) ats = 'ashby';
  else if (h.endsWith('smartrecruiters.com')) ats = 'smartrecruiters';
  if (!ats || !slug || !/^[\w.-]+$/.test(slug)) return null;
  return { ats, slug, name: slug.replace(/[-_]/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) };
}

const e = encodeURIComponent;
const INDEED = { gb: 'uk', us: 'www', ca: 'ca', au: 'au', de: 'de', fr: 'fr', pl: 'pl', nl: 'nl', es: 'es', it: 'it', in: 'in' };
/** Sites opened in the browser, prefilled with the user's search where the URL allows it. */
export function directory({ q, location, country }) {
  return [
    { group: 'Your sites', items: [
      { name: 'LinkedIn Jobs', url: `https://www.linkedin.com/jobs/search/?keywords=${e(q)}&location=${e(location)}&f_TPR=r86400`, note: 'Posted in the last 24 hours', prefilled: true },
      { name: 'Hitmarker', url: 'https://hitmarker.net/jobs', note: 'Games and esports, all disciplines' },
      { name: 'Games Jobs Direct', url: 'https://www.gamesjobsdirect.com/', note: 'Games industry board' },
      { name: 'Aardvark Swift', url: 'https://aswift.com/jobs', note: 'Games recruitment agency' },
      { name: '1001 Games', url: `https://www.google.com/search?q=${e('"1001 Games" careers jobs')}`, note: 'No careers page found, so this opens a web search for one' },
    ] },
    { group: 'General job sites', items: [
      { name: 'Indeed', url: `https://${INDEED[country] || 'www'}.indeed.com/jobs?q=${e(q)}&l=${e(location)}&sort=date`, note: 'Newest first', prefilled: true },
      { name: 'Glassdoor', url: `https://www.glassdoor.com/Job/jobs.htm?sc.keyword=${e(q)}`, note: 'Includes salary reports', prefilled: true },
      { name: 'Google Jobs', url: `https://www.google.com/search?q=${e(`${q} jobs ${location}`.trim())}&udm=8`, note: 'Combines many boards', prefilled: true },
      ...(country === 'gb' ? [{ name: 'Reed', url: `https://www.reed.co.uk/jobs?keywords=${e(q)}&location=${e(location)}`, note: 'UK', prefilled: true }] : []),
      ...(country === 'us' ? [{ name: 'ZipRecruiter', url: `https://www.ziprecruiter.com/jobs-search?search=${e(q)}&location=${e(location)}`, note: 'US', prefilled: true }] : []),
    ] },
    { group: 'More games boards', items: [
      { name: 'Work With Indies', url: 'https://www.workwithindies.com/', note: 'Indie studios, many remote' },
      { name: 'InGame Job', url: 'https://ingamejob.com/en/jobs', note: 'Europe and remote' },
      { name: 'GamesIndustry.biz Jobs', url: 'https://jobs.gamesindustry.biz/', note: 'Trade press board' },
      { name: 'GameDev.net', url: 'https://www.gamedev.net/jobs/', note: 'Developer community board' },
      { name: 'Remote Game Jobs', url: 'https://remotegamejobs.com/', note: 'Remote only' },
      { name: 'GameJobs.co', url: 'https://gamejobs.co/', note: 'Studio postings' },
    ] },
  ];
}
