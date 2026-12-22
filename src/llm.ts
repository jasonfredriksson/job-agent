import { spawn } from "node:child_process";
import type { Constants } from "./types.js";

/**
 * Runs the Claude Code CLI in headless (print) mode. Every call is a fresh, stateless
 * session, so nothing accumulates between jobs. Prompt goes in via stdin.
 */
export function ask(prompt: string, llm: Constants["llm"]): Promise<string> {
  const args = ["-p", ...(llm.model ? ["--model", llm.model] : [])];
  return new Promise((resolve, reject) => {
    const child = spawn(llm.command, args, {
      stdio: ["pipe", "pipe", "pipe"],
      shell: process.platform === "win32",
    });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0 ? resolve(out.trim()) : reject(new Error(`${llm.command} exited ${code}: ${err.trim()}`)),
    );
    child.stdin.end(prompt);
  });
}

/** Pulls the first {...} block out of a model reply and parses it. */
export function parseJson<T>(text: string): T {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("No JSON object in model reply");
  return JSON.parse(text.slice(start, end + 1)) as T;
}
