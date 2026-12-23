import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useOption } from '../lib/options'
import { useAuth } from '../contexts/AuthContext'
import { aLeDroit, estAdministrateur } from '../lib/roles'
import { clausesRecherche } from '../lib/verifications'
import { jourDeCasablancaLocal } from '../lib/fileHorsLigne'
import { JOURS_SEMAINE, MOIS_FR, formatDateFr } from '../lib/dates'
import { joursFeriesDuMois, type Ferie } from '../lib/feries'
import { formatDH } from '../lib/montants'
import { messageErreur } from '../lib/erreurBase'
import { useAlertesDuJour, type Alerte } from './Cloche'
import type { UserRole } from '../lib/types'
import {
  ECRANS, LIBELLE_LETTRE, ROLES_SALAIRE, classerAgents, comprendre, ordonnerSuggestions,
  trouverDocument, type Intention, type Lettre,
} from '../lib/assistant'

/**
 * L'ASSISTANT INTÉGRÉ (option « Assistant intégré »).
 *
 * Un bouton rond en bas à droite, sur chaque écran. Il ne connaît que
 * Pointage : les mêmes lectures que les écrans, avec les droits du
 * compte (la base applique de toute façon les siens). Rien ne part
 * ailleurs — pas d'IA extérieure.
 *
 * Une action (poser ou effacer une lettre) passe TOUJOURS par une carte
 * à confirmer, puis par les fonctions de la grille (marquer_present,
 * supprimer_pointage) : mois clos et sites tenus par un superviseur
 * sont refusés par la base, et chaque écriture est notée au journal
 * par le déclencheur des pointages.
 *
 * Éteint pour tous sauf l'administrateur, tant que « Assistant ouvert à
 * tous les utilisateurs » ne l'est pas.
 */
export default function Assistant({ companyId }: { companyId?: string }) {
  const actif = useOption('opt_assistant')
  const tous = useOption('opt_assistant_tous')
  const { profile } = useAuth()
  if (!actif || !companyId || !profile) return null
  if (!estAdministrateur(profile.role) && !tous) return null
  return <AssistantOuvert companyId={companyId} role={profile.role} userId={profile.user_id} />
}

interface Agent {
  id: string
  nom_prenom: string
  cin: string | null
  matricule: number | null
  company_id: string
  site_id: string | null
  date_sortie: string | null
  site: { name: string } | null
}

type Action =
  | { genre: 'pointer'; agent: Agent; date: string; lettre: Lettre }
  | { genre: 'effacer'; agent: Agent; date: string; pointages: { id: string; type_garde: string | null }[] }

interface Choix { libelle: string; agent?: Agent; intention?: Intention; lien?: string }

interface Message {
  id: string
  de: 'moi' | 'assistant'
  texte: string
  quand: string
  lignes?: string[]
  choix?: Choix[]
  action?: Action
  etat?: 'attente' | 'envoi' | 'fait' | 'annule'
  /** Un salaire : flouté avec les montants, et jamais gardé en mémoire. */
  montant?: boolean
}

type Reponse = Omit<Message, 'id' | 'de' | 'quand'>

interface Memoire { echanges: { de: 'moi' | 'assistant'; texte: string; quand: string }[]; habitudes: Record<string, number> }

const COLONNES_AGENT = 'id, nom_prenom, cin, matricule, company_id, site_id, date_sortie, site:sites(name)'

const SUGGESTIONS_ADMIN = ['Alertes du jour', 'Ouvre la paie', 'Fériés du mois',
                           'Combien d’agents actifs ?', 'Qui est absent aujourd’hui ?', 'Aide']
const SUGGESTIONS_AUTRES = ['Qui est absent aujourd’hui ?', 'Va au pointage', 'Ouvre les employés',
                            'Fériés du mois', 'Ouvre les documents RH', 'Aide']

let compteur = 0
const nouvelId = () => `${Date.now()}-${compteur++}`

function lireLocal<T>(cle: string): T | null {
  try { const b = localStorage.getItem(cle); return b ? (JSON.parse(b) as T) : null } catch { return null }
}
function ecrireLocal(cle: string, v: unknown) {
  try { localStorage.setItem(cle, JSON.stringify(v)) } catch { /* rien */ }
}

/** « Mardi 23/12/2026 ». */
function jourLisible(iso: string): string {
  const [a, m, j] = iso.split('-').map(Number)
  const n = new Date(Date.UTC(a, m - 1, j)).getUTCDay()
  return `${JOURS_SEMAINE[(n + 6) % 7]} ${formatDateFr(iso)}`
}

const nomAgent = (a: Agent) =>
  `${a.nom_prenom} · ${a.cin ?? 'sans C.I.N.'} · ${a.site?.name ?? 'sans site'}${a.date_sortie ? ' · sorti' : ''}`

const cleAlerte = (a: Alerte) => `${a.genre}:${a.ref_id ?? a.titre}:${a.quand ?? ''}`

function AssistantOuvert({ companyId, role, userId }: { companyId: string; role: UserRole; userId: string }) {
  const naviguer = useNavigate()
  const qc = useQueryClient()
  const { alertes, visible: avecAlertes } = useAlertesDuJour(companyId)
  const [ouvert, setOuvert] = useState(false)
  const [messages, setMessages] = useState<Message[]>([])
  const [habitudes, setHabitudes] = useState<Record<string, number>>({})
  const [saisie, setSaisie] = useState('')
  const [occupe, setOccupe] = useState(false)
  const [nonLus, setNonLus] = useState(0)
  const [charge, setCharge] = useState(false)
  const horsBase = useRef(false)
  const ouvertRef = useRef(false)
  const fil = useRef<HTMLDivElement>(null)
  const champ = useRef<HTMLInputElement>(null)
  const cleMemoire = `pointage-assistant:${userId}:${companyId}`
  const peut = (roles: UserRole[]) => roles.length === 0 || aLeDroit(role, roles)

  /* ── LA MÉMOIRE : une par compte et par société. En base si le bloc
        est lancé, sinon dans ce poste (localStorage). ── */
  useEffect(() => {
    let fini = false
    void (async () => {
      let m: Memoire | null = null
      try {
        const { data, error } = await supabase.from('assistant_memoire')
          .select('echanges, habitudes').eq('user_id', userId).eq('company_id', companyId).maybeSingle()
        if (error) throw error
        m = (data as Memoire | null) ?? null
      } catch {
        horsBase.current = true
        m = lireLocal<Memoire>(cleMemoire)
      }
      if (fini) return
      setMessages((m?.echanges ?? []).map((e) => ({ ...e, id: nouvelId() })))
      setHabitudes(m?.habitudes ?? {})
      setCharge(true)
    })()
    return () => { fini = true }
  }, [userId, companyId, cleMemoire])

  useEffect(() => {
    if (!charge) return
    const t = setTimeout(() => {
      const m: Memoire = {
        // Ni les salaires, ni les cartes d'action : elles ne valent que sur le moment.
        echanges: messages.filter((x) => x.texte && !x.montant && !x.action).slice(-50)
          .map(({ de, texte, quand }) => ({ de, texte, quand })),
        habitudes,
      }
      if (horsBase.current) { ecrireLocal(cleMemoire, m); return }
      void supabase.from('assistant_memoire')
        .upsert({ user_id: userId, company_id: companyId, ...m, maj_le: new Date().toISOString() },
                { onConflict: 'user_id,company_id' })
        .then(({ error }) => {
          if (error) { horsBase.current = true; ecrireLocal(cleMemoire, m) }
        })
    }, 800)
    return () => clearTimeout(t)
  }, [messages, habitudes, charge, userId, companyId, cleMemoire])

  const ajouter = (de: Message['de'], r: Reponse) => {
    setMessages((l) => [...l, { id: nouvelId(), de, quand: new Date().toISOString(), ...r }])
    if (de === 'assistant' && !ouvertRef.current) setNonLus((n) => n + 1)
  }
  const modifier = (id: string, r: Partial<Message>) =>
    setMessages((l) => l.map((x) => (x.id === id ? { ...x, ...r } : x)))

  /* ── LES ALERTES DE LA CLOCHE, dites en messages. Une fois par jour
        chacune : celles déjà dites aujourd'hui ne reviennent pas. ── */
  useEffect(() => {
    const liste = alertes.data ?? []
    if (!charge || !avecAlertes || liste.length === 0) return
    const jour = jourDeCasablancaLocal()
    const cle = `${cleMemoire}:alertes`
    const vues = lireLocal<{ jour: string; cles: string[] }>(cle)
    const deja = vues?.jour === jour ? vues.cles : []
    const nouvelles = liste.filter((a) => !deja.includes(cleAlerte(a)))
    if (nouvelles.length === 0) return
    ecrireLocal(cle, { jour, cles: [...deja, ...nouvelles.map(cleAlerte)] })
    ajouter('assistant', reponseAlertes(nouvelles, 'à voir aujourd’hui'))
  }, [alertes.data, charge, avecAlertes, cleMemoire])

  useEffect(() => {
    ouvertRef.current = ouvert
    if (!ouvert) return
    setNonLus(0)
    champ.current?.focus()
    const touche = (e: KeyboardEvent) => { if (e.key === 'Escape') setOuvert(false) }
    window.addEventListener('keydown', touche)
    return () => window.removeEventListener('keydown', touche)
  }, [ouvert])

  useEffect(() => {
    fil.current?.scrollTo({ top: fil.current.scrollHeight })
  }, [messages, ouvert])

  /* ═══════ LES LECTURES ═══════ */

  /** Les agents dont le nom ressemble, les présents avant les sortis. */
  async function chercherAgents(nom: string, toutesSocietes: boolean): Promise<Agent[]> {
    const lire = (clauses: string | null) => {
      let q = supabase.from('employees').select(COLONNES_AGENT).is('archive_le', null)
      if (clauses) q = q.or(clauses)
      if (!toutesSocietes) q = q.eq('company_id', companyId)
      return q.limit(clauses ? 50 : 3000)
    }
    // Recherche tolérante d'abord (colonne nom_cle) ; sans elle, la simple.
    let r = await lire(clausesRecherche(nom, true))
    if (r.error) r = await lire(clausesRecherche(nom, false))
    if (r.error) throw r.error
    const recus = (r.data ?? []) as unknown as Agent[]
    let trouves = classerAgents(nom, recus)
    if (trouves.length === 0 && recus.length > 0) trouves = recus
    if (trouves.length === 0) {
      // Une faute de frappe : on compare à toute la liste de la société.
      const t = await lire(null)
      if (t.error) throw t.error
      trouves = classerAgents(nom, (t.data ?? []) as unknown as Agent[])
    }
    return [...trouves]
      .sort((a, b) => Number(Boolean(a.date_sortie)) - Number(Boolean(b.date_sortie)))
      .slice(0, 8)
  }

  function reponseAlertes(liste: Alerte[], quoi: string): Reponse {
    return {
      texte: `${liste.length} alerte${liste.length > 1 ? 's' : ''} ${quoi} :`,
      choix: liste.slice(0, 10).map((a) => ({
        libelle: `${a.titre} — ${a.detail}${a.quand && a.genre === 'site_sans_pointage' ? ` (${formatDateFr(a.quand)})` : ''}`,
        lien: a.lien,
      })),
      lignes: liste.length > 10 ? [`… et ${liste.length - 10} autre(s), dans la cloche.`] : undefined,
    }
  }

  function aide(): Reponse {
    return {
      texte: 'Je ne connais que ce qui est dans Pointage — rien ne sort du serveur. Vous pouvez me demander :',
      lignes: [
        '« Dans quelle société est Ahmed Benali ? », « Où travaille … ? »',
        '« Combien de jours a travaillé … ce mois / en novembre ? »',
        ...(peut(ROLES_SALAIRE) ? ['« Salaire de … »'] : []),
        '« Fériés du mois », « Combien d’agents actifs ? », « Qui est absent aujourd’hui ? »',
        '« Ouvre la paie / les employés / les documents RH… », « Ouvre la fiche de … »',
        '« Ouvre le document RH démission pour … »',
        '« Mettre … absent aujourd’hui », « … présent hier », « Marquer … malade le 12 »',
        '« Efface le pointage de … hier » — une action attend toujours votre confirmation.',
      ],
    }
  }

  /** La réponse à une intention ; `agent` quand il a été choisi dans une liste. */
  async function traiter(i: Intention, agent?: Agent): Promise<Reponse> {
    switch (i.genre) {
      case 'aide': return aide()
      case 'inconnu':
        return { texte: 'Je n’ai pas compris. Je ne connais que Pointage : tapez « aide » pour voir ce que je sais faire.' }
      case 'incomplet': return { texte: `Il me manque : ${i.manque}` }
      case 'alertes': {
        if (!avecAlertes) return { texte: 'Les alertes ne sont pas ouvertes pour ce compte (option « Alertes automatiques »).' }
        const { data } = await alertes.refetch()
        const liste = data ?? []
        return liste.length === 0 ? { texte: 'Rien à signaler aujourd’hui.' } : reponseAlertes(liste, 'aujourd’hui')
      }
      case 'ouvrir': {
        const e = ECRANS.find((x) => x.cle === i.ecran)!
        if (!peut(e.roles)) return { texte: `${e.libelle} : cet écran n’est pas ouvert pour ce compte.` }
        aller(e.route)
        return { texte: `J’ouvre ${e.libelle.charAt(0).toLowerCase()}${e.libelle.slice(1)}.` }
      }
      case 'feries': {
        const debut = `${i.annee}-${String(i.mois).padStart(2, '0')}-01`
        const fin = `${i.annee}-${String(i.mois).padStart(2, '0')}-31`
        const { data, error } = await supabase.from('jours_feries')
          .select('id, company_id, nom, date_debut, date_fin, created_at')
          .or(`company_id.is.null,company_id.eq.${companyId}`)
          .lte('date_debut', fin).gte('date_fin', debut)
        if (error) throw error
        const jours = [...joursFeriesDuMois(data as Ferie[], i.annee, i.mois).entries()].sort()
        const mois = `${MOIS_FR[i.mois - 1].toLowerCase()} ${i.annee}`
        if (jours.length === 0) return { texte: `Aucun jour férié en ${mois}.` }
        return { texte: `Jours fériés de ${mois} :`, lignes: jours.map(([d, nom]) => `${jourLisible(d)} — ${nom}`) }
      }
      case 'actifs': {
        const { count, error } = await supabase.from('employees').select('id', { count: 'exact', head: true })
          .eq('company_id', companyId).eq('actif', true).is('archive_le', null)
        if (error) throw error
        return { texte: `${count ?? 0} agent${(count ?? 0) > 1 ? 's' : ''} actif${(count ?? 0) > 1 ? 's' : ''} dans cette société.` }
      }
      case 'absents': {
        const { data, error } = await supabase.from('pointages')
          .select('employee_id, employee:employees(nom_prenom)')
          .eq('company_id', companyId).eq('pointed_on', i.date).eq('type_garde', 'AJ')
          .neq('status', 'refused').limit(100)
        if (error) throw error
        const noms = ((data ?? []) as unknown as { employee: { nom_prenom: string } | null }[])
          .map((p) => p.employee?.nom_prenom ?? '').filter(Boolean).sort()
        if (noms.length === 0) return { texte: `Personne n’est marqué absent le ${jourLisible(i.date)}.` }
        return { texte: `${noms.length} absent${noms.length > 1 ? 's' : ''} le ${jourLisible(i.date)} :`, lignes: noms }
      }
      default: break
    }

    // ── Ce qui porte sur un agent ──
    if (i.genre === 'salaire' && !peut(ROLES_SALAIRE)) {
      return { texte: 'Les salaires ne sont pas ouverts pour ce compte.' }
    }
    if (i.genre === 'fiche' && !peut(ECRANS.find((x) => x.cle === 'employes')!.roles)) {
      return { texte: 'L’écran des employés n’est pas ouvert pour ce compte.' }
    }
    // La liste des documents n'est chargée que pour cette question : elle est lourde.
    const doc = i.genre === 'document'
      ? trouverDocument(i.doc, (await import('../lib/documentsRh')).DOCUMENTS_RH) : null
    if (i.genre === 'document' && !doc) {
      return { texte: `Je ne trouve pas de document RH « ${i.doc} ». Ouvrez les documents RH pour voir la liste.` }
    }
    if (!agent) {
      const liste = await chercherAgents(i.agent, i.genre === 'societe')
      if (liste.length === 0) {
        return { texte: `Je ne trouve aucun agent « ${i.agent} »${i.genre === 'societe' ? '' : ' dans cette société'}.` }
      }
      if (liste.length > 1) {
        return {
          texte: `${liste.length} agents correspondent à « ${i.agent} ». Lequel ?`,
          choix: liste.map((a) => ({ libelle: nomAgent(a), agent: a, intention: i })),
        }
      }
      agent = liste[0]
    }

    switch (i.genre) {
      case 'societe': {
        const { data } = await supabase.from('companies').select('name').eq('id', agent.company_id).maybeSingle()
        const societe = (data as { name: string } | null)?.name ?? 'une société que ce compte ne voit pas'
        return { texte: `${agent.nom_prenom} est chez ${societe}${agent.site ? `, sur le site ${agent.site.name}` : ''}${agent.date_sortie ? ` (sorti le ${formatDateFr(agent.date_sortie)})` : ''}.` }
      }
      case 'site':
        return { texte: agent.site
          ? `${agent.nom_prenom} travaille sur le site ${agent.site.name}${agent.date_sortie ? ` (sorti le ${formatDateFr(agent.date_sortie)})` : ''}.`
          : `${agent.nom_prenom} n’a pas de site sur sa fiche.` }
      case 'jours': {
        const { data, error } = await supabase.rpc('jours_du_mois', {
          p_company: agent.company_id, p_annee: i.annee, p_mois: i.mois,
        })
        if (error) throw error
        const j = ((data ?? {}) as Record<string, { travailles: number; conge: number; maladie: number }>)[agent.id]
        const mois = `${MOIS_FR[i.mois - 1].toLowerCase()} ${i.annee}`
        if (!j) return { texte: `Aucun jour pointé pour ${agent.nom_prenom} en ${mois}.` }
        const plus = [j.conge ? `${j.conge} de congé` : '', j.maladie ? `${j.maladie} de maladie` : ''].filter(Boolean)
        return { texte: `${agent.nom_prenom} : ${j.travailles} jour${j.travailles > 1 ? 's' : ''} travaillé${j.travailles > 1 ? 's' : ''} en ${mois}${plus.length ? ` (et ${plus.join(', ')})` : ''}.` }
      }
      case 'salaire': {
        // « * » : une colonne récente absente ne fait pas tomber la lecture.
        const { data, error } = await supabase.from('employees').select('*').eq('id', agent.id).maybeSingle()
        if (error) throw error
        const e = (data ?? {}) as { salaire?: number | null; salaire_net?: number | null; mode_paiement?: string | null }
        if (e.salaire == null) return { texte: `Pas de salaire sur la fiche de ${agent.nom_prenom}.` }
        return {
          montant: true,
          texte: `Salaire sur la fiche de ${agent.nom_prenom} : ${formatDH(e.salaire)}${e.mode_paiement === 'heure' ? ' (paie à l’heure)' : ''}.`,
          lignes: e.salaire_net != null ? [`Net annoncé : ${formatDH(e.salaire_net)}`] : undefined,
        }
      }
      case 'fiche':
        aller(`employes?agent=${agent.id}`)
        return { texte: `J’ouvre la fiche de ${agent.nom_prenom}.` }
      case 'document':
        aller(`documents?doc=${doc!.cle}&agent=${agent.id}`)
        return { texte: `J’ouvre « ${doc!.libelle} » pour ${agent.nom_prenom}.` }
      case 'pointer':
        return {
          texte: 'À confirmer :',
          action: { genre: 'pointer', agent, date: i.date, lettre: i.lettre },
          etat: 'attente',
        }
      case 'effacer': {
        const { data, error } = await supabase.from('pointages').select('id, type_garde')
          .eq('employee_id', agent.id).eq('pointed_on', i.date)
        if (error) throw error
        const pointages = (data ?? []) as { id: string; type_garde: string | null }[]
        if (pointages.length === 0) return { texte: `Rien à effacer : la case de ${agent.nom_prenom} est vide le ${jourLisible(i.date)}.` }
        return { texte: 'À confirmer :', action: { genre: 'effacer', agent, date: i.date, pointages }, etat: 'attente' }
      }
      default:
        return aide()
    }
  }

  function aller(route: string) {
    naviguer(`/c/${companyId}/${route}`)
    // Sur un téléphone, le panneau couvre l'écran : on le ferme.
    if (window.innerWidth < 768) setOuvert(false)
  }

  async function repondre(i: Intention, agent?: Agent) {
    setOccupe(true)
    try {
      ajouter('assistant', await traiter(i, agent))
    } catch (e) {
      ajouter('assistant', { texte: `Je n’ai pas pu répondre : ${messageErreur(e as Error) || 'erreur inconnue'}.` })
    } finally {
      setOccupe(false)
    }
  }

  function envoyer(texte: string) {
    const t = texte.trim()
    if (!t || occupe) return
    setSaisie('')
    ajouter('moi', { texte: t })
    const i = comprendre(t, jourDeCasablancaLocal())
    setHabitudes((h) => ({ ...h, [i.genre]: (h[i.genre] ?? 0) + 1 }))
    void repondre(i)
  }

  async function confirmer(m: Message) {
    const a = m.action
    if (!a || m.etat !== 'attente') return
    modifier(m.id, { etat: 'envoi' })
    try {
      if (a.genre === 'pointer') {
        const { error } = await supabase.rpc('marquer_present', {
          p_employee_id: a.agent.id, p_date: a.date, p_type: a.lettre,
        })
        if (error) throw error
      } else {
        for (const p of a.pointages) {
          const { error } = await supabase.rpc('supprimer_pointage', { p_pointage_id: p.id })
          if (error) throw error
        }
      }
      for (const cle of ['pointages-des-annexes', 'site-week-pointages', 'site-pointages',
                         'periode-du-mois', 'jours-du-mois']) {
        void qc.invalidateQueries({ queryKey: [cle] })
      }
      modifier(m.id, { etat: 'fait' })
      ajouter('assistant', { texte: a.genre === 'pointer'
        ? `C’est fait : ${a.agent.nom_prenom} est en ${a.lettre} (${LIBELLE_LETTRE[a.lettre]}) le ${jourLisible(a.date)}.`
        : `C’est fait : la case de ${a.agent.nom_prenom} du ${jourLisible(a.date)} est vide.` })
    } catch (e) {
      modifier(m.id, { etat: 'annule' })
      ajouter('assistant', { texte: `La base a refusé : ${messageErreur(e as Error) || 'erreur inconnue'}` })
    }
  }

  const jour = jourDeCasablancaLocal()
  const suggestions = ordonnerSuggestions(
    (estAdministrateur(role) ? SUGGESTIONS_ADMIN : SUGGESTIONS_AUTRES).filter((s) => {
      const i = comprendre(s, jour)
      if (i.genre === 'ouvrir') return peut(ECRANS.find((x) => x.cle === i.ecran)!.roles)
      if (i.genre === 'alertes') return avecAlertes
      return true
    }),
    habitudes, jour,
  ).slice(0, 5)

  function soumettre(e: FormEvent) {
    e.preventDefault()
    envoyer(saisie)
  }

  return (
    <>
      <button
        type="button"
        data-testid="assistant-bouton"
        onClick={() => setOuvert((v) => !v)}
        title="Assistant"
        aria-label={nonLus > 0 ? `Assistant : ${nonLus} message(s) non lu(s)` : 'Assistant'}
        aria-expanded={ouvert}
        className="fixed right-4 bottom-20 z-40 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-600 text-white shadow-lg ring-1 ring-black/10 transition hover:bg-emerald-700 md:bottom-6 print:hidden"
      >
        {ouvert ? (
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" strokeLinejoin="round" />
            <path d="M8.5 11h.01M12 11h.01M15.5 11h.01" strokeWidth="2.6" strokeLinecap="round" />
          </svg>
        )}
        {nonLus > 0 && !ouvert && (
          <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[11px] font-bold text-white">
            {nonLus > 9 ? '9+' : nonLus}
          </span>
        )}
      </button>

      {ouvert && (
        <div
          data-testid="assistant-panneau"
          role="dialog"
          aria-label="Assistant"
          className="fixed right-4 bottom-36 z-40 flex h-[min(560px,65vh)] w-[min(380px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl md:bottom-20 print:hidden"
        >
          <div className="flex items-center justify-between border-b border-slate-100 bg-slate-900 px-4 py-3 text-white">
            <div>
              <p className="text-sm font-semibold">Assistant</p>
              <p className="text-[11px] text-slate-400">Ne connaît que Pointage · rien ne sort du serveur</p>
            </div>
            <button type="button" onClick={() => setOuvert(false)} aria-label="Fermer"
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white">
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
              </svg>
            </button>
          </div>

          <div ref={fil} className="flex-1 space-y-2 overflow-y-auto bg-slate-50 px-3 py-3">
            {messages.length === 0 && (
              <p className="rounded-xl bg-white px-3 py-2 text-sm text-slate-600 shadow-sm">
                Bonjour. Posez une question sur Pointage, ou demandez d’ouvrir un écran. Tapez « aide » pour la liste.
              </p>
            )}
            {messages.map((m) => (
              <div key={m.id} className={`flex ${m.de === 'moi' ? 'justify-end' : 'justify-start'}`}>
                <div
                  {...(m.montant ? { 'data-montant': '' } : {})}
                  className={`max-w-[88%] rounded-2xl px-3 py-2 text-sm ${
                    m.de === 'moi' ? 'bg-emerald-600 text-white' : 'bg-white text-slate-800 shadow-sm'}`}
                >
                  <p className="whitespace-pre-line">{m.texte}</p>
                  {m.lignes && (
                    <ul className="mt-1 space-y-0.5 text-[13px] text-slate-600">
                      {m.lignes.map((l, k) => <li key={k}>• {l}</li>)}
                    </ul>
                  )}
                  {m.choix && (
                    <div className="mt-2 flex flex-col gap-1">
                      {m.choix.map((c, k) => (
                        <button
                          key={k}
                          type="button"
                          disabled={occupe}
                          onClick={() => {
                            if (c.lien) aller(c.lien)
                            else if (c.intention && c.agent) {
                              ajouter('moi', { texte: c.agent.nom_prenom })
                              void repondre(c.intention, c.agent)
                            }
                          }}
                          className="rounded-lg border border-slate-200 px-2 py-1.5 text-left text-[13px] text-slate-700 hover:border-emerald-400 hover:bg-emerald-50 disabled:opacity-50"
                        >
                          {c.libelle}
                        </button>
                      ))}
                    </div>
                  )}
                  {m.action && <CarteAction m={m} onConfirmer={() => void confirmer(m)}
                                             onAnnuler={() => modifier(m.id, { etat: 'annule' })} />}
                </div>
              </div>
            ))}
            {occupe && <p className="px-1 text-xs text-slate-400">…</p>}
          </div>

          <div className="flex gap-1.5 overflow-x-auto border-t border-slate-100 px-3 pt-2">
            {suggestions.map((s) => (
              <button key={s} type="button" onClick={() => envoyer(s)} disabled={occupe}
                className="flex-none rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-600 hover:border-emerald-400 hover:text-emerald-700 disabled:opacity-50">
                {s}
              </button>
            ))}
          </div>
          <form onSubmit={soumettre} className="flex gap-2 p-3">
            <input
              ref={champ}
              value={saisie}
              onChange={(e) => setSaisie(e.target.value)}
              placeholder="Votre question…"
              aria-label="Votre question"
              className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
            <button type="submit" disabled={occupe || !saisie.trim()}
              className="rounded-xl bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50">
              Envoyer
            </button>
          </form>
        </div>
      )}
    </>
  )
}

/** La carte d'une action : tout ce qui sera écrit, puis Confirmer / Annuler. */
function CarteAction({ m, onConfirmer, onAnnuler }:
  { m: Message; onConfirmer: () => void; onAnnuler: () => void }) {
  const a = m.action!
  const lignes: [string, string][] = [
    ['Agent', a.agent.nom_prenom],
    ['C.I.N.', a.agent.cin ?? '—'],
    ['Site', a.agent.site?.name ?? '—'],
    ['Date', jourLisible(a.date)],
    a.genre === 'pointer'
      ? ['Lettre', `${a.lettre} — ${LIBELLE_LETTRE[a.lettre]}`]
      : ['Effacer', a.pointages.map((p) => p.type_garde ?? '?').join(', ')],
  ]
  return (
    <div data-testid="assistant-confirmation" className="mt-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5">
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[13px]">
        {lignes.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-slate-500">{k}</dt>
            <dd className="font-medium text-slate-800">{v}</dd>
          </div>
        ))}
      </dl>
      {m.etat === 'attente' || m.etat === 'envoi' ? (
        <div className="mt-2 flex gap-2">
          <button type="button" onClick={onConfirmer} disabled={m.etat === 'envoi'}
            className="flex-1 rounded-lg bg-emerald-600 px-2 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50">
            {m.etat === 'envoi' ? 'Envoi…' : 'Confirmer'}
          </button>
          <button type="button" onClick={onAnnuler} disabled={m.etat === 'envoi'}
            className="flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
            Annuler
          </button>
        </div>
      ) : (
        <p className="mt-1.5 text-xs text-slate-500">{m.etat === 'fait' ? 'Fait.' : 'Annulé.'}</p>
      )}
    </div>
  )
}
