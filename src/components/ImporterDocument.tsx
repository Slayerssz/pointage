import { useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { messageErreur } from '../lib/erreurBase'
import { lireDocx, type DocxLu } from '../lib/lireDocx'
import { detecterChamps, type Detection } from '../lib/champsDetectes'
import type { ChampContrat, ModeleContrat } from '../lib/contratsModeles'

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
export default function ImporterDocument({ companyId, onClose, onVerifier }: {
  companyId?: string
  onClose: () => void
  /**
   * APRÈS L'ENREGISTREMENT, LE DOCUMENT S'OUVRE DANS L'ÉDITEUR. La
   * détection ne trouve pas tout : on montre donc tout de suite le
   * texte, les zones reconnues en pastilles, et l'on désigne celles
   * qui manquent — au lieu de les découvrir le jour de l'impression.
   */
  onVerifier?: (d: { id: string; libelle: string; aQuoi: string; dossier: string;
                     modele: ModeleContrat }) => void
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
  /* L'O.C.R. NE PART PAS TOUT SEUL. Il prend dix à trente secondes
     par page et rend un texte parfois fautif : le lancer sans rien
     demander, c'est immobiliser quelqu'un devant un écran qui tourne
     pour un résultat qu'il n'a pas voulu. On le propose, il décide. */
  const [scan, setScan] = useState<File | null>(null)
  const [avancee, setAvancee] = useState<string | null>(null)
  const [confiance, setConfiance] = useState<number | null>(null)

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
      const estImage = /^image\//.test(f.type) || /\.(jpe?g|png|webp|tiff?)$/i.test(f.name)
      setNomFichier(f.name)
      setScan(null)
      setConfiance(null)

      /* UNE PHOTO DE DOCUMENT : il n'y a rien à extraire, il faut
         RECONNAÎTRE. On le propose sans le lancer. */
      if (estImage) {
        setLu(null)
        setDet(null)
        setScan(f)
        setLecture(null)
        return
      }

      const resultat = estPdf
        ? await (await import('../lib/lirePdf')).lirePdf(f)
        : await lireDocx(f)
      setLu(resultat)
      if (resultat.paragraphes.length === 0) {
        setDet(null)
        // Un PDF qui n'est qu'une image : on sait quoi faire de plus.
        if (estPdf && resultat.perdu.some((m) => /image|scann/i.test(m))) {
          setScan(f)
        }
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

  const reconnaitre = async () => {
    if (!scan) return
    setOccupe(true)
    setLecture(null)
    setAvancee('Préparation…')
    try {
      const { lireParOcr } = await import('../lib/ocr')
      const r = await lireParOcr(scan, (a) => {
        setAvancee(a.pages > 1
          ? `${a.quoi} page ${a.page} sur ${a.pages} (${Math.round(a.part * 100)} %)`
          : `${a.quoi} ${Math.round(a.part * 100)} %`)
      })
      if (r.paragraphes.length === 0) {
        setLecture(r.perdu.join(' '))
        return
      }
      setLu(r)
      setConfiance(r.confiance)
      // « scanné » : ses trous ne sont plus des pointillés mais ce
      // que la reconnaissance en a fait.
      const d = detecterChamps(r, scan.name.replace(/\.[a-z]+$/i, ''), true)
      setDet(d)
      setChamps(d.modele.champs)
      setLibelle(d.modele.titre || scan.name.replace(/\.[a-z]+$/i, ''))
      setScan(null)
    } catch {
      setLecture('La reconnaissance a échoué.')
    } finally {
      setOccupe(false)
      setAvancee(null)
    }
  }

  const enregistrer = useMutation({
    mutationFn: async () => {
      if (!det) return null
      const { data, error } = await supabase.rpc('importer_document', {
        p_libelle: libelle.trim(),
        p_modele: { ...det.modele, champs },
        p_a_quoi: aQuoi.trim(),
        p_dossier: dossier.trim() || 'Importés',
        p_langue: det.modele.langue,
        p_societe: companyId ?? null,
        p_fichier: nomFichier,
      })
      if (error) throw error
      return typeof data === 'string' ? data : null
    },
    onSuccess: (id) => {
      qc.invalidateQueries({ queryKey: ['documents-importes'] })
      onClose()
      if (id && det && onVerifier) {
        onVerifier({
          id, libelle: libelle.trim(), aQuoi: aQuoi.trim(),
          dossier: dossier.trim() || 'Importés',
          modele: { ...det.modele, champs },
        })
      }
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
          accept=".docx,.pdf,.jpg,.jpeg,.png,.webp,.tif,.tiff,image/*,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          className="hidden"
          onChange={(e) => void choisir(e.target.files?.[0])}
        />
        <button
          type="button"
          disabled={occupe}
          onClick={() => fichierRef.current?.click()}
          className="w-full rounded-xl border-2 border-dashed border-slate-300 px-4 py-6 text-sm font-medium text-slate-600 hover:border-emerald-400 hover:text-emerald-700 disabled:opacity-50"
        >
          {occupe ? (avancee ?? 'Lecture…') : nomFichier || 'Parcourir les fichiers'}
        </button>

        {/* CE QU'ON N'A PAS SU LIRE SE DIT EN FACE. Une page blanche
            laisse croire à une panne du logiciel ; c'est presque
            toujours un vieux .doc simplement renommé. */}
        {lecture && (
          <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{lecture}</p>
        )}

        {/* UN SCAN : ON PROPOSE DE LE RECONNAÎTRE, ON NE LE FAIT PAS
            D'OFFICE. Dix à trente secondes par page, et un résultat
            parfois fautif : c'est à celui qui importe de décider s'il
            préfère attendre, ou retaper vingt lignes lui-même. */}
        {scan && !occupe && (
          <div className="mt-3 rounded-lg bg-sky-50 px-3 py-3">
            <p className="text-sm text-sky-900">
              Ce document est une <strong>image</strong> : il n’y a pas de texte à
              reprendre. On peut essayer de <strong>reconnaître les lettres</strong>,
              en français et en arabe.
            </p>
            <p className="mt-1 text-xs text-sky-800">
              Tout se passe sur cet ordinateur — le document ne sort pas du bureau.
              Comptez une demi-minute par page. Un scan net donne un texte propre ;
              une photocopie pâle ou une écriture à la main, beaucoup moins.
            </p>
            <button
              type="button"
              onClick={() => void reconnaitre()}
              className="mt-2 rounded-lg bg-sky-700 px-3 py-1.5 text-sm font-semibold text-white"
            >
              Reconnaître le texte
            </button>
          </div>
        )}

        {occupe && avancee && (
          <p className="mt-3 rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-700">
            {avancee}
            {' — '}
            <span className="text-slate-500">
              la première fois, les dictionnaires descendent (2,3 Mo).
            </span>
          </p>
        )}

        {det && (
          <>
            {/* 2 — CE QU'ON A COMPRIS */}
            <div className="mt-5 rounded-xl border border-slate-200 p-4">
              <p className="text-sm font-semibold text-slate-900">
                {lu?.paragraphes.length} paragraphes lus · {champs.length} champ(s)
              </p>

              {/* LA CONFIANCE, DITE EN FACE. Une reconnaissance tiède
                  rend un texte qui SEMBLE juste : les fautes sont dans
                  les chiffres et les noms propres, là où l'on regarde
                  le moins. Sans ce chiffre, on enregistre un modèle
                  farci d'erreurs en croyant la machine. */}
              {confiance !== null && (
                <p className={`mt-1 text-sm ${
                  confiance >= 85 ? 'text-emerald-700'
                    : confiance >= 70 ? 'text-amber-700' : 'text-red-700'}`}>
                  Reconnaissance : {confiance} % de confiance.{' '}
                  {confiance >= 85
                    ? 'Relisez tout de même les chiffres.'
                    : confiance >= 70
                      ? 'Relisez le texte mot à mot avant d’enregistrer : les '
                        + 'fautes se cachent dans les noms et les numéros.'
                      : 'C’est trop bas pour être repris tel quel. Mieux vaut '
                        + 'retaper, ou rescanner plus net.'}
                </p>
              )}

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

            {onVerifier && (
              <p className="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                Le document s’ouvrira ensuite dans l’éditeur : les zones reconnues y
                sont des <strong>pastilles vertes</strong>. S’il en manque une,
                sélectionnez-la dans le texte et choisissez le champ dans la barre
                verte. Elle se remplira alors à chaque impression.
              </p>
            )}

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
                {enregistrer.isPending ? 'Enregistrement…'
                  : onVerifier ? 'Enregistrer et vérifier les zones à remplir'
                  : 'Enregistrer le document'}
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
