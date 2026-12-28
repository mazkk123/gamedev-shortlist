# Gamedev shortlist

Finds game developer jobs, ranks them against your CV, and helps you tailor a CV, cover letter and email for each one.

- `desktop/` runs on your own computer. It can also fill in application forms and send email, always after you confirm. See `desktop/README.md`.
- `phone/` is an iPhone-first page made to run as a private Claude artifact, which provides its storage, drafting and PDF saving. Opened anywhere else, it lists and searches jobs only.

## Collecting jobs for the phone page

With Node 22.13 or later:

    cd phone
    node feed/feed.mjs

This writes `phone/data/`, which is left out of this repository because the postings belong to the sites they came from. To make the page's refresh button work, set `REFRESH_TASK` in `phone/app.js` to the id of your own scheduled task.

The Inter font is included under its own licence, in `phone/fonts/`.
