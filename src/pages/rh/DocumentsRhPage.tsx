import { useEffect, useMemo, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useSociete } from '../../lib/queries'
import { useInfosSocietes } from '../../lib/infosSocietes'
import { lireTout } from '../../lib/pagination'
import { formatDateFr } from '../../lib/dates'
import { DOCUMENTS_RH, DOCUMENTS_RH_OPTIONNELS, type DocumentRh } from '../../lib/documentsRh'
import { useSites } from '../../lib/queries'
import ImporterDocument from '../../components/ImporterDocument'
import EditeurDocument, { type ADEditer } from '../../components/EditeurDocument'
import type { ModeleContrat } from '../../lib/contratsModeles'
import { RedactionDocument } from '../../components/ContratRedaction'
import { relierChamps } from '../../lib/relierChamps'
import { EmptyState, ErrorNote, Spinner } from '../../components/ui'
import { useAuth } from '../../contexts/AuthContext'
import { estAdministrateur } from '../../lib/roles'
import { messageErreur } from '../../lib/erreurBase'
import type { Employee } from '../../lib/types'
import { useOption, useOptions } from '../../lib/options'
import { useDuplicata } from '../../lib/duplicata'

/**
 * LES DOCUMENTS RH.
 *
 * Deux gestes : le document, puis la personne. Le reste est déjà au
 * dossier — nom et prénom, C.I.N., domicile — et s'écrit tout seul sur
 * la page ; ce qui manque au dossier reste en pointillés, à compléter à
 * la main plutôt qu'inventé.
 *
 * LES AGENTS SORTIS SONT LÀ. C'est même pour eux qu'on sort le plus de
 * papiers : une démission, un reçu pour solde de tout compte. Les
 * exclure aurait rendu la section inutile la moitié du temps.
 *
 * L'impression n'est pas refaite ici : c'est celle des contrats
 * (« RedactionDocument »), avec son aperçu page à page, son papier à
 * en-tête et son PDF. Un document RH n'est qu'un contrat plus court.
 */
export default function DocumentsRhPage() {
  const { companyId } = useParams()
  const qc = useQueryClient()
  const { profile } = useAuth()
  const estAdmin = estAdministrateur(profile?.role)
  const { data: company } = useSociete(companyId)
  // Idée 157 de l'assistant : chaque impression d'un document RH est notée.
  const noterImpressions = useOption('opt_asst_documents_rh_imprimes')
  const [doc, setDoc] = useState<DocumentRh | null>(null)
  // Le choix du document : une recherche et un filtre de langue. Quatre
  // modèles tiennent à l'œil ; vingt, non — et c'est là qu'on va.
  const [rechercheDoc, setRechercheDoc] = useState('')
  const [dossier, setDossier] = useState('')
  const [ranger, setRanger] = useState(false)
  const [langue, setLangue] = useState<'' | 'fr' | 'ar'>('')
  const [recherche, setRecherche] = useState('')
  const [avecSortis, setAvecSortis] = useState(true)
  /* « ÉTABLIR » DEPUIS LA CARTE : la liste des agents s'ouvre par-dessus,
     au lieu de descendre en bas de page la chercher. */
  const [aEtablir, setAEtablir] = useState<DocumentRh | null>(null)
  const [choisi, setChoisi] = useState<Employee | null>(null)
  /* MODÈLES FAVORIS et DERNIER DOCUMENT (options, liste 4), gardés sur ce
     poste. Le dernier est lu à l'ouverture : la liste ne saute pas sous
     la souris pendant qu'on travaille. */
  const optFavoris = useOption('opt_modeles_rh_favoris')
  const optDernier = useOption('opt_dernier_document_rh')
  const [favoris, setFavoris] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('documents-rh-favoris') ?? '[]') as string[] } catch { return [] }
  })
  const basculerFavori = (cle: string) => setFavoris((f) => {
    const n = f.includes(cle) ? f.filter((x) => x !== cle) : [...f, cle]
    localStorage.setItem('documents-rh-favoris', JSON.stringify(n))
    return n
  })
  const [dernier] = useState(() => localStorage.getItem('documents-rh-dernier'))
  useEffect(() => {
    if (optDernier && doc) localStorage.setItem('documents-rh-dernier', doc.cle)
  }, [optDernier, doc])
  const [importer, setImporter] = useState(false)
  const [aEditer, setAEditer] = useState<ADEditer | null>(null)
  /* LA CINQUIÈME LISTE (BLOC 134) — chacune éteinte, rien ne change. */
  const optLettreTransfert = useOption('opt_lettre_transfert')
  const optLettreClient = useOption('opt_lettre_client')
  const optPdf = useOption('opt_document_rh_pdf')
  const optDupliquer = useOption('opt_dupliquer_modele_rh')
  /* LISTE 8 (BLOC 136) : les huit nouveaux modèles suivent aussi leur interrupteur. */
  const { data: toutesOptions } = useOptions()
  const optionsDocs: Record<string, boolean> = Object.fromEntries(
    Object.values(DOCUMENTS_RH_OPTIONNELS).map((k) => [k, toutesOptions?.[k] === 'oui']))
  optionsDocs.opt_lettre_transfert = optLettreTransfert
  optionsDocs.opt_lettre_client = optLettreClient
  const { data: sitesSociete } = useSites(companyId)
  /* DUPLIQUER UN MODÈLE (option) : une copie importée, que l'éditeur ouvre
     aussitôt ; l'original ne bouge pas. */
  const dupliquer = useMutation({
    mutationFn: async (d: { libelleAffiche: string; aQuoi: string; dossierAffiche: string; langue: 'fr' | 'ar'
                            modele: (societe: string) => ModeleContrat }) => {
      const modele = d.modele(company?.name ?? '')
      const libelle = `${d.libelleAffiche} (copie)`
      const { data, error } = await supabase.rpc('importer_document', {
        p_libelle: libelle, p_modele: modele, p_a_quoi: d.aQuoi, p_dossier: d.dossierAffiche,
        p_langue: d.langue, p_societe: companyId ?? null, p_fichier: null,
      })
      if (error) throw error
      return { id: typeof data === 'string' ? data : undefined, libelle, aQuoi: d.aQuoi, dossier: d.dossierAffiche, modele }
    },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['documents-importes'] })
      if (r.id) setAEditer({ id: r.id, libelle: r.libelle, aQuoi: r.aQuoi, dossier: r.dossier, modele: r.modele })
    },
  })

  /**
   * RETIRER UN DOCUMENT — SANS RIEN SUPPRIMER.
   *
   * Un document d'origine se MASQUE : il sort des listes et se
   * retrouve. Un document importé se DÉSACTIVE : ses versions
   * restent. Et une correction se DÉFAIT : on revient au texte relu.
   *
   * Rien de ce qui a pu être imprimé au nom d'une société ne
   * disparaît jamais tout à fait — six mois plus tard, il faut
   * pouvoir dire ce qui a été signé.
   */
  const retirer = async (d: { cle: string; libelleAffiche: string;
                              remplaceId?: string }) => {
    const importe = d.cle.startsWith('importe:')
    const corrige = Boolean(d.remplaceId) && !importe
    const quoi = importe
      ? 'Le document sortira de la liste. Ses versions sont gardées.'
      : corrige
        ? 'La correction sera défaite : on revient au texte d’origine.'
        : 'Le document sera masqué. Il se retrouve en le réaffichant.'
    if (!window.confirm(`« ${d.libelleAffiche} »\n\n${quoi}\n\nContinuer ?`)) return

    const appel = importe
      ? supabase.rpc('retirer_document_importe', { p_id: d.cle.slice('importe:'.length) })
      : corrige
        ? supabase.rpc('retablir_document_origine',
            { p_cle: d.cle, p_societe: companyId ?? null })
        : supabase.rpc('ranger_document_rh', { p_cle: d.cle, p_masque: true })
    const { error } = await appel
    if (error) { window.alert(messageErreur(error as Error)); return }
    qc.invalidateQueries({ queryKey: ['documents-importes'] })
    qc.invalidateQueries({ queryKey: ['documents-rh-rangement'] })
    if (doc?.cle === d.cle) setDoc(null)
  }

  /* LES DOCUMENTS DÉPOSÉS DEPUIS L'ÉCRAN. Ils viennent de la base,
     quand les vingt-huit autres viennent du code — et c'est tout le
     sujet : ceux-ci se modifient sans relecture ni déploiement. Ils
     sont donc MARQUÉS, pour qu'on voie d'un coup d'œil ce qui a été
     relu et ce qui vient d'un fichier déposé ce matin. */
  const importes = useQuery({
    queryKey: ['documents-importes', companyId],
    queryFn: async (): Promise<DocumentRh[]> => {
      const { data, error } = await supabase.rpc('documents_importes_liste',
        { p_societe: companyId ?? null })
      if (error) throw error
      return ((data ?? []) as {
        id: string; libelle: string; a_quoi: string; dossier: string
        langue: 'fr' | 'ar'; modele: ModeleContrat; remplace_cle?: string | null
      }[])
        /* LES PAPIERS PROPRES À LA SECTION SORTIES (« sortie_… ») se
           retouchent là-bas : ici, ils doubleraient le reçu de la liste. */
        .filter((d) => !(d.remplace_cle ?? '').startsWith('sortie_'))
        .map((d) => ({
        /* UN DOCUMENT QUI EN RECOUVRE UN AUTRE GARDE SA CLÉ : sinon
           les deux paraîtraient dans la liste, l'original et sa
           correction, et l'on imprimerait l'un pour l'autre. */
        cle: d.remplace_cle ?? `importe:${d.id}`,
        remplaceId: d.id,
        libelle: d.libelle,
        aQuoi: d.a_quoi,
        langue: d.langue,
        dossier: d.dossier,
        modele: () => d.modele,
      }))
    },
  })

  const employes = useQuery({
    queryKey: ['employes-documents-rh', companyId],
    enabled: Boolean(companyId),
    queryFn: async (): Promise<Employee[]> => await lireTout<Employee>((de, a) => supabase
      .from('employees')
      .select('*')
      .eq('company_id', companyId!)
      .is('archive_le', null)
      .order('nom_prenom')
      .order('id', { ascending: true })
      .range(de, a)),
  })

  /**
   * Les documents proposés : la recherche porte sur le libellé ET sur
   * ce à quoi il sert — on cherche « démission » aussi bien que
   * « استقالة », et « solde » retrouve le reçu.
   */
  /* LE RANGEMENT VIENT DE LA BASE, les TEXTES du logiciel. Un papier
     signé au nom d'une société ne doit pas pouvoir changer sans que
     personne ne le voie ; son nom d'affichage et son dossier, si. */
  const rangement = useQuery({
    queryKey: ['documents-rh-rangement'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('documents_rh_rangement_liste')
      if (error) throw error
      const par: Record<string, { libelle: string | null; dossier: string | null;
                                  ordre: number | null; masque: boolean }> = {}
      for (const r of (data ?? []) as never[]) {
        const x = r as { cle: string; libelle: string | null; dossier: string | null;
                         ordre: number | null; masque: boolean }
        par[x.cle] = x
      }
      return par
    },
  })

  const rangerDoc = useMutation({
    mutationFn: async (v: { cle: string; libelle?: string; dossier?: string;
                            ordre?: number; masque?: boolean }) => {
      const { error } = await supabase.rpc('ranger_document_rh', {
        p_cle: v.cle, p_libelle: v.libelle ?? null, p_dossier: v.dossier ?? null,
        p_ordre: v.ordre ?? null, p_masque: v.masque ?? null,
      })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['documents-rh-rangement'] }),
  })

  const reinitialiser = useMutation({
    mutationFn: async (cle: string) => {
      const { error } = await supabase.rpc('reinitialiser_document_rh', { p_cle: cle })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['documents-rh-rangement'] }),
  })

  const qd = rechercheDoc.trim().toLowerCase()

  /** Chaque document avec le nom et le dossier qui s'appliquent. */
  const tousRanges = useMemo(() => {
    /* LA CORRECTION RECOUVRE L'ORIGINAL, elle ne s'ajoute pas à lui :
       deux documents du même nom dans la liste, et l'on imprime un
       jour l'ancien en croyant prendre le neuf. */
    const recouverts = new Set((importes.data ?? []).map((d) => d.cle))
    return [...DOCUMENTS_RH.filter((d) => !recouverts.has(d.cle))
              .filter((d) => !DOCUMENTS_RH_OPTIONNELS[d.cle] || optionsDocs[DOCUMENTS_RH_OPTIONNELS[d.cle]]),
            ...(importes.data ?? [])].map((d) => {
    const r = rangement.data?.[d.cle]
    return {
      ...d,
      /* CHAQUE CHAMP RETROUVE SA PLACE DANS LE TEXTE, à l'ouverture :
         sans cela, ce qu'on tapait à gauche n'apparaissait nulle part. */
      modele: (societe: string) => relierChamps(d.modele(societe)),
      libelleAffiche: r?.libelle ?? d.libelle,
      dossierAffiche: r?.dossier ?? d.dossier ?? 'Autres',
      ordreAffiche: r?.ordre ?? 0,
      masque: r?.masque ?? false,
    }
  })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rangement.data, importes.data, optLettreTransfert, optLettreClient, toutesOptions])

  /* OUVERT DEPUIS UN AUTRE ÉCRAN — « ?doc=…&agent=… ». Le suivi des
     congés et les demandes envoient ici l'engagement ou la
     reconnaissance de dette d'un agent : document et personne sont
     déjà choisis, il ne reste qu'à vérifier et imprimer. */
  const [params, setParams] = useSearchParams()
  useEffect(() => {
    const cle = params.get('doc')
    const agent = params.get('agent')
    if (!cle && !agent) return
    if (!employes.data || rangement.isLoading) return
    const d = tousRanges.find((x) => x.cle === cle)
    const e = employes.data.find((x) => x.id === agent)
    if (d) setDoc(d)
    if (e) setChoisi(e)
    setParams({}, { replace: true })
  }, [params, employes.data, rangement.isLoading, tousRanges, setParams])

  /* LE DOCUMENT CHOISI, TOUJOURS À JOUR. Après une modification, la
     liste se recharge ; l'écran d'impression doit montrer la nouvelle
     version, pas celle qu'on avait choisie avant. */
  const docCourant = doc ? (tousRanges.find((x) => x.cle === doc.cle) ?? doc) : null
  // Le modèle est calculé UNE fois par version : l'écran de saisie
  // repart de zéro chaque fois qu'il en reçoit un nouveau.
  // La fiche de la société ouverte : le siège, la ville, le R.C. des
  // documents viennent d'elle, et le modèle se refait quand elle arrive.
  const versionFiche = useInfosSocietes()
  const modeleCourant = useMemo(
    () => (docCourant ? docCourant.modele(company?.name ?? '') : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [docCourant, company?.name, versionFiche])

  /* Le site de l'agent, pour les deux lettres de la liste 5. */
  const lieuAgent = useMemo(() => {
    const nom = (sitesSociete ?? []).find((x) => x.id === choisi?.site_id)?.name ?? ''
    return { site: nom, ancien_lieu: [nom, company?.name].filter(Boolean).join(' — ') }
  }, [sitesSociete, choisi?.site_id, company?.name])

  /* LISTE 8 : ce que les nouveaux modèles lisent ailleurs que sur la fiche
     — le superviseur du site, le dernier congé accepté, les pièces qui
     manquent, la fonction en arabe. Lu seulement pour ces modèles. */
  const pourListe8 = Boolean(docCourant && choisi && ['lettre_affectation', 'attestation_conge', 'demande_pieces',
    'attestation_travail_ar'].includes(docCourant.cle))
  const extras8 = useQuery({
    queryKey: ['documents-rh-liste-8', docCourant?.cle, choisi?.id],
    enabled: pourListe8,
    retry: false,
    queryFn: async () => {
      const e = choisi!
      const v: Record<string, string> = {}
      if (docCourant!.cle === 'lettre_affectation' && e.site_id) {
        const { data } = await supabase.rpc('superviseurs_du_site', { p_site: e.site_id })
        const noms = ((data ?? []) as unknown[]).map((x) => (typeof x === 'string' ? x : Object.values(x as object)[0] as string))
        if (noms.length) v.superviseur = noms.join(' et ')
      }
      if (docCourant!.cle === 'attestation_conge') {
        const { data } = await supabase.from('demandes_conge').select('date_debut, date_fin')
          .eq('employee_id', e.id).eq('statut', 'approuvee').order('date_debut', { ascending: false }).limit(1)
        const c = (data ?? [])[0] as { date_debut: string; date_fin: string } | undefined
        if (c) { v.conge_du = formatDateFr(c.date_debut); v.conge_au = formatDateFr(c.date_fin) }
      }
      if (docCourant!.cle === 'demande_pieces') v.pieces = piecesManquantes(e)
      if (docCourant!.cle === 'attestation_travail_ar') v.fonction = FONCTIONS_AR[(e.qualification ?? '').toUpperCase()] ?? ''
      return v
    },
  })
  const valeursListe8 = useMemo(() => ({ ...lieuAgent, ...(extras8.data ?? {}) }), [lieuAgent, extras8.data])

  /* MENTION DUPLICATA (liste 8, idée 471) : un document RH déjà imprimé
     tel quel, pour le même agent, porte « DUPLICATA » à la réimpression. */
  const duplicata = useDuplicata('document_rh', companyId)

  /** Le dernier utilisé d'abord, puis les favoris, puis l'ordre habituel. */
  const rangPerso = (cle: string) =>
    optDernier && cle === dernier ? 0 : optFavoris && favoris.includes(cle) ? 1 : 2
  const documents = useMemo(() => tousRanges
    .filter((d) => !d.masque)
    .filter((d) => (!langue || d.langue === langue)
      && (!dossier || d.dossierAffiche === dossier)
      && (!qd || d.libelleAffiche.toLowerCase().includes(qd)
        || d.aQuoi.toLowerCase().includes(qd)
        || d.dossierAffiche.toLowerCase().includes(qd)
        || d.cle.includes(qd)))
    .sort((a, b) => rangPerso(a.cle) - rangPerso(b.cle)
      || a.ordreAffiche - b.ordreAffiche
      || a.dossierAffiche.localeCompare(b.dossierAffiche, 'fr')
      || a.libelleAffiche.localeCompare(b.libelleAffiche, 'fr')),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tousRanges, qd, langue, dossier, optDernier, optFavoris, favoris, dernier])

  /* Les dossiers, et combien chacun contient : une liste vide ne se
     propose pas, elle ne mènerait nulle part. */
  const dossiers = useMemo(() => {
    const c = new Map<string, number>()
    for (const d of tousRanges) {
      if (d.masque) continue
      if (langue && d.langue !== langue) continue
      c.set(d.dossierAffiche, (c.get(d.dossierAffiche) ?? 0) + 1)
    }
    return [...c.entries()].sort((a, b) => a[0].localeCompare(b[0], 'fr'))
  }, [tousRanges, langue])

  const q = recherche.trim().toLowerCase()
  const liste = useMemo(() => (employes.data ?? [])
    .filter((e) => avecSortis || !e.date_sortie)
    .filter((e) => !q
      || e.nom_prenom.toLowerCase().includes(q)
      || String(e.matricule ?? '').includes(q)
      || (e.cin ?? '').toLowerCase().includes(q))
    .slice(0, 80), [employes.data, avecSortis, q])

  const sortis = (employes.data ?? []).filter((e) => e.date_sortie).length

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-5">
        <h1 className="mb-1 text-xl font-semibold text-slate-900">Documents RH</h1>
        <p className="text-sm text-slate-500">
          Choisissez le document, puis la personne. Le nom, le C.I.N. et le domicile
          se remplissent depuis sa fiche ; ce qui manque au dossier reste en
          pointillés. Les agents sortis sont dans la liste — c’est pour eux qu’on
          sort le plus de papiers.
        </p>
      </div>

      {/* L'ADMINISTRATEUR RANGE, LES AUTRES SE SERVENT. Le serveur
          refuse de toute façon : ce bouton n'est qu'une commodité. */}
      {estAdmin && (
        <div className="mb-3 flex flex-wrap items-center gap-4">
          <button
            onClick={() => setRanger((v) => !v)}
            className="text-sm font-medium text-slate-500 underline decoration-dotted"
          >
            {ranger ? 'Terminer le rangement' : 'Ranger les documents'}
          </button>
          {/* AJOUTER UN MODÈLE NE DEMANDE PLUS DE LE PROGRAMMER : on
              dépose le .docx et le logiciel y repère les trous. */}
          <button
            onClick={() => setImporter(true)}
            className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white"
          >
            Importer un document
          </button>
        </div>
      )}

      {importer && (
        <ImporterDocument
          companyId={companyId}
          onClose={() => setImporter(false)}
          onVerifier={(d) => setAEditer(d)}
        />
      )}

      {estAdmin && ranger && (
        <div className="mb-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <p className="mb-3 text-xs text-slate-600">
            Le nom affiché, le dossier et l’ordre. Les <strong>textes</strong> des
            documents restent dans le logiciel : un papier signé au nom d’une société
            ne doit pas pouvoir changer sans que personne ne le voie.
          </p>
          {rangerDoc.error && (
            <div className="mb-3"><ErrorNote>{messageErreur(rangerDoc.error as Error)}</ErrorNote></div>
          )}
          <ul className="max-h-96 space-y-2 overflow-auto">
            {tousRanges.map((d) => (
              <li key={d.cle} className="rounded-lg bg-white p-2">
                <form
                  className="flex flex-wrap items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault()
                    const f = new FormData(e.currentTarget)
                    rangerDoc.mutate({
                      cle: d.cle,
                      libelle: String(f.get('libelle') ?? ''),
                      dossier: String(f.get('dossier') ?? ''),
                      ordre: Number(f.get('ordre')) || 0,
                    })
                  }}
                >
                  <input
                    name="libelle" defaultValue={d.libelleAffiche}
                    className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1 text-sm"
                  />
                  <input
                    name="dossier" defaultValue={d.dossierAffiche} list="dossiers-rh"
                    className="w-40 rounded border border-slate-300 px-2 py-1 text-sm"
                  />
                  <input
                    name="ordre" type="number" defaultValue={d.ordreAffiche}
                    title="Plus petit = plus haut dans la liste"
                    className="w-16 rounded border border-slate-300 px-2 py-1 text-sm"
                  />
                  <button className="rounded bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white">
                    Enregistrer
                  </button>
                  <button
                    type="button"
                    onClick={() => rangerDoc.mutate({ cle: d.cle, masque: !d.masque })}
                    className="rounded border border-slate-300 px-2.5 py-1 text-xs text-slate-700"
                  >
                    {d.masque ? 'Remettre' : 'Masquer'}
                  </button>
                  <button
                    type="button"
                    onClick={() => reinitialiser.mutate(d.cle)}
                    className="px-1 text-xs text-slate-400 underline decoration-dotted"
                  >
                    D’origine
                  </button>
                </form>
              </li>
            ))}
          </ul>
          <datalist id="dossiers-rh">
            {dossiers.map(([x]) => <option key={x} value={x} />)}
          </datalist>
        </div>
      )}

      {/* ── Le document ── */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={rechercheDoc}
          onChange={(e) => setRechercheDoc(e.target.value)}
          placeholder="Chercher un document…"
          className="w-full max-w-xs rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        {dossiers.length > 1 && (
          <select
            value={dossier}
            onChange={(e) => setDossier(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">Tous les dossiers</option>
            {dossiers.map(([d, n]) => (
              <option key={d} value={d}>{d} ({n})</option>
            ))}
          </select>
        )}
        <div className="flex overflow-hidden rounded-lg border border-slate-300">
          {([['', 'Toutes langues'], ['fr', 'Français'], ['ar', 'العربية']] as const)
            .map(([v, libelle]) => (
              <button
                key={v || 'tout'}
                onClick={() => setLangue(v)}
                className={`px-3 py-2 text-sm font-medium ${
                  langue === v
                    ? 'bg-slate-900 text-white'
                    : 'bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {libelle}
              </button>
            ))}
        </div>
        <span className="ml-auto text-sm text-slate-500">
          {documents.length} document(s)
        </span>
      </div>

      {documents.length === 0 && (
        <div className="mb-6">
          <EmptyState>Aucun document ne correspond à cette recherche.</EmptyState>
        </div>
      )}

      <ul className="mb-6 grid gap-2 sm:grid-cols-2">
        {documents.map((d) => {
          const actif = doc?.cle === d.cle
          return (
            /* LE STYLO DANS LA CARTE. Il était posé SOUS la carte, qui
               prend toute la hauteur de sa case : la carte du dessous le
               recouvrait, et il fallait viser un bout de bouton. */
            <li key={d.cle} className="relative">
              <button
                onClick={() => setDoc(actif ? null : d)}
                className={`h-full w-full rounded-xl border p-3.5 text-left transition ${
                  'pb-12 '}${
                  actif
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-white hover:border-slate-400'
                }`}
              >
                <span className="flex items-start gap-2">
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">
                      {d.libelleAffiche}
                      {/* MARQUÉ, ET ON NE PEUT PAS L'ÔTER. Les autres
                          documents ont été relus et déployés ; celui-ci
                          vient d'un fichier déposé depuis l'écran et se
                          modifie sans que personne ne le revoie. On doit
                          le voir d'un coup d'œil. */}
                      {optDernier && d.cle === dernier && (
                        <span className={`ms-2 rounded px-1.5 py-0.5 align-middle text-[10px] font-medium ${
                          actif ? 'bg-white/20 text-white' : 'bg-sky-100 text-sky-800'}`}>
                          utilisé la dernière fois
                        </span>
                      )}
                      {d.cle.startsWith('importe:') && (
                        <span className={`ms-2 rounded px-1.5 py-0.5 align-middle text-[10px] font-medium ${
                          actif ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-800'}`}>
                          importé
                        </span>
                      )}
                    </span>
                    {!dossier && (
                      <span className={`mt-0.5 block text-[10px] uppercase tracking-wide ${
                        actif ? 'text-slate-400' : 'text-slate-400'}`}>
                        {d.dossierAffiche}
                      </span>
                    )}
                    <span className={`mt-0.5 block text-xs ${
                      actif ? 'text-slate-300' : 'text-slate-500'
                    }`}>
                      {d.aQuoi}
                    </span>
                  </span>
                  <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                    actif ? 'bg-white/20' : 'bg-slate-100 text-slate-600'
                  }`}>
                    {d.langue === 'ar' ? 'AR' : 'FR'}
                  </span>
                </span>
              </button>

              {/* DANS LE COIN DE LA CARTE : « Établir » ouvre la liste des
                  agents par-dessus la page ; le stylo ouvre l'éditeur et la
                  corbeille retire le document. Stylo et corbeille sont
                  réservés à l'administrateur : le serveur refuse de toute
                  façon, ces boutons ne sont qu'une commodité. */}
              <span className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5">
                  {optFavoris && (
                    <button type="button" onClick={() => basculerFavori(d.cle)}
                      title={favoris.includes(d.cle) ? 'Retirer des favoris' : 'Épingler en haut'}
                      aria-label={favoris.includes(d.cle) ? 'Retirer des favoris' : 'Épingler en haut'}
                      aria-pressed={favoris.includes(d.cle)}
                      className={`grid h-8 w-8 place-items-center rounded-full border text-base shadow-sm ${
                        favoris.includes(d.cle) ? 'border-amber-300 bg-amber-50 text-amber-500'
                          : 'border-slate-300 bg-white text-slate-400 hover:text-amber-500'}`}>
                      {favoris.includes(d.cle) ? '★' : '☆'}
                    </button>
                  )}
                  <button
                    onClick={() => { setRecherche(''); setAEtablir(d) }}
                    title="Choisir l’agent et établir ce document"
                    aria-label={`Établir ${d.libelleAffiche}`}
                    className="inline-flex h-8 items-center gap-1 rounded-full bg-emerald-600 px-3 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
                         className="h-4 w-4" aria-hidden="true">
                      <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9ZM14 3v6h6M9 15h6" />
                    </svg>
                    Établir
                  </button>
                  {estAdmin && optDupliquer && (
                    <button type="button" onClick={() => dupliquer.mutate(d)} disabled={dupliquer.isPending}
                      title="Dupliquer ce modèle pour en faire une variante" aria-label={`Dupliquer ${d.libelleAffiche}`}
                      data-testid="dupliquer-modele"
                      className="grid h-8 w-8 place-items-center rounded-full border border-slate-300 bg-white text-slate-600 shadow-sm hover:bg-slate-50">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4" aria-hidden="true">
                        <path d="M8 8h11v11H8zM5 16V5h11" />
                      </svg>
                    </button>
                  )}
                  {estAdmin && (<>
                  <button
                    onClick={() => setAEditer({
                      cle: d.cle.startsWith('importe:') ? undefined : d.cle,
                      id: (d as { remplaceId?: string }).remplaceId,
                      libelle: d.libelleAffiche,
                      aQuoi: d.aQuoi,
                      dossier: d.dossierAffiche,
                      modele: d.modele(company?.name ?? ''),
                    })}
                    title="Modifier ce document et ses zones à remplir"
                    aria-label={`Modifier ${d.libelleAffiche}`}
                    className="grid h-8 w-8 place-items-center rounded-full border border-emerald-400 bg-emerald-50 text-emerald-700 shadow-sm hover:bg-emerald-100"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
                         className="h-4 w-4" aria-hidden="true">
                      <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                    </svg>
                  </button>
                  <button
                    onClick={() => void retirer(d)}
                    title="Retirer ce document de la liste"
                    aria-label={`Supprimer ${d.libelleAffiche}`}
                    className="grid h-8 w-8 place-items-center rounded-full border border-slate-200 bg-white text-slate-400 shadow-sm hover:border-red-300 hover:text-red-700"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
                         className="h-4 w-4" aria-hidden="true">
                      <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" />
                    </svg>
                  </button>
                  </>)}
                </span>
            </li>
          )
        })}
      </ul>

      {aEtablir && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4"
          onClick={() => setAEtablir(null)}
        >
          <div
            className="my-10 w-full max-w-lg rounded-2xl bg-white p-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => { if (e.key === 'Escape') setAEtablir(null) }}
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Établir</p>
                <h2 className="truncate text-base font-semibold text-slate-900">
                  {(aEtablir as { libelleAffiche?: string }).libelleAffiche ?? aEtablir.libelle}
                </h2>
              </div>
              <button onClick={() => setAEtablir(null)} className="shrink-0 text-sm text-slate-500">
                Fermer
              </button>
            </div>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <input
                type="search"
                autoFocus
                value={recherche}
                onChange={(e) => setRecherche(e.target.value)}
                onKeyDown={(e) => {
                  // Entrée prend le premier de la liste : on tape trois
                  // lettres du nom, Entrée, et le document s'ouvre.
                  if (e.key === 'Enter' && liste[0]) {
                    setDoc(aEtablir); setChoisi(liste[0]); setAEtablir(null)
                  }
                }}
                placeholder="Nom, matricule ou C.I.N.…"
                className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                onClick={() => setAvecSortis(!avecSortis)}
                className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                  avecSortis ? 'border-slate-300 bg-white text-slate-600'
                    : 'border-amber-300 bg-amber-50 text-amber-900'}`}
              >
                {avecSortis ? `Avec les sortis (${sortis})` : 'Sans les sortis'}
              </button>
            </div>
            {employes.isLoading && <Spinner label="Chargement du personnel…" />}
            {!employes.isLoading && liste.length === 0 && (
              <p className="py-6 text-center text-sm text-slate-500">
                {q ? 'Personne de ce nom.' : 'Aucune fiche dans cette société.'}
              </p>
            )}
            <ul className="max-h-[60vh] divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
              {liste.map((e) => (
                <li key={e.id}>
                  <button
                    onClick={() => { setDoc(aEtablir); setChoisi(e); setAEtablir(null) }}
                    className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-emerald-50"
                  >
                    <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-slate-600">
                      {e.matricule ?? '—'}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-slate-900">
                        {e.nom_prenom}
                        {e.date_sortie && (
                          <span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 text-xs font-medium text-red-700">
                            sorti
                          </span>
                        )}
                      </span>
                      <span className="block truncate text-xs text-slate-500">
                        {[e.cin ? `C.I.N. ${e.cin}` : 'C.I.N. manquant',
                          e.qualification, e.ville].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {liste.length === 80 && (
              <p className="mt-2 text-xs text-slate-400">
                Les 80 premiers. Tapez quelques lettres du nom pour trouver les autres.
              </p>
            )}
          </div>
        </div>
      )}

      {dupliquer.error && (
        <div className="mb-3"><ErrorNote>{messageErreur(dupliquer.error as Error)}</ErrorNote></div>
      )}

      {aEditer && (
        <EditeurDocument
          doc={aEditer}
          companyId={companyId}
          onClose={() => setAEditer(null)}
        />
      )}

      {!doc && (
        <EmptyState>Choisissez d’abord le document à établir.</EmptyState>
      )}

      {/* ── La personne ── */}
      {doc && (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={recherche}
              onChange={(e) => setRecherche(e.target.value)}
              placeholder="Chercher un nom, un matricule, un C.I.N.…"
              className="w-full max-w-sm rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              onClick={() => setAvecSortis(!avecSortis)}
              title="Une démission ou un solde de tout compte concerne quelqu’un qui part"
              className={`rounded-lg border px-3 py-2 text-sm font-medium ${
                avecSortis
                  ? 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                  : 'border-amber-300 bg-amber-50 text-amber-900'
              }`}
            >
              {avecSortis
                ? `Avec les sortis (${sortis})`
                : 'Sans les sortis'}
            </button>
          </div>

          {employes.isLoading && <Spinner label="Chargement du personnel…" />}
          {employes.error && (
            <ErrorNote>{(employes.error as Error).message}</ErrorNote>
          )}
          {!employes.isLoading && liste.length === 0 && (
            <EmptyState>
              {q ? 'Personne de ce nom.' : 'Aucune fiche dans cette société.'}
            </EmptyState>
          )}

          {liste.length > 0 && (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
              {liste.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-slate-600">
                    {e.matricule ?? '—'}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-slate-900">
                      {e.nom_prenom}
                      {e.date_sortie && (
                        <span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 text-xs font-medium text-red-700">
                          sorti le {formatDateFr(e.date_sortie)}
                        </span>
                      )}
                    </span>
                    <span className="block truncate text-xs text-slate-500">
                      {[e.cin ? `C.I.N. ${e.cin}` : 'C.I.N. manquant',
                        e.qualification, e.ville].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <button
                    onClick={() => setChoisi(e)}
                    className="shrink-0 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    Établir le document
                  </button>
                </li>
              ))}
            </ul>
          )}
          {liste.length === 80 && (
            <p className="mt-2 text-xs text-slate-400">
              Les 80 premiers. Affinez la recherche pour voir les suivants.
            </p>
          )}
        </>
      )}

      {docCourant && choisi && !aEditer && (
        <RedactionDocument
          modele={modeleCourant}
          employee={choisi}
          entreprise={company?.name ?? ''}
          intitule={docCourant.libelle}
          prefixeFichier={docCourant.cle}
          /* Les documents RH sont demandés préremplis, l'arabe compris :
             le nom, le C.I.N. et le domicile viennent du dossier. */
          preremplirEnArabe
          pdfDirect={optPdf}
          valeursInitiales={DOCUMENTS_RH_OPTIONNELS[docCourant.cle] ? valeursListe8 : undefined}
          duplicata={duplicata.actif ? { cle: `${docCourant.cle}:${choisi.id}`, ...duplicata } : undefined}
          onImprime={noterImpressions && companyId ? () => {
            void supabase.from('assistant_partage').insert({ company_id: companyId, genre: 'impression',
              contenu: { quoi: 'document_rh', employee_id: choisi.id, nom: choisi.nom_prenom, modele: docCourant.libelle } })
          } : undefined}
          onDesigner={estAdmin ? () => {
            const d = tousRanges.find((x) => x.cle === docCourant.cle) ?? docCourant
            setAEditer({
              cle: d.cle.startsWith('importe:') ? undefined : d.cle,
              id: (d as { remplaceId?: string }).remplaceId,
              libelle: (d as { libelleAffiche?: string }).libelleAffiche ?? d.libelle,
              aQuoi: d.aQuoi,
              dossier: (d as { dossierAffiche?: string }).dossierAffiche ?? d.dossier,
              modele: d.modele(company?.name ?? ''),
            })
          } : undefined}
          onEnregistrerModele={estAdmin ? async (m) => {
            /* LA ZONE EST GARDÉE DANS LE MODÈLE, pour toutes les
               impressions suivantes. Un document importé (ou déjà
               corrigé) reçoit une version de plus ; un document du
               logiciel, une correction qui le recouvre — l'original
               reste, et « Supprimer » le rétablit. */
            const d = (tousRanges.find((x) => x.cle === docCourant.cle) ?? docCourant) as
              typeof docCourant & { remplaceId?: string; libelleAffiche?: string; dossierAffiche?: string }
            const libelle = d.libelleAffiche ?? d.libelle
            const { error } = d.remplaceId
              ? await supabase.rpc('modifier_document_importe', {
                  p_id: d.remplaceId, p_modele: m, p_libelle: libelle })
              : await supabase.rpc('modifier_document_origine', {
                  p_cle: d.cle, p_modele: m, p_libelle: libelle,
                  p_a_quoi: d.aQuoi ?? '', p_dossier: d.dossierAffiche ?? d.dossier ?? null,
                  p_langue: m.langue, p_societe: companyId ?? null })
            if (error) throw new Error(messageErreur(error as Error))
            await qc.invalidateQueries({ queryKey: ['documents-importes'] })
          } : undefined}
          onClose={() => setChoisi(null)}
        />
      )}
    </div>
  )
}

/** LISTE 8 — la fonction écrite en arabe, pour l'attestation de travail en arabe. */
const FONCTIONS_AR: Record<string, string> = {
  'AGENT DE SECURITE': 'حارس أمن خاص',
  'AGENT DE NETTOYAGE': 'عون نظافة',
  'AGENT DE JARDINAGE': 'عون بستنة',
  "AGENT D'ACCUEIL": 'عون استقبال',
  "AGENT D'ORIENTATION": 'عون توجيه',
  'AGENT ADMINISTRATIF': 'عون إداري',
  SUPERVISEUR: 'مشرف',
}

/** LISTE 8 — ce que la fiche n'a pas encore, dit comme on le demande à l'agent. */
function piecesManquantes(e: Employee): string {
  const l: string[] = []
  if (!e.photo_path) l.push('deux photos d’identité')
  if (!e.cin) l.push('une copie de la C.I.N.')
  else if (e.cin_valide_jusqu_au && e.cin_valide_jusqu_au < new Date().toISOString().slice(0, 10)) {
    l.push('une copie de la C.I.N. renouvelée')
  }
  if (!e.cnss) l.push('la carte d’immatriculation C.N.S.S.')
  if (!e.rib && (e.mode_reglement ?? 'Virement') === 'Virement') l.push('une attestation de R.I.B.')
  if (!e.date_naissance) l.push('un extrait d’acte de naissance')
  if (!e.adresse) l.push('un certificat de résidence')
  if (l.length === 0) return ''
  return l.length === 1 ? l[0] : `${l.slice(0, -1).join(', ')} et ${l[l.length - 1]}`
}
