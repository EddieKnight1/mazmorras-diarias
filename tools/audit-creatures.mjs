// Auditoría de las criaturas del SRD 5.2 (dnd5e.actors24) con las reglas puras del módulo.
// v1.1.14: auditoría TOTAL (scripts/rules/v1114.mjs): cada objeto y cada frase de la ficha.
// Uso: node tools/audit-creatures.mjs [ruta del JSON] [--midi | --sin-apartar] [--detalle | --md]
//   --midi         con Midi-QOL activo. Desde la 1.1.15 el motor propio lo aparta en la mazmorra: mismo resultado que sin él
//   --sin-apartar  con una versión de Midi que no se puede apartar (lo que depende del motor propio cuenta como falta)
//   --detalle  qué le falta a cada criatura
//   --md       informe en Markdown: motivos y criaturas
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const { auditCreature, creatureSummary } = await import(path.join(here, "../scripts/rules/v1114.mjs"));
const has = (f) => process.argv.includes(f);
const file = process.argv.find((a) => a.endsWith(".json")) ?? path.join(here, "../tests/fixtures/actors24-srd52.json");
// Sin VD = invocadas por un conjuro o un objeto: no se colocan en una mazmorra.
const actors = JSON.parse(fs.readFileSync(file, "utf8")).filter((a) => a.system?.details?.cr != null);
const audits = actors.map((a) => auditCreature(a, { midi: has("--sin-apartar") })).sort((a, b) => a.cr - b.cr || a.name.localeCompare(b.name));
const s = creatureSummary(audits);
const cr = (v) => ({ 0.125: "1/8", 0.25: "1/4", 0.5: "1/2" })[v] ?? String(v);
/** Lo que falta, con la frase cuando no hay regla para ella. */
const lacks = (a) => [...new Set(a.elements.filter((e) => e.status === "missing").map((e) => (e.why === "texto sin regla" ? `${e.item}: «${e.text}»` : `${e.item}: ${e.why}`)))];
if (has("--md")) {
  console.log(`| Qué falta | Criaturas | Solo le falta eso |\n|---|---|---|`);
  for (const r of s.reasons) console.log(`| ${r.why === "texto sin regla" ? "Textos propios de una criatura (detalle abajo)" : r.why} | ${r.creatures} | ${r.only || ""} |`);
  console.log(`\n## Completas (${s.playable})\n`);
  const by = Map.groupBy ? Map.groupBy(audits.filter((a) => a.playable), (a) => a.cr) : audits.filter((a) => a.playable).reduce((m, a) => m.set(a.cr, [...(m.get(a.cr) ?? []), a]), new Map());
  for (const [k, list] of by) console.log(`- **VD ${cr(k)}:** ${list.map((a) => a.name).join(", ")}`);
  console.log(`\n## Incompletas (${s.creatures - s.playable}): qué le falta a cada una\n`);
  for (const a of audits.filter((x) => !x.playable)) console.log(`- **${a.name}** (VD ${cr(a.cr)}): ${lacks(a).join(" · ")}`);
} else {
  console.log(JSON.stringify({ ...s, reasons: s.reasons.slice(0, 25) }, null, 1));
  if (has("--detalle")) for (const a of audits.filter((x) => !x.playable)) console.log(`${a.name} (VD ${cr(a.cr)}): ${lacks(a).join(" | ")}`);
}
