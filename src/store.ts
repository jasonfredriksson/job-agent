import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { Job } from "./types.js";

const JOBS_FILE = "data/jobs.json";
const LOG_FILE = "data/applications.csv";

export function loadJobs(): Job[] {
  return existsSync(JOBS_FILE) ? (JSON.parse(readFileSync(JOBS_FILE, "utf8")) as Job[]) : [];
}

export function saveJobs(jobs: Job[]): void {
  mkdirSync(dirname(JOBS_FILE), { recursive: true });
  writeFileSync(JOBS_FILE, JSON.stringify(jobs, null, 2));
}

/** Adds jobs we haven't seen; never overwrites the status of existing ones. */
export function mergeJobs(existing: Job[], incoming: Job[]): { jobs: Job[]; added: number } {
  const seen = new Set(existing.map((j) => j.id));
  const fresh = incoming.filter((j) => !seen.has(j.id));
  return { jobs: [...existing, ...fresh], added: fresh.length };
}

export function logApplication(job: Job, outcome: string): void {
  mkdirSync(dirname(LOG_FILE), { recursive: true });
  if (!existsSync(LOG_FILE)) writeFileSync(LOG_FILE, "date,company,title,outcome,url\n");
  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
  appendFileSync(LOG_FILE, [new Date().toISOString(), job.company, job.title, outcome, job.url].map(esc).join(",") + "\n");
}

export function findJob(jobs: Job[], idOrPrefix: string): Job {
  const matches = jobs.filter((j) => j.id === idOrPrefix || j.id.startsWith(idOrPrefix));
  if (matches.length !== 1) throw new Error(`Job id "${idOrPrefix}" matched ${matches.length} jobs. Use \`npm run list\` to see ids.`);
  return matches[0];
}
