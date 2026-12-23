#!/usr/bin/env node
// PostToolUse hook for Edit, Write and MultiEdit.
// When a Server Action file ("use server"), a route handler (route.ts) or
// src/proxy.ts is changed, reminds Claude of the 9-point checklist at the end
// of .claude/rules/security.md. Each file is reminded once per session, so
// repeated edits to the same action do not repeat the note.
// It never blocks; it only adds context.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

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
if (relative.startsWith("..") || !relative.startsWith("src/") || !/\.[jt]sx?$/.test(relative) || /\.test\.[jt]sx?$/.test(relative)) {
  process.exit(0);
}
if (!existsSync(absolute)) process.exit(0);

let kind = null;
if (/(^|\/)route\.[jt]s$/.test(relative)) kind = "route handler";
else if (relative === "src/proxy.ts") kind = "proxy";
else if (/^\s*["']use server["']/m.test(readFileSync(absolute, "utf8"))) kind = "Server Action";
if (!kind) process.exit(0);

// Remember which files were already reminded in this session.
const sessionId = String(event.session_id ?? "nosession").replace(/[^\w-]/g, "");
const stateFile = path.join(tmpdir(), `claude-server-entry-reminder-${sessionId}.json`);
let reminded = [];
try {
  reminded = JSON.parse(readFileSync(stateFile, "utf8"));
} catch {
  reminded = [];
}
if (reminded.includes(relative)) process.exit(0);
try {
  writeFileSync(stateFile, JSON.stringify([...reminded, relative]));
} catch {
  // Without the state file the note may repeat; that is harmless.
}

const checklist =
  kind === "proxy"
    ? [
        "`proxy.ts` yalnızca iyimser yönlendirme içindir: veritabanına dokunmaz, yetki kararı vermez (security.md › A01).",
        "Buradaki kontrol hiçbir Server Action'ı ya da route handler'ı korumaz.",
      ]
    : [
        "1. Girdi Zod ile ayrıştırıldı mı; metin ve dizi üst sınırları var mı?",
        "2. Oturum ve rol fonksiyonun içinde doğrulandı mı?",
        "3. Kaynak sahipliği sorgu filtresinin parçası mı?",
        "4. Fiyat, stok, durum gibi değerler istemciden değil veritabanından mı geliyor?",
        "5. Veritabanı erişimi `lib/services` üzerinden mi; filtreye yalnızca ilkel değerler mi giriyor?",
        "6. Dönüş değeri yalnızca arayüzün ihtiyacı olan alanları mı içeriyor?",
        "7. Hata yolu reddediyor ve ayrıntı sızdırmıyor mu?",
        "8. Güvenlik açısından anlamlı olay, hassas veri içermeden loglanıyor mu?",
        "9. Kötüye kullanılabilecek bir uçsa rate limit var mı?",
      ];

console.log(
  JSON.stringify({
    hookSpecificOutput: {
      hookEventName: "PostToolUse",
      additionalContext: [
        `${relative} bir ${kind}. Bu dosyadaki değişikliği bitirmeden önce .claude/rules/security.md sonundaki kontrol listesinden geçir:`,
        ...checklist,
      ].join("\n"),
    },
  }),
);
process.exit(0);
