import { useOption } from '../lib/options'
import Cloche from './Cloche'

/**
 * LA BARRE DU HAUT DU NOUVEAU LOOK (option « Nouveau look »).
 *
 * Sur ordinateur seulement : où l'on est (société › écran), la
 * recherche d'un agent, la date du jour, la cloche et le compte. Elle
 * reste collée en haut quand la page défile. Rien n'y est nouveau : ce
 * sont les mêmes commandes, rassemblées là où l'œil les cherche.
 */
export default function BarreHaut({
  societe, ecran, nom, role, companyId,
}: {
  societe: string | undefined
  ecran: string | undefined
  nom: string
  role: string
  companyId: string | undefined
}) {
  const recherche = useOption('opt_recherche_rapide')
  const aujourdhui = new Date().toLocaleDateString('fr-FR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  })
  const initiales = nom.split(/\s+/).filter(Boolean).slice(0, 2)
    .map((m) => m[0]?.toUpperCase() ?? '').join('') || '?'

  // La recherche existante s'ouvre avec Ctrl+F : le bouton envoie la
  // même touche, pour n'avoir qu'une seule recherche à entretenir.
  const ouvrirRecherche = () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, bubbles: true }))
  }

  return (
    <div className="nl-barre-haut sticky top-0 z-10 -mx-8 -mt-8 mb-6 hidden items-center gap-4 px-8 py-3 md:flex">
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] text-slate-500">
          <span>{societe ?? '…'}</span>
          {ecran && (
            <>
              <span className="mx-1.5 text-slate-300">/</span>
              <span className="font-medium text-slate-900">{ecran}</span>
            </>
          )}
        </p>
      </div>
      {recherche && companyId && (
        <button
          type="button"
          onClick={ouvrirRecherche}
          className="nl-recherche flex w-72 items-center gap-2 rounded-lg px-3 py-1.5 text-left text-sm text-slate-400"
        >
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4 shrink-0">
            <circle cx="9" cy="9" r="6" /><path d="m14 14 3.5 3.5" strokeLinecap="round" />
          </svg>
          <span className="flex-1 truncate">Rechercher un agent…</span>
          <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 text-[11px] font-medium text-slate-500">Ctrl F</kbd>
        </button>
      )}
      <p className="hidden whitespace-nowrap text-[13px] capitalize text-slate-500 lg:block">{aujourdhui}</p>
      <div className="nl-cloche-haut"><Cloche companyId={companyId} sombre={false} /></div>
      <div className="flex items-center gap-2.5 border-l border-slate-200 pl-4">
        <span className="nl-avatar flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold text-white">
          {initiales}
        </span>
        <div className="leading-tight">
          <p className="max-w-[10rem] truncate text-sm font-medium text-slate-900">{nom}</p>
          <p className="text-[11px] text-slate-500">{role}</p>
        </div>
      </div>
    </div>
  )
}
