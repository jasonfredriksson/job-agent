import { regionOf } from "./filter.js";
import type { Constants, Job } from "./types.js";

/** Parse the highest number from a compensation string like "€60,000–€90,000" or "$80k-$120k". */
function compensationMax(comp: string | undefined): string | null {
  if (!comp) return null;
  const nums = [...comp.matchAll(/[\d,]+(?:\.\d+)?k?/gi)].map((m) => {
    const raw = m[0].replace(/,/g, "");
    const n = parseFloat(raw);
    return raw.toLowerCase().endsWith("k") ? n * 1000 : n;
  }).filter((n) => n > 1000);
  if (!nums.length) return null;
  return String(Math.round(Math.max(...nums)));
}

export interface Answer {
  /** null means: do not guess, leave the field for the human. */
  value: string | null;
  why: string;
}

const isTodo = (v: string | undefined): boolean => !v || /^todo/i.test(v.trim()) || v.trim().toUpperCase() === "ASK";

/**
 * Maps a form field's label to an answer from constants.json.
 * Anything it does not recognise, or that is marked TODO/ASK, returns null so a human decides.
 */
export function resolveAnswer(label: string, job: Pick<Job, "location" | "compensation">, c: Constants): Answer {
  const l = label.trim();
  for (const rule of c.customAnswers) {
    if (new RegExp(rule.match, "i").test(l)) return { value: rule.answer, why: "customAnswers" };
  }
  const p = c.profile;
  const region = regionOf(job.location);

  if (/first name|given name/i.test(l)) return { value: p.firstName, why: "profile" };
  if (/last name|surname|family name/i.test(l)) return { value: p.lastName, why: "profile" };
  if (/^(full |legal )?name\b|your name/i.test(l)) return { value: `${p.firstName} ${p.lastName}`, why: "profile" };
  if (/e-?mail/i.test(l)) return { value: p.email, why: "profile" };
  if (/phone|mobile/i.test(l)) return { value: p.phone, why: "profile" };
  if (/linkedin/i.test(l)) return { value: p.linkedin, why: "profile" };
  if (/github/i.test(l)) return p.github ? { value: p.github, why: "profile" } : { value: null, why: "no github in constants" };
  if (/website|portfolio|personal site/i.test(l)) return { value: p.website, why: "profile" };

  if (/sponsor/i.test(l)) {
    const v = c.answers.sponsorship[region];
    return isTodo(v) ? { value: null, why: `sponsorship unset for region ${region}` } : { value: v!, why: `sponsorship (${region})` };
  }
  if (/work authori[sz]ation|right to work|legally (authori[sz]ed|allowed)|visa/i.test(l)) {
    const v = c.answers.workAuthorization[region];
    return isTodo(v) ? { value: null, why: `work authorization unset for region ${region}` } : { value: v!, why: `workAuthorization (${region})` };
  }
  if (/notice/i.test(l)) {
    return isTodo(c.answers.noticePeriod) ? { value: null, why: "noticePeriod is TODO" } : { value: c.answers.noticePeriod, why: "answers" };
  }
  if (/salary|compensation|expected pay|pay expectation/i.test(l)) {
    const s = c.answers.salaryExpectation;
    const jobMax = compensationMax(job.compensation);
    if (jobMax) return { value: `${jobMax} ${s.currency}`, why: "job posting max band" };
    return isTodo(String(s.target)) ? { value: null, why: "salary target is TODO" } : { value: `${s.target} ${s.currency}`, why: "answers" };
  }
  if (/relocat/i.test(l)) return { value: c.answers.willingToRelocate, why: "answers" };
  if (/how did you (hear|find)|where did you (hear|find)|source/i.test(l)) return { value: c.answers.howDidYouHear, why: "answers" };
  if (/(current )?(city|location|where are you (based|located))/i.test(l)) return { value: `${p.city}, ${p.country}`, why: "profile" };

  return { value: null, why: "unrecognised field" };
}

/**
 * Safety net for tailored resumes: lists capitalised terms that appear in the tailored text
 * but nowhere in the master resume, so you can spot an invented skill at a glance.
 */
export function newTerms(master: string, tailored: string): string[] {
  const known = new Set((master.toLowerCase().match(/[a-z0-9.+#/-]+/g) ?? []).map((w) => w.replace(/[.,;:]+$/, "")));
  const found = new Set<string>();
  const re = /[A-Za-z][A-Za-z0-9.+#/-]*/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(tailored))) {
    const w = m[0].replace(/[.,;:]+$/, "");
    const before = tailored.slice(0, m.index).replace(/[\s*_]+$/, "");
    const sentenceStart = before === "" || /[.!?:\n#-]$/.test(before) || /\n$/.test(tailored.slice(0, m.index));
    const looksLikeTerm = /^[A-Z]/.test(w) || /[0-9+#]/.test(w);
    if (looksLikeTerm && !sentenceStart && !known.has(w.toLowerCase())) found.add(w);
  }
  return [...found].sort();
}
