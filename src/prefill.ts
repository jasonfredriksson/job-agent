import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import readline from "node:readline/promises";
import { chromium, type Page } from "playwright";
import { resolveAnswer } from "./answers.js";
import { logApplication } from "./store.js";
import { outDir } from "./tailor.js";
import type { Constants, Job } from "./types.js";

interface Field {
  n: number;
  tag: string;
  type: string;
  label: string;
  required: boolean;
}

/** Tags every fillable control with data-ja and returns its label, so we can fill by label text. */
async function collectFields(page: Page): Promise<Field[]> {
  return page.evaluate(() => {
    const out: any[] = [];
    let n = 0;
    const els = document.querySelectorAll<HTMLElement>("input, textarea, select");
    els.forEach((el: any) => {
      const type = (el.getAttribute("type") || el.tagName).toLowerCase();
      if (["hidden", "submit", "button", "checkbox", "radio", "image", "reset"].includes(type)) return;
      const rect = el.getBoundingClientRect();
      if (type !== "file" && (rect.width === 0 || rect.height === 0)) return;
      let label = el.getAttribute("aria-label") || "";
      if (!label && el.labels && el.labels[0]) label = el.labels[0].innerText;
      if (!label) {
        const by = el.getAttribute("aria-labelledby");
        if (by) label = by.split(" ").map((id: string) => document.getElementById(id)?.innerText ?? "").join(" ");
      }
      if (!label) label = el.getAttribute("placeholder") || el.getAttribute("name") || "";
      el.setAttribute("data-ja", String(n));
      out.push({ n, tag: el.tagName.toLowerCase(), type, label: label.replace(/\s+/g, " ").trim(), required: !!el.required || el.getAttribute("aria-required") === "true" });
      n++;
    });
    return out;
  });
}

/** Detects a visible bot check. We never try to solve or bypass one: the human does it. */
export async function challengePresent(page: Page): Promise<boolean> {
  const frames = page.frames().map((f) => f.url()).join(" ");
  if (/recaptcha|hcaptcha|turnstile|challenges\.cloudflare/i.test(frames)) return true;
  const text = (await page.locator("body").innerText().catch(() => "")).slice(0, 4000);
  return /verify (that )?you are (a )?human|are you a robot|unusual traffic|checking your browser/i.test(text);
}

/**
 * Opens the application form in a visible browser, fills what constants.json can answer,
 * lists what it could not, and then STOPS. It never clicks submit. You review and submit.
 */
export async function prefill(job: Job, c: Constants): Promise<"applied" | "skipped" | "left"> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const browser = await chromium.launch({ headless: false });
  try {
    const page = await (await browser.newContext()).newPage();
    await page.goto(job.applyUrl, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2000);

    if (await challengePresent(page)) {
      await rl.question("A bot check is showing. Complete it yourself in the browser, then press Enter... ");
    }

    const dir = outDir(job);
    const tailoredPdf = join(dir, "resume.pdf");
    const resumePdf = existsSync(tailoredPdf) ? tailoredPdf : c.files.defaultResumePdf;

    const fields = await collectFields(page);
    const filled: string[] = [];
    const needsHuman: string[] = [];

    for (const f of fields) {
      const loc = page.locator(`[data-ja="${f.n}"]`);
      const label = f.label || "(no label)";
      try {
        if (f.type === "file") {
          if (/resume|cv/i.test(label) && existsSync(resumePdf)) {
            await loc.setInputFiles(resolve(resumePdf));
            filled.push(`${label} <- ${resumePdf}`);
          } else {
            needsHuman.push(`${label} (file upload)`);
          }
          continue;
        }
        const ans = resolveAnswer(label, job, c);
        if (ans.value === null) {
          if (f.required) needsHuman.push(`${label} [${ans.why}]`);
          continue;
        }
        if (f.tag === "select") await loc.selectOption({ label: ans.value });
        else await loc.fill(ans.value);
        filled.push(`${label} <- ${ans.value.length > 50 ? ans.value.slice(0, 47) + "..." : ans.value}`);
      } catch {
        needsHuman.push(`${label} (could not fill automatically)`);
      }
    }

    console.log(`\nFilled (${filled.length}):`);
    filled.forEach((x) => console.log("  + " + x));
    console.log(`\nNeeds you (${needsHuman.length}):`);
    needsHuman.forEach((x) => console.log("  ! " + x));
    console.log("\nRadio buttons, checkboxes and custom questions are always left for you.");
    console.log("Review the form in the browser and submit it yourself if it looks right.");

    const ans = (await rl.question("\nWhen done type  a = applied, s = skipped, Enter = leave as is: ")).trim().toLowerCase();
    if (ans === "a") {
      logApplication(job, "applied");
      return "applied";
    }
    if (ans === "s") {
      logApplication(job, "skipped");
      return "skipped";
    }
    return "left";
  } finally {
    rl.close();
    await browser.close();
  }
}
