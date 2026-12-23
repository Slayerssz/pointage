/**
 * BLOC 125 — SITES ET ANNEXES : SUPPRESSION ET ANNEXE « TOUS » (23 déc. 2026).
 *
 * Monte la base comme en production (migrations d'origine, puis tous les
 * blocs jusqu'au 124), applique le 125 et vérifie :
 *   - option éteinte : les fonctions neuves refusent, les anciennes
 *     marchent comme avant (une annexe pleine demande une destination,
 *     un site principal supprimé détache ses annexes) ;
 *   - une annexe supprimée seule : ses fiches passent dans « Tous » (créée
 *     s'il le faut), « Tous » ne se supprime pas seule ;
 *   - un site principal supprimé emporte ses annexes, dans un seul lot de
 *     la corbeille, et revient avec elles ;
 *   - aucune case de pointage n'est perdue ni changée (nombre + md5 de
 *     tout sauf le site), et la paie recalculée est identique au centime.
 *
 *   node --experimental-strip-types supabase/tests/annexes-tous.test.mjs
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
const avant = ORDRE.filter((f) => Number(f.match(/\d+/)[0]) < 125)
for (const b of avant) {
  try { await db.exec(fs.readFileSync(path.join(BLOCS, b), 'utf8')) }
  catch (e) { console.log('  ' + b + ' ÉCHEC : ' + e.message); process.exit(1) }
}
console.log(`  ${avant.length} blocs appliqués avant le 125`)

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
// SITE P : sa première annexe porte son nom (c'est « Tous »), plus deux annexes.
const spP = (await q1(`select public.creer_site_principal_avec_annexe($1,'SITE P') as id`, [co])).id
const tousP = (await q1(`select id from public.sites where site_principal_id=$1`, [spP])).id
const a1 = (await q1(`select public.creer_annexe($1,'QUAI NORD') as id`, [spP])).id
const a2 = (await q1(`select public.creer_annexe($1,'QUAI SUD') as id`, [spP])).id
// SITE Q : la destination quand on supprime P entier.
const spQ = (await q1(`select public.creer_site_principal_avec_annexe($1,'SITE Q') as id`, [co])).id
const annQ = (await q1(`select id from public.sites where site_principal_id=$1`, [spQ])).id
// SITE R : créé à l'ancienne, sans annexe à son nom — « Tous » naîtra.
const spR = (await q1(`select public.creer_site_principal($1,'SITE R') as id`, [co])).id
const r1 = (await q1(`select public.creer_annexe($1,'ENTREPOT') as id`, [spR])).id
// SITE OLD : pour l'ancien comportement.
const spOld = (await q1(`select public.creer_site_principal_avec_annexe($1,'SITE OLD') as id`, [co])).id
const annOld = (await q1(`select id from public.sites where site_principal_id=$1`, [spOld])).id

const agent = async (nom, s, extra = {}) => (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche, ville,
                                 telephone, mode_paiement, heures_par_jour)
   values ($1,$2,$3,$4,'2024-01-01','TANGER','0600000000',$5,8) returning id`,
  [co, s, nom, extra.salaire ?? 3000, extra.mode ?? 'mois'])).id
const n1 = await agent('NORD UN', a1)
const n2 = await agent('NORD DEUX', a1, { salaire: 0, mode: 'heure' })
const s1 = await agent('SUD UN', a2)
const t1 = await agent('TOUS UN', tousP)
const q1a = await agent('Q UN', annQ)
const e1 = await agent('ENTREPOT UN', r1)
const o1 = await agent('OLD UN', annOld)

await db.exec(`select set_config('app.pointage_manuel', 'on', false)`)
const poser = async (emp, s, jour, type) => db.query(
  `insert into public.pointages (company_id, site_id, employee_id, pointed_on, pointed_at,
                                 status, type_garde, agent_id)
   values ($1,$2,$3,$4::date,$4::date + time '10:00','validated',$5,$6)`,
  [co, s, emp, jour, type, admin])
for (let j = 1; j <= 31; j++) {
  const d = `2025-03-${String(j).padStart(2, '0')}`
  const dow = new Date(`${d}T12:00:00Z`).getUTCDay()
  await poser(n1, a1, d, dow === 0 ? 'R' : j === 10 ? 'AJ' : 'X')
  if (dow !== 0) await poser(n2, a1, d, 'X')
  if (j <= 20) await poser(s1, a2, d, j === 5 ? 'XX' : 'X')
  await poser(t1, tousP, d, 'X')
  await poser(q1a, annQ, d, 'X')
  await poser(e1, r1, d, j === 11 ? 'M' : 'X')
  await poser(o1, annOld, d, 'X')
}
// Une vieille journée de NORD UN restée sur QUAI SUD (il y a travaillé avant).
await poser(n1, a2, '2025-02-28', 'X')

await db.query(`select public.periode_du_mois($1, 2025, 3)`, [co])
const mars = (await q1(`select id from public.periodes_paie where company_id=$1 and annee=2025 and mois=3`, [co])).id
await db.query(`select public.generer_lignes_paie($1)`, [mars])
const paie = async () => {
  await db.query(`select public.generer_lignes_paie($1)`, [mars])
  return JSON.stringify(await rows(
    `select employee_id, salaire_base, jours_payes, heures_effectuees, heures_sup, salaire_brut,
            montant_heures_sup, retenue_cnss, retenue_amo, prime, net_a_payer
       from public.lignes_paie where periode_id=$1 order by employee_id`, [mars]))
}
const paieAvant = await paie()
// Tout ce que dit une case, sauf le site, qui suit l'agent.
const empreinte = async () => (await q1(
  `select count(*)::int n,
          md5(string_agg((to_jsonb(p) - 'site_id')::text, '|' order by p.id)) h
     from public.pointages p`))
const pointagesAvant = await empreinte()
const siteDe = async (emp) => (await q1(`select site_id from public.employees where id=$1`, [emp])).site_id
const existe = async (t, id) => Boolean(await q1(`select 1 from public.${t} where id=$1`, [id]))
const BLOC = fs.readFileSync(path.join(BLOCS, 'BLOC_125_annexes_tous.sql'), 'utf8')

section('Le bloc lui-même')
ok('le mois d’essai : 7 agents payés, des centaines de cases',
   JSON.parse(paieAvant).length === 7 && pointagesAvant.n > 150, `${JSON.parse(paieAvant).length} / ${pointagesAvant.n}`)
ok('la migration 140 et le BLOC 125 sont le même texte',
   fs.readFileSync(path.join(MIGRATIONS, '140_annexes_tous.sql'), 'utf8') === BLOC)
const sansCommentaires = BLOC.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n')
ok('aucune table ni colonne touchée', !/^\s*(drop|alter)\s+(table|column)/im.test(sansCommentaires))
ok('aucune fonction de paie ni de pointage réécrite',
   !/function\s+public\.(generer_lignes_paie|maj_ligne_paie|marquer_present|supprimer_pointage|supprimer_site|supprimer_site_principal|affecter_employe_annexe)\s*\(/i.test(BLOC))
for (const nom of ['le BLOC 125 s’applique', '… et se rejoue sans erreur']) {
  try { await db.exec(BLOC); ok(nom, true) } catch (e) { ok(nom, false, e.message); process.exit(1) }
}

section('Option éteinte : comme avant')
await connecte(admin)
await refuse('supprimer une annexe vers « Tous » est refusé',
  `select public.supprimer_annexe_vers_tous($1)`, [a1], /éteinte/i)
await refuse('supprimer un site avec ses annexes est refusé',
  `select public.supprimer_site_principal_et_annexes($1, $2)`, [spP, annQ], /éteinte/i)
await refuse('l’ancienne suppression d’une annexe pleine demande toujours une destination',
  `select public.supprimer_site($1)`, [a1], /Choisissez où les déplacer/i)
await passe('l’ancienne suppression d’un site principal détache ses annexes',
  `select public.supprimer_site_principal($1)`, [spOld])
ok('… l’annexe et son agent sont restés',
   (await existe('sites', annOld)) && (await siteDe(o1)) === annOld
   && (await q1(`select site_principal_id from public.sites where id=$1`, [annOld])).site_principal_id === null)

await db.query(`insert into public.parametres_programme (cle, valeur) values ('opt_annexe_tous','oui')
                on conflict (cle) do update set valeur = 'oui'`)
ok('option allumée', (await q1(`select public.option_active('opt_annexe_tous') a`)).a === true)

section('Les droits')
await connecte(bureau)
await refuse('le bureau ne supprime pas une annexe', `select public.supprimer_annexe_vers_tous($1)`, [a1], /réserv|admin|section/i)
await refuse('… ni un site entier', `select public.supprimer_site_principal_et_annexes($1, $2)`, [spP, annQ], /réserv|admin|section/i)
await connecte(admin)

section('Une annexe supprimée seule')
await refuse('« Tous » ne se supprime pas seule',
  `select public.supprimer_annexe_vers_tous($1)`, [tousP], /Tous/)
const n = await passe('QUAI NORD se supprime sans destination à choisir',
  `select public.supprimer_annexe_vers_tous($1) n`, [a1])
ok('… elle portait 2 agents', n?.n === 2)
ok('… elle est partie', !(await existe('sites', a1)))
ok('… ses agents sont dans « Tous » du même site',
   (await siteDe(n1)) === tousP && (await siteDe(n2)) === tousP)
ok('… leurs journées aussi (aucune ne reste sur l’annexe)',
   Number((await q1(`select count(*) n from public.pointages where site_id=$1`, [a1])).n) === 0)
ok('… elle est dans la corbeille',
   Boolean(await q1(`select 1 from public.corbeille where objet_id=$1 and liaison='objet'`, [a1])))
let apres = await empreinte()
ok('pointage : même nombre de cases', apres.n === pointagesAvant.n, `${apres.n} / ${pointagesAvant.n}`)
ok('pointage : même empreinte (agent, jour, lettre, statut…)', apres.h === pointagesAvant.h)
ok('paie recalculée identique au centime', (await paie()) === paieAvant)

const nR = await passe('ENTREPOT (site sans annexe à son nom) se supprime',
  `select public.supprimer_annexe_vers_tous($1) n`, [r1])
const tousR = await q1(`select id, name from public.sites where site_principal_id=$1`, [spR])
ok('… « Tous » est née, au nom du site', nR?.n === 1 && tousR?.name === 'SITE R')
ok('… son agent y est', (await siteDe(e1)) === tousR?.id)
await passe('supprimer une annexe vide ne crée rien',
  `select public.supprimer_annexe_vers_tous(public.creer_annexe($1,'VIDE'))`, [spQ])
ok('… SITE Q n’a toujours qu’une annexe',
   Number((await q1(`select count(*) n from public.sites where site_principal_id=$1`, [spQ])).n) === 1)
apres = await empreinte()
ok('pointage toujours intact', apres.n === pointagesAvant.n && apres.h === pointagesAvant.h)
ok('paie toujours identique', (await paie()) === paieAvant)

section('Un site principal supprimé avec ses annexes')
await refuse('avec des agents, il faut dire où les mettre',
  `select public.supprimer_site_principal_et_annexes($1)`, [spP], /fiche\(s\).*Choisissez/i)
await refuse('… et pas dans une de ses propres annexes',
  `select public.supprimer_site_principal_et_annexes($1, $2)`, [spP, tousP], /autre site/i)
const np = await passe('SITE P part, vers SITE Q',
  `select public.supprimer_site_principal_et_annexes($1, $2) n`, [spP, annQ])
ok('… ses 2 annexes sont parties avec lui', np?.n === 2
   && !(await existe('sites', tousP)) && !(await existe('sites', a2))
   && !(await existe('sites_principaux', spP)))
ok('… ses agents sont sur SITE Q, aucun perdu',
   (await siteDe(n1)) === annQ && (await siteDe(n2)) === annQ
   && (await siteDe(s1)) === annQ && (await siteDe(t1)) === annQ)
apres = await empreinte()
ok('pointage : même nombre de cases', apres.n === pointagesAvant.n, `${apres.n} / ${pointagesAvant.n}`)
ok('pointage : même empreinte', apres.h === pointagesAvant.h)
ok('paie recalculée identique au centime', (await paie()) === paieAvant)
const lot = (await q1(`select lot from public.corbeille where objet_id=$1 and liaison='objet'`, [spP])).lot
const dansLot = (await rows(`select objet_id from public.corbeille where lot=$1 and liaison='objet'`, [lot]))
  .map((r) => r.objet_id)
ok('un seul lot dans la corbeille : le site et ses deux annexes',
   [spP, tousP, a2].every((id) => dansLot.includes(id)))
const liste = (await rows(`select * from public.corbeille_liste($1)`, [co])).find((l) => String(l.lot) === String(lot))
ok('… la page Corbeille le montre sur une ligne', Boolean(liste) && liste.genre === 'site'
   && /SITE P/.test(liste.libelle) && /QUAI SUD/.test(liste.libelle))
await passe('… et il se restaure', `select public.restaurer_corbeille($1)`, [lot])
ok('le site et ses annexes sont revenus, rattachés',
   (await existe('sites_principaux', spP))
   && (await q1(`select site_principal_id from public.sites where id=$1`, [tousP]))?.site_principal_id === spP
   && (await q1(`select site_principal_id from public.sites where id=$1`, [a2]))?.site_principal_id === spP)
apres = await empreinte()
ok('pointage toujours intact après restauration', apres.n === pointagesAvant.n && apres.h === pointagesAvant.h)
ok('paie toujours identique après restauration', (await paie()) === paieAvant)

section('Option éteinte de nouveau')
await db.query(`update public.parametres_programme set valeur='non' where cle='opt_annexe_tous'`)
await refuse('les fonctions neuves se referment', `select public.supprimer_annexe_vers_tous($1)`, [a2], /éteinte/i)

console.log('\n' + '═'.repeat(68))
if (F === 0) console.log(`  ✅  ${P} vérifications, toutes réussies\n`)
else { console.log(`  ❌  ${F} échec(s) sur ${P + F} : ${echecs.join(' · ')}\n`); process.exit(1) }
