import { jourEnToutesLettres, lignesDuJour } from '../lib/fichePointage'
import { enteteDe } from '../lib/entetes'
import { useFermerSurEchap, useImpression, useModeImpression } from '../lib/impression'
import {
  enregistrerFichesDuJourPdf, LIGNE_H, lignesParPage, VIERGES,
  type FicheDuJour,
} from '../lib/fichePointagePdf'
import { intitules, type LangueFiche } from '../lib/fichePointageLangue'
import BarreImpression from './BarreImpression'
import PortailImpression from './PortailImpression'

/**
 * LA FICHE DE CONTRÔLE DU JOUR, À L'ÉCRAN ET SUR LE PAPIER.
 *
 * Une feuille par jour et par site. On l'affiche au poste, le
 * superviseur passe, note l'heure, fait signer, écrit qui tient le poste
 * à la place de l'absent. En fin de mois il rapporte ses trente
 * feuilles.
 *
 * Tout ce qui se remplit à la main reste blanc : l'heure, la signature,
 * le remplaçant, et le nom du contrôleur. Ce que la feuille porte — qui
 * travaille ce jour-là — est calculé à l'instant où on l'imprime.
 */
export default function FichePointagePrint({
  fiches,
  langue = 'fr',
  onClose,
}: {
  fiches: FicheDuJour[]
  langue?: LangueFiche
  onClose: () => void
}) {
  useFermerSurEchap(onClose)
  useModeImpression()
  const { pret, imprimer } = useImpression(0)

  const unSeulJour = new Set(fiches.map((f) => f.jour)).size === 1
  const nomFichier = fiches.length === 1
    ? `Fiche_${fiches[0].annexe.replace(/\s+/g, '_')}_${fiches[0].jour}`
    : unSeulJour
      ? `Fiches_${fiches[0]?.jour ?? ''}`
      : `Fiches_${fiches[0]?.annexe.replace(/\s+/g, '_') ?? ''}_${fiches.length}_jours`

  return (
    <PortailImpression>
      <div className="fixed inset-0 z-[70] overflow-y-auto bg-slate-800/60 print:static print:bg-white">
        <BarreImpression
          titre={fiches.length === 1
            ? `Fiche du ${jourEnToutesLettres(fiches[0].jour)} — ${fiches[0].annexe}`
            : `${fiches.length} fiches à imprimer`}
          pret={pret}
          imprimer={imprimer}
          nomFichier={nomFichier}
          /* EN ARABE, LE PDF N'EST PLUS TRACÉ MAIS PHOTOGRAPHIÉ.
             Le PDF français est dessiné lettre par lettre (jsPDF) : net,
             léger, et le texte s'y copie. Mais jsPDF ne sait ni lier les
             lettres arabes ni écrire de droite à gauche — il sortirait
             « ةقرو » au lieu de « ورقة ». Sans fonction de tracé, la
             barre retombe sur la capture de la page telle que le
             navigateur l'a composée, et c'est LUI qui sait lier l'arabe.
             Le bouton PDF reste donc là, et il sort un document juste. */
          genererPdf={langue === 'ar'
            ? undefined
            : () => enregistrerFichesDuJourPdf(fiches, nomFichier)}
          onClose={onClose}
        />

        {/* Portrait, comme le papier du groupe. */}
        <style>{`@media print { @page { size: A4 portrait; margin: 0; } }`}</style>

        <div className="document-imprimable mx-auto w-fit p-4 print:p-0">
          {fiches.map((fiche, i) => (
            <UneFeuille
              key={`${fiche.annexe}-${fiche.jour}-${i}`}
              fiche={fiche}
              langue={langue}
              derniere={i === fiches.length - 1}
            />
          ))}
        </div>
      </div>
    </PortailImpression>
  )
}

/**
 * Les colonnes du papier, dans l'ordre, et leur largeur. Total : 190 mm.
 *
 * « Période » a disparu : elle était vide neuf fois sur dix et prenait
 * la place qui manquait à « Remplacé par », où l'on écrit un NOM — et un
 * nom demande de la place. « Signature / État » fait la largeur de
 * « Heure », comme demandé : on y met un paraphe ou une lettre, pas une
 * signature légalisée.
 */
const LARGEURS = {
  num: 12, nom: 54, site: 40, heure: 16, signature: 16, remplace: 52,
} as const

function UneFeuille({
  fiche, langue, derniere,
}: { fiche: FicheDuJour; langue: LangueFiche; derniere: boolean }) {
  const duJour = lignesDuJour(fiche.lignes, fiche.jour)
  const entete = enteteDe(fiche.societe)
  const mots = intitules(langue)
  const arabe = langue === 'ar'
  const lieu = [fiche.sitePrincipal, fiche.annexe].filter(Boolean).join(' — ')

  // DEUX OU TROIS LIGNES VIERGES, PAS TRENTE.
  //
  // La feuille se remplissait jusqu'au pied de page de lignes vides :
  // une feuille de huit agents en portait vingt-deux inutiles, et les
  // lignes devaient rester basses pour qu'elles tiennent. On n'en garde
  // que ce qu'il faut pour l'agent qu'on n'attendait pas — et les
  // lignes, elles, respirent.
  const vierges = duJour.length === 0 ? VIERGES
    : Math.min(VIERGES, Math.max(2, lignesParPage() - duJour.length))

  const colonnes: { cle: keyof typeof LARGEURS; titre: string }[] = [
    { cle: 'num', titre: mots.colonnes.num },
    { cle: 'nom', titre: mots.colonnes.nom },
    { cle: 'site', titre: mots.colonnes.site },
    { cle: 'heure', titre: mots.colonnes.heure },
    { cle: 'signature', titre: mots.colonnes.signature },
    { cle: 'remplace', titre: mots.colonnes.remplace },
  ]

  return (
    // La page entière, avec sa marge : le tableau fait 190 mm et la
    // feuille 210. Les mesurer au même endroit évite que les lignes
    // débordent du cadre d'un millimètre ou deux.
    <article
      dir={arabe ? 'rtl' : 'ltr'}
      lang={arabe ? 'ar' : 'fr'}
      className={`marge-impression mb-4 bg-white shadow-xl print:mb-0 print:shadow-none ${
        derniere ? '' : 'print:break-after-page'
      }`}
      style={{
        width: '210mm', padding: '10mm',
        fontFamily: arabe
          ? '"Noto Naskh Arabic", "Geeza Pro", "Times New Roman", serif'
          : undefined,
      }}
    >
      <header className="mb-4 flex items-start gap-3">
        <div className="w-28 shrink-0">
          {entete.logo && (
            <img src={entete.logo} alt="" className="max-h-14 object-contain" />
          )}
        </div>
        <div className="min-w-0 flex-1 text-center">
          <h1 className="text-[16px] font-bold tracking-wide text-slate-900">
            {mots.titre}
          </h1>
          {/* Le lieu et la date ne se traduisent pas : ce sont un nom
              propre et une date. */}
          <p className="text-[12px] font-medium tracking-wide text-slate-700 uppercase"
             dir="ltr">
            {lieu}
          </p>
          <p className="mt-1 text-[13px] font-bold text-slate-900" dir="ltr">
            {jourEnToutesLettres(fiche.jour)}
          </p>
        </div>
        <div className="w-28 shrink-0 text-right text-[9px] text-slate-500 uppercase"
             dir="ltr">
          {fiche.societe}
        </div>
      </header>

      <table className="w-full border-collapse" style={{ tableLayout: 'fixed' }}>
        <colgroup>
          {colonnes.map((c) => (
            <col key={c.cle} style={{ width: `${LARGEURS[c.cle]}mm` }} />
          ))}
        </colgroup>
        <thead>
          <tr className="bg-slate-100">
            {colonnes.map((c) => (
              <th key={c.cle}
                  className="border border-slate-700 p-1.5 text-[10px] font-bold">
                {c.titre}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {duJour.map((ligne, i) => (
            <tr key={`${ligne.personne_id}-${i}`}>
              <td className="border border-slate-700 text-center text-[12px]"
                  style={{ height: `${LIGNE_H}mm` }}>
                {i + 1}
              </td>
              <td className="border border-slate-700 px-2 leading-tight" dir="ltr">
                <span className="block truncate text-[12px] text-slate-900">
                  {ligne.nom_prenom}
                </span>
                {ligne.ligne_type !== 'agent' && (
                  <span className="block truncate text-[8px] text-slate-500"
                        dir={arabe ? 'rtl' : 'ltr'}>
                    {mots.remplacantDe(ligne.remplace)}
                  </span>
                )}
              </td>
              <td className="border border-slate-700 px-2 text-[10px] text-slate-600"
                  dir="ltr">
                <span className="block truncate">{ligne.annexe ?? ''}</span>
              </td>
              {/* Heure, signature/état et remplaçant : au stylo. */}
              <td className="border border-slate-700" />
              <td className="border border-slate-700" />
              <td className="border border-slate-700" />
            </tr>
          ))}
          {Array.from({ length: vierges }, (_, i) => (
            <tr key={`vide-${i}`}>
              {colonnes.map((c) => (
                <td key={c.cle} className="border border-slate-400"
                    style={{ height: `${LIGNE_H}mm` }} />
              ))}
            </tr>
          ))}
          {duJour.length === 0 && (
            <tr>
              <td colSpan={colonnes.length}
                  className="border border-slate-700 p-3 text-center text-[11px] text-slate-500">
                {mots.personne}
              </td>
            </tr>
          )}
        </tbody>
      </table>

      <footer className="mt-5 flex items-stretch gap-4">
        <div className="flex-1 border border-slate-700 p-2.5">
          <p className="mb-2.5 text-[10px] font-bold text-slate-900">
            {mots.remarqueGenerale}
          </p>
          <div className="space-y-5">
            <div className="border-b border-slate-300" />
            <div className="border-b border-slate-300" />
            <div className="border-b border-slate-300" />
          </div>
        </div>
        <div className="w-60 shrink-0 border border-slate-700 p-2.5">
          <p className="mb-4 text-center text-[10px] font-bold text-slate-900">
            {mots.controlePar}
          </p>
          <p className="mb-6 flex items-end gap-2 text-[9.5px] text-slate-600">
            {mots.nom} <span className="flex-1 border-b border-slate-300" />
          </p>
          <p className="text-[9.5px] text-slate-600">{mots.signature}</p>
        </div>
      </footer>
    </article>
  )
}
