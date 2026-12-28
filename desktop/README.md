# Gamedev Shortlist

Finds game development jobs every day, ranks them against your CV, tailors your CV and cover letter for each one, and helps you apply. It runs on your own computer.

## Start

1. Install [Node.js](https://nodejs.org) 22.13 or newer.
2. Double-click `Start on Windows.bat` or `Start on Mac.command`. The app opens in your browser.

Or use a terminal in this folder:

       npm install
       npm start

Then open http://localhost:4800 and upload your CV on the Documents page.

To try everything with fictional studios and practice forms first: `npm run demo`, then open http://localhost:4801.

Your documents, settings and keys are kept in `.gamedev-shortlist` in your home folder. The keys are stored unencrypted, readable only by your user account.

## Optional setup

- **Claude**, for properly rewritten drafts. Run `ant auth login` or set `ANTHROPIC_API_KEY` ([ant CLI](https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart)), or paste a key in Settings. It uses Claude Opus 5.6, is billed to your Claude Console account, and requires 30-day data retention. If Claude's safety system declines a request, another Claude model answers it instead.
- **Email**: your mail server and an app password, in Settings.
- **More job sites**: free Adzuna, Reed and JSearch keys, in Settings. JSearch covers LinkedIn, Indeed and Glassdoor postings.
- **Batch apply** uses Chrome or Edge if installed. Otherwise run `npm run setup-browser`.

## Good to know

- The daily refresh happens while the app is running, or as soon as you next start it.
- Sites such as LinkedIn, Hitmarker, Games Jobs Direct and Aardvark Swift are opened in your browser rather than searched automatically. Use Job sites, Add a posting to bring a job in.
- Batch apply never answers visa, diversity or consent questions, and only submits forms you have confirmed. It will not automate LinkedIn, Indeed or Glassdoor.

`npm test` runs the tests.
