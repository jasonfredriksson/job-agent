import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { newTerms, resolveAnswer } from "./answers.js";
import { passesFilter, regionOf } from "./filter.js";
import { mdToHtml } from "./tailor.js";
import type { Constants, Job } from "./types.js";

const c = JSON.parse(readFileSync("config/constants.example.json", "utf8")) as Constants;
c.answers.noticePeriod = "30 days";
c.answers.salaryExpectation = { currency: "EUR", min: 60000, target: 70000 };

const job = (over: Partial<Job>): Job => ({
  id: "x", source: "t", company: "Acme", title: "Senior QA Automation Engineer", location: "Remote - Europe",
  remote: true, url: "u", applyUrl: "u", description: "Playwright and TypeScript.", status: "new", ...over,
});

test("filter keeps a relevant remote EU role", () => {
  assert.equal(passesFilter(job({}), c.search).ok, true);
});
test("filter drops junior, manual and US-only roles", () => {
  assert.equal(passesFilter(job({ title: "Junior QA Engineer" }), c.search).ok, false);
  assert.equal(passesFilter(job({ title: "Manual QA Tester" }), c.search).ok, false);
  assert.equal(passesFilter(job({ location: "United States only" }), c.search).ok, false);
  assert.equal(passesFilter(job({ description: "US work authorization required." }), c.search).ok, false);
});
test("filter drops unrelated titles", () => {
  assert.equal(passesFilter(job({ title: "Account Executive" }), c.search).ok, false);
});
test("region guess", () => {
  assert.equal(regionOf("Remote - Poland"), "eu");
  assert.equal(regionOf("New York, United States"), "us");
  assert.equal(regionOf("London, UK"), "uk");
  assert.equal(regionOf("Singapore"), "other");
});
test("answers: profile fields resolve", () => {
  assert.equal(resolveAnswer("First name", job({}), c).value, "First");
  assert.equal(resolveAnswer("Email address", job({}), c).value, "you@example.com");
});
test("answers: sponsorship is No in the EU, blank elsewhere (human decides)", () => {
  assert.equal(resolveAnswer("Will you require visa sponsorship?", job({ location: "Remote - Poland" }), c).value, "No");
  assert.equal(resolveAnswer("Will you require visa sponsorship?", job({ location: "Austin, United States" }), c).value, null);
});
test("answers: TODO values are never typed into a form", () => {
  c.answers.noticePeriod = "TODO";
  assert.equal(resolveAnswer("Notice period", job({}), c).value, null);
  c.answers.noticePeriod = "30 days";
  assert.equal(resolveAnswer("Notice period", job({}), c).value, "30 days");
});
test("answers: unknown custom questions are left for the human", () => {
  assert.equal(resolveAnswer("Describe a time you led a migration", job({}), c).value, null);
});
test("answers: salary uses target + currency", () => {
  assert.equal(resolveAnswer("Salary expectations", job({}), c).value, "70000 EUR");
});
test("newTerms flags an invented tool but not existing ones", () => {
  const master = "Built Playwright and k6 suites with Docker at CGM FabLab.";
  const tailored = "Built Playwright suites with Docker. Used Cypress and Kubernetes daily.";
  const found = newTerms(master, tailored);
  assert.ok(found.includes("Cypress"));
  assert.ok(found.includes("Kubernetes"));
  assert.ok(!found.includes("Playwright"));
  assert.ok(!found.includes("Docker"));
});
test("mdToHtml renders headings, bullets and bold", () => {
  const html = mdToHtml("# T\n\n- **a** b\n- c");
  assert.match(html, /<h1>T<\/h1>/);
  assert.match(html, /<li><b>a<\/b> b<\/li>/);
});
