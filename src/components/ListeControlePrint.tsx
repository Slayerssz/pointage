import type React from 'react'
import { useFermerSurEchap, useImpression, useModeImpression } from '../lib/impression'
import BarreImpression from './BarreImpression'
import PortailImpression from './PortailImpression'

/**
 * UNE LISTE DE CONTRÔLE IMPRIMABLE : un titre, un compte, un tableau.
 * Sert au rapport « À corriger » et aux C.I.N. qui expirent ; même
 * barre (PDF, Imprimer) et même mise en page que la liste du personnel.
 */
export default function ListeControlePrint({
  entreprise,
  titre,
  compte,
  colonnes,
  lignes,
  nomFichier,
  testId,
  onClose,
}: {
  entreprise: string
  titre: string
  /** La ligne sous le titre : « 12 agent(s) à corriger ». */
  compte: string
  colonnes: string[]
  lignes: { cle: string; cellules: React.ReactNode[] }[]
  nomFichier: string
  testId?: string
  onClose: () => void
}) {
  useFermerSurEchap(onClose)
  useModeImpression()
  const { pret, imprimer } = useImpression(0)

  return (
    <PortailImpression>
    <div data-testid={testId} className="fixed inset-0 z-[70] overflow-y-auto bg-slate-800/60 print:static print:bg-white">
      <BarreImpression
        titre={`${titre} — ${compte}`}
        pret={pret}
        imprimer={imprimer}
        nomFichier={nomFichier}
        onClose={onClose}
      />

      <div
        className="document-imprimable marge-impression mx-auto my-6 max-w-[210mm] bg-white p-[12mm] text-[9pt] leading-snug text-black shadow-xl print:my-0 print:max-w-none print:shadow-none">
        <header className="mb-2.5 border-b-2 border-black pb-1.5 text-center">
          <h1 className="text-base font-bold uppercase tracking-wide">{entreprise}</h1>
          <p className="text-[13pt] font-bold uppercase">{titre}</p>
          <p className="text-[9pt] font-semibold">{compte}</p>
          <p className="text-[8pt] text-slate-600">éditée le {new Date().toLocaleDateString('fr-FR')}</p>
        </header>

        {lignes.length === 0 ? (
          <p className="py-6 text-center text-[10pt]">Rien à signaler.</p>
        ) : (
          <table className="tableau-long w-full border-collapse">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-400 px-1.5 py-0.5 text-left text-[7.5pt] font-bold uppercase tracking-wide">N°</th>
                {colonnes.map((c) => (
                  <th key={c} className="border border-slate-400 px-1.5 py-0.5 text-left text-[7.5pt] font-bold uppercase tracking-wide">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lignes.map((l, i) => (
                <tr key={l.cle}>
                  <td className="border border-slate-400 px-1.5 py-0.5 text-right tabular-nums">{i + 1}</td>
                  {l.cellules.map((c, j) => (
                    <td key={j} className={`border border-slate-400 px-1.5 py-0.5 ${j === 0 ? 'font-semibold' : ''}`}>
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
    </PortailImpression>
  )
}
