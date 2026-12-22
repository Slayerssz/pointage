/**
 * TOUT LE LOGICIEL EN ARABE (option, BLOC 119).
 *
 * L'espace superviseur avait son dictionnaire (mots.ts). Le bureau, lui,
 * écrit ses textes en français partout dans le code. Plutôt que de
 * réécrire chaque écran, on traduit ce qui s'affiche : un observateur
 * regarde la page, et chaque texte connu du dictionnaire (arabe.ts) est
 * remplacé par sa traduction, au moment où il paraît.
 *
 * CE QUI N'EST JAMAIS TOUCHÉ :
 *   - ce qui n'est pas dans le dictionnaire : noms des agents, sites,
 *     montants, dates — tout ce qui vient de la base reste tel quel ;
 *   - le contenu des champs de saisie et des éditeurs ;
 *   - les documents (fiches, bulletins, contrats…) : ils portent leur
 *     propre langue (attribut lang) et s'impriment comme avant ;
 *   - tout bloc marqué data-pas-traduire.
 *
 * Revenir au français remet chaque texte d'origine, sans recharger.
 */
let dico: Map<string, string> | null = null
let observateur: MutationObserver | null = null
const originaux = new WeakMap<Text, string>()
const ATTRS = ['placeholder', 'title', 'aria-label', 'alt'] as const
const attrsOriginaux = new WeakMap<Element, Record<string, string>>()

const normal = (t: string) => t.replace(/\s+/g, ' ').trim()

function exclu(el: Element | null): boolean {
  if (!el) return true
  return Boolean(el.closest(
    'script, style, textarea, [contenteditable=""], [contenteditable="true"], [data-pas-traduire], [lang]:not(html)'))
}

function chercher(brut: string): string | null {
  if (!dico) return null
  const t = normal(brut)
  if (!t || t.length < 3 || /[\u0600-\u06FF]/.test(t)) return null
  const direct = dico.get(t)
  if (direct) return direct
  // « Annexe : » → « الملحق : » ; « Employé · » → …
  const m = t.match(/^(.*?)([\s:·—–\-…,.!?]+)$/)
  if (m && m[1].length >= 3) {
    const sans = dico.get(m[1])
    if (sans) return sans + m[2].replace(',', '،').replace('?', '؟')
  }
  return null
}

function traduireTexte(n: Text) {
  const v = n.nodeValue ?? ''
  if (!/[A-Za-zÀ-ÿ]/.test(v)) return
  if (exclu(n.parentElement)) return
  const ar = chercher(v)
  if (!ar) return
  if (!originaux.has(n)) originaux.set(n, v)
  const debut = v.match(/^\s*/)![0]
  const fin = v.match(/\s*$/)![0]
  n.nodeValue = debut + ar + fin
}

function traduireAttributs(el: Element) {
  if (exclu(el)) return
  for (const a of ATTRS) {
    const v = el.getAttribute(a)
    if (!v) continue
    const ar = chercher(v)
    if (!ar) continue
    const o = attrsOriginaux.get(el) ?? {}
    if (!(a in o)) { o[a] = v; attrsOriginaux.set(el, o) }
    el.setAttribute(a, ar)
  }
}

function parcourir(racine: Node) {
  if (racine.nodeType === Node.TEXT_NODE) { traduireTexte(racine as Text); return }
  if (racine.nodeType !== Node.ELEMENT_NODE) return
  traduireAttributs(racine as Element)
  const w = document.createTreeWalker(racine, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
  let n = w.nextNode()
  while (n) {
    if (n.nodeType === Node.TEXT_NODE) traduireTexte(n as Text)
    else traduireAttributs(n as Element)
    n = w.nextNode()
  }
}

export async function demarrerArabe() {
  if (observateur) return
  if (!dico) {
    const { default: ARABE } = await import('./arabe')
    dico = new Map(Object.entries(ARABE).map(([k, v]) => [normal(k), v]))
  }
  if (observateur) return
  parcourir(document.body)
  observateur = new MutationObserver((liste) => {
    for (const m of liste) {
      if (m.type === 'characterData') traduireTexte(m.target as Text)
      else if (m.type === 'attributes') traduireAttributs(m.target as Element)
      else m.addedNodes.forEach(parcourir)
    }
  })
  observateur.observe(document.body, {
    subtree: true, childList: true, characterData: true,
    attributes: true, attributeFilter: [...ATTRS],
  })
}

export function arreterArabe() {
  if (!observateur) return
  observateur.disconnect()
  observateur = null
  // On remet chaque texte et chaque attribut d'origine encore à l'écran.
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
  let n = w.nextNode()
  while (n) {
    if (n.nodeType === Node.TEXT_NODE) {
      const v = originaux.get(n as Text)
      if (v != null) { (n as Text).nodeValue = v; originaux.delete(n as Text) }
    } else {
      const o = attrsOriginaux.get(n as Element)
      if (o) { for (const [a, v] of Object.entries(o)) (n as Element).setAttribute(a, v); attrsOriginaux.delete(n as Element) }
    }
    n = w.nextNode()
  }
}

/** Pour les tests : la traduction d'un texte, sans page. */
export async function traductionDe(texte: string): Promise<string | null> {
  if (!dico) {
    const { default: ARABE } = await import('./arabe')
    dico = new Map(Object.entries(ARABE).map(([k, v]) => [normal(k), v]))
  }
  return chercher(texte)
}
