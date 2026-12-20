/**
 * BLOCS 108 ET 109 — LE MOIS DE L'AGENT TOMBE PILE SUR SON PLAFOND,
 * ET UNE SEULE MAJORATION POUR TOUT LE GROUPE.
 *
 * Monte la base comme en production (les migrations d'origine, puis
 * tous les blocs jusqu'au 107), calcule une paie, applique le BLOC 108
 * et vérifie :
 *
 *   - la paie d'un agent au mois, ou sans plafond à lui, est la même
 *     au centime ;
 *   - un agent à l'heure avec son plafond tombe pile dessus sur un mois
 *     pointé en entier, quels que soient ses heures par jour et le mois ;
 *     la garde double, le repos et le férié travaillés sont de l'heure
 *     sup. (BLOC 109, qui remplace la règle du samedi du 108) ;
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
import { heuresPlafondAgent } from '../../src/lib/plafondAgent.ts'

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
   values ($1,$2,$3,$4,$9,'TANGER','0600000000',$5,$6,$7,$8) returning id`,
  [extra.co ?? co, extra.site ?? site, nom, extra.salaire ?? 3000, extra.mode ?? 'mois',
   extra.hpj ?? 8, extra.jps ?? null, extra.hm ?? null, extra.embauche ?? '2024-01-01'])).id

// Au mois, sans plafond, avec plafond (au mois, il ne compte pas) ; à
// l'heure sans plafond ; à l'heure avec 191, 170 et 130 ; et un à
// l'heure qui a une garde en plus, une absence, un congé un samedi.
const mois1 = await agent('MOIS SANS PLAFOND')
const mois2 = await agent('MOIS AVEC PLAFOND', { hm: 150 })
const hSans = await agent('HEURE SANS PLAFOND', { salaire: 0, mode: 'heure', jps: 5.5 })
const h191 = await agent('HEURE 191', { salaire: 0, mode: 'heure', jps: 5.5, hm: 191 })
const h170 = await agent('HEURE 170', { salaire: 0, mode: 'heure', jps: 5.5, hm: 170 })
const h130 = await agent('HEURE 130', { salaire: 0, mode: 'heure', jps: 5.5, hm: 130 })
const hPlus = await agent('HEURE 191 REPOS TRAVAILLE', { salaire: 0, mode: 'heure', jps: 5.5, hm: 191 })
const h130x6 = await agent('HEURE 130 A 6 H DOUBLE', { salaire: 0, mode: 'heure', hpj: 6, jps: 5, hm: 130 })
const hFerie = await agent('HEURE 191 FERIE TRAVAILLE', { salaire: 0, mode: 'heure', jps: 5.5, hm: 191 })
const hAbsXX = await agent('HEURE 191 ABSENT ET DOUBLE', { salaire: 0, mode: 'heure', jps: 5.5, hm: 191 })
const hArrive = await agent('HEURE 130 ARRIVE LE 16', { salaire: 0, mode: 'heure', hpj: 6, jps: 5, hm: 130,
                                                        embauche: '2026-11-16' })
const hAbs = await agent('HEURE 191 ABSENT', { salaire: 0, mode: 'heure', jps: 5.5, hm: 191 })
const hConge = await agent('HEURE 191 CONGE SAMEDI', { salaire: 0, mode: 'heure', jps: 5.5, hm: 191 })
const hSaisi = await agent('HEURE 191 SAISIE', { salaire: 0, mode: 'heure', jps: 5.5, hm: 191 })
const autre = await agent('AUTRE SOCIETE', { co: co2, site: site2, salaire: 0, mode: 'heure', jps: 5.5, hm: 191 })
const TOUS = [mois1, mois2, hSans, h191, h170, h130, hPlus, hAbs, hConge, hSaisi,
              h130x6, hFerie, hAbsXX, hArrive]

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
  const doubleFait = new Set()
  for (let j = 1; j <= n; j++) {
    const d = `${annee}-${String(mois).padStart(2, '0')}-${String(j).padStart(2, '0')}`
    const dow = new Date(`${d}T12:00:00Z`).getUTCDay()
    if (dow === 6 && !premierSamedi) premierSamedi = d
    if (dow === 1 && !premierLundi) premierLundi = d
    for (const e of TOUS) {
      let t = dow === 0 ? 'R' : 'X'
      if (e === hPlus && dow === 0 && d === `${annee}-${String(mois).padStart(2, '0')}-${String(
        [...Array(7)].map((_, k) => k + 1).find((k) => new Date(Date.UTC(annee, mois - 1, k)).getUTCDay() === 0)
      ).padStart(2, '0')}`) t = 'RT'
      if (e === hAbs && d === premierLundi) t = 'AJ'
      if (e === hFerie && d === premierLundi) t = 'XF'
      if (e === hAbsXX && d === premierLundi) t = 'AJ'
      if ((e === hAbsXX || e === h130x6) && premierLundi && d > premierLundi && dow === 2 && !doubleFait.has(e)) {
        t = 'XX'; doubleFait.add(e)
      }
      // L'agent à 130 h travaille 5 jours : samedi et dimanche en repos.
      if ((e === h130x6 || e === hArrive) && dow === 6) t = 'R'
      if (e === hArrive && d < '2026-11-16') continue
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

section('Le BLOC 108')
const m123 = fs.readFileSync(path.join(MIGRATIONS, '123_samedi_plafond_agent.sql'), 'utf8')
const b108 = fs.readFileSync(path.join(BLOCS, 'BLOC_108_samedi_plafond_agent.sql'), 'utf8')
ok('la migration 123 et le BLOC 108 sont le même texte', m123 === b108)
ok('BLOC 108 : aucune instruction « drop »', !/\bdrop\s/i.test(b108))
ok('BLOC 108 : aucune colonne existante n’est modifiée', !/alter\s+column/i.test(b108))
for (const nom of ['le BLOC 108 s’applique', '… et se rejoue sans erreur']) {
  try { await db.exec(b108); ok(nom, true) } catch (e) { ok(nom, false, e.message); process.exit(1) }
}
const intacts = async () => {
  for (const e of TOUS) if ((await photo([e])) !== avant[e]) return false
  return (await photo([autre])) === avantAutre
}
ok('aucun mois n’a bougé au simple passage du BLOC 108', await intacts())

section('Le BLOC 109')
const m124 = fs.readFileSync(path.join(MIGRATIONS, '124_plafond_agent_pile.sql'), 'utf8')
const b109 = fs.readFileSync(path.join(BLOCS, 'BLOC_109_plafond_agent_pile.sql'), 'utf8')
ok('la migration 124 et le BLOC 109 sont le même texte', m124 === b109)
ok('BLOC 109 : aucune instruction « drop »', !/\bdrop\s/i.test(b109))
ok('BLOC 109 : aucune table ni colonne touchée', !/alter\s+table|create\s+table/i.test(b109))
for (const nom of ['le BLOC 109 s’applique', '… et se rejoue sans erreur']) {
  try { await db.exec(b109); ok(nom, true) } catch (e) { ok(nom, false, e.message); process.exit(1) }
}
ok('aucun mois n’a bougé au simple passage du BLOC 109', await intacts())

section('Les mois ouverts, recalculés')
for (const k of Object.keys(per)) await db.query(`select public.generer_lignes_paie($1)`, [per[k]])
ok('agent au mois sans plafond : paie identique au centime', (await photo([mois1])) === avant[mois1])
ok('agent au mois avec un plafond : paie identique au centime', (await photo([mois2])) === avant[mois2])
ok('agent à l’heure sans plafond : paie identique au centime', (await photo([hSans])) === avant[hSans])
const L = async (k, e) => {
  const l = await ligne(per[k], e)
  return { n: num(l.heures_effectuees), s: num(l.heures_sup), b: num(l.salaire_brut),
           m: num(l.montant_heures_sup), txt: `${l.heures_effectuees} + ${l.heures_sup}` }
}
for (const k of ['2026-11', '2026-2', '2026-8']) {
  for (const [e, cap] of [[h191, 191], [h170, 170], [h130, 130], [hConge, 191]]) {
    const l = await L(k, e)
    ok(`${k} : ${cap} h, mois pointé en entier → pile ${cap} h, aucune heure sup.`,
       l.n === cap && l.s === 0, l.txt)
  }
}
{
  const l = await L('2026-11', h191)
  ok('… et 191 × 17,92 = 3 422,72 DH de brut', l.b === 3422.72, l.b)
  const l6 = await L('2026-11', h130x6)
  ok('130 h à 6 h par jour sur 5 jours (samedi et dimanche en repos) : pile 130 h, plus le double : 6 h sup.',
     l6.n === 130 && l6.s === 6, l6.txt)
  const lf = await L('2026-11', hFerie)
  ok('un férié travaillé : 191 h + 8 h sup.', lf.n === 191 && lf.s === 8, lf.txt)
  const lr = await L('2026-11', hPlus)
  ok('un repos travaillé (RT) un dimanche : 191 h + 8 h sup.', lr.n === 191 && lr.s === 8, lr.txt)
  ok('… payées au taux normal tant que les majorations sont à 0 %', lr.m === 143.36, lr.m)
  const la = await L('2026-11', hAbs)
  ok('une absence (25 jours prévus) : 191 × 24 ÷ 25 = 183,36 h', la.n === 183.36 && la.s === 0, la.txt)
  const lax = await L('2026-11', hAbsXX)
  ok('une absence et un double : 183,36 h + 8 h sup. (le double reste de l’heure sup.)',
     lax.n === 183.36 && lax.s === 8, lax.txt)
  const lar = await L('2026-11', hArrive)
  ok('arrivé le 16 novembre (13 jours sur 26 prévus) : la moitié, 65 h', lar.n === 65 && lar.s === 0, lar.txt)
  const ls = await L('2026-11', hSaisi)
  ok('un total saisi à la main prime toujours (180 h)', ls.n === 180, ls.txt)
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
  const l = await L('2026-11', hFerie)
  ok('les mois ouverts sont recalculés : 8 h × 17,92 × 1,25 = 179,20 DH', l.m === 179.2, l.m)
  const lm = JSON.parse(await photo([hFerie])).find((x) => x.mois === 3)
  ok('mars (non ouvert) garde sa majoration de 0 %',
     JSON.stringify(lm) === JSON.stringify(JSON.parse(avant[hFerie]).find((x) => x.mois === 3)))
  ok('agents au mois toujours identiques', (await photo([mois1])) === avant[mois1] && (await photo([mois2])) === avant[mois2])

  await passe('l’ancien réglage par société passe…',
    `select public.regler_heures_sup($1, true, 0, 0, 50, false, 0)`, [co])
  const p1 = await q1(`select majoration_heures_sup m from public.parametres_paie where company_id=$1`, [co])
  ok('… mais la société garde la règle générale (25 %)', num(p1.m) === 25, p1.m)
  await passe('l’ancienne fonction par société règle la générale (10 DH)',
    `select public.regler_majoration_heures_sup($1, true, 'dirhams', 10)`, [co])
  const pp2 = await rows(`select majoration_heures_sup m, majoration_sup_mode d from public.parametres_paie`)
  ok('… et toutes les sociétés suivent', pp2.every((x) => num(x.m) === 10 && x.d === 'dirhams'))
  ok('8 h × (17,92 + 10) = 223,36 DH', (await L('2026-11', hFerie)).m === 223.36)
  await passe('désactivée', `select public.regler_majoration_generale(false,'pourcent',25)`)
  ok('désactivée : taux normal (143,36 DH)', (await L('2026-11', hFerie)).m === 143.36)
  const co3 = (await q1(`select public.admin_creer_entreprise('NOUVELLE SARL') as id`)).id
  await db.query(`insert into public.parametres_paie (company_id) values ($1) on conflict (company_id) do nothing`, [co3])
  const p3 = await q1(`select majoration_sup_active a, majoration_heures_sup m from public.parametres_paie where company_id=$1`, [co3])
  ok('une nouvelle société reçoit la règle générale', p3 && p3.a === false && num(p3.m) === 25, JSON.stringify(p3))
  await refuse('une majoration négative est refusée', `select public.regler_majoration_generale(true,'pourcent',-1)`, [], /négative/)
  await refuse('une unité inconnue est refusée', `select public.regler_majoration_generale(true,'euros',5)`, [], /pour-cent/)
  ok('le journal note le réglage', num((await q1(`select count(*) n from public.journal where resume like 'Majoration générale%'`)).n) >= 3)
  await passe('retour à 0 %', `select public.regler_majoration_generale(true,'pourcent',0)`)
  ok('retour : le férié travaillé revient à 143,36 DH', (await L('2026-11', hFerie)).m === 143.36)
}

section('L’écran compte comme la paie')
{
  // Les journées de novembre, telles que la grille les lit.
  const ecarts = []
  for (const e of [h191, h170, h130, hPlus, hAbs, hConge, h130x6, hFerie, hAbsXX, hArrive]) {
    const emp = await q1(`select heures_mensuelles_agent, heures_par_jour, date_embauche, date_sortie
                           from public.employees where id=$1`, [e])
    const pts = await rows(`select pointed_on::text as pointed_on, type_garde, status::text as status
                              from public.pointages where employee_id=$1
                               and pointed_on between '2026-11-01' and '2026-11-30'`, [e])
    const r = heuresPlafondAgent(pts, {
      plafond: num(emp.heures_mensuelles_agent), plafondLegal: 191, heuresParJour: num(emp.heures_par_jour),
      annee: 2026, mois: 11,
      embauche: emp.date_embauche ? String(emp.date_embauche instanceof Date
        ? emp.date_embauche.toISOString().slice(0, 10) : emp.date_embauche).slice(0, 10) : null,
      sortie: null,
    })
    const l = await L('2026-11', e)
    if (!r || Math.abs(r.normales - l.n) > 0.005 || Math.abs(r.sup - l.s) > 0.005) {
      ecarts.push(`${e.slice(0, 4)}: écran ${r?.normales}+${r?.sup} paie ${l.txt}`)
    }
  }
  ok('l’écran de pointage lit les mêmes heures que la paie (10 agents)', ecarts.length === 0, ecarts.join(' | '))
}

section('La lecture')
await connecte(bureau)
ok('tout compte connecté lit la règle générale',
   (await rows(`select * from public.regles_paie_generales`)).length === 1)

console.log(`\n  ${P} vérifications réussies, ${F} échouée(s)`)
if (F) { console.log('  ÉCHECS : ' + echecs.join(' | ')); process.exit(1) }
