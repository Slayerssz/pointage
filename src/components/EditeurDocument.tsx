import { useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { messageErreur } from '../lib/erreurBase'
import { htmlSur, sansBalises } from '../lib/htmlSur'
import { PUCE, enBlocs, enHtml, poserPuce, sansPuces } from '../lib/pucesChamps'
import ClavierArabe from './ClavierArabe'
import type { ChampContrat, ModeleContrat } from '../lib/contratsModeles'
import { CHAMPS_COURANTS, idsCites } from '../lib/relierChamps'

/**
 * MODIFIER UN DOCUMENT, SANS QUITTER LE LOGICIEL.
 *
 * Il fallait télécharger le Word, l'ouvrir, corriger, enregistrer,
 * puis le réimporter — cinq gestes et deux applications pour changer
 * une formule. Et sur un poste sans Word, c'était impossible.
 *
 * LE TEXTE D'ORIGINE NE BOUGE PAS D'UN CARACTÈRE. Les trente-sept
 * documents du logiciel ont été relus avant d'être déployés ; la
 * version corrigée s'écrit À CÔTÉ, en base, et vient les recouvrir.
 * On peut donc toujours revenir au texte relu — sans quoi une
 * mauvaise retouche serait définitive, et personne n'oserait plus
 * toucher à rien.
 *
 * CE QUI SORT D'ICI EST NETTOYÉ. Le HTML part en base et revient à
 * l'écran puis sur le papier : c'est le chemin par lequel on fait
 * exécuter n'importe quoi à un navigateur. Voir « htmlSur ».
 */

/** Le document, tel qu'on le donne à l'éditeur. */
export interface ADEditer {
  /** La clé d'origine, si c'est un document du logiciel. */
  cle?: string
  /** L'identifiant en base, si c'est un document déjà importé. */
  id?: string
  libelle: string
  aQuoi?: string
  dossier?: string
  modele: ModeleContrat
}

export default function EditeurDocument({ doc, companyId, onClose }: {
  doc: ADEditer
  companyId?: string
  onClose: () => void
}) {
  const qc = useQueryClient()
  const zone = useRef<HTMLDivElement>(null)
  const [titre, setTitre] = useState(doc.modele.titre)
  const [libelle, setLibelle] = useState(doc.libelle)
  const [clavier, setClavier] = useState(doc.modele.langue === 'ar')
  const [enregistre, setEnregistre] = useState(false)
  const rtl = doc.modele.langue === 'ar'

  /* LES CHAMPS CONNUS : ceux du document, puis les courants. Un champ
     créé ici s'y ajoute. */
  const [champs, setChamps] = useState<ChampContrat[]>(() => {
    const l = [...doc.modele.champs]
    for (const c of CHAMPS_COURANTS) if (!l.some((x) => x.id === c.id)) l.push(c)
    return l
  })
  const [html0] = useState(() => enHtml(doc.modele,
    Object.fromEntries([...doc.modele.champs, ...CHAMPS_COURANTS].map((c) => [c.id, c.label]))))
  const [nouveau, setNouveau] = useState('')
  const [nouveauDate, setNouveauDate] = useState(false)
  const [aide, setAide] = useState<string | null>(null)

  /* LA SÉLECTION EST GARDÉE. Choisir un champ dans la liste fait perdre
     au texte sa sélection : on se souvient donc de la dernière, prise
     DANS le document, pour savoir où poser le champ. */
  const derniere = useRef<Range | null>(null)
  const retenir = () => {
    const z = zone.current
    const sel = window.getSelection()
    if (!z || !sel || sel.rangeCount === 0) return
    const r = sel.getRangeAt(0)
    if (z.contains(r.commonAncestorContainer)) derniere.current = r.cloneRange()
  }

  /** Pose le champ à la place de ce qui est sélectionné (ou au curseur). */
  const poser = (c: ChampContrat) => {
    const z = zone.current
    const r = derniere.current
    if (!z || !r || !z.contains(r.commonAncestorContainer)) {
      setAide('Cliquez d’abord dans le texte, ou sélectionnez les pointillés à remplacer.')
      return
    }
    const apres = poserPuce(r, c.id, c.label)
    const sel = window.getSelection()
    sel?.removeAllRanges()
    sel?.addRange(apres)
    derniere.current = apres.cloneRange()
    setAide(`« ${c.label} » est posé. Il se remplira à l’impression.`)
  }

  const creer = () => {
    const label = nouveau.trim()
    if (!label) return
    let n = 1
    while (champs.some((c) => c.id === `champ_${n}`)) n++
    const c: ChampContrat = { id: `champ_${n}`, label, type: nouveauDate ? 'date' : 'texte' }
    setChamps((l) => [...l, c])
    setNouveau('')
    setNouveauDate(false)
    poser(c)
  }

  /** Les commandes de mise en forme, par le navigateur lui-même. */
  const commande = (nom: string) => {
    zone.current?.focus()
    document.execCommand(nom, false)
  }

  /** Écrire au curseur, là où il est — et non à la fin du document. */
  const taper = (lettre: string) => {
    const z = zone.current
    if (!z) return
    z.focus()
    const sel = window.getSelection()
    if (!sel || sel.rangeCount === 0 || !z.contains(sel.anchorNode)) {
      // Pas de curseur dans le texte : on écrit à la fin.
      z.appendChild(document.createTextNode(lettre))
      return
    }
    const r = sel.getRangeAt(0)
    r.deleteContents()
    const n = document.createTextNode(lettre)
    r.insertNode(n)
    r.setStartAfter(n)
    r.setEndAfter(n)
    sel.removeAllRanges()
    sel.addRange(r)
  }

  const effacer = () => {
    zone.current?.focus()
    document.execCommand('delete', false)
  }

  const garder = useMutation({
    mutationFn: async () => {
      const html = htmlSur(zone.current ? sansPuces(zone.current) : '')
      if (!sansBalises(html).trim()) {
        throw new Error('Le document est vide : il n’y a rien à enregistrer.')
      }
      if (!titre.trim()) throw new Error('Donnez un titre au document.')

      /* LE HTML EST GARDÉ À CÔTÉ DES BLOCS. Les blocs servent au PDF
         et à l'impression, qui ne savent lire qu'eux ; le HTML garde
         le gras et le souligné, que les blocs perdraient. */
      const blocs = enBlocs(html)
      /* LES CHAMPS SONT CEUX QUE LE TEXTE CITE, ni plus ni moins. Un
         champ ôté du texte sort du panneau ; un champ posé y entre. Sans
         cela, le panneau proposait des cases qui ne remplissaient rien. */
      const cites = idsCites([titre, ...blocs.flatMap((b) =>
        b.type === 'puces' ? b.items : b.type === 'espace' ? [] : [b.texte])])
      const modele = {
        ...doc.modele,
        titre: titre.trim(),
        champs: cites.map((id) => champs.find((c) => c.id === id)
          ?? { id, label: id, type: 'texte' as const }),
        blocs,
        html,
      }

      if (doc.id) {
        const { error } = await supabase.rpc('modifier_document_importe', {
          p_id: doc.id, p_modele: modele, p_libelle: libelle.trim(),
        })
        if (error) throw error
      } else if (doc.cle) {
        const { error } = await supabase.rpc('modifier_document_origine', {
          p_cle: doc.cle, p_modele: modele, p_libelle: libelle.trim(),
          p_a_quoi: doc.aQuoi ?? '', p_dossier: doc.dossier ?? null,
          p_langue: doc.modele.langue, p_societe: companyId ?? null,
        })
        if (error) throw error
      } else {
        throw new Error('Ce document n’a ni clé ni identifiant.')
      }
    },
    onSuccess: () => {
      setEnregistre(true)
      qc.invalidateQueries({ queryKey: ['documents-importes'] })
      setTimeout(onClose, 700)
    },
  })

  const bouton = (nom: string, infobulle: string, contenu: React.ReactNode) => (
    <button
      type="button"
      /* « onMouseDown » et non « onClick » : le clic ferait perdre au
         texte sa sélection avant que la commande ne s'applique. */
      onMouseDown={(e) => { e.preventDefault(); commande(nom) }}
      title={infobulle}
      className="h-8 min-w-8 rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-700 hover:bg-slate-50"
    >
      {contenu}
    </button>
  )

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-300 bg-white px-4 py-3">
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold text-slate-900">
            Modifier — {doc.libelle}
          </h2>
          <p className="text-xs text-slate-500">
            {doc.cle
              ? 'Le texte d’origine ne bouge pas : cette version viendra le recouvrir.'
              : 'Chaque enregistrement crée une version de plus ; rien n’est écrasé.'}
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={onClose}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700">
            Fermer
          </button>
          <button
            onClick={() => garder.mutate()}
            disabled={garder.isPending}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:bg-slate-300"
          >
            {garder.isPending ? 'Enregistrement…' : enregistre ? 'Enregistré' : 'Enregistrer'}
          </button>
        </div>
      </div>

      {garder.error && (
        <p className="border-b border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">
          {messageErreur(garder.error as Error)}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-4 py-2">
        {bouton('bold', 'Gras', <b>G</b>)}
        {bouton('italic', 'Italique', <i>I</i>)}
        {bouton('underline', 'Souligné', <u>S</u>)}
        {bouton('insertUnorderedList', 'Liste à puces', '•')}
        {bouton('justifyRight', 'Aligner à droite', '→')}
        {bouton('justifyCenter', 'Centrer', '≡')}
        {bouton('justifyLeft', 'Aligner à gauche', '←')}
        {bouton('removeFormat', 'Enlever la mise en forme', '✕')}
        {bouton('undo', 'Annuler', '↶')}
        {bouton('redo', 'Refaire', '↷')}
        <span className="mx-1 h-6 w-px bg-slate-200" />
        <button
          type="button"
          onClick={() => setClavier((v) => !v)}
          className={`h-8 rounded-lg border px-3 text-sm font-medium ${
            clavier ? 'border-emerald-500 bg-emerald-50 text-emerald-800'
                    : 'border-slate-300 bg-white text-slate-700'}`}
        >
          ⌨ العربية
        </button>
      </div>

      {/* DÉSIGNER UNE ZONE À REMPLIR. On sélectionne dans le texte ce
          qui doit être remplacé — des pointillés, un nom tapé une fois
          pour toutes — puis on dit de quel champ il s'agit. */}
      <div className="flex flex-wrap items-center gap-2 border-b border-emerald-200 bg-emerald-50 px-4 py-2 text-sm">
        <span className="font-medium text-emerald-900">Zone à remplir :</span>
        <span className="text-xs text-emerald-800">
          sélectionnez-la dans le texte (ou cliquez où l’ajouter), puis choisissez
        </span>
        <select
          value=""
          onMouseDown={retenir}
          onChange={(e) => {
            const c = champs.find((x) => x.id === e.target.value)
            if (c) poser(c)
          }}
          aria-label="Champ à poser"
          className="h-8 rounded-lg border border-emerald-300 bg-white px-2 text-sm text-slate-800"
        >
          <option value="">Choisir le champ…</option>
          {champs.map((c) => (
            <option key={c.id} value={c.id}>{c.label}</option>
          ))}
        </select>
        <span className="text-xs text-emerald-800">ou un nouveau :</span>
        <input
          value={nouveau}
          onMouseDown={retenir}
          onChange={(e) => setNouveau(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); creer() } }}
          placeholder="Ex. Date de l’absence"
          className="h-8 w-48 rounded-lg border border-emerald-300 bg-white px-2 text-sm"
        />
        <label className="flex items-center gap-1 text-xs text-emerald-900">
          <input type="checkbox" checked={nouveauDate}
                 onChange={(e) => setNouveauDate(e.target.checked)} />
          c’est une date
        </label>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={creer}
          disabled={!nouveau.trim()}
          className="h-8 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white disabled:bg-slate-300"
        >
          Créer et poser
        </button>
        {aide && <span className="w-full text-xs text-emerald-900">{aide}</span>}
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        <div className="mx-auto max-w-3xl space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600">
                Nom dans la liste
              </span>
              <input value={libelle} onChange={(e) => setLibelle(e.target.value)}
                     className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600">
                Titre imprimé sur le document
              </span>
              <input value={titre} onChange={(e) => setTitre(e.target.value)}
                     dir={rtl ? 'rtl' : 'ltr'}
                     className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
          </div>

          {clavier && <ClavierArabe onTaper={taper} onEffacer={effacer} />}

          {/* LE DOCUMENT LUI-MÊME. React ne maîtrise pas ce contenu, et
              c'est voulu : on le relit et on le nettoie au moment
              d'enregistrer, pas à chaque frappe. */}
          <div
            ref={zone}
            contentEditable
            suppressContentEditableWarning
            dir={rtl ? 'rtl' : 'ltr'}
            onKeyUp={retenir}
            onMouseUp={retenir}
            onBlur={retenir}
            dangerouslySetInnerHTML={{ __html: html0 }}
            className="min-h-[24rem] rounded-xl border border-slate-300 bg-white p-6 text-[15px] leading-relaxed text-slate-900 outline-none focus:border-emerald-500"
          />

          <p className="text-xs text-slate-500">
            Les pastilles vertes sont les zones à remplir : elles prennent la
            valeur tapée à gauche de l’écran d’impression, ou celle de la fiche
            de l’agent. Pour en retirer une, placez le curseur juste après et
            effacez-la.
          </p>
          <style>{`.${PUCE}{display:inline-block;unicode-bidi:isolate;direction:ltr;`
            + `margin:0 2px;padding:0 6px;border-radius:6px;background:#d1fae5;`
            + `color:#065f46;font-size:0.85em;font-weight:600;border:1px solid #6ee7b7;`
            + `user-select:all;cursor:default}`}</style>
        </div>
      </div>
    </div>
  )
}
