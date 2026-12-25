import { inscrireConnexion } from '../lib/poste'
import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { supabase, supabaseConfigured, usernameToEmail } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { ErrorNote } from '../components/ui'
import { useMotsDuPoste } from '../lib/langue'
import { refusTraduit } from '../lib/mots'
import { useQuery } from '@tanstack/react-query'

export default function LoginPage() {
  const { session } = useAuth()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  /* LA LANGUE VIENT DU POSTE, pas du compte : on ne sait pas encore
     qui entre. Le choix fait ici est gardé pour la fois suivante. */
  const t = useMotsDuPoste()
  /* MOT DE PASSE OUBLIÉ (option, liste 4) : avant toute session, la base
     dit seulement si l'option est allumée. */
  const oublieOuvert = useQuery({
    queryKey: ['mot-de-passe-oublie-ouvert'],
    enabled: supabaseConfigured,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('mot_de_passe_oublie_ouvert')
      return !error && data === true
    },
  })
  const blocageOuvert = useQuery({
    queryKey: ['blocage-essais-ouvert'],
    enabled: supabaseConfigured,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('option_allumee', { p_cle: 'opt_blocage_essais' })
      return !error && data === true
    },
  })
  const [oubli, setOubli] = useState<'ferme' | 'ouvert' | 'envoye'>('ferme')
  const [oubliErreur, setOubliErreur] = useState<string | null>(null)
  const demanderNouveau = async () => {
    setOubliErreur(null)
    const { error } = await supabase.rpc('demander_mot_de_passe', { p_identifiant: username })
    if (error) setOubliErreur(refusTraduit(error.message, t.langue))
    else setOubli('envoye')
  }

  if (session) return <Navigate to="/" replace />

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    const { error } = await supabase.auth.signInWithPassword({
      email: usernameToEmail(username),
      password,
    })
    setSubmitting(false)
    // LE REGISTRE S'ÉCRIT APRÈS COUP, et son échec n'empêche rien :
    // une panne d'écriture ne doit jamais barrer la porte à quelqu'un
    // qui a donné le bon mot de passe.
    if (!error) void inscrireConnexion()
    /* COMPTE BLOQUÉ APRÈS 5 ESSAIS (option, liste 5) : la base compte les
       mauvais mots de passe (rien si l'option est éteinte) et remet le
       compteur à zéro à la bonne connexion. Rien ne barre la porte ici. */
    if (!error) void supabase.rpc('essai_reussi').then(() => { /* rien */ })
    else if (error.message === 'Invalid login credentials') {
      void supabase.rpc('compter_essai_rate', { p_identifiant: username }).then(() => { /* rien */ })
    }
    if (error) {
      const bloque = /banned/i.test(error.message) && blocageOuvert.data
      setError(
        error.message === 'Invalid login credentials'
          ? t('identifiantsFaux')
          : bloque ? t('compteBloque')
          : `${t('erreurConnexion')} : ${error.message}`,
      )
    }
  }

  return (
    <div
      dir={t.rtl ? 'rtl' : 'ltr'}
      className="nl-connexion flex min-h-screen items-center justify-center bg-slate-900 px-4"
    >
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500/10 ring-1 ring-emerald-500/30">
            <svg viewBox="0 0 64 64" className="h-9 w-9">
              <path
                d="M18 34 L28 44 L47 22"
                fill="none"
                stroke="#34d399"
                strokeWidth="7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <h1 className="text-2xl font-semibold text-white">{t('titreConnexion')}</h1>
          <p className="mt-1 text-sm text-slate-400">{t('sousTitreConnexion')}</p>
        </div>

        <form
          onSubmit={onSubmit}
          className="nl-carte-connexion space-y-4 rounded-2xl bg-white p-6 shadow-xl shadow-black/20"
        >
          {!supabaseConfigured && (
            <ErrorNote>
              Supabase n'est pas configuré. Copiez <code>.env.example</code> vers{' '}
              <code>.env</code> et remplissez les valeurs.
            </ErrorNote>
          )}
          <div>
            <label htmlFor="username" className="mb-1 block text-sm font-medium text-slate-700">
              {t('nomUtilisateur')}
            </label>
            <input
              id="username"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              placeholder="ex. agent1"
            />
          </div>
          <div>
            <label htmlFor="password" className="mb-1 block text-sm font-medium text-slate-700">
              {t('motDePasse')}
            </label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              placeholder="••••••••"
            />
          </div>
          {error && <ErrorNote>{error}</ErrorNote>}
          <button
            type="submit"
            disabled={submitting || !supabaseConfigured}
            className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
          >
            {submitting ? t('connexionEnCours') : t('seConnecter')}
          </button>
          {oublieOuvert.data && (oubli === 'ferme' ? (
            <button type="button" onClick={() => setOubli('ouvert')}
              className="block w-full text-center text-sm text-slate-500 underline decoration-dotted underline-offset-4 hover:text-slate-800">
              {t('motDePasseOublie')}
            </button>
          ) : oubli === 'ouvert' ? (
            <div className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600" data-testid="mot-de-passe-oublie">
              <p>{t('mdpOublieAide')}</p>
              {oubliErreur && <p className="mt-2 text-red-700">{oubliErreur}</p>}
              <button type="button" disabled={!username.trim()} onClick={() => void demanderNouveau()}
                className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold text-slate-800 disabled:opacity-50">
                {t('envoyerDemande')}
              </button>
            </div>
          ) : (
            <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{t('mdpDemandeEnvoyee')}</p>
          ))}
        </form>

        {/* DEUX MOTS SOUS LE FORMULAIRE. Le superviseur qui ne lit pas
            le français doit pouvoir changer de langue AVANT d'entrer :
            sinon il reste devant une porte qu'il ne sait pas lire. */}
        <button
          type="button"
          onClick={t.basculer}
          className="mx-auto mt-6 block text-sm text-slate-400 underline decoration-dotted underline-offset-4 hover:text-slate-200"
        >
          {t.langue === 'ar' ? 'Français' : 'العربية'}
        </button>
      </div>
    </div>
  )
}
