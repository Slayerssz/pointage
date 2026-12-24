import { useEffect, useState, type ReactNode } from 'react'

/**
 * LES CONFIRMATIONS AU STYLE DU LOGICIEL (option, liste 4).
 *
 * La petite fenêtre grise du navigateur (« window.confirm ») ne se
 * traduit pas et ne ressemble à rien du logiciel. `confirmer()` pose la
 * même question dans une fenêtre propre et rend la réponse comme une
 * promesse. L'hôte est posé une fois, à la racine de l'application.
 *
 * Option éteinte : `demanderConfirmation` rappelle window.confirm,
 * exactement comme avant.
 */
export interface OptionsConfirmation {
  titre?: string
  /** Le texte du bouton qui dit oui. */
  ok?: string
  /** Rouge pour un geste qui retire quelque chose. */
  danger?: boolean
  /** Arabe : sinon on suit le sens de lecture de la page. */
  arabe?: boolean
  /** Ce qui se lit sous le titre, quand une phrase ne suffit pas. */
  contenu?: ReactNode
}
interface Demande extends OptionsConfirmation { message: string; resoudre: (oui: boolean) => void }

let poser: ((d: Demande) => void) | null = null

export function confirmer(message: string, o: OptionsConfirmation = {}): Promise<boolean> {
  if (!poser) return Promise.resolve(window.confirm(message))
  return new Promise((resoudre) => poser!({ ...o, message, resoudre }))
}

/** La fenêtre propre si l'option est allumée, sinon celle du navigateur. */
export function demanderConfirmation(actif: boolean, message: string, o?: OptionsConfirmation) {
  return actif ? confirmer(message, o) : Promise.resolve(window.confirm(message))
}

export default function HoteConfirmation() {
  const [d, setD] = useState<Demande | null>(null)
  useEffect(() => {
    // Une nouvelle question remplace l'ancienne, qui reçoit « non ».
    poser = (n) => setD((avant) => { avant?.resoudre(false); return n })
    return () => { poser = null }
  }, [])
  const fin = (oui: boolean) => { if (!d) return; d.resoudre(oui); setD(null) }
  useEffect(() => {
    if (!d) return
    const touche = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); fin(false) }
    }
    document.addEventListener('keydown', touche)
    return () => document.removeEventListener('keydown', touche)
  })
  if (!d) return null
  const ar = d.arabe ?? document.documentElement.dir === 'rtl'

  return (
    <div className="modale fixed inset-0 z-[90] flex items-center justify-center bg-black/40 p-4"
         onClick={() => fin(false)} dir={ar ? 'rtl' : 'ltr'} data-testid="confirmation">
      <div role="alertdialog" aria-modal="true"
           className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl"
           onClick={(e) => e.stopPropagation()}>
        {d.titre && <h2 className="mb-2 text-base font-semibold text-slate-900">{d.titre}</h2>}
        {d.contenu}
        <p className="text-sm whitespace-pre-line text-slate-600">{d.message}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={() => fin(false)}
                  className="min-h-10 rounded-xl border border-slate-300 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">
            {ar ? 'إلغاء' : 'Annuler'}
          </button>
          <button type="button" autoFocus onClick={() => fin(true)}
                  className={`min-h-10 rounded-xl px-4 text-sm font-semibold text-white ${
                    d.danger ? 'bg-red-600 hover:bg-red-700' : 'bg-emerald-600 hover:bg-emerald-700'}`}>
            {d.ok ?? (ar ? 'تأكيد' : 'Confirmer')}
          </button>
        </div>
      </div>
    </div>
  )
}
