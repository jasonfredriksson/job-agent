import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Constants } from "./types.js";

export function loadConstants(): Constants {
  const p = resolve(process.env.JOB_AGENT_CONSTANTS ?? "constants.json");
  if (!existsSync(p)) {
    throw new Error(`Missing ${p}. Copy config/constants.example.json to constants.json and fill it in.`);
  }
  const c = JSON.parse(readFileSync(p, "utf8")) as Constants;
  if (!c.profile?.email) throw new Error("constants.json: profile.email is required");
  return c;
}

export function saveConstants(c: Constants): void {
  const p = resolve(process.env.JOB_AGENT_CONSTANTS ?? "constants.json");
  writeFileSync(p, JSON.stringify(c, null, 2));
}

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
