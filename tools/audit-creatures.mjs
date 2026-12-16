// v1.1.12 (backlog #11): auditoría de las habilidades de las criaturas del compendio SRD 5.2 (dnd5e.actors24) con las
// reglas puras del módulo. Uso: node tools/audit-creatures.mjs [ruta del JSON] [--detalle]
// El JSON sale de los YAML de packs/_source/actors24 del repositorio de dnd5e (tests/fixtures/actors24-srd52.json).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const { auditActor, auditSummary } = await import(path.join(here, "../scripts/rules/v1112.mjs"));
const file = process.argv.find((a) => a.endsWith(".json")) ?? path.join(here, "../tests/fixtures/actors24-srd52.json");
const actors = JSON.parse(fs.readFileSync(file, "utf8"));
const audits = actors.map((a) => auditActor(a));
const s = auditSummary(audits);
console.log(JSON.stringify({ ...s, reasons: s.reasons.slice(0, 20) }, null, 1));
if (process.argv.includes("--detalle")) for (const a of audits.filter((x) => !x.playable)) console.log(`${a.name} (VD ${a.cr}): ${a.unsupported.join(" | ")}`);
