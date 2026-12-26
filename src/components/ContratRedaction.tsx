import { telechargerDocx } from '../lib/ecrireDocx'
import { useEffect, useRef, useState } from 'react'
import { formatDateFr } from '../lib/dates'
import { modeleContrat, type ChampContrat, type ModeleContrat } from '../lib/contratsModeles'
import { enregistrerPdf, useFermerSurEchap, useImpression, useModeImpression } from '../lib/impression'
import BarreImpression from './BarreImpression'
import PortailImpression from './PortailImpression'
import ContratDocument from './ContratDocument'
import {
  creerZone, lirePoint, lireSelection, nouvelId, renommerZone, retirerZone,
  type Selection,
} from '../lib/zonesDocument'
import type { Employee } from '../lib/types'
import { CHAMPS_SOCIETE, estDepuisSociete, valeursSociete } from '../lib/champsSociete'
import { useOption } from '../lib/options'
import { useInfosSocietes } from '../lib/infosSocietes'
import { empreinte, STYLE_DUPLICATA, useDejaImprimes, type Duplicata } from '../lib/duplicata'

/**
 * RÉDIGER UN CONTRAT — le modèle de la société de l'employé.
 */
export default function ContratRedaction({
  employee, entreprise, valeursContrat, onClose,
}: {
  employee: Employee
  entreprise: string
  /** Ce que le contrat enregistré dicte : on réimprime ce qui a été signé. */
  valeursContrat?: Record<string, string>
  onClose: () => void
}) {
  const modele = modeleContrat(entreprise)
  return (
    <RedactionDocument
      modele={modele}
      employee={employee}
      entreprise={entreprise}
      intitule="Contrat de travail"
      prefixeFichier="Contrat"
      valeursInitiales={valeursContrat}
      onClose={onClose}
    />
  )
}

/**
 * REMPLIR UN DOCUMENT, LA PAGE SOUS LES YEUX.
 *
 * À gauche les champs, à droite la page telle qu'elle sortira de
 * l'imprimante — elle se met à jour à chaque frappe, de sorte qu'on voit
 * ce qu'on signe avant de l'imprimer. Ce qui est déjà au dossier de
 * l'employé est prérempli ; le reste se saisit une fois.
 *
 * Sert au contrat comme à l'engagement de congé : c'est la même mécanique,
 * seul le modèle change.
 */
export function RedactionDocument({
  modele: modeleRecu,
  employee,
  entreprise,
  intitule,
  prefixeFichier,
  valeursInitiales,
  preremplirEnArabe = false,
  onDesigner,
  onEnregistrerModele,
  onClose,
  onImprime,
  pdfDirect = false,
  duplicata,
}: {
  /** MENTION DUPLICATA (liste 8) : le document et l'agent ; le contenu s'y ajoute. */
  duplicata?: Duplicata & { cle: string }
  /** IDÉE 157 de l'assistant : l'aperçu d'impression s'ouvre (le document est imprimé). */
  onImprime?: () => void
  /** DOCUMENT RH EN PDF (option, liste 5) : un bouton enregistre le PDF au nom de l'agent. */
  pdfDirect?: boolean
  modele: ModeleContrat | null
  employee: Employee
  entreprise: string
  intitule: string
  prefixeFichier: string
  /** Ce que l'appelant sait déjà — les dates d'un congé, par exemple. */
  valeursInitiales?: Record<string, string>
  /**
   * PRÉREMPLIR MÊME EN ARABE.
   *
   * Les contrats arabes ne le font pas : le registre écrit les noms en
   * caractères latins, et le contrat se remplit en arabe — préremplir
   * obligerait à effacer avant d'écrire. Les documents RH, eux, sont
   * demandés nommément préremplis : le nom, le C.I.N. et l'adresse
   * viennent du dossier, quitte à être réécrits en arabe par-dessus.
   */
  preremplirEnArabe?: boolean
  /**
   * OUVRIR L'ÉDITEUR POUR DÉSIGNER UNE ZONE. Réservé à
   * l'administrateur : sans ce lien, une zone que le logiciel n'a pas
   * reconnue restait en pointillés, et l'on ne savait pas quoi faire.
   */
  onDesigner?: () => void
  /**
   * CRÉER SES ZONES SUR LA PAGE MÊME. Fourni à qui peut modifier les
   * modèles : on sélectionne un passage, on le nomme, et la zone est
   * gardée dans le modèle pour toutes les impressions suivantes.
   */
  onEnregistrerModele?: (m: ModeleContrat) => Promise<void>
  onClose: () => void
}) {
  useFermerSurEchap(onClose)
  // Le modèle tel qu'on le modifie ici, zone après zone.
  const [modele, setModele] = useState<ModeleContrat | null>(modeleRecu)
  useEffect(() => { setModele(modeleRecu) }, [modeleRecu])
  const modeleRef = useRef(modele)
  modeleRef.current = modele
  const page = useRef<HTMLDivElement>(null)
  const [sel, setSel] = useState<Selection | string | null>(null)
  const [nomZone, setNomZone] = useState('')
  const [zoneDate, setZoneDate] = useState(false)
  const [etat, setEtat] = useState<{ ok: boolean; texte: string } | null>(null)
  const creation = Boolean(onEnregistrerModele)

  /* CE QU'ON SÉLECTIONNE SUR LA PAGE, ramené au texte du modèle. On
     écoute « selectionchange » plutôt que la souris : sur tablette et
     téléphone, une sélection se fait au doigt, sans clic. Une sélection
     ailleurs (dans un champ du panneau) ne compte pas : elle effacerait
     ce qu'on vient de choisir sur la page. */
  useEffect(() => {
    if (!creation) return
    const suivre = () => {
      const s = document.getSelection()
      const m = modeleRef.current
      if (!s || s.rangeCount === 0 || !m || !page.current) return
      const r = s.getRangeAt(0)
      if (!page.current.contains(r.commonAncestorContainer)) return
      setSel(lireSelection(m,
        lirePoint(r.startContainer, r.startOffset),
        lirePoint(r.endContainer, r.endOffset)))
      setEtat(null)
    }
    document.addEventListener('selectionchange', suivre)
    return () => document.removeEventListener('selectionchange', suivre)
  }, [creation])

  const garder = async (m: ModeleContrat, ok: string) => {
    setModele(m)
    if (!onEnregistrerModele) return
    try {
      await onEnregistrerModele(m)
      setEtat({ ok: true, texte: ok })
    } catch (e) {
      setEtat({ ok: false, texte: `Pas enregistré dans le modèle : ${(e as Error).message}` })
    }
  }

  const creerIci = () => {
    const m = modeleRef.current
    if (!m || !sel || typeof sel === 'string' || !nomZone.trim()) return
    const champ: ChampContrat = {
      id: nouvelId(m), label: nomZone.trim(), type: zoneDate ? 'date' : 'texte',
    }
    void garder(creerZone(m, sel, champ),
      `Zone « ${champ.label} » créée et gardée dans le modèle.`)
    setSel(null)
    setNomZone('')
    setZoneDate(false)
    document.getSelection()?.removeAllRanges()
    setActif(champ.id)
    setTimeout(() => document.getElementById(`saisie-${champ.id}`)?.focus(), 50)
  }

  /* UNE ZONE QUI REPREND LA FICHE DE LA SOCIÉTÉ : le R.C., l'I.C.E.,
     le siège… Elle se remplit seule, pour la société ouverte. */
  const creerZoneSociete = (id: string) => {
    const m = modeleRef.current
    const champ = CHAMPS_SOCIETE.find((c) => c.id === id)
    if (!m || !sel || typeof sel === 'string' || !champ) return
    void garder(creerZone(m, sel, champ),
      `Zone « ${champ.label} » créée : elle reprend la fiche de la société.`)
    setSel(null)
    setNomZone('')
    setZoneDate(false)
    document.getSelection()?.removeAllRanges()
    setActif(champ.id)
  }

  const renommer = (c: ChampContrat) => {
    const m = modeleRef.current
    const label = window.prompt('Nouveau nom de la zone :', c.label)?.trim()
    if (!m || !label || label === c.label) return
    void garder(renommerZone(m, c.id, label), `Zone renommée « ${label} ».`)
  }

  const retirer = (c: ChampContrat) => {
    const m = modeleRef.current
    if (!m) return
    if (!window.confirm(`Retirer la zone « ${c.label} » ?\n\nSa place redevient des pointillés `
      + 'sur le document, et le champ sort du panneau.')) return
    void garder(retirerZone(m, c.id), `Zone « ${c.label} » retirée.`)
    setValeurs((v) => { const x = { ...v }; delete x[c.id]; return x })
  }
  const [valeurs, setValeurs] = useState<Record<string, string>>({})
  const versionFiche = useInfosSocietes()
  // LE NOM EN ARABE (liste 8, idée 464) : il remplit les documents en arabe.
  const optNomArabe = useOption('opt_nom_arabe')
  const [imprime, setImprime] = useState(false)
  const imprimeNote = useRef(false)
  const [enPdf, setEnPdf] = useState(false)
  // Le champ où l'on tape : sa place s'éclaire sur la page.
  const [actif, setActif] = useState<string | null>(null)

  // Ce que le dossier sait déjà : inutile de le retaper.
  //
  // Sauf sur les contrats arabes : le registre écrit les noms, adresses et
  // villes en caractères latins, alors que ces contrats se remplissent en
  // arabe. Les préremplir obligerait à effacer avant d'écrire. On ne garde
  // donc que ce qui s'écrit pareil dans les deux langues — le C.I.N., qui
  // est de toute façon en lettres latines sur la carte, les dates et les
  // montants.
  useEffect(() => {
    if (!modele) return
    const enArabe = modele.langue === 'ar' && !preremplirEnArabe
    const nomArabe = optNomArabe && modele.langue === 'ar' ? (employee.nom_arabe ?? '').trim() : ''
    const LATIN_SEULEMENT: ChampContrat['depuis'][] = nomArabe ? ['adresse', 'ville'] : ['nom_prenom', 'adresse', 'ville']
    const depuis: Record<NonNullable<ChampContrat['depuis']>, string> = {
      nom_prenom: nomArabe || (employee.nom_prenom ?? ''),
      cin: employee.cin ?? '',
      date_naissance: employee.date_naissance ? formatDateFr(employee.date_naissance) : '',
      adresse: [employee.adresse, employee.ville].filter(Boolean).join(', '),
      salaire: employee.salaire != null ? String(employee.salaire) : '',
      ville: employee.ville ?? '',
      mode_reglement: employee.mode_reglement ?? '',
      date_embauche: employee.date_embauche ? formatDateFr(employee.date_embauche) : '',
      date_sortie: employee.date_sortie ? formatDateFr(employee.date_sortie) : '',
      qualification: employee.qualification ?? '',
      matricule: employee.matricule != null ? String(employee.matricule) : '',
      cnss: employee.cnss ?? '',
      cin_valide_jusqu_au: employee.cin_valide_jusqu_au ? formatDateFr(employee.cin_valide_jusqu_au) : '',
      // La fiche de la société ouverte, saisie dans Gestion.
      ...valeursSociete(entreprise),
    }
    const initial: Record<string, string> = { ...(modele.defauts ?? {}) }
    for (const c of modele.champs) {
      if (!c.depuis) continue
      if (enArabe && LATIN_SEULEMENT.includes(c.depuis)) continue
      initial[c.id] = depuis[c.depuis]
    }
    /* Ce qu'on a déjà tapé reste : créer une zone change le modèle,
       et l'on ne doit pas perdre pour autant les champs remplis. */
    setValeurs((avant) => {
      const v = { ...initial, ...(valeursInitiales ?? {}), ...avant }
      /* La fiche de la société arrive parfois après l'ouverture : une
         zone société encore vide prend alors sa valeur. */
      for (const c of modele.champs) {
        if (estDepuisSociete(c.depuis) && !(avant[c.id] ?? '').trim() && initial[c.id]) {
          v[c.id] = initial[c.id]
        }
      }
      return v
    })
  }, [modele, employee, valeursInitiales, preremplirEnArabe, entreprise, versionFiche, optNomArabe])

  if (!modele) {
    return (
      <div className="modale fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onClick={onClose}>
        <div className="max-w-md rounded-2xl bg-white p-5 text-sm shadow-xl" onClick={(e) => e.stopPropagation()}>
          <p className="font-semibold text-slate-900">Aucun modèle</p>
          <p className="mt-1 text-slate-600">
            {entreprise} n’a pas encore de modèle enregistré pour ce document.
            Envoyez-le et il sera ajouté.
          </p>
          <button onClick={onClose} className="mt-3 rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
            Fermer
          </button>
        </div>
      </div>
    )
  }

  if (imprime) {
    if (!imprimeNote.current) { imprimeNote.current = true; onImprime?.() }
    return (
      <DocumentImpression
        modele={modele}
        valeurs={valeurs}
        titre={`${intitule} — ${employee.nom_prenom}`}
        nomFichier={enPdf
          ? `${employee.nom_prenom} - ${intitule}`.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim()
          : `${prefixeFichier}_${employee.nom_prenom.replace(/\s+/g, '_')}`}
        pdfAuto={enPdf}
        duplicata={duplicata ? { ...duplicata, cle: `${duplicata.cle}:${empreinte(valeurs)}` } : undefined}
        onClose={() => { setImprime(false); setEnPdf(false) }}
      />
    )
  }

  const set = (id: string) => (v: string) => setValeurs((x) => ({ ...x, [id]: v }))
  const remplis = modele.champs.filter((c) => (valeurs[c.id] ?? '').trim()).length
  const manquants = modele.champs.length - remplis

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-300 bg-white px-4 py-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            {intitule} — {employee.nom_prenom}
          </h2>
          <p className="text-xs text-slate-500">
            {entreprise} · {remplis} champ(s) sur {modele.champs.length}
            {manquants > 0 && ` · ${manquants} encore en pointillés`}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Fermer
          </button>
          {/* LE .DOCX RESTE DISPONIBLE, mais en second : on corrige
              maintenant DANS le logiciel, et non en passant par Word.
              Il sert à envoyer le document à quelqu'un d'autre, ou à
              le garder hors du logiciel. Les champs restés vides
              gardent leurs accolades : le fichier sert de modèle. */}
          <button
            onClick={() => void telechargerDocx(
              modele, `${intitule} — ${employee.nom_prenom}`, valeurs)}
            title="Télécharger le document au format Word, pour l’envoyer ou le garder."
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
          >
            .docx
          </button>
          {pdfDirect && (
            <button
              data-testid="document-rh-pdf"
              onClick={() => { setEnPdf(true); setImprime(true) }}
              title={`Enregistre « ${employee.nom_prenom} - ${intitule}.pdf », prêt à envoyer à l’agent.`}
              className="rounded-lg border border-emerald-600 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              PDF
            </button>
          )}
          <button
            onClick={() => setImprime(true)}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Imprimer / PDF
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Les champs */}
        <div className="w-full shrink-0 overflow-y-auto border-b border-slate-300 bg-white p-4 lg:w-80 lg:border-r lg:border-b-0">
          <p className="mb-3 text-xs text-slate-500">
            Un champ laissé vide s’imprime en pointillés, comme sur le formulaire papier.
          </p>
          {modele.langue === 'ar' && (
            <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Ce document se remplit <strong>en arabe</strong> : basculez le clavier.
              Le champ s’oriente tout seul selon ce que vous tapez. Le C.I.N., les
              dates et les montants restent en chiffres et lettres latins.
            </p>
          )}
          <div className="space-y-3">
            {modele.champs.map((c) => (
              <label key={c.id} className="block">
                <span className="mb-1 flex items-baseline justify-between gap-2">
                  <span className="text-sm font-medium text-slate-700">{c.label}</span>
                  {creation && (
                    <span className="flex shrink-0 gap-2 text-[11px]">
                      <button type="button" onClick={(e) => { e.preventDefault(); renommer(c) }}
                              className="text-slate-500 underline decoration-dotted hover:text-slate-800">
                        Renommer
                      </button>
                      <button type="button" onClick={(e) => { e.preventDefault(); retirer(c) }}
                              className="text-slate-500 underline decoration-dotted hover:text-red-700">
                        Retirer
                      </button>
                    </span>
                  )}
                </span>
                {c.type === 'long' ? (
                  <textarea
                    id={`saisie-${c.id}`}
                    rows={2}
                    dir="auto"
                    value={valeurs[c.id] ?? ''}
                    onChange={(e) => set(c.id)(e.target.value)}
                    onFocus={() => setActif(c.id)}
                    onBlur={() => setActif((a) => (a === c.id ? null : a))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                ) : (
                  <input
                    // « auto » laisse le navigateur orienter le champ d'après
                    // le premier caractère saisi : latin à gauche, arabe à droite.
                    id={`saisie-${c.id}`}
                    dir="auto"
                    type={c.type === 'nombre' ? 'number' : 'text'}
                    value={valeurs[c.id] ?? ''}
                    onChange={(e) => set(c.id)(e.target.value)}
                    placeholder={c.type === 'date' ? 'jj/mm/aaaa' : undefined}
                    onFocus={() => setActif(c.id)}
                    onBlur={() => setActif((a) => (a === c.id ? null : a))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                )}
                {c.aide && <span className="mt-1 block text-xs text-slate-400">{c.aide}</span>}
              </label>
            ))}
          </div>
          <p className="mt-4 text-xs text-slate-500">
            Les zones à remplir sont en jaune sur la page ; celle du champ où
            vous tapez est plus foncée. Cliquez sur une zone jaune pour aller
            à son champ.
          </p>
          {onDesigner && (
            <button
              type="button"
              onClick={onDesigner}
              className="mt-3 w-full rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-left text-xs font-medium text-emerald-800 hover:bg-emerald-100"
            >
              Modifier le texte du document
              <span className="mt-0.5 block font-normal text-emerald-700">
                Corriger une phrase, mettre en gras, ou poser un champ déjà connu.
              </span>
            </button>
          )}
        </div>

        {/* La page, à jour à chaque frappe */}
        <div className="min-h-0 flex-1 overflow-auto bg-slate-200 p-4">
          {creation && (
            <div className="sticky top-0 z-10 mx-auto mb-3 max-w-[900px] rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-950 shadow">
              {sel && typeof sel === 'object' ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">Nouvelle zone jaune</span>
                  <span className="text-xs">
                    {sel.texte.trim()
                      ? <>à la place de « <bdi className="font-medium">{sel.texte.trim().slice(0, 40)}</bdi> »</>
                      : 'à l’endroit cliqué'}
                  </span>
                  <input
                    value={nomZone}
                    onChange={(e) => setNomZone(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); creerIci() } }}
                    placeholder="Nom du champ, ex. Date de l’absence"
                    className="h-8 min-w-48 flex-1 rounded-lg border border-amber-300 bg-white px-2 text-sm"
                  />
                  <label className="flex items-center gap-1 text-xs">
                    <input type="checkbox" checked={zoneDate}
                           onChange={(e) => setZoneDate(e.target.checked)} />
                    c’est une date
                  </label>
                  <button
                    type="button"
                    onClick={creerIci}
                    disabled={!nomZone.trim()}
                    className="h-8 rounded-lg bg-amber-500 px-3 text-xs font-semibold text-white hover:bg-amber-600 disabled:bg-slate-300"
                  >
                    Créer la zone
                  </button>
                  <select
                    value=""
                    onChange={(e) => creerZoneSociete(e.target.value)}
                    aria-label="Zone reprise de la fiche de la société"
                    className="h-8 rounded-lg border border-amber-300 bg-white px-2 text-xs text-slate-800"
                  >
                    <option value="">ou une info de la société…</option>
                    {CHAMPS_SOCIETE.map((c) => (
                      <option key={c.id} value={c.id}>{c.label.replace('Société — ', '')}</option>
                    ))}
                  </select>
                  <button type="button" onClick={() => setSel(null)}
                          className="h-8 px-2 text-xs text-amber-900 underline decoration-dotted">
                    Annuler
                  </button>
                </div>
              ) : (
                <p className="text-xs">
                  {typeof sel === 'string' ? <strong>{sel} </strong> : null}
                  <strong>Ajouter une zone jaune :</strong> sélectionnez sur la page ce
                  qu’il faut remplacer (des pointillés, un nom écrit d’avance…) ou
                  cliquez à l’endroit voulu, puis donnez-lui un nom. Un champ du même
                  nom apparaît à gauche.
                </p>
              )}
              {etat && (
                <p className={`mt-1.5 text-xs ${etat.ok ? 'text-emerald-800' : 'text-red-700'}`}>
                  {etat.texte}
                </p>
              )}
            </div>
          )}
          <div
            ref={page}
            onClick={(e) => {
              const z = (e.target as Element).closest('[data-zone]')
              const id = z?.getAttribute('data-zone')
              if (!id) return
              setSel(null)
              setActif(id)
              document.getElementById(`saisie-${id}`)?.focus()
            }}
          >
            <Apercu>
              <ContratDocument modele={modele} valeurs={valeurs} actif={actif} zones />
            </Apercu>
          </div>
        </div>
      </div>
    </div>
  )
}

/** Met la page A4 à l'échelle de la place disponible, sans la déformer. */
function Apercu({ children }: { children: React.ReactNode }) {
  const boite = useRef<HTMLDivElement>(null)
  const [echelle, setEchelle] = useState(1)
  const LARGEUR_MM = 210
  const PX_PAR_MM = 96 / 25.4

  useEffect(() => {
    const el = boite.current
    if (!el) return
    const mesurer = () => {
      const dispo = el.clientWidth
      setEchelle(Math.min(1, dispo / (LARGEUR_MM * PX_PAR_MM)))
    }
    mesurer()
    const ro = new ResizeObserver(mesurer)
    ro.observe(el)
    return () => ro.disconnect()
  }, [PX_PAR_MM])

  const largeur = LARGEUR_MM * PX_PAR_MM
  return (
    <div ref={boite} className="mx-auto max-w-[900px]">
      <div style={{ width: largeur * echelle, margin: '0 auto' }}>
        <div
          className="shadow-xl"
          style={{
            width: largeur,
            transform: `scale(${echelle})`,
            transformOrigin: 'top left',
            marginBottom: echelle < 1 ? `-${(1 - echelle) * 100}%` : undefined,
          }}
        >
          {children}
        </div>
      </div>
    </div>
  )
}

/** La vue d'impression : la page seule, portée dans le corps du document. */
function DocumentImpression({
  modele, valeurs, titre, nomFichier, onClose, pdfAuto = false, duplicata,
}: {
  duplicata?: Duplicata & { cle: string }
  modele: ModeleContrat
  valeurs: Record<string, string>
  titre: string
  nomFichier: string
  onClose: () => void
  /** Enregistre le PDF dès que la page est prête, puis revient (option, liste 5). */
  pdfAuto?: boolean
}) {
  useModeImpression()
  const { pret, imprimer } = useImpression(0)
  const [pdfErreur, setPdfErreur] = useState<string | null>(null)
  const pdfFait = useRef(false)
  const imprimes = useDejaImprimes(duplicata, duplicata ? [duplicata.cle] : [])
  const estDuplicata = Boolean(duplicata && imprimes.deja.has(duplicata.cle))
  useEffect(() => {
    if (!pdfAuto || !pret || pdfFait.current) return
    pdfFait.current = true
    imprimes.noter()
    enregistrerPdf(nomFichier).then(onClose, (e: unknown) => setPdfErreur(e instanceof Error ? e.message : String(e)))
  }, [pdfAuto, pret, nomFichier, onClose])

  return (
    <PortailImpression>
      {/* UN FOND PLEIN, ET LA PAGE AU MILIEU. Le fond transparent
          laissait voir la liste de derrière (les « Sorti le… »), et la
          page, sans largeur propre, se collait à gauche : l'aperçu ne
          ressemblait pas à ce qui sort de l'imprimante. */}
      <div className="fixed inset-0 z-[70] overflow-y-auto bg-slate-700 print:static print:bg-white">
        <BarreImpression
          titre={titre}
          pret={pret}
          imprimer={imprimer}
          nomFichier={nomFichier}
          onImprime={duplicata ? imprimes.noter : undefined}
          onClose={onClose}
        />
        {pdfErreur && <p className="mx-auto mt-3 max-w-xl rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 print:hidden">{pdfErreur}</p>}
        <div className="document-imprimable relative mx-auto my-6 w-fit shadow-xl print:my-0 print:w-auto print:shadow-none">
          {estDuplicata && <span data-testid="duplicata" style={STYLE_DUPLICATA}>DUPLICATA</span>}
          <ContratDocument modele={modele} valeurs={valeurs} />
        </div>
      </div>
    </PortailImpression>
  )
}
