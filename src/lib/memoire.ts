import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { useOption } from './options'

/**
 * LES FILTRES MÉMORISÉS (option « Filtres mémorisés »).
 *
 * Chaque écran (Employés, Sites, La Paie, le Pointage) retrouve les
 * filtres et le tri laissés la dernière fois, sur ce poste et pour ce
 * compte. Rien ne part en base. Option éteinte : chaque écran s'ouvre
 * comme avant, filtres à zéro, et ce qui avait été gardé est ignoré.
 */
const PREFIXE = 'pointage-filtres:'

function lire<T>(nom: string): T | undefined {
  try {
    const brut = localStorage.getItem(nom)
    return brut == null ? undefined : (JSON.parse(brut) as T)
  } catch { return undefined }
}
function ecrire(nom: string, v: unknown) {
  try { localStorage.setItem(nom, JSON.stringify(v)) } catch { /* rien */ }
}

/** Un useState qui se souvient (par compte et par écran) quand l'option est allumée. */
export function useEtatMemorise<T>(cle: string, defaut: T): [T, (v: T) => void] {
  const actif = useOption('opt_filtres_memorises')
  const { profile } = useAuth()
  const nom = `${PREFIXE}${profile?.user_id ?? 'anonyme'}:${cle}`
  const [valeur, setValeur] = useState<T>(defaut)
  const rendu = useRef<string | null>(null)

  // L'option et le compte arrivent après le premier rendu : on reprend
  // la valeur gardée dès qu'on les connaît, une fois par écran.
  useEffect(() => {
    if (!actif || rendu.current === nom) return
    rendu.current = nom
    const garde = lire<T>(nom)
    if (garde !== undefined) setValeur(garde)
  }, [actif, nom])

  const poser = (v: T) => {
    setValeur(v)
    if (actif) ecrire(nom, v)
  }
  return [valeur, poser]
}

/**
 * Le même, pour un écran dont les filtres vivent dans l'adresse (La Paie,
 * le Pointage). En arrivant sans filtre dans l'adresse, on reprend ceux
 * de la dernière fois ; à chaque changement, on les garde.
 */
export function useMemoireUrl(ecran: string, cles: string[]) {
  const actif = useOption('opt_filtres_memorises')
  const { profile } = useAuth()
  const [params, setParams] = useSearchParams()
  const nom = `${PREFIXE}${profile?.user_id ?? 'anonyme'}:url:${ecran}`
  const repris = useRef<string | null>(null)
  const signature = cles.map((c) => `${c}=${params.get(c) ?? ''}`).join('&')

  useEffect(() => {
    if (!actif || !profile?.user_id) return
    if (repris.current !== nom) {
      repris.current = nom
      const rien = cles.every((c) => !params.get(c))
      const garde = lire<Record<string, string>>(nom)
      if (rien && garde && Object.values(garde).some(Boolean)) {
        setParams((p) => {
          const s = new URLSearchParams(p)
          for (const c of cles) if (garde[c]) s.set(c, garde[c])
          return s
        }, { replace: true })
        return
      }
    }
    const valeurs: Record<string, string> = {}
    for (const c of cles) valeurs[c] = params.get(c) ?? ''
    ecrire(nom, valeurs)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actif, nom, signature])
}
