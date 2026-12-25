import { useEffect, useState } from 'react'
import { useOption } from '../../lib/options'
import MotifSortie from '../../components/MotifSortie'
import { useParams, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { formatDateFr, todayIso } from '../../lib/dates'
import { formatDH } from '../../lib/paie'
import { champsASaisir, dateDoc, valeursEmploye } from '../../lib/champsDocument'
import {
  useAnnulerSortie, useApercuArchivage, useArchiverSorties, useEnregistrerSortie,
  useSorties, type Sortie,
} from '../../lib/sorties'
import { useAuth } from '../../contexts/AuthContext'
import { MOIS_FR } from '../../lib/paie'
import PanneauDocument from '../../components/PanneauDocument'
import DocumentsSignes from '../../components/DocumentsSignes'
import ArchiveSorties from '../../components/ArchiveSorties'
import { useDocuments } from '../../lib/documents'
import { ChampDecimal, Chip, EmptyState, ErrorNote, Spinner } from '../../components/ui'
import type { Employee } from '../../lib/types'
import { useSites, useSitesPrincipaux, useSociete } from '../../lib/queries'
import ApercuEmploye from '../../components/ApercuEmploye'
import DocumentSortie from '../../components/DocumentSortie'
import { useModeleSortie, type PapierSortie } from '../../lib/papiersSortie'
import DemanderDateSortie from '../../components/DemanderDateSortie'
import ReprendreEmploye from '../../components/ReprendreEmploye'
import { estAdministrateur } from '../../lib/roles'
import { lireNombre } from '../../lib/nombreSaisi'
import { lireTout } from '../../lib/pagination'

/**
 * LES SORTIES.
 *
 * Un départ s'annonce deux semaines à l'avance. On prépare ici le reçu
 * pour solde de tout compte, on le fait signer, et ce n'est qu'au dernier
 * jour travaillé qu'on valide. Tant que ce n'est pas validé, la personne
 * reste au registre et continue d'être pointée.
 *
 * Valider ne supprime personne : la fiche garde sa date de sortie, ses
 * pointages et ses bulletins de paie. Elle quitte les listes actives.
 */
export default function SortiesPage({ dansSortie = false }: { dansSortie?: boolean } = {}) {
  const { companyId } = useParams()
  const { profile } = useAuth()
  const { data: company } = useSociete(companyId)

  const { data: employes, isLoading } = useQuery({
    queryKey: ['employees-actifs', companyId],
    enabled: Boolean(companyId),
    queryFn: async (): Promise<Employee[]> => {
      return await lireTout<Employee>((de, a) => supabase
        .from('employees')
        .select('*')
        .eq('company_id', companyId!)
        .eq('actif', true)
        .is('archive_le', null)
        .order('nom_prenom')
        .order('id', { ascending: true })
        .range(de, a))
    },
  })

  /**
   * Qui est sorti, et depuis quand. On part des fiches, et non des
   * dossiers de départ : quelqu'un qu'on a simplement passé à « Sorti »
   * dans sa fiche n'a pas de dossier, et devait pourtant paraître ici.
   */
  const { data: partis } = useQuery({
    queryKey: ['employees-sortis', companyId],
    enabled: Boolean(companyId),
    queryFn: async (): Promise<Employee[]> => {
      return await lireTout<Employee>((de, a) => supabase
        .from('employees')
        .select('*')
        .eq('company_id', companyId!)
        .not('date_sortie', 'is', null)
        .is('archive_le', null)
        .order('date_sortie', { ascending: false })
        .order('id', { ascending: true })
        .range(de, a))
    },
  })

  // De quoi nommer l'annexe et son site principal dans la fiche qu'on
  // ouvre : un départ se relit souvent pour savoir où la personne était.
  const { data: tousLesSites } = useSites(companyId)
  const { data: principaux } = useSitesPrincipaux(companyId)
  const [apercu, setApercu] = useState<Employee | null>(null)
  // Le reçu, sorti d'un clic depuis la fiche de la personne.
  // Le papier de départ ouvert depuis la fiche d'un sortant.
  const [papier, setPapier] = useState<{ quoi: PapierSortie; employe: Employee } | null>(null)
  // Corriger une date de sortie : ceux qu'on a marqués avant la mise à
  // jour portent la date du jour, et non celle de leur vrai départ.
  const [aCorriger, setACorriger] = useState<Employee | null>(null)
  // Reprendre quelqu'un : il revient avec toute sa fiche, mais le jour
  // du retour et son annexe ne se devinent pas.
  const [aReprendre, setAReprendre] = useState<Employee | null>(null)
  // Chercher et filtrer : passé une centaine de départs, la liste ne se
  // parcourt plus des yeux.
  const [recherche, setRecherche] = useState('')
  const [siteFiltre, setSiteFiltre] = useState('')
  const [depuis, setDepuis] = useState('')
  const [statutFiltre, setStatutFiltre] = useState<'' | 'avec' | 'sans'>('')
  const qc = useQueryClient()

  /** Les écrans qui montrent du monde doivent tous se rafraîchir. */
  const rafraichir = () => {
    for (const cle of ['employees-sortis', 'employees-actifs', 'employees',
                       'lignes-paie', 'site-week-pointages', 'site-employees']) {
      qc.invalidateQueries({ queryKey: [cle] })
    }
  }

  const corriger = useMutation({
    mutationFn: async ({ id, date }: { id: string; date: string }) => {
      const { error } = await supabase
        .from('employees').update({ date_sortie: date }).eq('id', id)
      if (error) throw error
      // Les journées posées après le départ ne sont pas les siennes.
      const { error: erreurMenage } = await supabase.rpc(
        'nettoyer_pointages_apres_sortie', { p_employee: id },
      )
      if (erreurMenage) throw erreurMenage
    },
    onSuccess: rafraichir,
  })

  const reprendre = useMutation({
    mutationFn: async (v: { id: string; date: string; siteId: string }) => {
      const { error } = await supabase.rpc('reprendre_employe', {
        p_employee: v.id, p_date: v.date, p_site: v.siteId,
      })
      if (error) throw error
    },
    onSuccess: () => { rafraichir(); setAReprendre(null) },
  })

  const { data: sorties } = useSorties(companyId)
  // L'assistant (« prépare la sortie de … au 31 ») ouvre l'écran avec ?agent=…&date=….
  const [params] = useSearchParams()
  const [choisi, setChoisi] = useState<string>(params.get('agent') ?? '')

  const enCours = (sorties ?? []).filter((s) => !s.valide)
  const validees = (sorties ?? []).filter((s) => s.valide)

  // Les sites où l'on a réellement des partis : proposer les autres
  // reviendrait à offrir des filtres qui ne trouvent rien.
  const sitesDesPartis = (tousLesSites ?? [])
    .filter((s) => (partis ?? []).some((e) => e.site_id === s.id))
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'))

  // Un dossier de départ existe-t-il pour cette personne ? C'est ce qui
  // distingue un départ réglé d'un simple statut passé à « Sorti ».
  const aUnDossier = (id: string) => (sorties ?? []).some((s) => s.employee_id === id)

  const qSortie = recherche.trim().toLowerCase()
  const partisFiltres = (partis ?? []).filter((e) => {
    if (qSortie
        && !e.nom_prenom.toLowerCase().includes(qSortie)
        && !String(e.matricule ?? '').includes(qSortie)) return false
    if (siteFiltre && e.site_id !== siteFiltre) return false
    if (depuis && (!e.date_sortie || e.date_sortie < depuis)) return false
    if (statutFiltre === 'avec' && !aUnDossier(e.id)) return false
    if (statutFiltre === 'sans' && aUnDossier(e.id)) return false
    return true
  })
  const employe = (employes ?? []).find((e) => e.id === choisi) ?? null
  const sortieDeLEmploye = enCours.find((s) => s.employee_id === choisi) ?? null

  return (
    <div className={dansSortie ? '' : 'mx-auto max-w-[104rem]'}>
      {/* Dans « Sortie », le titre est déjà au-dessus : le répéter
          ferait deux fois le même mot à deux centimètres d'écart. */}
      {!dansSortie && (
        <div className="mb-6">
          <h1 className="mb-1 text-xl font-semibold text-slate-900">Sorties</h1>
          <p className="text-sm text-slate-500">
            Qui a quitté l’entreprise, et depuis quand.
          </p>
        </div>
      )}

      <section>
        <h2 className="text-sm font-semibold tracking-wide text-slate-700 uppercase">
          Les personnes sorties
          {(partis ?? []).length > 0 && (
            <span className="ml-2 font-normal normal-case text-slate-400">
              {partisFiltres.length}
              {partisFiltres.length !== (partis ?? []).length && ` sur ${(partis ?? []).length}`}
            </span>
          )}
        </h2>
        <p className="mt-1 mb-2 text-sm text-slate-500">
          Tous ceux qui ont quitté le registre, quelle que soit la façon dont on
          les a sortis. Ils ne sont plus pointés. Touchez un nom pour revoir sa
          fiche : où il travaillait, son contrat, ses coordonnées.
        </p>
        {(partis ?? []).length > 0 && (
          <div className="mb-3 flex flex-wrap gap-2">
            <input
              type="search"
              value={recherche}
              onChange={(e) => setRecherche(e.target.value)}
              placeholder="Chercher un nom, un matricule…"
              className="w-full max-w-xs rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <select
              value={siteFiltre}
              onChange={(e) => setSiteFiltre(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Tous les sites</option>
              {sitesDesPartis.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            <select
              value={statutFiltre}
              onChange={(e) => setStatutFiltre(e.target.value as '' | 'avec' | 'sans')}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Tous les départs</option>
              <option value="avec">Avec solde de tout compte</option>
              <option value="sans">Sans solde de tout compte</option>
            </select>
            <label className="flex items-center gap-2 text-sm text-slate-600">
              Partis depuis le
              <input
                type="date"
                value={depuis}
                onChange={(e) => setDepuis(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            {(recherche || siteFiltre || depuis || statutFiltre) && (
              <button
                onClick={() => {
                  setRecherche(''); setSiteFiltre(''); setDepuis(''); setStatutFiltre('')
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                Tout afficher
              </button>
            )}
          </div>
        )}

        {(partis ?? []).length === 0 ? (
          <EmptyState>Personne n’est sorti pour le moment.</EmptyState>
        ) : partisFiltres.length === 0 ? (
          <EmptyState>Aucun départ ne correspond à cette recherche.</EmptyState>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {partisFiltres.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center">
                <button
                  onClick={() => setApercu(e)}
                  title="Voir sa fiche"
                  className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-slate-50"
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-slate-800">
                      {e.matricule != null && (
                        <span className="mr-2 text-slate-400 tabular-nums">{e.matricule}</span>
                      )}
                      {e.nom_prenom}
                    </span>
                    <span className="block text-xs text-slate-500">
                      {e.qualification ?? '—'}
                      {' · '}
                      {tousLesSites?.find((s) => s.id === e.site_id)?.name ?? 'sans annexe'}
                    </span>
                  </span>
                  <span className="flex items-center gap-3 text-sm text-slate-600">
                    <span>
                      Sorti le{' '}
                      <strong className="font-semibold text-slate-900">
                        {e.date_sortie ? formatDateFr(e.date_sortie) : '—'}
                      </strong>
                    </span>
                    <span className="text-slate-300">›</span>
                  </span>
                </button>
                <span className="flex shrink-0 gap-2 px-4 py-2.5">
                  <button
                    onClick={() => { reprendre.reset(); setAReprendre(e) }}
                    className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                  >
                    Le reprendre
                  </button>
                  <button
                    onClick={() => setACorriger(e)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    Modifier la date
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>


      <div className="mt-10 border-t border-slate-200 pt-6">
        <h2 className="text-sm font-semibold tracking-wide text-slate-700 uppercase">
          Préparer un départ
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Pour établir un reçu pour solde de tout compte. La personne reste en
          poste et continue d’être pointée jusqu’à la validation.{' '}
          <span className="text-slate-400">
            Sans reçu à faire signer, il suffit de passer son statut à « Sorti »
            dans sa fiche.
          </span>
        </p>
      </div>

      {isLoading && <Spinner label="Chargement des employés…" />}

      {employes && (
        <>
          <label className="mb-5 block max-w-lg">
            <span className="mb-1 block text-sm font-medium text-slate-700">
              Quel employé s’en va ?
            </span>
            <select
              value={choisi}
              onChange={(e) => setChoisi(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">— Choisir un employé —</option>
              {employes.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.matricule != null ? `${e.matricule} — ` : ''}{e.nom_prenom}
                  {e.qualification ? ` · ${e.qualification}` : ''}
                </option>
              ))}
            </select>
          </label>

          {employe && (
            <FormulaireSortie
              key={employe.id}
              employee={employe}
              entreprise={company?.name ?? ''}
              companyId={companyId}
              sortie={sortieDeLEmploye}
              dateProposee={employe.id === params.get('agent') ? params.get('date') : null}
            />
          )}
        </>
      )}

      {aCorriger && (
        <DemanderDateSortie
          nom={aCorriger.nom_prenom}
          dateInitiale={aCorriger.date_sortie ?? undefined}
          onConfirmer={(date) => {
            corriger.mutate({ id: aCorriger.id, date })
            setACorriger(null)
          }}
          onAnnuler={() => setACorriger(null)}
        />
      )}

      {aReprendre && (
        <ReprendreEmploye
          nom={aReprendre.nom_prenom}
          dateSortie={aReprendre.date_sortie}
          sites={tousLesSites ?? []}
          enCours={reprendre.isPending}
          erreur={reprendre.error ? (reprendre.error as Error).message : null}
          onConfirmer={({ date, siteId }) =>
            reprendre.mutate({ id: aReprendre.id, date, siteId })}
          onAnnuler={() => { reprendre.reset(); setAReprendre(null) }}
        />
      )}

      {corriger.error && (
        <ErrorNote>Date non enregistrée : {(corriger.error as Error).message}</ErrorNote>
      )}

      {apercu && (
        <ApercuEmploye
          employee={apercu}
          entreprise={company?.name ?? ''}
          siteNom={tousLesSites?.find((s) => s.id === apercu.site_id)?.name ?? null}
          sitePrincipalNom={(() => {
            const sp = tousLesSites?.find((s) => s.id === apercu.site_id)?.site_principal_id
            return sp ? (principaux?.find((p) => p.id === sp)?.name ?? null) : null
          })()}
          onSolde={() => { setPapier({ quoi: 'solde', employe: apercu }); setApercu(null) }}
          onDemission={() => { setPapier({ quoi: 'demission', employe: apercu }); setApercu(null) }}
          onClose={() => setApercu(null)}
        />
      )}

      {papier && (
        <DocumentSortie
          papier={papier.quoi}
          employee={papier.employe}
          entreprise={company?.name ?? ''}
          companyId={papier.employe.company_id}
          sortie={(sorties ?? []).find((s) => s.employee_id === papier.employe.id) ?? null}
          onClose={() => setPapier(null)}
        />
      )}

      {estAdministrateur(profile?.role) && <ClotureDuMois companyId={companyId} />}

      {enCours.length > 0 && (
        <ListeSorties
          titre="Départs en préparation"
          aide="Ces personnes sont encore en poste. Validez le jour de leur départ."
          sorties={enCours}
          employes={employes ?? []}
          companyId={companyId}
          onReprendre={(s) => setChoisi(s.employee_id)}
        />
      )}

      {validees.length > 0 && (
        <ListeSorties
          titre="Départs validés, en attente de clôture"
          aide="Ces personnes sont marquées « sortie » et figurent encore au registre. L’administrateur les en retire à la clôture du mois."
          sorties={validees}
          employes={employes ?? []}
          companyId={companyId}
        />
      )}

      {employes?.length === 0 && (
        <EmptyState>Aucun employé en poste : rien à préparer ici.</EmptyState>
      )}

      <ArchiveSorties companyId={companyId} />
    </div>
  )
}

/**
 * LA CLÔTURE DU MOIS.
 *
 * Valider une sortie marque la personne comme partie ; elle reste
 * visible au registre. En fin de mois, l'administrateur passe les
 * départs en revue et les retire d'un coup. Deux temps, deux personnes :
 * celui qui constate le départ n'est pas celui qui arrête le mois.
 */
function ClotureDuMois({ companyId }: { companyId: string | undefined }) {
  const maintenant = new Date()
  const [annee, setAnnee] = useState(maintenant.getFullYear())
  const [mois, setMois] = useState(maintenant.getMonth() + 1)
  const [confirme, setConfirme] = useState(false)

  const { data: dossiers } = useApercuArchivage(companyId, annee, mois)
  const archiver = useArchiverSorties(companyId)

  useEffect(() => { setConfirme(false) }, [annee, mois])

  useEffect(() => { setConfirme(false) }, [annee, mois])

  const n = dossiers?.length ?? 0

  return (
    <section className="mt-8 rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold tracking-wide text-slate-700 uppercase">
            Clôture du mois
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Retire de la liste des employés les départs validés de ce mois-là.
          </p>
        </div>
        <div className="flex gap-2">
          <select
            value={mois} onChange={(e) => setMois(Number(e.target.value))}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
          >
            {MOIS_FR.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
          </select>
          <select
            value={annee} onChange={(e) => setAnnee(Number(e.target.value))}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
          >
            {[0, 1, 2].map((d) => {
              const a = maintenant.getFullYear() - d
              return <option key={a} value={a}>{a}</option>
            })}
          </select>
        </div>
      </div>

      {n === 0 ? (
        <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2.5 text-sm text-slate-500">
          Aucun départ validé en {MOIS_FR[mois - 1]} {annee}. Rien à clôturer.
        </p>
      ) : (
        <>
          <ul className="mt-3 space-y-1">
            {dossiers!.map((d) => (
              <li
                key={d.employee_id}
                className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm"
              >
                <span className="text-slate-800">
                  {d.matricule != null && (
                    <span className="mr-2 font-mono text-xs text-slate-500">{d.matricule}</span>
                  )}
                  {d.nom_prenom}
                </span>
                <span className="text-xs text-slate-500">
                  parti le {formatDateFr(d.date_sortie)} · {formatDH(d.montant)}

                </span>
              </li>
            ))}
          </ul>

          {confirme && (
            <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Ces {n} fiche(s) quitteront la liste des employés. Elles ne sont pas
              supprimées : pointages, contrats, congés et bulletins de paie restent
              consultables, et vous pouvez les y ramener.
            </p>
          )}
          {archiver.error && <ErrorNote>{archiver.error.message}</ErrorNote>}

          <div className="mt-3 flex justify-end gap-2">
            {!confirme ? (
              <button
                onClick={() => setConfirme(true)}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
              >
                Clôturer {MOIS_FR[mois - 1]} — {n} départ{n > 1 ? 's' : ''}
              </button>
            ) : (
              <>
                <button
                  onClick={() => setConfirme(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Annuler
                </button>
                <button
                  onClick={() => archiver.mutate({ annee, mois }, { onSuccess: () => setConfirme(false) })}
                  disabled={archiver.isPending}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
                >
                  {archiver.isPending ? 'Clôture…' : `Confirmer le retrait de ${n} fiche(s)`}
                </button>
              </>
            )}
          </div>
        </>
      )}
    </section>
  )
}

function FormulaireSortie({
  employee, entreprise, companyId, sortie, dateProposee,
}: {
  employee: Employee
  entreprise: string
  companyId: string | undefined
  sortie: Sortie | null
  dateProposee?: string | null
}) {
  // Le reçu tel qu'il s'imprime, retouches de la société comprises.
  const { modele } = useModeleSortie('solde', employee.company_id, entreprise)
  const [papier, setPapier] = useState<PapierSortie | null>(null)
  const enregistrer = useEnregistrerSortie(companyId)

  const [f, setF] = useState({
    date_sortie: sortie?.date_sortie ?? dateProposee ?? todayIso(),
    montant: sortie?.montant != null ? String(sortie.montant) : '',
    mode: sortie?.mode_reglement ?? employee.mode_reglement ?? 'Virement',
    motif: sortie?.motif ?? '',
  })
  // MOTIF DE SORTIE (option, liste 5) : choisi dans une liste, gardé avec la sortie.
  const optMotif = useOption('opt_motif_sortie')
  const [docLibre, setDocLibre] = useState<Record<string, string>>(() => ({
    ...((sortie?.champs_document ?? {}) as Record<string, string>),
  }))
  // Les mentions de la société arrivent avec le modèle : elles
  // complètent ce qui n'a pas encore été saisi, sans rien écraser.
  useEffect(() => {
    if (!modele?.defauts) return
    setDocLibre((p) => ({ ...modele.defauts, ...p }))
  }, [modele])

  // Le reçu signé conditionne la validation : sans lui, rien ne prouve
  // que le salarié a accepté son solde.
  const { data: scans } = useDocuments({ sortieId: sortie?.id })
  const scanDepose = (scans ?? []).some((d) => d.type === 'sortie')

  // Ce que la fiche de l'employé apporte au reçu, sans rien retaper.
  const COUVERTS = ['nom', 'cin', 'adresse', 'mode', 'montant', 'fait_le']
  const valeursDoc: Record<string, string> = {
    ...valeursEmploye(employee, modele),
    nom: employee.nom_prenom,
    adresse: [employee.adresse, employee.ville].filter(Boolean).join(', '),
    montant: f.montant,
    mode: f.mode,
    fait_le: dateDoc(f.date_sortie),
    ...docLibre,
  }
  const aSaisir = champsASaisir(modele, COUVERTS)

  const champs = {
    employeeId: employee.id,
    dateSortie: f.date_sortie,
    montant: lireNombre(f.montant) ?? 0,
    mode: f.mode,
    motif: optMotif ? f.motif : '',
    champs: docLibre,
  }

  return (
    <PanneauDocument
      modele={modele}
      valeurs={valeursDoc}
      enTete={
        <>
          <p className="text-sm font-semibold text-slate-900">
            Reçu pour solde de tout compte — {employee.nom_prenom}
          </p>
          <p className="mt-0.5 mb-3 text-xs text-slate-500">
            {employee.matricule != null && <>Matricule {employee.matricule} · </>}
            {employee.cin ?? 'C.I.N. manquante'}
            {employee.cnss ? ` · C.N.S.S. ${employee.cnss}` : ' · sans n° C.N.S.S.'}
          </p>
        </>
      }
      actions={
        <>
          {enregistrer.error && (
            <div className="w-full">
              <ErrorNote>{enregistrer.error.message}</ErrorNote>
            </div>
          )}
          <button
            onClick={() => setPapier('solde')}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Solde de tout compte
          </button>
          <button
            onClick={() => setPapier('demission')}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Démission
          </button>
          <button
            onClick={() => enregistrer.mutate(champs)}
            disabled={enregistrer.isPending || !f.date_sortie}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            {enregistrer.isPending ? 'Enregistrement…' : sortie ? 'Mettre à jour' : 'Enregistrer'}
          </button>
        </>
      }
    >
      <ol className="mb-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
        {[
          ['Enregistrer', !!sortie],
          ['Imprimer et faire signer', !!sortie],
          ['Déposer le reçu signé', scanDepose],
          ['Validé — il quitte les listes', scanDepose],
        ].map(([libelle, fait], i) => (
          <li key={libelle as string} className={fait ? 'font-medium text-emerald-700' : ''}>
            {i + 1}. {libelle as string}{fait ? ' ✓' : ''}
          </li>
        ))}
      </ol>
      {!sortie && (
        <p className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
          Enregistrez d’abord le départ. Il pourra être corrigé jusqu’à la validation,
          qui se fait le dernier jour travaillé.
        </p>
      )}
      {scanDepose && (
        <p className="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
          Le reçu signé est déposé : <strong>{employee.nom_prenom}</strong> est acté comme
          parti. Il quitte le pointage et rejoint les fiches que l’administrateur retirera
          à la clôture du mois. Sa fiche, ses pointages et ses bulletins restent
          consultables ; retirer le reçu le remettrait en poste.
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-slate-700">
            Dernier jour travaillé *
          </span>
          <input
            type="date" value={f.date_sortie}
            onChange={(e) => setF((p) => ({ ...p, date_sortie: e.target.value }))}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-slate-700">
            Solde de tout compte (DH) *
          </span>
          <ChampDecimal
            value={f.montant}
            onChange={(v) => setF((p) => ({ ...p, montant: v }))}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </label>
        {optMotif && (
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">Motif de sortie</span>
            <MotifSortie value={f.motif} onChange={(v) => setF((p) => ({ ...p, motif: v }))} />
          </label>
        )}
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-slate-700">Payé en</span>
          <select
            value={f.mode}
            onChange={(e) => setF((p) => ({ ...p, mode: e.target.value }))}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            {['Virement', 'Espece', 'Versement'].map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </label>
      </div>

      {sortie && (
        <div className="mt-4 border-t border-slate-200 pt-4">
          <DocumentsSignes
            companyId={employee.company_id}
            employeeId={employee.id}
            type="sortie"
            sortieId={sortie.id}
            intitule="le reçu signé"
            aide="Imprimez le reçu, faites-le signer, puis déposez le scan ici. Le départ ne peut être validé qu’ensuite."
          />
        </div>
      )}

      {papier && (
        <DocumentSortie
          papier={papier}
          employee={employee}
          entreprise={entreprise}
          companyId={employee.company_id}
          sortie={sortie}
          saisie={papier === 'solde' ? f : undefined}
          onClose={() => setPapier(null)}
        />
      )}

      {aSaisir.length > 0 && (
        <div className="mt-4 border-t border-slate-200 pt-4">
          <p className="mb-1 text-sm font-semibold text-slate-900">
            Ce qui ne figure que sur le reçu
          </p>
          <p className="mb-3 text-xs text-slate-500">
            Prérempli depuis l’identité de la société. Un champ vide s’imprime en pointillés.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {aSaisir.map((c) => (
              <label key={c.id} className="block">
                <span className="mb-1 block text-sm font-medium text-slate-700">{c.label}</span>
                {c.type === 'long' ? (
                  <textarea
                    rows={2} value={docLibre[c.id] ?? ''}
                    onChange={(e) => setDocLibre((p) => ({ ...p, [c.id]: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                ) : (
                  <input
                    type="text" value={docLibre[c.id] ?? ''}
                    onChange={(e) => setDocLibre((p) => ({ ...p, [c.id]: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                )}
              </label>
            ))}
          </div>
        </div>
      )}
    </PanneauDocument>
  )
}

function ListeSorties({
  titre, aide, sorties, employes, companyId, onReprendre,
}: {
  titre: string
  aide: string
  sorties: Sortie[]
  employes: Employee[]
  companyId: string | undefined
  onReprendre?: (s: Sortie) => void
}) {
  const annuler = useAnnulerSortie(companyId)
  const nom = (id: string) =>
    employes.find((e) => e.id === id)?.nom_prenom ?? 'Employé sorti'

  return (
    <section className="mt-8">
      <h2 className="text-sm font-semibold tracking-wide text-slate-700 uppercase">{titre}</h2>
      <p className="mt-0.5 mb-3 text-xs text-slate-500">{aide}</p>
      <ul className="space-y-2">
        {sorties.map((s) => (
          <li
            key={s.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3"
          >
            <div>
              <p className="text-sm font-medium text-slate-900">
                {nom(s.employee_id)}
                <Chip tone={s.valide ? 'slate' : 'amber'}>
                  {s.valide ? 'Sorti' : 'En préparation'}
                </Chip>
              </p>
              <p className="text-xs text-slate-500">
                Dernier jour {formatDateFr(s.date_sortie)} · {formatDH(s.montant)}
                {s.mode_reglement ? ` en ${s.mode_reglement.toLowerCase()}` : ''}

              </p>
            </div>
            {!s.valide && (
              <div className="flex shrink-0 gap-1.5">
                {onReprendre && (
                  <button
                    onClick={() => onReprendre(s)}
                    className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    Reprendre
                  </button>
                )}
                <button
                  onClick={() => annuler.mutate(s.id)}
                  disabled={annuler.isPending}
                  className="rounded-lg border border-red-300 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
                >
                  Annuler
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {annuler.error && <ErrorNote>{annuler.error.message}</ErrorNote>}
    </section>
  )
}
