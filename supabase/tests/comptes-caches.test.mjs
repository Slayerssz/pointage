/**
 * BLOC 128 — LES COMPTES CACHÉS (23 déc. 2026).
 *
 * Le propriétaire et les développeurs n'apparaissent pour personne
 * d'autre (administrateurs compris) : utilisateurs, connexions, postes,
 * journal. Eux se voient. Rien n'est supprimé. La paie ne bouge pas.
 *
 *   node supabase/tests/comptes-caches.test.mjs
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
const avant = ORDRE.filter((f) => Number(f.match(/\d+/)[0]) < 128)
for (const b of avant) {
  try { await db.exec(fs.readFileSync(path.join(BLOCS, b), 'utf8')) }
  catch (e) { console.log('  ' + b + ' ÉCHEC : ' + e.message); process.exit(1) }
}
console.log(`  ${avant.length} blocs appliqués avant le 128`)

const compte = async (nom, role) => {
  const id = (await q1(`select gen_random_uuid() as id`)).id
  await db.query(`insert into auth.users(id,email) values ($1,$2)`, [id, `${nom}@x.ma`])
  await db.query(`insert into public.profiles(user_id,username,full_name,role)
                  values ($1,$2,$2,$3::user_role)`, [id, nom, role])
  return id
}
const admin = await compte('admin1', 'admin')
const owner = await compte('omar', 'owner')
const dev = await compte('devx', 'dev')
const bureau = await compte('bureau', 'validator')

const FONCTIONS_PAIE = `select string_agg(pg_get_functiondef(p.oid), '' order by p.oid) as d
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and (p.proname like '%paie%' or p.proname like '%pointage%')`
const paieAvant = (await q1(FONCTIONS_PAIE)).d

// Des connexions, des postes et du journal pour chacun.
for (const [u, nom] of [[admin, 'admin1'], [owner, 'omar'], [dev, 'devx'], [bureau, 'bureau']]) {
  await db.query(`insert into public.connexions(user_id, username, empreinte, ouverte_le, derniere_activite)
                  values ($1,$2,'poste-'||$2, now(), now()), ($1,$2,'poste2-'||$2, now(), now())`, [u, nom])
  await db.query(`insert into public.postes_connexion(user_id, empreinte, nom, derniere_fois)
                  values ($1,'poste-'||$2,'PC '||$2, now()), ($1,'poste2-'||$2,'PC2 '||$2, now())`, [u, nom])
  await db.query(`insert into public.journal(user_id, auteur, action, objet, resume)
                  values ($1,$2,'modifier','employees','fait par '||$2)`, [u, nom])
}
await db.query(`insert into public.journal(user_id, auteur, action, objet, resume)
                values (null,'système','modifier','employees','fait par le système')`)

console.log('\n🔧 Application du BLOC 128')
const bloc = fs.readFileSync(path.join(BLOCS, 'BLOC_128_comptes_caches.sql'), 'utf8')
await db.exec(bloc)
section('Le bloc')
ok('migration et bloc : même texte',
  bloc === fs.readFileSync(path.join(MIGRATIONS, '143_comptes_caches.sql'), 'utf8'))
try { await db.exec(bloc); ok('il se rejoue sans erreur', true) } catch (e) { ok('il se rejoue sans erreur', false, e.message) }

const noms = (r, champ) => r.map((x) => x[champ]).sort().join(',')
async function vue(uid) {
  await connecte(uid)
  const u = await rows(`select username from public.admin_liste_utilisateurs()`)
  const c = await rows(`select distinct username from public.liste_connexions(30)`)
  const p = await rows(`select distinct compte from public.admin_postes()`)
  const pp = await rows(`select nom_complet from public.comptes_plusieurs_postes(30)`)
  const j = await rows(`select auteur from public.journal_rechercher()`)
  await db.exec(`set role authenticated`)
  const jt = await rows(`select auteur from public.journal`)
  const pt = await rows(`select distinct user_id from public.postes_connexion`)
  const pr = await rows(`select username from public.profiles`)
  await db.exec(`reset role`)
  return { u: noms(u, 'username'), c: noms(c, 'username'), p: noms(p, 'compte'),
           pp: noms(pp, 'nom_complet'), j: noms(j, 'auteur'), jt: noms(jt, 'auteur'),
           pt: pt.length, pr: noms(pr, 'username') }
}
await db.exec(`grant usage on schema public to authenticated; grant select on all tables in schema public to authenticated;`)
await db.exec(`insert into public.parametres_programme(cle, valeur) values ('opt_journal_admin','oui')
               on conflict (cle) do update set valeur = 'oui'`)

section('Un administrateur ne voit ni Omar ni les développeurs')
const va = await vue(admin)
ok('utilisateurs : admin1, bureau', va.u === 'admin1,bureau', va.u)
ok('connexions : admin1, bureau', va.c === 'admin1,bureau', va.c)
ok('postes : admin1, bureau', va.p === 'admin1,bureau', va.p)
ok('plusieurs postes : admin1, bureau', va.pp === 'admin1,bureau', va.pp)
ok('journal (recherche) : sans omar ni devx', va.j === 'admin1,bureau,système', va.j)
ok('journal (table) : sans omar ni devx', va.jt === 'admin1,bureau,système', va.jt)
ok('postes (table) : 4 comptes → 2', va.pt === 2, String(va.pt))
ok('profils lus : sans omar ni devx', !/omar|devx/.test(va.pr), va.pr)

section('Omar et les développeurs se voient')
const vo = await vue(owner)
ok('Omar voit tous les utilisateurs', vo.u === 'admin1,bureau,devx,omar', vo.u)
ok('Omar voit toutes les connexions', vo.c === 'admin1,bureau,devx,omar', vo.c)
ok('Omar voit tout le journal', vo.j === 'admin1,bureau,devx,omar,système', vo.j)
const vd = await vue(dev)
ok('le développeur voit tout', vd.c === 'admin1,bureau,devx,omar' && vd.jt === 'admin1,bureau,devx,omar,système', vd.c + ' / ' + vd.jt)

section('Rien n’est supprimé, la paie ne bouge pas')
await connecte(null)
ok('connexions gardées (8)', num((await q1(`select count(*) n from public.connexions`)).n) === 8)
ok('journal gardé (5 lignes)', num((await q1(`select count(*) n from public.journal where resume like 'fait par%'`)).n) === 5)
ok('fonctions de paie et de pointage inchangées', (await q1(FONCTIONS_PAIE)).d === paieAvant)

console.log('\n' + '═'.repeat(68))
if (F === 0) console.log(`  ✅  ${P} vérifications, toutes réussies\n`)
else { console.log(`  ❌  ${F} échec(s) sur ${P + F} : ${echecs.join(' | ')}\n`); process.exit(1) }
