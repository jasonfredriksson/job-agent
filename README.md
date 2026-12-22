# job-agent

Finds remote QA roles, scores them against your resume, tailors a resume and cover note per job, pre-fills the application form, and **stops before submitting**. You review and click submit.

## Setup (once)

1. Node 20+ and the Claude Code CLI (`claude`) logged in with **your personal account**, not an employer's. Check: `echo hi | claude -p`
2. `npm install`
3. `npx playwright install chromium`
4. Open `constants.json` and replace every `TODO` (notice period, salary range, work authorization). A field left as `TODO` or `ASK` is never typed into a form. It is left blank for you.
5. Export your resume as PDF to `data/Jason_Fredriksson_Resume.pdf` (path set in `constants.json`).
6. Optional: add company slugs under `search.ashby`, `search.greenhouse`, `search.lever`. The slug is the part of the careers URL, for example `jobs.ashbyhq.com/Solvd` has slug `Solvd`.

`constants.json` is gitignored. It is your env file. `config/constants.example.json` is the safe template.

## Daily loop

```
npm run discover            # pulls public job boards, applies the cheap rule filter (no LLM tokens)
npm run score -- --limit 15 # one fresh headless Claude session per job, JSON score + red flags
npm run list                # shows jobs above llm.minScore, best first
npm run tailor -- <id>      # out/<id>/resume.md, cover-note.md, changes.md, check-new-terms.txt
npm run pdf -- <id>         # out/<id>/resume.pdf
npm run prefill -- <id>     # opens the form, fills it, lists what it could not answer, waits for you
```

Read `changes.md` and `check-new-terms.txt` before sending anything. The second file lists capitalised terms that appear in the tailored text but not in your master resume, so an invented skill is easy to spot.

## Safety rules built in

- Never clicks submit. After pre-filling, it waits for you: `a` = applied, `s` = skipped, Enter = leave as is.
- Unknown, TODO or ASK answers are left blank. Sponsorship is `No` only for EU-region jobs. Other regions default to `ASK`.
- Radio buttons, checkboxes and free-text essay questions are always left for you.
- If a CAPTCHA or bot check appears, it stops and waits for you to complete it. It does not try to solve it or work around it.
- Only uses public job-board endpoints and your own form data. No LinkedIn automation.
- Tailoring may only reorder, trim and re-emphasise facts already in `data/master-resume.md`.

## Cost control

- Rule filter first, LLM second. The model only sees jobs that passed the filter.
- Every score and tailor call is a separate headless session (`claude -p`), so context never piles up.
- To use a cheaper model for scoring, set `llm.model` in `constants.json` (for example `"haiku"`). Try 10 jobs and check your usage before scaling up.
- Remotive asks API users to stay modest, so don't run `discover` more than a few times a day.

## What is tested and what is not

- Tested here: filter rules, region guess, answer mapping (including TODO and ASK handling), the new-terms check, markdown rendering, TypeScript compile (`npm test`, `npm run typecheck`).
- **Not tested here:** the live job-board calls, the `claude -p` calls and the Playwright form-filling and PDF rendering. This workspace has no access to those sites or to a browser download. Expect to adjust field matching on the first real forms. Start with `npm run discover`, then `prefill` on one job you actually want.
