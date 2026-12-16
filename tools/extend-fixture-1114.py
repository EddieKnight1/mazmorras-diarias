#!/usr/bin/env python3
"""v1.1.14: completa tests/fixtures/actors24-srd52.json para la auditoría TOTAL: descripciones enteras (antes cortadas a 600
caracteres), curación de las actividades, cambios de los efectos, condición y objetivo de las actividades, y de la ficha las
defensas, inmunidades, sentidos, velocidades, tamaño, hábitat, PG, CA y recursos (acciones legendarias, guarida).

Uso: python3 tools/extend-fixture-1114.py <repositorio de dnd5e> <fixture>    (necesita PyYAML)
"""
import glob, json, sys
import yaml

repo, path = sys.argv[1], sys.argv[2]
src = {}
for f in glob.glob(f"{repo}/packs/_source/actors24/**/*.yml", recursive=True):
    with open(f, encoding="utf8") as h:
        d = yaml.safe_load(h)
    if d.get("type") == "npc":
        src.setdefault(d["name"], []).append(d)

pick = lambda d, ks: {k: d[k] for k in ks if d.get(k) not in (None, "", [], {}, 0, False)}
missing = cut = 0
with open(path, encoding="utf8") as h:
    actors = json.load(h)
for a in actors:
    ids = {i["_id"] for i in a["items"]}
    cands = src.get(a["name"], [])
    d = max(cands, key=lambda c: len(ids & {i["_id"] for i in c["items"]}), default=None)
    if not d:
        missing += 1
        continue
    s, out = d["system"], a["system"]
    a["_id"] = d["_id"]
    at, tr, re = s["attributes"], s["traits"], s.get("resources") or {}
    out["attributes"]["movement"] = pick(at.get("movement") or {}, ("walk", "fly", "climb", "swim", "burrow", "hover", "units"))
    out["attributes"]["senses"] = pick((at.get("senses") or {}).get("ranges") or at.get("senses") or {}, ("darkvision", "blindsight", "tremorsense", "truesight"))
    out["attributes"]["hp"] = pick(at.get("hp") or {}, ("max", "formula"))
    out["traits"] = {"size": tr.get("size")}
    for k in ("dr", "di", "dv", "ci"):
        v = pick(tr.get(k) or {}, ("value", "custom"))
        if v: out["traits"][k] = v
    if (tr.get("dm") or {}).get("amount"): out["traits"]["dm"] = {"amount": tr["dm"]["amount"]}
    out["resources"] = {k: v for k, v in (("legact", pick(re.get("legact") or {}, ("max",))), ("legres", pick(re.get("legres") or {}, ("max",))), ("lair", pick(re.get("lair") or {}, ("value", "inside")))) if v}
    out["details"]["type"] = {"value": ((s["details"].get("type") or {}).get("value"))}
    hab = (s["details"].get("habitat") or {}).get("value") or []
    if hab: out["details"]["habitat"] = {"value": [{"type": h.get("type")} for h in hab]}
    for it in a["items"]:
        o = next((x for x in d["items"] if x["_id"] == it["_id"]), None)
        if not o:
            missing += 1
            continue
        if it["type"] != "spell":
            full = (o["system"].get("description") or {}).get("value") or ""
            if full != it["system"]["description"]["value"]: cut += 1
            it["system"]["description"]["value"] = full
        for e in it.get("effects") or []:
            oe = next((x for x in o.get("effects") or [] if x["_id"] == e["_id"]), None)
            ch = (oe or {}).get("changes") or ((oe or {}).get("system") or {}).get("changes") or []
            if ch: e["changes"] = [pick(c, ("key", "value", "mode", "type")) for c in ch]
        for act in it["system"]["activities"]:
            oa = (o["system"].get("activities") or {}).get(act["_id"]) or {}
            if oa.get("type") == "heal": act["healing"] = oa.get("healing")
with open(path, "w", encoding="utf8") as h:
    json.dump(actors, h, ensure_ascii=False, separators=(",", ":"))
print("actores", len(actors), "sin origen", missing, "descripciones completadas", cut)
