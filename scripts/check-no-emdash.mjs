// Fails if any project file contains an em-dash (U+2014). Playbook rule: no em-dashes in any file content.
// Run: npm run check:emdash
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const SKIP = new Set(["node_modules", ".next", ".git", "test-results", "playwright-report", "email-previews"]);
const EM_DASH = "\u2014";
const hits = [];

function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const path = join(dir, name);
    const st = statSync(path);
    if (st.isDirectory()) walk(path);
    else if (st.size < 5_000_000) {
      let text;
      try {
        text = readFileSync(path, "utf8");
      } catch {
        continue;
      }
      if (!text.includes(EM_DASH)) continue;
      text.split(/\r?\n/).forEach((line, i) => {
        if (line.includes(EM_DASH)) hits.push(`${path}:${i + 1}`);
      });
    }
  }
}

walk(process.argv[2] ?? ".");
if (hits.length) {
  console.error(`Em-dash found in ${hits.length} place(s):\n${hits.join("\n")}`);
  process.exit(1);
}
console.log("No em-dashes found.");
