import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import { newTerms } from "./answers.js";
import { ask } from "./llm.js";
import type { Constants, Job } from "./types.js";

export const outDir = (job: Job): string => join("out", job.id.replace(/[^a-zA-Z0-9_-]+/g, "_"));

const RESUME = "=== RESUME ===";
const COVER = "=== COVER NOTE ===";
const CHANGES = "=== CHANGES ===";

/**
 * Writes a tailored resume and a short cover note into out/<job>/.
 * The model may reorder, trim and re-emphasise facts that already exist in the master resume.
 * It may not add tools, employers, numbers or claims. newTerms() double-checks that afterwards.
 */
export async function tailor(job: Job, c: Constants): Promise<{ dir: string; warnings: string[] }> {
  const master = readFileSync(c.files.masterResume, "utf8");
  const prompt = `You tailor a resume to one job. Truthfulness is the top rule.

RULES
- Use ONLY facts, numbers, tools and employers that appear in the MASTER RESUME. Never invent or inflate anything.
- You may reorder sections and bullets, drop less relevant bullets, and reuse the job's vocabulary ONLY where the master resume already supports it.
- Keep it to two pages worth of content. Keep the same markdown structure and the contact line.
- Tone: factual and modest. No hype words.
- The cover note is 90-130 words, plain, specific to this job, and mentions only real experience from the master resume.

MASTER RESUME:
${master}

JOB
Company: ${job.company}
Title: ${job.title}
Location: ${job.location}
Description:
${job.description.slice(0, 6000)}

Reply in exactly this format and nothing else:
${RESUME}
<the tailored resume in markdown>
${COVER}
<the cover note>
${CHANGES}
<bullet list of what you changed versus the master, so a human can verify>`;

  const reply = await ask(prompt, c.llm);
  const iR = reply.indexOf(RESUME);
  const iC = reply.indexOf(COVER);
  const iX = reply.indexOf(CHANGES);
  if (iR < 0 || iC < 0 || iX < 0) throw new Error("Model reply was not in the expected format; run tailor again.");
  const resume = reply.slice(iR + RESUME.length, iC).trim();
  const cover = reply.slice(iC + COVER.length, iX).trim();
  const changes = reply.slice(iX + CHANGES.length).trim();

  const dir = outDir(job);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "resume.md"), resume + "\n");
  writeFileSync(join(dir, "cover-note.md"), cover + "\n");
  writeFileSync(join(dir, "changes.md"), changes + "\n");

  const warnings = newTerms(master, resume + "\n" + cover);
  writeFileSync(join(dir, "check-new-terms.txt"), warnings.length ? warnings.join("\n") + "\n" : "none\n");
  return { dir, warnings };
}

/** Minimal markdown to HTML, enough for our resume structure. */
export function mdToHtml(md: string): string {
  const inline = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
  const out: string[] = [];
  let inList = false;
  for (const line of md.split("\n")) {
    const bullet = line.match(/^\s*[-*]\s+(.*)/);
    if (bullet) {
      if (!inList) out.push("<ul>");
      inList = true;
      out.push(`<li>${inline(bullet[1])}</li>`);
      continue;
    }
    if (inList) out.push("</ul>");
    inList = false;
    const h = line.match(/^(#{1,3})\s+(.*)/);
    if (h) out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`);
    else if (line.trim()) out.push(`<p>${inline(line)}</p>`);
  }
  if (inList) out.push("</ul>");
  return `<!doctype html><meta charset="utf-8"><style>
    body{font:10.5pt/1.35 -apple-system,Segoe UI,Helvetica,Arial,sans-serif;margin:0;color:#111}
    h1{font-size:19pt;margin:0 0 2px} h2{font-size:12pt;margin:12px 0 4px;border-bottom:1px solid #999;padding-bottom:2px}
    p{margin:3px 0} ul{margin:3px 0 6px 18px;padding:0} li{margin:1px 0}
  </style><body>${out.join("\n")}</body>`;
}

export async function renderPdf(job: Job): Promise<string> {
  const dir = outDir(job);
  const md = readFileSync(join(dir, "resume.md"), "utf8");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent(mdToHtml(md));
    const file = join(dir, "resume.pdf");
    await page.pdf({ path: file, format: "A4", margin: { top: "14mm", bottom: "14mm", left: "15mm", right: "15mm" } });
    return file;
  } finally {
    await browser.close();
  }
}
