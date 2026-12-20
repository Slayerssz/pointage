/**
 * BLOC 108 — LE SAMEDI QUI FAIT TOMBER LE MOIS SUR LE PLAFOND DE
 * L'AGENT, ET UNE SEULE MAJORATION POUR TOUT LE GROUPE.
 *
 * Monte la base comme en production (les migrations d'origine, puis
 * tous les blocs jusqu'au 107), calcule une paie, applique le BLOC 108
 * et vérifie :
 *
 *   - la paie d'un agent au mois, ou sans plafond à lui, est la même
 *     au centime ;
 *   - un agent à l'heure avec son plafond tombe pile dessus sur un mois
 *     plein, quel que soit le mois ; au-delà, c'est de l'heure sup. ;
 *   - un mois qui n'est plus ouvert garde son calcul ;
 *   - la majoration est une seule règle, pour toutes les sociétés.
 *
 *   node supabase/tests/samedi-plafond-agent.test.mjs
 *
 * Aucune base réelle n'est touchée.
 */
import { PGlite } from '@electric-sql/pglite'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { heuresSamediAgent, joursDuMois } from '../../src/lib/samediAgent.ts'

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
// On s'arrête AVANT le BLOC 104 : il faut une paie calculée sans lui
const avant108 = ORDRE.filter((f) => Number(f.match(/\d+/)[0]) < 108)
for (const b of avant108) {
  try { await db.exec(fs.readFileSync(path.join(BLOCS, b), 'utf8')) }
  catch (e) { console.log('  ' + b + ' ÉCHEC : ' + e.message); process.exit(1) }
}
console.log(`  ${avant108.length} blocs appliqués avant le 108`)

section('La paie de départ est celle de la production')
{
  // L'empreinte de generer_lignes_paie telle qu'elle tourne en
  // production le 20 décembre 2026 (BLOC 103) : le BLOC 108 part d'elle.
  // (Lignes vides en série ramenées à une seule : la production en a une
  // de plus après le bloc du mois ouvert, et rien d'autre ne diffère.)
  const r = await q1(`select md5(regexp_replace(pg_get_functiondef('public.generer_lignes_paie'::regproc),
                       E'\\n{3,}', E'\\n\\n', 'g')) m`)
  ok('generer_lignes_paie avant le 108 = celle de la production', r.m === 'b2df74de9a9698d01906c81f86ca10ee', r.m)
  if (process.env.DEF_SORTIE) fs.writeFileSync(process.env.DEF_SORTIE,
    (await q1(`select pg_get_functiondef('public.generer_lignes_paie'::regproc) d`)).d)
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
const co2 = (await q1(`select public.admin_creer_entreprise('AUTRE SARL') as id`)).id
await connecte(bureau)
const site = (await q1(`select public.creer_site($1,'SITE A') as id`, [co])).id
const site2 = (await q1(`select public.creer_site($1,'SITE Z') as id`, [co2])).id
const agent = async (nom, extra = {}) => (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche, ville,
                                 telephone, mode_paiement, heures_par_jour, jours_par_semaine,
                                 heures_mensuelles_agent)
   values ($1,$2,$3,$4,'2024-01-01','TANGER','0600000000',$5,$6,$7,$8) returning id`,
  [extra.co ?? co, extra.site ?? site, nom, extra.salaire ?? 3000, extra.mode ?? 'mois',
   extra.hpj ?? 8, extra.jps ?? null, extra.hm ?? null])).id

// Au mois, sans plafond, avec plafond (au mois, il ne compte pas) ; à
// l'heure sans plafond ; à l'heure avec 191, 170 et 130 ; et un à
// l'heure qui a une garde en plus, une absence, un congé un samedi.
const mois1 = await agent('MOIS SANS PLAFOND')
const mois2 = await agent('MOIS AVEC PLAFOND', { hm: 150 })
const hSans = await agent('HEURE SANS PLAFOND', { salaire: 0, mode: 'heure', jps: 5.5 })
const h191 = await agent('HEURE 191', { salaire: 0, mode: 'heure', jps: 5.5, hm: 191 })
const h170 = await agent('HEURE 170', { salaire: 0, mode: 'heure', jps: 5.5, hm: 170 })
const h130 = await agent('HEURE 130', { salaire: 0, mode: 'heure', jps: 5.5, hm: 130 })
const hPlus = await agent('HEURE 191 DIMANCHE', { salaire: 0, mode: 'heure', jps: 5.5, hm: 191 })
const hAbs = await agent('HEURE 191 ABSENT', { salaire: 0, mode: 'heure', jps: 5.5, hm: 191 })
const hConge = await agent('HEURE 191 CONGE SAMEDI', { salaire: 0, mode: 'heure', jps: 5.5, hm: 191 })
const hSaisi = await agent('HEURE 191 SAISIE', { salaire: 0, mode: 'heure', jps: 5.5, hm: 191 })
const autre = await agent('AUTRE SOCIETE', { co: co2, site: site2, salaire: 0, mode: 'heure', jps: 5.5, hm: 191 })
const TOUS = [mois1, mois2, hSans, h191, h170, h130, hPlus, hAbs, hConge, hSaisi]

await db.exec(`select set_config('app.pointage_manuel', 'on', false)`)
const poser = async (emp, jour, type, c = co, s = site) => db.query(
  `insert into public.pointages (company_id, site_id, employee_id, pointed_on, pointed_at,
                                 status, type_garde, agent_id)
   values ($1,$2,$3,$4::date,$4::date + time '10:00','validated',$5,$6)`,
  [c, s, emp, jour, type, bureau])
/** Un mois « plein » : chaque jour du lundi au samedi travaillé, le dimanche en repos. */
async function remplir(annee, mois) {
  const n = new Date(Date.UTC(annee, mois, 0)).getUTCDate()
  let premierSamedi = null, premierLundi = null
  for (let j = 1; j <= n; j++) {
    const d = `${annee}-${String(mois).padStart(2, '0')}-${String(j).padStart(2, '0')}`
    const dow = new Date(`${d}T12:00:00Z`).getUTCDay()
    if (dow === 6 && !premierSamedi) premierSamedi = d
    if (dow === 1 && !premierLundi) premierLundi = d
    for (const e of TOUS) {
      let t = dow === 0 ? 'R' : 'X'
      if (e === hPlus && dow === 0 && d === `${annee}-${String(mois).padStart(2, '0')}-${String(
        [...Array(7)].map((_, k) => k + 1).find((k) => new Date(Date.UTC(annee, mois - 1, k)).getUTCDay() === 0)
      ).padStart(2, '0')}`) t = 'X'
      if (e === hAbs && d === premierLundi) t = 'AJ'
      if (e === hConge && d === premierSamedi) t = 'C'
      await poser(e, d, t)
    }
    await poser(autre, d, dow === 0 ? 'R' : 'X', co2, site2)
  }
}
await connecte(admin)
const periode = async (annee, mois, c = co) => {
  await db.query(`select public.periode_du_mois($1, $2, $3)`, [c, annee, mois])
  return (await q1(`select id from public.periodes_paie where company_id=$1 and annee=$2 and mois=$3`,
                   [c, annee, mois])).id
}
// Novembre 2026 : 21 jours du lundi au vendredi, 4 samedis.
// Février 2026 : 20 et 4. Août 2026 : 21 et 5. Mars 2026 : 22 et 4.
const MOIS = [[2026, 11], [2026, 2], [2026, 8], [2026, 3]]
const per = {}
for (const [a, m] of MOIS) {
  await remplir(a, m)
  per[`${a}-${m}`] = await periode(a, m)
  await periode(a, m, co2)
}
// Mars 2026 n'est plus ouvert : son pointage est validé.
await db.query(`select public.generer_lignes_paie($1)`, [per['2026-3']])
await db.query(`update public.periodes_paie set statut='pointage_valide' where id=$1`, [per['2026-3']])
for (const k of Object.keys(per)) await db.query(`select public.generer_lignes_paie($1)`, [per[k]])
// Un total saisi à la main reste prioritaire.
await db.query(`select public.saisir_heures_du_mois($1,$2,180)`, [per['2026-11'], hSaisi])
await db.query(`select public.generer_lignes_paie($1)`, [per['2026-11']])

const ligne = async (p, e) => q1(`select * from public.lignes_paie where periode_id=$1 and employee_id=$2`, [p, e])
const photo = async (ids = TOUS) => JSON.stringify(await rows(
  `select pp.annee, pp.mois, lp.employee_id, lp.salaire_base, lp.jours_payes, lp.heures_effectuees,
          lp.heures_sup, lp.salaire_brut, lp.montant_heures_sup, lp.retenue_cnss, lp.retenue_amo,
          lp.net_a_payer
     from public.lignes_paie lp join public.periodes_paie pp on pp.id = lp.periode_id
    where lp.employee_id = any($1::uuid[]) order by 1, 2, 3`, [ids]))
const avant = {}
for (const e of TOUS) avant[e] = await photo([e])
const avantAutre = await photo([autre])
const h = async (k, e) => { const l = await ligne(per[k], e); return num(l.heures_effectuees) + num(l.heures_sup) }
ok('avant le 108, un mois plein de l’agent à 191 h fait plus de 191 h (novembre : 25 journées × 8)',
   await h('2026-11', h191) === 200, String(await h('2026-11', h191)))

section('Le bloc lui-même')
const m123 = fs.readFileSync(path.join(MIGRATIONS, '123_samedi_plafond_agent.sql'), 'utf8')
const b108 = fs.readFileSync(path.join(BLOCS, 'BLOC_108_samedi_plafond_agent.sql'), 'utf8')
ok('la migration 123 et le BLOC 108 sont le même texte', m123 === b108)
ok('aucune instruction « drop table » ni « drop column »', !/drop\s+table|drop\s+column/i.test(b108))
ok('aucune colonne existante n’est modifiée', !/alter\s+column/i.test(b108))
for (const nom of ['le BLOC 108 s’applique', '… et se rejoue sans erreur']) {
  try { await db.exec(b108); ok(nom, true) } catch (e) { ok(nom, false, e.message); process.exit(1) }
}
ok('aucun mois n’a bougé au simple passage du bloc', (await (async () => {
  for (const e of TOUS) if ((await photo([e])) !== avant[e]) return false
  return (await photo([autre])) === avantAutre
})()))

section('La formule du samedi')
const s = async (cap, hpj, sem, sam) => {
  const r = await q1(`select public.heures_samedi_agent($1,191,$2,$3,$4) v`, [cap, hpj, sem, sam])
  return r.v == null ? null : num(r.v)
}
ok('191 h, 23 jours et 4 samedis (décembre 2026) : 1,75 h', await s(191, 8, 23, 4) === 1.75)
ok('191 h, 21 jours et 4 samedis (novembre 2026) : 5,75 h', await s(191, 8, 21, 4) === 5.75)
ok('191 h, 20 jours et 4 samedis : 7,75 h', await s(191, 8, 20, 4) === 7.75)
ok('191 h, 21 jours et 5 samedis : 4,6 h', await s(191, 8, 21, 5) === 4.6)
ok('170 h, 21 jours et 4 samedis : 0,5 h', await s(170, 8, 21, 4) === 0.5)
ok('170 h, 23 jours (décembre 2026) : 0 h, les jours de semaine suffisent déjà', await s(170, 8, 23, 4) === 0)
ok('jamais plus d’une journée', await s(191, 8, 10, 4) === 8)
ok('pas de plafond à soi : rien', await s(null, 8, 21, 4) === null && await s(0, 8, 21, 4) === null)
ok('un plafond au-dessus du légal compte pour le légal', await s(250, 8, 21, 4) === 5.75)

section('Les mois ouverts, recalculés')
for (const k of Object.keys(per)) await db.query(`select public.generer_lignes_paie($1)`, [per[k]])
ok('agent au mois sans plafond : paie identique au centime', (await photo([mois1])) === avant[mois1])
ok('agent au mois avec un plafond : paie identique au centime', (await photo([mois2])) === avant[mois2])
ok('agent à l’heure sans plafond : paie identique au centime', (await photo([hSans])) === avant[hSans])
for (const k of ['2026-11', '2026-2', '2026-8']) {
  ok(`191 h, mois plein (${k}) : pile 191 h, aucune heure sup.`,
     num((await ligne(per[k], h191)).heures_effectuees) === 191 && num((await ligne(per[k], h191)).heures_sup) === 0,
     JSON.stringify(await ligne(per[k], h191)).slice(0, 0) + (await h(k, h191)))
}
{
  const l = await ligne(per['2026-11'], h191)
  ok('… et 191 × 17,92 = 3 422,72 DH de brut', num(l.salaire_brut) === 3422.72, l.salaire_brut)
}
{
  const l = await ligne(per['2026-11'], h170)
  ok('170 h en novembre : 168 h du lundi au vendredi + 4 samedis de 0,5 h = pile 170 h',
     num(l.heures_effectuees) === 170 && num(l.heures_sup) === 0, `${l.heures_effectuees} + ${l.heures_sup}`)
}
{
  const l = await ligne(per['2026-3'], h170)
  ok('mars (non ouvert) garde le calcul d’avant pour l’agent à 170 h',
     (await photo([h170])).includes('"mois":3') && JSON.parse(await photo([h170])).find((x) => x.mois === 3).heures_effectuees
       === JSON.parse(avant[h170]).find((x) => x.mois === 3).heures_effectuees, `${l.heures_effectuees}`)
}
{
  const l = await ligne(per['2026-11'], h130)
  ok('130 h en novembre : 130 normales et 38 supplémentaires (168 h du lundi au vendredi)',
     num(l.heures_effectuees) === 130 && num(l.heures_sup) === 38, `${l.heures_effectuees} + ${l.heures_sup}`)
}
{
  const l = await ligne(per['2026-11'], hPlus)
  ok('un dimanche travaillé en plus : 191 + 8 h sup.',
     num(l.heures_effectuees) === 191 && num(l.heures_sup) === 8, `${l.heures_effectuees} + ${l.heures_sup}`)
  ok('… payées au taux normal tant que la majoration est à 0 %',
     num(l.montant_heures_sup) === 143.36, l.montant_heures_sup)
}
{
  const l = await ligne(per['2026-11'], hAbs)
  ok('une absence un lundi : 183 h, sans heure sup.',
     num(l.heures_effectuees) === 183 && num(l.heures_sup) === 0, `${l.heures_effectuees} + ${l.heures_sup}`)
}
{
  const l = await ligne(per['2026-11'], hConge)
  ok('un congé payé un samedi vaut le samedi de l’agent : pile 191 h',
     num(l.heures_effectuees) === 191 && num(l.heures_sup) === 0, `${l.heures_effectuees} + ${l.heures_sup}`)
}
{
  const l = await ligne(per['2026-11'], hSaisi)
  ok('un total saisi à la main prime toujours (180 h)', num(l.heures_effectuees) === 180, l.heures_effectuees)
}
{
  const r = await q1(`select samedi_plafond_agent s from public.periodes_paie where id=$1`, [per['2026-11']])
  ok('le mois ouvert retient qu’il suit la règle', r.s === true)
  const r2 = await q1(`select samedi_plafond_agent s from public.periodes_paie where id=$1`, [per['2026-3']])
  ok('le mois validé retient qu’il ne la suit pas', r2.s === false)
  ok('mars (non ouvert) : paie de tous identique au centime', await (async () => {
    for (const e of TOUS) {
      const a = JSON.parse(avant[e]).find((x) => x.mois === 3)
      const b = JSON.parse(await photo([e])).find((x) => x.mois === 3)
      if (JSON.stringify(a) !== JSON.stringify(b)) return false
    }
    return true
  })())
}

section('La majoration, une règle générale')
{
  const g = await q1(`select * from public.regles_paie_generales`)
  ok('la règle générale part de celle des sociétés (0 %, active, en %)',
     g.majoration_sup_active === true && g.majoration_sup_mode === 'pourcent' && num(g.majoration_heures_sup) === 0)
  await connecte(bureau)
  await refuse('le bureau ne la règle pas', `select public.regler_majoration_generale(true,'pourcent',25)`, [], /réservée|autoris|droit|rôle|role/i)
  await connecte(admin)
  await passe('l’administrateur la règle à 25 %', `select public.regler_majoration_generale(true,'pourcent',25)`)
  const pp = await rows(`select majoration_heures_sup m, majoration_sup_active a, majoration_sup_mode d from public.parametres_paie`)
  ok('toutes les sociétés l’ont', pp.length >= 2 && pp.every((x) => num(x.m) === 25 && x.a === true && x.d === 'pourcent'))
  const l = await ligne(per['2026-11'], hPlus)
  ok('les mois ouverts sont recalculés : 8 h × 17,92 × 1,25 = 179,20 DH', num(l.montant_heures_sup) === 179.2, l.montant_heures_sup)
  const l2 = await ligne(per['2026-11'], h130)
  ok('… et l’agent à 130 h : 38 h × 17,92 × 1,25 = 851,20 DH', num(l2.montant_heures_sup) === 851.2, l2.montant_heures_sup)
  const lm = await ligne(per['2026-3'], hPlus)
  ok('mars (non ouvert) garde sa majoration de 0 %',
     JSON.stringify(JSON.parse(await photo([hPlus])).find((x) => x.mois === 3))
       === JSON.stringify(JSON.parse(avant[hPlus]).find((x) => x.mois === 3)), lm.montant_heures_sup)
  ok('agents au mois toujours identiques', (await photo([mois1])) === avant[mois1] && (await photo([mois2])) === avant[mois2])

  // Une société ne peut plus avoir la sienne.
  await passe('l’ancien réglage par société passe…',
    `select public.regler_heures_sup($1, true, 0, 0, 50, false, 0)`, [co])
  const p1 = await q1(`select majoration_heures_sup m from public.parametres_paie where company_id=$1`, [co])
  ok('… mais la société garde la règle générale (25 %)', num(p1.m) === 25, p1.m)
  await passe('l’ancienne fonction par société règle la générale (10 DH)',
    `select public.regler_majoration_heures_sup($1, true, 'dirhams', 10)`, [co])
  const pp2 = await rows(`select majoration_heures_sup m, majoration_sup_mode d from public.parametres_paie`)
  ok('… et toutes les sociétés suivent', pp2.every((x) => num(x.m) === 10 && x.d === 'dirhams'))
  const l3 = await ligne(per['2026-11'], hPlus)
  ok('8 h × (17,92 + 10) = 223,36 DH', num(l3.montant_heures_sup) === 223.36, l3.montant_heures_sup)
  await passe('désactivée', `select public.regler_majoration_generale(false,'pourcent',25)`)
  const l4 = await ligne(per['2026-11'], hPlus)
  ok('désactivée : taux normal (143,36 DH)', num(l4.montant_heures_sup) === 143.36, l4.montant_heures_sup)
  await connecte(admin)
  const co3 = (await q1(`select public.admin_creer_entreprise('NOUVELLE SARL') as id`)).id
  await db.query(`insert into public.parametres_paie (company_id) values ($1) on conflict (company_id) do nothing`, [co3])
  const p3 = await q1(`select majoration_sup_active a, majoration_heures_sup m from public.parametres_paie where company_id=$1`, [co3])
  ok('une nouvelle société reçoit la règle générale', p3 && p3.a === false && num(p3.m) === 25, JSON.stringify(p3))
  await refuse('une majoration négative est refusée', `select public.regler_majoration_generale(true,'pourcent',-1)`, [], /négative/)
  await refuse('une unité inconnue est refusée', `select public.regler_majoration_generale(true,'euros',5)`, [], /pour-cent/)
  ok('le journal note le réglage', num((await q1(`select count(*) n from public.journal where resume like 'Majoration générale%'`)).n) >= 3)
  // Retour à l'état de départ : rien n'a bougé pour les agents au mois.
  await passe('retour à 0 %', `select public.regler_majoration_generale(true,'pourcent',0)`)
  ok('retour : l’agent du dimanche revient à 143,36 DH', num((await ligne(per['2026-11'], hPlus)).montant_heures_sup) === 143.36)
}

section('L’écran compte comme la paie')
{
  let ecarts = 0, n = 0
  for (const an of [2026, 2027]) for (let m = 1; m <= 12; m++) {
    const { semaine, samedis } = joursDuMois(an, m)
    const r = await q1(`select count(*) filter (where extract(isodow from d) between 1 and 5) s,
                               count(*) filter (where extract(isodow from d) = 6) sa
                          from generate_series(make_date($1,$2,1),
                               (make_date($1,$2,1) + interval '1 month - 1 day')::date, interval '1 day') d`, [an, m])
    if (num(r.s) !== semaine || num(r.sa) !== samedis) ecarts++
    for (const cap of [100, 130, 150, 170, 180, 191, 200]) for (const hpj of [4, 6, 8]) {
      n++
      const v = (await q1(`select public.heures_samedi_agent($1,191,$2,$3,$4) v`, [cap, hpj, semaine, samedis])).v
      const js = heuresSamediAgent(cap, 191, hpj, an, m)
      if (Math.abs(num(v) - js) > 1e-9) ecarts++
    }
  }
  ok(`même samedi à l’écran et à la paie (${n} cas, 24 mois)`, ecarts === 0, String(ecarts))
}

section('La lecture')
await connecte(bureau)
ok('tout compte connecté lit la règle générale',
   (await rows(`select * from public.regles_paie_generales`)).length === 1)

console.log(`\n  ${P} vérifications réussies, ${F} échouée(s)`)
if (F) { console.log('  ÉCHECS : ' + echecs.join(' | ')); process.exit(1) }
