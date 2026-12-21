/**
 * BLOC 116 — LE SUPERVISEUR NE POSE PLUS X05 NI X15 (21 déc. 2026).
 *
 * Joue la migration 131 sur une table de lignes réduite, avec un rôle
 * simulé :
 *   - un superviseur ne peut ni insérer ni changer une ligne vers X05/X15 ;
 *   - ses autres lettres passent ;
 *   - une ligne déjà en X05 (posée par le bureau) se commente encore ;
 *   - le bureau, et un traitement sans compte, gardent X05 et X15 ;
 *   - le téléphone du superviseur ne propose plus ces deux lettres.
 *
 *   node supabase/tests/superviseur-sans-demi-garde.test.mjs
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

await db.exec(`
  create type public.user_role as enum ('superviseur', 'validator', 'admin');
  create table public.qui (role public.user_role);
  insert into qui values (null);
  create function public.current_user_role() returns public.user_role
    language sql stable as $$ select role from public.qui $$;
  create table public.fiches_presence_lignes (
    id serial primary key, employee_id int, type_garde text, remarque text
  );
`)
await db.exec(fs.readFileSync(path.join(MIG, '131_superviseur_sans_demi_garde.sql'), 'utf8'))

console.log('\n  Superviseur')
await role('superviseur')
ok('insérer X05 est refusé',
   (await refuse(`insert into fiches_presence_lignes (employee_id, type_garde) values (1, 'X05')`)) !== null)
ok('insérer X15 est refusé',
   (await refuse(`insert into fiches_presence_lignes (employee_id, type_garde) values (1, 'X15')`)) !== null)
ok('insérer X passe',
   (await refuse(`insert into fiches_presence_lignes (employee_id, type_garde) values (2, 'X')`)) === null)
for (const l of ['AJ', 'R', 'M', 'C', 'XX', 'RT', 'XF']) {
  ok(`changer vers ${l} passe`,
     (await refuse(`update fiches_presence_lignes set type_garde = '${l}' where employee_id = 2`)) === null)
}
ok('changer X vers X15 est refusé',
   (await refuse(`update fiches_presence_lignes set type_garde = 'X15' where employee_id = 2`)) !== null)
ok('vider la lettre passe',
   (await refuse(`update fiches_presence_lignes set type_garde = null where employee_id = 2`)) === null)

console.log('\n  Bureau et ligne existante')
await role('validator')
ok('le bureau pose X05',
   (await refuse(`insert into fiches_presence_lignes (employee_id, type_garde) values (3, 'X05')`)) === null)
ok('le bureau pose X15',
   (await refuse(`update fiches_presence_lignes set type_garde = 'X15' where employee_id = 2`)) === null)
await role('admin')
ok('l’admin pose X05',
   (await refuse(`update fiches_presence_lignes set type_garde = 'X05' where employee_id = 2`)) === null)
await role(null)
ok('un traitement sans compte pose X15',
   (await refuse(`insert into fiches_presence_lignes (employee_id, type_garde) values (4, 'X15')`)) === null)
await role('superviseur')
ok('le superviseur commente une ligne déjà en X05',
   (await refuse(`update fiches_presence_lignes set remarque = 'ok' where employee_id = 3`)) === null)
ok('…et la réécrit avec la même lettre',
   (await refuse(`update fiches_presence_lignes set type_garde = 'X05', remarque = 'bis' where employee_id = 3`)) === null)
ok('…et peut la passer en X',
   (await refuse(`update fiches_presence_lignes set type_garde = 'X' where employee_id = 3`)) === null)
const r = await db.query(`select count(*)::int n from fiches_presence_lignes`)
ok('aucune ligne de trop', r.rows[0].n === 3, String(r.rows[0].n))

console.log('\n  Téléphone du superviseur')
const ecran = fs.readFileSync(path.join(ICI, '..', '..', 'src', 'pages', 'superviseur', 'FicheDuJour.tsx'), 'utf8')
const autres = ecran.match(/const AUTRES = \[([\s\S]*?)\n\]/)?.[1] ?? ''
ok('la liste « Plus » est trouvée', autres.length > 0)
ok('X05 n’est plus proposé', !/code:\s*'X05'/.test(autres))
ok('X15 n’est plus proposé', !/code:\s*'X15'/.test(autres))
ok('les autres lettres restent', ['R', 'M', 'C', 'XX', 'RT', 'XF'].every((c) => autres.includes(`code: '${c}'`)))

console.log(`\n  ${P} réussis, ${F} échoués\n`)
process.exit(F ? 1 : 0)
