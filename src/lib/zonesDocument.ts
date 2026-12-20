import type { Bloc, ChampContrat, ModeleContrat } from './contratsModeles'

/**
 * CRÉER SES PROPRES ZONES À REMPLIR, LA PAGE SOUS LES YEUX.
 *
 * Sur l'écran de remplissage, on sélectionne un passage de la page (ou
 * l'on clique à un endroit), on lui donne un nom, et une zone jaune
 * prend sa place : un champ du même nom apparaît dans le panneau de
 * gauche, et ce qu'on y tape s'écrit dans la zone.
 *
 * Pour savoir OÙ, dans le texte du modèle, tombe ce qu'on a sélectionné
 * à l'écran, chaque morceau de texte affiché porte sa position dans le
 * texte d'origine (« data-bloc », « data-item », « data-debut »). Une
 * valeur tapée n'a pas de position à elle : c'est une zone déjà posée,
 * on ne la découpe pas.
 */

/** Où se trouve un point de la page dans le texte du modèle. */
export interface Point {
  /** « t » pour le titre, sinon l'index du bloc. */
  bloc: string
  /** L'index de la ligne, dans une liste à puces. */
  item: number | null
  pos: number
  /** Vrai si le point tombe dans une zone déjà posée. */
  dansZone: boolean
}

export interface Selection {
  bloc: string
  item: number | null
  debut: number
  fin: number
  /** Le texte d'origine couvert, pour le montrer avant de créer. */
  texte: string
}

/** Le texte source d'un emplacement du modèle. */
export function texteDe(m: ModeleContrat, bloc: string, item: number | null): string | null {
  if (bloc === 't') return m.titre
  const b = m.blocs[Number(bloc)]
  if (!b || b.type === 'espace') return null
  if (b.type === 'puces') return item === null ? null : (b.items[item] ?? null)
  return b.texte
}

function avecTexte(m: ModeleContrat, bloc: string, item: number | null, texte: string): ModeleContrat {
  if (bloc === 't') return { ...m, titre: texte }
  const i = Number(bloc)
  const blocs = m.blocs.map((b, k): Bloc => {
    if (k !== i || b.type === 'espace') return b
    if (b.type === 'puces') {
      return { ...b, items: b.items.map((x, j) => (j === item ? texte : x)) }
    }
    return { ...b, texte }
  })
  return { ...m, blocs }
}

/**
 * Lit la position d'un point de sélection du navigateur (nœud + décalage)
 * dans le texte du modèle. Rend null hors de la page.
 */
export function lirePoint(noeud: Node, decalage: number): Point | null {
  let cible: Element | null
  let pos: number | null = null
  let dansZone = false

  const debutDe = (el: Element | null): Element | null => el?.closest('[data-debut]') ?? null

  if (noeud.nodeType === 3) {
    const span = debutDe(noeud.parentElement)
    if (!span) return null
    cible = span
    const debut = Number(span.getAttribute('data-debut'))
    if (span.hasAttribute('data-zone')) {
      dansZone = true
      pos = debut
    } else {
      pos = debut + decalage
    }
  } else {
    const el = noeud as Element
    // Un point posé ENTRE deux morceaux : on prend le morceau qui suit,
    // ou la fin du précédent.
    const enfants = Array.from(el.childNodes)
    const suivant = enfants[decalage] as Element | undefined
    const precedent = enfants[decalage - 1] as Element | undefined
    const morceau = (n: Node | undefined): Element | null => {
      if (!n || n.nodeType !== 1) return null
      const e = n as Element
      return e.hasAttribute('data-debut') ? e : e.querySelector('[data-debut]')
    }
    const apres = morceau(suivant)
    const avant = morceau(precedent)
    if (apres) {
      cible = apres
      pos = Number(apres.getAttribute('data-debut'))
    } else if (avant) {
      cible = avant
      pos = Number(avant.getAttribute('data-fin'))
    } else {
      const dedans = debutDe(el)
      if (!dedans) return null
      cible = dedans
      pos = Number(dedans.getAttribute('data-debut'))
      dansZone = dedans.hasAttribute('data-zone')
    }
  }

  const ligne = cible.closest('[data-bloc]')
  if (!ligne) return null
  const li = cible.closest('[data-item]')
  return {
    bloc: ligne.getAttribute('data-bloc') ?? '',
    item: li ? Number(li.getAttribute('data-item')) : null,
    pos: pos ?? 0,
    dansZone,
  }
}

/**
 * Une sélection de la page, ramenée au texte du modèle. Rend un message
 * (chaîne) quand elle ne peut pas devenir une zone.
 */
export function lireSelection(
  m: ModeleContrat, a: Point | null, b: Point | null,
): Selection | string | null {
  if (!a || !b) return null
  if (a.bloc !== b.bloc || a.item !== b.item) {
    return 'Sélectionnez un passage sur une seule ligne.'
  }
  if (a.dansZone || b.dansZone) {
    return 'Cette partie est déjà une zone : retrouvez-la dans le panneau de gauche.'
  }
  const source = texteDe(m, a.bloc, a.item)
  if (source === null) return null
  const debut = Math.max(0, Math.min(a.pos, b.pos))
  const fin = Math.min(source.length, Math.max(a.pos, b.pos))
  const texte = source.slice(debut, fin)
  if (/\{\{|\}\}/.test(texte)) {
    return 'La sélection couvre une zone déjà posée. Sélectionnez à côté.'
  }
  return { bloc: a.bloc, item: a.item, debut, fin, texte }
}

/** Un identifiant libre : champ_1, champ_2… */
export function nouvelId(m: ModeleContrat): string {
  let n = 1
  const pris = new Set(m.champs.map((c) => c.id))
  const tout = JSON.stringify(m)
  while (pris.has(`champ_${n}`) || tout.includes(`{{champ_${n}}}`)) n++
  return `champ_${n}`
}

const echapperHtml = (t: string) =>
  t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/**
 * Pose la zone : le passage sélectionné devient « {{id}} », et le
 * champ entre dans le panneau. Un simple clic (rien de sélectionné)
 * insère la zone à cet endroit, avec une espace de chaque côté si les
 * mots s'y colleraient.
 */
export function creerZone(m: ModeleContrat, s: Selection, champ: ChampContrat): ModeleContrat {
  const source = texteDe(m, s.bloc, s.item)
  if (source === null) return m
  let avant = source.slice(0, s.debut)
  let apres = source.slice(s.fin)
  if (s.debut === s.fin) {
    if (avant && !/\s$/.test(avant)) avant += ' '
    if (apres && !/^[\s.,،:;!?؟)]/.test(apres)) apres = ' ' + apres
  }
  let out = avecTexte(m, s.bloc, s.item, `${avant}{{${champ.id}}}${apres}`)
  out = { ...out, champs: [...m.champs.filter((c) => c.id !== champ.id), champ] }

  /* LE HTML GARDÉ PAR L'ÉDITEUR suit, quand on sait où : le passage y
     figure une seule fois. Sinon on le laisse tomber — l'éditeur le
     refera depuis le texte, quitte à perdre un gras. Mieux vaut un
     gras perdu qu'une zone qui ne s'affiche pas dans « Modifier ». */
  const html = (m as { html?: string }).html
  if (typeof html === 'string') {
    const cherche = echapperHtml(s.texte)
    const n = cherche ? html.split(cherche).length - 1 : 0
    const rest = { ...out } as ModeleContrat & { html?: string }
    if (n === 1) rest.html = html.replace(cherche, `{{${champ.id}}}`)
    else delete rest.html
    out = rest
  }
  return out
}

/**
 * Retire une zone : ses endroits redeviennent des pointillés, comme sur
 * le formulaire papier, et le champ sort du panneau.
 */
export function retirerZone(m: ModeleContrat, id: string): ModeleContrat {
  const jeton = `{{${id}}}`
  const r = (t: string) => t.split(jeton).join('…………')
  const out = {
    ...m,
    titre: r(m.titre),
    champs: m.champs.filter((c) => c.id !== id),
    blocs: m.blocs.map((b): Bloc => b.type === 'espace' ? b
      : b.type === 'puces' ? { ...b, items: b.items.map(r) } : { ...b, texte: r(b.texte) }),
  } as ModeleContrat & { html?: string }
  const html = (m as { html?: string }).html
  if (typeof html === 'string') out.html = r(html)
  return out
}

/** Donne un autre nom à une zone ; sa place ne bouge pas. */
export function renommerZone(m: ModeleContrat, id: string, label: string): ModeleContrat {
  return { ...m, champs: m.champs.map((c) => (c.id === id ? { ...c, label } : c)) }
}
