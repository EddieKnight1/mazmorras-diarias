// Ventana de ajustes "Mazmorra: recompensas" (v0.6.1): derechos, dinero, loot y botón "Regenerar tablas".
// Guarda en el ajuste de mundo dgRewards solo lo que se edita aquí; el resto sale de scripts/rules/loot-rules.js.

import RULES from "../../rules/loot-rules.js";
import { SETTING_REWARDS, mergeConfig, weightTable, TOTAL_WEIGHT, pctForLevel } from "../rewards.mjs";
import { STEP_LABELS } from "../../rules/v111.mjs";
import { XP_BANDS, normalizeXpFactors } from "../../rules/v1115.mjs";
import { categoryOdds, normalizePriceCaps, PRICE_CAPS_DEFAULT } from "../../rules/v1112.mjs";

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const pctTxt = (w) => (w / (TOTAL_WEIGHT / 100)).toLocaleString("es-ES", { maximumFractionDigits: 3 });

export class RewardsConfigApp extends foundry.applications.api.ApplicationV2 {
  /** { core, regenerate: async () => informe } (lo pone index.mjs). */
  static ctx = null;

  static DEFAULT_OPTIONS = {
    id: "mazmorra-dg-rewards",
    tag: "div",
    classes: ["mazmorra-dg"],
    window: { title: "Mazmorra: recompensas y loot", resizable: true, icon: "fas fa-coins" },
    position: { width: 860, height: 720 },
    actions: {
      save: RewardsConfigApp.#onSave,
      defaults: RewardsConfigApp.#onDefaults,
      regenerate: RewardsConfigApp.#onRegenerate
    }
  };

  cfg = null;

  get MOD() { return RewardsConfigApp.ctx.core.MOD; }

  async _prepareContext() {
    this.cfg ??= mergeConfig(game.settings.get(this.MOD, SETTING_REWARDS) ?? {});
    return {};
  }

  async _renderHTML() {
    const c = this.cfg;
    const cats = c.categories;
    const packs = [...game.packs].filter((p) => p.documentName === "Item")
      .map((p) => `<option value="${esc(p.collection)}" ${p.collection === c.pack ? "selected" : ""}>${esc(p.title)} (${esc(p.collection)})</option>`).join("");
    const packKnown = [...game.packs].some((p) => p.collection === c.pack);
    const rightsRow = (k, label) => `<tr><td>${label}</td>${["xp", "coins", "item"].map((r) =>
      `<td><input type="checkbox" data-right="${k}.${r}" ${c.rights[k][r] ? "checked" : ""}></td>`).join("")}</tr>`;
    const anchorRows = c.anchors.map((a, i) => `<tr><td>${esc(a.label)} (nivel ${a.level})</td>${cats.map((cat) =>
      `<td><input type="number" min="0" step="0.001" data-anchor="${i}" data-cat="${cat.id}" value="${a.pct[cat.id]}" style="width:5.5em"></td>`).join("")}</tr>`).join("");
    const el = document.createElement("div");
    el.className = "dg-body dg-rewards";
    el.innerHTML = `
      <section><h3>Derechos al completar</h3>
        <table class="dg-table"><thead><tr><th>PJ</th><th>XP</th><th>Monedas</th><th>Objeto</th></tr></thead><tbody>
          ${rightsRow("alive", "Vivo (también a 0 PG sin estar muerto)")}${rightsRow("dead", "Muerto")}${rightsRow("out", "Huido o expulsado")}
        </tbody></table>
        <p class="dg-hint">Derrota, huida de todos o aborto: sin recompensas. El objeto va al creador si tiene derecho; si no, al siguiente por orden de entrada.</p>
      </section>
      <section><h3>Factor de XP</h3>
        <p class="dg-hint">La XP de las criaturas de cada región se multiplica por el factor de su dificultad y del nivel medio del grupo.
          1 = la XP normal; 0,5 = la mitad; 2 = el doble; 0 = nada. Cuenta la dificultad con la que se ha jugado la región: la del mapa más la de la sala.</p>
        <table class="dg-table"><thead><tr><th>Dificultad de la región</th>${XP_BANDS.map(([a, b]) => `<th>Nivel ${a}–${b}</th>`).join("")}</tr></thead><tbody>${
          normalizeXpFactors(c.xpFactors).map((row, s) => `<tr><td>${esc(STEP_LABELS[s])}</td>${row.map((v, b) => `<td><input type="number" min="0" max="100" step="0.05" data-xpf="${s}.${b}" value="${v}" style="width:4.5em"></td>`).join("")}</tr>`).join("")}</tbody></table>
      </section>
      <section><h3>Dinero</h3>
        <div class="form-group"><label>Base (po)</label><input type="number" min="0" step="1" data-f="base" value="${c.coins.base}">
          <label>Extra por jugador (po)</label><input type="number" min="0" step="1" data-f="extra" value="${c.coins.extra}"></div>
        <p class="dg-hint">bolsa (po) = nivel × (base + extra × (entrados − 1)) × entrados. Se reparte en pc y se entrega en pp, po, pa y pc.</p>
      </section>
      <section><h3>Loot</h3>
        <div class="form-group"><label>Compendio</label><select data-f="pack">${packKnown ? "" : `<option value="${esc(c.pack)}" selected>${esc(c.pack)} (no existe)</option>`}${packs}</select></div>
        <h4>Precio máximo de cada categoría (po)</h4>
        <p class="dg-hint">v1.1.12: la categoría de un objeto es la <b>mayor</b> entre la de su rareza y la de su precio. Así, un objeto
          sin rareza de 1500 po (Armadura de placas) no sale como Común. Al guardar un cambio, las tablas de categoría se rehacen
          solas al arrancar el ejecutor (o con <b>Regenerar tablas</b>).</p>
        <table class="dg-table"><thead><tr>${["trinket", "common", "uncommon", "rare", "veryRare"].map((k) => `<th>${esc(cats.find((x) => x.id === k)?.label ?? k)}</th>`).join("")}<th>${esc(cats.find((x) => x.id === "legendary")?.label ?? "Legendario")}</th></tr></thead>
          <tbody><tr>${["trinket", "common", "uncommon", "rare", "veryRare"].map((k) => `<td><input type="number" min="1" step="1" data-cap="${k}" value="${c.priceCaps?.[k] ?? PRICE_CAPS_DEFAULT[k]}" style="width:6em"></td>`).join("")}<td>sin tope</td></tr></tbody></table>
        <h4>Probabilidad de cada categoría <span class="dg-hint">(solo lectura: sale de la tabla por tramos de abajo)</span></h4>
        <div class="form-group"><label>Nivel del grupo</label><input type="number" min="1" max="20" step="1" data-f="oddsLevel" value="${this.oddsLevel ?? 5}" style="width:5em"></div>
        <div class="dg-odds"></div>
        <p class="dg-hint">Probabilidad (%) en el último nivel de cada tramo; entre tramos se interpola en línea recta. "Nada" = el resto.
          Los cambios se aplican a las tablas al pulsar <b>Regenerar tablas</b>.</p>
        <table class="dg-table"><thead><tr><th>Tramo</th>${cats.map((x) => `<th>${esc(x.label)}</th>`).join("")}</tr></thead><tbody>${anchorRows}</tbody></table>
        <h4>Vista previa por nivel (%)</h4>
        <div class="dg-preview" style="max-height:16rem;overflow:auto"></div>
      </section>
      <div class="dg-buttons">
        <button type="button" data-action="defaults">Valores por defecto</button>
        <button type="button" data-action="regenerate"><i class="fas fa-dice"></i> Regenerar tablas</button>
        <button type="button" class="dg-primary" data-action="save"><i class="fas fa-save"></i> Guardar</button>
      </div>`;
    return el;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
    if (!this._listening) {
      content.addEventListener("input", () => { this.#read(); this.#preview(); });
      this._listening = true;
    }
    this.#preview();
  }

  #read() {
    const root = this.element;
    if (!root) return;
    const c = this.cfg;
    for (const inp of root.querySelectorAll("[data-right]")) {
      const [k, r] = inp.dataset.right.split(".");
      c.rights[k][r] = inp.checked;
    }
    const v = (sel, d) => { const x = Number(root.querySelector(sel)?.value); return Number.isFinite(x) && x >= 0 ? x : d; };
    c.coins.base = v('[data-f="base"]', c.coins.base);
    c.coins.extra = v('[data-f="extra"]', c.coins.extra);
    const xpf = normalizeXpFactors(c.xpFactors);
    for (const inp of root.querySelectorAll("[data-xpf]")) { const [s, b] = inp.dataset.xpf.split("."); xpf[s][b] = inp.value; }
    c.xpFactors = normalizeXpFactors(xpf);
    const caps = { ...(c.priceCaps ?? {}) };
    for (const inp of root.querySelectorAll("[data-cap]")) { const x = Number(inp.value); if (Number.isFinite(x) && x > 0) caps[inp.dataset.cap] = x; }
    c.priceCaps = caps;
    const lv = Number(root.querySelector('[data-f="oddsLevel"]')?.value);
    if (Number.isFinite(lv)) this.oddsLevel = Math.min(20, Math.max(1, Math.round(lv)));
    c.pack = root.querySelector('[data-f="pack"]')?.value || c.pack;
    for (const inp of root.querySelectorAll("[data-anchor]")) {
      const x = Number(inp.value);
      c.anchors[Number(inp.dataset.anchor)].pct[inp.dataset.cat] = Number.isFinite(x) && x >= 0 ? x : 0;
    }
  }

  /** v1.1.12 (#12): probabilidad de cada categoría en un nivel, con y sin el objeto garantizado, y su rango de precio. */
  #odds() {
    const box = this.element?.querySelector(".dg-odds");
    if (!box) return;
    const lv = this.oddsLevel ?? 5;
    const caps = normalizePriceCaps(this.cfg.priceCaps ?? {});
    const o = categoryOdds(pctForLevel(lv, this.cfg.anchors));
    const lo = { trinket: 0, common: caps.trinket, uncommon: caps.common, rare: caps.uncommon, veryRare: caps.rare, legendary: caps.veryRare, artifact: null };
    const fmt = (x) => Number(x).toLocaleString("es-ES", { maximumFractionDigits: 3 });
    const range = (k) => (k === "artifact" ? "por rareza" : k === "legendary" ? `más de ${fmt(lo[k])} po (o por rareza)` : `${lo[k] ? `más de ${fmt(lo[k])} y ` : ""}hasta ${fmt(caps[k])} po (o por rareza)`);
    box.innerHTML = `<table class="dg-table"><thead><tr><th>Categoría</th><th>Precio</th><th>% por tirada</th><th>% del objeto garantizado</th></tr></thead><tbody>${
      o.rows.map((r) => `<tr><td>${esc(this.cfg.categories.find((x) => x.id === r.cat)?.label ?? r.cat)}</td><td>${esc(range(r.cat))}</td><td>${fmt(r.pct)} %</td><td>${fmt(r.guaranteedPct)} %</td></tr>`).join("")
    }<tr><td>Nada</td><td>—</td><td>${fmt(o.nothing)} %</td><td>—</td></tr></tbody></table>
      <p class="dg-hint">«% por tirada»: una tirada de la tabla del nivel ${lv} (loot por criatura y de región). «% del objeto garantizado»: el objeto de final de mazmorra (sin «Nada»).</p>`;
  }

  #preview() {
    this.#odds();
    const box = this.element?.querySelector(".dg-preview");
    if (!box) return;
    const cats = this.cfg.categories;
    const rows = weightTable(this.cfg);
    box.innerHTML = `<table class="dg-table"><thead><tr><th>Nivel</th><th>Nada</th>${cats.map((x) => `<th>${esc(x.label)}</th>`).join("")}</tr></thead><tbody>${
      rows.map((r) => `<tr${r.error ? ' style="color:#b22222"' : ""}><td>${r.nivel}</td><td>${pctTxt(r.nada)}</td>${cats.map((x) => `<td>${pctTxt(r[x.id])}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  }

  #toSave() {
    const c = this.cfg;
    return { rights: c.rights, xpFactors: normalizeXpFactors(c.xpFactors), coins: { base: c.coins.base, extra: c.coins.extra }, trinketMaxGp: c.trinketMaxGp, priceCaps: normalizePriceCaps(c.priceCaps ?? {}), pack: c.pack,
      anchors: c.anchors.map((a) => ({ level: a.level, pct: a.pct })) };
  }

  static async #onSave() {
    this.#read();
    if (weightTable(this.cfg).some((r) => r.error)) return ui.notifications.error("Algún nivel suma más de 100 %. Corrige las probabilidades.");
    await game.settings.set(this.MOD, SETTING_REWARDS, this.#toSave());
    ui.notifications.info("Recompensas guardadas. Las probabilidades llegan a las tablas al pulsar \"Regenerar tablas\"; los precios máximos, también al arrancar el ejecutor.");
  }

  static #onDefaults() {
    this.cfg = mergeConfig({}, RULES);
    this.render();
  }

  static async #onRegenerate() {
    this.#read();
    const { DialogV2 } = foundry.applications.api;
    const ok = await DialogV2.confirm({
      window: { title: "Regenerar tablas de loot" },
      content: "<p>Se guardan estos ajustes y se <b>borran y vuelven a crear</b> las 27 tablas del módulo (20 de nivel y 7 de categoría). Los cambios hechos a mano en ellas se pierden. Las demás tablas no se tocan.</p>",
      rejectClose: false
    });
    if (!ok) return;
    await game.settings.set(this.MOD, SETTING_REWARDS, this.#toSave());
    ui.notifications.info("Regenerando tablas de loot…");
    try {
      const r = await RewardsConfigApp.ctx.regenerate();
      ui.notifications[r.warnings?.length ? "warn" : "info"](`Tablas: ${r.created.length} creadas, ${r.deleted} borradas.${r.warnings?.length ? ` ${r.warnings.join(" · ")}` : ""}`, { permanent: !!r.warnings?.length });
    } catch (err) {
      ui.notifications.error(`No se pudieron regenerar las tablas: ${err.message}`);
    }
  }
}
