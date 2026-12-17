// v1.1.18 (claude/backlog-1.1.18.md): reglas puras. Sin Foundry: entran datos, salen decisiones.

const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const plain = (html) => String(html ?? "").replace(/<[^>]*>/g, " ").replace(/&[a-z]+;|&#\d+;/gi, " ").replace(/\s+/g, " ").trim();

/* ======================= 1: atacar antes de tirar la iniciativa ======================= */

/**
 * Decisión del usuario (17/12, 15:13). Si el primer turno es de quien atacó, su ataque sale solo y con ventaja. Si no, no se hace ni
 * gasta nada, y quien estaba en sigilo lo conserva.
 * @param {{ hidden?: boolean, myTurn?: boolean, type?: string }} o  type: tipo de la actividad guardada
 * @returns {{ launch: boolean, advantage: boolean, keepsStealth: boolean }}
 */
export function heldAttack({ hidden = false, myTurn = false, type = "attack" } = {}) {
  const launch = !!myTurn && ["attack", "save"].includes(type);
  return { launch, advantage: launch && type === "attack", keepsStealth: !launch && !!hidden };
}

/* ======================= 2: duración propia de un efecto ======================= */

/** ¿Trae el efecto una duración suya? En Foundry 14, uno sin duración tiene `value: Infinity`, no null. */
export const hasOwnDuration = (d = {}) => [d?.value, d?.seconds, d?.rounds, d?.turns].some((v) => v !== null && v !== "" && Number.isFinite(Number(v)) && Number(v) > 0);

/* ======================= 8: pausas ======================= */

/** Milisegundos de una pausa configurada en segundos, entre 0 y el máximo. */
export const pauseMs = (seconds, max) => Math.round(Math.min(Math.max(0, num(seconds)), max) * 1000);

/* ======================= 9: a quién protege una reacción de defensa ======================= */

const OTHER = /hits? (?:the wearer|the bearer|an ally|another|a (?:friendly )?creature (?:other|within|you|it)|one of its allies)|(?:impacta|acierta|golpea) (?:a |al |contra )?(?:la |el |un |una )?(?:portador|aliad[oa]|otr[oa]|criatura (?:distinta|a menos|situada)|quien (?:lleve|lleva|porte|porta))|amulet|amuleto/i;
/** ¿La reacción que sube la CA defiende a la propia criatura? «Protection» del Guardián escudo es para quien lleva su amuleto. */
export const defendsSelf = (text) => !OTHER.test(plain(text));

/* ======================= 11: concentración ======================= */

const WAR_CASTER = /\bwar[- ]caster\b|lanzador (?:de conjuros )?(?:de guerra|en combate)|mago de guerra/i;
export const isWarCaster = (i) => WAR_CASTER.test(`${i?.identifier ?? ""} ${i?.name ?? ""} ${i?.originalName ?? ""}`);

/**
 * Ventaja o desventaja de la salvación de concentración.
 * @param {{ warCaster?: boolean, mode?: number, flags?: { advantage?: boolean, disadvantage?: boolean } }} o
 *   mode: el de dnd5e (`attributes.concentration.roll.mode`); flags: los de Midi
 * @returns {{ advantage: boolean, disadvantage: boolean, why: string }}
 */
export function concentrationEdge({ warCaster = false, mode = 0, flags = {} } = {}) {
  const advantage = !!warCaster || num(mode) > 0 || !!flags.advantage, disadvantage = num(mode) < 0 || !!flags.disadvantage;
  return { advantage, disadvantage, why: warCaster ? "War Caster" : advantage ? "un rasgo o efecto tuyo" : "" };
}
/** Daño recibido contando lo que absorben los PG temporales. */
export const damageTaken = (before = {}, after = {}) => Math.max(0, num(before.value) + num(before.temp) - num(after.value) - num(after.temp));

/* ======================= 3: integridad ======================= */

/** Campos que cambian solos al gastar un uso. Con cualquier otro, no basta con decir «uso gastado». */
export const onlySpendsUses = (paths = []) => paths.every((p) => /^system\.uses\.spent$|^system\.quantity$|^flags(\.|$)|^sort$|^_id$|^_stats(\.|$)/.test(p));
