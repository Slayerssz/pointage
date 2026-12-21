/**
 * BLOC 112 — UN MOIS NE SE CLÔTURE QU'APRÈS LA VALIDATION DES PAIEMENTS.
 *
 * Monte la base comme en production (tous les blocs jusqu'au 111),
 * pose une paie de novembre (règle d'avant) et de décembre 2026
 * (nouvelle règle), applique le BLOC 112 et vérifie :
 *
 *   - novembre garde sa règle d'avant, à l'identique ;
 *   - en décembre, l'utilisateur DEMANDE, l'administrateur VALIDE
 *     (même sans aucune coche) ou REFUSE, et sa validation clôture
 *     le mois ;
 *   - les coches se figent pendant la demande ;
 *   - le superviseur ne coche ni ne valide rien ;
 *   - janvier 2027 ne se clôture pas tant que décembre ne l'est pas ;
 *   - un mois rouvert n'est plus clôturé ;
 *   - chaque geste va au journal ;
 *   - aucun montant, aucun pointage ne bouge.
 *
 *   node --experimental-strip-types supabase/tests/cloture-paiements.test.mjs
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
  catch (e) { ok(nom, motif.test(e.message), e.message.split('\n')[0].slice(0, 110)) }
}
async function passe(nom, sql, params = []) {
  try { const r = await db.query(sql, params); ok(nom, true); return r.rows[0] }
  catch (e) { ok(nom, false, e.message.split('\n')[0].slice(0, 110)); return null }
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
const avant112 = ORDRE.filter((f) => Number(f.match(/\d+/)[0]) < 112)
for (const b of avant112) {
  try { await db.exec(fs.readFileSync(path.join(BLOCS, b), 'utf8')) }
  catch (e) { console.log('  ' + b + ' ÉCHEC : ' + e.message); process.exit(1) }
}
console.log(`  ${avant112.length} blocs appliqués avant le 112`)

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
const paie = await compte('paie', 'paie')
const sup = await compte('superviseur', 'superviseur')

await connecte(admin)
const co = (await q1(`select public.admin_creer_entreprise('ESSAI SARL') as id`)).id
const co2 = (await q1(`select public.admin_creer_entreprise('AUTRE SARL') as id`)).id
await connecte(bureau)
const site = (await q1(`select public.creer_site($1,'SITE A') as id`, [co])).id
const agent = async (nom, salaire) => (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche, ville,
                                 telephone, mode_paiement, heures_par_jour)
   values ($1,$2,$3,$4,'2024-01-01','TANGER','0600000000','mois',8) returning id`,
  [co, site, nom, salaire])).id
const a1 = await agent('AGENT UN', 3000)
const a2 = await agent('AGENT DEUX', 2600)
const a3 = await agent('AGENT TROIS', 3500)

await db.exec(`select set_config('app.pointage_manuel', 'on', false)`)
async function remplir(annee, mois) {
  const n = new Date(Date.UTC(annee, mois, 0)).getUTCDate()
  for (let j = 1; j <= n; j++) {
    const d = `${annee}-${String(mois).padStart(2, '0')}-${String(j).padStart(2, '0')}`
    const dow = new Date(`${d}T12:00:00Z`).getUTCDay()
    for (const e of [a1, a2, a3]) {
      await db.query(
        `insert into public.pointages (company_id, site_id, employee_id, pointed_on, pointed_at,
                                       status, type_garde, agent_id)
         values ($1,$2,$3,$4::date,$4::date + time '10:00','validated',$5,$6)`,
        [co, site, e, d, dow === 0 ? 'R' : 'X', bureau])
    }
  }
}
// Les périodes sont posées à la main : l'horloge du test est celle du
// jour, et décembre n'est pas fini.
const poserPeriode = async (company, annee, mois, statut) => {
  const id = (await q1(
    `insert into public.periodes_paie (company_id, annee, mois, statut, jours_base)
     values ($1,$2,$3,'ouvert',26) returning id`, [company, annee, mois])).id
  if (company === co) await db.query(`select public.generer_lignes_paie($1)`, [id])
  if (statut !== 'ouvert') await db.query(`update public.periodes_paie set statut=$2 where id=$1`, [id, statut])
  return id
}
await remplir(2026, 11)
await remplir(2026, 12)
await connecte(admin)
const nov = await poserPeriode(co, 2026, 11, 'paie_validee')
const dec = await poserPeriode(co, 2026, 12, 'ouvert')

const photo = async () => JSON.stringify(await rows(
  `select periode_id, employee_id, salaire_brut, retenue_cnss, retenue_amo, net_a_payer
     from public.lignes_paie where periode_id in ($1, $2)
    order by periode_id, employee_id`, [nov, dec]))
const photoPointages = async () => JSON.stringify(await rows(
  `select employee_id, pointed_on, type_garde, status from public.pointages
    order by employee_id, pointed_on`))
const avantPaie = await photo()
const avantPointages = await photoPointages()
ok('la paie de décembre a ses 3 agents',
   (await q1(`select count(*)::int n from public.lignes_paie where periode_id=$1`, [dec])).n === 3)

section('Le BLOC 112')
const bloc = fs.readFileSync(path.join(BLOCS, 'BLOC_112_cloture_par_les_paiements.sql'), 'utf8')
const mig = fs.readFileSync(path.join(MIGRATIONS, '127_cloture_par_les_paiements.sql'), 'utf8')
ok('la migration 127 et le BLOC 112 sont le même texte', mig === bloc)
ok('rien n’est supprimé : aucun « drop », aucune ligne effacée',
   !/\bdrop\b|delete\s+from|truncate/i.test(bloc))
ok('les états de la vérification restent ceux d’avant (contrainte inchangée)',
   !/constraint/i.test(bloc))
ok('aucun reste de gabarit', !/__[A-Z_]+__/.test(bloc))
try { await db.exec(bloc); ok('le BLOC 112 s’applique', true) }
catch (e) { ok('le BLOC 112 s’applique', false, e.message); process.exit(1) }
try { await db.exec(bloc); ok('… et se rejoue sans erreur', true) }
catch (e) { ok('… et se rejoue sans erreur', false, e.message) }
const UNE_SEULE = /'validation_demandee', 'paie_validee'/.test(bloc)
console.log(`  (variante : ${UNE_SEULE ? 'une seule validation admin' : 'deux validations admin'})`)

const etat = async (p) => q1(`select * from public.etat_cloture_paiements($1)`, [p])
const cocher = (p, e, v) => db.query(`select public.cocher_paiement($1,$2,$3)`, [p, e, v])
const journal = async () => (await q1(`select count(*)::int n from public.journal
                                        where objet in ('paiements_agents','validations_paiement')`)).n

section('Novembre (règle d’avant) : à l’identique')
await connecte(bureau)
{
  const e = await etat(nov)
  ok('novembre ne suit pas la nouvelle règle', e.nouvelle_regle === false)
  ok('novembre : paie validée = mois clôturé, comme avant',
     (await q1(`select public.mois_cloture($1) c`, [nov])).c === true)
  await passe('novembre : le bureau coche', `select public.cocher_paiement($1,$2,true)`, [nov, a1])
  const r = await passe('novembre : le bureau valide lui-même, comme avant',
                        `select public.valider_paiements($1) r`, [nov])
  ok('… et la vérification est validée', r?.r === 'validee' && (await etat(nov)).statut === 'validee')
}

section('Décembre : la liste s’ouvre au bon moment')
{
  const e = await etat(dec)
  ok('décembre suit la nouvelle règle', e.nouvelle_regle === true)
  ok('décembre ouvert : la liste des paiements est fermée', e.liste_ouverte === false)
  ok('décembre ouvert : le mois n’est pas clôturé', e.mois_cloture === false)
  await refuse('décembre ouvert : on ne coche pas encore',
    `select public.cocher_paiement($1,$2,true)`, [dec, a1], /pas encore demandée/)
  await refuse('décembre ouvert : on ne demande pas encore la validation des paiements',
    `select public.valider_paiements($1)`, [dec], /./)
  await connecte(admin)
  await refuse('décembre ouvert : l’administrateur non plus ne valide pas',
    `select public.valider_paiements($1)`, [dec], /./)
  await connecte(bureau)
}

// La clôture du mois est demandée (comme le ferait « Demander la validation »).
await db.query(`update public.periodes_paie set statut='validation_demandee' where id=$1`, [dec])
if (!UNE_SEULE) {
  await connecte(admin)
  await refuse('deux validations : demande en cours, la liste reste fermée',
    `select public.valider_paiements($1)`, [dec], /./)
  await db.query(`select public.repondre_validation_paie($1, true)`, [dec]).catch(async () => {
    await db.query(`update public.periodes_paie set statut='paie_validee' where id=$1`, [dec])
  })
  if ((await q1(`select statut::text s from public.periodes_paie where id=$1`, [dec])).s !== 'paie_validee') {
    await db.query(`update public.periodes_paie set statut='paie_validee' where id=$1`, [dec])
  }
  await connecte(bureau)
} else {
  await connecte(admin)
  await refuse('une seule validation : l’administrateur ne valide plus la paie sans les paiements',
    `select public.repondre_validation_paie($1, true)`, [dec], /paiements/)
  const p = await q1(`select * from public.peut_imprimer_paie($1)`, [dec])
  ok('une seule validation : la demande ouvre les impressions', p.autorise === true, p.motif)
  await connecte(bureau)
}

section('Décembre : le bureau coche, puis demande')
{
  ok('la liste des paiements est ouverte', (await etat(dec)).liste_ouverte === true)
  const j0 = await journal()
  await passe('le bureau coche AGENT UN', `select public.cocher_paiement($1,$2,true)`, [dec, a1])
  await passe('… et le décoche', `select public.cocher_paiement($1,$2,false)`, [dec, a1])
  await passe('… et le recoche', `select public.cocher_paiement($1,$2,true)`, [dec, a1])
  ok('chaque coche va au journal (3 lignes)', (await journal()) - j0 === 3, (await journal()) - j0)
  const derniere = await q1(`select * from public.journal order by id desc limit 1`)
  ok('… avec qui, quoi et pour quel mois',
     derniere.auteur === 'bureau' && /a coché AGENT UN comme payé \(12\/2026\)/.test(derniere.resume)
     && derniere.company_id === co, derniere.resume)

  await connecte(sup)
  await refuse('le superviseur ne coche pas', `select public.cocher_paiement($1,$2,true)`, [dec, a2], /réservée/)
  await refuse('le superviseur ne valide pas', `select public.valider_paiements($1)`, [dec], /réservée/)
  await refuse('le superviseur ne refuse pas', `select public.renvoyer_validation_paiements($1, null)`, [dec], /réservée/)
  await connecte(bureau)

  const r = await passe('le bureau demande la validation des paiements',
                        `select public.valider_paiements($1) r`, [dec])
  ok('… la fonction répond « demandee »', r?.r === 'demandee', r?.r)
  const e = await etat(dec)
  ok('… l’étape attend l’administrateur', e.statut === 'demandee' && e.demandee_par_nom === 'bureau')
  ok('… le mois n’est pas clôturé', e.mois_cloture === false)
  await refuse('… les coches sont figées', `select public.cocher_paiement($1,$2,true)`, [dec, a2], /demandée/)
  await refuse('… on ne redemande pas', `select public.valider_paiements($1)`, [dec], /déjà partie/)

  const rr = await passe('le bureau retire sa demande',
                         `select public.renvoyer_validation_paiements($1, null) r`, [dec])
  ok('… « retiree », les coches se rouvrent',
     rr?.r === 'retiree' && (await etat(dec)).statut === 'en_cours')
  await passe('le bureau coche AGENT DEUX', `select public.cocher_paiement($1,$2,true)`, [dec, a2])
  await passe('… et redemande', `select public.valider_paiements($1)`, [dec])
}

section('Décembre : l’administrateur refuse, puis valide')
{
  await connecte(admin)
  const r = await passe('l’administrateur refuse, avec un motif',
                        `select public.renvoyer_validation_paiements($1, 'AGENT TROIS à vérifier') r`, [dec])
  const e = await etat(dec)
  ok('… « refusee », retour en cours avec le motif',
     r?.r === 'refusee' && e.statut === 'en_cours' && e.motif_refus === 'AGENT TROIS à vérifier')
  const j = await q1(`select resume from public.journal where objet='validations_paiement' order by id desc limit 1`)
  ok('… le refus est au journal', /a refusé la validation des paiements de 12\/2026/.test(j.resume), j.resume)

  await connecte(bureau)
  await passe('le bureau redemande', `select public.valider_paiements($1)`, [dec])
  await connecte(admin)
  const v = await passe('l’administrateur valide, AGENT TROIS toujours non coché',
                        `select public.valider_paiements($1) r`, [dec])
  ok('… « validee »', v?.r === 'validee')
  const e2 = await etat(dec)
  ok('… les paiements sont validés', e2.statut === 'validee' && e2.validee_par_nom === 'admin')
  ok('… AGENT TROIS reste compté non payé', e2.non_payes === 1 && e2.payes === 2,
     `${e2.payes} / ${e2.non_payes}`)
  ok('… la paie de décembre est validée',
     (await q1(`select statut::text s from public.periodes_paie where id=$1`, [dec])).s === 'paie_validee')
  ok('… et décembre est CLÔTURÉ', e2.mois_cloture === true)
  const j2 = await q1(`select resume from public.journal where objet='validations_paiement' order by id desc limit 1`)
  ok('… au journal : « mois clôturé »', /a validé les paiements de 12\/2026 : mois clôturé/.test(j2.resume), j2.resume)
  await connecte(bureau)
  await refuse('après clôture, plus de coche sans réouverture',
    `select public.cocher_paiement($1,$2,true)`, [dec, a3], /validée/)
}

section('L’administrateur valide sans demande, et sans coche')
{
  await connecte(admin)
  const autre = await poserPeriode(co2, 2026, 12, UNE_SEULE ? 'validation_demandee' : 'paie_validee')
  const v = await passe('aucune coche, aucune demande : l’administrateur valide quand même',
                        `select public.valider_paiements($1) r`, [autre])
  ok('… et le mois est clôturé', v?.r === 'validee' && (await etat(autre)).mois_cloture === true)
}

section('Janvier 2027 attend que décembre soit clôturé')
{
  await connecte(admin)
  const jan = await poserPeriode(co, 2027, 1, 'ouvert')
  await passe('décembre clôturé : janvier peut se clôturer',
    `select public.exiger_mois_precedent_cloture($1, 2027, 1)`, [co])
  // Décembre rouvert : il n'est plus clôturé, janvier attend.
  await db.query(`update public.periodes_paie set statut='ouvert' where id=$1`, [dec])
  const e = await etat(dec)
  ok('décembre rouvert : les paiements reviennent en cours', e.statut === 'en_cours')
  ok('… et le mois n’est plus clôturé', e.mois_cloture === false)
  await refuse('… janvier ne peut plus se clôturer',
    `select public.exiger_mois_precedent_cloture($1, 2027, 1)`, [co], /12\/2026 n'est pas encore clôturé/)
  await passe('novembre ne bloque jamais décembre',
    `select public.exiger_mois_precedent_cloture($1, 2026, 12)`, [co])
  await passe('une société sans paie le mois d’avant n’est pas bloquée',
    `select public.exiger_mois_precedent_cloture($1, 2027, 2)`, [co2])
  for (const f of ['demander_validation_paie', 'valider_pointage_mois']) {
    const def = (await q1(`select pg_get_functiondef($1::regproc) d`, [`public.${f}`])).d
    ok(`${f} vérifie le mois d’avant`, def.includes('exiger_mois_precedent_cloture'))
  }
  void jan
}

section('Rien d’autre ne bouge')
{
  ok('lignes de paie identiques au centime', (await photo()) === avantPaie)
  ok('pointages identiques', (await photoPointages()) === avantPointages)
}

console.log(`\n  ${P} vérification(s) réussie(s), ${F} échec(s)`)
if (F) { console.log('  Échecs : ' + echecs.join(' | ')); process.exit(1) }
