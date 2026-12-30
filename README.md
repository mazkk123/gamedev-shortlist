# Gamedev shortlist

Finds game developer jobs, ranks them against your CV, and helps you tailor a CV, cover letter and email for each one.

- `desktop/` runs on your own computer. It can also fill in application forms and send email, always after you confirm. See `desktop/README.md`.
- `phone/` (games) and `film/` (film and TV) are iPhone-first pages. They run two ways from the same code: as private Claude artifacts, where Claude writes the drafts, and as the public website below.
- `site/` turns both into a website for GitHub Pages.

## The website

`.github/workflows/site.yml` collects jobs every morning and publishes to GitHub Pages. To turn it on, open Settings, Pages, and set Source to GitHub Actions. Then run the Site workflow from the Actions tab.

- CVs, letters and applications stay in the visitor's browser. Nothing is uploaded.
- The site lists each job's title, employer, place and skills. Full descriptions load from the employer's own job system when a job is opened.
- There is no AI on the website, so drafts only reorder what the CV already says.

## Collecting jobs by hand

    node phone/feed/feed.mjs
    node film/feed/feed.mjs
    node site/build.mjs

This writes `phone/data/`, `film/data/` and `_site/`. They are left out of this repository because the postings belong to the sites they came from. For the Claude artifact version, set `REFRESH_TASK` in `app.js` to the id of your own scheduled task.

The Inter font is included under its own licence, in each page's `fonts/` folder.
