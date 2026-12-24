/**
 * BLOC 133 — L'ASSISTANT : LES 60 IDÉES DE LA LISTE 3 (24 déc. 2026).
 *
 *   node --experimental-strip-types supabase/tests/assistant-390.test.mjs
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
const avant = ORDRE.filter((f) => Number(f.match(/\d+/)[0]) < 133)
for (const b of avant) {
  try { await db.exec(fs.readFileSync(path.join(BLOCS, b), 'utf8')) }
  catch (e) { console.log('  ' + b + ' ÉCHEC : ' + e.message); process.exit(1) }
}
console.log(`  ${avant.length} blocs appliqués avant le 133`)

const compte = async (nom, role) => {
  const id = (await q1(`select gen_random_uuid() as id`)).id
  await db.query(`insert into auth.users(id,email) values ($1,$2)`, [id, `${nom}@x.ma`])
  await db.query(`insert into public.profiles(user_id,username,full_name,role)
                  values ($1,$2,$2,$3::user_role)`, [id, nom, role])
  return id
}
const admin = await compte('admin1', 'admin')
const bureau = await compte('bureau', 'validator')
const hassan = await compte('hassan', 'superviseur')
const autreSup = await compte('nabil', 'superviseur')
await connecte(admin)
const co = (await q1(`select public.admin_creer_entreprise('ESSAI SARL') as id`)).id
await connecte(null)
const site = (await q1(`insert into public.sites(company_id, name) values ($1, 'SOUISSI') returning id`, [co])).id
await db.query(`insert into public.superviseur_sites(superviseur, company_id, site_id) values ($1,$2,$3)`, [hassan, co, site])

const FONCTIONS_PAIE = `select md5(string_agg(pg_get_functiondef(p.oid), '' order by p.oid)) as d
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and (p.proname like '%paie%' or p.proname like '%pointage%' or p.proname = 'marquer_present')`
const paieAvant = (await q1(FONCTIONS_PAIE)).d
const anciennes = await rows(`select cle, libelle, aide, defaut from public.parametres_programme_connus() order by cle`)

console.log('\n🔧 Application du BLOC 133')
const bloc = fs.readFileSync(path.join(BLOCS, 'BLOC_133_assistant_390.sql'), 'utf8')
section('Le bloc')
try { await db.exec(bloc); ok('il passe', true) } catch (e) { ok('il passe', false, e.message) }
ok('migration et bloc : même texte', bloc === fs.readFileSync(path.join(MIGRATIONS, '148_assistant_390.sql'), 'utf8'))
try { await db.exec(bloc); ok('il se rejoue sans erreur', true) } catch (e) { ok('il se rejoue sans erreur', false, e.message) }

section('Les interrupteurs')
const X = await import('../../src/lib/assistantIdees3.ts')
const { CLES_NEUVES3, IDEES3, ETEINTES3 } = X
const apres = await rows(`select cle, libelle, aide, defaut, genre from public.parametres_programme_connus() order by cle`)
const NUMS = Array.from({ length: 60 }, (_, k) => 331 + k).filter((n) => n !== 347 && n !== 348)
ok('58 idées, de 331 à 390 sans 347 ni 348 (tenues, matériel)', IDEES3.length === 58 && IDEES3.every((i, k) => i.n === NUMS[k]))
ok('des clés uniques', new Set(IDEES3.map((i) => i.cle)).size === 58)
ok('aucune clé ne reprend un interrupteur d’avant', CLES_NEUVES3.every((c) => !anciennes.some((r) => r.cle === c)))
ok('58 interrupteurs de plus', apres.length === anciennes.length + 58, `${anciennes.length} → ${apres.length}`)
ok('chacun présent une seule fois, en oui/non', CLES_NEUVES3.every((c) => apres.filter((r) => r.cle === c).length === 1 && apres.find((r) => r.cle === c).genre === 'oui_non'))
ok('allumés, sauf l’assistant des superviseurs (383)', CLES_NEUVES3.every((c) => apres.find((r) => r.cle === c).defaut === (ETEINTES3.has(c) ? 'non' : 'oui'))
  && apres.find((r) => r.cle === 'opt_asst_assistant_superviseurs')?.defaut === 'non')
ok('les anciens inchangés', JSON.stringify(apres.filter((r) => !CLES_NEUVES3.includes(r.cle)).map(({ genre, ...r }) => r)) === JSON.stringify(anciennes))
ok('le libellé dit le numéro de l’idée', IDEES3.every((i) => apres.find((r) => r.cle === i.cle)?.libelle === `Assistant ${i.n} : ${i.libelle}`))
ok('« assistant ouvert à tous » pas touché', apres.find((r) => r.cle === 'opt_assistant_tous')?.defaut === anciennes.find((r) => r.cle === 'opt_assistant_tous')?.defaut)
const avant133 = await rows(`select cle from public.parametres_programme_connus_avant_133() order by cle`)
ok('la liste d’avant est gardée pour revenir en arrière', avant133.length === anciennes.length)
await connecte(admin)
const lues = await q1(`select public.options_programme() as o`)
ok('options_programme les lit', CLES_NEUVES3.every((c) => lues.o[c] === (ETEINTES3.has(c) ? 'non' : 'oui')))

section('La demande de remplaçant (384, 385)')
await db.exec(`grant usage on schema public to authenticated;`)
async function commeClient(u, f) {
  await connecte(u)
  await db.exec(`set role authenticated`)
  try { return await f() } finally { await db.exec(`reset role`) }
}
const demander = async (u) => {
  try { await commeClient(u, () => db.query(`select public.assistant_demander_remplacant($1, '2026-12-25', 'il me faut un remplaçant pour Karim demain')`, [site])); return null }
  catch (e) { return e.message }
}
ok('le superviseur du site envoie sa demande', (await demander(hassan)) === null)
ok('un autre superviseur ne peut pas', (await demander(autreSup)) !== null)
ok('le bureau (validateur) ne peut pas', (await demander(bureau)) !== null)
const lignes = await commeClient(admin, () => rows(`select * from public.assistant_partage where genre = 'remplacant'`))
ok('l’administrateur la lit, avec le site et le jour', lignes.length === 1 && lignes[0].contenu.site === 'SOUISSI' && lignes[0].contenu.jour === '2026-12-25' && lignes[0].de_user === hassan)
ok('le superviseur relit la sienne', (await commeClient(hassan, () => rows(`select id from public.assistant_partage where genre = 'remplacant'`))).length === 1)
let refus = null
try { await commeClient(bureau, () => db.query(`select public.assistant_remplacant_traite($1)`, [[lignes[0].id]])) } catch (e) { refus = e.message }
ok('le bureau ne la marque pas traitée', refus !== null)
await commeClient(admin, () => db.query(`select public.assistant_remplacant_traite($1)`, [[lignes[0].id]]))
ok('l’administrateur la marque traitée', (await q1(`select lu_le from public.assistant_partage where id = $1`, [lignes[0].id])).lu_le !== null)
let e2 = null
try { await commeClient(admin, () => db.query(`insert into public.assistant_partage(company_id, genre, contenu) values ($1,'inconnu','{}')`, [co])) } catch (e) { e2 = e.message }
ok('un genre inconnu est toujours refusé', e2 !== null)
ok('les genres d’avant restent permis', (await q1(`select pg_get_constraintdef(oid) as d from pg_constraint where conname = 'assistant_partage_genre_check'`)).d.includes(`'note_vocale'`))

section('Le français et la darija')
const J = '2026-12-24'
const toutes = new Set(IDEES3.map((i) => i.n))
const noms = { societes: ['SERCLEAN', 'GROUPE TRIPLE AAA'], sites: ['Souissi', 'Agdal'] }
const c = (phrase) => X.comprendre3(phrase, J, toutes, {}, noms)
const n = (phrase) => c(phrase)?.n ?? null
// Chaque exemple proposé est compris par sa propre idée.
for (const [k, ex] of X.EXEMPLES_IDEES3) {
  const p = ex.replace(/…/g, 'Karim Benali').replace('Compare Karim Benali et Karim Benali', 'Compare SERCLEAN et GROUPE TRIPLE AAA').replace('06Karim Benali', '0612345678')
    .replace('Ajoute le téléphone de Karim Benali 0612345678', 'Ajoute le téléphone de Karim Benali 0612345678').replace('Corrige le nom de Karim Benali en Karim Benali', 'Corrige le nom de Karim Benaly en Karim Benali')
  ok(`« ${p} » → idée ${k}`, n(p) === k, String(n(p)))
}
for (const [phrase, attendu] of [
  ['quels sont les jours fériés l’an prochain ?', 359], ['combien de jours de travail en février ?', 367],
  ['combien de jours entre le 3 et le 28 ?', 368], ['prépare les reçus d’espèces de décembre', 342], ['prépare un avertissement d’absence pour Karim', 345],
  ['prépare la sortie de Karim au 31', 346], ['arrête l’automatisation de Karim', 358], ['ajoute un agent', 360], ['ajoute le téléphone de Karim 06 12 34 56 78', 361],
  ['montre le bulletin de novembre de Karim', 377], ['quel modèle parle du tabac ?', 375], ['il me faut un remplaçant pour Karim demain', 384],
  ['réponds à Hassan : Nabil viendra demain', 385], ['dépose le certificat de Karim du 2 au 10', 386], ['qui manque à mon site ?', 383],
  ['avis sur la demande de Karim', 350], ['renvoie la fiche de Souissi d’hier', 351], ['résumé pour le superviseur Hassan', 365],
  ['quel est le préavis ?', 366], ['bilan 2026', 387], ['quel mois a le plus d’absences ?', 388], ['dossier de Karim', 344],
  // La darija.
  ['l3otal dyal l3am jay', 359], ['ch7al mn nhar bin 3 w 28', 368], ['ch7al mn nhar d lkhdma f febrayer', 367],
  ['wqef l automatisation dyal Karim', 358], ['zid agent jdid', 360], ['zid tilifoun dyal Karim 0612345678', 361], ['werini bulletin dyal Karim dyal novembre', 377],
  ['khassni remplaçant l Karim ghda', 384], ['chkoun naqes f site dyali', 383], ['chkoun li 3ndo dette', 381], ['chkoun li 3ndo dette w ghadi ykhrej', 382],
  ['mrad bzaf', 335], ['jouj sites', 331], ['chhour li mazal mahloulin', 373], ['3lach t7el novembre', 374], ['ina charika mtqdma', 371],
  ['ch7al bqa f cloture', 370], ['ina model fih doukhan', 375], ['masse salariale dyal chhar jay', 379], ['chkoun khaless b sa3a', 380],
  ['bilan dyal l3am', 387], ['ina chhar fih ktar ghiyab', 388], ['sites li ma khrej mnhom 7ta wa7ed', 389], ['chno baqi qbel ma nmchi', 390],
  ['jarrebni', 364], ['chno kayqoul l9anoun 3la preavis', 366], ['cash bla reçu', 341], ['wjjed les reçus dyal cash dyal décembre', 342],
  ['demandes li khas nqrrer fihom', 349], ['chno ra2yek f demande dyal Karim', 350], ['rdd fiche dyal Souissi lbareh', 351], ['fiches li trddo', 352],
  ['fo9ach kaysifto fiches', 353], ['fiches li jaw m3ttlin', 355], ['planning dyal simana jaya f Souissi', 356], ['automatisation li khassha tchouf', 357],
  ['3adl les sites', 363], ['qaren SERCLEAN m3a GROUPE TRIPLE AAA', 378], ['sla7 smiya dyal Karim Benaly b Karim Benali', 362],
  ['wjjed avertissement l Karim 3la lghiyab', 345], ['wjjed sortie dyal Karim l 31', 346], ['chkoun khdem mn b3d ma khrej', 332], ['chkoun khdem qbel ma dkhel', 333],
  ['remplaçant f jouj blays', 337], ['avance kbira 3la lkhlas', 338], ['chkoun khdem bla khlas', 339], ['total dyal virement', 340], ['chkoun ma 3ndoch bulletin', 343],
  ['fiches b3id 3la site', 354], ['certificat dyal Karim mn 2 l 10', 386],
]) ok(`« ${phrase} » → idée ${attendu}`, n(phrase) === attendu, String(n(phrase)))
for (const phrase of ['qui est absent aujourd’hui ?', 'chkoun ghayb lyoum', 'demandes en attente', 'remplacements sans reçu', 'combien d’agents aujourd’hui ?',
  'compare Souissi et Agdal', 'prochain férié', 'combien de jours de congé reste-t-il à Karim ?', 'khlas dyal Karim', 'mets Karim en congé du 2 au 10', 'bonjour'])
  ok(`« ${phrase} » reste aux questions d’avant`, n(phrase) === null, String(n(phrase)))
// Les détails compris.
ok('360 : le nom tout de suite, puis la C.I.N. demandée', c('ajoute un agent Karim Benali')?.champs?.nom === 'Karim Benali' && c('ajoute un agent Karim Benali')?.quoi === 'cin')
ok('360 : la réponse libre va au champ suivant', JSON.stringify(c('ajoute un agent | nom: KARIM | AB123456')?.champs) === JSON.stringify({ nom: 'KARIM', cin: 'AB123456' }))
ok('360 : « rien » passe un champ, « annule » arrête', c('ajoute un agent | nom: K | rien')?.champs?.cin === '' && c('ajoute un agent | nom: K | annule')?.quoi === 'annule')
ok('361 : champ, agent et valeur', JSON.stringify((({ champ, agent, valeur }) => ({ champ, agent, valeur }))(c('ajoute le téléphone de Karim Benali 0612345678'))) === JSON.stringify({ champ: 'telephone', agent: 'Karim Benali', valeur: '0612345678' }))
ok('361 : une adresse après « : »', c('ajoute l’adresse de Karim : 12 rue des Fleurs, Rabat')?.valeur === '12 rue des Fleurs, Rabat')
ok('345 : le bon modèle', c('prépare un avertissement de tabac pour Karim')?.quoi === 'avert_tabac' && c('prépare un avertissement d’absence pour Karim')?.quoi === 'avert_absence')
ok('346 : la date du 31', c('prépare la sortie de Karim au 31')?.date === '2026-12-31')
ok('359 : l’an prochain = 2027', c('jours fériés l’an prochain')?.annee === 2027)
ok('367 : février = février 2027', c('combien de jours de travail en février ?')?.mois === 2 && c('combien de jours de travail en février ?')?.annee === 2027)
ok('377 : novembre 2026', c('montre le bulletin de novembre de Karim')?.mois === 11 && c('montre le bulletin de novembre de Karim')?.annee === 2026 && c('montre le bulletin de novembre de Karim')?.agent === 'karim')
ok('378 : les deux sociétés', c('compare SERCLEAN et GROUPE TRIPLE AAA')?.texte === 'SERCLEAN' && c('compare SERCLEAN et GROUPE TRIPLE AAA')?.libelle === 'GROUPE TRIPLE AAA')
ok('386 : les dates du certificat', c('dépose le certificat de Karim du 2 au 10')?.du === '2026-12-02' && c('dépose le certificat de Karim du 2 au 10')?.au === '2026-12-10')
ok('384 : demain', c('il me faut un remplaçant pour Karim demain')?.date === '2026-12-25' && c('il me faut un remplaçant pour Karim demain')?.agent === 'karim')
ok('une idée éteinte n’est pas comprise', X.comprendre3('Total du virement', J, new Set([331]), {}, noms) === null)
section('Les calculs')
ok('février 2027 : 24 jours du lundi au samedi', X.joursOuvrables(2027, 2).lunSam === 24 && X.joursOuvrables(2027, 2).lunVen === 20)
ok('un férié en semaine est retiré', X.joursOuvrables(2027, 1, ['2027-01-01', '2027-01-11']).lunSam === X.joursOuvrables(2027, 1).lunSam - 2)
ok('du 3 au 28 : 25 jours d’écart, 26 en comptant les deux', X.ecartJours('2026-12-03', '2026-12-28').ecart === 25 && X.ecartJours('2026-12-03', '2026-12-28').inclus === 26)
ok('mode fin de mois du 25 au 5', X.modeFinDeMois('2026-12-25') && X.modeFinDeMois('2027-01-05') && !X.modeFinDeMois('2026-12-15'))
ok('le droit du travail : préavis trouvé, avec le conseil de vérifier', X.droitTravail('quel est le préavis ?') === 'preavis' && /spécialiste/.test(X.AVERTISSEMENT_DROIT))
ok('le quiz : chaque question a une bonne réponse', X.QUIZ.every((q) => q.bonne >= 0 && q.bonne < q.choix.length))

section('La paie et le pointage ne bougent pas')
await connecte(null)
ok('fonctions de paie et de pointage inchangées (md5)', (await q1(FONCTIONS_PAIE)).d === paieAvant)

console.log('\n' + '═'.repeat(68))
if (F === 0) console.log(`  ✅  ${P} vérifications, toutes réussies\n`)
else { console.log(`  ❌  ${F} échec(s) sur ${P + F} : ${echecs.join(' | ')}\n`); process.exit(1) }
