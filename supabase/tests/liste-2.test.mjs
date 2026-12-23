/**
 * BLOC 129 — LA DEUXIÈME LISTE : INTERRUPTEURS ET FICHES DU MOIS (23 déc. 2026).
 *
 *   node supabase/tests/liste-2.test.mjs
 */
import { PGlite } from '@electric-sql/pglite'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ICI = path.dirname(fileURLToPath(import.meta.url))
const MIGRATIONS = path.join(ICI, '..', 'migrations')
const BLOCS = path.join(ICI, '..', 'mise_a_jour')

const db = new PGlite()
let P = 0, F = 0
const echecs = []
function ok(nom, condition, detail = '') {
  if (condition) { P++; console.log('    ✓ ' + nom) }
  else { F++; echecs.push(nom); console.log('    ✗ ' + nom + (detail ? '  → ' + detail : '')) }
}
const section = (t) => console.log('\n  ── ' + t + ' ' + '─'.repeat(Math.max(0, 58 - t.length)))
const q1 = async (sql, p = []) => (await db.query(sql, p)).rows[0]
const rows = async (sql, p = []) => (await db.query(sql, p)).rows
const connecte = (uid) => db.exec(`select set_config('test.uid', '${uid ?? ''}', false);`)
const num = (v) => Number(v)
async function refuse(nom, sql, params, motif) {
  try { await db.query(sql, params); ok(nom, false, 'aucune erreur levée') }
  catch (e) { ok(nom, motif.test(e.message), e.message.split('\n')[0].slice(0, 90)) }
}
async function passe(nom, sql, params = []) {
  try { const r = await db.query(sql, params); ok(nom, true); return r.rows[0] }
  catch (e) { ok(nom, false, e.message.split('\n')[0].slice(0, 90)); return null }
}

console.log('\n🏗  Montage de la base')
await db.exec(`
create schema if not exists auth; create schema if not exists extensions;
create schema if not exists storage;
create or replace function extensions.gen_salt(t text) returns text language sql immutable as $f$ select 'sel'; $f$;
create or replace function extensions.crypt(pw text, s text) returns text language sql immutable as $f$
  select (case when position('$' in s) > 0 then split_part(s, '$', 1) else s end) || '$' ||
         md5(pw || (case when position('$' in s) > 0 then split_part(s, '$', 1) else s end)); $f$;
create table auth.users (instance_id uuid, id uuid primary key, aud text, role text, email text,
  encrypted_password text, email_confirmed_at timestamptz, raw_app_meta_data jsonb,
  raw_user_meta_data jsonb, created_at timestamptz, updated_at timestamptz,
  confirmation_token text, recovery_token text, email_change_token_new text,
  email_change text, banned_until timestamptz);
create table auth.identities (id uuid primary key, user_id uuid, provider_id text, identity_data jsonb,
  provider text, last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz);
create or replace function auth.uid() returns uuid language sql stable as
  $f$ select nullif(current_setting('test.uid', true), '')::uuid; $f$;
create role authenticated;
create role anon;
create table storage.buckets (id text primary key, name text, public boolean,
  file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;`)

for (const f of ['001_schema.sql', '002_rls.sql', '007_ameliorations.sql', '008_details_paie.sql',
                 '012_role_admin.sql', '013_admin_fonctions.sql', '014_types_garde.sql']) {
  let sql = fs.readFileSync(path.join(MIGRATIONS, f), 'utf8')
  if (f === '007_ameliorations.sql') { const c = sql.indexOf('do $$'); if (c > 0) sql = sql.slice(0, c) }
  await db.exec(sql)
}
const ORDRE = fs.readdirSync(BLOCS).filter((f) => /^BLOC_\d+_.*\.sql$/.test(f))
  .filter((f) => !f.startsWith('BLOC_100_'))
  .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]))
// Tous les blocs AVANT le 119 : il faut une paie calculée sans lui pour
const avant = ORDRE.filter((f) => Number(f.match(/\d+/)[0]) < 129)
for (const b of avant) {
  try { await db.exec(fs.readFileSync(path.join(BLOCS, b), 'utf8')) }
  catch (e) { console.log('  ' + b + ' ÉCHEC : ' + e.message); process.exit(1) }
}
console.log(`  ${avant.length} blocs appliqués avant le 129`)

const compte = async (nom, role) => {
  const id = (await q1(`select gen_random_uuid() as id`)).id
  await db.query(`insert into auth.users(id,email) values ($1,$2)`, [id, `${nom}@x.ma`])
  await db.query(`insert into public.profiles(user_id,username,full_name,role)
                  values ($1,$2,$2,$3::user_role)`, [id, nom, role])
  return id
}
const admin = await compte('admin1', 'admin')
const bureau = await compte('bureau', 'validator')
await connecte(admin)
const co = (await q1(`select public.admin_creer_entreprise('ESSAI SARL') as id`)).id
await connecte(bureau)
const site = (await q1(`select public.creer_site($1,'SITE A') as id`, [co])).id
await connecte(null)
for (const [j, st] of [['2025-02-28', 'soumise'], ['2025-03-01', 'soumise'], ['2025-03-15', 'verifiee'],
                       ['2025-03-31', 'soumise'], ['2025-04-01', 'soumise']]) {
  await db.query(`insert into public.fiches_presence(company_id, site_id, jour, statut) values ($1,$2,$3,$4)`, [co, site, j, st])
}

const FONCTIONS_PAIE = `select string_agg(pg_get_functiondef(p.oid), '' order by p.oid) as d
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and (p.proname like '%paie%' or p.proname like '%pointage%')`
const paieAvant = (await q1(FONCTIONS_PAIE)).d
const anciennes = await rows(`select cle, libelle, aide, defaut from public.parametres_programme_connus() order by cle`)

console.log('\n🔧 Application du BLOC 129')
const bloc = fs.readFileSync(path.join(BLOCS, 'BLOC_129_liste_2.sql'), 'utf8')
section('Le bloc')
try { await db.exec(bloc); ok('il passe', true) } catch (e) { ok('il passe', false, e.message) }
ok('migration et bloc : même texte', bloc === fs.readFileSync(path.join(MIGRATIONS, '144_liste_2.sql'), 'utf8'))
try { await db.exec(bloc); ok('il se rejoue sans erreur', true) } catch (e) { ok('il se rejoue sans erreur', false, e.message) }

section('Les interrupteurs')
const NEUVES = ['opt_paie_photos', 'opt_paie_colonnes', 'opt_remplacants_photos', 'opt_parametres_categories',
  'opt_menu_categories', 'opt_fiches_sup_mois', 'opt_annexe_tous', 'opt_asst_comprendre_tout',
  'opt_asst_resume_ecran', 'opt_asst_cocher_pointage', 'opt_asst_taches', 'opt_asst_habitudes']
const apres = await rows(`select cle, libelle, aide, defaut from public.parametres_programme_connus() order by cle`)
ok('12 interrupteurs de plus', apres.length === anciennes.length + 12, `${anciennes.length} → ${apres.length}`)
ok('chacun présent une seule fois, allumé', NEUVES.every((c) => apres.filter((r) => r.cle === c).length === 1
  && apres.find((r) => r.cle === c).defaut === 'oui'))
ok('les anciens inchangés', JSON.stringify(apres.filter((r) => !NEUVES.includes(r.cle))) === JSON.stringify(anciennes))
const src = fs.readFileSync(path.join(ICI, '..', '..', 'src', 'lib', 'options.ts'), 'utf8')
ok('chaque clé est connue de l’écran', NEUVES.every((c) => src.includes(`'${c}'`)))

section('Les fiches du mois')
await connecte(bureau)
const mars = await rows(`select jour::text from public.fiches_a_verifier_periode($1,'2025-03-01','2025-03-31') order by jour`, [co])
ok('les 3 fiches de mars, pas février ni avril', mars.map((r) => r.jour).join(',') === '2025-03-01,2025-03-15,2025-03-31',
  mars.map((r) => r.jour).join(','))
const soumises = await rows(`select 1 from public.fiches_a_verifier_periode($1,'2025-03-01','2025-03-31','soumise')`, [co])
ok('le filtre d’état marche (2 soumises)', soumises.length === 2)
const jour = await rows(`select fiche_id from public.fiches_a_verifier($1,'2025-03-15')`, [co])
const per = await rows(`select fiche_id from public.fiches_a_verifier_periode($1,'2025-03-15','2025-03-15')`, [co])
ok('un jour : même résultat que fiches_a_verifier', JSON.stringify(jour) === JSON.stringify(per))
try { await db.query(`select * from public.fiches_a_verifier_periode($1,'2025-03-01','2025-12-31')`, [co]); ok('période trop longue refusée', false) }
catch (e) { ok('période trop longue refusée', /invalide/.test(e.message), e.message) }
const autre = await compte('autre', 'superviseur')
await connecte(autre)
const essai = async (sql) => { try { await db.query(sql, [co]); return 'passe' } catch (e) { return e.message } }
const r1 = await essai(`select * from public.fiches_a_verifier($1,'2025-03-15')`)
const r2 = await essai(`select * from public.fiches_a_verifier_periode($1,'2025-03-15','2025-03-15')`)
ok('mêmes droits que la fiche du jour', r1 === r2, r1 + ' / ' + r2)

section('La paie ne bouge pas')
await connecte(null)
ok('fonctions de paie et de pointage inchangées', (await q1(FONCTIONS_PAIE)).d === paieAvant)

console.log('\n' + '═'.repeat(68))
if (F === 0) console.log(`  ✅  ${P} vérifications, toutes réussies\n`)
else { console.log(`  ❌  ${F} échec(s) sur ${P + F} : ${echecs.join(' | ')}\n`); process.exit(1) }
