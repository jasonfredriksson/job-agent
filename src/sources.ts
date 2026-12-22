import type { Job } from "./types.js";

/** Public, documented job-board endpoints. No browser, no scraping, no LLM. */

type AtsHit = { type: "greenhouse" | "lever" | "ashby"; slug: string };

/** Extract an ATS company slug from any URL in a job posting. */
export function extractAtsSlug(url: string): AtsHit | null {
  let m: RegExpMatchArray | null;
  if ((m = url.match(/boards?\.greenhouse\.io\/([^/?#]+)/))) return { type: "greenhouse", slug: m[1] };
  if ((m = url.match(/jobs\.lever\.co\/([^/?#]+)/))) return { type: "lever", slug: m[1] };
  if ((m = url.match(/jobs\.ashbyhq\.com\/([^/?#]+)/))) return { type: "ashby", slug: m[1] };
  return null;
}

function stripHtml(html: string): string {
  return html
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function getJson(url: string): Promise<any> {
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  return res.json();
}

export async function fetchAshby(slug: string): Promise<Job[]> {
  const data = await getJson(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}?includeCompensation=true`);
  return (data.jobs ?? []).map((j: any): Job => ({
    id: `ashby:${slug}:${j.id}`,
    source: "ashby",
    company: slug,
    title: j.title ?? "",
    location: [j.location, ...(j.secondaryLocations ?? []).map((l: any) => l.location ?? l)].filter(Boolean).join("; "),
    remote: typeof j.isRemote === "boolean" ? j.isRemote : null,
    url: j.jobUrl ?? "",
    applyUrl: j.applyUrl ?? j.jobUrl ?? "",
    description: j.descriptionPlain ?? stripHtml(j.descriptionHtml ?? ""),
    postedAt: j.publishedAt,
    compensation: j.compensation?.compensationTierSummary,
    status: "new",
  }));
}

export async function fetchGreenhouse(token: string): Promise<Job[]> {
  const data = await getJson(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(token)}/jobs?content=true`);
  return (data.jobs ?? []).map((j: any): Job => ({
    id: `greenhouse:${token}:${j.id}`,
    source: "greenhouse",
    company: token,
    title: j.title ?? "",
    location: j.location?.name ?? "",
    remote: null,
    url: j.absolute_url ?? "",
    applyUrl: j.absolute_url ?? "",
    description: stripHtml(j.content ?? ""),
    postedAt: j.updated_at,
    status: "new",
  }));
}

export async function fetchLever(slug: string): Promise<Job[]> {
  const data = await getJson(`https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`);
  return (Array.isArray(data) ? data : []).map((j: any): Job => ({
    id: `lever:${slug}:${j.id}`,
    source: "lever",
    company: slug,
    title: j.text ?? "",
    location: j.categories?.location ?? "",
    remote: j.workplaceType ? j.workplaceType === "remote" : null,
    url: j.hostedUrl ?? "",
    applyUrl: j.applyUrl ?? j.hostedUrl ?? "",
    description: j.descriptionPlain ?? stripHtml(j.description ?? ""),
    postedAt: j.createdAt ? new Date(j.createdAt).toISOString() : undefined,
    status: "new",
  }));
}

/** Remotive asks API users to stay modest: run discover a few times a day at most. */
export async function fetchRemotive(): Promise<Job[]> {
  const data = await getJson("https://remotive.com/api/remote-jobs?category=qa");
  return (data.jobs ?? []).map((j: any): Job => ({
    id: `remotive:${j.id}`,
    source: "remotive",
    company: j.company_name ?? "",
    title: j.title ?? "",
    location: j.candidate_required_location ?? "",
    remote: true,
    url: j.url ?? "",
    applyUrl: j.url ?? "",
    description: stripHtml(j.description ?? ""),
    postedAt: j.publication_date,
    compensation: j.salary || undefined,
    status: "new",
  }));
}

export async function fetchRemoteOK(): Promise<Job[]> {
  const data = await getJson("https://remoteok.com/api");
  const jobs = Array.isArray(data) ? data.slice(1) : []; // first element is a legal notice object
  return jobs.filter((j: any) => j.position).map((j: any): Job => ({
    id: `remoteok:${j.id}`,
    source: "remoteok",
    company: j.company ?? "",
    title: j.position ?? "",
    location: j.location || "Worldwide",
    remote: true,
    url: j.url ?? "",
    applyUrl: j.apply_url ?? j.url ?? "",
    description: stripHtml(j.description ?? ""),
    postedAt: j.date,
    compensation: j.salary_min ? `${j.salary_min}–${j.salary_max}` : undefined,
    status: "new",
  }));
}

export async function fetchHimalayas(): Promise<Job[]> {
  const data = await getJson("https://himalayas.app/jobs/api?q=qa+automation&limit=100");
  return (data.jobs ?? []).filter((j: any) => j.slug ?? j.id).map((j: any): Job => ({
    id: `himalayas:${j.slug ?? j.id}`,
    source: "himalayas",
    company: j.company?.name ?? j.companyName ?? "",
    title: j.title ?? "",
    location: j.location ?? "",
    remote: j.remote ?? true,
    url: j.url ?? `https://himalayas.app/jobs/${j.slug}`,
    applyUrl: j.applyUrl ?? j.url ?? `https://himalayas.app/jobs/${j.slug}`,
    description: stripHtml(j.description ?? ""),
    postedAt: j.createdAt ?? j.publishedAt,
    compensation: j.salary || undefined,
    status: "new",
  }));
}

export async function fetchJobicy(): Promise<Job[]> {
  const data = await getJson("https://jobicy.com/api/v2/remote-jobs?count=50&tag=qa");
  return (data.jobs ?? []).map((j: any): Job => ({
    id: `jobicy:${j.id}`,
    source: "jobicy",
    company: j.companyName ?? "",
    title: j.jobTitle ?? "",
    location: j.jobGeo ?? "Remote",
    remote: true,
    url: j.url ?? "",
    applyUrl: j.url ?? "",
    description: stripHtml(j.jobDescription ?? ""),
    postedAt: j.pubDate,
    compensation: j.annualSalaryMin ? `${j.annualSalaryMin}–${j.annualSalaryMax} ${j.salaryCurrency}` : undefined,
    status: "new",
  }));
}
