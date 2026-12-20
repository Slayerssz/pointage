/**
 * CRÉER UNE ZONE JAUNE EN SÉLECTIONNANT LA PAGE.
 *
 * On sélectionne « ………… » ou un nom écrit d'avance sur la page, on
 * le nomme : le texte du modèle doit recevoir « {{champ_1}} » à cet
 * endroit précis, et le champ doit entrer dans le panneau. La page est
 * reproduite ici telle que ContratDocument la dessine (data-bloc,
 * data-item, data-debut, data-fin, data-zone).
 *
 *   node --experimental-strip-types supabase/tests/zones-document.test.mjs
 */
import { JSDOM } from 'jsdom'
import {
  creerZone, lirePoint, lireSelection, nouvelId, renommerZone, retirerZone,
} from '../../src/lib/zonesDocument.ts'

const document = new JSDOM('<!doctype html><body></body>').window.document

let P = 0, F = 0
const ok = (nom, vrai, detail = '') => {
  if (vrai) { P++; console.log('    ✓ ' + nom) }
  else { F++; console.log('    ✗ ' + nom + (detail ? '  → ' + detail : '')) }
}

/** Ce que ContratDocument dessine : un morceau par texte ou par zone. */
function dessiner(m, valeurs = {}) {
  const ligne = (texte) => {
    let pos = 0
    return texte.split(/(\{\{\w+\}\})/g).map((morceau) => {
      const debut = pos; pos += morceau.length
      const j = /^\{\{(\w+)\}\}$/.exec(morceau)
      if (!j) return `<span data-debut="${debut}" data-fin="${pos}">${morceau}</span>`
      return `<span data-debut="${debut}" data-fin="${pos}" data-zone="${j[1]}">${valeurs[j[1]] || '……………………'}</span>`
    }).join('')
  }
  return `<article><h1 data-bloc="t">${ligne(m.titre)}</h1>` + m.blocs.map((b, i) =>
    b.type === 'espace' ? '<div></div>'
      : b.type === 'puces' ? `<ul data-bloc="${i}">${b.items.map((x, j) => `<li data-item="${j}">${ligne(x)}</li>`).join('')}</ul>`
      : `<p data-bloc="${i}">${ligne(b.texte)}</p>`).join('') + '</article>'
}

const modele = {
  titre: 'التزام', langue: 'ar', gauche: '', droite: 'التوقيع',
  champs: [{ id: 'nom', label: 'Nom et prénom', type: 'texte' }],
  blocs: [
    { type: 'para', texte: 'السيد : {{nom}} المغربي' },
    { type: 'para', texte: 'اشتغل في شركة X الكائن مقرها ………… طنجة' },
    { type: 'espace' },
    { type: 'puces', items: ['أولا', 'ممثل الأجراء : وفي عماد'] },
  ],
}

const page = document.createElement('div')
document.body.appendChild(page)
page.innerHTML = dessiner(modele, { nom: 'AYOUB TEST' })

const texteDans = (bloc, contient) => {
  const el = [...page.querySelectorAll(`[data-bloc="${bloc}"] span[data-debut]`)]
    .find((s) => !s.hasAttribute('data-zone') && s.textContent.includes(contient))
  return el.firstChild
}

console.log('\n  Sélectionner des pointillés et les nommer')
{
  const t = texteDans(1, '…')
  const i = t.nodeValue.indexOf('…')
  const j = t.nodeValue.lastIndexOf('…') + 1
  const s = lireSelection(modele, lirePoint(t, i), lirePoint(t, j))
  ok('la sélection retrouve sa place dans le texte du modèle',
    typeof s === 'object' && s.bloc === '1' && s.texte === '…………', JSON.stringify(s))
  const champ = { id: nouvelId(modele), label: 'Siège de la société', type: 'texte' }
  const m2 = creerZone(modele, s, champ)
  ok('le texte reçoit la zone à la place des pointillés',
    m2.blocs[1].texte === 'اشتغل في شركة X الكائن مقرها {{champ_1}} طنجة', m2.blocs[1].texte)
  ok('le champ entre dans le panneau, avec son nom',
    m2.champs.some((c) => c.id === 'champ_1' && c.label === 'Siège de la société'))
  ok('le reste du document ne bouge pas',
    m2.blocs[0].texte === modele.blocs[0].texte && m2.titre === modele.titre)
  ok('le modèle d’origine n’est pas modifié', modele.blocs[1].texte.includes('…………'))
}

console.log('\n  Sélectionner un nom écrit d’avance, dans une liste')
{
  const t = texteDans(3, 'وفي')
  const i = t.nodeValue.indexOf('وفي')
  const s = lireSelection(modele, lirePoint(t, i), lirePoint(t, t.nodeValue.length))
  const m2 = creerZone(modele, s, { id: 'champ_1', label: 'Représentant', type: 'texte' })
  ok('la ligne de la liste est bien celle-là',
    m2.blocs[3].items[1] === 'ممثل الأجراء : {{champ_1}}' && m2.blocs[3].items[0] === 'أولا',
    JSON.stringify(m2.blocs[3]))
}

console.log('\n  Un simple clic, sans rien sélectionner')
{
  const t = texteDans(0, 'المغربي')
  const p = lirePoint(t, t.nodeValue.length)
  const s = lireSelection(modele, p, p)
  const m2 = creerZone(modele, s, { id: 'champ_1', label: 'Profession', type: 'texte' })
  ok('la zone s’insère à l’endroit cliqué, séparée des mots',
    m2.blocs[0].texte === 'السيد : {{nom}} المغربي {{champ_1}}', m2.blocs[0].texte)
}

console.log('\n  Ce qui ne peut pas devenir une zone')
{
  const zone = page.querySelector('[data-zone="nom"]').firstChild
  const s = lireSelection(modele, lirePoint(zone, 1), lirePoint(zone, 4))
  ok('une zone déjà posée ne se recoupe pas', typeof s === 'string' && /déjà une zone/.test(s))
  const a = texteDans(0, 'السيد')
  const b = texteDans(1, 'اشتغل')
  const s2 = lireSelection(modele, lirePoint(a, 0), lirePoint(b, 3))
  ok('une sélection sur deux lignes est refusée', typeof s2 === 'string' && /une seule ligne/.test(s2))
  const hors = document.createElement('p')
  hors.textContent = 'ailleurs'
  ok('hors de la page, rien', lirePoint(hors.firstChild, 2) === null)
}

console.log('\n  Renommer, retirer')
{
  const r = renommerZone(modele, 'nom', 'Nom complet')
  ok('renommer change le nom, pas la place',
    r.champs[0].label === 'Nom complet' && r.blocs[0].texte === modele.blocs[0].texte)
  const x = retirerZone(modele, 'nom')
  ok('retirer remet des pointillés et sort le champ du panneau',
    x.blocs[0].texte === 'السيد : ………… المغربي' && x.champs.length === 0)
}

console.log('\n  Un modèle déjà modifié dans l’éditeur (HTML gardé)')
{
  const m = { ...modele, html: '<p>اشتغل في شركة X الكائن مقرها <b>…………</b> طنجة</p>' }
  const t = texteDans(1, '…')
  const i = t.nodeValue.indexOf('…')
  const s = lireSelection(m, lirePoint(t, i), lirePoint(t, i + 4))
  const m2 = creerZone(m, s, { id: 'champ_1', label: 'Siège', type: 'texte' })
  ok('le HTML reçoit aussi la zone quand le passage y est unique',
    m2.html === '<p>اشتغل في شركة X الكائن مقرها <b>{{champ_1}}</b> طنجة</p>', m2.html)
  const m3 = { ...modele, html: '<p>………… et …………</p>' }
  const m4 = creerZone(m3, s, { id: 'champ_1', label: 'Siège', type: 'texte' })
  ok('sinon le HTML est abandonné, pour être refait depuis le texte', !('html' in m4))
}

console.log('\n  Identifiants')
{
  const m = { ...modele, champs: [...modele.champs, { id: 'champ_1', label: 'A', type: 'texte' }] }
  ok('un nouvel identifiant ne reprend pas un existant', nouvelId(m) === 'champ_2')
}

console.log(`\n  ${P} réussi(s), ${F} échec(s)\n`)
if (F) process.exit(1)
