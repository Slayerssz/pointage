import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { messageErreur } from '../lib/erreurBase'
import { formatDateFr, MOIS_FR } from '../lib/dates'
import { useFermerSurEchap, useImpression, useModeImpression } from '../lib/impression'
import PortailImpression from './PortailImpression'
import BarreImpression from './BarreImpression'
import { ErrorNote, Spinner } from './ui'

/**
 * LA FICHE HISTORIQUE D'UN AGENT (option « Fiche historique »).
 *
 * Douze mois sur une page : où il a travaillé, ses absences mois par
 * mois, ses avances, ses congés. La page qu'on sort avant un entretien,
 * un avertissement ou une demande d'attestation, au lieu de feuilleter
 * douze grilles.
 *
 * Elle ne fait que LIRE : rien n'y change le pointage ni la paie.
 */
interface Historique {
  depuis: string
  agent: { nom: string; matricule: number | null; cin: string | null; site: string;
           qualification: string | null; date_embauche: string | null; date_sortie: string | null }
  sites: { site: string; du: string; au: string; jours: number }[]
  absences: { mois: string; absent: number; malade: number; conge: number; sans_solde: number }[]
  avances: { date: string; montant: number; statut: string; motif: string | null }[]
  dette: number
  conges: { type: string; du: string; au: string; jours: number; motif: string | null }[]
}

const TYPE_CONGE: Record<string, string> = {
  C: 'Congé payé', CS: 'Congé sans solde', M: 'Maladie', AJ: 'Absence',
}
const STATUT: Record<string, string> = {
  en_attente: 'En attente', approuvee: 'Accordée', refusee: 'Refusée',
}
const dh = (n: number) =>
  Number(n).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const libelleMois = (m: string) => `${MOIS_FR[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`

export default function FicheHistoriquePrint({ employeeId, entreprise, onClose }:
  { employeeId: string; entreprise: string; onClose: () => void }) {
  useFermerSurEchap(onClose)
  useModeImpression()
  const { pret, imprimer } = useImpression(0)

  const { data, isLoading, error } = useQuery({
    queryKey: ['historique-agent', employeeId],
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('historique_agent', { p_employee: employeeId })
      if (error) throw error
      return data as Historique
    },
  })

  const total = (data?.absences ?? []).reduce(
    (t, m) => ({ a: t.a + m.absent, m: t.m + m.malade, c: t.c + m.conge, s: t.s + m.sans_solde }),
    { a: 0, m: 0, c: 0, s: 0 })

  const th = 'border border-slate-300 bg-slate-100 px-2 py-1 text-left font-semibold'
  const td = 'border border-slate-300 px-2 py-1'

  return (
    <PortailImpression>
      <div className="fixed inset-0 z-[70] overflow-y-auto bg-slate-800/60 print:static print:bg-white">
        <BarreImpression
          titre={`Fiche historique — ${data?.agent.nom ?? '…'}`}
          pret={pret && Boolean(data)}
          imprimer={imprimer}
          nomFichier={`Historique_${(data?.agent.nom ?? 'agent').replace(/\s+/g, '_')}`}
          onClose={onClose}
        />
        <article
          className="document-imprimable mx-auto my-6 bg-white shadow-xl print:my-0 print:shadow-none"
          style={{ '--zoom-apercu': 0.5, width: '200mm', padding: '12mm 14mm', color: '#111',
                   fontSize: '9pt' } as React.CSSProperties}
        >
          {isLoading && <Spinner label="Lecture de l’historique…" />}
          {error && <ErrorNote>{messageErreur(error as Error)}</ErrorNote>}
          {data && (
            <>
              <header className="mb-4 border-b-2 border-slate-800 pb-2">
                <p className="text-xs uppercase tracking-wide text-slate-500">{entreprise}</p>
                <h1 className="text-lg font-bold uppercase">Fiche historique — {data.agent.nom}</h1>
                <p className="text-xs text-slate-600">
                  {data.agent.matricule != null && `Matricule ${data.agent.matricule} · `}
                  {data.agent.cin && `C.I.N. ${data.agent.cin} · `}
                  {data.agent.qualification && `${data.agent.qualification} · `}
                  Site actuel : {data.agent.site}
                  {data.agent.date_embauche && ` · embauché le ${formatDateFr(data.agent.date_embauche)}`}
                  {data.agent.date_sortie && ` · sorti le ${formatDateFr(data.agent.date_sortie)}`}
                </p>
                <p className="text-xs text-slate-500">
                  Du {formatDateFr(data.depuis)} à aujourd’hui (12 derniers mois).
                </p>
              </header>

              <h2 className="mb-1 text-sm font-bold">Sites</h2>
              {data.sites.length === 0 ? (
                <p className="mb-4 text-xs text-slate-500">Aucune journée validée sur la période.</p>
              ) : (
                <table className="mb-4 w-full border-collapse text-xs">
                  <thead><tr>
                    <th className={th}>Site</th><th className={th}>Du</th><th className={th}>Au</th>
                    <th className={th}>Journées</th>
                  </tr></thead>
                  <tbody>
                    {data.sites.map((s) => (
                      <tr key={s.site}>
                        <td className={td}>{s.site}</td><td className={td}>{formatDateFr(s.du)}</td>
                        <td className={td}>{formatDateFr(s.au)}</td><td className={td}>{s.jours}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              <h2 className="mb-1 text-sm font-bold">Absences</h2>
              {data.absences.length === 0 ? (
                <p className="mb-4 text-xs text-slate-500">Aucune absence sur la période.</p>
              ) : (
                <table className="mb-4 w-full border-collapse text-xs">
                  <thead><tr>
                    <th className={th}>Mois</th><th className={th}>Absent</th><th className={th}>Malade</th>
                    <th className={th}>Congé payé</th><th className={th}>Sans solde</th>
                  </tr></thead>
                  <tbody>
                    {data.absences.map((m) => (
                      <tr key={m.mois}>
                        <td className={td}>{libelleMois(m.mois)}</td><td className={td}>{m.absent}</td>
                        <td className={td}>{m.malade}</td><td className={td}>{m.conge}</td>
                        <td className={td}>{m.sans_solde}</td>
                      </tr>
                    ))}
                    <tr className="font-semibold">
                      <td className={td}>Total</td><td className={td}>{total.a}</td><td className={td}>{total.m}</td>
                      <td className={td}>{total.c}</td><td className={td}>{total.s}</td>
                    </tr>
                  </tbody>
                </table>
              )}

              <h2 className="mb-1 text-sm font-bold">Avances</h2>
              {data.avances.length === 0 ? (
                <p className="mb-1 text-xs text-slate-500">Aucune avance demandée sur la période.</p>
              ) : (
                <table className="mb-1 w-full border-collapse text-xs">
                  <thead><tr>
                    <th className={th}>Date</th><th className={th}>Montant</th><th className={th}>Décision</th>
                    <th className={th}>Motif</th>
                  </tr></thead>
                  <tbody>
                    {data.avances.map((a, i) => (
                      <tr key={i}>
                        <td className={td}>{formatDateFr(a.date)}</td><td className={td}>{dh(a.montant)} DH</td>
                        <td className={td}>{STATUT[a.statut] ?? a.statut}</td><td className={td}>{a.motif ?? ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <p className="mb-4 text-xs text-slate-600">Dette en cours sur la fiche : {dh(data.dette)} DH.</p>

              <h2 className="mb-1 text-sm font-bold">Congés</h2>
              {data.conges.length === 0 ? (
                <p className="text-xs text-slate-500">Aucun congé sur la période.</p>
              ) : (
                <table className="w-full border-collapse text-xs">
                  <thead><tr>
                    <th className={th}>Nature</th><th className={th}>Du</th><th className={th}>Au</th>
                    <th className={th}>Jours</th><th className={th}>Motif</th>
                  </tr></thead>
                  <tbody>
                    {data.conges.map((c, i) => (
                      <tr key={i}>
                        <td className={td}>{TYPE_CONGE[c.type] ?? c.type}</td>
                        <td className={td}>{formatDateFr(c.du)}</td><td className={td}>{formatDateFr(c.au)}</td>
                        <td className={td}>{c.jours}</td><td className={td}>{c.motif ?? ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </>
          )}
        </article>
      </div>
    </PortailImpression>
  )
}
