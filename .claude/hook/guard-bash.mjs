#!/usr/bin/env node
// PreToolUse hook for Bash.
// Blocks force pushes (`git push --force`, `-f`, `--force-with-lease`,
// `+branch` refspecs) and file removal (`rm`, `rmdir`, `rd`, `find -delete`,
// `find -exec rm`). The command is split with a small quote-aware lexer, so a
// commit message that mentions "rm" is not blocked, while `sudo rm`,
// `xargs rm`, `/bin/rm`, `bash -c "rm ..."` and `$(rm ...)` are.
// Exit code 2 blocks the call and shows the message on stderr to Claude.
//
// A hook is a guard rail, not a security boundary: a determined script can
// still delete files. Its job is to stop these commands from running by habit.

import { readFileSync } from "node:fs";

const REMOVE_COMMANDS = new Set(["rm", "rmdir", "rd", "unlink", "shred"]);
// Words that run the next word as the real command.
const WRAPPERS = new Set(["sudo", "command", "builtin", "exec", "nohup", "time", "nice", "env", "xargs", "doas"]);
const SHELLS = new Set(["sh", "bash", "zsh", "dash"]);
const OPERATORS = new Set([";", "&&", "||", "|", "&", "\n", "(", ")", "{", "}"]);

/**
 * Splits a shell command into words and operators. Quotes are honoured;
 * the bodies of `$(...)` and backticks are returned separately as nested
 * commands so they can be checked on their own.
 */
function lex(input) {
  const tokens = [];
  const nested = [];
  let word = "";
  let inWord = false;
  const push = () => {
    if (inWord) tokens.push({ type: "word", value: word });
    word = "";
    inWord = false;
  };

  const readSubstitution = (start, open, close) => {
    // Returns [body, indexAfter]; tolerates unbalanced input.
    let depth = 1;
    let i = start;
    while (i < input.length && depth > 0) {
      if (input.startsWith(open, i)) depth++;
      else if (input[i] === close) depth--;
      if (depth > 0) i++;
    }
    return [input.slice(start, i), i + 1];
  };

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];

    if (ch === "\\" && i + 1 < input.length) {
      word += input[++i];
      inWord = true;
      continue;
    }
    if (ch === "'") {
      const end = input.indexOf("'", i + 1);
      word += input.slice(i + 1, end === -1 ? undefined : end);
      inWord = true;
      i = end === -1 ? input.length : end;
      continue;
    }
    if (ch === '"') {
      inWord = true;
      i++;
      while (i < input.length && input[i] !== '"') {
        if (input[i] === "\\" && i + 1 < input.length) {
          word += input[++i];
        } else if (input.startsWith("$(", i)) {
          const [body, next] = readSubstitution(i + 2, "$(", ")");
          nested.push(body);
          i = next - 1;
        } else if (input[i] === "`") {
          const end = input.indexOf("`", i + 1);
          nested.push(input.slice(i + 1, end === -1 ? undefined : end));
          i = end === -1 ? input.length : end;
        } else {
          word += input[i];
        }
        i++;
      }
      continue;
    }
    if (input.startsWith("$(", i)) {
      const [body, next] = readSubstitution(i + 2, "$(", ")");
      nested.push(body);
      inWord = true;
      i = next - 1;
      continue;
    }
    if (ch === "`") {
      const end = input.indexOf("`", i + 1);
      nested.push(input.slice(i + 1, end === -1 ? undefined : end));
      inWord = true;
      i = end === -1 ? input.length : end;
      continue;
    }
    if (ch === " " || ch === "\t") {
      push();
      continue;
    }
    const two = input.slice(i, i + 2);
    if (two === "&&" || two === "||") {
      push();
      tokens.push({ type: "op", value: two });
      i++;
      continue;
    }
    if (OPERATORS.has(ch)) {
      push();
      tokens.push({ type: "op", value: ch });
      continue;
    }
    word += ch;
    inWord = true;
  }
  push();
  return { tokens, nested };
}

function segments(tokens) {
  const result = [[]];
  for (const token of tokens) {
    if (token.type === "op") result.push([]);
    else result.at(-1).push(token.value);
  }
  return result.filter((segment) => segment.length > 0);
}

const commandName = (word) => word.replace(/^.*\//, "");

/** Drops `VAR=value` prefixes and wrapper commands with their options. */
function realCommand(words) {
  let i = 0;
  while (i < words.length) {
    const word = words[i];
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(word)) {
      i++;
      continue;
    }
    if (WRAPPERS.has(commandName(word))) {
      i++;
      while (i < words.length && words[i].startsWith("-")) i++;
      continue;
    }
    break;
  }
  return words.slice(i);
}

function checkGitPush(args) {
  // Skip global git options: -C <path>, -c <key=value>, --git-dir=..., etc.
  let i = 0;
  while (i < args.length && args[i].startsWith("-")) {
    i += args[i] === "-C" || args[i] === "-c" ? 2 : 1;
  }
  if (args[i] !== "push") return null;
  const rest = args.slice(i + 1);
  const forced = rest.some(
    (arg) =>
      arg === "--force" ||
      arg.startsWith("--force-with-lease") ||
      arg === "--force-if-includes" ||
      arg === "--mirror" ||
      (/^-[A-Za-z]+$/.test(arg) && arg.includes("f")) ||
      (/^\+./.test(arg) && !arg.startsWith("+-")),
  );
  return forced
    ? "`git push` zorlamalı (force) çalıştırılamaz: `--force`, `-f`, `--force-with-lease`, `--mirror` ve `+dal` biçimi uzaktaki geçmişin üzerine yazar. Uzak dal yeniden yazılacaksa bunu kullanıcı kendisi yapar."
    : null;
}

function checkSegment(words, depth) {
  const command = realCommand(words);
  if (command.length === 0) return [];
  const name = commandName(command[0]);
  const args = command.slice(1);
  const problems = [];

  if (REMOVE_COMMANDS.has(name)) {
    problems.push(
      `\`${name}\` ile dosya ya da klasör silinmez. Silinmesi gereken bir şey varsa kullanıcıya hangi yolu neden sileceğini söyle; kullanıcı kendisi silsin.`,
    );
  }
  if (name === "find" && (args.includes("-delete") || args.some((a, k) => (a === "-exec" || a === "-execdir") && REMOVE_COMMANDS.has(commandName(args[k + 1] ?? ""))))) {
    problems.push("`find -delete` ya da `find -exec rm` ile dosya silinmez.");
  }
  if (name === "git") {
    const push = checkGitPush(args);
    if (push) problems.push(push);
  }
  // `bash -c "..."`, `sh -c '...'` and `eval ...` run their argument as a command.
  if (SHELLS.has(name)) {
    const flag = args.findIndex((a) => /^-[A-Za-z]*c[A-Za-z]*$/.test(a));
    if (flag !== -1 && args[flag + 1]) problems.push(...check(args[flag + 1], depth + 1));
  }
  if (name === "eval" && args.length > 0) problems.push(...check(args.join(" "), depth + 1));
  return problems;
}

function check(command, depth = 0) {
  if (depth > 5) return [];
  const { tokens, nested } = lex(command);
  const problems = segments(tokens).flatMap((segment) => checkSegment(segment, depth));
  for (const body of nested) problems.push(...check(body, depth + 1));
  return problems;
}

let event;
try {
  event = JSON.parse(readFileSync(0, "utf8"));
} catch {
  process.exit(0);
}

const command = event.tool_input?.command;
if (typeof command !== "string" || command.trim() === "") process.exit(0);

const problems = [...new Set(check(command))];
if (problems.length > 0) {
  console.error(["Bu komut proje kuralına takıldı:", ...problems.map((p) => `- ${p}`)].join("\n"));
  process.exit(2);
}
process.exit(0);
