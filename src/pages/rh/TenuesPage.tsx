import { useMemo, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useSites } from '../../lib/queries'
import { formatDateFr } from '../../lib/dates'
import { messageErreur } from '../../lib/erreurBase'
import { lireTout } from '../../lib/pagination'
import { useAuth } from '../../contexts/AuthContext'
import { estAdministrateur } from '../../lib/roles'
import { Chip, EmptyState, ErrorNote, Spinner } from '../../components/ui'
import { LIBELLE_STATUT_DEMANDE, TEINTE_STATUT_DEMANDE } from '../../lib/demandesRh'

/**
 * TENUES ET MATÉRIEL.
 *
 * Quatre fenêtres : le STOCK (ce qu'on a au dépôt), les DOTATIONS (ce
 * que chaque agent porte), les INVENTAIRES des sites (ce que le
 * superviseur a compté sur place), et les DEMANDES de matériel.
 *
 * LE STOCK NE SE RÉÉCRIT JAMAIS. Une entrée, une remise, un retour :
 * chaque geste est une ligne de plus, et le stock est leur somme. Une
 * erreur se corrige par un ajustement de l'administrateur, qui reste
 * visible avec son motif.
 */
type Vue = 'stock' | 'dotations' | 'inventaires' | 'demandes'

interface Article {
  article_id: string; nom: string; categorie: 'tenue' | 'materiel'; taille: string | null
  seuil_alerte: number; actif: boolean; stock: number; chez_les_agents: number; alerte: boolean
}
interface Detenu {
  employee_id: string; nom_prenom: string; matricule: number | null; site_id: string | null
  site: string; article_id: string; article: string; taille: string | null; categorie: string
  quantite: number; derniere_remise: string | null
}
interface Inventaire {
  id: string; site_id: string; site: string; fait_le: string; remarque: string | null
  a_photo: boolean; par: string; lignes: { libelle: string; quantite: number; etat: string }[]
}
interface DemandeMateriel {
  id: string; site: string; libelle: string; quantite: number; motif: string | null
  a_photo: boolean; statut: string; demande_par: string; demande_le: string
  motif_decision: string | null
}

const ETAT: Record<string, string> = { bon: 'Bon état', use: 'Usé', hors_service: 'Hors service' }
const nomArticle = (a: { nom?: string; article?: string; taille: string | null }) =>
  `${a.nom ?? a.article}${a.taille ? ` (${a.taille})` : ''}`

export default function TenuesPage() {
  const { companyId } = useParams()
  const { profile } = useAuth()
  const estAdmin = estAdministrateur(profile?.role)
  const [params, setParams] = useSearchParams()
  const v = params.get('vue')
  const vue: Vue = v === 'dotations' || v === 'inventaires' || v === 'demandes' ? v : 'stock'
  const qc = useQueryClient()
  const rafraichir = () => {
    for (const k of ['stock-materiel', 'tenues-detenues', 'inventaires', 'demandes-materiel']) {
      qc.invalidateQueries({ queryKey: [k, companyId] })
    }
  }

  const stock = useQuery({
    queryKey: ['stock-materiel', companyId],
    enabled: Boolean(companyId),
    queryFn: async (): Promise<Article[]> => {
      const { data, error } = await supabase.rpc('stock_materiel', { p_company: companyId })
      if (error) throw error
      return (data ?? []) as Article[]
    },
  })
  const demandes = useQuery({
    queryKey: ['demandes-materiel', companyId],
    enabled: Boolean(companyId),
    queryFn: async (): Promise<DemandeMateriel[]> => {
      const { data, error } = await supabase.rpc('demandes_materiel_liste', { p_company: companyId })
      if (error) throw error
      return (data ?? []) as DemandeMateriel[]
    },
  })

  const alertes = (stock.data ?? []).filter((a) => a.alerte)
  const enAttente = (demandes.data ?? []).filter((d) => d.statut === 'en_attente').length

  const onglet = (cle: Vue, libelle: string, n = 0) => (
    <button key={cle} onClick={() => setParams({ vue: cle }, { replace: true })}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium ${
              vue === cle ? 'bg-slate-900 text-white' : 'bg-white text-slate-700 ring-1 ring-slate-200'}`}>
      {libelle}
      {n > 0 && <span className="ms-1.5 rounded-full bg-amber-500 px-1.5 text-xs text-white">{n}</span>}
    </button>
  )

  return (
    <div>
      <h1 className="text-xl font-semibold text-slate-900">Tenues et matériel</h1>
      <p className="mt-1 text-sm text-slate-500">
        Chaque entrée, remise et retour est enregistré à la suite ; rien ne s’efface.
      </p>

      {alertes.length > 0 && (
        <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
          Stock bas : {alertes.map((a) => `${nomArticle(a)} (${a.stock})`).join(', ')}.
        </p>
      )}

      <div className="mt-4 mb-4 flex flex-wrap gap-2">
        {onglet('stock', 'Stock', alertes.length)}
        {onglet('dotations', 'Dotations')}
        {onglet('inventaires', 'Inventaires des sites')}
        {onglet('demandes', 'Demandes', enAttente)}
      </div>

      {companyId && vue === 'stock' && (
        <VueStock companyId={companyId} articles={stock} estAdmin={estAdmin} onChange={rafraichir} />
      )}
      {companyId && vue === 'dotations' && (
        <VueDotations companyId={companyId} articles={stock.data ?? []} onChange={rafraichir} />
      )}
      {companyId && vue === 'inventaires' && <VueInventaires companyId={companyId} />}
      {companyId && vue === 'demandes' && (
        <VueDemandes demandes={demandes} onChange={rafraichir} />
      )}
    </div>
  )
}

function VueStock({ companyId, articles, estAdmin, onChange }: {
  companyId: string
  articles: ReturnType<typeof useQuery<Article[]>>
  estAdmin: boolean
  onChange: () => void
}) {
  const [nom, setNom] = useState('')
  const [categorie, setCategorie] = useState<'tenue' | 'materiel'>('tenue')
  const [taille, setTaille] = useState('')
  const [seuil, setSeuil] = useState('')
  const [quantites, setQuantites] = useState<Record<string, string>>({})

  const creer = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('enregistrer_article_materiel', {
        p_company: companyId, p_id: null, p_nom: nom, p_categorie: categorie,
        p_taille: taille || null, p_seuil: Number(seuil) || 0, p_actif: true,
      })
      if (error) throw error
    },
    onSuccess: () => { setNom(''); setTaille(''); setSeuil(''); onChange() },
  })
  const mouvement = useMutation({
    mutationFn: async ({ article, nature }: { article: string; nature: 'entree' | 'ajustement' }) => {
      const q = Number((quantites[article] ?? '').replace(',', '.'))
      let motif: string | null = null
      if (nature === 'ajustement') {
        motif = window.prompt('Motif de l’ajustement (il reste visible) :') ?? ''
        if (!motif.trim()) return
      }
      const { error } = await supabase.rpc('mouvement_stock', {
        p_article: article, p_quantite: Math.trunc(q), p_nature: nature, p_motif: motif,
      })
      if (error) throw error
    },
    onSuccess: (_d, { article }) => { setQuantites((m) => ({ ...m, [article]: '' })); onChange() },
  })
  const erreur = creer.error ?? mouvement.error

  return (
    <div>
      <form className="mb-4 flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3"
            onSubmit={(e) => { e.preventDefault(); creer.mutate() }}>
        <label className="text-xs text-slate-600">Article
          <input value={nom} onChange={(e) => setNom(e.target.value)} required placeholder="ex. Pantalon"
                 className="mt-1 block rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
        </label>
        <label className="text-xs text-slate-600">Catégorie
          <select value={categorie} onChange={(e) => setCategorie(e.target.value as 'tenue' | 'materiel')}
                  className="mt-1 block rounded-lg border border-slate-300 px-2 py-1.5 text-sm">
            <option value="tenue">Tenue</option>
            <option value="materiel">Matériel</option>
          </select>
        </label>
        <label className="text-xs text-slate-600">Taille
          <input value={taille} onChange={(e) => setTaille(e.target.value)} placeholder="facultatif"
                 className="mt-1 block w-24 rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
        </label>
        <label className="text-xs text-slate-600">Alerte à
          <input value={seuil} onChange={(e) => setSeuil(e.target.value)} inputMode="numeric" placeholder="0"
                 className="mt-1 block w-20 rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
        </label>
        <button disabled={creer.isPending}
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">
          Ajouter l’article
        </button>
      </form>

      {erreur && <div className="mb-3"><ErrorNote>{messageErreur(erreur as Error)}</ErrorNote></div>}
      {articles.isLoading && <Spinner label="Chargement…" />}
      {articles.error && <ErrorNote>{messageErreur(articles.error as Error)}</ErrorNote>}
      {!articles.isLoading && !articles.error && (articles.data?.length ?? 0) === 0 && (
        <EmptyState>Aucun article. Ajoutez les tenues et le matériel que vous distribuez.</EmptyState>
      )}

      {(articles.data?.length ?? 0) > 0 && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2">Article</th>
                <th className="px-3 py-2">Catégorie</th>
                <th className="px-3 py-2 text-right">En stock</th>
                <th className="px-3 py-2 text-right">Chez les agents</th>
                <th className="px-3 py-2">Mouvement</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {articles.data!.map((a) => (
                <tr key={a.article_id} className={a.actif ? '' : 'opacity-50'}>
                  <td className="px-3 py-2 font-medium text-slate-900">{nomArticle(a)}</td>
                  <td className="px-3 py-2 text-slate-600">{a.categorie === 'tenue' ? 'Tenue' : 'Matériel'}</td>
                  <td className="px-3 py-2 text-right">
                    <Chip tone={a.alerte ? 'red' : 'green'}>{a.stock}</Chip>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{a.chez_les_agents}</td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1">
                      <input value={quantites[a.article_id] ?? ''} inputMode="numeric"
                             onChange={(e) => setQuantites((m) => ({ ...m, [a.article_id]: e.target.value }))}
                             placeholder="qté" className="w-16 rounded border border-slate-300 px-2 py-1 text-sm" />
                      <button onClick={() => mouvement.mutate({ article: a.article_id, nature: 'entree' })}
                              disabled={mouvement.isPending}
                              className="rounded border border-slate-300 px-2 py-1 text-xs font-medium">
                        Entrée
                      </button>
                      {estAdmin && (
                        <button onClick={() => mouvement.mutate({ article: a.article_id, nature: 'ajustement' })}
                                disabled={mouvement.isPending}
                                title="Quantité signée : -2 retire deux pièces"
                                className="rounded border border-slate-300 px-2 py-1 text-xs font-medium">
                          Ajuster
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function VueDotations({ companyId, articles, onChange }: {
  companyId: string; articles: Article[]; onChange: () => void
}) {
  const { data: sites } = useSites(companyId)
  const [siteId, setSiteId] = useState('')
  const [recherche, setRecherche] = useState('')
  const [agent, setAgent] = useState('')
  const [article, setArticle] = useState('')
  const [quantite, setQuantite] = useState('1')

  const detenus = useQuery({
    queryKey: ['tenues-detenues', companyId, siteId],
    queryFn: async (): Promise<Detenu[]> => {
      const { data, error } = await supabase.rpc('tenues_detenues', {
        p_company: companyId, p_site: siteId || null, p_employee: null })
      if (error) throw error
      return (data ?? []) as Detenu[]
    },
  })
  const employes = useQuery({
    queryKey: ['employes-tenues', companyId],
    queryFn: async () => await lireTout<{ id: string; nom_prenom: string; matricule: number | null }>(
      (de, a) => supabase.from('employees').select('id, nom_prenom, matricule')
        .eq('company_id', companyId).is('archive_le', null).is('date_sortie', null)
        .order('nom_prenom').order('id').range(de, a)),
  })
  const proposes = useMemo(() => {
    const q = recherche.trim().toLowerCase()
    return (employes.data ?? []).filter((e) => !q || e.nom_prenom.toLowerCase().includes(q)).slice(0, 50)
  }, [employes.data, recherche])

  const remettre = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('remettre_tenue', {
        p_article: article, p_employee: agent, p_quantite: Number(quantite) || 1,
        p_motif: null, p_photo: null })
      if (error) throw error
    },
    onSuccess: () => { setQuantite('1'); onChange() },
  })
  const recuperer = useMutation({
    mutationFn: async (d: Detenu) => {
      const { error } = await supabase.rpc('recuperer_tenue', {
        p_article: d.article_id, p_employee: d.employee_id, p_quantite: d.quantite,
        p_motif: null, p_photo: null })
      if (error) throw error
    },
    onSuccess: onChange,
  })
  const erreur = remettre.error ?? recuperer.error

  return (
    <div>
      <form className="mb-4 flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3"
            onSubmit={(e) => { e.preventDefault(); remettre.mutate() }}>
        <label className="text-xs text-slate-600">Agent
          <input value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Chercher…"
                 className="mt-1 block w-40 rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
        </label>
        <select value={agent} onChange={(e) => setAgent(e.target.value)} required
                className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm">
          <option value="">— Agent —</option>
          {proposes.map((e) => <option key={e.id} value={e.id}>{e.nom_prenom}</option>)}
        </select>
        <select value={article} onChange={(e) => setArticle(e.target.value)} required
                className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm">
          <option value="">— Article —</option>
          {articles.filter((a) => a.actif).map((a) => (
            <option key={a.article_id} value={a.article_id}>{nomArticle(a)} · {a.stock} en stock</option>
          ))}
        </select>
        <input value={quantite} onChange={(e) => setQuantite(e.target.value)} inputMode="numeric"
               className="w-16 rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
        <button disabled={remettre.isPending}
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">
          Remettre
        </button>
      </form>

      <div className="mb-3">
        <select value={siteId} onChange={(e) => setSiteId(e.target.value)}
                className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm">
          <option value="">Tous les sites</option>
          {(sites ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </div>

      {erreur && <div className="mb-3"><ErrorNote>{messageErreur(erreur as Error)}</ErrorNote></div>}
      {detenus.isLoading && <Spinner label="Chargement…" />}
      {detenus.error && <ErrorNote>{messageErreur(detenus.error as Error)}</ErrorNote>}
      {!detenus.isLoading && !detenus.error && (detenus.data?.length ?? 0) === 0 && (
        <EmptyState>Aucun agent ne détient de tenue ou de matériel.</EmptyState>
      )}
      {(detenus.data?.length ?? 0) > 0 && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2">Agent</th><th className="px-3 py-2">Site</th>
                <th className="px-3 py-2">Article</th><th className="px-3 py-2 text-right">Qté</th>
                <th className="px-3 py-2">Remis le</th><th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {detenus.data!.map((d) => (
                <tr key={d.employee_id + d.article_id}>
                  <td className="px-3 py-2 font-medium text-slate-900">{d.nom_prenom}</td>
                  <td className="px-3 py-2 text-slate-600">{d.site}</td>
                  <td className="px-3 py-2">{nomArticle(d)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{d.quantite}</td>
                  <td className="px-3 py-2 text-slate-500">
                    {d.derniere_remise ? formatDateFr(d.derniere_remise.slice(0, 10)) : '—'}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <button onClick={() => recuperer.mutate(d)} disabled={recuperer.isPending}
                            className="rounded border border-slate-300 px-2 py-1 text-xs font-medium">
                      Récupérer
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function VueInventaires({ companyId }: { companyId: string }) {
  const [photo, setPhoto] = useState<string | null>(null)
  const liste = useQuery({
    queryKey: ['inventaires', companyId],
    queryFn: async (): Promise<Inventaire[]> => {
      const { data, error } = await supabase.rpc('inventaires_liste', { p_company: companyId, p_site: null })
      if (error) throw error
      return (data ?? []) as Inventaire[]
    },
  })
  const voir = async (id: string) => {
    const { data, error } = await supabase.rpc('photo_materiel', { p_genre: 'inventaire', p_id: id })
    if (!error && data) setPhoto(String(data))
  }
  return (
    <div>
      {liste.isLoading && <Spinner label="Chargement…" />}
      {liste.error && <ErrorNote>{messageErreur(liste.error as Error)}</ErrorNote>}
      {!liste.isLoading && !liste.error && (liste.data?.length ?? 0) === 0 && (
        <EmptyState>Aucun inventaire : les superviseurs les font depuis leur téléphone.</EmptyState>
      )}
      <ul className="space-y-2">
        {(liste.data ?? []).map((i) => (
          <li key={i.id} className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-medium text-slate-900">{i.site} · {formatDateFr(i.fait_le)}</p>
              <p className="text-xs text-slate-500">par {i.par}</p>
            </div>
            <ul className="mt-2 grid gap-1 sm:grid-cols-2">
              {i.lignes.map((l, k) => (
                <li key={k} className="text-slate-700">
                  {l.libelle} : <strong>{l.quantite}</strong>
                  <span className="text-slate-500"> · {ETAT[l.etat] ?? l.etat}</span>
                </li>
              ))}
            </ul>
            {i.remarque && <p className="mt-2 italic text-slate-600">« {i.remarque} »</p>}
            {i.a_photo && (
              <button onClick={() => voir(i.id)} className="mt-2 text-xs font-medium underline">
                Voir la photo
              </button>
            )}
          </li>
        ))}
      </ul>
      {photo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
             onClick={() => setPhoto(null)}>
          <img src={photo} alt="Photo de l’inventaire" className="max-h-full max-w-full rounded-lg" />
        </div>
      )}
    </div>
  )
}

function VueDemandes({ demandes, onChange }: {
  demandes: ReturnType<typeof useQuery<DemandeMateriel[]>>; onChange: () => void
}) {
  const [photo, setPhoto] = useState<string | null>(null)
  const decider = useMutation({
    mutationFn: async ({ id, statut }: { id: string; statut: 'acceptee' | 'refusee' | 'livree' }) => {
      let motif: string | null = null
      if (statut === 'refusee') {
        motif = window.prompt('Pourquoi ? (le superviseur le lira)') ?? ''
        if (!motif.trim()) return
      }
      const { error } = await supabase.rpc('decider_demande_materiel', {
        p_id: id, p_statut: statut, p_motif: motif })
      if (error) throw error
    },
    onSuccess: onChange,
  })
  const voir = async (id: string) => {
    const { data, error } = await supabase.rpc('photo_materiel', { p_genre: 'demande', p_id: id })
    if (!error && data) setPhoto(String(data))
  }
  return (
    <div>
      {decider.error && <div className="mb-3"><ErrorNote>{messageErreur(decider.error as Error)}</ErrorNote></div>}
      {demandes.isLoading && <Spinner label="Chargement…" />}
      {demandes.error && <ErrorNote>{messageErreur(demandes.error as Error)}</ErrorNote>}
      {!demandes.isLoading && !demandes.error && (demandes.data?.length ?? 0) === 0 && (
        <EmptyState>Aucune demande de matériel.</EmptyState>
      )}
      <ul className="space-y-2">
        {(demandes.data ?? []).map((d) => (
          <li key={d.id} className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-medium text-slate-900">{d.quantite} × {d.libelle}</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {d.site} · demandé par {d.demande_par} le {formatDateFr(d.demande_le.slice(0, 10))}
                </p>
                {d.motif && <p className="mt-1 italic text-slate-600">« {d.motif} »</p>}
                {d.motif_decision && <p className="mt-1 text-xs text-slate-500">Réponse : {d.motif_decision}</p>}
              </div>
              <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                TEINTE_STATUT_DEMANDE[d.statut] ?? 'bg-slate-100'}`}>
                {LIBELLE_STATUT_DEMANDE[d.statut] ?? d.statut}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {d.a_photo && (
                <button onClick={() => voir(d.id)} className="text-xs font-medium underline">Voir la photo</button>
              )}
              {d.statut === 'en_attente' && (
                <button onClick={() => decider.mutate({ id: d.id, statut: 'acceptee' })}
                        className="rounded border border-slate-300 px-2 py-1 text-xs font-medium">Accepter</button>
              )}
              {(d.statut === 'en_attente' || d.statut === 'acceptee') && (
                <>
                  <button onClick={() => decider.mutate({ id: d.id, statut: 'livree' })}
                          className="rounded bg-emerald-600 px-2 py-1 text-xs font-semibold text-white">
                    Marquer livrée
                  </button>
                  <button onClick={() => decider.mutate({ id: d.id, statut: 'refusee' })}
                          className="rounded border border-slate-300 px-2 py-1 text-xs font-medium">Refuser</button>
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
      {photo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
             onClick={() => setPhoto(null)}>
          <img src={photo} alt="Photo de la demande" className="max-h-full max-w-full rounded-lg" />
        </div>
      )}
    </div>
  )
}
