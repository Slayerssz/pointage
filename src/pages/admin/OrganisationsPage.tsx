import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { formatNombre, useParametresPaie } from '../../lib/paie'
import type { Company } from '../../lib/types'
import { EmptyState, ErrorNote, Spinner } from '../../components/ui'
import BaremeIgr from '../../components/BaremeIgr'
import { societeDuCode, type InfosLegales } from '../../lib/societes'
import { enteteDe } from '../../lib/entetes'
import { CASES_FICHE } from '../../lib/infosSocietes'

/**
 * Entreprises — réservé à l'administrateur.
 * Lui seul peut créer une entreprise ; les sites se gèrent depuis
 * l'onglet « Sites » de chaque entreprise (bureau et admin).
 */
export default function OrganisationsPage() {
  const navigate = useNavigate()
  const [ajoute, setAjoute] = useState(false)
  const [renomme, setRenomme] = useState<Company | null>(null)
  const [parametres, setParametres] = useState<Company | null>(null)
  const [infos, setInfos] = useState<Company | null>(null)

  const { data: companies, isLoading, error } = useQuery({
    queryKey: ['companies', 'avec-nombres'],
    queryFn: async (): Promise<(Company & { sites: { count: number }[]; employees: { count: number }[] })[]> => {
      const { data, error } = await supabase
        .from('companies')
        .select('id, name, modele_document, infos_legales, sites(count), employees(count)')
        .order('name')
      if (error) throw error
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return data as any
    },
  })

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="mb-1 text-xl font-semibold text-slate-900">Entreprises</h1>
          <p className="text-sm text-slate-500">
            {companies ? `${companies.length} entreprise(s)` : 'Organisations gérées dans l’application'}
          </p>
        </div>
        <button
          onClick={() => setAjoute(true)}
          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          + Créer une entreprise
        </button>
      </div>

      <p className="mb-5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
        Seul l’administrateur peut créer une entreprise. Les <strong>sites</strong> se créent depuis
        l’onglet « Sites » à l’intérieur de chaque entreprise (le bureau peut le faire).
      </p>

      {isLoading && <Spinner label="Chargement…" />}
      {error && <ErrorNote>Erreur : {error.message}</ErrorNote>}
      {companies && companies.length === 0 && <EmptyState>Aucune entreprise.</EmptyState>}

      {companies && companies.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <ul className="divide-y divide-slate-100">
            {companies.map((c) => (
              /* Le nom en haut, les boutons dessous, pour toutes les
                 sociétés : une raison sociale longue ne décale plus sa
                 ligne, et toutes les lignes se lisent de la même façon. */
              <li key={c.id} className="flex flex-col gap-2 px-4 py-3">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900">{c.name}</p>
                  <p className="text-xs text-slate-500">
                    {c.sites?.[0]?.count ?? 0} site(s) · {c.employees?.[0]?.count ?? 0} employé(s)
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    onClick={() => navigate(`/c/${c.id}`)}
                    className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    Ouvrir
                  </button>
                  <button
                    onClick={() => setInfos(c)}
                    className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
                  >
                    Infos de la société
                  </button>
                  <button
                    onClick={() => setParametres(c)}
                    className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    Paramètres de paie
                  </button>
                  <button
                    onClick={() => setRenomme(c)}
                    className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    Renommer
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {(ajoute || renomme) && (
        <CompanyFormModal
          company={renomme}
          onClose={() => {
            setAjoute(false)
            setRenomme(null)
          }}
        />
      )}

      <div className="mt-8">
        <BaremeIgr />
      </div>

      {infos && (
        <InfosSocieteModal company={infos} onClose={() => setInfos(null)} />
      )}

      {parametres && (
        <ParametresPaieModal company={parametres} onClose={() => setParametres(null)} />
      )}
    </div>
  )
}

function CompanyFormModal({ company, onClose }: { company: Company | null; onClose: () => void }) {
  const qc = useQueryClient()
  const [nom, setNom] = useState(company?.name ?? '')

  const save = useMutation({
    mutationFn: async () => {
      if (!nom.trim()) throw new Error('Le nom est obligatoire.')
      if (company) {
        const { error } = await supabase.rpc('admin_renommer_entreprise', {
          p_company: company.id,
          p_nom: nom,
        })
        if (error) throw error
      } else {
        const { error } = await supabase.rpc('admin_creer_entreprise', { p_nom: nom })
        if (error) throw error
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['companies'] })
      onClose()
    },
  })

  return (
    <Modal title={company ? `Renommer — ${company.name}` : 'Créer une entreprise'} onClose={onClose}>
      <label className="mb-1 block text-sm font-medium text-slate-700">Nom de l’entreprise</label>
      <input
        type="text"
        value={nom}
        onChange={(e) => setNom(e.target.value)}
        placeholder="ex. Groupe Triple A"
        className="mb-4 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
      />
      {save.error && (
        <div className="mb-4">
          <ErrorNote>{save.error.message}</ErrorNote>
        </div>
      )}
      <div className="flex justify-end gap-2">
        <button onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700">
          Annuler
        </button>
        <button
          onClick={() => save.mutate()}
          disabled={save.isPending}
          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {save.isPending ? 'Enregistrement…' : company ? 'Renommer' : 'Créer'}
        </button>
      </div>
    </Modal>
  )
}

function ParametresPaieModal({ company, onClose }: { company: Company; onClose: () => void }) {
  const qc = useQueryClient()
  const { data: p, isLoading } = useParametresPaie(company.id)
  const [joursBase, setJoursBase] = useState('')
  const [maladiePayee, setMaladiePayee] = useState(true)
  const [congePaye, setCongePaye] = useState(true)
  const [heuresDefaut, setHeuresDefaut] = useState('')
  /* LES HEURES SUPPLÉMENTAIRES. Le taux légal n'a pas été fixé : on
     ne l'invente pas, on laisse 0 % et le propriétaire le tape ici
     le jour où il tranche. À 0 %, l'heure supplémentaire est payée au
     taux normal — ce qui se défend — et rien ne se décide à sa place. */
  const [heuresSup, setHeuresSup] = useState(true)
  const [majDouble, setMajDouble] = useState('0')
  const [majRepos, setMajRepos] = useState('0')
  /* LE SAMEDI. Beaucoup de sites ferment tôt ce jour-là : six heures
     un quart, pas huit. On trichait sur les jours par semaine pour
     retomber sur le bon total. */
  const [samediActif, setSamediActif] = useState(false)
  const [samediHeures, setSamediHeures] = useState('')
  const [initialise, setInitialise] = useState(false)

  if (p && !initialise) {
    setJoursBase(String(p.jours_base))
    setMaladiePayee(p.maladie_payee)
    setCongePaye(p.conge_paye)
    setHeuresDefaut(p.heures_par_jour_defaut != null ? String(p.heures_par_jour_defaut) : '8')
    setHeuresSup(p.heures_sup_actives !== false)
    setMajDouble(String(p.majoration_double ?? 0))
    setMajRepos(String(p.majoration_repos_travaille ?? 0))
    setSamediActif(p.samedi_actif === true)
    setSamediHeures(p.samedi_heures != null ? String(p.samedi_heures) : '')
    setInitialise(true)
  }

  const save = useMutation({
    mutationFn: async () => {
      const jb = Number(joursBase)
      if (!jb || jb <= 0) throw new Error('Le nombre de jours de base doit être supérieur à 0.')
      const { error } = await supabase.rpc('maj_parametres_paie', {
        p_company: company.id,
        p_jours_base: jb,
        p_maladie_payee: maladiePayee,
        p_conge_paye: congePaye,
        p_heures_defaut: heuresDefaut ? Number(heuresDefaut) : null,
      })
      if (error) throw error

      /* LES HEURES SUPPLÉMENTAIRES ONT LEUR PROPRE FONCTION : toucher
         à « maj_parametres_paie » aurait effacé les gardes que le
         BLOC 65 y a greffées. On les pose à part. */
      const d = majDouble.replace(',', '.')
      const r = majRepos.replace(',', '.')
      if (Number(d) < 0 || Number(r) < 0) {
        throw new Error('Une majoration ne peut pas être négative.')
      }
      const sam = samediHeures.replace(',', '.')
      if (samediActif && (!sam.trim() || Number(sam) <= 0)) {
        throw new Error('Dites combien d’heures fait un samedi, ou désactivez l’option.')
      }
      const { error: e2 } = await supabase.rpc('regler_heures_sup', {
        p_company: company.id,
        p_actives: heuresSup,
        p_majoration_double: Number(d) || 0,
        p_majoration_repos: Number(r) || 0,
        // La règle générale : la base la remet de toute façon.
        p_majoration_sup: Number(p?.majoration_heures_sup ?? 0),
        p_samedi_actif: samediActif,
        p_samedi_heures: samediActif ? Number(sam) || 0 : 0,
      })
      if (e2) throw e2

    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['parametres-paie', company.id] })
      qc.invalidateQueries({ queryKey: ['lignes-paie'] })
      onClose()
    },
  })

  const inputCls =
    'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none'

  return (
    <Modal title={`Paramètres de paie — ${company.name}`} onClose={onClose}>
      {isLoading ? (
        <Spinner label="Chargement…" />
      ) : (
        <>
          <label className="mb-1 block text-sm font-medium text-slate-700">
            Jours pour un salaire complet
          </label>
          <input type="number" min="1" step="0.5" value={joursBase}
                 onChange={(e) => setJoursBase(e.target.value)} className={`${inputCls} mb-1`} />
          <p className="mb-4 text-xs text-slate-500">
            Un employé qui atteint {formatNombre(Number(joursBase) || 26)} jours touche 100 % de son
            salaire. En dessous, le salaire est calculé au prorata ; au-dessus (gardes
            supplémentaires), il augmente.
          </p>

          <label className="mb-1 block text-sm font-medium text-slate-700">
            Heures par jour (valeur par défaut)
          </label>
          <input type="number" min="0" step="0.5" value={heuresDefaut}
                 onChange={(e) => setHeuresDefaut(e.target.value)} className={`${inputCls} mb-4`} />

          {/* ──────────────────────────────────────────────────────
              LES HEURES SUPPLÉMENTAIRES
              Le taux légal n'a été fixé par personne. On ne l'invente
              pas : à 0 %, l'heure supplémentaire est payée au taux
              normal, et le jour où le propriétaire tranche, il se
              tape ici. Un mois déjà validé ne bouge pas : les taux
              sont recopiés sur la période au moment du calcul.
              ────────────────────────────────────────────────────── */}
          <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <label className="flex items-start gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={heuresSup}
                     onChange={(e) => setHeuresSup(e.target.checked)}
                     className="mt-0.5 h-4 w-4 rounded border-slate-300" />
              <span>
                Payer les heures supplémentaires à part
                <span className="block text-xs text-slate-500">
                  Une journée « XX » (deux gardes) ou « RT » (repos travaillé)
                  compte une garde normale <strong>plus</strong> une garde
                  supplémentaire. Ne concerne que les agents payés à l’heure.
                </span>
              </span>
            </label>

            {heuresSup && (
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {/* BLOC 108 : la majoration des heures au-delà du plafond
                    est une règle générale, réglée une seule fois dans
                    Paramètres > Paramètres de paie. Elle n'est plus ici. */}
                <p className="text-xs text-slate-500 sm:col-span-2">
                  La majoration des heures au-delà du plafond est une règle
                  générale, la même pour toutes les sociétés : elle se règle dans
                  Paramètres &gt; Paramètres de paie.
                </p>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-slate-700">
                    Majoration — garde double (%)
                  </span>
                  <input type="number" min="0" max="300" step="5" value={majDouble}
                         onChange={(e) => setMajDouble(e.target.value)}
                         className={inputCls} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-slate-700">
                    Majoration — repos travaillé (%)
                  </span>
                  <input type="number" min="0" max="300" step="5" value={majRepos}
                         onChange={(e) => setMajRepos(e.target.value)}
                         className={inputCls} />
                </label>
              </div>
            )}

            {heuresSup && Number(majDouble.replace(',', '.')) === 0
              && Number(majRepos.replace(',', '.')) === 0 && (
              <p className="mt-2 text-xs text-amber-700">
                À 0 %, l’heure supplémentaire est payée au <strong>taux normal</strong>.
                Tapez ici le taux légal quand il sera arrêté — rien n’est décidé
                à votre place.
              </p>
            )}
          </div>

          {/* ──────────────────────────────────────────────────────
              LES HEURES DU SAMEDI
              Beaucoup de sites ferment tôt ce jour-là : six heures un
              quart, pas huit. La formule du rythme ne savait pas le
              dire, et l'on trichait sur les jours par semaine pour
              retomber sur le bon total — un chiffre faux qui servait
              ensuite à tout le reste.
              ────────────────────────────────────────────────────── */}
          <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <label className="flex items-start gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={samediActif}
                     onChange={(e) => setSamediActif(e.target.checked)}
                     className="mt-0.5 h-4 w-4 rounded border-slate-300" />
              <span>
                Le samedi a ses propres heures
                <span className="block text-xs text-slate-500">
                  Décoché : le samedi suit le rythme ordinaire
                  (heures par jour × jours par semaine). Ne concerne que
                  les agents payés à l’heure.
                </span>
              </span>
            </label>

            {samediActif && (
              <label className="mt-3 block">
                <span className="mb-1 block text-sm font-medium text-slate-700">
                  Heures d’un samedi
                </span>
                <input type="number" min="0" max="24" step="0.25" value={samediHeures}
                       onChange={(e) => setSamediHeures(e.target.value)}
                       placeholder="ex. 6,25" className={inputCls} />
                {/* RIEN DANS LE NOMBRE NE LE LAISSE VOIR : il faut le dire. */}
                <span className="mt-1 block text-xs text-amber-700">
                  Comptez le samedi comme un jour entier dans « jours par semaine ».
                  Six jours dont un samedi de {samediHeures || '6,25'} h, c’est cinq
                  jours pleins plus lui.
                </span>
              </label>
            )}
          </div>

          <label className="mb-2 flex items-start gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={maladiePayee} onChange={(e) => setMaladiePayee(e.target.checked)}
                   className="mt-0.5 h-4 w-4 rounded border-slate-300" />
            <span>
              Les jours « Malade » sont payés
              <span className="block text-xs text-slate-500">
                Décoché : le jour reste une absence approuvée, mais il n’est pas payé.
              </span>
            </span>
          </label>

          <label className="mb-4 flex items-start gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={congePaye} onChange={(e) => setCongePaye(e.target.checked)}
                   className="mt-0.5 h-4 w-4 rounded border-slate-300" />
            <span>
              Les jours de congé sont payés
              <span className="block text-xs text-slate-500">
                « Congé sans solde » n’est jamais payé, quel que soit ce réglage.
              </span>
            </span>
          </label>

          <p className="mb-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
            Ces réglages s’appliquent aux mois <strong>non encore clôturés</strong>. Un mois déjà
            validé garde les paramètres qui étaient en vigueur au moment de sa clôture.
          </p>

          {save.error && (
            <div className="mb-4">
              <ErrorNote>{save.error.message}</ErrorNote>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700">
              Annuler
            </button>
            <button onClick={() => save.mutate()} disabled={save.isPending}
                    className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
              {save.isPending ? 'Enregistrement…' : 'Enregistrer'}
            </button>
          </div>
        </>
      )}
    </Modal>
  )
}

/**
 * LA FICHE LÉGALE D'UNE SOCIÉTÉ — raison sociale, siège, R.C., patente,
 * I.F., I.C.E., C.N.S.S., gérant, contacts. Saisie une fois ici, elle
 * remplit les documents RH, la démission et le solde de tout compte de
 * cette société, et d'elle seule. L'administrateur seul l'enregistre
 * (la base refuse tout autre compte) et chaque changement va au journal.
 *
 * À la première ouverture, les cases reprennent ce que le logiciel
 * savait déjà de la société : rien n'est à retaper.
 */
function InfosSocieteModal({ company, onClose }: { company: Company; onClose: () => void }) {
  const qc = useQueryClient()
  const [f, setF] = useState<InfosLegales>(() => {
    const saisi = company.infos_legales ?? {}
    if (Object.keys(saisi).length) return { ...saisi }
    const code = societeDuCode(company.name, company.modele_document)
    const pied = enteteDe(company.name, company.modele_document).pied
    const depart: InfosLegales = {
      raison_sociale: code?.raisonSociale ?? company.name,
      siege: code?.siege ?? pied?.siegeSocial,
      siege_ar: code?.siegeAr,
      rc: code?.rc ?? pied?.rc,
      patente: code?.patente ?? pied?.patente,
      identifiant_fiscal: code?.if ?? pied?.if,
      ice: code?.ice ?? pied?.ice,
      cnss: pied?.cnss,
      telephone: pied?.tel,
      email: pied?.mail,
    }
    return Object.fromEntries(Object.entries(depart).filter(([, v]) => v)) as InfosLegales
  })
  const dejaSaisie = Object.keys(company.infos_legales ?? {}).length > 0

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('admin_definir_infos_societe', {
        p_company: company.id,
        p_infos: f,
      })
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['companies'] })
      qc.invalidateQueries({ queryKey: ['infos-societes'] })
      onClose()
    },
  })

  const groupes = [...new Set(CASES_FICHE.map((c) => c.groupe))]

  return (
    <Modal title={`Infos de la société — ${company.name}`} onClose={onClose} large>
      <p className="mb-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
        Saisies une fois, ces informations remplissent les documents de <strong>{company.name}</strong> :
        Documents RH, démission, solde de tout compte. Une case vide laisse des pointillés à
        compléter à la main.
        {!dejaSaisie && ' Les cases déjà remplies reprennent ce que le logiciel savait de la société : vérifiez-les puis enregistrez.'}
      </p>
      {groupes.map((g) => (
        <fieldset key={g} className="mb-4">
          <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{g}</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {CASES_FICHE.filter((c) => c.groupe === g).map((c) => (
              <label key={c.cle} className={c.cle === 'siege' || c.cle === 'siege_ar' ? 'sm:col-span-2' : ''}>
                <span className="mb-1 block text-sm font-medium text-slate-700">{c.label}</span>
                <input
                  type={c.cle === 'email' ? 'email' : 'text'}
                  dir={c.ar ? 'rtl' : undefined}
                  value={f[c.cle] ?? ''}
                  onChange={(e) => setF((x) => ({ ...x, [c.cle]: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
                {c.aide && <span className="mt-0.5 block text-xs text-slate-400">{c.aide}</span>}
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      {save.error && (
        <div className="mb-4">
          <ErrorNote>{save.error.message}</ErrorNote>
        </div>
      )}
      <div className="flex justify-end gap-2">
        <button onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700">
          Annuler
        </button>
        <button
          onClick={() => save.mutate()}
          disabled={save.isPending}
          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {save.isPending ? 'Enregistrement…' : 'Enregistrer'}
        </button>
      </div>
    </Modal>
  )
}

function Modal({ title, onClose, children, large = false }: {
  title: string; onClose: () => void; children: React.ReactNode; large?: boolean
}) {
  return (
    <div className="modale fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div
        className={`max-h-[90vh] w-full ${large ? 'max-w-2xl' : 'max-w-sm'} overflow-y-auto rounded-2xl bg-white p-6 shadow-xl`}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="mb-5 text-lg font-semibold text-slate-900">{title}</h2>
        {children}
      </div>
    </div>
  )
}
