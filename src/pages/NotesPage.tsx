import { useMots } from '../lib/langue'
import { useEffect, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { estAdministrateur } from '../lib/roles'
import { formatDateFr } from '../lib/dates'
import { EmptyState, ErrorNote, Spinner } from '../components/ui'
import { TYPES_NOTE, typeNoteDe } from '../lib/typesNote'
import { useOption } from '../lib/options'
import { estSuperviseur } from '../lib/superviseur'
import { photoReduite } from '../lib/demandesRh'
import { dataUrlEnBlob, deposerPiece, ouvrirPiece } from '../lib/piecesNotes'

/**
 * LES NOTES.
 *
 * Un carnet par personne : ce qu'on a à faire, ce qu'on a dit au
 * client, ce qu'il faudra vérifier lundi. Chacun écrit les siennes et
 * ne voit que les siennes.
 *
 * L'administrateur, lui, les voit toutes, avec le nom de l'auteur et la
 * date — il en répond. Il peut en effacer une, mais pas la récrire : une
 * note porte un nom, et ce nom doit rester celui de qui l'a écrite.
 *
 * Tout cela est tenu par la base : un compte ordinaire qui demanderait
 * les notes d'un autre n'en recevrait aucune.
 */

interface Note {
  id: string
  auteur: string
  auteur_nom: string | null
  company_id: string | null
  societe: string | null
  titre: string | null
  texte: string
  cree_le: string
  modifie_le: string | null
  est_la_mienne: boolean
  /** Le geste noté. Nul pour les notes écrites avant les types. */
  type: string | null
  date_effet: string | null
  solde_legalise: boolean
  demission_legalisee: boolean
  employee_id: string | null
  /** Les noms viennent des fiches, à chaque lecture : ils sont à jour. */
  agent_nom: string | null
  agent_site: string | null
  remplacant_nom: string | null
  remplacant_site: string | null
}

interface EtatNote { id: string; a_faire: boolean; fait_le: string | null; fait_par_nom: string | null }

/** Le mot qu'on tape juste avant le curseur, s'il commence par @ ou # (liste 8). */
function motEnCours(texte: string, curseur: number): { signe: '@' | '#'; mot: string; debut: number } | null {
  const avant = texte.slice(0, curseur)
  const m = /(^|\s)([@#])([^\s@#]{0,30})$/.exec(avant)
  if (!m) return null
  return { signe: m[2] as '@' | '#', mot: m[3], debut: curseur - m[3].length - 1 }
}

export default function NotesPage() {
  const mots = useMots()
  const { companyId } = useParams()
  const { profile } = useAuth()
  const estAdmin = estAdministrateur(profile?.role)
  const qc = useQueryClient()

  // CTRL+F TROUVE LES NOTES (liste 8) : « notes?q=… » arrive avec le mot cherché.
  const [params] = useSearchParams()
  const [recherche, setRecherche] = useState(() => params.get('q') ?? '')
  const [auteurFiltre, setAuteurFiltre] = useState('')
  const [enEdition, setEnEdition] = useState<Note | 'nouvelle' | null>(null)
  const [typeFiltre, setTypeFiltre] = useState('')
  // Le texte libre se lit en dépliant la ligne : la ligne elle-même dit
  // déjà l'essentiel.
  const [deplie, setDeplie] = useState<string | null>(null)

  const notes = useQuery({
    queryKey: ['notes', auteurFiltre, recherche, typeFiltre],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('lire_notes', {
        p_auteur: auteurFiltre || null,
        p_recherche: recherche.trim() || null,
        p_type: typeFiltre || null,
      })
      if (error) throw error
      return data as Note[]
    },
  })

  const auteurs = useQuery({
    queryKey: ['auteurs-notes'],
    enabled: estAdmin,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('auteurs_de_notes')
      if (error) throw error
      return data as { auteur: string; nom: string | null; combien: number }[]
    },
  })

  /* RAPPEL SUR UNE NOTE (option, liste 4) : ses notes datées, à part,
     pour ne pas toucher à la lecture des notes. */
  const optRappel = useOption('opt_rappel_note')
  const rappels = useQuery({
    queryKey: ['mes-rappels-notes'],
    enabled: optRappel,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('mes_rappels_notes')
      if (error) return new Map<string, string>()
      return new Map(((data ?? []) as { id: string; rappel_le: string }[]).map((r) => [r.id, r.rappel_le]))
    },
  })
  const rappelDe = (id: string) => (optRappel ? rappels.data?.get(id) : undefined) ?? null

  /* PIÈCE JOINTE (option, liste 5) et PHOTO DU TÉLÉPHONE (option, liste 5) :
     les pièces se lisent à part, pour ne pas toucher à la lecture des notes. */
  const optPiece = useOption('opt_piece_jointe_note')
  const optPhotoTel = useOption('opt_photo_note_telephone') && estSuperviseur(profile?.role)
  const avecPieces = optPiece || optPhotoTel
  const idsNotes = (notes.data ?? []).map((n) => n.id)
  const pieces = useQuery({
    queryKey: ['pieces-notes', idsNotes.join(',')],
    enabled: avecPieces && idsNotes.length > 0,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('pieces_des_notes', { p_ids: idsNotes })
      if (error) return new Map<string, { piece_chemin: string; piece_nom: string | null }>()
      return new Map(((data ?? []) as { id: string; piece_chemin: string; piece_nom: string | null }[])
        .map((p) => [p.id, p]))
    },
  })

  /* NOTE À FAIRE (liste 8, idée 529) : l'état se lit à part, comme les pièces. */
  const optAFaire = useOption('opt_note_a_faire')
  const etats = useQuery({
    queryKey: ['etat-notes', idsNotes.join(',')],
    enabled: optAFaire && idsNotes.length > 0,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('etat_des_notes', { p_ids: idsNotes })
      if (error) return new Map<string, EtatNote>()
      return new Map(((data ?? []) as EtatNote[]).map((e) => [e.id, e]))
    },
  })
  const etatDe = (id: string) => (optAFaire ? etats.data?.get(id) : undefined) ?? null
  const cocher = useMutation({
    mutationFn: async (v: { id: string; fait: boolean }) => {
      const { error } = await supabase.rpc('poser_note_a_faire', { p_id: v.id, p_a_faire: null, p_fait: v.fait })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['etat-notes'] }),
  })

  const supprimer = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('supprimer_note', { p_id: id })
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['notes'] })
      qc.invalidateQueries({ queryKey: ['auteurs-notes'] })
    },
  })

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-5">
        <h1 className="mb-1 text-xl font-semibold text-slate-900">{mots('notes')}</h1>
        <p className="text-sm text-slate-500">
          {estAdmin
            ? mots('notesToutes')
            : mots('notesCarnet')}
        </p>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
          placeholder={mots('chercherNotes')}
          className="w-full max-w-xs rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        {estAdmin && (
          <select
            value={auteurFiltre}
            onChange={(e) => setAuteurFiltre(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">{mots('tousLesAuteurs')}</option>
            {(auteurs.data ?? []).map((a) => (
              <option key={a.auteur} value={a.auteur}>
                {a.nom ?? 'sans nom'} ({a.combien})
              </option>
            ))}
          </select>
        )}
        <select
          value={typeFiltre}
          onChange={(e) => setTypeFiltre(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="">{mots('tousLesTypes')}</option>
          {TYPES_NOTE.map((t) => (
            <option key={t.cle} value={t.cle}>{mots('noteLong_' + t.cle)}</option>
          ))}
        </select>
        <button
          onClick={() => setEnEdition('nouvelle')}
          className="ml-auto rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
        >{mots('ajouterNote')}</button>
      </div>

      {notes.isLoading && <Spinner label={mots('chargement')} />}
      {notes.error && <ErrorNote>{(notes.error as Error).message}</ErrorNote>}
      {supprimer.error && <ErrorNote>{(supprimer.error as Error).message}</ErrorNote>}
      {cocher.error && <ErrorNote>{(cocher.error as Error).message}</ErrorNote>}

      {!notes.isLoading && (notes.data ?? []).length === 0 && (
        <EmptyState>
          {recherche ? mots('aucuneNoteTrouvee') : mots('aucuneNote')}
        </EmptyState>
      )}

      <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
        {(notes.data ?? []).map((n) => {
          const t = typeNoteDe(n.type)
          const ouvert = deplie === n.id
          return (
          <li key={n.id} className="px-4 py-3">
            {/* ── CE QUE LA LIGNE DIT SANS QU'ON CLIQUE ──
                Le type, qui est concerné et où, qui tient le poste, et
                pour une démission l'état des deux légalisations. Il
                fallait auparavant ouvrir chaque note pour l'apprendre,
                et sur deux cents notes personne ne les ouvrait. */}
            <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
              <span className={`shrink-0 rounded px-2 py-0.5 text-xs font-semibold ${
                t ? t.couleur : 'bg-slate-100 text-slate-600'
              }`}>
                {t ? mots('note_' + t.cle) : mots('noteCourt')}
              </span>
              {etatDe(n.id)?.a_faire && (
                <label data-testid="note-fait" className={`flex shrink-0 cursor-pointer items-center gap-1.5 rounded px-2 py-0.5 text-xs font-semibold ${
                  etatDe(n.id)?.fait_le ? 'bg-emerald-100 text-emerald-800' : 'bg-orange-100 text-orange-800'}`}>
                  <input type="checkbox" className="size-3.5" checked={Boolean(etatDe(n.id)?.fait_le)}
                    disabled={cocher.isPending || !(n.est_la_mienne || estAdmin)}
                    onChange={(e) => cocher.mutate({ id: n.id, fait: e.target.checked })} />
                  {etatDe(n.id)?.fait_le ? 'Fait' : 'À faire'}
                </label>
              )}

              <span className="min-w-0 flex-1">
                {n.agent_nom ? (
                  <span className="block text-sm font-semibold text-slate-900">
                    {n.agent_nom}
                    {n.agent_site && (
                      <span className="ml-1.5 font-normal text-slate-500">
                        · {n.agent_site}
                      </span>
                    )}
                  </span>
                ) : (
                  <span className="block truncate text-sm font-semibold text-slate-900">
                    {n.titre || 'Sans titre'}
                  </span>
                )}

                {/* Qui tient le poste à sa place. */}
                {n.remplacant_nom && (
                  <span className="block text-sm text-slate-700">
                    remplacé par <strong className="font-semibold">{n.remplacant_nom}</strong>
                    {n.remplacant_site && (
                      <span className="text-slate-500"> · {n.remplacant_site}</span>
                    )}
                  </span>
                )}

                {/* Les deux légalisations d'une démission : ce sont
                    elles qui bloquent un dossier. */}
                {t?.legalisations && (
                  <span className="mt-0.5 flex flex-wrap gap-x-3 text-xs">
                    <Legalisation faite={n.solde_legalise} quoi="solde de compte légalisé" />
                    <Legalisation faite={n.demission_legalisee} quoi="démission légalisée" />
                  </span>
                )}

                {n.agent_nom && n.titre && (
                  <span className="block truncate text-xs text-slate-500">{n.titre}</span>
                )}
              </span>

              <span className="shrink-0 text-right text-xs text-slate-400">
                {n.date_effet && (
                  <span className="block font-medium text-slate-600">
                    {t?.motDate ?? mots('motLe')} {formatDateFr(n.date_effet)}
                  </span>
                )}
                {rappelDe(n.id) && (
                  <span className="block font-medium text-violet-700">
                    {mots('rappelLe')} {formatDateFr(rappelDe(n.id))}
                  </span>
                )}
                <span className="block">
                  {mots('noteLe')} {formatDateFr(n.cree_le.slice(0, 10))}
                  {n.modifie_le && ` · ${mots('modifiee')}`}
                </span>
                {etatDe(n.id)?.fait_le && (
                  <span className="block font-medium text-emerald-700">
                    Fait le {formatDateFr(etatDe(n.id)!.fait_le!.slice(0, 10))}
                    {etatDe(n.id)?.fait_par_nom ? ` par ${etatDe(n.id)!.fait_par_nom}` : ''}
                  </span>
                )}
                {estAdmin && !n.est_la_mienne && (
                  <span className="block font-medium text-sky-700">
                    {mots('par')} {n.auteur_nom ?? mots('compteSupprime')}
                  </span>
                )}
              </span>
            </div>

            {/* Le texte libre : au second regard. */}
            {n.texte.trim() !== '' && (
              ouvert ? (
                <p className="mt-2 rounded-lg bg-slate-50 p-2.5 text-sm whitespace-pre-wrap text-slate-700">
                  {n.texte}
                </p>
              ) : (
                <button
                  onClick={() => setDeplie(n.id)}
                  className="mt-1 text-xs font-medium text-slate-500 underline decoration-dotted hover:text-slate-800"
                >{mots('voirNoteEcrite')}</button>
              )
            )}
            {ouvert && (
              <button
                onClick={() => setDeplie(null)}
                className="mt-1 text-xs font-medium text-slate-500 hover:text-slate-800"
              >
                Replier
              </button>
            )}

            {avecPieces && pieces.data?.get(n.id) && (
              <button type="button" data-testid="piece-note"
                onClick={() => void ouvrirPiece(pieces.data!.get(n.id)!.piece_chemin).catch(() => { /* lien expiré */ })}
                className="mt-1.5 inline-flex max-w-full items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-800 hover:bg-sky-100">
                <span aria-hidden>📎</span>
                <span className="truncate">{pieces.data.get(n.id)!.piece_nom ?? mots('ouvrirPiece')}</span>
              </button>
            )}

            <div className="mt-2 flex gap-2">
              {n.est_la_mienne && (
                <button
                  onClick={() => setEnEdition(n)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >{mots('modifier')}</button>
              )}
              {(n.est_la_mienne || estAdmin) && (
                <button
                  onClick={() => supprimer.mutate(n.id)}
                  disabled={supprimer.isPending}
                  className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-40"
                >{mots('supprimer')}</button>
              )}
            </div>
          </li>
          )
        })}
      </ul>

      {enEdition && (
        <FormulaireNote
          note={enEdition === 'nouvelle' ? null : enEdition}
          companyId={companyId}
          rappel={optRappel ? (enEdition === 'nouvelle' ? '' : (rappelDe(enEdition.id) ?? '')) : null}
          aFaire={optAFaire ? (enEdition === 'nouvelle' ? false : Boolean(etatDe(enEdition.id)?.a_faire)) : null}
          piece={{ fichier: optPiece, photo: optPhotoTel,
                   actuelle: enEdition === 'nouvelle' ? null : (pieces.data?.get(enEdition.id)?.piece_nom ?? null) }}
          onClose={() => setEnEdition(null)}
          onEnregistre={() => {
            qc.invalidateQueries({ queryKey: ['notes'] })
            qc.invalidateQueries({ queryKey: ['auteurs-notes'] })
            qc.invalidateQueries({ queryKey: ['mes-rappels-notes'] })
            qc.invalidateQueries({ queryKey: ['pieces-notes'] })
            qc.invalidateQueries({ queryKey: ['etat-notes'] })
            qc.invalidateQueries({ queryKey: ['notes-agent'] })
            setEnEdition(null)
          }}
        />
      )}
    </div>
  )
}

/**
 * UNE LÉGALISATION : faite, ou pas encore.
 *
 * Les deux cases d'une démission. Tant qu'elles manquent, le dossier
 * n'est pas clos, et c'est exactement ce que l'administrateur cherche à
 * voir en parcourant la liste.
 */
function Legalisation({ faite, quoi }: { faite: boolean; quoi: string }) {
  return (
    <span className={`inline-flex items-center gap-1 font-medium ${
      faite ? 'text-emerald-700' : 'text-amber-700'
    }`}>
      <span aria-hidden>{faite ? '☑' : '☐'}</span>
      {quoi}
    </span>
  )
}

function FormulaireNote({
  note, companyId, rappel, aFaire: aFaireInitial, piece, onClose, onEnregistre,
}: {
  note: Note | null
  companyId: string | undefined
  /** NOTE À FAIRE (liste 8) : son état ; null quand l'option est éteinte. */
  aFaire: boolean | null
  /** La date de rappel (option) ; null quand l'option est éteinte. */
  rappel: string | null
  /** Pièce jointe (options, liste 5) : un fichier, une photo du téléphone, celle déjà posée. */
  piece: { fichier: boolean; photo: boolean; actuelle: string | null }
  onClose: () => void
  onEnregistre: () => void
}) {
  const mots = useMots()
  const [titre, setTitre] = useState(note?.titre ?? '')
  const [texte, setTexte] = useState(note?.texte ?? '')
  const [type, setType] = useState(note?.type ?? '')
  const [agent, setAgent] = useState(note?.employee_id ?? '')
  // Qui tient le poste : un employé de la société, ou un remplaçant.
  // Les deux listes sont distinctes en base ; ici c'est une seule
  // question, et la réponse dit d'elle-même d'où elle vient.
  const [tenuPar, setTenuPar] = useState('')
  // À la modification, la liste des noms arrive après coup : on y
  // retrouve celui que la note nomme déjà. La lecture ne rend que le
  // nom du remplaçant (c'est ce qui s'affiche), pas son identifiant.
  const [retrouve, setRetrouve] = useState(false)
  const [solde, setSolde] = useState(note?.solde_legalise ?? false)
  const [demissionLeg, setDemissionLeg] = useState(note?.demission_legalisee ?? false)
  const [dateEffet, setDateEffet] = useState(note?.date_effet ?? '')
  const [rappelLe, setRappelLe] = useState(rappel ?? '')
  const { profile } = useAuth()
  const optCompresse = useOption('opt_photos_compressees')
  const [fichier, setFichier] = useState<{ blob: Blob; nom: string } | null>(null)
  const [retirerPiece, setRetirerPiece] = useState(false)
  const camera = useRef<HTMLInputElement>(null)
  const fichierRef = useRef<HTMLInputElement>(null)
  const peutJoindre = (piece.fichier || piece.photo) && (!note || note.est_la_mienne)

  const t = typeNoteDe(type)

  // Le personnel de la société, et les remplaçants : de quoi nommer
  // l'agent concerné et celui qui le remplace.
  const employes = useQuery({
    queryKey: ['employes-note', companyId],
    enabled: Boolean(companyId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('employees')
        .select('id, nom_prenom, date_sortie')
        .eq('company_id', companyId!)
        .is('archive_le', null)
        .order('nom_prenom')
        .limit(1000)
      if (error) throw error
      return data as { id: string; nom_prenom: string; date_sortie: string | null }[]
    },
  })
  const remplacants = useQuery({
    queryKey: ['remplacants-note'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('remplacants')
        .select('id, nom_prenom')
        .is('archive_le', null)
        .order('nom_prenom')
        .limit(1000)
      if (error) throw error
      return data as { id: string; nom_prenom: string }[]
    },
  })

  /* LISTE 8 — @collègue, #agent et « à faire », chacun derrière son interrupteur. */
  const optMention = useOption('opt_mention_note')
  const optDiese = useOption('opt_note_diese')
  const [aFaire, setAFaire] = useState(aFaireInitial ?? false)
  const [lienAgent, setLienAgent] = useState(note && !typeNoteDe(note.type)?.agent ? (note.employee_id ?? '') : '')
  const [mentionnes, setMentionnes] = useState<{ user_id: string; nom: string }[]>([])
  const [enCours, setEnCours] = useState<{ signe: '@' | '#'; mot: string; debut: number } | null>(null)
  const zoneTexte = useRef<HTMLTextAreaElement>(null)
  const collegues = useQuery({
    queryKey: ['collegues-mentionnables'],
    enabled: optMention,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('collegues_mentionnables')
      if (error) return [] as { user_id: string; nom: string }[]
      return (data ?? []) as { user_id: string; nom: string }[]
    },
  })
  const sansAccents = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const propositions = !enCours ? [] : enCours.signe === '@'
    ? (optMention ? (collegues.data ?? []).filter((c) => sansAccents(c.nom).includes(sansAccents(enCours.mot)))
        .slice(0, 6).map((c) => ({ id: c.user_id, nom: c.nom })) : [])
    : (optDiese ? (employes.data ?? []).filter((e) => sansAccents(e.nom_prenom).includes(sansAccents(enCours.mot)))
        .slice(0, 6).map((e) => ({ id: e.id, nom: e.nom_prenom })) : [])
  const surTexte = (v: string, curseur: number) => {
    setTexte(v)
    setEnCours(optMention || optDiese ? motEnCours(v, curseur) : null)
  }
  const choisirProposition = (p: { id: string; nom: string }) => {
    if (!enCours) return
    const insere = `${enCours.signe}${p.nom} `
    const fin = enCours.debut + 1 + enCours.mot.length
    setTexte((x) => x.slice(0, enCours.debut) + insere + x.slice(fin))
    if (enCours.signe === '@') setMentionnes((m) => (m.some((x) => x.user_id === p.id) ? m : [...m, { user_id: p.id, nom: p.nom }]))
    else setLienAgent(p.id)
    setEnCours(null)
    setTimeout(() => zoneTexte.current?.focus(), 0)
  }

  useEffect(() => {
    if (retrouve || !note?.remplacant_nom) return
    const e = (employes.data ?? []).find((x) => x.nom_prenom === note.remplacant_nom)
    if (e) { setTenuPar(`emp:${e.id}`); setRetrouve(true); return }
    const r = (remplacants.data ?? []).find((x) => x.nom_prenom === note.remplacant_nom)
    if (r) { setTenuPar(`rem:${r.id}`); setRetrouve(true) }
  }, [retrouve, note?.remplacant_nom, employes.data, remplacants.data])

  const enregistrer = useMutation({
    mutationFn: async () => {
      if (!texte.trim() && !type) {
        throw new Error('Choisissez un type, ou écrivez quelque chose.')
      }
      if (t?.agent && !agent) {
        throw new Error('Dites de qui il s’agit : c’est tout l’intérêt de la ligne.')
      }
      // « emp:<id> » ou « rem:<id> » : la réponse porte sa provenance.
      const [quoi, id] = tenuPar ? tenuPar.split(':') : ['', '']
      const { data: idNote, error } = await supabase.rpc('enregistrer_note', {
        p_id: note?.id ?? null,
        p_titre: titre,
        p_texte: texte,
        p_company: note?.company_id ?? companyId ?? null,
        p_type: type || null,
        p_employee: t?.agent ? (agent || null) : (optDiese ? (lienAgent || null) : null),
        p_remplacant_employee: quoi === 'emp' ? id : null,
        p_remplacant: quoi === 'rem' ? id : null,
        p_solde_legalise: t?.legalisations ? solde : false,
        p_demission_legalisee: t?.legalisations ? demissionLeg : false,
        p_date_effet: t?.date ? (dateEffet || null) : null,
      })
      if (error) throw error
      // LISTE 8 : les collègues encore nommés dans le texte sont prévenus.
      const aPrevenir = mentionnes.filter((m) => texte.includes(`@${m.nom}`)).map((m) => m.user_id)
      if (optMention && idNote && aPrevenir.length > 0) {
        const { error: em } = await supabase.rpc('mentionner_collegues', { p_note: idNote, p_users: aPrevenir })
        if (em) throw em
      }
      if (aFaireInitial !== null && idNote && aFaire !== aFaireInitial) {
        const { error: ef } = await supabase.rpc('poser_note_a_faire', { p_id: idNote, p_a_faire: aFaire, p_fait: null })
        if (ef) throw ef
      }
      if (rappel !== null && rappelLe !== rappel && idNote) {
        const { error: e2 } = await supabase.rpc('poser_rappel_note', { p_id: idNote, p_jour: rappelLe || null })
        if (e2) throw e2
      }
      if (peutJoindre && idNote && profile && (fichier || retirerPiece)) {
        const chemin = fichier ? await deposerPiece(profile.user_id, 'notes', fichier.blob, fichier.nom, optCompresse) : null
        const { error: e3 } = await supabase.rpc('poser_piece_note', {
          p_id: idNote, p_chemin: chemin, p_nom: fichier?.nom ?? null })
        if (e3) throw e3
      }
    },
    onSuccess: onEnregistre,
  })

  return (
    <div className="modale fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
         onClick={onClose}>
      <div
        className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="mb-4 text-lg font-semibold text-slate-900">
          {note ? 'Modifier la note' : 'Nouvelle note'}
        </h2>

        {/* ── LE TYPE D'ABORD : il décide du reste du formulaire ── */}
        <label className="mb-1 block text-sm font-medium text-slate-700">
          Type de note
        </label>
        <select
          autoFocus
          value={type}
          onChange={(e) => setType(e.target.value)}
          className="mb-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="">{mots('noteLibre')}</option>
          {TYPES_NOTE.map((x) => (
            <option key={x.cle} value={x.cle}>{mots('noteLong_' + x.cle)}</option>
          ))}
        </select>

        {t?.agent && (
          <>
            <label className="mb-1 block text-sm font-medium text-slate-700">{mots('agentConcerne')}</label>
            <select
              value={agent}
              onChange={(e) => setAgent(e.target.value)}
              className="mb-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">— Choisir —</option>
              {(employes.data ?? []).map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nom_prenom}{e.date_sortie ? ' (sorti)' : ''}
                </option>
              ))}
            </select>
          </>
        )}

        {t?.remplacant && (
          <>
            <label className="mb-1 block text-sm font-medium text-slate-700">{mots('quiTientLePoste')}</label>
            <select
              value={tenuPar}
              onChange={(e) => setTenuPar(e.target.value)}
              className="mb-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">— Personne pour l’instant —</option>
              <optgroup label={mots('personnel')}>
                {(employes.data ?? []).filter((e) => !e.date_sortie).map((e) => (
                  <option key={e.id} value={`emp:${e.id}`}>{e.nom_prenom}</option>
                ))}
              </optgroup>
              <optgroup label={mots('remplacants')}>
                {(remplacants.data ?? []).map((r) => (
                  <option key={r.id} value={`rem:${r.id}`}>{r.nom_prenom}</option>
                ))}
              </optgroup>
            </select>
            <p className="mb-3 text-xs text-slate-400">
              Un poste vide est un poste perdu : c’est la question qui suit
              tout départ.
            </p>
          </>
        )}

        {t?.legalisations && (
          <div className="mb-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="mb-2 text-xs font-medium text-slate-600">{mots('faitLegaliser')}</p>
            <label className="mb-1.5 flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={solde}
                     onChange={(e) => setSolde(e.target.checked)} className="size-4" />{mots('soldeLegalise')}</label>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={demissionLeg}
                     onChange={(e) => setDemissionLeg(e.target.checked)} className="size-4" />{mots('demissionLegalisee')}</label>
          </div>
        )}

        {t?.date && (
          <>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              Date d’effet
            </label>
            <input
              type="date"
              value={dateEffet}
              onChange={(e) => setDateEffet(e.target.value)}
              className="mb-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </>
        )}

        <label className="mb-1 block text-sm font-medium text-slate-700">
          {mots('titre')} {t ? <span className="text-slate-400">({mots('facultatif')})</span> : null}
        </label>
        <input
          value={titre}
          onChange={(e) => setTitre(e.target.value)}
          placeholder={mots('facultatif')}
          className="mb-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />

        <label className="mb-1 block text-sm font-medium text-slate-700">
          {mots('noteEcrite')} {t ? <span className="text-slate-400">({mots('facultatif')})</span> : null}
        </label>
        <textarea
          ref={zoneTexte}
          value={texte}
          onChange={(e) => surTexte(e.target.value, e.target.selectionStart ?? e.target.value.length)}
          onKeyDown={(e) => {
            if (propositions.length > 0 && (e.key === 'Enter' || e.key === 'Tab')) { e.preventDefault(); choisirProposition(propositions[0]) }
            else if (e.key === 'Escape' && enCours) { e.preventDefault(); e.stopPropagation(); setEnCours(null) }
          }}
          rows={t ? 4 : 7}
          placeholder={t ? 'Ce que la ligne ne dit pas déjà…'
            : [optMention ? '@ pour prévenir un collègue' : '', optDiese ? '# pour rattacher un agent' : ''].filter(Boolean).join(' · ')}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        {propositions.length > 0 && (
          <ul data-testid="propositions-note" className="mt-1 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg">
            <li className="bg-slate-50 px-3 py-1 text-[11px] font-medium text-slate-500">
              {enCours?.signe === '@' ? 'Prévenir un collègue' : 'Rattacher la note à un agent'}
            </li>
            {propositions.map((p) => (
              <li key={p.id}>
                <button type="button" onMouseDown={(e) => { e.preventDefault(); choisirProposition(p) }}
                  className="block w-full px-3 py-1.5 text-left text-sm text-slate-800 hover:bg-emerald-50">
                  {enCours?.signe}{p.nom}
                </button>
              </li>
            ))}
          </ul>
        )}
        {(mentionnes.some((m) => texte.includes(`@${m.nom}`)) || (optDiese && !t?.agent && lienAgent)) && (
          <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
            {mentionnes.filter((m) => texte.includes(`@${m.nom}`)).map((m) => (
              <span key={m.user_id} className="rounded-full bg-sky-100 px-2 py-0.5 font-medium text-sky-800">
                {m.nom} sera prévenu(e)
              </span>
            ))}
            {optDiese && !t?.agent && lienAgent && (
              <span data-testid="note-rattachee" className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-900">
                Rattachée à {(employes.data ?? []).find((e) => e.id === lienAgent)?.nom_prenom ?? 'un agent'}
                <button type="button" onClick={() => setLienAgent('')} aria-label="Détacher" className="font-bold">×</button>
              </span>
            )}
          </div>
        )}

        {aFaireInitial !== null && (!note || note.est_la_mienne) && (
          <label className="mt-3 flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={aFaire} onChange={(e) => setAFaire(e.target.checked)} className="size-4"
                   data-testid="case-a-faire" />
            Note à faire : une case « Fait » à cocher quand ce sera réglé
          </label>
        )}

        {rappel !== null && (!note || note.est_la_mienne) && (
          <>
            <label className="mt-3 mb-1 block text-sm font-medium text-slate-700">{mots('meRappeler')}</label>
            <input type="date" value={rappelLe} onChange={(e) => setRappelLe(e.target.value)}
                   data-testid="rappel-note"
                   className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </>
        )}

        {peutJoindre && (
          <div className="mt-3" data-testid="piece-jointe-note">
            <p className="mb-1 text-sm font-medium text-slate-700">{mots('pieceJointe')}</p>
            <div className="flex flex-wrap items-center gap-2">
              {piece.photo && (
                <button type="button" onClick={() => camera.current?.click()}
                  className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700">
                  {mots('prendrePhoto')}
                </button>
              )}
              {piece.fichier && (<>
                <button type="button" onClick={() => fichierRef.current?.click()}
                  className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700">
                  {mots('choisirFichier')}
                </button>
                <input ref={fichierRef} type="file" accept="image/*,application/pdf" className="hidden"
                  onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { setFichier({ blob: f, nom: f.name }); setRetirerPiece(false) } }} />
              </>)}
              <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0]; e.target.value = ''
                  if (f) { setFichier({ blob: dataUrlEnBlob(await photoReduite(f)), nom: 'photo.jpg' }); setRetirerPiece(false) }
                }} />
            </div>
            {(fichier || (piece.actuelle && !retirerPiece)) && (
              <p className="mt-1.5 flex items-center gap-2 text-xs text-slate-600">
                <span aria-hidden>📎</span>
                <span className="min-w-0 truncate">{fichier?.nom ?? piece.actuelle}</span>
                <button type="button" onClick={() => { setFichier(null); setRetirerPiece(Boolean(piece.actuelle)) }}
                  className="font-medium text-red-700 underline">{mots('retirer')}</button>
              </p>
            )}
          </div>
        )}

        {enregistrer.error && (
          <div className="mt-3">
            <ErrorNote>{(enregistrer.error as Error).message}</ErrorNote>
          </div>
        )}

        <div className="mt-4 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >{mots('annuler')}</button>
          <button
            onClick={() => enregistrer.mutate()}
            disabled={(!texte.trim() && !type) || enregistrer.isPending}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
          >
            {enregistrer.isPending ? '…' : 'Enregistrer'}
          </button>
        </div>
      </div>
    </div>
  )
}
