import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { formatDateFr } from '../lib/dates'
import { useOption } from '../lib/options'

/** Idées 153 et 296 de l'assistant : rappels et notes vocales gardés avec l'agent, montrés sur sa fiche. */
export default function RappelsFicheSiActif({ employeeId }: { employeeId: string }) {
  const rappels = useOption('opt_asst_rappels_fiche')
  const notes = useOption('opt_asst_note_vocale')
  return rappels || notes ? <RappelsFiche employeeId={employeeId} /> : null
}

/** La fiche d'un agent : ses rappels (153) et ses notes vocales (296), pour ce compte. */
function RappelsFiche({ employeeId }: { employeeId: string }) {
  const [l, setL] = useState<{ genre: string; contenu: { texte?: string; audio?: string }; quand: string | null; cree_le: string }[]>([])
  useEffect(() => {
    void supabase.from('assistant_partage').select('genre, contenu, quand, cree_le').in('genre', ['rappel', 'note_vocale'])
      .eq('contenu->>employee_id', employeeId).order('cree_le', { ascending: false }).limit(10)
      .then(({ data }) => setL((data ?? []) as typeof l))
  }, [employeeId])
  if (!l.length) return null
  return (
    <div data-testid="rappels-fiche" className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm">
      {l.map((x, k) => x.genre === 'rappel'
        ? <p key={k} className="text-amber-900">⏰ Rappel{x.quand ? ` du ${formatDateFr(x.quand)}` : ''} : {x.contenu.texte}</p>
        : <div key={k} className="flex items-center gap-2 text-amber-900">🎙 Note vocale du {formatDateFr(x.cree_le.slice(0, 10))} {x.contenu.audio && <audio controls src={x.contenu.audio} className="h-7" />}</div>)}
    </div>
  )
}
