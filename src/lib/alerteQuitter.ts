import { useEffect } from 'react'

/**
 * ALERTE AVANT DE QUITTER (option).
 *
 * Tant qu'une saisie n'est pas enregistrée, fermer l'onglet ou
 * recharger la page fait poser la question par le navigateur. Le texte
 * de la question est celui du navigateur : on ne peut pas le choisir.
 */
export function useAlerteQuitter(actif: boolean) {
  useEffect(() => {
    if (!actif) return
    const avant = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      // Les anciens navigateurs attendent encore cette valeur.
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', avant)
    return () => window.removeEventListener('beforeunload', avant)
  }, [actif])
}
