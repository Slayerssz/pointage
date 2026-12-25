import { useState } from 'react'

/** BLOC 134 — les motifs de sortie proposés (option « Motif de sortie »). */
export const MOTIFS_SORTIE = ['Démission', 'Fin de contrat', 'Abandon de poste', 'Licenciement'] as const

/**
 * LE MOTIF DE SORTIE, CHOISI DANS UNE LISTE (option, liste 5). « Autre »
 * ouvre une case libre. Le motif s'écrit dans la sortie, comme avant.
 */
export default function MotifSortie({ value, onChange, className = '' }: {
  value: string
  onChange: (v: string) => void
  className?: string
}) {
  const connu = (MOTIFS_SORTIE as readonly string[]).includes(value)
  const [autre, setAutre] = useState(!connu && value !== '')
  return (
    <div className="space-y-2" data-testid="motif-sortie">
      <select
        value={autre ? 'autre' : value}
        onChange={(e) => {
          if (e.target.value === 'autre') { setAutre(true); onChange('') }
          else { setAutre(false); onChange(e.target.value) }
        }}
        className={`w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm ${className}`}
      >
        <option value="">— Choisir le motif —</option>
        {MOTIFS_SORTIE.map((m) => <option key={m} value={m}>{m}</option>)}
        <option value="autre">Autre…</option>
      </select>
      {autre && (
        <input type="text" value={value} onChange={(e) => onChange(e.target.value)} autoFocus
          placeholder="Précisez le motif"
          className={`w-full rounded-lg border border-slate-300 px-3 py-2 text-sm ${className}`} />
      )}
    </div>
  )
}
