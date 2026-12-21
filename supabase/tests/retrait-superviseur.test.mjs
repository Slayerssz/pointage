/**
 * BLOC 118 — RETIRER UN SITE AU SUPERVISEUR LE REND AU BUREAU (21 déc. 2026).
 *
 * Joue la migration 133 sur des tables réduites :
 *   - un site encore affecté reste fermé au bureau (jours couverts) ;
 *   - une affectation retirée ne bloque plus aucun jour, passé compris ;
 *   - une fin d'affectation future bloque encore jusqu'à cette date ;
 *   - l'annexe retirée mais le site entier encore affecté : toujours fermé ;
 *   - admin, superviseur, vérification de fiche et pose auto passent ;
 *   - la porte de secours marche comme avant.
 *
 *   node supabase/tests/retrait-superviseur.test.mjs
 */
import { PGlite } from '@electric-sql/pglite'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ICI = path.dirname(fileURLToPath(import.meta.url))
const MIG = path.join(ICI, '..', 'migrations')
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
const auj = (await db.query(`select (now() at time zone 'Africa/Casablanca')::date::text d`)).rows[0].d
const j = (n) => `('${auj}'::date + ${n})`

await db.exec(`
  create role authenticated;
  create type public.user_role as enum ('superviseur', 'validator', 'rh', 'paie', 'admin');
  create table public.qui (role public.user_role, secours text default 'non', limite bool default true);
  insert into qui values (null);
  create function public.current_user_role() returns public.user_role
    language sql stable as $$ select role from public.qui $$;
  create function public.superviseur_reglage(p text) returns text
    language sql stable as $$ select secours from public.qui $$;
  create function public.heure_limite_passee(d date) returns bool
    language sql stable as $$ select limite from public.qui $$;
  create table public.sites (id uuid primary key, site_principal_id uuid);
  create table public.superviseur_sites (
    id serial primary key, superviseur uuid, site_id uuid, site_principal_id uuid,
    depuis date, jusqu_au date);
  create table public.employees (id int primary key, site_id uuid);
  create table public.fiches_presence (site_id uuid, jour date, statut text);
  create table public.pointages (
    id serial primary key, employee_id int, site_id uuid, pointed_on date, type_garde text);
`)
await db.exec(fs.readFileSync(path.join(MIG, '133_retrait_superviseur_libere_le_site.sql'), 'utf8'))
await db.exec(`
  create trigger pointages_site_autonome before insert or update on public.pointages
    for each row execute function public.refuser_saisie_site_autonome();
`)

// Site principal A (annexes A1, A2), site principal B (annexe B1), C (annexe C1).
const A = '00000000-0000-0000-0000-00000000000a', A1 = '00000000-0000-0000-0000-0000000000a1',
      A2 = '00000000-0000-0000-0000-0000000000a2', B = '00000000-0000-0000-0000-00000000000b',
      B1 = '00000000-0000-0000-0000-0000000000b1', C = '00000000-0000-0000-0000-00000000000c',
      C1 = '00000000-0000-0000-0000-0000000000c1', S = '00000000-0000-0000-0000-000000000005'
await db.exec(`
  insert into sites values ('${A1}', '${A}'), ('${A2}', '${A}'), ('${B1}', '${B}'), ('${C1}', '${C}');
  insert into employees values (1, '${A1}'), (2, '${B1}'), (3, '${C1}'), (4, '${A2}');
  -- A : affecté il y a 6 jours, retiré il y a 4 jours (comme UNIQUE FRUIT PRO).
  insert into superviseur_sites (superviseur, site_principal_id, depuis, jusqu_au)
    values ('${S}', '${A}', ${j(-6)}, ${j(-4)});
  -- B : affecté il y a 6 jours, toujours en cours.
  insert into superviseur_sites (superviseur, site_principal_id, depuis, jusqu_au)
    values ('${S}', '${B}', ${j(-6)}, null);
  -- C : affecté il y a 6 jours, fin prévue dans 3 jours.
  insert into superviseur_sites (superviseur, site_principal_id, depuis, jusqu_au)
    values ('${S}', '${C}', ${j(-6)}, ${j(3)});
  -- A2 : annexe nommément affectée, retirée ; mais le site A est retiré aussi.
  insert into superviseur_sites (superviseur, site_id, depuis, jusqu_au)
    values ('${S}', '${A2}', ${j(-6)}, ${j(-1)});
`)
const poser = (emp, n) => refuse(`insert into pointages (employee_id, pointed_on, type_garde) values (${emp}, ${j(n)}, 'X')`)

console.log('\n  Bureau (validateur)')
await role('validator')
ok('site retiré : jour pendant l’affectation passe', (await poser(1, -5)) === null)
ok('site retiré : jour du retrait passe', (await poser(1, -4)) === null)
ok('site retiré : aujourd’hui passe', (await poser(1, 0)) === null)
ok('annexe retirée (site entier retiré aussi) : passe', (await poser(4, -3)) === null)
const m = await poser(2, -5)
ok('site encore affecté : jour passé reste fermé', m !== null && m.includes('tenu par un superviseur'), m ?? '')
ok('site encore affecté : aujourd’hui reste fermé', (await poser(2, 0)) !== null)
ok('site encore affecté : avant le « depuis » passe', (await poser(2, -7)) === null)
ok('fin future : jour couvert reste fermé', (await poser(3, -2)) !== null)
ok('fin future : jour après la fin passe', (await poser(3, 4)) === null)

for (const r of ['rh', 'paie']) {
  await role(r)
  ok(`${r} : site encore affecté fermé`, (await poser(2, -1)) !== null)
  ok(`${r} : site retiré ouvert`, (await poser(1, -2)) === null)
}

console.log('\n  Annexe encore affectée sous un site entier retiré')
await db.exec(`insert into superviseur_sites (superviseur, site_id, depuis, jusqu_au)
  values ('${S}', '${A1}', ${j(-2)}, null)`)
await role('validator')
ok('annexe A1 réaffectée : fermée', (await poser(1, -1)) !== null)
ok('annexe A2 voisine (retirée) : ouverte', (await poser(4, -1)) === null)
await db.exec(`delete from superviseur_sites where site_id = '${A1}'`)
ok('annexe A1 retirée de nouveau (ligne ôtée) : ouverte', (await poser(1, -1)) === null)

console.log('\n  Annexe retirée, site entier encore affecté')
await db.exec(`insert into superviseur_sites (superviseur, site_id, depuis, jusqu_au)
  values ('${S}', '${B1}', ${j(-6)}, ${j(-1)})`)
ok('le site entier tient encore l’annexe : fermée', (await poser(2, -3)) !== null)

console.log('\n  Autres rôles et chemins légitimes')
await role('admin')
ok('admin passe sur un site affecté', (await poser(2, -1)) === null)
await role('superviseur')
ok('superviseur : le déclencheur ne le vise pas', (await poser(2, -1)) === null)
await role('validator')
ok('vérification de fiche passe',
   (await refuse(`begin; set local app.verification_fiche = 'on';
     insert into pointages (employee_id, pointed_on, type_garde) values (2, ${j(-1)}, 'X'); commit;`)) === null)
ok('pose automatique passe',
   (await refuse(`begin; set local app.pointage_auto = 'on';
     insert into pointages (employee_id, pointed_on, type_garde) values (2, ${j(-1)}, 'X'); commit;`)) === null)

console.log('\n  Porte de secours (inchangée)')
await db.exec(`update qui set secours = 'oui', limite = true`)
ok('secours ouvert, pas de fiche : passe', (await poser(2, -2)) === null)
await db.exec(`insert into fiches_presence values ('${B1}', ${j(-2)}, 'soumise')`)
ok('secours ouvert, fiche soumise : fermé', (await poser(2, -2)) !== null)
await db.exec(`update qui set secours = 'non'`)

console.log('\n  Écriture directe sur site_id du pointage')
ok('site_id du pointage retiré : passe',
   (await refuse(`insert into pointages (employee_id, site_id, pointed_on, type_garde) values (2, '${A1}', ${j(-5)}, 'X')`)) === null)
ok('site_id du pointage encore affecté : fermé',
   (await refuse(`insert into pointages (employee_id, site_id, pointed_on, type_garde) values (1, '${B1}', ${j(-5)}, 'X')`)) !== null)

console.log(`\n  ${P} réussis, ${F} échoués\n`)
process.exit(F ? 1 : 0)
