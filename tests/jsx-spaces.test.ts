// The build drops the space at the edge of a text that has an entity (&rsquo;) in it and
// runs over a line: "You and {name} will be friends…" came out as "Samwill". Write the
// character itself (’) there.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import ts from "typescript";
import { expect, it } from "vitest";

const files = readdirSync("app", { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".tsx"));

it("no text loses a space in the build", () => {
  const bad: string[] = [];
  for (const f of files) {
    const src = readFileSync(join("app", f), "utf8");
    if (!/&[a-z]+;/.test(src)) continue;
    const file = ts.createSourceFile(f, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const look = (node: ts.Node) => {
      if (ts.isJsxText(node)) {
        const text = src.slice(node.pos, node.end);
        const lines = text.split(/\r?\n/);
        if (/&[a-z]+;/.test(text) && lines.length > 1 && (/^[ \t]+\S/.test(lines[0]) || /\S[ \t]+$/.test(lines.at(-1)!)))
          bad.push(`${f}:${file.getLineAndCharacterOfPosition(node.pos).line + 1}`);
      }
      ts.forEachChild(node, look);
    };
    look(file);
  }
  expect(bad).toEqual([]);
});
