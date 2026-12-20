/**
 * DÉSIGNER UNE ZONE DANS L'ÉDITEUR, PUIS L'ENREGISTRER.
 *
 * On sélectionne des pointillés, on choisit « N° C.I.N. » : une
 * pastille prend leur place. À l'enregistrement, elle doit redevenir
 * « {{cin}} » dans le texte gardé — sinon le champ ne remplirait rien
 * à l'impression, ce qui est exactement le défaut qu'on corrige.
 *
 *   node --experimental-strip-types supabase/tests/puces-champs.test.mjs
 */
import { register } from 'node:module'
import { JSDOM } from 'jsdom'

register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(spec, ctx, next) {
    try { return await next(spec, ctx) }
    catch (e) {
      if (spec.startsWith('.') && !/\\.[a-z]+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }`))

const dom = new JSDOM('<!doctype html><body></body>')
globalThis.DOMParser = dom.window.DOMParser
const document = dom.window.document

const { enHtml, sansPuces, poserPuce, enBlocs, puce } = await import('../../src/lib/pucesChamps.ts')
const { htmlSur } = await import('../../src/lib/htmlSur.ts')

let P = 0, F = 0
const ok = (nom, vrai, detail = '') => {
  if (vrai) { P++; console.log('    ✓ ' + nom) }
  else { F++; console.log('    ✗ ' + nom + (detail ? '  → ' + detail : '')) }
}

const modele = {
  titre: 'التزام', langue: 'ar', gauche: '', droite: 'التوقيع',
  champs: [{ id: 'nom', label: 'Nom et prénom', type: 'texte' }],
  blocs: [
    { type: 'para', texte: 'السيد : {{nom}}' },
    { type: 'para', texte: 'رقم البطاقة الوطنية : …………' },
    { type: 'espace' },
    { type: 'para', texte: 'التوقيع' },
  ],
}
const labels = { nom: 'Nom et prénom', cin: 'N° C.I.N.' }

console.log('\n  Les repères deviennent des pastilles')
const zone = document.createElement('div')
document.body.appendChild(zone)
zone.innerHTML = enHtml(modele, labels)
const p0 = zone.querySelectorAll('span[data-champ]')
ok('« {{nom}} » s’affiche comme une pastille « Nom et prénom »',
  p0.length === 1 && p0[0].getAttribute('data-champ') === 'nom' && p0[0].textContent === 'Nom et prénom')
ok('aucune accolade visible dans l’éditeur', !zone.textContent.includes('{{'))

console.log('\n  Sélectionner les pointillés et choisir le champ')
const ligne = [...zone.querySelectorAll('p')].find((p) => p.textContent.includes('…'))
const texte = ligne.firstChild
const debut = texte.nodeValue.indexOf('…')
const r = document.createRange()
r.setStart(texte, debut)
r.setEnd(texte, texte.nodeValue.length)
const apres = poserPuce(r, 'cin', 'N° C.I.N.')
ok('la pastille remplace les pointillés', !ligne.textContent.includes('…')
  && ligne.querySelector('span[data-champ="cin"]') !== null)
ok('le curseur se place juste après', apres.collapsed && ligne.contains(apres.startContainer))

console.log('\n  Enregistrer')
const html = htmlSur(sansPuces(zone))
ok('le texte gardé porte « {{cin}} » et « {{nom}} »', html.includes('{{cin}}') && html.includes('{{nom}}'))
ok('aucun attribut ne passe (data-champ, contenteditable, class)', !/data-champ|contenteditable|class=/.test(html))
ok('l’éditeur n’est pas modifié par l’enregistrement', zone.querySelectorAll('span[data-champ]').length === 2)
const blocs = enBlocs(html)
const textes = blocs.filter((b) => b.type === 'para').map((b) => b.texte)
ok('les blocs d’impression portent les repères',
  textes.includes('السيد : {{nom}}') && textes.some((t) => t.startsWith('رقم البطاقة الوطنية : {{cin}}')),
  JSON.stringify(textes))

console.log('\n  Sûreté')
ok('un nom de champ avec < > " ne casse pas le HTML',
  !puce('x', '<img src=x onerror=1>"').includes('<img'))
ok('un identifiant douteux est vidé', puce('a" onclick="x', 'A').includes('data-champ=""'))
const z2 = document.createElement('div')
z2.innerHTML = puce('a" onclick="x', 'A')
ok('…et ne devient pas un repère à l’enregistrement', !sansPuces(z2).includes('{{'))

console.log('\n  Un document gardé en HTML (déjà modifié une fois)')
const z3 = document.createElement('div')
z3.innerHTML = enHtml({ ...modele, html: '<p><b>السيد</b> : {{nom}}</p><p>{{cin}}</p>' }, labels)
ok('ses repères deviennent aussi des pastilles', z3.querySelectorAll('span[data-champ]').length === 2)
ok('le gras est gardé', z3.querySelector('b') !== null)

console.log(`\n  ${P} réussi(s), ${F} échec(s)\n`)
if (F) process.exit(1)
