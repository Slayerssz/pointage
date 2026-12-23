import { useEffect, useRef, useState, type PointerEvent } from 'react'
import type { ColonnesTableau } from '../lib/colonnesTableau'

/**
 * Le bouton « Colonnes » et sa petite liste à cocher. La colonne du nom
 * ne se cache pas : sans elle, on ne sait plus de qui parle la ligne.
 */
export function MenuColonnes({
  col,
  colonnes,
  toujours,
}: {
  col: ColonnesTableau
  colonnes: { code: string; label: string }[]
  /** La colonne qui reste toujours affichée. */
  toujours: string
}) {
  const [ouvert, setOuvert] = useState(false)
  const boite = useRef<HTMLDivElement>(null)

  // Un clic ailleurs referme la liste.
  useEffect(() => {
    if (!ouvert) return
    const ailleurs = (e: MouseEvent) => {
      if (!boite.current?.contains(e.target as Node)) setOuvert(false)
    }
    document.addEventListener('mousedown', ailleurs)
    return () => document.removeEventListener('mousedown', ailleurs)
  }, [ouvert])

  return (
    <div ref={boite} className="relative">
      <button
        data-testid="bouton-colonnes"
        onClick={() => setOuvert((x) => !x)}
        className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium ${
          col.nbCachees > 0
            ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
        }`}
      >
        Colonnes
        {col.nbCachees > 0 && (
          <span className="rounded-full bg-emerald-600 px-1.5 text-xs font-semibold text-white">
            {col.nbCachees} cachée{col.nbCachees > 1 ? 's' : ''}
          </span>
        )}
      </button>
      {ouvert && (
        <div
          data-testid="menu-colonnes"
          className="absolute right-0 z-30 mt-1 w-60 rounded-xl border border-slate-200 bg-white p-2 shadow-lg"
        >
          <p className="px-2 pb-1 text-xs font-medium text-slate-500">Colonnes affichées (sur ce poste)</p>
          <label className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-slate-400">
            <input type="checkbox" checked disabled className="h-4 w-4 rounded border-slate-300" />
            {toujours} (toujours)
          </label>
          {colonnes.map((c) => (
            <label key={c.code} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
              <input
                type="checkbox"
                checked={col.visible(c.code)}
                onChange={() => col.basculer(c.code)}
                className="h-4 w-4 rounded border-slate-300"
              />
              {c.label}
            </label>
          ))}
          {col.nbCachees > 0 && (
            <button
              onClick={col.toutAfficher}
              className="mt-1 w-full rounded-lg px-2 py-1.5 text-left text-xs font-medium text-slate-500 underline hover:text-slate-800"
            >
              Tout afficher
            </button>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * La poignée au bord droit d'un titre de colonne : on la tire pour
 * changer la largeur ; un double-clic rend les largeurs d'origine.
 * Le titre qui la porte doit être positionné (sticky ou relative) et avoir `data-col`.
 */
export function PoigneeColonne({ col, code }: { col: ColonnesTableau; code: string }) {
  const geste = useRef<{ x: number; depart: number; base: Record<string, number> } | null>(null)
  if (!col.redim) return null

  const enfoncer = (e: PointerEvent<HTMLSpanElement>) => {
    e.preventDefault()
    e.stopPropagation()
    const th = e.currentTarget.closest('th')
    const ligne = th?.closest('tr')
    if (!th || !ligne) return
    // Au premier geste, on fige les largeurs telles qu'on les voit :
    // seule la colonne tirée bouge ensuite.
    const base: Record<string, number> = { ...col.largeurs }
    ligne.querySelectorAll<HTMLElement>('th[data-col]').forEach((t) => {
      base[t.dataset.col!] = t.offsetWidth
    })
    geste.current = { x: e.clientX, depart: th.offsetWidth, base }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const largeurA = (e: PointerEvent<HTMLSpanElement>) => {
    const g = geste.current!
    return { ...g.base, [code]: Math.max(50, Math.round(g.depart + e.clientX - g.x)) }
  }

  return (
    <span
      data-testid="poignee-colonne"
      role="separator"
      aria-orientation="vertical"
      title="Glisser pour élargir ou rétrécir · double-clic : largeurs d’origine"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={enfoncer}
      onPointerMove={(e) => { if (geste.current) col.poser(largeurA(e)) }}
      onPointerUp={(e) => {
        if (!geste.current) return
        col.garder(largeurA(e))
        geste.current = null
      }}
      onDoubleClick={(e) => { e.stopPropagation(); col.reinitialiser() }}
      className="absolute right-0 top-0 z-10 h-full w-2 cursor-col-resize select-none hover:bg-emerald-400/50"
    />
  )
}
