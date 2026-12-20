/**
 * LA FEUILLE DE PAIE QU'ON EXPORTE POUR LA BANQUE.
 *
 * Sa ligne de total était écrite à la main, cellule après cellule.
 * Quand la colonne « Heures » est arrivée, un « null » de trop s'y est
 * glissé, et TOUS les totaux suivants ont décalé d'une colonne : le
 * brut sous « Frais transport », le NET À PAYER sous « Règlement ».
 *
 * Cet essai pose chaque total sur sa colonne et vérifie qu'il y tombe.
 */
import { COLONNES_PAIE_EXCEL, ligneDeTotal } from '../../src/lib/feuillePaie.ts'

let total = 0, echecs = 0
const ok = (quoi, vrai, detail = '') => {
  total++
  if (vrai) console.log(`    ✓ ${quoi}`)
  else { echecs++; console.log(`    ✗ ${quoi}${detail ? `  → ${detail}` : ''}`) }
}
const section = (t) => console.log(`\n  ${t}`)

const lignes = [
  { salaire_base: 3000, salaire_brut: 3601.92, heures_sup: 8, montant_heures_sup: 179.2,
    frais_transport: 200, frais_panier: 100, prime: 50, retenue_dette: 30,
    autres_retenues: 20, net_a_payer: 3500 },
  { salaire_base: 2000, salaire_brut: 2000, heures_sup: 0, montant_heures_sup: 0,
    frais_transport: 0, frais_panier: 0, prime: 0, retenue_dette: 0,
    autres_retenues: 0, net_a_payer: 2000 },
]
const money = { type: Number, format: '#,##0.00' }
const ligne = ligneDeTotal(COLONNES_PAIE_EXCEL, lignes, money)
const sous = (nom) => ligne[COLONNES_PAIE_EXCEL.indexOf(nom)]?.value

section('La ligne de total a la longueur de la feuille')
{
  ok('une cellule par colonne, ni plus ni moins',
     ligne.length === COLONNES_PAIE_EXCEL.length,
     `${ligne.length} cellules pour ${COLONNES_PAIE_EXCEL.length} colonnes`)
  ok('l’intitulé TOTAL est en tête', ligne[0]?.value === 'TOTAL')
  ok('… et les six colonnes qu’il couvre restent vides',
     ligne.slice(1, 7).every((c) => c === null))
}

section('Chaque total tombe sous SA colonne')
{
  ok('le NET À PAYER sous « NET À PAYER »', sous('NET À PAYER') === 5500, String(sous('NET À PAYER')))
  ok('… et rien sous « Règlement »', sous('Règlement') === undefined, String(sous('Règlement')))
  ok('le brut sous « Salaire brut »', sous('Salaire brut') === 5601.92)
  ok('… et non sous « Frais transport »', sous('Frais transport') === 200)
  ok('le salaire de la fiche sous « Salaire (fiche) »', sous('Salaire (fiche)') === 5000)
  ok('les primes sous « Prime »', sous('Prime') === 50)
  ok('les retenues sous leurs colonnes',
     sous('Retenue dette') === 30 && sous('Autres retenues') === 20)
}

section('Les heures supplémentaires sont visibles à part')
{
  ok('une colonne « Heures sup. » existe', COLONNES_PAIE_EXCEL.includes('Heures sup.'))
  ok('… et une colonne pour leur montant', COLONNES_PAIE_EXCEL.includes('Montant h. sup.'))
  ok('… elles viennent juste après les heures normales',
     COLONNES_PAIE_EXCEL.indexOf('Heures sup.') === COLONNES_PAIE_EXCEL.indexOf('Heures') + 1)
  ok('leur total est sous leur colonne', sous('Heures sup.') === 8 && sous('Montant h. sup.') === 179.2)
}

console.log('\n' + '═'.repeat(68))
console.log(echecs === 0
  ? `  ✅  ${total} vérifications, toutes réussies`
  : `  ❌  ${echecs} échec(s) sur ${total}`)
console.log('═'.repeat(68) + '\n')
process.exit(echecs === 0 ? 0 : 1)
