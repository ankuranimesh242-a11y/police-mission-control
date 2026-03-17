#!/usr/bin/env node
import { execSync } from "node:child_process";

const args = process.argv.slice(2);
const getArg = (name) => {
  const idx = args.indexOf(name);
  return idx >= 0 ? args[idx + 1] : undefined;
};

const baseArg = getArg("--base");
const headArg = getArg("--head");

const baseRef = baseArg || (process.env.GITHUB_BASE_REF ? `origin/${process.env.GITHUB_BASE_REF}` : "origin/main");
const headRef = headArg || process.env.GITHUB_SHA || "HEAD";

const run = (cmd) => execSync(cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

const verifyRef = (ref) => {
  try {
    run(`git rev-parse --verify ${ref}`);
    return true;
  } catch {
    return false;
  }
};

if (!verifyRef(baseRef)) {
  console.error(`[handbook-check] Base ref not found: ${baseRef}`);
  console.error("[handbook-check] Ensure checkout uses fetch-depth: 0 or pass --base <ref>.");
  process.exit(2);
}

if (!verifyRef(headRef)) {
  console.error(`[handbook-check] Head ref not found: ${headRef}`);
  process.exit(2);
}

const diffRange = `${baseRef}...${headRef}`;
const changed = run(`git diff --name-only --diff-filter=ACMRD ${diffRange}`)
  .split("\n")
  .map((file) => file.trim())
  .filter(Boolean);

const srcChanged = changed.some((file) => file.startsWith("src/"));
const handbookChanged = changed.some((file) => file.startsWith("docs/handbook/"));

if (srcChanged && !handbookChanged) {
  console.error("[handbook-check] FAILED");
  console.error(`[handbook-check] Detected src/ changes in ${diffRange} but no docs/handbook/ updates.`);
  console.error("[handbook-check] Add or update a handbook file under docs/handbook/ in this PR.");
  process.exit(1);
}

console.log("[handbook-check] OK");
if (srcChanged) {
  console.log("[handbook-check] src/ changes detected and handbook coverage present.");
} else {
  console.log("[handbook-check] No src/ changes detected; handbook update not required.");
}
