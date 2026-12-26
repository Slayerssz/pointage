/**
 * BLOC 136 — LISTE 8 : FICHES, NOTES ET DOCUMENTS (26 déc. 2026).
 *
 * Monte la base comme en production (migrations d'origine, puis tous les
 * blocs jusqu'au 135), applique le 136 et vérifie :
 *   - 28 interrupteurs neufs, allumés, avec libellé et aide ; les anciens
 *     inchangés ; la liste d'avant gardée ; chacun lu par un écran ;
 *   - les fonctions de paie et de pointage identiques, au caractère près ;
 *   - le nom en arabe, les notes à faire, les mentions, le duplicata et le
 *     superviseur du site : chacun ne fait que ce qu'il doit, et les tables
 *     neuves ne se lisent pas sans les fonctions ;
 *   - le bloc se rejoue sans erreur.
 *
 *   node --experimental-strip-types supabase/tests/liste-8.test.mjs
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
const avant = ORDRE.filter((f) => Number(f.match(/\d+/)[0]) < 136)
for (const b of avant) {
  try { await db.exec(fs.readFileSync(path.join(BLOCS, b), 'utf8')) }
  catch (e) { console.log('  ' + b + ' ÉCHEC : ' + e.message); process.exit(1) }
}
console.log(`  ${avant.length} blocs appliqués avant le 136`)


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
const employesAvant = (await q1(`select md5(string_agg((to_jsonb(e) - 'nom_arabe')::text, '|' order by e.id)) h from public.employees e`)).h
await db.exec(`grant usage on schema public to anon, authenticated;
  grant select on all tables in schema public to authenticated`)
await connecte(null)
await db.query(`insert into public.notes (auteur, company_id, titre, texte) values ($1,$2,'N1','x'),($3,$2,'N2','y')`, [sup, co, bureau])
const notesAvant = (await q1(`select md5(string_agg((to_jsonb(n) - 'a_faire' - 'fait_le' - 'fait_par')::text, '|' order by n.id)) h from public.notes n`)).h

console.log('\n🔧 Application du BLOC 136')
const bloc = fs.readFileSync(path.join(BLOCS, 'BLOC_136_liste_8.sql'), 'utf8')
section('Le bloc')
ok('migration 151 et BLOC 136 : même texte', bloc === fs.readFileSync(path.join(MIGRATIONS, '151_liste_8.sql'), 'utf8'))
const sansCommentaires = bloc.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n')
ok('aucune table ni colonne supprimée', !/^\s*drop\s+(table|column)/im.test(sansCommentaires) && !/drop\s+column/i.test(sansCommentaires))
ok('aucune colonne existante n’est modifiée', !/alter\s+column/i.test(sansCommentaires))
ok('aucune fonction de paie ni de pointage réécrite',
   !/function\s+public\.\w*(paie|pointage|marquer_present|periode_du_mois)\w*\s*\(/i.test(sansCommentaires))
ok('aucune ligne existante modifiée ni effacée hors des notes à faire',
   !/^\s*delete\s/im.test(sansCommentaires) && (sansCommentaires.match(/^\s*update\s/gim) ?? []).length === 1)
try { await db.exec(bloc); ok('le bloc s’applique', true) } catch (e) { ok('le bloc s’applique', false, e.message); process.exit(1) }

section('Les interrupteurs')
const NEUVES = ['opt_rib_cle', 'opt_cin_connue', 'opt_rib_tel_pris', 'opt_nom_arabe', 'opt_duplicata',
  'opt_recherche_tel_cnss', 'opt_resume_changements', 'opt_notes_sur_fiche', 'opt_derniere_societe',
  'opt_lettre_rappel_cin', 'opt_cnss_pris', 'opt_recherche_remplacants', 'opt_recherche_sites',
  'opt_mention_note', 'opt_lettre_pieces', 'opt_remplacant_deja_agent', 'opt_candidat_connu',
  'opt_note_a_faire', 'opt_note_diese', 'opt_certificat_travail', 'opt_attestation_travail',
  'opt_lettre_affectation', 'opt_notes_grille', 'opt_lettre_fin_contrat', 'opt_attestation_conge',
  'opt_attestation_travail_ar', 'opt_recherche_modeles', 'opt_recherche_notes']
ok('vingt-huit idées', NEUVES.length === 28 && new Set(NEUVES).size === 28)
const apres = await rows(`select cle, libelle, aide, defaut, genre from public.parametres_programme_connus() order by cle`)
ok('28 interrupteurs de plus', apres.length === anciennes.length + 28, `${anciennes.length} → ${apres.length}`)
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
ok('la liste d’avant est gardée', num((await q1(`select count(*) n from public.parametres_programme_connus_avant_136()`)).n) === anciennes.length)
const opts = (await q1(`select public.options_programme() o`)).o
ok('les options lues par l’écran sont allumées', NEUVES.every((k) => opts[k] === 'oui'))
ok('les anciennes options gardent leur valeur', Object.entries(optionsAvant).every(([k, v]) => opts[k] === v))
const src = fs.readFileSync(path.join(ICI, '..', '..', 'src', 'lib', 'options.ts'), 'utf8')
ok('chaque clé est connue de l’écran', NEUVES.every((c) => src.includes(`'${c}'`)))
const page = fs.readFileSync(path.join(ICI, '..', '..', 'src', 'pages', 'admin', 'ParametresProgramme.tsx'), 'utf8')
const cats = page.slice(page.indexOf('const CATEGORIES'), page.indexOf('function categorieDe'))
ok('chacune est rangée dans « Fiches, notes et documents »', cats.includes('Fiches, notes et documents') && NEUVES.every((c) => cats.includes(`'${c}'`)))
const toutSrc = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory()
  ? toutSrc(path.join(d, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(d, e.name)] : [])
const lus = toutSrc(path.join(ICI, '..', '..', 'src')).filter((f) => !/options\.ts$/.test(f))
  .map((f) => fs.readFileSync(f, 'utf8')).join('\n')
const nonLues = NEUVES.filter((c) => !lus.includes(`useOption('${c}')`) && !lus.includes(`'${c}'`))
ok('chaque interrupteur est lu par un écran', nonLues.length === 0, nonLues.join(','))

section('La paie, le pointage et les fiches ne bougent pas')
ok('fonctions de paie et de pointage identiques (md5)', (await q1(FONCTIONS_PAIE)).d === paieAvant)
const employesApres = (await q1(`select md5(string_agg((to_jsonb(e) - 'nom_arabe')::text, '|' order by e.id)) h from public.employees e`)).h
ok('les fiches gardent leurs valeurs ; le nom en arabe part vide', employesApres === employesAvant
   && num((await q1(`select count(*) n from public.employees where nom_arabe is not null`)).n) === 0)
ok('les notes gardent leurs valeurs ; aucune n’est « à faire »',
   num((await q1(`select count(*) n from public.notes where a_faire or fait_le is not null`)).n) === 0
   && (await q1(`select md5(string_agg((to_jsonb(n) - 'a_faire' - 'fait_le' - 'fait_par')::text, '|' order by n.id)) h from public.notes n`)).h === notesAvant)
await refuse('un nom en arabe de plus de 120 lettres est refusé',
  `update public.employees set nom_arabe = repeat('ب', 121) where id = $1`, [a1], /nom_arabe_court|check/)

section('Notes à faire')
const n1 = (await q1(`select id from public.notes where titre = 'N1'`)).id
const n2 = (await q1(`select id from public.notes where titre = 'N2'`)).id
await connecte(sup)
await passe('l’auteur marque sa note « à faire »', `select public.poser_note_a_faire($1, true, null)`, [n1])
await refuse('un autre ne touche pas à la note', `select public.poser_note_a_faire($1, true, true)`, [n2], /pas la vôtre/)
await passe('l’auteur coche « Fait »', `select public.poser_note_a_faire($1, null, true)`, [n1])
const etat = await rows(`select * from public.etat_des_notes($1)`, [[n1, n2]])
ok('il lit l’état de sa note, et pas celle d’un autre', etat.length === 1 && etat[0].a_faire === true && etat[0].fait_le && etat[0].fait_par_nom === 'karim', JSON.stringify(etat))
await connecte(admin)
await passe('l’administrateur décoche « Fait »', `select public.poser_note_a_faire($1, null, false)`, [n1])
ok('… sans changer « à faire »', (await rows(`select * from public.etat_des_notes($1)`, [[n1]]))[0].a_faire === true
   && (await rows(`select * from public.etat_des_notes($1)`, [[n1]]))[0].fait_le === null)

section('Mentions @collègue')
await connecte(bureau)
const coll = await rows(`select * from public.collegues_mentionnables()`)
ok('le bureau voit ses collègues du bureau, sans lui-même ni les superviseurs',
   coll.some((c) => c.nom === 'admin1') && !coll.some((c) => c.nom === 'bureau') && !coll.some((c) => c.nom === 'karim'))
await connecte(sup)
ok('un superviseur ne reçoit pas la liste', (await rows(`select * from public.collegues_mentionnables()`)).length === 0)
await connecte(bureau)
ok('mentionner un collègue dans sa note', num((await q1(`select public.mentionner_collegues($1, $2) n`, [n2, [admin, sup, bureau]])).n) === 1)
ok('la même mention ne se répète pas', num((await q1(`select public.mentionner_collegues($1, $2) n`, [n2, [admin]])).n) === 0)
await refuse('pas de mention dans la note d’un autre', `select public.mentionner_collegues($1, $2)`, [n1, [admin]], /pas la vôtre/)
await connecte(admin)
const mm = await rows(`select * from public.mes_mentions()`)
ok('la personne mentionnée la voit, avec le texte', mm.length === 1 && mm[0].texte === 'y' && mm[0].auteur_nom === 'bureau', JSON.stringify(mm))
await connecte(sup)
ok('les autres ne voient rien', (await rows(`select * from public.mes_mentions()`)).length === 0)
ok('la table des mentions ne se lit pas en direct', await (async () => {
  await connecte(admin); await db.exec(`set role authenticated`)
  try { const r = await rows(`select * from public.notes_mentions`); await db.exec(`reset role`); return r.length === 0 }
  catch { await db.exec(`reset role`); return true }
})())

section('Duplicata')
await connecte(bureau)
ok('rien encore imprimé', (await rows(`select * from public.impressions_deja_faites('recu', $1)`, [['a', 'b']])).length === 0)
ok('deux reçus notés', num((await q1(`select public.noter_impressions('recu', $1, $2) n`, [['a', 'b'], co])).n) === 2)
ok('… ils sont reconnus à la réimpression', (await rows(`select * from public.impressions_deja_faites('recu', $1)`, [['a', 'b', 'c']])).length === 2)
await passe('réimprimer compte une fois de plus', `select public.noter_impressions('recu', $1, $2)`, [['a'], co])
ok('… et le compte monte', num((await q1(`select nb from public.impressions_documents where genre='recu' and cle='a'`)).nb) === 2)
ok('un autre genre ne se mélange pas', (await rows(`select * from public.impressions_deja_faites('bulletin', $1)`, [['a']])).length === 0)
await refuse('genre inconnu refusé', `select public.noter_impressions('autre', $1, $2)`, [['a'], co], /inconnu/)
await connecte(sup)
await refuse('un superviseur n’imprime pas ces documents', `select public.noter_impressions('recu', $1, $2)`, [['z'], co], /bureau/)
ok('… ni ne les lit', (await rows(`select * from public.impressions_deja_faites('recu', $1)`, [['a']])).length === 0)

section('Le superviseur du site')
await connecte(bureau)
const sups = (await rows(`select * from public.superviseurs_du_site($1) s`, [site])).map((r) => Object.values(r)[0])
ok('le site A est tenu par Karim', sups.length === 1 && sups[0] === 'karim', JSON.stringify(sups))
ok('le site B n’a pas de superviseur', (await rows(`select * from public.superviseurs_du_site($1)`, [site2])).length === 0)
await connecte(sup)
ok('un superviseur ne lit pas la liste', (await rows(`select * from public.superviseurs_du_site($1)`, [site])).length === 0)

section('Le bloc se rejoue')
await connecte(null)
try { await db.exec(bloc); ok('deuxième passage sans erreur', true) } catch (e) { ok('deuxième passage sans erreur', false, e.message) }
ok('toujours 28 interrupteurs de plus', (await rows(`select cle from public.parametres_programme_connus()`)).length === anciennes.length + 28)
ok('fonctions de paie et de pointage toujours identiques', (await q1(FONCTIONS_PAIE)).d === paieAvant)

console.log('\n' + '═'.repeat(68))
if (F === 0) console.log(`  ✅  ${P} vérifications, toutes réussies\n`)
else { console.log(`  ❌  ${F} échec(s) sur ${P + F} : ${echecs.join(' · ')}\n`); process.exit(1) }
