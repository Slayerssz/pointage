/**
 * BLOC 132 — LA QUATRIÈME LISTE D'IDÉES (24 déc. 2026).
 *
 * Monte la base comme en production (migrations d'origine, puis tous les
 * blocs jusqu'au 131), applique le 132 et vérifie :
 *   - 30 interrupteurs neufs, allumés, avec libellé et aide ; les anciens
 *     inchangés ; la liste d'avant gardée ;
 *   - les fonctions de paie et de pointage identiques, au caractère près ;
 *   - mot de passe oublié, rappel sur une note, annuler une demande,
 *     tout allumer par catégorie : chacun ne fait que ce qu'il doit ;
 *   - le bloc se rejoue sans erreur.
 *
 *   node --experimental-strip-types supabase/tests/liste-4.test.mjs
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
const avant = ORDRE.filter((f) => Number(f.match(/\d+/)[0]) < 132)
for (const b of avant) {
  try { await db.exec(fs.readFileSync(path.join(BLOCS, b), 'utf8')) }
  catch (e) { console.log('  ' + b + ' ÉCHEC : ' + e.message); process.exit(1) }
}
console.log(`  ${avant.length} blocs appliqués avant le 132`)

const compte = async (nom, role) => {
  const id = (await q1(`select gen_random_uuid() as id`)).id
  await db.query(`insert into auth.users(id,email) values ($1,$2)`, [id, `${nom}@x.ma`])
  await db.query(`insert into public.profiles(user_id,username,full_name,role)
                  values ($1,$2,$2,$3::user_role)`, [id, nom, role])
  return id
}
const admin = await compte('admin1', 'admin')
const bureau = await compte('bureau', 'validator')
const sup = await compte('karim', 'superviseur')
const autreSup = await compte('nadia', 'superviseur')
await connecte(admin)
const co = (await q1(`select public.admin_creer_entreprise('ESSAI SARL') as id`)).id
await connecte(bureau)
const site = (await q1(`select public.creer_site($1,'SITE A') as id`, [co])).id
await connecte(null)
const agent = async (nom) => (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche, ville,
                                 telephone, mode_paiement, heures_par_jour)
   values ($1,$2,$3,3000,'2024-01-01','TANGER','0600000000','mois',8) returning id`,
  [co, site, nom])).id
const a1 = await agent('AGENT UN')
const a2 = await agent('AGENT DEUX')

const FONCTIONS_PAIE = `select md5(string_agg(pg_get_functiondef(p.oid), '' order by p.oid)) as d
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and (p.proname like '%paie%' or p.proname like '%pointage%'
       or p.proname in ('marquer_present', 'fiche_verifier', 'fiche_saisir', 'fiche_soumettre'))`
const paieAvant = (await q1(FONCTIONS_PAIE)).d
const anciennes = await rows(`select cle, libelle, aide, defaut, genre from public.parametres_programme_connus() order by cle`)
const optionsAvant = (await q1(`select public.options_programme() o`)).o

console.log('\n🔧 Application du BLOC 132')
const bloc = fs.readFileSync(path.join(BLOCS, 'BLOC_132_liste_4.sql'), 'utf8')
section('Le bloc')
ok('migration 147 et BLOC 132 : même texte', bloc === fs.readFileSync(path.join(MIGRATIONS, '147_liste_4.sql'), 'utf8'))
const sansCommentaires = bloc.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n')
ok('aucune table ni colonne supprimée', !/^\s*drop\s+(table|column)/im.test(sansCommentaires)
   && !/drop\s+column/i.test(sansCommentaires))
ok('aucune colonne existante n’est modifiée', !/alter\s+column/i.test(sansCommentaires))
ok('aucune fonction de paie ni de pointage réécrite',
   !/function\s+public\.\w*(paie|pointage|marquer_present|fiche_verifier|fiche_saisir|fiche_soumettre)\w*\s*\(/i.test(sansCommentaires))
try { await db.exec(bloc); ok('il passe', true) } catch (e) { ok('il passe', false, e.message); process.exit(1) }
try { await db.exec(bloc); ok('il se rejoue sans erreur', true) } catch (e) { ok('il se rejoue sans erreur', false, e.message) }
ok('la table des demandes de mot de passe a la sécurité au niveau ligne',
   (await q1(`select relrowsecurity r from pg_class where relname='demandes_mot_de_passe'`))?.r === true)

section('Les interrupteurs')
const NEUVES = ['opt_non_pointes_haut', 'opt_contraste_soleil', 'opt_agent_suivant', 'opt_confirmations_style',
  'opt_categorie_tout', 'opt_clic_droit_agent', 'opt_notification_fiche', 'opt_recap_envoi',
  'opt_vibration_envoi', 'opt_recherche_fiche_jour', 'opt_etiquette_nouveau', 'opt_modeles_rh_favoris',
  'opt_dernier_document_rh', 'opt_mot_de_passe_oublie', 'opt_mois_en_cours', 'opt_brouillon_telephone',
  'opt_dernier_site', 'opt_reponse_visible', 'opt_ligne_paie_surlignee', 'opt_f5_donnees',
  'opt_heure_envoi', 'opt_fiche_renvoyee_haut', 'opt_sites_faits_vert', 'opt_tirer_actualiser',
  'opt_annuler_demande', 'opt_langue_geste', 'opt_valider_conformes', 'opt_changer_mot_de_passe',
  'opt_rappel_note', 'opt_tout_lu']
ok('trente idées', NEUVES.length === 30 && new Set(NEUVES).size === 30)
const apres = await rows(`select cle, libelle, aide, defaut, genre from public.parametres_programme_connus() order by cle`)
ok('30 interrupteurs de plus', apres.length === anciennes.length + 30, `${anciennes.length} → ${apres.length}`)
ok('chacun une seule fois, oui/non, allumé', NEUVES.every((c) => {
  const l = apres.filter((r) => r.cle === c)
  return l.length === 1 && l[0].defaut === 'oui' && l[0].genre === 'oui_non'
}), NEUVES.filter((c) => apres.filter((r) => r.cle === c).length !== 1).join(','))
ok('chacun a un libellé court et une aide d’une phrase', NEUVES.every((c) => {
  const r = apres.find((x) => x.cle === c)
  return r && r.libelle.length > 3 && r.libelle.length <= 60 && r.aide.length > 10 && r.aide.length <= 160
}))
ok('les anciens inchangés',
   JSON.stringify(apres.filter((r) => !NEUVES.includes(r.cle))) === JSON.stringify(anciennes))
ok('la liste d’avant est gardée pour revenir en arrière',
   num((await q1(`select count(*) n from public.parametres_programme_connus_avant_132()`)).n) === anciennes.length)
const opts = (await q1(`select public.options_programme() o`)).o
ok('les options lues par l’écran sont allumées', NEUVES.every((k) => opts[k] === 'oui'))
ok('les anciennes options gardent leur valeur',
   Object.entries(optionsAvant).every(([k, v]) => opts[k] === v))
const src = fs.readFileSync(path.join(ICI, '..', '..', 'src', 'lib', 'options.ts'), 'utf8')
ok('chaque clé est connue de l’écran', NEUVES.every((c) => src.includes(`'${c}'`)),
   NEUVES.filter((c) => !src.includes(`'${c}'`)).join(','))
const page = fs.readFileSync(path.join(ICI, '..', '..', 'src', 'pages', 'admin', 'ParametresProgramme.tsx'), 'utf8')
const ordre = page.slice(page.indexOf('const ORDRE_LISTE_4'), page.indexOf(']', page.indexOf('const ORDRE_LISTE_4')))
ok('chacune a sa ligne dans « Nouvelles options (24 décembre 2026) »', NEUVES.every((c) => ordre.includes(`'${c}'`)))
const cats = page.slice(page.indexOf('const CATEGORIES'), page.indexOf('function categorieDe'))
ok('chacune est rangée dans une catégorie', NEUVES.every((c) => cats.includes(`'${c}'`)),
   NEUVES.filter((c) => !cats.includes(`'${c}'`)).join(','))
// Chaque clé est lue quelque part dans l'écran, hors des deux listes.
const toutSrc = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory()
  ? toutSrc(path.join(d, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(d, e.name)] : [])
const fichiers = toutSrc(path.join(ICI, '..', '..', 'src'))
  .filter((f) => !/options\.ts$/.test(f))
const lus = fichiers.map((f) => fs.readFileSync(f, 'utf8')).join('\n')
const nonLues = NEUVES.filter((c) => !lus.includes(`useOption('${c}')`))
ok('chaque interrupteur est lu par un écran', nonLues.length === 0, nonLues.join(','))

section('La paie et le pointage ne bougent pas')
ok('fonctions de paie et de pointage identiques (md5)', (await q1(FONCTIONS_PAIE)).d === paieAvant)

section('Tout allumer par catégorie')
await connecte(bureau)
await refuse('le bureau ne règle pas un groupe',
  `select public.regler_programme_plusieurs(array['opt_tout_lu','opt_f5_donnees'], 'non')`, [], /réservée|rôle/i)
await connecte(admin)
await passe('l’administrateur éteint un groupe',
  `select public.regler_programme_plusieurs(array['opt_tout_lu','opt_f5_donnees'], 'non')`)
const o2 = (await q1(`select public.options_programme() o`)).o
ok('… les deux sont éteintes, le reste ne bouge pas',
   o2.opt_tout_lu === 'non' && o2.opt_f5_donnees === 'non' && o2.opt_rappel_note === 'oui')
await refuse('une clé inconnue arrête tout', `select public.regler_programme_plusieurs(array['opt_inconnue'], 'oui')`,
  [], /inconnu/i)
await passe('… et on rallume', `select public.regler_programme_plusieurs(array['opt_tout_lu','opt_f5_donnees'], 'oui')`)

section('Mot de passe oublié')
await db.exec(`grant usage on schema public to anon, authenticated`)
await connecte(null)
await db.exec(`set role anon`)
ok('l’écran de connexion sait que c’est ouvert', (await q1(`select public.mot_de_passe_oublie_ouvert() o`)).o === true)
await passe('une demande sans session', `select public.demander_mot_de_passe('  Karim ')`)
await passe('… la même tout de suite est freinée sans erreur', `select public.demander_mot_de_passe('karim')`)
await passe('un compte inconnu : même réponse', `select public.demander_mot_de_passe('personne')`)
await refuse('un nom vide est refusé', `select public.demander_mot_de_passe('   ')`, [], /nom d.utilisateur/i)
await refuse('la table ne se lit pas sans les fonctions', `select * from public.demandes_mot_de_passe`, [], /permission|denied/i)
await db.exec(`reset role`)
ok('deux demandes gardées, la première reliée au compte',
   num((await q1(`select count(*) n from public.demandes_mot_de_passe`)).n) === 2
   && (await q1(`select user_id from public.demandes_mot_de_passe where identifiant='karim'`)).user_id === sup)
await connecte(bureau)
ok('le bureau ne voit pas les demandes', (await rows(`select * from public.demandes_mot_de_passe_en_attente()`)).length === 0)
await refuse('… et ne les traite pas', `select public.traiter_demande_mot_de_passe(gen_random_uuid())`, [], /réservée|rôle/i)
await connecte(admin)
const attente = await rows(`select * from public.demandes_mot_de_passe_en_attente()`)
ok('l’administrateur voit les deux, avec le nom du compte',
   attente.length === 2 && attente.some((d) => d.nom === 'karim'))
await passe('il la prend en main', `select public.traiter_demande_mot_de_passe($1)`, [attente[0].id])
ok('… elle quitte la liste', (await rows(`select * from public.demandes_mot_de_passe_en_attente()`)).length === 1)
await passe('option éteinte', `select public.regler_programme('opt_mot_de_passe_oublie','non')`)
await connecte(null)
await db.exec(`set role anon`)
ok('… l’écran de connexion le sait', (await q1(`select public.mot_de_passe_oublie_ouvert() o`)).o === false)
await refuse('… et la demande est refusée', `select public.demander_mot_de_passe('nadia')`, [], /pas ouverte/i)
await db.exec(`reset role`)
await connecte(admin)
await db.query(`select public.regler_programme('opt_mot_de_passe_oublie','oui')`)

section('Rappel sur une note')
await connecte(null)
const note = (await q1(`insert into public.notes (auteur, company_id, titre, texte)
                         values ($1,$2,'Relancer le client','Appeler lundi') returning id`, [bureau, co])).id
await connecte(bureau)
await passe('l’auteur pose un rappel', `select public.poser_rappel_note($1, public.jour_de_casablanca())`, [note])
const mes = await rows(`select * from public.mes_rappels_notes()`)
ok('… il le retrouve, avec le titre', mes.length === 1 && mes[0].titre === 'Relancer le client')
await connecte(admin)
await refuse('un autre ne le touche pas', `select public.poser_rappel_note($1, null)`, [note], /pas la vôtre/i)
ok('… et ne le voit pas dans ses rappels', (await rows(`select * from public.mes_rappels_notes()`)).length === 0)
await connecte(bureau)
await passe('l’auteur l’enlève', `select public.poser_rappel_note($1, null)`, [note])
ok('… plus de rappel', (await rows(`select * from public.mes_rappels_notes()`)).length === 0)

section('Annuler une demande (sortie, salaire)')
await connecte(null)
const sortie = (await q1(`insert into public.demandes_sortie (company_id, employee_id, date_sortie, motif,
                            remplacant_employee, demande_par) values ($1,$2,'2026-12-31','départ',$3,$4) returning id`,
  [co, a1, a2, sup])).id
const tranchee = (await q1(`insert into public.demandes_sortie (company_id, employee_id, date_sortie,
                            remplacant_employee, demande_par, statut) values ($1,$2,'2026-12-30',$3,$4,'refusee') returning id`,
  [co, a2, a1, sup])).id
const salaire = (await q1(`insert into public.propositions_salaire (company_id, employee_id, montant, propose_par)
                            values ($1,$2,3200,$3) returning id`, [co, a1, sup])).id
await connecte(autreSup)
await refuse('un autre superviseur ne retire pas la demande', `select public.retirer_ma_demande('sortie',$1)`,
  [sortie], /plus en attente/i)
await connecte(sup)
await refuse('une demande tranchée ne se retire pas', `select public.retirer_ma_demande('sortie',$1)`,
  [tranchee], /plus en attente/i)
await refuse('un genre inconnu est refusé', `select public.retirer_ma_demande('conge_x',$1)`, [sortie], /inconnu/i)
await passe('il retire sa demande de sortie en attente', `select public.retirer_ma_demande('sortie',$1)`, [sortie])
await passe('… et sa proposition de salaire', `select public.retirer_ma_demande('salaire',$1)`, [salaire])
await connecte(null)
ok('les deux sont parties, la tranchée reste',
   num((await q1(`select count(*) n from public.demandes_sortie where id=$1`, [sortie])).n) === 0
   && num((await q1(`select count(*) n from public.propositions_salaire where id=$1`, [salaire])).n) === 0
   && num((await q1(`select count(*) n from public.demandes_sortie where id=$1`, [tranchee])).n) === 1)
// Les refus atteignables par le téléphone sont déjà traduits en arabe.
const mots = fs.readFileSync(path.join(ICI, '..', '..', 'src', 'lib', 'mots.ts'), 'utf8')
ok('les refus du téléphone ont leur arabe', ['Genre de demande inconnu.', 'Cette demande n’est plus en attente.',
  'Cette note n’est pas la vôtre.', 'Cette demande n’est pas ouverte.'].every((r) => mots.includes(`['${r}'`)))

section('La paie et le pointage, encore')
ok('fonctions identiques après tous les essais', (await q1(FONCTIONS_PAIE)).d === paieAvant)

console.log('\n' + '═'.repeat(68))
if (F === 0) console.log(`  ✅  ${P} vérifications, toutes réussies\n`)
else { console.log(`  ❌  ${F} échec(s) sur ${P + F} : ${echecs.join(' · ')}\n`); process.exit(1) }
