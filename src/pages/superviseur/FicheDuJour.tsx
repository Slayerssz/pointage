import { useMots } from '../../lib/langue'
import { refusTraduit } from '../../lib/mots'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { formatDateFr } from '../../lib/dates'
import { messageErreur } from '../../lib/erreurBase'
import {
  COULEUR_STATUT, heureEnvoi, useAujourdhui, useMesPermissions,
  type StatutFiche,
} from '../../lib/superviseur'
import { ErrorNote, Spinner } from '../../components/ui'
import { usePhotoProfil } from '../../lib/documents'
import PhotoAgrandie from '../../components/PhotoAgrandie'
import { useOption } from '../../lib/options'
import { confirmer } from '../../components/Confirmation'
import { useAuth } from '../../contexts/AuthContext'
import AgentsLibres from '../../components/AgentsLibres'
import {
  ajouterALaFile, envoyerLaFile, estErreurReseau, jourDeCasablancaLocal, lireFile,
  type SaisieEnAttente,
} from '../../lib/fileHorsLigne'

/**
 * LA PHOTO RONDE DE L'AGENT. Le visage entier : la photo d'identité
 * est en hauteur, on la cale donc par le haut — centrée, elle coupait
 * le front et le menton. Sans photo, les initiales.
 */
function PhotoRonde({ chemin, nom }: { chemin: string | null | undefined; nom: string }) {
  const { data: url } = usePhotoProfil(chemin)
  const t = useMots()
  const initiales = nom.split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join('')
  // Un toucher sur la photo l'ouvre en grand ; sans photo, rien à agrandir.
  return (
    <PhotoAgrandie url={url} nom={nom} fermerLabel={t('fermer')}>
      <span className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-100 text-sm font-semibold text-slate-500 ring-2 ring-white shadow-sm">
        {url
          ? <img src={url} alt="" loading="lazy" className="h-full w-full object-cover object-top" />
          : initiales}
      </span>
    </PhotoAgrandie>
  )
}

/**
 * LA FICHE DU JOUR — CE QUI REMPLACE LE PAPIER.
 *
 * Une ligne par agent, deux gros boutons : Présent, Absent. Le reste
 * des lettres — malade, congé, repos — est derrière « Plus », parce
 * qu'on s'en sert dix fois moins souvent et qu'un écran de téléphone
 * n'a pas de place à gaspiller.
 *
 * CHAQUE TAPE PART TOUT DE SUITE EN BASE. Il n'y a pas de bouton
 * « enregistrer » à oublier, pas de brouillon perdu si le téléphone
 * s'éteint. Le réseau tombe au mauvais moment : la ligne le dit, et
 * l'on retape.
 *
 * ON NE SOUMET PAS UNE FICHE À MOITIÉ FAITE : une case vide veut dire
 * « pas encore pointé », et celui qui la relira dans un mois y verrait
 * une absence.
 */
const PRINCIPAUX = [
  { code: 'X', cle: 'present', libelle: 'Présent', couleur: 'bg-emerald-600 text-white' },
  /* « AJ » est le CODE ; « A » n'est que le symbole imprimé sur la
     feuille. Les confondre faisait refuser la saisie par la base. */
  { code: 'AJ', cle: 'absent', libelle: 'Absent', couleur: 'bg-red-600 text-white' },
]
const AUTRES = [
  { code: 'R', libelle: 'Repos' },
  { code: 'M', libelle: 'Malade' },
  { code: 'C', libelle: 'Congé' },
  { code: 'XX', libelle: 'Double garde' },
  /* La demi-garde (X05) et la garde et demie (X15) ne se proposent plus
     à personne (21 déc. 2026) ; la base les refuse aussi (BLOC 117). */
  { code: 'RT', libelle: 'Repos travaillé' },
  { code: 'XF', libelle: 'Férié travaillé' },
]

interface LigneFiche {
  fiche_id: string | null
  statut: StatutFiche
  motif_retour: string | null
  verrouillee: boolean
  employee_id: string
  nom_prenom: string
  matricule: number | null
  qualification: string | null
  type_garde: string | null
  remarque: string | null
  remplace_par: string | null
  ligne_id: string | null
}

export default function FicheDuJour() {
  const t = useMots()
  const { siteId } = useParams()
  const naviguer = useNavigate()
  const qc = useQueryClient()
  const { session } = useAuth()
  const compte = session?.user?.id ?? ''
  // BLOC 104 — trois options, éteintes par défaut : rien ne change alors.
  const optionHorsLigne = useOption('opt_pointage_hors_ligne')
  const optionPosition = useOption('opt_pointage_position')
  const optionRemplacement = useOption('opt_remplacement_absent')
  // LA QUATRIÈME LISTE (BLOC 132) — chacune éteinte, rien ne change.
  const optNonPointesHaut = useOption('opt_non_pointes_haut')
  const optRecap = useOption('opt_recap_envoi')
  const optVibration = useOption('opt_vibration_envoi')
  const optRecherche = useOption('opt_recherche_fiche_jour')
  const optBrouillon = useOption('opt_brouillon_telephone')
  const optDernierSite = useOption('opt_dernier_site')
  // LA CINQUIÈME LISTE (BLOC 134) — chacune éteinte, rien ne change.
  const optFrequents = useOption('opt_remplacants_frequents')
  const optChercheRemp = useOption('opt_recherche_remplacant')
  const optArrivee = useOption('opt_arrivee_remplacant')
  const [chercheRemp, setChercheRemp] = useState('')
  const { data: jourServeur, error: erreurJour } = useAujourdhui()
  /* SANS RÉSEAU, LE JOUR SE CALCULE SUR LE TÉLÉPHONE — à l'heure de
     Casablanca, comme le serveur l'aurait dit. */
  const jour = jourServeur
    ?? (optionHorsLigne && erreurJour && estErreurReseau(erreurJour)
      ? jourDeCasablancaLocal() : undefined)
  const { data: permissions } = useMesPermissions()

  const ferie = useQuery({
    queryKey: ['ferie-du-jour', jour],
    enabled: Boolean(jour),
    queryFn: async () => {
      const [a, m] = String(jour).split('-').map(Number)
      const { data, error } = await supabase.rpc('feries_du_mois', { p_annee: a, p_mois: m })
      if (error) throw error
      const f = ((data ?? []) as { jour: string; nom: string }[])
        .find((x) => String(x.jour).slice(0, 10) === jour)
      return f?.nom ?? null
    },
  })
  const [recherche, setRecherche] = useState('')
  const [plus, setPlus] = useState<string | null>(null)
  /* LA REMARQUE EN COURS (option « Brouillon gardé ») : ce qu'on tapait
     revient si l'appli s'est fermée avant « OK ». */
  const cleRemarque = `remarque-en-cours:${compte}:${siteId}:${jour}`
  const remarqueGardee = (() => {
    if (!optBrouillon) return null
    try { return JSON.parse(localStorage.getItem(cleRemarque) ?? 'null') as { employee: string; texte: string } | null }
    catch { return null }
  })()
  const [remarqueDe, setRemarqueDe] = useState<string | null>(null)
  useEffect(() => {
    if (remarqueGardee && remarqueDe === null) setRemarqueDe(remarqueGardee.employee)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [optBrouillon, cleRemarque])
  useEffect(() => {
    if (optDernierSite && siteId && compte) localStorage.setItem(`dernier-site:${compte}`, siteId)
  }, [optDernierSite, siteId, compte])
  const [demandeDe, setDemandeDe] = useState<string | null>(null)
  const [salaireDe, setSalaireDe] = useState<string | null>(null)
  const [remplaceDe, setRemplaceDe] = useState<string | null>(null)

  /* LA FICHE GARDÉE SUR LE TÉLÉPHONE (option hors ligne) : la dernière
     lue avec du réseau. Le réseau tombe, elle reste à l'écran. */
  const cleCache = `fiche-hors-ligne:${compte}:${siteId}:${jour}`
  const garderCopie = optionHorsLigne || optBrouillon
  const fiche = useQuery({
    queryKey: ['fiche-du-jour', siteId, jour],
    enabled: Boolean(siteId && jour),
    retry: optionHorsLigne ? 0 : undefined,
    /* LE BROUILLON GARDÉ (option) : l'appli rouverte montre aussitôt la
       fiche telle qu'on l'avait laissée, le temps que le serveur réponde. */
    placeholderData: () => {
      if (!optBrouillon) return undefined
      try {
        const garde = localStorage.getItem(cleCache)
        return garde ? (JSON.parse(garde) as LigneFiche[]) : undefined
      } catch { return undefined }
    },
    queryFn: async (): Promise<LigneFiche[]> => {
      const { data, error } = await supabase.rpc('fiche_du_jour', {
        p_site: siteId, p_jour: jour,
      })
      if (error) {
        if (optionHorsLigne && estErreurReseau(error)) {
          const garde = localStorage.getItem(cleCache)
          if (garde) return JSON.parse(garde) as LigneFiche[]
        }
        throw error
      }
      if (garderCopie) {
        try { localStorage.setItem(cleCache, JSON.stringify(data ?? [])) } catch { /* plein */ }
      }
      return (data ?? []) as LigneFiche[]
    },
  })

  /* LES SAISIES QUI ATTENDENT LE RÉSEAU s'affichent déjà sur la fiche :
     le superviseur voit ce qu'il a tapé, pas ce que le serveur savait. */
  const [file, setFile] = useState<SaisieEnAttente[]>(() => (compte ? lireFile(compte) : []))
  const enAttente = useMemo(() => file.filter((f) => f.site === siteId && f.jour === jour),
    [file, siteId, jour])
  const lignes = useMemo(() => {
    const base = fiche.data ?? []
    if (enAttente.length === 0) return base
    return base.map((l) => {
      const f = enAttente.find((x) => x.employee === l.employee_id)
      return f ? { ...l, type_garde: f.type, remarque: f.remarque ?? l.remarque } : l
    })
  }, [fiche.data, enAttente])
  const entete = lignes[0]

  // Les photos des agents de la fiche, d'un seul aller-retour.
  const idsAgents = lignes.map((l) => l.employee_id).filter(Boolean)
  const photos = useQuery({
    queryKey: ['photos-fiche', siteId, idsAgents.length],
    enabled: idsAgents.length > 0,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('employees')
        .select('id, photo_path').in('id', idsAgents)
      if (error) return new Map<string, string | null>()
      return new Map((data ?? []).map((e: { id: string; photo_path: string | null }) =>
        [e.id, e.photo_path] as const))
    },
  })
  const statut: StatutFiche = entete?.statut ?? 'non_commencee'
  const fige = statut === 'soumise' || statut === 'verifiee' || Boolean(entete?.verrouillee)

  const pointes = lignes.filter((l) => l.type_garde).length
  // « AJ » est le code de l'absence ; « A » n'en est que le symbole
  // imprimé. Compter sur le symbole donnait zéro absent, toujours.
  const presents = lignes.filter((l) => l.type_garde && l.type_garde !== 'AJ'
    && l.type_garde !== 'R').length
  const absents = lignes.filter((l) => l.type_garde === 'AJ').length
  const reste = lignes.length - pointes

  /** Envoyer une saisie : ouvrir la fiche du jour, puis poser la lettre. */
  const envoyerSaisie = useCallback(async (
    site: string, leJour: string, employee: string, type: string, remarque: string | null,
  ) => {
    const { data: fid, error: e1 } = await supabase.rpc('ouvrir_fiche', {
      p_site: site, p_jour: leJour,
    })
    if (e1) throw e1
    const { error } = await supabase.rpc('fiche_saisir', {
      p_fiche: fid, p_employee: employee, p_remplacant: null,
      p_type: type, p_remarque: remarque,
    })
    if (error) throw error
  }, [])

  const mettreEnFile = (employee: string, type: string, remarque?: string) => {
    ajouterALaFile(compte, { site: siteId!, jour: jour!, employee, type,
                             remarque: remarque ?? null })
    setFile(lireFile(compte))
  }

  const saisir = useMutation({
    mutationFn: async (
      { employee, type, remarque }: { employee: string; type: string; remarque?: string },
    ): Promise<'envoyee' | 'en_file'> => {
      // Sans réseau, et l'option allumée : la saisie attend sur le téléphone.
      if (optionHorsLigne && typeof navigator !== 'undefined' && navigator.onLine === false) {
        mettreEnFile(employee, type, remarque)
        return 'en_file'
      }
      try {
        await envoyerSaisie(siteId!, jour!, employee, type, remarque ?? null)
        return 'envoyee'
      } catch (e) {
        if (optionHorsLigne && estErreurReseau(e)) {
          mettreEnFile(employee, type, remarque)
          return 'en_file'
        }
        throw e
      }
    },
    onSuccess: (r) => {
      if (r === 'envoyee') {
        qc.invalidateQueries({ queryKey: ['fiche-du-jour', siteId, jour] })
        noterPosition()
      }
    },
  })

  /* LA FILE PART DÈS QUE LE RÉSEAU REVIENT : au retour de la connexion,
     à l'ouverture de la fiche, et toutes les vingt secondes tant qu'il
     reste quelque chose à envoyer. */
  const [refusees, setRefusees] = useState<{ nom: string; motif: string }[]>([])
  const envoiEnCours = useRef(false)
  const viderLaFile = useCallback(async () => {
    if (!optionHorsLigne || !compte || envoiEnCours.current) return
    if (lireFile(compte).length === 0) return
    envoiEnCours.current = true
    try {
      const r = await envoyerLaFile(compte,
        (x) => envoyerSaisie(x.site, x.jour, x.employee, x.type, x.remarque))
      setFile(lireFile(compte))
      if (r.refusees.length > 0) {
        setRefusees((avant) => [...avant, ...r.refusees.map((x) => ({
          nom: (fiche.data ?? []).find((l) => l.employee_id === x.saisie.employee)?.nom_prenom
            ?? '—',
          motif: x.motif,
        }))])
      }
      if (r.envoyees > 0 || r.refusees.length > 0) {
        void qc.invalidateQueries({ queryKey: ['fiche-du-jour'] })
      }
    } finally {
      envoiEnCours.current = false
    }
  }, [optionHorsLigne, compte, envoyerSaisie, qc, fiche.data])

  useEffect(() => {
    if (!optionHorsLigne) return
    void viderLaFile()
    const enLigne = () => { void viderLaFile() }
    window.addEventListener('online', enLigne)
    const minuteur = window.setInterval(() => {
      if (lireFile(compte).length > 0) void viderLaFile()
    }, 20_000)
    return () => {
      window.removeEventListener('online', enLigne)
      window.clearInterval(minuteur)
    }
  }, [optionHorsLigne, compte, viderLaFile])

  /* LA POSITION DU TÉLÉPHONE (option « Pointage avec position »). Notée
     à l'ouverture de la fiche et avec les saisies, au plus une fois
     toutes les cinq minutes. Elle ne bloque rien : refusée, la saisie
     part quand même. */
  const [position, setPosition] = useState<'notee' | 'refusee' | null>(null)
  const dernierePosition = useRef(0)
  const noterPosition = useCallback(() => {
    if (!optionPosition || !siteId || !jour) return
    if (typeof navigator === 'undefined' || !navigator.geolocation) return
    if (Date.now() - dernierePosition.current < 5 * 60_000) return
    dernierePosition.current = Date.now()
    navigator.geolocation.getCurrentPosition(
      (p) => {
        void supabase.rpc('noter_position', {
          p_site: siteId, p_jour: jour,
          p_latitude: p.coords.latitude, p_longitude: p.coords.longitude,
          p_precision: p.coords.accuracy ?? null,
        }).then(({ error }) => { if (!error) setPosition('notee') })
      },
      () => setPosition('refusee'),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    )
  }, [optionPosition, siteId, jour])
  useEffect(() => { noterPosition() }, [noterPosition])
  const [libresDe, setLibresDe] = useState<string | null>(null)

  const soumettre = useMutation({
    mutationFn: async () => {
      if (!entete?.fiche_id) throw new Error('Rien n’a encore été saisi.')
      const { error } = await supabase.rpc('fiche_soumettre', { p_fiche: entete.fiche_id })
      if (error) throw error
    },
    onSuccess: () => {
      // VIBRATION À L'ENVOI (option) : la fiche est bien partie.
      if (optVibration) navigator.vibrate?.(200)
      qc.invalidateQueries({ queryKey: ['fiche-du-jour', siteId, jour] })
      qc.invalidateQueries({ queryKey: ['superviseur-etat-fiches'] })
    },
  })

  /* « TOUT MARQUER PRÉSENT » — fermé par défaut, et pour cause : c'est
     le geste qui permet de remplir une fiche sans regarder le site. La
     base ne touche que les agents PAS ENCORE pointés : un choix déjà
     fait n'est jamais écrasé. */
  const toutPresent = useMutation({
    mutationFn: async () => {
      const { data: fid, error: e1 } = await supabase.rpc('ouvrir_fiche', {
        p_site: siteId, p_jour: jour,
      })
      if (e1) throw e1
      const { error } = await supabase.rpc('fiche_tout_present', {
        p_fiche: fid, p_type: 'X',
      })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['fiche-du-jour', siteId, jour] }),
  })

  /* Les jokers du groupe, pour la liste déroulante. Chargés seulement
     quand on ouvre le petit formulaire : un superviseur qui ne remplace
     personne n'a pas à payer cette requête à chaque fiche. */
  const jokers = useQuery({
    queryKey: ['remplacants-disponibles'],
    enabled: remplaceDe !== null,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('remplacants_disponibles')
      if (error) throw error
      return (data ?? []) as { id: string; nom_prenom: string }[]
    },
  })
  /* LES PLUS APPELÉS EN TÊTE, ET LA RECHERCHE PAR NOM OU TÉLÉPHONE
     (options, liste 5) : leurs téléphones et leurs appels des six mois. */
  const appels = useQuery({
    queryKey: ['remplacants-appels'],
    enabled: remplaceDe !== null && (optFrequents || optChercheRemp),
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('remplacants_appels')
      if (error) return new Map<string, { telephone: string | null; appels: number }>()
      return new Map(((data ?? []) as { id: string; telephone: string | null; appels: number }[])
        .map((r) => [r.id, r]))
    },
  })
  const chiffres = (v: string) => v.replace(/\D/g, '')
  const jokersVus = (jokers.data ?? [])
    .filter((j) => {
      const q = chercheRemp.trim().toLowerCase()
      if (!optChercheRemp || !q) return true
      const tel = appels.data?.get(j.id)?.telephone ?? ''
      return j.nom_prenom.toLowerCase().includes(q) || (chiffres(q) !== '' && chiffres(tel).includes(chiffres(q)))
    })
    .sort((a, b) => !optFrequents ? 0 : (appels.data?.get(b.id)?.appels ?? 0) - (appels.data?.get(a.id)?.appels ?? 0))
  /* ARRIVÉE DU REMPLAÇANT (option, liste 5) : l'heure confirmée par ligne. */
  const arrivees = useQuery({
    queryKey: ['arrivees-remplacants', siteId, jour],
    enabled: optArrivee && Boolean(siteId && jour),
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('arrivees_remplacants_jour', {
        p_company: null, p_site: siteId, p_jour: jour })
      if (error) return new Map<string, string>()
      return new Map(((data ?? []) as { employee_id: string; arrive_le: string }[]).map((a) => [a.employee_id, a.arrive_le]))
    },
  })
  const confirmerArrivee = useMutation({
    mutationFn: async (employee: string) => {
      const { error } = await supabase.rpc('confirmer_arrivee_remplacant', {
        p_site: siteId, p_jour: jour, p_employee: employee })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['arrivees-remplacants', siteId, jour] }),
  })

  /* DIRE QUI TIENT LE POSTE. Le remplacement s'inscrit sur la ligne de
     l'agent absent — c'est elle que la vérification relit pour poser le
     remplacement dans le pointage officiel. */
  const remplacer = useMutation({
    mutationFn: async (
      { employee, remplacant }: { employee: string; remplacant: string | null },
    ) => {
      const { data: fid, error: e1 } = await supabase.rpc('ouvrir_fiche', {
        p_site: siteId, p_jour: jour,
      })
      if (e1) throw e1
      /* Pas de lettre : on ne touche PAS à celle de l'absent. C'est
         lui qu'on remplace — le marquer présent le ferait payer en
         plus du joker qui est venu à sa place. */
      const { error } = await supabase.rpc('fiche_remplacer', {
        p_fiche: fid, p_employee: employee, p_remplacant: remplacant,
        p_type: null, p_remarque: null,
      })
      if (error) throw error
    },
    onSuccess: () => {
      setRemplaceDe(null)
      qc.invalidateQueries({ queryKey: ['fiche-du-jour', siteId, jour] })
    },
  })

  /* ANNULER UNE SAISIE. La base remet la case à « non pointé » — et
     refuse si la fiche est déjà partie, car on ne retouche pas ce que
     le bureau est en train de relire. */
  const annuler = useMutation({
    mutationFn: async ({ employee, garderRemarque }:
      { employee: string; garderRemarque: boolean }) => {
      if (!entete?.fiche_id) return
      const { error } = await supabase.rpc('fiche_annuler_saisie', {
        p_fiche: entete.fiche_id, p_employee: employee,
        p_garder_remarque: garderRemarque,
      })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['fiche-du-jour', siteId, jour] }),
  })

  const demanderSortie = useMutation({
    mutationFn: async (
      { employee, motif, remplacant }:
      { employee: string; motif: string; remplacant: string },
    ) => {
      const { error } = await supabase.rpc('demander_sortie', {
        p_employee: employee, p_date_sortie: jour, p_motif: motif,
        p_remplacant_employee: remplacant, p_remplacant_id: null,
      })
      if (error) throw error
    },
    onSuccess: () => { setDemandeDe(null); qc.invalidateQueries({ queryKey: ['mes-demandes-sortie'] }) },
  })

  const proposerSalaire = useMutation({
    mutationFn: async (
      { employee, montant, motif }: { employee: string; montant: number; motif: string },
    ) => {
      const { error } = await supabase.rpc('proposer_salaire', {
        p_montant: montant, p_employee: employee, p_remplacant: null,
        p_motif: motif, p_du: null, p_site: null,
      })
      if (error) throw error
    },
    onSuccess: () => { setSalaireDe(null); qc.invalidateQueries({ queryKey: ['mes-propositions-salaire'] }) },
  })

  const q = recherche.trim().toLowerCase()
  const visibles = useMemo(() => {
    /* RECHERCHE (option) : sans accents, chaque mot où qu'il soit. */
    const net = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    const mots = net(q).split(/\s+/).filter(Boolean)
    const trouvees = lignes.filter((l) => !q || (optRecherche
      ? mots.every((m) => net(`${l.nom_prenom} ${l.matricule ?? ''}`).includes(m))
      : l.nom_prenom.toLowerCase().includes(q) || String(l.matricule ?? '').includes(q)))
    // PAS ENCORE POINTÉS EN HAUT (option) : l'ordre de chacun est gardé.
    return optNonPointesHaut
      ? [...trouvees].sort((a, b) => Number(Boolean(a.type_garde)) - Number(Boolean(b.type_garde)))
      : trouvees
  }, [lignes, q, optRecherche, optNonPointesHaut])

  const peut = (cle: string) => permissions?.[cle] !== false

  return (
    <div className="pb-28">
      {/* LE JOUR FÉRIÉ, s'il y en a un. Sur un téléphone il n'y a pas de
          survol : on l'écrit en toutes lettres plutôt que de cacher le
          nom derrière un geste que personne ne devinera. */}
      {ferie.data && (
        <p className="mb-2 rounded-lg border-2 border-violet-300 bg-violet-50 px-3 py-2 text-sm font-medium text-violet-900">
          {ferie.data} — jour férié. Cela ne change rien au pointage : marquez la
          journée comme d’habitude.
        </p>
      )}

      <header className="mb-3">
        <button
          onClick={() => naviguer('/superviseur/accueil')}
          className="mb-2 text-sm font-medium text-slate-500"
        >
          ← {t('mesSites')}
        </button>
        <div className="flex items-start gap-2">
          <h1 className="min-w-0 flex-1 truncate text-lg font-semibold text-slate-900">
            {jour ? formatDateFr(jour) : '…'}
          </h1>
          <span className={`shrink-0 rounded-lg px-2 py-1 text-xs font-semibold ${
            COULEUR_STATUT[statut]
          }`}>
            {t(statut)}
          </span>
        </div>
      </header>

      {statut === 'retournee' && entete?.motif_retour && (
        <div className="mb-3 rounded-xl border border-red-200 bg-red-50 p-3">
          <p className="text-sm font-semibold text-red-900">{t('ficheRetournee')}</p>
          <p className="mt-0.5 text-sm text-red-800">{entete.motif_retour}</p>
        </div>
      )}

      {/* Les trois comptes, collés en haut : on les lit sans réfléchir. */}
      <div className="sticky top-0 z-10 -mx-4 mb-3 grid grid-cols-3 gap-px border-y border-slate-200 bg-slate-200 px-0">
        {[[t('presents'), presents, 'text-emerald-700'],
          [t('absents'), absents, 'text-red-700'],
          [t('nonPointes'), reste, reste > 0 ? 'text-amber-700' : 'text-slate-400']]
          .map(([libelle, n, couleur]) => (
          <div key={String(libelle)} className="bg-white px-2 py-2 text-center">
            <span className={`block text-xl font-semibold tabular-nums ${couleur}`}>{n}</span>
            <span className="block text-[11px] text-slate-500">{libelle}</span>
          </div>
        ))}
      </div>

      {optRecherche ? (
        <div className="mb-3">
          <div className="relative">
            <input
              type="search"
              value={recherche}
              onChange={(e) => setRecherche(e.target.value)}
              placeholder={t('chercherAgent')}
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 pe-11 text-base"
            />
            {recherche && (
              <button type="button" onClick={() => setRecherche('')} aria-label={t('effacerRecherche')}
                className="absolute inset-y-0 end-0 w-11 text-xl text-slate-400">×</button>
            )}
          </div>
          {q && visibles.length === 0 && lignes.length > 0 && (
            <p className="mt-2 text-sm text-slate-500">{t('aucunAgentTrouve')}</p>
          )}
        </div>
      ) : (
      <input
        type="search"
        value={recherche}
        onChange={(e) => setRecherche(e.target.value)}
        placeholder={t('chercherAgent')}
        className="mb-3 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base"
      />
      )}

      {/* BLOC 104 — ce qui attend le réseau, ce que le serveur a refusé,
          et la position. Rien de tout cela sans l'option. */}
      {optionHorsLigne && enAttente.length > 0 && (
        <p className="mb-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {enAttente.length} {t('horsLigneAttente')}
        </p>
      )}
      {refusees.length > 0 && (
        <div className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          <p className="font-semibold">{t('horsLigneRefusees')}</p>
          <ul className="mt-1 list-disc pl-5">
            {refusees.map((r, i) => <li key={i}>{r.nom} — {refusTraduit(r.motif, t.langue)}</li>)}
          </ul>
          <button onClick={() => setRefusees([])} className="mt-1 text-xs font-medium underline">
            {t('compris')}
          </button>
        </div>
      )}
      {optionPosition && position && (
        <p className="mb-2 text-xs text-slate-400">
          {position === 'notee' ? t('positionNotee') : t('positionRefusee')}
        </p>
      )}

      {fiche.isLoading && <Spinner label={t('chargement')} />}
      {fiche.error && <ErrorNote>{messageErreur(fiche.error as Error)}</ErrorNote>}
      {saisir.error && (
        <div className="mb-3"><ErrorNote>{messageErreur(saisir.error as Error)}</ErrorNote></div>
      )}

      {peut('planifier') && (
        <button
          onClick={() => naviguer(`/superviseur/planning/${siteId}`)}
          className="mb-3 text-sm font-medium text-slate-500 underline decoration-dotted"
        >
          {t('voirPlanning')}
        </button>
      )}

      {!fige && peut('tout_present') && reste > 0 && (
        <button
          onClick={() => toutPresent.mutate()}
          disabled={toutPresent.isPending}
          className="mb-3 min-h-11 w-full rounded-xl border border-emerald-200 bg-emerald-50 text-sm font-semibold text-emerald-800 disabled:opacity-50"
        >
          Marquer présents les {reste} agent(s) non pointé(s)
        </button>
      )}
      {annuler.error && (
        <div className="mb-3"><ErrorNote>{messageErreur(annuler.error as Error)}</ErrorNote></div>
      )}
      {toutPresent.error && (
        <div className="mb-3"><ErrorNote>{messageErreur(toutPresent.error as Error)}</ErrorNote></div>
      )}

      <ul className="space-y-2">
        {visibles.map((l) => (
          <li key={l.employee_id} className="rounded-2xl border border-slate-200 bg-white p-3">
            <div className="mb-2 flex items-start gap-3">
              <PhotoRonde chemin={photos.data?.get(l.employee_id)} nom={l.nom_prenom} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-base font-medium text-slate-900">
                  {l.nom_prenom}
                </span>
                <span className="block truncate text-xs text-slate-500">
                  {l.matricule ?? '—'}{l.qualification ? ` · ${l.qualification}` : ''}
                </span>
                {l.remplace_par && (
                  <span className="mt-1 block text-xs font-medium text-amber-700">
                    Remplacé par {l.remplace_par}
                  </span>
                )}
                {optArrivee && l.remplace_par && (arrivees.data?.get(l.employee_id) ? (
                  <span data-testid="arrivee-remplacant" className="mt-1 block text-xs font-semibold text-emerald-700">
                    ✓ {t('arriveA')} {heureEnvoi(arrivees.data.get(l.employee_id)!)}
                  </span>
                ) : (
                  <button type="button" data-testid="confirmer-arrivee" disabled={confirmerArrivee.isPending}
                    onClick={() => confirmerArrivee.mutate(l.employee_id)}
                    className="mt-1.5 min-h-9 rounded-lg border border-emerald-500 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800">
                    {t('confirmerArrivee')}
                  </button>
                ))}
                {optArrivee && confirmerArrivee.error && confirmerArrivee.variables === l.employee_id && (
                  <span className="mt-1 block text-xs text-red-700">{refusTraduit((confirmerArrivee.error as Error).message, t.langue)}</span>
                )}
                {l.remarque && (
                  <span className="mt-1 block text-xs text-slate-600">« {l.remarque} »</span>
                )}
              </span>
              {l.type_garde && (
                <span className="shrink-0 rounded-lg bg-slate-900 px-2.5 py-1 text-sm font-bold text-white">
                  {l.type_garde}
                </span>
              )}
            </div>

            {!fige && peut('saisir_presence') && (
              <div className="flex flex-wrap gap-2">
                {PRINCIPAUX.map((p) => (
                  <button
                    key={p.code}
                    onClick={() => saisir.mutate({ employee: l.employee_id, type: p.code })}
                    disabled={saisir.isPending}
                    className={`min-h-11 flex-1 rounded-xl px-3 text-sm font-semibold disabled:opacity-50 ${
                      l.type_garde === p.code ? p.couleur : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {t(p.cle)}
                  </button>
                ))}
                <button
                  onClick={() => setPlus(plus === l.employee_id ? null : l.employee_id)}
                  className="min-h-11 rounded-xl bg-slate-100 px-4 text-sm font-semibold text-slate-700"
                >
                  {t('plus')}
                </button>
                {/* EFFACER CE QU'ON VIENT DE POSER. Se tromper de bouton
                    sur un téléphone arrive ; sans ce geste il fallait
                    appeler le bureau pour faire corriger une lettre. */}
                {l.type_garde && (
                  <button
                    onClick={() => annuler.mutate({
                      employee: l.employee_id, garderRemarque: Boolean(l.remarque),
                    })}
                    disabled={annuler.isPending}
                    className="min-h-11 rounded-xl border border-slate-300 px-3 text-sm font-medium text-slate-600 disabled:opacity-50"
                  >
                    {t('annuler')}
                  </button>
                )}
              </div>
            )}

            {/* UN ABSENT : qui peut venir à sa place ? (option) */}
            {optionRemplacement && l.type_garde === 'AJ' && jour && (
              <div className="mt-2">
                <button
                  onClick={() => setLibresDe(libresDe === l.employee_id ? null : l.employee_id)}
                  className="text-xs font-semibold text-emerald-700 underline decoration-dotted"
                >
                  {libresDe === l.employee_id ? t('agentsLibresMasquer') : t('agentsLibresVoir')}
                </button>
                {libresDe === l.employee_id && (
                  <div className="mt-2">
                    <AgentsLibres employeeId={l.employee_id} jour={jour} />
                  </div>
                )}
              </div>
            )}

            {plus === l.employee_id && !fige && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {AUTRES.map((a) => (
                  <button
                    key={a.code}
                    onClick={() => {
                      saisir.mutate({ employee: l.employee_id, type: a.code })
                      setPlus(null)
                    }}
                    className={`min-h-10 rounded-lg px-3 text-sm font-medium ${
                      l.type_garde === a.code
                        ? 'bg-slate-900 text-white'
                        : 'border border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    {a.libelle}
                  </button>
                ))}
              </div>
            )}

            {/* La remarque, juste après la saisie : c'est là qu'on a la
                chose en tête, et le bureau la lira telle quelle. */}
            {!fige && peut('remarque') && l.type_garde && (
              remarqueDe === l.employee_id ? (
                <form
                  className="mt-2 flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault()
                    const v = new FormData(e.currentTarget).get('texte')
                    saisir.mutate({
                      employee: l.employee_id, type: l.type_garde!,
                      remarque: String(v ?? ''),
                    })
                    if (optBrouillon) localStorage.removeItem(cleRemarque)
                    setRemarqueDe(null)
                  }}
                >
                  <input
                    name="texte"
                    autoFocus
                    onChange={optBrouillon ? (e) => localStorage.setItem(cleRemarque,
                      JSON.stringify({ employee: l.employee_id, texte: e.target.value })) : undefined}
                    defaultValue={remarqueGardee?.employee === l.employee_id
                      ? remarqueGardee.texte : (l.remarque ?? '')}
                    placeholder="Arrivé en retard, parti à 16 h…"
                    className="min-h-11 flex-1 rounded-xl border border-slate-300 px-3 text-sm"
                  />
                  <button className="min-h-11 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white">
                    OK
                  </button>
                </form>
              ) : (
                <button
                  onClick={() => setRemarqueDe(l.employee_id)}
                  className="mt-2 text-xs font-medium text-slate-500 underline decoration-dotted"
                >
                  {l.remarque ? t('changerRemarque') : t('ajouterRemarque')}
                </button>
              )
            )}

            {/* CE QU'IL DEMANDE AU BUREAU. Deux gestes rares, rangés
                derrière un lien discret pour ne pas encombrer la
                colonne qu'il touche vingt fois par jour. */}
            {!fige && (peut('demander_sortie') || peut('proposer_salaire')) && (
              <div className="mt-2 flex flex-wrap gap-3 border-t border-slate-100 pt-2">
                {peut('demander_sortie') && demandeDe !== l.employee_id && (
                  <button
                    onClick={() => { setSalaireDe(null); setDemandeDe(l.employee_id) }}
                    className="text-xs font-medium text-slate-500 underline decoration-dotted"
                  >
                    {t('demanderSortie')}
                  </button>
                )}
                {remplaceDe !== l.employee_id && (
                  <button
                    onClick={() => { setDemandeDe(null); setSalaireDe(null)
                                     setRemplaceDe(l.employee_id) }}
                    className="text-xs font-medium text-slate-500 underline decoration-dotted"
                  >
                    {l.remplace_par ? t('changerRemplacant') : t('remplacePar')}
                  </button>
                )}
                {peut('proposer_salaire') && salaireDe !== l.employee_id && (
                  <button
                    onClick={() => { setDemandeDe(null); setSalaireDe(l.employee_id) }}
                    className="text-xs font-medium text-slate-500 underline decoration-dotted"
                  >
                    {t('proposerSalaire')}
                  </button>
                )}
              </div>
            )}

            {remplaceDe === l.employee_id && (
              <div className="mt-2 space-y-2 rounded-xl bg-slate-50 p-3">
                <p className="text-xs text-slate-600">
                  {t('quiTientPoste')}
                </p>
                {jokers.isLoading && <p className="text-xs text-slate-500">{t('chargement')}</p>}
                {jokers.error && <ErrorNote>{messageErreur(jokers.error as Error)}</ErrorNote>}
                {remplacer.error && (
                  <ErrorNote>{messageErreur(remplacer.error as Error)}</ErrorNote>
                )}
                {optChercheRemp && (
                  <input type="search" value={chercheRemp} onChange={(e) => setChercheRemp(e.target.value)}
                    placeholder={t('chercherRemplacant')} data-testid="chercher-remplacant"
                    className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm" />
                )}
                <select
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) {
                      remplacer.mutate({
                        employee: l.employee_id,
                        remplacant: e.target.value === 'aucun' ? null : e.target.value,
                      })
                    }
                  }}
                  className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm"
                >
                  <option value="">{t('choisirRemplacant')}</option>
                  {l.remplace_par && <option value="aucun">{t('personneRetirer')}</option>}
                  {jokersVus.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.nom_prenom}{optChercheRemp && appels.data?.get(j.id)?.telephone ? ` · ${appels.data.get(j.id)!.telephone}` : ''}
                    </option>
                  ))}
                </select>
                <button
                  type="button" onClick={() => setRemplaceDe(null)}
                  className="min-h-11 px-2 text-sm font-medium text-slate-600"
                >
                  {t('annuler')}
                </button>
              </div>
            )}

            {demandeDe === l.employee_id && (
              <form
                className="mt-2 space-y-2 rounded-xl bg-slate-50 p-3"
                onSubmit={(e) => {
                  e.preventDefault()
                  const f = new FormData(e.currentTarget)
                  demanderSortie.mutate({
                    employee: l.employee_id,
                    motif: String(f.get('motif') ?? ''),
                    remplacant: String(f.get('remplacant') ?? ''),
                  })
                }}
              >
                <p className="text-xs text-slate-600">
                  {t('bureauDecidera')}
                </p>
                <input
                  name="motif" required autoFocus
                  placeholder={t('pourquoi')}
                  className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm"
                />
                {/* LE REMPLAÇANT EST OBLIGATOIRE : un poste vide est un
                    poste perdu, et c'est la première question du bureau. */}
                <select
                  name="remplacant" required
                  className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm"
                >
                  <option value="">{t('quiRemplace')}</option>
                  {lignes.filter((a) => a.employee_id !== l.employee_id).map((a) => (
                    <option key={a.employee_id} value={a.employee_id}>{a.nom_prenom}</option>
                  ))}
                </select>
                {demanderSortie.error && (
                  <ErrorNote>{messageErreur(demanderSortie.error as Error)}</ErrorNote>
                )}
                <div className="flex gap-2">
                  <button
                    disabled={demanderSortie.isPending}
                    className="min-h-11 flex-1 rounded-xl bg-slate-900 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    {t('envoyerDemande')}
                  </button>
                  <button
                    type="button" onClick={() => setDemandeDe(null)}
                    className="min-h-11 rounded-xl px-4 text-sm font-medium text-slate-600"
                  >
                    {t('annuler')}
                  </button>
                </div>
              </form>
            )}

            {salaireDe === l.employee_id && (
              <form
                className="mt-2 space-y-2 rounded-xl bg-slate-50 p-3"
                onSubmit={(e) => {
                  e.preventDefault()
                  const f = new FormData(e.currentTarget)
                  proposerSalaire.mutate({
                    employee: l.employee_id,
                    montant: Number(f.get('montant')),
                    motif: String(f.get('motif') ?? ''),
                  })
                }}
              >
                <p className="text-xs text-slate-600">
                  {t('rienNeChange')}
                </p>
                <input
                  name="montant" type="number" min="0" step="any" required autoFocus
                  placeholder={t('montantDh')}
                  className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm"
                />
                <input
                  name="motif" required
                  placeholder="Pourquoi ?"
                  className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm"
                />
                {proposerSalaire.error && (
                  <ErrorNote>{messageErreur(proposerSalaire.error as Error)}</ErrorNote>
                )}
                <div className="flex gap-2">
                  <button
                    disabled={proposerSalaire.isPending}
                    className="min-h-11 flex-1 rounded-xl bg-slate-900 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    Proposer
                  </button>
                  <button
                    type="button" onClick={() => setSalaireDe(null)}
                    className="min-h-11 rounded-xl px-4 text-sm font-medium text-slate-600"
                  >
                    {t('annuler')}
                  </button>
                </div>
              </form>
            )}
          </li>
        ))}
      </ul>

      {/* Soumettre : collé en bas, au-dessus de la barre de navigation. */}
      {!fige && peut('soumettre') && lignes.length > 0 && (
        <div className="fixed inset-x-0 bottom-14 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur">
          <div className="mx-auto max-w-lg">
            {soumettre.error && (
              <p className="mb-2 text-sm text-red-700">
                {messageErreur(soumettre.error as Error)}
              </p>
            )}
            <button
              onClick={() => {
                /* LE RÉCAP AVANT ENVOI (option) : les chiffres en grand,
                   dans la langue du superviseur. */
                if (optRecap) {
                  void confirmer(t('plusModifiable'), {
                    titre: t('envoyerFicheQ'), ok: t('envoyer'), arabe: t.rtl,
                    contenu: (
                      <div className="mb-3 grid grid-cols-2 gap-2 text-center" data-testid="recap-envoi">
                        <span className="rounded-xl bg-emerald-50 py-3">
                          <span className="block text-3xl font-bold tabular-nums text-emerald-700">{presents}</span>
                          <span className="text-xs text-emerald-800">{t('presents')}</span>
                        </span>
                        <span className="rounded-xl bg-red-50 py-3">
                          <span className="block text-3xl font-bold tabular-nums text-red-700">{absents}</span>
                          <span className="text-xs text-red-800">{t('absents')}</span>
                        </span>
                      </div>
                    ),
                  }).then((oui) => { if (oui) soumettre.mutate() })
                  return
                }
                if (window.confirm(
                  `Soumettre la fiche : ${presents} présent(s), ${absents} absent(s).\n\n`
                  + 'Vous ne pourrez plus la modifier, sauf si le bureau vous la retourne.',
                )) soumettre.mutate()
              }}
              disabled={reste > 0 || soumettre.isPending || enAttente.length > 0}
              className="min-h-12 w-full rounded-xl bg-emerald-600 text-base font-semibold text-white disabled:bg-slate-300"
            >
              {enAttente.length > 0
                ? t('enAttenteReseau')
                : reste > 0
                ? `${reste} ${t('agentsNonPointes')}`
                : soumettre.isPending ? t('envoi') : t('soumettreFiche')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
