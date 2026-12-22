import { useSyncExternalStore } from 'react'
import { abonner, lireEtat, mettreAJour, plusTard } from '../lib/miseAJourSite'

/**
 * L'avis « Une mise à jour est disponible », en bas à gauche (voir
 * lib/miseAJourSite.ts). Rien ne s'affiche tant qu'il n'y a pas de
 * nouvelle version. Il ne bloque rien : on continue à travailler dessous.
 */
export default function AvisMiseAJour() {
  const etat = useSyncExternalStore(abonner, lireEtat, lireEtat)
  if (etat === 'rien') return null
  const enCours = etat === 'en-cours'
  return (
    <div
      id="pointage-maj-site"
      role="status"
      aria-live="polite"
      dir="ltr"
      className="avis-maj fixed bottom-20 left-4 z-[60] w-[320px] max-w-[calc(100vw-2rem)] rounded-2xl border border-emerald-400/40 bg-slate-900 ring-1 ring-black/20 p-4 text-slate-100 shadow-2xl md:bottom-5 md:left-5"
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-8 w-8 flex-none items-center justify-center rounded-lg bg-emerald-500/15">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v4h-4" fill="none" stroke="#34d399"
              strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[14.5px] font-semibold leading-snug">
            {enCours ? 'Mise à jour en cours…' : 'Une mise à jour est disponible'}
          </p>
          <p className="mt-1 text-[13px] leading-snug text-slate-400">
            {enCours
              ? 'Pointage redémarre dans un instant.'
              : 'Enregistrez votre saisie en cours, puis cliquez sur « Mettre à jour ». Pointage redémarre avec la dernière version.'}
          </p>
        </div>
      </div>
      {!enCours && (
        <div className="mt-3 flex justify-end gap-1.5">
          <button type="button" onClick={plusTard}
            className="rounded-lg px-3 py-2 text-[13px] font-semibold text-slate-400 hover:bg-slate-800 hover:text-slate-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400">
            Plus tard
          </button>
          <button type="button" onClick={() => { void mettreAJour() }}
            className="rounded-lg bg-emerald-600 px-3.5 py-2 text-[13px] font-semibold text-white hover:bg-emerald-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400">
            Mettre à jour
          </button>
        </div>
      )}
    </div>
  )
}
