/**
 * NETTOYER LE TEXTE MIS EN FORME AVANT DE LE GARDER.
 *
 * L'éditeur rend du HTML, ce HTML part en base, et il revient ensuite
 * à l'écran et sur le papier. C'est exactement le chemin par lequel
 * on fait exécuter n'importe quoi à un navigateur : il suffit qu'un
 * jour quelqu'un colle, depuis une page web, un morceau qui porte un
 * « onclick » ou une image qui va chercher une adresse au-dehors.
 *
 * On ne se fie donc pas à ce qui arrive. On REFAIT le document à
 * partir de rien, en ne gardant que ce qu'on a décidé d'accepter :
 * une poignée de balises, et AUCUN attribut. Tout le reste tombe,
 * texte compris s'il le faut.
 *
 * C'est volontairement sévère. Un éditeur de documents RH n'a pas
 * besoin de tableaux ni de liens : il a besoin de gras, de souligné,
 * et de retours à la ligne.
 */

/** Les seules balises qui survivent. */
const PERMISES = new Set([
  'B', 'STRONG', 'I', 'EM', 'U', 'BR', 'P', 'DIV', 'SPAN', 'UL', 'OL', 'LI',
])

/** Celles dont le CONTENU doit disparaître avec elles. */
const A_JETER = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH'])

/**
 * Rend un HTML sûr, construit de zéro à partir du texte reçu.
 * Hors navigateur (essais, rendu serveur), rend le texte sans balises.
 */
export function htmlSur(brut: string): string {
  if (!brut) return ''
  if (typeof DOMParser === 'undefined') return sansBalises(brut)

  const doc = new DOMParser().parseFromString(`<div>${brut}</div>`, 'text/html')
  const racine = doc.body.firstElementChild
  if (!racine) return ''

  const recopier = (source: Element, cible: Element, doc: Document) => {
    for (const n of Array.from(source.childNodes)) {
      if (n.nodeType === 3) {
        cible.appendChild(doc.createTextNode(n.nodeValue ?? ''))
        continue
      }
      if (n.nodeType !== 1) continue       // commentaires et le reste : dehors
      const el = n as Element
      if (A_JETER.has(el.nodeName)) continue   // avec leur contenu
      if (!PERMISES.has(el.nodeName)) {
        // Balise inconnue : on garde ce qu'il y a dedans, pas elle.
        recopier(el, cible, doc)
        continue
      }
      // AUCUN ATTRIBUT N'EST RECOPIÉ : ni « onclick », ni « style »,
      // ni « href ». On crée une balise nue et l'on y remet le texte.
      const neuve = doc.createElement(el.nodeName.toLowerCase())
      recopier(el, neuve, doc)
      cible.appendChild(neuve)
    }
  }

  const propre = doc.createElement('div')
  recopier(racine, propre, doc)
  return propre.innerHTML
}

/** Le texte seul, sans la moindre balise. Pour le PDF et les essais. */
export function sansBalises(brut: string): string {
  return String(brut)
    .replace(/<\s*(script|style)[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\s*br\s*\/?\s*>/gi, '\n')
    .replace(/<\s*\/\s*(p|div|li)\s*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
