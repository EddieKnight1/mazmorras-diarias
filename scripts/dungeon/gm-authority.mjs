// v1.1.9 (backlog 1.1.9 #11): el «GM activo» de Foundry es la cuenta ejecutora del módulo.
//
// Quién decide: socketlib (Midi-QOL, DAE y los demás que lo usan) manda cada `executeAsGM` a `game.users.activeGM`; el
// GM que recibe el mensaje solo lo ejecuta si `game.users.activeGM?.isSelf`. dnd5e y el núcleo usan el mismo getter para
// sus automatismos de GM. Este módulo envuelve ese getter (y `User#isActiveGM`) en todos los navegadores para que
// devuelva la cuenta del ajuste «Cuenta GM ejecutora» cuando está conectada (regla pura `pickActiveGM`, rules/v119.mjs).
//
// Garantías y límites:
//  - todos los navegadores leen el mismo ajuste del mundo y la misma lista de usuarios conectados → eligen el mismo GM;
//  - un navegador con una versión del módulo sin este cambio (cliente 1.1.8) no aplica la regla; solo importa en los
//    navegadores de GM (son los que reciben las peticiones), así que basta con recargar los GM tras actualizar;
//  - un módulo que elija GM sin pasar por `game.users.activeGM` (p. ej. el «Preferred GM» de Midi) no se ve afectado: se
//    detecta y se avisa (`gm-authority`, `gm-delegate`).
//  - si la cuenta ejecutora no está conectada, manda Foundry (los demás módulos siguen funcionando con otro GM).

import { pickActiveGM } from "../rules/v119.mjs";

/**
 * Envuelve `Users#activeGM` y `User#isActiveGM`.
 * @param {{ mod: string, Users: Function|null, User: Function|null, libWrapper?: object|null,
 *   getConfig: () => { enabled: boolean, configuredId: string }, getUsers: () => Iterable<object> }} o
 *   getConfig puede lanzar (ajustes aún sin registrar): entonces manda Foundry.
 * @returns {{ mode: "libWrapper"|"directo"|"no disponible", explain: () => object }}
 *   mode: cómo se instaló; explain(): estado actual (para la consola y el registro).
 * Efecto secundario: cambia el prototipo de Users y User (una sola vez por página).
 */
export function installGmAuthority({ mod, Users, User, libWrapper = null, getConfig, getUsers }) {
  const usersProto = Users?.prototype;
  const userProto = User?.prototype;
  const desc = usersProto ? findGetter(usersProto, "activeGM") : null;
  if (!desc?.get) return { mode: "no disponible", explain: () => ({ mode: "no disponible", why: "Users#activeGM no encontrado" }) };
  const originalGet = desc.get;
  const decide = (original) => {
    let cfg;
    try { cfg = getConfig(); } catch (err) { return { user: original, overridden: false, why: "ajustes sin cargar" }; }
    return pickActiveGM({ enabled: cfg.enabled, configuredId: cfg.configuredId, users: getUsers(), original });
  };
  let mode = null;
  const fdocs = globalThis.foundry?.documents;
  const path = fdocs?.collections?.Users === Users ? "foundry.documents.collections.Users.prototype.activeGM" : null;
  const ipath = userProto && findGetter(userProto, "isActiveGM")?.get && fdocs?.User === User ? "foundry.documents.User.prototype.isActiveGM" : null;
  if (libWrapper?.register && path) {
    try {
      libWrapper.register(mod, path, function (wrapped, ...args) { return decide(wrapped(...args)).user; }, "WRAPPER");
      if (ipath) libWrapper.register(mod, ipath, function (wrapped, ...args) { return isActive(this, wrapped(...args)); }, "WRAPPER");
      mode = "libWrapper";
    } catch (err) {
      console.warn(`${mod} | libWrapper no pudo envolver activeGM; se usa el cambio directo`, err);
    }
  }
  if (!mode) {
    Object.defineProperty(usersProto, "activeGM", { ...desc, get() { return decide(originalGet.call(this)).user; } });
    const idesc = userProto ? findGetter(userProto, "isActiveGM") : null;
    if (idesc?.get) {
      const origIs = idesc.get;
      Object.defineProperty(userProto, "isActiveGM", { ...idesc, get() { return isActive(this, origIs.call(this)); } });
    }
    mode = "directo";
  }
  // Coherente con el getter envuelto: si la regla eligió a otro GM, el resultado de Foundry no vale.
  function isActive(user, foundryValue) {
    const users = globalThis.game?.users;
    if (!users) return foundryValue;
    const r = decide(originalGet.call(users));
    return r.overridden ? r.user?.id === user?.id : foundryValue;
  }
  return {
    mode,
    explain() {
      const users = globalThis.game?.users;
      const original = users ? originalGet.call(users) : null;
      const r = decide(original);
      return { mode, foundryWouldPick: original?.name ?? null, activeGM: r.user?.name ?? null, overridden: r.overridden, why: r.why };
    }
  };
}

/** Busca el descriptor de un getter en la cadena de prototipos. */
function findGetter(proto, name) {
  for (let p = proto; p && p !== Object.prototype; p = Object.getPrototypeOf(p)) {
    const d = Object.getOwnPropertyDescriptor(p, name);
    if (d) return d;
  }
  return null;
}
