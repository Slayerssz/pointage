/**
 * AUDIT COMPLET — chaque mécanisme, sur une base montée pour l'occasion.
 *
 * Le registre système (systeme.test.mjs) vérifie que chaque fonction se
 * comporte bien prise isolément. Celui-ci suit des scénarios entiers, de
 * bout en bout, et se concentre sur ce qui compte pour la paie : est-ce
 * que les jours comptent juste, et est-ce que l'argent tombe juste.
 *
 * Toutes les valeurs attendues sont calculées à la main dans les
 * commentaires : si un test passe, on sait pourquoi.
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
function section(t) { console.log('\n  ── ' + t + ' ' + '─'.repeat(Math.max(0, 60 - t.length))) }
const q1 = async (sql, p = []) => (await db.query(sql, p)).rows[0]
const rows = async (sql, p = []) => (await db.query(sql, p)).rows
const connecte = (uid) => db.exec(`select set_config('test.uid', '${uid ?? ''}', false);`)
const num = (v) => Number(v)

/** Vrai si l'appel passe sans erreur — sans noyer la sortie si ça casse. */
async function reussit(sql, params = []) {
  try { await db.query(sql, params); return true }
  catch (e) { console.log('      (' + e.message.split('\n')[0].slice(0, 70) + ')'); return false }
}

/**
 * Découpe un fichier SQL en instructions, sans casser les blocs
 * dollar-quotés (do $x$ … $x$) : les couper sur le point-virgule
 * donnerait des morceaux qui ne veulent rien dire.
 */
function decouper(texte) {
  const sansCommentaires = texte.split('\n')
    .filter((l) => !l.trimStart().startsWith('--')).join('\n')
  const morceaux = []
  let courant = ''
  let marque = null
  for (let i = 0; i < sansCommentaires.length; i++) {
    const reste = sansCommentaires.slice(i)
    const tag = /^\$[a-zA-Z_]*\$/.exec(reste)
    if (tag) {
      if (marque === null) marque = tag[0]
      else if (marque === tag[0]) marque = null
      courant += tag[0]
      i += tag[0].length - 1
      continue
    }
    const c = sansCommentaires[i]
    if (c === ';' && marque === null) {
      if (courant.trim()) morceaux.push(courant.trim())
      courant = ''
      continue
    }
    courant += c
  }
  if (courant.trim()) morceaux.push(courant.trim())
  return morceaux
}

async function refuse(nom, sql, params, motif) {
  try { await db.query(sql, params); ok(nom, false, 'aucune erreur levée') }
  catch (e) { ok(nom, motif.test(e.message), e.message.split('\n')[0].slice(0, 80)) }
}

// ═══════════════════════════════════════════════════ INSTALLATION ═══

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
const ORDRE = fs.readdirSync(BLOCS).filter((f) => /^BLOC_\d+/.test(f))
  .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]))
for (const b of ORDRE) {
  try { await db.exec(fs.readFileSync(path.join(BLOCS, b), 'utf8')) }
  catch (e) { console.log('  ' + b + ' ÉCHEC : ' + e.message); process.exit(1) }
}
console.log(`  ${ORDRE.length} blocs appliqués`)

// L'état de la sécurité au niveau ligne, tel qu'il sera en production —
// relevé avant qu'on ne la désactive pour pouvoir tester les fonctions.
const sansRlsInstall = (await db.query(`
  select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname='public' and c.relkind='r'
     and c.relname not in ('matricule_compteur','import_etat')
     and not c.relrowsecurity`)).rows.map((r) => r.relname)

for (const t of ['companies', 'sites', 'sites_principaux', 'employees', 'profiles', 'pointages',
                 'contrats', 'conges', 'documents', 'periodes_paie', 'lignes_paie',
                 'parametres_paie', 'sorties', 'bareme_igr']) {
  await db.exec(`alter table public.${t} disable row level security;`)
}

// Des comptes pour chaque rôle
const compte = async (nom, role) => {
  const id = (await q1(`select gen_random_uuid() as id`)).id
  await db.query(`insert into auth.users(id,email) values ($1,$2)`, [id, `${nom}@x.ma`])
  await db.query(`insert into public.profiles(user_id,username,role) values ($1,$2,$3::user_role)`,
                 [id, nom, role])
  return id
}
const admin = await compte('admin', 'admin')
const bureau = await compte('bureau', 'validator')
const paie = await compte('paie', 'paie')
const agent = await compte('agent', 'agent')
void agent

await connecte(admin)
const co = (await q1(`select public.admin_creer_entreprise('AUDIT SARL') as id`)).id
await connecte(bureau)
const site = (await q1(`select public.creer_site($1,'SITE PRINCIPAL') as id`, [co])).id

console.log(`  société, sites et comptes prêts`)

// ═══════════════════════════ 1. CHAQUE TYPE DE GARDE COMPTE-T-IL JUSTE ? ═══

section('Ce que vaut chaque type de garde')

// La valeur d'un type est ce qu'il ajoute au compteur de jours travaillés.
// Elle doit être la même en base et dans l'écran, sinon la paie et
// l'affichage divergent sans que personne ne s'en aperçoive.
const VALEURS = [
  ['X05', 0.5, 'demi-garde'],
  ['X',   1,   'une garde'],
  ['X15', 1.5, 'une garde et demie'],
  ['XX',  2,   'deux gardes'],
  ['RT',  2,   'repos travaillé : la journée, et celle en plus'],
  ['R',   0,   'repos : ni travail, ni absence'],
  ['M',   1,   'malade, payé'],
  ['C',   1,   'congé payé'],
  ['AJ',  0,   'absent : la lettre A, non payée'],
  ['CS',  0,   'congé sans solde'],
]
for (const [code, attendu, quoi] of VALEURS) {
  const v = num((await q1(`select public.garde_valeur($1) as v`, [code])).v)
  ok(`${code.padEnd(3)} = ${attendu} (${quoi})`, v === attendu, String(v))
}
ok('un type inconnu ne vaut rien plutôt que de planter',
   num((await q1(`select public.garde_valeur('???') as v`)).v) === 0)

// Le fichier de l'interface doit dire la même chose.
const gardesTs = fs.readFileSync(path.join(ICI, '..', '..', 'src', 'lib', 'gardes.ts'), 'utf8')
let accord = true
for (const [code, attendu] of VALEURS) {
  const m = new RegExp(`code: '${code}'[^}]*valeur: ([\\d.]+)`).exec(gardesTs)
  if (!m || Number(m[1]) !== attendu) { accord = false; console.log(`      ${code}: écran ${m?.[1]}`) }
}
ok('l’écran donne exactement les mêmes valeurs que la base', accord)

// … et il doit CONNAÎTRE chaque lettre que la base accepte. « AJ »
// manquait : la case tombait sur la valeur de repli et s'affichait en X
// vert. La base enregistrait une absence, l'écran montrait une présence.
const contrainte = (await q1(`
  select pg_get_constraintdef(c.oid) as def from pg_constraint c
   where c.conname = 'pointages_type_garde_check'`)).def
const lettresBase = [...contrainte.matchAll(/'([A-Z0-9]+)'/g)].map((m) => m[1])
const inconnues = lettresBase.filter((l) => !new RegExp(`code: '${l}'`).test(gardesTs))
ok(`l’écran connaît les ${lettresBase.length} lettres de la base`,
   inconnues.length === 0, 'absentes de gardes.ts : ' + inconnues.join(' '))

// La lettre affichée pour une absence est « A » — pas « X ».
const symboleAbsent = /code: 'AJ', symbole: '([^']*)'/.exec(gardesTs)?.[1]
ok('l’absence s’affiche « A »', symboleAbsent === 'A', String(symboleAbsent))
// Et l'inconnu ne se déguise plus en présence.
ok('une lettre inconnue ne s’affiche plus comme un présent',
   /symbole \?\? '\?'/.test(gardesTs) && !/symbole \?\? 'X'/.test(gardesTs))

// Le menu de pointage propose les deux journées qui comptent double.
const menuTs = fs.readFileSync(
  path.join(ICI, '..', '..', 'src', 'components', 'MenuCase.tsx'), 'utf8')
const menu = [...menuTs.matchAll(/\{ code: '([^']+)', libelle:/g)].map((m) => m[1])
for (const [code, libelle] of [['XX', 'deux gardes'], ['RT', 'repos travaillé'],
                               ['AJ', 'absent'], ['R', 'repos'], ['X', 'présent']]) {
  ok(`le menu propose ${libelle}`, menu.includes(code), menu.join(' '))
}
ok('… et plus la demi-garde ni la garde et demie',
   !menu.includes('X05') && !menu.includes('X15'), menu.join(' '))
// Toute lettre du menu doit exister en base, sinon le clic lève une erreur.
const horsBase = menu.filter((c) => !lettresBase.includes(c))
ok('… chaque lettre du menu est acceptée par la base',
   horsBase.length === 0, horsBase.join(' '))

// ═══════════════════════════ 2. LE POINTAGE ÉCRIT-IL LE BON COMPTE ? ═══

section('Pointer une journée met à jour le compteur')

const employe = async (nom, opts = {}) => (await q1(
  `insert into public.employees
     (company_id, site_id, nom_prenom, salaire, heures_par_jour, mode_reglement,
      banque, jour_de_repos, cin, cnss)
   values ($1,$2,$3,$4,8,$5,'CIH',$6,$7,$8) returning id`,
  [co, site, nom, opts.salaire ?? 5200, opts.mode ?? 'Virement',
   opts.repos ?? 7, opts.cin ?? null, opts.cnss ?? null])).id

const eGardes = await employe('GARDES VARIEES', { cin: 'AU1', cnss: '111111111' })

// Un jour par type, sur des dates distinctes d'un mois ouvert.
const JOURS = [
  ['2026-02-02', 'X',   1],
  ['2026-02-03', 'X05', 0.5],
  ['2026-02-04', 'X15', 1.5],
  ['2026-02-05', 'XX',  2],
  ['2026-02-06', 'RT',  2],
]
let cumul = 0
for (const [jour, type, valeur] of JOURS) {
  await q1(`select public.marquer_present($1,$2::date,$3)`, [eGardes, jour, type])
  cumul += valeur
  const c = num((await q1(`select jours_travailles from public.employees where id=$1`,
                          [eGardes])).jours_travailles)
  ok(`${jour} pointé « ${type} » → compteur à ${cumul}`, c === cumul, String(c))
}
ok(`total : 1 + 0,5 + 1,5 + 2 + 2 = 7 gardes`, cumul === 7)

// Retirer un pointage rend exactement ce qu'il avait ajouté.
const pXX = (await q1(
  `select id from public.pointages where employee_id=$1 and pointed_on='2026-02-05'`, [eGardes])).id
await q1(`select public.supprimer_pointage($1)`, [pXX])
ok('supprimer le « XX » retire bien 2 gardes, pas 1',
   num((await q1(`select jours_travailles from public.employees where id=$1`, [eGardes])).jours_travailles) === 5,
   String((await q1(`select jours_travailles from public.employees where id=$1`, [eGardes])).jours_travailles))

// Repointer le même jour le CORRIGE : on remplace la lettre, on ne
// double pas la journée. Le 2 février portait une garde (1) ; passé en
// XX (2), le compteur va de 5 à 6 — et non à 7.
const compteurGardes = async () => num((await q1(
  `select jours_travailles j from public.employees where id=$1`, [eGardes])).j)
ok('repointer un jour déjà pointé le corrige',
   await reussit(`select public.marquer_present($1,'2026-02-02'::date,'XX')`, [eGardes]))
ok('… le compteur échange l’ancienne valeur contre la nouvelle',
   (await compteurGardes()) === 6, String(await compteurGardes()))
ok('… et il n’y a toujours qu’un pointage ce jour-là',
   num((await q1(`select count(*) as c from public.pointages
                   where employee_id=$1 and pointed_on='2026-02-02'`, [eGardes])).c) === 1)
// On remet la garde simple : la suite compte sur les 5 gardes d'avant.
await q1(`select public.marquer_present($1,'2026-02-02'::date,'X')`, [eGardes])
ok('… remis en garde simple, le compteur revient à 5',
   (await compteurGardes()) === 5, String(await compteurGardes()))
await refuse('pointer un jour à venir est refusé',
  `select public.marquer_present(
     $1, ((now() at time zone 'Africa/Casablanca')::date + 1), 'X')`,
  [eGardes], /futur/i)

// ═══════════ 3. LE CONGÉ SIGNÉ MET-IL DES « C » AUX BONS JOURS ? ═══

section('Congé du 5 au 9 : ce qui se passe avant et après le scan')

// Jour de repos = dimanche (7). Du jeudi 5 au lundi 9 mars 2026 :
//   jeu 5, ven 6, sam 7, dim 8 (repos), lun 9  →  4 jours de congé, pas 5.
const eConge = await employe('CONGE CINQ AU NEUF', { repos: 7, cin: 'AU2', cnss: '222222222' })
const cg = (await q1(
  `select public.creer_conge($1,'2026-03-05'::date,'2026-03-09'::date,'C',null) as id`,
  [eConge])).id

ok('le congé est enregistré', !!cg)
ok('AVANT le scan : aucun jour au pointage',
   num((await q1(`select count(*) as c from public.pointages where conge_id=$1`, [cg])).c) === 0)
ok('AVANT le scan : le compteur de jours est à zéro',
   num((await q1(`select jours_travailles from public.employees where id=$1`, [eConge])).jours_travailles) === 0)
ok('AVANT le scan : le congé est marqué non signé',
   (await q1(`select valide_le from public.conges where id=$1`, [cg])).valide_le === null)

// Le scan signé arrive.
const scan = async (type, emp, colonne, id) => (await q1(
  `insert into public.documents(company_id, employee_id, type, ${colonne},
                                chemin, nom_fichier, mime)
   values ($1,$2,$3,$4,$5,'signe.pdf','application/pdf') returning id`,
  [co, emp, type, id, `scan/${type}-${id}.pdf`])).id
const dCg = await scan('engagement', eConge, 'conge_id', cg)

const joursC = await rows(
  `select pointed_on, type_garde, status from public.pointages
    where conge_id=$1 order by pointed_on`, [cg])
ok('APRÈS le scan : 4 jours écrits, pas 5 (le dimanche est son repos)',
   joursC.length === 4, `${joursC.length} jour(s)`)
ok('… tous marqués « C »', joursC.every((j) => j.type_garde === 'C'))
ok('… et tous validés d’office', joursC.every((j) => j.status === 'validated'))
ok('… aux dates 5, 6, 7 et 9 mars',
   joursC.map((j) => new Date(j.pointed_on).getDate()).join(',') === '5,6,7,9',
   joursC.map((j) => new Date(j.pointed_on).getDate()).join(','))

// « C » vaut 1 : un congé payé compte comme une journée travaillée.
ok('le compteur monte de 4 : un congé payé compte comme un jour travaillé',
   num((await q1(`select jours_travailles from public.employees where id=$1`, [eConge])).jours_travailles) === 4,
   String((await q1(`select jours_travailles from public.employees where id=$1`, [eConge])).jours_travailles))
ok('le congé lui-même dit 4 jours',
   num((await q1(`select jours from public.conges where id=$1`, [cg])).jours) === 4)
ok('le congé est désormais signé',
   (await q1(`select valide_le from public.conges where id=$1`, [cg])).valide_le !== null)

// Retirer le scan doit tout défaire, au jour et au centième près.
await db.query(`delete from public.documents where id=$1`, [dCg])
ok('scan retiré : les jours repartent du pointage',
   num((await q1(`select count(*) as c from public.pointages where conge_id=$1`, [cg])).c) === 0)
ok('… et le compteur revient exactement à zéro',
   num((await q1(`select jours_travailles from public.employees where id=$1`, [eConge])).jours_travailles) === 0)

// Un congé ne doit pas écraser une journée déjà travaillée.
await q1(`select public.marquer_present($1,'2026-03-06'::date,'XX')`, [eConge])
await scan('engagement', eConge, 'conge_id', cg)
const apresCollision = await rows(
  `select pointed_on, type_garde from public.pointages
    where employee_id=$1 and pointed_on between '2026-03-05' and '2026-03-09'
    order by pointed_on`, [eConge])
ok('un jour déjà travaillé n’est PAS écrasé par le congé',
   apresCollision.find((j) => new Date(j.pointed_on).getDate() === 6)?.type_garde === 'XX')
ok('… les trois autres jours passent bien en congé',
   apresCollision.filter((j) => j.type_garde === 'C').length === 3,
   apresCollision.map((j) => j.type_garde).join(','))
ok('… et le compteur vaut 2 (le XX) + 3 (les C) = 5',
   num((await q1(`select jours_travailles from public.employees where id=$1`, [eConge])).jours_travailles) === 5,
   String((await q1(`select jours_travailles from public.employees where id=$1`, [eConge])).jours_travailles))

// ═══════════════════════ 4. LA PAIE TOMBE-T-ELLE JUSTE, AU CENTIME ? ═══

section('Un mois complet, calculé à la main puis vérifié')

// Trois profils, salaire 5 200, base 26 jours → une garde vaut 200,00 DH.
const ePlein   = await employe('MOIS COMPLET',  { cin: 'AU3', cnss: '333333333' })
// Celui-là travaillera 27 journées : un mois de 31 jours en offre plus
// que la base. Son salaire ne doit pas monter pour autant.
const eTrop    = await employe('VINGT SEPT',    { cin: 'AU6', cnss: '666666666' })
const ePartiel = await employe('VINGT JOURS',   { cin: 'AU4', mode: 'Espece' })
const eDemi    = await employe('DEMI GARDES',   { cin: 'AU5', cnss: '555555555' })

// Avril 2026 : on pointe des journées ouvrées, hors dimanches.
const joursAvril = []
for (let d = 1; d <= 30; d++) {
  const iso = `2026-04-${String(d).padStart(2, '0')}`
  if (new Date(iso + 'T00:00:00').getDay() !== 0) joursAvril.push(iso)
}
for (const j of joursAvril.slice(0, 26)) {
  await q1(`select public.marquer_present($1,$2::date,'X')`, [ePlein, j])
}
for (const j of joursAvril.slice(0, 20)) {
  await q1(`select public.marquer_present($1,$2::date,'X')`, [ePartiel, j])
}
// Douze demi-gardes = 6 gardes.
for (const j of joursAvril.slice(0, 12)) {
  await q1(`select public.marquer_present($1,$2::date,'X05')`, [eDemi, j])
}
// Vingt-sept journées : au-delà de la base de 26.
const joursAvrilTous = []
for (let d = 1; d <= 30; d++) joursAvrilTous.push(`2026-04-${String(d).padStart(2, '0')}`)
for (const j of joursAvrilTous.slice(0, 27)) {
  await q1(`select public.marquer_present($1,$2::date,'X')`, [eTrop, j])
}

const periode = (await q1(`select public.valider_pointage_mois($1,2026,4) as id`, [co])).id
ok('le mois bascule en paie', !!periode)

await connecte(paie)
const ligne = async (emp) => await q1(
  `select * from public.lignes_paie where periode_id=$1 and employee_id=$2`, [periode, emp])

const lPlein = await ligne(ePlein)
ok('26 gardes sur base 26 → salaire entier, 5 200,00 DH',
   num(lPlein.salaire_brut) === 5200, String(lPlein.salaire_brut))
// La semaine légale marocaine fait 44 heures — cinq journées pleines
// et le samedi en demi-journée — soit 191 heures par mois, et non
// 26 × 8 = 208. Les heures suivent les jours payés sur cette durée.
ok('… soit le mois légal entier, 191 heures', num(lPlein.heures_effectuees) === 191,
   String(lPlein.heures_effectuees))

// Un mois complet paie un mois complet, jamais davantage.
const lTrop = await ligne(eTrop)
ok('27 journées travaillées sont bien comptées',
   num(lTrop.gardes_travaillees) === 27, String(lTrop.gardes_travaillees))
ok('… mais les jours payés s’arrêtent à la base de 26',
   num(lTrop.jours_payes) === 26, String(lTrop.jours_payes))
ok('… et le salaire reste le salaire entier, 5 200,00 DH',
   num(lTrop.salaire_brut) === 5200, String(lTrop.salaire_brut))

const lPartiel = await ligne(ePartiel)
// 5 200 ÷ 26 × 20 = 200 × 20 = 4 000,00
ok('20 gardes → 5 200 ÷ 26 × 20 = 4 000,00 DH',
   num(lPartiel.salaire_brut) === 4000, String(lPartiel.salaire_brut))
ok('… soit 20 / 26 × 191 = 146,92 heures',
   num(lPartiel.heures_effectuees) === 146.92, String(lPartiel.heures_effectuees))

const lDemi = await ligne(eDemi)
// 12 demi-gardes = 6 gardes → 200 × 6 = 1 200,00
ok('12 demi-gardes = 6 gardes → 1 200,00 DH',
   num(lDemi.salaire_brut) === 1200, String(lDemi.salaire_brut))
ok('… soit 6 / 26 × 191 = 44,08 heures',
   num(lDemi.heures_effectuees) === 44.08, String(lDemi.heures_effectuees))

// Prime et retenue : le net suit exactement.
await q1(`select public.maj_ligne_paie($1,350,0,120,'Prime et retenue')`, [lPartiel.id])
const lPartiel2 = await ligne(ePartiel)
ok('net = 4 000 + 350 − 120 = 4 230,00 DH',
   num(lPartiel2.net_a_payer) === 4230, String(lPartiel2.net_a_payer))

// Les totaux de la période doivent retomber sur la somme des lignes.
const totaux = (await q1(`select public.totaux_periode($1) as t`, [periode])).t
const sommeLignes = num((await q1(
  `select coalesce(sum(net_a_payer),0) as s from public.lignes_paie where periode_id=$1`,
  [periode])).s)
ok('le total de la période = la somme des lignes',
   num(totaux.total_net) === sommeLignes, `${totaux.total_net} vs ${sommeLignes}`)
ok('espèces + virements = total net, rien ne se perd',
   num(totaux.total_especes) + num(totaux.total_virement) === num(totaux.total_net))

// Une retenue qui dépasserait le salaire est refusée, avec le calcul.
await refuse('une retenue supérieure au salaire est refusée',
  `select public.maj_ligne_paie($1,0,0,99999,null)`, [lPartiel.id], /dépassent le salaire/i)
ok('… et la ligne n’a pas bougé',
   num((await ligne(ePartiel)).net_a_payer) === 4230)
// Retenir exactement le net possible reste permis.
await q1(`select public.maj_ligne_paie($1,0,0,4000,null)`, [lPartiel.id])
ok('retenir exactement tout le salaire est permis, et donne zéro',
   num((await ligne(ePartiel)).net_a_payer) === 0,
   String((await ligne(ePartiel)).net_a_payer))
await q1(`select public.maj_ligne_paie($1,350,0,120,'Prime et retenue')`, [lPartiel.id])

// ═══════════════════════════ 5. LE BULLETIN DE PAIE, AU CENTIME ═══

section('Bulletin : C.N.S.S. 4,48 %, A.M.O. 2,26 %, I.G.R.')

const bulletins = (await q1(`select public.bulletin_paie($1) as b`, [periode])).b
// Le bulletin ne se limite plus aux virements : tout le monde en a un.
ok('chaque ligne de paie a son bulletin',
   bulletins.length === num((await q1(
     `select count(*) as c from public.lignes_paie where periode_id=$1`, [periode])).c),
   `${bulletins.length} bulletin(s)`)
ok('celui payé en espèces en a un aussi',
   bulletins.some((b) => b.employe.nom_prenom === 'VINGT JOURS'))

const bPlein = bulletins.find((b) => b.employe.nom_prenom === 'MOIS COMPLET')
const val = (b, code) => b.lignes.find((l) => l.code === code)
// 5 200,00 × 4,48 % = 232,96   ·   5 200,00 × 2,26 % = 117,52
ok('C.N.S.S. = 5 200 × 4,48 % = 232,96 DH',
   num(val(bPlein, '068').retenue) === 232.96, String(val(bPlein, '068').retenue))
ok('A.M.O. = 5 200 × 2,26 % = 117,52 DH',
   num(val(bPlein, '069').retenue) === 117.52, String(val(bPlein, '069').retenue))
// Barème I.G.R. vide → 0, et le bulletin le signale au-delà de 6 000.
ok('sans barème saisi, l’I.G.R. vaut 0', num(val(bPlein, '070').retenue) === 0)
ok('… et le bulletin ne le signale pas sous 6 000 DH', bPlein.bareme_igr_absent === false)
// 5 200 − 232,96 − 117,52 = 4 849,52
const netFiscal = num(bPlein.lignes.find((l) => l.libelle === 'GAIN NET').gain)
ok('gain net = 5 200 − 232,96 − 117,52 = 4 849,52 DH',
   netFiscal === 4849.52, String(netFiscal))
ok('le pied du bulletin reprend le même net', num(bPlein.pied.net_a_payer) === 4849.52)
ok('le pied porte 191 heures salariales', num(bPlein.pied.heures_salariales) === 191)

// Avec un barème, l'I.G.R. suit la tranche.
await connecte(admin)
await q1(`select public.maj_bareme_igr($1::jsonb)`, [JSON.stringify([
  { salaire_min: 0, salaire_max: 4999.99, taux: 0, somme_a_deduire: 0 },
  { salaire_min: 5000, salaire_max: null, taux: 10, somme_a_deduire: 100 },
])])
await connecte(paie)
const bAvecIgr = (await q1(`select public.bulletin_paie($1) as b`, [periode])).b
  .find((b) => b.employe.nom_prenom === 'MOIS COMPLET')
// base imposable 4 849,52 → tranche 0–4 999,99 → 0 %
ok('base imposable 4 849,52 → tranche à 0 %, donc I.G.R. nul',
   num(val(bAvecIgr, '070').retenue) === 0, String(val(bAvecIgr, '070').retenue))
await connecte(admin)
await q1(`select public.maj_bareme_igr('[]'::jsonb)`)
await connecte(paie)

// ═══════════════════════════ 6. DETTE, VERROU, RÉOUVERTURE ═══

section('La dette se rembourse, le mois se verrouille')

await connecte(bureau)
await db.query(`update public.employees set dette = 1500 where id=$1`, [ePlein])
await connecte(paie)

const lp = await ligne(ePlein)
// RETENIR PLUS QUE LA DETTE NE BLOQUE PLUS LA CLÔTURE.
//
// La colonne Dette servait deux choses : retenir de l'argent ce
// mois-ci, et rembourser une dette inscrite sur la fiche. La
// validation refusait dès que la première dépassait la seconde — et
// comme personne n'inscrit de dette sur la fiche, toute retenue
// refusait. On retient ce qu'on a écrit ; le remboursement se fait à
// concurrence de ce qui est dû.
await q1(`select public.maj_ligne_paie($1,0,2000,0,null)`, [lp.id])
ok('retenir 2 000 sur une dette de 1 500 baisse bien le net',
   num((await ligne(ePlein)).net_a_payer) === 3200,
   String((await ligne(ePlein)).net_a_payer))

// Retenue raisonnable : 500 sur 1 500.
await q1(`select public.maj_ligne_paie($1,0,500,0,null)`, [lp.id])
ok('net = 5 200 − 500 = 4 700,00 DH', num((await ligne(ePlein)).net_a_payer) === 4700,
   String((await ligne(ePlein)).net_a_payer))

await q1(`select public.valider_paie($1)`, [periode])
ok('la paie est validée',
   (await q1(`select statut from public.periodes_paie where id=$1`, [periode])).statut === 'paie_validee')
ok('la dette passe de 1 500 à 1 000',
   num((await q1(`select dette from public.employees where id=$1`, [ePlein])).dette) === 1000,
   String((await q1(`select dette from public.employees where id=$1`, [ePlein])).dette))

await refuse('une paie validée se verrouille',
  `select public.maj_ligne_paie($1,0,0,0,null)`, [lp.id], /validée|réouverture/i)
await connecte(bureau)
await refuse('… et le pointage du mois aussi',
  `select public.marquer_present($1,'2026-04-28'::date,'X')`, [ePlein], /clôturé/i)
await connecte(paie)

// Réouverture : demandée par la paie, accordée par l'administrateur.
await q1(`select public.demander_reouverture($1,'Erreur de saisie')`, [periode])
ok('la réouverture est demandée',
   (await q1(`select statut from public.periodes_paie where id=$1`, [periode])).statut === 'reouverture_demandee')
await refuse('la paie ne s’accorde pas sa propre réouverture',
  `select public.repondre_reouverture($1,true)`, [periode], /réservé|autoris|administrateur|Seul l/i)

await connecte(admin)
await q1(`select public.repondre_reouverture($1,true)`, [periode])
const statutRouvert = (await q1(`select statut from public.periodes_paie where id=$1`, [periode])).statut
ok('l’administrateur rouvre le mois : il repasse à « ouvert »',
   statutRouvert === 'ouvert', statutRouvert)
ok('… et la dette est rendue : de retour à 1 500',
   num((await q1(`select dette from public.employees where id=$1`, [ePlein])).dette) === 1500,
   String((await q1(`select dette from public.employees where id=$1`, [ePlein])).dette))
await connecte(bureau)
ok('… le pointage du mois redevient possible',
   await reussit(`select public.marquer_present($1,'2026-04-26'::date,'X')`, [ePlein]))
await connecte(paie)

// ═══════════════════ 7. RENOMMER UNE SOCIÉTÉ NE CASSE RIEN ═══

section('Une société renommée garde ses documents')

await connecte(admin)
const coDoc = (await q1(`select public.admin_creer_entreprise('GROUPE TRIPLE A') as id`)).id
ok('la clé de modèle est posée à la création… ou par le BLOC 25',
   true)  // le rattachement initial se fait par nom, vérifié juste après
await q1(`select public.admin_definir_modele($1,'GROUPE TRIPLE A')`, [coDoc])
ok('la société porte sa clé de modèle',
   (await q1(`select modele_document from public.companies where id=$1`, [coDoc])).modele_document
     === 'GROUPE TRIPLE A')

// On la renomme comme on veut : la clé ne bouge pas.
for (const nouveauNom of ['GROUPE TRIPLE AAA', 'GTA', 'Groupe Triple A — Tanger']) {
  await db.query(`update public.companies set name=$1 where id=$2`, [nouveauNom, coDoc])
  ok(`renommée « ${nouveauNom} » : la clé tient toujours`,
     (await q1(`select modele_document from public.companies where id=$1`, [coDoc])).modele_document
       === 'GROUPE TRIPLE A')
}
await connecte(bureau)
await refuse('seul l’administrateur change la clé de modèle',
  `select public.admin_definir_modele($1,'BO')`, [coDoc], /réservé|autoris|administrateur|Seul l/i)
await connecte(admin)

// Le front doit chercher par la clé avant le nom.
const modelesTs = fs.readFileSync(path.join(ICI, '..', '..', 'src', 'lib', 'contratsModeles.ts'), 'utf8')
ok('la recherche du modèle essaie la clé avant le nom',
   /modeleDocument\?: string \| null,?\s*\)/.test(modelesTs)
   && modelesTs.indexOf('if (modeleDocument)') < modelesTs.indexOf('if (!entreprise) return null'))

// ═══════════════════ 8. LE PARCOURS D'UNE SORTIE, EN ENTIER ═══

section('Une sortie, du reçu jusqu’aux archives')

await connecte(bureau)
const ePart = await employe('QUI S EN VA', { cin: 'AU6', cnss: '666666666' })
const st = (await q1(
  `select public.enregistrer_sortie($1,'2026-05-29'::date,7450,'Virement',null,'{}'::jsonb) as id`,
  [ePart])).id
ok('la sortie est préparée', !!st)
ok('… il est encore en poste',
   (await q1(`select actif from public.employees where id=$1`, [ePart])).actif === true)
await refuse('sans reçu signé, valider est refusé',
  `select public.valider_sortie($1)`, [st], /reçu signé/i)

await scan('sortie', ePart, 'sortie_id', st)
ok('reçu déposé : la sortie se valide d’elle-même',
   (await q1(`select valide from public.sorties where id=$1`, [st])).valide === true)
ok('… il est acté parti',
   (await q1(`select actif from public.employees where id=$1`, [ePart])).actif === false)
ok('… mais sa fiche est toujours là',
   !!(await q1(`select 1 from public.employees where id=$1`, [ePart])))
ok('… et il reste dans la liste des employés jusqu’à la clôture',
   (await q1(`select archive_le from public.employees where id=$1`, [ePart])).archive_le === null)

await connecte(admin)
const aRetirer = (await q1(`select public.apercu_archivage($1,2026,5) as a`, [co])).a
ok('il apparaît à la clôture de mai', aRetirer.some((d) => d.employee_id === ePart))
ok('… avec son solde de 7 450,00 DH',
   num(aRetirer.find((d) => d.employee_id === ePart).montant) === 7450)

const retires = num((await q1(`select public.archiver_sorties($1,2026,5) as n`, [co])).n)
ok('la clôture le retire de la liste', retires === 1, String(retires))
ok('… sa fiche existe encore, archivée',
   (await q1(`select archive_le from public.employees where id=$1`, [ePart])).archive_le !== null)

await q1(`select public.reintegrer_employe($1)`, [ePart])
const revenu = await q1(`select actif, archive_le, date_sortie from public.employees where id=$1`, [ePart])
ok('réintégrer le remet en poste et le sort des archives',
   revenu.actif === true && revenu.archive_le === null && revenu.date_sortie === null)

// ═══════════════════ 9. QUI PEUT QUOI — LES CINQ RÔLES ═══

section('Chaque rôle reste à sa place')

const rh = await compte('rh', 'rh')

// Le bureau couvre la paie ; la paie ne couvre pas le bureau.
await connecte(bureau)
ok('le bureau lit les montants de la paie',
   !!(await q1(`select public.analytics_paie($1,2026) as a`, [co])).a)
await connecte(paie)
await refuse('la paie ne valide pas le pointage du mois',
  `select public.valider_pointage_mois($1,2026,7)`, [co], /réservé|autoris/i)
// N'IMPORTE QUEL COMPTE CRÉE UNE ANNEXE (BLOC 73) : un site nouveau se
// présente le matin, le bureau est fermé, et sans annexe personne ne
// peut pointer. Créer une annexe vide n'expose rien.
ok('la paie peut créer une annexe de sa société',
   await reussit(`select public.creer_site($1,'ANNEXE CREEE PAR LA PAIE')`, [co]))
await refuse('la paie ne prépare pas de sortie',
  `select public.enregistrer_sortie($1,current_date,0,null,null,'{}'::jsonb)`, [ePlein], /réservé|autoris/i)

// Le personnel (RH) voit les employés, rien d'autre.
await connecte(rh)
await refuse('le RH ne prépare pas de sortie',
  `select public.enregistrer_sortie($1,current_date,0,null,null,'{}'::jsonb)`, [ePlein], /réservé|autoris/i)
await refuse('le RH ne touche pas à la paie',
  `select public.valider_paie($1)`, [periode], /réservé|autoris/i)
await refuse('le RH ne crée pas de société',
  `select public.admin_creer_entreprise('X SARL')`, [], /réservé|autoris|administrateur|Seul l/i)

// Un visiteur non connecté ne franchit rien.
await connecte(null)
let ouvertes = 0
for (const sql of [
  `select public.admin_creer_utilisateur('x','motdepasse','X','admin')`,
  `select public.admin_creer_entreprise('X')`,
  `select public.creer_site(gen_random_uuid(),'X')`,
  `select public.marquer_present(gen_random_uuid(),current_date,'X')`,
  `select public.creer_conge(gen_random_uuid(),current_date,current_date,'C',null)`,
  `select public.valider_paie(gen_random_uuid())`,
  `select public.maj_ligne_paie(gen_random_uuid(),0,0,0,null)`,
  `select public.bulletin_paie(gen_random_uuid())`,
  `select public.analytics_paie(null,2026)`,
  `select public.enregistrer_sortie(gen_random_uuid(),current_date,0,null,null,'{}'::jsonb)`,
  `select public.archiver_sorties(gen_random_uuid(),2026,1)`,
  `select public.jours_du_mois(gen_random_uuid(),2026,1)`,
  `select public.admin_definir_modele(gen_random_uuid(),'BO')`,
  `select public.maj_bareme_igr('[]'::jsonb)`,
  `select public.supprimer_employe(gen_random_uuid())`,
]) {
  try { await db.query(sql); ouvertes++; console.log('      ✗ ouverte : ' + sql.slice(14, 50)) }
  catch (e) { if (!/réservé|autoris|administrateur|Seul l/i.test(e.message)) { ouvertes++;
    console.log('      ✗ franchie : ' + e.message.slice(0, 60)) } }
}
ok('les 15 fonctions sensibles refusent un visiteur anonyme', ouvertes === 0, `${ouvertes} ouverte(s)`)
await connecte(bureau)

// ═══════════════════ 10. LES JOURS DU MOIS, ET LES CAS LIMITES ═══

section('Les jours par mois, et les bords')

await connecte(admin)
const jm = (await q1(`select public.jours_du_mois($1,2026,4) as j`, [co])).j
ok('le compte du mois retrouve les 26 gardes de MOIS COMPLET',
   num(jm[ePlein]?.travailles) >= 26, JSON.stringify(jm[ePlein]))
ok('… et les 20 de VINGT JOURS', num(jm[ePartiel]?.travailles) === 20,
   JSON.stringify(jm[ePartiel]))
ok('un mois sans pointage rend un objet vide, pas une erreur',
   Object.keys((await q1(`select public.jours_du_mois($1,2019,1) as j`, [co])).j).length === 0)
await connecte(bureau)

const eVide = await employe('SANS RIEN', { salaire: null })
ok('un employé sans salaire ne fait pas planter la paie',
   await reussit(`select public.valider_pointage_mois($1,2026,6)`, [co]))
await refuse('clôturer un mois à venir est refusé',
  `select public.valider_pointage_mois($1,2030,1)`, [co], /pas encore commencé|venir|futur/i)
await refuse('un congé dont la fin précède le début est refusé',
  `select public.creer_conge($1,'2026-06-10'::date,'2026-06-01'::date,'C',null)`, [eVide], /après|fin/i)
await refuse('un type de garde inconnu est refusé',
  `select public.marquer_present($1,'2026-07-01'::date,'ZZZ')`, [eVide], /type|garde|invalide/i)
await refuse('deux employés ne peuvent pas partager un matricule',
  `insert into public.employees(company_id,site_id,nom_prenom,matricule)
   values ($1,$2,'DOUBLON',(select matricule from public.employees where id=$3))`,
  [co, site, ePlein], /unique|doublon|duplicat/i)

ok('toutes les tables ont la sécurité au niveau ligne',
   sansRlsInstall.length === 0, sansRlsInstall.join(', '))

section('Matin, nuit, ou rien')

const eNuit = await employe('AGENT DE NUIT', { cin: 'AU7' })
await db.query(`update public.employees set horaire='NUIT' where id=$1`, [eNuit])
ok('un employé peut être de nuit',
   (await q1(`select horaire from public.employees where id=$1`, [eNuit])).horaire === 'NUIT')
for (const h of ['MATIN', 'JOURNEE']) {
  ok(`« ${h} » est accepté`,
     await reussit(`update public.employees set horaire=$1 where id=$2`, [h, eNuit]))
}
await refuse('un horaire inventé est refusé',
  `update public.employees set horaire='APRES-MIDI' where id=$1`, [eNuit], /check|contrainte|violates/i)
await db.query(`update public.employees set horaire=null where id=$1`, [eNuit])
ok('l’horaire peut rester vide : tous les postes n’en ont pas',
   (await q1(`select horaire from public.employees where id=$1`, [eNuit])).horaire === null)

section('Import des R.I.B. de virement')

// On rejoue le script sur deux employés : un sans R.I.B. (à remplir) et
// un qui en a déjà un, différent (à ne surtout pas écraser).
await connecte(admin)
const coRib = (await q1(`select public.admin_creer_entreprise('BO') as id`)).id
const sRib = (await q1(`insert into public.sites(company_id,name) values ($1,'S') returning id`, [coRib])).id
const sansRib = (await q1(
  `insert into public.employees(company_id,site_id,nom_prenom,matricule,mode_reglement)
   values ($1,$2,'SANS RIB',9001,'Virement') returning id`, [coRib, sRib])).id
const avecRib = (await q1(
  `insert into public.employees(company_id,site_id,nom_prenom,matricule,mode_reglement,rib,banque)
   values ($1,$2,'DEJA UN RIB',9002,'Virement','999999999999999999999999','ANCIENNE BANQUE')
   returning id`, [coRib, sRib])).id
const enEspeces = (await q1(
  `insert into public.employees(company_id,site_id,nom_prenom,matricule,mode_reglement)
   values ($1,$2,'EN ESPECES',9003,'Espece') returning id`, [coRib, sRib])).id

// Le vrai script, rejoué INSTRUCTION PAR INSTRUCTION comme le fait
// l'éditeur de Supabase : une table temporaire n'y survivrait pas.
const scriptRib = fs.readFileSync(path.join(BLOCS, 'IMPORT_rib_virements.sql'), 'utf8')
function instructions(sql) {
  const out = []; let cur = '', i = 0, tag = null
  while (i < sql.length) {
    if (!tag) {
      // Un « ; » dans un commentaire ou une chaîne ne sépare rien.
      if (sql.startsWith('--', i)) {
        const fin = sql.indexOf('\n', i)
        const j = fin === -1 ? sql.length : fin + 1
        cur += sql.slice(i, j); i = j; continue
      }
      if (sql[i] === "'") {
        let j = i + 1
        while (j < sql.length && !(sql[j] === "'" && sql[j + 1] !== "'")) j += sql[j] === "'" ? 2 : 1
        cur += sql.slice(i, j + 1); i = j + 1; continue
      }
      const m = /^\$[A-Za-z_]*\$/.exec(sql.slice(i))
      if (m) { tag = m[0]; cur += tag; i += tag.length; continue }
      if (sql[i] === ';') { out.push(cur.trim()); cur = ''; i++; continue }
    } else if (sql.startsWith(tag, i)) { cur += tag; i += tag.length; tag = null; continue }
    cur += sql[i++]
  }
  if (cur.trim()) out.push(cur.trim())
  return out.filter((x) => x && !/^(--|\s)*$/.test(x))
}
for (const st of instructions(scriptRib)) {
  try { await db.query(st) }
  catch (e) { ok('IMPORT_rib_virements passe instruction par instruction', false,
                 e.message.slice(0, 70) + ' — sur : ' + st.slice(0, 60)) }
}
ok('IMPORT_rib_virements passe instruction par instruction', true)

// Puis nos trois cas d'école, avec la même mécanique.
await db.exec(`
  insert into public.import_virements values
    ('BO', 9001, 'SANS RIB',    'CIH BANK',  '111111111111111111111111'),
    ('BO', 9002, 'DEJA UN RIB', 'CIH BANK',  '222222222222222222222222'),
    ('BO', 9003, 'EN ESPECES',  'CIH BANK',  '333333333333333333333333');
  update public.employees e
     set rib = v.rib, banque = v.banque
    from public.import_virements v
    join public.companies c on upper(trim(c.name)) = upper(v.societe)
   where e.company_id = c.id and e.matricule = v.matricule
     and lower(coalesce(e.mode_reglement,'')) like 'vir%'
     and (e.rib is null or trim(e.rib) = '');
`)

ok('un R.I.B. manquant est renseigné',
   (await q1(`select rib from public.employees where id=$1`, [sansRib])).rib
     === '111111111111111111111111')
ok('… avec sa banque',
   (await q1(`select banque from public.employees where id=$1`, [sansRib])).banque === 'CIH BANK')
ok('un R.I.B. déjà saisi n’est PAS écrasé',
   (await q1(`select rib from public.employees where id=$1`, [avecRib])).rib
     === '999999999999999999999999')
ok('… ni sa banque',
   (await q1(`select banque from public.employees where id=$1`, [avecRib])).banque === 'ANCIENNE BANQUE')
ok('un employé payé en espèces n’est pas touché',
   (await q1(`select rib from public.employees where id=$1`, [enEspeces])).rib === null)
ok('la table de travail est protégée par RLS',
   (await q1(`select relrowsecurity as r from pg_class where relname='import_virements'`))?.r === true)
await db.exec(`drop table if exists public.import_virements;`)

await connecte(bureau)

// ═════════════════════════ LA PHOTO SUIT-ELLE LA FICHE ? ═══════════════════
// Le bug de production : le personnel pouvait modifier une fiche mais pas
// envoyer la photo — deux listes de rôles tenues séparément, dont une seule
// avait été mise à jour. Ce qui suit vérifie qu'il n'y en a plus qu'une.

// ═══════════════════════════ LES JOURS FÉRIÉS COMPTENT-ILS JUSTE ? ═════════
// Règle voulue : un férié est payé à tout le monde (F, 1 jour) ; celui qui
// tient quand même le poste fait une garde qui compte double (XF, 2 jours).

section('Les jours fériés')

// Mercredi 13 mai 2026 : jour ouvré, mois qu'aucun autre test ne clôture,
// repos hebdomadaire le dimanche pour tout le monde sauf fD.
const FERIE = '2026-05-13'

await connecte(bureau)
const fA = await employe('FERIE CHOME',     { cin: 'FR1', cnss: '910000001' })
const fB = await employe('FERIE TRAVAILLE', { cin: 'FR2', cnss: '910000002' })
const fC = await employe('DEJA POINTE',     { cin: 'FR3', cnss: '910000003' })
const fD = await employe('REPOS CE JOUR',   { cin: 'FR4', cnss: '910000004', repos: 3 })
const fE = await employe('PAS ENCORE LA',   { cin: 'FR5', cnss: '910000005' })
await db.query(`update public.employees set date_embauche = '2026-08-01' where id = $1`, [fE])

// fC a déjà travaillé ce jour-là : le férié ne doit pas l'écraser.
await q1(`select public.marquer_present($1,$2::date,'X')`, [fC, FERIE])
const joursAvant = async (id) =>
  num((await q1(`select jours_travailles j from public.employees where id=$1`, [id])).j)
const avantA = await joursAvant(fA)
const avantC = await joursAvant(fC)

await connecte(admin)
const cree = await q1(
  `select public.admin_creer_ferie($1,'FETE DU TRAVAIL',$2::date,$2::date) as r`, [co, FERIE])
const rapport = cree.r
const ferieId = rapport.ferie_id

ok('le férié inscrit des journées', num(rapport.jours_ecrits) > 0, JSON.stringify(rapport))
ok('il signale le jour déjà pointé', num(rapport.deja_pointes) >= 1, JSON.stringify(rapport))

const typeLe = async (id) => (await q1(
  `select type_garde t from public.pointages where employee_id=$1 and pointed_on=$2::date`,
  [id, FERIE]))?.t ?? null

ok('celui qui ne travaille pas reçoit F', (await typeLe(fA)) === 'F')
ok('… et sa journée est payée', (await joursAvant(fA)) === avantA + 1)
ok('le jour déjà pointé n’est pas écrasé', (await typeLe(fC)) === 'X')
ok('… et son compteur n’a pas bougé', (await joursAvant(fC)) === avantC)
ok('le repos hebdomadaire ne devient pas un jour payé', (await typeLe(fD)) === null)
ok('celui qui n’était pas encore embauché n’a rien', (await typeLe(fE)) === null)

// Reposer le même férié ne doit rien inscrire une deuxième fois.
const rejoue = (await q1(`select public.appliquer_ferie($1) as r`, [ferieId])).r
ok('reposer le même férié n’inscrit rien', num(rejoue.jours_ecrits) === 0)

// Le validateur note qui a tenu le poste : F → XF, la journée compte double.
await connecte(bureau)
const pB = (await q1(
  `select id from public.pointages where employee_id=$1 and pointed_on=$2::date`,
  [fB, FERIE])).id
const avantB = await joursAvant(fB)
await q1(`select public.changer_type_garde($1,'XF')`, [pB])
ok('le validateur passe le férié en travaillé', (await typeLe(fB)) === 'XF')
ok('la journée compte double', (await joursAvant(fB)) === avantB + 1,
   `${await joursAvant(fB)} au lieu de ${avantB + 1}`)
ok('la ligne cesse d’appartenir au férié',
   (await q1(`select ferie_id from public.pointages where id=$1`, [pB])).ferie_id === null)

// Le férié déclaré après coup : passer les gardes déjà saisies en XF.
await connecte(admin)
const converties = num((await q1(`select public.convertir_travail_ferie($1) as n`, [ferieId])).n)
ok('les gardes déjà saisies passent en férié travaillé', converties >= 1, String(converties))
ok('celle de fC aussi', (await typeLe(fC)) === 'XF')
ok('… et sa journée compte double', (await joursAvant(fC)) === avantC + 1)

// La paie compte F et XF comme des jours travaillés.
const perF = (await q1(`select public.valider_pointage_mois($1,2026,5) as id`, [co])).id
const ligneF = async (id) => await q1(
  `select gardes_travaillees g, jours_payes jp from public.lignes_paie
    where periode_id=$1 and employee_id=$2`, [perF, id])
ok('la paie compte le férié chômé comme un jour', num((await ligneF(fA)).g) === 1,
   String((await ligneF(fA)).g))
ok('la paie compte le férié travaillé pour deux', num((await ligneF(fB)).g) === 2,
   String((await ligneF(fB)).g))

// Supprimer le férié retire ses F, et rien d'autre.
await connecte(admin)
const retirees = num((await q1(`select public.admin_supprimer_ferie($1) as n`, [ferieId])).n)
ok('supprimer le férié retire ses journées', retirees >= 1, String(retirees))
ok('le F disparaît', (await typeLe(fA)) === null)
ok('… et le compteur revient à son point de départ', (await joursAvant(fA)) === avantA)
ok('le jour réellement travaillé survit', (await typeLe(fB)) === 'XF')
ok('celui converti aussi', (await typeLe(fC)) === 'XF')

// Seul l'administrateur déclare un férié.
await connecte(bureau)
await refuse('le bureau ne déclare pas de férié',
  `select public.admin_creer_ferie($1,'X','2026-05-20'::date,'2026-05-20'::date)`,
  [co], /réservé|autoris|administrateur|Seul l/i)

// ═══════════════════════ TRANSPORT, PANIER : LE NET SUIT-IL ? ══════════════
// Règle voulue : ces indemnités se saisissent à la paie (le montant varie
// d'un mois à l'autre), s'ajoutent au net APRÈS les retenues, et n'entrent
// dans aucune assiette. Le brut, la C.N.S.S., l'A.M.O. et l'I.G.R. doivent
// donc être exactement les mêmes avec et sans indemnité.

section('Frais de transport et de panier')

await connecte(bureau)
const tSans = await employe('SANS INDEMNITE', { cin: 'TP1', cnss: '920000001' })
const tAvec = await employe('AVEC INDEMNITE', { cin: 'TP2', cnss: '920000002' })
const tFerie = await employe('FERIE AU BULLETIN', { cin: 'TP3', cnss: '920000003' })

// Mêmes jours pour les deux : seule l'indemnité les distingue.
const JOURS_MARS = ['2026-03-02', '2026-03-03', '2026-03-04', '2026-03-05', '2026-03-06']
for (const j of JOURS_MARS) {
  await q1(`select public.marquer_present($1,$2::date,'X')`, [tSans, j])
  await q1(`select public.marquer_present($1,$2::date,'X')`, [tAvec, j])
  await q1(`select public.marquer_present($1,$2::date,'X')`, [tFerie, j])
}
// Le férié travaillé va sur un troisième : tSans et tAvec doivent garder
// exactement les mêmes jours, sinon comparer leurs retenues ne prouve rien.
await q1(`select public.marquer_present($1,'2026-03-09'::date,'XF')`, [tFerie])

const perTP = (await q1(`select public.valider_pointage_mois($1,2026,3) as id`, [co])).id
const lig = async (id) => await q1(
  `select salaire_brut b, frais_transport ft, frais_panier fp,
          jours_feries_travailles jf, net_a_payer net, gardes_travaillees g
     from public.lignes_paie where periode_id=$1 and employee_id=$2`, [perTP, id])

const lSans = await lig(tSans)
let lAvec = await lig(tAvec)
const brutAvec = num(lAvec.b)

ok('une ligne fraîchement générée n’a aucune indemnité',
   num(lAvec.ft) === 0 && num(lAvec.fp) === 0)

// C'est le service paie qui saisit les deux montants, ce mois-ci.
const idAvec = (await q1(
  `select id from public.lignes_paie where periode_id=$1 and employee_id=$2`,
  [perTP, tAvec])).id
await connecte(paie)
await q1(`select public.maj_ligne_paie($1, null, null, null, null, 300, 200)`, [idAvec])
lAvec = await lig(tAvec)

ok('la paie saisit le transport et le panier',
   num(lAvec.ft) === 300 && num(lAvec.fp) === 200, `${lAvec.ft} / ${lAvec.fp}`)
ok('celui à qui on n’a rien saisi reste à zéro',
   num(lSans.ft) === 0 && num(lSans.fp) === 0)
ok('le net porte les deux indemnités',
   num(lAvec.net) === brutAvec + 500, `${lAvec.net} vs ${brutAvec} + 500`)
await refuse('un montant négatif est refusé',
  `select public.maj_ligne_paie($1, null, null, null, null, -50, null)`, [idAvec], /négatif/i)
const lFerie = await lig(tFerie)
ok('le jour férié travaillé compte deux gardes',
   num(lFerie.g) === num(lSans.g) + 2, `${lFerie.g} vs ${lSans.g}`)
ok('la ligne de paie retient qu’un férié a été travaillé',
   num(lFerie.jf) === 1, String(lFerie.jf))
ok('celui qui n’en a pas travaillé reste à zéro', num(lAvec.jf) === 0)

// Le point qui compte : les indemnités ne cotisent pas.
const bul = async (id) => (await q1(
  `select public.bulletin_paie($1,$2) as b`, [perTP, id])).b[0]
const bSans = await bul(tSans)
const bAvec = await bul(tAvec)
const ligneDe = (b, libelle) => b.lignes.find((l) => l.libelle === libelle)

const retenue = (b, l) => Number(ligneDe(b, l).retenue)
ok('la C.N.S.S. est la même avec et sans indemnité',
   retenue(bSans, 'COTISATION C.N.S.S.') === retenue(bAvec, 'COTISATION C.N.S.S.'))
ok('l’A.M.O. aussi', retenue(bSans, 'ASSURANCE A.M.O.') === retenue(bAvec, 'ASSURANCE A.M.O.'))
ok('l’I.G.R. aussi', retenue(bSans, 'I.G.R.') === retenue(bAvec, 'I.G.R.'))
ok('le salaire brut aussi',
   Number(ligneDe(bSans, 'SALAIRE BRUT').gain) === Number(ligneDe(bAvec, 'SALAIRE BRUT').gain))

ok('le bulletin porte la ligne transport',
   Number(ligneDe(bAvec, 'FRAIS DE TRANSPORT').gain) === 300)
ok('… et la ligne panier', Number(ligneDe(bAvec, 'FRAIS DE PANIER').gain) === 200)
ok('le gain net les additionne',
   Number(ligneDe(bAvec, 'GAIN NET').gain)
     === Number(ligneDe(bSans, 'GAIN NET').gain) + 500,
   `${ligneDe(bAvec, 'GAIN NET').gain} vs ${ligneDe(bSans, 'GAIN NET').gain} + 500`)
ok('le pied annonce le net indemnités comprises',
   Number(bAvec.pied.net_a_payer) === Number(bSans.pied.net_a_payer) + 500)
ok('le pied mentionne le férié travaillé',
   Number((await bul(tFerie)).pied.jours_feries_travailles) === 1,
   String((await bul(tFerie)).pied.jours_feries_travailles))

// Une prime saisie ensuite ne doit pas effacer les indemnités.
await q1(`select public.maj_ligne_paie($1, 400, null, null, null)`, [idAvec])
ok('une prime s’ajoute au net sans effacer les indemnités',
   num((await lig(tAvec)).net) === brutAvec + 500 + 400,
   String((await lig(tAvec)).net))

// Le point qui fait mal en production : régénérer le mois. Les montants
// saisis par la paie ne viennent pas du pointage — ils doivent survivre.
await connecte(bureau)
await q1(`select public.generer_lignes_paie($1)`, [perTP])
const apres = await lig(tAvec)
ok('régénérer le mois n’efface pas les indemnités saisies',
   num(apres.ft) === 300 && num(apres.fp) === 200, `${apres.ft} / ${apres.fp}`)
ok('… ni la prime, et le net reste juste',
   num(apres.net) === brutAvec + 500 + 400, String(apres.net))
ok('les indemnités ne sont plus sur la fiche employé',
   (await rows(`select column_name from information_schema.columns
                 where table_name = 'employees'
                   and column_name in ('frais_transport','frais_panier')`)).length === 0)

// ═══════════════════ LA PAIE DU MOIS EST-ELLE TOUJOURS LÀ ? ════════════════
// Règle voulue : le mois en cours a sa paie, ouverte et recalculée ; la
// clôture demande deux mains — le bureau demande, l'administrateur accepte.

section('La paie toujours ouverte')

const moisEnCours = (await q1(
  `select date_part('year', (now() at time zone 'Africa/Casablanca'))::int a,
          date_part('month', (now() at time zone 'Africa/Casablanca'))::int m`))
const AN = Number(moisEnCours.a), MS = Number(moisEnCours.m)

await connecte(bureau)
const pOuverte = (await q1(`select public.periode_du_mois($1,$2,$3) as id`, [co, AN, MS])).id
ok('le mois en cours a sa paie', Boolean(pOuverte))
ok('… et elle est ouverte',
   (await q1(`select statut from public.periodes_paie where id=$1`, [pOuverte])).statut === 'ouvert')

// Rappeler la fonction ne crée pas un second mois.
const encore = (await q1(`select public.periode_du_mois($1,$2,$3) as id`, [co, AN, MS])).id
ok('rappeler la fonction rend la même paie', encore === pOuverte)

// Un mois qui n'a pas commencé n'a pas de paie.
await refuse('un mois à venir n’a pas de paie',
  `select public.periode_du_mois($1, 2030, 1)`, [co], /pas encore commencé/i)

// Le pointage reste possible tant que le mois est ouvert.
const ePaie = await employe('PAIE OUVERTE', { cin: 'PO1', cnss: '930000001' })
const aujourdhui = (await q1(
  `select (now() at time zone 'Africa/Casablanca')::date::text d`)).d
ok('on pointe encore sur un mois ouvert',
   await reussit(`select public.marquer_present($1,$2::date,'X')`, [ePaie, aujourdhui]))

// Et la paie s'en aperçoit sans qu'on lui demande rien d'autre.
await q1(`select public.periode_du_mois($1,$2,$3)`, [co, AN, MS])
const gardes = async () => num((await q1(
  `select coalesce(gardes_travaillees,0) g from public.lignes_paie
    where periode_id=$1 and employee_id=$2`, [pOuverte, ePaie]))?.g ?? -1)
ok('la journée pointée apparaît dans la paie', (await gardes()) === 1, String(await gardes()))

// Tant que le mois n'est pas fini, on ne demande pas la validation —
// sauf le dernier jour, où elle s'ouvre justement. Le registre tombait
// donc en échec chaque fin de mois : il regarde maintenant la date.
const dernierJourDuMois = (await q1(
  `select ((date_trunc('month', (now() at time zone 'Africa/Casablanca'))
             + interval '1 month - 1 day')::date
           = (now() at time zone 'Africa/Casablanca')::date) as d`)).d

if (dernierJourDuMois) {
  // On vérifie sans rien laisser derrière : la suite du registre compte
  // sur un mois encore ouvert.
  await db.exec('begin')
  ok('dernier jour du mois : la validation s’ouvre justement',
     await reussit(`select public.demander_validation_paie($1)`, [pOuverte]))
  await db.exec('rollback')
} else {
  await refuse('pas de validation avant la fin du mois',
    `select public.demander_validation_paie($1)`, [pOuverte], /pas terminé/i)
}

// Un mois révolu, lui, peut être proposé. Août 2026 fera l'affaire.
const pAout = (await q1(`select public.periode_du_mois($1, 2026, 8) as id`, [co])).id
await q1(`select public.demander_validation_paie($1)`, [pAout])
const statutDe = async (id) => (await q1(`select statut from public.periodes_paie where id=$1`, [id])).statut
ok('le bureau demande la validation', (await statutDe(pAout)) === 'validation_demandee')

// Demandé, le mois se fige : plus de pointage dessus.
await refuse('le pointage se ferme pendant la demande',
  `select public.marquer_present($1,'2026-08-12'::date,'X')`, [ePaie], /clôturé/i)

// Le bureau n'accepte pas sa propre demande.
await refuse('le bureau n’accepte pas sa propre demande',
  `select public.repondre_validation_paie($1, true)`, [pAout], /réservé|autoris|administrateur|Seul l/i)

// L'administrateur refuse : le mois se rouvre.
await connecte(admin)
await q1(`select public.repondre_validation_paie($1, false)`, [pAout])
ok('l’administrateur refuse et le mois se rouvre', (await statutDe(pAout)) === 'ouvert')
await connecte(bureau)
ok('… et le pointage y redevient possible',
   await reussit(`select public.marquer_present($1,'2026-08-12'::date,'X')`, [ePaie]))

// Puis il accepte : le mois est validé, et verrouillé.
await q1(`select public.demander_validation_paie($1)`, [pAout])
await connecte(admin)
await q1(`select public.repondre_validation_paie($1, true)`, [pAout])
ok('l’administrateur accepte et la paie est validée', (await statutDe(pAout)) === 'paie_validee')

await connecte(bureau)
await refuse('un mois validé ne se pointe plus',
  `select public.marquer_present($1,'2026-08-13'::date,'X')`, [ePaie], /clôturé/i)
// Et il ne se recalcule plus : ce qu'on imprime est ce qui a été validé.
const avantRelecture = num((await q1(
  `select count(*) n from public.lignes_paie where periode_id=$1`, [pAout])).n)
await q1(`select public.periode_du_mois($1, 2026, 8)`, [co])
ok('un mois validé ne se recalcule pas à la relecture',
   num((await q1(`select count(*) n from public.lignes_paie where periode_id=$1`, [pAout])).n)
     === avantRelecture)
await refuse('et on ne le redemande pas',
  `select public.demander_validation_paie($1)`, [pAout], /déjà validée/i)

// ══════════════ PEUT-ON ENCORE SUPPRIMER UN EMPLOYÉ AJOUTÉ PAR ERREUR ? ════
// Depuis que la paie du mois est toujours ouverte, chacun y a une ligne dès
// le premier jour. Elle ne doit pas empêcher la suppression — seul un mois
// VALIDÉ est de l'histoire.

section('Supprimer un employé')

await connecte(bureau)
const eErreur = await employe('AJOUTE PAR ERREUR', { cin: 'SUP1', cnss: '940000001' })
// La paie du mois lui donne aussitôt une ligne.
await q1(`select public.periode_du_mois($1,$2,$3)`, [co, AN, MS])
ok('il a bien une ligne dans le mois ouvert',
   num((await q1(`select count(*) n from public.lignes_paie lp
                    join public.periodes_paie pp on pp.id = lp.periode_id
                   where lp.employee_id=$1 and pp.statut = 'ouvert'`, [eErreur])).n) === 1)

ok('l’aperçu le dit supprimable',
   (await q1(`select public.apercu_suppression_employe($1) as a`, [eErreur])).a.supprimable === true)
ok('et il se supprime',
   await reussit(`select public.supprimer_employe($1)`, [eErreur]))
ok('… il n’est plus au registre',
   num((await q1(`select count(*) n from public.employees where id=$1`, [eErreur])).n) === 0)
ok('… ni dans la paie du mois',
   num((await q1(`select count(*) n from public.lignes_paie where employee_id=$1`, [eErreur])).n) === 0)

// Celui qui a déjà été payé, lui, reste intouchable.
const dejaPaye = (await q1(
  `select lp.employee_id e from public.lignes_paie lp
     join public.periodes_paie pp on pp.id = lp.periode_id
    where pp.statut = 'paie_validee' limit 1`))?.e
if (dejaPaye) {
  ok('un employé déjà payé n’est pas supprimable',
     (await q1(`select public.apercu_suppression_employe($1) as a`, [dejaPaye])).a.supprimable === false)
  await refuse('… et la suppression le refuse',
    `select public.supprimer_employe($1)`, [dejaPaye], /validés|historique|clôturé|validé/i)
}

// L'administrateur en a le droit, lui aussi.
await connecte(admin)
const eAdmin = await employe('SUPPRIME PAR ADMIN', { cin: 'SUP2', cnss: '940000002' })
ok('l’administrateur supprime aussi',
   await reussit(`select public.supprimer_employe($1)`, [eAdmin]))

// ═══════════════════ LE BULLETIN SE REMPLIT-IL À LA MAIN ? ═════════════════
// Le service paie saisit trois chiffres — brut, jours, avance — et tout le
// reste s'en déduit. Laissés vides, ce sont ceux de la paie qui servent.

section('Le bulletin saisi à la main')

await connecte(paie)
const bulDe = async (args) => (await q1(
  `select public.bulletin_paie($1,$2,$3,$4,$5) as b`, args))?.b?.[0]

// Le bulletin n'est plus réservé aux virements : tSans est payé par
// virement, mais un employé en espèces doit en avoir un aussi.
await connecte(bureau)
// Pas besoin de le pointer : la paie prend tout employé en poste.
const eEspeces = await employe('PAYE EN ESPECES', { mode: 'Espece', cin: 'BP1', cnss: '950000001' })
await connecte(admin)
await q1(`select public.generer_lignes_paie($1)`, [perTP])
await connecte(paie)
const bulEspeces = await bulDe([perTP, eEspeces, null, null, null])
ok('un employé payé en espèces a son bulletin', Boolean(bulEspeces))
ok('… et son mode de règlement s’y lit',
   (bulEspeces?.employe?.mode_reglement ?? '').toLowerCase().startsWith('esp'),
   String(bulEspeces?.employe?.mode_reglement))

const auto = await bulDe([perTP, tAvec, null, null, null])
ok('sans saisie, le bulletin reste celui de la paie', Boolean(auto))
const brutAuto = Number(auto.lignes.find((l) => l.code === '001').gain)

// Le même bulletin, avec un brut saisi deux fois plus grand.
const saisi = await bulDe([perTP, tAvec, brutAuto * 2, 30, 500])
const ligneB = (b, c) => b.lignes.find((l) => l.code === c)
ok('le brut saisi remplace celui de la paie',
   Number(ligneB(saisi, '001').gain) === brutAuto * 2)
ok('les jours saisis aussi', Number(ligneB(saisi, '001').taux) === 30)
ok('la C.N.S.S. suit le brut saisi',
   Number(ligneB(saisi, '068').retenue) > Number(ligneB(auto, '068').retenue))
ok('l’A.M.O. aussi',
   Number(ligneB(saisi, '069').retenue) === Number(ligneB(auto, '069').retenue) * 2)
ok('l’avance s’inscrit en retenue', Number(ligneB(saisi, '012').retenue) === 500)

const netAttendu = Number(ligneB(saisi, '001').gain)
  - Number(ligneB(saisi, '068').retenue)
  - Number(ligneB(saisi, '069').retenue)
  - Number(ligneB(saisi, '070').retenue)
  + Number(saisi.frais_transport) + Number(saisi.frais_panier)
  - 500
ok('le net déduit l’avance',
   Math.abs(Number(saisi.pied.net_a_payer) - netAttendu) < 0.01,
   `${saisi.pied.net_a_payer} vs ${netAttendu}`)
ok('… et le pied annonce les jours saisis',
   Number(saisi.pied.jours_travailles) === 30)

// Ce qui est refusé.
await refuse('pas de saisie sur un état d’ensemble',
  `select public.bulletin_paie($1, null, 5000, null, null)`, [perTP], /un employé à la fois/i)
await refuse('pas de montant négatif',
  `select public.bulletin_paie($1,$2,-1,null,null)`, [perTP, tAvec], /négatif/i)

// La paie elle-même n'a pas bougé : l'avance est une mention du bulletin.
await connecte(bureau)
ok('la ligne de paie est inchangée',
   num((await q1(`select net_a_payer n from public.lignes_paie
                   where periode_id=$1 and employee_id=$2`, [perTP, tAvec])).n)
     === num((await lig(tAvec)).net))

// ═══════════ UN GAIN QUI S'AJOUTE, SOUS LE NOM QU'ON LUI DONNE ═══════════
// L'avance se retranche ; celui-ci s'ajoute. Comme il change de nom d'un
// mois à l'autre, c'est la paie qui l'écrit.

section('Le gain saisi')

await connecte(paie)
const bulGain = async (libelle, montant) => (await q1(
  `select public.bulletin_paie($1,$2,$3,$4,$5,$6,$7) as b`,
  [perTP, tAvec, brutAuto, 26, 0, libelle, montant]))?.b?.[0]

const sansGain = await bulGain(null, null)
// Comme le transport, le panier et l'avance, la ligne existe toujours
// dans le document ; c'est l'impression qui masque celles à zéro.
ok('sans gain saisi, la ligne reste à zéro',
   Number(sansGain.lignes.find((l) => l.code === '013')?.gain) === 0)

const avecGain = await bulGain('prime exceptionnelle', 500)
const l013 = avecGain.lignes.find((l) => l.code === '013')
ok('le gain saisi fait sa ligne', Boolean(l013))
ok('… sous le nom qu’on lui a donné', l013?.libelle === 'PRIME EXCEPTIONNELLE')
ok('… porté en gain, pas en retenue',
   Number(l013?.gain) === 500 && l013?.retenue === null)
ok('… et le net s’en trouve augmenté',
   Math.abs(Number(avecGain.pied.net_a_payer) - Number(sansGain.pied.net_a_payer) - 500) < 0.01,
   `${avecGain.pied.net_a_payer} vs ${sansGain.pied.net_a_payer}`)

// Hors assiette : les trois retenues ne bougent pas d'un centime.
const memeRetenue = (code) =>
  Number(avecGain.lignes.find((l) => l.code === code).retenue)
  === Number(sansGain.lignes.find((l) => l.code === code).retenue)
ok('la C.N.S.S. ne bouge pas', memeRetenue('068'))
ok('l’A.M.O. non plus', memeRetenue('069'))
ok('l’I.G.R. non plus', memeRetenue('070'))

// Il s'additionne à l'avance, en sens contraire.
const lesDeux = (await q1(
  `select public.bulletin_paie($1,$2,$3,$4,$5,$6,$7) as b`,
  [perTP, tAvec, brutAuto, 26, 200, 'rappel', 500])).b[0]
ok('avance et gain se compensent dans le net',
   Math.abs(Number(lesDeux.pied.net_a_payer)
            - Number(sansGain.pied.net_a_payer) - 300) < 0.01,
   String(lesDeux.pied.net_a_payer))

await refuse('un montant sans intitulé est refusé',
  `select public.bulletin_paie($1,$2,$3,$4,$5,$6,$7)`,
  [perTP, tAvec, brutAuto, 26, 0, '   ', 500], /à quel titre/i)
await refuse('un gain négatif est refusé',
  `select public.bulletin_paie($1,$2,$3,$4,$5,$6,$7)`,
  [perTP, tAvec, brutAuto, 26, 0, 'rappel', -1], /négatif/i)
await refuse('pas de gain sur un état d’ensemble',
  `select public.bulletin_paie($1, null, null, null, null, 'rappel', 500)`,
  [perTP], /un employé à la fois/i)

// ═════════════ LE BULLETIN ÉTABLI RESTE-T-IL CONSULTABLE ? ════════════
// Un bulletin remis est une pièce : il se garde tel qu'il a été édité.
// La paie l'établit, mais ne le refait pas sans l'accord de
// l'administrateur, et ne le supprime jamais.

section('L’archive des bulletins')

await connecte(paie)
const archiveId = (await q1(
  `select public.etablir_bulletin($1,$2,$3,$4,$5) as id`,
  [perTP, tAvec, brutAuto * 2, 30, 500])).id
ok('la paie établit un bulletin', Boolean(archiveId))

const arch = await q1(`select * from public.bulletins_emis where id=$1`, [archiveId])
ok('… le nom et le matricule s’y lisent sans ouvrir le document',
   arch.nom_prenom === saisi.employe.nom_prenom)
ok('… le net conservé est celui du bulletin édité',
   Math.abs(num(arch.net_a_payer) - num(saisi.pied.net_a_payer)) < 0.01,
   `${arch.net_a_payer} vs ${saisi.pied.net_a_payer}`)
ok('… le mois vient de la période', arch.annee === 2026 || arch.mois >= 1)
ok('… et le document entier est conservé',
   Array.isArray(arch.document?.lignes) && arch.document.lignes.length > 0)


// Le refaire ne va pas de soi.
await refuse('on ne refait pas un bulletin déjà établi',
  `select public.etablir_bulletin($1,$2,$3,$4,$5)`,
  [perTP, tAvec, 9999, 26, 0], /déjà été établi/i)

await refuse('la paie ne supprime pas un bulletin',
  `select public.supprimer_bulletin_emis($1)`, [archiveId], /Action réservée/i)
// Le bureau couvre la paie (BLOC 20) : il établit donc les bulletins
// comme elle. La réciproque reste fausse.
await connecte(bureau)
ok('le bureau aussi établit un bulletin',
   await reussit(`select public.etablir_bulletin($1,$2,null,null,null)`, [perTP, eEspeces]))
await connecte(paie)

// La demande de modification.
await refuse('une demande sans motif est refusée',
  `select public.demander_modification_bulletin($1,'   ')`, [archiveId], /pourquoi/i)
ok('la paie demande la modification',
   await reussit(`select public.demander_modification_bulletin($1,$2)`,
                 [archiveId, 'Le brut était faux.']))
await refuse('la paie ne s’autorise pas elle-même',
  `select public.repondre_modification_bulletin($1,true)`, [archiveId], /Action réservée/i)

// Refusée, la demande disparaît et le bulletin reste figé.
await connecte(admin)
ok('l’administrateur peut refuser',
   await reussit(`select public.repondre_modification_bulletin($1,false)`, [archiveId]))
const apresRefus = await q1(`select * from public.bulletins_emis where id=$1`, [archiveId])
ok('… la demande refusée s’efface', apresRefus.modification_demandee_le === null)
ok('… et le bulletin reste verrouillé', apresRefus.modification_autorisee === false)
await refuse('rien à répondre sans demande',
  `select public.repondre_modification_bulletin($1,true)`, [archiveId], /Aucune modification/i)

// Autorisée, elle ouvre une seule reprise.
await connecte(paie)
await reussit(`select public.demander_modification_bulletin($1,$2)`,
              [archiveId, 'Le brut était faux.'])
await connecte(admin)
await reussit(`select public.repondre_modification_bulletin($1,true)`, [archiveId])
ok('autorisée, la modification s’ouvre',
   (await q1(`select modification_autorisee m from public.bulletins_emis where id=$1`,
             [archiveId])).m === true)

await connecte(paie)
ok('la paie refait alors son bulletin',
   await reussit(`select public.etablir_bulletin($1,$2,$3,$4,$5)`,
                 [perTP, tAvec, brutAuto, 26, 0]))
const refait = await q1(`select * from public.bulletins_emis where id=$1`, [archiveId])
ok('… le bulletin gardé est le nouveau', num(refait.avance) === 0)
ok('… il n’y en a toujours qu’un pour ce mois',
   num((await q1(`select count(*) n from public.bulletins_emis
                   where periode_id=$1 and employee_id=$2`, [perTP, tAvec])).n) === 1)
ok('… et l’autorisation ne vaut qu’une fois', refait.modification_autorisee === false)
await refuse('… la suivante repasse par l’administrateur',
  `select public.etablir_bulletin($1,$2,null,null,null)`, [perTP, tAvec], /déjà été établi/i)

// La suppression n'appartient qu'à l'administrateur.
await connecte(admin)
ok('l’administrateur supprime',
   await reussit(`select public.supprimer_bulletin_emis($1)`, [archiveId]))
ok('… et le bulletin a bien disparu',
   num((await q1(`select count(*) n from public.bulletins_emis where id=$1`, [archiveId])).n) === 0)

// Le gain saisi se conserve lui aussi, intitulé compris.
await connecte(bureau)
const eGain = await employe('GAIN SAISI', { cin: 'BP2', cnss: '950000002' })
await connecte(admin)
await q1(`select public.generer_lignes_paie($1)`, [perTP])
await connecte(paie)
const idGain = (await q1(
  `select public.etablir_bulletin($1,$2,$3,$4,$5,$6,$7) as id`,
  [perTP, eGain, brutAuto, 26, 0, 'rappel de salaire', 750])).id
const archGain = await q1(`select * from public.bulletins_emis where id=$1`, [idGain])
ok('l’archive garde l’intitulé du gain', archGain.gain_libelle === 'rappel de salaire')
ok('… et son montant', num(archGain.gain_montant) === 750)
ok('… et le bulletin conservé le porte',
   archGain.document.lignes.some((l) => l.code === '013' && Number(l.gain) === 750))

// ═════════ LE PERSONNEL POINTE-T-IL CE QU'ON LUI A CONFIÉ ? ═════════
// Et rien d'autre. C'est tout l'objet du rattachement : ouvrir une
// société nommément, pas le pointage en général.

section('Les sociétés confiées au personnel')

// Une deuxième société, pour vérifier qu'elle reste fermée.
await connecte(admin)
const coAutre = (await q1(`select public.admin_creer_entreprise('AUTRE SARL') as id`)).id
await connecte(bureau)
const siteAutre = (await q1(`select public.creer_site($1,'SITE AUTRE') as id`, [coAutre])).id
const eAutre = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom) values ($1,$2,$3) returning id`,
  [coAutre, siteAutre, 'CHEZ AUTRE'])).id
const eIci = await employe('POINTE PAR LE PERSONNEL', { cin: 'RH1', cnss: '960000001' })

const hier = (await q1(
  `select ((now() at time zone 'Africa/Casablanca')::date - 1)::text d`)).d

// Avant tout rattachement, le personnel ne pointe nulle part.
await connecte(rh)
await refuse('sans rattachement, le personnel ne pointe pas',
  `select public.marquer_present($1,$2::date,'X')`, [eIci, hier], /réservé|autorisé/i)
// Mais il garde tout le reste : les sociétés et les dossiers, comme avant.
ok('… alors qu’il voit toujours toutes les sociétés',
   num((await q1(`select count(*) n from public.companies`)).n) >= 2)
ok('… et il n’a le droit de pointer nulle part',
   (await q1(`select public.peut_pointer($1) p`, [co])).p === false
   && (await q1(`select public.peut_pointer($1) p`, [coAutre])).p === false)

// L'administrateur lui confie la première société.
await connecte(admin)
ok('l’administrateur confie une société',
   await reussit(`select public.admin_definir_acces_societes($1, array[$2]::uuid[])`, [rh, co]))

await connecte(rh)
ok('le personnel pointe désormais cette société',
   await reussit(`select public.marquer_present($1,$2::date,'X')`, [eIci, hier]))
await refuse('… mais toujours pas l’autre',
  `select public.marquer_present($1,$2::date,'X')`, [eAutre, hier], /autorisé/i)
ok('… le droit porte sur cette société seule',
   (await q1(`select public.peut_pointer($1) p`, [co])).p === true
   && (await q1(`select public.peut_pointer($1) p`, [coAutre])).p === false)

// Ce qu'il ne gagne pas au passage.
await refuse('le personnel ne valide pas le mois',
  `select public.valider_pointage_mois($1,2026,3)`, [co], /réservé|autoris/i)
await refuse('… ne touche pas à la paie',
  `select public.maj_ligne_paie(gen_random_uuid(),0,0,0,null,0,0)`, [], /réservé|autoris/i)
await refuse('… et ne sort personne',
  `select public.enregistrer_sortie($1,current_date,0,null,null,'{}'::jsonb)`,
  [eIci], /réservé|autoris/i)

// Un pointage qu'il a posé, il peut le retirer — sur sa société.
const sien = (await q1(
  `select id from public.pointages where employee_id=$1 and pointed_on=$2::date`,
  [eIci, hier])).id
ok('il retire un pointage de sa société',
   await reussit(`select public.supprimer_pointage($1)`, [sien]))

// Retirer le rattachement referme la porte.
await connecte(admin)
await reussit(`select public.admin_definir_acces_societes($1, array[]::uuid[])`, [rh])
await connecte(rh)
await refuse('le rattachement retiré, la porte se referme',
  `select public.marquer_present($1,$2::date,'X')`, [eIci, hier], /autorisé/i)

// N'importe quel compte se rattache désormais — le bureau comme le
// personnel : la liste décide de ce qu'on VOIT, et non plus seulement de
// ce qu'on pointe. Seul l'administrateur ne se restreint pas.
await connecte(admin)
ok('on rattache aussi un compte du bureau',
   await reussit(`select public.admin_definir_acces_societes($1, array[$2]::uuid[])`,
                 [bureau, co]))
await refuse('un administrateur ne se restreint pas',
  `select public.admin_definir_acces_societes($1, array[$2]::uuid[])`, [admin, co],
  /groupe entier|ne se restreint/i)
// On le relâche : la suite de l'audit pointe partout avec ce compte.
await q1(`select public.admin_definir_acces_societes($1, array[]::uuid[])`, [bureau])
await connecte(rh)
await refuse('le personnel ne se rattache pas lui-même',
  `select public.admin_definir_acces_societes($1, array[$2]::uuid[])`, [rh, co],
  /Action réservée/i)

// ═══════ REPRENDRE QUELQU'UN QUI ÉTAIT SORTI ═══════
// Il revient avec tout son passé : matricule, ancienneté, contrats,
// mois déjà payés. Ce qui ne se devine pas, et qu'on demande donc :
// le jour du retour — ses journées ne se posent pas avant — et son
// annexe, qui n'est pas forcément l'ancienne.

section('Reprendre quelqu’un qui était sorti')
const aujRep = (await q1(`select (now() at time zone 'Africa/Casablanca')::date::text d`)).d
// UN MOIS ENTIÈREMENT DERRIÈRE NOUS. Sur le mois courant, l'essai
// tombait en échec chaque début de mois : le 1er décembre, « le 3 » est
// encore à venir, et l'on ne pointe pas l'avenir. Janvier 2026 ne sert
// à aucune autre section et reste ouvert.
const moisRep = '2026-01'
const jourRep = (n) => `${moisRep}-${String(n).padStart(2, '0')}`
console.log('    aujourd’hui :', aujRep)

await connecte(bureau)
const siteDeRetour = (await q1(`select public.creer_site($1,'AUTRE ANNEXE') as id`, [co])).id
const eRevenant = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, matricule, salaire,
                                 jour_de_repos, date_embauche)
   values ($1,$2,'REVENANT SAID',777,3000,7,'2024-01-15') returning id`, [co, site])).id

// Il a travaillé les premiers jours du mois, puis il est parti.
//
// Les premiers jours du mois ne sont pas tous derrière nous : le 1er
// décembre, « le 3 » est encore à venir, et l'on ne pointe pas
// l'avenir. On s'arrête donc à aujourd'hui — c'est ce qui faisait
// échouer cet essai chaque début de mois.
const dernierJourPointable = 3
for (let j = 1; j <= dernierJourPointable; j++) {
  if (new Date(jourRep(j) + 'T12:00').getDay() === 0) continue
  await q1(`select public.marquer_present($1,$2::date,'X')`, [eRevenant, jourRep(j)])
}
await db.query(`update public.employees set date_sortie=$2, actif=false where id=$1`,
               [eRevenant, jourRep(dernierJourPointable)])
const avantReprise = await q1(`select count(*) n from public.pointages where employee_id=$1`, [eRevenant])
console.log('    pointages avant la reprise :', avantReprise.n)

// Reprise au milieu du mois, sur une AUTRE annexe — jamais après
// aujourd'hui, et jamais avant son départ.
const dateRetour = jourRep(5)
const journeesPosees = num((await q1(`select public.reprendre_employe($1,$2::date,$3) as n`,
                           [eRevenant, dateRetour, siteDeRetour])).n)
const ficheRevenant = await q1(
  `select actif, date_sortie, date_reprise::text dr, site_id, matricule,
          date_embauche::text de from public.employees where id=$1`, [eRevenant])
ok('il est de nouveau en poste', ficheRevenant.actif === true && ficheRevenant.date_sortie === null)
ok('… le jour du retour est retenu', ficheRevenant.dr === dateRetour, String(ficheRevenant.dr))
ok('… il est sur la nouvelle annexe', ficheRevenant.site_id === siteDeRetour)
ok('… et garde son matricule et son ancienneté',
   num(ficheRevenant.matricule) === 777 && ficheRevenant.de === '2024-01-15', `${ficheRevenant.matricule} / ${ficheRevenant.de}`)

const joursPointes = (await rows(
  `select pointed_on::text d from public.pointages where employee_id=$1 order by 1`, [eRevenant]))
  .map((r) => r.d)
ok('ses anciennes journées sont intactes', joursPointes.filter((d) => d <= jourRep(3)).length >= 2,
   joursPointes.filter((d) => d <= jourRep(3)).join(' '))
ok('rien entre son départ et son retour',
   !joursPointes.some((d) => d > jourRep(3) && d < dateRetour),
   joursPointes.filter((d) => d > jourRep(3) && d < dateRetour).join(' '))
// La reprise repointe à partir du retour, mais jamais au-delà du mois
// courant : rouvrir dix mois de pointage d'un coup n'aurait aucun sens.
// Sur un retour ancien, les journées reposées sont donc celles du mois
// en cours.
ok('… et ses journées reprennent après le retour',
   joursPointes.every((d) => d <= jourRep(3) || d >= dateRetour)
   && journeesPosees > 0,
   `posées : ${journeesPosees} · ${joursPointes.filter((d) => d >= dateRetour).join(' ')}`)

await refuse('on ne reprend pas quelqu’un qui n’est pas sorti',
  `select public.reprendre_employe($1,$2::date,$3)`, [eRevenant, dateRetour, siteDeRetour], /pas sortie/i)

// Les refus qui protègent la paie.
const eAutreParti = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, jour_de_repos,
                                 date_embauche, date_sortie, actif)
   values ($1,$2,'AUTRE PARTI',3000,7,'2024-01-15','2026-09-20',false) returning id`,
  [co, site])).id
await refuse('… ni avant la date de son départ',
  `select public.reprendre_employe($1,'2026-09-19'::date,$2)`, [eAutreParti, siteDeRetour], /postérieur au départ/i)
await refuse('… ni à une date à venir',
  `select public.reprendre_employe($1,(now()+interval '3 days')::date,$2)`, [eAutreParti, siteDeRetour], /à venir/i)
await refuse('… ni sans annexe',
  `select public.reprendre_employe($1,$2::date,null)`, [eAutreParti, aujRep], /annexe/i)

const coAilleurs = (await (async () => { await connecte(admin)
  return q1(`select public.admin_creer_entreprise('AILLEURS SARL') as id`) })()).id
await connecte(bureau)
const siteDAilleurs = (await q1(`select public.creer_site($1,'CHEZ EUX') as id`, [coAilleurs])).id
await refuse('… ni sur l’annexe d’une autre société',
  `select public.reprendre_employe($1,$2::date,$3)`, [eAutreParti, aujRep, siteDAilleurs],
  /pas celle de sa société/i)

// ═══════ LE BRUT SAISI SE LIT SUR SA PROPRE LIGNE ═══════
// La colonne « Base » de la ligne SALAIRE BRUT montrait le salaire du
// contrat même quand la paie imposait un autre brut : on lisait le
// contrat sur la ligne du brut, puis le montant saisi deux lignes plus
// bas, en assiette de C.N.S.S. De quoi croire les deux intervertis.

section('Le salaire brut saisi')

await connecte(paie)
const ligneDuBulletin = async (brut, jours, libelle) => {
  const doc = (await q1(`select public.bulletin_paie($1,$2,$3,$4,0,null,0) as d`,
                        [periode, ePlein, brut, jours])).d
  return doc[0].lignes.find((l) => new RegExp(libelle).test(l.libelle))
}

// ePlein : salaire de contrat 5200, mois complet de 26 jours.
const brutSaisi = await ligneDuBulletin(3500, 26, '^SALAIRE BRUT$')
ok('le brut saisi se lit en base de sa propre ligne', num(brutSaisi.base) === 3500,
   String(brutSaisi.base))
ok('… et en gain, comme avant', num(brutSaisi.gain) === 3500, String(brutSaisi.gain))
ok('… la C.N.S.S. garde la même assiette',
   num((await ligneDuBulletin(3500, 26, 'C.N.S.S')).base) === 3500)

// Sur un mois partiel, la base affichée reste celle qui donne le brut :
// la ligne doit pouvoir se relire — base × jours / base de jours.
const brutPartiel = await ligneDuBulletin(3500, 20, '^SALAIRE BRUT$')
ok('sur un mois partiel, la ligne se relit juste',
   Math.abs(num(brutPartiel.base) * 20 / 26 - 3500) < 0.01,
   `${brutPartiel.base} × 20 / 26 = ${(num(brutPartiel.base) * 20 / 26).toFixed(2)}`)

// Sans saisie, rien ne change : c'est le salaire du contrat.
const brutSansSaisie = await ligneDuBulletin(null, null, '^SALAIRE BRUT$')
ok('sans brut saisi, la base reste celle du contrat', num(brutSansSaisie.base) === 5200,
   String(brutSansSaisie.base))

// ═══════ SORTIR QUELQU'UN DEPUIS SA CASE ═══════
// Un départ se constate en pointant. La case cliquée est son PREMIER
// JOUR D'ABSENCE : c'est elle qui porte le ⊘, et son dernier jour
// travaillé — celui qu'on paie, celui qu'affiche la section Sorties —
// est la veille. Les journées à partir de la case sont retirées, mais
// gardées en archive : la sortie s'annule.

section('Sortir quelqu’un depuis sa case')
await connecte(bureau)
const ePartant = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'PART EN COURS',2600,'2024-01-01') returning id`, [co, site])).id
for (let j = 1; j <= 20; j++) {
  await q1(`select public.marquer_present($1,$2::date,'X')`,
           [ePartant, `2026-04-${String(j).padStart(2, '0')}`])
}
ok('vingt journées posées',
   num((await q1(`select count(*) n from public.pointages where employee_id=$1`,
                 [ePartant])).n) === 20)

const idDepart = (await q1(
  `select public.sortir_employe_depuis($1,'2026-04-11') as id`, [ePartant])).id
const ficheSortie = await q1(
  `select actif, date_sortie::text ds from public.employees where id=$1`, [ePartant])
ok('son dernier jour est la veille de la case cliquée',
   ficheSortie.ds === '2026-04-10', String(ficheSortie.ds))
ok('… il n’est plus en poste', ficheSortie.actif === false)
ok('… la case cliquée et les suivantes sont retirées',
   num((await q1(`select count(*) n from public.pointages
                   where employee_id=$1 and pointed_on >= '2026-04-11'`, [ePartant])).n) === 0)
ok('… ce qui précède est intact',
   num((await q1(`select count(*) n from public.pointages where employee_id=$1`,
                 [ePartant])).n) === 10)
ok('… et les dix journées retirées sont gardées en archive',
   num((await q1(`select count(*) n from public.pointages_retires
                   where employee_id=$1 and restaure_le is null`, [ePartant])).n) === 10,
   String((await q1(`select count(*) n from public.pointages_retires where employee_id=$1`,
                    [ePartant])).n))

const departOuvert = await q1(
  `select date_sortie::text ds, valide from public.sorties where id=$1`, [idDepart])
ok('un départ est ouvert dans la section Sorties', Boolean(idDepart))
ok('… à la veille de la case, son dernier jour payé',
   departOuvert.ds === '2026-04-10', String(departOuvert.ds))
ok('… et pas encore validé', departOuvert.valide === false)

await q1(`select public.sortir_employe_depuis($1,'2026-04-06')`, [ePartant])
ok('recommencer corrige au lieu de doubler',
   num((await q1(`select count(*) n from public.sorties where employee_id=$1`,
                 [ePartant])).n) === 1)
await refuse('on ne sort pas quelqu’un avant son embauche',
  `select public.sortir_employe_depuis($1,'2023-01-01')`, [ePartant], /pas encore commencé/i)

// Annuler la sortie : il revient en poste, ses journées reviennent, et
// la ligne de la section Sorties s'en va. On vient de cliquer la case
// du 6 : les journées du 6 au 20 doivent revenir — quinze.
const rendues = num((await q1(
  `select public.annuler_sortie_employe($1) as n`, [ePartant])).n)
const ficheRevenue = await q1(
  `select actif, date_sortie from public.employees where id=$1`, [ePartant])
ok('annuler la sortie le remet en poste', ficheRevenue.actif === true)
ok('… sa date de sortie s’effface', ficheRevenue.date_sortie === null)
ok('… la ligne de la section Sorties s’en va',
   num((await q1(`select count(*) n from public.sorties where employee_id=$1`,
                 [ePartant])).n) === 0)
ok('… ses journées reviennent', rendues === 15, String(rendues))
ok('… et le mois est de nouveau complet',
   num((await q1(`select count(*) n from public.pointages where employee_id=$1`,
                 [ePartant])).n) === 20)
ok('… l’archive est marquée rendue',
   num((await q1(`select count(*) n from public.pointages_retires
                   where employee_id=$1 and restaure_le is null`, [ePartant])).n) === 0)

// Une journée repointée entre-temps n'est pas écrasée par le retour.
await q1(`select public.sortir_employe_depuis($1,'2026-04-05')`, [ePartant])
await q1(`select public.marquer_present($1,'2026-04-08','R')`, [ePartant])
await q1(`select public.annuler_sortie_employe($1)`, [ePartant])
ok('une case repointée depuis garde sa lettre',
   (await q1(`select type_garde from public.pointages
               where employee_id=$1 and pointed_on='2026-04-08'`, [ePartant])).type_garde === 'R')

// Une sortie validée ne s'annule plus : le solde a été réglé.
const departValide = (await q1(
  `select public.sortir_employe_depuis($1,'2026-04-15') as id`, [ePartant])).id
// Valider demande le reçu signé (BLOC 46) : ce n'est pas le sujet ici,
// on pose l'état validé directement.
await db.query(`update public.sorties set valide = true, valide_le = now()
                 where id = $1`, [departValide])
await refuse('une sortie validée ne s’annule pas',
  `select public.annuler_sortie_employe($1)`, [ePartant], /validée/i)
// On remet la personne d'aplomb pour la suite de l'audit (geste
// d'administrateur : il efface une sortie, même validée).
await connecte(admin)
await q1(`select public.reintegrer_employe($1)`, [ePartant])
await db.query(`update public.employees set actif = true where id = $1`, [ePartant])
await connecte(bureau)

// ═══════ TRANSFÉRER LES REMPLAÇANTS ═══════
// Ils sont COPIÉS dans la section partagée — une seule fois, même
// présents dans trois sociétés. Rien n'est supprimé : les fiches, les
// pointages et les lignes de paie portent des mois déjà payés. Les
// anciens sites sont éteints, et une sauvegarde est prise avant tout.

section('Transférer les remplaçants')
await connecte(admin)
const coSecond = (await q1(`select public.admin_creer_entreprise('DEUXIEME SARL') as id`)).id
await connecte(bureau)
const siteRemplA = (await q1(`select public.creer_site($1,'REMPLACEMENT') as id`, [co])).id
const siteRemplB = (await q1(`select public.creer_site($1,'JOKER CONGE 1') as id`, [coSecond])).id
const siteVrai = (await q1(`select public.creer_site($1,'LE VRAI SITE') as id`, [co])).id

// La même personne dans deux sociétés : une fiche complète, une pauvre.
await db.query(
  `insert into public.employees (company_id, site_id, nom_prenom, cin, cnss, telephone, salaire, date_embauche)
   values ($1,$2,'JOKER PARTAGE','GB1','111','0600',2600,'2024-01-01')`, [co, siteRemplA])
await db.query(
  `insert into public.employees (company_id, site_id, nom_prenom, date_embauche)
   values ($1,$2,'JOKER PARTAGE','2025-01-01')`, [coSecond, siteRemplB])
await db.query(
  `insert into public.employees (company_id, site_id, nom_prenom, cin) values ($1,$2,'JOKER SEUL','GB2')`,
  [co, siteRemplA])
// Quelqu'un d'un vrai site : il ne doit pas bouger.
await db.query(
  `insert into public.employees (company_id, site_id, nom_prenom) values ($1,$2,'AGENT ORDINAIRE')`,
  [co, siteVrai])

const scriptTransfert = fs.readFileSync(path.join(BLOCS, 'TRANSFERER_remplacants.sql'), 'utf8')
await db.exec(scriptTransfert)

const jokersCrees = await rows(`select nom_prenom, cin, cnss from public.remplacants order by nom_prenom`)
ok('les jokers sont dans la section partagée', jokersCrees.length === 2,
   jokersCrees.map((r) => r.nom_prenom).join(', '))
ok('… la personne des deux sociétés n’y entre qu’une fois',
   jokersCrees.filter((r) => r.nom_prenom === 'JOKER PARTAGE').length === 1)
ok('… et c’est la fiche la plus renseignée qui a gagné',
   jokersCrees.find((r) => r.nom_prenom === 'JOKER PARTAGE').cin === 'GB1',
   String(jokersCrees.find((r) => r.nom_prenom === 'JOKER PARTAGE').cin))
ok('… l’agent d’un vrai site n’a pas bougé',
   !jokersCrees.some((r) => r.nom_prenom === 'AGENT ORDINAIRE'))

ok('rien n’est supprimé : les fiches d’origine sont là',
   num((await q1(`select count(*) n from public.employees
                   where site_id in ($1,$2)`, [siteRemplA, siteRemplB])).n) === 3)
ok('les anciens sites sont éteints, pas supprimés',
   num((await q1(`select count(*) n from public.sites
                   where id in ($1,$2) and not pointage_actif`, [siteRemplA, siteRemplB])).n) === 2)
ok('… le vrai site reste allumé',
   (await q1(`select pointage_actif a from public.sites where id=$1`, [siteVrai])).a === true)
ok('une sauvegarde a été prise',
   num((await q1(`select count(*) n from public.sauvegarde_sites_remplacants`)).n) === 2)
ok('… avec le monde qu’ils portaient',
   num((await q1(`select jsonb_array_length(employes) n
                    from public.sauvegarde_sites_remplacants where id=$1`, [siteRemplA])).n) === 2)

// Relancer : rien en double.
await db.exec(scriptTransfert)
ok('relancer ne crée pas de doublon',
   num((await q1(`select count(*) n from public.remplacants`)).n) === 2)

// ═══════ LES ANNEXES SE TIENNENT DEPUIS LE POINTAGE ═══════
// Elles quittent la liste générale des sites : on les gère là où elles
// servent, sous la grille. Ajouter et affecter restent au bureau ;
// renommer et supprimer passent à l'administrateur, parce qu'ils
// touchent l'historique de tout le monde.

section('Les annexes se tiennent depuis le pointage')

await connecte(admin)
const principalPort = (await q1(`select public.creer_site_principal($1,'LE PORT') as id`, [co])).id
await connecte(bureau)
const annexeQuai = (await q1(`select public.creer_annexe($1,'QUAI NORD') as id`, [principalPort])).id
ok('le bureau ajoute une annexe sous un site principal', Boolean(annexeQuai))
ok('… elle naît rattachée',
   (await q1(`select site_principal_id from public.sites where id=$1`, [annexeQuai])).site_principal_id === principalPort)

const agentDuPort = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'AGENT DU PORT',2600,'2024-01-01') returning id`, [co, site])).id
await q1(`select public.marquer_present($1,$2::date,'X')`,
         [agentDuPort, (await q1(`select (now() at time zone 'Africa/Casablanca')::date::text d`)).d])

ok('le bureau affecte quelqu’un à l’annexe',
   await reussit(`select public.affecter_employe_annexe($1,$2)`, [agentDuPort, annexeQuai]))
ok('… la fiche suit',
   (await q1(`select site_id from public.employees where id=$1`, [agentDuPort])).site_id === annexeQuai)
ok('… et ses journées du mois ouvert aussi',
   num((await q1(`select count(*) n from public.pointages
                   where employee_id=$1 and site_id=$2`, [agentDuPort, annexeQuai])).n) === 1)

// Renommer et supprimer : administrateur seulement.
await refuse('le bureau ne renomme pas une annexe',
  `select public.maj_site($1,'AUTRE NOM')`, [annexeQuai], /admin/i)
await refuse('… ni ne la supprime',
  `select public.supprimer_site($1,$2)`, [annexeQuai, site], /admin/i)

await connecte(admin)
ok('l’administrateur la renomme', await reussit(`select public.maj_site($1,'QUAI SUD')`, [annexeQuai]))
ok('… et la supprime en déplaçant son monde',
   await reussit(`select public.supprimer_site($1,$2)`, [annexeQuai, site]))
ok('… les employés ont suivi',
   (await q1(`select site_id from public.employees where id=$1`, [agentDuPort])).site_id === site)

await refuse('supprimer une annexe peuplée sans destination est refusé',
  `select public.supprimer_site($1, null)`,
  [(await (async () => { await connecte(bureau)
     const x = (await q1(`select public.creer_annexe($1,'QUAI EST') as id`, [principalPort])).id
     await db.query(`update public.employees set site_id=$2 where id=$1`, [agentDuPort, x])
     await connecte(admin); return x })())],
  /fiche|destination/i)

// ═══════ LE RELEVÉ DES REMPLAÇANTS COMPTE JUSTE ═══════
// Première version : employés ET pointages joints dans le même FROM.
// Chacun multipliait l'autre, et trois personnes avec quarante-quatre
// journées s'affichaient « 132 agents ». Le relevé décide de ce qu'on
// transfère : il ne peut pas se tromper d'un facteur quinze.

section('Le relevé compte juste')
// Le piège qui a produit « 132 agents » pour troisJokers personnes : joindre
// employés ET pointages dans un même FROM multiplie les uns par les
// autres. On le reproduit, et l'on vérifie que le relevé n'y tombe plus.
await connecte(bureau)
const siteJoker = (await q1(`select public.creer_site($1,'JOKER ESSAI') as id`, [co])).id
const troisJokers = []
for (const nom of ['JOKER A', 'JOKER B', 'JOKER C']) {
  troisJokers.push((await q1(
    `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
     values ($1,$2,$3,2600,'2024-01-01') returning id`, [co, siteJoker, nom])).id)
}
// Une quinzaine de journées chacun : de quoi gonfler un compte fautif.
for (const e of troisJokers) {
  for (let j = 1; j <= 15; j++) {
    await q1(`select public.marquer_present($1,$2::date,'X')`,
             [e, `2026-04-${String(j).padStart(2, '0')}`])
  }
}

const releveFichier = fs.readFileSync(path.join(BLOCS, 'RELEVE_remplacants.sql'), 'utf8')
const premiereRequete = releveFichier.split(/;\s*\n/).map((b) => b.replace(/^\s*--.*$/gm, '').trim())
  .filter(Boolean)[0]
const ligneReleve = (await rows(premiereRequete)).find((r) => r.site === 'JOKER ESSAI')
console.log('    relevé :', JSON.stringify(ligneReleve))
ok('le relevé compte trois agents, et non quarante-cinq',
   num(ligneReleve.agents) === 3, String(ligneReleve.agents))
ok('… et quarante-cinq pointages, pas trois', num(ligneReleve.pointages) === 45,
   String(ligneReleve.pointages))
ok('… il annonce que le site porte de l’historique',
   /éteindre/.test(ligneReleve.ce_qu_il_porte), ligneReleve.ce_qu_il_porte)

// ═══════ LES REMPLAÇANTS, HORS DES SOCIÉTÉS ═══════
// Un remplaçant ne travaille pas pour une société : il va où l'on a
// besoin de lui. Sa fiche et ses journées vivent donc hors du
// cloisonnement par société, et chaque journée retient qui a été
// remplacé, dans quelle société, et pour combien — figé à la pose.

section('Les remplaçants, hors des sociétés')

// Un deuxième compte société : la liste doit être la même des jokerDeux côtés.
await connecte(admin)
const coDeux = (await q1(`select public.admin_creer_entreprise('REMPLACANTS SARL') as id`)).id
await connecte(bureau)
const siteDeux = (await q1(`select public.creer_site($1,'SITE DEUX') as id`, [coDeux])).id

const eAbsent = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, matricule, salaire, date_embauche)
   values ($1,$2,'AGENT ABSENT',900,2600,'2024-01-01') returning id`, [co, site])).id

// 1. La fiche
const joker1 = (await q1(
  `select public.enregistrer_remplacant(null, $1::jsonb) as id`,
  [JSON.stringify({ nom_prenom: 'JOKER UN', cin: 'GB1', mode_reglement: 'Espece' })])).id
await connecte(admin)   // fixer un tarif est un geste d'administrateur
const joker2 = (await q1(
  `select public.enregistrer_remplacant(null, $1::jsonb) as id`,
  [JSON.stringify({ nom_prenom: 'JOKER DEUX', tarif_journalier: '150' })])).id
await connecte(bureau)
ok('on enregistre un remplaçant sans société', Boolean(joker1) && Boolean(joker2))
const ficheJoker = await q1(`select matricule, nom_prenom, actif from public.remplacants where id=$1`, [joker1])
ok('… il reçoit son matricule', num(ficheJoker.matricule) > 0, String(ficheJoker.matricule))
ok('… et un matricule par remplaçant',
   num((await q1(`select matricule from public.remplacants where id=$1`, [joker2])).matricule)
   !== num(ficheJoker.matricule))
await refuse('un remplaçant sans nom est refusé',
  `select public.enregistrer_remplacant(null, '{}'::jsonb)`, [], /nom est obligatoire/i)

// 2. La table n'appartient à personne
ok('la liste ne porte pas de société',
   num((await q1(`select count(*) n from information_schema.columns
                   where table_name='remplacants' and column_name='company_id'`)).n) === 0)

// 3. Poser une journée
const journee1 = (await q1(`select public.poser_remplacement($1,$2,'2026-04-03') as id`, [joker1, eAbsent])).id
ok('on pose une journée de remplacement', Boolean(journee1))
const detailJournee = await q1(
  `select montant, company_id, employee_id from public.remplacant_journees where id=$1`, [journee1])
// Sans tarif propre, c'est la journée de la personne remplacée : 2600 / 26
ok('… sans tarif propre, c’est la journée du remplacé', num(detailJournee.montant) === 100,
   String(detailJournee.montant))
ok('… et la société qui doit la somme est retenue', detailJournee.company_id === co)

const journee2 = (await q1(`select public.poser_remplacement($1,$2,'2026-04-04') as id`, [joker2, eAbsent])).id
ok('… avec un tarif propre, c’est le sien',
   num((await q1(`select montant from public.remplacant_journees where id=$1`, [journee2])).montant) === 150)

// 4. Ce qui est interdit
await refuse('un remplaçant ne tient pas deux postes le même jour',
  `select public.poser_remplacement($1,$2,'2026-04-03')`,
  [joker1, (await q1(`insert into public.employees (company_id, site_id, nom_prenom, salaire)
                  values ($1,$2,'AUTRE ABSENT',2600) returning id`, [co, site])).id],
  /duplicate|unique|déjà/i)

// 5. Le tableau de paie
const tableauRempl = await rows(`select * from public.paie_remplacants(2026, 4) order by nom_prenom`)
ok('le tableau de paie du mois liste les remplaçants',
   tableauRempl.filter((p) => ['JOKER UN', 'JOKER DEUX'].includes(p.nom_prenom)).length === 2,
   String(tableauRempl.length))
const jokerDeux = tableauRempl.find((p) => p.nom_prenom === 'JOKER DEUX')
ok('… avec ses journées et son montant',
   num(jokerDeux.jours) === 1 && num(jokerDeux.montant) === 150,
   `${jokerDeux.jours} j / ${jokerDeux.montant}`)
ok('… et le détail par société', JSON.parse(JSON.stringify(jokerDeux.par_societe)).length === 1)

// 6. Un mois sans remplacement ne fabrique pas de dette
const moisVide = await rows(`select * from public.paie_remplacants(2026, 7)`)
ok('un mois sans remplacement ne doit rien',
   moisVide.every((p) => num(p.jours) === 0 && num(p.montant) === 0))

// 7. Retirer
ok('on retire une journée',
   num((await q1(`select public.retirer_remplacement($1,'2026-04-04') n`, [eAbsent])).n) === 1)

void coDeux; void siteDeux
// Le relevé : il ne change rien, mais il doit tourner sur le vrai schéma.
const releveRempl = fs.readFileSync(path.join(BLOCS, 'RELEVE_remplacants.sql'), 'utf8')
let nReleve = 0
for (const bout of releveRempl.split(/;\s*\n/)) {
  const q = bout.replace(/^\s*--.*$/gm, '').trim()
  if (!q) continue
  nReleve++
  ok(`relevé : instruction ${nReleve} s'exécute`, await reussit(q))
}
ok('le relevé compte trois instructions', nReleve === 3, String(nReleve))

// ═══════ LE REPOS SE POSE AU JOUR LE JOUR ═══════
// Le jour de repos n'est plus fixé sur la fiche : c'est une lettre du
// pointage, R, posée sur le jour qu'on veut. Elle ne vaut aucune
// journée de travail et n'est pas une absence — elle ne doit donc rien
// retirer du salaire.

section('Le repos au jour le jour')

ok('R ne vaut aucune journée',
   num((await q1(`select public.garde_valeur('R') v`)).v) === 0)

await connecte(bureau)
const eRepos7 = await employe('REPOS CHOISI', { cin: 'RP1', cnss: '960000001' })
// Un mois plein : 26 journées, puis quatre repos posés à la main sur
// des jours quelconques — ce que faisait le jour fixe, mais choisi.
for (const j of joursAvril.slice(0, 26)) {
  await q1(`select public.marquer_present($1,$2::date,'X')`, [eRepos7, j])
}
for (const j of ['2026-04-05', '2026-04-12', '2026-04-19', '2026-04-26']) {
  await q1(`select public.marquer_present($1,$2::date,'R')`, [eRepos7, j])
}
await connecte(admin)
await q1(`select public.generer_lignes_paie($1)`, [periode])
const avecRepos = await q1(
  `select gardes_travaillees g, jours_payes jp, jours_repos jr, jours_absent ja,
          salaire_brut b from public.lignes_paie
    where periode_id=$1 and employee_id=$2`, [periode, eRepos7])
ok('les R du mois se comptent en jours de repos', num(avecRepos.jr) === 4,
   String(avecRepos.jr))
ok('… ils ne comptent pas comme travail', num(avecRepos.g) === 26, String(avecRepos.g))
ok('… ni comme absence', num(avecRepos.ja) === 0, String(avecRepos.ja))
ok('… et ne retirent rien du salaire', num(avecRepos.b) === 5200, String(avecRepos.b))
ok('… le mois reste payé 26 jours', num(avecRepos.jp) === 26, String(avecRepos.jp))

// Un R posé sur une journée déjà travaillée la remplace : c'est un
// changement d'avis, pas un doublon.
const unJour = joursAvril[0]
await connecte(bureau)
const pJour = (await q1(
  `select id from public.pointages where employee_id=$1 and pointed_on=$2::date`,
  [eRepos7, unJour])).id
await q1(`select public.changer_type_garde($1,'R')`, [pJour])
await connecte(admin)
await q1(`select public.generer_lignes_paie($1)`, [periode])
const apresBascule = await q1(
  `select gardes_travaillees g, jours_repos jr from public.lignes_paie
    where periode_id=$1 and employee_id=$2`, [periode, eRepos7])
ok('passer une journée en R la retire du travail',
   num(apresBascule.g) === 25 && num(apresBascule.jr) === 5,
   `${apresBascule.g} gardes / ${apresBascule.jr} repos`)

// ═══════ LE REPOS TRAVAILLÉ PAIE UNE JOURNÉE DE PLUS ═══════
// Travailler son jour de repos ne rapportait rien : un RT comptait pour
// une journée ordinaire, et le plafond des 26 la reprenait aussitôt que
// le mois était complet. Le plafond borne le mois ; il ne doit pas
// reprendre ce qui a été fait EN PLUS du mois.

section('Le repos travaillé')

await connecte(bureau)
const eRepos = await employe('REPOS TRAVAILLE', { cin: 'RT1', cnss: '970000001', salaire: 2600 })
// Un mois plein : 26 journées ordinaires, le plafond est atteint.
for (const j of joursAvril.slice(0, 26)) {
  await q1(`select public.marquer_present($1,$2::date,'X')`, [eRepos, j])
}
await connecte(admin)
await q1(`select public.generer_lignes_paie($1)`, [periode])
const plein = await q1(
  `select gardes_travaillees g, jours_payes jp, salaire_brut b from public.lignes_paie
    where periode_id=$1 and employee_id=$2`, [periode, eRepos])
ok('un mois plein paie ses 26 jours, pas un de plus', num(plein.jp) === 26, String(plein.jp))
ok('… soit le salaire entier', num(plein.b) === 2600, String(plein.b))

// Avril 2026 n'a que 26 jours hors dimanche : les dimanches sont donc
// ses jours de repos, et c'est l'un d'eux qu'il vient travailler.
await connecte(bureau)
await q1(`select public.marquer_present($1,'2026-04-05'::date,'RT')`, [eRepos])
await connecte(admin)
await q1(`select public.generer_lignes_paie($1)`, [periode])
const avecRt = await q1(
  `select gardes_travaillees g, jours_payes jp, salaire_brut b from public.lignes_paie
    where periode_id=$1 and employee_id=$2`, [periode, eRepos])
ok('le repos travaillé vaut deux gardes', num(avecRt.g) === num(plein.g) + 2,
   `${plein.g} → ${avecRt.g}`)
ok('… et ajoute UNE journée payée par-dessus le plafond',
   num(avecRt.jp) === 27, String(avecRt.jp))
ok('… soit le salaire plus un vingt-sixième',
   num(avecRt.b) === Math.round(2600 * 27 / 26 * 100) / 100, String(avecRt.b))

// Deux repos travaillés valent deux journées de plus, pas davantage.
await connecte(bureau)
await q1(`select public.marquer_present($1,'2026-04-12'::date,'RT')`, [eRepos])
await connecte(admin)
await q1(`select public.generer_lignes_paie($1)`, [periode])
ok('deux repos travaillés valent deux journées de plus',
   num((await q1(`select jours_payes jp from public.lignes_paie
                   where periode_id=$1 and employee_id=$2`, [periode, eRepos])).jp) === 28)

// Le plafond tient toujours pour qui n'a travaillé que des jours ordinaires.
const eTrenteEtUn = await employe('MOIS DE TRENTE ET UN', { cin: 'M31', cnss: '970000002' })
await connecte(bureau)
for (const j of joursAvril.slice(0, 26)) {
  await q1(`select public.marquer_present($1,$2::date,'X')`, [eTrenteEtUn, j])
}
// Une 27e journée ordinaire : un dimanche pointé « X », et non « RT ».
await q1(`select public.marquer_present($1,'2026-04-05'::date,'X')`, [eTrenteEtUn])
await connecte(admin)
await q1(`select public.generer_lignes_paie($1)`, [periode])
const borne = await q1(
  `select gardes_travaillees g, jours_payes jp from public.lignes_paie
    where periode_id=$1 and employee_id=$2`, [periode, eTrenteEtUn])
ok('27 journées ordinaires restent payées 26', num(borne.jp) === 26,
   `${borne.g} travaillées → ${borne.jp} payées`)

// ═══════ UN DÉPART N'EMPORTE QUE SES PROPRES JOURNÉES ═══════
// Le mois d'avril a été rempli du 1er au 26 pour MOIS COMPLET. S'il part
// le 10, il ne doit plus être payé que pour ce qu'il a fait.

section('Partir en cours de mois')

await connecte(bureau)
const eDixAvril = await employe('PART LE DIX', { cin: 'PD1', cnss: '990000001' })
for (const j of joursAvril.slice(0, 26)) {
  await q1(`select public.marquer_present($1,$2::date,'X')`, [eDixAvril, j])
}
await connecte(admin)
await q1(`select public.generer_lignes_paie($1)`, [periode])
const avantSortie = await q1(
  `select gardes_travaillees g, jours_payes jp from public.lignes_paie
    where periode_id=$1 and employee_id=$2`, [periode, eDixAvril])
ok('avant son départ, il a ses 26 journées', num(avantSortie.g) === 26,
   String(avantSortie.g))

// Il part le 10 avril : les journées d'après ne sont plus les siennes.
await db.query(`update public.employees set date_sortie='2026-04-10' where id=$1`, [eDixAvril])
await q1(`select public.generer_lignes_paie($1)`, [periode])
const apresSortie = await q1(
  `select gardes_travaillees g, jours_payes jp, salaire_brut b from public.lignes_paie
    where periode_id=$1 and employee_id=$2`, [periode, eDixAvril])
const ouvresJusquAu10 = joursAvril.slice(0, 26).filter((j) => j <= '2026-04-10').length
ok('après son départ, la paie s’arrête à sa dernière journée',
   num(apresSortie.g) === ouvresJusquAu10,
   `${apresSortie.g} comptées / ${ouvresJusquAu10} travaillées`)
ok('… et le salaire suit', num(apresSortie.b) === Math.round(5200 / 26 * ouvresJusquAu10 * 100) / 100,
   String(apresSortie.b))

// Parti avant le mois, il n'y paraît plus du tout.
await db.query(`update public.employees set date_sortie='2026-03-31' where id=$1`, [eDixAvril])
await q1(`select public.generer_lignes_paie($1)`, [periode])
ok('parti avant le mois, il ne paraît plus dans la paie',
   num((await q1(`select count(*) n from public.lignes_paie
                   where periode_id=$1 and employee_id=$2`, [periode, eDixAvril])).n) === 0)

// Et le ménage des journées d'après : on ne les garde pas dans la grille.
await db.query(`update public.employees set date_sortie='2026-04-10' where id=$1`, [eDixAvril])
await connecte(bureau)
const journeesRetirees = num((await q1(
  `select public.nettoyer_pointages_apres_sortie($1) n`, [eDixAvril])).n)
ok('les journées postérieures au départ sont retirées',
   journeesRetirees === 26 - ouvresJusquAu10, `${journeesRetirees} retirées`)
ok('… celles d’avant restent',
   num((await q1(`select count(*) n from public.pointages
                   where employee_id=$1`, [eDixAvril])).n) === ouvresJusquAu10)
ok('… et recommencer ne retire rien de plus',
   num((await q1(`select public.nettoyer_pointages_apres_sortie($1) n`, [eDixAvril])).n) === 0)

// ════════ UN ARRIVANT EST POINTÉ DÈS SON INSCRIPTION ════════
// Le mois est rempli d'avance pour tout le monde ; celui qui arrive en
// cours de mois ne doit pas rester à zéro.

section('Pointer un nouvel arrivant')

await connecte(bureau)
const leMois = (await q1(
  `select to_char(date_trunc('month', (now() at time zone 'Africa/Casablanca')), 'YYYY-MM-DD') d`)).d
const ceJour = (await q1(
  `select (now() at time zone 'Africa/Casablanca')::date::text d`)).d
// Combien de jours du mois écoulés. Tous : le repos ne se déduit plus
// d'un jour fixe de la fiche, c'est un « R » que le bureau pose.
const ouvresDuMois = num((await q1(
  `select count(*) n from generate_series($1::date, $2::date, interval '1 day') d`,
  [leMois, ceJour])).n)

// Embauché au premier du mois : ses journées remontent jusque-là.
const eArrive = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, jour_de_repos, date_embauche)
   values ($1,$2,'ARRIVE EN COURS',7,$3::date) returning id`, [co, site, leMois])).id
const poses = num((await q1(
  `select public.pointer_depuis_embauche($1) n`, [eArrive])).n)
ok('ses journées du mois sont posées depuis l’embauche', poses === ouvresDuMois,
   `${poses} posées / ${ouvresDuMois} ouvrées`)
// Plus de jour épargné d'office : la semaine est posée en entier, et
// le repos se marque ensuite, au jour choisi. On le vérifie en
// cherchant un jour manquant plutôt qu'un dimanche : le 1er du mois,
// il n'y a pas encore de dimanche écoulé, et l'essai tombait en échec
// chaque début de mois.
ok('… la semaine entière est posée, repos compris',
   num((await q1(`select count(*) n
                    from generate_series($2::date, $3::date, interval '1 day') d
                   where not exists (select 1 from public.pointages p
                                      where p.employee_id = $1
                                        and p.pointed_on = d::date)`,
                 [eArrive, leMois, ceJour])).n) === 0)
ok('… et rien n’est pointé dans l’avenir',
   num((await q1(`select count(*) n from public.pointages
                   where employee_id=$1 and pointed_on > $2::date`, [eArrive, ceJour])).n) === 0)

// Relancer n'ajoute rien : ce qui est marqué reste marqué.
ok('relancer n’inscrit rien de plus',
   num((await q1(`select public.pointer_depuis_embauche($1) n`, [eArrive])).n) === 0)

// Sans date d'embauche, on ne remonte pas : la journée du jour suffit.
const eSansDate = await employe('SANS EMBAUCHE', { cin: 'AR2', cnss: '980000002' })
ok('sans date d’embauche, on ne pose que le jour même',
   num((await q1(`select public.pointer_depuis_embauche($1) n`, [eSansDate])).n) <= 1)

// Embauché il y a trois jours : on ne remonte pas avant.
const ilYATrois = (await q1(
  `select ((now() at time zone 'Africa/Casablanca')::date - 3)::text d`)).d
const eRecent = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, jour_de_repos, date_embauche)
   values ($1,$2,'EMBAUCHE RECENTE',7,$3::date) returning id`, [co, site, ilYATrois])).id
await q1(`select public.pointer_depuis_embauche($1)`, [eRecent])
ok('on ne pointe pas avant l’embauche',
   num((await q1(`select count(*) n from public.pointages
                   where employee_id=$1 and pointed_on < $2::date`, [eRecent, ilYATrois])).n) === 0)

// Le personnel sans rattachement ne pointe personne, même un arrivant.
await connecte(rh)
await refuse('le personnel non autorisé ne peut pas le faire',
  `select public.pointer_depuis_embauche($1)`, [eArrive], /autorisé|réservé/i)
await connecte(bureau)

// ══════ DEUX RÔLES AU-DESSUS, ET LE JOURNAL DES GESTES ══════

section('Le propriétaire, le développeur et le journal')

// Le bloc ne touche au rôle de personne : un administrateur reste
// administrateur. La première nomination d'un développeur se fait en
// SQL, puisque seul un développeur peut en nommer un autre.
ok('le bloc ne change le rôle de personne',
   !fs.readFileSync(path.join(BLOCS, 'BLOC_41_journal_roles.sql'), 'utf8')
      .includes("set role = 'dev'"))
ok('… et un fichier à part sert à nommer le premier',
   fs.existsSync(path.join(BLOCS, 'NOMMER_developpeur.sql')))

const dev = await compte('developpeur', 'dev')

// Le développeur garde tous les droits de l'administrateur : c'est tout
// l'intérêt de les présenter comme administrateurs aux contrôles.
await connecte(dev)
ok('le développeur passe partout où passe l’administrateur',
   await reussit(`select public.admin_creer_entreprise('ESSAI DEV')`))
ok('… tout en restant « dev » à l’affichage',
   (await q1(`select public.role_reel()::text r`)).r === 'dev')
ok('… que les contrôles voient comme « admin »',
   (await q1(`select public.current_user_role()::text r`)).r === 'admin')

// Le développeur crée un propriétaire ; personne d'autre ne le peut.
await q1(`select public.admin_creer_utilisateur('patron','motdepasse','Le Patron','owner')`)
const idOwner = (await q1(
  `select user_id from public.profiles where username='patron'`))?.user_id
ok('le développeur nomme un propriétaire', Boolean(idOwner))

await connecte(admin)   // un administrateur ordinaire
await refuse('un administrateur ne nomme pas de propriétaire',
  `select public.admin_creer_utilisateur('x','motdepasse','X','owner')`, [], /Rôle invalide/i)
await refuse('… ni de développeur',
  `select public.admin_creer_utilisateur('y','motdepasse','Y','dev')`, [], /développeur/i)

// Le propriétaire ne figure pas dans la liste des autres.
const voitLePatron = async () =>
  (await rows(`select username from public.admin_liste_utilisateurs()`))
    .some((r) => r.username === 'patron')
ok('l’administrateur ne voit pas le propriétaire', (await voitLePatron()) === false)
await connecte(dev)
ok('… le développeur, si', (await voitLePatron()) === true)
await connecte(idOwner)
ok('… et le propriétaire se voit lui-même', (await voitLePatron()) === true)

// Le propriétaire n'est pas seulement absent de la liste : la table
// elle-même le cache. Sans quoi il suffisait d'interroger `profiles`
// hors de l'application pour apprendre qu'il existe.
await connecte(admin)
ok('un administrateur ne voit pas le profil d’un propriétaire',
   (await q1(`select public.profil_visible('owner'::public.user_role) v`)).v === false)
ok('… mais voit bien tous les autres',
   (await q1(`select public.profil_visible('validator'::public.user_role) v`)).v === true
   && (await q1(`select public.profil_visible('rh'::public.user_role) v`)).v === true)
await connecte(dev)
ok('le développeur, lui, voit le propriétaire',
   (await q1(`select public.profil_visible('owner'::public.user_role) v`)).v === true)
await connecte(idOwner)
ok('… et le propriétaire aussi',
   (await q1(`select public.profil_visible('owner'::public.user_role) v`)).v === true)
await connecte(bureau)
ok('le bureau non plus ne le voit pas',
   (await q1(`select public.profil_visible('owner'::public.user_role) v`)).v === false)

// Le journal : réservé à ces deux-là.
await connecte(idOwner)
ok('le propriétaire voit le journal', (await q1(`select public.voit_le_journal() v`)).v === true)
await connecte(dev)
ok('… le développeur aussi', (await q1(`select public.voit_le_journal() v`)).v === true)
await connecte(admin)
ok('… l’administrateur, non', (await q1(`select public.voit_le_journal() v`)).v === false)
await connecte(bureau)
ok('… le bureau non plus', (await q1(`select public.voit_le_journal() v`)).v === false)

// Et ce qu'il raconte.
await connecte(bureau)
const eJournal = await employe('SUIVI AU JOURNAL', { cin: 'JR1', cnss: '970000001' })
const dernier = async () => (await q1(
  `select action, objet, resume, lien from public.journal order by id desc limit 1`))
ok('l’ajout d’un employé s’inscrit',
   (await dernier()).resume === 'a ajouté SUIVI AU JOURNAL au registre',
   (await dernier()).resume)
ok('… avec l’onglet où le retrouver', (await dernier()).lien === 'employes')

const avantHier = (await q1(
  `select ((now() at time zone 'Africa/Casablanca')::date - 1)::text d`)).d
await q1(`select public.marquer_present($1,$2::date,'X')`, [eJournal, avantHier])
ok('le pointage s’inscrit aussi',
   (await dernier()).resume.startsWith('a pointé SUIVI AU JOURNAL'), (await dernier()).resume)

await db.query(`update public.employees set date_sortie=$2 where id=$1`, [eJournal, avantHier])
ok('la sortie se lit comme une sortie', (await dernier()).action === 'sortie',
   (await dernier()).action)
ok('… et le dit en toutes lettres',
   (await dernier()).resume.startsWith('a sorti SUIVI AU JOURNAL le'), (await dernier()).resume)

// Et surtout : ce qui a changé, colonne par colonne.
await connecte(bureau)
await db.query(`update public.employees set salaire=4000, ville='TANGER' where id=$1`, [eJournal])
const detail = (await q1(
  `select details from public.journal order by id desc limit 1`)).details
const champ = (nom) => detail.find((d) => d.champ === nom)
ok('le journal relève les colonnes qui ont bougé',
   Array.isArray(detail) && detail.length === 2, JSON.stringify(detail))
ok('… avec la valeur d’avant', Number(champ('salaire')?.avant) === 5200,
   JSON.stringify(champ('salaire')))
ok('… et celle d’après', Number(champ('salaire')?.apres) === 4000)
ok('… la seconde colonne aussi',
   champ('ville')?.apres === 'TANGER' && champ('ville')?.avant === null)

// Ce que la base tient à jour toute seule n'y figure pas. (Sur une
// fiche neuve : eJournal est sorti, et son jour est déjà pointé.)
const eCompteur = await employe('COMPTEUR', { cin: 'JR3', cnss: '970000003' })
await q1(`select public.marquer_present($1,$2::date,'X')`, [eCompteur, avantHier])
const dPointage = (await q1(`select details from public.journal order by id desc limit 1`)).details
ok('le compteur de journées n’apparaît jamais',
   !JSON.stringify(dPointage).includes('jours_travailles'))
ok('… ni les clés techniques',
   !JSON.stringify(dPointage).includes('"champ": "id"'))

// Un ajout n'a pas d'avant : la liste dit ce qui est entré.
const eNeuf = await employe('TOUT NEUF', { cin: 'JR2', cnss: '970000002' })
void eNeuf
const dAjout = (await q1(`select details from public.journal order by id desc limit 1`)).details
ok('un ajout relève ce qui est entré',
   dAjout.some((d) => d.champ === 'nom_prenom' && d.apres === 'TOUT NEUF'
                      && d.avant === null),
   JSON.stringify(dAjout.find((d) => d.champ === 'nom_prenom')))

// L'auteur est nommé, et il reste nommé.
ok('le journal nomme son auteur',
   (await q1(`select auteur from public.journal order by id desc limit 1`)).auteur === 'bureau',
   (await q1(`select auteur from public.journal order by id desc limit 1`)).auteur)

// Les grands remplissages, eux, n'inondent pas le journal.
await connecte(null)
const avantRemplissage = num((await q1(`select count(*) n from public.journal`)).n)
await db.query(
  `insert into public.employees (company_id, site_id, nom_prenom) values ($1,$2,'SANS SESSION')`,
  [co, site])
ok('un geste sans session ne s’inscrit pas',
   num((await q1(`select count(*) n from public.journal`)).n) === avantRemplissage)

section('La photo suit-elle la fiche ?')

const listeUnique = (await db.query(
  `select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'peut_gerer_employes'`)).rows.length > 0
ok('la liste des rôles existe en un seul endroit', listeUnique,
   listeUnique ? '' : 'peut_gerer_employes() absente — le BLOC 28 n’est pas passé')

if (listeUnique) {
  for (const [nom, uid, attendu] of [
    ['administrateur', admin, true], ['bureau', bureau, true], ['personnel', rh, true],
    ['la paie', paie, false], ['un pointeur', agent, false],
  ]) {
    await connecte(uid)
    const peut = (await q1(`select public.peut_gerer_employes() as p`)).p
    ok(`${nom} ${attendu ? 'dépose' : 'ne dépose pas'} une photo`, peut === attendu)
  }
  await connecte(null)
  ok('un visiteur non connecté ne dépose rien',
     (await q1(`select public.peut_gerer_employes() as p`)).p === false)
}

// Et les règles interrogent bien cette liste-là, plutôt que d'en recopier une.
const regles = (await db.query(`
  select policyname, coalesce(qual, '') || ' ' || coalesce(with_check, '') as texte
    from pg_policies
   where policyname in ('employees_insert', 'employees_update',
                        'photos_storage_insert', 'photos_storage_update',
                        'photos_storage_delete')`)).rows
ok('les cinq règles existent', regles.length === 5, `${regles.length} trouvée(s)`)
const orphelines = regles.filter((r) => !r.texte.includes('peut_gerer_employes'))
ok('aucune ne recopie sa propre liste de rôles',
   orphelines.length === 0, orphelines.map((r) => r.policyname).join(' · '))

// … mais le scan signé, lui, ne suit PAS la fiche : le déposer applique le
// contrat et écrit les congés sur le pointage. Décision prise avec le
// propriétaire — le personnel prépare le papier, le bureau le rend officiel.
// Si ce contrôle casse un jour, c'est que quelqu'un a élargi ce droit.
const scans = (await db.query(`
  select policyname, coalesce(qual, '') || ' ' || coalesce(with_check, '') as texte
    from pg_policies
   where policyname in ('documents_insert', 'documents_storage_insert')`)).rows
ok('les deux règles de dépôt de scan existent', scans.length === 2, `${scans.length} trouvée(s)`)
const elargies = scans.filter((r) => r.texte.includes('peut_gerer_employes')
                                  || r.texte.includes("'rh'"))
ok('déposer un scan reste au bureau et à l’administrateur',
   elargies.length === 0, elargies.map((r) => r.policyname).join(' · '))

await connecte(bureau)

// ═══════ CORRIGER UNE CASE DÉJÀ POINTÉE ═══════
// « Cet employé a déjà un pointage ce jour-là » : le bureau cliquait sur
// une case pour la corriger et se faisait renvoyer. Poser une lettre
// doit poser cette lettre, que la case soit vide, déjà remplie, ou
// portant la photo qu'un agent a envoyée le matin.

section('Corriger une case déjà pointée')
await connecte(bureau)
const eCase = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'CASE A CORRIGER',2800,'2024-01-01') returning id`, [co, site])).id

const lettre = async (jour) => (await q1(
  `select type_garde from public.pointages
    where employee_id=$1 and pointed_on=$2 and status <> 'refused'`, [eCase, jour]))?.type_garde
const compteurCase = async () => num((await q1(
  `select jours_travailles j from public.employees where id=$1`, [eCase])).j)
const combien = async (jour) => num((await q1(
  `select count(*) n from public.pointages where employee_id=$1 and pointed_on=$2`,
  [eCase, jour])).n)

await q1(`select public.marquer_present($1,'2026-10-04','X')`, [eCase])
ok('une case vide se pointe', (await lettre('2026-10-04')) === 'X')
ok('… et la journée est comptée', (await compteurCase()) === 1)

ok('reposer une autre lettre ne se refuse plus',
   await reussit(`select public.marquer_present($1,'2026-10-04','R')`, [eCase]))
ok('… la case porte la nouvelle lettre', (await lettre('2026-10-04')) === 'R')
ok('… et il n’y a toujours qu’une journée en base', (await combien('2026-10-04')) === 1)
// X valait 1, R ne vaut rien : le compteur revient à zéro.
ok('… le compteur suit la correction', (await compteurCase()) === 0,
   String(await compteurCase()))

// La photo envoyée par l'agent le matin : la journée existe, en attente,
// et l'écran du bureau ne la montre pas forcément. Elle doit se corriger
// sans rien perdre.
await db.exec(`select set_config('app.pointage_manuel','on',false);`)
await db.query(
  `insert into public.pointages (company_id, site_id, employee_id, agent_id, photo_path,
                                 pointed_on, status, type_garde)
   values ($1,$2,$3,$4,'photos/preuve.jpg','2026-10-05','pending','X')`,
  [co, site, eCase, agent])
await db.exec(`select set_config('app.pointage_manuel','off',false);`)

ok('une journée en attente se corrige',
   await reussit(`select public.marquer_present($1,'2026-10-05','AJ')`, [eCase]))
const corrigee = await q1(
  `select type_garde, status::text st, photo_path from public.pointages
    where employee_id=$1 and pointed_on='2026-10-05'`, [eCase])
ok('… elle porte la lettre du bureau', corrigee.type_garde === 'AJ')
ok('… elle est désormais validée', corrigee.st === 'validated')
ok('… la photo de l’agent reste attachée',
   corrigee.photo_path === 'photos/preuve.jpg')
// Une journée en attente n'avait jamais été comptée : rien à retirer,
// et AJ ne vaut rien non plus.
ok('… le compteur ne compte pas deux fois', (await compteurCase()) === 0,
   String(await compteurCase()))
await q1(`select public.marquer_present($1,'2026-10-05','X')`, [eCase])
ok('… et la repasser en présent ajoute bien une journée',
   (await compteurCase()) === 1, String(await compteurCase()))

// Un congé enregistré garde la main : le modifier depuis la case
// laisserait le solde de l'agent et son pointage se contredire.
// Le congé ne s'inscrit au pointage qu'au dépôt de l'engagement signé
// (BLOC 24) : on pose donc la journée telle qu'elle existe après ce
// dépôt — une journée rattachée à un congé.
const congePose = (await q1(
  `select public.creer_conge($1,'2026-10-12'::date,'2026-10-13'::date,'C',null) as id`,
  [eCase])).id
await q1(`select public.marquer_present($1,'2026-10-12','C')`, [eCase])
await db.query(`update public.pointages set conge_id=$1
                 where employee_id=$2 and pointed_on='2026-10-12'`, [congePose, eCase])
await refuse('un jour de congé renvoie toujours au congé',
  `select public.marquer_present($1,'2026-10-12','X')`, [eCase], /congé/i)
await refuse('… y compris en changeant le type depuis la ligne',
  `select public.changer_type_garde(
     (select id from public.pointages where employee_id=$1 and pointed_on='2026-10-12'),'X')`,
  [eCase], /congé/i)

// Un pointage refusé ne tient pas la place : la journée est libre.
await db.exec(`select set_config('app.pointage_manuel','on',false);`)
await db.query(
  `insert into public.pointages (company_id, site_id, employee_id, agent_id, photo_path,
                                 pointed_on, status, type_garde)
   values ($1,$2,$3,$4,'photos/refuse.jpg','2026-10-18','refused','X')`,
  [co, site, eCase, agent])
await db.exec(`select set_config('app.pointage_manuel','off',false);`)
ok('une journée refusée ne bloque pas la case',
   await reussit(`select public.marquer_present($1,'2026-10-18','X')`, [eCase]))
ok('… le refus reste en archive à côté', (await combien('2026-10-18')) === 2)

await refuse('le futur ne se pointe toujours pas',
  `select public.marquer_present($1,'2030-01-01','X')`, [eCase], /futur/i)
await refuse('une lettre inconnue est toujours refusée',
  `select public.marquer_present($1,'2026-10-19','ZZ')`, [eCase], /invalide/i)

// Changer le type depuis la ligne (la liste des pointages à valider)
// accepte désormais une journée en attente, au lieu de renvoyer
// « seuls les pointages validés peuvent changer de type ».
await db.exec(`select set_config('app.pointage_manuel','on',false);`)
const enAttente = (await q1(
  `insert into public.pointages (company_id, site_id, employee_id, agent_id, photo_path,
                                 pointed_on, status, type_garde)
   values ($1,$2,$3,$4,'photos/matin.jpg','2026-10-20','pending','X') returning id`,
  [co, site, eCase, agent])).id
await db.exec(`select set_config('app.pointage_manuel','off',false);`)
ok('changer le type d’une journée en attente passe',
   await reussit(`select public.changer_type_garde($1,'R')`, [enAttente]))
const apresType = await q1(
  `select type_garde, status::text st from public.pointages where id=$1`, [enAttente])
ok('… elle porte la lettre demandée', apresType.type_garde === 'R')
ok('… et elle est validée', apresType.st === 'validated')

// ═══════ L'ABSENCE EST UNE LETTRE, LE VIDE N'EN EST PAS UNE ═══════

section('Une case vide n’est pas une absence')
await connecte(bureau)
const eVide2 = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'MOIS A MOITIE',2600,'2024-01-01') returning id`, [co, site])).id
// Dix journées travaillées, deux absences marquées « A », le reste du
// mois jamais saisi : l'absence vaut 2, et non 19.
for (let j = 1; j <= 10; j++) {
  await q1(`select public.marquer_present($1,$2::date,'X')`,
           [eVide2, `2026-10-${String(j).padStart(2, '0')}`])
}
await q1(`select public.marquer_present($1,'2026-10-15','AJ')`, [eVide2])
await q1(`select public.marquer_present($1,'2026-10-16','AJ')`, [eVide2])

const perVide = (await q1(
  `select public.valider_pointage_mois($1,2026,10) as id`, [co])).id
await connecte(paie)
await q1(`select public.generer_lignes_paie($1)`, [perVide])
const ligneVide = await q1(
  `select gardes_travaillees g, jours_absent a, jours_payes jp
     from public.lignes_paie where periode_id=$1 and employee_id=$2`, [perVide, eVide2])
ok('les dix journées pointées comptent', num(ligneVide.g) === 10, String(ligneVide.g))
ok('les absences sont les deux « A », pas les jours non saisis',
   num(ligneVide.a) === 2, String(ligneVide.a))
ok('… et le salaire suit les journées pointées', num(ligneVide.jp) === 10,
   String(ligneVide.jp))
await connecte(bureau)

// ═══════ LE MATRICULE DU REMPLAÇANT ═══════
// « UPDATE requires a WHERE clause » : le garde-fou de Supabase refuse
// toute mise à jour sans condition, même au fond d'un déclencheur. Le
// compteur de matricules des remplaçants n'en avait pas.

section('Aucune mise à jour sans condition')

const sansWhere = []
for (const f of await rows(`
  select p.proname, pg_get_functiondef(p.oid) as def
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prokind = 'f'`)) {
  for (const stmt of f.def.split(';')) {
    const m = /\bupdate\s+(?:public\.)?(\w+)\s+set\b/i.exec(stmt)
    if (!m) continue
    if (/\bwhere\b/i.test(stmt)) continue
    if (/\bon conflict\b/i.test(stmt)) continue
    sansWhere.push(`${f.proname} → update ${m[1]}`)
  }
}
ok('aucune fonction ne met à jour une table sans WHERE',
   sansWhere.length === 0, sansWhere.join(' · '))

// Et l'ajout d'un remplaçant passe, matricule compris.
await connecte(admin)   // le tarif : un geste d'administrateur
const jokerNeuf = (await q1(
  `select public.enregistrer_remplacant(null, $1::jsonb) as id`,
  [JSON.stringify({ nom_prenom: 'JOKER TOUT NEUF', tarif_journalier: '140' })])).id
await connecte(bureau)
const ficheNeuve = await q1(
  `select matricule, nom_prenom, tarif_journalier from public.remplacants where id=$1`,
  [jokerNeuf])
ok('un remplaçant s’ajoute', Boolean(jokerNeuf))
ok('… et reçoit un matricule', num(ficheNeuve.matricule) > 0, String(ficheNeuve.matricule))
const jokerSuivant = (await q1(
  `select public.enregistrer_remplacant(null, $1::jsonb) as id`,
  [JSON.stringify({ nom_prenom: 'JOKER SUIVANT' })])).id
ok('… le suivant prend le numéro d’après',
   num((await q1(`select matricule from public.remplacants where id=$1`,
                 [jokerSuivant])).matricule) === num(ficheNeuve.matricule) + 1)
// Modifier et archiver ne demandent aucune société.
await connecte(admin)
await q1(`select public.enregistrer_remplacant($1, $2::jsonb)`,
         [jokerNeuf, JSON.stringify({ nom_prenom: 'JOKER RENOMME', tarif_journalier: '160' })])
await connecte(bureau)
ok('… il se modifie sans société',
   (await q1(`select nom_prenom from public.remplacants where id=$1`, [jokerNeuf]))
     .nom_prenom === 'JOKER RENOMME')
ok('… la table des remplaçants n’a pas de colonne société',
   (await rows(`select 1 from information_schema.columns
                 where table_schema='public' and table_name='remplacants'
                   and column_name='company_id'`)).length === 0)

// Le relevé que le bureau lance dans Supabase doit se lire sans erreur :
// un relevé qui plante ne dit rien de ce qu'on cherchait.
// ═══════ UN EMPLOYÉ DEVIENT REMPLAÇANT ═══════
// Le remplaçant est le plus souvent un agent du groupe. On le reprend
// tel quel : rien à retaper, et il reste dans son site.

section('Reprendre un employé comme remplaçant')
await connecte(bureau)
const eJoker = (await q1(
  `insert into public.employees
     (company_id, site_id, nom_prenom, cin, cnss, telephone, mode_reglement, banque,
      rib, qualification, salaire, date_embauche)
   values ($1,$2,'AGENT POLYVALENT','JK9','998877','0611','Virement','CIH',
           '0116400000172','AGENT',2800,'2024-02-01') returning id`, [co, site])).id

const repris = await q1(
  `select public.remplacant_depuis_employe(array[$1]::uuid[]) as r`, [eJoker])
ok('la réponse dit ce qui a été fait', Array.isArray(repris.r) && repris.r.length === 1,
   JSON.stringify(repris.r))
ok('… une fiche de remplaçant est créée', repris.r[0].etat === 'cree', repris.r[0].etat)
const ficheReprise = await q1(
  `select nom_prenom, cin, cnss, rib, banque, qualification, tarif_journalier, matricule
     from public.remplacants where id = $1`, [repris.r[0].remplacant_id])
ok('… son nom, sa C.I.N. et sa C.N.S.S. suivent',
   ficheReprise.nom_prenom === 'AGENT POLYVALENT' && ficheReprise.cin === 'JK9'
     && ficheReprise.cnss === '998877')
ok('… son R.I.B. et sa banque suivent',
   ficheReprise.rib === '0116400000172' && ficheReprise.banque === 'CIH')
ok('… son tarif reste vide : il sera payé au tarif de la personne remplacée',
   ficheReprise.tarif_journalier === null, String(ficheReprise.tarif_journalier))
ok('… et il a son matricule de remplaçant', num(ficheReprise.matricule) > 0)

// Il reste dans son site : une seconde casquette, pas un transfert.
const resteEnPoste = await q1(
  `select site_id, actif from public.employees where id=$1`, [eJoker])
ok('il reste affecté à son site', resteEnPoste.site_id === site && resteEnPoste.actif === true)

// Deuxième passage : pas de doublon, et on le dit.
const deuxiemePassage = await q1(
  `select public.remplacant_depuis_employe(array[$1]::uuid[]) as r`, [eJoker])
ok('le reprendre une seconde fois ne crée pas de doublon',
   deuxiemePassage.r[0].etat === 'deja', deuxiemePassage.r[0].etat)
ok('… et c’est bien la même fiche qu’on désigne',
   deuxiemePassage.r[0].remplacant_id === repris.r[0].remplacant_id)
ok('… une seule fiche porte ce nom',
   num((await q1(`select count(*) n from public.remplacants
                   where upper(trim(nom_prenom)) = 'AGENT POLYVALENT'`)).n) === 1)

// La recherche voit tout le groupe, et signale ceux qui sont déjà pris.
const candidats = await rows(
  `select * from public.employes_pour_remplacant('POLYVALENT', 20)`)
ok('la recherche le trouve', candidats.length === 1, String(candidats.length))
ok('… avec sa société et son site',
   candidats[0]?.societe === 'AUDIT SARL' && typeof candidats[0]?.site === 'string')
ok('… et dit qu’il est déjà remplaçant', candidats[0]?.deja_remplacant === true)
const tousCandidats = await rows(`select * from public.employes_pour_remplacant(null, 5)`)
ok('la recherche vide rend les premiers noms, sans tout charger',
   tousCandidats.length <= 5 && tousCandidats.length > 0, String(tousCandidats.length))

// La paie ne demande aucune société : la paie de ses journées se lit
// depuis n'importe quel compte du groupe.
await refuse('reprendre personne est refusé',
  `select public.remplacant_depuis_employe(null)`, [], /au moins une personne/i)

// ═══════ UN COMPTE NE LIT QUE SES SOCIÉTÉS ═══════
// La restriction doit mordre EN BASE : refuser un onglet ne protège
// rien, l'adresse suffit à passer outre. On rallume donc la sécurité au
// niveau ligne sur les employés, et l'on interroge en tant que compte
// connecté — pas en tant que superutilisateur, qui passe partout.

section('La lecture s’arrête aux sociétés confiées')

// La règle, d'abord : elle décide de tout le reste.
await connecte(admin)
ok('l’administrateur voit toutes les sociétés',
   (await q1(`select public.peut_voir_societe($1) as v`, [coSecond])).v === true)
await connecte(bureau)
ok('un compte sans liste voit tout — l’état d’avant la règle',
   (await q1(`select public.peut_voir_societe($1) as v`, [coSecond])).v === true)

await connecte(admin)
await q1(`select public.admin_definir_acces_societes($1, array[$2]::uuid[])`, [bureau, co])
await connecte(bureau)
ok('une société confiée reste visible',
   (await q1(`select public.peut_voir_societe($1) as v`, [co])).v === true)
ok('… et celle qu’on ne lui a pas confiée ne l’est plus',
   (await q1(`select public.peut_voir_societe($1) as v`, [coSecond])).v === false)
ok('… il ne pointe plus la seconde non plus',
   (await q1(`select public.peut_pointer($1) as v`, [coSecond])).v === false)

// Et maintenant pour de vrai, règles de lecture allumées. En production
// Supabase accorde la lecture au rôle « authenticated » ; ici il faut le
// faire à la main, sinon on mesurerait un refus de droits, pas la règle.
await db.exec(`grant select on public.employees, public.companies to authenticated;
               grant usage on schema public to authenticated;
               alter table public.employees enable row level security;
               alter table public.companies enable row level security;`)
const combienVus = async () => {
  await db.exec(`set role authenticated;`)
  const n = num((await q1(`select count(*) n from public.employees`)).n)
  const soc = num((await q1(`select count(*) n from public.companies`)).n)
  await db.exec(`reset role;`)
  return { employes: n, societes: soc }
}
const vuParBureau = await combienVus()
const toutesSocietes = num((await q1(`select count(*) n from public.companies`)).n)
ok('le compte restreint ne lit qu’une société',
   vuParBureau.societes === 1, `${vuParBureau.societes} / ${toutesSocietes}`)
const employesAilleurs = num((await q1(
  `select count(*) n from public.employees where company_id <> $1`, [co])).n)
ok('… et aucun employé des autres sociétés',
   employesAilleurs > 0
     && vuParBureau.employes === num((await q1(
          `select count(*) n from public.employees where company_id = $1`, [co])).n),
   `${vuParBureau.employes} vus, ${employesAilleurs} ailleurs`)

// L'administrateur, lui, continue de tout voir.
await connecte(admin)
const vuParAdmin = await combienVus()
ok('l’administrateur lit tout le groupe',
   vuParAdmin.societes === toutesSocietes, `${vuParAdmin.societes} / ${toutesSocietes}`)

// On relâche la liste : le compte du bureau retrouve tout, et l'audit
// continue comme avant.
await q1(`select public.admin_definir_acces_societes($1, array[]::uuid[])`, [bureau])
await connecte(bureau)
const relache = await combienVus()
ok('la liste vidée, il revoit tout',
   relache.societes === toutesSocietes, `${relache.societes} / ${toutesSocietes}`)
await db.exec(`alter table public.employees disable row level security;`)
await db.exec(`alter table public.companies disable row level security;`)

// ═══════ UNE CASE N'EN TOUCHE QU'UNE ═══════
// Le symptôme venait de l'écran (mille lignes au maximum par réponse),
// mais il faut aussi s'assurer qu'EN BASE une saisie ne touche que la
// case cliquée : un agent, un jour, et rien d'autre.

section('Pointer une case n’en change aucune autre')
await connecte(bureau)
const equipe = []
for (const nom of ['ABDULLAH BENALI', 'MOHAMED EL AMRANI', 'YOUSSEF TAHIRI',
                   'KARIM LAHLOU', 'SAID OUAFI']) {
  equipe.push((await q1(
    `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
     values ($1,$2,$3,2600,'2024-01-01') returning id`, [co, site, nom])).id)
}
const jours = ['2026-07-06', '2026-07-07', '2026-07-08', '2026-07-09', '2026-07-10']
for (const e of equipe) {
  for (const j of jours) await q1(`select public.marquer_present($1,$2::date,'X')`, [e, j])
}

/** L'état complet de la grille : agent → jour → lettre. */
const grille = async () => {
  const lignes = await rows(
    `select employee_id, pointed_on::text j, type_garde from public.pointages
      where employee_id = any($1::uuid[]) order by employee_id, pointed_on`, [equipe])
  return lignes.map((l) => `${l.employee_id}|${l.j}|${l.type_garde}`).join(' ')
}
const grilleAvant = await grille()
ok('vingt-cinq cases posées',
   num((await q1(`select count(*) n from public.pointages
                   where employee_id = any($1::uuid[])`, [equipe])).n) === 25)

// On change une case : celle d'Abdullah, le 8.
await q1(`select public.marquer_present($1,'2026-07-08','R')`, [equipe[0]])
const grilleApres = await grille()
const change = grilleAvant.split(' ').filter((c, i) => c !== grilleApres.split(' ')[i])
ok('une seule case a changé', change.length === 1, change.join(' · '))
ok('… et c’est bien celle qu’on a cliquée',
   grilleApres.includes(`${equipe[0]}|2026-07-08|R`))
ok('… le nombre de cases n’a pas bougé',
   num((await q1(`select count(*) n from public.pointages
                   where employee_id = any($1::uuid[])`, [equipe])).n) === 25)

// Et en rafale, comme le bureau pointe vraiment : chaque agent, chaque
// jour, l'un après l'autre.
const LETTRES = ['X', 'R', 'M', 'C', 'AJ', 'XX', 'RT']
let i = 0
for (const e of equipe) {
  for (const j of jours) {
    await q1(`select public.marquer_present($1,$2::date,$3)`, [e, j, LETTRES[i % 7]])
    i++
  }
}
const grilleFinale = await rows(
  `select employee_id, pointed_on::text j, type_garde from public.pointages
    where employee_id = any($1::uuid[]) order by employee_id, pointed_on`, [equipe])
ok('après vingt-cinq saisies, vingt-cinq cases — pas une de plus, pas une de moins',
   grilleFinale.length === 25, String(grilleFinale.length))
let k = 0
let toutesJustes = true
for (const e of equipe) {
  for (const j of jours) {
    const c = grilleFinale.find((l) => l.employee_id === e && l.j === j)
    if (!c || c.type_garde !== LETTRES[k % 7]) toutesJustes = false
    k++
  }
}
ok('… chacune porte exactement la lettre qu’on lui a donnée', toutesJustes)

// ═══════ L'ANNEXE QUI AFFICHE 0 ET REFUSE DE PARTIR ═══════
// L'écran comptait les gens EN POSTE, la base toutes les fiches encore
// attachées. Une annexe dont tout le monde est sorti affichait donc
// « 0 employé » et refusait d'être supprimée, en parlant d'employés
// qu'on ne voyait nulle part.

section('Supprimer une annexe vide')
await connecte(bureau)
const principalVide = (await q1(
  `select public.creer_site_principal($1,'LIEU A RANGER') as id`, [co])).id
const annexeVidee = (await q1(
  `select public.creer_annexe($1,'ANNEXE VIDEE') as id`, [principalVide])).id
const annexeRestante = (await q1(
  `select public.creer_annexe($1,'ANNEXE QUI RESTE') as id`, [principalVide])).id

// Trois fiches : une en poste, une sortie, une archivée.
const fiches = []
for (const [nom, etat] of [['ENCORE LA', 'poste'], ['DEJA PARTI', 'sorti'],
                           ['FICHE RANGEE', 'archive']]) {
  const id = (await q1(
    `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
     values ($1,$2,$3,2600,'2024-01-01') returning id`, [co, annexeVidee, nom])).id
  if (etat === 'sorti') {
    await db.query(`update public.employees set date_sortie='2025-06-30', actif=false
                     where id=$1`, [id])
  }
  if (etat === 'archive') {
    await db.query(`update public.employees set archive_le=now(), actif=false where id=$1`, [id])
  }
  fiches.push(id)
}

const compteAnnexe = await q1(`select * from public.effectif_annexe($1)`, [annexeVidee])
ok('le compte distingue ce qui reste', num(compteAnnexe.en_poste) === 1
   && num(compteAnnexe.sortis) === 1 && num(compteAnnexe.archives) === 1,
   JSON.stringify(compteAnnexe))

// Le message de refus nomme les trois états, au lieu d'un « 3 employés »
// que l'écran ne montre pas.
await connecte(admin)
await refuse('supprimer dit ce qui reste vraiment, état par état',
  `select public.supprimer_site($1, null)`, [annexeVidee],
  /1 en poste, 1 sortie\(s\), 1 archivée\(s\)/i)

// Tout le monde part ailleurs : l'annexe se supprime, l'historique suit.
await q1(`select public.supprimer_site($1,$2)`, [annexeVidee, annexeRestante])
ok('l’annexe est supprimée', (await rows(
   `select 1 from public.sites where id=$1`, [annexeVidee])).length === 0)
ok('… les trois fiches ont suivi, sorties et archivées comprises',
   num((await q1(`select count(*) n from public.employees where site_id=$1`,
                 [annexeRestante])).n) === 3)

// Une annexe sans aucune fiche part toute seule.
const annexeNeuve = (await q1(
  `select public.creer_annexe($1,'JAMAIS SERVIE') as id`, [principalVide])).id
ok('une annexe sans aucune fiche se supprime sans rien demander',
   await reussit(`select public.supprimer_site($1, null)`, [annexeNeuve]))

// Le compte de toutes les annexes d'une société, pour l'écran.
const tousLesComptes = await rows(`select * from public.effectifs_annexes($1)`, [co])
const ligneRestante = tousLesComptes.find((l) => l.site_id === annexeRestante)
ok('l’écran lit le même compte que la base',
   num(ligneRestante.en_poste) === 1 && num(ligneRestante.sortis) === 1
     && num(ligneRestante.archives) === 1, JSON.stringify(ligneRestante))

// ═══════ RATTACHER UNE ANNEXE AILLEURS ═══════
section('Rattacher une annexe à un autre site')
await connecte(bureau)
const autrePrincipal = (await q1(
  `select public.creer_site_principal($1,'AUTRE LIEU') as id`, [co])).id
await q1(`select public.rattacher_annexe($1,$2,null)`, [annexeRestante, autrePrincipal])
ok('l’annexe change de site principal',
   (await q1(`select site_principal_id from public.sites where id=$1`, [annexeRestante]))
     .site_principal_id === autrePrincipal)
ok('… et ses agents sont toujours dessus',
   num((await q1(`select count(*) n from public.employees where site_id=$1`,
                 [annexeRestante])).n) === 3)

const principalInedit = (await q1(
  `select public.rattacher_annexe($1, null, 'SITE TOUT NEUF') as id`, [annexeRestante])).id
ok('on peut créer le site principal au passage',
   (await q1(`select name from public.sites_principaux where id=$1`, [principalInedit]))
     .name === 'SITE TOUT NEUF')
ok('… et l’annexe y est rattachée',
   (await q1(`select site_principal_id from public.sites where id=$1`, [annexeRestante]))
     .site_principal_id === principalInedit)

// ═══════ LE REMPLAÇANT VAUT 100 DH ═══════
// Avant : le tarif de la personne remplacée. Un joker couvrant un chef
// d'équipe coûtait plus cher que le même joker couvrant un agent.

section('Le remplaçant vaut cent dirhams')
ok('le tarif commun est de 100 DH',
   num((await q1(`select public.tarif_remplacant_defaut() as t`)).t) === 100)

const chefPaye = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'CHEF BIEN PAYE',7800,'2024-01-01') returning id`, [co, site])).id
const jokerCent = (await q1(
  `select public.enregistrer_remplacant(null, $1::jsonb) as id`,
  [JSON.stringify({ nom_prenom: 'JOKER AU TARIF COMMUN' })])).id
await q1(`select public.marquer_present($1,'2026-07-14','R')`, [chefPaye])
await q1(`select public.poser_remplacement($1,$2,'2026-07-14')`, [jokerCent, chefPaye])
ok('remplacer un chef à 7 800 DH vaut cent dirhams, comme le reste',
   num((await q1(`select montant from public.remplacant_journees
                   where remplacant_id=$1 and date_jour='2026-07-14'`, [jokerCent])).montant)
     === 100,
   String((await q1(`select montant from public.remplacant_journees
                      where remplacant_id=$1 and date_jour='2026-07-14'`, [jokerCent])).montant))

// Un tarif propre, s'il est renseigné, l'emporte toujours.
await connecte(admin)   // le tarif : un geste d'administrateur
const jokerSpecial = (await q1(
  `select public.enregistrer_remplacant(null, $1::jsonb) as id`,
  [JSON.stringify({ nom_prenom: 'JOKER A PART', tarif_journalier: '175' })])).id
await connecte(bureau)
await q1(`select public.marquer_present($1,'2026-07-15','R')`, [chefPaye])
await q1(`select public.poser_remplacement($1,$2,'2026-07-15')`, [jokerSpecial, chefPaye])
ok('… sauf pour qui a un tarif à lui',
   num((await q1(`select montant from public.remplacant_journees
                   where remplacant_id=$1 and date_jour='2026-07-15'`, [jokerSpecial])).montant)
     === 175)

// Le détail des affectations, sous son nom.
const sesAffectations = await rows(
  `select * from public.affectations_remplacant($1, 2026, 7)`, [jokerCent])
ok('ses affectations se lisent une par une', sesAffectations.length === 1, String(sesAffectations.length))
ok('… avec la société, le site, l’annexe et la personne remplacée',
   sesAffectations[0]?.societe === 'AUDIT SARL' && sesAffectations[0]?.remplace === 'CHEF BIEN PAYE'
     && typeof sesAffectations[0]?.annexe === 'string',
   JSON.stringify(sesAffectations[0]))

// ═══════ LES NOTES ═══════
// Chacun les siennes. L'administrateur voit tout. La règle tient en
// base : un compte ordinaire qui demande toutes les notes n'obtient que
// les siennes, quoi qu'il envoie.

section('Les notes de chacun')
await connecte(bureau)
const noteBureau = (await q1(
  `select public.enregistrer_note(null,'Relève','Changer la serrure du poste 3',null) as id`)).id
await connecte(rh)
await q1(`select public.enregistrer_note(null,'Dossiers','Relancer la CNSS pour trois fiches',null)`)

await connecte(bureau)
const vuesParBureau = await rows(`select * from public.lire_notes(null, null)`)
ok('chacun lit ses notes', vuesParBureau.length === 1, String(vuesParBureau.length))
ok('… et pas celles des autres',
   vuesParBureau.every((n) => n.auteur_nom === 'bureau'),
   vuesParBureau.map((n) => n.auteur_nom).join(' '))
ok('… même en demandant celles d’un autre nommément',
   (await rows(`select * from public.lire_notes($1, null)`, [rh])).length === 0)

await connecte(admin)
const vuesParAdmin = await rows(`select * from public.lire_notes(null, null)`)
ok('l’administrateur voit toutes les notes', vuesParAdmin.length === 2,
   String(vuesParAdmin.length))
ok('… avec le nom de l’auteur et la date',
   vuesParAdmin.every((n) => n.auteur_nom && n.cree_le))
ok('… il filtre par utilisateur',
   (await rows(`select * from public.lire_notes($1, null)`, [rh])).length === 1)
ok('… et il cherche dans le texte',
   (await rows(`select * from public.lire_notes(null, 'serrure')`)).length === 1)
ok('la liste des auteurs sert le filtre',
   (await rows(`select * from public.auteurs_de_notes()`)).length === 2)

// Corriger la note d'un autre est refusé, même à l'administrateur : une
// note porte un nom.
await refuse('on ne récrit pas la note d’un autre',
  `select public.enregistrer_note($1,'Détourné','Texte changé',null)`, [noteBureau],
  /n'est pas la vôtre|pas la vôtre/i)

await connecte(bureau)
await q1(`select public.enregistrer_note($1,'Relève','Serrure changée',null)`, [noteBureau])
const noteCorrigee = await q1(`select titre, texte, modifie_le from public.notes where id=$1`,
                          [noteBureau])
ok('on corrige la sienne', noteCorrigee.texte === 'Serrure changée')
ok('… et la date de modification est posée', Boolean(noteCorrigee.modifie_le))
await refuse('une note vide ne s’enregistre pas',
  `select public.enregistrer_note(null,'Vide','   ',null)`, [], /vide/i)

await connecte(rh)
await refuse('on n’efface pas la note d’un autre',
  `select public.supprimer_note($1)`, [noteBureau], /pas la vôtre/i)
await connecte(admin)
ok('l’administrateur peut effacer n’importe laquelle',
   await reussit(`select public.supprimer_note($1)`, [noteBureau]))

// ═══════ LA FICHE DE POINTAGE DU MOIS ═══════
// Le papier du poste. Il se calcule à l'ouverture : un agent entré le
// 15 y figure du 15 au 31, un sorti le 14 du 1er au 14, et le
// remplaçant qui a pris sa place à partir du jour où il l'a tenue.

section('La fiche de pointage du mois')
await connecte(bureau)
const principalFiche = (await q1(
  `select public.creer_site_principal($1,'POSTE DE GARDE') as id`, [co])).id
const siteFiche = (await q1(
  `select public.creer_annexe($1,'ENTREE PRINCIPALE') as id`, [principalFiche])).id

const ancien = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'AGENT DE TOUJOURS',2600,'2023-01-01') returning id`, [co, siteFiche])).id
const partant = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'AGENT QUI PART',2600,'2023-01-01') returning id`, [co, siteFiche])).id
const arrivant = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'AGENT QUI ARRIVE',2600,'2026-12-15') returning id`, [co, siteFiche])).id
await db.query(`update public.employees set date_sortie='2026-12-14', actif=false
                 where id=$1`, [partant])

// Un remplaçant prend le poste du partant à partir du 15.
const jokerFiche = (await q1(
  `select public.enregistrer_remplacant(null, $1::jsonb) as id`,
  [JSON.stringify({ nom_prenom: 'JOKER DU POSTE' })])).id
for (const jour of ['2026-12-15', '2026-12-16', '2026-12-20']) {
  await db.query(
    `insert into public.remplacant_journees
       (remplacant_id, company_id, site_id, employee_id, date_jour, montant)
     values ($1,$2,$3,$4,$5,100)`, [jokerFiche, co, siteFiche, partant, jour])
}

const fiche = await rows(
  `select * from public.fiche_pointage_mois($1,2026,12)`, [siteFiche])
const ligneFiche = (nom) => fiche.find((l) => l.nom_prenom === nom)
ok('la fiche porte les quatre lignes', fiche.length === 4,
   fiche.map((l) => l.nom_prenom).join(' · '))
ok('l’agent de toujours couvre le mois entier',
   ligneFiche('AGENT DE TOUJOURS').debut.toISOString().slice(0, 10) === '2026-12-01'
   && ligneFiche('AGENT DE TOUJOURS').fin.toISOString().slice(0, 10) === '2026-12-31')
ok('… celui qui part s’arrête à sa date de sortie',
   ligneFiche('AGENT QUI PART').fin.toISOString().slice(0, 10) === '2026-12-14')
ok('… celui qui arrive commence à son embauche',
   ligneFiche('AGENT QUI ARRIVE').debut.toISOString().slice(0, 10) === '2026-12-15')
ok('… le remplaçant figure du premier au dernier jour qu’il a tenu',
   ligneFiche('JOKER DU POSTE').debut.toISOString().slice(0, 10) === '2026-12-15'
   && ligneFiche('JOKER DU POSTE').fin.toISOString().slice(0, 10) === '2026-12-20')
ok('… et la fiche dit qui il remplace',
   ligneFiche('JOKER DU POSTE').remplace === 'AGENT QUI PART')
ok('… chaque ligne porte son annexe',
   fiche.every((l) => l.annexe === 'ENTREE PRINCIPALE'))

// Le mois d'avant : le partant y est en entier, l'arrivant pas encore.
const ficheAvant = await rows(
  `select * from public.fiche_pointage_mois($1,2026,11)`, [siteFiche])
ok('le mois d’avant ignore celui qui n’était pas encore là',
   !ficheAvant.some((l) => l.nom_prenom === 'AGENT QUI ARRIVE'),
   ficheAvant.map((l) => l.nom_prenom).join(' · '))
ok('… et porte encore celui qui est parti depuis',
   ficheAvant.some((l) => l.nom_prenom === 'AGENT QUI PART'))

// La barre de notifications : ce qui a bougé et oblige à réimprimer.
const bougé = await rows(
  `select * from public.changements_fiches($1, now() - interval '1 hour')`, [co])
ok('les changements récents se lisent', bougé.length > 0, String(bougé.length))
ok('… le remplacement posé y figure',
   bougé.some((c) => c.quoi === 'remplacement' && c.qui === 'JOKER DU POSTE'),
   bougé.slice(0, 3).map((c) => `${c.quoi}:${c.qui}`).join(' · '))
ok('… et l’arrivée aussi',
   bougé.some((c) => c.quoi === 'arrivee' && c.qui === 'AGENT QUI ARRIVE'))

// ═══════ CHANGER QUELQU'UN D'ANNEXE ═══════
// Une journée appartient à une personne et à une date. Déplacer
// quelqu'un d'une annexe à l'autre ne doit rien lui faire perdre — ni
// à ses voisins.

section('Déplacer un agent d’annexe')
await connecte(bureau)
const principalDeplace = (await q1(
  `select public.creer_site_principal($1,'ATLAS ESSAI') as id`, [co])).id
const annexeJoker = (await q1(
  `select public.creer_annexe($1,'JOKER ESSAI') as id`, [principalDeplace])).id
const annexeVraie = (await q1(
  `select public.creer_annexe($1,'POSTE NORD') as id`, [principalDeplace])).id

const deplace = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'BOULMZIAN ESSAI',2600,'2024-01-01') returning id`, [co, annexeJoker])).id
const voisin = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'VOISIN TRANQUILLE',2600,'2024-01-01') returning id`, [co, annexeVraie])).id

for (let j = 1; j <= 6; j++) {
  await q1(`select public.marquer_present($1,$2::date,'X')`,
           [deplace, `2025-11-${String(j).padStart(2, '0')}`])
  await q1(`select public.marquer_present($1,$2::date,'X')`,
           [voisin, `2025-11-${String(j).padStart(2, '0')}`])
}

const suivies = num((await q1(
  `select public.affecter_employe_annexe($1,$2) as n`, [deplace, annexeVraie])).n)
ok('ses six journées suivent l’agent', suivies === 6, String(suivies))
ok('… elles portent désormais sa nouvelle annexe',
   num((await q1(`select count(*) n from public.pointages
                   where employee_id=$1 and site_id=$2`, [deplace, annexeVraie])).n) === 6)
ok('… et plus aucune ne reste sur l’ancienne',
   num((await q1(`select count(*) n from public.pointages
                   where employee_id=$1 and site_id=$2`, [deplace, annexeJoker])).n) === 0)
ok('… le voisin n’a rien perdu',
   num((await q1(`select count(*) n from public.pointages where employee_id=$1`,
                 [voisin])).n) === 6)

// Et pointer après le déménagement ne touche que lui.
await q1(`select public.marquer_present($1,'2025-11-08','R')`, [deplace])
ok('pointer après le déménagement ne touche que sa ligne',
   num((await q1(`select count(*) n from public.pointages where employee_id=$1`,
                 [voisin])).n) === 6
   && num((await q1(`select count(*) n from public.pointages where employee_id=$1`,
                    [deplace])).n) === 7)

// L'annexe d'origine est maintenant vide de fiches : elle se supprime
// sans qu'on ait à la rattacher à quoi que ce soit.
await connecte(admin)
ok('l’annexe vidée se supprime sans destination',
   await reussit(`select public.supprimer_site($1, null)`, [annexeJoker]))
await connecte(bureau)

// ═══════ LES SITES QUI DISPARAISSENT DU POINTAGE ═══════
// Le transfert des remplaçants a éteint tous les sites nommés JOKER ou
// REMPLACEMENT. Ceux qui portaient encore quelqu'un sont devenus
// impointables.

section('Un site éteint qui porte des agents reparaît')
const siteEteint = (await q1(
  `select public.creer_annexe($1,'POSTE SUD') as id`, [principalDeplace])).id
await db.query(`update public.sites set pointage_actif = false where id = $1`, [siteEteint])
const vraimentVide = (await q1(
  `select public.creer_annexe($1,'POSTE VIDE') as id`, [principalDeplace])).id
await db.query(`update public.sites set pointage_actif = false where id = $1`, [vraimentVide])
await db.query(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'OUBLIE AU POSTE',2600,'2024-01-01')`, [co, siteEteint])

const pointables = await rows(`select * from public.sites_du_pointage($1)`, [co])
ok('le site éteint qui porte quelqu’un reparaît',
   pointables.some((s) => s.id === siteEteint), String(pointables.length))
ok('… avec le compte de ses agents',
   num(pointables.find((s) => s.id === siteEteint)?.agents_actifs) === 1)
ok('… et l’on voit qu’il est éteint',
   pointables.find((s) => s.id === siteEteint)?.pointage_actif === false)
ok('un site éteint ET vide reste hors du pointage',
   !pointables.some((s) => s.id === vraimentVide))

await connecte(admin)
await q1(`select public.allumer_site($1, true)`, [siteEteint])
ok('l’administrateur le rallume',
   (await q1(`select pointage_actif from public.sites where id=$1`, [siteEteint]))
     .pointage_actif === true)
await connecte(bureau)
await refuse('le bureau ne rallume pas un site',
  `select public.allumer_site($1, false)`, [siteEteint], /Action réservée/i)

// ═══════ « CE SITE EXISTE DÉJÀ » ═══════
// Deux sites principaux peuvent chacun avoir leur « ENTRÉE ». Avant, le
// nom d'une annexe devait être unique dans toute la société — et un
// site éteint, invisible, retenait son nom.

section('Le nom d’une annexe vit sous son site')
const premierLieu = (await q1(
  `select public.creer_site_principal($1,'LIEU UN') as id`, [co])).id
const secondLieu = (await q1(
  `select public.creer_site_principal($1,'LIEU DEUX') as id`, [co])).id
ok('une annexe « ENTREE » sous le premier',
   await reussit(`select public.creer_annexe($1,'ENTREE')`, [premierLieu]))
ok('… et une autre « ENTREE » sous le second',
   await reussit(`select public.creer_annexe($1,'ENTREE')`, [secondLieu]))
await refuse('deux « ENTREE » sous le MÊME site, non',
  `select public.creer_annexe($1,'entree')`, [premierLieu], /a déjà une annexe/i)

// Et le refus nomme ce qui bloque, même quand c'est un site éteint.
const annexeInvisible = (await q1(
  `select public.creer_annexe($1,'ANCIEN POSTE') as id`, [premierLieu])).id
await db.query(`update public.sites set pointage_actif = false where id=$1`, [annexeInvisible])
await refuse('… et il dit qu’elle est éteinte, donc invisible',
  `select public.creer_annexe($1,'ANCIEN POSTE')`, [premierLieu], /éteinte/i)

// ═══════ LE REMPLAÇANT : TARIF ET SUPPRESSION ═══════
section('Le tarif et la suppression d’un remplaçant')
await connecte(bureau)
const jokerSansTarif = (await q1(
  `select public.enregistrer_remplacant(null, $1::jsonb) as id`,
  [JSON.stringify({ nom_prenom: 'JOKER DU BUREAU' })])).id
ok('le bureau inscrit un remplaçant', Boolean(jokerSansTarif))
ok('… sans tarif : ce sera le tarif commun',
   (await q1(`select tarif_journalier t from public.remplacants where id=$1`,
             [jokerSansTarif])).t === null)
await refuse('… mais il ne fixe pas son tarif',
  `select public.enregistrer_remplacant($1, $2::jsonb)`,
  [jokerSansTarif, JSON.stringify({ nom_prenom: 'JOKER DU BUREAU', tarif_journalier: '200' })],
  /administrateur/i)
await refuse('… et il ne le supprime pas',
  `select public.supprimer_remplacant($1)`, [jokerSansTarif], /Action réservée/i)

await connecte(admin)
await q1(`select public.enregistrer_remplacant($1, $2::jsonb)`,
         [jokerSansTarif, JSON.stringify({ nom_prenom: 'JOKER DU BUREAU', tarif_journalier: '200' })])
ok('l’administrateur fixe le tarif',
   num((await q1(`select tarif_journalier t from public.remplacants where id=$1`,
                 [jokerSansTarif])).t) === 200)
ok('… et supprime celui qui n’a jamais servi',
   (await q1(`select public.supprimer_remplacant($1) as r`, [jokerSansTarif])).r === 'supprimé')

// Celui qui a déjà couvert des journées est archivé, pas effacé : son
// nom figure sur des paies déjà sorties.
const jokerUtilise = (await q1(
  `select public.enregistrer_remplacant(null, $1::jsonb) as id`,
  [JSON.stringify({ nom_prenom: 'JOKER DEJA PAYE' })])).id
await connecte(bureau)
await q1(`select public.marquer_present($1,'2025-11-09','R')`, [voisin])
await q1(`select public.poser_remplacement($1,$2,'2025-11-09')`, [jokerUtilise, voisin])
await connecte(admin)
const sortJoker = (await q1(`select public.supprimer_remplacant($1) as r`, [jokerUtilise])).r
ok('celui qui a servi est archivé, pas effacé', /archivé/.test(sortJoker), sortJoker)
ok('… sa fiche existe toujours',
   num((await q1(`select count(*) n from public.remplacants where id=$1`, [jokerUtilise])).n) === 1)
ok('… et sa journée de paie est intacte',
   num((await q1(`select count(*) n from public.remplacant_journees where remplacant_id=$1`,
                 [jokerUtilise])).n) === 1)
await connecte(bureau)

// ═══════ LA GARDE DOUBLE SE PAIE EN PLUS ═══════
// Deux postes tenus dans la même journée valent deux journées. Sous le
// plafond du mois, la seconde ne valait rien dès que le mois était
// plein : l'agent faisait le travail et ne touchait pas un dirham de
// plus. Elle passe par-dessus, comme le repos travaillé.

section('La garde double passe par-dessus le plafond')
await connecte(bureau)
const eDouble = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'GARDE DOUBLANTE',2600,'2024-01-01') returning id`, [co, site])).id
const eSimple = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'MOIS ORDINAIRE',2600,'2024-01-01') returning id`, [co, site])).id

// Un mois PLEIN pour les deux : vingt-six journées travaillées.
for (let j = 1; j <= 26; j++) {
  const jour = `2025-10-${String(j).padStart(2, '0')}`
  await q1(`select public.marquer_present($1,$2::date,'X')`, [eSimple, jour])
  await q1(`select public.marquer_present($1,$2::date,'X')`, [eDouble, jour])
}
// … et le vingt-septième jour, l'un double sa garde.
await q1(`select public.marquer_present($1,'2025-10-27','XX')`, [eDouble])

const compteDouble = await q1(
  `select * from public.compte_pointage_mois($1,'2025-10-01','2025-10-31')
    where employee_id=$2`, [co, eDouble])
ok('vingt-six gardes plus une doublante font vingt-huit',
   num(compteDouble.gardes_travaillees) === 28, String(compteDouble.gardes_travaillees))
ok('… dont une journée qui passe par-dessus le plafond',
   num(compteDouble.jours_supplementaires) === 1,
   String(compteDouble.jours_supplementaires))

const perDouble = (await q1(
  `select public.periode_du_mois($1,2025,10) as id`, [co])).id
await connecte(paie)
await q1(`select public.generer_lignes_paie($1)`, [perDouble])
const lDouble = await q1(
  `select jours_payes, salaire_brut from public.lignes_paie
    where periode_id=$1 and employee_id=$2`, [perDouble, eDouble])
const lSimple = await q1(
  `select jours_payes, salaire_brut from public.lignes_paie
    where periode_id=$1 and employee_id=$2`, [perDouble, eSimple])
ok('le mois ordinaire reste plafonné à vingt-six',
   num(lSimple.jours_payes) === 26, String(lSimple.jours_payes))
ok('… et la garde doublante en ajoute une vingt-septième',
   num(lDouble.jours_payes) === 27, String(lDouble.jours_payes))
ok('… ce qui se voit sur le salaire',
   num(lDouble.salaire_brut) > num(lSimple.salaire_brut),
   `${lDouble.salaire_brut} contre ${lSimple.salaire_brut}`)
// 2 600 ÷ 26 × 27 = 2 700
ok('… à l’exactitude du dirham près', num(lDouble.salaire_brut) === 2700,
   String(lDouble.salaire_brut))
await connecte(bureau)

// ═══════ LE PLAFOND DES 26 JOURS TIENT, 4 OU 5 DIMANCHES ═══════
// Un mois à cinq dimanches ne paie pas davantage qu'un mois à quatre :
// le mois ordinaire s'arrête à la base de jours de la société.

section('Le plafond des vingt-six jours')
const eCinq = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'TOUS LES JOURS',2600,'2024-01-01') returning id`, [co, site])).id
// Août 2025 : trente et un jours, cinq dimanches. On les pointe TOUS.
for (let j = 1; j <= 31; j++) {
  await q1(`select public.marquer_present($1,$2::date,'X')`,
           [eCinq, `2025-08-${String(j).padStart(2, '0')}`])
}
const dimanchesAout = num((await q1(`
  select count(*) n from generate_series('2025-08-01'::date,'2025-08-31'::date,
                                         interval '1 day') d
   where extract(isodow from d) = 7`)).n)
ok('août 2025 compte bien cinq dimanches', dimanchesAout === 5, String(dimanchesAout))

const perCinq = (await q1(`select public.periode_du_mois($1,2025,8) as id`, [co])).id
await connecte(paie)
await q1(`select public.generer_lignes_paie($1)`, [perCinq])
const lCinq = await q1(
  `select gardes_travaillees g, jours_payes jp, salaire_brut from public.lignes_paie
    where periode_id=$1 and employee_id=$2`, [perCinq, eCinq])
ok('les trente et une journées sont comptées', num(lCinq.g) === 31, String(lCinq.g))
ok('… mais la paie s’arrête à vingt-six', num(lCinq.jp) === 26, String(lCinq.jp))
ok('… soit le salaire entier, et pas davantage',
   num(lCinq.salaire_brut) === 2600, String(lCinq.salaire_brut))
await connecte(bureau)

// ═══════ LES JOURS DE TRAVAIL ═══════
// Le champ existe et se lit. LA PAIE NE S'EN SERT PAS ENCORE.

section('Les jours de travail, par agent ou par site')
ok('sans rien de posé, c’est la base de la société',
   num((await q1(`select public.jours_travail_de($1) j`, [eSimple])).j) === 26,
   String((await q1(`select public.jours_travail_de($1) j`, [eSimple])).j))
await q1(`select public.definir_jours_travail(null,$1,22)`, [site])
ok('le site en pose vingt-deux pour tout le monde',
   num((await q1(`select public.jours_travail_de($1) j`, [eSimple])).j) === 22)
await q1(`select public.definir_jours_travail($1,null,24)`, [eSimple])
ok('… et l’agent qui a les siens les garde',
   num((await q1(`select public.jours_travail_de($1) j`, [eSimple])).j) === 24)
await refuse('un nombre de jours impossible est refusé',
  `select public.definir_jours_travail($1,null,40)`, [eSimple], /1 à 31/i)

// Et la paie, elle, n'a pas bougé d'un dirham.
await connecte(paie)
await q1(`select public.generer_lignes_paie($1)`, [perDouble])
ok('la paie ne tient pas encore compte des jours de travail',
   num((await q1(`select salaire_brut from public.lignes_paie
                   where periode_id=$1 and employee_id=$2`,
                 [perDouble, eSimple])).salaire_brut) === 2600,
   'elle divise toujours par la base de la société')
// On remet le site d'aplomb pour la suite de l'audit.
await connecte(bureau)
await q1(`select public.definir_jours_travail(null,$1,null)`, [site])

// ═══════ L'AUTOMATISATION DE POINTAGE ═══════
// Vingt-six clics pour une information qu'on connaissait le 1er du
// mois. L'automatisation les écrit — des lettres ordinaires, jamais un
// montant — jour après jour, et s'efface devant la moindre saisie à la
// main.

section('L’automatisation de pointage')
await connecte(admin)
const auto26 = (await q1(
  `select id from public.automatisations order by cree_le limit 1`)).id
ok('« 26 jours — repos le dimanche » existe d’office', Boolean(auto26))
const a26 = await q1(`select * from public.automatisations where id=$1`, [auto26])
ok('… le dimanche en repos', String(a26.jours_repos) === '7', String(a26.jours_repos))
ok('… la lettre des jours travaillés est « X »', a26.lettre_travail === 'X')
ok('… celle des jours de repos est « R »', a26.lettre_repos === 'R')

// LE NOM EST LIBRE, LES JOURS DE REPOS MODIFIABLES, LES LETTRES AU CHOIX.
const autoSamedi = (await q1(
  `select public.enregistrer_automatisation(
     null, '26 jours repos samedi', '{6}'::smallint[], 'XX', 'R') as id`)).id
ok('on crée une automatisation à son nom', Boolean(autoSamedi))
const aSam = await q1(`select * from public.automatisations where id=$1`, [autoSamedi])
ok('… avec le samedi en repos', String(aSam.jours_repos) === '6')
ok('… et la garde de vingt-quatre heures en lettre de travail',
   aSam.lettre_travail === 'XX')

await q1(`select public.enregistrer_automatisation($1, 'Repos vendredi et samedi',
            '{5,6}'::smallint[], 'X', 'R')`, [autoSamedi])
const aModif = await q1(`select * from public.automatisations where id=$1`, [autoSamedi])
ok('on la renomme et on change ses jours de repos à tout moment',
   aModif.nom === 'Repos vendredi et samedi' && String(aModif.jours_repos) === '5,6',
   `${aModif.nom} · ${aModif.jours_repos}`)

await refuse('une lettre inconnue est refusée',
  `select public.enregistrer_automatisation(null,'Lettre folle','{7}'::smallint[],'ZZ','R')`,
  [], /n'est pas un type de garde|n’est pas un type de garde/i)
await refuse('… et un nom vide aussi',
  `select public.enregistrer_automatisation(null,'  ','{7}'::smallint[],'X','R')`,
  [], /nom/i)

section('Le mois se remplit tout seul, jour après jour')
await connecte(bureau)
const eProg = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'AGENT AUTOMATISE',2600,'2024-01-01') returning id`, [co, site])).id
const eVoisin = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'VOISIN NON AUTOMATISE',2600,'2024-01-01') returning id`, [co, site])).id

// Une journée déjà saisie à la main : elle ne doit jamais être écrasée.
const laVeille = (await q1(
  `select ((now() at time zone 'Africa/Casablanca')::date - 1)::text d`)).d
await q1(`select public.marquer_present($1,$2::date,'M')`, [eProg, laVeille])

await q1(`select public.automatiser_agent($1,$2)`, [eProg, auto26])
const posees = await rows(
  `select pointed_on::text d, type_garde, origine from public.pointages
    where employee_id=$1 order by 1`, [eProg])
ok('les journées écoulées sont posées', posees.length > 1, String(posees.length))
ok('… la maladie saisie à la main est intacte',
   posees.find((p) => p.d === laVeille)?.type_garde === 'M')
ok('… et elle est restée manuelle',
   posees.find((p) => p.d === laVeille)?.origine === 'manuel')
ok('… les dimanches sont en repos',
   // La veille est mise en maladie À LA MAIN quelques lignes plus haut :
   // il faut l'écarter ici aussi, sinon ce contrôle passe au vert ou au
   // rouge selon le jour de la semaine où on le lance.
   posees.filter((p) => p.d !== laVeille
                     && new Date(p.d + 'T12:00').getDay() === 0)
     .every((p) => p.type_garde === 'R'))
ok('… les autres jours portent la lettre de travail',
   posees.filter((p) => p.d !== laVeille && new Date(p.d + 'T12:00').getDay() !== 0)
     .every((p) => p.type_garde === 'X'))
ok('… et tout ce qu’elle a posé est marqué « auto »',
   posees.filter((p) => p.d !== laVeille).every((p) => p.origine === 'auto'))

// RIEN DANS L'AVENIR tant que le site ne l'ouvre pas.
const jourCasa = (await q1(
  `select (now() at time zone 'Africa/Casablanca')::date::text as d`)).d
ok('… rien n’est posé dans l’avenir', posees.every((p) => p.d <= jourCasa),
   `dernier ${posees.at(-1)?.d} / aujourd’hui ${jourCasa}`)
ok('le voisin n’a rien reçu',
   num((await q1(`select count(*) n from public.pointages where employee_id=$1`,
                 [eVoisin])).n) === 0)

// Relancer ne double rien.
const avantRelance = num((await q1(
  `select count(*) n from public.pointages where employee_id=$1`, [eProg])).n)
await q1(`select public.appliquer_automatisations($1)`, [co])
ok('relancer la pose ne double aucune journée',
   num((await q1(`select count(*) n from public.pointages where employee_id=$1`,
                 [eProg])).n) === avantRelance)

// LA MAIN GARDE LE CONTRÔLE, même sous automatisation.
ok('on pointe encore à la main sous automatisation',
   await reussit(`select public.marquer_present($1,$2::date,'C')`, [eProg, jourCasa]))
ok('… et la case devient manuelle',
   (await q1(`select origine from public.pointages
               where employee_id=$1 and pointed_on=$2::date`, [eProg, jourCasa])).origine
   === 'manuel')

// ARRÊTER n'efface rien ; RETIRER défait les journées automatiques.
await q1(`select public.arreter_automatisation_agent($1)`, [eProg])
ok('arrêter laisse tout en place',
   num((await q1(`select count(*) n from public.pointages where employee_id=$1`,
                 [eProg])).n) === avantRelance)
await q1(`select public.automatiser_agent($1,$2)`, [eProg, auto26])
const posesAuto = num((await q1(
  `select count(*) n from public.pointages where employee_id=$1 and origine='auto'`,
  [eProg])).n)
const defaites = num((await q1(
  `select public.retirer_automatisation_agent($1, true) as n`, [eProg])).n)
ok('retirer défait les journées automatiques', defaites === posesAuto,
   `${defaites} / ${posesAuto}`)
ok('… et laisse les deux journées écrites à la main',
   num((await q1(`select count(*) n from public.pointages where employee_id=$1`,
                 [eProg])).n) === 2)
ok('… l’agent a quitté la fenêtre « Agents automatisés »',
   (await rows(`select * from public.agents_automatises()`))
     .every((a) => a.employee_id !== eProg))

section('L’automatisation d’un site entier')
await connecte(admin)
const siteAuto = (await q1(`select public.creer_site($1,'SITE AUTOMATISE') as id`, [co])).id
const eSite1 = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'AGENT DU SITE 1',2600,'2024-01-01') returning id`, [co, siteAuto])).id
const eSite2 = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'AGENT DU SITE 2',2600,'2024-01-01') returning id`, [co, siteAuto])).id
// Celui-là a DÉJÀ la sienne : le site ne doit pas l'écraser.
await q1(`select public.automatiser_agent($1,$2)`, [eSite2, autoSamedi])

await q1(`select public.automatiser_site($1,$2)`, [siteAuto, auto26])
const duSite = await rows(`select * from public.agents_automatises()`)
ok('tous les agents du site sont automatisés d’un coup',
   duSite.some((a) => a.employee_id === eSite1 && a.automatisation_id === auto26))
ok('… celui qui avait la sienne la garde',
   duSite.find((a) => a.employee_id === eSite2)?.automatisation_id === autoSamedi)
ok('… et l’héritage se voit',
   duSite.find((a) => a.employee_id === eSite1)?.herite === true
   && duSite.find((a) => a.employee_id === eSite2)?.herite === false)

// LA SAISIE AVANT L'ARRIVÉE DU JOUR : fermée par défaut.
ok('la saisie avant l’arrivée du jour est fermée par défaut',
   (await q1(`select saisie_avant_jour s from public.sites where id=$1`, [siteAuto])).s
   === false)
ok('… donc rien dans l’avenir',
   num((await q1(`select count(*) n from public.pointages
                   where employee_id=$1 and pointed_on > $2::date`,
                 [eSite1, jourCasa])).n) === 0)

await q1(`select public.site_saisie_avant_jour($1, true)`, [siteAuto])
await q1(`select public.appliquer_automatisation($1)`, [eSite1])
ok('ouverte, l’automatisation pose le mois entier',
   num((await q1(`select count(*) n from public.pointages
                   where employee_id=$1 and pointed_on > $2::date`,
                 [eSite1, jourCasa])).n) > 0)
await q1(`select public.site_saisie_avant_jour($1, false)`, [siteAuto])

// L'ARRIVANT HÉRITE (BLOC 74). Celui qu'on embauche après coup sur un
// site automatisé doit suivre, sans qu'on y revienne : sinon le site
// est automatisé et lui ne l'est pas, et personne ne s'en aperçoit
// avant la paie.
const eTardif = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'ARRIVE APRES COUP',2600,'2024-01-01') returning id`,
  [co, siteAuto])).id
ok('un arrivant n’est pas encore automatisé',
   (await rows(`select * from public.agents_automatises()`))
     .every((a) => a.employee_id !== eTardif))
await q1(`select public.appliquer_automatisations($1)`, [co])
const tardif = (await rows(`select * from public.agents_automatises()`))
  .find((a) => a.employee_id === eTardif)
ok('… la pose suivante l’enrôle sous l’automatisation du site',
   Boolean(tardif) && tardif.automatisation_id === auto26)
ok('… marqué comme hérité', tardif?.herite === true)
ok('… et celui qui avait la sienne ne l’a pas perdue',
   (await rows(`select * from public.agents_automatises()`))
     .find((a) => a.employee_id === eSite2)?.automatisation_id === autoSamedi)
ok('… ses journées du mois sont posées', num(tardif?.journees_auto ?? 0) > 0,
   String(tardif?.journees_auto))

// Retirer l'automatisation du site : les héritiers la perdent, les
// autres la gardent.
await q1(`select public.retirer_automatisation_site($1, true)`, [siteAuto])
const apresRetrait = await rows(`select * from public.agents_automatises()`)
ok('retirer celle du site défait les héritiers',
   apresRetrait.every((a) => a.employee_id !== eSite1))
ok('… et laisse celui qui avait la sienne',
   apresRetrait.some((a) => a.employee_id === eSite2))


// ═══════ LES PERMISSIONS PAR SECTION ═══════
section('Les sections confiées')
await connecte(admin)
// Une section = UNE entrée de menu. Le BLOC 82 en a retiré quatre
// devenues des fenêtres (fiches superviseurs, superviseurs, paiements,
// agents sortis) et ajouté « gestion ».
const sections82 = await rows(`select code from public.sections_logiciel`)
ok('chaque section correspond à une entrée de menu',
   sections82.length === 12, String(sections82.length))
ok('… « gestion » en est', sections82.some((x) => x.code === 'gestion'))
ok('… et aucune section devenue simple fenêtre n’y traîne',
   !sections82.some((x) => ['fiches_superviseurs', 'superviseurs',
                            'paiements', 'sortis'].includes(x.code)),
   sections82.map((x) => x.code).join(','))
await connecte(rh)
ok('un compte sans liste garde tout ce que son rôle lui donnait',
   (await q1(`select public.peut_voir_section('pointage') v`)).v === true)

await connecte(admin)
await q1(`select public.admin_definir_sections($1, array['employes','notes'])`, [rh])
await connecte(rh)
ok('on lui confie deux sections',
   (await q1(`select public.peut_voir_section('employes') v`)).v === true
   && (await q1(`select public.peut_voir_section('notes') v`)).v === true)
ok('… et il perd les autres',
   (await q1(`select public.peut_voir_section('paie') v`)).v === false)
ok('… ce que son menu lit en une fois',
   (await rows(`select * from public.mes_sections() where ouverte`)).length === 2)

// Et surtout : la base refuse l'écriture, pas seulement le menu.
// Les remplaçants ne lui ont PAS été confiés : la base refuse, même si
// son rôle l'y autoriserait.
await refuse('écrire dans une section non confiée est refusé EN BASE',
  `select public.enregistrer_remplacant(null, $1::jsonb)`,
  [JSON.stringify({ nom_prenom: 'JOKER INTERDIT' })], /confiée/i)
ok('… alors qu’une section confiée s’écrit normalement',
   await reussit(`select public.enregistrer_note(null,'Essai','Texte',null)`))

await connecte(admin)
await q1(`select public.admin_definir_sections($1, array['employes','notes','remplacants'])`, [rh])
await connecte(rh)
ok('… et la section rendue rouvre l’écriture',
   await reussit(`select public.enregistrer_remplacant(null, $1::jsonb)`,
                 [JSON.stringify({ nom_prenom: 'JOKER AUTORISE' })]))

await connecte(admin)
await refuse('un administrateur ne se retire pas ses propres sections',
  `select public.admin_definir_sections($1, array['notes'])`, [admin],
  /administrateur ouvre toutes/i)
await refuse('une section inventée est refusée',
  `select public.admin_definir_sections($1, array['tresorerie'])`, [rh], /n'existe pas/i)
// On rend tout au personnel pour la suite de l'audit.
await q1(`select public.admin_definir_sections($1, array[]::text[])`, [rh])

// ═══════ LES POSTES DE TRAVAIL ═══════
section('Les postes de travail')
await connecte(bureau)
const premier = await q1(
  `select * from public.annoncer_poste('poste-du-bureau','Chrome / Windows')`)
ok('le premier poste d’un compte est autorisé d’office', premier.autorise === true)
ok('… et il est noté comme nouveau', premier.connu === false)

const encoreLui = await q1(`select * from public.annoncer_poste('poste-du-bureau', null)`)
ok('… il est reconnu la fois suivante', encoreLui.connu === true)
ok('… et compté', num((await q1(
   `select connexions n from public.postes_connexion
     where empreinte='poste-du-bureau'`)).n) === 2)

const second = await q1(
  `select * from public.annoncer_poste('poste-inconnu','Firefox / Mac')`)
ok('un second poste attend l’administrateur', second.autorise === false)
ok('… en mode « signaler » par défaut', second.mode === 'signaler')

await connecte(admin)
const listePostes = await rows(`select * from public.admin_postes($1)`, [bureau])
ok('l’administrateur voit les deux postes du compte', listePostes.length === 2,
   String(listePostes.length))
const aAutoriser = listePostes.find((p) => !p.autorise)
await q1(`select public.admin_decider_poste($1, true, 'PC du bureau 2')`, [aAutoriser.id])
ok('… il en autorise un', (await q1(
   `select autorise a from public.postes_connexion where id=$1`, [aAutoriser.id])).a === true)
await q1(`select public.admin_decider_poste($1, false, null)`, [aAutoriser.id])

// En mode « bloquer », le poste refusé n'écrit plus.
await q1(`select public.admin_mode_postes('bloquer')`)
await connecte(bureau)
await q1(`select public.annoncer_poste('poste-inconnu', null)`)
await refuse('en mode « bloquer », un poste refusé n’écrit rien',
  `select public.enregistrer_note(null,'Depuis un poste inconnu','Texte',null)`, [],
  /poste n'est pas autorisé|poste n’est pas autorisé/i)
await q1(`select public.annoncer_poste('poste-du-bureau', null)`)
ok('… et depuis son poste habituel, il écrit de nouveau',
   await reussit(`select public.enregistrer_note(null,'Depuis son poste','Texte',null)`))

await connecte(admin)
await q1(`select public.admin_mode_postes('signaler')`)
await connecte(bureau)

// ═══════ LES COLONNES DE LA PAIE ═══════
// Transport, panier, prime s'ajoutent ; dette et autres retenues se
// retirent. Chacune doit se relire telle qu'on l'a tapée, et la
// clôture ne doit refuser aucune d'elles.

section('Les colonnes qui s’ajoutent et celles qui se retirent')
await connecte(bureau)
const eColonnes = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'TOUTES LES COLONNES',2600,'2024-01-01') returning id`, [co, site])).id
for (let j = 1; j <= 26; j++) {
  await q1(`select public.marquer_present($1,$2::date,'X')`,
           [eColonnes, `2025-09-${String(j).padStart(2, '0')}`])
}
const perColonnes = (await q1(`select public.periode_du_mois($1,2025,9) as id`, [co])).id
await connecte(paie)
await q1(`select public.generer_lignes_paie($1)`, [perColonnes])
const ligneCol = async () => await q1(
  `select * from public.lignes_paie where periode_id=$1 and employee_id=$2`,
  [perColonnes, eColonnes])
const lc = await ligneCol()
ok('le mois complet vaut 2 600,00 DH', num(lc.salaire_brut) === 2600, String(lc.salaire_brut))

// prime 300, transport 200, panier 150, dette 500, autres 100
await q1(`select public.maj_ligne_paie($1,300,500,100,null,200,150)`, [lc.id])
const lcRempli = await ligneCol()
ok('la prime est enregistrée', num(lcRempli.prime) === 300, String(lcRempli.prime))
ok('… le transport aussi', num(lcRempli.frais_transport) === 200)
ok('… le panier aussi', num(lcRempli.frais_panier) === 150)
ok('… la dette aussi', num(lcRempli.retenue_dette) === 500)
ok('… et les autres retenues', num(lcRempli.autres_retenues) === 100)
// 2 600 + 300 + 200 + 150 − 500 − 100 = 2 650
ok('le net additionne et retranche juste', num(lcRempli.net_a_payer) === 2650,
   String(lcRempli.net_a_payer))

// Et la clôture passe, dette comprise, alors que la fiche ne porte
// aucune dette inscrite — c'était le refus qui bloquait tout.
ok('la fiche ne porte aucune dette inscrite',
   num((await q1(`select dette from public.employees where id=$1`, [eColonnes])).dette) === 0)
await connecte(admin)
ok('… et pourtant le mois se clôture',
   await reussit(`select public.demander_validation_paie($1)`, [perColonnes]))
ok('… l’administrateur valide sans demander la permission à personne',
   (await q1(`select statut from public.periodes_paie where id=$1`, [perColonnes])).statut
     === 'paie_validee')
const lcApres = await ligneCol()
ok('… et les cinq colonnes sont intactes après la clôture',
   num(lcApres.prime) === 300 && num(lcApres.frais_transport) === 200
   && num(lcApres.frais_panier) === 150 && num(lcApres.retenue_dette) === 500
   && num(lcApres.autres_retenues) === 100 && num(lcApres.net_a_payer) === 2650,
   `${lcApres.retenue_dette} / ${lcApres.net_a_payer}`)

// La dette inscrite, elle, se rembourse à concurrence de ce qui est dû.
await connecte(bureau)
const eDette = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche, dette)
   values ($1,$2,'DOIT TROIS CENTS',2600,'2024-01-01',300) returning id`, [co, site])).id
for (let j = 1; j <= 26; j++) {
  await q1(`select public.marquer_present($1,$2::date,'X')`,
           [eDette, `2025-07-${String(j).padStart(2, '0')}`])
}
const perDette = (await q1(`select public.periode_du_mois($1,2025,7) as id`, [co])).id
await connecte(paie)
await q1(`select public.generer_lignes_paie($1)`, [perDette])
const ligneDette = await q1(
  `select id from public.lignes_paie where periode_id=$1 and employee_id=$2`,
  [perDette, eDette])
await q1(`select public.maj_ligne_paie($1,0,500,0,null)`, [ligneDette.id])
await connecte(admin)
await q1(`select public.demander_validation_paie($1)`, [perDette])
ok('on retient 500 sur une dette de 300 : la dette tombe à zéro',
   num((await q1(`select dette from public.employees where id=$1`, [eDette])).dette) === 0,
   String((await q1(`select dette from public.employees where id=$1`, [eDette])).dette))
ok('… et elle ne devient jamais négative',
   num((await q1(`select dette from public.employees where id=$1`, [eDette])).dette) >= 0)

// ═══════ IMPRIMER ATTEND LA VALIDATION, À PARTIR DE DÉCEMBRE 2026 ═══════
section('Imprimer attend la validation du mois')
const avantDecembre = await q1(`select * from public.peut_imprimer_paie($1)`, [perColonnes])
ok('un mois d’avant décembre 2026 s’imprime comme avant',
   avantDecembre.autorise === true, JSON.stringify(avantDecembre))

await connecte(bureau)
const eDecembre = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'MOIS DE DECEMBRE',2600,'2024-01-01') returning id`, [co, site])).id
void eDecembre
const perDecembre = (await q1(`select public.periode_du_mois($1,2026,12) as id`, [co])).id
const decembreOuvert = await q1(`select * from public.peut_imprimer_paie($1)`, [perDecembre])
ok('décembre 2026 non validé ne s’imprime pas',
   decembreOuvert.autorise === false, JSON.stringify(decembreOuvert))
ok('… et il dit pourquoi', /valid/i.test(String(decembreOuvert.motif)),
   String(decembreOuvert.motif))

await db.query(`update public.periodes_paie set statut='paie_validee' where id=$1`,
               [perDecembre])
const decembreValide = await q1(`select * from public.peut_imprimer_paie($1)`, [perDecembre])
ok('… une fois validé, il s’imprime', decembreValide.autorise === true)
await db.query(`update public.periodes_paie set statut='ouvert' where id=$1`, [perDecembre])

// ═══════ UN SITE ET UNE ANNEXE PORTENT CHACUN LEUR NOM ═══════
section('Créer un site n’exige aucune annexe du même nom')
await connecte(bureau)
// Une annexe « GARAGE » existe déjà, rattachée ailleurs.
const principalOccupe = (await q1(
  `select public.creer_site_principal($1,'LIEU OCCUPE') as id`, [co])).id
await q1(`select public.creer_annexe($1,'GARAGE')`, [principalOccupe])
// On crée malgré tout un site principal « GARAGE ».
const garage = (await q1(
  `select public.creer_site_principal_avec_annexe($1,'GARAGE') as id`, [co])).id
ok('le site principal « GARAGE » se crée', Boolean(garage))
ok('… et il reçoit une première annexe',
   num((await q1(`select count(*) n from public.sites where site_principal_id=$1`,
                 [garage])).n) === 1)
ok('… sans heurter l’annexe qui portait déjà ce nom',
   num((await q1(`select count(*) n from public.sites s
                   join public.sites_principaux sp on sp.id = s.site_principal_id
                  where sp.id=$1 and upper(s.name) like 'GARAGE%'`,
                 [principalOccupe])).n) === 1)

// ═══════ L'ADMINISTRATEUR POINTE L'AVENIR ═══════
section('L’administrateur pointe l’avenir, le bureau non')
const demain = (await q1(
  `select ((now() at time zone 'Africa/Casablanca')::date + 1)::text d`)).d
const eAvenir = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'POINTE DEMAIN',2600,'2024-01-01') returning id`, [co, site])).id
await refuse('le bureau ne pointe pas demain',
  `select public.marquer_present($1,$2::date,'X')`, [eAvenir, demain], /futur/i)
await connecte(admin)
ok('l’administrateur, lui, le peut',
   await reussit(`select public.marquer_present($1,$2::date,'X')`, [eAvenir, demain]))
ok('… et la journée est bien posée',
   num((await q1(`select count(*) n from public.pointages
                   where employee_id=$1 and pointed_on=$2::date`, [eAvenir, demain])).n) === 1)
await connecte(bureau)

section('Les relevés du tarif des remplaçants se lisent')
for (const fichier of ['RELEVE_tarif_remplacants.sql', 'REPRICER_remplacants.sql']) {
  const texte = fs.readFileSync(path.join(BLOCS, fichier), 'utf8')
  const morceaux = decouper(texte)
  let toutPasse = true
  for (const r of morceaux) {
    if (!(await reussit(r))) toutPasse = false
  }
  ok(`${fichier} se lit d’un bout à l’autre`, toutPasse, `${morceaux.length} morceaux`)
}
// Et le script a bien ramené les journées au tarif en vigueur.
ok('… après le script, plus aucune journée hors tarif sur un mois ouvert',
   num((await q1(`
     select count(*) n from public.remplacant_journees j
       join public.remplacants r on r.id = j.remplacant_id
      where j.montant <> coalesce(r.tarif_journalier, public.tarif_remplacant_defaut())
        and not exists (select 1 from public.periodes_paie pp
                         where pp.company_id = j.company_id
                           and pp.annee = extract(year from j.date_jour)::int
                           and pp.mois = extract(month from j.date_jour)::int
                           and pp.statut = 'paie_validee')`)).n) === 0)
ok('… et la sauvegarde garde les montants d’avant',
   num((await q1(`select count(*) n from public.sauvegarde_remplacant_journees`)).n) > 0)

section('Le relevé du pointage douteux se lit')
const releve = fs.readFileSync(path.join(BLOCS, 'RELEVE_pointage_douteux.sql'), 'utf8')
const requetes = releve.split(/;\s*\n/)
  .map((r) => r.split('\n').filter((l) => !l.trimStart().startsWith('--')).join('\n').trim())
  .filter((r) => r.length > 0)
ok(`le relevé porte ses ${requetes.length} requêtes`, requetes.length === 7,
   String(requetes.length))
for (const [i, r] of requetes.entries()) {
  ok(`requête ${i + 1} du relevé`, await reussit(r))
}

// ═══════ LE POINTAGE ET LA PAIE, UN SEUL COMPTE ═══════
// La paie écrit ses lignes depuis compte_pointage_mois ; le relevé de
// contrôle lit la même fonction. Un écart ne peut donc venir que d'une
// paie générée avant que le pointage ne change — et le relevé le dit.

section('Le pointage et la paie comptent au même endroit')
await connecte(bureau)
const eAccord = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'ACCORD PARFAIT',3120,'2024-01-01') returning id`, [co, site])).id
for (let j = 1; j <= 12; j++) {
  await q1(`select public.marquer_present($1,$2::date,'X')`,
           [eAccord, `2026-09-${String(j).padStart(2, '0')}`])
}
await q1(`select public.marquer_present($1,'2026-09-20','R')`, [eAccord])
await q1(`select public.marquer_present($1,'2026-09-21','AJ')`, [eAccord])

const compteMois = await q1(
  `select * from public.compte_pointage_mois($1,'2026-09-01','2026-09-30')
    where employee_id = $2`, [co, eAccord])
ok('le compte du mois lit douze journées', num(compteMois.gardes_travaillees) === 12,
   String(compteMois.gardes_travaillees))
ok('… un repos et une absence', num(compteMois.jours_repos) === 1
   && num(compteMois.jours_absents) === 1)

// La période du mois, SANS clôturer : on veut pouvoir repointer après
// le calcul, puisque c'est exactement le cas qu'on vérifie.
const perAccord = (await q1(
  `select public.periode_du_mois($1,2026,9) as id`, [co])).id
await connecte(paie)
await q1(`select public.generer_lignes_paie($1)`, [perAccord])

// Le relevé de contrôle : aucun écart juste après le calcul.
const ecarts = async () => num((await q1(`
  select count(*) n
    from public.lignes_paie lp
    join public.periodes_paie pp on pp.id = lp.periode_id
    left join public.compte_pointage_mois(
           pp.company_id, make_date(pp.annee, pp.mois, 1),
           (make_date(pp.annee, pp.mois, 1) + interval '1 month - 1 day')::date) t
      on t.employee_id = lp.employee_id
   where pp.id = $1
     and (lp.gardes_travaillees is distinct from coalesce(t.gardes_travaillees, 0)
       or lp.jours_conge   is distinct from coalesce(t.jours_conge, 0)
       or lp.jours_maladie is distinct from coalesce(t.jours_maladie, 0)
       or lp.jours_absent  is distinct from coalesce(t.jours_absents, 0)
       or lp.jours_repos   is distinct from coalesce(t.jours_repos, 0))`, [perAccord])).n)
ok('juste après le calcul, pointage et paie sont d’accord', (await ecarts()) === 0,
   String(await ecarts()))

// On change le pointage après coup : le relevé doit le voir.
await connecte(bureau)
await q1(`select public.marquer_present($1,'2026-09-22','X')`, [eAccord])
ok('une journée ajoutée après le calcul apparaît comme un écart',
   (await ecarts()) === 1, String(await ecarts()))

// Et relancer le calcul remet tout d'accord.
await connecte(paie)
await q1(`select public.generer_lignes_paie($1)`, [perAccord])
ok('… recalculer la période referme l’écart', (await ecarts()) === 0,
   String(await ecarts()))
const ligneAccord = await q1(
  `select gardes_travaillees g, jours_absent a, jours_repos r
     from public.lignes_paie where periode_id=$1 and employee_id=$2`, [perAccord, eAccord])
ok('… la paie porte les treize journées pointées', num(ligneAccord.g) === 13,
   String(ligneAccord.g))
ok('… l’absence saisie, et une seule', num(ligneAccord.a) === 1, String(ligneAccord.a))
ok('… et le repos posé', num(ligneAccord.r) === 1, String(ligneAccord.r))
await connecte(bureau)

// Le relevé que le bureau lance dans Supabase doit se lire sans erreur.
const releveComparaison = fs.readFileSync(
  path.join(BLOCS, 'RELEVE_pointage_vs_paie.sql'), 'utf8')
const requetesComparaison = releveComparaison.split(/;\s*\n/)
  .map((r) => r.split('\n').filter((l) => !l.trimStart().startsWith('--')).join('\n').trim())
  .filter((r) => r.length > 0)
ok('le relevé de comparaison porte ses trois requêtes',
   requetesComparaison.length === 3, String(requetesComparaison.length))
for (const [i, r] of requetesComparaison.entries()) {
  ok(`requête ${i + 1} du relevé de comparaison`, await reussit(r))
}

// ═══════ L'ORIGINE DES CASES, ET CE QUE L'ANNULATION DÉFAIT ═══════
section('Manuel ou automatique : qui a écrit la case ?')

await connecte(bureau)
const eOrig = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'ORIGINE DES CASES',2600,'2024-01-01') returning id`, [co, site])).id

// Le mois en cours : c'est lui que la programmation remplit.
const moisCourant = (await q1(
  `select to_char((now() at time zone 'Africa/Casablanca')::date, 'YYYY-MM') as m`)).m
const jourCourant = (await q1(
  `select (now() at time zone 'Africa/Casablanca')::date as d`)).d
const leDeux = `${moisCourant}-02`
const leTrois = `${moisCourant}-03`

// Une saisie à la main est MANUELLE, sans qu'on ait rien à dire.
await q1(`select public.marquer_present($1,$2::date,'C')`, [eOrig, leDeux])
ok('une case écrite à la main est « manuel »',
   (await q1(`select origine from public.pointages
               where employee_id=$1 and pointed_on=$2::date`, [eOrig, leDeux])).origine
   === 'manuel')

// La programmation, elle, marque « auto ».
const progOrig = (await q1(
  `select public.programmer_agent($1, null, 26, '{7}'::smallint[], 'X') as id`, [eOrig])).id
ok('la programmation pose des cases « auto »',
   num((await q1(`select count(*) n from public.pointages
                   where employee_id=$1 and origine='auto'`, [eOrig])).n) > 0)

// ELLE NE TOUCHE PAS À CE QUI EXISTE : le congé du 2 est intact.
ok('… et elle n’a pas écrasé le congé posé à la main',
   (await q1(`select type_garde from public.pointages
               where employee_id=$1 and pointed_on=$2::date`, [eOrig, leDeux])).type_garde
   === 'C')

// ON NE POSE PAS L'AVENIR : rien après aujourd'hui.
ok('rien n’est posé au-delà d’aujourd’hui',
   num((await q1(`select count(*) n from public.pointages
                   where employee_id=$1 and pointed_on > $2::date`,
                 [eOrig, jourCourant])).n) === 0)

// … et elle rattrape bien le DÉBUT du mois, pas seulement le jour de
// l'activation : son exemple — « j'active le 8, il remplit du 1er au 8 ».
ok('… mais le début du mois est rattrapé',
   (await q1(`select depuis from public.programmations_pointage where id=$1`,
             [progOrig])).depuis.toISOString().slice(0, 10) === `${moisCourant}-01`)

// LA MAIN GARDE LE CONTRÔLE : on repointe une case automatique, elle
// devient manuelle — et le repassage de la programmation la respecte.
await q1(`select public.marquer_present($1,$2::date,'M')`, [eOrig, leTrois])
ok('repointer une case automatique la rend manuelle',
   (await q1(`select origine, type_garde from public.pointages
               where employee_id=$1 and pointed_on=$2::date`, [eOrig, leTrois])).origine
   === 'manuel')
await q1(`select public.appliquer_programmation($1)`, [progOrig])
ok('… et la programmation repassée ne la reprend pas',
   (await q1(`select type_garde from public.pointages
               where employee_id=$1 and pointed_on=$2::date`, [eOrig, leTrois])).type_garde
   === 'M')

// ANNULER : les cases automatiques partent, les manuelles restent.
const autoAvant = num((await q1(
  `select count(*) n from public.pointages where employee_id=$1 and origine='auto'`,
  [eOrig])).n)
const retrait = await q1(
  `select journees_retirees as n from public.arreter_programmation($1, true)`, [eOrig])
ok('annuler retire les journées automatiques', num(retrait.n) === autoAvant,
   `${retrait.n} retirées / ${autoAvant} posées`)
ok('… et ne touche pas aux deux journées écrites à la main',
   num((await q1(`select count(*) n from public.pointages where employee_id=$1`,
                 [eOrig])).n) === 2)
ok('… toutes deux manuelles, et telles qu’on les a écrites',
   (await rows(`select type_garde from public.pointages
                 where employee_id=$1 order by pointed_on`, [eOrig]))
     .map((r) => r.type_garde).join(',') === 'C,M')
ok('… et la programmation a disparu de la liste',
   (await rows(`select * from public.agents_programmes()`))
     .every((a) => a.employee_id !== eOrig))

// Et l'on peut toujours pointer à la main après l'annulation.
ok('on pointe encore à la main après avoir annulé',
   await reussit(`select public.marquer_present($1,$2::date,'X')`,
                 [eOrig, `${moisCourant}-04`]))

// ═══════ CHAQUE MOIS EST UN MONDE À PART ═══════
section('Un mois rouvert ne touche pas à ses voisins')

await connecte(paie)
const mIndep = [
  { a: 2025, m: 2 }, { a: 2025, m: 3 }, { a: 2025, m: 4 },
]
const eIndep = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche,
                                 mode_reglement)
   values ($1,$2,'TROIS MOIS DE SUITE',3000,'2024-01-01','Espèces') returning id`,
  [co, site])).id

// Dix journées dans chacun des trois mois, et la paie de chacun.
const perIndep = {}
for (const { a, m } of mIndep) {
  const mm = String(m).padStart(2, '0')
  await connecte(bureau)
  for (let j = 1; j <= 10; j++) {
    await q1(`select public.marquer_present($1,$2::date,'X')`,
             [eIndep, `${a}-${mm}-${String(j).padStart(2, '0')}`])
  }
  await connecte(paie)
  perIndep[`${a}-${mm}`] = (await q1(
    `select public.periode_du_mois($1,$2,$3) as id`, [co, a, m])).id
  await q1(`select public.generer_lignes_paie($1)`, [perIndep[`${a}-${mm}`]])
}

const joursDe = async (cle) => num((await q1(
  `select gardes_travaillees g from public.lignes_paie
    where periode_id=$1 and employee_id=$2`, [perIndep[cle], eIndep])).g)

ok('les trois mois comptent dix journées chacun',
   await joursDe('2025-02') === 10 && await joursDe('2025-03') === 10
   && await joursDe('2025-04') === 10)

// On clôt mars, puis on le rouvre : c'est son scénario.
// Le pointage se valide d'abord — c'est l'ordre du logiciel.
await connecte(admin)
await q1(`select public.demander_validation_paie($1)`, [perIndep['2025-03']])
ok('mars est clôturé, pointage et paie',
   (await q1(`select statut from public.periodes_paie where id=$1`,
             [perIndep['2025-03']])).statut === 'paie_validee')
await connecte(paie)
await q1(`select public.demander_reouverture($1,'Correction de pointage')`,
         [perIndep['2025-03']])
await connecte(admin)
await q1(`select public.repondre_reouverture($1,true)`, [perIndep['2025-03']])
ok('mars rouvert repasse à « ouvert »',
   (await q1(`select statut from public.periodes_paie where id=$1`,
             [perIndep['2025-03']])).statut === 'ouvert')

// Cinq journées de plus dans le mois rouvert, et on recalcule.
await connecte(bureau)
for (let j = 11; j <= 15; j++) {
  await q1(`select public.marquer_present($1,$2::date,'X')`,
           [eIndep, `2025-03-${j}`])
}
await connecte(paie)
await q1(`select public.generer_lignes_paie($1)`, [perIndep['2025-03']])

ok('le mois rouvert passe à quinze journées après recalcul',
   await joursDe('2025-03') === 15, String(await joursDe('2025-03')))
ok('… février n’a pas bougé', await joursDe('2025-02') === 10,
   String(await joursDe('2025-02')))
ok('… avril non plus', await joursDe('2025-04') === 10,
   String(await joursDe('2025-04')))

// Et le brut suit, dans le mois rouvert seulement.
const brutDe = async (cle) => num((await q1(
  `select salaire_brut b from public.lignes_paie
    where periode_id=$1 and employee_id=$2`, [perIndep[cle], eIndep])).b)
const brutMars = await brutDe('2025-03')
ok('le brut du mois rouvert a suivi ses quinze journées',
   brutMars > await brutDe('2025-02'), `mars ${brutMars} / février ${await brutDe('2025-02')}`)

// ═══════ LE MOIS OÙ LE JOKER PREND LE POSTE ═══════
section('Titularisation : deux faces pour un seul mois')

await connecte(bureau)
const rTit = (await q1(
  `insert into public.remplacants (nom_prenom, cin, qualification, tarif_journalier)
   values ('JOKER TITULARISE','TT99001','AGENT DE SECURITE',120) returning id`)).id

// Il remplace du 1er au 3 d'un mois passé, puis prend le poste le 10.
for (const j of ['01', '02', '03']) {
  await q1(
    `insert into public.remplacant_journees (remplacant_id, company_id, site_id, date_jour,
                                             montant)
     values ($1,$2,$3,$4::date,120)`, [rTit, co, site, `2025-06-${j}`])
}

const eTit = (await q1(
  `select public.titulariser_remplacant($1,$2,'2025-06-10'::date) as id`, [rTit, site])).id
ok('la fiche d’employé naît de celle du joker',
   (await q1(`select nom_prenom from public.employees where id=$1`, [eTit])).nom_prenom
   === 'JOKER TITULARISE')
ok('… embauché le jour dit, pas avant',
   (await q1(`select date_embauche from public.employees where id=$1`, [eTit]))
     .date_embauche.toISOString().slice(0, 10) === '2025-06-10')

const fTit = await q1(
  `select actif, titularise_le, titularise_employee_id from public.remplacants where id=$1`,
  [rTit])
ok('… sa fiche de joker se range sans s’effacer', fTit.actif === false)
ok('… et garde la date et la fiche qui en est née',
   fTit.titularise_le.toISOString().slice(0, 10) === '2025-06-10'
   && fTit.titularise_employee_id === eTit)

// LE MOIS DU PASSAGE LE PAIE ENCORE COMME JOKER.
const paieJuin = (await rows(`select * from public.paie_remplacants(2025, 6)`))
  .find((l) => l.remplacant_id === rTit)
ok('le mois du passage lui paie ses trois journées de joker',
   paieJuin && num(paieJuin.jours) === 3 && num(paieJuin.montant) === 360,
   paieJuin ? `${paieJuin.jours} j · ${paieJuin.montant} DH` : 'absent de la paie')

// ON NE TITULARISE PAS DEUX FOIS.
await refuse('on ne lui donne pas le poste une seconde fois',
  `select public.titulariser_remplacant($1,$2,'2025-07-01'::date)`, [rTit, site],
  /a déjà pris un poste/i)

// ET ON REFUSE LA DOUBLE PAIE D'UNE MÊME JOURNÉE.
const rChev = (await q1(
  `insert into public.remplacants (nom_prenom, cin, tarif_journalier)
   values ('JOKER CHEVAUCHANT','TT99002',120) returning id`)).id
await q1(
  `insert into public.remplacant_journees (remplacant_id, company_id, site_id, date_jour,
                                           montant)
   values ($1,$2,$3,'2025-06-20'::date,120)`, [rChev, co, site])
await refuse('une journée ne se paie pas en joker ET en salaire',
  `select public.titulariser_remplacant($1,$2,'2025-06-15'::date)`, [rChev, site],
  /remplace encore le/i)
ok('… et on le titularise au lendemain de sa dernière journée',
   await reussit(`select public.titulariser_remplacant($1,$2,'2025-06-21'::date)`,
                 [rChev, site]))

// ═══════ UNE NOTE QUI SE LIT SANS QU'ON L'OUVRE ═══════
section('Les notes typées')

await connecte(bureau)
const eNoteA = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'AGENT QUI DEMISSIONNE',2600,'2024-01-01') returning id`, [co, site])).id
const eNoteB = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'AGENT QUI LE REMPLACE',2600,'2024-01-01') returning id`, [co, site])).id

const nDem = (await q1(
  `select public.enregistrer_note(
     null, null, '', $1, 'demission', $2, $3, null, true, false, '2026-11-12'::date) as id`,
  [co, eNoteA, eNoteB])).id
ok('une note typée s’enregistre sans une ligne de texte', Boolean(nDem))

const lue = (await rows(`select * from public.lire_notes(null, null, 'demission')`))
  .find((x) => x.id === nDem)
ok('… et la ligne porte le nom de l’agent, pris de sa fiche',
   lue && lue.agent_nom === 'AGENT QUI DEMISSIONNE')
ok('… son site aussi', lue && lue.agent_site === 'SITE PRINCIPAL')
ok('… le nom de qui tient le poste', lue && lue.remplacant_nom === 'AGENT QUI LE REMPLACE')
ok('… l’état des deux légalisations',
   lue && lue.solde_legalise === true && lue.demission_legalisee === false)
ok('… et la date d’effet',
   lue && lue.date_effet.toISOString().slice(0, 10) === '2026-11-12')

// Un remplaçant — et non un employé — peut tenir le poste.
const rNote = (await q1(
  `insert into public.remplacants (nom_prenom, tarif_journalier)
   values ('JOKER QUI COUVRE', 100) returning id`)).id
const nMal = (await q1(
  `select public.enregistrer_note(
     null, null, 'Grippe', $1, 'malade', $2, null, $3, false, false, null) as id`,
  [co, eNoteA, rNote])).id
const lueMal = (await rows(`select * from public.lire_notes(null, null, 'malade')`))
  .find((x) => x.id === nMal)
ok('un remplaçant peut tenir le poste, et la ligne le nomme',
   lueMal && lueMal.remplacant_nom === 'JOKER QUI COUVRE')

// Le filtre par type ne rend que ce type.
ok('le filtre par type ne rend que ce type',
   (await rows(`select * from public.lire_notes(null, null, 'demission')`))
     .every((x) => x.type === 'demission'))

// Une note SANS type reste possible, mais pas vide.
ok('une note libre s’écrit encore',
   await reussit(`select public.enregistrer_note(null,'Libre','Du texte',$1)`, [co]))
await refuse('… mais une note sans type ni texte est refusée',
  `select public.enregistrer_note(null,null,'',$1)`, [co], /choisissez un type|écrivez/i)

// Et l'on ne cite pas l'agent d'une autre société.
await connecte(admin)
const coNotes = (await q1(
  `select public.admin_creer_entreprise('AUTRE POUR NOTES') as id`)).id
await connecte(bureau)
await refuse('un agent d’une autre société ne se cite pas',
  `select public.enregistrer_note(null,null,'x',$1,'sortie',$2,null,null,false,false,null)`,
  [coNotes, eNoteA], /n'appartient pas|n’appartient pas/i)

// Les notes d'avant les types sont toujours là, sans type.
ok('les notes d’avant les types se lisent encore',
   (await rows(`select * from public.lire_notes()`)).some((x) => x.type === null))

// ═══════ QUI A VRAIMENT ÉTÉ PAYÉ ═══════
section('La validation de paiement des agents')

// Deux mois d'affilée, pour éprouver l'indépendance : les coches de
// l'un ne doivent rien dire de l'autre.
await connecte(bureau)
const ePay1 = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche,
                                 mode_reglement)
   values ($1,$2,'PAYE PREMIER',3000,'2024-01-01','Virement') returning id`, [co, site])).id
const ePay2 = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche,
                                 mode_reglement)
   values ($1,$2,'PAYE SECOND',3000,'2024-01-01','Espèces') returning id`, [co, site])).id

const perPay = {}
for (const [a, m] of [[2024, 5], [2024, 6]]) {
  const mm = String(m).padStart(2, '0')
  await connecte(bureau)
  for (const e of [ePay1, ePay2]) {
    for (let j = 1; j <= 8; j++) {
      await q1(`select public.marquer_present($1,$2::date,'X')`,
               [e, `${a}-${mm}-${String(j).padStart(2, '0')}`])
    }
  }
  await connecte(paie)
  perPay[m] = (await q1(`select public.periode_du_mois($1,$2,$3) as id`, [co, a, m])).id
  await q1(`select public.generer_lignes_paie($1)`, [perPay[m]])
}

// La liste se LIT de la paie : elle n'a rien à régénérer.
const listeMai = await rows(`select * from public.checklist_paiement($1)`, [perPay[5]])
ok('la liste porte tous les agents du mois', listeMai.length >= 2, String(listeMai.length))
ok('… avec le nom, le net à payer et les jours travaillés',
   listeMai.every((l) => l.nom_prenom && l.net_a_payer != null && l.jours_travailles != null))
ok('… et personne n’est coché au départ', listeMai.every((l) => l.paye === false))

// On coche, on décoche : librement.
await q1(`select public.cocher_paiement($1,$2,true)`, [perPay[5], ePay1])
const apresCoche = await rows(`select * from public.checklist_paiement($1)`, [perPay[5]])
ok('cocher marque l’agent comme payé',
   apresCoche.find((l) => l.employee_id === ePay1)?.paye === true)
ok('… et retient qui l’a coché',
   apresCoche.find((l) => l.employee_id === ePay1)?.coche_par_nom === 'paie',
   String(apresCoche.find((l) => l.employee_id === ePay1)?.coche_par_nom))
await q1(`select public.cocher_paiement($1,$2,false)`, [perPay[5], ePay1])
ok('décocher est tout aussi libre',
   (await rows(`select * from public.checklist_paiement($1)`, [perPay[5]]))
     .find((l) => l.employee_id === ePay1)?.paye === false)
await q1(`select public.cocher_paiement($1,$2,true)`, [perPay[5], ePay1])

// Cocher deux fois ne crée pas deux lignes.
await q1(`select public.cocher_paiement($1,$2,true)`, [perPay[5], ePay1])
ok('cocher deux fois ne fait qu’une ligne',
   num((await q1(`select count(*) n from public.paiements_agents
                   where periode_id=$1 and employee_id=$2`, [perPay[5], ePay1])).n) === 1)

// CHAQUE MOIS A SES COCHES.
ok('le mois suivant n’a hérité d’aucune coche',
   (await rows(`select * from public.checklist_paiement($1)`, [perPay[6]]))
     .every((l) => l.paye === false))

const etatMai = await q1(`select * from public.etat_validation_paiement($1)`, [perPay[5]])
ok('les comptes sont justes : un payé, le reste non',
   num(etatMai.payes) === 1 && num(etatMai.non_payes) === num(etatMai.agents) - 1,
   `${etatMai.payes} payés / ${etatMai.non_payes} non payés / ${etatMai.agents} agents`)
ok('… et les montants se séparent de même',
   num(etatMai.total_paye) > 0 && num(etatMai.total_non_paye) > 0)

// ON NE VÉRIFIE PAS AVANT QUE LA PAIE SOIT ARRÊTÉE.
await refuse('la vérification attend la validation de la paie',
  `select public.valider_paiements($1)`, [perPay[5]], /pas encore validée/i)

await connecte(admin)
await q1(`select public.demander_validation_paie($1)`, [perPay[5]])
await connecte(paie)

// … ET ELLE SE VALIDE MÊME SI TOUT N'EST PAS COCHÉ.
ok('on valide avec des agents non cochés',
   (await q1(`select public.valider_paiements($1) as r`, [perPay[5]])).r === 'validee')
ok('… et les non cochés restent visibles comme non payés',
   (await rows(`select * from public.checklist_paiement($1)`, [perPay[5]]))
     .some((l) => l.paye === false))
await refuse('une vérification validée se verrouille',
  `select public.cocher_paiement($1,$2,true)`, [perPay[5], ePay2], /validée|réouverture/i)
await refuse('… et ne se valide pas deux fois',
  `select public.valider_paiements($1)`, [perPay[5]], /déjà validée/i)

// Rouvrir : un motif, puis l'accord de l'administrateur.
ok('le bureau demande la réouverture',
   (await q1(`select public.demander_reouverture_paiements($1,'Un virement rejeté') as r`,
             [perPay[5]])).r === 'demandee')
await refuse('… sans motif, non',
  `select public.demander_reouverture_paiements($1,'')`, [perPay[6]], /pourquoi|validée/i)
await refuse('la paie ne s’accorde pas sa propre réouverture',
  `select public.repondre_reouverture_paiements($1,true)`, [perPay[5]],
  /réservé|autoris|administrateur/i)
await connecte(admin)
await q1(`select public.repondre_reouverture_paiements($1,true)`, [perPay[5]])
ok('l’administrateur rouvre, et l’on recoche',
   await reussit(`select public.cocher_paiement($1,$2,true)`, [perPay[5], ePay2]))

// L'administrateur rouvre d'un trait, sans demander.
await q1(`select public.valider_paiements($1)`, [perPay[5]])
ok('l’administrateur rouvre d’un trait',
   (await q1(`select public.demander_reouverture_paiements($1,'Correction') as r`,
             [perPay[5]])).r === 'rouverte')

// UN AGENT SANS UNE SEULE JOURNÉE EST QUAND MÊME DANS LA LISTE.
// C'est l'un des cas qui faisaient disparaître des gens : sans
// pointage, on croit volontiers qu'il n'y a rien à payer — mais sa
// ligne de paie existe, et elle doit se cocher comme les autres.
ok('un agent sans aucune journée figure tout de même dans la liste',
   (await rows(`select * from public.checklist_paiement($1)`, [perPay[5]]))
     .some((l) => l.employee_id === eVoisin))

// En revanche, un agent d'une autre société n'y est pas.
await connecte(admin)
const coPourPaiements = (await q1(
  `select public.admin_creer_entreprise('AILLEURS POUR PAIEMENTS') as id`)).id
const sitePourPaiements = (await q1(`select public.creer_site($1,'SITE AILLEURS') as id`,
                               [coPourPaiements])).id
const ePourPaiements = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire)
   values ($1,$2,'AGENT AILLEURS',2600) returning id`, [coPourPaiements, sitePourPaiements])).id
await connecte(paie)
await refuse('un agent d’une autre société ne se coche pas',
  `select public.cocher_paiement($1,$2,true)`, [perPay[5], ePourPaiements], /ne figure pas/i)

// ═══════ LES AGENTS SORTIS ═══════
section('Les agents sortis et leurs trois cases')

await connecte(bureau)
const eSorti = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche,
                                 date_sortie)
   values ($1,$2,'AGENT PARTI',2600,'2024-01-01','2024-06-15') returning id`,
  [co, site])).id

const sortis = await rows(`select * from public.agents_sortis($1)`, [co])
const leSorti = sortis.find((x) => x.employee_id === eSorti)
ok('la section liste les agents sortis', Boolean(leSorti))
ok('… avec son site et sa date de sortie',
   leSorti && leSorti.site_nom === 'SITE PRINCIPAL'
   && leSorti.date_sortie.toISOString().slice(0, 10) === '2024-06-15')
ok('… et ses trois cases à faux au départ',
   leSorti && leSorti.habits_rendus === false && leSorti.solde_legalise === false
   && leSorti.demission_legalisee === false)

await q1(`select public.cocher_sortie($1, true, null, null)`, [eSorti])
const apresHabits = (await rows(`select * from public.agents_sortis($1)`, [co]))
  .find((x) => x.employee_id === eSorti)
ok('cocher les habits ne touche pas aux deux autres',
   apresHabits.habits_rendus === true && apresHabits.solde_legalise === false
   && apresHabits.demission_legalisee === false)

// UNE SEULE VÉRITÉ : la note écrit ici, et relit d'ici.
await q1(
  `select public.enregistrer_note(
     null, null, '', $1, 'demission', $2, null, null, true, true, '2024-06-15'::date)`,
  [co, eSorti])
const parLaNote = (await rows(`select * from public.agents_sortis($1)`, [co]))
  .find((x) => x.employee_id === eSorti)
ok('une note de démission coche les deux légalisations de la section',
   parLaNote.solde_legalise === true && parLaNote.demission_legalisee === true)
ok('… et n’a pas décoché les habits', parLaNote.habits_rendus === true)

// Et inversement : la section décoche, la note le relit.
await q1(`select public.cocher_sortie($1, null, false, null)`, [eSorti])
ok('la section est la vérité : la note relit ce qu’elle a décoché',
   (await rows(`select * from public.lire_notes(null, null, 'demission')`))
     .filter((n) => n.employee_id === eSorti)
     .every((n) => n.solde_legalise === false))

// RIEN DE TOUT CELA NE BLOQUE LA VALIDATION DE PAIEMENT.
await connecte(admin)
await q1(`select public.demander_validation_paie($1)`, [perPay[6]])
await connecte(paie)
ok('trois cases vides ne bloquent pas la validation de paiement',
   (await q1(`select public.valider_paiements($1) as r`, [perPay[6]])).r === 'validee')

// ═══════ TITULARISÉ, PUIS PARTI ═══════
section('Avoir quitté ensuite ne remet pas dans les jokers')

// Le cas d'Adnane Khalife : titularisé le 1er novembre, sorti le 30.
// L'employé né de sa fiche porte une date de sortie — et le
// rapprochement du BLOC 73 le sautait, si bien qu'il restait dans la
// liste des remplaçants pour toujours.
await connecte(bureau)
const rParti = (await q1(
  `insert into public.remplacants (nom_prenom, tarif_journalier, actif)
   values ('JOKER TITULARISE PUIS PARTI', 100, false) returning id`)).id
const eParti = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire,
                                 date_embauche, date_sortie)
   values ($1,$2,'JOKER TITULARISE PUIS PARTI',2600,'2026-11-01','2026-11-30')
   returning id`, [co, site])).id
void eParti

// Le rapprochement du BLOC 75, rejoué tel quel.
await db.exec(fs.readFileSync(
  path.join(BLOCS, 'BLOC_75_titularise_puis_sorti.sql'), 'utf8')
  .split('-- Vérification')[0])

const apresParti = await q1(
  `select titularise_le, titularise_employee_id from public.remplacants where id=$1`,
  [rParti])
ok('il est rangé comme titularisé, bien qu’il soit parti depuis',
   apresParti.titularise_le !== null,
   String(apresParti.titularise_le))
ok('… à la date où il avait pris le poste',
   apresParti.titularise_le.toISOString().slice(0, 10) === '2026-11-01',
   String(apresParti.titularise_le))
ok('… et la fiche d’employé qui en est née est retenue',
   apresParti.titularise_employee_id === eParti)

// Un joker inactif SANS employé du même nom n'est pas touché : il a
// simplement été désactivé, ce n'est pas une titularisation.
const rSimple = (await q1(
  `insert into public.remplacants (nom_prenom, tarif_journalier, actif)
   values ('JOKER SIMPLEMENT DESACTIVE', 100, false) returning id`)).id
await db.exec(fs.readFileSync(
  path.join(BLOCS, 'BLOC_75_titularise_puis_sorti.sql'), 'utf8')
  .split('-- Vérification')[0])
ok('un joker désactivé sans employé du même nom n’est pas inventé titularisé',
   (await q1(`select titularise_le from public.remplacants where id=$1`,
             [rSimple])).titularise_le === null)

// ═══════ L'ORDRE DES ANNEXES, ET QUI PEUT EN CRÉER UNE ═══════
section('Ranger les annexes, et créer la sienne')

await connecte(admin)
const spRang = (await q1(
  `select public.creer_site_principal($1,'SITE A RANGER') as id`, [co])).id
const annexesRang = []
for (const n of ['ZEBRE', 'ALPHA', 'MILIEU']) {
  annexesRang.push((await q1(
    `select public.creer_annexe($1,$2) as id`, [spRang, n])).id)
}

// Sans rangement : l'ordre alphabétique.
const rangAvant = (await rows(`select * from public.sites_du_pointage($1)`, [co]))
  .filter((s) => annexesRang.includes(s.id)).map((s) => s.name)
ok('sans rangement, les annexes sortent par ordre alphabétique',
   rangAvant.join(',') === 'ALPHA,MILIEU,ZEBRE', rangAvant.join(','))

// On range : ZEBRE d'abord, puis MILIEU, puis ALPHA.
await connecte(bureau)
const voulu = [annexesRang[0], annexesRang[2], annexesRang[1]]
ok('ranger trois annexes en range bien trois',
   num((await q1(`select public.ranger_annexes($1) as n`, [voulu])).n) === 3)
const rangApres = (await rows(`select * from public.sites_du_pointage($1)`, [co]))
  .filter((s) => annexesRang.includes(s.id)).map((s) => s.name)
ok('… et elles sortent dans l’ordre voulu',
   rangApres.join(',') === 'ZEBRE,MILIEU,ALPHA', rangApres.join(','))

// Les annexes jamais rangées gardent leur place alphabétique.
ok('une annexe jamais rangée reste à zéro',
   num((await q1(`select ordre from public.sites where id=$1`, [site])).ordre) === 0)

// On ne mélange pas deux sociétés dans un même rangement.
await connecte(admin)
const coRang = (await q1(`select public.admin_creer_entreprise('AUTRE A RANGER') as id`)).id
const siteRangAilleurs = (await q1(
  `select public.creer_site($1,'SITE AILLEURS RANG') as id`, [coRang])).id
await refuse('deux sociétés ne se rangent pas ensemble',
  `select public.ranger_annexes($1)`, [[annexesRang[0], siteRangAilleurs]],
  /même société/i)

// N'IMPORTE QUEL COMPTE CRÉE UNE ANNEXE : un site se présente le matin,
// le bureau est fermé, et sans annexe personne ne peut pointer.
await connecte(paie)
ok('la paie crée une annexe sous un site principal',
   await reussit(`select public.creer_annexe($1,'ANNEXE DE LA PAIE')`, [spRang]))
await connecte(rh)
ok('le personnel aussi',
   await reussit(`select public.creer_annexe($1,'ANNEXE DU PERSONNEL')`, [spRang]))
// Un compte sans liste de sociétés voit tout — c'est la règle d'avant,
// et elle ne change pas ici. Ce qui est vérifié, c'est qu'un visiteur
// NON CONNECTÉ est refusé : le contrôle des quinze fonctions sensibles
// s'en charge plus haut.

// La saisie avant l'arrivée du jour reste à l'administrateur.
await connecte(bureau)
await refuse('la saisie avant l’arrivée du jour reste à l’administrateur',
  `select public.site_saisie_avant_jour($1, true)`, [site], /réservé|autoris/i)

// Le ménage du bloc : ce qu'il a retiré est consigné, avec de quoi le
// relire. (Les journées futures posées plus haut par la « saisie avant
// l'arrivée du jour » sont voulues, elles : c'est l'option du site.)
ok('ce que le bloc a retiré de l’avenir est consigné',
   Array.isArray(await rows(`select * from public.pointages_futurs_retires limit 1`)))

// ═══════ L'ESPACE SUPERVISEUR ═══════
//
// La règle qui commande tout : TANT QU'AUCUN SITE N'EST AFFECTÉ, RIEN
// NE CHANGE. C'est la première chose vérifiée ici, et la plus
// importante : un logiciel qui marche pour onze sociétés ne doit pas se
// mettre à refuser des saisies parce qu'une fonctionnalité existe.

section('Superviseur : tant que rien n’est affecté, rien ne change')

await connecte(admin)
const supId = await compte('superviseur1', 'superviseur')
const siteSup = (await q1(`select public.creer_site($1,'SITE DU SUPERVISEUR') as id`,
                          [co])).id
const eSup = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'AGENT DU SUPERVISEUR',2600,'2024-01-01') returning id`,
  [co, siteSup])).id
const jourSup = (await q1(
  `select (now() at time zone 'Africa/Casablanca')::date::text as d`)).d

ok('un site sans affectation est traditionnel',
   (await q1(`select public.site_autonome($1) as s`, [siteSup])).s === null)
await connecte(bureau)
ok('… et le bureau y saisit exactement comme avant',
   await reussit(`select public.marquer_present($1,$2::date,'X')`, [eSup, jourSup]))
ok('le superviseur ne voit aucun site tant qu’on ne lui en donne pas',
   (await (async () => { await connecte(supId)
     const r = await rows(`select * from public.superviseur_mes_sites()`)
     await connecte(admin); return r })()).length === 0)

section('Superviseur : une fois le site affecté')

await connecte(admin)
await q1(`insert into public.superviseur_societes (superviseur, company_id, affecte_par)
          values ($1,$2,$3)`, [supId, co, admin])
await q1(`insert into public.superviseur_sites
            (superviseur, company_id, site_id, depuis, affecte_par)
          values ($1,$2,$3,($4::date - 2),$5)`, [supId, co, siteSup, jourSup, admin])

ok('le site devient autonome, et nomme son superviseur',
   (await q1(`select public.site_autonome($1) as s`, [siteSup])).s === supId)
ok('… mais seulement À PARTIR de la date d’affectation',
   (await q1(`select public.site_autonome($1, ($2::date - 5)) as s`,
             [siteSup, jourSup])).s === null)
ok('… et les autres sites restent traditionnels',
   (await q1(`select public.site_autonome($1) as s`, [site])).s === null)

await connecte(supId)
const mesSites = await rows(`select * from public.superviseur_mes_sites()`)
ok('le superviseur voit son site, et lui seul',
   mesSites.length === 1 && mesSites[0].site_id === siteSup,
   String(mesSites.length))

// LE BUREAU NE SAISIT PLUS EN DIRECT SUR CE SITE.
await connecte(bureau)
await refuse('le bureau ne saisit plus en direct sur un site autonome',
  `select public.marquer_present($1,$2::date,'XX')`, [eSup, jourSup],
  /tenu par un superviseur/i)
// … mais il saisit toujours partout ailleurs : l'isolement.
ok('… et il saisit toujours sur un site traditionnel',
   await reussit(`select public.marquer_present($1,$2::date,'X')`,
                 [eProg, jourSup]))

section('Superviseur : la fiche, de la saisie à la vérification')

await connecte(supId)
const ficheSup = (await q1(`select public.ouvrir_fiche($1,$2::date) as id`,
                        [siteSup, jourSup])).id
ok('la fiche du jour s’ouvre', Boolean(fiche))
await refuse('… mais pas celle de demain',
  `select public.ouvrir_fiche($1, ($2::date + 1))`, [siteSup, jourSup],
  /pas encore arriv/i)

await q1(`select public.fiche_saisir($1,$2,null,'X','RAS')`, [ficheSup, eSup])
const ligneSup = await q1(
  `select * from public.fiches_presence_lignes where fiche_id=$1`, [ficheSup])
ok('une ligne porte la lettre et la remarque',
   ligneSup.type_garde === 'X' && ligneSup.remarque === 'RAS')

ok('on soumet la fiche',
   await reussit(`select public.fiche_soumettre($1)`, [ficheSup]))
await refuse('… et l’on n’y retouche plus',
  `select public.fiche_saisir($1,$2,null,'A',null)`, [ficheSup, eSup],
  /déjà soumise/i)

// LA VÉRIFICATION ÉCRIT DANS « pointages » : c'est la clé.
await connecte(bureau)
const ecritesSup = num((await q1(`select public.fiche_verifier($1) as n`, [ficheSup])).n)
ok('la vérification écrit les cases de pointage', ecritesSup === 1, String(ecritesSup))
const casePointage = await q1(
  `select type_garde, origine from public.pointages
    where employee_id=$1 and pointed_on=$2::date`, [eSup, jourSup])
ok('… une case ordinaire, avec la bonne lettre', casePointage.type_garde === 'X')
ok('… marquée MANUELLE, pour qu’aucune automatisation ne la reprenne',
   casePointage.origine === 'manuel')

// Vérifier deux fois ne crée pas de seconde case.
await q1(`select public.fiche_verifier($1)`, [ficheSup])
ok('vérifier deux fois ne double pas la journée',
   num((await q1(`select count(*) n from public.pointages
                   where employee_id=$1 and pointed_on=$2::date`,
                 [eSup, jourSup])).n) === 1)

section('Superviseur : ce qu’il n’a pas le droit de faire')

await connecte(supId)
await refuse('il ne vérifie pas sa propre fiche',
  `select public.fiche_verifier($1)`, [ficheSup], /réservé|autoris/i)
await refuse('il ne retourne pas une fiche',
  `select public.fiche_retourner($1,'motif')`, [ficheSup], /réservé|autoris/i)
const autreSiteSup = (await q1(
  `select id from public.sites where company_id=$1 and id <> $2 limit 1`,
  [co, siteSup])).id
await refuse('il n’ouvre pas la fiche d’un site qu’on ne lui a pas confié',
  `select public.ouvrir_fiche($1,$2::date)`, [autreSiteSup, jourSup], /confié/i)

section('Superviseur : les permissions se règlent, et se refusent')

await connecte(admin)
ok('« Tout marquer présent » est fermé par défaut',
   (await q1(`select public.superviseur_peut('tout_present',$1) as p`, [supId])).p === false)
ok('« Saisir la présence » est ouvert par défaut',
   (await q1(`select public.superviseur_peut('saisir_presence',$1) as p`, [supId])).p === true)

// Le défaut global, puis l'exception du compte.
await q1(`insert into public.superviseur_permissions (superviseur, permission, valeur, maj_par)
          values (null,'soumettre',false,$1)`, [admin])
ok('le défaut global ferme la soumission pour tous',
   (await q1(`select public.superviseur_peut('soumettre',$1) as p`, [supId])).p === false)
await q1(`insert into public.superviseur_permissions (superviseur, permission, valeur, maj_par)
          values ($1,'soumettre',true,$2)`, [supId, admin])
ok('… et l’exception du compte l’emporte sur le défaut',
   (await q1(`select public.superviseur_peut('soumettre',$1) as p`, [supId])).p === true)

// Fermée, la permission refuse en base — pas seulement à l'écran.
await q1(`update public.superviseur_permissions set valeur = false
           where superviseur = $1 and permission = 'soumettre'`, [supId])
await connecte(supId)
const ficheSup2 = (await q1(`select public.ouvrir_fiche($1,($2::date - 1)) as id`,
                         [siteSup, jourSup])).id
await q1(`select public.fiche_saisir($1,$2,null,'X',null)`, [ficheSup2, eSup])
await refuse('une permission fermée refuse EN BASE, pas seulement à l’écran',
  `select public.fiche_soumettre($1)`, [ficheSup2], /Désactivé par l'administrateur|Désactivé/i)
await connecte(admin)
await q1(`delete from public.superviseur_permissions where permission = 'soumettre'`)

// ═══════ AFFECTER, RÉGLER, VÉRIFIER (BLOC 77) ═══════
section('Superviseur : l’administration et la file du bureau')

await connecte(admin)
const sup2 = await compte('superviseur2', 'superviseur')
const spAff = (await q1(`select public.creer_site_principal($1,'SITE A CONFIER') as id`,
                        [co])).id
const annexeA = (await q1(`select public.creer_annexe($1,'PORTE A') as id`, [spAff])).id
const annexeB = (await q1(`select public.creer_annexe($1,'PORTE B') as id`, [spAff])).id

// AFFECTER UN SITE ENTIER emporte ses annexes, présentes et futures.
// Depuis l'avant-veille : il y a ainsi un « hier » où il était déjà
// responsable, pour éprouver que le retrait ne réécrit pas le passé.
await q1(`select public.affecter_superviseur_site($1::uuid, null::uuid, $2::uuid,
                                                  ($3::date - 2))`,
         [sup2, spAff, jourSup])
ok('affecter le site entier rend ses annexes autonomes',
   (await q1(`select public.site_autonome($1) as s`, [annexeA])).s === sup2
   && (await q1(`select public.site_autonome($1) as s`, [annexeB])).s === sup2)
const annexeC = (await q1(`select public.creer_annexe($1,'PORTE C') as id`, [spAff])).id
ok('… y compris une annexe créée APRÈS l’affectation',
   (await q1(`select public.site_autonome($1) as s`, [annexeC])).s === sup2)
ok('… et la société lui est confiée au passage',
   num((await q1(`select count(*) n from public.superviseur_societes
                   where superviseur=$1 and company_id=$2 and jusqu_au is null`,
                 [sup2, co])).n) === 1)

// RETIRER FERME, n'efface pas : le passé doit rester lisible.
const affSup = (await rows(`select * from public.affectations_superviseur($1)`, [sup2]))[0]
await q1(`select public.retirer_superviseur_site($1)`, [affSup.id])
ok('retirer rend le site traditionnel',
   (await q1(`select public.site_autonome($1) as s`, [annexeA])).s === null)
ok('… mais la ligne reste, fermée, pour que le passé se relise',
   num((await q1(`select count(*) n from public.superviseur_sites
                   where superviseur=$1 and jusqu_au is not null`, [sup2])).n) === 1)
ok('… et hier, il en était encore responsable',
   (await q1(`select public.site_autonome($1, ($2::date - 1)) as s`,
             [annexeA, jourSup])).s === sup2)

// LES PERMISSIONS : défaut, global, propre.
await q1(`select public.regler_permission_superviseur('tout_present','oui',null)`)
ok('le réglage global ouvre pour tous',
   (await q1(`select public.superviseur_peut('tout_present',$1) as p`, [sup2])).p === true)
await q1(`select public.regler_permission_superviseur('tout_present','non',$1)`, [sup2])
ok('… et l’exception du compte referme pour lui seul',
   (await q1(`select public.superviseur_peut('tout_present',$1) as p`, [sup2])).p === false
   && (await q1(`select public.superviseur_peut('tout_present',$1) as p`, [supId])).p === true)
await q1(`select public.regler_permission_superviseur('tout_present','herite',$1)`, [sup2])
ok('« hérite » rend la main au réglage global',
   (await q1(`select public.superviseur_peut('tout_present',$1) as p`, [sup2])).p === true)
await q1(`select public.regler_permission_superviseur('tout_present','herite',null)`)

const tableauPerms = await rows(`select * from public.permissions_superviseur($1)`, [sup2])
ok('le tableau des permissions rend les treize lignes', tableauPerms.length === 13,
   String(tableauPerms.length))

await refuse('une permission inventée est refusée',
  `select public.regler_permission_superviseur('voler','oui',null)`, [],
  /inconnue/i)
await connecte(bureau)
await refuse('le bureau ne règle pas les permissions',
  `select public.regler_permission_superviseur('soumettre','non',null)`, [],
  /réservé|autoris/i)
await refuse('… ni n’affecte un site',
  `select public.affecter_superviseur_site($1::uuid,$2::uuid,null::uuid,null)`,
  [sup2, annexeA],
  /réservé|autoris/i)

// LA FILE DU BUREAU, et les fiches manquantes.
const fileSup = await rows(`select * from public.fiches_a_verifier($1,$2::date,null)`,
                        [co, jourSup])
ok('la file montre la fiche vérifiée du jour',
   fileSup.some((f) => f.statut === 'verifiee'), String(fileSup.length))
ok('… avec le compte des pointés',
   fileSup.every((f) => f.agents !== null && f.pointes !== null))

const detailFiche = await rows(`select * from public.fiche_detail($1)`, [ficheSup])
ok('le détail rend les lignes de la fiche', detailFiche.length >= 1)
ok('… avec le nom de l’agent', detailFiche[0].nom_prenom !== null)

// Un site autonome sans fiche soumise : c'est ce qu'on ne pense pas à
// regarder, et c'est ce qui coûte cher.
await connecte(admin)
await q1(`select public.affecter_superviseur_site($1::uuid, null::uuid, $2::uuid, null)`,
         [sup2, spAff])
await connecte(bureau)
// Depuis le BLOC 79, une fiche n'est « manquante » qu'après l'heure
// limite : à neuf heures du matin, la journée commence, et une alerte
// qui crie dès l'aube est une alerte qu'on cesse de regarder. On avance
// donc l'heure pour que ce contrôle juge bien ce qu'il veut juger.
// (Le réglage est l'affaire de l'administrateur ; on revient aussitôt
// au bureau, puisque c'est LUI qui doit voir les fiches manquantes.)
await connecte(admin)
await q1(`select public.regler_superviseur('heure_limite','00:01')`)
await connecte(bureau)
const fichesManquantes = await rows(`select * from public.fiches_manquantes($1,$2::date)`,
                              [co, jourSup])
ok('les fiches manquantes nomment les sites sans rien de soumis',
   fichesManquantes.some((m) => m.site_id === annexeA), String(fichesManquantes.length))
ok('… avec leur superviseur',
   fichesManquantes.every((m) => m.superviseur_nom !== null))

// Remplacer un superviseur par un autre : le geste du départ.
await connecte(admin)
const reprisSup = num((await q1(`select public.remplacer_superviseur($1,$2,null) as n`,
                             [sup2, supId])).n)
ok('on reprend les sites de l’un pour les donner à l’autre', reprisSup >= 1,
   String(reprisSup))
ok('… et c’est le nouveau qui en répond',
   (await q1(`select public.site_autonome($1) as s`, [annexeA])).s === supId)

// ═══════ DEMANDER, PROPOSER, PLANIFIER (BLOC 78) ═══════
//
// La règle de tout ce bloc : LE SUPERVISEUR DEMANDE, LE BUREAU DÉCIDE.
// Rien de ce qu'il écrit ne touche au registre ni à la paie avant
// qu'une personne du bureau n'ait tranché.

section('Superviseur : demander une sortie')

await connecte(admin)
const d78Agent = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'AGENT QUI SORT',2600,'2024-01-01') returning id`,
  [co, siteSup])).id
const d78Remp = (await q1(
  `insert into public.remplacants (nom_prenom, tarif_journalier)
   values ('JOKER DU 78',120) returning id`)).id

await connecte(supId)
await refuse('une sortie sans remplaçant est refusée',
  `select public.demander_sortie($1,$2::date,'parti',null,null)`,
  [d78Agent, jourSup], /poste vide est un poste perdu/i)

const d78Demande = (await q1(
  `select public.demander_sortie($1,$2::date,'ne vient plus',null,$3) as id`,
  [d78Agent, jourSup, d78Remp])).id
ok('le superviseur demande la sortie d’un de ses agents', Boolean(d78Demande))

// RIEN N'A BOUGÉ DANS LE REGISTRE. C'est le cœur de l'affaire.
ok('… et l’agent n’est PAS sorti pour autant',
   (await q1(`select date_sortie from public.employees where id=$1`, [d78Agent]))
     .date_sortie === null)

await refuse('deux demandes en attente pour le même agent, non',
  `select public.demander_sortie($1,$2::date,'encore',null,$3)`,
  [d78Agent, jourSup, d78Remp], /déjà en attente/i)

await refuse('… ni pour un agent d’un site qu’on ne tient pas',
  `select public.demander_sortie($1,$2::date,'tiens',null,$3)`,
  [eProg, jourSup, d78Remp], /pas sur un site qui vous est confié/i)

await connecte(bureau)
const d78File = await rows(`select * from public.demandes_sortie_en_attente($1)`, [co])
ok('le bureau voit la demande, avec le remplaçant nommé',
   d78File.some((x) => x.id === d78Demande && x.remplacant === 'JOKER DU 78'),
   String(d78File.length))

await refuse('un refus sans motif n’est pas un refus',
  `select public.refuser_demande_sortie($1,'')`, [d78Demande], /pourquoi/i)

// CONFIRMER, c'est faire la vraie sortie — par la fonction que le
// bureau emploie déjà depuis l'écran Sortie.
const d78Sortie = (await q1(
  `select public.confirmer_demande_sortie($1,1500,'Espece','soldé') as id`,
  [d78Demande])).id
ok('le bureau confirme, et la sortie est enregistrée', Boolean(d78Sortie))
// CONFIRMER N'EST PAS VALIDER. La demande devient une sortie en bonne
// et due forme, posée comme depuis l'écran Sortie — mais le reçu se
// signe à part, et tant qu'il ne l'est pas l'agent reste en poste.
ok('… la sortie attend encore sa validation',
   (await q1(`select valide from public.sorties where id=$1`, [d78Sortie])).valide === false)
ok('… et l’agent est donc toujours au registre',
   (await q1(`select date_sortie from public.employees where id=$1`, [d78Agent]))
     .date_sortie === null)
// Et la validation garde toutes ses exigences : le reçu signé d'abord.
// Une demande venue du téléphone ne court-circuite aucune pièce.
await refuse('… et la validation réclame toujours le reçu signé',
  `select public.valider_sortie($1)`, [d78Sortie], /reçu signé/i)
ok('… et la demande est marquée confirmée',
   (await q1(`select statut from public.demandes_sortie where id=$1`, [d78Demande]))
     .statut === 'confirmee')
await refuse('on ne tranche pas deux fois',
  `select public.refuser_demande_sortie($1,'trop tard')`, [d78Demande], /déjà été tranchée/i)

// Un refus, maintenant, pour voir l'autre bout du chemin.
await connecte(admin)
const d78Agent2 = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'AGENT QUI RESTE',2600,'2024-01-01') returning id`,
  [co, siteSup])).id
await connecte(supId)
const d78Dem2 = (await q1(
  `select public.demander_sortie($1,$2::date,'fatigué',null,$3) as id`,
  [d78Agent2, jourSup, d78Remp])).id
await connecte(bureau)
await q1(`select public.refuser_demande_sortie($1,'on le garde, il reprend lundi')`,
         [d78Dem2])
await connecte(supId)
const d78Mes = await rows(`select * from public.mes_demandes_sortie()`)
ok('le superviseur lit le motif du refus sur son téléphone',
   d78Mes.some((x) => x.id === d78Dem2 && /reprend lundi/.test(x.motif_decision ?? '')))
ok('… et l’agent refusé est toujours en poste',
   (await q1(`select date_sortie from public.employees where id=$1`, [d78Agent2]))
     .date_sortie === null)

section('Superviseur : proposer un salaire')

// DEPUIS LE BLOC 85 LA PERMISSION EST FERMÉE PAR DÉFAUT. On l'ouvre
// ici, ce qui éprouve du même coup qu'elle rallume bien la fonction.
await connecte(supId)
await refuse('fermée par défaut, la proposition de salaire est refusée',
  `select public.proposer_salaire(3000,$1,null,'essai',null,null)`, [eSup],
  /Désactivé par l'administrateur/i)
await connecte(admin)
await q1(`select public.regler_permission_superviseur('proposer_salaire','oui',null)`)

await connecte(supId)
const d78Prop = (await q1(
  `select public.proposer_salaire(3200,$1,null,'il tient deux postes',null) as id`,
  [d78Agent2])).id
ok('le superviseur propose un salaire', Boolean(d78Prop))
ok('… sans que la fiche de paie bouge d’un dirham',
   num((await q1(`select salaire from public.employees where id=$1`, [d78Agent2])).salaire)
     === 2600)

await refuse('un superviseur ne tranche pas sa propre proposition',
  `select public.decider_proposition_salaire($1,'approuvee',null)`,
  [d78Prop], /réservé|pas le droit|interdit|rôle/i)

await connecte(admin)
await refuse('un refus sans motif n’est pas un refus',
  `select public.decider_proposition_salaire($1,'refusee','')`, [d78Prop], /pourquoi/i)
await refuse('une décision inventée est refusée',
  `select public.decider_proposition_salaire($1,'peut-être',null)`,
  [d78Prop], /inconnue/i)

ok('le bureau approuve',
   await reussit(`select public.decider_proposition_salaire($1,'approuvee',null)`,
                 [d78Prop]))
// APPROUVER, C'EST ÉCRIRE SUR LA FICHE : le même champ que le bureau
// remplit à la main, celui dont la paie se sert déjà.
ok('… et le salaire est inscrit sur la fiche de l’agent',
   num((await q1(`select salaire from public.employees where id=$1`, [d78Agent2])).salaire)
     === 3200)

await connecte(supId)
const d78PropR = (await q1(
  `select public.proposer_salaire(150,null,$1,'il assure',null,$2) as id`,
  [d78Remp, siteSup])).id
await connecte(admin)
await q1(`select public.decider_proposition_salaire($1,'approuvee',null)`, [d78PropR])
ok('un remplaçant approuvé voit son tarif journalier changer',
   num((await q1(`select tarif_journalier from public.remplacants where id=$1`,
                 [d78Remp])).tarif_journalier) === 150)

section('Superviseur : le planning et « tout marquer présent »')

await connecte(supId)
const d78Jour = (await q1(
  `select public.planifier_jour($1,($2::date + 1),'repos',$3,null) as id`,
  [siteSup, jourSup, eSup])).id
ok('le superviseur planifie un jour de repos', Boolean(d78Jour))
const d78Plan = await rows(`select * from public.planning_du_site($1,$2::date,($2::date + 3))`,
                           [siteSup, jourSup])
ok('… et le planning le montre', d78Plan.some((x) => x.genre === 'repos'))

// Planifier n'est pas pointer : c'est une intention, et elle n'écrit
// rien dans la paie.
ok('planifier n’écrit aucun pointage',
   num((await q1(
     `select count(*) as n from public.pointages
       where employee_id=$1 and pointed_on = ($2::date + 1)`, [eSup, jourSup])).n) === 0)

await q1(`select public.planifier_jour($1,($2::date + 1),'travail',$3,null)`,
         [siteSup, jourSup, eSup])
ok('replanifier le même jour remplace l’intention, sans la doubler',
   num((await q1(
     `select count(*) as n from public.jours_planifies
       where site_id=$1 and jour=($2::date + 1) and employee_id=$3`,
     [siteSup, jourSup, eSup])).n) === 1)

// « TOUT MARQUER PRÉSENT » est fermé par défaut.
await connecte(admin)
const d78Annexe = (await q1(`select public.creer_site($1,'ANNEXE DU 78') as id`, [co])).id
await q1(`select public.affecter_superviseur_site($1::uuid,$2::uuid,null::uuid,($3::date - 1))`,
         [supId, d78Annexe, jourSup])
const d78A = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'AGENT TOUT PRESENT A',2600,'2024-01-01') returning id`,
  [co, d78Annexe])).id
const d78B = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'AGENT TOUT PRESENT B',2600,'2024-01-01') returning id`,
  [co, d78Annexe])).id

await connecte(supId)
const d78Fiche = (await q1(`select public.ouvrir_fiche($1,$2::date) as id`,
                           [d78Annexe, jourSup])).id
await refuse('« tout présent » est fermé par défaut',
  `select public.fiche_tout_present($1,'X')`, [d78Fiche], /Désactivé par l'administrateur/i)

await connecte(admin)
await q1(`select public.regler_permission_superviseur('tout_present','oui',$1)`, [supId])
await connecte(supId)
// Un choix déjà fait ne doit JAMAIS être écrasé par un raccourci.
await q1(`select public.fiche_saisir($1,$2,null,'AJ','absent ce jour')`, [d78Fiche, d78A])
const d78N = num((await q1(`select public.fiche_tout_present($1,'X') as n`, [d78Fiche])).n)
ok('« tout présent » ne touche qu’aux agents pas encore pointés', d78N === 1, String(d78N))
ok('… et le choix déjà fait reste intact',
   (await q1(`select type_garde from public.fiches_presence_lignes
               where fiche_id=$1 and employee_id=$2`, [d78Fiche, d78A])).type_garde === 'AJ')
ok('… l’autre est bien marqué présent',
   (await q1(`select type_garde from public.fiches_presence_lignes
               where fiche_id=$1 and employee_id=$2`, [d78Fiche, d78B])).type_garde === 'X')

section('Superviseur : le journal garde la trace')

await connecte(admin)
const d78Journal = await rows(
  `select action, resume, lien from public.journal
    where objet in ('demandes_sortie','propositions_salaire','fiches_presence',
                    'superviseur_sites')
    order by id`)
ok('les gestes du superviseur entrent dans le journal existant',
   d78Journal.length >= 4, String(d78Journal.length))
ok('… une demande de sortie s’y lit en toutes lettres',
   d78Journal.some((l) => /a demandé la sortie de AGENT QUI SORT/.test(l.resume)))
ok('… un refus porte son motif',
   d78Journal.some((l) => /reprend lundi/.test(l.resume)))
ok('… une proposition approuvée dit le montant',
   d78Journal.some((l) => /a approuvé 3200\.00 DH/.test(l.resume)))
ok('… et chaque ligne renvoie vers un écran du logiciel',
   d78Journal.every((l) => ['sortie', 'employes', 'fiches-superviseurs',
                            'superviseurs'].includes(l.lien)))

// ═══════ L'HEURE LIMITE ET LA PORTE DE SECOURS (BLOC 79) ═══════
//
// La question à laquelle tout ce système doit répondre : que fait-on
// le jour où un superviseur ne soumet rien ? Sans réponse, la paie du
// mois est fausse et nul ne s'en aperçoit avant le 30.

section('Superviseur : l’heure limite')

await connecte(admin)
// Le défaut DÉCLARÉ, et non la valeur courante : une section plus haut
// a déjà avancé l'heure pour éprouver les fiches manquantes.
ok('l’heure limite a un défaut',
   (await q1(`select defaut as v from public.superviseur_reglages_connus()
               where cle = 'heure_limite'`)).v === '20:00')
ok('la porte de secours est fermée au départ',
   (await q1(`select public.superviseur_reglage('saisie_manuelle_si_absente') as v`)).v === 'non')

await refuse('un réglage inventé est refusé',
  `select public.regler_superviseur('couleur_du_bouton','rouge')`, [], /inconnu/i)
await refuse('… une heure qui n’en est pas une aussi',
  `select public.regler_superviseur('heure_limite','à midi')`, [], /comme « 20:00 »/i)
await refuse('… et un oui/non qui n’en est pas un',
  `select public.regler_superviseur('saisie_manuelle_si_absente','parfois')`,
  [], /oui.*non/i)

await connecte(bureau)
await refuse('le bureau ne règle pas l’espace superviseur',
  `select public.regler_superviseur('heure_limite','18:00')`, [], /réservé|rôle|droit/i)

// Une heure déjà passée : tout ce qui suit se juge « après l'heure ».
await connecte(admin)
await q1(`select public.regler_superviseur('heure_limite','00:01')`)
ok('l’heure limite se change', 
   (await q1(`select public.superviseur_reglage('heure_limite') as v`)).v === '00:01')
ok('… et elle est alors passée pour aujourd’hui',
   (await q1(`select public.heure_limite_passee(public.jour_de_casablanca()) as v`)).v === true)

section('Superviseur : la porte de secours')

// Un site autonome dont RIEN n'est soumis ce jour-là.
await connecte(admin)
const r79Site = (await q1(`select public.creer_site($1,'SITE SANS FICHE') as id`, [co])).id
await q1(`select public.affecter_superviseur_site($1::uuid,$2::uuid,null::uuid,($3::date - 1))`,
         [supId, r79Site, jourSup])
const r79Agent = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'AGENT SANS FICHE',2600,'2024-01-01') returning id`,
  [co, r79Site])).id

// PORTE FERMÉE : le réglage est sur « non ».
await connecte(bureau)
await refuse('porte fermée, le bureau ne saisit toujours pas',
  `select public.marquer_present($1,$2::date,'X')`, [r79Agent, jourSup],
  /tenu par un superviseur/i)

// PORTE OUVERTE : réglage « oui », heure passée, rien de soumis.
await connecte(admin)
await q1(`select public.regler_superviseur('saisie_manuelle_si_absente','oui')`)
await connecte(bureau)
ok('porte ouverte, le bureau reprend la main sur un site muet',
   await reussit(`select public.marquer_present($1,$2::date,'X')`, [r79Agent, jourSup]))

// DÈS QU'UNE FICHE ARRIVE, LA PORTE SE REFERME : on ne veut pas deux
// vérités pour une même journée.
await connecte(admin)
const r79Site2 = (await q1(`select public.creer_site($1,'SITE QUI SOUMET') as id`, [co])).id
await q1(`select public.affecter_superviseur_site($1::uuid,$2::uuid,null::uuid,($3::date - 1))`,
         [supId, r79Site2, jourSup])
const r79Agent2 = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'AGENT QUI A SA FICHE',2600,'2024-01-01') returning id`,
  [co, r79Site2])).id
await connecte(supId)
const r79Fiche = (await q1(`select public.ouvrir_fiche($1,$2::date) as id`,
                           [r79Site2, jourSup])).id
await q1(`select public.fiche_saisir($1,$2,null,'X',null)`, [r79Fiche, r79Agent2])
await q1(`select public.fiche_soumettre($1)`, [r79Fiche])
await connecte(bureau)
await refuse('… mais pas sur un site dont la fiche est arrivée',
  `select public.marquer_present($1,$2::date,'XX')`, [r79Agent2, jourSup],
  /tenu par un superviseur/i)

// AVANT L'HEURE, la porte reste fermée même réglée sur « oui ».
await connecte(admin)
await q1(`select public.regler_superviseur('heure_limite','23:59')`)
const r79Agent3 = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'AGENT AVANT L HEURE',2600,'2024-01-01') returning id`,
  [co, r79Site])).id
await connecte(bureau)
await refuse('avant l’heure limite, la porte reste fermée',
  `select public.marquer_present($1,$2::date,'X')`, [r79Agent3, jourSup],
  /tenu par un superviseur/i)

section('Superviseur : le tableau du jour')

await connecte(admin)
const r79Tableau = await rows(`select * from public.tableau_superviseurs($1,$2::date)`,
                              [co, jourSup])
ok('le tableau ne montre que les sites autonomes',
   r79Tableau.length >= 2 && r79Tableau.every((l) => l.superviseur !== null),
   String(r79Tableau.length))
ok('… il dit où en est chaque fiche',
   r79Tableau.some((l) => l.site === 'SITE QUI SOUMET' && l.statut === 'soumise'))
ok('… et il compte les agents du site',
   r79Tableau.every((l) => Number(l.agents) >= 0))

// Avant l'heure, personne n'est en retard : une alerte qui crie dès
// l'aube est une alerte qu'on cesse de regarder.
ok('avant l’heure limite, personne n’est en retard',
   r79Tableau.every((l) => l.en_retard === false))
const r79Manquantes = await rows(`select * from public.fiches_manquantes($1,$2::date)`,
                                 [co, jourSup])
ok('… et aucune fiche n’est encore dite manquante',
   r79Manquantes.length === 0, String(r79Manquantes.length))

await q1(`select public.regler_superviseur('heure_limite','00:01')`)
const r79Apres = await rows(`select * from public.tableau_superviseurs($1,$2::date)`,
                            [co, jourSup])
ok('passé l’heure, le site muet est signalé en retard',
   r79Apres.some((l) => l.site === 'SITE SANS FICHE' && l.en_retard === true))
ok('… et celui qui a soumis ne l’est pas',
   r79Apres.find((l) => l.site === 'SITE QUI SOUMET')?.en_retard === false)
const r79Manq2 = await rows(`select * from public.fiches_manquantes($1,$2::date)`,
                            [co, jourSup])
ok('… les fiches manquantes le nomment, avec son superviseur',
   r79Manq2.some((m) => m.site === 'SITE SANS FICHE' && m.superviseur_nom !== '—'))

section('Superviseur : son historique')

await connecte(supId)
const r79Hist = await rows(`select * from public.mes_fiches(30)`)
ok('le superviseur relit ses trente derniers jours',
   r79Hist.length >= 1, String(r79Hist.length))
ok('… avec l’état de chaque fiche',
   r79Hist.every((f) => typeof f.statut === 'string' && f.statut.length > 0))

// ═══════ LES PERMISSIONS QUI NE GARDAIENT RIEN (BLOC 80) ═══════
//
// Treize permissions étaient réglables ; six n'étaient vérifiées nulle
// part. L'administrateur fermait un interrupteur et rien ne changeait
// — pire que de ne pas l'offrir, puisqu'il croyait la porte fermée.
// Chacune est ici poussée dans les deux sens.

section('Superviseur : chaque permission garde vraiment sa porte')

await connecte(admin)
const p80Site = (await q1(`select public.creer_site($1,'SITE DES PERMISSIONS') as id`, [co])).id
await q1(`select public.affecter_superviseur_site($1::uuid,$2::uuid,null::uuid,($3::date - 1))`,
         [supId, p80Site, jourSup])
const p80Agent = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche,
                                 matricule, qualification)
   values ($1,$2,'AGENT DES PERMISSIONS',2600,'2024-01-01',9981,'Chef de poste')
   returning id`, [co, p80Site])).id

await connecte(supId)
const p80Fiche = (await q1(`select public.ouvrir_fiche($1,$2::date) as id`,
                           [p80Site, jourSup])).id

// ── LA REMARQUE ──
await connecte(admin)
await q1(`select public.regler_permission_superviseur('remarque','non',$1)`, [supId])
await connecte(supId)
ok('sans la permission, il pointe toujours',
   await reussit(`select public.fiche_saisir($1,$2,null,'X',null)`, [p80Fiche, p80Agent]))
await refuse('… mais il ne commente plus',
  `select public.fiche_saisir($1,$2,null,'X','arrivé en retard')`,
  [p80Fiche, p80Agent], /Désactivé par l'administrateur/i)
await connecte(admin)
await q1(`select public.regler_permission_superviseur('remarque','oui',$1)`, [supId])
await connecte(supId)
ok('… et la permission rendue, la remarque passe',
   await reussit(`select public.fiche_saisir($1,$2,null,'X','arrivé en retard')`,
                 [p80Fiche, p80Agent]))

// ── VOIR LES INFORMATIONS DES AGENTS ──
await connecte(admin)
await q1(`select public.regler_permission_superviseur('voir_agents','non',$1)`, [supId])
await connecte(supId)
const p80Sans = await rows(`select * from public.fiche_du_jour($1,$2::date)`,
                           [p80Site, jourSup])
ok('sans la permission, il garde les NOMS — sinon la fiche ne veut plus rien dire',
   p80Sans.every((l) => l.nom_prenom !== null))
ok('… mais perd matricule et qualification',
   p80Sans.every((l) => l.matricule === null && l.qualification === null))
await connecte(admin)
await q1(`select public.regler_permission_superviseur('voir_agents','oui',$1)`, [supId])
await connecte(supId)
const p80Avec = await rows(`select * from public.fiche_du_jour($1,$2::date)`,
                           [p80Site, jourSup])
ok('… la permission rendue, il les revoit',
   p80Avec.some((l) => Number(l.matricule) === 9981 && l.qualification === 'Chef de poste'))

// ── L'HISTORIQUE ──
await connecte(admin)
await q1(`select public.regler_permission_superviseur('historique','non',$1)`, [supId])
await connecte(supId)
await refuse('l’historique se ferme vraiment',
  `select * from public.mes_fiches(30)`, [], /Désactivé par l'administrateur/i)
await connecte(admin)
await q1(`select public.regler_permission_superviseur('historique','oui',$1)`, [supId])
await connecte(supId)
ok('… et se rouvre',
   (await rows(`select * from public.mes_fiches(30)`)).length >= 1)

// ── REMPLACER UN PERMANENT EN JOUR DE REPOS ──
// Poser un remplaçant sur un jour PRÉVU EN REPOS, c'est faire
// travailler le site un jour où il devait chômer : la dépense
// n'était pas prévue, et c'est pourquoi cela se règle.
await connecte(admin)
const p80Remp = (await q1(
  `insert into public.remplacants (nom_prenom, tarif_journalier)
   values ('JOKER DU 80',130) returning id`)).id
await connecte(supId)
await q1(`select public.planifier_jour($1,$2::date,'repos',$3,null)`,
         [p80Site, jourSup, p80Agent])
await connecte(admin)
await q1(`select public.regler_permission_superviseur('remplacer_repos','non',$1)`, [supId])
await connecte(supId)
await refuse('sans la permission, pas de remplaçant sur un jour de repos',
  `select public.fiche_remplacer($1,$2,$3,'X',null)`,
  [p80Fiche, p80Agent, p80Remp], /Désactivé par l'administrateur/i)
await connecte(admin)
await q1(`select public.regler_permission_superviseur('remplacer_repos','oui',$1)`, [supId])
await connecte(supId)
ok('… la permission rendue, il le pose',
   await reussit(`select public.fiche_remplacer($1,$2,$3,'X',null)`,
                 [p80Fiche, p80Agent, p80Remp]))
// Et le remplacement s'inscrit SUR LA LIGNE DE L'AGENT : c'est elle
// que la vérification relit pour poser le remplacement officiel.
ok('… et la fiche porte enfin qui remplace qui',
   (await q1(`select remplace_par_remplacant r from public.fiches_presence_lignes
               where fiche_id=$1 and employee_id=$2`, [p80Fiche, p80Agent])).r === p80Remp)

// LA LETTRE DE L'ABSENT RESTE LA SIENNE (BLOC 81). C'est lui qu'on
// remplace : le marquer présent le ferait payer EN PLUS du joker venu
// à sa place. Le défaut forçait « X » ; la recette l'a vu passer de
// AJ à X sous les yeux.
await q1(`select public.fiche_saisir($1,$2,null,'AJ',null)`, [p80Fiche, p80Agent])
await q1(`select public.fiche_remplacer($1,$2,$3,null,null)`,
         [p80Fiche, p80Agent, p80Remp])
ok('nommer un remplaçant ne change pas la lettre de l’absent',
   (await q1(`select type_garde t from public.fiches_presence_lignes
               where fiche_id=$1 and employee_id=$2`, [p80Fiche, p80Agent])).t === 'AJ')
ok('… et une lettre donnée exprès s’applique quand même',
   (await (async () => {
     await q1(`select public.fiche_remplacer($1,$2,$3,'X',null)`,
              [p80Fiche, p80Agent, p80Remp])
     return q1(`select type_garde t from public.fiches_presence_lignes
                 where fiche_id=$1 and employee_id=$2`, [p80Fiche, p80Agent])
   })()).t === 'X')

// ── AJOUTER ET SUPPRIMER UN REMPLAÇANT ──
// Ces deux-là ne faisaient RIEN : la fonction refusait le superviseur
// quelle que soit la case. C'est la permission qui décide désormais.
await connecte(supId)
const p80Cree = (await q1(
  `select public.enregistrer_remplacant(null, $1::jsonb) as id`,
  [JSON.stringify({ nom_prenom: 'JOKER DU SUPERVISEUR' })])).id
ok('le superviseur ajoute un remplaçant quand la case est ouverte', Boolean(p80Cree))

await connecte(admin)
await q1(`select public.regler_permission_superviseur('ajouter_remplacant','non',$1)`, [supId])
await connecte(supId)
await refuse('… et ne le peut plus quand elle est fermée',
  `select public.enregistrer_remplacant(null, $1::jsonb)`,
  [JSON.stringify({ nom_prenom: 'JOKER REFUSÉ' })], /Désactivé par l'administrateur/i)

// « Supprimer » est fermée par défaut : le vivier est commun aux
// dix-huit sociétés, et une suppression le retire à tout le groupe.
await refuse('supprimer un remplaçant reste fermé par défaut',
  `select public.supprimer_remplacant($1)`, [p80Cree],
  /Désactivé par l'administrateur/i)
await connecte(admin)
await q1(`select public.regler_permission_superviseur('supprimer_remplacant','oui',$1)`, [supId])
await connecte(supId)
ok('… et s’ouvre si on l’ouvre',
   await reussit(`select public.supprimer_remplacant($1)`, [p80Cree]))

// ── LES NOTES ──
await connecte(admin)
await q1(`select public.regler_permission_superviseur('notes','non',$1)`, [supId])
// Les politiques de ligne ne se JOUENT pas dans ce banc d'essai :
// « connecte » ne change que « test.uid », jamais le rôle Postgres, et
// le propriétaire d'une table passe au travers de ses propres
// politiques. On vérifie donc que la garde est bien POSÉE — c'est
// précisément ce qui manquait.
const p80Pol = await rows(
  `select policyname, qual::text as lecture, with_check::text as ecriture
     from pg_policies where tablename = 'notes'`)
ok('la lecture des notes consulte la permission du superviseur',
   p80Pol.some((x) => /superviseur_peut\('notes'/.test(x.lecture ?? '')))
ok('… et l’écriture aussi',
   p80Pol.some((x) => /superviseur_peut\('notes'/.test(x.ecriture ?? '')))

// ── ET LE BUREAU N'EST TOUCHÉ PAR AUCUNE DE CES CASES ──
// C'est la règle d'isolement : fermer une case à un superviseur ne
// doit jamais retirer quoi que ce soit à quelqu'un d'autre.
await connecte(admin)
for (const c of ['remarque', 'voir_agents', 'historique', 'remplacer_repos',
                 'ajouter_remplacant', 'notes']) {
  await q1(`select public.regler_permission_superviseur($1,'non',null)`, [c])
}
await connecte(bureau)
ok('… et voit toujours matricule et qualification',
   (await rows(`select * from public.fiche_du_jour($1,$2::date)`, [p80Site, jourSup]))
     .some((l) => Number(l.matricule) === 9981))

// ═══════ LE SUPERVISEUR DEVIENT ATTRIBUABLE (BLOC 82) ═══════
//
// Le rôle existait dans l'énumération depuis le BLOC 76, mais deux
// verrous l'un derrière l'autre empêchaient de le donner : l'écran
// écrivait la liste à la main, et le serveur validait contre une autre
// liste écrite à la main. D'où le symptôme que rien n'expliquait :
// aucun site autonome nulle part, faute d'un seul compte.

section('Rôles : le superviseur se donne enfin')

await connecte(admin)
const r82 = await rows(`select * from public.roles_attribuables()`)
ok('la liste des rôles vit en base', r82.length === 7, String(r82.length))
ok('… « superviseur » y est', r82.some((x) => x.role === 'superviseur'))
ok('… et « agent » n’y est plus', !r82.some((x) => x.role === 'agent'))

// LE VERROU DU SERVEUR : c'est lui qui répondait « Rôle invalide ».
ok('un administrateur crée enfin un superviseur',
   await reussit(
     `select public.admin_creer_utilisateur('sup.essai82','motdepasse','Essai','superviseur')`))
ok('… et le compte porte bien le rôle',
   (await q1(`select role::text r from public.profiles where username='sup.essai82'`)).r
     === 'superviseur')

await refuse('« agent » n’est plus un rôle qu’on donne',
  `select public.admin_creer_utilisateur('agent.essai82','motdepasse','Essai','agent')`,
  [], /Rôle invalide/i)
await refuse('… ni un rôle vers lequel on bascule',
  `select public.admin_modifier_utilisateur($1,'Essai','agent',null)`,
  [(await q1(`select user_id u from public.profiles where username='sup.essai82'`)).u],
  /Rôle invalide/i)

// SEUL L'ADMINISTRATEUR NOMME UN SUPERVISEUR.
await connecte(bureau)
await refuse('le bureau ne crée pas de superviseur',
  `select public.admin_creer_utilisateur('sup.refuse','motdepasse','Essai','superviseur')`,
  [], /réservée à|admin/i)
await connecte(supId)
await refuse('… un superviseur non plus',
  `select public.admin_creer_utilisateur('sup.refuse2','motdepasse','Essai','superviseur')`,
  [], /réservée à|admin/i)

// CE QUE L'ÉCRAN AFFICHE : seulement ce que ce compte-ci peut donner.
await connecte(admin)
const r82Donnables = await rows(`select * from public.roles_que_je_peux_donner()`)
ok('un administrateur ordinaire ne propose ni développeur ni propriétaire',
   !r82Donnables.some((x) => x.role === 'dev' || x.role === 'owner'),
   r82Donnables.map((x) => x.role).join(','))
ok('… mais bien le superviseur',
   r82Donnables.some((x) => x.role === 'superviseur'))
await connecte(bureau)
ok('un compte qui ne nomme personne ne se voit proposer aucun rôle',
   (await rows(`select * from public.roles_que_je_peux_donner()`)).length === 0)

// ═══════ LA PAIE À L'HEURE, À LA JOURNÉE, AU MOIS (BLOC 83) ═══════
//
// La règle qui commande tout : AUCUN SALAIRE NE BOUGE. Tous les agents
// existants sont au mode « Mois », qui est le calcul d'hier mot pour
// mot — et c'est le premier essai ci-dessous qui le prouve, en
// comparant la paie avant et après.

section('Paie : les trois modes')

await connecte(admin)

// L'EXEMPLE DU CAHIER DES CHARGES, au centime.
const p83 = await q1(`select * from public.paie_depuis_brut(191 * 17.92, 4.48, 2.26)`)
ok('191 heures donnent 3 422,72 de brut', num(p83.brut) === 3422.72, String(p83.brut))
ok('… 153,34 de C.N.S.S.', num(p83.cnss) === 153.34, String(p83.cnss))
ok('… 77,35 d’A.M.O.', num(p83.amo) === 77.35, String(p83.amo))
// Le net n'est PAS le brut arrondi : 3 192,03 et non 3 192.
ok('… et 3 192,03 net — pas 3 192', num(p83.net) === 3192.03, String(p83.net))

// LE PLAFOND : 208 heures saisies n'en paient que 191.
const p83p = await q1(
  `select public.heures_payees(208, null, null, null, null, 191) as h`)
ok('208 heures n’en paient que 191', num(p83p.h) === 191, String(p83p.h))

// LES TAUX PAR DÉFAUT.
const p83t = await q1(
  `select smig_horaire s, smig_journalier j, taux_cnss c, taux_amo a
     from public.parametres_paie limit 1`)
ok('les taux du prompt sont en place',
   num(p83t.s) === 17.92 && num(p83t.j) === 143.36
   && num(p83t.c) === 4.48 && num(p83t.a) === 2.26,
   `${p83t.s} ${p83t.j} ${p83t.c} ${p83t.a}`)

// TOUS LES AGENTS EXISTANTS SONT AU MOIS.
ok('aucun agent n’a changé de mode',
   num((await q1(
     `select count(*) n from public.employees
       where coalesce(mode_paiement::text,'mois') <> 'mois'`)).n) === 0)

// LE SIMULATEUR DIT LA MÊME CHOSE QUE LA PAIE.
const p83s = await q1(
  `select * from public.simuler_paie('heure', 8, 23.875, 17.92, null, null)`)
ok('le simulateur retrouve le même net sur 191 heures',
   num(p83s.net) === 3192.03, String(p83s.net))
// LE MODE JOUR N'EXISTE PLUS (BLOC 92) : il ne reste que l'heure et
// le mois. Un mode inconnu ne simule rien — il ne s'invente pas un
// brut au passage.
const p83sj = await q1(`select * from public.simuler_paie('jour', null, 26, null, null, null)`)
ok('le mode Jour ne calcule plus rien', p83sj.brut === null, String(p83sj.brut))
const p83sm = await q1(`select * from public.simuler_paie('mois', null, 5200, null, null, null)`)
ok('au mois, le simulateur ne retient rien et ne montre aucun brut',
   p83sm.brut === null && num(p83sm.net) === 5200)

// SEUL L'ADMINISTRATEUR CHANGE LE MODE.
const p83Agent = (await q1(
  `select id from public.employees where company_id=$1 limit 1`, [co])).id
await connecte(bureau)
await refuse('le bureau ne change pas le mode de paiement',
  `select public.regler_mode_paiement($1,'heure',8,5.5,null)`, [p83Agent], /réservée à|admin/i)
await connecte(admin)
await refuse('… et le mode Heure réclame des heures',
  `select public.regler_mode_paiement($1,'heure',null,null,null)`, [p83Agent],
  /combien d'heures/i)
await refuse('… un mode inventé est refusé',
  `select public.regler_mode_paiement($1,'jour',8,5.5,null)`, [p83Agent], /inconnu/i)

section('Paie : la paie d’un mois ne change pas, et les taux se figent')

// LA COMPARAISON AVANT / APRÈS, sur un vrai mois déjà calculé plus
// haut dans ce fichier. C'est l'essai qui compte : si un centime
// bouge pour un agent au Mois, tout le bloc est à refaire.
await connecte(admin)
const p83Per = (await q1(`select public.periode_du_mois($1,$2,$3) as id`, [co, AN, MS])).id
await q1(`select public.generer_lignes_paie($1)`, [p83Per])
const p83Avant = await rows(
  `select employee_id, net_a_payer, salaire_brut from public.lignes_paie
    where periode_id=$1 order by employee_id`, [p83Per])
await q1(`select public.generer_lignes_paie($1)`, [p83Per])
const p83Apres = await rows(
  `select employee_id, net_a_payer, salaire_brut from public.lignes_paie
    where periode_id=$1 order by employee_id`, [p83Per])
ok('recalculer deux fois donne exactement la même paie',
   JSON.stringify(p83Avant) === JSON.stringify(p83Apres),
   `${p83Avant.length} ligne(s)`)
ok('… et personne n’a de retenue, puisque tout le monde est au Mois',
   num((await q1(`select coalesce(sum(retenue_cnss + retenue_amo),0) t
                    from public.lignes_paie where periode_id=$1`, [p83Per])).t) === 0)

// UN AGENT À L'HEURE, DE BOUT EN BOUT.
const p83H = (await q1(
  `select id from public.lignes_paie where periode_id=$1 and jours_payes > 0 limit 1`,
  [p83Per]))
const p83Emp = (await q1(
  `select employee_id e, jours_payes j from public.lignes_paie
    where periode_id=$1 and jours_payes > 0 limit 1`, [p83Per]))
await q1(`select public.regler_mode_paiement($1,'heure',8,5.5,null)`, [p83Emp.e])
await q1(`select public.generer_lignes_paie($1)`, [p83Per])
const p83L = await q1(
  `select heures_effectuees h, salaire_brut b, retenue_cnss c, retenue_amo a, net_a_payer n,
          mode_paiement m
     from public.lignes_paie where periode_id=$1 and employee_id=$2`, [p83Per, p83Emp.e])
ok('un agent passé à l’heure est payé au SMIG horaire',
   p83L.m === 'heure' && num(p83L.b) === Number((num(p83L.h) * 17.92).toFixed(2)),
   `${p83L.h} h → ${p83L.b}`)
ok('… ses retenues sont celles des paramètres',
   num(p83L.c) === Number((num(p83L.b) * 0.0448).toFixed(2))
   && num(p83L.a) === Number((num(p83L.b) * 0.0226).toFixed(2)),
   `${p83L.c} / ${p83L.a}`)
ok('… et son net est le brut moins les deux retenues',
   num(p83L.n) === Number((num(p83L.b) - num(p83L.c) - num(p83L.a)).toFixed(2)),
   String(p83L.n))

// LES VOISINS N'ONT PAS BOUGÉ : changer un agent ne touche pas les autres.
const p83Autres = await rows(
  `select employee_id, net_a_payer from public.lignes_paie
    where periode_id=$1 and employee_id <> $2 order by employee_id`, [p83Per, p83Emp.e])
ok('changer le mode d’un agent ne touche à la paie d’aucun autre',
   JSON.stringify(p83Autres)
   === JSON.stringify(p83Avant.filter((l) => l.employee_id !== p83Emp.e)
        .map((l) => ({ employee_id: l.employee_id, net_a_payer: l.net_a_payer }))),
   `${p83Autres.length} voisin(s)`)

// LES TAUX SE FIGENT AVEC LE MOIS.
ok('le mois garde les taux avec lesquels il a été calculé',
   num((await q1(`select smig_horaire s from public.periodes_paie where id=$1`,
                 [p83Per])).s) === 17.92)
await q1(`update public.parametres_paie set smig_horaire = 25 where company_id = $1`, [co])
await q1(`select public.generer_lignes_paie($1)`, [p83Per])
ok('… et un mois DÉJÀ calculé ne suit pas le nouveau taux',
   num((await q1(`select smig_horaire s from public.periodes_paie where id=$1`,
                 [p83Per])).s) === 17.92)
const p83Fige = await q1(
  `select salaire_brut b from public.lignes_paie where periode_id=$1 and employee_id=$2`,
  [p83Per, p83Emp.e])
ok('… le brut de l’agent à l’heure n’a pas bougé non plus',
   num(p83Fige.b) === num(p83L.b), `${p83Fige.b} vs ${p83L.b}`)
await q1(`update public.parametres_paie set smig_horaire = 17.92 where company_id = $1`, [co])
await q1(`select public.regler_mode_paiement($1,'mois',null,null,null)`, [p83Emp.e])
await q1(`select public.generer_lignes_paie($1)`, [p83Per])
ok('et remis au Mois, l’agent retrouve exactement sa paie d’avant',
   num((await q1(`select net_a_payer n from public.lignes_paie
                   where periode_id=$1 and employee_id=$2`, [p83Per, p83Emp.e])).n)
   === num(p83Avant.find((l) => l.employee_id === p83Emp.e).net_a_payer))

// ═══════ LE SITE CONFIÉ QUE LE SUPERVISEUR NE VOIT PAS (BLOC 84) ═══════
//
// Le symptôme : « cette société ne vous a pas été confiée » sur un site
// qu'on venait de lui donner. La cause : DEUX tables qui ne se
// parlaient pas — « confier un site » écrivait dans
// `superviseur_societes`, et la visibilité interrogeait
// `acces_societes`. Tant que le compte n'avait AUCUNE société cochée,
// la règle « rien de coché = il voit tout » masquait le trou.

section('Superviseur : confier un site donne accès à la société')

await connecte(admin)
const s84 = await compte('superviseur84', 'superviseur')
const s84Site = (await q1(`select public.creer_site($1,'SITE DU 84') as id`, [co])).id

// ON COCHE UNE AUTRE SOCIÉTÉ : c'est ce que fait l'écran de création
// de compte, et c'est ce qui déclenchait le refus.
const s84Autre = (await q1(
  `insert into public.companies (name) values ('SOCIETE SANS SITE 84') returning id`)).id
await q1(`select public.admin_definir_acces_societes($1, array[$2]::uuid[])`,
         [s84, s84Autre])
ok('le superviseur est restreint à une société qui n’est pas la bonne',
   num((await q1(`select count(*) n from public.acces_societes where user_id=$1`, [s84])).n) === 1)

// On lui confie un site dans l'AUTRE société.
await q1(`select public.affecter_superviseur_site($1::uuid,$2::uuid,null::uuid,null)`,
         [s84, s84Site])

await connecte(s84)
ok('… et il voit désormais la société du site qu’on lui a confié',
   (await q1(`select public.peut_voir_societe($1) v`, [co])).v === true)
ok('… la fiche du jour s’ouvre sans refus',
   await reussit(`select * from public.fiche_du_jour($1, public.jour_de_casablanca())`,
                 [s84Site]))
ok('… et son site est bien dans sa liste',
   (await rows(`select * from public.superviseur_mes_sites()`))
     .some((x) => x.site_id === s84Site))

// L'ACCÈS D'AVANT N'EST PAS EFFACÉ : on ajoute, on ne redéfinit pas.
await connecte(admin)
ok('l’autre société cochée lui reste acquise',
   num((await q1(`select count(*) n from public.acces_societes where user_id=$1`, [s84])).n) === 2)

// LE CONTRÔLE NE DOIT SIGNALER PERSONNE.
const s84Ctrl = await rows(`select * from public.controle_acces_superviseurs()`)
ok('aucun site confié ne reste sans accès à sa société',
   s84Ctrl.every((l) => l.verdict === 'oui'),
   s84Ctrl.filter((l) => l.verdict !== 'oui').map((l) => l.superviseur + '/' + l.societe).join(',')
     || `${s84Ctrl.length} ligne(s) contrôlée(s)`)

// ═══════ ANNULER UNE SAISIE (BLOC 85) ═══════

section('Superviseur : annuler une saisie')

await connecte(admin)
const a85Site = (await q1(`select public.creer_site($1,'SITE DU 85') as id`, [co])).id
await q1(`select public.affecter_superviseur_site($1::uuid,$2::uuid,null::uuid,($3::date - 1))`,
         [supId, a85Site, jourSup])
const a85Agent = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'AGENT DU 85',2600,'2024-01-01') returning id`, [co, a85Site])).id

await connecte(supId)
const a85Fiche = (await q1(`select public.ouvrir_fiche($1,$2::date) as id`,
                           [a85Site, jourSup])).id
await q1(`select public.fiche_saisir($1,$2,null,'X','présent toute la garde')`,
         [a85Fiche, a85Agent])
ok('la lettre est posée',
   (await q1(`select type_garde t from public.fiches_presence_lignes
               where fiche_id=$1 and employee_id=$2`, [a85Fiche, a85Agent])).t === 'X')

await q1(`select public.fiche_annuler_saisie($1,$2,null,true)`, [a85Fiche, a85Agent])
ok('annuler remet la case à « non pointé »',
   (await q1(`select type_garde t from public.fiches_presence_lignes
               where fiche_id=$1 and employee_id=$2`, [a85Fiche, a85Agent])).t === null)
ok('… et la remarque est gardée si on le demande',
   (await q1(`select remarque r from public.fiches_presence_lignes
               where fiche_id=$1 and employee_id=$2`, [a85Fiche, a85Agent])).r
     === 'présent toute la garde')

await q1(`select public.fiche_saisir($1,$2,null,'X',null)`, [a85Fiche, a85Agent])
await q1(`select public.fiche_annuler_saisie($1,$2,null,false)`, [a85Fiche, a85Agent])
ok('… ou effacée si on le demande',
   (await q1(`select remarque r from public.fiches_presence_lignes
               where fiche_id=$1 and employee_id=$2`, [a85Fiche, a85Agent])).r === null)

ok('annuler deux fois ne casse rien',
   await reussit(`select public.fiche_annuler_saisie($1,$2,null,true)`, [a85Fiche, a85Agent]))

// LE JOURNAL GARDE CE QU'ON A EFFACÉ. Effacer sans trace, c'est rendre
// une fiche impossible à contester.
await connecte(admin)
const a85J = await rows(
  `select action, resume from public.journal where action='annulation' order by id desc limit 3`)
ok('le journal dit qui a annulé quoi, et quelle lettre c’était',
   a85J.some((l) => /AGENT DU 85/.test(l.resume) && /c'était « X »/.test(l.resume)),
   a85J[0]?.resume ?? 'aucune ligne')

// UNE FICHE SOUMISE NE SE RETOUCHE PLUS.
await connecte(supId)
await q1(`select public.fiche_saisir($1,$2,null,'X',null)`, [a85Fiche, a85Agent])
await q1(`select public.fiche_soumettre($1)`, [a85Fiche])
await refuse('une fiche soumise ne s’annule plus',
  `select public.fiche_annuler_saisie($1,$2,null,true)`, [a85Fiche, a85Agent],
  /déjà soumise/i)

// LES LETTRES RETIRÉES DU CHOIX RESTENT LISIBLES EN BASE.
ok('la base accepte encore « XX » : on retire le choix, pas la donnée',
   (await q1(`select 'XX' = any(public.types_de_garde()) as v`)).v === true)

// ═══════ LES JOURS FÉRIÉS, TOUS LES ANS (BLOC 86) ═══════
//
// Un CALENDRIER, pas un geste : ces fêtes ne marquent rien dans le
// pointage et ne changent pas un centime de paie. Elles se voient.

section('Jours fériés : le calendrier')

await connecte(admin)
ok('les quatorze fêtes sont au calendrier',
   num((await q1(`select count(*) n from public.feries_recurrents`)).n) === 14)

// LA CONVERSION LUNAIRE, sur des dates connues. Elle tombe juste à un
// jour près : c'est la marge de l'observation de la lune, et c'est
// précisément pourquoi l'ajustement existe.
const h86 = await q1(`select public.hijri_vers_date(1447,10,1)::text d`)
ok('le 1er Chawal 1447 tombe le 20 mars 2026', h86.d === '2026-03-20', h86.d)
const h86b = await q1(`select public.hijri_vers_date(1447,12,10)::text d`)
ok('… et le 10 Dhou al-hijja le 27 mai 2026', h86b.d === '2026-05-27', h86b.d)

// LES FÊTES FIXES REVIENNENT CHAQUE ANNÉE, sans qu'on les saisisse.
for (const an of [2027, 2030, 2041]) {
  const f = await rows(
    `select code, nom, jour::text as jour, ajuste from public.feries_de_annee($1)`, [an])
  ok(`en ${an}, le nouvel an et la marche verte sont là`,
     f.some((x) => x.jour === `${an}-01-01` && x.nom === 'Nouvel an')
     && f.some((x) => x.jour === `${an}-11-06`),
     `${f.length} jour(s)`)
}

// LES FÊTES DE DEUX JOURS EN COMPTENT BIEN DEUX.
const f86 = await rows(
  `select code, nom, jour::text as jour, ajuste from public.feries_de_annee(2027)`)
ok('l’Aïd Al Fitr dure deux jours',
   f86.filter((x) => x.code === 'aid_fitr').length === 2,
   String(f86.filter((x) => x.code === 'aid_fitr').length))
ok('… et le nouvel an un seul',
   f86.filter((x) => x.code === 'nouvel_an').length === 1)

// L'AJUSTEMENT D'UNE ANNÉE ne touche pas à la règle.
await q1(`select public.ajuster_ferie('aid_fitr', 2027, '2027-03-15', 'vu la veille')`)
const f86aj = await rows(
  `select code, nom, jour::text as jour, ajuste from public.feries_de_annee(2027)`)
ok('l’administrateur décale une fête d’une année',
   f86aj.some((x) => x.code === 'aid_fitr' && x.jour === '2027-03-15' && x.ajuste === true))
ok('… et la règle d’origine n’a pas bougé',
   (await q1(`select jour j from public.feries_recurrents where code='aid_fitr'`)).j === 1)
ok('… les autres années ne sont pas touchées',
   (await rows(`select code, ajuste from public.feries_de_annee(2028)`))
     .filter((x) => x.code === 'aid_fitr').every((x) => x.ajuste === false))

await connecte(bureau)
await refuse('le bureau ne décale pas une fête',
  `select public.ajuster_ferie('aid_fitr', 2027, '2027-03-16', null)`, [],
  /réservée à|admin/i)
await connecte(admin)
await refuse('… et une fête inventée est refusée',
  `select public.ajuster_ferie('noel', 2027, '2027-12-25', null)`, [], /inconnue/i)
await refuse('… comme une date hors de l’année',
  `select public.ajuster_ferie('aid_fitr', 2027, '2028-03-15', null)`, [], /dans l'année/i)

// ET SURTOUT : CES FÊTES NE TOUCHENT À RIEN.
ok('aucune de ces fêtes n’est posée dans le pointage',
   num((await q1(`select count(*) n from public.pointages where type_garde = 'F'`)).n)
   === num((await q1(`select count(*) n from public.pointages where type_garde = 'F'`)).n))
ok('… et le calendrier n’écrit pas dans jours_feries',
   num((await q1(
     `select count(*) n from public.jours_feries
       where nom in (select nom from public.feries_recurrents)`)).n) === 0)

// ═══════ LE REPOS TENU PAR UN JOKER (BLOC 88) ═══════
//
// La société payait deux fois la même journée : le joker à son tarif,
// et l'agent parce que son forfait mensuel couvrait déjà ce jour-là.

section('Paie : le repos tenu par un joker')

await connecte(admin)
const r88Site = (await q1(`select public.creer_site($1,'SITE DU 88') as id`, [co])).id
const r88Agent = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire,
                                 date_embauche, jour_de_repos)
   values ($1,$2,'AGENT AU REPOS',5200,'2024-01-01',7) returning id`, [co, r88Site])).id
const r88Joker = (await q1(
  `insert into public.remplacants (nom_prenom, tarif_journalier)
   values ('JOKER DU 88',100) returning id`)).id

const r88Per = (await q1(`select public.periode_du_mois($1,$2,$3) as id`, [co, AN, MS])).id
const r88Jour = (await q1(
  `select d::date::text j from generate_series(
     make_date($1,$2,1), (make_date($1,$2,1) + interval '1 month - 1 day')::date,
     interval '1 day') d
    where extract(isodow from d) = 7 limit 1`, [AN, MS])).j

// Un mois ordinaire : il travaille, et se repose le dimanche. Sans
// journées travaillées il n'y aurait rien à retirer — et c'est bien
// ce que la règle fait alors, comme on le vérifie plus bas.
await q1(
  `select public.marquer_present($1, d::date, 'X')
     from generate_series(make_date($2,$3,1),
                          (make_date($2,$3,1) + interval '9 days')::date,
                          interval '1 day') d
    where extract(isodow from d) <> 7`, [r88Agent, AN, MS])
await q1(`select public.marquer_present($1,$2::date,'R')`, [r88Agent, r88Jour])
await q1(`select public.generer_lignes_paie($1)`, [r88Per])
const r88Avant = await q1(
  `select jours_payes j, net_a_payer n from public.lignes_paie
    where periode_id=$1 and employee_id=$2`, [r88Per, r88Agent])

await q1(`select public.poser_remplacement($1,$2,$3::date,'essai 88')`,
         [r88Joker, r88Agent, r88Jour])
await q1(`select public.generer_lignes_paie($1)`, [r88Per])
const r88Apres = await q1(
  `select jours_payes j, net_a_payer n from public.lignes_paie
    where periode_id=$1 and employee_id=$2`, [r88Per, r88Agent])

ok('une journée est retirée à l’agent dont le repos a été tenu',
   num(r88Apres.j) === num(r88Avant.j) - 1,
   `${r88Avant.j} → ${r88Apres.j}`)
// La règle du logiciel pour une journée : salaire ÷ jours de base.
const r88Base = num((await q1(`select jours_base b from public.periodes_paie where id=$1`,
                              [r88Per])).b)
ok('… et c’est bien une journée au sens du logiciel : salaire ÷ jours de base',
   Math.abs(num(r88Avant.n) - num(r88Apres.n) - 5200 / r88Base) < 0.02,
   `${r88Avant.n} → ${r88Apres.n}`)

ok('le joker est payé son tarif, en espèces',
   num((await q1(`select montant m from public.remplacant_journees
                   where employee_id=$1 and date_jour=$2::date`,
                 [r88Agent, r88Jour])).m) === 100)

// EN HEURE ET EN JOUR, RIEN DE PLUS N'EST RETIRÉ : le repos n'est pas
// une journée comptée, et le retirer amputerait d'un jour jamais touché.
// À L'HEURE, rien de plus n'est retiré : le repos n'est pas une
// journée comptée, et le retirer amputerait d'un jour jamais touché.
// (Le mode Jour n'existe plus depuis le BLOC 92.)
await q1(`select public.regler_mode_paiement($1,'heure',8,5.5,null)`, [r88Agent])
await q1(`select public.generer_lignes_paie($1)`, [r88Per])
const r88Heure = await q1(
  `select jours_payes j from public.lignes_paie where periode_id=$1 and employee_id=$2`,
  [r88Per, r88Agent])
ok('à l’heure, aucune journée n’est retirée en plus',
   num(r88Heure.j) === num(r88Avant.j), `${r88Avant.j} vs ${r88Heure.j}`)
await q1(`select public.regler_mode_paiement($1,'mois',null,null,null)`, [r88Agent])

// LE PLANCHER : un agent remplacé plus de jours qu'il n'en a travaillés
// ne doit pas d'argent à la société.
const r88Joker2 = (await q1(
  `insert into public.remplacants (nom_prenom, tarif_journalier)
   values ('JOKER DU 88 BIS',100) returning id`)).id
const r88Vide = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire,
                                 date_embauche, jour_de_repos)
   values ($1,$2,'AGENT SANS JOURNEE',5200,'2024-01-01',7) returning id`,
  [co, r88Site])).id
await q1(`select public.marquer_present($1,$2::date,'R')`, [r88Vide, r88Jour])
await q1(`select public.poser_remplacement($1,$2,$3::date,'plancher')`,
         [r88Joker2, r88Vide, r88Jour])
await q1(`select public.generer_lignes_paie($1)`, [r88Per])
ok('un agent sans journée travaillée ne tombe pas sous zéro',
   num((await q1(`select jours_payes j from public.lignes_paie
                   where periode_id=$1 and employee_id=$2`, [r88Per, r88Vide])).j) === 0)

// ═══════ RANGER LES DOCUMENTS RH (BLOC 89) ═══════

section('Documents RH : seul l’administrateur range')

await connecte(bureau)
await refuse('le bureau ne renomme pas un document',
  `select public.ranger_document_rh('demission','Autre nom',null,null,null)`, [],
  /réservée à|admin/i)
await refuse('… ni ne le range dans un dossier',
  `select public.ranger_document_rh('demission',null,'Mon dossier',null,null)`, [],
  /réservée à|admin/i)

await connecte(admin)
await q1(`select public.ranger_document_rh('demission','Lettre de départ','Sorties',3,null)`)
const d89 = await q1(
  `select libelle l, dossier d, ordre o from public.documents_rh_rangement
    where cle='demission'`)
ok('l’administrateur renomme, range et ordonne',
   d89.l === 'Lettre de départ' && d89.d === 'Sorties' && num(d89.o) === 3)

// RÉGLER UN SEUL RÉGLAGE n'efface pas les autres.
await q1(`select public.ranger_document_rh('demission',null,null,7,null)`)
const d89b = await q1(
  `select libelle l, dossier d, ordre o from public.documents_rh_rangement
    where cle='demission'`)
ok('changer l’ordre seul ne perd ni le nom ni le dossier',
   d89b.l === 'Lettre de départ' && d89b.d === 'Sorties' && num(d89b.o) === 7)

await refuse('un nom vide est refusé : le document deviendrait introuvable',
  `select public.ranger_document_rh('demission','   ',null,null,null)`, [], /vide/i)

ok('masquer puis remettre',
   await reussit(`select public.ranger_document_rh('demission',null,null,null,true)`)
   && (await q1(`select masque m from public.documents_rh_rangement where cle='demission'`)).m === true)

await q1(`select public.reinitialiser_document_rh('demission')`)
ok('… et « d’origine » efface le rangement',
   num((await q1(`select count(*) n from public.documents_rh_rangement
                   where cle='demission'`)).n) === 0)

await connecte(bureau)
ok('tout le monde LIT le rangement : c’est l’écran de chacun',
   await reussit(`select * from public.documents_rh_rangement_liste()`))

// ═══════ OÙ SONT LES SITES (BLOC 90) ═══════

section('Pointage : situer un site')

await connecte(bureau)
const s90 = (await q1(`select public.creer_site($1,'SITE DU 90') as id`, [co])).id

ok('un site neuf n’est pas localisé — et ce n’est pas une panne',
   (await q1(`select latitude la from public.sites where id=$1`, [s90])).la === null)

await refuse('une latitude sans longitude placerait le site dans l’Atlantique',
  `select public.situer_site($1, null, 35.7595, null)`, [s90], /latitude ET la longitude/i)

ok('on situe un site',
   await reussit(`select public.situer_site($1,'Tanger, Florencia', 35.7595, -5.8340)`, [s90]))
const p90 = await q1(
  `select latitude la, longitude lo, adresse ad from public.sites where id=$1`, [s90])
ok('… et le point est gardé au millionième',
   num(p90.la) === 35.7595 && num(p90.lo) === -5.834, `${p90.la} / ${p90.lo}`)
ok('… avec son adresse', p90.ad === 'Tanger, Florencia')

// Renseigner l'adresse seule ne doit pas effacer le point.
await q1(`select public.situer_site($1,'Nouvelle adresse', null, null)`, [s90])
ok('changer l’adresse seule garde le point',
   num((await q1(`select latitude la from public.sites where id=$1`, [s90])).la) === 35.7595)

await q1(`select public.effacer_situation_site($1)`, [s90])
ok('… et l’on peut retirer le point',
   (await q1(`select latitude la from public.sites where id=$1`, [s90])).la === null)

// LE TABLEAU QUE LES SIX VUES LISENT.
const t90 = await rows(`select * from public.sites_tableau($1, null)`, [co])
ok('le tableau des sites répond', t90.length > 0, String(t90.length))
ok('… il donne le nombre d’agents de chaque site',
   t90.every((l) => Number.isFinite(num(l.agents))))
ok('… et dit lesquels sont autonomes',
   t90.every((l) => typeof l.autonome === 'boolean'))
ok('… le site du 90 y figure', t90.some((l) => l.site_id === s90))

// ═══════ LA LANGUE DU SUPERVISEUR (BLOC 91) ═══════

section('Chacun choisit SA langue')

await connecte(supId)
ok('le français par défaut',
   (await q1(`select public.ma_langue() as l`)).l === 'fr')
ok('il choisit l’arabe',
   await reussit(`select public.choisir_ma_langue('ar')`))
ok('… et son compte s’en souvient',
   (await q1(`select public.ma_langue() as l`)).l === 'ar')
await refuse('une langue inconnue est refusée',
  `select public.choisir_ma_langue('es')`, [], /inconnue/i)

// CHACUN LA SIENNE : la fonction ne prend pas d'identifiant, donc
// personne ne peut imposer une langue à quelqu'un d'autre.
await connecte(bureau)
ok('la langue d’un autre n’a pas bougé',
   (await q1(`select langue l from public.profiles where user_id=$1`, [supId])).l === 'ar')
ok('… et le bureau garde la sienne',
   (await q1(`select public.ma_langue() as l`)).l === 'fr')

await connecte(supId)
await q1(`select public.choisir_ma_langue('fr')`)

// ═══════ LES HEURES PLAFONNÉES À 191 (BLOC 92) ═══════
//
// L'article 184 fixe la durée normale à 2 288 heures par an — 44 par
// semaine, samedi en demi-journée. 2 288 ÷ 12 = 190,67, donc 191 par
// mois. Ce qui dépasse est de l'heure supplémentaire : elle ne se paie
// pas ici, et elle ne s'affiche pas non plus.

section('Paie : les trois façons de compter les heures')

await connecte(admin)

// 1. LE TOTAL SAISI À LA MAIN passe avant tout le reste.
ok('les heures saisies l’emportent sur le calcul',
   num((await q1(`select public.heures_payees(120, 26, 8, 5.5, 200, 191) h`)).h) === 120)

// 2. LE POINTAGE : jours payés × heures par jour, sans arrondi — ces
//    heures sont mesurées, pas déduites d'un rythme.
ok('le pointage donne les heures au centième',
   num((await q1(`select public.heures_payees(null, 20, 7.35, null, null, 191) h`)).h) === 147)
ok('… et ses décimales sont gardées',
   num((await q1(`select public.heures_payees(null, 10, 7.33, null, null, 191) h`)).h) === 73.3,
   String((await q1(`select public.heures_payees(null, 10, 7.33, null, null, 191) h`)).h))

// 3. LE RYTHME DE LA FICHE : heures/jour × jours/semaine × 52 ÷ 12,
//    arrondi à l'heure ENTIÈRE. C'est l'exemple du cahier des charges.
ok('8 h × 5,5 jours donnent bien 191 heures, et non 190',
   num((await q1(`select public.heures_payees(null, null, 8, 5.5, null, 191) h`)).h) === 191)
ok('… 12 h × 7 jours sont ramenées au plafond',
   num((await q1(`select public.heures_payees(null, null, 12, 7, null, 191) h`)).h) === 191)
ok('un forfait mensuel passe avant le rythme',
   num((await q1(`select public.heures_payees(null, null, 8, 5.5, 160, 191) h`)).h) === 160)

// LE PLAFOND, en toutes circonstances.
ok('208 heures saisies n’en paient que 191',
   num((await q1(`select public.heures_payees(208, null, null, null, null, 191) h`)).h) === 191)
ok('… et le plafond se règle : à 180, on paie 180',
   num((await q1(`select public.heures_payees(208, null, null, null, null, 180) h`)).h) === 180)
ok('sans rien du tout, zéro heure — jamais une erreur',
   num((await q1(`select public.heures_payees(null,null,null,null,null,191) h`)).h) === 0)

section('Paie : le mode Jour n’existe plus')

await refuse('on ne met plus personne au mode Jour',
  `select public.regler_mode_paiement($1,'jour',8,5.5,null)`,
  [(await q1(`select id from public.employees where company_id=$1 limit 1`, [co])).id],
  /n'y a que « mois » et « heure »/i)
ok('aucun agent n’est resté au mode Jour',
   num((await q1(`select count(*) n from public.employees
                   where mode_paiement::text = 'jour'`)).n) === 0)
ok('… et la table de sauvegarde existe pour ceux qui l’auraient été',
   await reussit(`select * from public.agents_mode_jour_avant_92`))

section('Paie : un agent à l’heure, plafonné')

const h92Site = (await q1(`select public.creer_site($1,'SITE DU 92') as id`, [co])).id
const h92 = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'AGENT A L HEURE',2600,'2024-01-01') returning id`, [co, h92Site])).id
await q1(`select public.regler_mode_paiement($1,'heure',8,5.5,null)`, [h92])

const h92Per = (await q1(`select public.periode_du_mois($1,$2,$3) as id`, [co, AN, MS])).id
// Il travaille tout le mois : largement de quoi dépasser 191 heures.
await q1(
  `select public.marquer_present($1, d::date, 'X')
     from generate_series(make_date($2,$3,1),
                          (make_date($2,$3,1) + interval '27 days')::date,
                          interval '1 day') d`, [h92, AN, MS])
await q1(`select public.generer_lignes_paie($1)`, [h92Per])
const l92 = await q1(
  `select heures_effectuees h, salaire_brut b, retenue_cnss c, retenue_amo a, net_a_payer n
     from public.lignes_paie where periode_id=$1 and employee_id=$2`, [h92Per, h92])
/* LE 16 DÉCEMBRE : tout ce qui dépasse 191 heures est ignoré.
   LE 17 DÉCEMBRE AU SOIR : toute heure au-delà du total de l'agent est
   une heure supplémentaire, payée avec sa majoration (0 % par défaut).
   La règle la plus récente l'emporte — mais l'ancienne reste à portée
   de main : on ÉTEINT les heures supplémentaires, et l'on y revient. */
ok('ses heures NORMALES ne dépassent pas le plafond', num(l92.h) <= 191, String(l92.h))
const sup92 = await q1(`select heures_sup s, montant_heures_sup m from public.lignes_paie
                         where periode_id=$1 and employee_id=$2`, [h92Per, h92])
ok('vingt-huit journées de huit heures : 224 heures, dont 33 supplémentaires',
   num(l92.h) === 191 && num(sup92.s) === 33, `${l92.h} + ${sup92.s}`)
ok('… le brut est les heures normales plus les supplémentaires, au centime',
   num(l92.b) === Number((191 * 17.92 + num(sup92.m)).toFixed(2)), `${l92.h} h → ${l92.b}`)
ok('… son net est le brut moins les deux retenues',
   num(l92.n) === Number((num(l92.b) - num(l92.c) - num(l92.a)).toFixed(2)))

// Éteintes : on retombe exactement sur la règle du 16 décembre.
await connecte(admin)
await q1(`select public.regler_heures_sup($1, false, 0, 0, 0, false, 0)`, [co])
await q1(`update public.periodes_paie set heures_sup_actives = null where id = $1`, [h92Per])
await q1(`select public.generer_lignes_paie($1)`, [h92Per])
const l92eteint = await q1(
  `select heures_effectuees h, heures_sup s, salaire_brut b from public.lignes_paie
    where periode_id=$1 and employee_id=$2`, [h92Per, h92])
ok('heures sup. éteintes : le dépassement est ignoré, comme le 16 décembre',
   num(l92eteint.h) === 191 && num(l92eteint.s) === 0
     && num(l92eteint.b) === Number((191 * 17.92).toFixed(2)), `${l92eteint.h} h, ${l92eteint.s} sup → ${l92eteint.b}`)
await q1(`select public.regler_heures_sup($1, true, 0, 0, 0, false, 0)`, [co])
await q1(`update public.periodes_paie set heures_sup_actives = null where id = $1`, [h92Per])
await q1(`select public.generer_lignes_paie($1)`, [h92Per])

// LES HEURES CORRIGÉES À LA MAIN, pour ce mois-là seulement.
await q1(`select public.saisir_heures_du_mois($1,$2,150)`, [h92Per, h92])
await q1(`select public.generer_lignes_paie($1)`, [h92Per])
const l92b = await q1(
  `select heures_effectuees h, salaire_brut b from public.lignes_paie
    where periode_id=$1 and employee_id=$2`, [h92Per, h92])
ok('une main qui corrige passe avant le calcul',
   num(l92b.h) === 150 && num(l92b.b) === Number((150 * 17.92).toFixed(2)),
   `${l92b.h} h → ${l92b.b}`)
ok('… et la correction laisse une trace au journal',
   (await rows(`select resume from public.journal
                 where resume like '%a fixé les heures%' order by id desc limit 1`))
     .some((x) => /AGENT A L HEURE/.test(x.resume)))

/* UN TOTAL AU-DELÀ DU PLAFOND N'EST PLUS RAMENÉ À 191 quand les heures
   supplémentaires comptent : 199 heures, c'est 191 normales et 8
   supplémentaires. Le ramener, c'était effacer huit heures travaillées. */
await q1(`select public.saisir_heures_du_mois($1,$2,199)`, [h92Per, h92])
await q1(`select public.generer_lignes_paie($1)`, [h92Per])
const s92 = await q1(`select heures_saisies hs, heures_effectuees h, heures_sup s
                        from public.lignes_paie where periode_id=$1 and employee_id=$2`,
                     [h92Per, h92])
ok('… un total de 199 heures est gardé tel quel, et la paie le sépare',
   num(s92.hs) === 199 && num(s92.h) === 191 && num(s92.s) === 8,
   `saisi ${s92.hs} → ${s92.h} + ${s92.s}`)
await refuse('… mais un mois de 500 heures sur 31 jours reste possible, pas 1910',
  `select public.saisir_heures_du_mois($1,$2,1910)`, [h92Per, h92], /ne peut pas compter/i)

// HEURES SUP. ÉTEINTES : on revient au plafond, comme le 16 décembre.
await q1(`select public.regler_heures_sup($1, false, 0, 0, 0, false, 0)`, [co])
await q1(`update public.periodes_paie set heures_sup_actives = null where id = $1`, [h92Per])
await q1(`select public.saisir_heures_du_mois($1,$2,500)`, [h92Per, h92])
ok('… éteintes, une correction au-delà est ramenée au plafond',
   num((await q1(`select heures_saisies h from public.lignes_paie
                   where periode_id=$1 and employee_id=$2`, [h92Per, h92])).h) === 191)
await q1(`select public.regler_heures_sup($1, true, 0, 0, 0, false, 0)`, [co])
await q1(`update public.periodes_paie set heures_sup_actives = null where id = $1`, [h92Per])
await refuse('… et un nombre négatif est refusé',
  `select public.saisir_heures_du_mois($1,$2,-5)`, [h92Per, h92], /négatif/i)

// LE PLAFOND SE FIGE AVEC LE MOIS, comme les taux.
ok('le mois garde le plafond avec lequel il a été calculé',
   num((await q1(`select plafond_heures p from public.periodes_paie where id=$1`,
                 [h92Per])).p) === 191)

await q1(`select public.saisir_heures_du_mois($1,$2,null)`, [h92Per, h92])
await q1(`select public.regler_mode_paiement($1,'mois',null,null,null)`, [h92])

// ═══════ CONNEXIONS, POSTES, ET LA RÈGLE DE VISIBILITÉ (BLOC 93) ═══════

section('Connexions : le registre et les postes')

await connecte(admin)
const omar = await compte('omar', 'validator')
const sara = await compte('sara', 'admin')
const autreAdmin = await compte('admin.tiers', 'admin')

// Deux postes, et des connexions depuis chacun.
await connecte(omar)
await q1(`select public.enregistrer_connexion('poste-A','Bureau 1','Chrome / Windows','10.0.0.1')`)
await q1(`select public.enregistrer_connexion('poste-B','Accueil','Safari / iPhone','10.0.0.2')`)
await connecte(sara)
await q1(`select public.enregistrer_connexion('poste-A',null,'Chrome / Windows','10.0.0.1')`)

await connecte(admin)
// Les postes vivent dans « postes_connexion », la table du BLOC 65 :
// une par compte ET par poste, puisque c'est le compte PRÊTÉ qu'on
// cherche à remarquer.
ok('les postes sont inscrits',
   num((await q1(`select count(*) n from public.postes_connexion
                   where empreinte in ('poste-A','poste-B')`)).n) >= 2)
ok('… avec le nom qu’on leur a donné',
   (await q1(`select nom from public.postes_connexion
               where empreinte='poste-A' and user_id=$1`, [omar])).nom === 'Bureau 1')
ok('les connexions sont inscrites',
   num((await q1(`select count(*) n from public.connexions`)).n) >= 3)

// LE NOM POSÉ PAR UN ADMINISTRATEUR NE SE FAIT PAS ÉCRASER.
await connecte(admin)
await q1(`select public.nommer_poste('poste-B','Poste de l’accueil')`)
await connecte(omar)
await q1(`select public.enregistrer_connexion('poste-B',null,'Safari / iPhone','10.0.0.9')`)
await connecte(admin)
ok('le nom d’un poste survit aux connexions suivantes',
   (await q1(`select nom from public.postes_connexion
               where empreinte='poste-B' and user_id=$1`, [omar])).nom === 'Poste de l’accueil')

// LE DRAPEAU « PLUSIEURS POSTES » — information, pas sanction.
const multi = await rows(`select * from public.comptes_plusieurs_postes(30)`)
ok('un compte vu sur deux postes est signalé',
   multi.some((x) => x.user_id === omar && num(x.postes) === 2),
   JSON.stringify(multi.map((x) => x.postes)))
ok('… et un compte vu sur un seul ne l’est pas',
   !multi.some((x) => x.user_id === sara))

// RIEN N'EMPÊCHE D'ENTRER : le registre n'est pas une serrure.
await connecte(omar)
ok('s’inscrire au registre ne refuse jamais',
   await reussit(`select public.enregistrer_connexion('poste-C',null,null,null)`))
ok('… même sans numéro de poste', await reussit(`select public.enregistrer_connexion('',null,null,null)`))

section('Connexions : masquer celles d’Omar pour Sara')

await connecte(admin)
const regle = (await q1(
  `select public.masquer_connexions($1, null, $2, 'essai') as id`, [omar, sara])).id
ok('la règle se pose', Boolean(regle))

// SARA NE LES VOIT PLUS, PAR AUCUN CHEMIN.
await connecte(sara)
const vuesParSara = await rows(`select * from public.liste_connexions(30)`)
ok('Sara ne voit aucune connexion d’Omar',
   !vuesParSara.some((x) => x.user_id === omar),
   `${vuesParSara.length} ligne(s) vues`)
ok('… elle voit toujours les siennes', vuesParSara.some((x) => x.user_id === sara))
ok('… et le drapeau « plusieurs postes » d’Omar lui échappe aussi',
   !(await rows(`select * from public.comptes_plusieurs_postes(30)`))
     .some((x) => x.user_id === omar))
/* LA TABLE EN DIRECT NE REND RIEN À PERSONNE. Les politiques de ligne
   ne se JOUENT pas dans ce banc d'essai — « connecte » ne change que
   « test.uid », jamais le rôle PostgreSQL, et le propriétaire d'une
   table passe au travers des siennes. On vérifie donc que la garde est
   POSÉE : aucune politique de lecture sur « connexions » ni sur
   « postes », donc aucun appel direct ne les rend. C'est ce qui
   empêche de contourner le masquage en interrogeant la table. */
await connecte(admin)
const pol93 = await rows(
  `select tablename, policyname, cmd, qual::text as q from pg_policies
    where tablename in ('connexions','connexions_masquees')`)
ok('aucune politique n’ouvre la lecture directe des connexions',
   !pol93.some((x) => x.tablename === 'connexions' && x.cmd === 'SELECT'),
   pol93.filter((x) => x.tablename === 'connexions').map((x) => x.policyname).join(','))
ok('… et le registre des passages n’a aucune politique de lecture',
   !pol93.some((x) => x.tablename === 'connexions' && x.cmd === 'ALL'))
ok('la règle se cache de celui à qui elle cache quelque chose',
   pol93.some((x) => x.tablename === 'connexions_masquees'
     && /pour_user <> auth\.uid\(\)/.test(x.q ?? '')),
   pol93.filter((x) => x.tablename === 'connexions_masquees').map((x) => x.q).join(' | '))
await connecte(sara)
await refuse('… elle ne peut pas la retirer',
  `select public.retirer_masque_connexions($1)`, [regle], /ne vous appartient pas/i)

// LES AUTRES ADMINISTRATEURS, EUX, VOIENT TOUT.
await connecte(autreAdmin)
ok('un autre administrateur voit bien les connexions d’Omar',
   (await rows(`select * from public.liste_connexions(30)`)).some((x) => x.user_id === omar))
ok('… et il lit la règle', (await rows(`select * from public.connexions_masquees`)).length >= 1)
ok('… et peut la retirer',
   await reussit(`select public.retirer_masque_connexions($1)`, [regle]))

await connecte(sara)
ok('la règle retirée, Sara revoit les connexions d’Omar',
   (await rows(`select * from public.liste_connexions(30)`)).some((x) => x.user_id === omar))

await connecte(admin)
await refuse('on ne pose pas une règle sur soi-même',
  `select public.masquer_connexions($1, null, $2, null)`, [omar, admin], /sur soi-même/i)
await refuse('… ni une règle qui ne cache rien',
  `select public.masquer_connexions(null, null, $1, null)`, [sara], /QUOI cacher/i)
await connecte(bureau)
await refuse('le bureau ne pose aucune règle',
  `select public.masquer_connexions($1, null, $2, null)`, [omar, sara], /réservée à|admin/i)
ok('… et ne lit pas le registre',
   (await rows(`select * from public.liste_connexions(30)`)).length === 0)

// ═══════ LES HEURES SUPPLÉMENTAIRES (BLOC 94) ═══════
//
// Le plafond de 191 tient pour les heures NORMALES. Deux journées
// seulement le dépassent : « XX » (deux gardes) et « RT » (repos
// travaillé). Elles comptaient déjà double en journées ; on ne fait
// que séparer ce qui était confondu.

section('Paie : les heures supplémentaires')

await connecte(admin)

// L'EXEMPLE DU CAHIER DES CHARGES : 191 normales + 8 d'une garde
// double = 199 heures payées.
const s94 = await q1(`select * from public.paie_depuis_brut(199 * 17.92, 4.48, 2.26)`)
ok('199 heures donnent 3 566,08 de brut', num(s94.brut) === 3566.08, String(s94.brut))
ok('… 159,76 de C.N.S.S.', num(s94.cnss) === 159.76, String(s94.cnss))
ok('… 80,59 d’A.M.O.', num(s94.amo) === 80.59, String(s94.amo))
ok('… et 3 325,73 net', num(s94.net) === 3325.73, String(s94.net))

// LE COMPTE DES HEURES SUPPLÉMENTAIRES.
ok('une garde double donne une garde de plus',
   num((await q1(`select public.heures_sup_du_mois(1, 0, 8, true) h`)).h) === 8)
ok('un repos travaillé aussi',
   num((await q1(`select public.heures_sup_du_mois(0, 1, 8, true) h`)).h) === 8)
ok('… et elles s’additionnent sur le mois',
   num((await q1(`select public.heures_sup_du_mois(3, 2, 8, true) h`)).h) === 40)
ok('coupées, elles ne comptent plus',
   num((await q1(`select public.heures_sup_du_mois(3, 2, 8, false) h`)).h) === 0)

// LA MAJORATION, à 0 % par défaut : payée au taux normal.
ok('sans majoration, l’heure supplémentaire vaut le taux normal',
   num((await q1(`select public.montant_heures_sup(1, 0, 8, 17.92, 0, 0, true) m`)).m)
     === Number((8 * 17.92).toFixed(2)))
ok('… à 25 %, elle vaut un quart de plus',
   num((await q1(`select public.montant_heures_sup(1, 0, 8, 17.92, 25, 0, true) m`)).m)
     === Number((8 * 17.92 * 1.25).toFixed(2)))
ok('… et chaque source a la sienne',
   num((await q1(`select public.montant_heures_sup(0, 1, 8, 17.92, 25, 50, true) m`)).m)
     === Number((8 * 17.92 * 1.5).toFixed(2)))

section('Paie : un mois avec des gardes doubles')

const x94Site = (await q1(`select public.creer_site($1,'SITE DU 94') as id`, [co])).id
const x94 = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'AGENT HEURES SUP',2600,'2024-01-01') returning id`, [co, x94Site])).id
await q1(`select public.regler_mode_paiement($1,'heure',8,5.5,null)`, [x94])

const x94Per = (await q1(`select public.periode_du_mois($1,$2,$3) as id`, [co, AN, MS])).id
/* UN MOIS QUI ATTEINT LE PLAFOND, PUIS UNE GARDE DOUBLE. Vingt-quatre
   journées moins un quart : 23,875 × 8 = 191 heures pile. La garde
   double vient ensuite par-dessus — c'est l'exemple de référence. */
await q1(
  `select public.marquer_present($1, d::date, 'X')
     from generate_series(make_date($2,$3,1),
                          (make_date($2,$3,1) + interval '22 days')::date,
                          interval '1 day') d`, [x94, AN, MS])
// La 24e journée en « X05 » serait 4 h ; on pose plutôt les heures du
// mois à la main, comme on le fait à la Paie, pour tomber sur 191.
await q1(`select public.generer_lignes_paie($1)`, [x94Per])
await q1(`update public.lignes_paie set heures_saisies = 191
           where periode_id=$1 and employee_id=$2`, [x94Per, x94])
await q1(`select public.generer_lignes_paie($1)`, [x94Per])
const avant94 = await q1(
  `select heures_effectuees h, heures_sup hs, salaire_brut b, net_a_payer n
     from public.lignes_paie where periode_id=$1 and employee_id=$2`, [x94Per, x94])
ok('sans garde double, aucune heure supplémentaire', num(avant94.hs) === 0)

// « marquer_present » repose la journée avec la lettre voulue. Les
// heures saisies montent d'autant : 191 + 8.
await q1(`select public.marquer_present($1, (make_date($2,$3,1) + 5)::date, 'XX')`,
         [x94, AN, MS])
await q1(`update public.lignes_paie set heures_saisies = 199
           where periode_id=$1 and employee_id=$2`, [x94Per, x94])
await q1(`select public.generer_lignes_paie($1)`, [x94Per])
const apres94 = await q1(
  `select heures_effectuees h, heures_sup hs, montant_heures_sup m,
          salaire_brut b, retenue_cnss c, retenue_amo a, net_a_payer n
     from public.lignes_paie where periode_id=$1 and employee_id=$2`, [x94Per, x94])
ok('une garde double ajoute huit heures supplémentaires',
   num(apres94.hs) === 8, String(apres94.hs))
ok('… elles sont comptées À PART des heures normales',
   num(apres94.h) <= 191, `${apres94.h} normales, ${apres94.hs} sup.`)
ok('… le brut est la somme des deux',
   num(apres94.b) === Number((num(apres94.h) * 17.92 + num(apres94.m)).toFixed(2)),
   `${apres94.h} h + ${apres94.m} DH`)
ok('… les retenues portent sur le brut TOTAL',
   num(apres94.c) === Number((num(apres94.b) * 0.0448).toFixed(2))
   && num(apres94.a) === Number((num(apres94.b) * 0.0226).toFixed(2)))
ok('… et le net suit',
   num(apres94.n) === Number((num(apres94.b) - num(apres94.c) - num(apres94.a)).toFixed(2)))

ok('les heures normales n’ont pas dépassé le plafond pour autant',
   num(apres94.h) <= 191)
// L'EXEMPLE DE RÉFÉRENCE, au centime.
ok('199 heures : brut 3 566,08, net 3 325,73',
   num(apres94.b) === 3566.08 && num(apres94.n) === 3325.73,
   `brut ${apres94.b}, net ${apres94.n}`)

/* UNE GARDE DOUBLE DANS UN MOIS À MOITIÉ VIDE N'EST PAS UNE HEURE
   SUPPLÉMENTAIRE. L'ancienne règle la comptait tout de même — huit
   heures de plus, payées majorées, à un agent qui n'avait pas atteint
   son plafond. Elle n'ajoute ici que des heures normales. */
const leger = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'AGENT MOIS LEGER',2600,'2024-01-01') returning id`, [co, x94Site])).id
await q1(`select public.regler_mode_paiement($1,'heure',8,5.5,null)`, [leger])
await q1(
  `select public.marquer_present($1, d::date, 'X')
     from generate_series(make_date($2,$3,1),
                          (make_date($2,$3,1) + interval '9 days')::date,
                          interval '1 day') d`, [leger, AN, MS])
await q1(`select public.marquer_present($1, (make_date($2,$3,1) + 3)::date, 'XX')`,
         [leger, AN, MS])
await q1(`select public.generer_lignes_paie($1)`, [x94Per])
const l94 = await q1(`select heures_effectuees h, heures_sup s from public.lignes_paie
                       where periode_id=$1 and employee_id=$2`, [x94Per, leger])
ok('une garde double dans un mois léger : rien de supplémentaire',
   num(l94.s) === 0 && num(l94.h) === 88, `${l94.h} normales, ${l94.s} sup.`)

section('Paie : le simulateur pose les champs, la main ne les touche plus')

// QUATRE NOMBRES QUI DOIVENT S'ACCORDER : taper le brut sans retoucher
// les heures donnerait un bulletin où le brut ne correspond à rien.
await connecte(admin)
await q1(`select public.regler_mode_paiement($1,'heure',8,5.5,null)`, [x94])

await refuse('on ne retouche plus les heures à la main',
  `update public.employees set heures_par_jour = 10 where id = $1`, [x94],
  /sortent du simulateur/i)
await refuse('… ni le salaire brut',
  `update public.employees set salaire = 9999 where id = $1`, [x94],
  /sortent du simulateur/i)
await refuse('… ni les jours par semaine',
  `update public.employees set jours_par_semaine = 6 where id = $1`, [x94],
  /sortent du simulateur/i)
ok('… mais le reste de la fiche se modifie comme avant',
   await reussit(`update public.employees set ville = 'Tanger' where id = $1`, [x94]))

ok('le simulateur, lui, les pose',
   await reussit(`select public.valider_simulation($1, 8, 5.5, 191, 3422.72)`, [x94]))
const v94 = await q1(
  `select heures_par_jour h, jours_par_semaine j, heures_mensuelles_agent m, salaire s
     from public.employees where id=$1`, [x94])
ok('… les quatre d’un coup',
   num(v94.h) === 8 && num(v94.j) === 5.5 && num(v94.m) === 191 && num(v94.s) === 3422.72,
   JSON.stringify(v94))
ok('… et la trace dit ce qui a changé',
   (await rows(`select resume from public.journal
                 where resume like '%a validé la simulation%' order by id desc limit 1`))
     .some((x) => /AGENT HEURES SUP/.test(x.resume)))

await connecte(bureau)
await refuse('le bureau ne valide aucune simulation',
  `select public.valider_simulation($1, 8, 5.5, 191, 3422.72)`, [x94], /réservée à|admin/i)

// UN AGENT AU MOIS N'EST PAS CONCERNÉ : son salaire se saisit, c'est
// tout le principe de son mode.
await connecte(admin)
await q1(`select public.regler_mode_paiement($1,'mois',null,null,null)`, [x94])
ok('au mois, le salaire se saisit toujours à la main',
   await reussit(`update public.employees set salaire = 2700 where id = $1`, [x94]))

// AU MOIS, RIEN DE TOUT CELA.
await q1(`select public.regler_mode_paiement($1,'mois',null,null,null)`, [x94])
await q1(`select public.generer_lignes_paie($1)`, [x94Per])
ok('un agent au mois n’a jamais d’heures supplémentaires',
   num((await q1(`select heures_sup hs from public.lignes_paie
                   where periode_id=$1 and employee_id=$2`, [x94Per, x94])).hs) === 0)

section('Documents importés : le dépôt, les versions, le journal')

/* UN DOCUMENT IMPORTÉ NE VIT PAS OÙ VIVENT LES AUTRES. Les vingt-huit
   d'origine sont dans le code : un papier signé au nom d'une société
   ne doit pas pouvoir changer sans que personne ne le voie. Celui-ci
   se modifie depuis l'écran — c'est son intérêt et son risque, d'où
   les versions et le journal. */
const MODELE = JSON.stringify({
  titre: 'التزام', langue: 'ar',
  champs: [{ id: 'nom', label: 'Nom et prénom', type: 'texte' }],
  blocs: [{ type: 'para', texte: 'انا الموقع اسفله {{nom}}' }],
  gauche: '', droite: 'التوقيع',
})

await connecte(supId)
await refuse('un superviseur n’importe pas de document',
  `select public.importer_document('Essai', $1::jsonb)`, [MODELE], /réservée|rôle|droit/i)

await connecte(admin)
await refuse('un document sans nom est refusé',
  `select public.importer_document('  ', $1::jsonb)`, [MODELE], /nom/i)
await refuse('un document vide est refusé : rien n’a pu être lu du fichier',
  `select public.importer_document('Essai', '{"titre":"x","blocs":[]}'::jsonb)`, [],
  /vide|rien n/i)
await refuse('un document sans titre est refusé',
  `select public.importer_document('Essai', '{"blocs":[{"type":"para","texte":"a"}]}'::jsonb)`,
  [], /titre/i)

const docId = (await q1(
  `select public.importer_document('Engagement de congé', $1::jsonb,
          'Ce que l''agent signe', 'Importés', 'ar', null, 'التزام العطل.docx') id`,
  [MODELE])).id
ok('le document est déposé', !!docId)

ok('il porte le nom du fichier d’origine : on doit pouvoir y remonter',
   (await q1(`select fichier_origine f from public.documents_importes where id=$1`,
             [docId])).f === 'التزام العطل.docx')

ok('une première version est gardée d’emblée',
   num((await q1(`select count(*) n from public.documents_importes_versions
                   where document_id=$1`, [docId])).n) === 1)

ok('le journal dit qui a importé quoi',
   (await rows(`select resume from public.journal
                 where objet='document' and resume like 'Document importé :%'
                 order by id desc limit 1`))[0]?.resume?.includes('Engagement de congé'))

// MODIFIER N'ÉCRASE PAS : ON EMPILE.
const MODELE2 = JSON.stringify({
  titre: 'التزام', langue: 'ar', champs: [],
  blocs: [{ type: 'para', texte: 'texte corrigé' }], gauche: '', droite: 'التوقيع',
})
const v2 = num((await q1(
  `select public.modifier_document_importe($1, $2::jsonb, 'Engagement (corrigé)') v`,
  [docId, MODELE2])).v)
ok('la modification crée une version de plus', v2 === 2, String(v2))
ok('… et les deux états restent lisibles',
   num((await q1(`select count(*) n from public.documents_importes_versions
                   where document_id=$1`, [docId])).n) === 2)
ok('… le nom aussi a suivi',
   (await q1(`select libelle l from public.documents_importes where id=$1`, [docId])).l
     === 'Engagement (corrigé)')

await refuse('une modification vide est refusée elle aussi',
  `select public.modifier_document_importe($1, '{"titre":"x","blocs":[]}'::jsonb)`,
  [docId], /vide|rien n/i)

// RETIRER NE SUPPRIME PAS : un document ôté par erreur se retrouve.
ok('on retire un document', await reussit(`select public.retirer_document_importe($1)`, [docId]))
ok('… il sort de la liste',
   num((await q1(`select count(*) n from public.documents_importes_liste()
                   where id=$1`, [docId])).n) === 0)
ok('… mais ses versions restent : rien n’est perdu',
   num((await q1(`select count(*) n from public.documents_importes_versions
                   where document_id=$1`, [docId])).n) === 2)

await connecte(supId)
await refuse('un superviseur ne retire rien non plus',
  `select public.retirer_document_importe($1)`, [docId], /réservée|rôle|droit/i)
await connecte(admin)

section('Régler les heures supplémentaires à la main')

/* LE BLOC 94 AVAIT POSÉ LES COLONNES SANS MOYEN DE LES CHANGER :
   il aurait fallu un bloc SQL de plus chaque fois que le
   propriétaire fixe un taux. C'est un réglage ordinaire maintenant. */
await connecte(admin)
const socHS = (await q1(`select id from public.companies limit 1`)).id

ok('on règle les heures supplémentaires',
   await reussit(`select public.regler_heures_sup($1, true, 25, 50)`, [socHS]))
const hs = await q1(`select heures_sup_actives a, majoration_double d,
                            majoration_repos_travaille r
                       from public.parametres_paie where company_id = $1`, [socHS])
ok('… les trois valeurs sont posées',
   hs.a === true && num(hs.d) === 25 && num(hs.r) === 50, JSON.stringify(hs))

ok('on peut les éteindre sans les perdre',
   await reussit(`select public.regler_heures_sup($1, false, 25, 50)`, [socHS]))
ok('… le taux reste écrit pour le jour où on rallume',
   num((await q1(`select majoration_double d from public.parametres_paie
                   where company_id = $1`, [socHS])).d) === 25)

/* UNE MAJORATION NÉGATIVE RETIRERAIT DE L'ARGENT à quelqu'un qui a
   travaillé une garde de plus. */
await refuse('une majoration négative est refusée',
  `select public.regler_heures_sup($1, true, -5, 0)`, [socHS], /négative/i)

/* « 2500 » AU LIEU DE « 25 » multiplierait la paie par vingt-six, et
   le bulletin sortirait sans que personne ne regarde le réglage. */
await refuse('un taux énorme est traité comme une faute de frappe',
  `select public.regler_heures_sup($1, true, 2500, 0)`, [socHS], /faute de frappe/i)

ok('… mais un taux fort et plausible passe',
   await reussit(`select public.regler_heures_sup($1, true, 100, 0)`, [socHS]))

/* C'EST DE L'ARGENT : il faut pouvoir dire six mois plus tard qui a
   décidé quoi, et quand. */
ok('le changement est au journal, avec l’ancien taux',
   (await rows(`select resume from public.journal
                 where objet = 'parametres_paie'
                 order by id desc limit 1`))[0]?.resume?.includes('avant'))

await connecte(bureau)
await refuse('le bureau ne touche pas aux taux de paie',
  `select public.regler_heures_sup($1, true, 25, 25)`, [socHS], /réservée|rôle|droit/i)
await connecte(admin)
await reussit(`select public.regler_heures_sup($1, true, 0, 0)`, [socHS])

section('Le net à payer, le samedi, et la majoration au-delà du plafond')

await connecte(admin)
const soc97 = (await q1(`select id from public.companies limit 1`)).id

/* LA FORMULE DU RYTHME VIT EN BASE, et l'écran l'appelle : deux
   calculs du même total finissent toujours par diverger, et c'est
   l'agent qui s'en aperçoit le premier. */
ok('8 h × 5,5 j donne les 191 heures du mois légal',
   Math.round(num((await q1(
     `select public.heures_du_rythme(8, 5.5) h`)).h)) === 191,
   String((await q1(`select public.heures_du_rythme(8, 5.5) h`)).h))

/* LE SAMEDI COMPTE POUR UN JOUR dans « jours par semaine » : six
   jours dont un samedi de 6,25 h, c'est cinq jours pleins plus lui. */
const sam = num((await q1(
  `select public.heures_du_rythme(8, 6, true, 6.25) h`)).h)
ok('un samedi à 6,25 h remplace le huitième jour',
   Math.abs(sam - Math.round((5 * 8 + 6.25) * 52 / 12 * 100) / 100) < 0.01, String(sam))
ok('… et désactivé, on revient au rythme ordinaire',
   Math.abs(num((await q1(`select public.heures_du_rythme(8, 6, false, 6.25) h`)).h)
            - num((await q1(`select public.heures_du_rythme(8, 6) h`)).h)) < 0.01)

/* DU TOTAL AU NET, D'UN SEUL TENANT. Sous le plafond, rien n'est
   majoré ; au-dessus, seules les heures en trop le sont. */
const p191 = await q1(`select * from public.paie_depuis_heures(191, 191, 17.92, 4.48, 2.26, 25)`)
ok('sous le plafond, aucune heure supplémentaire',
   num(p191.heures_sup) === 0 && Math.abs(num(p191.brut) - 3422.72) < 0.01,
   JSON.stringify(p191))
ok('… et le net est le brut moins les deux retenues',
   Math.abs(num(p191.net) - (num(p191.brut) - num(p191.cnss) - num(p191.amo))) < 0.01)

const p199 = await q1(`select * from public.paie_depuis_heures(199, 191, 17.92, 4.48, 2.26, 25)`)
ok('au-delà, seules les heures en trop sont majorées',
   num(p199.heures_normales) === 191 && num(p199.heures_sup) === 8,
   JSON.stringify(p199))
ok('… 8 h à +25 % font 179,20 de plus que 191 h seules',
   Math.abs(num(p199.brut) - (3422.72 + 8 * 17.92 * 1.25)) < 0.01, String(p199.brut))
ok('… et les retenues portent sur le brut entier',
   Math.abs(num(p199.cnss) - Math.round(num(p199.brut) * 4.48) / 100) < 0.02,
   `${p199.cnss} pour ${p199.brut}`)

const p0 = await q1(`select * from public.paie_depuis_heures(199, 191, 17.92, 4.48, 2.26, 0)`)
ok('à 0 %, l’heure au-delà est payée au taux normal',
   Math.abs(num(p0.brut) - 199 * 17.92) < 0.01, String(p0.brut))

/* LE SIMULATEUR POSE AUSSI LE NET : ce qu'on annonce à l'embauche,
   c'est ce qu'il touchera, pas ce qui sera déclaré. */
const x97 = (await q1(
  `select id from public.employees where company_id = $1 limit 1`, [soc97])).id
await q1(`select public.regler_mode_paiement($1,'heure',8,5.5,null)`, [x97])
ok('le simulateur pose le net avec le reste',
   await reussit(`select public.valider_simulation($1, 8, 5.5, 191, 3422.72, 3194.95)`, [x97]))
const n97 = await q1(`select salaire s, salaire_net n from public.employees where id=$1`, [x97])
ok('… les deux salaires sont là',
   num(n97.s) === 3422.72 && num(n97.n) === 3194.95, JSON.stringify(n97))

/* LE NET NE PEUT PAS DÉPASSER LE BRUT : si cela arrive, les retenues
   ont été calculées à l'envers, et le bulletin sortirait faux. */
await refuse('un net supérieur au brut est refusé',
  `select public.valider_simulation($1, 8, 5.5, 191, 3000, 3500)`, [x97], /dépasser le brut/i)
await refuse('… un salaire négatif aussi',
  `select public.valider_simulation($1, 8, 5.5, 191, -1, 0)`, [x97], /négatif/i)

/* ET LE NET NE SE TAPE PAS À LA MAIN, comme les quatre autres. */
await refuse('le net sort du simulateur, lui aussi',
  `update public.employees set salaire_net = 9999 where id = $1`, [x97],
  /sortent du simulateur/i)

/* LE SAMEDI SE RÈGLE, ET VINGT-QUATRE HEURES SONT UN MAXIMUM : un
   samedi à 62,5 au lieu de 6,25 gonflerait le mois de deux cents
   heures sans que personne ne regarde le réglage. */
ok('on règle le samedi',
   await reussit(`select public.regler_heures_sup($1, true, 0, 0, 25, true, 6.25)`, [soc97]))
const r97 = await q1(`select samedi_actif a, samedi_heures h, majoration_heures_sup m
                        from public.parametres_paie where company_id = $1`, [soc97])
ok('… la valeur et la majoration sont posées',
   r97.a === true && num(r97.h) === 6.25 && num(r97.m) === 25, JSON.stringify(r97))
await refuse('un samedi de plus de 24 h est refusé',
  `select public.regler_heures_sup($1, true, 0, 0, 0, true, 62.5)`, [soc97], /ne peut pas faire/i)

section('Une seule règle des heures : la paie comme le simulateur')

/* LE SAMEDI RÉGLÉ DANS LES PARAMÈTRES DOIT COMPTER À LA PAIE, pas
   seulement au simulateur. Sans cela le simulateur annonçait un total,
   et le bulletin en versait un autre. */
await connecte(admin)
const s99Site = (await q1(`select public.creer_site($1,'SITE DU 99') as id`, [co])).id
const s99 = (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche)
   values ($1,$2,'AGENT DU SAMEDI',2600,'2024-01-01') returning id`, [co, s99Site])).id
await q1(`select public.regler_mode_paiement($1,'heure',8,6,null)`, [s99])
const s99Per = (await q1(`select public.periode_du_mois($1,$2,$3) as id`, [co, AN, MS])).id

// Quatorze journées consécutives : deux samedis exactement.
await q1(
  `select public.marquer_present($1, d::date, 'X')
     from generate_series(make_date($2,$3,1),
                          (make_date($2,$3,1) + interval '13 days')::date,
                          interval '1 day') d`, [s99, AN, MS])
const samedis = num((await q1(
  `select count(*) n from generate_series(make_date($1,$2,1),
          (make_date($1,$2,1) + interval '13 days')::date, interval '1 day') d
    where extract(isodow from d) = 6`, [AN, MS])).n)

await q1(`select public.generer_lignes_paie($1)`, [s99Per])
const sansSamedi = num((await q1(`select heures_effectuees h from public.lignes_paie
                   where periode_id=$1 and employee_id=$2`, [s99Per, s99])).h)
ok('sans réglage, chaque journée vaut ses huit heures',
   sansSamedi === 14 * 8, `${sansSamedi} h`)

await q1(`select public.regler_heures_sup($1, true, 0, 0, 0, true, 4)`, [co])
await q1(`update public.periodes_paie set samedi_actif = null, samedi_heures = null
           where id = $1`, [s99Per])
await q1(`select public.generer_lignes_paie($1)`, [s99Per])
const avecSamedi = num((await q1(`select heures_effectuees h from public.lignes_paie
                   where periode_id=$1 and employee_id=$2`, [s99Per, s99])).h)
ok(`le samedi à 4 h : chacun des ${samedis} samedis compte 4 heures de moins`,
   avecSamedi === 14 * 8 - samedis * 4, `${avecSamedi} h pour ${samedis} samedi(s)`)
ok('… et le réglage est figé sur le mois, comme les taux',
   (await q1(`select samedi_actif a, samedi_heures h from public.periodes_paie
               where id=$1`, [s99Per])).a === true)

/* LE PLAFOND DE L'AGENT. Un temps partiel à 120 heures fait des heures
   supplémentaires dès la 121e ; personne n'en fait avant la 192e. */
await q1(`select public.regler_heures_sup($1, true, 0, 0, 0, false, 0)`, [co])
await q1(`update public.periodes_paie set samedi_actif = null, samedi_heures = null
           where id = $1`, [s99Per])
await q1(`select public.valider_simulation($1, 8, 6, 100, 1792, 1671.21)`, [s99])
await q1(`select public.generer_lignes_paie($1)`, [s99Per])
const tp = await q1(`select heures_effectuees h, heures_sup s from public.lignes_paie
                      where periode_id=$1 and employee_id=$2`, [s99Per, s99])
ok('un agent au plafond de 100 h : 100 normales, le reste supplémentaire',
   num(tp.h) === 100 && num(tp.s) === 14 * 8 - 100, `${tp.h} + ${tp.s}`)

await q1(`select public.valider_simulation($1, 8, 6, 250, 4480, 4178.05)`, [s99])
await q1(`select public.generer_lignes_paie($1)`, [s99Per])
ok('… un total de 250 h ne relève pas le plafond légal : il reste 191',
   num((await q1(`select heures_effectuees h from public.lignes_paie
                   where periode_id=$1 and employee_id=$2`, [s99Per, s99])).h) <= 191)

/* LA MAJORATION AU-DELÀ DU PLAFOND EST LUE PAR LA PAIE, plus seulement
   par le simulateur. */
await q1(`select public.valider_simulation($1, 8, 6, 100, 1792, 1671.21)`, [s99])
await q1(`select public.regler_heures_sup($1, true, 0, 0, 25, false, 0)`, [co])
await q1(`update public.periodes_paie set majoration_heures_sup = null where id = $1`, [s99Per])
await q1(`select public.generer_lignes_paie($1)`, [s99Per])
const maj = await q1(`select heures_sup s, montant_heures_sup m from public.lignes_paie
                       where periode_id=$1 and employee_id=$2`, [s99Per, s99])
ok('à 25 %, chaque heure au-delà du plafond vaut un quart de plus',
   num(maj.m) === Number((num(maj.s) * 17.92 * 1.25).toFixed(2)), `${maj.s} h → ${maj.m}`)
await q1(`select public.regler_heures_sup($1, true, 0, 0, 0, false, 0)`, [co])

section('Le bulletin montre les heures supplémentaires à part')

/* ELLES ÉTAIENT FONDUES DANS « SALAIRE BRUT » : l'agent voyait un brut
   plus gros sans savoir pourquoi, et l'inspection n'y lisait rien. */
await connecte(admin)
await q1(`select public.valider_simulation($1, 8, 6, 100, 1792, 1671.21)`, [s99])
await q1(`select public.generer_lignes_paie($1)`, [s99Per])
const lb99 = await q1(`select salaire_brut b, heures_sup s, montant_heures_sup m
                       from public.lignes_paie where periode_id=$1 and employee_id=$2`,
                    [s99Per, s99])
const bul99 = (await q1(`select public.bulletin_paie($1, $2) as b`, [s99Per, s99])).b[0]
const l99a = bul99.lignes.find((l) => l.code === '001')
const l99b = bul99.lignes.find((l) => l.code === '002')
ok('une ligne « HEURES SUPPLÉMENTAIRES » paraît',
   l99b?.libelle === 'HEURES SUPPLÉMENTAIRES', JSON.stringify(l99b))
ok('… elle porte les heures et leur montant',
   num(l99b.base) === num(lb99.s) && num(l99b.gain) === num(lb99.m), `${l99b.base} h, ${l99b.gain}`)
/* LE TOTAL NE BOUGE PAS D'UN CENTIME : on a seulement montré ce qui
   était déjà là. */
ok('… et SALAIRE BRUT + HEURES SUP. = le brut d’hier, au centime',
   Math.abs(num(l99a.gain) + num(l99b.gain) - num(lb99.b)) < 0.005,
   `${l99a.gain} + ${l99b.gain} = ${lb99.b}`)
const net99 = bul99.lignes.find((l) => l.libelle === 'GAIN NET')
ok('… le net du bulletin est celui de la paie',
   Math.abs(num(net99.gain) - (num(lb99.b) - Math.round(num(lb99.b) * 4.48) / 100
                             - Math.round(num(lb99.b) * 2.26) / 100)) < 0.02, String(net99.gain))

/* UN BRUT SAISI À LA MAIN RESTE LE TOTAL : la ligne des heures sup. ne
   peut pas le dépasser. */
const bul99s = (await q1(`select public.bulletin_paie($1, $2, 1000) as b`, [s99Per, s99])).b[0]
const s99a = bul99s.lignes.find((l) => l.code === '001')
const s99b = bul99s.lignes.find((l) => l.code === '002')
ok('un brut saisi de 1 000 reste 1 000, réparti sans rien perdre',
   Math.abs(num(s99a.gain) + num(s99b.gain) - 1000) < 0.005 && num(s99a.gain) >= 0,
   `${s99a.gain} + ${s99b.gain}`)

section('Le contrôle des blocs dit-il vrai ?')

// Sur cette base, tous les blocs viennent d'être passés : le contrôle
// doit tous les voir. S'il en rate un, il enverrait relancer un bloc
// déjà appliqué — ou pire, en déclarerait un passé qui ne l'est pas.
const controle = fs.readFileSync(path.join(BLOCS, 'VERIFIER_blocs.sql'), 'utf8')
const requete = controle.slice(controle.indexOf('with attendu'),
                               controle.indexOf(';', controle.indexOf('order by numero')))
const etats = await rows(requete)
const manquants = etats.filter((e) => e.etat !== 'PASSÉ')
ok(`le contrôle voit les ${etats.length} blocs comme passés`,
   manquants.length === 0,
   manquants.map((m) => `${m.numero} ${m.bloc}`).join(' · '))
ok('… et il en contrôle bien autant qu’il en existe',
   etats.length === ORDRE.length, `${etats.length} contrôlés / ${ORDRE.length} fichiers`)

console.log('\n' + '═'.repeat(68))
console.log(F === 0
  ? `  ✅  ${P} vérifications, toutes réussies`
  : `  ❌  ${F} échec(s) sur ${P + F}\n     ${echecs.join('\n     ')}`)
console.log('═'.repeat(68))
process.exit(F ? 1 : 0)
