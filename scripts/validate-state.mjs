#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const statePath = path.resolve("STATE.yaml");

const fail = (message) => {
  console.error(`[validate-state] ${message}`);
  process.exit(1);
};

if (!fs.existsSync(statePath)) {
  fail("STATE.yaml not found at repo root");
}

const raw = fs.readFileSync(statePath, "utf8");

const requireMatch = (regex, message) => {
  if (!regex.test(raw)) fail(message);
};

requireMatch(/\nmeta:\n/, "Missing top-level meta block");
requireMatch(/\nactive:\s*(\n|\[\])/, "Missing top-level active block");
requireMatch(/\nmerged:\n/, "Missing top-level merged block");
requireMatch(/\nbacklog:\n/, "Missing top-level backlog block");
requireMatch(/\n\s*repo:\s*[^\n]+/, "meta.repo is required");
requireMatch(/\n\s*updated:\s*\d{4}-\d{2}-\d{2}/, "meta.updated must be YYYY-MM-DD");
requireMatch(/\n\s*updatedBy:\s*[^\n]+/, "meta.updatedBy is required");

const getSection = (name) => {
  const re = new RegExp(`\\n${name}:\\n([\\s\\S]*?)(?=\\n(?:meta|active|merged|backlog):|$)`);
  const match = raw.match(re);
  return match?.[1] ?? "";
};

const parseEntries = (sectionBody) => {
  const entries = [];
  const lines = sectionBody.split("\n");
  let current = null;

  for (const line of lines) {
    const entryStart = line.match(/^\s*-\s+([a-zA-Z0-9_]+):\s*(.*)$/);
    if (entryStart) {
      if (current) entries.push(current);
      current = { [entryStart[1]]: entryStart[2].trim() };
      continue;
    }

    const field = line.match(/^\s+([a-zA-Z0-9_]+):\s*(.*)$/);
    if (field && current) {
      current[field[1]] = field[2].trim();
    }
  }

  if (current) entries.push(current);
  return entries;
};

const activeEntries = parseEntries(getSection("active"));
const mergedEntries = parseEntries(getSection("merged"));
const backlogEntries = parseEntries(getSection("backlog"));

const requireFields = (entries, section, fields) => {
  for (const [index, entry] of entries.entries()) {
    for (const field of fields) {
      if (!entry[field] || entry[field] === "" || entry[field] === "[]") {
        fail(`${section}[${index}] missing required field: ${field}`);
      }
    }
  }
};

// active can be empty during pilot states.
requireFields(activeEntries, "active", ["id", "branch", "commit", "stage", "assignedTo", "startedAt", "description"]);
requireFields(mergedEntries, "merged", ["id", "branch", "commit", "mergedAt", "description"]);
requireFields(backlogEntries, "backlog", ["id", "branch", "commit", "stage", "assignedTo", "startedAt", "description"]);

console.log("[validate-state] OK");
