// v1.1.14: genera scripts/data/srd-creature-text.mjs (texto inglés de los rasgos del SRD 5.2) desde el fixture de pruebas. Lo usa la
// auditoría cuando la ficha está traducida y no trae el original de Babele. Uso: node tools/build-creature-text.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const actors = JSON.parse(fs.readFileSync(path.join(root, "tests/fixtures/actors24-srd52.json"), "utf8"));
const texts = [], index = new Map(), out = {};
for (const a of actors) {
  if (a.system?.details?.cr == null) continue;
  const row = {};
  for (const i of a.items) {
    if (i.type === "spell") continue;
    const t = i.system?.description?.value ?? "";
    if (!index.has(t)) { index.set(t, texts.length); texts.push(t); }
    row[i._id] = index.get(t);
  }
  out[a._id] = [a.name, row];
}
fs.mkdirSync(path.join(root, "scripts/data"), { recursive: true });
fs.writeFileSync(path.join(root, "scripts/data/srd-creature-text.mjs"), `// GENERADO por tools/build-creature-text.mjs. No editar a mano.
// Contenido del System Reference Document 5.2 de Wizards of the Coast LLC, con licencia Creative Commons Attribution 4.0
// International (https://creativecommons.org/licenses/by/4.0/), tomado del compendio dnd5e.actors24 (dnd5e 6.1.2).
const TEXTS = ${JSON.stringify(texts, null, 0).replace(/","/g, '",\n"')};
const CREATURES = ${JSON.stringify(out).replace(/\]\,"/g, '],\n"')};
/** Texto inglés de un objeto de una criatura del SRD (ids del compendio), o null. */
export const srdText = (actorId, itemId) => TEXTS[CREATURES[actorId]?.[1]?.[itemId]] ?? null;
/** Nombre inglés de la criatura, o null. */
export const srdName = (actorId) => CREATURES[actorId]?.[0] ?? null;
`);
console.log("criaturas", Object.keys(out).length, "textos", texts.length);
