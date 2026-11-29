import { MOIS_FR } from '../lib/dates'
import { enteteDe } from '../lib/entetes'
import { useFermerSurEchap, useImpression, useModeImpression } from '../lib/impression'
import {
  joursDeLaLigne, joursDuMois, lettreDuJour, mentionPeriode, rangerLignes,
} from '../lib/fichePointage'
import { enregistrerFichePointagePdf, type FichePourPdf } from '../lib/fichePointagePdf'
import BarreImpression from './BarreImpression'
import PortailImpression from './PortailImpression'

/**
 * LA FICHE DU MOIS, À L'ÉCRAN ET SUR LE PAPIER.
 *
 * Elle reprend le formulaire que le groupe utilise déjà — logo, titre,
 * tableau, cadre des remarques — mais couvre le mois entier : une
 * colonne par jour, vide. On l'affiche au poste le 1er, et le
 * superviseur la remplit au stylo.
 *
 * Rien n'y est figé : elle se calcule à l'ouverture. Un agent entré le
 * 15 n'y paraît qu'à partir du 15, un agent sorti le 14 s'y arrête, et
 * le remplaçant qui a pris sa place figure sous son nom, sur ses jours
 * à lui. Les cases hors période sont barrées — on ne signe pas un jour
 * où l'on n'était pas là.
 */
export default function FichePointagePrint({
  fiches,
  annee,
  mois,
  onClose,
}: {
  fiches: FichePourPdf[]
  annee: number
  mois: number
  onClose: () => void
}) {
  useFermerSurEchap(onClose)
  useModeImpression()
  const { pret, imprimer } = useImpression(0)

  const nomFichier = fiches.length === 1
    ? `Fiche_${fiches[0].annexe.replace(/\s+/g, '_')}_${MOIS_FR[mois - 1]}_${annee}`
    : `Fiches_${MOIS_FR[mois - 1]}_${annee}`

  return (
    <PortailImpression>
      <div className="fixed inset-0 z-[70] overflow-y-auto bg-slate-800/60 print:static print:bg-white">
        <BarreImpression
          titre={`Fiche de pointage — ${MOIS_FR[mois - 1]} ${annee} · ${fiches.length} site(s)`}
          pret={pret}
          imprimer={imprimer}
          nomFichier={nomFichier}
          orientation="landscape"
          genererPdf={() => enregistrerFichePointagePdf(fiches, nomFichier)}
          onClose={onClose}
        />

        {/* Comme la liste du personnel : trente et une colonnes
            n'entrent qu'à l'italienne. */}
        <style>{`@media print { @page { size: A4 landscape; margin: 8mm; } }`}</style>

        <div className="document-imprimable mx-auto w-fit p-4 print:p-0">
          {fiches.map((fiche, i) => (
            <UneFiche
              key={`${fiche.annexe}-${i}`}
              fiche={fiche}
              annee={annee}
              mois={mois}
              derniere={i === fiches.length - 1}
            />
          ))}
        </div>
      </div>
    </PortailImpression>
  )
}

function UneFiche({
  fiche, annee, mois, derniere,
}: {
  fiche: FichePourPdf
  annee: number
  mois: number
  derniere: boolean
}) {
  const n = joursDuMois(annee, mois)
  const rangees = rangerLignes(fiche.lignes)
  const entete = enteteDe(fiche.societe)
  const lieu = [fiche.sitePrincipal, fiche.annexe].filter(Boolean).join(' — ')

  return (
    <article
      className={`mb-4 bg-white p-5 shadow-xl print:mb-0 print:p-0 print:shadow-none ${
        derniere ? '' : 'print:break-after-page'
      }`}
      style={{ width: '281mm' }}
    >
      {/* ── L'en-tête, comme sur le papier du groupe ── */}
      <header className="mb-2 flex items-start gap-4">
        <div className="w-28 shrink-0">
          {entete.logo && (
            <img src={entete.logo} alt="" className="max-h-12 object-contain" />
          )}
        </div>
        <div className="min-w-0 flex-1 text-center">
          <h1 className="text-[15px] font-bold tracking-wide text-slate-900">
            FICHE DE POINTAGE MENSUELLE
          </h1>
          <p className="text-[11px] font-medium tracking-wide text-slate-700 uppercase">
            {lieu}
          </p>
        </div>
        <div className="w-40 shrink-0 text-right">
          <p className="text-[12px] font-bold text-slate-900">
            {MOIS_FR[mois - 1].toUpperCase()} {annee}
          </p>
          <p className="text-[9px] text-slate-600 uppercase">{fiche.societe}</p>
        </div>
      </header>

      <p className="mb-1.5 text-[8px] text-slate-500">
        À remplir au stylo — X présent · XX deux gardes · RT repos travaillé · R repos ·
        A absent · M maladie · C congé. Cases barrées : hors période.
      </p>

      {/* ── Le tableau ── */}
      <table className="w-full border-collapse" style={{ tableLayout: 'fixed' }}>
        <colgroup>
          <col style={{ width: '8mm' }} />
          <col style={{ width: '48mm' }} />
          <col style={{ width: '13mm' }} />
          {Array.from({ length: n }, (_, i) => (
            <col key={i} style={{ width: `${(194 / n).toFixed(2)}mm` }} />
          ))}
          <col style={{ width: '18mm' }} />
        </colgroup>
        <thead>
          <tr className="bg-slate-100">
            <th className="border border-slate-700 p-0.5 text-[8px] font-bold">N°</th>
            <th className="border border-slate-700 p-0.5 text-left text-[8px] font-bold">
              NOM &amp; PRÉNOM
            </th>
            <th className="border border-slate-700 p-0.5 text-[7px] font-bold">PÉRIODE</th>
            {Array.from({ length: n }, (_, i) => (
              <th key={i} className="border border-slate-400 p-0 text-[6px] font-bold">
                <span className="block font-normal text-slate-500">
                  {lettreDuJour(annee, mois, i + 1)}
                </span>
                {i + 1}
              </th>
            ))}
            <th className="border border-slate-700 p-0.5 text-[7px] font-bold">REMARQUE</th>
          </tr>
        </thead>
        <tbody>
          {rangees.map((ligne, i) => {
            const jours = joursDeLaLigne(ligne, annee, mois)
            const mention = mentionPeriode(ligne, annee, mois)
            const joker = ligne.ligne_type !== 'agent'
            return (
              <tr key={`${ligne.personne_id}-${i}`} className={i % 2 ? 'bg-slate-50' : ''}>
                <td className="border border-slate-700 text-center text-[8px]">{i + 1}</td>
                <td className="border border-slate-700 px-1 leading-tight">
                  <span className="block truncate text-[8px] text-slate-900">
                    {ligne.nom_prenom}
                  </span>
                  {(joker || mention) && (
                    <span className="block truncate text-[5.5px] text-slate-500">
                      {[joker ? `remplaçant${ligne.remplace ? ` de ${ligne.remplace}` : ''}` : null,
                        mention || null].filter(Boolean).join(' · ')}
                    </span>
                  )}
                </td>
                <td className="border border-slate-700" />
                {jours.map((dedans, j) => (
                  <td
                    key={j}
                    className={`border border-slate-400 ${
                      dedans ? '' : 'bg-slate-200'
                    }`}
                    style={dedans ? undefined : {
                      backgroundImage:
                        'linear-gradient(to top right, transparent 46%, #94a3b8 46%, '
                        + '#94a3b8 54%, transparent 54%)',
                    }}
                  >
                    <span className="block" style={{ height: '7.4mm' }} />
                  </td>
                ))}
                <td className="border border-slate-700" />
              </tr>
            )
          })}
          {rangees.length === 0 && (
            <tr>
              <td colSpan={n + 4} className="border border-slate-700 p-4 text-center text-[9px] text-slate-500">
                Aucun agent sur ce site pour ce mois.
              </td>
            </tr>
          )}
        </tbody>
      </table>

      {/* ── Le bas de page : tout au stylo ── */}
      <footer className="mt-3 flex items-stretch gap-6">
        <div className="flex-1 border border-slate-700 p-2">
          <p className="mb-1 text-[8px] font-bold text-slate-900">
            REMARQUES DU SUPERVISEUR
          </p>
          <div className="space-y-3 pt-1">
            <div className="border-b border-slate-300" />
            <div className="border-b border-slate-300" />
            <div className="border-b border-slate-300" />
          </div>
        </div>
        <div className="w-64 shrink-0 space-y-4 pt-2 text-[8px] text-slate-900">
          <p className="flex items-end gap-2">
            Contrôlé par : <span className="flex-1 border-b border-slate-400" />
          </p>
          <p className="flex items-end gap-2">
            Date : <span className="flex-1 border-b border-slate-400" />
          </p>
          <p className="flex items-end gap-2">
            Signature &amp; cachet : <span className="flex-1 border-b border-slate-400" />
          </p>
        </div>
      </footer>
    </article>
  )
}
