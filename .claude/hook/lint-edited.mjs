#!/usr/bin/env node
// PostToolUse hook for Edit, Write and MultiEdit.
// Runs ESLint on the file that was just changed and, if it reports errors,
// hands them back to Claude so they are fixed right away instead of
// surfacing later in `pnpm lint`. Warnings are left to `pnpm lint`.
// The edit itself has already happened; this hook only gives feedback.

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const LINTED = /\.(m?[jt]sx?)$/;
const SKIPPED_DIRS = /(^|\/)(node_modules|\.next|coverage|dist)\//;
const MAX_MESSAGES = 20;

let event;
try {
  event = JSON.parse(readFileSync(0, "utf8"));
} catch {
  process.exit(0);
}

const projectDir = process.env.CLAUDE_PROJECT_DIR ?? event.cwd ?? process.cwd();
const filePath = event.tool_input?.file_path;
if (typeof filePath !== "string") process.exit(0);

const absolute = path.resolve(projectDir, filePath);
const relative = path.relative(projectDir, absolute);
if (relative.startsWith("..") || !LINTED.test(relative) || SKIPPED_DIRS.test(relative) || !existsSync(absolute)) {
  process.exit(0);
}

const eslint = path.join(projectDir, "node_modules", ".bin", "eslint");
if (!existsSync(eslint)) process.exit(0);

const run = spawnSync(eslint, ["--format", "json", "--no-warn-ignored", relative], {
  cwd: projectDir,
  encoding: "utf8",
  timeout: 30_000,
});

let results;
try {
  results = JSON.parse(run.stdout);
} catch {
  // ESLint crashed or timed out; `pnpm lint` will report it, do not block here.
  process.exit(0);
}

const errors = results.flatMap((result) => result.messages.filter((message) => message.severity === 2));
if (errors.length === 0) process.exit(0);

const lines = errors
  .slice(0, MAX_MESSAGES)
  .map((m) => `- ${relative}:${m.line ?? 0}:${m.column ?? 0} ${m.message}${m.ruleId ? ` (${m.ruleId})` : ""}`);
if (errors.length > MAX_MESSAGES) lines.push(`- … ve ${errors.length - MAX_MESSAGES} hata daha`);

console.log(
  JSON.stringify({
    decision: "block",
    reason: [`ESLint bu dosyada ${errors.length} hata buldu; düzelt:`, ...lines].join("\n"),
  }),
);
process.exit(0);
