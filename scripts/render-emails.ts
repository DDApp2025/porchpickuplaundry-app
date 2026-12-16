// Renders every email template in src/emails with its PreviewProps to email-previews/<name>.html.
// Usage: npm run email:render   (exits with code 1 if any template fails to render)
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import * as React from "react";
import { createElement, type ComponentType } from "react";
import { render } from "@react-email/components";

type Template = ComponentType<Record<string, unknown>> & { PreviewProps?: Record<string, unknown> };

// tsx compiles the templates with the classic JSX transform (tsconfig "jsx": "preserve"), which expects a
// global React. Next.js uses the automatic transform, so this is only needed for this script.
(globalThis as unknown as { React: typeof React }).React = React;

async function main() {
  const root = process.cwd();
  const emailsDir = path.join(root, "src", "emails");
  const outDir = path.join(root, "email-previews");
  mkdirSync(outDir, { recursive: true });

  const files = readdirSync(emailsDir).filter((f) => f.endsWith(".tsx")).sort();
  let failures = 0;

  for (const file of files) {
    const name = file.replace(/\.tsx$/, "");
    try {
      const mod = (await import(pathToFileURL(path.join(emailsDir, file)).href)) as { default?: Template };
      const Template = mod.default;
      if (!Template) throw new Error("no default export");
      if (!Template.PreviewProps) throw new Error("no PreviewProps");
      const html = await render(createElement(Template, Template.PreviewProps));
      const text = await render(createElement(Template, Template.PreviewProps), { plainText: true });
      if (/\u2014/.test(html) || /\u2014/.test(text)) throw new Error("contains an em-dash");
      writeFileSync(path.join(outDir, `${name}.html`), html);
      console.log(`ok    ${name}  (${html.length} bytes)`);
    } catch (e) {
      failures++;
      console.error(`FAIL  ${name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  console.log(`\n${files.length - failures} of ${files.length} templates rendered to ${path.relative(root, outDir)}/`);
  if (failures) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
