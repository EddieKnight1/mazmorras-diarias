// Prepara la entrega: el ZIP del REPOSITORIO completo, con las carpetas ocultas (.github) incluidas. Antes de darlo por bueno hace
// lo que hará el propietario y GitHub: descomprime el ZIP encima de una copia de origin/main y ejecuta ahí, uno a uno, los pasos
// «run» de los dos flujos. Si algo falla, borra el ZIP.
// Uso (en un clon, con los cambios hechos): node tools/build-delivery.mjs <carpeta de salida>
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
const root = resolve(process.cwd());
const out = resolve(process.argv[2] ?? "entrega");
const sh = (cmd, cwd, env = {}) => { const r = spawnSync("bash", ["-e", "-c", cmd], { cwd, encoding: "utf8", env: { ...process.env, ...env }, maxBuffer: 256 * 1024 * 1024 }); return { ok: r.status === 0, out: `${r.stdout}${r.stderr}` }; };
const must = (cmd, cwd, what, env) => { const r = sh(cmd, cwd, env); if (!r.ok) { console.error(`FALLA: ${what}\n${r.out.trimEnd().split("\n").slice(-60).join("\n")}`); if (existsSync(zip)) rmSync(zip); process.exit(1); } return r.out; };
const version = JSON.parse(readFileSync(join(root, "module.json"), "utf8")).version;
const zip = join(out, `mazmorras-diarias-${version}-repo.zip`);
mkdirSync(out, { recursive: true });
if (existsSync(zip)) rmSync(zip);
// Todo lo que git versionaría (con lo nuevo, sin lo ignorado).
const files = must("git ls-files -co --exclude-standard", root, "lista de ficheros").trim().split("\n").filter((f) => existsSync(join(root, f)));
for (const f of [".github/workflows/tests.yml", ".github/workflows/release.yml"]) if (!files.includes(f)) { console.error(`FALLA: ${f} no está en la entrega`); process.exit(1); }
const z = spawnSync("zip", ["-q", "-X", zip, "-@"], { cwd: root, input: files.join("\n"), encoding: "utf8" });
if (z.status !== 0) { console.error(z.stderr); process.exit(1); }
/** Pasos «run» de un flujo (una línea, o bloque con |), en orden. */
const steps = (yml) => {
  const L = yml.split("\n"), res = [];
  for (let k = 0; k < L.length; k++) {
    const m = L[k].match(/^(\s*)(?:- )?run:\s*(.*)$/);
    if (!m) continue;
    if (m[2] !== "|") { res.push(m[2]); continue; }
    const block = [];
    const indent = L[k].search(/\S/);
    while (k + 1 < L.length && (!L[k + 1].trim() || L[k + 1].search(/\S/) > indent)) block.push(L[++k]);
    res.push(block.join("\n"));
  }
  return res;
};
const tag = `v${version}`, REPO = "EddieKnight1/mazmorras-diarias";
for (const w of ["tests.yml", "release.yml"]) {
  const dir = mkdtempSync(join(tmpdir(), "entrega-"));
  must(`git archive origin/main | tar -x -C "${dir}" && unzip -qo "${zip}" -d "${dir}"`, root, "descomprimir sobre origin/main");
  for (const s of steps(readFileSync(join(dir, ".github/workflows", w), "utf8"))) {
    must(s, dir, `${w}: ${s.trim().split("\n")[0]}`, { TAG: tag, REPO, OWNER: REPO.split("/")[0], GITHUB_REF_NAME: tag });
    console.log(`ok  ${w}: ${s.trim().split("\n")[0]}`);
  }
  if (w === "release.yml") {
    for (const f of ["module.json", "mazmorras-diarias.zip", "release-notes.md"]) if (!existsSync(join(dir, f))) { console.error(`FALLA: la release no genera ${f}`); rmSync(zip); process.exit(1); }
    // El ZIP que instalará Foundry tiene que estar completo por sí solo.
    const inst = mkdtempSync(join(tmpdir(), "foundry-"));
    must(`unzip -qo "${join(dir, "mazmorras-diarias.zip")}" -d "${inst}" && test -f "${inst}/scripts/main.mjs" && cp -r "${dir}/tests" "${dir}/tools" "${inst}/" && node tools/run-tests.mjs "${inst}"`, inst, "ZIP de Foundry");
    console.log("ok  el ZIP que instala Foundry pasa las pruebas");
    rmSync(inst, { recursive: true, force: true });
  }
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\nENTREGA VERIFICADA: ${zip} (${files.length} ficheros, con .github)`);
