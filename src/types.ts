export type Status = "new" | "filtered_out" | "scored" | "tailored" | "applied" | "skipped";

export interface Job {
  id: string;
  source: string;
  company: string;
  title: string;
  location: string;
  remote: boolean | null;
  url: string;
  applyUrl: string;
  description: string;
  postedAt?: string;
  compensation?: string;
  status: Status;
  filterReason?: string;
  score?: number;
  scoreNotes?: string;
  redFlags?: string[];
}

export type Region = "eu" | "uk" | "us" | "other";

export interface Constants {
  profile: {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    city: string;
    country: string;
    linkedin: string;
    website: string;
    github?: string;
  };
  answers: {
    /** Per region: "Yes" | "No" | "ASK". "ASK" (or a value starting with TODO) means: leave blank for the human. */
    sponsorship: Partial<Record<Region, string>>;
    /** Free-text answer for work authorization questions, per region. Missing or TODO means ask. */
    workAuthorization: Partial<Record<Region, string>>;
    noticePeriod: string;
    salaryExpectation: { currency: string; min: number | string; target: number | string };
    willingToRelocate: string;
    howDidYouHear: string;
  };
  /** First matching regex (case-insensitive) against the field label wins. */
  customAnswers: { match: string; answer: string }[];
  search: {
    titleInclude: string[];
    titleExclude: string[];
    locationAllow: string[];
    locationDeny: string[];
    descriptionDeny: string[];
    ashby: string[];
    greenhouse: string[];
    lever: string[];
    remotive: boolean;
    remoteok?: boolean;
    himalayas?: boolean;
    jobicy?: boolean;
  };
  files: { masterResume: string; defaultResumePdf: string };
  llm: { command: string; model?: string; minScore: number };
  politeDelayMs: number;
}
