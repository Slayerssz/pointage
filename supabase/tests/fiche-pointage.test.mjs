/**
 * LA FICHE DU MOIS : QUI FIGURE, ET SUR QUELS JOURS.
 *
 * Le papier ne porte aucune donnée saisie — mais il décide de ce que le
 * superviseur pourra écrire. Une case ouverte sur un jour où la
 * personne n'était pas là, et l'on se retrouve avec une présence signée
 * pour quelqu'un qui était parti.
 */
import fs from 'node:fs'
import { transformWithOxc } from 'vite'

const src = fs.readFileSync('src/lib/fichePointage.ts', 'utf8')
const { code } = await transformWithOxc(src, 'm.ts', { lang: 'ts' })
const {
  joursDeLaLigne, joursDuMois, mentionPeriode, periodePartielle, rangerLignes, lettreDuJour,
  lignesDuJour, joursDuMoisIso, jourEnToutesLettres,
} = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))

// Les intitulés, dans les deux langues.
const srcLangue = fs.readFileSync('src/lib/fichePointageLangue.ts', 'utf8')
const { code: codeLangue } = await transformWithOxc(srcLangue, 'l.ts', { lang: 'ts' })
const { intitules } = await import(
  'data:text/javascript;base64,' + Buffer.from(codeLangue).toString('base64'))

let P = 0, F = 0
const ok = (nom, condition, detail = '') => {
  if (condition) { P++; console.log('    ✓ ' + nom) }
  else { F++; console.log('    ✗ ' + nom + (detail ? '  → ' + detail : '')) }
}

console.log('\n  ── Les jours de chaque ligne ─────────────────────────────────')

ok('décembre fait 31 jours', joursDuMois(2026, 12) === 31)
ok('février 2026 en fait 28', joursDuMois(2026, 2) === 28)
ok('février 2028 en fait 29', joursDuMois(2028, 2) === 29)

const moisEntier = { debut: '2026-12-01', fin: '2026-12-31' }
ok('le mois entier ouvre les 31 cases',
   joursDeLaLigne(moisEntier, 2026, 12).filter(Boolean).length === 31)
ok('… et ne porte aucune mention', mentionPeriode(moisEntier, 2026, 12) === '')
ok('… il n’est pas partiel', periodePartielle(moisEntier, 2026, 12) === false)

const parti = { debut: '2026-12-01', fin: '2026-12-14' }
const joursParti = joursDeLaLigne(parti, 2026, 12)
ok('celui qui part le 14 a ses quatorze premiers jours',
   joursParti.filter(Boolean).length === 14 && joursParti[13] === true && joursParti[14] === false)
ok('… et la fiche le dit', mentionPeriode(parti, 2026, 12) === 'du 01 au 14',
   mentionPeriode(parti, 2026, 12))

const arrive = { debut: '2026-12-15', fin: '2026-12-31' }
const joursArrive = joursDeLaLigne(arrive, 2026, 12)
ok('celui qui arrive le 15 n’a rien avant',
   joursArrive[13] === false && joursArrive[14] === true)
ok('… et la fiche le dit', mentionPeriode(arrive, 2026, 12) === 'du 15 au 31',
   mentionPeriode(arrive, 2026, 12))

// Les deux ensemble couvrent le mois, sans trou ni recouvrement : c'est
// le poste tenu à deux, et c'est ce qu'il faut pour le payer juste.
const ensemble = joursParti.map((p, i) => (p ? 1 : 0) + (joursArrive[i] ? 1 : 0))
ok('le partant et son remplaçant couvrent le mois, sans trou ni doublon',
   ensemble.every((v) => v === 1), ensemble.join(''))

const entreDeux = { debut: '2026-12-10', fin: '2026-12-20' }
ok('un passage en plein mois se lit « du 10 au 20 »',
   mentionPeriode(entreDeux, 2026, 12) === 'du 10 au 20',
   mentionPeriode(entreDeux, 2026, 12))

// Un horodatage complet (la base rend parfois une date avec l'heure)
ok('une date horodatée se lit comme une date',
   joursDeLaLigne({ debut: '2026-12-15T00:00:00.000Z', fin: '2026-12-31T00:00:00.000Z' },
                  2026, 12).filter(Boolean).length === 17)

console.log('\n  ── L’ordre des lignes ────────────────────────────────────────')

const lignes = [
  { ligne_type: 'agent', nom_prenom: 'ZAHIR OMAR', remplace: null },
  { ligne_type: 'remplacant', nom_prenom: 'JOKER UN', remplace: 'BENALI SAID' },
  { ligne_type: 'agent', nom_prenom: 'BENALI SAID', remplace: null },
  { ligne_type: 'remplacant', nom_prenom: 'JOKER SEUL', remplace: null },
]
const range = rangerLignes(lignes).map((l) => l.nom_prenom)
ok('les agents sont dans l’ordre alphabétique',
   range.indexOf('BENALI SAID') < range.indexOf('ZAHIR OMAR'), range.join(' · '))
ok('… le remplaçant se range juste sous celui qu’il couvre',
   range[range.indexOf('BENALI SAID') + 1] === 'JOKER UN', range.join(' · '))
ok('… et celui qu’on ne sait pas rattacher ferme la marche',
   range[range.length - 1] === 'JOKER SEUL', range.join(' · '))
ok('… personne n’est perdu en route', range.length === 4, String(range.length))

console.log('\n  ── La lettre du jour ─────────────────────────────────────────')
// 1er décembre 2026 : un mardi.
ok('le 1er décembre 2026 est un mardi', lettreDuJour(2026, 12, 1) === 'M')
ok('le 6 décembre 2026 est un dimanche', lettreDuJour(2026, 12, 6) === 'D')

console.log('\n  ── La feuille d’UN jour ──────────────────────────────────────')

// Le papier est journalier : chaque feuille ne porte que les gens
// présents au tableau ce jour-là.
const equipe = [
  { personne_id: 'a', ligne_type: 'agent', nom_prenom: 'TOUJOURS LA',
    debut: '2026-12-01', fin: '2026-12-31' },
  { personne_id: 'b', ligne_type: 'agent', nom_prenom: 'PARTI LE 14',
    debut: '2026-12-01', fin: '2026-12-14' },
  { personne_id: 'c', ligne_type: 'remplacant', nom_prenom: 'LE JOKER',
    debut: '2026-12-15', fin: '2026-12-20', remplace: 'PARTI LE 14' },
  { personne_id: 'd', ligne_type: 'agent', nom_prenom: 'ARRIVE LE 18',
    debut: '2026-12-18', fin: '2026-12-31' },
]
const noms = (jour) => lignesDuJour(equipe, jour).map((l) => l.nom_prenom).sort().join(' · ')

ok('le 10 : les deux qui sont là', noms('2026-12-10') === 'PARTI LE 14 · TOUJOURS LA',
   noms('2026-12-10'))
ok('le 14 : son dernier jour, il y est encore',
   noms('2026-12-14').includes('PARTI LE 14'), noms('2026-12-14'))
ok('le 15 : il n’y est plus, le remplaçant oui',
   noms('2026-12-15') === 'LE JOKER · TOUJOURS LA', noms('2026-12-15'))
ok('le 18 : l’arrivant paraît, le remplaçant tient encore',
   noms('2026-12-18') === 'ARRIVE LE 18 · LE JOKER · TOUJOURS LA', noms('2026-12-18'))
ok('le 25 : le remplaçant a fini', noms('2026-12-25') === 'ARRIVE LE 18 · TOUJOURS LA',
   noms('2026-12-25'))
ok('une date horodatée se lit pareil',
   lignesDuJour(equipe, '2026-12-10T00:00:00.000Z').length === 2)

ok('décembre fait trente et une feuilles', joursDuMoisIso(2026, 12).length === 31)
ok('… la première est le 1er', joursDuMoisIso(2026, 12)[0] === '2026-12-01')
ok('… la dernière le 31', joursDuMoisIso(2026, 12).at(-1) === '2026-12-31')
ok('février 2026 en fait vingt-huit', joursDuMoisIso(2026, 2).length === 28)

// L'en-tête de la feuille : « Lundi 02/11/2026 », comme sur le papier.
ok('la date s’écrit en toutes lettres',
   jourEnToutesLettres('2026-11-02') === 'Lundi 02/11/2026',
   jourEnToutesLettres('2026-11-02'))
ok('… et le dimanche se dit dimanche',
   jourEnToutesLettres('2026-12-06') === 'Dimanche 06/12/2026',
   jourEnToutesLettres('2026-12-06'))

console.log('\n  ── Les intitulés, en français et en arabe ────────────────────')

const fr = intitules('fr')
const ar = intitules('ar')

ok('« Signature / État » remplace « Signature »',
   fr.colonnes.signature === 'SIGNATURE / ÉTAT')
ok('« Remplacé par » est bien là', fr.colonnes.remplace === 'REMPLACÉ PAR')
ok('… et « Période » a disparu',
   !Object.keys(fr.colonnes).includes('periode'))
ok('les six colonnes sont nommées', Object.keys(fr.colonnes).length === 6)

ok('l’arabe a exactement les mêmes colonnes',
   Object.keys(ar.colonnes).join(',') === Object.keys(fr.colonnes).join(','))
ok('… et chacune est traduite, aucune laissée en français',
   Object.keys(fr.colonnes).every((c) => ar.colonnes[c] !== fr.colonnes[c]
     && /[\u0600-\u06FF]/.test(ar.colonnes[c])))
ok('le titre aussi', /[\u0600-\u06FF]/.test(ar.titre))
ok('… et le pied de feuille',
   /[\u0600-\u06FF]/.test(ar.remarqueGenerale) && /[\u0600-\u06FF]/.test(ar.controlePar))
ok('une langue inconnue retombe sur le français',
   intitules('xx').titre === fr.titre)

// La largeur du papier : les colonnes doivent faire 190 mm, pas 191.
const srcPdf = fs.readFileSync('src/lib/fichePointagePdf.ts', 'utf8')
const largeurs = [...srcPdf.matchAll(/largeur: (\d+)/g)].map((m) => Number(m[1]))
ok('les colonnes font exactement 190 mm',
   largeurs.reduce((a, b) => a + b, 0) === 190,
   String(largeurs.reduce((a, b) => a + b, 0)))
ok('« Signature / État » fait la largeur de « Heure »',
   largeurs[3] === largeurs[4], `${largeurs[3]} / ${largeurs[4]}`)
ok('la feuille ne garde que trois lignes vierges',
   /export const VIERGES = 3/.test(srcPdf))

console.log('\n' + '═'.repeat(68))
console.log(F === 0
  ? `  ✅  ${P} vérifications, toutes réussies`
  : `  ❌  ${F} échec(s) sur ${P + F}`)
console.log('═'.repeat(68))
process.exit(F ? 1 : 0)
