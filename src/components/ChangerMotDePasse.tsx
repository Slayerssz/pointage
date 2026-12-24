import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { useMots } from '../lib/langue'
import { useOption } from '../lib/options'

/**
 * CHANGER SON PROPRE MOT DE PASSE (option, liste 4).
 *
 * Chacun le sien, depuis son compte : il fallait jusqu'ici demander à
 * l'administrateur. Le nouveau mot de passe part au service de
 * connexion et ne passe par aucune table du logiciel.
 */
export default function ChangerMotDePasse({ grand }: { grand?: boolean }) {
  const actif = useOption('opt_changer_mot_de_passe')
  const t = useMots()
  const [ouvert, setOuvert] = useState(false)
  const [mdp, setMdp] = useState('')
  const [encore, setEncore] = useState('')
  const [erreur, setErreur] = useState<string | null>(null)
  const [fait, setFait] = useState(false)
  const [envoi, setEnvoi] = useState(false)
  if (!actif) return null

  const valider = async (e: FormEvent) => {
    e.preventDefault()
    setErreur(null)
    if (mdp.length < 8) { setErreur(t('mdpTropCourt')); return }
    if (mdp !== encore) { setErreur(t('mdpDifferents')); return }
    setEnvoi(true)
    const { error } = await supabase.auth.updateUser({ password: mdp })
    setEnvoi(false)
    if (error) { setErreur(error.message); return }
    setMdp(''); setEncore(''); setOuvert(false); setFait(true)
  }

  const champ = `w-full rounded-xl border border-slate-300 px-3 text-sm ${grand ? 'min-h-11' : 'py-2'}`
  return (
    <div className="mb-4 rounded-2xl border border-slate-200 bg-white p-4" data-testid="changer-mot-de-passe">
      <button type="button" onClick={() => { setOuvert((v) => !v); setFait(false) }}
        className="text-sm font-semibold text-slate-900 underline decoration-dotted underline-offset-4">
        {t('changerMotDePasse')}
      </button>
      {fait && <p className="mt-2 text-sm text-emerald-700">{t('fait')}</p>}
      {ouvert && (
        <form onSubmit={valider} className="mt-3 space-y-2">
          <input type="password" autoComplete="new-password" value={mdp} onChange={(e) => setMdp(e.target.value)}
                 placeholder={t('nouveauMotDePasse')} aria-label={t('nouveauMotDePasse')} className={champ} />
          <input type="password" autoComplete="new-password" value={encore} onChange={(e) => setEncore(e.target.value)}
                 placeholder={t('retaperMotDePasse')} aria-label={t('retaperMotDePasse')} className={champ} />
          {erreur && <p className="text-sm text-red-700">{erreur}</p>}
          <button disabled={envoi}
            className={`rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white disabled:opacity-50 ${grand ? 'min-h-11 w-full' : 'py-2'}`}>
            {envoi ? '…' : t('changerMotDePasse')}
          </button>
        </form>
      )}
    </div>
  )
}
