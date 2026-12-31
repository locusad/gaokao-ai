/**
 * Build the Cloudflare Pages direct-upload bundle:
 *   pages-dist/                 static frontend (copied from the Java/Spring static dir)
 *   pages-dist/_worker.js       bundled Worker used as a Pages Function (advanced mode)
 *
 * Cloudflare Pages supplies env.ASSETS automatically; the Worker uses it to serve static files.
 */
import { build } from "esbuild";
import { cpSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(moduleDir, "..");
const staticDir = path.resolve(projectRoot, "..", "src", "main", "resources", "static");
const outputDir = path.join(projectRoot, "pages-dist");

rmSync(outputDir, { recursive: true, force: true });
mkdirSync(outputDir, { recursive: true });
cpSync(staticDir, outputDir, { recursive: true });

await build({
    entryPoints: [path.join(projectRoot, "src", "index.js")],
    outfile: path.join(outputDir, "_worker.js"),
    bundle: true,
    format: "esm",
    platform: "neutral",
    target: "es2022",
    legalComments: "none",
    logLevel: "info",
});

console.log("Pages bundle ready in", outputDir);
