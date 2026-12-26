import { Fragment, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import Cloche from './Cloche'
import ReglagesSuivent from './ReglagesSuivent'
import RechercheRapide from './RechercheRapide'
import { NavLink, Outlet, useParams, Link, useLocation } from 'react-router-dom'
import { useFichesSoumises } from '../lib/sonFiche'
import { useOption, useOptions } from '../lib/options'
import BarreHaut from './BarreHaut'
import { poserLook } from '../lib/look'
import { arreterArabe, demarrerArabe } from '../lib/traduction'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useInfosSocietes } from '../lib/infosSocietes'
import { titreFenetre } from '../lib/titreFenetre'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { usePeutPointer, useSociete } from '../lib/queries'
import { estAdministrateur, estAuDessus } from '../lib/roles'
import GardeFou from './GardeFou'
import Assistant from './Assistant'
import { BulleMenu, Nouveautes, VisiteGuidee } from './AidesEcran'
import { useSynchroInstantanee } from '../lib/synchro'
import { prechargerEcran } from '../lib/prechargement'
import BarreProgression from './BarreProgression'
import { viderAttente } from '../lib/envoiCases'
import {
  DRAPEAU_DERNIERES_DONNEES, effacerDernieresDonnees, garderDernieresDonnees, reprendreDernieresDonnees,
} from '../lib/dernieresDonnees'
import { Spinner } from './ui'
import type { UserRole } from '../lib/types'
import { rangerSelonOrdre, useReglages } from '../lib/reglages'

/**
 * La barre du bas d'un téléphone tient quatre entrées, pas dix. Les
 * onglets marqués `principal` y restent ; les autres se rangent derrière
 * « Plus », qui les montre tous — y compris les quatre, pour qu'on n'ait
 * jamais à se demander où chercher.
 */
const AU_PLUS_EN_BAS = 4

function roleLisible(role: string | null | undefined) {
  return role === 'owner' ? 'propriétaire'
    : role === 'dev' ? 'développeur'
    : role === 'admin' ? 'admin'
    : role === 'validator' ? 'utilisateur'
    : role === 'superviseur' ? 'superviseur'
    : role === 'paie' ? 'paie'
    : role === 'rh' ? 'personnel'
    : 'utilisateur'
}

export interface Onglet {
  to: string
  label: string
  /** Nom court pour la barre du bas, où la place manque. */
  court?: string
  icon: React.ReactNode
  /** Vrai si l'onglet a sa place dans la barre du bas. */
  principal?: boolean
}

const ICONS = {
  pointage: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
      <path d="M12 8v4l2.5 2.5M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
    </svg>
  ),
  sorties: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
    </svg>
  ),
  parametres: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9c.14.34.4.62.73.79" />
    </svg>
  ),
  fiches: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
      <path d="M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01" />
    </svg>
  ),
  notes: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8ZM14 2v6h6M8 13h8M8 17h5" />
    </svg>
  ),
  reglages: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
      <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" />
    </svg>
  ),
  paiements: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
      <path d="m9 11 3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
    </svg>
  ),
  sortis: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
    </svg>
  ),
  documents: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
      <path d="M9 12h6M9 16h6M9 8h2M8 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" />
    </svg>
  ),
  remplacants: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  ),
  employes: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
      <path d="M17 20h5v-1a4 4 0 0 0-4-4h-1M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm8 0a3 3 0 1 0-2-5.2M2 20v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1H2Z" />
    </svg>
  ),
  validation: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
      <path d="m9 12 2 2 4-4M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
    </svg>
  ),
  analytics: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
      <path d="M3 3v18h18M7 15l3-4 3 3 4-6" />
    </svg>
  ),
  users: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm13 10v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  ),
  paie: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
      <path d="M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
    </svg>
  ),
  bulletins: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6ZM14 2v6h6M8 13h8M8 17h5" />
    </svg>
  ),
  sites: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
      <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 1 1 16 0Z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  ),
  feries: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
      <path d="M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" />
      <path d="m9 16 2 2 4-4" />
    </svg>
  ),
  journal: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z" />
      <path d="M8 7h8M8 11h6" />
    </svg>
  ),
  conges: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
      <path d="M8 2v3m8-3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm4 8 2 2 4-4" />
    </svg>
  ),
  demandes: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
      <path d="M4 4h16v12H8l-4 4V4Zm4 5h8m-8 3h5" />
    </svg>
  ),
  entreprises: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
      <path d="M3 21h18M5 21V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v14M9 9h2m2 0h2M9 13h2m2 0h2M9 17h2m2 0h2" />
    </svg>
  ),
}

/**
 * LES ENTRÉES DU MENU, SELON LE RÔLE.
 *
 * Sortie du composant pour que l'écran des Réglages puisse en proposer
 * l'ordre : on ne range que ce que le compte voit déjà, et la
 * visibilité par rôle reste décidée ici, à un seul endroit.
 */
export function ongletsDuRole(
  companyId: string | undefined,
  role: UserRole | null | undefined,
  peutPointer: boolean,
): Onglet[] {
  const auDessus = estAuDessus(role)
  return (
    estAdministrateur(role)
      ? [
          { to: `/c/${companyId}/employes`, label: 'Employés', icon: ICONS.employes, principal: true },
          { to: `/c/${companyId}/sortie`, label: 'Sortie', icon: ICONS.sorties },
          // Les remplaçants sont partagés par toutes les sociétés : la
          // liste est la même d'où qu'on vienne.
          { to: `/c/${companyId}/remplacants`, label: 'Remplaçants', icon: ICONS.remplacants },
          { to: `/c/${companyId}/validation`, label: 'Pointage', icon: ICONS.validation, principal: true },
          { to: `/c/${companyId}/espace-superviseur`, label: 'Espace superviseur',
            court: 'Espace sup.', icon: ICONS.fiches },
          // « Validation de paiement » vit désormais DANS la Paie : on
          // la cochait le mois fini, depuis le même mois et les mêmes
          // filtres, et c'était une entrée de menu pour y revenir.
          { to: `/c/${companyId}/paie`, label: 'Paie', icon: ICONS.paie, principal: true },
          { to: `/c/${companyId}/bulletins`, label: 'Bulletins de paie', court: 'Bulletins',
            icon: ICONS.bulletins, principal: true },
          { to: `/c/${companyId}/sites`, label: 'Sites', icon: ICONS.sites },
          { to: `/c/${companyId}/fiches`, label: 'Fiche de pointage', court: 'Fiches',
            icon: ICONS.fiches },
          { to: `/c/${companyId}/conges`, label: 'Suivi des congés', court: 'Congés',
            icon: ICONS.conges },
          { to: `/c/${companyId}/demandes`, label: 'Demandes', icon: ICONS.demandes },
          { to: `/c/${companyId}/notes`, label: 'Notes', icon: ICONS.notes },
          { to: `/c/${companyId}/documents`, label: 'Documents RH',
            court: 'Documents', icon: ICONS.documents },
          { to: `/c/${companyId}/feries`, label: 'Jours fériés', icon: ICONS.feries },
          // Les trois écrans d'administration en une seule entrée.
          { to: `/c/${companyId}/gestion`, label: 'Gestion', icon: ICONS.users },
          ...(auDessus
            ? [{ to: `/c/${companyId}/journal`, label: 'Journal', icon: ICONS.journal }]
            : []),
          // Tout à droite, après le reste : ce qui règle le logiciel.
          { to: `/c/${companyId}/parametres`, label: 'Paramètres', icon: ICONS.parametres },
        ]
      : role === 'validator'
        ? [
            { to: `/c/${companyId}/employes`, label: 'Employés', icon: ICONS.employes, principal: true },
            { to: `/c/${companyId}/sortie`, label: 'Sortie', icon: ICONS.sorties },
            { to: `/c/${companyId}/remplacants`, label: 'Remplaçants', icon: ICONS.remplacants },
            { to: `/c/${companyId}/validation`, label: 'Pointage', icon: ICONS.validation, principal: true },
            { to: `/c/${companyId}/espace-superviseur`, label: 'Espace superviseur',
              court: 'Espace sup.', icon: ICONS.fiches },
            // Le bureau couvre la paie ; l'inverse n'est pas vrai.
            { to: `/c/${companyId}/paie`, label: 'Paie', icon: ICONS.paie, principal: true },
            { to: `/c/${companyId}/bulletins`, label: 'Bulletins de paie', court: 'Bulletins',
            icon: ICONS.bulletins, principal: true },
            { to: `/c/${companyId}/sites`, label: 'Sites', icon: ICONS.sites },
            { to: `/c/${companyId}/fiches`, label: 'Fiche de pointage', court: 'Fiches',
              icon: ICONS.fiches },
            { to: `/c/${companyId}/conges`, label: 'Suivi des congés', court: 'Congés',
              icon: ICONS.conges },
            { to: `/c/${companyId}/demandes`, label: 'Demandes', icon: ICONS.demandes },
            { to: `/c/${companyId}/notes`, label: 'Notes', icon: ICONS.notes },
            { to: `/c/${companyId}/documents`, label: 'Documents RH',
              court: 'Documents', icon: ICONS.documents },
          ]
        : role === 'rh'
          ? [
              { to: `/c/${companyId}/employes`, label: 'Employés', icon: ICONS.employes,
                principal: true },
              ...(peutPointer
                ? [{ to: `/c/${companyId}/validation`, label: 'Pointage',
                     icon: ICONS.validation, principal: true }]
                : []),
              { to: `/c/${companyId}/fiches`, label: 'Fiche de pointage', court: 'Fiches',
                icon: ICONS.fiches },
              { to: `/c/${companyId}/conges`, label: 'Suivi des congés', court: 'Congés',
                icon: ICONS.conges },
              { to: `/c/${companyId}/demandes`, label: 'Demandes', icon: ICONS.demandes },
              { to: `/c/${companyId}/notes`, label: 'Notes', icon: ICONS.notes },
              { to: `/c/${companyId}/documents`, label: 'Documents RH',
                court: 'Documents', icon: ICONS.documents },
            ]
          : role === 'paie'
            ? [
                { to: `/c/${companyId}/paie`, label: 'Paie', icon: ICONS.paie, principal: true },
                { to: `/c/${companyId}/bulletins`, label: 'Bulletins de paie', court: 'Bulletins',
            icon: ICONS.bulletins, principal: true },
                { to: `/c/${companyId}/conges`, label: 'Suivi des congés', court: 'Congés',
                  icon: ICONS.conges },
                { to: `/c/${companyId}/notes`, label: 'Notes', icon: ICONS.notes },
                { to: `/c/${companyId}/documents`, label: 'Documents RH',
                  court: 'Documents', icon: ICONS.documents },
              ]
            : [
                { to: `/c/${companyId}/pointage`, label: 'Pointage', icon: ICONS.pointage,
                  principal: true },
                { to: `/c/${companyId}/notes`, label: 'Notes', icon: ICONS.notes },
                { to: `/c/${companyId}/documents`, label: 'Documents RH',
                  court: 'Documents', icon: ICONS.documents },
              ]
  )
}

export default function Layout() {
  // La fiche légale des sociétés, chargée une fois pour tous les papiers.
  useInfosSocietes()
  const { companyId } = useParams()
  const fichesSoumises = useFichesSoumises(companyId)
  // TOUT LE LOGICIEL EN ARABE (option) : avec l'arabe choisi dans les
  // Réglages du poste, l'interface entière suit, pas seulement l'espace
  // superviseur. Les noms, montants et documents ne changent pas.
  const optArabe = useOption('opt_arabe_complet')
  // LE NOUVEAU LOOK (option) : toute l'apparence suit l'attribut posé
  // sur la page ; éteint, rien ne change.
  const nouveauLook = useOption('opt_nouveau_look')
  const { profile, signOut: deconnecter, sessionPerdue, reprendreSession, poste } = useAuth()
  // ASSISTANT 390 : avant de partir, les fiches et demandes encore ouvertes.
  const optAvantPartir = useOption('opt_asst_avant_partir')
  const optAssistant = useOption('opt_assistant')
  const avantPartir = optAvantPartir && optAssistant
  const signOut = async () => {
    if (avantPartir && companyId && estAdministrateur(profile?.role)) {
      const { resteAFaire } = await import('../lib/assistantPlus3')
      const l = await resteAFaire(companyId, new Date().toLocaleDateString('fr-CA', { timeZone: 'Africa/Casablanca' })).catch(() => [])
      if (l.length && !window.confirm(`Avant de partir, il reste :\n• ${l.join('\n• ')}\n\nSe déconnecter quand même ?`)) return
    }
    await deconnecter()
  }
  const { pathname } = useLocation()
  const [menu, setMenu] = useState(false)
  const [reglages, poserReglages] = useReglages()
  useEffect(() => {
    if (optArabe && reglages.langue === 'ar') { void demarrerArabe() }
    else arreterArabe()
  }, [optArabe, reglages.langue])
  useEffect(() => () => arreterArabe(), [])
  useEffect(() => { poserLook(nouveauLook) }, [nouveauLook])
  /* F5 RECHARGE LES DONNÉES (option, liste 4) : les chiffres de l'écran
     se relisent, sans recharger tout le logiciel ni perdre ce qui est
     ouvert. Ctrl+F5 garde son effet d'origine. */
  const optF5 = useOption('opt_f5_donnees')
  const qc = useQueryClient()
  useEffect(() => {
    if (!optF5) return
    const touche = (e: KeyboardEvent) => {
      if (e.key !== 'F5' || e.ctrlKey || e.metaKey || e.shiftKey) return
      e.preventDefault()
      void qc.invalidateQueries()
    }
    window.addEventListener('keydown', touche)
    return () => window.removeEventListener('keydown', touche)
  }, [optF5, qc])
  // LA TROISIÈME LISTE (BLOC 121) : chacune éteinte, rien ne change.
  useSynchroInstantanee(useOption('opt_synchro_instantanee'), profile?.user_id, {
    // LISTES 6 ET 7 (BLOC 135) : la synchro reste toujours active.
    legere: useOption('opt_synchro_legere'),
    reglages: useOption('opt_reglages_une_fois'),
    reprise: useOption('opt_synchro_reprise'),
  })
  const sansSauts = useOption('opt_chargement_sans_sauts')
  useEffect(() => {
    // 416 : lu par le Spinner, qui garde alors la place de la page.
    if (sansSauts) document.documentElement.dataset.sansSauts = 'oui'
    else delete document.documentElement.dataset.sansSauts
  }, [sansSauts])
  const prechargement = useOption('opt_prechargement_menu')
  // 334 : lu par la mise à jour obligatoire (lib/miseAJourSite.ts), hors de React.
  const cacheNettoye = useOption('opt_cache_nettoye')
  useEffect(() => {
    if (cacheNettoye) localStorage.setItem('pointage-cache-nettoye', 'oui')
    else localStorage.removeItem('pointage-cache-nettoye')
  }, [cacheNettoye])
  // 415 : les dernières données du compte, reprises à l'ouverture puis gardées.
  const dernieres = useOption('opt_dernieres_donnees')
  const { data: optionsLues } = useOptions()
  const reprises = useRef(false)
  useLayoutEffect(() => {
    if (reprises.current || !profile?.user_id) return
    reprises.current = true
    if (localStorage.getItem(DRAPEAU_DERNIERES_DONNEES) === 'oui') reprendreDernieresDonnees(qc, profile.user_id)
  }, [profile?.user_id, qc])
  useEffect(() => {
    if (!optionsLues) return
    if (!dernieres || !profile?.user_id) {
      localStorage.removeItem(DRAPEAU_DERNIERES_DONNEES)
      effacerDernieresDonnees()
      return
    }
    localStorage.setItem(DRAPEAU_DERNIERES_DONNEES, 'oui')
    const uid = profile.user_id
    const garder = () => garderDernieresDonnees(qc, uid)
    const cache = () => { if (document.visibilityState === 'hidden') garder() }
    const t = window.setInterval(garder, 20_000)
    document.addEventListener('visibilitychange', cache)
    window.addEventListener('pagehide', garder)
    return () => {
      window.clearInterval(t)
      document.removeEventListener('visibilitychange', cache)
      window.removeEventListener('pagehide', garder)
    }
  }, [dernieres, optionsLues, profile?.user_id, qc])
  const barreProgression = useOption('opt_barre_progression')
  // 333 : au retour d'internet, les cases changées hors ligne partent, même grille fermée.
  const reprise = useOption('opt_reprise_coupure')
  const groupes = useOption('opt_clics_groupes')
  useEffect(() => {
    if (!reprise || !profile?.user_id) return
    const uid = profile.user_id
    const partir = () => { void viderAttente(qc, uid, groupes) }
    partir()
    window.addEventListener('online', partir)
    return () => window.removeEventListener('online', partir)
  }, [reprise, groupes, profile?.user_id, qc])
  const chargementModerne = useOption('opt_chargement_moderne')
  useEffect(() => {
    // Lu par le Spinner, qui sert partout, même hors de ce cadre.
    if (chargementModerne) document.documentElement.dataset.chargement = 'moderne'
    else delete document.documentElement.dataset.chargement
  }, [chargementModerne])
  /* LE MENU PAR FAMILLES (option, liste 2). Avant, les familles ne
     venaient qu'avec le nouveau look, et seulement si le poste gardait
     l'ordre d'origine du menu : un poste où l'on avait rangé le menu à
     la main (Réglages) ou replié le panneau restait sans elles. Allumée,
     chaque poste les a, l'ordre choisi gardé dans chaque famille. */
  const menuCategories = useOption('opt_menu_categories')
  const nomsMenu = useOption('opt_noms_menu')
  const nouveautes = useOption('opt_nouveautes')
  const visiteGuidee = useOption('opt_visite_guidee')
  const [bulle, setBulle] = useState<{ texte: string; top: number } | null>(null)
  /* LE PANNEAU REPLIÉ. Sur un écran de treize pouces, le tableau du
     pointage se lit à l'étroit et les soixante pixels du menu
     comptent. Le choix tient au poste, pas au compte : le même
     utilisateur n'a pas le même écran au bureau et chez lui. */
  const replie = reglages.menuReplie === true

  const { data: company } = useSociete(companyId)

  // LE TITRE DE LA FENÊTRE EST CELUI DE LA SOCIÉTÉ OÙ L'ON TRAVAILLE.
  // Il annonçait « Groupe Triple A » partout : avec douze sociétés et
  // trois onglets ouverts, on ne savait plus laquelle on regardait.
  // Forme voulue (AYOUB, 21 déc.) : « Pointage » à la connexion, puis
  // « Pointage - Société » une fois la société choisie. Le titre commence
  // toujours par « Pointage », le nom de l'application installée : ainsi
  // la fenêtre de l'application ne le répète pas devant.
  useEffect(() => {
    document.title = titreFenetre(company?.name)
    return () => { document.title = titreFenetre() }
  }, [company?.name])
  // Les sections confiées à ce compte. Sans réponse — ou sans aucune
  // ligne en base — tout reste ouvert, comme avant ce réglage.
  const { data: sections } = useQuery({
    queryKey: ['mes-sections'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('mes_sections')
      if (error) throw error
      const m = new Map<string, boolean>()
      for (const s of (data ?? []) as { code: string; ouverte: boolean }[]) {
        m.set(s.code, s.ouverte)
      }
      return m
    },
  })
  // Le personnel ne pointe que les sociétés qu'on lui a confiées :
  // ailleurs, l'onglet ne lui est pas montré du tout.
  const { data: peutPointer } = usePeutPointer(companyId)

  // L'ordre voulu sur ce poste. Ce qui n'y figure pas garde sa place.
  const tabs: Onglet[] = rangerSelonOrdre(
    ongletsDuRole(companyId, profile?.role, Boolean(peutPointer)),
    (t) => t.to.split('/').pop() ?? '', reglages.ordreMenu)

  /** La section d'un onglet, d'après son adresse. */
  const sectionDe = (to: string) => to.split('/').pop() ?? ''
  const CORRESPONDANCE: Record<string, string> = {
    employes: 'employes', remplacants: 'remplacants',
    validation: 'pointage', pointage: 'pointage', paie: 'paie',
    bulletins: 'bulletins', sites: 'sites', fiches: 'fiches', notes: 'notes',
    documents: 'documents_rh',
    // Une section regroupée porte UNE permission : c'est l'entrée de
    // menu qu'on ouvre ou qu'on ferme, pas chacune de ses fenêtres.
    // Les anciennes adresses y mènent par redirection, et prennent donc
    // la même permission.
    sortie: 'sorties', sorties: 'sorties', sortis: 'sorties',
    'espace-superviseur': 'espace_superviseur',
    superviseurs: 'espace_superviseur',
    'fiches-superviseurs': 'espace_superviseur',
    'propositions-salaire': 'espace_superviseur',
    gestion: 'gestion', utilisateurs: 'gestion',
    reglages: 'parametres',
    entreprises: 'gestion', analytics: 'gestion',
    // « Validation de paiement » est une fenêtre de la Paie.
    paiements: 'paie',
  }
  const onglets = tabs.filter((t) => {
    const code = CORRESPONDANCE[sectionDe(t.to)]
    return !code || (sections?.get(code) ?? true)
  })

  const enBas = onglets.length <= AU_PLUS_EN_BAS + 1
    ? onglets
    : onglets.filter((t) => t.principal).slice(0, AU_PLUS_EN_BAS)
  const dansLeMenu = onglets.filter((t) => !enBas.includes(t))
  // « Plus » s'allume quand c'est derrière lui que se trouve la page ouverte.
  const ailleurs = dansLeMenu.some((t) => pathname.startsWith(t.to))

  const pastille = (tab: Onglet) =>
    fichesSoumises > 0 && tab.to.endsWith('/espace-superviseur') ? fichesSoumises : 0
  const navItem = (tab: Onglet) => (
    <NavLink
      key={tab.to}
      to={tab.to}
      title={replie && !nomsMenu ? tab.label : undefined}
      onMouseEnter={(replie && nomsMenu) || prechargement ? (e) => {
        // 414 : l'écran se prépare pendant que la souris est sur la ligne.
        if (prechargement) prechargerEcran(tab.to)
        if (!(replie && nomsMenu)) return
        const r = e.currentTarget.getBoundingClientRect()
        setBulle({ texte: tab.label, top: r.top + r.height / 2 })
      } : undefined}
      onMouseLeave={replie && nomsMenu ? () => setBulle(null) : undefined}
      className={({ isActive }) =>
        `nl-nav ${isActive ? 'nl-actif' : ''} flex items-center gap-3 rounded-xl py-2.5 text-sm font-medium transition ${
          replie ? 'justify-center px-2' : 'px-3'
        } ${
          isActive
            ? 'bg-emerald-600 text-white'
            : 'text-slate-300 hover:bg-slate-800 hover:text-white'
        }`
      }
    >
      <span className="relative">
        {tab.icon}
        {/* SON À L'ARRIVÉE D'UNE FICHE (option) : le compteur des fiches à vérifier. */}
        {pastille(tab) > 0 && (
          <span className="absolute -right-2 -top-2 min-w-[18px] rounded-full bg-amber-500 px-1 text-center text-[10px] font-bold leading-[18px] text-white ring-2 ring-slate-900">
            {pastille(tab)}
          </span>
        )}
      </span>
      {/* REPLIÉ, IL NE RESTE QUE L'ICÔNE — et l'intitulé passe dans
          l'infobulle, sinon on cherche la bonne icône au hasard. */}
      {!replie && <span>{tab.label}</span>}
    </NavLink>
  )

  return (
    <div className="flex min-h-screen">
      {barreProgression && <BarreProgression />}
      {/* Sidebar (desktop) */}
      <aside className={`nl-sidebar fixed inset-y-0 left-0 z-20 hidden flex-col bg-slate-900 p-4 transition-[width] duration-200 md:flex ${
        replie ? 'w-[4.5rem]' : 'w-60'
      }`}>
        <Link to="/" className={`mb-8 flex items-center gap-3 px-1 ${replie ? 'justify-center' : ''}`}>
          {nouveauLook ? <LogoNouveau /> : <svg viewBox="0 0 64 64" className="h-8 w-8 shrink-0">
            <rect width="64" height="64" rx="14" fill="#1e293b" />
            <path
              d="M18 34 L28 44 L47 22"
              fill="none"
              stroke="#34d399"
              strokeWidth="7"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>}
          {!replie && (
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">{company?.name ?? '…'}</p>
              <p className="text-xs text-slate-400">Pointage</p>
            </div>
          )}
        </Link>
        <nav className="flex flex-1 flex-col gap-1 overflow-y-auto">
          {menuCategories
            ? parFamilles(tabs).map(({ famille, entrees }, i) => (
                <Fragment key={famille}>
                  {replie
                    ? i > 0 && <hr className="mx-2 my-1 border-slate-800" />
                    : <p className="nl-groupe px-3 pb-1 pt-3 text-[10px] font-semibold uppercase tracking-wider text-slate-500">{famille}</p>}
                  {entrees.map(navItem)}
                </Fragment>
              ))
            : nouveauLook && !replie && reglages.ordreMenu.length === 0
            ? tabs.map((tab, i) => {
                // Le nouveau look range le menu en familles, avec un petit
                // titre. Seulement dans l'ordre d'origine : un ordre choisi
                // à la main ne se laisse pas couper en familles.
                const g = groupeDe(tab.to), avant = i > 0 ? groupeDe(tabs[i - 1].to) : null
                return (
                  <Fragment key={tab.to}>
                    {g !== avant && <p className="nl-groupe">{g}</p>}
                    {navItem(tab)}
                  </Fragment>
                )
              })
            : tabs.map(navItem)}
        </nav>
        <div className="border-t border-slate-800 pt-3">
          {/* LA CLOCHE DES ALERTES (option). Éteinte, rien ne s'affiche. */}
          {!nouveauLook && (
            <div className={`mb-1 flex ${replie ? 'justify-center' : 'px-1'}`}>
              <Cloche companyId={companyId} />
            </div>
          )}
          <Nouveautes actif={nouveautes} userId={profile?.user_id} replie={replie} />
          {/* REPLIER / DÉPLIER. Au-dessus du nom, là où l'on cherche
              déjà quand on veut se déconnecter. */}
          <button
            onClick={() => poserReglages({ menuReplie: !replie })}
            title={replie ? 'Agrandir le panneau' : 'Réduire le panneau'}
            aria-label={replie ? 'Agrandir le panneau' : 'Réduire le panneau'}
            className={`mb-2 flex w-full items-center gap-2 rounded-xl py-2 text-sm font-medium text-slate-400 hover:bg-slate-800 hover:text-white ${
              replie ? 'justify-center px-2' : 'px-3'
            }`}
          >
            <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0" fill="currentColor">
              <path d={replie
                ? 'M7.3 4.3a1 1 0 0 1 1.4 0l5 5a1 1 0 0 1 0 1.4l-5 5a1 1 0 1 1-1.4-1.4L11.6 10 7.3 5.7a1 1 0 0 1 0-1.4z'
                : 'M12.7 4.3a1 1 0 0 0-1.4 0l-5 5a1 1 0 0 0 0 1.4l5 5a1 1 0 0 0 1.4-1.4L8.4 10l4.3-4.3a1 1 0 0 0 0-1.4z'} />
            </svg>
            {!replie && <span>Réduire le panneau</span>}
          </button>

          {!replie && nouveauLook && (
            <div className="nl-compte flex items-center gap-2.5 rounded-xl px-2 py-2">
              <span className="nl-avatar flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white">
                {initiales(profile?.full_name || profile?.username)}
              </span>
              <div className="min-w-0 flex-1 leading-tight">
                <p className="truncate text-sm font-medium text-white">{profile?.full_name || profile?.username}</p>
                <p className="text-[11px] text-slate-400">{roleLisible(profile?.role)}</p>
              </div>
              <button
                onClick={signOut}
                title="Déconnexion"
                aria-label="Déconnexion"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor">
                  <path d="M3 3h7v2H5v10h5v2H3V3zm9.3 3.3 1.4-1.4 4 4a1 1 0 0 1 0 1.4l-4 4-1.4-1.4L14.6 11H8V9h6.6l-2.3-2.7z" />
                </svg>
              </button>
            </div>
          )}
          {!replie && !nouveauLook && (
            <p className="truncate px-1 text-xs text-slate-400">
              {profile?.full_name || profile?.username}
              <span className="ml-1 text-slate-500">({roleLisible(profile?.role)})</span>
            </p>
          )}
          {!(nouveauLook && !replie) && <button
            onClick={signOut}
            title={replie ? 'Déconnexion' : undefined}
            className={`mt-2 w-full rounded-xl py-2 text-sm font-medium text-slate-300 hover:bg-slate-800 hover:text-white ${
              replie ? 'flex justify-center px-2' : 'px-3 text-left'
            }`}
          >
            {replie ? (
              <svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor">
                <path d="M3 3h7v2H5v10h5v2H3V3zm9.3 3.3 1.4-1.4 4 4a1 1 0 0 1 0 1.4l-4 4-1.4-1.4L14.6 11H8V9h6.6l-2.3-2.7z" />
              </svg>
            ) : 'Déconnexion'}
          </button>}
        </div>
      </aside>

      {/* Top bar (mobile) */}
      <header className="fixed inset-x-0 top-0 z-20 flex h-14 items-center justify-between bg-slate-900 px-4 md:hidden">
        <Link to="/" className="flex items-center gap-2">
          <svg viewBox="0 0 64 64" className="h-7 w-7">
            <rect width="64" height="64" rx="14" fill="#1e293b" />
            <path
              d="M18 34 L28 44 L47 22"
              fill="none"
              stroke="#34d399"
              strokeWidth="7"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="max-w-[50vw] truncate text-sm font-semibold text-white">
            {company?.name ?? 'Pointage'}
          </span>
        </Link>
        <div className="flex items-center gap-2">
          <Cloche companyId={companyId} />
          <button onClick={signOut} className="text-sm font-medium text-slate-300">
            Déconnexion
          </button>
        </div>
      </header>
      {/* Ctrl+F : la recherche d'un agent (option). Éteinte, Ctrl+F reste
          celui du navigateur. */}
      <RechercheRapide companyId={companyId} />

      {/* Barre du bas (téléphone) */}
      <nav className="fixed inset-x-0 bottom-0 z-20 flex border-t border-slate-800 bg-slate-900 pb-[env(safe-area-inset-bottom)] md:hidden">
        {enBas.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            className={({ isActive }) =>
              `flex flex-1 flex-col items-center justify-center gap-1 py-2 text-[11px] font-medium leading-tight ${
                isActive ? 'text-emerald-400' : 'text-slate-400'
              }`
            }
          >
            {tab.icon}
            <span className="text-center">{tab.court ?? tab.label}</span>
          </NavLink>
        ))}
        {dansLeMenu.length > 0 && (
          <button
            onClick={() => setMenu(true)}
            className={`flex flex-1 flex-col items-center justify-center gap-1 py-2 text-[11px] font-medium leading-tight ${
              ailleurs ? 'text-emerald-400' : 'text-slate-400'
            }`}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
              <path d="M4 6h16M4 12h16M4 18h16" />
            </svg>
            <span>Plus</span>
          </button>
        )}
      </nav>

      {/* Ce que « Plus » ouvre : tous les onglets, et le compte. */}
      {menu && (
        <div
          className="fixed inset-0 z-30 flex items-end bg-black/50 md:hidden"
          onClick={() => setMenu(false)}
        >
          <div
            className="max-h-[85vh] w-full overflow-y-auto rounded-t-2xl bg-slate-900 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-700" />
            <nav className="flex flex-col gap-1" onClick={() => setMenu(false)}>
              {tabs.map(navItem)}
            </nav>
            <p className="mt-3 border-t border-slate-800 px-1 pt-3 text-xs text-slate-400">
              {profile?.full_name || profile?.username}
              <span className="ml-1 text-slate-500">({roleLisible(profile?.role)})</span>
            </p>
          </div>
        </div>
      )}

      <main className={`nl-main min-w-0 flex-1 px-4 pb-24 pt-18 md:px-8 md:pb-10 md:pt-8 transition-[margin] duration-200 ${
        replie ? 'md:ml-[4.5rem]' : 'md:ml-60'
      }`}>
        {nouveauLook && (
          <BarreHaut
            societe={company?.name}
            ecran={onglets.find((t) => pathname.startsWith(t.to))?.label}
            nom={profile?.full_name || profile?.username || ''}
            role={roleLisible(profile?.role)}
            companyId={companyId}
          />
        )}
        {sessionPerdue && <BandeauSession onReprendre={reprendreSession} />}
        {poste && !poste.autorise && <BandeauPoste mode={poste.mode} />}
        {/* CHAQUE ÉCRAN DANS SON FILET.
            Une panne de rendu ne doit jamais blanchir l'application : le
            menu, le bandeau de session et la navigation restent là, et
            l'on repart ailleurs d'un clic. La clé sur le chemin remet le
            filet à zéro en changeant d'écran — sans elle, une page
            tombée garderait son message sur la suivante. */}
        <GardeFou nom="cet écran" key={pathname}>
          <Suspense fallback={<Spinner />}>
            <Outlet />
          </Suspense>
        </GardeFou>
      </main>
      {replie && nomsMenu && <BulleMenu bulle={bulle} />}
      <Assistant companyId={companyId} />
      <ReglagesSuivent />
      <VisiteGuidee actif={visiteGuidee} userId={profile?.user_id} />
    </div>
  )
}

/**
 * LA SESSION A LÂCHÉ, LA PAGE RESTE.
 *
 * Avant, un renouvellement manqué déconnectait : l'écran de paie se
 * refermait au milieu d'une saisie et le travail était perdu. Ce bandeau
 * dit ce qui se passe et laisse reprendre la main, sans rien effacer.
 */
function BandeauSession({ onReprendre }: { onReprendre: () => Promise<boolean> }) {
  const [enCours, setEnCours] = useState(false)
  const [echoue, setEchoue] = useState(false)

  const reprendre = async () => {
    setEnCours(true)
    setEchoue(false)
    const ok = await onReprendre()
    setEnCours(false)
    if (!ok) setEchoue(true)
  }

  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3">
      <span className="min-w-0 flex-1 text-sm text-amber-900">
        <strong>Connexion interrompue.</strong> Ce qui est à l’écran n’est pas perdu :
        reprenez la main, puis enregistrez de nouveau.
        {echoue && ' Toujours rien — vérifiez le réseau, puis réessayez.'}
      </span>
      <button
        onClick={reprendre}
        disabled={enCours}
        className="shrink-0 rounded-lg bg-amber-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
      >
        {enCours ? '…' : 'Reprendre la main'}
      </button>
    </div>
  )
}

/**
 * CE POSTE N'EST PAS ENCORE AUTORISÉ.
 *
 * En mode « signaler », c'est un simple avertissement : le travail
 * continue, et l'administrateur voit le poste apparaître dans ses
 * paramètres. En mode « bloquer », la base refuse les écritures — on le
 * dit ici plutôt que de laisser découvrir le refus au premier clic.
 */
function BandeauPoste({ mode }: { mode: string }) {
  const bloque = mode === 'bloquer'
  return (
    <div className={`mb-4 rounded-xl border px-4 py-3 ${
      bloque ? 'border-red-300 bg-red-50' : 'border-amber-300 bg-amber-50'
    }`}>
      <p className={`text-sm ${bloque ? 'text-red-900' : 'text-amber-900'}`}>
        <strong>Ce poste n’est pas encore autorisé pour votre compte.</strong>{' '}
        {bloque
          ? 'Vous pouvez consulter, mais rien ne sera enregistré tant que '
            + 'l’administrateur ne l’aura pas autorisé.'
          : 'Il a été signalé à l’administrateur ; vous pouvez continuer à travailler.'}
      </p>
    </div>
  )
}

/** Les initiales du compte, pour la pastille du nouveau look. */
function initiales(nom: string | null | undefined) {
  return (nom ?? '').split(/\s+/).filter(Boolean).slice(0, 2)
    .map((m) => m[0]?.toUpperCase() ?? '').join('') || '?'
}

/** Le logo du nouveau look : la même coche, sur un carré en dégradé. */
function LogoNouveau() {
  return (
    <svg viewBox="0 0 64 64" className="h-9 w-9 shrink-0 drop-shadow">
      <defs>
        <linearGradient id="nl-logo" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#34d399" />
          <stop offset="1" stopColor="#0d9488" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#nl-logo)" />
      <path d="M18 34 L28 44 L47 22" fill="none" stroke="#fff" strokeWidth="7"
        strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** Les entrées rangées par famille, dans l'ordre où chaque famille
    apparaît ; l'ordre choisi sur le poste est gardé dans chacune. */
function parFamilles<T extends { to: string }>(tabs: T[]) {
  const familles: { famille: string; entrees: T[] }[] = []
  for (const t of tabs) {
    const f = groupeDe(t.to)
    const g = familles.find((x) => x.famille === f)
    if (g) g.entrees.push(t)
    else familles.push({ famille: f, entrees: [t] })
  }
  return familles
}

/** La famille d'une entrée du menu, pour les petits titres du nouveau look. */
function groupeDe(to: string): string {
  const cle = to.split('/').pop() ?? ''
  if (['employes', 'sortie', 'remplacants'].includes(cle)) return 'Personnel'
  if (['validation', 'pointage', 'espace-superviseur', 'paie', 'bulletins'].includes(cle)) return 'Pointage et paie'
  if (['sites', 'fiches', 'conges', 'demandes', 'notes', 'documents', 'feries'].includes(cle)) return 'Suivi'
  return 'Administration'
}
