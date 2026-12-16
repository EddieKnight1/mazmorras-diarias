// Comprueba que el repositorio está listo para publicar, ANTES de poner la etiqueta. Lo ejecutan los dos flujos de GitHub y
// tools/build-delivery.mjs. Uso: node tools/check-release.mjs [ruta] [--tag vX.Y.Z]
// Revisa: la misma versión en module.json, scripts/main.mjs y CHANGELOG.md (y en la etiqueta); que los flujos existen y pasan
// todas las pruebas con `npm test`; que el manifiesto apunta a ficheros que van en el ZIP; y que cada import existe.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
const args = process.argv.slice(2);
const i = args.indexOf("--tag");
const tag = i >= 0 ? args.splice(i, 2)[1] : null;
const root = args[0] ?? process.cwd();
const problems = [];
const read = (p) => { try { return readFileSync(join(root, p), "utf8"); } catch { problems.push(`falta el fichero ${p}`); return ""; } };
const manifest = JSON.parse(read("module.json") || "{}");
const v = manifest.version;
const code = read("scripts/main.mjs").match(/const VERSION = "([^"]+)"/)?.[1];
const log = read("CHANGELOG.md").match(/^## \[(\d[^\]]*)\]/m)?.[1];
if (!/^\d+\.\d+\.\d+$/.test(v ?? "")) problems.push(`versión de module.json no válida: ${v}`);
if (code !== v) problems.push(`VERSION de scripts/main.mjs es ${code} y module.json dice ${v}`);
if (log !== v) problems.push(`la primera sección de CHANGELOG.md es ${log} y module.json dice ${v}`);
if (!String(manifest.download ?? "").includes(`/v${v}/`)) problems.push(`la URL «download» de module.json no es la de v${v}`);
if (tag && tag !== `v${v}`) problems.push(`la etiqueta es ${tag} y el módulo es la v${v}`);
if (!/tools\/run-tests\.mjs/.test(JSON.parse(read("package.json") || "{}").scripts?.test ?? "")) problems.push("`npm test` no usa tools/run-tests.mjs (que descubre todas las pruebas)");
for (const w of ["tests.yml", "release.yml"]) {
  const y = read(`.github/workflows/${w}`);
  if (y && !/^\s*(?:- )?run: npm test\s*$/m.test(y)) problems.push(`${w} no ejecuta \`npm test\``);
  if (y && !/tools\/check-release\.mjs/.test(y)) problems.push(`${w} no ejecuta tools/check-release.mjs`);
}
for (const f of [...(manifest.esmodules ?? []), ...(manifest.styles ?? []).map((s) => s.src ?? s), ...(manifest.languages ?? []).map((l) => l.path)]) {
  if (!existsSync(join(root, f))) problems.push(`module.json apunta a ${f}, que no existe`);
  else if (!/^(scripts|styles)\//.test(f)) problems.push(`${f} no va en el ZIP de la release (solo scripts/ y styles/)`);
}
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : /\.m?js$/.test(e.name) ? [join(d, e.name)] : []));
if (existsSync(join(root, "scripts"))) for (const f of walk(join(root, "scripts"))) {
  for (const m of readFileSync(f, "utf8").matchAll(/^\s*(?:import|export)\b[^"'\n]*?(?:from\s*)?["'](\.[^"']+)["']/gm)) {
    const p = join(dirname(f), m[1]);
    if (!existsSync(p)) problems.push(`${relative(root, f)} importa ${m[1]}, que no existe`);
    else if (relative(join(root, "scripts"), p).startsWith("..")) problems.push(`${relative(root, f)} importa ${m[1]}, fuera de scripts/`);
  }
}
if (problems.length) { console.error(`NO está lista para publicar:\n  ${problems.join("\n  ")}`); process.exit(1); }
console.log(`lista para publicar: v${v}`);
