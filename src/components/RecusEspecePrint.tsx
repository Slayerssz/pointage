import { MOIS_FR } from '../lib/paie'
import { societeDe } from '../lib/societes'
import { useFermerSurEchap, useImpression, useModeImpression } from '../lib/impression'
import {
  enregistrerRecusEspecePdf, lieuDuRecu, numeroRecu, type LigneRecu,
} from '../lib/recuEspecePdf'
import BarreImpression from './BarreImpression'
import PortailImpression from './PortailImpression'
import { STYLE_DUPLICATA, useDejaImprimes, type Duplicata } from '../lib/duplicata'

/**
 * LES REÇUS D'ESPÈCES — le talon que l'employé signe en prenant son argent.
 *
 * Quatre talons par feuille, séparés par un trait de découpe. Le numéro
 * suit le matricule, donc un talon réimprimé garde le sien.
 *
 * Le PDF n'est pas cette page photographiée : il est tracé au millimètre
 * (lib/recuEspecePdf). Ce qui suit est l'aperçu et ce qui part à
 * l'imprimante.
 */
/** Deux décimales, à la française. */
const n2 = (v: number | null | undefined) =>
  v == null ? '' : Number(v).toLocaleString('fr-FR', {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  })

/** Les renseignements du talon, dans l'ordre du papier. */
function champsDuRecu(l: LigneRecu): [string, string][] {
  const lieu = lieuDuRecu(l)
  return [
    ['Nom Prenom :', l.nom_prenom.toUpperCase()],
    ['Matricul :', l.matricule != null ? String(l.matricule) : '—'],
    ['Site :', lieu.site],
    ...(lieu.annexe ? [['Annexe :', lieu.annexe] as [string, string]] : []),
    ['Salaire Net :', n2(l.net_a_payer)],
  ]
}

export default function RecusEspecePrint({
  lignes,
  entreprise,
  modeleDocument,
  annee,
  mois,
  duplicata,
  onClose,
}: {
  /** MENTION DUPLICATA (liste 8) : un talon déjà imprimé le porte. */
  duplicata?: Duplicata
  lignes: LigneRecu[]
  entreprise: string
  modeleDocument?: string | null
  annee: number
  mois: number
  onClose: () => void
}) {
  useFermerSurEchap(onClose)
  useModeImpression()
  const { pret, imprimer } = useImpression(0)
  const cleTalon = (l: LigneRecu) => `${l.id}:${annee}-${mois}`
  const imprimes = useDejaImprimes(duplicata, lignes.map(cleTalon))

  const societe = societeDe(entreprise, modeleDocument)
  const nomSociete = (societe?.raisonSociale ?? entreprise).toUpperCase()
  const dateTexte = new Date(annee, mois, 0).toLocaleDateString('fr-FR')

  // Le rang suit le matricule, comme dans le PDF.
  const ordonnees = [...lignes].sort(
    (a, b) => (a.matricule ?? 1e9) - (b.matricule ?? 1e9) ||
              a.nom_prenom.localeCompare(b.nom_prenom, 'fr'),
  )
  const nomFichier = `Recus_especes_${entreprise.replace(/\s+/g, '_')}_${MOIS_FR[mois - 1]}_${annee}`
  const total = ordonnees.reduce((s, l) => s + Number(l.net_a_payer), 0)
  const caisse: React.CSSProperties = {
    border: '1px solid #000', padding: '1.4mm 1.8mm', fontSize: '9pt',
    fontWeight: 700, background: '#eef0f3',
  }
  const cellCaisse: React.CSSProperties = {
    border: '1px solid #000', padding: '1.4mm 1.8mm', fontSize: '9.5pt',
  }

  return (
    <PortailImpression>
      <div className="fixed inset-0 z-[70] overflow-y-auto bg-slate-800/60 print:static print:bg-white">
        <BarreImpression
          titre={`Reçus d’espèces — ${lignes.length} talon(s)`}
          pret={pret}
          imprimer={imprimer}
          nomFichier={nomFichier}
          genererPdf={() =>
            enregistrerRecusEspecePdf({
              lignes, entreprise, modeleDocument, annee, mois, nomFichier,
              duplicata: new Set(lignes.filter((l) => imprimes.deja.has(cleTalon(l))).map((l) => l.id)),
            })
          }
          onImprime={duplicata ? imprimes.noter : undefined}
          onClose={onClose}
        />

        <div className="document-imprimable">
          {/* ── LA FEUILLE DE CAISSE, EN TÊTE DES TALONS ──
              Les talons partent avec l'argent, un par agent : rien ne
              dit combien de talons ont été sortis ni pour quelle somme.
              Le caissier compte donc à la main, et un talon tombé
              derrière le comptoir ne manque à personne.
              Cette première feuille le dit : combien d'agents, quelle
              somme, et la liste des noms pour pointer au fur et à
              mesure. Elle reste à la caisse. */}
          <article
            className="mx-auto bg-white shadow-xl print:shadow-none"
            style={{
              width: '210mm', padding: '12mm 14mm', marginTop: '1.5rem',
              color: '#000', fontFamily: 'Arial, Helvetica, sans-serif',
              breakAfter: 'page',
            }}
          >
            <p style={{ fontSize: '13pt', fontWeight: 700, textAlign: 'center' }}>
              {nomSociete}
            </p>
            <p style={{ fontSize: '12pt', fontWeight: 700, textAlign: 'center',
                        marginTop: '2mm' }}>
              REÇUS D’ESPÈCES — {MOIS_FR[mois - 1].toUpperCase()} {annee}
            </p>
            <p style={{ fontSize: '10pt', textAlign: 'center', marginTop: '1mm' }}>
              {ordonnees.length} agent(s) · {n2(total)} DH
            </p>

            <table style={{ width: '100%', borderCollapse: 'collapse',
                            marginTop: '6mm', fontSize: '9.5pt' }}>
              <thead>
                <tr>
                  <th style={{ ...caisse, width: '12mm' }}>N°</th>
                  <th style={{ ...caisse, textAlign: 'left' }}>NOM &amp; PRÉNOM</th>
                  <th style={{ ...caisse, textAlign: 'left' }}>SITE</th>
                  <th style={{ ...caisse, width: '28mm' }}>MONTANT</th>
                  <th style={{ ...caisse, width: '30mm' }}>REMIS LE</th>
                </tr>
              </thead>
              <tbody>
                {ordonnees.map((l, i) => (
                  <tr key={`recap-${l.id}`}>
                    <td style={{ ...cellCaisse, textAlign: 'center' }}>{i + 1}</td>
                    <td style={cellCaisse}>{l.nom_prenom.toUpperCase()}</td>
                    <td style={{ ...cellCaisse, fontSize: '8.5pt' }}>
                      {lieuDuRecu(l).site}
                      {lieuDuRecu(l).annexe ? ` — ${lieuDuRecu(l).annexe}` : ''}
                    </td>
                    <td style={{ ...cellCaisse, textAlign: 'right' }}>
                      {n2(l.net_a_payer)}
                    </td>
                    {/* Le caissier pointe à mesure qu'il remet l'argent. */}
                    <td style={{ ...cellCaisse, height: '7mm' }} />
                  </tr>
                ))}
                <tr>
                  <td style={{ ...caisse, textAlign: 'right' }} colSpan={3}>TOTAL</td>
                  <td style={{ ...caisse, textAlign: 'right' }}>{n2(total)}</td>
                  <td style={caisse} />
                </tr>
              </tbody>
            </table>

            <p style={{ fontSize: '8.5pt', marginTop: '6mm' }}>
              Cette feuille reste à la caisse. Les {ordonnees.length} talon(s) qui
              suivent partent avec l’argent, signés par leur bénéficiaire.
            </p>
          </article>

          {ordonnees.map((l, i) => (
            <article
              key={l.id}
              className="mx-auto bg-white shadow-xl print:shadow-none"
              style={{
                width: '210mm', height: '74.25mm', padding: '10mm 14mm 8mm',
                marginTop: i === 0 ? '1.5rem' : 0,
                color: '#000', fontFamily: 'Arial, Helvetica, sans-serif',
                position: 'relative',
                // Quatre talons par feuille, puis on change de page.
                breakAfter: (i + 1) % 4 === 0 ? 'page' : 'auto',
                borderTop: i % 4 === 0 ? 'none' : '1px dashed #999',
              }}
            >
              <div className="flex items-start justify-between">
                  <p style={{ fontSize: '13pt', fontWeight: 700 }}>{nomSociete}</p>
                <p style={{ fontSize: '10pt' }}>{dateTexte}</p>
              </div>
              <p style={{ fontSize: '11pt', fontWeight: 700, marginTop: '1.5mm' }}>
                Reçu {numeroRecu(annee, mois, i + 1)}
              </p>
              {imprimes.deja.has(cleTalon(l)) && (
                <span data-testid="duplicata" style={{ ...STYLE_DUPLICATA, top: '14mm', right: '70mm', fontSize: '12pt' }}>DUPLICATA</span>
              )}

              {/* Le cadre de signature démarre à la hauteur du premier
                  renseignement : sur la même ligne, pas en dessous. */}
              <div style={{ position: 'absolute', right: '14mm', top: '26mm', width: '52mm' }}>
                <p style={{ fontSize: '9pt', textAlign: 'center', marginBottom: '1.5mm' }}>
                  SIGNATURE
                </p>
                <div style={{ height: '22mm', border: '1px solid #000', borderRadius: '2mm' }} />
              </div>

              <dl style={{ marginTop: '5mm', fontSize: '9.5pt' }}>
                {champsDuRecu(l).map(([label, valeur]) => (
                  <div key={label} className="flex" style={{ marginBottom: '1.8mm' }}>
                    <dt style={{ width: '32mm', flexShrink: 0 }}>{label}</dt>
                    <dd style={{ margin: 0 }}>{valeur}</dd>
                  </div>
                ))}
              </dl>

            </article>
          ))}
        </div>

        <style>{`@media print { @page { size: A4 portrait; margin: 0; } }`}</style>
      </div>
    </PortailImpression>
  )
}
