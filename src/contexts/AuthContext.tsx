import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { effacerDernieresDonnees } from '../lib/dernieresDonnees'
import { useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { EVENEMENT_SESSION_PERDUE, supabase } from '../lib/supabase'
import { descriptionNavigateur, empreintePoste } from '../lib/poste'
import type { Profile } from '../lib/types'
import { useOption } from '../lib/options'

/** Ce que la base répond quand le poste s'annonce. */
export interface EtatPoste {
  autorise: boolean
  connu: boolean
  mode: string
}

interface AuthState {
  session: Session | null
  profile: Profile | null
  loading: boolean
  /** Le poste d'où l'on travaille, une fois annoncé. */
  poste: EtatPoste | null
  /** La session n'a pas pu être renouvelée : on prévient sans fermer. */
  sessionPerdue: boolean
  /** Réessayer de renouveler, depuis le bandeau. */
  reprendreSession: () => Promise<boolean>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthState>({
  session: null,
  profile: null,
  loading: true,
  poste: null,
  sessionPerdue: false,
  reprendreSession: async () => false,
  signOut: async () => {},
})

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [sessionPerdue, setSessionPerdue] = useState(false)
  const [poste, setPoste] = useState<EtatPoste | null>(null)
  const qc = useQueryClient()
  // Le compte en place. On s'en souvient pour savoir qu'on en change.
  const compteEnPlace = useRef<string | null>(null)

  // La session perdue ne ferme plus la page : un bandeau le dit, et ce
  // qui est saisi reste à l'écran le temps de reprendre la main.
  useEffect(() => {
    const perdue = () => setSessionPerdue(true)
    window.addEventListener(EVENEMENT_SESSION_PERDUE, perdue)
    return () => window.removeEventListener(EVENEMENT_SESSION_PERDUE, perdue)
  }, [])

  const reprendreSession = async () => {
    const { data, error } = await supabase.auth.refreshSession()
    if (!error && data.session) {
      setSession(data.session)
      setSessionPerdue(false)
      return true
    }
    return false
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      if (!data.session) setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      // CHANGER DE COMPTE VIDE TOUT CE QUI A ÉTÉ LU.
      //
      // Les réponses sont gardées en cache par clé de requête, et ces
      // clés ne portent pas le nom de l'utilisateur : « les sociétés »,
      // « les sites », « peut-pointer ». En se connectant sous un autre
      // compte, on retrouvait donc les sociétés du précédent — il
      // fallait fermer l'application pour s'en défaire.
      const nouveau = s?.user?.id ?? null
      if (nouveau !== compteEnPlace.current) {
        compteEnPlace.current = nouveau
        qc.clear()
        setProfile(null)
        // Le profil du nouveau compte arrive : on attend, plutôt que de
        // montrer un instant « Profil introuvable ».
        if (nouveau) setLoading(true)
      }
      setSession(s)
      if (s) setSessionPerdue(false)
      if (!s) {
        setProfile(null)
        setLoading(false)
      }
    })

    // L'ordinateur s'est mis en veille, l'onglet revient : si le jeton est
    // mort ou sur le point de l'être, on le renouvelle avant que quelqu'un
    // ne clique — plutôt que de laisser la première requête échouer.
    const auRetour = async () => {
      if (document.visibilityState !== 'visible') return
      /* LE JETON D'ABORD, LES RELECTURES ENSUITE. Les deux partaient
         ensemble : les relectures emportaient le jeton mort de la
         veille, la base répondait par un refus, et un message rouge
         paraissait « de temps en temps » avant que tout ne rentre dans
         l'ordre. On attend désormais le jeton neuf. */
      try {
        const { data } = await supabase.auth.getSession()
        const s = data.session
        if (!s) return
        const expireDans = (s.expires_at ?? 0) * 1000 - Date.now()
        if (expireDans < 5 * 60_000) await supabase.auth.refreshSession()
      } catch { /* le réseau reviendra : la reprise des requêtes s'en charge */ }
      // Les droits changent sans qu'on soit prévenu : un administrateur
      // ajoute ou retire une société pendant qu'on travaille. On relit
      // donc ce qui en dépend en revenant sur la page, plutôt que de
      // laisser l'écran croire ce qu'il savait ce matin.
      for (const cle of ['companies', 'societes', 'societes-toutes', 'acces-societes',
                         'peut-pointer', 'societe', 'mes-sections', 'mode-postes']) {
        qc.invalidateQueries({ queryKey: [cle] })
      }
    }
    const surRetour = () => { void auRetour() }
    document.addEventListener('visibilitychange', surRetour)
    window.addEventListener('focus', surRetour)
    return () => {
      sub.subscription.unsubscribe()
      document.removeEventListener('visibilitychange', surRetour)
      window.removeEventListener('focus', surRetour)
    }
  }, [])

  // LE POSTE S'ANNONCE À CHAQUE OUVERTURE DE SESSION. Le premier poste
  // d'un compte est autorisé d'office ; les suivants attendent la
  // décision de l'administrateur.
  /* LE COMPTE, ET NON LA SESSION. Le jeton se renouvelle toutes les
     heures et la session change alors d'objet : on relisait le profil
     à chaque fois, l'application repassait sur « Chargement… » et
     démontait tout ce qui était ouvert — la grille du pointage
     comprise. Seul un CHANGEMENT DE COMPTE doit tout relire. */
  const compteId = session?.user?.id ?? null

  useEffect(() => {
    if (!compteId) { setPoste(null); return }
    let annule = false
    supabase
      .rpc('annoncer_poste', {
        p_empreinte: empreintePoste(),
        p_navigateur: descriptionNavigateur(),
      })
      .then(({ data, error }) => {
        if (annule || error) return
        const ligne = Array.isArray(data) ? data[0] : data
        if (ligne) setPoste(ligne as EtatPoste)
      })
    return () => { annule = true }
  }, [compteId])

  /* DÉCONNEXION À DISTANCE (option, liste 5) : le poste demande à la base,
     à l'ouverture puis chaque minute et au retour sur la fenêtre, si
     l'administrateur a fermé sa session. Si oui, il se déconnecte. */
  const optDeconnexion = useOption('opt_deconnexion_distance')
  useEffect(() => {
    if (!compteId || !optDeconnexion) return
    let fini = false
    const verifier = () => {
      void supabase.rpc('poste_a_deconnecter', { p_empreinte: empreintePoste() })
        .then(({ data }) => { if (!fini && data === true) void supabase.auth.signOut() })
    }
    verifier()
    const id = window.setInterval(verifier, 60_000)
    window.addEventListener('focus', verifier)
    return () => { fini = true; window.clearInterval(id); window.removeEventListener('focus', verifier) }
  }, [compteId, optDeconnexion])

  useEffect(() => {
    if (!compteId) {
      compteEnPlace.current = null
      return
    }
    compteEnPlace.current = compteId
    let cancelled = false
    setLoading(true)
    supabase
      .from('profiles')
      .select('user_id, username, full_name, role')
      .eq('user_id', compteId)
      .single()
      .then(({ data }) => {
        if (cancelled) return
        setProfile((data as Profile) ?? null)
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [compteId])

  const signOut = async () => {
    // DERNIÈRES DONNÉES (option, liste 7) : rien n'en reste après la déconnexion.
    effacerDernieresDonnees()
    await supabase.auth.signOut()
  }

  return (
    <AuthContext.Provider
      value={{ session, profile, loading, poste, sessionPerdue, reprendreSession, signOut }}
    >
      {children}
    </AuthContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  return useContext(AuthContext)
}
