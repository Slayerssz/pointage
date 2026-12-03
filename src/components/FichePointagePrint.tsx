import { jourEnToutesLettres, lignesDuJour } from '../lib/fichePointage'
import { enteteDe } from '../lib/entetes'
import { useFermerSurEchap, useImpression, useModeImpression } from '../lib/impression'
import {
  enregistrerFichesDuJourPdf, LIGNE_H, lignesParPage, type FicheDuJour,
} from '../lib/fichePointagePdf'
import BarreImpression from './BarreImpression'
import PortailImpression from './PortailImpression'

/**
 * LA FICHE DE CONTRÔLE DU JOUR, À L'ÉCRAN ET SUR LE PAPIER.
 *
 * Une feuille par jour et par site. On l'affiche au poste, le
 * superviseur passe, note l'heure, fait signer, écrit sa remarque. En
 * fin de mois il rapporte ses trente feuilles.
 *
 * Tout ce qui se remplit à la main reste blanc : l'heure, la signature,
 * les remarques, et le nom du contrôleur. Ce que la feuille porte —
 * qui travaille ce jour-là — est calculé à l'instant où on l'imprime.
 */
export default function FichePointagePrint({
  fiches,
  onClose,
}: {
  fiches: FicheDuJour[]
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
          genererPdf={() => enregistrerFichesDuJourPdf(fiches, nomFichier)}
          onClose={onClose}
        />

        {/* Portrait, comme le papier du groupe. */}
        <style>{`@media print { @page { size: A4 portrait; margin: 0; } }`}</style>

        <div className="document-imprimable mx-auto w-fit p-4 print:p-0">
          {fiches.map((fiche, i) => (
            <UneFeuille
              key={`${fiche.annexe}-${fiche.jour}-${i}`}
              fiche={fiche}
              derniere={i === fiches.length - 1}
            />
          ))}
        </div>
      </div>
    </PortailImpression>
  )
}

/** Les colonnes du papier, dans l'ordre, et ce qui s'y écrit. */
const COLONNES: { titre: string; largeur: string }[] = [
  { titre: 'N°', largeur: '10mm' },
  { titre: 'NOM & PRÉNOM', largeur: '46mm' },
  { titre: 'SITE / ANNEXE', largeur: '34mm' },
  { titre: 'PÉRIODE', largeur: '16mm' },
  { titre: 'HEURE', largeur: '16mm' },
  { titre: 'SIGNATURE', largeur: '30mm' },
  { titre: 'REMPLACÉ PAR', largeur: '38mm' },
]

function UneFeuille({ fiche, derniere }: { fiche: FicheDuJour; derniere: boolean }) {
  const duJour = lignesDuJour(fiche.lignes, fiche.jour)
  const entete = enteteDe(fiche.societe)
  const lieu = [fiche.sitePrincipal, fiche.annexe].filter(Boolean).join(' — ')
  // La page se remplit de lignes vierges : il en arrive toujours un
  // qu'on n'attendait pas, et un formulaire à moitié vide invite à
  // écrire dans la marge.
  const vierges = Math.max(2, lignesParPage() - duJour.length)

  return (
    // La page entière, avec sa marge : le tableau fait 190 mm et la
    // feuille 210. Les mesurer au même endroit évite que les lignes
    // débordent du cadre d'un millimètre ou deux.
    <article
      className={`marge-impression mb-4 bg-white shadow-xl print:mb-0 print:shadow-none ${
        derniere ? '' : 'print:break-after-page'
      }`}
      style={{ width: '210mm', padding: '10mm' }}
    >
      <header className="mb-3 flex items-start gap-3">
        <div className="w-24 shrink-0">
          {entete.logo && (
            <img src={entete.logo} alt="" className="max-h-11 object-contain" />
          )}
        </div>
        <div className="min-w-0 flex-1 text-center">
          <h1 className="text-[13px] font-bold tracking-wide text-slate-900">
            FICHE DE CONTRÔLE QUOTIDIEN DES AGENTS
          </h1>
          <p className="text-[10px] font-medium tracking-wide text-slate-700 uppercase">
            {lieu}
          </p>
          <p className="mt-0.5 text-[11px] font-bold text-slate-900">
            {jourEnToutesLettres(fiche.jour)}
          </p>
        </div>
        <div className="w-24 shrink-0 text-right text-[8px] text-slate-500 uppercase">
          {fiche.societe}
        </div>
      </header>

      <table className="w-full border-collapse" style={{ tableLayout: 'fixed' }}>
        <colgroup>
          {COLONNES.map((c) => <col key={c.titre} style={{ width: c.largeur }} />)}
        </colgroup>
        <thead>
          <tr className="bg-slate-100">
            {COLONNES.map((c) => (
              <th key={c.titre}
                  className="border border-slate-700 p-1 text-[7.5px] font-bold">
                {c.titre}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {duJour.map((ligne, i) => (
            <tr key={`${ligne.personne_id}-${i}`}>
              <td className="border border-slate-700 text-center text-[9px]"
                  style={{ height: `${LIGNE_H}mm` }}>
                {i + 1}
              </td>
              <td className="border border-slate-700 px-1.5 leading-tight">
                <span className="block truncate text-[9px] text-slate-900">
                  {ligne.nom_prenom}
                </span>
                {ligne.ligne_type !== 'agent' && (
                  <span className="block truncate text-[6px] text-slate-500">
                    remplaçant{ligne.remplace ? ` de ${ligne.remplace}` : ''}
                  </span>
                )}
              </td>
              <td className="border border-slate-700 px-1.5 text-[8px] text-slate-600">
                <span className="block truncate">{ligne.annexe ?? ''}</span>
              </td>
              {/* Période, heure, signature, remarque : au stylo. */}
              <td className="border border-slate-700" />
              <td className="border border-slate-700" />
              <td className="border border-slate-700" />
              <td className="border border-slate-700" />
            </tr>
          ))}
          {Array.from({ length: vierges }, (_, i) => (
            <tr key={`vide-${i}`}>
              {COLONNES.map((c) => (
                <td key={c.titre} className="border border-slate-400"
                    style={{ height: `${LIGNE_H}mm` }} />
              ))}
            </tr>
          ))}
          {duJour.length === 0 && (
            <tr>
              <td colSpan={COLONNES.length}
                  className="border border-slate-700 p-3 text-center text-[9px] text-slate-500">
                Aucun agent sur ce site ce jour-là.
              </td>
            </tr>
          )}
        </tbody>
      </table>

      <footer className="mt-4 flex items-stretch gap-4">
        <div className="flex-1 border border-slate-700 p-2">
          <p className="mb-2 text-[8px] font-bold text-slate-900">REMARQUE GÉNÉRALE</p>
          <div className="space-y-4">
            <div className="border-b border-slate-300" />
            <div className="border-b border-slate-300" />
            <div className="border-b border-slate-300" />
          </div>
        </div>
        <div className="w-56 shrink-0 border border-slate-700 p-2">
          <p className="mb-3 text-center text-[8px] font-bold text-slate-900">
            CONTRÔLÉ PAR
          </p>
          <p className="mb-5 flex items-end gap-2 text-[7.5px] text-slate-600">
            Nom : <span className="flex-1 border-b border-slate-300" />
          </p>
          <p className="text-[7.5px] text-slate-600">Signature :</p>
        </div>
      </footer>
    </article>
  )
}
