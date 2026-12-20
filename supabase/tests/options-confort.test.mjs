/**
 * BLOC 104 — LES OPTIONS DE CONFORT.
 *
 * Monte la base comme en production (les migrations d'origine, puis
 * TOUS les blocs dans l'ordre) et vérifie ce que le bloc promet :
 *
 *   - douze interrupteurs, tous éteints au départ ;
 *   - éteints ou allumés, la paie calculée est EXACTEMENT la même ;
 *   - éteints, les fonctions neuves ne rendent rien et n'écrivent rien ;
 *   - allumés, chacune fait ce qu'elle annonce.
 *
 *   node supabase/tests/options-confort.test.mjs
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
// On s'arrête AVANT le BLOC 104 : il faut une paie calculée sans lui
// pour vérifier qu'il n'y change rien.
const avant104 = ORDRE.filter((f) => Number(f.match(/\d+/)[0]) < 104)
for (const b of avant104) {
  try { await db.exec(fs.readFileSync(path.join(BLOCS, b), 'utf8')) }
  catch (e) { console.log('  ' + b + ' ÉCHEC : ' + e.message); process.exit(1) }
}
console.log(`  ${avant104.length} blocs appliqués avant le 104`)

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

section('Le bloc lui-même')
const m119 = fs.readFileSync(path.join(MIGRATIONS, '119_options_confort.sql'), 'utf8')
const b104 = fs.readFileSync(path.join(BLOCS, 'BLOC_104_options_confort.sql'), 'utf8')
ok('la migration 119 et le BLOC 104 sont le même texte', m119 === b104)
ok('aucune instruction « drop table » ni « drop column »', !/drop\s+table|drop\s+column/i.test(b104))
ok('aucune colonne existante n’est modifiée', !/alter\s+column/i.test(b104))
ok('generer_lignes_paie n’est pas réécrite', !/function\s+public\.generer_lignes_paie/i.test(b104))
for (const nom of ['le BLOC 104 s’applique', '… et se rejoue sans erreur']) {
  try { await db.exec(b104); ok(nom, true) } catch (e) { ok(nom, false, e.message); process.exit(1) }
}
for (const t of ['positions_pointage']) {
  const r = await q1(`select relrowsecurity r from pg_class where relname=$1`, [t])
  ok(`la table ${t} a la sécurité au niveau ligne`, r?.r === true)
}

section('Douze interrupteurs, tous éteints')
const opts = (await q1(`select public.options_programme() o`)).o
const cles = Object.keys(opts).filter((k) => k !== 'opt_position_distance')
ok('douze options', cles.length === 12, cles.join(','))
ok('toutes sur « non »', cles.every((k) => opts[k] === 'non'), JSON.stringify(opts))
ok('la distance vaut 300 m par défaut', opts.opt_position_distance === '300')
const tableau = await rows(`select cle, genre from public.parametres_programme_tableau()`)
ok('les anciens réglages sont toujours là',
   tableau.some((r) => r.cle === 'champs_obligatoires') && tableau.some((r) => r.cle === 'cle_google_maps'))

section('Éteintes : rien ne change, rien ne s’écrit')
ok('la paie recalculée est identique au centime', await (async () => {
  await db.query(`select public.generer_lignes_paie($1)`, [mars]); return (await photo()) === paieAvant
})())
ok('aucune alerte', (await rows(`select * from public.alertes_du_jour($1)`, [co])).length === 0)
ok('aucun agent libre proposé', (await rows(`select * from public.agents_libres($1,'2025-03-10')`, [a1])).length === 0)
const pos0 = (await q1(`select public.noter_position($1, '2025-03-10', 35.77, -5.80) p`, [site])).p
ok('la position n’est pas notée', pos0.notee === false)
ok('… et la table reste vide', num((await q1(`select count(*) n from public.positions_pointage`)).n) === 0)
ok('l’administrateur ne lit pas le journal', (await q1(`select public.voit_le_journal() v`)).v === false)
await refuse('… ni par la recherche', `select * from public.journal_rechercher($1)`, [co], /pas ouvert/)
await connecte(owner)
ok('le propriétaire le lit toujours', (await q1(`select public.voit_le_journal() v`)).v === true)

section('Les réglages se protègent')
await connecte(bureau)
await refuse('le bureau ne règle pas les options',
  `select public.regler_programme('opt_alertes','oui')`, [], /réservée/)
await connecte(admin)
await refuse('« peut-être » n’est pas une réponse',
  `select public.regler_programme('opt_alertes','peut-être')`, [], /oui.*non/)
await refuse('une distance en lettres est refusée',
  `select public.regler_programme('opt_position_distance','3OO')`, [], /nombre entier/)
await refuse('une distance de zéro est refusée',
  `select public.regler_programme('opt_position_distance','0')`, [], /nombre entier/)

// On allume tout.
for (const k of cles) await db.query(`select public.regler_programme($1,'oui')`, [k])
await passe('la distance passe à 300', `select public.regler_programme('opt_position_distance','300')`)
ok('toutes allumées', Object.entries((await q1(`select public.options_programme() o`)).o)
  .filter(([k]) => k !== 'opt_position_distance').every(([, v]) => v === 'oui'))

section('Allumées : la paie ne bouge toujours pas')
await db.query(`select public.generer_lignes_paie($1)`, [mars])
ok('la paie recalculée est identique au centime', (await photo()) === paieAvant)

section('Le journal des modifications')
ok('l’administrateur lit le journal', (await q1(`select public.voit_le_journal() v`)).v === true)
const nJ = async () => num((await q1(`select count(*) n from public.journal`)).n)
let n0 = await nJ()
await db.query(`select public.generer_lignes_paie($1)`, [mars])
ok('un recalcul n’écrit rien au journal', (await nJ()) === n0)
await db.query(`update public.lignes_paie set prime = 200 where periode_id=$1 and employee_id=$2`, [mars, a2])
const jp = await q1(`select action, resume, details from public.journal where objet='lignes_paie' order by id desc limit 1`)
ok('une prime changée est notée, avant et après',
   jp && jp.details[0].champ === 'prime' && num(jp.details[0].avant) === 150
   && num(jp.details[0].apres) === 200, JSON.stringify(jp))
n0 = await nJ()
await db.query(`update public.parametres_paie set taux_amo = 2.27 where company_id=$1`, [co])
const jpp = await q1(`select resume, details from public.journal where objet='parametres_paie' order by id desc limit 1`)
ok('un paramètre de paie changé est noté',
   jpp && jpp.details.some((d) => d.champ === 'taux_amo'), JSON.stringify(jpp))
await db.query(`update public.parametres_paie set taux_amo = 2.26 where company_id=$1`, [co])
await db.query(`select public.regler_programme('cle_google_maps','SECRET123')`)
const jk = await q1(`select details from public.journal where objet='parametres_programme' order by id desc limit 1`)
ok('une clé secrète ne s’écrit pas au journal', !JSON.stringify(jk).includes('SECRET123'), JSON.stringify(jk))
const r1 = await rows(`select * from public.journal_rechercher($1, 'AGENT DEUX')`, [co])
ok('recherche par agent', r1.length > 0 && r1.every((r) => r.agent === 'AGENT DEUX' || r.resume.includes('AGENT DEUX')))
const r2 = await rows(`select * from public.journal_rechercher($1, null, $2)`, [co, siteB])
ok('recherche par site', r2.length === 0 || r2.every((r) => r.site === 'SITE B'), JSON.stringify(r2.slice(0, 2)))
const auj = (await q1(`select (now() at time zone 'Africa/Casablanca')::date d`)).d
const r3 = await rows(`select * from public.journal_rechercher($1, null, null, $2, $2)`, [co, auj])
ok('recherche par date', r3.length > 0)
await connecte(bureau)
await refuse('le bureau ne lit pas le journal', `select * from public.journal_rechercher($1)`, [co], /pas ouvert/)
await passe('une annulation de pointage se note',
  `select public.noter_annulation_pointage($1, '2025-03-12', 'X', 'AJ')`, [a1])
const ja = await q1(`select action, resume from public.journal order by id desc limit 1`)
ok('… comme une annulation', ja.action === 'annulation' && ja.resume.includes('X → AJ'), JSON.stringify(ja))

section('Le résumé avant la clôture')
const rs = (await q1(`select public.resume_cloture_mois($1, 2025, 3) r`, [co])).r
const deux = rs.agents_non_pointes.find((a) => a.nom === 'AGENT DEUX')
ok('AGENT DEUX : 11 jours non pointés', deux?.jours === 11, JSON.stringify(rs.agents_non_pointes))
ok('AGENT HEURE : ses dimanches non pointés comptent', rs.agents_non_pointes.some((a) => a.nom === 'AGENT HEURE'))
ok('la paie est calculée : personne sans ligne', rs.paie_calculee === true && rs.agents_sans_ligne.length === 0,
   JSON.stringify(rs.agents_sans_ligne))
ok('AGENT HEURE dépasse son plafond', rs.heures_au_dela.some((a) => a.nom === 'AGENT HEURE'))
ok('les demandes en attente sont comptées', typeof rs.demandes.conge === 'number')
await connecte(sup)
await refuse('le superviseur ne lit pas le résumé', `select public.resume_cloture_mois($1, 2025, 3)`, [co], /réservée/)

section('Les alertes')
await connecte(bureau)
await db.query(`update public.employees set cin_valide_jusqu_au = current_date + 10 where id=$1`, [a1])
await db.query(`update public.employees set cin_valide_jusqu_au = current_date + 90 where id=$1`, [a2])
await db.query(`insert into public.contrats (company_id, employee_id, type_contrat, date_debut, date_fin)
                values ($1,$2,'CONTRAT','2025-01-01', current_date + 5)`, [co, a3])
await db.query(`insert into public.demandes_avance (company_id, employee_id, montant, demande_le)
                values ($1,$2,500, now() - interval '3 days')`, [co, a1])
const al = await rows(`select * from public.alertes_du_jour($1)`, [co])
ok('la C.I.N. qui expire dans 10 jours', al.some((a) => a.genre === 'cin' && a.titre === 'AGENT UN'))
ok('… pas celle qui expire dans 90 jours', !al.some((a) => a.genre === 'cin' && a.titre === 'AGENT DEUX'))
ok('le contrat qui finit dans 5 jours', al.some((a) => a.genre === 'contrat' && a.titre === 'AGENT TROIS'))
ok('la demande d’avance de plus de 48 h', al.some((a) => a.genre === 'demande' && a.titre.includes('avance')))
ok('les sites sans pointage hier', al.some((a) => a.genre === 'site_sans_pointage' && a.titre === 'SITE A'))
await connecte(sup)
ok('le superviseur ne voit pas la cloche', (await rows(`select * from public.alertes_du_jour($1)`, [co])).length === 0)

section('Les agents libres pour remplacer un absent')
await connecte(bureau)
await poser(a3, site, '2025-03-10', 'R')
const libres = await rows(`select * from public.agents_libres($1,'2025-03-10')`, [a1])
const noms = libres.map((l) => l.nom_prenom)
ok('AGENT TROIS, au repos, est proposé en premier', libres[0]?.nom_prenom === 'AGENT TROIS'
   && libres[0].etat === 'au repos', JSON.stringify(libres))
ok('AGENT DEUX, qui travaille ce jour-là, ne l’est pas', !noms.includes('AGENT DEUX'))
ok('l’agent de Rabat, autre ville et autre site, ne l’est pas', !noms.includes('AGENT RABAT'))
ok('le bureau voit le téléphone', libres[0]?.telephone === '0600000000')
await connecte(sup)
const libresSup = await rows(`select * from public.agents_libres($1,'2025-03-10')`, [a1])
ok('le superviseur a la même liste', libresSup.length === libres.length)
await refuse('… mais pas pour un agent d’un autre site', `select * from public.agents_libres($1,'2025-03-10')`,
  [aB], /pas été confié/)

section('La fiche historique')
await connecte(bureau)
// Les douze derniers mois : trois journées récentes sur le SITE B.
for (const [n, t] of [[3, 'AJ'], [4, 'M'], [5, 'X']]) {
  await db.query(`insert into public.pointages (company_id, site_id, employee_id, pointed_on, pointed_at,
                                                status, type_garde, agent_id)
                  values ($1,$2,$3,current_date - $4::int,now(),'validated',$5,$6)`, [co, siteB, aB, n, t, bureau])
}
await db.query(`insert into public.demandes_avance (company_id, employee_id, montant) values ($1,$2,300)`, [co, aB])
const h = (await q1(`select public.historique_agent($1) h`, [aB])).h
ok('le nom', h.agent.nom === 'AGENT AILLEURS')
ok('le site', h.sites.some((s) => s.site === 'SITE B'), JSON.stringify(h.sites))
const abs = h.absences.reduce((t, m) => ({ a: t.a + m.absent, m: t.m + m.malade }), { a: 0, m: 0 })
ok('les absences : 1 absent, 1 malade', abs.a === 1 && abs.m === 1, JSON.stringify(h.absences))
ok('mars 2025, plus vieux que 12 mois, n’y est pas', !h.absences.some((m) => m.mois === '2025-03'))
ok('l’avance demandée', h.avances.some((a) => num(a.montant) === 300))
await connecte(sup)
await refuse('le superviseur ne l’ouvre pas', `select public.historique_agent($1)`, [aB], /réservée/)

section('La position au pointage')
await connecte(sup)
await refuse('un site qui n’est pas le sien', `select public.noter_position($1, current_date, 35.77, -5.80)`,
  [siteB], /pas été confié/)
const sansPoint = (await q1(`select public.noter_position($1, current_date, 35.77, -5.80, 12) p`, [site])).p
ok('un site sans emplacement : notée, sans distance', sansPoint.notee === true && sansPoint.distance_m === null
   && sansPoint.loin === false, JSON.stringify(sansPoint))
await connecte(bureau)
await db.query(`update public.sites set latitude=35.7595, longitude=-5.8340 where id=$1`, [site])
await connecte(sup)
const pres = (await q1(`select public.noter_position($1, current_date, 35.7600, -5.8340) p`, [site])).p
ok('à 56 m du site : pas loin', pres.loin === false && Math.abs(num(pres.distance_m) - 55.6) < 2,
   JSON.stringify(pres))
const loin = (await q1(`select public.noter_position($1, current_date, 35.7700, -5.8340) p`, [site])).p
ok('à 1,2 km : loin', loin.loin === true && num(loin.distance_m) > 1100, JSON.stringify(loin))
await refuse('une position impossible est refusée', `select public.noter_position($1, current_date, 135, 0)`,
  [site], /illisible/)
await connecte(admin)
const vues = await rows(`select * from public.positions_des_fiches($1, current_date, current_date)`, [co])
ok('l’administrateur voit la fiche marquée « loin »', vues.length === 1 && vues[0].loin === true
   && vues[0].nb === 3, JSON.stringify(vues))
await connecte(sup)
await refuse('le superviseur ne lit pas les positions', `select * from public.positions_des_fiches($1, current_date, current_date)`,
  [co], /réservée/)

section('Éteintes de nouveau : rien n’est perdu')
await connecte(admin)
for (const k of cles) await db.query(`select public.regler_programme($1,'non')`, [k])
ok('plus d’alerte', (await rows(`select * from public.alertes_du_jour($1)`, [co])).length === 0)
ok('plus de position affichée', (await rows(`select * from public.positions_des_fiches($1, current_date, current_date)`, [co])).length === 0)
ok('… mais les positions sont gardées', num((await q1(`select count(*) n from public.positions_pointage`)).n) === 3)
ok('la date de C.I.N. est gardée', (await q1(`select cin_valide_jusqu_au d from public.employees where id=$1`, [a1])).d !== null)
await db.query(`select public.generer_lignes_paie($1)`, [mars])
const apres = JSON.parse(await photo())
const prime = apres.find((l) => l.employee_id === a2)
ok('la paie n’a bougé que de la prime changée à la main',
   JSON.stringify(apres.map((l) => (l.employee_id === a2 ? { ...l, prime: '150.00',
     net_a_payer: (num(l.net_a_payer) - 50).toFixed(2) } : l))) === paieAvant
   && num(prime.prime) === 200, JSON.stringify(prime))
{
  await connecte(bureau)
  const avantJ = await nJ()
  await db.query(`select public.noter_annulation_pointage($1, '2025-03-12', 'X', 'AJ')`, [a1])
  ok('option Annuler éteinte : rien ne s’écrit au journal', (await nJ()) === avantJ)
}

section('BLOC 105 — l’I.R. en marche ou à l’arrêt')
{
  const m120 = fs.readFileSync(path.join(MIGRATIONS, '120_ir_interrupteur.sql'), 'utf8')
  const b105 = fs.readFileSync(path.join(BLOCS, 'BLOC_105_ir_interrupteur.sql'), 'utf8')
  ok('la migration 120 et le BLOC 105 sont le même texte', m120 === b105)
  ok('BLOC 105 : rien n’est supprimé ni modifié', !/drop\s+table|drop\s+column|alter\s+column/i.test(b105)
     && !/function\s+public\.generer_lignes_paie/i.test(b105))
  await connecte(admin)
  await db.query(`select public.generer_lignes_paie($1)`, [mars])
  const paieAvant105 = await photo()
  const bul = async (brut) => {
    const r = (await q1(`select public.bulletin_paie($1, $2, $3) b`, [mars, a1, brut])).b
    const b = Array.isArray(r) ? r[0] : (r.bulletins ? r.bulletins[0] : r)
    const ir = (b.lignes ?? []).find((l) => l.code === '070')?.retenue ?? 0
    return { ir: Number(ir), net: Number(b.pied?.net_a_payer), absent: b.bareme_igr_absent }
  }
  const avant = await bul(10000)
  await db.exec(fs.readFileSync(path.join(BLOCS, 'BLOC_105_ir_interrupteur.sql'), 'utf8'))
  ok('BLOC 105 appliqué : l’I.R. est éteint par défaut',
     (await q1(`select ir_actif from public.parametres_paie where company_id=$1`, [co])).ir_actif === false)
  await db.query(`select public.generer_lignes_paie($1)`, [mars])
  ok('la paie des lignes est identique au centime après le BLOC 105', (await photo()) === paieAvant105)
  // Un barème rempli : l'interrupteur décide seul.
  await db.exec(`insert into public.bareme_igr (salaire_min, salaire_max, taux, somme_a_deduire) values
    (0, 3333.33, 0, 0), (3333.34, 5000, 10, 333.33), (5000.01, 6666.67, 20, 833.33),
    (6666.68, 8333.33, 30, 1500), (8333.34, 15000, 34, 1833.33), (15000.01, null, 37, 2283.33)`)
  const eteint = await bul(10000)
  ok('éteint, barème rempli : aucun I.R. sur le bulletin', eteint.ir === 0, JSON.stringify(eteint))
  ok('éteint : le net du bulletin ne retient pas d’I.R.', eteint.net > 0
     && Math.abs(eteint.net - avant.net) < 0.01, JSON.stringify({ eteint, avant }))
  ok('éteint : pas d’avertissement « barème absent »', !eteint.absent)
  await connecte(sup)
  await refuse('le superviseur ne touche pas à l’I.R.', `select public.regler_ir($1, true)`, [co], /réservée|Action/)
  await connecte(admin)
  await db.query(`select public.regler_ir($1, true)`, [co])
  const allume = await bul(10000)
  ok('allumé : l’I.R. suit le barème', allume.ir > 1000, JSON.stringify(allume))
  ok('allumé : le net baisse d’autant', Math.abs((eteint.net - allume.net) - allume.ir) < 0.01)
  const jr = await q1(`select details from public.journal where objet='parametres_paie' order by id desc limit 1`)
  ok('le changement est noté au journal', JSON.stringify(jr).includes('ir_actif'), JSON.stringify(jr))
  await db.query(`select public.generer_lignes_paie($1)`, [mars])
  ok('allumé : la paie des lignes ne bouge pas', (await photo()) === paieAvant105)
  await db.query(`select public.regler_ir($1, false)`, [co])
  ok('éteint de nouveau : plus d’I.R.', (await bul(10000)).ir === 0)
  ok('avant le BLOC 105 et éteint : même bulletin quand le barème était vide', avant.ir === 0)
}

section('BLOC 106 — les règles de l’I.R. dans les Paramètres de paie')
{
  const m121 = fs.readFileSync(path.join(MIGRATIONS, '121_ir_reglable.sql'), 'utf8')
  const b106 = fs.readFileSync(path.join(BLOCS, 'BLOC_106_ir_reglable.sql'), 'utf8')
  ok('la migration 121 et le BLOC 106 sont le même texte', m121 === b106)
  ok('BLOC 106 : rien n’est supprimé ni modifié', !/drop\s+table|drop\s+column|alter\s+column/i.test(b106)
     && !/function\s+public\.generer_lignes_paie/i.test(b106))
  await connecte(admin)
  await db.query(`select public.regler_ir($1, false)`, [co])
  await db.query(`select public.generer_lignes_paie($1)`, [mars])
  const paieAvant106 = await photo()
  const bulletinsAvant = JSON.stringify((await q1(`select public.bulletin_paie($1) b`, [mars])).b)
  await db.exec(b106)
  await db.query(`select public.generer_lignes_paie($1)`, [mars])
  ok('la paie des lignes est identique au centime après le BLOC 106', (await photo()) === paieAvant106)
  ok('I.R. éteint : tous les bulletins du mois identiques au centime',
     JSON.stringify((await q1(`select public.bulletin_paie($1) b`, [mars])).b) === bulletinsAvant)
  const r = await q1(`select ir_frais_pro_taux t, ir_frais_pro_plafond_annuel p, ir_deduction_personne d,
                             ir_deduction_plafond m from public.parametres_paie where company_id=$1`, [co])
  ok('règles 2027 pré-remplies : 45 %, 35 000, 700, 4 200',
     num(r.t) === 45 && num(r.p) === 35000 && num(r.d) === 700 && num(r.m) === 4200, JSON.stringify(r))
  // Le barème 2027 (un barème déjà saisi n'est pas écrasé par le bloc : on le pose ici).
  await db.query(`select public.maj_bareme_igr($1::jsonb)`, [JSON.stringify([
    { salaire_min: 0, salaire_max: 5000, taux: 0, somme_a_deduire: 0 },
    { salaire_min: 5000.01, salaire_max: 6666.67, taux: 10, somme_a_deduire: 500 },
    { salaire_min: 6666.68, salaire_max: 8333.33, taux: 20, somme_a_deduire: 1166.67 },
    { salaire_min: 8333.34, salaire_max: 15000, taux: 34, somme_a_deduire: 2333.33 },
    { salaire_min: 15000.01, salaire_max: null, taux: 37, somme_a_deduire: 2783.33 }])])
  const ir = async (brut, cnss, amo, pers) => num((await q1(
    `select public.calculer_ir_mensuel($1, $2, $3, $4, $5) v`, [co, brut, cnss, amo, pers])).v)
  ok('l’exemple : 10 000 DH, sans personne à charge → base 6 588,53',
     num((await q1(`select public.base_ir_mensuelle($1, 10000, 268.80, 226) v`, [co])).v) === 6588.53)
  ok('l’exemple : 10 000 DH, sans personne à charge → I.R. 158,85', (await ir(10000, 268.80, 226, 0)) === 158.85)
  ok('une personne à charge : 158,85 − 58,33 = 100,52', (await ir(10000, 268.80, 226, 1)) === 100.52)
  ok('trois personnes à charge : l’I.R. tombe à zéro, jamais en dessous', (await ir(10000, 268.80, 226, 3)) === 0)
  ok('8 000 DH : sous le seuil, pas d’I.R.', (await ir(8000, 268.80, 180.80, 0)) === 0)
  ok('40 000 DH : frais pro plafonnés, tranche à 37 %',
     (await ir(40000, 268.80, 904, 0)) === Math.round(((40000 - 268.8 - 904 - 35000 / 12) * 0.37 - 2783.33) * 100) / 100)
  await connecte(sup)
  await refuse('le superviseur ne règle pas l’I.R.', `select public.regler_regles_ir($1, 35, 35000, 700, 4200)`, [co], /réservée|Action/)
  await refuse('ni le plafond C.N.S.S.', `select public.regler_plafond_cnss($1, 6000)`, [co], /réservée|Action/)
  await connecte(admin)
  await db.query(`select public.regler_plafond_cnss($1, 6000)`, [co])
  await db.query(`select public.regler_ir($1, true)`, [co])
  const b = (await q1(`select public.bulletin_paie($1, $2, 10000) b`, [mars, a1])).b[0]
  const l = (c) => b.lignes.find((x) => x.code === c)
  ok('bulletin allumé, 10 000 DH, plafond 6 000 : C.N.S.S. 268,80', num(l('068').retenue) === 268.8)
  ok('… I.R. 158,85 sur une base de 6 588,53', num(l('070').retenue) === 158.85 && num(l('070').base) === 6588.53,
     JSON.stringify(l('070')))
  ok('… net 9 346,35', num(b.pied.net_a_payer) === 9346.35, String(b.pied.net_a_payer))
  await db.query(`update public.employees set personnes_a_charge = 1 where id = $1`, [a1])
  const b1 = (await q1(`select public.bulletin_paie($1, $2, 10000) b`, [mars, a1])).b[0]
  ok('la fiche dit 1 personne à charge : le bulletin le suit (100,52)',
     num(b1.lignes.find((x) => x.code === '070').retenue) === 100.52)
  await db.query(`select public.regler_regles_ir($1, 20, 35000, 700, 4200)`, [co])
  ok('frais pro à 20 % : base 7 505,20, I.R. 334,37', (await ir(10000, 268.80, 226, 0)) === 334.37)
  await refuse('un taux de frais pro au-delà de 100 % est refusé',
    `select public.regler_regles_ir($1, 150, 35000, 700, 4200)`, [co], /entre 0 et 100/)
  await db.query(`select public.regler_regles_ir($1, 45, 35000, 700, 4200)`, [co])
  await db.query(`select public.regler_plafond_cnss($1, null)`, [co])
  ok('plafond C.N.S.S. vidé : la cotisation reprend sur tout le brut',
     (await q1(`select plafond_cnss from public.parametres_paie where company_id=$1`, [co])).plafond_cnss === null)
  await db.query(`select public.regler_ir($1, false)`, [co])
  await db.query(`update public.employees set personnes_a_charge = 0 where id = $1`, [a1])
  await db.query(`select public.generer_lignes_paie($1)`, [mars])
  ok('tout éteint de nouveau : la paie des lignes n’a jamais bougé', (await photo()) === paieAvant106)
}

section('BLOC 107 — la même règle d’accès, plus rapide')
{
  const m122 = fs.readFileSync(path.join(MIGRATIONS, '122_acces_rapide.sql'), 'utf8')
  const b107 = fs.readFileSync(path.join(BLOCS, 'BLOC_107_acces_rapide.sql'), 'utf8')
  ok('la migration 122 et le BLOC 107 sont le même texte', m122 === b107)
  await connecte(admin)
  const co2 = (await q1(`select public.admin_creer_entreprise('AUTRE SARL') as id`)).id
  const rh = await compte('rh_restreint', 'rh')
  const libre = await compte('rh_libre', 'rh')
  await q1(`select public.admin_definir_acces_societes($1, array[$2]::uuid[])`, [rh, co2])
  const joursAvant = JSON.stringify((await q1(`select public.jours_du_mois($1, 2025, 3) j`, [co])).j)
  await db.exec(b107)
  ok('jours_du_mois : même résultat, par dates', JSON.stringify((await q1(
    `select public.jours_du_mois($1, 2025, 3) j`, [co])).j) === joursAvant)
  const pol = await rows(`select tablename, qual from pg_policies where policyname in
    ('pointages_select','employees_select','companies_select','lignes_paie_select')`)
  ok('les quatre règles lisent la liste des sociétés visibles',
     pol.length === 4 && pol.every((x) => x.qual.includes('societes_visibles')), JSON.stringify(pol))
  for (const [nom, u] of [['admin', admin], ['patron', owner], ['bureau', bureau],
                          ['superviseur', sup], ['rh restreint', rh], ['rh sans restriction', libre]]) {
    await connecte(u)
    const r = await q1(`select
      (select count(*) from public.companies where public.peut_voir_societe(id)) c1,
      (select count(*) from public.companies where id = any (public.societes_visibles())) c2,
      (select count(*) from public.pointages where public.peut_voir_societe(company_id)) p1,
      (select count(*) from public.pointages where company_id = any (public.societes_visibles())) p2,
      (select count(*) from public.employees where public.peut_voir_societe(company_id)) e1,
      (select count(*) from public.employees where company_id = any (public.societes_visibles())) e2`)
    ok(`${nom} : exactement les mêmes sociétés, journées et agents qu’avant`,
       r.c1 === r.c2 && r.p1 === r.p2 && r.e1 === r.e2, JSON.stringify(r))
  }
  await connecte(rh)
  ok('le compte restreint ne voit que sa société', JSON.stringify(
    (await q1(`select public.societes_visibles() v`)).v) === JSON.stringify([co2]))
  await connecte(admin)
}

console.log('\n' + '═'.repeat(68))
if (F === 0) console.log(`  ✅  ${P} vérifications, toutes réussies`)
else {
  console.log(`  ❌  ${F} échec(s) sur ${P + F}`)
  for (const e of echecs) console.log('     - ' + e)
  process.exit(1)
}
