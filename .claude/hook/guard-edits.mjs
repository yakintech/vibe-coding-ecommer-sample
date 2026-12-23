#!/usr/bin/env node
// PreToolUse hook for Edit, Write and MultiEdit.
// Blocks edits that break mechanical project rules from CLAUDE.md and
// .claude/rules/security.md. Only the text being written is checked, so
// untouched old code never trips it. Exit code 2 blocks the tool call and
// shows the message on stderr to Claude.

import { readFileSync } from "node:fs";
import path from "node:path";

const RULES = [
  {
    pattern: /export\s+const\s+runtime\b/,
    message:
      "`export const runtime` kullanılmaz; Cache Components bunu desteklemez (CLAUDE.md › Next.js 16 ve Cache Components).",
  },
  {
    pattern: /dangerouslySetInnerHTML/,
    message:
      "`dangerouslySetInnerHTML` kullanılmaz; metni düz render et, zengin metin gerekiyorsa kullanıcıya sor (security.md › A05 › XSS).",
  },
  {
    pattern: /(?<![\w-])dark:[a-z]/,
    message: "Koyu tema yok; `dark:` sınıfı eklenmez (CLAUDE.md › Arayüz).",
    // Only class names in components and pages.
    applies: (file) => /\.(tsx|jsx)$/.test(file),
  },
  {
    pattern: /\b(?:eval\s*\(|new\s+Function\s*\()/,
    message: "`eval` ve `new Function` kullanılmaz (security.md › A08).",
  },
];

function readInput() {
  try {
    return JSON.parse(readFileSync(0, "utf8"));
  } catch {
    // Malformed input is not ours to judge; let the tool call proceed.
    process.exit(0);
  }
}

function writtenTexts(toolName, input) {
  switch (toolName) {
    case "Write":
      return [input.content ?? ""];
    case "Edit":
      return [input.new_string ?? ""];
    case "MultiEdit":
      return (input.edits ?? []).map((edit) => edit.new_string ?? "");
    default:
      return [];
  }
}

const event = readInput();
const toolInput = event.tool_input ?? {};
const filePath = toolInput.file_path ?? "";
const projectDir = process.env.CLAUDE_PROJECT_DIR ?? event.cwd ?? process.cwd();
const relative = path.relative(projectDir, path.resolve(projectDir, filePath));
const base = path.basename(filePath);

const problems = [];

// Local env files hold secrets and stay out of reach; only the example is edited.
if (/^\.env(\..+)?$/.test(base) && base !== ".env.example") {
  problems.push(
    `\`${base}\` düzenlenmez; gizli değerler yalnızca kullanıcının elinde durur. Yeni değişkeni \`.env.example\` dosyasına ekle (security.md › A02).`,
  );
}

// The rules apply to code; docs, agent instructions and tests may quote the patterns.
const isCode = /\.(m?[jt]sx?)$/.test(base) && !/\.test\.[jt]sx?$/.test(base);
const isOwnHook = relative.startsWith(path.join(".claude", "hook"));

if (isCode && !isOwnHook) {
  const text = writtenTexts(event.tool_name, toolInput).join("\n");
  for (const rule of RULES) {
    if (rule.applies && !rule.applies(base)) continue;
    if (rule.pattern.test(text)) problems.push(rule.message);
  }
}

if (problems.length > 0) {
  console.error(
    [`Bu değişiklik proje kurallarına takıldı (${relative}):`, ...problems.map((p) => `- ${p}`)].join("\n"),
  );
  process.exit(2);
}

process.exit(0);
