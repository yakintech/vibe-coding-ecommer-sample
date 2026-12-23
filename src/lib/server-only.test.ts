import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const LIB_DIR = fileURLToPath(new URL(".", import.meta.url));
const SRC_DIR = join(LIB_DIR, "..");

function isSourceModule(name: string): boolean {
  return (
    /\.(ts|tsx)$/.test(name) &&
    !/\.test\.(ts|tsx)$/.test(name) &&
    !name.endsWith(".d.ts")
  );
}

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return entry.isFile() && isSourceModule(entry.name) ? [full] : [];
  });
}

function label(file: string): string {
  return relative(SRC_DIR, file).split(sep).join("/");
}

function read(file: string): string {
  return readFileSync(file, "utf8");
}

/** Source with leading whitespace and comments removed, so the next token is the first statement. */
function stripLeadingTrivia(source: string): string {
  let rest = source.replace(/^\uFEFF/, "");
  for (;;) {
    const trimmed = rest.replace(/^\s+/, "");
    if (trimmed.startsWith("//")) {
      const newline = trimmed.indexOf("\n");
      rest = newline === -1 ? "" : trimmed.slice(newline + 1);
    } else if (trimmed.startsWith("/*")) {
      const end = trimmed.indexOf("*/");
      rest = end === -1 ? "" : trimmed.slice(end + 2);
    } else {
      return trimmed;
    }
  }
}

const SERVER_ONLY_FIRST = /^import\s+["']server-only["']\s*(;|\n|$)/;

function startsWithServerOnly(source: string): boolean {
  return SERVER_ONLY_FIRST.test(stripLeadingTrivia(source));
}

/** Any runtime (non `import type`) import of `server-only`, wherever it appears. */
const SERVER_ONLY_IMPORT =
  /^\s*import\s+(?:["']server-only["']|(?!type\s)[^;]*?\sfrom\s+["']server-only["'])/m;

/** A runtime import or re-export from next/headers or next/server. */
const NEXT_SERVER_API_IMPORT =
  /^\s*(?:import|export)\s+(?!type\s)[^;]*?\sfrom\s+["']next\/(?:headers|server)["']/m;

const serverFolderModules = [
  ...walk(join(LIB_DIR, "db")),
  ...walk(join(LIB_DIR, "services")),
];

const nextServerApiModules = walk(LIB_DIR).filter((file) =>
  NEXT_SERVER_API_IMPORT.test(read(file)),
);

describe("helpers used by the server-only scan", () => {
  it.each([
    ["import as first line", 'import "server-only";\nimport x from "y";', true],
    ["single quotes without semicolon", "import 'server-only'\n", true],
    ["after a line comment", '// note\nimport "server-only";\n', true],
    ["after a block comment", '/* a\n b */\n\nimport "server-only";\n', true],
    ["after another import", 'import x from "y";\nimport "server-only";\n', false],
    ["only mentioned in a comment", '// import "server-only";\nimport x from "y";\n', false],
    ["absent", 'import x from "y";\n', false],
    ["lookalike package name", 'import "server-only-ish";\n', false],
    ["type-only import", 'import type {} from "server-only";\n', false],
  ])("startsWithServerOnly: %s -> %s", (_label, source, expected) => {
    expect(startsWithServerOnly(source)).toBe(expected);
  });

  it.each([
    ['import { cookies } from "next/headers";', true],
    ['import { connection } from "next/server";', true],
    ['import {\n  NextResponse,\n} from "next/server";', true],
    ['export { headers } from "next/headers";', true],
    ['import type { NextRequest } from "next/server";', false],
    ['import Link from "next/link";', false],
    ['// import { cookies } from "next/headers";', false],
  ])("detects runtime next/headers or next/server import in %j -> %s", (source, expected) => {
    expect(NEXT_SERVER_API_IMPORT.test(source)).toBe(expected);
  });
});

describe("server-only boundary", () => {
  it("finds the modules under lib/db and lib/services by walking the folders", () => {
    const found = serverFolderModules.map(label);
    expect(found).toEqual(
      expect.arrayContaining([
        "lib/db/connect.ts",
        "lib/db/models/cart.ts",
        "lib/db/models/order.ts",
        "lib/db/models/product.ts",
        "lib/db/models/user.ts",
        "lib/services/cart.ts",
        "lib/services/product.ts",
      ]),
    );
    expect(found.some((file) => file.endsWith(".test.ts"))).toBe(false);
  });

  it("finds the lib modules that use next/headers or next/server by scanning lib", () => {
    const found = nextServerApiModules.map(label);
    expect(found).toEqual(
      expect.arrayContaining(["lib/cart-session.ts", "lib/visitor-cart.ts", "lib/session.ts"]),
    );
  });

  it.each(["auth.ts", "auth-env.ts"])(
    "lib/%s reads the auth secret and starts with import \"server-only\"",
    (file) => {
      const first = stripLeadingTrivia(read(join(LIB_DIR, file)));
      expect(first).toMatch(SERVER_ONLY_FIRST);
    },
  );

  it.each(serverFolderModules.map((file) => [label(file), file]))(
    "%s starts with import \"server-only\"",
    (_label, file) => {
      const first = stripLeadingTrivia(read(file));
      expect(first).toMatch(SERVER_ONLY_FIRST);
    },
  );

  it.each(nextServerApiModules.map((file) => [label(file), file]))(
    "%s uses next/headers or next/server and starts with import \"server-only\"",
    (_label, file) => {
      const first = stripLeadingTrivia(read(file));
      expect(first).toMatch(SERVER_ONLY_FIRST);
    },
  );

  it("keeps security-headers free of server-only because next.config.ts loads it outside the server condition", () => {
    const source = read(join(LIB_DIR, "security-headers.ts"));
    expect(SERVER_ONLY_IMPORT.test(source)).toBe(false);
    expect(source).not.toMatch(/require\(\s*["']server-only["']\s*\)/);
  });

  it("resolves server-only to its empty entry under Vitest so server modules stay importable", async () => {
    await expect(import("server-only")).resolves.toBeDefined();
  });
});
