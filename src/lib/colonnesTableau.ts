import { useState, type CSSProperties } from 'react'

/**
 * LES COLONNES D'UN TABLEAU, À LA MAIN (deux options).
 *
 *   - « Choisir les colonnes » : on cache celles dont on n'a pas besoin ;
 *   - « Colonnes redimensionnables » : on tire le bord droit d'un titre
 *     pour élargir ou rétrécir ; un double-clic rend les largeurs d'origine.
 *
 * Tout reste sur ce poste (localStorage) : rien ne part en base. Options
 * éteintes, le tableau est celui d'avant et ce qui était gardé est ignoré.
 */
const PREFIXE = 'pointage-colonnes:'
/** Largeur d'une colonne qu'on n'a pas encore mesurée. */
const LARGEUR_DEFAUT = 150

function lire<T>(nom: string, defaut: T): T {
  try {
    const brut = localStorage.getItem(nom)
    return brut == null ? defaut : (JSON.parse(brut) as T)
  } catch { return defaut }
}
function ecrire(nom: string, v: unknown) {
  try { localStorage.setItem(nom, JSON.stringify(v)) } catch { /* rien */ }
}

export function useColonnesTableau(cle: string, choix: boolean, redim: boolean) {
  const nomCachees = `${PREFIXE}${cle}:cachees`
  const nomLargeurs = `${PREFIXE}${cle}:largeurs`
  const [cachees, setCachees] = useState<string[]>(() => lire(nomCachees, []))
  const [largeurs, setLargeurs] = useState<Record<string, number>>(() => lire(nomLargeurs, {}))

  // Des largeurs gardées : le tableau passe en largeurs fixes.
  const fixe = redim && Object.keys(largeurs).length > 0

  return {
    redim,
    fixe,
    largeurs,
    visible: (code: string) => !choix || !cachees.includes(code),
    nbCachees: choix ? cachees.length : 0,
    basculer: (code: string) => {
      const n = cachees.includes(code) ? cachees.filter((c) => c !== code) : [...cachees, code]
      setCachees(n)
      ecrire(nomCachees, n)
    },
    toutAfficher: () => { setCachees([]); ecrire(nomCachees, []) },
    /** La largeur posée sur le titre d'une colonne (rien hors largeurs fixes). */
    style: (code: string): CSSProperties | undefined =>
      fixe ? { width: largeurs[code] ?? LARGEUR_DEFAUT } : undefined,
    /** La largeur du tableau entier, somme de ses colonnes visibles. */
    largeurTableau: (codes: string[]) =>
      codes.reduce((t, c) => t + (largeurs[c] ?? LARGEUR_DEFAUT), 0),
    /** Pendant le geste : à l'écran seulement. */
    poser: (l: Record<string, number>) => setLargeurs(l),
    /** Au lâcher : gardé sur ce poste. */
    garder: (l: Record<string, number>) => { setLargeurs(l); ecrire(nomLargeurs, l) },
    reinitialiser: () => {
      setLargeurs({})
      try { localStorage.removeItem(nomLargeurs) } catch { /* rien */ }
    },
  }
}

export type ColonnesTableau = ReturnType<typeof useColonnesTableau>
