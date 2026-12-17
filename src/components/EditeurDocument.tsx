import { useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { messageErreur } from '../lib/erreurBase'
import { htmlSur, sansBalises } from '../lib/htmlSur'
import ClavierArabe from './ClavierArabe'
import type { Bloc, ModeleContrat } from '../lib/contratsModeles'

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

function echapper(t: string): string {
  return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** Le corps du document, en HTML, à partir de ses blocs. */
function enHtml(m: ModeleContrat): string {
  const garde = (m as { html?: string }).html
  if (typeof garde === 'string' && garde.trim()) return htmlSur(garde)

  const lignes: string[] = []
  for (const b of m.blocs as Bloc[]) {
    if (b.type === 'espace') { lignes.push('<p><br></p>'); continue }
    if (b.type === 'puces') {
      lignes.push('<ul>' + b.items.map((i) => `<li>${echapper(i)}</li>`).join('') + '</ul>')
      continue
    }
    if (b.type === 'section' || b.type === 'titre') {
      lignes.push(`<p><b>${echapper(b.texte)}</b></p>`)
      continue
    }
    lignes.push(`<p>${echapper(b.texte)}</p>`)
  }
  return lignes.join('')
}

/**
 * Le HTML redevient des blocs — pour l'impression et le PDF, qui ne
 * savent lire que cela. Le HTML est gardé À CÔTÉ : sans lui, le gras
 * et le souligné seraient perdus à la première sauvegarde.
 */
function enBlocs(html: string): Bloc[] {
  const blocs: Bloc[] = []
  for (const ligne of sansBalises(html).split('\n')) {
    const t = ligne.trim()
    blocs.push(t ? { type: 'para', texte: t } : { type: 'espace' })
  }
  return blocs.length ? blocs : [{ type: 'para', texte: '' }]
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
      const html = htmlSur(zone.current?.innerHTML ?? '')
      if (!sansBalises(html).trim()) {
        throw new Error('Le document est vide : il n’y a rien à enregistrer.')
      }
      if (!titre.trim()) throw new Error('Donnez un titre au document.')

      /* LE HTML EST GARDÉ À CÔTÉ DES BLOCS. Les blocs servent au PDF
         et à l'impression, qui ne savent lire qu'eux ; le HTML garde
         le gras et le souligné, que les blocs perdraient. */
      const modele = {
        ...doc.modele,
        titre: titre.trim(),
        blocs: enBlocs(html),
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
            dangerouslySetInnerHTML={{ __html: enHtml(doc.modele) }}
            className="min-h-[24rem] rounded-xl border border-slate-300 bg-white p-6 text-[15px] leading-relaxed text-slate-900 outline-none focus:border-emerald-500"
          />

          <p className="text-xs text-slate-500">
            Les repères entre accolades — <code>{'{{nom}}'}</code> — restent des
            champs : ils seront remplacés par la fiche de l’agent à l’impression.
            Ne les retouchez que si vous savez ce qu’ils désignent.
          </p>
        </div>
      </div>
    </div>
  )
}
