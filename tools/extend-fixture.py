#!/usr/bin/env python3
"""v1.1.13: añade a tests/fixtures/actors24-srd52.json los datos que faltaban para JUGAR turnos (no solo auditar):
usos y recarga del objeto, alcance, área, propiedades, concentración y daño medio, desde los YAML de dnd5e.

Uso: python3 tools/extend-fixture.py <repositorio de dnd5e> <fixture>    (necesita PyYAML)
"""
import glob, json, re, sys
import yaml

repo, path = sys.argv[1], sys.argv[2]
src = {}
for f in glob.glob(f"{repo}/packs/_source/actors24/**/*.yml", recursive=True):
    with open(f, encoding="utf8") as h:
        d = yaml.safe_load(h)
    if d.get("type") == "npc":
        src.setdefault(d["name"], []).append(d)

def avg_part(p):
    c = p.get("custom") or {}
    if c.get("enabled"):
        t = 0
        for n, s in re.findall(r"(\d*)d(\d+)", str(c.get("formula") or "")):
            t += int(n or 1) * (int(s) + 1) / 2
        return t
    b = re.search(r"\d+", str(p.get("bonus") or ""))
    return (p.get("number") or 0) * ((p.get("denomination") or 0) + 1) / 2 + (int(b.group()) if b else 0)

missing = 0
with open(path, encoding="utf8") as h:
    actors = json.load(h)
for a in actors:
    cands = src.get(a["name"], [])
    for it in a["items"]:
        s = next((x for d in cands for x in d.get("items", []) if x["_id"] == it["_id"] and x["name"] == it["name"]), None)
        if not s:
            missing += 1
            continue
        sy, out = s["system"], it["system"]
        u = sy.get("uses") or {}
        out["uses"] = {"max": u.get("max") or "", "spent": 0, "recovery": u.get("recovery") or []}
        r = sy.get("range") or {}
        out["range"] = {k: r.get(k) for k in ("value", "long", "reach", "units") if r.get(k) is not None}
        out["properties"] = sy.get("properties") or []
        if sy.get("level") is not None: out["level"] = sy["level"]
        if sy.get("method"): out["method"] = sy["method"]
        t = (sy.get("target") or {}).get("template") or {}
        if t.get("type"): out["target"] = {"template": {k: t.get(k) for k in ("type", "size", "width", "units")}}
        if isinstance(sy.get("type"), dict): out["type"] = {"value": sy["type"].get("value")}
        base = avg_part(((sy.get("damage") or {}).get("base")) or {})
        sa = {k: v for k, v in (sy.get("activities") or {}).items()}
        for act in out["activities"]:
            o = sa.get(act["_id"])
            if not o: continue
            dm = o.get("damage") or {}
            avg = sum(avg_part(p) for p in (dm.get("parts") or []))
            if o.get("type") == "attack" and dm.get("includeBase", True): avg += base
            if avg: act["avg"] = avg
            rg = o.get("range") or {}
            act["range"] = {k: rg.get(k) for k in ("override", "units", "value", "long") if rg.get(k) is not None}
            if o.get("type") == "attack": act["attack"] = {"type": {"value": ((o.get("attack") or {}).get("type") or {}).get("value") or ""}}
with open(path, "w", encoding="utf8") as h:
    json.dump(actors, h, ensure_ascii=False, separators=(",", ":"))
print("actores", len(actors), "objetos sin origen", missing)
