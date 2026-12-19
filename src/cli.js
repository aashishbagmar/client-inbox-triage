import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { triageInbox } from "./triage.js";

export async function main(args = process.argv.slice(2)) {
  const inputPath = resolve(args[0] ?? "client-inbox.json");
  const outputPath = args[1] ? resolve(args[1]) : null;
  const raw = await readFile(inputPath, "utf8");
  const output = `${JSON.stringify(triageInbox(JSON.parse(raw)), null, 2)}\n`;
  if (outputPath) await writeFile(outputPath, output, { encoding: "utf8", mode: 0o600 });
  else process.stdout.write(output);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    process.stderr.write(`triage: ${error.message}\n`);
    process.exitCode = 1;
  });
}
