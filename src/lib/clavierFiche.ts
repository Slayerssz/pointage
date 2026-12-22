import { useEffect, useRef, type KeyboardEvent } from 'react'
import { useOption } from './options'

/**
 * LE CLAVIER D'UNE FICHE (trois options) :
 *
 *   - « Entrée = champ suivant » : comme dans Excel, Entrée passe au
 *     champ d'après au lieu de ne rien faire ;
 *   - « Ctrl+S enregistre » : sans aller chercher le bouton (et sans la
 *     fenêtre « Enregistrer la page » du navigateur) ;
 *   - « Échap ferme » : ferme la fenêtre, en demandant d'abord si une
 *     saisie n'est pas enregistrée.
 *
 * Une fenêtre ouverte par-dessus (la date de sortie, la fiche
 * historique…) garde ses touches : `sousFenetre` les coupe ici.
 */
export function useClavierFiche(p: {
  enregistrer: () => void
  fermer: () => void
  modifiee: boolean
  sousFenetre?: boolean
}) {
  const entree = useOption('opt_entree_suivant')
  const ctrlS = useOption('opt_ctrl_s')
  const echap = useOption('opt_echap_ferme')
  const dernier = useRef(p)
  useEffect(() => { dernier.current = p })

  // Échap et Ctrl+S marchent même quand aucun champ n'a le curseur.
  useEffect(() => {
    if (!ctrlS && !echap) return
    const surTouche = (e: globalThis.KeyboardEvent) => {
      const q = dernier.current
      if (q.sousFenetre) return
      if (ctrlS && (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault()
        q.enregistrer()
        return
      }
      if (echap && e.key === 'Escape') {
        e.preventDefault()
        if (q.modifiee && !window.confirm(
          'Des changements ne sont pas enregistrés dans cette fiche. Fermer quand même ?')) return
        q.fermer()
      }
    }
    window.addEventListener('keydown', surTouche)
    return () => window.removeEventListener('keydown', surTouche)
  }, [ctrlS, echap])

  return (e: KeyboardEvent<HTMLElement>) => {
    if (!entree || e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return
    if (dernier.current.sousFenetre) return
    const cible = e.target as HTMLElement
    const tag = cible.tagName
    if (tag === 'TEXTAREA' || tag === 'BUTTON') return
    if (tag === 'INPUT' && ['button', 'submit', 'checkbox', 'radio', 'file'].includes((cible as HTMLInputElement).type)) return
    if (tag !== 'INPUT' && tag !== 'SELECT') return
    const boite = e.currentTarget
    if (cible.closest('.modale') !== boite) return
    const champs = Array.from(boite.querySelectorAll<HTMLElement>(
      'input:not([type=hidden]):not([type=button]):not([type=file]):not([disabled]), select:not([disabled]), textarea:not([disabled])'))
      .filter((el) => el.offsetParent !== null && !el.closest('.modale ~ .modale'))
    const i = champs.indexOf(cible)
    if (i < 0 || i === champs.length - 1) return
    e.preventDefault()
    const suivant = champs[i + 1]
    suivant.focus()
    if (suivant instanceof HTMLInputElement) suivant.select()
  }
}
