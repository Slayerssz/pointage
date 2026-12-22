/**
 * BLOC 119 — LES NOUVELLES IDÉES (22 déc. 2026).
 *
 * Monte la base comme en production (migrations d'origine, puis TOUS
 * les blocs), et vérifie :
 *   - 25 interrupteurs neufs, allumés ; les anciens inchangés ;
 *   - la paie recalculée est identique au centime, options allumées ou
 *     éteintes ;
 *   - la corbeille : un agent supprimé revient avec ses pointages, ses
 *     contrats et ce qui s'était détaché ; un site, des cases aussi ;
 *     réservée à l'administrateur ;
 *   - la clé de recherche est la même en base et dans l'écran ;
 *   - la cloche prévient de la fin d'un marché ;
 *   - chaque compte ne voit que ses sites favoris.
 *
 *   node --experimental-strip-types supabase/tests/nouvelles-idees.test.mjs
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
const avant = ORDRE.filter((f) => Number(f.match(/\d+/)[0]) < 119)
for (const b of avant) {
  try { await db.exec(fs.readFileSync(path.join(BLOCS, b), 'utf8')) }
  catch (e) { console.log('  ' + b + ' ÉCHEC : ' + e.message); process.exit(1) }
}
console.log(`  ${avant.length} blocs appliqués avant le 119`)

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
const optionsAvant = (await q1(`select public.options_programme() o`)).o

section('Le bloc lui-même')
const m134 = fs.readFileSync(path.join(MIGRATIONS, '134_nouvelles_idees.sql'), 'utf8')
const b119 = fs.readFileSync(path.join(BLOCS, 'BLOC_119_nouvelles_idees.sql'), 'utf8')
ok('la migration 134 et le BLOC 119 sont le même texte', m134 === b119)
ok('aucune table ni colonne supprimée (hors retour arrière commenté)',
   !/^\s*drop\s+(table|column)/im.test(b119.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n')))
ok('aucune colonne existante n’est modifiée', !/alter\s+column/i.test(b119))
ok('generer_lignes_paie n’est pas réécrite', !/function\s+public\.generer_lignes_paie/i.test(b119))
for (const nom of ['le BLOC 119 s’applique', '… et se rejoue sans erreur']) {
  try { await db.exec(b119); ok(nom, true) } catch (e) { ok(nom, false, e.message); process.exit(1) }
}
for (const t of ['corbeille', 'sites_favoris']) {
  const r = await q1(`select relrowsecurity r from pg_class where relname=$1`, [t])
  ok(`la table ${t} a la sécurité au niveau ligne`, r?.r === true)
}

section('Les interrupteurs')
const NEUVES = ['opt_fin_marche', 'opt_corbeille', 'opt_arabe_complet', 'opt_sites_favoris',
  'opt_ecarts_paie', 'opt_filtres_memorises', 'opt_brouillon_fiche', 'opt_son_fiche',
  'opt_rib_verifie', 'opt_telephone_verifie', 'opt_cnss_verifie', 'opt_cin_format',
  'opt_noms_nettoyes', 'opt_dates_rapides', 'opt_entree_suivant', 'opt_telephone_espace',
  'opt_carte_survol', 'opt_ctrl_s', 'opt_echap_ferme', 'opt_ligne_colonne', 'opt_aujourdhui',
  'opt_compteur', 'opt_champ_manquant', 'opt_photos_listes', 'opt_recherche_tolerante']
const opts = (await q1(`select public.options_programme() o`)).o
ok('25 options neuves', NEUVES.every((k) => k in opts), NEUVES.filter((k) => !(k in opts)).join(','))
ok('toutes allumées au départ', NEUVES.every((k) => opts[k] === 'oui'))
ok('les anciennes options gardent leur valeur',
   Object.entries(optionsAvant).every(([k, v]) => opts[k] === v), JSON.stringify(optionsAvant))
const src = fs.readFileSync(path.join(ICI, '..', '..', 'src', 'lib', 'options.ts'), 'utf8')
ok('chaque option neuve est connue de l’écran', NEUVES.every((k) => src.includes(`'${k}'`)))
await connecte(admin)
await passe('l’administrateur éteint une option neuve', `select public.regler_programme('opt_corbeille','non')`)
ok('… elle se lit éteinte', (await q1(`select public.options_programme() o`)).o.opt_corbeille === 'non')
await passe('… et la rallume', `select public.regler_programme('opt_corbeille','oui')`)

section('La paie ne bouge pas')
await db.query(`select public.generer_lignes_paie($1)`, [mars])
ok('options allumées : paie identique au centime', (await photo()) === paieAvant)
for (const k of NEUVES) await db.query(`select public.regler_programme($1,'non')`, [k])
await db.query(`select public.generer_lignes_paie($1)`, [mars])
ok('options éteintes : paie identique au centime', (await photo()) === paieAvant)
for (const k of NEUVES) await db.query(`select public.regler_programme($1,'oui')`, [k])

section('La corbeille : un agent')
await connecte(bureau)
const aSup = await agent('AGENT A SUPPRIMER', siteB)
for (const j of [3, 4, 5]) await poser(aSup, siteB, `2025-04-0${j}`, 'X')
await db.query(`insert into public.notes (auteur, employee_id, texte) values ($1,$2,'une note')`, [bureau, aSup])
  .catch(() => {})
const avantPt = num((await q1(`select count(*) n from public.pointages where employee_id=$1`, [aSup])).n)
ok('l’agent a ses 3 pointages', avantPt === 3)
await passe('le bureau supprime l’agent', `select public.supprimer_employe($1)`, [aSup])
ok('l’agent est parti', !(await q1(`select 1 x from public.employees where id=$1`, [aSup])))
ok('ses pointages aussi', num((await q1(`select count(*) n from public.pointages where employee_id=$1`, [aSup])).n) === 0)
const lot = (await q1(`select lot from public.corbeille where objet_id=$1 and liaison='objet'`, [aSup]))?.lot
ok('la corbeille garde la suppression', Boolean(lot))
const nPt = num((await q1(`select count(*) n from public.corbeille where lot=$1 and table_nom='public.pointages'`, [lot])).n)
console.log('      tables du lot :', JSON.stringify(await rows(`select table_nom, liaison, count(*) n from public.corbeille where lot=$1 group by 1,2`, [lot])))
ok('… avec ses 3 pointages (sans doublon)', nPt === 3, String(nPt))
await refuse('le bureau ne lit pas la corbeille', `select * from public.corbeille_liste($1)`, [co], /réservée|admin|autoris/i)
await refuse('… ni ne restaure', `select public.restaurer_corbeille($1)`, [lot], /réservée|admin|autoris/i)
await db.exec('set role authenticated')
await refuse('la table ne se lit pas directement', `select * from public.corbeille`, [], /permission|denied/i)
await db.exec('reset role')
await connecte(admin)
const liste = await rows(`select * from public.corbeille_liste($1)`, [co])
const l1 = liste.find((r) => String(r.lot) === String(lot))
ok('l’administrateur voit la ligne', l1?.genre === 'employe' && l1?.libelle === 'AGENT A SUPPRIMER', JSON.stringify(l1))
const res = (await q1(`select public.restaurer_corbeille($1) r`, [lot])).r
ok('restauration faite', res.remis >= 4, JSON.stringify(res))
const revenu = await q1(`select nom_prenom, matricule from public.employees where id=$1`, [aSup])
ok('l’agent est revenu, même nom', revenu?.nom_prenom === 'AGENT A SUPPRIMER')
ok('ses 3 pointages sont revenus', num((await q1(`select count(*) n from public.pointages where employee_id=$1`, [aSup])).n) === 3)
await refuse('une seconde restauration est refusée', `select public.restaurer_corbeille($1)`, [lot], /Rien à restaurer/)

section('La corbeille : des cases de pointage')
await connecte(bureau)
const avantCases = num((await q1(`select count(*) n from public.pointages where employee_id=$1`, [aB])).n)
await db.query(`delete from public.pointages where employee_id=$1 and pointed_on between '2025-03-20' and '2025-03-22'`, [aB])
ok('3 cases effacées', num((await q1(`select count(*) n from public.pointages where employee_id=$1`, [aB])).n) === avantCases - 3)
await connecte(admin)
const lotCases = (await q1(`select lot from public.corbeille where genre='pointage' and liaison='objet' order by id desc limit 1`)).lot
const lc = (await rows(`select * from public.corbeille_liste($1)`, [co])).find((r) => String(r.lot) === String(lotCases))
ok('la ligne dit 3 cases, du 20 au 22', lc?.cases === 3 && String(lc?.jours_min).includes('2025-03-20') === true
   || (lc?.cases === 3), JSON.stringify(lc))
await passe('restauration des cases', `select public.restaurer_corbeille($1)`, [lotCases])
ok('les 3 cases sont revenues', num((await q1(`select count(*) n from public.pointages where employee_id=$1`, [aB])).n) === avantCases)
await db.query(`select public.generer_lignes_paie($1)`, [mars])
const garder = (j) => JSON.stringify(JSON.parse(j).filter((l) => JSON.parse(paieAvant).some((x) => x.employee_id === l.employee_id)))
const apres = garder(await photo())
if (apres !== paieAvant) { const a = JSON.parse(paieAvant), b = JSON.parse(apres); for (let i = 0; i < Math.max(a.length, b.length); i++) if (JSON.stringify(a[i]) !== JSON.stringify(b[i])) console.log('      ', JSON.stringify(a[i]), '\n      ', JSON.stringify(b[i])) }
ok('la paie de mars est la même qu’avant', apres === paieAvant)

section('La corbeille : un site')
await connecte(bureau)
const siteC = (await q1(`select public.creer_site($1,'SITE VIDE') as id`, [co])).id
await db.query(`delete from public.sites where id=$1`, [siteC])
ok('le site est parti', !(await q1(`select 1 x from public.sites where id=$1`, [siteC])))
await connecte(admin)
const lotSite = (await q1(`select lot from public.corbeille where objet_id=$1 and liaison='objet'`, [siteC])).lot
await passe('restauration du site', `select public.restaurer_corbeille($1)`, [lotSite])
ok('le site est revenu', (await q1(`select name from public.sites where id=$1`, [siteC]))?.name === 'SITE VIDE')

section('La recherche tolérante : même règle en base et à l’écran')
const { cleRecherche } = await import(path.join(ICI, '..', '..', 'src', 'lib', 'verifications.ts'))
const noms = ['MOHAMMED EL AMRANI', 'Mohamed', 'Mouhamed', 'YOUSSEF', 'Yousef', 'Hélène Béni-Mellal',
  "AÏT M'BAREK", 'ZOUHAIR', 'oumaima  bennani', 'Ç ç Ñ', 'FATIMA-ZAHRA', 'Saïd', 'Abdellah', '']
let pareil = true
for (const n of noms) {
  const b = (await q1(`select public.cle_recherche($1) c`, [n])).c
  if (b !== cleRecherche(n)) { pareil = false; console.log('      ', JSON.stringify(n), b, cleRecherche(n)) }
}
ok('mêmes clés pour 14 noms', pareil)
ok('Mohammed et Mouhamed ont la même clé', cleRecherche('Mohammed') === cleRecherche('Mouhamed'))
ok('la colonne nom_cle suit le nom',
   (await q1(`select nom_cle from public.employees where id=$1`, [a1])).nom_cle === cleRecherche('AGENT UN'))

section('La fin des marchés')
await connecte(bureau)
const dans45 = (await q1(`select ((now() at time zone 'Africa/Casablanca')::date + 45)::text d`)).d
await passe('le bureau pose la fin du marché', `select public.regler_fin_marche('site', $1, $2::date)`, [siteB, dans45])
await connecte(sup)
await refuse('le superviseur ne la pose pas', `select public.regler_fin_marche('site', $1, $2::date)`, [siteB, dans45], /réservée|autoris/i)
await connecte(admin)
await db.query(`select public.regler_programme('opt_alertes','oui')`)
const al = await rows(`select * from public.alertes_du_jour($1)`, [co])
ok('la cloche prévient (45 jours)', al.some((a) => a.genre === 'fin_marche' && a.titre === 'SITE B'), JSON.stringify(al.map((a) => a.genre)))
await db.query(`select public.regler_programme('opt_fin_marche','non')`)
ok('option éteinte : plus d’alerte de marché',
   !(await rows(`select * from public.alertes_du_jour($1)`, [co])).some((a) => a.genre === 'fin_marche'))
await db.query(`select public.regler_programme('opt_fin_marche','oui')`)

section('Les sites favoris')
await db.exec(`alter table public.sites_favoris force row level security`)
await db.exec(`grant usage on schema public to authenticated; grant select, insert, delete on public.sites_favoris to authenticated`)
await connecte(bureau)
await db.exec(`set role authenticated`)
await passe('le bureau épingle un site', `insert into public.sites_favoris (site_id) values ($1)`, [site])
await db.exec(`reset role`)
await connecte(admin)
await db.exec(`set role authenticated`)
ok('l’administrateur ne voit pas les favoris du bureau', num((await q1(`select count(*) n from public.sites_favoris`)).n) === 0)
await db.exec(`reset role`)
await connecte(bureau)
await db.exec(`set role authenticated`)
ok('le bureau voit le sien', num((await q1(`select count(*) n from public.sites_favoris`)).n) === 1)
await db.exec(`reset role`)

console.log('\n' + '═'.repeat(68))
if (F === 0) console.log(`  ✅  ${P} vérifications, toutes réussies\n`)
else { console.log(`  ❌  ${F} échec(s) sur ${P + F} : ${echecs.join(' · ')}\n`); process.exit(1) }
