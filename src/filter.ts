import type { Constants, Job, Region } from "./types.js";

const anyMatch = (patterns: string[], text: string): string | undefined =>
  patterns.find((p) => new RegExp(p, "i").test(text));

/** Cheap rule-based prefilter. Runs before any LLM call so tokens are only spent on plausible jobs. */
export function passesFilter(job: Job, s: Constants["search"]): { ok: boolean; reason?: string } {
  if (s.titleInclude.length && !anyMatch(s.titleInclude, job.title)) return { ok: false, reason: "title not relevant" };
  const bad = anyMatch(s.titleExclude, job.title);
  if (bad) return { ok: false, reason: `title excluded (${bad})` };

  const loc = job.location;
  const deny = anyMatch(s.locationDeny, loc);
  if (deny) return { ok: false, reason: `location denied (${deny})` };
  // Generic boards (remotive/remoteok/jobicy/himalayas) need location filtering to suppress noise.
  // Jobs from hand-picked ATS boards (ashby/greenhouse/lever) skip the allow-list — the company
  // was deliberately chosen, so the LLM scorer decides on location/relocation suitability.
  const isNamedBoard = ["ashby", "greenhouse", "lever"].includes(job.source);
  if (!isNamedBoard && s.locationAllow.length) {
    const allowed = anyMatch(s.locationAllow, loc) || job.remote === true;
    if (!allowed) return { ok: false, reason: "location not allowed" };
  }
  const descDeny = anyMatch(s.descriptionDeny, job.description);
  if (descDeny) return { ok: false, reason: `description denied (${descDeny})` };
  return { ok: true };
}

/** Rough region guess from a job's location text; drives sponsorship / work-authorization answers. */
export function regionOf(location: string): Region {
  if (/united states|\busa?\b|\bu\.s\./i.test(location)) return "us";
  if (/united kingdom|\buk\b|england|scotland/i.test(location)) return "uk";
  if (/europe|\beu\b|emea|poland|italy|spain|portugal|germany|france|netherlands|croatia|czech|serbia|romania|georgia|remote - eu/i.test(location)) return "eu";
  return "other";
}
