import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { ask } from "./llm.js";
import { outDir } from "./tailor.js";
import type { Constants, Job } from "./types.js";

/** Derive the company's public website from the ATS job URL or company name. */
function inferWebsite(job: Job): string | null {
  const ats = [
    /jobs\.ashbyhq\.com\/([^/?#]+)/,
    /job-boards\.greenhouse\.io\/([^/?#]+)/,
    /boards\.greenhouse\.io\/([^/?#]+)/,
    /jobs\.lever\.co\/([^/?#]+)/,
  ];
  for (const p of ats) {
    const m = (job.url + " " + job.applyUrl).match(p);
    if (m) return `https://${m[1].toLowerCase().replace(/[^a-z0-9-]/g, "")}.com`;
  }
  if (job.company) return `https://${job.company.toLowerCase().replace(/[^a-z0-9]/g, "")}.com`;
  return null;
}

interface ProbeData {
  url: string;
  loadMs: number;
  consoleErrors: string[];
  failedRequests: { url: string; status: number }[];
  missingAlt: number;
  brokenLinks: { href: string; status: number }[];
}

async function collect(url: string): Promise<ProbeData> {
  const browser = await chromium.launch({ headless: true });
  const data: ProbeData = { url, loadMs: 0, consoleErrors: [], failedRequests: [], missingAlt: 0, brokenLinks: [] };
  try {
    const page = await browser.newPage();
    page.on("console", (msg) => { if (msg.type() === "error") data.consoleErrors.push(msg.text().slice(0, 200)); });
    page.on("response", (res) => {
      const s = res.status();
      if (s >= 400) data.failedRequests.push({ url: res.url().slice(0, 120), status: s });
    });

    const t0 = Date.now();
    await page.goto(url, { waitUntil: "networkidle", timeout: 30000 }).catch(() => {});
    data.loadMs = Date.now() - t0;

    // Count images missing alt text
    data.missingAlt = await page.evaluate(() =>
      Array.from(document.querySelectorAll("img")).filter((img) => !img.getAttribute("alt")).length
    );

    // Sample up to 20 internal links and check status codes
    const links: string[] = await page.evaluate((origin) =>
      [...new Set(Array.from(document.querySelectorAll("a[href]"))
        .map((a) => (a as HTMLAnchorElement).href)
        .filter((h) => h.startsWith(origin) && !h.includes("#"))
      )].slice(0, 20),
      new URL(url).origin
    );
    for (const link of links.slice(0, 10)) {
      try {
        const res = await page.request.get(link, { timeout: 5000 });
        if (res.status() >= 400) data.brokenLinks.push({ href: link.slice(0, 120), status: res.status() });
      } catch { /* network error on that link */ }
    }
  } finally {
    await browser.close();
  }
  return data;
}

/**
 * Visits the company's public website, collects real issues, and asks Claude to
 * summarise them into cover-letter-ready findings. Writes out/<id>/probe-findings.md.
 */
export async function probe(job: Job, c: Constants): Promise<string> {
  const website = inferWebsite(job);
  if (!website) throw new Error(`Cannot infer company website for ${job.company}. Set it manually in the job record.`);

  console.log(`Probing ${website} …`);
  const data = await collect(website);

  const summary = JSON.stringify({
    pageLoadMs: data.loadMs,
    jsConsoleErrors: data.consoleErrors.slice(0, 10),
    failedNetworkRequests: data.failedRequests.slice(0, 15),
    imagesWithoutAltText: data.missingAlt,
    brokenInternalLinks: data.brokenLinks,
  }, null, 2);

  const prompt = `You are a senior QA engineer reviewing a quick automated probe of ${job.company}'s public website (${website}).

RAW PROBE DATA:
${summary}

The job being applied to is: ${job.title} at ${job.company}.

Write 3–5 concise, specific findings from this data that would be impressive to mention in a cover letter.
Each finding must be real (supported by the data above) — do not invent issues.
Format each as:
- **Finding title** — one sentence description of the issue and why it matters.

If the data shows no meaningful issues, write a single line: "No significant issues found in this probe run."
Keep the whole response under 200 words.`;

  const findings = await ask(prompt, c.llm);

  const md = `# Probe findings — ${job.company}\n\nWebsite: ${website}\nProbed: ${new Date().toISOString().slice(0, 10)}\nLoad time: ${data.loadMs}ms | Console errors: ${data.consoleErrors.length} | Failed requests: ${data.failedRequests.length} | Broken links: ${data.brokenLinks.length} | Images without alt: ${data.missingAlt}\n\n## Findings\n\n${findings}\n\n## Raw data\n\n\`\`\`json\n${summary}\n\`\`\`\n`;

  const dir = outDir(job);
  mkdirSync(dir, { recursive: true });
  const outFile = `${dir}/probe-findings.md`;
  writeFileSync(outFile, md);
  console.log(`\nFindings written to ${outFile}`);
  console.log("\n" + findings);
  return outFile;
}
