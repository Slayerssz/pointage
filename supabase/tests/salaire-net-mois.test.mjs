/**
 * BLOC 110 — AU MOIS, LE SALAIRE DE LA FICHE EST LE NET À PAYER.
 *
 * Monte la base comme en production (tous les blocs jusqu'au 109),
 * calcule une paie, applique le BLOC 110 et vérifie :
 *
 *   - au mois, le net de la feuille de paie ne change pas, le brut en
 *     est tiré et le bulletin redonne ce net au centime ;
 *   - un mois validé ne bouge pas, ni sa feuille ni ses bulletins ;
 *   - l'agent à l'heure ne change pas ;
 *   - recalculer un mois donne le même résultat que la conversion ;
 *   - le brut tiré du net est celui de l'écran (brutNet.ts).
 *
 *   node --experimental-strip-types supabase/tests/salaire-net-mois.test.mjs
 *
 * Aucune base réelle n'est touchée.
 */
import { PGlite } from '@electric-sql/pglite'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { brutDepuisNet } from '../../src/lib/brutNet.ts'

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
const avant110 = ORDRE.filter((f) => Number(f.match(/\d+/)[0]) < 110)
for (const b of avant110) {
  try { await db.exec(fs.readFileSync(path.join(BLOCS, b), 'utf8')) }
  catch (e) { console.log('  ' + b + ' ÉCHEC : ' + e.message); process.exit(1) }
}
console.log(`  ${avant110.length} blocs appliqués avant le 110`)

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
const m4321 = await agent('MOIS 4321,57', { salaire: 4321.57 })
const mAbs = await agent('MOIS 3500 ABSENT', { salaire: 3500 })
const mArr = await agent('MOIS 2800 ARRIVE LE 16', { salaire: 2800, embauche: '2026-11-16' })
const mPrime = await agent('MOIS 3000 PRIME', { salaire: 3000 })
const h191 = await agent('HEURE 191', { salaire: 0, mode: 'heure', jps: 5.5, hm: 191 })
const MOIS_AG = [m3000, m2600, m4321, mAbs, mArr, mPrime]
const TOUS = [...MOIS_AG, h191]

await db.exec(`select set_config('app.pointage_manuel', 'on', false)`)
const poser = async (emp, jour, type) => db.query(
  `insert into public.pointages (company_id, site_id, employee_id, pointed_on, pointed_at,
                                 status, type_garde, agent_id)
   values ($1,$2,$3,$4::date,$4::date + time '10:00','validated',$5,$6)`,
  [co, site, emp, jour, type, bureau])
async function remplir(annee, mois) {
  const n = new Date(Date.UTC(annee, mois, 0)).getUTCDate()
  let absFaite = false
  for (let j = 1; j <= n; j++) {
    const d = `${annee}-${String(mois).padStart(2, '0')}-${String(j).padStart(2, '0')}`
    const dow = new Date(`${d}T12:00:00Z`).getUTCDay()
    for (const e of TOUS) {
      let t = dow === 0 ? 'R' : 'X'
      if (e === mAbs && dow === 2 && !absFaite) { t = 'AJ'; absFaite = true }
      if (e === mArr && d < `${annee}-${String(mois).padStart(2, '0')}-16` && annee === 2026 && mois === 11) continue
      await poser(e, d, t)
    }
  }
}
await connecte(admin)
const periode = async (annee, mois) => {
  await db.query(`select public.periode_du_mois($1, $2, $3)`, [co, annee, mois])
  return (await q1(`select id from public.periodes_paie where company_id=$1 and annee=$2 and mois=$3`,
                   [co, annee, mois])).id
}
// Novembre 2026 ouvert, mars 2026 pointage validé, février 2026 paie validée.
const per = {}
for (const [a, m] of [[2026, 11], [2026, 3], [2026, 2]]) {
  await remplir(a, m)
  per[`${a}-${m}`] = await periode(a, m)
  await db.query(`select public.generer_lignes_paie($1)`, [per[`${a}-${m}`]])
}
await db.query(`update public.lignes_paie set prime = 250, net_a_payer = net_a_payer + 250
                 where periode_id=$1 and employee_id=$2`, [per['2026-11'], mPrime])
await db.query(`update public.periodes_paie set statut='pointage_valide' where id=$1`, [per['2026-3']])
await db.query(`update public.periodes_paie set statut='paie_validee' where id=$1`, [per['2026-2']])

const ligne = async (p, e) => q1(`select * from public.lignes_paie where periode_id=$1 and employee_id=$2`, [p, e])
const photo = async (p) => JSON.stringify(await rows(
  `select employee_id, salaire_base, jours_payes, heures_effectuees, heures_sup, salaire_brut,
          montant_heures_sup, retenue_cnss, retenue_amo, prime, net_a_payer
     from public.lignes_paie where periode_id=$1 order by employee_id`, [p]))
const bulletins = async (p) => (await q1(`select public.bulletin_paie($1) b`, [p])).b
const netsBulletin = (b) => Object.fromEntries(b.map((x) => [x.employe.id, num(x.pied.net_a_payer)]))

const avant = {}, bAvant = {}
for (const k of Object.keys(per)) { avant[k] = await photo(per[k]); bAvant[k] = await bulletins(per[k]) }
{
  const l = await ligne(per['2026-3'], m3000)
  ok('avant : au mois, la feuille paie 3 000 DH (brut = salaire, aucune retenue)',
     num(l.salaire_brut) === 3000 && num(l.net_a_payer) === 3000 && num(l.retenue_cnss) === 0, JSON.stringify(l))
  const n = netsBulletin(bAvant['2026-3'])[m3000]
  ok('avant : le bulletin imprime 3 000 − 134,40 − 67,80 = 2 797,80 DH (le défaut)', n === 2797.8, n)
}

section('Le BLOC 110')
const m125 = fs.readFileSync(path.join(MIGRATIONS, '125_salaire_net_au_mois.sql'), 'utf8')
const b110 = fs.readFileSync(path.join(BLOCS, 'BLOC_110_salaire_net_au_mois.sql'), 'utf8')
ok('la migration 125 et le BLOC 110 sont le même texte', m125 === b110)
ok('BLOC 110 : aucune instruction « drop »', !/\bdrop\s/i.test(b110))
ok('BLOC 110 : aucune table ni colonne touchée', !/alter\s+table|create\s+table/i.test(b110))
try { await db.exec(b110); ok('le BLOC 110 s’applique', true) } catch (e) { ok('le BLOC 110 s’applique', false, e.message); process.exit(1) }
const apres1 = {}
for (const k of Object.keys(per)) apres1[k] = await photo(per[k])
try { await db.exec(b110); ok('… et se rejoue sans erreur', true) } catch (e) { ok('… et se rejoue sans erreur', false, e.message) }
ok('… sans rien changer la deuxième fois',
   Object.keys(per).every(async () => true) && (await photo(per['2026-11'])) === apres1['2026-11']
   && (await photo(per['2026-3'])) === apres1['2026-3'])

section('Février 2026 : paie validée, rien ne bouge')
ok('février : feuille de paie identique au centime', (await photo(per['2026-2'])) === avant['2026-2'])
ok('février : bulletins identiques au centime',
   JSON.stringify(await bulletins(per['2026-2'])) === JSON.stringify(bAvant['2026-2']))

for (const k of ['2026-11', '2026-3']) {
  section(`${k} (${k === '2026-11' ? 'ouvert' : 'pointage validé'}) : le salaire est le net`)
  const av = Object.fromEntries(JSON.parse(avant[k]).map((x) => [x.employee_id, x]))
  const b = await bulletins(per[k])
  const nb = netsBulletin(b)
  for (const e of MOIS_AG) {
    const l = await ligne(per[k], e)
    const a = av[e]
    if (!a) continue
    const nom = l.nom_prenom
    ok(`${nom} : net de la feuille inchangé (${a.net_a_payer})`, num(l.net_a_payer) === num(a.net_a_payer), l.net_a_payer)
    const netMois = num(a.salaire_brut)
    ok(`${nom} : brut − C.N.S.S. − A.M.O. = salaire au prorata (${netMois})`,
       Math.round((num(l.salaire_brut) - num(l.retenue_cnss) - num(l.retenue_amo)) * 100) === Math.round(netMois * 100),
       `${l.salaire_brut} − ${l.retenue_cnss} − ${l.retenue_amo}`)
    ok(`${nom} : bulletin, net = salaire au prorata + primes et frais`,
       nb[e] === Math.round((netMois + num(l.frais_transport) + num(l.frais_panier)) * 100) / 100, nb[e])
    const x = b.find((y) => y.employe.id === e)
    const sb = x.lignes.find((y) => y.code === '001')
    ok(`${nom} : bulletin, la ligne SALAIRE BRUT montre le nouveau brut`, num(sb.gain) === num(l.salaire_brut), sb.gain)
    ok(`${nom} : net_verse = net de la feuille`, num(x.net_verse) === num(l.net_a_payer), x.net_verse)
  }
  if (k === '2026-3') {
    const l = await ligne(per[k], m3000)
    ok('3 000 DH net sur un mois entier → brut 3 216,81 DH (C.N.S.S. 144,11, A.M.O. 72,70)',
       num(l.salaire_brut) === 3216.81 && num(l.retenue_cnss) === 144.11 && num(l.retenue_amo) === 72.7,
       `${l.salaire_brut} ${l.retenue_cnss} ${l.retenue_amo}`)
    const x = b.find((y) => y.employe.id === m3000)
    ok('… et le bulletin montre en base le brut du mois entier', num(x.lignes[0].base) === 3216.81, x.lignes[0].base)
  }
  {
    const h = JSON.parse(avant[k]).find((x) => x.employee_id === h191)
    const h2 = JSON.parse(await photo(per[k])).find((x) => x.employee_id === h191)
    ok('l’agent à l’heure ne change pas', JSON.stringify(h) === JSON.stringify(h2))
  }
}

section('Recalculer un mois ouvert donne la même chose')
{
  const avantRecalc = await photo(per['2026-11'])
  await db.query(`select public.generer_lignes_paie($1)`, [per['2026-11']])
  ok('novembre recalculé = novembre converti, au centime', (await photo(per['2026-11'])) === avantRecalc)
  await db.query(`select public.generer_lignes_paie($1)`, [per['2026-3']])
  ok('mars (pointage validé) recalculé = mars converti, au centime', (await photo(per['2026-3'])) === apres1['2026-3'])
  await refuse('février (paie validée) refuse toujours le recalcul',
    `select public.generer_lignes_paie($1)`, [per['2026-2']], /validée/)
  const l = await ligne(per['2026-11'], mPrime)
  const a = JSON.parse(avant['2026-11']).find((x) => x.employee_id === mPrime)
  ok('la prime reste dans le net (salaire au prorata + 250)',
     num(l.net_a_payer) === Math.round((num(a.salaire_brut) + 250) * 100) / 100, l.net_a_payer)
}

section('Le brut tiré du net est celui de l’écran')
{
  const T = { taux_cnss: 4.48, taux_amo: 2.26, plafond_cnss: null, bareme: [] }
  let ecarts = [], inexacts = 0
  const nets = []
  for (let i = 0; i < 400; i++) nets.push(Math.round((1000 + Math.random() * 9000) * 100) / 100)
  nets.push(3000, 2600, 3500, 191 * 17.92, 0.01, 1)
  for (const n of nets) {
    const r = await q1(`select * from public.brut_depuis_net($1, $2, 0)`, [co, n])
    const js = brutDepuisNet(n, T)
    if (num(r.brut) !== js.brut || r.exact !== js.exact) ecarts.push(`${n}: base ${r.brut}/${r.exact} écran ${js.brut}/${js.exact}`)
    if (!r.exact) inexacts++
    else if (Math.round((num(r.brut) - num(r.cnss) - num(r.amo)) * 100) !== Math.round(n * 100)) ecarts.push(`${n}: net faux`)
  }
  ok(`${nets.length} nets au hasard : même brut que l’écran`, ecarts.length === 0, ecarts.slice(0, 3).join(' | '))
  console.log(`      (${inexacts} nets sans brut exact au centime : un centime de plus au plus)`)
}
{
  // Plafond C.N.S.S. et I.R. en marche : le net reste exact quand c'est possible.
  await db.query(`update public.parametres_paie set plafond_cnss = 6000, ir_actif = true where company_id=$1`, [co])
  let faux = []
  for (const n of [3000, 5000, 7000, 9000, 12000]) {
    const r = await q1(`select * from public.brut_depuis_net($1, $2, 2)`, [co, n])
    const d = await q1(`select * from public.net_depuis_brut($1, $2, 2)`, [co, r.brut])
    if (num(d.net) < n || num(d.net) > n + 0.01) faux.push(`${n} → ${r.brut} → ${d.net}`)
  }
  ok('avec un plafond C.N.S.S. et l’I.R. en marche, le brut redonne le net', faux.length === 0, faux.join(' | '))
  await db.query(`update public.parametres_paie set plafond_cnss = null, ir_actif = false where company_id=$1`, [co])
}

console.log(`\n  ${P} vérifications réussies, ${F} échouée(s)`)
if (F) { console.log('  ÉCHECS : ' + echecs.join(' | ')); process.exit(1) }
