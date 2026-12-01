// v1.1.0 – Bloque D: ventanas del loot.
//  - Jugador: votación Necesidad / Codicia / Paso con cuenta atrás (dg.loot-open / dg.loot-close; voto con dg.loot).
//  - GM: loot de la plantilla y de cada región de encuentro (flags `loot` de la escena y de las regiones).

import { normalizeLoot, parseItemList, SCENE_LOOT_DEFAULT, REGION_LOOT_DEFAULT, VOTE_ES } from "../loot-plan.mjs";

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const left = (deadline) => Math.max(0, Math.ceil((deadline - Date.now()) / 1000));

/** Cliente del jugador: ventana de votación. net: Net. */
export function initLootVoteClient(net, MOD) {
  let last = null; // último reparto recibido (para volver a abrir la ventana)
  let dlg = null;
  const close = () => { try { dlg?.close?.({ force: true }); } catch (err) { /* nada */ } dlg = null; };
  const open = async (msg) => {
    last = msg;
    close();
    const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
    if (!DialogV2) return;
    // v1.1.1 (punto 26): valor en po y rareza de cada objeto ("sin valor" en gris si no tiene precio).
    const RCOL = { common: "#5a5a5a", uncommon: "#1f8a3a", rare: "#1f5fb8", veryRare: "#7b2fb5", veryrare: "#7b2fb5", legendary: "#c26a00", artifact: "#a3261f" };
    const value = (it) => (it.gp === null || it.gp === undefined ? `<span style="color:#888">sin valor</span>` : `<b>${esc(it.value ?? `${it.gp} po`)}</b>`);
    const rarity = (it) => (it.rarity ? ` · <span style="color:${RCOL[it.rarityKey] ?? "inherit"}">${esc(it.rarity)}</span>` : "");
    const rows = msg.items.map((it) => `<tr><td><b>${esc(it.name)}</b> · ${value(it)}${rarity(it)}<br><small>${esc(it.source ?? "")}</small></td>
      ${["need", "greed", "pass"].map((v) => `<td style="text-align:center"><input type="radio" name="v${it.idx}" value="${v}" ${v === "pass" ? "checked" : ""}></td>`).join("")}</tr>`).join("");
    dlg = new DialogV2({
      window: { title: "Reparto del botín" },
      content: `<div class="dg-loot"><p>Elige para cada objeto. <b>Necesidad</b> gana a <b>Codicia</b>; entre iguales, 1d100. Si todos pasan, se sortea entre todos.</p>
        <table><thead><tr><th>Objeto</th><th>${VOTE_ES.need}</th><th>${VOTE_ES.greed}</th><th>${VOTE_ES.pass}</th></tr></thead><tbody>${rows}</tbody></table>
        <p>Te quedan <b data-dg-left>${left(msg.deadline)}</b> s. Sin voto cuenta como Paso.</p></div>`,
      buttons: [{ action: "send", label: "Enviar mi voto", default: true, callback: (event, button) => {
        const form = button.form;
        const votes = {};
        for (const it of msg.items) votes[it.idx] = form.querySelector(`input[name="v${it.idx}"]:checked`)?.value ?? "pass";
        net.request("dg.loot", { runId: msg.runId, votes }, 10000)
          .then(() => ui.notifications.info("Voto enviado. Espera al resto del grupo."))
          .catch((err) => ui.notifications.warn(err.message));
        return true;
      } }],
      rejectClose: false
    });
    await dlg.render({ force: true });
    const tick = setInterval(() => {
      const el = dlg?.element?.querySelector?.("[data-dg-left]");
      if (el) el.textContent = String(left(msg.deadline));
      if (!dlg || left(msg.deadline) <= 0) { clearInterval(tick); close(); }
    }, 1000);
  };
  net.on("dg.loot-open", (msg) => open(msg).catch((err) => console.error(`${MOD} | reparto`, err)));
  net.on("dg.loot-close", () => { last = null; close(); });
  return {
    reopen() {
      if (!last || left(last.deadline) <= 0) { ui.notifications.info("No hay ningún reparto abierto."); return false; }
      open(last);
      return true;
    }
  };
}

/** GM: loot de la plantilla (escena) y de sus regiones de encuentro. core: { MOD, encounterRegions }. */
export async function openSceneLoot(core, scene) {
  if (!game.user.isGM) throw new Error("Solo un GM.");
  if (!scene) throw new Error("Abre la escena de la plantilla.");
  const MOD = core.MOD;
  const regions = core.encounterRegions(scene);
  const sl = normalizeLoot(scene.getFlag(MOD, "loot"), SCENE_LOOT_DEFAULT);
  const itemsText = (lt) => lt.items.map((x) => `${x.uuid}${x.qty > 1 ? ` x${x.qty}` : ""}`).join(", ");
  const block = (key, title, lt, isScene) => `<fieldset><legend>${esc(title)}</legend>
    <div class="form-group"><label>Monedas</label><select name="${key}.mode">
      ${isScene ? `<option value="purse" ${lt.coins.mode === "purse" ? "selected" : ""}>Bolsa por nivel (como en la 1.0.2)</option>` : ""}
      <option value="formula" ${lt.coins.mode === "formula" ? "selected" : ""}>Fórmula (po)</option>
      <option value="none" ${lt.coins.mode === "none" ? "selected" : ""}>Ninguna</option></select>
      <input type="text" name="${key}.formula" value="${esc(lt.coins.formula)}" placeholder="2d6*10"></div>
    <div class="form-group"><label>Tiradas en la tabla del nivel</label><input type="number" name="${key}.rolls" min="0" max="10" value="${lt.rolls}"></div>
    <div class="form-group"><label>Objetos fijos (UUID, "x2" para cantidad)</label><input type="text" name="${key}.items" value="${esc(itemsText(lt))}" placeholder="Compendium.dnd5e.equipment24.Item.xxxx x1"></div></fieldset>`;
  const content = `<div class="dg-loot-config"><p>Sin configurar, la plantilla da lo de la 1.0.2: bolsa por nivel y una tirada. El loot de una región solo se da si su encuentro se resuelve.</p>
    ${block("scene", `Plantilla: ${scene.name}`, sl, true)}
    ${regions.map((r, i) => block(`r${i}`, `${r.boss ? "Jefe" : "Encuentro"}: ${r.region.name}`, normalizeLoot(r.region.getFlag?.(MOD, "loot"), REGION_LOOT_DEFAULT), false)).join("")}</div>`;
  const read = (form, key, def) => normalizeLoot({
    coins: { mode: form.elements[`${key}.mode`]?.value, formula: form.elements[`${key}.formula`]?.value },
    rolls: form.elements[`${key}.rolls`]?.value, items: parseItemList(form.elements[`${key}.items`]?.value)
  }, def);
  const res = await foundry.applications.api.DialogV2.prompt({
    window: { title: "Loot de la plantilla" }, content, rejectClose: false,
    ok: { label: "Guardar", callback: (event, button) => ({ scene: read(button.form, "scene", SCENE_LOOT_DEFAULT), regions: regions.map((r, i) => read(button.form, `r${i}`, REGION_LOOT_DEFAULT)) }) }
  });
  if (!res) return null;
  await scene.setFlag(MOD, "loot", res.scene);
  for (let i = 0; i < regions.length; i++) await regions[i].region.setFlag(MOD, "loot", res.regions[i]);
  ui.notifications.info(`Loot guardado en "${scene.name}" y ${regions.length} región(es).`);
  return res;
}
