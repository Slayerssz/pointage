import { useCallback, useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'

/**
 * UN ÉTAT D'ÉCRAN QUI SURVIT AU BOUTON « RETOUR ».
 *
 * LE PROBLÈME : on règle La Paie — novembre, espèces, l'annexe ANP PORT
 * — on clique sur un nom pour aller voir son pointage, on revient… et
 * l'écran est revenu au mois en cours, sans filtre. Tout était dans des
 * « useState », et un composant démonté ne se souvient de rien.
 *
 * LA CORRECTION : ce qui décrit la vue vit dans l'ADRESSE. Le navigateur
 * garde les adresses, donc il garde la vue ; « Retour » la rend telle
 * quelle, et un lien copié-collé rouvre exactement le même écran.
 *
 * Chaque réglage remplace l'entrée d'historique (« replace ») plutôt que
 * d'en ajouter une : sans cela, cocher trois filtres obligerait à
 * appuyer trois fois sur Retour pour quitter l'écran.
 */
export function useParamUrl(
  cle: string,
  defaut = '',
): [string, (v: string) => void] {
  const [params, setParams] = useSearchParams()
  const valeur = params.get(cle) ?? defaut

  const poser = useCallback((v: string) => {
    setParams((p) => {
      const suivant = new URLSearchParams(p)
      if (!v || v === defaut) suivant.delete(cle)
      else suivant.set(cle, v)
      return suivant
    }, { replace: true })
  }, [cle, defaut, setParams])

  return [valeur, poser]
}

/**
 * PLUSIEURS RÉGLAGES D'UN SEUL GESTE.
 *
 * ────────────────────────────────────────────────────────────────────
 * LE PIÈGE, ET POURQUOI « LE FILTRE DES SITES PRINCIPAUX NE MARCHE PAS »
 *
 * Choisir un site principal fait deux choses : poser le site, et
 * remettre l'annexe à zéro — celle d'avant n'appartient pas forcément
 * au nouveau. Écrites l'une après l'autre, ces deux lignes :
 *
 *     setFiltrePrincipal(x)   // écrit ?site=x
 *     setFiltreSite('')       // efface ?annexe
 *
 * partent toutes deux de l'adresse TELLE QU'ELLE ÉTAIT AVANT le clic :
 * la seconde ne voit pas le « site=x » que la première vient de poser,
 * et l'écrase en réécrivant l'adresse sans lui. Résultat : on choisit
 * un site, et il ne se passe rien.
 *
 * D'où ce poseur : il applique tous les changements à la même copie, et
 * n'écrit l'adresse qu'une fois.
 * ────────────────────────────────────────────────────────────────────
 */
export function usePoserParams(): (suite: Record<string, string>) => void {
  const [, setParams] = useSearchParams()
  return useCallback((suite: Record<string, string>) => {
    setParams((p) => {
      const suivant = new URLSearchParams(p)
      for (const [cle, v] of Object.entries(suite)) {
        if (!v) suivant.delete(cle)
        else suivant.set(cle, v)
      }
      return suivant
    }, { replace: true })
  }, [setParams])
}

/** Le même, pour une case à cocher. */
export function useDrapeauUrl(cle: string): [boolean, (v: boolean) => void] {
  const [brut, poser] = useParamUrl(cle, '')
  return [brut === '1', (v: boolean) => poser(v ? '1' : '')]
}

/**
 * LA POSITION DANS LA PAGE, RENDUE AVEC LA VUE.
 *
 * On lisait la soixantième ligne de la paie ; on revient, et on est
 * remonté en haut. La position se note en quittant l'écran et se rend
 * en y revenant, par adresse — chaque mois, chaque filtre a la sienne.
 *
 * Elle est gardée dans « sessionStorage » : elle ne concerne que cet
 * onglet et cette séance, et n'a aucune raison de survivre à la fermeture
 * du navigateur.
 */
export function useRetourAuMemeEndroit(cle: string) {
  const rendu = useRef(false)
  useEffect(() => {
    const id = `defilement:${cle}`
    const garde = sessionStorage.getItem(id)
    if (garde && !rendu.current) {
      rendu.current = true
      // Après la peinture : la liste n'a pas encore sa hauteur au
      // moment du montage, et l'on retomberait en haut.
      const t = window.setTimeout(() => window.scrollTo(0, Number(garde) || 0), 0)
      return () => window.clearTimeout(t)
    }
  }, [cle])

  useEffect(() => {
    const id = `defilement:${cle}`
    const noter = () => sessionStorage.setItem(id, String(window.scrollY))
    window.addEventListener('scroll', noter, { passive: true })
    return () => {
      noter()
      window.removeEventListener('scroll', noter)
    }
  }, [cle])
}


/**
 * REVENIR EXACTEMENT D'OÙ L'ON VIENT.
 *
 * On ouvre le pointage d'un agent depuis la Paie, on regarde, on
 * revient — et l'on retombait sur une Paie remise à zéro : autre mois,
 * filtres perdus, à refaire. Vingt fois par après-midi.
 *
 * L'adresse de départ voyage donc AVEC le lien, dans « retour ».
 * Elle porte déjà tout : le mois, la fenêtre, les filtres, la
 * recherche. Le bouton « retour » y ramène au caractère près, et la
 * flèche du navigateur marche de son côté puisque c'est une
 * navigation ordinaire.
 */
export function avecRetour(cible: string): string {
  const ici = window.location.pathname + window.location.search
  const sep = cible.includes('?') ? '&' : '?'
  return `${cible}${sep}retour=${encodeURIComponent(ici)}`
}

/** L'adresse de départ, si le lien en portait une. */
export function adresseDeRetour(): string | null {
  const v = new URLSearchParams(window.location.search).get('retour')
  if (!v) return null
  // On n'accepte qu'un chemin de CE logiciel : une adresse complète
  // venue d'ailleurs ferait du bouton « retour » une porte de sortie.
  return v.startsWith('/') && !v.startsWith('//') ? v : null
}
