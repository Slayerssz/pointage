/**
 * DEUX RÉGLAGES POSÉS ENSEMBLE NE S'EFFACENT PAS L'UN L'AUTRE.
 *
 * Choisir un site principal fait deux choses : poser le site, et
 * remettre l'annexe à zéro. Écrites l'une après l'autre, chacune part
 * de l'adresse telle qu'elle était AVANT le clic : la seconde ne voit
 * pas ce que la première vient de poser et l'écrase. C'est ce qui
 * faisait que « le filtre des sites principaux ne marche pas ».
 *
 * Ces vérifications reproduisent le piège sans navigateur : on imite
 * « setSearchParams », qui lit l'adresse courante à chaque appel.
 */
let P = 0, F = 0
const ok = (nom, condition, detail = '') => {
  if (condition) { P++; console.log('    ✓ ' + nom) }
  else { F++; console.log('    ✗ ' + nom + (detail ? '  → ' + detail : '')) }
}

/**
 * Le routeur, tel qu'il se comporte vraiment.
 *
 * « setSearchParams(fn) » passe à « fn » les paramètres DU RENDU EN
 * COURS, et non le résultat de l'appel précédent : tant que React n'a
 * pas refait le rendu, deux appels partent du même point de départ, et
 * le dernier écrit gagne. C'est tout le piège, et c'est pour cela que
 * ce faux routeur garde « rendu » figé jusqu'à « repeindre() ».
 */
function routeur(depart = '') {
  let rendu = new URLSearchParams(depart)
  let ecrit = new URLSearchParams(depart)
  return {
    lire: () => Object.fromEntries(ecrit),
    repeindre() { rendu = new URLSearchParams(ecrit) },
    setParams(maj) {
      ecrit = typeof maj === 'function' ? maj(new URLSearchParams(rendu)) : maj
    },
  }
}

/** Un poseur par réglage — l'ancienne façon de faire. */
const poseurSimple = (r, cle) => (v) => r.setParams((p) => {
  const s = new URLSearchParams(p)
  if (!v) s.delete(cle); else s.set(cle, v)
  return s
})

/** Le poseur commun : tout sur la même copie, une seule écriture. */
const poseurGroupe = (r) => (suite) => r.setParams((p) => {
  const s = new URLSearchParams(p)
  for (const [cle, v] of Object.entries(suite)) {
    if (!v) s.delete(cle); else s.set(cle, v)
  }
  return s
})

console.log('\n  ── Le piège, reproduit ───────────────────────────────────────')

const r1 = routeur('annexe=PORTE%201')
poseurSimple(r1, 'site')('ANP')      // on choisit le site principal
poseurSimple(r1, 'annexe')('')       // … et l'on remet l'annexe à zéro
// Les deux appels ont lieu dans le même clic : aucun rendu entre eux.
ok('deux poseurs séparés perdent le site qu’on vient de choisir',
   r1.lire().site === undefined,
   JSON.stringify(r1.lire()))

console.log('\n  ── Et la correction ──────────────────────────────────────────')

const r2 = routeur('annexe=PORTE%201')
poseurGroupe(r2)({ site: 'ANP', annexe: '' })
ok('posés ensemble, le site tient', r2.lire().site === 'ANP', JSON.stringify(r2.lire()))
ok('… et l’annexe est bien effacée', r2.lire().annexe === undefined)

const r3 = routeur('reg=Virement&banque=BP&site=ANP&q=has')
poseurGroupe(r3)({ q: '', reg: '', annexe: '', banque: '', site: '', srib: '', sortis: '' })
ok('« tout effacer » efface vraiment tout',
   Object.keys(r3.lire()).length === 0, JSON.stringify(r3.lire()))

const r4 = routeur('site=ANP&m=2026-11')
poseurGroupe(r4)({ reg: 'Espèces', banque: '' })
ok('changer de mode garde le lieu et le mois',
   r4.lire().site === 'ANP' && r4.lire().m === '2026-11' && r4.lire().reg === 'Espèces',
   JSON.stringify(r4.lire()))

console.log('\n  ── La clé des sites principaux ──────────────────────────────')

// « rattachementDe » : le site principal, sinon l'annexe, sans espaces
// de bord. Le menu doit proposer EXACTEMENT ces valeurs-là.
const rattachementDe = (l) =>
  l.site_principal_nom?.trim() || l.site_nom?.trim() || '(sans site)'

const lignes = [
  { site_principal_nom: 'ANP ', site_nom: 'PORTE 1' },   // espace de bord
  { site_principal_nom: 'ANP', site_nom: 'PORTE 2' },
  { site_principal_nom: null, site_nom: 'EXTRA' },       // annexe sans principal
  { site_principal_nom: null, site_nom: null },          // ni l'un ni l'autre
]
const menu = [...new Set(lignes.map(rattachementDe))]
  .filter((v) => v && v !== '(sans site)').sort()

ok('l’espace de bord ne crée pas un second « ANP »',
   menu.filter((x) => x === 'ANP').length === 1, JSON.stringify(menu))
ok('une annexe sans site principal est proposée sous son nom',
   menu.includes('EXTRA'))
ok('« (sans site) » n’encombre pas le menu', !menu.includes('(sans site)'))
ok('chaque entrée du menu retrouve au moins une ligne',
   menu.every((v) => lignes.some((l) => rattachementDe(l) === v)))
ok('et le menu ne manque personne de nommable',
   lignes.filter((l) => l.site_principal_nom || l.site_nom)
     .every((l) => menu.includes(rattachementDe(l))))

console.log('\n' + '═'.repeat(68))
console.log(F === 0
  ? `  ✅  ${P} vérifications, toutes réussies`
  : `  ❌  ${F} échec(s) sur ${P + F}`)
console.log('═'.repeat(68))
process.exit(F ? 1 : 0)
