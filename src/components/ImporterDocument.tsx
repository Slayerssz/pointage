import { useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { messageErreur } from '../lib/erreurBase'
import { lireDocx, type DocxLu } from '../lib/lireDocx'
import { detecterChamps, type Detection } from '../lib/champsDetectes'
import type { ChampContrat } from '../lib/contratsModeles'

/**
 * IMPORTER UN DOCUMENT WORD.
 *
 * Jusqu'ici, ajouter un modèle demandait de le programmer : on
 * recevait un .docx, on le recopiait dans le code, on déployait. Le
 * bureau attendait. Ici il dépose son fichier et c'est fait.
 *
 * TROIS ÉCRANS, ET ON NE PASSE PAS LE DEUXIÈME SANS AVOIR REGARDÉ.
 * Un import qui enregistre en silence est un piège : personne ne
 * vérifie, et l'on découvre l'erreur devant l'agent, le stylo à la
 * main. On montre donc ce qu'on a compris — les champs trouvés, les
 * trous qu'on n'a pas su nommer, ce que le format a perdu — avant
 * d'écrire quoi que ce soit.
 */
export default function ImporterDocument({ companyId, onClose }: {
  companyId?: string
  onClose: () => void
}) {
  const qc = useQueryClient()
  const fichierRef = useRef<HTMLInputElement>(null)
  const [nomFichier, setNomFichier] = useState('')
  const [lu, setLu] = useState<DocxLu | null>(null)
  const [det, setDet] = useState<Detection | null>(null)
  const [libelle, setLibelle] = useState('')
  const [aQuoi, setAQuoi] = useState('')
  const [dossier, setDossier] = useState('Importés')
  const [champs, setChamps] = useState<ChampContrat[]>([])
  const [lecture, setLecture] = useState<string | null>(null)
  const [occupe, setOccupe] = useState(false)

  const choisir = async (f: File | undefined) => {
    if (!f) return
    setOccupe(true)
    setLecture(null)
    try {
      /* LE PDF N'EST LU QU'À LA DEMANDE. Sa bibliothèque pèse plus
         d'un mégaoctet : la faire descendre à chaque ouverture, pour
         une fonction dont on se sert trois fois l'an, punirait le
         superviseur qui n'importe jamais rien. */
      const estPdf = /\.pdf$/i.test(f.name) || f.type === 'application/pdf'
      const resultat = estPdf
        ? await (await import('../lib/lirePdf')).lirePdf(f)
        : await lireDocx(f)
      setNomFichier(f.name)
      setLu(resultat)
      if (resultat.paragraphes.length === 0) {
        setDet(null)
        setLecture(resultat.perdu.join(' '))
        return
      }
      const d = detecterChamps(resultat, f.name.replace(/\.docx$/i, ''))
      setDet(d)
      setChamps(d.modele.champs)
      setLibelle(d.modele.titre || f.name.replace(/\.docx$/i, ''))
    } catch (e) {
      setLecture(messageErreur(e as Error))
    } finally {
      setOccupe(false)
    }
  }

  const enregistrer = useMutation({
    mutationFn: async () => {
      if (!det) return
      const { error } = await supabase.rpc('importer_document', {
        p_libelle: libelle.trim(),
        p_modele: { ...det.modele, champs },
        p_a_quoi: aQuoi.trim(),
        p_dossier: dossier.trim() || 'Importés',
        p_langue: det.modele.langue,
        p_societe: companyId ?? null,
        p_fichier: nomFichier,
      })
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['documents-importes'] })
      onClose()
    },
  })

  const aNommer = champs.filter((c) => /^champ\d+$/.test(c.id))

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4">
      <div className="my-8 w-full max-w-2xl rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Importer un document</h2>
            <p className="mt-1 text-sm text-slate-500">
              Un fichier Word (.docx) ou un PDF. Son texte est repris mot pour
              mot ; les endroits à remplir deviennent des champs.
              {' '}<span className="text-slate-400">
                Quand les deux existent, le Word revient mieux rangé : un PDF
                ne garde pas ses paragraphes.
              </span>
            </p>
          </div>
          <button onClick={onClose} className="shrink-0 text-sm text-slate-500">Fermer</button>
        </div>

        {/* 1 — LE FICHIER */}
        <input
          ref={fichierRef}
          type="file"
          accept=".docx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          className="hidden"
          onChange={(e) => void choisir(e.target.files?.[0])}
        />
        <button
          type="button"
          disabled={occupe}
          onClick={() => fichierRef.current?.click()}
          className="w-full rounded-xl border-2 border-dashed border-slate-300 px-4 py-6 text-sm font-medium text-slate-600 hover:border-emerald-400 hover:text-emerald-700 disabled:opacity-50"
        >
          {occupe ? 'Lecture…' : nomFichier || 'Parcourir les fichiers'}
        </button>

        {/* CE QU'ON N'A PAS SU LIRE SE DIT EN FACE. Une page blanche
            laisse croire à une panne du logiciel ; c'est presque
            toujours un vieux .doc simplement renommé. */}
        {lecture && (
          <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{lecture}</p>
        )}

        {det && (
          <>
            {/* 2 — CE QU'ON A COMPRIS */}
            <div className="mt-5 rounded-xl border border-slate-200 p-4">
              <p className="text-sm font-semibold text-slate-900">
                {lu?.paragraphes.length} paragraphes lus · {champs.length} champ(s)
              </p>

              {det.trouves.length > 0 && (
                <ul className="mt-2 space-y-1 text-sm text-slate-600">
                  {det.trouves.map((t) => (
                    <li key={t.id}>
                      <span className="font-medium text-emerald-700">{t.label}</span>
                      {' '}— reconnu d’après « {t.vu} »
                    </li>
                  ))}
                </ul>
              )}

              {/* CE QU'ON N'A PAS SU NOMMER, ON LE DIT. Deviner serait
                  pire : on imprimerait un document amputé d'une ligne
                  sans que personne ne l'ait voulu. */}
              {aNommer.length > 0 && (
                <div className="mt-3 rounded-lg bg-amber-50 px-3 py-2">
                  <p className="text-sm font-medium text-amber-900">
                    {aNommer.length} endroit(s) à remplir n’ont pas pu être nommés.
                    Donnez-leur un nom — ils seront demandés à l’impression.
                  </p>
                  <div className="mt-2 space-y-2">
                    {aNommer.map((c) => (
                      <input
                        key={c.id}
                        defaultValue={c.label}
                        onChange={(e) => setChamps((v) => v.map((x) =>
                          x.id === c.id ? { ...x, label: e.target.value } : x))}
                        className="w-full rounded-lg border border-amber-300 px-3 py-1.5 text-sm"
                        placeholder="Ex. Numéro de dossier"
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* CE QUE LE FORMAT A PERDU. Un document qui revient
                  amputé sans prévenir est pire qu'un refus. */}
              {lu && lu.perdu.length > 0 && (
                <p className="mt-3 text-xs text-slate-500">
                  Non repris : {lu.perdu.join(', ')}. À ajouter à la main si besoin.
                </p>
              )}
            </div>

            {/* 3 — LE RANGEMENT */}
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-slate-700">Nom du document</span>
                <input
                  value={libelle}
                  onChange={(e) => setLibelle(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-slate-700">Dossier</span>
                <input
                  value={dossier}
                  onChange={(e) => setDossier(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-sm font-medium text-slate-700">À quoi il sert</span>
                <input
                  value={aQuoi}
                  onChange={(e) => setAQuoi(e.target.value)}
                  placeholder="Une ligne : c’est ce qu’on lit dans la liste."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
            </div>

            {/* L'APERÇU. On ne demande pas d'enregistrer les yeux fermés. */}
            <details className="mt-4">
              <summary className="cursor-pointer text-sm font-medium text-slate-700">
                Voir le texte repris
              </summary>
              <div
                dir={det.modele.langue === 'ar' ? 'rtl' : 'ltr'}
                className="mt-2 max-h-60 space-y-1 overflow-auto rounded-lg bg-slate-50 p-3 text-sm text-slate-800"
              >
                <p className="font-semibold">{det.modele.titre}</p>
                {det.modele.blocs.map((b, i) => (
                  <p key={i} className={b.type === 'section' ? 'font-semibold' : ''}>
                    {b.type === 'puces' ? b.items.join(' · ')
                      : b.type === 'espace' ? '\u00a0' : b.texte}
                  </p>
                ))}
              </div>
            </details>

            {enregistrer.error && (
              <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
                {messageErreur(enregistrer.error as Error)}
              </p>
            )}

            <div className="mt-5 flex flex-wrap gap-2">
              <button
                onClick={() => enregistrer.mutate()}
                disabled={!libelle.trim() || enregistrer.isPending}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:bg-slate-300"
              >
                {enregistrer.isPending ? 'Enregistrement…' : 'Enregistrer le document'}
              </button>
              <button onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">
                Annuler
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
