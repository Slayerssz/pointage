/**
 * BLOC 131 — L'ASSISTANT : LES 210 NOUVELLES IDÉES (24 déc. 2026).
 *
 *   node --experimental-strip-types supabase/tests/assistant-210.test.mjs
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
const avant = ORDRE.filter((f) => Number(f.match(/\d+/)[0]) < 131)
for (const b of avant) {
  try { await db.exec(fs.readFileSync(path.join(BLOCS, b), 'utf8')) }
  catch (e) { console.log('  ' + b + ' ÉCHEC : ' + e.message); process.exit(1) }
}
console.log(`  ${avant.length} blocs appliqués avant le 131`)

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

console.log('\n🔧 Application du BLOC 131')
const bloc = fs.readFileSync(path.join(BLOCS, 'BLOC_131_assistant_210.sql'), 'utf8')
section('Le bloc')
try { await db.exec(bloc); ok('il passe', true) } catch (e) { ok('il passe', false, e.message) }
ok('migration et bloc : même texte', bloc === fs.readFileSync(path.join(MIGRATIONS, '146_assistant_210.sql'), 'utf8'))
try { await db.exec(bloc); ok('il se rejoue sans erreur', true) } catch (e) { ok('il se rejoue sans erreur', false, e.message) }

section('Les interrupteurs')
const X = await import('../../src/lib/assistantIdees2.ts')
const { CLES_NEUVES2, IDEES2 } = X
const apres = await rows(`select cle, libelle, aide, defaut from public.parametres_programme_connus() order by cle`)
ok('210 idées, de 121 à 330', IDEES2.length === 210 && IDEES2.every((i, k) => i.n === 121 + k))
ok('208 interrupteurs de plus', apres.length === anciennes.length + 208, `${anciennes.length} → ${apres.length}`)
ok('chacun présent une seule fois, allumé', CLES_NEUVES2.every((c) => apres.filter((r) => r.cle === c).length === 1
  && apres.find((r) => r.cle === c).defaut === 'oui'))
ok('les anciens inchangés', JSON.stringify(apres.filter((r) => !CLES_NEUVES2.includes(r.cle))) === JSON.stringify(anciennes))
ok('les idées 137 et 196 gardent un interrupteur qui existe', IDEES2.filter((i) => i.existant).every((i) => apres.some((r) => r.cle === i.cle)))
ok('le libellé dit le numéro de l’idée', IDEES2.filter((i) => !i.existant).every((i) => apres.find((r) => r.cle === i.cle)?.libelle.startsWith(`Assistant ${i.n} : `)))
const avant131 = await rows(`select cle from public.parametres_programme_connus_avant_131() order by cle`)
ok('la liste d’avant est gardée pour revenir en arrière', avant131.length === anciennes.length)
await connecte(admin)
const lues = await q1(`select public.options_programme() as o`)
ok('options_programme les lit allumées', CLES_NEUVES2.every((c) => lues.o[c] === 'oui'))

section('Ce que l’assistant garde entre les comptes')
await db.exec(`grant usage on schema public to authenticated;`)
async function commeClient(u, f) {
  await connecte(u)
  await db.exec(`set role authenticated`)
  try { return await f() } finally { await db.exec(`reset role`) }
}
const ecrire = async (u, genre, pour, contenu = {}) => {
  try { await commeClient(u, () => db.query(`insert into public.assistant_partage(company_id, genre, pour_user, contenu) values ($1,$2,$3,$4)`, [co, genre, pour, contenu])); return null }
  catch (e) { return e.message }
}
const lire = (u, genre) => commeClient(u, () => rows(`select * from public.assistant_partage where genre = $1`, [genre]))
for (const g of ['faq', 'memo', 'apprentissage', 'ecran', 'delegation', 'accord', 'bug', 'site', 'retour', 'echeance', 'impression', 'note_vocale']) {
  const e = await ecrire(admin, g, g === 'delegation' || g === 'ecran' ? hasnae : null, { essai: g })
  ok(`un admin garde « ${g} »`, e === null, e ?? '')
}
ok('le bureau lit la FAQ et les mémos', (await lire(bureau, 'faq')).length === 1 && (await lire(bureau, 'memo')).length === 1)
ok('le bureau ne lit pas les impressions des autres', (await lire(bureau, 'impression')).length === 0)
ok('le bureau n’écrit pas la FAQ', (await ecrire(bureau, 'faq', null, { question: 'x' })) !== null)
ok('le bureau n’écrit pas de mémo', (await ecrire(bureau, 'memo', null, { texte: 'x' })) !== null)
ok('le bureau ne se donne pas de délégation', (await ecrire(bureau, 'delegation', bureau, {})) !== null)
ok('le bureau note ses impressions', (await ecrire(bureau, 'impression', null, { quoi: 'document_rh' })) === null)
ok('Hasnae lit la délégation qui lui est donnée', (await lire(hasnae, 'delegation')).length === 1)
await commeClient(admin2, () => db.query(`update public.assistant_partage set lu_le = now() where genre = 'accord'`))
ok('un autre admin traite la demande d’accord', (await lire(admin, 'accord'))[0].lu_le !== null)
let e7 = null
try { await commeClient(bureau, () => db.query(`insert into public.assistant_partage(company_id, genre, contenu) values ($1,'inconnu','{}')`, [co])) } catch (e) { e7 = e.message }
ok('un genre inconnu est refusé', e7 !== null)

section('Le français et la darija')
const J = '2026-12-24'
const toutes = new Set(IDEES2.map((i) => i.n))
const noms = { societes: ['SERCLEAN'], sites: ['Souissi', 'Agdal'] }
const n = (phrase) => X.comprendre2(X.reecrire2(phrase, J, toutes, 'KARIM BENALI'), J, toutes, {}, noms)?.n ?? null
for (const [phrase, attendu] of [
  ['compare décembre avec décembre 2025', 123], ['Compare Karim et Nadia ce trimestre', 142],
  ['pourquoi le net de Karim a changé ?', 144], ['Karim malade, revient lundi', 247],
  ['mets Karim en congé du 2 au 10', 192], ['congé annuel pour Karim du 2 au 15', 328],
  ['qui a remplacé Nadia ce mois ?', 301], ['relevé de présence de Karim du 1 au 15', 314],
  ['novembre est clôturé ?', 159], ['ça a enregistré ?', 293], ['c’est quoi l’AMO ?', 299],
  ['écris 2 345,50 en lettres', 298], ['mémo : réunion lundi', 319], ['qui travaille le 1er janvier ?', 225],
  ['sites oubliés', 154], ['matricule 245', 318], ['transfère mes alertes à Hasnae jusqu’au 5', 326],
  ['wach novembre tsdd ?', 159], ['chkoun bdel Nadia had chhar', 301], ['Karim mrid, ghadi yrje3 lithnin', 247],
  ['dir Karim f congé mn 2 l 10', 192], ['chno ma3na l7arf K', 276], ['ktb 2345 b lhrouf', 298], ['ktb 2345,50 b lhrouf', 298],
  ['wach tsjjel ?', 293], ['3tini nmra dyal Karim', 169], ['sites li tnsaw', 154],
  ['chkoun 3ndo kter mn 5 snin f charika', 280], ['chno w9e3 lbareh', 243], ['chkoun ghadi ykhdem nhar 1 janvier', 225],
]) ok(`« ${phrase} » → idée ${attendu}`, n(phrase) === attendu, String(n(phrase)))
for (const phrase of ['chkoun ghayb lyoum', 'chhal mn wa7ed ghayb lyoum', 'combien d’agents aujourd’hui ?', 'khlas dyal Karim'])
  ok(`« ${phrase} » reste aux questions d’avant`, n(phrase) === null, String(n(phrase)))
ok('calcul : 22 agents × 2 800', X.calculer('22 agents × 2 800') === 61600)
ok('calcul : 15 % de 3200', X.calculer('15 % de 3200') === 480)
ok('pas de calcul dans une phrase', X.calculer('Karim présent') === null)
ok('téléphone et C.I.N. masqués', !/12 34 56/.test(X.masquerPrive('Karim 06 12 34 56 78')))

section('La paie et le pointage ne bougent pas')
await connecte(null)
ok('fonctions de paie et de pointage inchangées', (await q1(FONCTIONS_PAIE)).d === paieAvant)

console.log('\n' + '═'.repeat(68))
if (F === 0) console.log(`  ✅  ${P} vérifications, toutes réussies\n`)
else { console.log(`  ❌  ${F} échec(s) sur ${P + F} : ${echecs.join(' | ')}\n`); process.exit(1) }
