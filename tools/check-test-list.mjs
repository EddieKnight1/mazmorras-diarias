// v1.1.6 (backlog 1.1.6 #9): falla si algún tests/*.test.mjs no está en `npm test` ni en los dos workflows.
// Las pruebas de la 1.1.3–1.1.5 se escribieron pero nunca llegaron al repositorio sin que nada avisara.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
const root = process.argv[2] ?? process.cwd();
const files = readdirSync(join(root, "tests")).filter((f) => f.endsWith(".test.mjs"));
const sources = {
  "npm test": JSON.parse(readFileSync(join(root, "package.json"), "utf8")).scripts?.test ?? "",
  "tests.yml": readFileSync(join(root, ".github/workflows/tests.yml"), "utf8"),
  "release.yml": readFileSync(join(root, ".github/workflows/release.yml"), "utf8")
};
const missing = [];
for (const f of files) for (const [where, text] of Object.entries(sources)) if (!text.includes(`tests/${f}`)) missing.push(`${f} (falta en ${where})`);
if (missing.length) { console.error(`Pruebas sin ejecutar:\n  ${missing.join("\n  ")}`); process.exit(1); }
console.log(`lista de pruebas: ok (${files.length} ficheros)`);
