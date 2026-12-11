import { useCallback, useEffect, useState } from 'react'
import {
  appliquerReglages, CLE, DEFAUTS, lireReglages, type Reglages,
} from './reglagesPoste'

export * from './reglagesPoste'

/**
 * LES RÉGLAGES, ET DE QUOI LES CHANGER.
 *
 * Un évènement maison (« reglages-changes ») prévient tous les écrans
 * ouverts : changer le thème dans un onglet le change dans l'autre, et
 * l'en-tête se met à jour sans qu'on recharge.
 */
export function useReglages(): [Reglages, (suite: Partial<Reglages>) => void, () => void] {
  const [reglages, setReglages] = useState<Reglages>(lireReglages)

  useEffect(() => {
    const relire = () => setReglages(lireReglages())
    window.addEventListener('reglages-changes', relire)
    window.addEventListener('storage', relire)
    return () => {
      window.removeEventListener('reglages-changes', relire)
      window.removeEventListener('storage', relire)
    }
  }, [])

  const poser = useCallback((suite: Partial<Reglages>) => {
    const suivant = { ...lireReglages(), ...suite }
    localStorage.setItem(CLE, JSON.stringify(suivant))
    appliquerReglages(suivant)
    window.dispatchEvent(new Event('reglages-changes'))
  }, [])

  const remettre = useCallback(() => {
    localStorage.removeItem(CLE)
    appliquerReglages(DEFAUTS)
    window.dispatchEvent(new Event('reglages-changes'))
  }, [])

  return [reglages, poser, remettre]
}

