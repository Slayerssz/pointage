/**
 * LE BRUT ET LE NET, DANS LES DEUX SENS — ÉPROUVÉS CONTRE LA BASE.
 *
 * Le calcul de l'écran (src/lib/brutNet.ts) doit donner, au centime,
 * ce que donne la base : les mêmes taux, le même barème, les mêmes
 * arrondis. On le vérifie à la main sur deux salaires, puis contre
 * PostgreSQL sur quatre mille salaires tirés au hasard, puis l'aller-
 * retour net → brut → net.
 *
 *   node --experimental-strip-types supabase/tests/brut-net.test.mjs
 */
import { PGlite } from '@electric-sql/pglite'
import fs from 'node:fs'
import { netDepuisBrut, brutDepuisNet, heuresDepuisBrut, baseIrMensuelle } from '../../src/lib/brutNet.ts'

let P = 0, F = 0
const echecs = []
function ok(nom, condition, detail = '') {
  if (condition) { P++; console.log('    ✓ ' + nom) }
  else { F++; echecs.push(nom); console.log('    ✗ ' + nom + (detail ? '  → ' + detail : '')) }
}
const section = (t) => console.log('\n  ── ' + t + ' ' + '─'.repeat(Math.max(0, 58 - t.length)))

// Le barème mensuel 2027 (loi de finances 2027) et les taux de la société.
const BAREME = [
  { salaire_min: 0, salaire_max: 5000, taux: 0, somme_a_deduire: 0 },
  { salaire_min: 5000.01, salaire_max: 6666.67, taux: 10, somme_a_deduire: 500 },
  { salaire_min: 6666.68, salaire_max: 8333.33, taux: 20, somme_a_deduire: 1166.67 },
  { salaire_min: 8333.34, salaire_max: 15000, taux: 34, somme_a_deduire: 2333.33 },
  { salaire_min: 15000.01, salaire_max: null, taux: 37, somme_a_deduire: 2783.33 },
]
const SANS_IR = { taux_cnss: 4.48, taux_amo: 2.26, plafond_cnss: null, bareme: [] }
const AVEC_IR = { ...SANS_IR, bareme: BAREME, frais_pro_taux: 45, frais_pro_plafond_annuel: 35000,
                  deduction_personne: 700, deduction_plafond: 4200, personnes: 0 }
const PLAFONNE = { ...AVEC_IR, plafond_cnss: 6000 }

section('À la main')
let d = netDepuisBrut(3000, SANS_IR)
ok('3 000 brut : C.N.S.S. 134,40', d.cnss === 134.4, JSON.stringify(d))
ok('… A.M.O. 67,80', d.amo === 67.8)
ok('… net 2 797,80', d.net === 2797.8)
d = netDepuisBrut(10000, PLAFONNE)
ok('10 000 brut (règles 2027) : C.N.S.S. 268,80, A.M.O. 226', d.cnss === 268.8 && d.amo === 226, JSON.stringify(d))
ok('… base 6 588,53', baseIrMensuelle(10000, PLAFONNE) === 6588.53)
ok('… I.R. 158,85', d.ir === 158.85, JSON.stringify(d))
ok('… net 9 346,35', d.net === 9346.35)
ok('une personne à charge : I.R. 100,52', netDepuisBrut(10000, { ...PLAFONNE, personnes: 1 }).ir === 100.52)
ok('trois personnes à charge : I.R. nul', netDepuisBrut(10000, { ...PLAFONNE, personnes: 3 }).ir === 0)
d = netDepuisBrut(10000, SANS_IR)
ok('I.R. éteint (barème vide) : pas d’I.R.', d.ir === 0 && d.net === 9326)
ok('8 000 brut : sous le seuil, pas d’I.R.', netDepuisBrut(8000, PLAFONNE).ir === 0)
d = netDepuisBrut(0, AVEC_IR)
ok('zéro donne zéro', d.net === 0 && d.cnss === 0)

section('Le net → le brut')
let b = brutDepuisNet(2797.8, SANS_IR)
ok('net 2 797,80 → brut 3 000', b.brut === 3000 && b.exact, JSON.stringify(b))
b = brutDepuisNet(9346.35, PLAFONNE)
ok('net 9 346,35 → brut 10 000 (le plus petit qui le donne)',
   b.exact && netDepuisBrut(b.brut, PLAFONNE).net === 9346.35 && b.brut <= 10000, JSON.stringify(b))
b = brutDepuisNet(2500, SANS_IR)
ok('net 2 500 → un brut qui redonne 2 500 exactement', b.exact && b.net === 2500, JSON.stringify(b))

section('Contre PostgreSQL (les fonctions du BLOC 106), 4 000 salaires au hasard')
const db = new PGlite()
await db.exec(`
create table bareme_igr (salaire_min numeric(10,2), salaire_max numeric(10,2),
                         taux numeric(5,2), somme_a_deduire numeric(10,2));
create table parametres_paie (company_id uuid primary key, ir_frais_pro_taux numeric(5,2),
  ir_frais_pro_plafond_annuel numeric(12,2), ir_deduction_personne numeric(10,2),
  ir_deduction_plafond numeric(10,2));
create role authenticated;
create function public.calculer_igr(p_base numeric) returns numeric language sql stable as $$
  select round(greatest(0, coalesce(
    (select p_base * b.taux / 100 - b.somme_a_deduire from bareme_igr b
      where p_base >= b.salaire_min and (b.salaire_max is null or p_base <= b.salaire_max)
      order by b.salaire_min desc limit 1), 0)), 2); $$;`)
{
  // Les deux fonctions, telles que le BLOC 106 les écrit.
  const bloc = fs.readFileSync('supabase/mise_a_jour/BLOC_106_ir_reglable.sql', 'utf8')
  const de = bloc.indexOf('create or replace function public.base_ir_mensuelle')
  const a = bloc.indexOf('revoke all on function public.base_ir_mensuelle')
  await db.exec(bloc.slice(de, a))
}
for (const t of BAREME) {
  await db.query(`insert into bareme_igr values ($1,$2,$3,$4)`,
    [t.salaire_min, t.salaire_max, t.taux, t.somme_a_deduire])
}
const CO = '00000000-0000-0000-0000-000000000001'
await db.query(`insert into parametres_paie values ($1, 45, 35000, 700, 4200)`, [CO])
const sql = `
  with c as (select $1::numeric b,
               round(least($1::numeric, coalesce($2::numeric, $1::numeric)) * 4.48 / 100, 2) cnss,
               round($1::numeric * 2.26 / 100, 2) amo)
  select cnss, amo, public.calculer_ir_mensuel($3::uuid, b, cnss, amo, $4) ir,
         b - cnss - amo - public.calculer_ir_mensuel($3::uuid, b, cnss, amo, $4) net
    from c`
let ecarts = 0, premier = ''
let graine = 42
const hasard = () => { graine = (graine * 1103515245 + 12345) % 2147483648; return graine / 2147483648 }
for (let i = 0; i < 4000; i++) {
  const brut = Math.round(hasard() * 5000000) / 100   // de 0 à 50 000 DH
  const plafond = i % 4 === 0 ? null : 6000
  const personnes = i % 8
  const r = (await db.query(sql, [brut, plafond, CO, personnes])).rows[0]
  const j = netDepuisBrut(brut, { ...(plafond ? PLAFONNE : AVEC_IR), personnes })
  if (Number(r.cnss) !== j.cnss || Number(r.amo) !== j.amo || Number(r.ir) !== j.ir
      || Number(r.net) !== j.net) {
    ecarts++
    if (!premier) premier = JSON.stringify({ brut, personnes, base: r, ecran: j })
  }
}
ok('aucun centime d’écart avec la base', ecarts === 0, `${ecarts} écarts, ex. ${premier}`)

section('L’aller-retour net → brut → net')
let rates = 0, inexacts = 0, exemple = ''
for (let i = 0; i < 2000; i++) {
  const net = Math.round(hasard() * 2000000) / 100
  for (const t of [SANS_IR, PLAFONNE]) {
    const r = brutDepuisNet(net, t)
    const retour = netDepuisBrut(r.brut, t).net
    if (r.exact && retour !== net) { rates++; if (!exemple) exemple = JSON.stringify({ net, r }) }
    if (!r.exact) {
      inexacts++
      if (retour < net || retour - net > 0.05) { rates++; if (!exemple) exemple = JSON.stringify({ net, r, retour }) }
    }
  }
}
ok('le brut trouvé redonne toujours le net tapé', rates === 0, exemple)
ok(`un net sans brut exact reste rare (${inexacts} sur 4 000)`, inexacts < 400)

section('Les heures d’un agent à l’heure')
ok('191 h × 17,92 = 3 422,72 → 191 h',
   heuresDepuisBrut(3422.72, { tauxHoraire: 17.92, plafond: 191, prixSup: 22.4 }) === 191)
ok('au-delà du plafond : 3 422,72 + 2 × 22,40 → 193 h',
   heuresDepuisBrut(3422.72 + 44.8, { tauxHoraire: 17.92, plafond: 191, prixSup: 22.4 }) === 193)
ok('sans taux horaire : zéro', heuresDepuisBrut(1000, { tauxHoraire: 0, plafond: 191, prixSup: 0 }) === 0)

console.log('\n' + '═'.repeat(68))
if (F === 0) console.log(`  ✅  ${P} vérifications, toutes réussies`)
else {
  console.log(`  ❌  ${F} échec(s) sur ${P + F}`)
  for (const e of echecs) console.log('     - ' + e)
  process.exit(1)
}
