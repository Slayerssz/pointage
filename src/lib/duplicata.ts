import type { CSSProperties } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'
import { useOption } from './options'

/**
 * LA MENTION DUPLICATA (liste 8, idée 471).
 *
 * Un reçu d'espèces, un bulletin ou un document RH qu'on a déjà imprimé
 * porte « DUPLICATA » quand on l'imprime de nouveau : celui qui le tient
 * sait que ce n'est pas un second paiement. La base retient ce qui est
 * sorti (BLOC 136) ; l'aperçu montre la mention avant d'imprimer, et ce
 * qu'on imprime est noté au moment du clic.
 */
export type GenreImpression = 'recu' | 'recu_remplacant' | 'bulletin' | 'document_rh'

export interface Duplicata {
  actif: boolean
  genre: GenreImpression
  companyId: string | null
}

/** L'interrupteur et le genre de document, à passer à l'écran d'impression. */
export function useDuplicata(genre: GenreImpression, companyId: string | null | undefined): Duplicata {
  return { actif: useOption('opt_duplicata'), genre, companyId: companyId ?? null }
}

/** Ce qui, parmi ces documents, a déjà été imprimé ; et de quoi noter l'impression. */
export function useDejaImprimes(d: Duplicata | undefined | null, cles: string[]) {
  const actif = Boolean(d?.actif) && cles.length > 0
  const deja = useQuery({
    queryKey: ['deja-imprimes', d?.genre, cles.join('|')],
    enabled: actif,
    retry: false,
    staleTime: 0,
    gcTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('impressions_deja_faites', { p_genre: d!.genre, p_cles: cles })
      if (error) return new Set<string>()
      return new Set(((data ?? []) as unknown[]).map((x) => (typeof x === 'string' ? x : String(Object.values(x as object)[0]))))
    },
  })
  const noter = () => {
    if (!actif) return
    void supabase.rpc('noter_impressions', { p_genre: d!.genre, p_cles: cles, p_company: d!.companyId })
  }
  return { deja: actif ? (deja.data ?? new Set<string>()) : new Set<string>(), noter }
}

/** Une empreinte courte du contenu : un document changé est un nouvel original. */
export function empreinte(v: unknown): string {
  const t = JSON.stringify(v)
  let h = 5381
  for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0
  return h.toString(36)
}

/** Le tampon, posé en haut à droite de la page. */
export const STYLE_DUPLICATA: CSSProperties = {
  position: 'absolute', top: '10mm', right: '12mm', zIndex: 5,
  border: '2px solid #b91c1c', color: '#b91c1c', padding: '1mm 3mm',
  fontSize: '14pt', fontWeight: 800, letterSpacing: '0.15em',
  transform: 'rotate(-8deg)', background: 'rgba(255,255,255,0.85)', fontFamily: 'Arial, Helvetica, sans-serif',
}
