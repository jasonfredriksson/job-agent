import { ask, parseJson } from "./llm.js";
import type { Constants, Job } from "./types.js";

interface ScoreReply {
  score: number;
  notes: string;
  redFlags: string[];
}

export async function scoreJob(job: Job, masterResume: string, c: Constants): Promise<ScoreReply> {
  const prompt = `You are screening job postings for a candidate. Be strict and honest.

CANDIDATE RESUME (source of truth):
${masterResume}

CANDIDATE CONSTRAINTS:
- Lives in ${c.profile.city}, ${c.profile.country}. Needs a fully remote role workable from Europe (CET). No sponsorship needed inside the EU.
- Seniority: senior (10+ years). Core: Playwright, TypeScript, CI/CD, k6, AI-assisted/agentic QA.

JOB:
Company: ${job.company}
Title: ${job.title}
Location: ${job.location}
Compensation: ${job.compensation ?? "not stated"}
Description:
${job.description.slice(0, 6000)}

Reply with ONLY a JSON object, no prose:
{"score": <0-100 overall fit>, "notes": "<2 sentences: why>", "redFlags": ["<anything that blocks or worries: location/timezone limits, wrong seniority, missing must-have skill, vague pay, etc>"]}`;
  const reply = parseJson<ScoreReply>(await ask(prompt, c.llm));
  return {
    score: Math.max(0, Math.min(100, Number(reply.score) || 0)),
    notes: String(reply.notes ?? ""),
    redFlags: Array.isArray(reply.redFlags) ? reply.redFlags.map(String) : [],
  };
}
