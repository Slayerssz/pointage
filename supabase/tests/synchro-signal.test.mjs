/**
 * BLOC 122 — LA SYNCHRONISATION PAR SIGNAL (23 déc. 2026).
 *
 * Monte la base comme en production (tous les blocs jusqu'au 121),
 * applique le 122 et vérifie :
 *   - chaque écriture envoie UN signal par instruction (table, auteur),
 *     sans aucune donnée ;
 *   - un signal qui échoue ne fait jamais échouer l'écriture ;
 *   - la paie recalculée et le pointage sont identiques ;
 *   - le bloc ne réécrit aucune fonction de calcul et se rejoue.
 *
 *   node --experimental-strip-types supabase/tests/synchro-signal.test.mjs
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
// vérifier qu'il n'y change rien.
const avant = ORDRE.filter((f) => Number(f.match(/\d+/)[0]) < 122)
for (const b of avant) {
  try { await db.exec(fs.readFileSync(path.join(BLOCS, b), 'utf8')) }
  catch (e) { console.log('  ' + b + ' ÉCHEC : ' + e.message); process.exit(1) }
}
console.log(`  ${avant.length} blocs appliqués avant le 122`)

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
const owner = await compte('patron', 'owner')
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
const a3 = await agent('AGENT TROIS')
const aB = await agent('AGENT AILLEURS', siteB)
const aLoin = await agent('AGENT RABAT', siteB, { ville: 'RABAT' })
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
const optionsAvant = (await q1(`select public.options_programme() o`)).o

section('Le bloc lui-même')
const m137 = fs.readFileSync(path.join(MIGRATIONS, '137_bloc_122.sql'), 'utf8')
const b122 = fs.readFileSync(path.join(BLOCS, 'BLOC_122_synchro_signal.sql'), 'utf8')
ok('la migration 137 et le BLOC 122 sont le même texte', m137 === b122)
const sansCommentaires = b122.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n')
ok('aucune table ni colonne supprimée', !/^\s*drop\s+(table|column)/im.test(sansCommentaires))
ok('aucune ligne existante modifiée ni effacée', !/^\s*(update|delete)\s/im.test(sansCommentaires))
ok('aucune fonction de paie ni de pointage réécrite',
   !/function\s+public\.(generer_lignes_paie|maj_ligne_paie|marquer_present|supprimer_pointage)/i.test(b122))
ok('le signal ne porte aucune donnée (seulement la table et l’auteur)',
   /jsonb_build_object\('t', tg_table_name, 'u', auth\.uid\(\)\)/.test(b122) && !/to_jsonb\(new|row_to_json/i.test(b122))

// Un faux « realtime.send » qui note ce qu'il reçoit, comme le vrai.
await db.exec(`create schema if not exists realtime;
  create table realtime.signaux (payload jsonb, event text, topic text, prive boolean);
  create or replace function realtime.send(payload jsonb, event text, topic text, private boolean default true)
  returns void language sql as $f$ insert into realtime.signaux values (payload, event, topic, private) $f$;`)
for (const nom of ['le BLOC 122 s’applique', '… et se rejoue sans erreur']) {
  try { await db.exec(b122); ok(nom, true) } catch (e) { ok(nom, false, e.message); process.exit(1) }
}
const TABLES = ['pointages', 'employees', 'sites', 'sites_principaux', 'lignes_paie', 'periodes_paie', 'sorties', 'fiches_presence', 'fiches_presence_lignes', 'demandes_conge', 'demandes_avance', 'demandes_materiel', 'demandes_sortie', 'propositions_salaire', 'notes', 'remplacant_journees', 'paiements_agents', 'bulletins_emis', 'conges', 'contrats', 'remplacants']
const avecSignal = (await rows(`select c.relname t from pg_trigger g join pg_class c on c.oid=g.tgrelid
  where g.tgname='synchro_signal' and not g.tgisinternal`)).map((r) => r.t)
const presentes = (await rows(`select tablename t from pg_tables where schemaname='public'`)).map((r) => r.t)
ok('un signal sur chaque table affichée qui existe',
   TABLES.filter((t) => presentes.includes(t)).every((t) => avecSignal.includes(t)),
   TABLES.filter((t) => presentes.includes(t) && !avecSignal.includes(t)).join(','))

section('Un signal par instruction')
await connecte(bureau)
await db.exec(`truncate realtime.signaux`)
await db.query(`update public.pointages set status = status where employee_id = $1`, [a1])
const s1 = await rows(`select * from realtime.signaux`)
ok('31 cases changées en une instruction : un seul signal', s1.length === 1, String(s1.length))
ok('… sur le canal privé « synchro »', s1[0]?.topic === 'synchro' && s1[0]?.prive === true && s1[0]?.event === 'change')
ok('… avec la table et l’auteur, rien d’autre',
   s1[0]?.payload?.t === 'pointages' && s1[0]?.payload?.u === bureau && Object.keys(s1[0]?.payload ?? {}).length === 2)

section('Un signal raté ne bloque jamais une écriture')
await db.exec(`create or replace function realtime.send(payload jsonb, event text, topic text, private boolean default true)
  returns void language plpgsql as $f$ begin raise exception 'realtime en panne'; end $f$;`)
await passe('écriture acceptée même si le signal échoue',
  `update public.employees set telephone = telephone where id = $1`, [a1])
await db.exec(`drop function realtime.send(jsonb, text, text, boolean)`)
await passe('écriture acceptée même sans realtime du tout',
  `update public.employees set telephone = telephone where id = $1`, [a2])

section('La paie et le pointage ne bougent pas')
await connecte(admin)
await db.query(`select public.generer_lignes_paie($1)`, [mars])
ok('paie recalculée identique au centime', (await photo()) === paieAvant)
ok('le pointage n’a pas bougé', (await pointagesPhoto()) === pointagesAvant)
void optionsAvant

console.log('\n' + '═'.repeat(68))
if (F === 0) console.log(`  ✅  ${P} vérifications, toutes réussies\n`)
else { console.log(`  ❌  ${F} échec(s) sur ${P + F} : ${echecs.join(' · ')}\n`); process.exit(1) }
