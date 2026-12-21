/**
 * LA FICHE D'UN AGENT : ville, téléphone, âge.
 *
 * Trois règles qui se jouent à l'écran et qu'aucun essai de base ne
 * verrait : un numéro mal rangé, une ville écrite de trois façons, un
 * mineur enregistré.
 */
import { VILLES_MAROC, telephoneMarocain, ageA, refusMineur }
  from '../../src/lib/maroc.ts'

let total = 0, echecs = 0
const ok = (nom, vrai, detail = '') => {
  total++
  if (vrai) console.log(`    ✓ ${nom}`)
  else { echecs++; console.log(`    ✗ ${nom}${detail ? '  → ' + detail : ''}`) }
}
const section = (t) => console.log(`\n  ── ${t} ${'─'.repeat(Math.max(0, 58 - t.length))}`)

console.log('\n' + '═'.repeat(68))
console.log('  LA FICHE D’UN AGENT')
console.log('═'.repeat(68))

section('Les villes')
ok('la liste n’est pas vide', VILLES_MAROC.length > 100, String(VILLES_MAROC.length))
ok('elle est classée par ordre alphabétique',
   VILLES_MAROC.every((v, i) => i === 0 || VILLES_MAROC[i - 1].localeCompare(v, 'fr') <= 0))
ok('… sans doublon', new Set(VILLES_MAROC).size === VILLES_MAROC.length)
for (const v of ['Tanger', 'Casablanca', 'Fès', 'Laâyoune', 'Dakhla', 'Oujda'])
  ok(`${v} y est`, VILLES_MAROC.includes(v))

section('Le téléphone marocain')
// Les quatre façons d'écrire la même ligne doivent donner le même rangement.
const attendu = '+212 6 12 34 56 78'
for (const saisi of ['0612345678', '+212612345678', '00212612345678',
                     '06 12 34 56 78', '212612345678'])
  ok(`« ${saisi} » se range en « ${attendu} »`, telephoneMarocain(saisi) === attendu,
     String(telephoneMarocain(saisi)))
ok('un fixe passe aussi', telephoneMarocain('0539123456') === '+212 5 39 12 34 56',
   String(telephoneMarocain('0539123456')))
ok('un portable en 7 passe', telephoneMarocain('0712345678') !== null)

ok('un numéro trop court est refusé', telephoneMarocain('061234') === null)
ok('… trop long aussi', telephoneMarocain('06123456789') === null)
ok('… et un indicatif étranger', telephoneMarocain('+33612345678') === null)
ok('… comme un numéro qui ne commence ni par 5, 6 ni 7',
   telephoneMarocain('0812345678') === null)
ok('vide ne casse rien', telephoneMarocain('') === null)

section('L’âge, et le refus des mineurs')
const le = new Date('2026-12-15T12:00')
ok('un anniversaire déjà passé compte une année pleine',
   ageA('2000-01-01', le) === 26, String(ageA('2000-01-01', le)))
ok('… et un anniversaire à venir une de moins',
   ageA('2000-12-31', le) === 25, String(ageA('2000-12-31', le)))
ok('le jour même de ses 18 ans, il est majeur',
   ageA('2008-12-15', le) === 18, String(ageA('2008-12-15', le)))

ok('un mineur est refusé', refusMineur('2015-06-01') !== null)
ok('… et le message dit son âge', /ans/.test(refusMineur('2015-06-01') ?? ''))
ok('un majeur passe', refusMineur('1990-06-01') === null)
ok('une date vide ne bloque pas une fiche ancienne', refusMineur('') === null)

section('Rouge dès la saisie : naissance et C.I.N. (21 déc.)')
{
  const { refusCinExpiree, isoDuJour } = await import('../../src/lib/maroc.ts')
  const jour = new Date(2026, 11, 21, 10)
  ok('la date du jour s’écrit comme en base', isoDuJour(jour) === '2026-12-21', isoDuJour(jour))
  ok('une naissance dans le futur est refusée, sans « −1 an »',
     /futur/.test(refusMineur('2027-03-01', jour) ?? ''), String(refusMineur('2027-03-01', jour)))
  ok('17 ans la veille de ses 18 ans : refusé', refusMineur('2008-12-22', jour) !== null)
  ok('18 ans le jour même : accepté', refusMineur('2008-12-21', jour) === null)
  ok('une C.I.N. expirée hier est refusée', refusCinExpiree('2026-12-20', jour) !== null)
  ok('… et le message donne la date en jj/mm/aaaa',
     /20\/12\/2026/.test(refusCinExpiree('2026-12-20', jour) ?? ''))
  ok('une C.I.N. valable jusqu’à aujourd’hui passe', refusCinExpiree('2026-12-21', jour) === null)
  ok('une C.I.N. valable plus tard passe', refusCinExpiree('2031-05-01', jour) === null)
  ok('une date vide ne bloque rien', refusCinExpiree('', jour) === null)
}

section('Les heures affichées ne dépassent jamais le plafond')
{
  const { heuresAffichees, PLAFOND_HEURES_DEFAUT } = await import('../../src/lib/heures.ts')
  ok('le plafond par défaut est 191', PLAFOND_HEURES_DEFAUT === 191)
  // Les mois clos d'avant la règle gardent 248 heures en base : on ne
  // les réécrit pas — un mois validé est signé — mais on ne les montre
  // pas davantage, car les voir c'est les croire comptées.
  ok('248 heures s’affichent 191', heuresAffichees(248) === 191, String(heuresAffichees(248)))
  ok('… 150 restent 150', heuresAffichees(150) === 150)
  ok('… 191 restent 191', heuresAffichees(191) === 191)
  ok('rien ne reste rien', heuresAffichees(null) === null)
  ok('un plafond réglé autrement est suivi', heuresAffichees(200, 180) === 180)
}

console.log('\n' + '═'.repeat(68))
console.log(echecs === 0
  ? `  ✅  ${total} vérifications, toutes réussies`
  : `  ❌  ${echecs} échec(s) sur ${total}`)
console.log('═'.repeat(68) + '\n')
process.exit(echecs === 0 ? 0 : 1)
