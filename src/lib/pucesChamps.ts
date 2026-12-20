import type { Bloc, ModeleContrat } from './contratsModeles'
import { htmlSur, sansBalises } from './htmlSur'

/**
 * LES ZONES À REMPLIR, VUES DANS L'ÉDITEUR.
 *
 * Dans le texte enregistré, une zone à remplir est un repère
 * « {{cin}} ». Celui qui modifie un document n'a pas à connaître les
 * accolades : dans l'éditeur, il voit « N° C.I.N. » dans une pastille
 * verte, qu'il pose à la place d'une sélection, déplace ou efface d'un
 * coup de touche. Les accolades reviennent à l'enregistrement.
 *
 * Les pastilles ne quittent jamais l'éditeur : elles redeviennent du
 * texte AVANT le nettoyage (« htmlSur »), qui ôterait leurs attributs.
 */

export const PUCE = 'champ-puce'

function echapper(t: string): string {
  return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** Le HTML d'une pastille. L'identifiant n'a que des lettres et chiffres. */
export function puce(id: string, label: string): string {
  const sur = /^\w+$/.test(id) ? id : ''
  return `<span data-champ="${sur}" contenteditable="false" class="${PUCE}">${echapper(label)}</span>`
}

/** Chaque « {{id}} » devient une pastille portant le nom du champ. */
export function avecPuces(html: string, labels: Record<string, string>): string {
  return html.replace(/\{\{(\w+)\}\}/g, (_, id: string) => puce(id, labels[id] ?? id))
}

/** Le corps du document, en HTML à pastilles, à partir de ses blocs. */
export function enHtml(m: ModeleContrat, labels: Record<string, string>): string {
  const garde = (m as { html?: string }).html
  if (typeof garde === 'string' && garde.trim()) return avecPuces(htmlSur(garde), labels)

  const lignes: string[] = []
  for (const b of m.blocs as Bloc[]) {
    if (b.type === 'espace') { lignes.push('<p><br></p>'); continue }
    if (b.type === 'puces') {
      lignes.push('<ul>' + b.items.map((i) => `<li>${echapper(i)}</li>`).join('') + '</ul>')
      continue
    }
    if (b.type === 'section' || b.type === 'titre') {
      lignes.push(`<p><b>${echapper(b.texte)}</b></p>`)
      continue
    }
    lignes.push(`<p>${echapper(b.texte)}</p>`)
  }
  return avecPuces(lignes.join(''), labels)
}

/** Les pastilles redeviennent des « {{id}} », avant tout nettoyage. */
export function sansPuces(zone: HTMLElement): string {
  const copie = zone.cloneNode(true) as HTMLElement
  copie.querySelectorAll('span[data-champ]').forEach((el) => {
    const id = el.getAttribute('data-champ') ?? ''
    el.replaceWith(zone.ownerDocument.createTextNode(/^\w+$/.test(id) ? `{{${id}}}` : ''))
  })
  return copie.innerHTML
}

/**
 * Pose une pastille à la place de ce que couvre « r » (une sélection,
 * ou rien si c'est un simple curseur), suivie d'une espace pour pouvoir
 * continuer à écrire. Rend la position juste après.
 */
export function poserPuce(r: Range, id: string, label: string): Range {
  const doc = r.startContainer.ownerDocument ?? document
  r.deleteContents()
  const tmp = doc.createElement('span')
  tmp.innerHTML = puce(id, label)
  const el = tmp.firstChild as HTMLElement
  r.insertNode(el)
  const espace = doc.createTextNode('\u00a0')
  el.after(espace)
  const apres = doc.createRange()
  apres.setStartAfter(espace)
  apres.collapse(true)
  return apres
}

/**
 * Le HTML redevient des blocs — pour l'impression et le PDF, qui ne
 * savent lire que cela. Le HTML est gardé À CÔTÉ : sans lui, le gras
 * et le souligné seraient perdus à la première sauvegarde.
 */
export function enBlocs(html: string): Bloc[] {
  const blocs: Bloc[] = []
  for (const ligne of sansBalises(html).split('\n')) {
    const t = ligne.trim()
    blocs.push(t ? { type: 'para', texte: t } : { type: 'espace' })
  }
  return blocs.length ? blocs : [{ type: 'para', texte: '' }]
}
