import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { useOption } from '../lib/options'
import { formatDateFr } from '../lib/dates'
import { comprendre3 } from '../lib/assistantIdees3'
import { demanderRemplacant, manquesSuperviseur } from '../lib/assistantPlus3'

/**
 * ASSISTANT 383 / 384 — LA PETITE VERSION DU SUPERVISEUR, SUR LE TÉLÉPHONE.
 *
 * Deux phrases seulement : « qui manque à mon site ? » et « il me faut un
 * remplaçant pour … demain ». La demande ne part qu'après « Envoyer au
 * bureau ». Les réponses du bureau (Assistant 385) s'affichent ici.
 * Derrière l'interrupteur « Assistant 383 », éteint au départ.
 */
export default function AssistantSuperviseur({ jour, sites }: { jour: string; sites: { site_id: string; annexe: string }[] }) {
  const { profile } = useAuth()
  const remplacant = useOption('opt_asst_remplacant_demande')
  const [saisie, setSaisie] = useState('')
  const [reponse, setReponse] = useState<string[] | null>(null)
  const [demande, setDemande] = useState<{ texte: string; date: string } | null>(null)
  const [notes, setNotes] = useState<{ id: string; texte: string; cree_le: string }[]>([])

  useEffect(() => {
    if (!profile) return
    void supabase.from('assistant_partage').select('id, contenu, cree_le').eq('pour_user', profile.user_id).eq('genre', 'note').is('lu_le', null).order('cree_le', { ascending: false }).limit(3)
      .then(({ data }) => setNotes(((data ?? []) as { id: string; contenu: { texte?: string }; cree_le: string }[]).map((x) => ({ id: x.id, texte: x.contenu.texte ?? '', cree_le: x.cree_le }))))
  }, [profile])

  async function demander(e: FormEvent) {
    e.preventDefault()
    const i = comprendre3(saisie, jour, new Set(remplacant ? [383, 384] : [383]))
    setDemande(null)
    if (i?.n === 383) {
      const l = await manquesSuperviseur(jour)
      setReponse(l.length ? l.map((x) => `${x.site} : ${x.noms.length ? x.noms.join(', ') : 'personne ne manque'}`) : ['Aucun site à votre nom aujourd’hui.'])
    } else if (i?.n === 384) {
      setReponse([`Demande pour le ${formatDateFr(i.date ?? jour)} : « ${saisie.trim()} ». Choisissez le site, puis « Envoyer au bureau ».`])
      setDemande({ texte: saisie.trim(), date: i.date ?? jour })
    } else {
      setReponse([`Je comprends : « qui manque à mon site ? »${remplacant ? ' et « il me faut un remplaçant pour … demain »' : ''}.`])
    }
  }

  async function envoyer(siteId: string) {
    if (!demande) return
    const e = await demanderRemplacant(siteId, demande.date, demande.texte)
    setReponse([e ? `Pas envoyé : ${e}` : 'Demande envoyée au bureau. La réponse s’affichera ici.'])
    setDemande(null)
    if (!e) setSaisie('')
  }

  async function vu(id: string) {
    await supabase.from('assistant_partage').update({ lu_le: new Date().toISOString() }).eq('id', id)
    setNotes((l) => l.filter((x) => x.id !== id))
  }

  return (
    <section className="mb-4 rounded-2xl border border-emerald-200 bg-white p-3 shadow-sm">
      {notes.map((n) => (
        <p key={n.id} className="mb-2 flex items-start justify-between gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          <span>Le bureau : {n.texte}</span>
          <button type="button" onClick={() => void vu(n.id)} className="shrink-0 text-xs font-medium text-emerald-700">Vu</button>
        </p>
      ))}
      <form onSubmit={(e) => void demander(e)} className="flex gap-2">
        <input value={saisie} onChange={(e) => setSaisie(e.target.value)} placeholder="Qui manque à mon site ?"
          className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-base" />
        <button type="submit" disabled={!saisie.trim()} className="rounded-xl bg-emerald-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">Demander</button>
      </form>
      {reponse && <ul className="mt-2 space-y-1 text-sm text-slate-700">{reponse.map((l, k) => <li key={k}>{l}</li>)}</ul>}
      {demande && (
        <div className="mt-2 flex flex-wrap gap-2">
          {sites.map((s) => (
            <button key={s.site_id} type="button" onClick={() => void envoyer(s.site_id)}
              className="min-h-[2.75rem] rounded-xl border border-emerald-500 px-3 text-sm font-medium text-emerald-700">Envoyer au bureau — {s.annexe}</button>
          ))}
        </div>
      )}
    </section>
  )
}
