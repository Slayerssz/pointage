/**
 * BLOC 127 — LA PHOTO DU REMPLAÇANT (23 déc. 2026, liste 2 point 2).
 *
 * Monte la base comme en production (migrations d'origine, puis tous les
 * blocs jusqu'au 126), applique le 127 et vérifie :
 *   - le bureau pose, change et retire la photo d'un remplaçant ; la
 *     fonction rend l'ancien chemin (l'écran efface l'ancien fichier) ;
 *   - le chemin doit être rangé sous remplacants/<son id>/ ;
 *   - un superviseur ou un agent ne peut pas ;
 *   - la paie recalculée est identique au centime, le pointage intact ;
 *   - le bloc ne touche aucune donnée et se rejoue.
 *
 *   node supabase/tests/photo-remplacant.test.mjs
 *
 * Aucune base réelle n'est touchée.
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
const avant = ORDRE.filter((f) => Number(f.match(/\d+/)[0]) < 127)
for (const b of avant) {
  try { await db.exec(fs.readFileSync(path.join(BLOCS, b), 'utf8')) }
  catch (e) { console.log('  ' + b + ' ÉCHEC : ' + e.message); process.exit(1) }
}
console.log(`  ${avant.length} blocs appliqués avant le 127`)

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
const sup = await compte('superviseur', 'superviseur')

await connecte(admin)
const co = (await q1(`select public.admin_creer_entreprise('ESSAI SARL') as id`)).id
await connecte(bureau)
const site = (await q1(`select public.creer_site($1,'SITE A') as id`, [co])).id
const siteB = (await q1(`select public.creer_site($1,'SITE B') as id`, [co])).id
const agent = async (nom, s = site, extra = {}) => (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche, ville,
                                 telephone, mode_paiement, heures_par_jour, jours_par_semaine,
                                 heures_mensuelles_agent)
   values ($1,$2,$3,$4,'2024-01-01',$5,$6,$7,$8,$9,$10) returning id`,
  [co, s, nom, extra.salaire ?? 3000, extra.ville ?? 'TANGER', extra.tel ?? '0600000000',
   extra.mode ?? 'mois', extra.hpj ?? 8, extra.jps ?? null, extra.hm ?? null])).id
const a1 = await agent('AGENT UN')
const a2 = await agent('AGENT DEUX')
await agent('AGENT TROIS')
const aB = await agent('AGENT AILLEURS', siteB)
await agent('AGENT RABAT', siteB, { ville: 'RABAT' })
const aH = await agent('AGENT HEURE', site, { salaire: 0, mode: 'heure', hpj: 8, jps: 5.5, hm: 130 })

await connecte(admin)
await q1(`insert into public.superviseur_societes (superviseur, company_id, affecte_par)
          values ($1,$2,$3)`, [sup, co, admin])
await q1(`insert into public.superviseur_sites (superviseur, company_id, site_id, depuis, affecte_par)
          values ($1,$2,$3,'2025-04-01',$4)`, [sup, co, site, admin])

// Une saisie « du bureau » : sans ce drapeau, la case serait datée d'aujourd'hui.
await db.exec(`select set_config('app.pointage_manuel', 'on', false)`)
// Mars 2025 : chacun a son mois, avec des absences et un samedi.
const poser = async (emp, s, jour, type) => db.query(
  `insert into public.pointages (company_id, site_id, employee_id, pointed_on, pointed_at,
                                 status, type_garde, agent_id)
   values ($1,$2,$3,$4::date,$4::date + time '10:00','validated',$5,$6)`,
  [co, s, emp, jour, type, bureau])
for (let j = 1; j <= 31; j++) {
  const d = `2025-03-${String(j).padStart(2, '0')}`
  const dow = new Date(`${d}T12:00:00Z`).getUTCDay()
  await poser(a1, site, d, dow === 0 ? 'R' : j === 10 ? 'AJ' : j === 11 ? 'M' : 'X')
  if (j <= 20) await poser(a2, site, d, j === 5 ? 'XX' : 'X')   // 11 jours non pointés
  await poser(aB, siteB, d, 'X')
  if (dow !== 0) await poser(aH, site, d, 'X')
}
await connecte(admin)
await db.query(`select public.periode_du_mois($1, 2025, 3)`, [co])
const mars = (await q1(`select id from public.periodes_paie where company_id=$1 and annee=2025 and mois=3`, [co])).id
await db.query(`select public.generer_lignes_paie($1)`, [mars])
await db.query(`update public.lignes_paie set prime = 150 where periode_id=$1 and employee_id=$2`, [mars, a2])
await db.query(`select public.generer_lignes_paie($1)`, [mars])
const photo = async () => JSON.stringify(await rows(
  `select employee_id, salaire_base, jours_payes, heures_effectuees, heures_sup, salaire_brut,
          montant_heures_sup, retenue_cnss, retenue_amo, prime, net_a_payer
     from public.lignes_paie where periode_id=$1 order by employee_id`, [mars]))
const paieAvant = await photo()
const pointagesPhoto = async () => JSON.stringify(await rows(
  `select employee_id, pointed_on, type_garde, status from public.pointages order by employee_id, pointed_on`))
const pointagesAvant = await pointagesPhoto()

section('Le bloc lui-même')
const m142 = fs.readFileSync(path.join(MIGRATIONS, '142_photo_remplacant.sql'), 'utf8')
const b127 = fs.readFileSync(path.join(BLOCS, 'BLOC_127_photo_remplacant.sql'), 'utf8')
ok('la migration 142 et le BLOC 127 sont le même texte', m142 === b127)
const sansCommentaires = b127.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n')
ok('aucune table ni colonne supprimée', !/^\s*drop\s+(table|column)/im.test(sansCommentaires))
ok('aucune fonction de paie ni de pointage réécrite',
   !/function\s+public\.(generer_lignes_paie|maj_ligne_paie|marquer_present|supprimer_pointage)/i.test(b127))
ok('aucune règle du bucket touchée', !/storage\.objects/i.test(sansCommentaires))
for (const nom of ['le BLOC 127 s’applique', '… et se rejoue sans erreur']) {
  try { await db.exec(b127); ok(nom, true) } catch (e) { ok(nom, false, e.message); process.exit(1) }
}

section('La photo du remplaçant')
await db.exec(`alter table public.remplacants disable row level security`)
await connecte(bureau)
const r = (await q1(`select public.enregistrer_remplacant(null, '{"nom_prenom":"JOKER PHOTO"}'::jsonb) as id`)).id
const autre = (await q1(`select public.enregistrer_remplacant(null, '{"nom_prenom":"JOKER AUTRE"}'::jsonb) as id`)).id
const chemin1 = `remplacants/${r}/1_photo.jpg`
const chemin2 = `remplacants/${r}/2_photo.jpg`
const p1 = await passe('le bureau pose une photo', `select public.photo_remplacant($1,$2) as ancien`, [r, chemin1])
ok('… sans ancienne photo', p1 && p1.ancien === null)
ok('… la fiche porte le chemin',
   (await q1(`select photo_path from public.remplacants where id=$1`, [r])).photo_path === chemin1)
const p2 = await passe('le bureau la change', `select public.photo_remplacant($1,$2) as ancien`, [r, chemin2])
ok('… et reçoit l’ancien chemin à effacer', p2 && p2.ancien === chemin1)
await refuse('un chemin hors de son dossier est refusé', `select public.photo_remplacant($1,$2)`,
  [r, `remplacants/${autre}/x.jpg`], /invalide/i)
await refuse('un chemin d’employé est refusé', `select public.photo_remplacant($1,$2)`,
  [r, `${co}/${a1}/x.jpg`], /invalide/i)
await refuse('un remplaçant inconnu est refusé', `select public.photo_remplacant(gen_random_uuid(), null)`,
  [], /introuvable/i)
const p3 = await passe('le bureau la retire', `select public.photo_remplacant($1,null) as ancien`, [r])
ok('… et reçoit le chemin à effacer', p3 && p3.ancien === chemin2)
ok('… la fiche n’a plus de photo',
   (await q1(`select photo_path from public.remplacants where id=$1`, [r])).photo_path === null)
ok('l’autre remplaçant n’a pas bougé',
   (await q1(`select photo_path from public.remplacants where id=$1`, [autre])).photo_path === null)
await connecte(sup)
await refuse('un superviseur ne peut pas', `select public.photo_remplacant($1,$2)`, [r, chemin1], /./)
const pointeur = await compte('pointeur', 'agent')
await connecte(pointeur)
await refuse('un agent ne peut pas', `select public.photo_remplacant($1,$2)`, [r, chemin1], /./)

section('La paie et le pointage ne bougent pas')
await connecte(admin)
await db.query(`select public.generer_lignes_paie($1)`, [mars])
ok('paie recalculée identique au centime', (await photo()) === paieAvant)
ok('le pointage n’a pas bougé', (await pointagesPhoto()) === pointagesAvant)

console.log('\n' + '═'.repeat(68))
if (F === 0) console.log(`  ✅  ${P} vérifications, toutes réussies\n`)
else { console.log(`  ❌  ${F} échec(s) sur ${P + F} : ${echecs.join(' · ')}\n`); process.exit(1) }
