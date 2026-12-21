/**
 * BLOC 113 — LE BULLETIN EN UN CLIC, DEPUIS LA FICHE EMPLOYÉ.
 * + le simulateur : 8 h × 5,5 j = 191 h (arrondi à l'heure entière).
 *
 *   node --experimental-strip-types supabase/tests/bulletin-depuis-fiche.test.mjs
 *
 * Aucune base réelle n'est touchée.
 */
import { PGlite } from '@electric-sql/pglite'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { heuresDuRythme } from '../../src/lib/heuresRythme.ts'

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
for (const b of ORDRE) {
  try { await db.exec(fs.readFileSync(path.join(BLOCS, b), 'utf8')) }
  catch (e) { console.log('  ' + b + ' ÉCHEC : ' + e.message); process.exit(1) }
}
console.log(`  ${ORDRE.length} blocs appliqués (jusqu'au ${ORDRE.at(-1)})`)

section('Simulateur : le total d’heures d’un rythme')
ok('8 h × 5,5 j → 191 h (190,67 arrondi)', heuresDuRythme(8, 5.5) === 191, heuresDuRythme(8, 5.5))
ok('6 h × 5 j → 130 h', heuresDuRythme(6, 5) === 130)
ok('5 h × 6 j → 130 h', heuresDuRythme(5, 6) === 130)
{
  const r = await q1(`select * from public.paie_depuis_heures(191, 191, 17.92, 4.48, 2.26, 0)`)
  ok('191 h × 17,92 → brut 3 422,72', num(r.brut) === 3422.72, r.brut)
  ok('… CNSS 153,34, AMO 77,35, net 3 192,03',
     num(r.cnss) === 153.34 && num(r.amo) === 77.35 && num(r.net) === 3192.03, JSON.stringify(r))
  const h = await q1(`select public.heures_payees(null, null, 8, 5.5, null, 191) h`)
  ok('la paie (heures_payees) donne aussi 191 h pour 8 × 5,5', num(h.h) === 191, h.h)
}

for (const t of ['companies', 'sites', 'employees', 'profiles', 'pointages', 'conges',
                 'periodes_paie', 'lignes_paie', 'parametres_paie']) {
  await db.exec(`alter table public.${t} disable row level security;`)
}

const compte = async (nom, role) => {
  const id = (await q1(`select gen_random_uuid() as id`)).id
  await db.query(`insert into auth.users(id,email) values ($1,$2)`, [id, `${nom}@x.ma`])
  await db.query(`insert into public.profiles(user_id,username,full_name,role)
                  values ($1,$2,$2,$3::user_role)`, [id, nom, role])
  return id
}
const admin = await compte('admin', 'admin')
const bureau = await compte('bureau', 'validator')

await connecte(admin)
const co = (await q1(`select public.admin_creer_entreprise('ESSAI SARL') as id`)).id
await connecte(bureau)
const site = (await q1(`select public.creer_site($1,'SITE A') as id`, [co])).id
const agent = async (nom, extra = {}) => (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche, ville,
                                 telephone, mode_paiement, heures_par_jour, jours_par_semaine,
                                 heures_mensuelles_agent)
   values ($1,$2,$3,$4,$9,'TANGER','0600000000',$5,$6,$7,$8) returning id`,
  [co, site, nom, extra.salaire ?? 3000, extra.mode ?? 'mois',
   extra.hpj ?? 8, extra.jps ?? null, extra.hm ?? null, extra.embauche ?? '2024-01-01'])).id

const m3000 = await agent('MOIS 3000')
const m2600 = await agent('MOIS 2600', { salaire: 2600 })
const mAbs = await agent('MOIS 3500 ABSENT', { salaire: 3500 })
const h191 = await agent('HEURE 191', { salaire: 3422.72, mode: 'heure', jps: 5.5, hm: 191 })
const TOUS = [m3000, m2600, mAbs, h191]

await db.exec(`select set_config('app.pointage_manuel', 'on', false)`)
const poser = async (emp, jour, type) => db.query(
  `insert into public.pointages (company_id, site_id, employee_id, pointed_on, pointed_at,
                                 status, type_garde, agent_id)
   values ($1,$2,$3,$4::date,$4::date + time '10:00','validated',$5,$6)`,
  [co, site, emp, jour, type, bureau])
for (let j = 1; j <= 30; j++) {
  const d = `2026-11-${String(j).padStart(2, '0')}`
  const dow = new Date(`${d}T12:00:00Z`).getUTCDay()
  for (const e of TOUS) {
    let t = dow === 0 ? 'R' : 'X'
    // L'absent manque cinq jours : sa feuille de paie baisse, pas son bulletin.
    if (e === mAbs && dow !== 0 && j <= 6) t = 'AJ'
    await poser(e, d, t)
  }
}
await connecte(admin)
await db.query(`select public.periode_du_mois($1, 2026, 11)`, [co])
const per = (await q1(`select id from public.periodes_paie where company_id=$1 and annee=2026 and mois=11`, [co])).id
await db.query(`select public.generer_lignes_paie($1)`, [per])

const photo = async () => JSON.stringify(await rows(
  `select employee_id, salaire_brut, jours_payes, retenue_cnss, retenue_amo, net_a_payer
     from public.lignes_paie where periode_id=$1 order by employee_id`, [per]))
const pointagesAvant = JSON.stringify(await rows(`select * from public.pointages order by id`))
const feuilleAvant = await photo()

section('Le BLOC 113')
const m128 = fs.readFileSync(path.join(MIGRATIONS, '128_bulletin_depuis_fiche.sql'), 'utf8')
const b113 = fs.readFileSync(path.join(BLOCS, 'BLOC_113_bulletin_depuis_fiche.sql'), 'utf8')
ok('la migration 128 et le BLOC 113 sont le même texte', m128 === b113)
ok('BLOC 113 : aucune instruction « drop », aucune table touchée',
   !/\bdrop\s/i.test(b113) && !/alter\s+table|create\s+table/i.test(b113))
try { await db.exec(b113); ok('… et se rejoue sans erreur', true) } catch (e) { ok('… et se rejoue sans erreur', false, e.message) }

const doc = async (id) => (await q1(`select document from public.bulletins_emis where id=$1`, [id])).document
const ligneDe = (d, code) => d.lignes.find((l) => l.code === code)

section('Au mois : le salaire complet de la fiche, pas le pointage')
{
  const r = await passe('établir le bulletin de MOIS 3000 en un clic',
    `select public.etablir_bulletin_depuis_fiche($1,$2) id`, [per, m3000])
  const d = await doc(r.id)
  ok('net à payer = 3 000,00 (le salaire de la fiche)', num(d.pied.net_a_payer) === 3000, d.pied.net_a_payer)
  ok('jours = 26 (le mois entier)', num(d.pied.jours_travailles) === 26, d.pied.jours_travailles)
  const b = num(ligneDe(d, '001').gain)
  ok('brut − CNSS − AMO redonne 3 000', Math.round((b - num(ligneDe(d, '068').retenue) - num(ligneDe(d, '069').retenue)) * 100) / 100 === 3000, b)
  ok('base du salaire = le brut du mois entier', num(ligneDe(d, '001').base) === b)
}
{
  const r = await passe('établir le bulletin de l’absent',
    `select public.etablir_bulletin_depuis_fiche($1,$2) id`, [per, mAbs])
  const d = await doc(r.id)
  const lp = await q1(`select net_a_payer from public.lignes_paie where periode_id=$1 and employee_id=$2`, [per, mAbs])
  ok('la feuille de paie de l’absent est sous 3 500 (pointage)', num(lp.net_a_payer) < 3500, lp.net_a_payer)
  ok('… mais son bulletin montre 3 500,00 (salaire complet)', num(d.pied.net_a_payer) === 3500, d.pied.net_a_payer)
}
{
  // Un brut gardé sur la fiche qui ne redonne pas le net est ignoré.
  await db.query(`update public.employees set salaire_brut_mois = 9999 where id=$1`, [m2600])
  const r = await passe('MOIS 2600 avec un brut faux sur la fiche', `select public.etablir_bulletin_depuis_fiche($1,$2) id`, [per, m2600])
  const d = await doc(r.id)
  ok('… le net reste 2 600,00 (brut recalculé)', num(d.pied.net_a_payer) === 2600, d.pied.net_a_payer)
}

section('À l’heure : le brut de la fiche')
{
  const r = await passe('établir le bulletin de HEURE 191', `select public.etablir_bulletin_depuis_fiche($1,$2) id`, [per, h191])
  const d = await doc(r.id)
  ok('brut 3 422,72, net 3 192,03',
     num(ligneDe(d, '001').gain) + num(ligneDe(d, '002').gain) === 3422.72 && num(d.pied.net_a_payer) === 3192.03,
     JSON.stringify(d.pied))
}

section('Les garde-fous d’avant tiennent')
await refuse('refaire un bulletin déjà établi demande l’accord',
  `select public.etablir_bulletin_depuis_fiche($1,$2)`, [per, m3000], /déjà été établi/)
await connecte(bureau)
await refuse('un utilisateur sans le rôle paie est refusé',
  `select public.etablir_bulletin_depuis_fiche($1,$2)`, [per, h191], /./)
await connecte(admin)
{
  const vide = await agent('SANS SALAIRE', { salaire: 0 })
  await db.query(`select public.generer_lignes_paie($1)`, [per])
  await refuse('une fiche sans salaire est refusée avec un message clair',
    `select public.etablir_bulletin_depuis_fiche($1,$2)`, [per, vide], /pas de salaire/)
}

section('Rien d’autre ne bouge')
ok('pointages identiques', JSON.stringify(await rows(`select * from public.pointages order by id`)) === pointagesAvant)
{
  const apres = JSON.parse(await photo()).filter((l) => TOUS.includes(l.employee_id))
  const avant = JSON.parse(feuilleAvant).filter((l) => TOUS.includes(l.employee_id))
  ok('feuille de paie identique au centime', JSON.stringify(apres) === JSON.stringify(avant))
}

console.log(`\n  ${P} vérifications réussies, ${F} échec(s)\n`)
if (F) { console.log('  Échecs : ' + echecs.join(' · ')); process.exit(1) }
