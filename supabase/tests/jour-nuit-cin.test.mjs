/**
 * BLOC 115 — L'HORAIRE JOUR/NUIT ET LA C.I.N. EXPIRÉE (21 déc. 2026).
 *
 * Joue la migration 130 sur une table des employés réduite :
 *   - JOUR_NUIT s'enregistre, une valeur inconnue reste refusée ;
 *   - une C.I.N. déjà expirée est refusée à la création et quand on
 *     change la date ;
 *   - une fiche qui garde sa date passée se modifie comme avant.
 *
 *   node supabase/tests/jour-nuit-cin.test.mjs
 */
import { PGlite } from '@electric-sql/pglite'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const MIG = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'migrations')
const db = new PGlite()
let P = 0, F = 0
const ok = (nom, vrai, detail = '') => {
  if (vrai) { P++; console.log('    ✓ ' + nom) }
  else { F++; console.log('    ✗ ' + nom + (detail ? ' — ' + detail : '')) }
}
const refuse = async (sql) => {
  try { await db.exec(sql); return null } catch (e) { return e.message }
}

await db.exec(`
  create table public.employees (
    id serial primary key,
    nom_prenom text,
    horaire text,
    cin_valide_jusqu_au date,
    salaire numeric,
    constraint employees_horaire_check
      check (horaire is null or horaire in ('MATIN', 'NUIT', 'JOURNEE'))
  );
  insert into employees (nom_prenom, horaire) values ('Ancien', 'NUIT');
`)
// Une fiche dont la C.I.N. a expiré depuis (posée avant la règle).
await db.exec(`insert into employees (nom_prenom, cin_valide_jusqu_au)
               values ('Expiré depuis', current_date - 400)`)

await db.exec(fs.readFileSync(path.join(MIG, '130_jour_nuit_cin_expiree.sql'), 'utf8'))

console.log('\n  Horaire')
ok('JOUR_NUIT s’enregistre',
   (await refuse(`update employees set horaire = 'JOUR_NUIT' where nom_prenom = 'Ancien'`)) === null)
ok('une valeur inconnue reste refusée',
   (await refuse(`update employees set horaire = 'SOIR' where nom_prenom = 'Ancien'`)) !== null)
ok('les anciennes valeurs passent toujours',
   (await refuse(`insert into employees (nom_prenom, horaire) values ('M', 'MATIN'), ('J', 'JOURNEE')`)) === null)

console.log('\n  C.I.N.')
const e1 = await refuse(`insert into employees (nom_prenom, cin_valide_jusqu_au) values ('X', current_date - 1)`)
ok('une C.I.N. expirée hier est refusée à la création', e1 !== null && /expiré/.test(e1), String(e1))
ok('une C.I.N. valable aujourd’hui passe',
   (await refuse(`insert into employees (nom_prenom, cin_valide_jusqu_au) values ('Y', current_date)`)) === null)
ok('changer la date pour une date passée est refusé',
   (await refuse(`update employees set cin_valide_jusqu_au = current_date - 10 where nom_prenom = 'Y'`)) !== null)
ok('la fiche qui garde sa date passée se modifie comme avant',
   (await refuse(`update employees set salaire = 3000 where nom_prenom = 'Expiré depuis'`)) === null)
ok('… et on peut lui mettre la nouvelle date',
   (await refuse(`update employees set cin_valide_jusqu_au = current_date + 3650 where nom_prenom = 'Expiré depuis'`)) === null)
ok('… ou l’effacer',
   (await refuse(`update employees set cin_valide_jusqu_au = null where nom_prenom = 'Y'`)) === null)

console.log(`\n  ${F === 0 ? '✅' : '❌'}  ${P} réussies, ${F} échec(s)\n`)
process.exit(F === 0 ? 0 : 1)
