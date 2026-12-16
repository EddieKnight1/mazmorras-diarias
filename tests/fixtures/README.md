# Datos de prueba

`actors24-srd52.json`: los 380 PNJ del compendio `dnd5e.actors24` (SRD 5.2) del sistema dnd5e de Foundry
(`packs/_source/actors24` del repositorio foundryvtt/dnd5e, rama por defecto, 16/12/2026), reducidos a lo que usa la
auditoría de habilidades: nombre, VD, características, y por objeto su tipo, identificador, descripción (600 caracteres),
efectos (estados) y actividades (tipo, activación, salvación, efectos, conjuro, daño, usos, alcance, fórmula de la tirada).

Contenido del SRD 5.2 de Wizards of the Coast, con licencia Creative Commons Attribution 4.0 International
(https://creativecommons.org/licenses/by/4.0/). Se regenera con el script de la v1.1.12 descrito en
`claude/backlog-1.1.12.md` (punto 11) y se audita con `node tools/audit-creatures.mjs [--detalle]`.
