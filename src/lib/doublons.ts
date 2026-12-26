import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'
import { chiffresSeuls, cinRangee } from './verifications'
import { telephoneMarocain } from './maroc'
import { formatDateFr } from './dates'

/**
 * LES DOUBLONS À LA SAISIE (liste 8, idées 462, 463, 501 et 524).
 *
 * Une C.I.N., un R.I.B., un téléphone ou un numéro C.N.S.S. déjà portés
 * par une autre fiche : on le dit pendant la saisie, avec le nom de la
 * personne et sa société. On ne lit que les fiches que le compte a déjà
 * le droit de voir.
 */
export type ChampDoublon = 'cin' | 'rib' | 'telephone' | 'cnss'

export interface Doublon {
  id: string
  nom_prenom: string
  company_id: string
  societe: string | null
  date_sortie: string | null
  site_id: string | null
}

/** Ce qu'on cherche : chaque champ n'est lu que s'il est demandé. */
export interface Recherche {
  cin?: string | null
  rib?: string | null
  telephone?: string | null
  cnss?: string | null
}

/** Une respiration avant de chercher : pas une requête par lettre. */
function useRetarde<T>(v: T, ms = 400): T {
  const [r, setR] = useState(v)
  useEffect(() => { const t = setTimeout(() => setR(v), ms); return () => clearTimeout(t) }, [v, ms])
  return r
}

export function useDoublons(r: Recherche, exclure?: string | null) {
  const cin = r.cin ? cinRangee(r.cin) : ''
  const rib = chiffresSeuls(r.rib)
  const tel = r.telephone ? telephoneMarocain(r.telephone) ?? '' : ''
  const cnss = chiffresSeuls(r.cnss)
  const cle = useRetarde(JSON.stringify({ cin, rib, tel, cnss, exclure: exclure ?? '' }))
  const q = useQuery({
    queryKey: ['doublons-saisie', cle],
    staleTime: 30_000,
    retry: false,
    queryFn: async () => {
      const v = JSON.parse(cle) as { cin: string; rib: string; tel: string; cnss: string; exclure: string }
      const base = () => supabase.from('employees')
        .select('id, nom_prenom, company_id, date_sortie, site_id, companies(name)')
        .is('archive_le', null).limit(5)
      const lire = async (champ: ChampDoublon, requete: PromiseLike<{ data: unknown }> | null) => {
        if (!requete) return [champ, [] as Doublon[]] as const
        const { data } = await requete
        const liste = ((data ?? []) as (Omit<Doublon, 'societe'> & { companies: { name: string } | null })[])
          .filter((d) => d.id !== v.exclure)
          .map((d) => ({ id: d.id, nom_prenom: d.nom_prenom, company_id: d.company_id, date_sortie: d.date_sortie,
                         site_id: d.site_id, societe: d.companies?.name ?? null }))
        return [champ, liste] as const
      }
      const res = await Promise.all([
        lire('cin', v.cin.length >= 5 ? base().ilike('cin', v.cin) : null),
        lire('rib', v.rib.length === 24 ? base().eq('rib', v.rib) : null),
        lire('telephone', v.tel ? base().eq('telephone', v.tel) : null),
        lire('cnss', v.cnss.length >= 6 ? base().eq('cnss', v.cnss) : null),
      ])
      return Object.fromEntries(res) as Record<ChampDoublon, Doublon[]>
    },
  })
  return q.data ?? { cin: [], rib: [], telephone: [], cnss: [] }
}

const QUOI: Record<ChampDoublon, string> = {
  cin: 'Cette C.I.N. est déjà celle de',
  rib: 'Ce R.I.B. est déjà celui de',
  telephone: 'Ce numéro est déjà celui de',
  cnss: 'Ce numéro C.N.S.S. est déjà celui de',
}

/** « Cette C.I.N. est déjà celle de AHMED ALAMI (SOCIÉTÉ, sorti le 03/05/2025). » */
export function texteDoublon(champ: ChampDoublon, d: Doublon, societeOuverte?: string): string {
  const ou = [d.societe && d.company_id !== societeOuverte ? d.societe : null,
              d.date_sortie ? `sorti le ${formatDateFr(d.date_sortie)}` : null].filter(Boolean).join(', ')
  return `${QUOI[champ]} ${d.nom_prenom}${ou ? ` (${ou})` : ''}.`
}
