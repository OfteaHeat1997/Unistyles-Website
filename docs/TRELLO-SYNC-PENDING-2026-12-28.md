# Trello reconciliation draft · UniStyles Web 2026
Board requested: https://trello.com/b/jSKf3p9D/unistyles-web-2026
Date: 2026-12-28

**NOT SYNCED TO TRELLO.** The current ChatGPT session does not have authenticated Trello read/write tools and the board is not publicly readable through the available web tool. These are suggested card updates based on verified GitHub and Drive evidence, not a reconstruction of actual current Trello lists or assignments. Before applying: inspect existing cards and update them instead of creating duplicates.

## In progress
1. **Directus — conectar contenido de todas las páginas y vista previa**  
   PR https://github.com/OfteaHeat1997/Unistyles-Website/pull/2 — draft, mergeable false. Existing page/content connection work; FAQ, Terms and Privacy support added in branch; no production deployment confirmed. Next: reconcile current master, test actual CMS field access and preview under an authorized editor.
2. **Catálogo Directus — comprobar productos, variantes, fotos y logos**  
   Product listing/detail uses Directus. Still requires inventory cross-check and validation of image/gallery data. Avoid marking complete based on code presence.
3. **Manual de Nelsy — capturas y ejercicios reales**  
   Drive file `00_Directus_Para_Nelsy.pdf` modified 2026-12-28 15:33 UTC; verify what it actually documents against live CMS and replace only after verified screens and permissions.

## Blocked / needs verification
4. **CI de PR #2 — backend integration test**  
   Earlier GitHub Actions run 52327165042 failed on `generateToken is not a function` in backend delivery test; frontend build job passed. Current branch must be retested after new commits and master reconciliation.
5. **Editor visual Directus en producción**  
   Preview route exists for Home/About/Contact/FAQ/Shipping. Confirm the editor loads, saves, updates images and works for Nelsy's restricted role on the deployed host.
6. **Checkout + pagos + delivery + correo**  
   Separate from CMS publishing. Coordinate pending database/zone setup and real provider tests with production team. Do not equate merged source code with successful transactions or email delivery.
7. **Reconciliar ramas simultáneas sin sobrescribir trabajo**  
   `master` and `codex/directus-portada-marcas` diverged as of this report; PR #2 is draft and has conflicts. Retain all independent work.

## Research / design backlog
8. **UX/UI research — consolidar evidencia y decisiones**  
   Drive `UNISTYLES_RESEARCH` exists; stakeholder findings are documented but must not be presented as customer research. Link evidence to each important Figma frame and site change.
9. **Probar flujos en Figma con usuarios**  
   Figma V2 prototype record describes 71 connections (historical), but missing screens and usability tests are documented. Do not mark user tests as completed.

## Completed, but only to the stated scope
- **Repositorio y documentación identificados (discovery)**: inspected current GitHub repo, main Drive folders and Figma page structure.
- **Auditoría estática de páginas Directus**: added `docs/UNISTYLES-CMS-AUDIT-2026-12-28.md` to PR branch and new CMS FAQ, Terms and Privacy source changes. Build/tests of new commits not yet confirmed.

Do not assign card owners, due dates or Done state without current Trello data and supporting completion evidence.
