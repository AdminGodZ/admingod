// Lets each built page run only the inline scripts it was built with.
//
// The headers in vercel.json can't name those scripts, because their content
// changes from build to build. So the headers allow inline scripts, and this
// adds a second, stricter policy to every page with a hash of each of its
// scripts. The browser enforces both, so a script that was not part of the
// build doesn't run.
import { createHash } from "node:crypto";
import { glob, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AstroIntegration } from "astro";

const inlineScript = /<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g;
// The policy only covers what comes after it, so it goes in right at the top.
const headStart = /<head>\s*<meta charset="UTF-8">/;

const addScriptPolicy = (html: string, file: string) => {
  if (!headStart.test(html)) {
    throw new Error(`No place for the script policy in ${file}`);
  }

  const hashes = new Set(
    Array.from(html.matchAll(inlineScript), ([, script]) => {
      const hash = createHash("sha256").update(script).digest("base64");
      return `'sha256-${hash}'`;
    }),
  );
  const policy = ["script-src 'self'", ...hashes].join(" ");

  return html.replace(
    headStart,
    (start) =>
      `${start}<meta http-equiv="Content-Security-Policy" content="${policy}">`,
  );
};

export default function scriptPolicy(): AstroIntegration {
  return {
    name: "script-policy",
    hooks: {
      "astro:build:done": async ({ dir, logger }) => {
        const root = fileURLToPath(dir);
        let pages = 0;

        for await (const file of glob("**/*.html", { cwd: root })) {
          const path = join(root, file);
          await writeFile(
            path,
            addScriptPolicy(await readFile(path, "utf8"), file),
          );
          pages += 1;
        }

        logger.info(`Added a script policy to ${pages} pages`);
      },
    },
  };
}
