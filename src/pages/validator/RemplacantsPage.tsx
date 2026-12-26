import { useEffect, useMemo, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { MOIS_FR, formatDateFr } from '../../lib/dates'
import { formatDH } from '../../lib/montants'
import { lireNombre } from '../../lib/nombreSaisi'
import { ChampDecimal, Compteur, EmptyState, ErrorNote, Spinner } from '../../components/ui'
import { champsManquants } from '../../lib/ficheIncomplete'
import { useAuth } from '../../contexts/AuthContext'
import { estAdministrateur } from '../../lib/roles'
import { useSites, useSitesPrincipaux, useSociete } from '../../lib/queries'
import RecusEspecePrint from '../../components/RecusEspecePrint'
import { useDoublons, texteDoublon } from '../../lib/doublons'
import { useDuplicata } from '../../lib/duplicata'
import EtatRemplacantsPrint from '../../components/EtatRemplacantsPrint'
import ChoixAvantImpression from '../../components/ChoixAvantImpression'
import { useOption } from '../../lib/options'
import { nomEnMajuscules } from '../../lib/verifications'
import { MiniPhoto, usePhotosListe } from '../../components/PhotosListe'
import PhotoProfil from '../../components/PhotoProfil'

/**
 * LES REMPLAÇANTS.
 *
 * Ils ne travaillent pour aucune société : ils vont où l'on a besoin
 * d'eux. La liste est donc la même depuis n'importe quel compte du
 * groupe — on tient une seule fiche par personne, et non une par
 * société comme c'était devenu l'usage.
 *
 * Chacun a son tableau de paie du mois : les journées qu'il a tenues,
 * chez qui, et ce qu'elles valent. Le montant d'une journée est figé
 * au moment où on la pose dans le pointage ; le relire ici ne le
 * recalcule pas.
 */

interface Remplacant {
  id: string
  matricule: number | null
  nom_prenom: string
  cin: string | null
  cnss: string | null
  date_naissance: string | null
  telephone: string | null
  adresse: string | null
  ville: string | null
  qualification: string | null
  mode_reglement: string | null
  banque: string | null
  rib: string | null
  tarif_journalier: number | null
  actif: boolean
  /** Le jour où il a pris un poste fixe, s'il l'a pris. */
  titularise_le: string | null
  photo_path: string | null
}

interface LignePaie {
  remplacant_id: string
  matricule: number | null
  nom_prenom: string
  mode_reglement: string | null
  banque: string | null
  rib: string | null
  jours: number
  montant: number
  par_societe: { societe: string; montant: number; date: string }[]
}

export default function RemplacantsPage() {
  const qc = useQueryClient()
  const maintenant = new Date()
  const [annee, setAnnee] = useState(maintenant.getFullYear())
  const [mois, setMois] = useState(maintenant.getMonth() + 1)
  const [recherche, setRecherche] = useState('')
  const [depuisEmploye, setDepuisEmploye] = useState(false)
  const [fiche, setFiche] = useState<Remplacant | null | 'nouveau'>(null)
  const [deplie, setDeplie] = useState<string | null>(null)
  const [aImprimer, setAImprimer] = useState<'choix-recus' | 'recus' | 'etat' | null>(null)
  const [aTitulariser, setATitulariser] = useState<Remplacant | null>(null)
  const { companyId } = useParams()
  const { data: societe } = useSociete(companyId)
  // REMPLAÇANTS DANS CTRL+F (liste 8) : « ?remplacant=… » ouvre sa fiche.
  const [params, setParams] = useSearchParams()
  // MENTION DUPLICATA (liste 8) : un talon déjà imprimé le porte.
  const duplicataRecus = useDuplicata('recu_remplacant', companyId)

  const { data: liste, isLoading } = useQuery({
    queryKey: ['remplacants-fiches'],
    queryFn: async (): Promise<Remplacant[]> => {
      const { data, error } = await supabase
        .from('remplacants').select('*').is('archive_le', null).order('nom_prenom')
      if (error) throw error
      return data as Remplacant[]
    },
  })
  const demande = params.get('remplacant')
  useEffect(() => {
    if (!demande || !liste) return
    const r = liste.find((x) => x.id === demande)
    if (r) setFiche(r)
    setParams((p) => { const n = new URLSearchParams(p); n.delete('remplacant'); return n }, { replace: true })
  }, [demande, liste, setParams])

  const { data: paie } = useQuery({
    queryKey: ['paie-remplacants', annee, mois],
    queryFn: async (): Promise<LignePaie[]> => {
      const { data, error } = await supabase.rpc('paie_remplacants', {
        p_annee: annee, p_mois: mois,
      })
      if (error) throw error
      return (data ?? []) as LignePaie[]
    },
  })

  const decalerMois = (pas: number) => {
    const d = new Date(annee, mois - 1 + pas, 1)
    setAnnee(d.getFullYear())
    setMois(d.getMonth() + 1)
  }

  const q = recherche.trim().toLowerCase()
  const paieParId = new Map((paie ?? []).map((p) => [p.remplacant_id, p]))

  /**
   * LE MOIS DE LA TITULARISATION LE GARDE ; LE SUIVANT NE LE MONTRE PLUS.
   *
   * Quelqu'un remplace du 1er au 14 et prend le poste le 15 : ce mois-là
   * il touche ses quatorze journées de joker — en espèces, contre reçu —
   * et son salaire d'employé pour la fin du mois. Il doit donc rester
   * dans cette liste jusqu'à la fin du mois.
   *
   * Dès le mois suivant il est du personnel : il n'a plus rien à faire
   * ici. Les mois passés, eux, le montrent toujours : c'est ce qu'ils
   * ont été.
   */
  // PHOTOS DES REMPLAÇANTS (option) : la petite photo ronde de la liste,
  // tous les liens d'un seul coup, comme dans Employés.
  const optPhotos = useOption('opt_remplacants_photos')
  // Idée 156 de l'assistant : les reçus imprimés sont notés pour « qui n'a pas son reçu ».
  const noterRecus = useOption('opt_asst_controle_remplacants')
  const { data: photos } = usePhotosListe((liste ?? []).map((r) => r.photo_path), optPhotos)
  const premierDuMoisAffiche =
    `${annee}-${String(mois).padStart(2, '0')}-01`
  /* LA CINQUIÈME LISTE (BLOC 134) : chercher aussi par téléphone, et les
     plus appelés (six derniers mois) en tête. */
  const optChercheTel = useOption('opt_recherche_remplacant')
  const optFrequents = useOption('opt_remplacants_frequents')
  const appels = useQuery({
    queryKey: ['remplacants-appels'],
    enabled: optFrequents,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('remplacants_appels')
      if (error) return new Map<string, number>()
      return new Map(((data ?? []) as { id: string; appels: number }[]).map((r) => [r.id, r.appels]))
    },
  })
  const chiffresQ = q.replace(/\D/g, '')
  const lignes = (liste ?? []).filter((r) => {
    if (r.titularise_le && r.titularise_le < premierDuMoisAffiche
        && !paieParId.has(r.id)) return false
    return !q || r.nom_prenom.toLowerCase().includes(q)
      || String(r.matricule ?? '').includes(q)
      || (optChercheTel && chiffresQ.length >= 2 && (r.telephone ?? '').replace(/\D/g, '').includes(chiffresQ))
  }).sort((a, b) => !optFrequents ? 0 : (appels.data?.get(b.id) ?? 0) - (appels.data?.get(a.id) ?? 0))
  /**
   * LE TALON D'UN REMPLAÇANT.
   *
   * Pas de matricule — il n'en a pas, il n'est pas sur les livres. Le
   * lieu est celui des sociétés où il a tenu un poste ce mois-ci : une
   * seule le plus souvent, deux ou trois pour ceux qu'on s'arrache.
   */
  const recus = useMemo(() => (paie ?? [])
    .filter((p) => Number(p.montant) > 0)
    .map((p) => ({
      id: p.remplacant_id,
      nom_prenom: p.nom_prenom,
      matricule: p.matricule,
      site_nom: [...new Set(p.par_societe.map((x) => x.societe))].join(' · ') || null,
      site_principal_nom: null,
      // Tous payés en espèces : pas d'avertissement « sans R.I.B. ».
      mode_reglement: 'Espèces',
      net_a_payer: Number(p.montant),
    })), [paie])
  /* LES REÇUS À ÉCARTER (23 déc. 2026, demande d'AYOUB) : comme l'ordre de
     virement de La Paie, on décoche avant d'imprimer ceux qui ne doivent
     pas sortir. Tous cochés au départ ; rien n'est modifié ailleurs. */
  const [recusChoisis, setRecusChoisis] = useState<typeof recus>([])

  const totalMois = (paie ?? []).reduce((s, p) => s + Number(p.montant), 0)
  const joursMois = (paie ?? []).reduce((s, p) => s + Number(p.jours), 0)

  return (
    <div className="mx-auto max-w-5xl">
      {aImprimer === 'etat' && (
        <EtatRemplacantsPrint
          lignes={paie ?? []}
          entreprise={societe?.name ?? ''}
          annee={annee}
          mois={mois}
          onClose={() => setAImprimer(null)}
        />
      )}
      {aImprimer === 'choix-recus' && (
        <ChoixAvantImpression
          titre={`Reçus d’espèces — ${MOIS_FR[mois - 1]} ${annee}`}
          lignes={recus}
          onClose={() => setAImprimer(null)}
          onValider={(choisies) => {
            setRecusChoisis(choisies); setAImprimer('recus')
            if (noterRecus && companyId) void supabase.from('assistant_partage').insert({ company_id: companyId, genre: 'impression',
              contenu: { quoi: 'recus_remplacants', annee, mois, remplacants: choisies.map((c) => c.id) } })
          }}
        />
      )}
      {aImprimer === 'recus' && (
        <RecusEspecePrint
          lignes={recusChoisis}
          entreprise={societe?.name ?? ''}
          annee={annee}
          mois={mois}
          duplicata={duplicataRecus}
          onClose={() => setAImprimer(null)}
        />
      )}
      <div className="mb-5">
        <h1 className="mb-1 text-xl font-semibold text-slate-900">Remplaçants</h1>
        <p className="text-sm text-slate-500">
          La même liste depuis n’importe quelle société : un remplaçant ne travaille
          pour aucune en particulier. Chacun porte son tableau de paie du mois.
        </p>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
          placeholder={optChercheTel ? 'Chercher un remplaçant (nom ou téléphone)…' : 'Chercher un remplaçant…'}
          className="w-full max-w-xs rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <div className="flex items-center gap-1">
          <button
            onClick={() => decalerMois(-1)}
            aria-label="Mois précédent"
            className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-600 hover:bg-slate-50"
          >
            ‹
          </button>
          <span className="min-w-36 text-center text-sm font-medium text-slate-700">
            {MOIS_FR[mois - 1]} {annee}
          </span>
          <button
            onClick={() => decalerMois(1)}
            aria-label="Mois suivant"
            className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-600 hover:bg-slate-50"
          >
            ›
          </button>
        </div>
        <button
          onClick={() => setFiche('nouveau')}
          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          + Remplaçant
        </button>
        <button
          onClick={() => setDepuisEmploye(true)}
          className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-100"
        >
          Ajouter un employé existant
        </button>
        {/* ── LE MOIS DES REMPLAÇANTS, SUR PAPIER
            Ils sont payés en espèces, tous, sans exception : pas de
            R.I.B., pas de virement. Il leur faut donc ce que touche
            n'importe quel agent payé en espèces — un talon signé par
            journée tenue — et au bureau la liste de ce qui sort de la
            caisse ce mois-ci. */}
        <button
          onClick={() => setAImprimer('etat')}
          disabled={(paie ?? []).length === 0}
          title="La feuille de caisse du mois, à garder au bureau"
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
        >
          État du mois
        </button>
        <button
          onClick={() => setAImprimer('choix-recus')}
          disabled={(paie ?? []).length === 0}
          title="Un talon à signer par remplaçant, pour l'argent remis en main propre"
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
        >
          Reçus d’espèces
        </button>

        <span className="ml-auto text-sm text-slate-500">
          {joursMois} journée{joursMois > 1 ? 's' : ''} · {formatDH(totalMois)}
        </span>
      </div>

      {isLoading && <Spinner label="Chargement…" />}
      {!isLoading && lignes.length === 0 && (
        <EmptyState>
          {q ? 'Personne de ce nom.' : 'Aucun remplaçant pour le moment.'}
        </EmptyState>
      )}

      {lignes.length > 0 && (
        <div className="mb-2"><Compteur n={lignes.length} sur={(liste ?? []).length} singulier="remplaçant" pluriel="remplaçants" /></div>
      )}
      {lignes.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {lignes.map((r) => {
            const p = paieParId.get(r.id)
            const jours = Number(p?.jours ?? 0)
            const manquants = champsManquants(r)
            const ouvert = deplie === r.id
            return (
              <li key={r.id}>
                <div className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <button
                    onClick={() => setDeplie(ouvert ? null : r.id)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-slate-600">
                      {r.matricule ?? '—'}
                    </span>
                    {optPhotos && (
                      <MiniPhoto url={r.photo_path ? photos?.get(r.photo_path) : null} nom={r.nom_prenom} taille={36} />
                    )}
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-slate-900">
                        {r.nom_prenom}
                        {r.titularise_le ? (
                          <span className="ml-2 rounded bg-emerald-100 px-1.5 py-0.5 text-xs font-medium text-emerald-800">
                            titularisé le {formatDateFr(r.titularise_le)}
                          </span>
                        ) : !r.actif ? (
                          <span className="ml-2 text-xs text-slate-400">inactif</span>
                        ) : null}
                      </span>
                      <span className="block truncate text-xs text-slate-500">
                        {r.qualification ?? '—'}
                        {r.tarif_journalier != null
                          ? ` · ${formatDH(r.tarif_journalier)} / jour`
                          : ' · 100,00 DH / jour (tarif commun)'}
                      </span>
                      {manquants.length > 0 && (
                        <span
                          className="block truncate text-xs font-medium text-red-600"
                          title={`À remplir : ${manquants.join(', ')}`}
                        >
                          {manquants.length} information{manquants.length > 1 ? 's' : ''} à remplir
                        </span>
                      )}
                    </span>
                  </button>

                  <span className="shrink-0 text-right">
                    <span className="block text-sm font-semibold tabular-nums text-slate-900">
                      {formatDH(Number(p?.montant ?? 0))}
                    </span>
                    <span className="block text-xs text-slate-500">
                      {jours} journée{jours > 1 ? 's' : ''}
                    </span>
                  </span>

                  {/* Il tient depuis des mois : on lui donne le poste.
                      La fiche d'employé se crée à partir de la sienne,
                      et sa fiche de joker se range sans s'effacer. */}
                  {r.actif && !r.titularise_le && (
                    <button
                      onClick={() => setATitulariser(r)}
                      title="Lui donner un poste fixe, à partir de ce mois-ci"
                      className="shrink-0 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                    >
                      Titulariser
                    </button>
                  )}

                  <button
                    onClick={() => setFiche(r)}
                    className="shrink-0 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    Fiche
                  </button>
                </div>

                {/* Le détail du mois : chaque journée, chez qui, pour combien. */}
                {ouvert && (
                  <Affectations remplacant={r.id} annee={annee} mois={mois} />
                )}
              </li>
            )
          })}
        </ul>
      )}

      {aTitulariser && companyId && (
        <ModaleTitularisation
          remplacant={aTitulariser}
          companyId={companyId}
          onClose={() => setATitulariser(null)}
          onFait={() => {
            setATitulariser(null)
            qc.invalidateQueries({ queryKey: ['remplacants-fiches'] })
            qc.invalidateQueries({ queryKey: ['employees'] })
            qc.invalidateQueries({ queryKey: ['employes-des-annexes'] })
          }}
        />
      )}

      {fiche !== null && (
        <FicheRemplacant
          remplacant={fiche === 'nouveau' ? null
            // Avec les photos, la fiche suit la liste : la photo déposée s'y voit aussitôt.
            : optPhotos ? (liste?.find((x) => x.id === fiche.id) ?? fiche) : fiche}
          onClose={() => setFiche(null)}
          onEnregistre={() => {
            qc.invalidateQueries({ queryKey: ['remplacants-fiches'] })
            qc.invalidateQueries({ queryKey: ['remplacants'] })
            qc.invalidateQueries({ queryKey: ['paie-remplacants'] })
            setFiche(null)
          }}
        />
      )}

      {depuisEmploye && (
        <DepuisEmploye
          onClose={() => setDepuisEmploye(false)}
          onRepris={() => {
            qc.invalidateQueries({ queryKey: ['remplacants-fiches'] })
            qc.invalidateQueries({ queryKey: ['remplacants'] })
          }}
        />
      )}
    </div>
  )
}

/**
 * SES AFFECTATIONS DU MOIS.
 *
 * Sous son nom : chez qui il est allé, quel jour, à la place de qui, et
 * sur quel site. C'est ce qu'on relit quand une société conteste une
 * journée — « le 14, chez Vigilma, au poste de X » se vérifie en une
 * ligne.
 */
function Affectations({
  remplacant, annee, mois,
}: { remplacant: string; annee: number; mois: number }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ['affectations-remplacant', remplacant, annee, mois],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('affectations_remplacant', {
        p_remplacant: remplacant, p_annee: annee, p_mois: mois,
      })
      if (error) throw error
      return data as {
        date_jour: string; societe: string; site_principal: string | null
        annexe: string | null; remplace: string | null; montant: number; motif: string | null
      }[]
    },
  })

  return (
    <div className="border-t border-slate-100 bg-slate-50 px-4 py-2">
      {isLoading && <Spinner label="Chargement…" />}
      {error && <ErrorNote>{(error as Error).message}</ErrorNote>}
      {!isLoading && (data ?? []).length === 0 && (
        <p className="text-sm text-slate-500">
          Aucune journée en {MOIS_FR[mois - 1].toLowerCase()}.
        </p>
      )}
      {(data ?? []).length > 0 && (
        <ul className="divide-y divide-slate-200">
          {(data ?? []).map((a, i) => (
            <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-3 py-1.5">
              <span className="min-w-0 text-sm">
                <span className="font-medium text-slate-800">
                  {formatDateFr(a.date_jour.slice(0, 10))}
                </span>
                <span className="text-slate-600"> · {a.societe}</span>
                {(a.site_principal || a.annexe) && (
                  <span className="text-slate-500">
                    {' · '}
                    {[a.site_principal, a.annexe].filter(Boolean).join(' — ')}
                  </span>
                )}
                <span className="block text-xs text-slate-500">
                  à la place de {a.remplace ?? '— poste vacant —'}
                  {a.motif ? ` · ${a.motif}` : ''}
                </span>
              </span>
              <span className="shrink-0 text-sm tabular-nums text-slate-800">
                {formatDH(Number(a.montant))}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/**
 * REPRENDRE DES EMPLOYÉS COMME REMPLAÇANTS.
 *
 * Un remplaçant est le plus souvent quelqu'un du groupe. Sa fiche
 * existe déjà, avec sa C.I.N., sa C.N.S.S. et son R.I.B. : on la
 * reprend telle quelle, au lieu de la retaper.
 *
 * La recherche porte sur TOUT le groupe, toutes sociétés, et dit qui
 * est déjà remplaçant. La personne reste affectée à son site : c'est
 * une seconde casquette, pas une mutation.
 */
function DepuisEmploye({
  onClose,
  onRepris,
}: {
  onClose: () => void
  onRepris: () => void
}) {
  const [q, setQ] = useState('')
  const [choisis, setChoisis] = useState<Set<string>>(new Set())
  const [bilan, setBilan] = useState<
    { nom: string; etat: string }[] | null
  >(null)

  const candidats = useQuery({
    queryKey: ['employes-pour-remplacant', q],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('employes_pour_remplacant', {
        p_recherche: q.trim() || null, p_limite: 60,
      })
      if (error) throw error
      return data as {
        employee_id: string; nom_prenom: string; matricule: number | null
        qualification: string | null; societe: string; site: string | null
        deja_remplacant: boolean
      }[]
    },
  })

  const reprendre = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('remplacant_depuis_employe', {
        p_employees: [...choisis],
      })
      if (error) throw error
      return data as { nom: string; etat: string }[]
    },
    onSuccess: (r) => { setBilan(r); setChoisis(new Set()); onRepris() },
  })

  const basculer = (id: string) => setChoisis((p) => {
    const n = new Set(p)
    if (n.has(id)) n.delete(id); else n.add(id)
    return n
  })

  return (
    <div className="modale fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
         onClick={onClose}>
      <div
        className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b border-slate-100 p-5">
          <h2 className="text-lg font-semibold text-slate-900">
            Ajouter un employé existant comme remplaçant
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Toutes les sociétés. Ses informations sont reprises telles quelles, et il
            reste affecté à son site.
          </p>
          <input
            autoFocus
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Chercher par nom, matricule ou C.I.N.…"
            className="mt-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {candidats.isLoading && <Spinner label="Chargement…" />}
          {candidats.error && (
            <div className="p-4"><ErrorNote>{(candidats.error as Error).message}</ErrorNote></div>
          )}
          {candidats.data?.length === 0 && (
            <EmptyState>Personne de ce nom.</EmptyState>
          )}
          <ul className="divide-y divide-slate-100">
            {(candidats.data ?? []).map((c) => (
              <li key={c.employee_id}>
                <label
                  className={`flex cursor-pointer items-center gap-3 px-4 py-2.5 hover:bg-slate-50 ${
                    c.deja_remplacant ? 'opacity-60' : ''
                  }`}
                >
                  <input
                    type="checkbox"
                    disabled={c.deja_remplacant}
                    checked={choisis.has(c.employee_id)}
                    onChange={() => basculer(c.employee_id)}
                    className="size-4 shrink-0"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-slate-900">
                      {c.nom_prenom}
                      {c.deja_remplacant && (
                        <span className="ml-2 text-xs font-normal text-amber-700">
                          déjà remplaçant
                        </span>
                      )}
                    </span>
                    <span className="block truncate text-xs text-slate-500">
                      {c.matricule != null ? `Mat. ${c.matricule} · ` : ''}
                      {c.societe}
                      {c.site ? ` · ${c.site}` : ''}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </div>

        {bilan && (
          <div className="border-t border-slate-100 bg-slate-50 px-4 py-3 text-sm">
            {bilan.map((b) => (
              <p key={b.nom} className={b.etat === 'cree' ? 'text-emerald-700' : 'text-amber-700'}>
                {b.nom} — {b.etat === 'cree' ? 'ajouté aux remplaçants' : 'était déjà remplaçant'}
              </p>
            ))}
          </div>
        )}

        {reprendre.error && (
          <div className="px-4 pt-3">
            <ErrorNote>{(reprendre.error as Error).message}</ErrorNote>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 p-4">
          <span className="mr-auto text-sm text-slate-500">
            {choisis.size} sélectionné(s)
          </span>
          <button
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Fermer
          </button>
          <button
            onClick={() => reprendre.mutate()}
            disabled={choisis.size === 0 || reprendre.isPending}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
          >
            {reprendre.isPending ? '…' : 'Les ajouter'}
          </button>
        </div>
      </div>
    </div>
  )
}

function FicheRemplacant({
  remplacant,
  onClose,
  onEnregistre,
}: {
  remplacant: Remplacant | null
  onClose: () => void
  onEnregistre: () => void
}) {
  const { profile } = useAuth()
  const estAdmin = estAdministrateur(profile?.role)
  const qc = useQueryClient()
  const optMajuscules = useOption('opt_majuscules_auto')
  const optPhotos = useOption('opt_remplacants_photos')
  const [f, setF] = useState({
    nom_prenom: remplacant?.nom_prenom ?? '',
    cin: remplacant?.cin ?? '',
    cnss: remplacant?.cnss ?? '',
    date_naissance: remplacant?.date_naissance ?? '',
    telephone: remplacant?.telephone ?? '',
    adresse: remplacant?.adresse ?? '',
    ville: remplacant?.ville ?? '',
    qualification: remplacant?.qualification ?? '',
    mode_reglement: 'Espece',
    banque: '',
    rib: '',
    tarif_journalier: remplacant?.tarif_journalier?.toString() ?? '',
    actif: remplacant?.actif ?? true,
  })
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }))
  /* REMPLAÇANT DÉJÀ AGENT (liste 8, idée 524) : à l'ajout, une C.I.N. déjà
     portée par une fiche d'agent est signalée, sans rien bloquer. */
  const optDejaAgent = useOption('opt_remplacant_deja_agent')
  const dejaAgent = useDoublons({ cin: optDejaAgent && !remplacant ? f.cin : null })

  const enregistrer = useMutation({
    mutationFn: async () => {
      if (!f.nom_prenom.trim()) throw new Error('Le nom est obligatoire.')
      const tarif = f.tarif_journalier.trim() ? lireNombre(f.tarif_journalier) : null
      if (f.tarif_journalier.trim() && tarif == null) {
        throw new Error('Le tarif se tape en chiffres : 150 ou 150,50.')
      }
      const { error } = await supabase.rpc('enregistrer_remplacant', {
        p_id: remplacant?.id ?? null,
        p_fiche: { ...f, tarif_journalier: tarif == null ? '' : String(tarif) },
      })
      if (error) throw error
    },
    onSuccess: onEnregistre,
  })

  /**
   * Supprimer un remplaçant — administrateur seulement, et la base le
   * vérifie. Celui qui a déjà couvert des journées est ARCHIVÉ : les
   * paies sorties portent son nom, et une paie sans nom ne se relit
   * plus.
   */
  const supprimer = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('supprimer_remplacant', {
        p_id: remplacant!.id,
      })
      if (error) throw error
      return data as string
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['remplacants-fiches'] })
      qc.invalidateQueries({ queryKey: ['remplacants'] })
      onEnregistre()
    },
  })

  const champ = (label: string, noeud: React.ReactNode, aide?: string) => (
    <label className="block text-sm">
      <span className="mb-1 block font-medium text-slate-700">{label}</span>
      {noeud}
      {aide && <span className="mt-1 block text-xs text-slate-500">{aide}</span>}
    </label>
  )
  const cls = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm'

  return (
    <div className="modale fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
         onClick={onClose}>
      <div
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-lg font-semibold text-slate-900">
          {remplacant ? remplacant.nom_prenom : 'Nouveau remplaçant'}
        </h2>
        <p className="mt-1 mb-4 text-sm text-slate-500">
          Une seule fiche pour tout le groupe : il n’appartient à aucune société.
        </p>

        {/* SA PHOTO (option) : le même cadre que la fiche employé. */}
        {optPhotos && (
          <div className="mb-4">
            {remplacant
              ? <PhotoProfil employee={remplacant} remplacant />
              : <p className="text-xs text-slate-500">La photo s’ajoute une fois la fiche enregistrée.</p>}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            {champ('Nom & Prénom *', (
              <input value={f.nom_prenom} onChange={(e) => set('nom_prenom')(optMajuscules ? nomEnMajuscules(e.target.value) : e.target.value)}
                     className={cls} autoFocus />
            ))}
          </div>
          {champ('C.I.N.', (
            <>
              <input value={f.cin} onChange={(e) => set('cin')(e.target.value)} className={cls} />
              {dejaAgent.cin.map((d) => (
                <span key={d.id} data-testid="remplacant-deja-agent" className="mt-1 block text-xs text-amber-700">
                  {texteDoublon('cin', d)} C’est déjà un agent : vérifiez avant d’en faire un remplaçant.
                </span>
              ))}
            </>
          ))}
          {champ('N° C.N.S.S.', (
            <input value={f.cnss} onChange={(e) => set('cnss')(e.target.value)} className={cls} />
          ))}
          {champ('Date de naissance', (
            <input type="date" value={f.date_naissance}
                   onChange={(e) => set('date_naissance')(e.target.value)} className={cls} />
          ))}
          {champ('Téléphone', (
            <input value={f.telephone} onChange={(e) => set('telephone')(e.target.value)}
                   className={cls} />
          ))}
          {champ('Qualification', (
            <input value={f.qualification} onChange={(e) => set('qualification')(e.target.value)}
                   className={cls} placeholder="ex. AGENT DE SECURITE" />
          ))}
          {champ('Ville', (
            <input value={f.ville} onChange={(e) => set('ville')(e.target.value)} className={cls} />
          ))}
          <div className="sm:col-span-2">
            {champ('Adresse', (
              <input value={f.adresse} onChange={(e) => set('adresse')(e.target.value)}
                     className={cls} />
            ))}
          </div>

          <div className="sm:col-span-2 mt-1 border-t border-slate-100 pt-3">
            <p className="text-sm font-semibold text-slate-700">Ce qu’il gagne</p>
          </div>
          <div className="sm:col-span-2">
            {champ('Tarif par journée remplacée (DH)', (
              <ChampDecimal value={f.tarif_journalier} onChange={set('tarif_journalier')}
                            className={`${cls} disabled:bg-slate-50 disabled:text-slate-500`}
                            disabled={!estAdmin}
                            placeholder="laisser vide : 100,00 DH" />
            ), estAdmin
              ? 'Laissé vide, c’est le tarif commun : 100,00 DH la journée.'
              : 'Le tarif se fixe par l’administrateur. Laissé vide, c’est 100,00 DH '
                + 'la journée — le tarif commun.')}
          </div>
          {/* ── LE REMPLAÇANT EST PAYÉ EN ESPÈCES, ET SEULEMENT AINSI
              Il n'est pas sur les livres : pas de bulletin, pas d'ordre
              de virement, pas de R.I.B. à la banque. Proposer les trois
              modes de règlement laissait croire qu'on pouvait le virer —
              et une ligne « Virement » sans R.I.B. bloquait la liste. */}
          <div className="sm:col-span-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
            <span className="font-medium text-slate-800">Règlement : espèces.</span>{' '}
            Un remplaçant est payé de la main à la main, contre un reçu signé.
            Ni virement, ni R.I.B.
          </div>
          {remplacant && (
            <label className="flex items-center gap-2 text-sm text-slate-700 sm:col-span-2">
              <input
                type="checkbox"
                checked={f.actif}
                onChange={(e) => setF((p) => ({ ...p, actif: e.target.checked }))}
                className="h-4 w-4 rounded border-slate-300"
              />
              Disponible pour des remplacements
            </label>
          )}
        </div>

        {(enregistrer.error || supprimer.error) && (
          <div className="mt-3">
            <ErrorNote>{((enregistrer.error ?? supprimer.error) as Error).message}</ErrorNote>
          </div>
        )}
        {supprimer.data && (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {supprimer.data}
          </p>
        )}

        <div className="mt-5 flex justify-end gap-2">
          {remplacant && estAdmin && (
            <button
              onClick={() => supprimer.mutate()}
              disabled={supprimer.isPending}
              title="Celui qui a déjà couvert des journées est archivé, pas effacé"
              className="mr-auto rounded-lg border border-red-300 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-40"
            >
              {supprimer.isPending ? '…' : 'Supprimer'}
            </button>
          )}
          <button
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Annuler
          </button>
          <button
            onClick={() => enregistrer.mutate()}
            disabled={enregistrer.isPending || !f.nom_prenom.trim()}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
          >
            {enregistrer.isPending ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * LUI DONNER LE POSTE.
 *
 * Deux questions seulement : sur quelle annexe, et à partir de quand.
 * Le reste — nom, C.I.N., C.N.S.S., téléphone — est déjà sur sa fiche de
 * remplaçant, et c'est elle qu'on recopie.
 *
 * La date par défaut est le premier du mois en cours. On titularise
 * pour la suite : le passé reste ce qu'il a été, c'est-à-dire des
 * journées de joker, payées en espèces et déjà imprimées.
 */
function ModaleTitularisation({
  remplacant, companyId, onClose, onFait,
}: {
  remplacant: Remplacant
  companyId: string
  onClose: () => void
  onFait: () => void
}) {
  const { data: annexes } = useSites(companyId, { pointageOnly: true })
  const { data: principaux } = useSitesPrincipaux(companyId)
  const [site, setSite] = useState('')
  const premierDuMois = (() => {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`
  })()
  const [depuis, setDepuis] = useState(premierDuMois)

  const nomPrincipal = (id: string | null) =>
    id ? ((principaux ?? []).find((p) => p.id === id)?.name ?? null) : null

  const titulariser = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('titulariser_remplacant', {
        p_remplacant: remplacant.id, p_site: site, p_depuis: depuis,
      })
      if (error) throw error
      // Ses journées du mois se posent comme pour tout arrivant. Si cela
      // échoue — mois clôturé — la fiche existe quand même.
      const { error: erreurPointage } = await supabase.rpc('pointer_depuis_embauche', {
        p_employee: data as string,
      })
      if (erreurPointage) console.warn('Journées non posées :', erreurPointage.message)
    },
    onSuccess: onFait,
  })

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/40 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
        <h2 className="mb-1 text-lg font-semibold text-slate-900">
          Titulariser {remplacant.nom_prenom}
        </h2>
        <p className="mb-4 text-sm text-slate-500">
          Sa fiche d’employé est créée à partir de celle-ci. Sa fiche de
          remplaçant est rangée — ses journées passées restent lisibles.
        </p>

        <label className="mb-3 block">
          <span className="mb-1 block text-sm font-medium text-slate-700">Annexe</span>
          <select
            value={site}
            onChange={(e) => setSite(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">— Choisir l’annexe —</option>
            {(annexes ?? []).map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
                {nomPrincipal(a.site_principal_id) ? ` — ${nomPrincipal(a.site_principal_id)}` : ''}
              </option>
            ))}
          </select>
        </label>

        <label className="mb-4 block">
          <span className="mb-1 block text-sm font-medium text-slate-700">
            Embauché à partir du
          </span>
          <input
            type="date"
            value={depuis}
            onChange={(e) => setDepuis(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </label>

        {titulariser.isError && (
          <div className="mb-3">
            <ErrorNote>{(titulariser.error as Error).message}</ErrorNote>
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Annuler
          </button>
          <button
            onClick={() => titulariser.mutate()}
            disabled={!site || !depuis || titulariser.isPending}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
          >
            {titulariser.isPending ? 'Création…' : 'Lui donner le poste'}
          </button>
        </div>
      </div>
    </div>
  )
}
