import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../lib/supabase'
import { telephoneEspace } from '../lib/verifications'

/**
 * LES PHOTOS DANS LES LISTES et LA CARTE AU SURVOL (deux options).
 *
 * Une page de la liste demande toutes ses photos d'un coup (une seule
 * requête, liens valables une heure) plutôt qu'une par ligne.
 */
export function usePhotosListe(chemins: (string | null | undefined)[], actif: boolean) {
  const liste = [...new Set(chemins.filter((c): c is string => Boolean(c)))].sort()
  return useQuery({
    queryKey: ['photos-liste', liste],
    enabled: actif && liste.length > 0,
    staleTime: 50 * 60_000,
    queryFn: async (): Promise<Map<string, string>> => {
      const { data, error } = await supabase.storage.from('photos').createSignedUrls(liste, 3600)
      if (error) throw error
      const m = new Map<string, string>()
      for (const d of data ?? []) if (d.path && d.signedUrl) m.set(d.path, d.signedUrl)
      return m
    },
  })
}

export function initiales(nom: string): string {
  return nom.split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]?.toUpperCase() ?? '').join('')
}

/** La petite photo ronde d'une ligne ; les initiales tant qu'il n'y en a pas. */
export function MiniPhoto({ url, nom, taille = 32 }: { url?: string | null; nom: string; taille?: number }) {
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-100 text-[11px] font-semibold text-slate-500 ring-1 ring-slate-200"
      style={{ width: taille, height: taille }}
    >
      {url
        ? <img src={url} alt="" loading="lazy" className="h-full w-full object-cover" />
        : initiales(nom)}
    </span>
  )
}

export interface InfosCarte {
  nom: string
  cin?: string | null
  telephone?: string | null
  site?: string | null
  photo?: string | null
  qualification?: string | null
}

/**
 * Au survol d'un nom (un instant, pour ne pas clignoter en passant),
 * une petite carte : photo, C.I.N., téléphone, site. Elle se dessine
 * au-dessus de tout (portail), et s'efface dès que la souris s'en va.
 */
export function CarteSurvol({ actif, infos, children }: { actif: boolean; infos: InfosCarte; children: ReactNode }) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)
  const minuterie = useRef<number | null>(null)
  const ancre = useRef<HTMLSpanElement>(null)
  useEffect(() => () => { if (minuterie.current) window.clearTimeout(minuterie.current) }, [])
  if (!actif) return <>{children}</>

  const entrer = () => {
    if (minuterie.current) window.clearTimeout(minuterie.current)
    minuterie.current = window.setTimeout(() => {
      const r = ancre.current?.getBoundingClientRect()
      if (!r) return
      const largeur = 280
      const x = Math.min(window.innerWidth - largeur - 8, Math.max(8, r.left))
      const y = r.bottom + 6 + 150 > window.innerHeight ? r.top - 156 : r.bottom + 6
      setPos({ x, y })
    }, 350)
  }
  const sortir = () => {
    if (minuterie.current) window.clearTimeout(minuterie.current)
    setPos(null)
  }
  return (
    <span ref={ancre} onMouseEnter={entrer} onMouseLeave={sortir} className="inline">
      {children}
      {pos && createPortal(
        <div role="tooltip"
             className="pointer-events-none fixed z-[80] w-[280px] rounded-xl border border-slate-200 bg-white p-3 text-left shadow-xl"
             style={{ left: pos.x, top: pos.y }}>
          <div className="flex items-center gap-3">
            <MiniPhoto url={infos.photo} nom={infos.nom} taille={56} />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-900">{infos.nom}</p>
              {infos.qualification && <p className="truncate text-xs text-slate-500">{infos.qualification}</p>}
            </div>
          </div>
          <dl className="mt-2.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
            <dt className="text-slate-500">C.I.N.</dt>
            <dd className="font-medium text-slate-800">{infos.cin || '—'}</dd>
            <dt className="text-slate-500">Téléphone</dt>
            <dd className="chiffres-ltr font-medium tabular-nums text-slate-800">{telephoneEspace(infos.telephone) || '—'}</dd>
            <dt className="text-slate-500">Site</dt>
            <dd className="truncate font-medium text-slate-800">{infos.site || '—'}</dd>
          </dl>
        </div>,
        document.body,
      )}
    </span>
  )
}
