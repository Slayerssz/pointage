import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useRemplacants, useRemplacantsCherches } from '../lib/queries'
import { formatDateFr } from '../lib/dates'
import type { DayPointage, SiteEmployee } from '../lib/queries'
import type { Site } from '../lib/types'
import { gardeCouleur, gardeSymbole } from '../lib/gardes'
import { ErrorNote } from './ui'
import { useOption } from '../lib/options'
import AgentsLibres from './AgentsLibres'
import { envoyerCase } from '../lib/envoiCases'
import { useAuth } from '../contexts/AuthContext'

/**
 * LE MENU D'UNE CASE — AU CURSEUR, COMME UN CLIC DROIT.
 *
 * Pointer, c'est répéter le même geste trois cents fois par mois. Une
 * fenêtre au milieu de l'écran, qu'il faut chercher des yeux puis
 * revenir à sa case, coûtait un aller-retour à chaque clic. Le menu
 * s'ouvre donc SOUS LE CURSEUR, là où la main est déjà.
 *
 * Il se replie tout seul près des bords — jamais une option hors de
 * l'écran — se ferme sur Échap ou sur un clic à côté, et chaque ligne
 * porte sa lettre : « X · Présent », de la couleur qu'aura la case.
 * Une frappe au clavier suffit : X, D (deux gardes), T (repos
 * travaillé), R, M, C, A.
 *
 * REMPLACEMENT ne s'offre que sur un repos, un congé ou une maladie :
 * on ne remplace pas quelqu'un qui est venu. Il ouvre alors la liste
 * des remplaçants — la même pour toutes les sociétés — et la journée
 * part dans le tableau de paie du joker, au tarif figé à cet instant.
 *
 * SORTIE est à part, en bas et en rouge : il ne marque pas une journée,
 * il met fin à un contrat. La case cliquée devient le premier jour
 * d'absence, les journées d'après sont retirées, et le départ s'ouvre
 * dans la section Sorties.
 */

/**
 * Ce qu'une case peut devenir d'un seul clic, dans l'ordre où le bureau
 * s'en sert. « Deux gardes » et « Repos travaillé » sont les deux
 * journées qui comptent double à la paie — elles avaient disparu du
 * menu, leur calcul n'a jamais bougé.
 *
 * La demi-garde et la garde et demie restent hors du choix : les
 * pointages qui les portent gardent leur valeur, on n'en crée plus —
 * la base les refuse (BLOC 117).
 */
export const CHOIX = [
  { code: 'X', libelle: 'Présent', touche: 'x', fond: 'hover:bg-emerald-50' },
  { code: 'XX', libelle: 'Deux gardes', touche: 'd', fond: 'hover:bg-emerald-50' },
  { code: 'RT', libelle: 'Repos travaillé', touche: 't', fond: 'hover:bg-teal-50' },
  { code: 'R', libelle: 'Repos', touche: 'r', fond: 'hover:bg-blue-50' },
  { code: 'M', libelle: 'Malade', touche: 'm', fond: 'hover:bg-violet-50' },
  { code: 'C', libelle: 'Congé', touche: 'c', fond: 'hover:bg-sky-50' },
  { code: 'AJ', libelle: 'Absent', touche: 'a', fond: 'hover:bg-rose-50' },
] as const

/**
 * UN REMPLACEMENT SE POSE PARTOUT, SAUF SUR UNE JOURNÉE TRAVAILLÉE.
 *
 * La liste d'avant n'autorisait que le repos, le congé et la maladie :
 * sur un ABSENT — le cas le plus fréquent, celui où le poste est
 * justement vide — l'option restait grise. On prend donc le problème
 * par l'autre bout : on ne remplace pas quelqu'un qui est venu, et
 * c'est la seule interdiction.
 */
const JOURNEES_TRAVAILLEES = ['X', 'X05', 'X15', 'XX', 'RT', 'XF']

export default function MenuCase({
  employee,
  site,
  date,
  pointage,
  remplacant,
  sorti = false,
  ancre = null,
  onFerme,
  onPose,
  onGeste,
}: {
  employee: SiteEmployee
  site: Site
  date: string
  pointage: DayPointage | null
  /** La lettre qui vient d'être posée : la grille s'en sert comme
   *  source de la poignée de recopie. */
  onPose?: (type: string) => void
  /** Ce que le clic a changé, pour le bouton Annuler (option) :
   *  la case d'avant et la lettre d'après (null = vidée). */
  onGeste?: (avant: DayPointage | null, apres: string | null) => void
  /** Le remplaçant déjà posé sur cette case, s'il y en a un. */
  remplacant: { nom: string; montant: number } | null
  /** La personne était déjà partie ce jour-là. */
  sorti?: boolean
  /** Où le clic a eu lieu : le menu s'ouvre là. */
  ancre?: { x: number; y: number } | null
  onFerme: () => void
}) {
  const qc = useQueryClient()
  const { profile } = useAuth()
  const [vue, setVue] = useState<'menu' | 'remplacement' | 'sortie' | 'annulation' | 'libres'>('menu')
  // BLOC 104 — option « Remplacement d'un absent » : éteinte, rien ne change.
  const optionRemplacement = useOption('opt_remplacement_absent')
  // IDÉE 121 de l'assistant : « Demander à l'assistant » sur cette case.
  const demanderAssistant = useOption('opt_asst_demander_selection')
  const [recherche, setRecherche] = useState('')
  // REMPLAÇANTS CHERCHÉS À LA FRAPPE (option, liste 7) : rien n'est chargé avant 2 lettres.
  const optFrappe = useOption('opt_remplacants_frappe')
  const tous = useRemplacants(vue === 'remplacement' && !optFrappe)
  const cherches = useRemplacantsCherches(recherche, vue === 'remplacement' && optFrappe)
  const remplacants = optFrappe ? cherches : tous
  const tropCourt = optFrappe && recherche.trim().length < 2

  /**
   * Poser une lettre ne change QUE le pointage : ni la fiche, ni la
   * liste des sorties, ni la paie. On ne rechargeait pourtant les dix
   * listes à chaque clic — et l'on clique trois cents fois par mois.
   */
  const rafraichirPointage = () => {
    for (const cle of ['pointages-des-annexes', 'site-week-pointages', 'site-pointages']) {
      qc.invalidateQueries({ queryKey: [cle] })
    }
  }

  /** Un remplacement touche en plus le tableau de paie du remplaçant. */
  const rafraichirRemplacement = () => {
    rafraichirPointage()
    for (const cle of ['remplacements-du-mois', 'paie-remplacants']) {
      qc.invalidateQueries({ queryKey: [cle] })
    }
  }

  /** Une sortie, ou son annulation, remue tout le reste. */
  const rafraichirTout = () => {
    rafraichirRemplacement()
    for (const cle of ['employees', 'employes-des-annexes', 'employees-sortis',
                       'sorties', 'sorties-archive', 'lignes-paie']) {
      qc.invalidateQueries({ queryKey: [cle] })
    }
  }

  // Un seul appel, qu'il y ait déjà quelque chose sur la case ou non :
  // la fonction pose la lettre demandée et remplace ce qui s'y trouvait.
  // Deviner ici menait au refus « il a déjà un pointage ce jour-là »
  // quand l'écran ne voyait pas la journée — celle, par exemple, qu'un
  // agent venait d'envoyer en photo le matin même.
  // LISTES 6 ET 7 (BLOC 135) : case immédiate, clics groupés, reprise après coupure.
  const envoi = {
    immediate: useOption('opt_case_immediate'), groupes: useOption('opt_clics_groupes'),
    reprise: useOption('opt_reprise_coupure'), compte: profile?.user_id ?? '',
  }
  const parLaFile = envoi.immediate || envoi.groupes || envoi.reprise
  const poser = useMutation({
    // Par la file, la case part même sans réseau : c'est la file qui attend internet.
    networkMode: parLaFile ? 'always' : 'online',
    mutationFn: async (type: string) => {
      if (parLaFile) {
        const p = envoyerCase(qc, { employee: employee.id, date, type }, envoi)
        // Case immédiate : on n'attend pas la base ; un refus entoure la case de rouge.
        if (envoi.immediate) { p.catch(() => { /* la grille se relit et montre la case en rouge */ }); return }
        await p
        return
      }
      const { error } = await supabase.rpc('marquer_present', {
        p_employee_id: employee.id, p_date: date, p_type: type,
      })
      if (error) throw error
    },
    onSuccess: (_d, type) => {
      onGeste?.(pointage, type)
      // Par la file, c'est elle qui relit la grille, une fois le lot parti.
      if (!parLaFile) rafraichirPointage()
      onPose?.(type); onFerme()
    },
  })

  const effacer = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('supprimer_pointage', { p_pointage_id: pointage!.id })
      if (error) throw error
    },
    onSuccess: () => { onGeste?.(pointage, null); rafraichirPointage(); onFerme() },
  })

  const remplacer = useMutation({
    mutationFn: async (remplacantId: string) => {
      const { error } = await supabase.rpc('poser_remplacement', {
        p_remplacant: remplacantId, p_employee: employee.id, p_date: date,
      })
      if (error) throw error
    },
    onSuccess: () => { rafraichirRemplacement(); onFerme() },
  })

  const retirerRemplacement = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('retirer_remplacement', {
        p_employee: employee.id, p_date: date,
      })
      if (error) throw error
    },
    onSuccess: () => { rafraichirRemplacement(); onFerme() },
  })

  const annulerSortie = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('annuler_sortie_employe', {
        p_employee: employee.id,
      })
      if (error) throw error
    },
    onSuccess: () => { rafraichirTout(); onFerme() },
  })

  const sortir = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('sortir_employe_depuis', {
        p_employee: employee.id, p_date: date,
      })
      if (error) throw error
    },
    onSuccess: () => { rafraichirTout(); onFerme() },
  })

  const erreur = poser.error ?? effacer.error ?? remplacer.error
    ?? retirerRemplacement.error ?? sortir.error ?? annulerSortie.error
  // Ce que la case porte déjà : une journée en attente de validation
  // porte elle aussi une lettre, et la pastille doit la montrer —
  // sinon le bureau repose la même lettre en croyant la case vide.
  const actuel = pointage && pointage.status !== 'refused' ? pointage.type_garde : null
  const estConge = Boolean(pointage?.conge_id)
  // Le poste d'un parti doit être tenu, celui d'un absent aussi, et
  // celui d'une case encore vide tout autant : on ne refuse que la
  // journée effectivement travaillée.
  const remplacable = sorti || !JOURNEES_TRAVAILLEES.includes(String(actuel))

  const q = recherche.trim().toLowerCase()
  const liste = (tropCourt ? [] : remplacants.data ?? []).filter(
    (r) => r.actif && (!q || r.nom_prenom.toLowerCase().includes(q)
      || String(r.matricule ?? '').includes(q)),
  )

  // ── Où le poser ────────────────────────────────────────────────
  //
  // Sous le curseur, et replié vers l'intérieur quand il n'y a plus la
  // place : un menu dont la dernière ligne tombe hors de l'écran ne
  // vaut pas mieux que pas de menu. On mesure APRÈS le rendu, avant
  // que le navigateur ne peigne — sinon on le verrait sauter.
  const boite = useRef<HTMLDivElement>(null)
  const [pose, setPose] = useState<{ left: number; top: number } | null>(null)

  useLayoutEffect(() => {
    if (!ancre || !boite.current) return
    const MARGE = 8
    const r = boite.current.getBoundingClientRect()
    const l = Math.max(MARGE, Math.min(ancre.x + 4, window.innerWidth - r.width - MARGE))
    const t = ancre.y + 4 + r.height > window.innerHeight - MARGE
      ? Math.max(MARGE, ancre.y - r.height - 4)
      : ancre.y + 4
    setPose({ left: l, top: t })
  }, [ancre, vue, liste.length, erreur])

  // ── Le clavier ─────────────────────────────────────────────────
  //
  // Échap ferme — ou revient au menu quand on est dans une sous-vue.
  // Sur le menu, la lettre de l'option suffit : X, D, T, R, M, C, A.
  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        if (vue === 'menu') onFerme()
        else setVue('menu')
        return
      }
      if (vue !== 'menu' || sorti || estConge) return
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const choix = CHOIX.find((c) => c.touche === e.key.toLowerCase())
      if (choix) {
        e.preventDefault()
        poser.mutate(choix.code)
      }
    }
    window.addEventListener('keydown', touche)
    return () => window.removeEventListener('keydown', touche)
  }, [vue, sorti, estConge, poser, onFerme])

  return (
    // La couche transparente attrape le clic à côté. Pas de voile
    // sombre : on doit continuer de voir la grille derrière, c'est
    // elle qu'on est en train de remplir.
    <div className="modale fixed inset-0 z-[60]" onClick={onFerme}>
      <div
        ref={boite}
        style={pose
          ? { position: 'fixed', left: pose.left, top: pose.top }
          : ancre
            // Le premier rendu sert à la mesure : on le pose hors de
            // vue plutôt que de le laisser clignoter au mauvais endroit.
            ? { position: 'fixed', left: -9999, top: 0 }
            : undefined}
        className={`w-72 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl ${
          ancre ? '' : 'mx-auto mt-24 max-w-xs'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b border-slate-100 px-3 py-2">
          <p className="truncate text-sm font-semibold text-slate-900">{employee.nom_prenom}</p>
          <p className="text-xs text-slate-500">{site.name} · {formatDateFr(date)}</p>
        </div>

        {estConge && (
          <p className="border-b border-sky-100 bg-sky-50 px-4 py-2 text-xs text-sky-800">
            Ce jour fait partie d’un congé enregistré : il se modifie depuis la fiche.
          </p>
        )}

        {erreur && (
          <div className="px-3 pt-2">
            <ErrorNote>{(erreur as Error).message}</ErrorNote>
          </div>
        )}

        {/* ── Le menu ────────────────────────────────────────────── */}
        {sorti && vue === 'menu' && (
          <p className="border-b border-slate-100 bg-slate-50 px-4 py-2 text-xs text-slate-600">
            Parti le {employee.date_sortie ? formatDateFr(employee.date_sortie) : '—'} : ce
            jour n’est plus à lui. On peut y poser un remplaçant, ou annuler la sortie.
          </p>
        )}

        {vue === 'menu' && (
          <>
            <ul className="py-1">
              {!sorti && CHOIX.map((c) => (
                <li key={c.code}>
                  <button
                    disabled={estConge || poser.isPending}
                    onClick={() => poser.mutate(c.code)}
                    className={`flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-sm disabled:opacity-40 ${c.fond}`}
                  >
                    {/* La pastille a la couleur qu'aura la case : on
                        reconnaît l'option sans lire la ligne. */}
                    <span className={`flex h-5 w-7 shrink-0 items-center justify-center rounded text-[10px] font-bold ${gardeCouleur(c.code)}`}>
                      {gardeSymbole(c.code)}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-slate-700">{c.libelle}</span>
                    {actuel === c.code && (
                      <span className="shrink-0 text-xs text-slate-500">●</span>
                    )}
                    <span className="shrink-0 text-[10px] text-slate-300 uppercase">
                      {c.touche}
                    </span>
                  </button>
                </li>
              ))}

              <li className="my-1 border-t border-slate-100" />

              {/* Remplacement : seulement sur une absence, et dit
                  pourquoi quand il ne s'offre pas. */}
              <li>
                {remplacant ? (
                  <button
                    onClick={() => retirerRemplacement.mutate()}
                    disabled={retirerRemplacement.isPending}
                    className="flex w-full items-center justify-between px-3 py-1.5 text-left text-sm font-medium text-amber-700 hover:bg-amber-50 disabled:opacity-40"
                  >
                    <span className="min-w-0 truncate">
                      Remplacé par {remplacant.nom}
                    </span>
                    <span className="shrink-0 text-xs">retirer</span>
                  </button>
                ) : (
                  <button
                    onClick={() => setVue('remplacement')}
                    disabled={!remplacable}
                    title={remplacable
                      ? 'Choisir un remplaçant'
                      : 'Cette personne a travaillé ce jour-là : il n’y a personne à remplacer.'}
                    className="w-full px-3 py-1.5 text-left text-sm font-medium text-amber-700 hover:bg-amber-50 disabled:opacity-40"
                  >
                    Remplacement…
                  </button>
                )}
              </li>

              {/* Qui peut venir à la place d'un absent (option) */}
              {optionRemplacement && actuel === 'AJ' && (
                <li>
                  <button
                    onClick={() => setVue('libres')}
                    className="w-full px-3 py-1.5 text-left text-sm font-medium text-emerald-700 hover:bg-emerald-50"
                  >
                    Agents libres ce jour-là…
                  </button>
                </li>
              )}

              {demanderAssistant && (
                <li>
                  <button
                    data-testid="menu-demander-assistant"
                    onClick={() => {
                      window.dispatchEvent(new CustomEvent('assistant:demander', { detail: {
                        texte: `Qu’est-ce qui ne va pas ici ? (${employee.nom_prenom}, ${formatDateFr(date)})`,
                        plus2: { genre: 'plus2', n: 121, liste: [`${employee.id}|${date}`] },
                      } }))
                      onFerme()
                    }}
                    className="w-full px-3 py-1.5 text-left text-sm font-medium text-slate-600 hover:bg-slate-100"
                  >
                    Demander à l’assistant
                  </button>
                </li>
              )}

              {!sorti && pointage?.status === 'validated' && !estConge
                && !pointage.photo_path && (
                <li>
                  <button
                    onClick={() => effacer.mutate()}
                    disabled={effacer.isPending}
                    className="w-full px-3 py-1.5 text-left text-sm font-medium text-slate-500 hover:bg-slate-100 disabled:opacity-40"
                  >
                    Effacer la journée
                  </button>
                </li>
              )}

              <li className="my-1 border-t border-slate-100" />
              {employee.date_sortie ? (
                <li>
                  <button
                    onClick={() => setVue('annulation')}
                    className="w-full px-3 py-1.5 text-left text-sm font-semibold text-amber-700 hover:bg-amber-50"
                  >
                    Annuler la sortie…
                  </button>
                </li>
              ) : (
                <li>
                  <button
                    onClick={() => setVue('sortie')}
                    className="w-full px-3 py-1.5 text-left text-sm font-semibold text-red-600 hover:bg-red-50"
                  >
                    Sortie…
                  </button>
                </li>
              )}
            </ul>
          </>
        )}

        {/* ── Les agents libres pour couvrir l'absent (option) ───── */}
        {vue === 'libres' && (
          <div className="max-h-80 overflow-y-auto p-3">
            <AgentsLibres employeeId={employee.id} jour={date} />
            <button
              onClick={() => setVue('menu')}
              className="mt-2 text-xs font-medium text-slate-500 underline"
            >
              Retour
            </button>
          </div>
        )}

        {/* ── Choisir un remplaçant ──────────────────────────────── */}
        {vue === 'remplacement' && (
          <div className="p-3">
            <input
              autoFocus
              type="search"
              value={recherche}
              onChange={(e) => setRecherche(e.target.value)}
              placeholder="Chercher un remplaçant…"
              className="mb-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <ul className="max-h-60 overflow-y-auto rounded-lg border border-slate-200">
              {remplacants.isLoading && (
                <li className="px-3 py-2 text-sm text-slate-500">Chargement…</li>
              )}
              {tropCourt && (
                <li className="px-3 py-2 text-sm text-slate-500">Tapez 2 lettres du nom ou le matricule…</li>
              )}
              {!tropCourt && !remplacants.isLoading && liste.length === 0 && (
                <li className="px-3 py-2 text-sm text-slate-500">
                  {q ? 'Personne de ce nom.' : 'Aucun remplaçant enregistré.'}
                </li>
              )}
              {liste.map((r) => (
                <li key={r.id} className="border-b border-slate-100 last:border-0">
                  <button
                    onClick={() => remplacer.mutate(r.id)}
                    disabled={remplacer.isPending}
                    className="w-full px-3 py-2 text-left hover:bg-slate-50 disabled:opacity-40"
                  >
                    <span className="block truncate text-sm font-medium text-slate-800">
                      {r.nom_prenom}
                    </span>
                    <span className="block text-xs text-slate-500">
                      {r.matricule != null ? `Mat. ${r.matricule}` : '—'}
                      {r.tarif_journalier != null
                        ? ` · ${r.tarif_journalier} DH / jour`
                        : ' · 100 DH / jour'}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <button
              onClick={() => setVue('menu')}
              className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              Retour
            </button>
          </div>
        )}

        {/* ── Annuler la sortie ──────────────────────────────────── */}
        {vue === 'annulation' && (
          <div className="p-4">
            <p className="text-sm text-slate-700">
              Remettre <strong>{employee.nom_prenom}</strong> en poste, et effacer sa
              sortie du{' '}
              <strong>
                {employee.date_sortie ? formatDateFr(employee.date_sortie) : '—'}
              </strong>{' '}
              ?
            </p>
            <p className="mt-2 text-xs text-slate-500">
              Les journées retirées au moment de la sortie reviennent telles qu’elles
              étaient, sauf celles repointées depuis. Son départ quitte la section
              Sorties. Une sortie déjà validée, elle, ne s’annule plus.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={() => setVue('menu')}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Annuler
              </button>
              <button
                onClick={() => annulerSortie.mutate()}
                disabled={annulerSortie.isPending}
                className="rounded-lg bg-amber-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-40"
              >
                {annulerSortie.isPending ? '…' : 'Le remettre en poste'}
              </button>
            </div>
          </div>
        )}

        {/* ── Confirmer la sortie ────────────────────────────────── */}
        {vue === 'sortie' && (
          <div className="p-4">
            <p className="text-sm text-slate-700">
              <strong>{employee.nom_prenom}</strong> ne travaille plus à partir du{' '}
              <strong>{formatDateFr(date)}</strong>.
            </p>
            <p className="mt-2 text-xs text-slate-500">
              Son dernier jour payé est la veille : c’est cette date que porteront sa
              fiche, la paie et la section Sorties. À partir de la case cliquée, les
              journées sont retirées — gardées de côté, l’annulation les rend.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={() => setVue('menu')}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Annuler
              </button>
              <button
                onClick={() => sortir.mutate()}
                disabled={sortir.isPending}
                className="rounded-lg bg-red-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-40"
              >
                {sortir.isPending ? '…' : 'Le sortir'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
