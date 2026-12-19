import { useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useMots } from '../../lib/langue'
import { messageErreur } from '../../lib/erreurBase'
import { useMesPermissions, useMesSites } from '../../lib/superviseur'
import { photoReduite, type SoldeConge } from '../../lib/demandesRh'

/**
 * UNE DEMANDE, DEPUIS LE TÉLÉPHONE — congé, avance ou matériel.
 *
 * Le superviseur ne voit que ce que l'administrateur lui a ouvert : une
 * demande fermée n'a pas d'onglet. Il demande pour les agents de SES
 * sites, et pour ses sites seulement ; la base refuse le reste.
 *
 * Il ne décide de rien : l'administrateur tranche, et la réponse revient
 * dans « Demandes », avec son motif quand c'est un refus.
 */
type Genre = 'conge' | 'avance' | 'materiel'

interface AgentCourt {
  id: string; nom_prenom: string; matricule: number | null
  site_id: string | null; company_id: string
}
interface ArticleCourt { article_id: string; nom: string; taille: string | null; stock: number; actif: boolean }

const champ = 'mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-base'

export default function NouvelleDemande() {
  const t = useMots()
  const naviguer = useNavigate()
  const qc = useQueryClient()
  const [params, setParams] = useSearchParams()
  const { data: permissions } = useMesPermissions()
  const { data: sites } = useMesSites()

  const ouverts: Genre[] = [
    ...(permissions?.demander_conge ? ['conge' as const] : []),
    ...(permissions?.demander_avance ? ['avance' as const] : []),
    ...(permissions?.demander_materiel ? ['materiel' as const] : []),
  ]
  const voulu = params.get('genre') as Genre | null
  const genre: Genre | undefined = voulu && ouverts.includes(voulu) ? voulu : ouverts[0]

  const [agent, setAgent] = useState('')
  const [site, setSite] = useState('')
  const [debut, setDebut] = useState('')
  const [fin, setFin] = useState('')
  const [montant, setMontant] = useState('')
  const [motif, setMotif] = useState('')
  const [article, setArticle] = useState('')
  const [libelle, setLibelle] = useState('')
  const [quantite, setQuantite] = useState('1')
  const [photo, setPhoto] = useState<string | null>(null)
  const camera = useRef<HTMLInputElement>(null)
  const [envoye, setEnvoye] = useState(false)

  const idsSites = useMemo(() => (sites ?? []).map((s) => s.site_id), [sites])
  const societeDuSite = (id: string) => (sites ?? []).find((s) => s.site_id === id)?.company_id

  const agents = useQuery({
    queryKey: ['agents-de-mes-sites', idsSites],
    enabled: idsSites.length > 0,
    queryFn: async (): Promise<AgentCourt[]> => {
      const { data, error } = await supabase.from('employees')
        .select('id, nom_prenom, matricule, site_id, company_id')
        .in('site_id', idsSites).is('date_sortie', null).is('archive_le', null)
        .order('nom_prenom')
      if (error) throw error
      return (data ?? []) as AgentCourt[]
    },
  })
  const agentChoisi = (agents.data ?? []).find((a) => a.id === agent)

  // Le solde de l'agent, quand l'administrateur l'a permis.
  const solde = useQuery({
    queryKey: ['solde-agent', agentChoisi?.company_id, agentChoisi?.id],
    enabled: Boolean(permissions?.voir_soldes_conges && agentChoisi && genre === 'conge'),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('soldes_conges', {
        p_company: agentChoisi!.company_id,
        p_annee: Math.max(2027, new Date().getFullYear()),
        p_site: agentChoisi!.site_id,
      })
      if (error) throw error
      return ((data ?? []) as SoldeConge[]).find((s) => s.employee_id === agentChoisi!.id) ?? null
    },
  })

  const societe = site ? societeDuSite(site) : undefined
  const articles = useQuery({
    queryKey: ['articles-du-site', societe],
    enabled: Boolean(societe) && genre === 'materiel',
    queryFn: async (): Promise<ArticleCourt[]> => {
      const { data, error } = await supabase.rpc('stock_materiel', { p_company: societe })
      if (error) throw error
      return ((data ?? []) as ArticleCourt[]).filter((a) => a.actif)
    },
  })

  const envoyer = useMutation({
    mutationFn: async () => {
      if (genre === 'conge') {
        const { error } = await supabase.rpc('demander_conge', {
          p_employee: agent, p_debut: debut, p_fin: fin, p_motif: motif || null })
        if (error) throw error
      } else if (genre === 'avance') {
        const { error } = await supabase.rpc('demander_avance', {
          p_employee: agent, p_montant: Number(montant.replace(',', '.')),
          p_motif: motif || null, p_date: null })
        if (error) throw error
      } else {
        const { error } = await supabase.rpc('demander_materiel', {
          p_site: site, p_article: article || null, p_libelle: libelle || null,
          p_quantite: Number(quantite) || 1, p_motif: motif || null, p_photo: photo })
        if (error) throw error
      }
    },
    onSuccess: () => {
      setEnvoye(true)
      setMotif(''); setMontant(''); setDebut(''); setFin(''); setLibelle(''); setPhoto(null)
      qc.invalidateQueries({ queryKey: ['mes-demandes-conge-avance'] })
      qc.invalidateQueries({ queryKey: ['mes-demandes-materiel'] })
    },
  })

  const choisirPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (f) setPhoto(await photoReduite(f))
  }

  if (permissions && ouverts.length === 0) {
    return <p className="mt-10 text-center text-sm text-slate-500">{t('aucunePermissionDemande')}</p>
  }

  return (
    <div className="pb-6">
      <h1 className="text-lg font-semibold text-slate-900">{t('nouvelleDemande')}</h1>

      <div className="mt-3 flex gap-2">
        {ouverts.map((g) => (
          <button key={g} type="button"
                  onClick={() => { setParams({ genre: g }, { replace: true }); setEnvoye(false) }}
                  className={`flex-1 rounded-xl px-3 py-3 text-sm font-semibold ${
                    genre === g ? 'bg-emerald-600 text-white' : 'bg-white text-slate-700 ring-1 ring-slate-200'}`}>
            {t(g === 'conge' ? 'demandeConge' : g === 'avance' ? 'demandeAvance' : 'demandeMateriel')}
          </button>
        ))}
      </div>

      {envoye && (
        <p className="mt-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {t('demandeEnvoyee')}
        </p>
      )}

      <form className="mt-4 space-y-3" onSubmit={(e) => { e.preventDefault(); setEnvoye(false); envoyer.mutate() }}>
        {genre !== 'materiel' ? (
          <select value={agent} onChange={(e) => setAgent(e.target.value)} required className={champ}>
            <option value="">{t('choisirAgent')}</option>
            {(agents.data ?? []).map((a) => (
              <option key={a.id} value={a.id}>{a.nom_prenom}</option>
            ))}
          </select>
        ) : (
          <select value={site} onChange={(e) => setSite(e.target.value)} required className={champ}>
            <option value="">{t('choisirSite')}</option>
            {(sites ?? []).map((s) => (
              <option key={s.site_id} value={s.site_id}>{s.annexe}</option>
            ))}
          </select>
        )}

        {genre === 'conge' && (
          <>
            {solde.data && (
              <p className="rounded-xl bg-slate-100 px-4 py-2 text-sm text-slate-700">
                {t('soldeReste')} : <strong>{Number(solde.data.reste)}</strong>
              </p>
            )}
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs text-slate-600">{t('dateDu')}
                <input type="date" value={debut} onChange={(e) => setDebut(e.target.value)}
                       required className={champ} />
              </label>
              <label className="text-xs text-slate-600">{t('dateAu')}
                <input type="date" value={fin} onChange={(e) => setFin(e.target.value)}
                       required className={champ} />
              </label>
            </div>
          </>
        )}

        {genre === 'avance' && (
          <label className="block text-xs text-slate-600">{t('montantDh')}
            <input value={montant} onChange={(e) => setMontant(e.target.value)} inputMode="decimal"
                   required className={champ} />
          </label>
        )}

        {genre === 'materiel' && (
          <>
            <select value={article} onChange={(e) => setArticle(e.target.value)} className={champ}>
              <option value="">{t('autreArticle')}</option>
              {(articles.data ?? []).map((a) => (
                <option key={a.article_id} value={a.article_id}>
                  {a.nom}{a.taille ? ` (${a.taille})` : ''}
                </option>
              ))}
            </select>
            {!article && (
              <input value={libelle} onChange={(e) => setLibelle(e.target.value)} required
                     placeholder={t('quoiBesoin')} className={champ} />
            )}
            <label className="block text-xs text-slate-600">{t('quantite')}
              <input value={quantite} onChange={(e) => setQuantite(e.target.value)} inputMode="numeric"
                     required className={champ} />
            </label>
            <div className="flex items-center gap-3">
              <button type="button" onClick={() => camera.current?.click()}
                      className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-medium text-slate-700">
                {t('prendrePhoto')}
              </button>
              {photo && (
                <>
                  <img src={photo} alt="" className="h-14 w-14 rounded-lg object-cover" />
                  <button type="button" onClick={() => setPhoto(null)} className="text-xs text-red-700 underline">
                    {t('retirerPhoto')}
                  </button>
                </>
              )}
              <input ref={camera} type="file" accept="image/*" capture="environment"
                     className="hidden" onChange={choisirPhoto} />
            </div>
          </>
        )}

        <input value={motif} onChange={(e) => setMotif(e.target.value)}
               placeholder={t('motifFacultatif')} className={champ} />

        {envoyer.error && (
          <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">
            {messageErreur(envoyer.error as Error)}
          </p>
        )}

        <button disabled={envoyer.isPending}
                className="w-full rounded-xl bg-emerald-600 px-4 py-4 text-base font-semibold text-white disabled:opacity-50">
          {t('envoyerDemande')}
        </button>
        <button type="button" onClick={() => naviguer('/superviseur/demandes')}
                className="w-full py-2 text-sm text-slate-500">
          {t('annuler')}
        </button>
      </form>
    </div>
  )
}
