/**
 * BLOC 117 — PLUS DE DEMI-GARDE NI DE GARDE ET DEMIE, POUR PERSONNE
 * (21 déc. 2026).
 *
 * Joue les migrations 131 puis 132 sur des tables réduites :
 *   - personne (superviseur, bureau, admin, traitement sans compte) ne
 *     pose plus X05 ni X15, ni sur une fiche ni dans les pointages ;
 *   - le pointage ancien en X05 reste, se relit, et ses autres champs
 *     se modifient encore ; on peut aussi le passer à une autre lettre ;
 *   - les automatisations, raccourcis et programmations les refusent ;
 *   - aucun écran ne les propose plus.
 *
 *   node supabase/tests/plus-de-demi-garde.test.mjs
 */
import { PGlite } from '@electric-sql/pglite'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ICI = path.dirname(fileURLToPath(import.meta.url))
const MIG = path.join(ICI, '..', 'migrations')
const SRC = path.join(ICI, '..', '..', 'src')
const db = new PGlite()
let P = 0, F = 0
const ok = (nom, vrai, detail = '') => {
  if (vrai) { P++; console.log('    ✓ ' + nom) }
  else { F++; console.log('    ✗ ' + nom + (detail ? ' — ' + detail : '')) }
}
const refuse = async (sql) => {
  try { await db.exec(sql); return null } catch (e) { return e.message }
}
const role = (r) => db.exec(`update qui set role = ${r === null ? 'null' : `'${r}'`}`)

await db.exec(`
  create type public.user_role as enum ('superviseur', 'validator', 'admin');
  create table public.qui (role public.user_role);
  insert into qui values (null);
  create function public.current_user_role() returns public.user_role
    language sql stable as $$ select role from public.qui $$;
  create table public.fiches_presence_lignes (
    id serial primary key, employee_id int, type_garde text, remarque text
  );
  create table public.pointages (
    id serial primary key, employee_id int, pointed_on date, type_garde text,
    status text,
    constraint pointages_type_garde_check check (type_garde = any (array[
      'X05','X','X15','XX','RT','M','C','CS','AJ','F','XF','R']))
  );
  -- Le pointage de septembre, posé avant la règle.
  insert into pointages (employee_id, pointed_on, type_garde, status)
    values (1, '2026-09-28', 'X05', 'validated');
  create table public.automatisations (id serial primary key, nom text, lettre_travail text, lettre_repos text);
  create table public.raccourcis_pointage (id serial primary key, nom text, statut_travail text);
  create table public.programmations_pointage (id serial primary key, statut_travail text);
  insert into automatisations (nom, lettre_travail, lettre_repos) values ('A', 'X', 'R');
  insert into raccourcis_pointage (nom, statut_travail) values ('R', 'X');
  insert into programmations_pointage (statut_travail) values ('XX');
`)
await db.exec(fs.readFileSync(path.join(MIG, '131_superviseur_sans_demi_garde.sql'), 'utf8'))
await db.exec(fs.readFileSync(path.join(MIG, '132_plus_de_demi_garde.sql'), 'utf8'))

for (const r of ['superviseur', 'validator', 'admin', null]) {
  console.log(`\n  Rôle ${r ?? 'sans compte'}`)
  await role(r)
  for (const l of ['X05', 'X15']) {
    ok(`fiche : insérer ${l} refusé`,
       (await refuse(`insert into fiches_presence_lignes (employee_id, type_garde) values (9, '${l}')`)) !== null)
    ok(`pointage : insérer ${l} refusé`,
       (await refuse(`insert into pointages (employee_id, pointed_on, type_garde) values (9, '2026-12-21', '${l}')`)) !== null)
  }
  ok('fiche : insérer X passe',
     (await refuse(`insert into fiches_presence_lignes (employee_id, type_garde) values (2, 'X')`)) === null)
  ok('fiche : changer X vers X15 refusé',
     (await refuse(`update fiches_presence_lignes set type_garde = 'X15' where employee_id = 2`)) !== null)
  ok('pointage : insérer XX passe',
     (await refuse(`insert into pointages (employee_id, pointed_on, type_garde) values (2, '2026-12-21', 'XX')`)) === null)
  ok('pointage : changer XX vers X05 refusé',
     (await refuse(`update pointages set type_garde = 'X05' where employee_id = 2`)) !== null)
  await db.exec(`delete from fiches_presence_lignes where employee_id = 2; delete from pointages where employee_id = 2`)
}

console.log('\n  Le pointage ancien en X05')
await role('admin')
let r = await db.query(`select type_garde from pointages where employee_id = 1`)
ok('il est toujours là, en X05', r.rows[0]?.type_garde === 'X05')
ok('son statut se modifie encore',
   (await refuse(`update pointages set status = 'validated' where employee_id = 1`)) === null)
ok('on peut le réécrire avec la même lettre',
   (await refuse(`update pointages set type_garde = 'X05' where employee_id = 1`)) === null)
r = await db.query(`select count(*)::int n from pointages`)
ok('aucun pointage de trop ni de moins', r.rows[0].n === 1, String(r.rows[0].n))

console.log('\n  Automatisations, raccourcis, programmations')
ok('automatisation en X05 refusée',
   (await refuse(`update automatisations set lettre_travail = 'X05'`)) !== null)
ok('automatisation : repos en X15 refusé',
   (await refuse(`update automatisations set lettre_repos = 'X15'`)) !== null)
ok('automatisation en XX passe', (await refuse(`update automatisations set lettre_travail = 'XX'`)) === null)
ok('raccourci en X15 refusé', (await refuse(`update raccourcis_pointage set statut_travail = 'X15'`)) !== null)
ok('programmation en X05 refusée', (await refuse(`insert into programmations_pointage (statut_travail) values ('X05')`)) !== null)
ok('programmation en X passe', (await refuse(`insert into programmations_pointage (statut_travail) values ('X')`)) === null)

console.log('\n  Écrans')
const lire = (...p) => fs.readFileSync(path.join(SRC, ...p), 'utf8')
const liste = (txt, nom) => txt.match(new RegExp(`const ${nom} = \\[([\\s\\S]*?)\\n\\]`))?.[1] ?? ''
for (const [fichier, nom] of [
  [['pages', 'superviseur', 'FicheDuJour.tsx'], 'AUTRES'],
  [['pages', 'admin', 'AutomatisationPointage.tsx'], 'LETTRES'],
  [['components', 'MenuCase.tsx'], 'CHOIX'],
]) {
  const l = liste(lire(...fichier), nom)
  ok(`${fichier.at(-1)} : liste trouvée`, l.length > 0)
  ok(`${fichier.at(-1)} : ni X05 ni X15`, !/code:\s*'X(05|15)'/.test(l))
}
const gardes = lire('lib', 'gardes.ts')
ok('gardes.ts : X05 et X15 marquées retirées',
   /code: 'X05'[^\n]*retiree: true/.test(gardes) && /code: 'X15'[^\n]*retiree: true/.test(gardes))

console.log(`\n  ${P} réussis, ${F} échoués\n`)
process.exit(F ? 1 : 0)
