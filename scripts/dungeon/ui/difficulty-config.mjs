// v1.1.12 (backlog 1.1.12 #14, decisión del usuario 16/12) – ventana «Mazmorra: ajustes de dificultad».
// Reúne en una sección los ajustes de la dificultad del módulo y de las regiones: escala y presupuesto, composición de las
// regiones (mínimo de criaturas y de tipos), criaturas jugables al 100 % y el interruptor «Ajustar a la CA del grupo».
// Cada ajuste lleva su descripción (qué activa o desactiva). Los ajustes son de mundo y se guardan con game.settings.

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/**
 * Secciones y campos de la ventana. `key`: ajuste del módulo (registrado con config: false). `type`: bool, number,
 * select o text. Las descripciones son las que ve el GM.
 */
export const DIFFICULTY_SECTIONS = [
  {
    title: "Escala y presupuesto",
    fields: [
      { key: "encounterDefaultDifficulty", type: "select", label: "Dificultad por defecto de las regiones", hint: "Para regiones sin dificultad en el nombre (Encuentro-<ID>-<0..3>).",
        choices: { 0: "0 – Baja", 1: "1 – Moderada", 2: "2 – Difícil (Alta 2024)", 3: "3 – Muy difícil (Alta × factor)" } },
      { key: "veryHardFactor", type: "number", label: "Factor de Muy difícil", hint: "Multiplica el presupuesto Alto en el escalón Muy difícil (1,25 – 2). Los escalones de más arriba se calculan desde Alta.", min: 1.25, max: 2, step: 0.05 },
      { key: "soloMaxDifficulty", type: "select", label: "Dificultad máxima en SOLO", hint: "Con un solo PJ, ninguna región pasa de esta dificultad (jefe incluido).", choices: { 3: "Sin tope", 2: "Difícil", 1: "Moderada" } },
      { key: "partyBudgetFactors", type: "text", label: "Factor de presupuesto por tamaño del grupo", hint: "Factores para 1, 2, 3, 4 y 5 PJ separados por comas (p. ej. 1,1,1,0.9,0.85). 1 = sin cambios." },
      { key: "encounterMinFill", type: "number", label: "Llenado mínimo del presupuesto", hint: "La selección debe alcanzar al menos esta fracción de la mejor combinación posible (más bajo = más variedad).", min: 0.5, max: 1, step: 0.05 },
      { key: "maxCreaturesPerEncounter", type: "number", label: "Máximo de criaturas por región", hint: "0 = sin tope. Si la selección pasa de este número, se quedan las de más XP.", min: 0, max: 20, step: 1 }
    ]
  },
  {
    title: "Composición de las regiones",
    fields: [
      { key: "mixMinCreatures", type: "number", label: "Mínimo de criaturas por región", hint: "Ninguna región con menos criaturas que esto (a igual dificultad). Con 1, se permite una sola criatura.", min: 1, max: 6, step: 1 },
      { key: "mixMinCreaturesBig", type: "number", label: "Mínimo de criaturas con 4 PJ o más", hint: "Para grupos grandes, más criaturas en cada región.", min: 1, max: 8, step: 1 },
      { key: "mixMinKinds", type: "number", label: "Mínimo de tipos de criatura por región", hint: "Cuántas criaturas distintas como mínimo (p. ej. 2: un Gladiador y un Basilisco, no dos Gladiadores). Si la reserva no lo permite, se usa la mejor combinación y se anota «encounter-mix-relaxed».", min: 1, max: 4, step: 1 }
    ]
  },
  {
    title: "Habilidades de las criaturas",
    fields: [
      { key: "abilityStrict", type: "bool", label: "Solo criaturas que el módulo sabe jugar al 100 %", hint: "Activado: al poblar una mazmorra se revisan las habilidades de cada criatura (ataques, salvaciones, conjuros, reacciones, acciones legendarias, auras…). Si alguna habilidad de combate no la sabe usar el módulo, la criatura no se pone y se anota el motivo (encounter-creatures-excluded). Desactivado: se ponen todas, aunque alguna habilidad no se use." }
    ],
    audit: true
  },
  {
    title: "CA del grupo",
    fields: [
      { key: "acAdjust", type: "bool", label: "Ajustar a la CA del grupo", hint: "Activado: al elegir las criaturas de cada región se tiene en cuenta la CA media del grupo. Contra una CA alta para su nivel (referencia: 13 + nivel/4), el presupuesto sube un poco por cada punto de diferencia y se prefieren criaturas con salvaciones o conjuros, que no dependen de acertar. Desactivado: el presupuesto es el de la tabla de 2024." },
      { key: "acAdjustPct", type: "number", label: "Aumento por punto de CA (%)", hint: "Cuánto sube el presupuesto por cada punto de CA media por encima de la referencia.", min: 0, max: 20, step: 1 },
      { key: "acAdjustMax", type: "number", label: "Aumento máximo (%)", hint: "Tope del aumento del presupuesto por la CA.", min: 0, max: 100, step: 5 }
    ]
  }
];

/** Campos de todas las secciones. */
export const DIFFICULTY_FIELDS = DIFFICULTY_SECTIONS.flatMap((s) => s.fields);

/**
 * @param {{ MOD: string, onAudit?: () => Promise<object> }} o
 */
export function makeDifficultyConfigApp({ MOD, onAudit = null }) {
  return class DifficultyConfigApp extends foundry.applications.api.ApplicationV2 {
    static DEFAULT_OPTIONS = {
      id: `${MOD}-difficulty-config`,
      tag: "div",
      classes: ["mazmorra-dg"],
      window: { title: "Mazmorra: ajustes de dificultad", resizable: true, icon: "fas fa-dungeon" },
      position: { width: 640, height: "auto" },
      actions: { save: DifficultyConfigApp.#onSave, audit: DifficultyConfigApp.#onAudit }
    };

    async _renderHTML() {
      const get = (k) => { try { return game.settings.get(MOD, k); } catch (err) { return null; } };
      const field = (f) => {
        const v = get(f.key);
        const id = `${MOD}-dif-${f.key}`;
        let input = "";
        if (f.type === "bool") input = `<input type="checkbox" id="${id}" data-k="${f.key}" data-t="bool" ${v ? "checked" : ""}>`;
        else if (f.type === "select") input = `<select id="${id}" data-k="${f.key}" data-t="number">${Object.entries(f.choices).map(([k, l]) => `<option value="${esc(k)}" ${String(v) === String(k) ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
        else if (f.type === "number") input = `<input type="number" id="${id}" data-k="${f.key}" data-t="number" value="${esc(v)}" ${f.min !== undefined ? `min="${f.min}"` : ""} ${f.max !== undefined ? `max="${f.max}"` : ""} ${f.step !== undefined ? `step="${f.step}"` : ""} style="width:7em">`;
        else input = `<input type="text" id="${id}" data-k="${f.key}" data-t="text" value="${esc(v)}">`;
        return `<div class="form-group" title="${esc(f.hint)}"><label for="${id}">${esc(f.label)}</label><div class="form-fields">${input}</div><p class="hint" style="flex-basis:100%;font-size:85%;margin:.15rem 0 .4rem;opacity:.85">${esc(f.hint)}</p></div>`;
      };
      const el = document.createElement("div");
      el.style.padding = "0.5rem";
      el.innerHTML = DIFFICULTY_SECTIONS.map((s) => `<fieldset style="margin:.4rem 0"><legend>${esc(s.title)}</legend>${s.fields.map(field).join("")}
        ${s.audit && onAudit ? `<button type="button" data-action="audit"><i class="fas fa-clipboard-check"></i> Auditar el compendio de criaturas</button>
          <p class="hint" style="font-size:85%;margin:.25rem 0">Revisa todas las criaturas del compendio: cuántas se pueden jugar enteras y por qué no las demás (va al registro como «creature-audit» y a la consola).</p>` : ""}
        </fieldset>`).join("") + `<button type="button" data-action="save"><i class="fas fa-save"></i> Guardar</button>`;
      return el;
    }

    _replaceHTML(result, content) { content.replaceChildren(result); }

    static async #onSave() {
      const root = this.element;
      for (const inp of root.querySelectorAll("[data-k]")) {
        const k = inp.dataset.k, t = inp.dataset.t;
        let v = t === "bool" ? inp.checked : t === "number" ? Number(inp.value) : String(inp.value ?? "");
        if (t === "number" && !Number.isFinite(v)) continue;
        try { await game.settings.set(MOD, k, v); } catch (err) { ui.notifications.error(`${k}: ${err.message}`); }
      }
      ui.notifications.info("Ajustes de dificultad guardados. Se aplican a las próximas mazmorras.");
    }

    static async #onAudit() {
      if (!onAudit) return;
      ui.notifications.info("Auditando el compendio de criaturas… (puede tardar un poco)");
      try {
        const r = await onAudit();
        console.log(`${MOD} | auditoría de criaturas`, r);
        if (r?.unplayable?.length) console.table(r.unplayable);
        ui.notifications.info(`Criaturas jugables al 100 %: ${r.playable}/${r.creatures} (${r.playablePct} %). Detalle en la consola y en el registro.`, { permanent: true });
      } catch (err) {
        ui.notifications.error(`No se pudo auditar: ${err.message}`);
      }
    }
  };
}
