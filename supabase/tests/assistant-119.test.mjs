/**
 * BLOC 130 — L'ASSISTANT : LES 119 IDÉES (23 déc. 2026).
 *
 *   node --experimental-strip-types supabase/tests/assistant-119.test.mjs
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
const avant = ORDRE.filter((f) => Number(f.match(/\d+/)[0]) < 130)
for (const b of avant) {
  try { await db.exec(fs.readFileSync(path.join(BLOCS, b), 'utf8')) }
  catch (e) { console.log('  ' + b + ' ÉCHEC : ' + e.message); process.exit(1) }
}
console.log(`  ${avant.length} blocs appliqués avant le 130`)

const compte = async (nom, role) => {
  const id = (await q1(`select gen_random_uuid() as id`)).id
  await db.query(`insert into auth.users(id,email) values ($1,$2)`, [id, `${nom}@x.ma`])
  await db.query(`insert into public.profiles(user_id,username,full_name,role)
                  values ($1,$2,$2,$3::user_role)`, [id, nom, role])
  return id
}

const admin = await compte('admin1', 'admin')
const admin2 = await compte('admin2', 'admin')
const bureau = await compte('bureau', 'validator')
const hasnae = await compte('hasnae', 'rh')
const owner = await compte('omar', 'owner')
await connecte(admin)
const co = (await q1(`select public.admin_creer_entreprise('ESSAI SARL') as id`)).id
await connecte(null)
for (const u of [admin2, bureau, hasnae, owner]) {
  try { await db.query(`insert into public.acces_societes(user_id, company_id) values ($1,$2)`, [u, co]) } catch { /* selon le schéma */ }
}
for (const [u, e] of [[admin, 'p-admin'], [owner, 'p-omar'], [bureau, 'p-bureau']]) {
  await db.query(`insert into public.postes_connexion(user_id, empreinte, nom) values ($1,$2,$2)`, [u, e])
}

const FONCTIONS_PAIE = `select string_agg(pg_get_functiondef(p.oid), '' order by p.oid) as d
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and (p.proname like '%paie%' or p.proname like '%pointage%' or p.proname = 'marquer_present')`
const paieAvant = (await q1(FONCTIONS_PAIE)).d
const anciennes = await rows(`select cle, libelle, aide, defaut from public.parametres_programme_connus() order by cle`)

console.log('\n🔧 Application du BLOC 130')
const bloc = fs.readFileSync(path.join(BLOCS, 'BLOC_130_assistant_119.sql'), 'utf8')
section('Le bloc')
try { await db.exec(bloc); ok('il passe', true) } catch (e) { ok('il passe', false, e.message) }
ok('migration et bloc : même texte', bloc === fs.readFileSync(path.join(MIGRATIONS, '145_assistant_119.sql'), 'utf8'))
try { await db.exec(bloc); ok('il se rejoue sans erreur', true) } catch (e) { ok('il se rejoue sans erreur', false, e.message) }

section('Les interrupteurs')
const { CLES_NEUVES, IDEES } = await import('../../src/lib/assistantIdees.ts')
const apres = await rows(`select cle, libelle, aide, defaut from public.parametres_programme_connus() order by cle`)
ok('112 interrupteurs de plus', apres.length === anciennes.length + 112, `${anciennes.length} → ${apres.length}`)
ok('chacun présent une seule fois, allumé', CLES_NEUVES.every((c) => apres.filter((r) => r.cle === c).length === 1
  && apres.find((r) => r.cle === c).defaut === 'oui'))
ok('les anciens inchangés', JSON.stringify(apres.filter((r) => !CLES_NEUVES.includes(r.cle))) === JSON.stringify(anciennes))
ok('les idées déjà faites gardent un interrupteur qui existe', IDEES.filter((i) => i.existant).every((i) => apres.some((r) => r.cle === i.cle)))
ok('le libellé dit le numéro de l’idée', apres.filter((r) => CLES_NEUVES.includes(r.cle)).every((r) => /^Assistant \d+ : /.test(r.libelle)))
await connecte(admin)
const lues = await q1(`select public.options_programme() as o`)
ok('options_programme les lit allumées', CLES_NEUVES.every((c) => lues.o[c] === 'oui'))

section('Notes, rappels et partages entre comptes')
await db.exec(`grant usage on schema public to authenticated;`)
/** Comme le client : le rôle « authenticated », la sécurité par ligne appliquée. */
async function commeClient(u, f) {
  await connecte(u)
  await db.exec(`set role authenticated`)
  try { return await f() } finally { await db.exec(`reset role`) }
}
const ecrire = (u, genre, pour, contenu = {}) => commeClient(u, () =>
  db.query(`insert into public.assistant_partage(company_id, genre, pour_user, contenu) values ($1,$2,$3,$4) returning id`, [co, genre, pour, contenu]))
const lire = (u, genre) => commeClient(u, () => rows(`select * from public.assistant_partage where genre = $1`, [genre]))
let e1 = null
try { await ecrire(admin, 'note', hasnae, { texte: 'vérifier Souissi' }) } catch (e) { e1 = e.message }
ok('un admin laisse une note à Hasnae', e1 === null, e1 ?? '')
ok('Hasnae la lit', (await lire(hasnae, 'note')).length === 1)
ok('le bureau ne la lit pas', (await lire(bureau, 'note')).length === 0)
await commeClient(hasnae, () => db.query(`update public.assistant_partage set lu_le = now() where genre = 'note'`))
ok('Hasnae la marque lue', (await lire(hasnae, 'note'))[0].lu_le !== null)
let e2 = null
try { await ecrire(bureau, 'droits', hasnae, { mode: 'lecture' }) } catch (e) { e2 = e.message }
ok('le bureau ne règle pas les droits', e2 !== null)
let e3 = null
try { await ecrire(admin, 'droits', hasnae, { mode: 'lecture' }) } catch (e) { e3 = e.message }
ok('un admin les règle', e3 === null, e3 ?? '')
let e4 = null
try { await commeClient(bureau, () => db.query(`insert into public.assistant_partage(company_id, de_user, genre, contenu) values ($1,$2,'note','{}')`, [co, admin])) } catch (e) { e4 = e.message }
ok('personne n’écrit au nom d’un autre', e4 !== null)

section('Les comptes cachés')
await ecrire(owner, 'journal', null, { action: 'essai Omar' })
await ecrire(admin, 'journal', null, { action: 'essai admin' })
const vuAdmin = await lire(admin2, 'journal')
ok('un autre admin voit le journal de l’admin', vuAdmin.some((r) => r.contenu.action === 'essai admin'))
ok('mais rien d’Omar', !vuAdmin.some((r) => r.contenu.action === 'essai Omar'))
ok('Omar voit le sien', (await lire(owner, 'journal')).some((r) => r.contenu.action === 'essai Omar'))
await connecte(admin)
const postes = await rows(`select * from public.versions_des_postes()`)
ok('les versions des postes sans le poste d’Omar', postes.length === 2 && !postes.some((p) => p.compte === 'omar'), JSON.stringify(postes.map((p) => p.compte)))

section('La version de chaque poste')
await connecte(bureau)
await db.query(`select public.noter_version_poste('p-bureau', 'abc1234')`)
await db.query(`select public.noter_version_poste('p-admin', 'piege')`)
await connecte(admin)
const v = await rows(`select compte, version_app from public.versions_des_postes() order by compte`)
ok('le bureau a dit sa version', v.find((p) => p.compte === 'bureau')?.version_app === 'abc1234', JSON.stringify(v))
ok('personne ne change la version d’un autre poste', v.find((p) => p.compte === 'admin1')?.version_app == null)
await connecte(bureau)
let e5 = null
try { await db.query(`select * from public.versions_des_postes()`) ; e5 = (await rows(`select * from public.versions_des_postes()`)).length } catch (e) { e5 = e.message }
ok('le bureau ne lit pas les postes', e5 === 0 || typeof e5 === 'string')

section('Le tableau de bord')
await connecte(null)
await db.query(`insert into public.assistant_memoire(user_id, company_id, habitudes) values ($1,$2,$3),($4,$2,$5)`,
  [admin, co, { absents: 3, 'q:Qui est absent ?': 2 }, owner, { absents: 100, 'q:secret omar': 9 }])
await ecrire(admin, 'avis', null, { avis: 'plus' })
await connecte(admin)
const tb = (await q1(`select public.assistant_tableau_de_bord($1) as d`, [co])).d
ok('compte les questions', tb.genres.absents === 3, JSON.stringify(tb.genres))
ok('sans les comptes cachés', !('secret omar' in tb.questions) && tb.comptes === 1, JSON.stringify(tb))
ok('les avis comptés', tb.avis_plus === 1)
await connecte(bureau)
let e6 = null
try { await db.query(`select public.assistant_tableau_de_bord($1)`, [co]) } catch (e) { e6 = e.message }
ok('réservé aux administrateurs', /administrateurs/.test(e6 ?? ''), e6 ?? 'passé')

section('La mémoire de chacun')
await connecte(admin)
await db.query(`update public.assistant_memoire set preferences = '{"ton":"darija"}' where user_id = $1`, [admin])
ok('les réglages se gardent', (await q1(`select preferences->>'ton' as t from public.assistant_memoire where user_id = $1`, [admin])).t === 'darija')

section('La paie et le pointage ne bougent pas')
await connecte(null)
ok('fonctions de paie et de pointage inchangées', (await q1(FONCTIONS_PAIE)).d === paieAvant)

console.log('\n' + '═'.repeat(68))
if (F === 0) console.log(`  ✅  ${P} vérifications, toutes réussies\n`)
else { console.log(`  ❌  ${F} échec(s) sur ${P + F} : ${echecs.join(' | ')}\n`); process.exit(1) }
