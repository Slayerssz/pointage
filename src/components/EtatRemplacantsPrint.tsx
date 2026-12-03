import { MOIS_FR } from '../lib/paie'
import { useFermerSurEchap, useImpression, useModeImpression } from '../lib/impression'
import BarreImpression from './BarreImpression'
import PortailImpression from './PortailImpression'

/**
 * L'ÉTAT DES REMPLAÇANTS DU MOIS — la feuille de caisse.
 *
 * Les remplaçants sont payés en espèces, tous, sans exception. Ils
 * n'ont ni bulletin, ni virement, ni R.I.B. : rien, dans la paie
 * ordinaire, ne garde trace de ce qui leur a été remis.
 *
 * Cette feuille le garde. Elle se lit comme un état de salaires : qui,
 * combien de journées, chez qui, combien d'argent — et une signature
 * en regard de chaque ligne, puisque c'est de la main à la main.
 * Le talon individuel (les reçus d'espèces) part avec l'argent ; cette
 * feuille-ci reste au bureau, avec le total de ce qui est sorti.
 */
export interface LigneRemplacantImprimee {
  remplacant_id: string
  matricule: number | null
  nom_prenom: string
  jours: number
  montant: number
  par_societe: { societe: string; montant: number; date: string }[]
}

export default function EtatRemplacantsPrint({
  lignes, entreprise, annee, mois, onClose,
}: {
  lignes: LigneRemplacantImprimee[]
  entreprise: string
  annee: number
  mois: number
  onClose: () => void
}) {
  useFermerSurEchap(onClose)
  useModeImpression()
  const { pret, imprimer } = useImpression(0)

  const n2 = (v: number) =>
    Number(v).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

  const payes = lignes.filter((l) => Number(l.montant) > 0)
  const totalMontant = payes.reduce((s, l) => s + Number(l.montant), 0)
  const totalJours = payes.reduce((s, l) => s + Number(l.jours), 0)
  const nomFichier = `Remplacants_${MOIS_FR[mois - 1]}_${annee}`

  const cell: React.CSSProperties = {
    border: '1px solid #000', padding: '1.4mm 1.8mm', fontSize: '9pt',
  }
  const tete: React.CSSProperties = { ...cell, fontWeight: 700, background: '#eef0f3' }

  return (
    <PortailImpression>
      <div className="fixed inset-0 z-[70] overflow-y-auto bg-slate-800/60 print:static print:bg-white">
        <BarreImpression
          titre={`Remplaçants — ${MOIS_FR[mois - 1]} ${annee}`}
          pret={pret}
          imprimer={imprimer}
          nomFichier={nomFichier}
          onClose={onClose}
        />

        <style>{`@media print { @page { size: A4 portrait; margin: 0; } }`}</style>

        <div className="document-imprimable marge-impression mx-auto my-6 bg-white p-[10mm] text-black shadow-xl print:my-0 print:shadow-none">
          <header style={{ marginBottom: '6mm', textAlign: 'center' }}>
            <p style={{ fontSize: '12pt', fontWeight: 700 }}>
              {entreprise.toUpperCase()}
            </p>
            <h1 style={{ fontSize: '13pt', fontWeight: 700, marginTop: '2mm' }}>
              ÉTAT DES REMPLAÇANTS — {MOIS_FR[mois - 1].toUpperCase()} {annee}
            </h1>
            <p style={{ fontSize: '9pt', marginTop: '1mm' }}>
              Payés en espèces, de la main à la main.
            </p>
          </header>

          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={{ ...tete, width: '10mm' }}>N°</th>
                <th style={{ ...tete, textAlign: 'left' }}>NOM &amp; PRÉNOM</th>
                <th style={{ ...tete, textAlign: 'left' }}>SOCIÉTÉS SERVIES</th>
                <th style={{ ...tete, width: '18mm' }}>JOURNÉES</th>
                <th style={{ ...tete, width: '26mm' }}>MONTANT</th>
                <th style={{ ...tete, width: '38mm' }}>SIGNATURE</th>
              </tr>
            </thead>
            <tbody>
              {payes.map((l, i) => (
                <tr key={l.remplacant_id}>
                  <td style={{ ...cell, textAlign: 'center' }}>{i + 1}</td>
                  <td style={cell}>{l.nom_prenom.toUpperCase()}</td>
                  <td style={{ ...cell, fontSize: '8pt' }}>
                    {[...new Set(l.par_societe.map((x) => x.societe))].join(' · ')}
                  </td>
                  <td style={{ ...cell, textAlign: 'center' }}>{l.jours}</td>
                  <td style={{ ...cell, textAlign: 'right' }}>{n2(Number(l.montant))}</td>
                  {/* La signature se donne au stylo, en prenant l'argent. */}
                  <td style={{ ...cell, height: '9mm' }} />
                </tr>
              ))}
              <tr>
                <td style={{ ...tete, textAlign: 'right' }} colSpan={3}>TOTAL</td>
                <td style={{ ...tete, textAlign: 'center' }}>{totalJours}</td>
                <td style={{ ...tete, textAlign: 'right' }}>{n2(totalMontant)}</td>
                <td style={tete} />
              </tr>
            </tbody>
          </table>

          {payes.length === 0 && (
            <p style={{ marginTop: '6mm', fontSize: '9.5pt', textAlign: 'center' }}>
              Aucun remplaçant payé ce mois-ci.
            </p>
          )}

          <footer style={{ marginTop: '10mm', display: 'flex', gap: '10mm' }}>
            <div style={{ flex: 1, border: '1px solid #000', padding: '2mm', minHeight: '26mm' }}>
              <p style={{ fontSize: '8pt', fontWeight: 700 }}>ARRÊTÉ LA PRÉSENTE FEUILLE À</p>
            </div>
            <div style={{ width: '62mm', border: '1px solid #000', padding: '2mm', minHeight: '26mm' }}>
              <p style={{ fontSize: '8pt', fontWeight: 700, textAlign: 'center' }}>
                LE CAISSIER
              </p>
            </div>
          </footer>
        </div>
      </div>
    </PortailImpression>
  )
}
