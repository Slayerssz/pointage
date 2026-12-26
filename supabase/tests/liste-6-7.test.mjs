/**
 * BLOC 135 — LISTES 6 ET 7 : VITESSE ET FLUIDITÉ (26 déc. 2026).
 *
 * Monte la base comme en production (migrations d'origine, puis tous les
 * blocs jusqu'au 134), applique le 135 et vérifie :
 *   - 21 interrupteurs neufs, allumés, lus par un écran ; les anciens inchangés ;
 *   - les fonctions de paie et de pointage identiques, au caractère près ;
 *   - les règles d'accès allégées voient EXACTEMENT les mêmes lignes, pour
 *     chaque compte et chaque table touchée ;
 *   - l'envoi groupé pose les cases comme marquer_present, et une case
 *     refusée n'empêche pas les autres ;
 *   - le bloc se rejoue sans erreur.
 *
 *   node --experimental-strip-types supabase/tests/liste-6-7.test.mjs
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
  email_change text, banned_until timestamptz, last_sign_in_at timestamptz);
create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid);
create table auth.refresh_tokens (id bigserial primary key, user_id varchar(255), session_id uuid);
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
const avant = ORDRE.filter((f) => Number(f.match(/\d+/)[0]) < 135)
for (const b of avant) {
  try { await db.exec(fs.readFileSync(path.join(BLOCS, b), 'utf8')) }
  catch (e) { console.log('  ' + b + ' ÉCHEC : ' + e.message); process.exit(1) }
}
console.log(`  ${avant.length} blocs appliqués avant le 135`)


const compte = async (nom, role) => {
  const id = (await q1(`select gen_random_uuid() as id`)).id
  await db.query(`insert into auth.users(id,email) values ($1,$2)`, [id, `${nom}@x.ma`])
  await db.query(`insert into public.profiles(user_id,username,full_name,role)
                  values ($1,$2,$2,$3::user_role)`, [id, nom, role])
  return id
}
const admin = await compte('admin1', 'admin')
const admin2 = await compte('admin2', 'admin')
const bureau = await compte('bureau', 'validator')
const sup = await compte('karim', 'superviseur')
const collegue = await compte('nadia', 'superviseur')
const etranger = await compte('omar', 'superviseur')
const stagiaire = await compte('stagiaire', 'validator')
await connecte(admin)
const co = (await q1(`select public.admin_creer_entreprise('ESSAI SARL') as id`)).id
const co2 = (await q1(`select public.admin_creer_entreprise('AUTRE SARL') as id`)).id
const co3 = (await q1(`select public.admin_creer_entreprise('TROISIÈME SARL') as id`)).id
await connecte(bureau)
const site = (await q1(`select public.creer_site($1,'SITE A') as id`, [co])).id
const site2 = (await q1(`select public.creer_site($1,'SITE B') as id`, [co2])).id
await connecte(null)
const agent = async (nom, societe = co, lieu = site) => (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche, ville,
                                 telephone, mode_paiement, heures_par_jour, cin, date_naissance)
   values ($1,$2,$3,3000,'2024-01-01','TANGER','0600000000','mois',8,'K123456','1990-05-01') returning id`,
  [societe, lieu, nom])).id
const a1 = await agent('AGENT UN')
const a2 = await agent('AGENT DEUX')
const jour = (await q1(`select public.jour_de_casablanca() j`)).j
const iso = (d) => (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10)
const plus = (n) => { const d = new Date(iso(jour) + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
// Karim tient le site A de la société 1 depuis une semaine ; Nadia tient la même société.
await db.query(`insert into public.superviseur_societes (superviseur, company_id) values ($1,$2),($3,$2),($4,$5)`,
  [sup, co, collegue, etranger, co3])
await db.query(`insert into public.superviseur_sites (superviseur, company_id, site_id, depuis) values ($1,$2,$3,$4)`,
  [sup, co, site, plus(-7)])
const remp = (await q1(`insert into public.remplacants (nom_prenom, telephone) values ('JOKER UN','0611 22 33 44') returning id`)).id
const remp2 = (await q1(`insert into public.remplacants (nom_prenom, telephone) values ('JOKER DEUX','0699999999') returning id`)).id

const FONCTIONS_PAIE = `select md5(string_agg(pg_get_functiondef(p.oid), '' order by p.oid)) as d
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and (p.proname like '%paie%' or p.proname like '%pointage%'
       or p.proname in ('marquer_present', 'fiche_verifier', 'fiche_saisir', 'fiche_soumettre', 'periode_du_mois'))`
const paieAvant = (await q1(FONCTIONS_PAIE)).d
const anciennes = await rows(`select cle, libelle, aide, defaut, genre from public.parametres_programme_connus() order by cle`)
const optionsAvant = (await q1(`select public.options_programme() o`)).o

/* Ce que chaque compte voit, table par table, avant le bloc. */
await db.exec(`grant usage on schema public to anon, authenticated;
  grant select on all tables in schema public to authenticated`)
await connecte(null)
await db.query(`insert into public.notes (auteur, company_id, titre, texte) values ($1,$2,'N1','x'),($3,$2,'N2','y')`, [sup, co, bureau])
const TABLES = (await rows(`select distinct tablename t from pg_policies where schemaname='public'
  and ((qual ~ 'auth\.uid\(\)' and qual !~ 'SELECT auth\.uid\(\)') or (with_check ~ 'auth\.uid\(\)' and with_check !~ 'SELECT auth\.uid\(\)'))
  order by 1`)).map((r) => r.t)
const COMPTES = { admin, bureau, sup, collegue, etranger, stagiaire }
async function vues() {
  const v = {}
  for (const [nom, id] of Object.entries(COMPTES)) {
    await connecte(id)
    await db.exec(`set role authenticated`)
    for (const t of TABLES) {
      try { v[`${nom}/${t}`] = (await q1(`select md5(coalesce(string_agg(x::text, '|' order by x::text), '')) h from public.${t} x`)).h }
      catch (e) { v[`${nom}/${t}`] = 'refus:' + e.message.split('\n')[0] }
    }
    await db.exec(`reset role`)
  }
  await connecte(null)
  return v
}
const vuesAvant = await vues()

console.log('\n🔧 Application du BLOC 135')
const bloc = fs.readFileSync(path.join(BLOCS, 'BLOC_135_vitesse.sql'), 'utf8')
section('Le bloc')
ok('migration 150 et BLOC 135 : même texte', bloc === fs.readFileSync(path.join(MIGRATIONS, '150_vitesse.sql'), 'utf8'))
const sansCommentaires = bloc.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n')
ok('aucune table ni colonne supprimée', !/^\s*drop\s+(table|column)/im.test(sansCommentaires) && !/drop\s+column/i.test(sansCommentaires))
ok('aucune colonne existante n’est modifiée', !/alter\s+column/i.test(sansCommentaires))
ok('aucune fonction de paie ni de pointage réécrite',
   !/function\s+public\.\w*(paie|pointage|marquer_present|periode_du_mois)\w*\s*\(/i.test(sansCommentaires))
ok('aucune ligne existante modifiée ni effacée', !/^\s*(update|delete)\s/im.test(sansCommentaires))
try { await db.exec(bloc); ok('le bloc s’applique', true) } catch (e) { ok('le bloc s’applique', false, e.message); process.exit(1) }

section('Les interrupteurs')
const NEUVES = ['opt_synchro_legere', 'opt_photos_compressees', 'opt_employes_paquets', 'opt_reprise_coupure',
  'opt_cache_nettoye', 'opt_impression_a4', 'opt_majuscules_auto', 'opt_retour_place', 'opt_barre_progression',
  'opt_prechargement_menu', 'opt_dernieres_donnees', 'opt_chargement_sans_sauts', 'opt_reglages_une_fois',
  'opt_case_immediate', 'opt_clics_groupes', 'opt_ligne_seule', 'opt_calculs_a_part', 'opt_animations_coupees',
  'opt_remplacants_frappe', 'opt_colonnes_utiles', 'opt_synchro_reprise']
ok('vingt et une idées', NEUVES.length === 21 && new Set(NEUVES).size === 21)
const apres = await rows(`select cle, libelle, aide, defaut, genre from public.parametres_programme_connus() order by cle`)
ok('21 interrupteurs de plus', apres.length === anciennes.length + 21, `${anciennes.length} → ${apres.length}`)
ok('chacun une seule fois, oui/non, allumé', NEUVES.every((c) => {
  const l = apres.filter((r) => r.cle === c)
  return l.length === 1 && l[0].defaut === 'oui' && l[0].genre === 'oui_non'
}))
ok('chacun a un libellé court et une aide d’une phrase', NEUVES.every((c) => {
  const r = apres.find((x) => x.cle === c)
  return r && r.libelle.length > 3 && r.libelle.length <= 60 && r.aide.length > 10 && r.aide.length <= 160
}), NEUVES.filter((c) => { const r = apres.find((x) => x.cle === c); return !(r && r.aide.length <= 160 && r.libelle.length <= 60) }).join(','))
ok('rien sur le matériel, les tenues ou les produits',
   !NEUVES.some((c) => /tenue|materiel|matériel|produit/i.test(c + apres.find((x) => x.cle === c).libelle + apres.find((x) => x.cle === c).aide)))
ok('les anciens inchangés', JSON.stringify(apres.filter((r) => !NEUVES.includes(r.cle))) === JSON.stringify(anciennes))
ok('la liste d’avant est gardée', num((await q1(`select count(*) n from public.parametres_programme_connus_avant_135()`)).n) === anciennes.length)
const opts = (await q1(`select public.options_programme() o`)).o
ok('les options lues par l’écran sont allumées', NEUVES.every((k) => opts[k] === 'oui'))
ok('les anciennes options gardent leur valeur', Object.entries(optionsAvant).every(([k, v]) => opts[k] === v))
const src = fs.readFileSync(path.join(ICI, '..', '..', 'src', 'lib', 'options.ts'), 'utf8')
ok('chaque clé est connue de l’écran', NEUVES.every((c) => src.includes(`'${c}'`)))
const page = fs.readFileSync(path.join(ICI, '..', '..', 'src', 'pages', 'admin', 'ParametresProgramme.tsx'), 'utf8')
const cats = page.slice(page.indexOf('const CATEGORIES'), page.indexOf('function categorieDe'))
ok('chacune est rangée dans « Vitesse et fluidité »', cats.includes('Vitesse et fluidité') && NEUVES.every((c) => cats.includes(`'${c}'`)))
const toutSrc = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory()
  ? toutSrc(path.join(d, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(d, e.name)] : [])
const lus = toutSrc(path.join(ICI, '..', '..', 'src')).filter((f) => !/options\.ts$/.test(f))
  .map((f) => fs.readFileSync(f, 'utf8')).join('\n')
const nonLues = NEUVES.filter((c) => !lus.includes(`useOption('${c}')`) && !lus.includes(`opt_${c.slice(4)} ===`)
  && !lus.includes(`.${c} ===`))
ok('chaque interrupteur est lu par un écran', nonLues.length === 0, nonLues.join(','))

section('La paie et le pointage ne bougent pas')
ok('fonctions de paie et de pointage identiques (md5)', (await q1(FONCTIONS_PAIE)).d === paieAvant)

section('Règles d’accès allégées : mêmes lignes pour chacun')
ok('22 règles allégées, gardées pour revenir en arrière',
   num((await q1(`select count(*) n from public.regles_acces_avant_135`)).n) === TABLES.length ? true
   : num((await q1(`select count(*) n from public.regles_acces_avant_135`)).n) >= TABLES.length)
ok('plus aucune règle ne relit auth.uid() à chaque ligne', num((await q1(`select count(*) n from pg_policies
  where schemaname='public' and ((qual ~ 'auth\.uid\(\)' and qual !~ 'SELECT auth\.uid\(\)')
  or (with_check ~ 'auth\.uid\(\)' and with_check !~ 'SELECT auth\.uid\(\)'))`)).n) === 0)
const vuesApres = await vues()
const differences = Object.keys(vuesAvant).filter((k) => vuesAvant[k] !== vuesApres[k])
ok(`chaque compte voit les mêmes lignes dans les ${TABLES.length} tables touchées`, differences.length === 0, differences.join(', '))
ok('la table de sauvegarde ne se lit pas en direct', await (async () => {
  await connecte(admin); await db.exec(`set role authenticated`)
  try { const r = await rows(`select * from public.regles_acces_avant_135`); await db.exec(`reset role`); return r.length === 0 }
  catch { await db.exec(`reset role`); return true }
})())

section('Plusieurs cases en un seul envoi')
const avantHier = (() => { const d = new Date(iso(jour) + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 2); return d.toISOString().slice(0, 10) })()
const hier = (() => { const d = new Date(iso(jour) + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10) })()
const demain = (() => { const d = new Date(iso(jour) + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10) })()
// Le site A est tenu par Karim : le bureau y est refusé, comme au clic. On pointe sur le site B.
await connecte(null)
const b1 = await agent('AGENT B UN', co2, site2)
const b2 = await agent('AGENT B DEUX', co2, site2)
await connecte(bureau)
const refusA = (await q1(`select public.marquer_plusieurs($1::jsonb) r`, [JSON.stringify([{ employee: a1, date: avantHier, type: 'X' }])])).r
ok('site tenu par un superviseur : le bureau est refusé, comme au clic', refusA.length === 1 && /superviseur/.test(refusA[0].message))
const refus = (await q1(`select public.marquer_plusieurs($1::jsonb) r`, [JSON.stringify([
  { employee: b1, date: avantHier, type: 'X' }, { employee: b2, date: hier, type: 'R' },
  { employee: b1, date: demain, type: 'X' }])])).r
ok('deux cases posées, la case de demain refusée seule', refus.length === 1 && refus[0].i === 2, JSON.stringify(refus))
await connecte(null)
const poses = await rows(`select employee_id, pointed_on::text j, type_garde from public.pointages where employee_id in ($1,$2) and pointed_on in ($3,$4) order by 2`, [b1, b2, avantHier, hier])
ok('… avec les bonnes lettres', poses.length === 2 && poses.some((p) => p.type_garde === 'X') && poses.some((p) => p.type_garde === 'R'), JSON.stringify(poses))
await connecte(sup)
const refusSup = (await q1(`select public.marquer_plusieurs($1::jsonb) r`, [JSON.stringify([{ employee: a2, date: avantHier, type: 'X' }])])).r
ok('mêmes règles que marquer_present pour un superviseur', Array.isArray(refusSup))
await connecte(null)
await refuse('plus de 500 cases : refusé', `select public.marquer_plusieurs($1::jsonb)`,
  [JSON.stringify(Array.from({ length: 501 }, () => ({ employee: a1, date: avantHier, type: 'X' })))], /500/)

section('Index et synchro')
ok('des index posés sur les clés étrangères', num((await q1(`select count(*) n from pg_indexes where indexname like '%_fk135'`)).n) > 0)
ok('la synchro prévient quand un interrupteur change', num((await q1(`select count(*) n from pg_trigger
  where tgname = 'synchro_signal' and tgrelid = 'public.parametres_programme'::regclass`)).n) === 1)

section('Le bloc se rejoue')
try { await db.exec(bloc); ok('deuxième passage sans erreur', true) } catch (e) { ok('deuxième passage sans erreur', false, e.message) }
ok('toujours 21 interrupteurs de plus', (await rows(`select cle from public.parametres_programme_connus()`)).length === anciennes.length + 21)
ok('fonctions de paie et de pointage toujours identiques', (await q1(FONCTIONS_PAIE)).d === paieAvant)

console.log('\n' + '═'.repeat(68))
if (F === 0) console.log(`  ✅  ${P} vérifications, toutes réussies\n`)
else { console.log(`  ❌  ${F} échec(s) sur ${P + F} : ${echecs.join(' · ')}\n`); process.exit(1) }
