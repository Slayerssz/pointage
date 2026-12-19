import { useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useMots } from '../../lib/langue'
import { messageErreur } from '../../lib/erreurBase'
import { useMesPermissions, useMesSites } from '../../lib/superviseur'
import { photoReduite } from '../../lib/demandesRh'

/**
 * LES TENUES DU SITE — remettre, récupérer, compter.
 *
 * Sur place, le superviseur remet une tenue à un agent ou la reprend,
 * avec une photo s'il le veut (une tenue rendue abîmée, ça se montre).
 * Il fait aussi l'inventaire de ce qui se trouve sur le site.
 *
 * Chaque geste s'inscrit à la suite dans le registre du stock : rien
 * ne se réécrit, et le bureau voit tout dans « Tenues et matériel ».
 */
interface Detenu {
  employee_id: string; nom_prenom: string; article_id: string; article: string
  taille: string | null; quantite: number
}
interface ArticleCourt { article_id: string; nom: string; taille: string | null; stock: number; actif: boolean }
interface LigneInventaire { libelle: string; quantite: string; etat: 'bon' | 'use' | 'hors_service' }

const champ = 'mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-base'

export default function TenuesSuperviseur() {
  const t = useMots()
  const qc = useQueryClient()
  const { data: permissions } = useMesPermissions()
  const { data: sites } = useMesSites()
  const [site, setSite] = useState('')
  const siteChoisi = (sites ?? []).find((s) => s.site_id === site) ?? (sites ?? [])[0]
  const societe = siteChoisi?.company_id
  const idSite = siteChoisi?.site_id

  const detenus = useQuery({
    queryKey: ['tenues-du-site', societe, idSite],
    enabled: Boolean(societe && idSite),
    queryFn: async (): Promise<Detenu[]> => {
      const { data, error } = await supabase.rpc('tenues_detenues', {
        p_company: societe, p_site: idSite, p_employee: null })
      if (error) throw error
      return (data ?? []) as Detenu[]
    },
  })
  const articles = useQuery({
    queryKey: ['articles-du-site', societe],
    enabled: Boolean(societe),
    queryFn: async (): Promise<ArticleCourt[]> => {
      const { data, error } = await supabase.rpc('stock_materiel', { p_company: societe })
      if (error) throw error
      return ((data ?? []) as ArticleCourt[]).filter((a) => a.actif)
    },
  })
  const agents = useQuery({
    queryKey: ['agents-du-site', idSite],
    enabled: Boolean(idSite),
    queryFn: async () => {
      const { data, error } = await supabase.from('employees')
        .select('id, nom_prenom').eq('site_id', idSite!).is('date_sortie', null)
        .is('archive_le', null).order('nom_prenom')
      if (error) throw error
      return (data ?? []) as { id: string; nom_prenom: string }[]
    },
  })

  const rafraichir = () => {
    qc.invalidateQueries({ queryKey: ['tenues-du-site'] })
    qc.invalidateQueries({ queryKey: ['articles-du-site'] })
  }

  // ── Remettre ──
  const [agent, setAgent] = useState('')
  const [article, setArticle] = useState('')
  const [quantite, setQuantite] = useState('1')
  const [photo, setPhoto] = useState<string | null>(null)
  const camera = useRef<HTMLInputElement>(null)
  const [fait, setFait] = useState<string | null>(null)

  const remettre = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('remettre_tenue', {
        p_article: article, p_employee: agent, p_quantite: Number(quantite) || 1,
        p_motif: null, p_photo: photo })
      if (error) throw error
    },
    onSuccess: () => { setFait('remise'); setPhoto(null); setQuantite('1'); rafraichir() },
  })
  const recuperer = useMutation({
    mutationFn: async (d: Detenu) => {
      const { error } = await supabase.rpc('recuperer_tenue', {
        p_article: d.article_id, p_employee: d.employee_id, p_quantite: d.quantite,
        p_motif: null, p_photo: null })
      if (error) throw error
    },
    onSuccess: rafraichir,
  })

  // ── Inventaire ──
  const [lignes, setLignes] = useState<LigneInventaire[]>([{ libelle: '', quantite: '', etat: 'bon' }])
  const [remarque, setRemarque] = useState('')
  const [photoInv, setPhotoInv] = useState<string | null>(null)
  const cameraInv = useRef<HTMLInputElement>(null)
  const inventaire = useMutation({
    mutationFn: async () => {
      const propres = lignes.filter((l) => l.libelle.trim())
        .map((l) => ({ libelle: l.libelle.trim(), quantite: Number(l.quantite) || 0, etat: l.etat }))
      const { error } = await supabase.rpc('enregistrer_inventaire_site', {
        p_site: idSite, p_lignes: propres, p_remarque: remarque || null, p_photo: photoInv })
      if (error) throw error
    },
    onSuccess: () => {
      setFait('inventaire'); setLignes([{ libelle: '', quantite: '', etat: 'bon' }])
      setRemarque(''); setPhotoInv(null)
    },
  })

  const parAgent = useMemo(() => {
    const m = new Map<string, Detenu[]>()
    for (const d of detenus.data ?? []) m.set(d.nom_prenom, [...(m.get(d.nom_prenom) ?? []), d])
    return [...m.entries()]
  }, [detenus.data])

  const peutRemettre = Boolean(permissions?.remettre_tenues)
  const peutInventaire = Boolean(permissions?.inventaire_site)
  const erreur = remettre.error ?? recuperer.error ?? inventaire.error

  return (
    <div className="pb-6">
      <h1 className="text-lg font-semibold text-slate-900">{t('tenuesDuSite')}</h1>

      {(sites?.length ?? 0) > 1 && (
        <select value={idSite ?? ''} onChange={(e) => setSite(e.target.value)} className={champ}>
          {(sites ?? []).map((s) => <option key={s.site_id} value={s.site_id}>{s.annexe}</option>)}
        </select>
      )}

      {fait && (
        <p className="mt-3 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {fait === 'inventaire' ? t('inventaireEnregistre') : t('fait')}
        </p>
      )}
      {erreur && (
        <p className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">
          {messageErreur(erreur as Error)}
        </p>
      )}

      {peutRemettre && (
        <section className="mt-5">
          <h2 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            {t('remettreTenue')}
          </h2>
          <form className="mt-2 space-y-2" onSubmit={(e) => { e.preventDefault(); setFait(null); remettre.mutate() }}>
            <select value={agent} onChange={(e) => setAgent(e.target.value)} required className={champ}>
              <option value="">{t('choisirAgent')}</option>
              {(agents.data ?? []).map((a) => <option key={a.id} value={a.id}>{a.nom_prenom}</option>)}
            </select>
            <select value={article} onChange={(e) => setArticle(e.target.value)} required className={champ}>
              <option value="">{t('article')}</option>
              {(articles.data ?? []).map((a) => (
                <option key={a.article_id} value={a.article_id}>
                  {a.nom}{a.taille ? ` (${a.taille})` : ''} · {a.stock} {t('enStock')}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-2">
              <input value={quantite} onChange={(e) => setQuantite(e.target.value)} inputMode="numeric"
                     className="w-20 rounded-xl border border-slate-300 bg-white px-3 py-3 text-base" />
              <button type="button" onClick={() => camera.current?.click()}
                      className="rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm">
                {t('prendrePhoto')}
              </button>
              {photo && <img src={photo} alt="" className="h-12 w-12 rounded-lg object-cover" />}
              <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden"
                     onChange={async (e) => {
                       const f = e.target.files?.[0]; e.target.value = ''
                       if (f) setPhoto(await photoReduite(f))
                     }} />
            </div>
            <button disabled={remettre.isPending}
                    className="w-full rounded-xl bg-emerald-600 px-4 py-3 text-base font-semibold text-white disabled:opacity-50">
              {t('remettre')}
            </button>
          </form>

          <ul className="mt-4 space-y-2">
            {parAgent.length === 0 && !detenus.isLoading && (
              <li className="text-sm text-slate-500">{t('rienDetenu')}</li>
            )}
            {parAgent.map(([nom, liste]) => (
              <li key={nom} className="rounded-xl border border-slate-200 bg-white p-3">
                <p className="font-medium text-slate-900">{nom}</p>
                <ul className="mt-1 space-y-1">
                  {liste.map((d) => (
                    <li key={d.article_id} className="flex items-center justify-between gap-2 text-sm">
                      <span className="text-slate-700">
                        {d.quantite} × {d.article}{d.taille ? ` (${d.taille})` : ''}
                      </span>
                      <button onClick={() => recuperer.mutate(d)} disabled={recuperer.isPending}
                              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium">
                        {t('recuperer')}
                      </button>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </section>
      )}

      {peutInventaire && (
        <section className="mt-6">
          <h2 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            {t('faireInventaire')}
          </h2>
          <form className="mt-2 space-y-2" onSubmit={(e) => { e.preventDefault(); setFait(null); inventaire.mutate() }}>
            {lignes.map((l, i) => (
              <div key={i} className="grid grid-cols-[1fr_4.5rem] gap-2">
                <input value={l.libelle} placeholder={t('article')}
                       onChange={(e) => setLignes((ls) => ls.map((x, k) => k === i ? { ...x, libelle: e.target.value } : x))}
                       className="rounded-xl border border-slate-300 bg-white px-3 py-3 text-base" />
                <input value={l.quantite} inputMode="numeric" placeholder="0"
                       onChange={(e) => setLignes((ls) => ls.map((x, k) => k === i ? { ...x, quantite: e.target.value } : x))}
                       className="rounded-xl border border-slate-300 bg-white px-3 py-3 text-base" />
                <select value={l.etat}
                        onChange={(e) => setLignes((ls) => ls.map((x, k) => k === i
                          ? { ...x, etat: e.target.value as LigneInventaire['etat'] } : x))}
                        className="col-span-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm">
                  <option value="bon">{t('etat_bon')}</option>
                  <option value="use">{t('etat_use')}</option>
                  <option value="hors_service">{t('etat_hors_service')}</option>
                </select>
              </div>
            ))}
            <button type="button"
                    onClick={() => setLignes((ls) => [...ls, { libelle: '', quantite: '', etat: 'bon' }])}
                    className="text-sm font-medium text-emerald-700">
              + {t('ajouterLigne')}
            </button>
            <input value={remarque} onChange={(e) => setRemarque(e.target.value)}
                   placeholder={t('remarqueFacultative')} className={champ} />
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => cameraInv.current?.click()}
                      className="rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm">
                {t('prendrePhoto')}
              </button>
              {photoInv && <img src={photoInv} alt="" className="h-12 w-12 rounded-lg object-cover" />}
              <input ref={cameraInv} type="file" accept="image/*" capture="environment" className="hidden"
                     onChange={async (e) => {
                       const f = e.target.files?.[0]; e.target.value = ''
                       if (f) setPhotoInv(await photoReduite(f))
                     }} />
            </div>
            <button disabled={inventaire.isPending}
                    className="w-full rounded-xl bg-slate-900 px-4 py-3 text-base font-semibold text-white disabled:opacity-50">
              {t('enregistrerInventaire')}
            </button>
          </form>
        </section>
      )}
    </div>
  )
}
