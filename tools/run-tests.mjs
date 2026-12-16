// Ejecuta TODAS las pruebas de tests/*.test.mjs. Las descubre solas: una prueba nueva no hay que apuntarla en ningún sitio, ni
// en package.json ni en los flujos de GitHub (la 1.1.13 y la 1.1.14 fallaron en la release por esa lista a mano).
// Uso: node tools/run-tests.mjs [ruta del módulo]. Sale con error si falla alguna o si no encuentra ninguna.
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
const root = process.argv[2] ?? process.cwd();
const files = readdirSync(join(root, "tests")).filter((f) => f.endsWith(".test.mjs")).sort();
if (!files.length) { console.error("No hay ninguna prueba en tests/."); process.exit(1); }
const failed = [];
for (const f of files) {
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [join(root, "tests", f), root], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024, timeout: 600000 });
  const out = `${r.stdout ?? ""}${r.stderr ?? ""}`.trimEnd().split("\n");
  if (r.status === 0) { console.log(`ok     ${f} (${((Date.now() - t0) / 1000).toFixed(1)} s)`); continue; }
  failed.push(f);
  console.error(`FALLA  ${f} (código ${r.status ?? r.signal})\n${out.filter((l) => /^FAIL/.test(l)).join("\n")}\n--- final de la salida ---\n${out.slice(-50).join("\n")}\n---`);
}
console.log(`\n${files.length - failed.length}/${files.length} ficheros de pruebas en verde`);
if (failed.length) { console.error(`Fallan: ${failed.join(", ")}`); process.exit(1); }
