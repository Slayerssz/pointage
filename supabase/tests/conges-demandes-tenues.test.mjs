/**
 * BLOC 101 — CONGÉS COMPTÉS, DEMANDES, TENUES, MAJORATION EN DH.
 *
 * Monte la base comme en production (les migrations d'origine, puis
 * TOUS les blocs dans l'ordre) et déroule ce que le bloc ajoute :
 *
 *   - le plafond de 18 jours de congé, à partir du 1er janvier 2027 ;
 *   - les demandes de congé et d'avance, que l'administrateur seul tranche ;
 *   - l'avance retenue dans la colonne Dette d'un mois ouvert ;
 *   - le stock des tenues, qu'on ne réécrit jamais ;
 *   - la majoration des heures au-delà, coupée ou en dirhams.
 *
 *   node supabase/tests/conges-demandes-tenues.test.mjs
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
/* Le BLOC 100 ferme des droits sur des tables d'import qui n'existent
   qu'en production : il n'a rien à faire ici. */
const ORDRE = fs.readdirSync(BLOCS).filter((f) => /^BLOC_\d+_.*\.sql$/.test(f))
  .filter((f) => !f.startsWith('BLOC_100_'))
  .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]))
for (const b of ORDRE) {
  try { await db.exec(fs.readFileSync(path.join(BLOCS, b), 'utf8')) }
  catch (e) { console.log('  ' + b + ' ÉCHEC : ' + e.message); process.exit(1) }
}
console.log(`  ${ORDRE.length} blocs appliqués`)

// Le bloc se rejoue sans casser : on le colle parfois deux fois.
try {
  await db.exec(fs.readFileSync(path.join(BLOCS, 'BLOC_101_conges_demandes_tenues.sql'), 'utf8'))
  ok('le BLOC 101 se rejoue sans erreur', true)
} catch (e) { ok('le BLOC 101 se rejoue sans erreur', false, e.message) }
// Le BLOC 101 rejoué a remis sa majoration par société : on remet le
// BLOC 108 par-dessus (la majoration devient une règle générale).
await db.exec(fs.readFileSync(path.join(BLOCS, 'BLOC_108_samedi_plafond_agent.sql'), 'utf8'))
await db.exec(fs.readFileSync(path.join(BLOCS, 'BLOC_109_plafond_agent_pile.sql'), 'utf8'))
await db.exec(fs.readFileSync(path.join(BLOCS, 'BLOC_110_salaire_net_au_mois.sql'), 'utf8'))

const migration = fs.readFileSync(path.join(MIGRATIONS, '116_conges_demandes_tenues.sql'), 'utf8')
const bloc = fs.readFileSync(path.join(BLOCS, 'BLOC_101_conges_demandes_tenues.sql'), 'utf8')
ok('la migration 116 et le BLOC 101 sont le même texte', migration === bloc)

section('Ce que le bloc ne touche pas')
ok('aucune instruction « drop table » ni « drop column »',
   !/drop\s+table|drop\s+column/i.test(bloc))
ok('aucune colonne existante n’est modifiée (« alter column »)', !/alter\s+column/i.test(bloc))
const sansRls = await rows(`
  select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname='public' and c.relkind='r' and not c.relrowsecurity
     and c.relname in ('demandes_conge','demandes_avance','articles_materiel',
                       'mouvements_materiel','inventaires_site','inventaires_site_lignes',
                       'demandes_materiel')`)
ok('les sept nouvelles tables ont la sécurité au niveau ligne', sansRls.length === 0,
   sansRls.map((r) => r.relname).join(', '))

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
const sup = await compte('superviseur', 'superviseur')

await connecte(admin)
const co = (await q1(`select public.admin_creer_entreprise('ESSAI SARL') as id`)).id
await connecte(bureau)
const site = (await q1(`select public.creer_site($1,'SITE A') as id`, [co])).id
const siteB = (await q1(`select public.creer_site($1,'SITE B') as id`, [co])).id
// Un site que personne ne supervise : le bureau y pointe comme avant.
const siteC = (await q1(`select public.creer_site($1,'SITE C') as id`, [co])).id
const agent = async (nom, s = site, repos = null) => (await q1(
  `insert into public.employees (company_id, site_id, nom_prenom, salaire, date_embauche, jour_de_repos)
   values ($1,$2,$3,3000,'2024-01-01',$4) returning id`, [co, s, nom, repos])).id
const a1 = await agent('AGENT UN', siteC, 7)
const a2 = await agent('AGENT DEUX')
const aB = await agent('AGENT AILLEURS', siteB)

await connecte(admin)
await q1(`insert into public.superviseur_societes (superviseur, company_id, affecte_par)
          values ($1,$2,$3)`, [sup, co, admin])
await q1(`insert into public.superviseur_sites (superviseur, company_id, site_id, depuis, affecte_par)
          values ($1,$2,$3,'2026-12-01',$4)`, [sup, co, site, admin])

// ═══════════════════════════════════════ 1. LE PLAFOND DES CONGÉS ═══
section('Le compteur de congés démarre le 1er janvier 2027')
await connecte(bureau)
ok('avant 2027, rien ne bloque : 25 jours en novembre 2026',
   Boolean(await passe('… le congé s’enregistre',
     `select public.creer_conge($1,'2026-11-01','2026-11-25','C') as id`, [a2])))

// AGENT UN se repose le dimanche (7) : du 4 au 24 janvier 2027 il y a
// 21 jours, dont 3 dimanches — 18 jours de congé.
const c1 = await passe('18 jours en janvier 2027 (dimanches non comptés)',
  `select public.creer_conge($1,'2027-01-04','2027-01-24','C') as id`, [a1])
const u = await q1(`select * from public.conges_utilises($1, 2027)`, [a1])
ok('… comptés comme PRÉVUS tant que l’engagement n’est pas déposé',
   num(u.pris) === 0 && num(u.prevus) === 18, JSON.stringify(u))
await refuse('un jour de plus dans l’année est refusé',
  `select public.creer_conge($1,'2027-06-01','2027-06-01','C')`, [a1], /Plafond de 18 jours/)
ok('… mais un congé maladie ne compte pas',
   Boolean(await passe('maladie acceptée',
     `select public.creer_conge($1,'2027-06-01','2027-06-03','M') as id`, [a1])))

section('Le congé entre en vigueur, et la grille compte aussi')
// Une saisie « du bureau » : sans ce drapeau, la case serait datée
// d'aujourd'hui, comme une photo prise sur le terrain.
await db.exec(`select set_config('app.pointage_manuel', 'on', false)`)
await passe('le congé est appliqué au pointage', `select public.appliquer_conge($1)`, [c1.id])
const u2 = await q1(`select * from public.conges_utilises($1, 2027)`, [a1])
ok('appliqué : 18 jours PRIS, plus aucun prévu (pas de double compte)',
   num(u2.pris) === 18 && num(u2.prevus) === 0, JSON.stringify(u2))
await refuse('une case « C » posée à la main au-delà de 18 est refusée',
  `insert into public.pointages (company_id, site_id, employee_id, pointed_on, pointed_at,
                                 status, type_garde, agent_id)
   values ($1,$2,$3,'2027-07-01','2027-07-01 10:00+00','validated','C',$4)`, [co, siteC, a1, bureau], /Plafond de 18 jours/)
await passe('… une case « X » le même jour passe',
  `insert into public.pointages (company_id, site_id, employee_id, pointed_on, pointed_at,
                                 status, type_garde, agent_id)
   values ($1,$2,$3,'2027-07-01','2027-07-01 10:00+00','validated','X',$4)`, [co, siteC, a1, bureau])
await refuse('… et la transformer en « C » est refusé aussi',
  `update public.pointages set type_garde='C' where employee_id=$1 and pointed_on='2027-07-01'`,
  [a1], /Plafond de 18 jours/)
ok('une case « C » en 2028 repart de zéro',
   Boolean(await passe('2028 accepté',
     `insert into public.pointages (company_id, site_id, employee_id, pointed_on, pointed_at,
                                    status, type_garde, agent_id)
      values ($1,$2,$3,'2028-01-03','2028-01-03 10:00+00','validated','C',$4) returning id`, [co, siteC, a1, bureau])))

section('Le suivi des congés')
await connecte(bureau)
const soldes = await rows(`select * from public.soldes_conges($1, 2027)`, [co])
const s1 = soldes.find((r) => r.employee_id === a1)
ok('une ligne par agent', soldes.length === 3, String(soldes.length))
ok('AGENT UN : 18 pris, reste 0', num(s1.pris) === 18 && num(s1.reste) === 0, JSON.stringify(s1))
ok('les jours de novembre 2026 ne sont pas comptés en 2027',
   num(soldes.find((r) => r.employee_id === a2).pris) === 0)
ok('le filtre par site', (await rows(`select * from public.soldes_conges($1, 2027, $2)`,
                                    [co, siteB])).length === 1)

// ═══════════════════════════════════════ 2. LES DEMANDES ═══
section('Le superviseur demande, si on le lui permet')
await connecte(sup)
await refuse('fermé par défaut : demande de congé refusée',
  `select public.demander_conge($1,'2027-03-01','2027-03-05')`, [a2], /Désactivé/)
await refuse('… le solde des congés aussi',
  `select * from public.soldes_conges($1, 2027)`, [co], /Désactivé/)

await connecte(admin)
for (const p of ['demander_conge', 'demander_avance', 'voir_soldes_conges',
                 'remettre_tenues', 'inventaire_site', 'demander_materiel']) {
  await q1(`insert into public.superviseur_permissions (superviseur, permission, valeur, maj_par)
            values (null, $1, true, $2)`, [p, admin])
}
await connecte(sup)
const dc = await passe('ouvert globalement : il demande un congé',
  `select public.demander_conge($1,'2027-03-01','2027-03-05','mariage') as id`, [a2])
await refuse('… pas pour un agent d’un site qui ne lui est pas confié',
  `select public.demander_conge($1,'2027-03-01','2027-03-05')`, [aB], /pas sur un site/)
await refuse('… ni deux fois de suite pour le même agent',
  `select public.demander_conge($1,'2027-04-01','2027-04-02')`, [a2], /déjà en attente/)
await refuse('une avance de 0 DH est refusée',
  `select public.demander_avance($1, 0)`, [a2], /positif/)
ok('il voit les soldes de ses seuls sites',
   (await rows(`select * from public.soldes_conges($1, 2027)`, [co])).length === 1)
ok('il retrouve sa demande', (await rows(`select * from public.mes_demandes_conge_avance()`)).length === 1)

section('L’administrateur seul tranche')
await connecte(bureau)
await refuse('le bureau ne peut pas approuver',
  `select public.decider_demande_conge($1, true)`, [dc.id], /réservée/)
await connecte(admin)
await refuse('un refus sans motif est refusé',
  `select public.decider_demande_conge($1, false, '  ')`, [dc.id], /motive/)
const cg = await passe('l’administrateur approuve : le congé est créé',
  `select public.decider_demande_conge($1, true) as id`, [dc.id])
ok('… et relié à la demande',
   (await q1(`select conge_id from public.demandes_conge where id=$1`, [dc.id])).conge_id === cg.id)
await refuse('une demande tranchée ne se retranche pas',
  `select public.decider_demande_conge($1, false, 'non')`, [dc.id], /déjà été tranchée/)

section('L’avance, retenue dans la colonne Dette')
// Un mois de 2026 validé au pointage : ses lignes existent.
await connecte(bureau)
await q1(`insert into public.pointages (company_id, site_id, employee_id, pointed_on, pointed_at,
                                        status, type_garde, agent_id)
          select $1,$2,$3,d::date,d + interval '10 hours','validated','X',$4
            from generate_series('2026-10-01'::date,'2026-10-26','1 day') d`, [co, site, a2, bureau])
const per = (await q1(`select public.valider_pointage_mois($1,2026,10) as id`, [co])).id
const ligne = async () => await q1(
  `select id, retenue_dette, net_a_payer from public.lignes_paie where periode_id=$1 and employee_id=$2`,
  [per, a2])
const avant = await ligne()
ok('la ligne de paie existe', Boolean(avant), 'aucune ligne')

await connecte(sup)
const da = await passe('le superviseur demande 500 DH',
  `select public.demander_avance($1, 500, 'loyer', '2026-10-15') as id`, [a2])
await connecte(admin)
const r = await q1(`select public.decider_demande_avance($1, true) as r`, [da.id])
ok('approuvée : retenue tout de suite', r.r === 'deduite', r.r)
const apres = await ligne()
ok('la colonne Dette a pris les 500 DH', num(apres.retenue_dette) === num(avant.retenue_dette) + 500)
ok('le net a baissé d’autant', num(apres.net_a_payer) === num(avant.net_a_payer) - 500,
   `${avant.net_a_payer} → ${apres.net_a_payer}`)
ok('la dette de l’agent est inscrite sur sa fiche',
   num((await q1(`select dette from public.employees where id=$1`, [a2])).dette) === 500)

await connecte(bureau)
const da2 = await passe('une avance sur un mois sans paie',
  `select public.demander_avance($1, 300, null, '2027-02-10') as id`, [a2])
await connecte(admin)
ok('… reste « à déduire »',
   (await q1(`select public.decider_demande_avance($1, true) as r`, [da2.id])).r === 'a_deduire')

section('La ligne modifiée à la main garde ses cotisations')
// Le net suit le brut moins ces cotisations (au mois, depuis le BLOC 110,
// le brut est tiré du net : on repart de lui, pas de l'ancien net).
await db.query(`update public.lignes_paie set retenue_cnss = 100, retenue_amo = 50,
                  net_a_payer = round(salaire_brut - 150 + prime + frais_transport + frais_panier
                                      - retenue_dette - autres_retenues, 2) where id=$1`, [apres.id])
const avantPrime = await ligne()
await q1(`select public.maj_ligne_paie($1, 200, null, null, null)`, [apres.id])
ok('une prime de 200 ajoute 200 au net, pas 350',
   num((await ligne()).net_a_payer) === num(avantPrime.net_a_payer) + 200,
   `${avantPrime.net_a_payer} → ${(await ligne()).net_a_payer}`)

// ═══════════════════════════════════════ 3. LES TENUES ═══
section('Les tenues et le matériel')
await connecte(bureau)
const art = (await q1(`select public.enregistrer_article_materiel($1, null, 'Pantalon', 'tenue',
                         'M', 3) as id`, [co])).id
await refuse('le même article dans la même taille est refusé',
  `select public.enregistrer_article_materiel($1, null, 'pantalon ', 'tenue', 'm', 0)`, [co],
  /existe déjà/)
await q1(`select public.mouvement_stock($1, 10, 'entree', 'livraison fournisseur')`, [art])
ok('dix pantalons en stock', num((await q1(`select public.stock_article($1) s`, [art])).s) === 10)

await connecte(sup)
await passe('le superviseur remet 3 pantalons à un agent de son site',
  `select public.remettre_tenue($1,$2,3)`, [art, a2])
await refuse('… pas à un agent d’un autre site',
  `select public.remettre_tenue($1,$2,1)`, [art, aB], /pas sur un site/)
await refuse('… ni plus que le stock',
  `select public.remettre_tenue($1,$2,50)`, [art, a2], /Stock insuffisant/)
await passe('il en récupère 1', `select public.recuperer_tenue($1,$2,1)`, [art, a2])
await refuse('… pas plus qu’il n’en détient', `select public.recuperer_tenue($1,$2,5)`,
  [art, a2], /n’en détient que|n'en détient que/)
ok('l’agent en détient 2', num((await q1(`select public.detenu_par_agent($1,$2) d`, [art, a2])).d) === 2)
ok('le stock est à 8', num((await q1(`select public.stock_article($1) s`, [art])).s) === 8)

await connecte(bureau)
const st = (await rows(`select * from public.stock_materiel($1)`, [co]))[0]
ok('le tableau du stock : 8 en stock, 2 chez les agents', num(st.stock) === 8 && num(st.chez_les_agents) === 2,
   JSON.stringify(st))
await refuse('le registre ne se modifie pas',
  `update public.mouvements_materiel set quantite = 100`, [], /ne se modifie pas/)
await refuse('… ni ne s’efface',
  `delete from public.mouvements_materiel`, [], /ne se modifie pas/)

section('À la sortie, les habits reviennent')
ok('la sortie récupère les 2 pantalons',
   num((await q1(`select public.recuperer_tenues_agent($1) n`, [a2])).n) === 2)
ok('… le stock revient à 10', num((await q1(`select public.stock_article($1) s`, [art])).s) === 10)
ok('… et « habits rapportés » est coché',
   (await q1(`select habits_rendus from public.sorties_controles where employee_id=$1`, [a2])).habits_rendus === true)

section('L’inventaire et les demandes de matériel')
await connecte(sup)
await passe('le superviseur fait l’inventaire de son site',
  `select public.enregistrer_inventaire_site($1, $2::jsonb, 'RAS')`,
  [site, JSON.stringify([{ libelle: 'Lampe torche', quantite: 2, etat: 'bon' }])])
await refuse('… pas d’un autre site',
  `select public.enregistrer_inventaire_site($1, $2::jsonb)`,
  [siteB, JSON.stringify([{ libelle: 'Lampe', quantite: 1 }])], /pas confié/)
const dm = await passe('il demande 2 pantalons',
  `select public.demander_materiel($1, $2, null, 2, 'usés') as id`, [site, art])
await connecte(bureau)
await passe('le bureau livre la demande', `select public.decider_demande_materiel($1, 'livree')`, [dm.id])
ok('la livraison sort 2 pantalons du stock', num((await q1(`select public.stock_article($1) s`, [art])).s) === 8)

// ═══════════════════════════════════════ 4. LA MAJORATION ═══
section('La majoration au-delà : coupée, en %, en DH')
await connecte(bureau)
await refuse('le bureau ne règle pas la majoration',
  `select public.regler_majoration_heures_sup($1, true, 'dirhams', 5)`, [co], /réservée/)
await connecte(admin)
await passe('l’administrateur la passe en dirhams',
  `select public.regler_majoration_heures_sup($1, true, 'dirhams', 5)`, [co])
const pp = await q1(`select majoration_sup_active a, majoration_sup_mode m, majoration_heures_sup v
                       from public.parametres_paie where company_id=$1`, [co])
ok('enregistrée : active, 5 DH', pp.a === true && pp.m === 'dirhams' && num(pp.v) === 5, JSON.stringify(pp))
await refuse('une unité inconnue est refusée',
  `select public.regler_majoration_heures_sup($1, true, 'euros', 5)`, [co], /pour-cent ou en dirhams/)

// Le mois de novembre se recalcule et FIGE la majoration avec le reste.
await connecte(bureau)
const perN = (await q1(`select public.valider_pointage_mois($1,2026,11) as id`, [co])).id
const fige = await q1(`select majoration_sup_active a, majoration_sup_mode m from public.periodes_paie where id=$1`, [perN])
ok('le mois recalculé fige l’interrupteur et l’unité', fige.a === true && fige.m === 'dirhams',
   JSON.stringify(fige))

section('BLOC 102 — les taux de paie s’enregistrent')
{
  const m117 = fs.readFileSync(path.join(MIGRATIONS, '117_taux_de_paie.sql'), 'utf8')
  const b102 = fs.readFileSync(path.join(BLOCS, 'BLOC_102_taux_de_paie.sql'), 'utf8')
  ok('la migration 117 et le BLOC 102 sont le même texte', m117 === b102)
  await db.exec(`insert into public.periodes_paie (company_id, annee, mois, statut, smig_horaire, taux_cnss)
                 values ('${co}', 2025, 3, 'ouvert', 17.92, 4.48)`)
  const avantN = await q1(`select smig_horaire s from public.periodes_paie where id=$1`, [perN])
  await connecte(bureau)
  await refuse('le bureau ne change pas les taux',
    `select public.regler_taux_paie($1, 20)`, [co], /réservée à/)
  await connecte(admin)
  await refuse('un taux horaire de 0 est refusé',
    `select public.regler_taux_paie($1, 0)`, [co], /entre 0 et 1000/)
  await refuse('une C.N.S.S. de 150 % est refusée',
    `select public.regler_taux_paie($1, null, 150)`, [co], /entre 0 et 100/)
  await passe('l’administrateur pose le SMIG à 20 DH', `select public.regler_taux_paie($1, 20)`, [co])
  const t = await q1(`select smig_horaire s, taux_cnss c, taux_amo a, plafond_heures p
                        from public.parametres_paie where company_id=$1`, [co])
  ok('le SMIG est enregistré, le reste ne bouge pas',
     num(t.s) === 20 && num(t.c) === 4.48 && num(t.a) === 2.26 && num(t.p) === 191, JSON.stringify(t))
  const oct = await q1(`select smig_horaire s, taux_cnss c from public.periodes_paie
                         where company_id=$1 and annee=2025 and mois=3`, [co])
  ok('le mois ouvert oublie l’ancien SMIG et garde sa C.N.S.S.', oct.s === null && num(oct.c) === 4.48,
     JSON.stringify(oct))
  const apresN = await q1(`select smig_horaire s from public.periodes_paie where id=$1`, [perN])
  ok('un mois envoyé à la validation garde son SMIG', String(apresN.s) === String(avantN.s),
     JSON.stringify([avantN, apresN]))
}

section('BLOC 103 — le samedi et le plafond de l’agent suivent les Paramètres')
{
  const m118 = fs.readFileSync(path.join(MIGRATIONS, '118_samedi_suit_parametres.sql'), 'utf8')
  const b103 = fs.readFileSync(path.join(BLOCS, 'BLOC_103_samedi_suit_parametres.sql'), 'utf8')
  ok('la migration 118 et le BLOC 103 sont le même texte', m118 === b103)
  // Le BLOC 101 a été rejoué plus haut : on remet le BLOC 103 par-dessus.
  await db.exec(b103)
  ok('le BLOC 103 ne supprime ni table ni colonne', !/drop\s+table|drop\s+column/i.test(b103))
  // Un agent à l'heure, 8 h par jour, plafonné à 130 h par mois.
  const ah = (await q1(`insert into public.employees (company_id, site_id, nom_prenom, salaire,
      date_embauche, mode_paiement, heures_par_jour, jours_par_semaine, heures_mensuelles_agent)
    values ($1,$2,'AGENT HEURE',0,'2024-01-01','heure',8,5.5,130) returning id`, [co, siteC])).id
  // Mars 2025 : 14 jours de semaine et 3 samedis travaillés.
  const jours = ['01','03','04','05','06','07','08','10','11','12','13','14','15','17','18','19','20']
  for (const j of jours) {
    await db.query(`insert into public.pointages (company_id, site_id, employee_id, pointed_on,
        pointed_at, status, type_garde, agent_id)
      values ($1,$2,$3,$4::date,$4::date + time '10:00','validated','X',$5)`,
      [co, siteC, ah, `2025-03-${j}`, bureau])
  }
  const mars = (await q1(`select id from public.periodes_paie where company_id=$1 and annee=2025 and mois=3`, [co])).id
  await connecte(admin)
  await passe('la paie de mars se calcule', `select public.generer_lignes_paie($1)`, [mars])
  const ligne = async () => q1(`select heures_effectuees h, heures_sup hs, salaire_brut b
      from public.lignes_paie where periode_id=$1 and employee_id=$2`, [mars, ah])
  let l = await ligne()
  ok('sans samedi fixe : 136 h, soit 130 h + 6 h sup. (plafond de l’agent, pas 191)',
     num(l.h) === 130 && num(l.hs) === 6, JSON.stringify(l))
  // Le samedi à 6,25 h, posé dans les Paramètres : le mois ouvert se recalcule seul.
  const pp0 = await q1(`select heures_sup_actives a, majoration_double d, majoration_repos_travaille r,
      majoration_heures_sup m from public.parametres_paie where company_id=$1`, [co])
  await passe('l’administrateur active le samedi à 6,25 h',
    `select public.regler_heures_sup($1, $2, $3, $4, $5, true, 6.25)`,
    [co, pp0.a, pp0.d, pp0.r, pp0.m])
  l = await ligne()
  if (process.env.DEBUG) {
    console.log(await q1(`select samedi_actif, samedi_heures from public.parametres_paie where company_id=$1`, [co]))
    console.log(await q1(`select statut, samedi_actif, samedi_heures from public.periodes_paie where id=$1`, [mars]))
    try { await db.query(`select public.generer_lignes_paie($1)`, [mars]); console.log('direct', await ligne()) } catch (e) { console.log('ERR', e.message) }
  }
  ok('recalcul automatique : 14 × 8 + 3 × 6,25 = 130,75 h, soit 0,75 h sup.',
     num(l.h) === 130 && num(l.hs) === 0.75, JSON.stringify(l))
  await passe('il le désactive', `select public.regler_heures_sup($1, $2, $3, $4, $5, false, 0)`,
    [co, pp0.a, pp0.d, pp0.r, pp0.m])
  l = await ligne()
  ok('recalcul automatique : retour à 6 h sup.', num(l.h) === 130 && num(l.hs) === 6, JSON.stringify(l))
  // La majoration en DH s'applique aussi tout de suite.
  await passe('majoration de 5 DH par heure au-delà',
    `select public.regler_majoration_heures_sup($1, true, 'dirhams', 5)`, [co])
  const smig = num((await q1(`select smig_horaire s from public.parametres_paie where company_id=$1`, [co])).s)
  l = await ligne()
  ok('6 h sup. payées (SMIG + 5 DH) chacune',
     Math.abs(num(l.b) - (130 * smig + 6 * (smig + 5))) < 0.02, JSON.stringify({ l, smig }))
  // Un mois dont le pointage est validé ne bouge pas.
  const avantN = await q1(`select coalesce(sum(net_a_payer),0) n from public.lignes_paie where periode_id=$1`, [perN])
  await passe('un autre réglage', `select public.regler_majoration_heures_sup($1, true, 'pourcent', 25)`, [co])
  const apresN = await q1(`select coalesce(sum(net_a_payer),0) n from public.lignes_paie where periode_id=$1`, [perN])
  ok('le mois au pointage validé n’est pas recalculé', String(avantN.n) === String(apresN.n))
}

console.log('\n' + '═'.repeat(68))
if (F === 0) console.log(`  ✅  ${P} vérifications, toutes réussies`)
else {
  console.log(`  ❌  ${F} échec(s) sur ${P + F}`)
  for (const e of echecs) console.log('     - ' + e)
  process.exit(1)
}
