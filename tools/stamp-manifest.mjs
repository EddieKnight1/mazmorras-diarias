// Prepara module.json para una release: versión, URLs del repositorio y notas de la versión (sale del CHANGELOG).
// Uso: node tools/stamp-manifest.mjs <versión> <owner/repo> <owner> <tag>
import { readFileSync, writeFileSync } from "node:fs";

const [version, repo, owner, tag] = process.argv.slice(2);
if (!version || !repo || !owner || !tag) {
  console.error("Uso: node tools/stamp-manifest.mjs <versión> <owner/repo> <owner> <tag>");
  process.exit(1);
}

const raw = readFileSync("module.json", "utf8")
  .replaceAll("__REPOSITORY__", repo)
  .replaceAll("__OWNER__", owner);
const manifest = JSON.parse(raw);
manifest.version = version;
manifest.manifest = `https://github.com/${repo}/releases/latest/download/module.json`;
manifest.download = `https://github.com/${repo}/releases/download/${tag}/mazmorras-diarias.zip`;
writeFileSync("module.json", `${JSON.stringify(manifest, null, 2)}\n`);

// El código lleva la versión en VERSION (main.mjs): avisa si no coincide con la etiqueta.
const main = readFileSync("scripts/main.mjs", "utf8");
const m = main.match(/const VERSION = "([^"]+)"/);
if (m && m[1] !== version) {
  console.error(`La etiqueta (${version}) no coincide con VERSION de scripts/main.mjs (${m[1]}).`);
  process.exit(1);
}

// Notas: la sección "## [versión]" del CHANGELOG, hasta la siguiente sección.
const changelog = readFileSync("CHANGELOG.md", "utf8");
const start = changelog.search(new RegExp(`^## \\[${version.replaceAll(".", "\\.")}\\]`, "m"));
let notes = `Versión ${version}.`;
if (start >= 0) {
  const rest = changelog.slice(start);
  const next = rest.slice(3).search(/^## \[/m);
  notes = (next >= 0 ? rest.slice(0, next + 3) : rest).trim();
}
notes += `\n\n**Instalación en Foundry:** Gestionar módulos → Instalar módulo → URL del manifiesto:\n\`https://github.com/${repo}/releases/latest/download/module.json\`\n`;
writeFileSync("release-notes.md", notes);
console.log(`module.json → ${version} (${repo})`);
