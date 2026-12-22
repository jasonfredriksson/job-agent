import { readFileSync } from "node:fs";
import { loadConstants, saveConstants, sleep } from "./config.js";
import { passesFilter } from "./filter.js";
import { prefill } from "./prefill.js";
import { scoreJob } from "./score.js";
import { probe } from "./probe.js";
import { extractAtsSlug, fetchAshby, fetchGreenhouse, fetchHimalayas, fetchJobicy, fetchLever, fetchRemoteOK, fetchRemotive } from "./sources.js";
import { findJob, loadJobs, logApplication, mergeJobs, saveJobs } from "./store.js";
import { renderPdf, tailor } from "./tailor.js";
import type { Job } from "./types.js";

const [cmd, ...rest] = process.argv.slice(2);
const flag = (name: string, fallback: number): number => {
  const i = rest.indexOf(`--${name}`);
  return i >= 0 ? Number(rest[i + 1]) : fallback;
};

async function discover(): Promise<void> {
  const c = loadConstants();
  const s = c.search;
  const jobs: Job[] = [];
  const tasks: [string, () => Promise<Job[]>][] = [
    ...s.ashby.map((x): [string, () => Promise<Job[]>] => [`ashby:${x}`, () => fetchAshby(x)]),
    ...s.greenhouse.map((x): [string, () => Promise<Job[]>] => [`greenhouse:${x}`, () => fetchGreenhouse(x)]),
    ...s.lever.map((x): [string, () => Promise<Job[]>] => [`lever:${x}`, () => fetchLever(x)]),
    ...(s.remotive ? [["remotive", () => fetchRemotive()] as [string, () => Promise<Job[]>]] : []),
    ...(s.remoteok ? [["remoteok", () => fetchRemoteOK()] as [string, () => Promise<Job[]>]] : []),
    ...(s.himalayas ? [["himalayas", () => fetchHimalayas()] as [string, () => Promise<Job[]>]] : []),
    ...(s.jobicy ? [["jobicy", () => fetchJobicy()] as [string, () => Promise<Job[]>]] : []),
  ];
  for (const [name, run] of tasks) {
    try {
      const got = await run();
      console.log(`${name}: ${got.length} postings`);
      jobs.push(...got);
    } catch (e) {
      console.error(`${name}: failed (${(e as Error).message})`);
    }
    await sleep(c.politeDelayMs);
  }
  // Auto-discover ATS slugs from generic board results and fetch their full boards
  const knownAshby = new Set(s.ashby.map(x => x.toLowerCase()));
  const knownGreenhouse = new Set(s.greenhouse.map((x: string) => x.toLowerCase()));
  const knownLever = new Set(s.lever.map((x: string) => x.toLowerCase()));
  // Keep original-case arrays for saving back
  const ashbyArr = [...s.ashby];
  const greenhouseArr = [...s.greenhouse];
  const leverArr = [...s.lever];
  let autoDiscovered = 0;
  for (const j of jobs) {
    for (const url of [j.url, j.applyUrl]) {
      const hit = url ? extractAtsSlug(url) : null;
      if (!hit) continue;
      const known = hit.type === "ashby" ? knownAshby : hit.type === "greenhouse" ? knownGreenhouse : knownLever;
      if (known.has(hit.slug.toLowerCase())) continue;
      known.add(hit.slug.toLowerCase());
      const arr = hit.type === "ashby" ? ashbyArr : hit.type === "greenhouse" ? greenhouseArr : leverArr;
      arr.push(hit.slug);
      const fetcher = hit.type === "ashby" ? fetchAshby : hit.type === "greenhouse" ? fetchGreenhouse : fetchLever;
      try {
        const got = await fetcher(hit.slug);
        console.log(`  auto:${hit.type}:${hit.slug}: ${got.length} postings`);
        jobs.push(...got);
        autoDiscovered++;
      } catch { /* board may be private or defunct */ }
      await sleep(c.politeDelayMs);
    }
  }
  if (autoDiscovered > 0) {
    c.search.ashby = ashbyArr;
    c.search.greenhouse = greenhouseArr;
    c.search.lever = leverArr;
    saveConstants(c);
    console.log(`  Saved ${autoDiscovered} new ATS slug(s) to constants.json`);
  }

  for (const j of jobs) {
    const r = passesFilter(j, s);
    if (!r.ok) {
      j.status = "filtered_out";
      j.filterReason = r.reason;
    }
  }
  const { jobs: all, added } = mergeJobs(loadJobs(), jobs);
  saveJobs(all);
  const fresh = all.filter((j) => j.status === "new").length;
  console.log(`\n${added} new postings stored. ${fresh} waiting to be scored. Next: npm run score`);
}

async function score(): Promise<void> {
  const c = loadConstants();
  const master = readFileSync(c.files.masterResume, "utf8");
  const jobs = loadJobs();
  const todo = jobs.filter((j) => j.status === "new").slice(0, flag("limit", 15));
  console.log(`Scoring ${todo.length} jobs (each in its own fresh session)...`);
  for (const j of todo) {
    try {
      const r = await scoreJob(j, master, c);
      Object.assign(j, { score: r.score, scoreNotes: r.notes, redFlags: r.redFlags, status: "scored" });
      console.log(`${String(r.score).padStart(3)}  ${j.company} - ${j.title}`);
    } catch (e) {
      console.error(`failed: ${j.company} - ${j.title} (${(e as Error).message})`);
    }
    saveJobs(jobs);
  }
}

function list(): void {
  const c = loadConstants();
  const min = flag("min", c.llm.minScore);
  const rows = loadJobs()
    .filter((j) => j.score !== undefined && j.score >= min && j.status !== "applied" && j.status !== "skipped")
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  if (!rows.length) return console.log(`Nothing scored >= ${min}. Run discover and score first.`);
  for (const j of rows) {
    console.log(`\n[${j.score}] ${j.company} - ${j.title}  (${j.status})\n  id: ${j.id}\n  ${j.location}\n  ${j.scoreNotes}`);
    if (j.redFlags?.length) console.log(`  flags: ${j.redFlags.join(" | ")}`);
    console.log(`  ${j.url}`);
  }
}

async function main(): Promise<void> {
  switch (cmd) {
    case "discover":
      return discover();
    case "score":
      return score();
    case "list":
      return list();
    case "tailor": {
      const c = loadConstants();
      const jobs = loadJobs();
      const job = findJob(jobs, rest[0] ?? "");
      const { dir, warnings } = await tailor(job, c);
      job.status = "tailored";
      saveJobs(jobs);
      console.log(`Written to ${dir}/ (resume.md, cover-note.md, changes.md)`);
      console.log(warnings.length ? `CHECK these terms are not in your master resume:\n  ${warnings.join(", ")}` : "No new terms found vs the master resume.");
      console.log("Read changes.md, then: npm run pdf -- " + job.id);
      return;
    }
    case "pdf": {
      const job = findJob(loadJobs(), rest[0] ?? "");
      console.log("Wrote " + (await renderPdf(job)));
      return;
    }
    case "prefill": {
      const c = loadConstants();
      const jobs = loadJobs();
      const job = findJob(jobs, rest[0] ?? "");
      const outcome = await prefill(job, c);
      if (outcome !== "left") job.status = outcome;
      saveJobs(jobs);
      return;
    }
    case "probe": {
      const c = loadConstants();
      const job = findJob(loadJobs(), rest[0] ?? "");
      await probe(job, c);
      return;
    }
    case "mark": {
      const jobs = loadJobs();
      const job = findJob(jobs, rest[0] ?? "");
      const status = rest[1] === "applied" ? "applied" : "skipped";
      job.status = status;
      logApplication(job, status);
      saveJobs(jobs);
      return;
    }
    default:
      console.log("Commands: discover | score [--limit N] | list [--min N] | tailor <id> | pdf <id> | prefill <id> | probe <id> | mark <id> applied|skipped");
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
