/**
 * LES RÉGLAGES DU POSTE, ET L'ORDRE DU MENU.
 *
 * Un réglage mal relu éteint l'écran de quelqu'un au démarrage : la
 * lecture doit survivre à une valeur inconnue, à un fichier abîmé, à un
 * réglage d'une version d'avant. Et l'ordre du menu ne doit jamais
 * perdre une entrée en route — une section qui disparaît du menu est
 * une section à laquelle on n'a plus accès.
 */
import fs from 'node:fs'
import { transformWithOxc } from 'vite'

const src = fs.readFileSync('src/lib/reglagesPoste.ts', 'utf8')
// Le module lit « localStorage » et « document » : on les feint.
const magasin = new Map()
globalThis.localStorage = {
  getItem: (k) => (magasin.has(k) ? magasin.get(k) : null),
  setItem: (k, v) => magasin.set(k, String(v)),
  removeItem: (k) => magasin.delete(k),
}
globalThis.document = { documentElement: { dataset: {}, style: {} } }
globalThis.window = { dispatchEvent: () => {}, addEventListener: () => {}, removeEventListener: () => {} }
globalThis.Event = class { constructor(t) { this.type = t } }

const { code } = await transformWithOxc(src, 'r.ts', { lang: 'ts' })
const { lireReglages, appliquerReglages, rangerSelonOrdre, DEFAUTS } = await import(
  'data:text/javascript;base64,' + Buffer.from(code).toString('base64'))

let P = 0, F = 0
const ok = (nom, condition, detail = '') => {
  if (condition) { P++; console.log('    ✓ ' + nom) }
  else { F++; console.log('    ✗ ' + nom + (detail ? '  → ' + detail : '')) }
}

console.log('\n  ── Relire les réglages sans se casser ────────────────────────')

magasin.clear()
ok('rien d’enregistré : les défauts', lireReglages().theme === 'clair')
ok('… texte moyen', lireReglages().taille === 'moyen')
ok('… et aucun ordre imposé', lireReglages().ordreMenu.length === 0)

magasin.set('reglages-poste', 'ceci n’est pas du JSON')
ok('un fichier abîmé ne casse rien', lireReglages().theme === 'clair')

magasin.set('reglages-poste', JSON.stringify({ theme: 'fluo', taille: 'énorme',
  densite: 'x', langue: 'zz', ordreMenu: 'pas un tableau' }))
const abime = lireReglages()
ok('une valeur inconnue retombe sur le défaut',
   abime.theme === 'clair' && abime.taille === 'moyen'
   && abime.densite === 'confortable' && abime.langue === 'fr')
ok('… et un ordre qui n’est pas une liste devient une liste vide',
   Array.isArray(abime.ordreMenu) && abime.ordreMenu.length === 0)

magasin.set('reglages-poste', JSON.stringify({ theme: 'sombre', taille: 'grand',
  densite: 'compact', langue: 'ar' }))
const lu = lireReglages()
ok('ce qu’on a choisi est relu tel quel',
   lu.theme === 'sombre' && lu.taille === 'grand'
   && lu.densite === 'compact' && lu.langue === 'ar')

console.log('\n  ── Ce qui se pose sur le document ───────────────────────────')

const html = globalThis.document.documentElement
appliquerReglages(lu)
ok('le thème sombre se pose en attribut', html.dataset.theme === 'sombre')
ok('la densité aussi', html.dataset.densite === 'compact')
ok('le grand texte agrandit la racine', html.style.fontSize === '18px')
ok('l’arabe retourne la page', html.dir === 'rtl')
appliquerReglages({ ...DEFAUTS })
ok('le français la remet dans le sens', html.dir === 'ltr')
ok('… et le texte moyen à seize pixels', html.style.fontSize === '16px')

console.log('\n  ── L’ordre du menu ne perd personne ─────────────────────────')

const menu = ['employes', 'sorties', 'validation', 'paie', 'notes'].map((c) => ({ c }))
const cle = (e) => e.c

const sansOrdre = rangerSelonOrdre(menu, cle, [])
ok('sans ordre choisi, rien ne bouge',
   sansOrdre.map(cle).join(',') === 'employes,sorties,validation,paie,notes')

const range = rangerSelonOrdre(menu, cle, ['paie', 'validation'])
ok('ce qui est rangé passe devant, dans l’ordre voulu',
   range.map(cle).slice(0, 2).join(',') === 'paie,validation')
ok('… et le reste garde sa place derrière',
   range.map(cle).slice(2).join(',') === 'employes,sorties,notes')
ok('… personne n’est perdu', range.length === menu.length)
ok('… et personne n’est dupliqué',
   new Set(range.map(cle)).size === menu.length)

// Une entrée du réglage qui n'existe plus (une section retirée) ne doit
// pas faire disparaître les autres.
const avecFantome = rangerSelonOrdre(menu, cle, ['disparue', 'paie'])
ok('une entrée disparue du logiciel est simplement ignorée',
   avecFantome.length === menu.length && avecFantome.map(cle)[0] === 'paie')

// Et une entrée NOUVELLE, absente du réglage, reste visible.
const avecNouvelle = rangerSelonOrdre(
  [...menu, { c: 'reglages' }], cle, ['paie'])
ok('une entrée nouvelle reste visible, à la fin',
   avecNouvelle.map(cle).includes('reglages'))

console.log('\n' + '═'.repeat(68))
console.log(F === 0
  ? `  ✅  ${P} vérifications, toutes réussies`
  : `  ❌  ${F} échec(s) sur ${P + F}`)
console.log('═'.repeat(68))
process.exit(F ? 1 : 0)
