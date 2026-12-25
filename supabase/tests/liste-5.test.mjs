/**
 * BLOC 134 — LA CINQUIÈME LISTE D'IDÉES (24 déc. 2026).
 *
 * Monte la base comme en production (migrations d'origine, puis tous les
 * blocs jusqu'au 133), applique le 134 et vérifie :
 *   - 27 interrupteurs neufs, allumés, avec libellé et aide ; les anciens
 *     inchangés ; la liste d'avant gardée ;
 *   - les fonctions de paie et de pointage identiques, au caractère près ;
 *   - transfert, candidats, comptes (déconnexion, blocage, temporaire),
 *     sites confiés, arrivée du remplaçant, pièces jointes, réglages et
 *     lectures : chacun ne fait que ce qu'il doit, et les tables neuves
 *     ne se lisent pas sans les fonctions ;
 *   - le bloc se rejoue sans erreur.
 *
 *   node --experimental-strip-types supabase/tests/liste-5.test.mjs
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
const avant = ORDRE.filter((f) => Number(f.match(/\d+/)[0]) < 134)
for (const b of avant) {
  try { await db.exec(fs.readFileSync(path.join(BLOCS, b), 'utf8')) }
  catch (e) { console.log('  ' + b + ' ÉCHEC : ' + e.message); process.exit(1) }
}
console.log(`  ${avant.length} blocs appliqués avant le 134`)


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
       or p.proname in ('marquer_present', 'fiche_verifier', 'fiche_saisir', 'fiche_soumettre'))`
const paieAvant = (await q1(FONCTIONS_PAIE)).d
const anciennes = await rows(`select cle, libelle, aide, defaut, genre from public.parametres_programme_connus() order by cle`)
const optionsAvant = (await q1(`select public.options_programme() o`)).o
const autonomeAvant = (await q1(`select public.site_autonome($1, null) s`, [site])).s

console.log('\n🔧 Application du BLOC 134')
const bloc = fs.readFileSync(path.join(BLOCS, 'BLOC_134_liste_5.sql'), 'utf8')
section('Le bloc')
ok('migration 149 et BLOC 134 : même texte', bloc === fs.readFileSync(path.join(MIGRATIONS, '149_liste_5.sql'), 'utf8'))
const sansCommentaires = bloc.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n')
ok('aucune table ni colonne supprimée', !/^\s*drop\s+(table|column)/im.test(sansCommentaires)
   && !/drop\s+column/i.test(sansCommentaires))
ok('aucune colonne existante n’est modifiée', !/alter\s+column/i.test(sansCommentaires))
ok('aucune fonction de paie ni de pointage réécrite',
   !/function\s+public\.\w*(paie|pointage|marquer_present|fiche_verifier|fiche_saisir|fiche_soumettre)\w*\s*\(/i.test(sansCommentaires))
try { await db.exec(bloc); ok('il passe', true) } catch (e) { ok('il passe', false, e.message); process.exit(1) }
try { await db.exec(bloc); ok('il se rejoue sans erreur', true) } catch (e) { ok('il se rejoue sans erreur', false, e.message) }
const NEUVES_TABLES = ['transferts_employes', 'candidats', 'blocages_comptes', 'comptes_temporaires',
  'delegations_superviseur', 'arrivees_remplacants', 'reglages_utilisateurs']
ok('les tables neuves ont la sécurité au niveau ligne', (await rows(
  `select relname from pg_class where relname = any($1) and relrowsecurity`, [NEUVES_TABLES])).length === NEUVES_TABLES.length)
ok('les copies d’avant sont gardées (site_autonome, superviseur_voit_site, superviseur_mes_sites)',
   (await rows(`select proname from pg_proc where proname in ('site_autonome_avant_134',
     'superviseur_voit_site_avant_134', 'superviseur_mes_sites_avant_134')`)).length === 3)

section('Les interrupteurs')
const NEUVES = ['opt_transfert_societes', 'opt_candidat_superviseur', 'opt_deconnexion_distance',
  'opt_lettre_client', 'opt_rappel_cnss', 'opt_remplacants_frequents', 'opt_document_rh_pdf',
  'opt_recherche_remplacant', 'opt_blocage_essais', 'opt_desactiver_compte', 'opt_lettre_transfert',
  'opt_sans_contrat_en_cours', 'opt_dupliquer_modele_rh', 'opt_piece_jointe_note', 'opt_compte_temporaire',
  'opt_sites_confies', 'opt_feries_a_venir', 'opt_compte_a_rebours', 'opt_superviseur_silencieux',
  'opt_reglages_utilisateur', 'opt_motif_sortie', 'opt_agents_par_superviseur', 'opt_arrivee_remplacant',
  'opt_carte_fiches_jour', 'opt_pyramide_ages', 'opt_telephones_superviseurs', 'opt_photo_note_telephone']
ok('vingt-sept idées', NEUVES.length === 27 && new Set(NEUVES).size === 27)
const apres = await rows(`select cle, libelle, aide, defaut, genre from public.parametres_programme_connus() order by cle`)
ok('27 interrupteurs de plus', apres.length === anciennes.length + 27, `${anciennes.length} → ${apres.length}`)
ok('chacun une seule fois, oui/non, allumé', NEUVES.every((c) => {
  const l = apres.filter((r) => r.cle === c)
  return l.length === 1 && l[0].defaut === 'oui' && l[0].genre === 'oui_non'
}), NEUVES.filter((c) => apres.filter((r) => r.cle === c).length !== 1).join(','))
ok('chacun a un libellé court et une aide d’une phrase', NEUVES.every((c) => {
  const r = apres.find((x) => x.cle === c)
  return r && r.libelle.length > 3 && r.libelle.length <= 60 && r.aide.length > 10 && r.aide.length <= 160
}), NEUVES.filter((c) => { const r = apres.find((x) => x.cle === c); return !(r && r.aide.length <= 160) }).join(','))
ok('rien sur le matériel, les tenues ou les produits',
   !NEUVES.some((c) => /tenue|materiel|produit/i.test(c + apres.find((x) => x.cle === c).libelle + apres.find((x) => x.cle === c).aide)))
ok('les anciens inchangés',
   JSON.stringify(apres.filter((r) => !NEUVES.includes(r.cle))) === JSON.stringify(anciennes))
ok('la liste d’avant est gardée pour revenir en arrière',
   num((await q1(`select count(*) n from public.parametres_programme_connus_avant_134()`)).n) === anciennes.length)
const opts = (await q1(`select public.options_programme() o`)).o
ok('les options lues par l’écran sont allumées', NEUVES.every((k) => opts[k] === 'oui'))
ok('les anciennes options gardent leur valeur',
   Object.entries(optionsAvant).every(([k, v]) => opts[k] === v))
const src = fs.readFileSync(path.join(ICI, '..', '..', 'src', 'lib', 'options.ts'), 'utf8')
ok('chaque clé est connue de l’écran', NEUVES.every((c) => src.includes(`'${c}'`)),
   NEUVES.filter((c) => !src.includes(`'${c}'`)).join(','))
const page = fs.readFileSync(path.join(ICI, '..', '..', 'src', 'pages', 'admin', 'ParametresProgramme.tsx'), 'utf8')
const ordre = page.slice(page.indexOf('const ORDRE_LISTE_5'), page.indexOf(']', page.indexOf('const ORDRE_LISTE_5')))
ok('chacune a sa ligne dans « Nouvelles options (24 décembre 2026, liste 5) »',
   page.includes('Nouvelles options (24 décembre 2026, liste 5)') && NEUVES.every((c) => ordre.includes(`'${c}'`)))
const cats = page.slice(page.indexOf('const CATEGORIES'), page.indexOf('function categorieDe'))
ok('chacune est rangée dans une catégorie', NEUVES.every((c) => cats.includes(`'${c}'`)),
   NEUVES.filter((c) => !cats.includes(`'${c}'`)).join(','))
const toutSrc = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory()
  ? toutSrc(path.join(d, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(d, e.name)] : [])
const lus = toutSrc(path.join(ICI, '..', '..', 'src')).filter((f) => !/options\.ts$/.test(f))
  .map((f) => fs.readFileSync(f, 'utf8')).join('\n')
const nonLues = NEUVES.filter((c) => !lus.includes(`useOption('${c}')`))
ok('chaque interrupteur est lu par un écran', nonLues.length === 0, nonLues.join(','))

section('La paie et le pointage ne bougent pas')
ok('fonctions de paie et de pointage identiques (md5)', (await q1(FONCTIONS_PAIE)).d === paieAvant)
ok('sans délégation, le site garde son superviseur',
   (await q1(`select public.site_autonome($1, null) s`, [site])).s === autonomeAvant && autonomeAvant === sup)

section('Les tables neuves ne se lisent pas sans les fonctions')
await db.exec(`grant usage on schema public to anon, authenticated`)
await connecte(admin)
await db.exec(`set role authenticated`)
for (const t of NEUVES_TABLES) {
  await refuse(`${t} : fermée en direct`, `select * from public.${t}`, [], /permission|denied/i)
}
await db.exec(`reset role`)

section('Transfert entre sociétés')
await connecte(bureau)
await refuse('le bureau ne transfère pas', `select public.transferer_employe($1,$2,$3,$4)`, [a1, co2, site2, plus(1)], /réservée|rôle/i)
await connecte(admin)
await refuse('vers la même société : refusé', `select public.transferer_employe($1,$2,$3,$4)`, [a1, co, site, plus(1)], /autre société/i)
await refuse('un site d’une autre société : refusé', `select public.transferer_employe($1,$2,$3,$4)`, [a1, co2, site, plus(1)], /site de la nouvelle/i)
const nouvel = (await passe('l’administrateur transfère AGENT UN vers AUTRE SARL',
  `select public.transferer_employe($1,$2,$3,$4) id`, [a1, co2, site2, plus(1)]))?.id
const n = await q1(`select company_id, site_id, nom_prenom, cin, date_embauche, salaire, date_naissance from public.employees where id = $1`, [nouvel])
ok('… nouvelle fiche dans l’autre société, identité recopiée, entrée au jour du transfert',
   n?.company_id === co2 && n.site_id === site2 && n.nom_prenom === 'AGENT UN' && n.cin === 'K123456'
   && iso(n.date_embauche) === plus(1) && num(n.salaire) === 3000)
ok('… l’ancienne fiche sort la veille, sans rien perdre de son historique',
   iso((await q1(`select date_sortie d from public.employees where id=$1`, [a1])).d) === iso(jour)
   && (await q1(`select company_id from public.employees where id=$1`, [a1])).company_id === co)
const liens = await rows(`select * from public.transferts_de_employe($1)`, [a1])
const liens2 = await rows(`select * from public.transferts_de_employe($1)`, [nouvel])
ok('… le lien se lit dans les deux sens', liens.length === 1 && liens[0].sens === 'vers' && liens[0].autre_employee === nouvel
   && liens2.length === 1 && liens2[0].sens === 'depuis' && liens2[0].autre_employee === a1 && liens2[0].societe === 'ESSAI SARL')
await refuse('… et ne se refait pas', `select public.transferer_employe($1,$2,$3,$4)`, [a1, co2, site2, plus(1)], /déjà été transféré/i)
await connecte(sup)
ok('un superviseur ne lit pas les transferts', (await rows(`select * from public.transferts_de_employe($1)`, [a1])).length === 0)

section('Candidat envoyé par le superviseur')
await connecte(etranger)
await refuse('un superviseur d’ailleurs ne propose pas sur ce site',
  `select public.proposer_candidat($1,'Ali Test','0600','AB1','')`, [site], /pas été confié/i)
await connecte(sup)
await refuse('un nom vide est refusé', `select public.proposer_candidat($1,' ','','','')`, [site], /nom du candidat/i)
await refuse('une photo hors de son dossier est refusée',
  `select public.proposer_candidat($1,'Ali','','','', 'autre/candidats/x.jpg')`, [site], /Photo refusée/i)
const cand = (await passe('il propose une recrue', `select public.proposer_candidat($1,' ali benali ','0611','ab123','Sérieux', $2) id`,
  [site, `${sup}/candidats/photo.jpg`]))?.id
ok('… il la retrouve, en attente', (await rows(`select * from public.mes_candidats()`)).some((c) => c.id === cand && c.statut === 'en_attente'))
ok('… il ne lit pas la liste du bureau', (await rows(`select * from public.candidats_societe($1)`, [co])).length === 0)
await connecte(bureau)
const liste = await rows(`select * from public.candidats_societe($1)`, [co])
ok('le bureau la voit, nom en majuscules', liste.length === 1 && liste[0].nom_prenom === 'ALI BENALI' && liste[0].cin === 'AB123')
await refuse('refuser sans motif : refusé', `select public.traiter_candidat($1,false,'')`, [cand], /motif/i)
await passe('le bureau accepte', `select public.traiter_candidat($1,true)`, [cand])
ok('… aucune fiche n’est créée toute seule',
   num((await q1(`select count(*) n from public.employees where nom_prenom = 'ALI BENALI'`)).n) === 0)
await refuse('… et la décision ne se refait pas', `select public.traiter_candidat($1,false,'non')`, [cand], /plus en attente/i)
await connecte(sup)
const cand2 = (await q1(`select public.proposer_candidat($1,'Said','','','') id`, [site])).id
await connecte(bureau)
await passe('un autre est refusé avec un motif', `select public.traiter_candidat($1,false,'Pas de C.I.N.')`, [cand2])
await connecte(sup)
const mes = await rows(`select * from public.mes_candidats()`)
ok('le superviseur voit les deux réponses', mes.find((c) => c.id === cand)?.statut === 'acceptee'
   && mes.find((c) => c.id === cand2)?.motif_refus === 'Pas de C.I.N.')

section('Déconnexion à distance')
await connecte(null)
await db.query(`insert into public.postes_connexion (user_id, empreinte, autorise) values ($1,'poste-perdu',true)`, [bureau])
await db.query(`insert into public.connexions (user_id, empreinte, ouverte_le) values ($1,'poste-perdu', now() - interval '1 hour')`, [bureau])
await db.query(`insert into auth.sessions (user_id) values ($1),($1),($2)`, [bureau, admin])
await db.query(`insert into auth.refresh_tokens (user_id) values ($1)`, [bureau])
const poste = (await q1(`select id from public.postes_connexion where empreinte='poste-perdu'`)).id
await connecte(bureau)
await refuse('le bureau ne déconnecte pas un poste', `select public.admin_deconnecter_poste($1)`, [poste], /réservée|rôle/i)
ok('rien n’est demandé : le poste reste connecté', (await q1(`select public.poste_a_deconnecter('poste-perdu') o`)).o === false)
await connecte(admin)
await passe('l’administrateur déconnecte le poste perdu', `select public.admin_deconnecter_poste($1)`, [poste])
ok('… les sessions du compte sont fermées, pas celles des autres',
   num((await q1(`select count(*) n from auth.sessions where user_id=$1`, [bureau])).n) === 0
   && num((await q1(`select count(*) n from auth.sessions where user_id=$1`, [admin])).n) === 1
   && num((await q1(`select count(*) n from auth.refresh_tokens where user_id=$1`, [bureau])).n) === 0)
await connecte(bureau)
ok('… un autre poste du compte n’est pas visé', (await q1(`select public.poste_a_deconnecter('autre-poste') o`)).o === false)
ok('… le poste ouvert l’apprend et se déconnecte', (await q1(`select public.poste_a_deconnecter('poste-perdu') o`)).o === true)
ok('… une seule fois', (await q1(`select public.poste_a_deconnecter('poste-perdu') o`)).o === false)
await connecte(admin)
await db.query(`select public.admin_deconnecter_poste($1)`, [poste])
await connecte(null)
await db.query(`update auth.users set last_sign_in_at = now() + interval '1 minute' where id=$1`, [bureau])
await connecte(bureau)
ok('une demande plus vieille que la reconnexion est périmée', (await q1(`select public.poste_a_deconnecter('poste-perdu') o`)).o === false)

section('Compte bloqué après 5 essais')
await connecte(null)
await db.exec(`set role anon`)
for (let i = 0; i < 4; i++) await db.query(`select public.compter_essai_rate('Stagiaire')`)
await db.query(`select public.compter_essai_rate('personne')`)
await refuse('la table des blocages ne se lit pas', `select * from public.blocages_comptes`, [], /permission|denied/i)
await db.exec(`reset role`)
ok('4 essais : pas encore bloqué', (await q1(`select banned_until b from auth.users where id=$1`, [stagiaire])).b === null)
await db.exec(`set role anon`)
await db.query(`select public.compter_essai_rate('stagiaire')`)
await db.exec(`reset role`)
ok('5 essais : bloqué', (await q1(`select banned_until b from auth.users where id=$1`, [stagiaire])).b !== null)
await connecte(bureau)
ok('le bureau ne voit pas les comptes bloqués', (await rows(`select * from public.comptes_bloques()`)).length === 0)
await refuse('… et ne débloque pas', `select public.debloquer_compte($1)`, [stagiaire], /réservée|rôle/i)
await connecte(admin)
ok('l’administrateur le voit', (await rows(`select * from public.comptes_bloques()`)).some((b) => b.user_id === stagiaire))
await passe('il le débloque', `select public.debloquer_compte($1)`, [stagiaire])
ok('… le compte rouvre', (await q1(`select banned_until b from auth.users where id=$1`, [stagiaire])).b === null)
await connecte(null)
await db.exec(`set role anon`)
for (let i = 0; i < 3; i++) await db.query(`select public.compter_essai_rate('stagiaire')`)
await db.exec(`reset role`)
await connecte(stagiaire)
await passe('une connexion réussie remet le compteur à zéro', `select public.essai_reussi()`)
ok('… plus de compteur', num((await q1(`select count(*) n from public.blocages_comptes where user_id=$1`, [stagiaire])).n) === 0)
await connecte(null)
await db.exec(`set role anon`)
for (let i = 0; i < 6; i++) { await db.query(`select public.compter_essai_rate('admin1')`); await db.query(`select public.compter_essai_rate('admin2')`) }
await db.exec(`reset role`)
const bannis = await rows(`select id from auth.users where id = any($1) and banned_until is not null`, [[admin, admin2]])
ok('le dernier administrateur n’est jamais bloqué', bannis.length === 1)
await connecte(null)
await db.query(`delete from public.blocages_comptes where user_id = any($1)`, [[admin, admin2]])
await db.query(`update auth.users set banned_until = null where id = any($1)`, [[admin, admin2]])
await connecte(admin)
await passe('option éteinte', `select public.regler_programme('opt_blocage_essais','non')`)
await connecte(null)
await db.exec(`set role anon`)
for (let i = 0; i < 6; i++) await db.query(`select public.compter_essai_rate('stagiaire')`)
await db.exec(`reset role`)
ok('… rien ne se compte', num((await q1(`select count(*) n from public.blocages_comptes`)).n) === 0)
await connecte(admin)
await db.query(`select public.regler_programme('opt_blocage_essais','oui')`)

section('Désactiver un compte, compte temporaire')
await connecte(null)
await db.query(`insert into auth.sessions (user_id) values ($1)`, [stagiaire])
await connecte(admin)
await refuse('on ne ferme pas ses propres sessions', `select public.admin_fermer_sessions($1)`, [admin], /propre/i)
await passe('les sessions d’un compte désactivé se ferment', `select public.admin_fermer_sessions($1)`, [stagiaire])
ok('… plus de session', num((await q1(`select count(*) n from auth.sessions where user_id=$1`, [stagiaire])).n) === 0)
await refuse('on ne limite pas son propre compte', `select public.admin_compte_temporaire($1,$2)`, [admin, plus(10)], /propre/i)
await passe('un compte temporaire jusqu’au jour choisi', `select public.admin_compte_temporaire($1,$2)`, [stagiaire, plus(10)])
const fin = (await q1(`select banned_until b from auth.users where id=$1`, [stagiaire])).b
ok('… il se ferme le lendemain à minuit, heure de Casablanca',
   fin !== null && new Date(fin).toISOString().slice(0, 10) <= plus(11) && new Date(fin) > new Date(plus(10) + 'T12:00:00Z'))
ok('… l’administrateur le voit', (await rows(`select * from public.comptes_temporaires_liste()`)).some((t) => t.user_id === stagiaire && iso(t.expire_le) === plus(10)))
await passe('… et lève la date', `select public.admin_compte_temporaire($1,null)`, [stagiaire])
ok('… le compte est de nouveau sans fin', (await q1(`select banned_until b from auth.users where id=$1`, [stagiaire])).b === null)
await connecte(bureau)
await refuse('le bureau ne pose pas de date', `select public.admin_compte_temporaire($1,$2)`, [stagiaire, plus(3)], /réservée|rôle/i)

section('Sites confiés pendant un congé')
await connecte(sup)
const coll = await rows(`select * from public.collegues_superviseurs()`)
ok('ses collègues : ceux des mêmes sociétés', coll.length === 1 && coll[0].user_id === collegue)
await refuse('à un superviseur d’autres sociétés : refusé', `select public.confier_mes_sites($1,$2,$3)`, [etranger, plus(1), plus(5)], /accès à toutes/i)
await refuse('des dates à l’envers : refusées', `select public.confier_mes_sites($1,$2,$3)`, [collegue, plus(5), plus(1)], /après la date de début/i)
await refuse('un début passé : refusé', `select public.confier_mes_sites($1,$2,$3)`, [collegue, plus(-3), plus(1)], /déjà passée/i)
const dl = (await passe('Karim confie ses sites à Nadia de demain à dans 5 jours',
  `select public.confier_mes_sites($1,$2,$3) id`, [collegue, plus(1), plus(5)]))?.id
await refuse('… pas deux fois sur les mêmes dates', `select public.confier_mes_sites($1,$2,$3)`, [collegue, plus(2), plus(3)], /déjà confiés/i)
ok('aujourd’hui, rien ne change', (await q1(`select public.site_autonome($1, null) s`, [site])).s === sup)
ok('pendant le congé, Nadia tient le site', (await q1(`select public.site_autonome($1, $2::date) s`, [site, plus(3)])).s === collegue)
ok('après, Karim le reprend', (await q1(`select public.site_autonome($1, $2::date) s`, [site, plus(6)])).s === sup)
await connecte(collegue)
ok('aujourd’hui, Nadia ne voit pas encore le site', (await q1(`select public.superviseur_voit_site($1) v`, [site])).v === false
   && (await rows(`select * from public.superviseur_mes_sites(null)`)).length === 0)
ok('… elle voit ce qu’on lui confie', (await rows(`select * from public.mes_delegations()`)).some((d) => d.sens === 'recu' && d.collegue === 'karim'))
// Le congé commence aujourd'hui (on avance la délégation d'un jour).
await connecte(null)
await db.query(`update public.delegations_superviseur set du = $2 where id = $1`, [dl, iso(jour)])
await connecte(collegue)
ok('le jour venu, Nadia voit le site et le trouve dans ses sites',
   (await q1(`select public.superviseur_voit_site($1) v`, [site])).v === true
   && (await rows(`select * from public.superviseur_mes_sites(null)`)).some((s) => s.site_id === site && s.agents >= 1))
const fiche = (await passe('… elle ouvre la fiche du jour', `select public.ouvrir_fiche($1, $2::date) id`, [site, iso(jour)]))?.id
await connecte(sup)
await refuse('… Karim, en congé, ne pointe pas pendant ce temps', `select public.ouvrir_fiche($1, $2::date)`, [site, iso(jour)], /pas été confié/i)
ok('… il garde la vue de son site', (await q1(`select public.superviseur_voit_site($1) v`, [site])).v === true)
await connecte(admin)
await passe('option éteinte', `select public.regler_programme('opt_sites_confies','non')`)
ok('… la délégation ne compte plus', (await q1(`select public.site_autonome($1, null) s`, [site])).s === sup)
await connecte(collegue)
ok('… Nadia ne voit plus le site', (await q1(`select public.superviseur_voit_site($1) v`, [site])).v === false)
await connecte(admin)
await db.query(`select public.regler_programme('opt_sites_confies','oui')`)
await connecte(collegue)
await refuse('Nadia n’annule pas ce que Karim a confié', `select public.annuler_delegation($1)`, [dl], /plus en attente/i)
await connecte(sup)
await passe('Karim l’annule', `select public.annuler_delegation($1)`, [dl])
ok('… le site lui revient aujourd’hui', (await q1(`select public.site_autonome($1, null) s`, [site])).s === sup)

section('Arrivée du remplaçant, remplaçants les plus appelés')
await connecte(null)
await db.query(`insert into public.fiches_presence_lignes (fiche_id, employee_id, type_garde, remplace_par_remplacant)
                values ($1,$2,'AJ',$3)`, [fiche, a2, remp])
await connecte(etranger)
await refuse('un autre superviseur ne confirme pas', `select public.confirmer_arrivee_remplacant($1,$2::date,$3)`, [site, iso(jour), a2], /pas été confié/i)
await connecte(sup)
await refuse('sans remplaçant posé : refusé', `select public.confirmer_arrivee_remplacant($1,$2::date,$3)`, [site, iso(jour), a1], /Aucun remplaçant/i)
const arr = await passe('Karim confirme l’arrivée du joker', `select public.confirmer_arrivee_remplacant($1,$2::date,$3) q`, [site, iso(jour), a2])
ok('… l’heure est gardée', arr?.q != null)
ok('… il la relit sur son site', (await rows(`select * from public.arrivees_remplacants_jour(null,$1,$2::date)`, [site, iso(jour)])).length === 1)
await connecte(bureau)
const arrB = await rows(`select * from public.arrivees_remplacants_jour($1,null,$2::date)`, [co, iso(jour)])
ok('le bureau la voit, avec les noms', arrB.length === 1 && arrB[0].remplacant === 'JOKER UN' && arrB[0].agent === 'AGENT DEUX')
const appels = await rows(`select * from public.remplacants_appels()`)
ok('les remplaçants avec leur téléphone et leurs appels',
   appels.find((r) => r.id === remp)?.appels === 1 && appels.find((r) => r.id === remp2)?.appels === 0
   && appels.find((r) => r.id === remp)?.telephone === '0611 22 33 44')
await connecte(null)
ok('la fiche n’a pas bougé', num((await q1(`select count(*) n from public.fiches_presence_lignes where fiche_id=$1`, [fiche])).n) === 1)

section('Lectures : silencieux, agents par superviseur, téléphones')
await connecte(admin)
const sil = await rows(`select * from public.superviseurs_silencieux()`)
ok('Karim, sans fiche depuis 2 jours, est signalé', sil.some((s) => s.superviseur === sup))
ok('… pas Nadia, qui n’a pas de site', !sil.some((s) => s.superviseur === collegue))
await connecte(null)
await db.query(`update public.fiches_presence set statut='soumise', soumise_par=$1, soumise_le=now() where id=$2`, [sup, fiche])
await connecte(admin)
ok('… dès qu’il envoie une fiche, il ne l’est plus', !(await rows(`select * from public.superviseurs_silencieux()`)).some((s) => s.superviseur === sup))
const aps = await rows(`select * from public.agents_par_superviseur(null)`)
ok('agents par superviseur : Karim suit le site A', aps.some((r) => r.superviseur === sup && r.agents >= 1 && r.sites === 1))
await connecte(null)
await db.query(`insert into public.postes_connexion (user_id, empreinte, autorise, version_app) values ($1,'tel-karim',true,'1.0.9')`, [sup])
await connecte(admin)
ok('les téléphones des superviseurs, avec la version', (await rows(`select * from public.telephones_superviseurs()`))
   .some((t) => t.compte === 'karim' && t.version_app === '1.0.9'))
await connecte(bureau)
ok('le bureau ne lit ni les silencieux, ni les agents par superviseur, ni les téléphones',
   (await rows(`select * from public.superviseurs_silencieux()`)).length === 0
   && (await rows(`select * from public.agents_par_superviseur(null)`)).length === 0
   && (await rows(`select * from public.telephones_superviseurs()`)).length === 0)

section('Réglages qui suivent l’utilisateur')
await connecte(bureau)
ok('rien au départ', (await q1(`select public.mes_reglages() r`)).r === null)
await passe('il enregistre ses réglages', `select public.poser_mes_reglages('{"theme":"sombre","taille":"grand","langue":"ar"}'::jsonb)`)
await connecte(admin)
ok('… un autre ne les lit pas', (await q1(`select public.mes_reglages() r`)).r === null)
await connecte(bureau)
ok('… il les retrouve', (await q1(`select public.mes_reglages() r`)).r?.theme === 'sombre')
await refuse('un réglage qui n’est pas un objet est refusé', `select public.poser_mes_reglages('[1,2]'::jsonb)`, [], /illisibles/i)

section('Pièce jointe sur une note')
await connecte(null)
const note = (await q1(`insert into public.notes (auteur, company_id, titre, texte) values ($1,$2,'Clé du local','Photo jointe') returning id`, [sup, co])).id
await connecte(sup)
await refuse('un chemin hors de son dossier est refusé', `select public.poser_piece_note($1,'autre/notes/x.jpg','x.jpg')`, [note], /Photo refusée/i)
await passe('l’auteur joint une photo', `select public.poser_piece_note($1,$2,'photo.jpg')`, [note, `${sup}/notes/photo.jpg`])
ok('… il la retrouve', (await rows(`select * from public.pieces_des_notes(array[$1]::uuid[])`, [note]))[0]?.piece_nom === 'photo.jpg')
await connecte(bureau)
await refuse('un autre ne la touche pas', `select public.poser_piece_note($1,null,null)`, [note], /pas la vôtre/i)
ok('… le bureau la lit', (await rows(`select * from public.pieces_des_notes(array[$1]::uuid[])`, [note])).length === 1)
await connecte(etranger)
ok('… un autre superviseur non', (await rows(`select * from public.pieces_des_notes(array[$1]::uuid[])`, [note])).length === 0)
ok('les règles du bucket « pieces_notes » sont posées', (await rows(
  `select policyname from pg_policies where tablename='objects' and policyname like 'pieces_notes_%'`)).length === 3)

section('Le téléphone parle arabe')
const mots = fs.readFileSync(path.join(ICI, '..', '..', 'src', 'lib', 'mots.ts'), 'utf8')
const REFUS_NEUFS = ['Ce site ne vous a pas été confié.', 'Écrivez le nom du candidat.', 'Photo refusée.',
  'Action réservée à l’administrateur.', 'Seul un superviseur confie ses sites.', 'La date de début est déjà passée.',
  'Soixante jours au plus.', 'Choisissez un collègue superviseur.', 'Ce collègue n’a pas accès à toutes vos sociétés.',
  'Vos sites sont déjà confiés sur ces dates.', 'Aucun remplaçant n’est posé pour cet agent ce jour-là.']
ok('les refus neufs du téléphone ont leur arabe', REFUS_NEUFS.every((r) => mots.includes(`['${r}'`)),
   REFUS_NEUFS.filter((r) => !mots.includes(`['${r}'`)).join(' | '))

section('La paie et le pointage, encore')
ok('fonctions identiques après tous les essais', (await q1(FONCTIONS_PAIE)).d === paieAvant)

console.log('\n' + '═'.repeat(68))
if (F === 0) console.log(`  ✅  ${P} vérifications, toutes réussies\n`)
else { console.log(`  ❌  ${F} échec(s) sur ${P + F} : ${echecs.join(' · ')}\n`); process.exit(1) }
