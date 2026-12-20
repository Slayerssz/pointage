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
import { netDepuisBrut, brutDepuisNet, heuresDepuisBrut } from '../../src/lib/brutNet.ts'

let P = 0, F = 0
const echecs = []
function ok(nom, condition, detail = '') {
  if (condition) { P++; console.log('    ✓ ' + nom) }
  else { F++; echecs.push(nom); console.log('    ✗ ' + nom + (detail ? '  → ' + detail : '')) }
}
const section = (t) => console.log('\n  ── ' + t + ' ' + '─'.repeat(Math.max(0, 58 - t.length)))

// Le barème marocain mensuel (exemple) et les taux de la société.
const BAREME = [
  { salaire_min: 0, salaire_max: 3333.33, taux: 0, somme_a_deduire: 0 },
  { salaire_min: 3333.34, salaire_max: 5000, taux: 10, somme_a_deduire: 333.33 },
  { salaire_min: 5000.01, salaire_max: 6666.67, taux: 20, somme_a_deduire: 833.33 },
  { salaire_min: 6666.68, salaire_max: 8333.33, taux: 30, somme_a_deduire: 1500 },
  { salaire_min: 8333.34, salaire_max: 15000, taux: 34, somme_a_deduire: 1833.33 },
  { salaire_min: 15000.01, salaire_max: null, taux: 37, somme_a_deduire: 2283.33 },
]
const SANS_IR = { taux_cnss: 4.48, taux_amo: 2.26, plafond_cnss: null, seuil_igr: 6000, bareme: [] }
const AVEC_IR = { ...SANS_IR, bareme: BAREME }
const PLAFONNE = { ...AVEC_IR, plafond_cnss: 6000 }

section('À la main')
let d = netDepuisBrut(3000, SANS_IR)
ok('3 000 brut : C.N.S.S. 134,40', d.cnss === 134.4, JSON.stringify(d))
ok('… A.M.O. 67,80', d.amo === 67.8)
ok('… net 2 797,80', d.net === 2797.8)
d = netDepuisBrut(10000, AVEC_IR)
ok('10 000 brut : I.R. 1 337,51 (34 % de 9 326 − 1 833,33)', d.ir === 1337.51, JSON.stringify(d))
ok('… net 7 988,49', d.net === 7988.49)
d = netDepuisBrut(10000, SANS_IR)
ok('barème vide : pas d’I.R., comme la base', d.ir === 0 && d.net === 9326)
d = netDepuisBrut(10000, PLAFONNE)
ok('plafond C.N.S.S. à 6 000 : 268,80', d.cnss === 268.8, JSON.stringify(d))
d = netDepuisBrut(5999.99, AVEC_IR)
ok('sous le seuil de 6 000 : pas d’I.R.', d.ir === 0)
d = netDepuisBrut(0, AVEC_IR)
ok('zéro donne zéro', d.net === 0 && d.cnss === 0)

section('Le net → le brut')
let b = brutDepuisNet(2797.8, SANS_IR)
ok('net 2 797,80 → brut 3 000', b.brut === 3000 && b.exact, JSON.stringify(b))
b = brutDepuisNet(7988.49, AVEC_IR)
ok('net 7 988,49 → brut 10 000 (le plus petit qui le donne)',
   b.exact && netDepuisBrut(b.brut, AVEC_IR).net === 7988.49 && b.brut <= 10000, JSON.stringify(b))
b = brutDepuisNet(2500, SANS_IR)
ok('net 2 500 → un brut qui redonne 2 500 exactement', b.exact && b.net === 2500, JSON.stringify(b))

section('Contre PostgreSQL, 4 000 salaires au hasard')
const db = new PGlite()
await db.exec(`
create table bareme_igr (salaire_min numeric(10,2), salaire_max numeric(10,2),
                         taux numeric(5,2), somme_a_deduire numeric(10,2));
create function calculer_igr(p_base numeric) returns numeric language sql stable as $$
  select round(greatest(0, coalesce(
    (select p_base * b.taux / 100 - b.somme_a_deduire from bareme_igr b
      where p_base >= b.salaire_min and (b.salaire_max is null or p_base <= b.salaire_max)
      order by b.salaire_min desc limit 1), 0)), 2); $$;`)
for (const t of BAREME) {
  await db.query(`insert into bareme_igr values ($1,$2,$3,$4)`,
    [t.salaire_min, t.salaire_max, t.taux, t.somme_a_deduire])
}
const sql = `
  with c as (select $1::numeric b,
               round(least($1::numeric, coalesce($2::numeric, $1::numeric)) * 4.48 / 100, 2) cnss,
               round($1::numeric * 2.26 / 100, 2) amo)
  select cnss, amo,
         case when b >= 6000 then calculer_igr(b - cnss - amo) else 0 end ir,
         b - cnss - amo - case when b >= 6000 then calculer_igr(b - cnss - amo) else 0 end net
    from c`
let ecarts = 0, premier = ''
let graine = 42
const hasard = () => { graine = (graine * 1103515245 + 12345) % 2147483648; return graine / 2147483648 }
for (let i = 0; i < 4000; i++) {
  const brut = Math.round(hasard() * 2500000) / 100   // de 0 à 25 000 DH
  const plafond = i % 4 === 0 ? 6000 : null
  const r = (await db.query(sql, [brut, plafond])).rows[0]
  const j = netDepuisBrut(brut, plafond ? PLAFONNE : AVEC_IR)
  if (Number(r.cnss) !== j.cnss || Number(r.amo) !== j.amo || Number(r.ir) !== j.ir
      || Number(r.net) !== j.net) {
    ecarts++
    if (!premier) premier = JSON.stringify({ brut, base: r, ecran: j })
  }
}
ok('aucun centime d’écart avec la base', ecarts === 0, `${ecarts} écarts, ex. ${premier}`)

section('L’aller-retour net → brut → net')
let rates = 0, inexacts = 0, exemple = ''
for (let i = 0; i < 2000; i++) {
  const net = Math.round(hasard() * 2000000) / 100
  for (const t of [SANS_IR, AVEC_IR]) {
    const r = brutDepuisNet(net, t)
    const retour = netDepuisBrut(r.brut, t).net
    if (r.exact && retour !== net) { rates++; if (!exemple) exemple = JSON.stringify({ net, r }) }
    if (!r.exact) {
      inexacts++
      // Sans brut exact, le net proposé est au plus à quelques centimes.
      if (retour < net || retour - net > 0.05) { rates++; if (!exemple) exemple = JSON.stringify({ net, r, retour }) }
    }
  }
}
ok('le brut trouvé redonne toujours le net tapé', rates === 0, exemple)
ok(`un net sans brut exact reste rare (${inexacts} sur 4 000)`, inexacts < 200)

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
