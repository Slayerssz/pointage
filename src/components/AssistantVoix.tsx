import { useEffect, useRef, useState } from 'react'

/**
 * L'ASSISTANT — LA DICTÉE (option « Micro »).
 *
 * RIEN NE SORT DE L'APPAREIL. La reconnaissance de la voix du navigateur
 * (Web Speech API) envoie d'ordinaire le son aux serveurs de Google pour
 * le transcrire. Les navigateurs récents savent la faire SUR L'APPAREIL :
 * `SpeechRecognition.available({ langs, processLocally: true })` répond
 * « available » quand le modèle français est installé sur le poste, et
 * `recognition.processLocally = true` interdit alors tout envoi.
 *
 * Si le navigateur ne connaît pas ce mode, ou si le français n'est pas
 * installé sur l'appareil, LE BOUTON N'APPARAÎT PAS. On ne retombe
 * jamais sur la reconnaissance par serveur : l'assistant promet que
 * rien ne quitte Pointage, et la voix ne fait pas exception.
 */
interface Reconnaissance {
  lang: string
  processLocally: boolean
  interimResults: boolean
  maxAlternatives: number
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
  onend: (() => void) | null
  onerror: (() => void) | null
  start: () => void
  stop: () => void
}
interface ConstructeurReconnaissance {
  new (): Reconnaissance
  prototype: object
  available?: (o: { langs: string[]; processLocally: boolean }) => Promise<string>
}

function constructeur(): ConstructeurReconnaissance | null {
  const w = window as unknown as { SpeechRecognition?: ConstructeurReconnaissance; webkitSpeechRecognition?: ConstructeurReconnaissance }
  const C = w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
  // Sans ces deux-là, impossible de garantir le traitement sur l'appareil.
  if (!C || typeof C.available !== 'function' || !('processLocally' in C.prototype)) return null
  return C
}

export default function AssistantVoix({ onTexte, desactive }: { onTexte: (t: string) => void; desactive?: boolean }) {
  const [dispo, setDispo] = useState(false)
  const [ecoute, setEcoute] = useState(false)
  const reco = useRef<Reconnaissance | null>(null)

  useEffect(() => {
    const C = constructeur()
    if (!C) return
    let fini = false
    C.available!({ langs: ['fr-FR'], processLocally: true })
      .then((r) => { if (!fini) setDispo(r === 'available') })
      .catch(() => { /* pas de dictée */ })
    return () => { fini = true; reco.current?.stop() }
  }, [])

  if (!dispo) return null

  function basculer() {
    if (ecoute) { reco.current?.stop(); return }
    const C = constructeur()
    if (!C) return
    const r = new C()
    r.lang = 'fr-FR'
    r.processLocally = true
    r.interimResults = false
    r.maxAlternatives = 1
    r.onresult = (e) => {
      const t = e.results[0]?.[0]?.transcript?.trim()
      if (t) onTexte(t)
    }
    r.onend = () => setEcoute(false)
    r.onerror = () => setEcoute(false)
    reco.current = r
    setEcoute(true)
    r.start()
  }

  return (
    <button type="button" onClick={basculer} disabled={desactive}
      title={ecoute ? 'J’écoute… (cliquer pour arrêter)' : 'Dicter (reconnaissance sur cet appareil, rien n’est envoyé)'}
      aria-label={ecoute ? 'Arrêter la dictée' : 'Dicter la question'}
      className={`rounded-xl border px-2.5 py-2 text-sm disabled:opacity-50 ${
        ecoute ? 'animate-pulse border-red-300 bg-red-50 text-red-600' : 'border-slate-300 bg-white text-slate-600 hover:border-emerald-400'}`}>
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <rect x="9" y="3" width="6" height="11" rx="3" />
        <path d="M5 11a7 7 0 0 0 14 0M12 18v3" strokeLinecap="round" />
      </svg>
    </button>
  )
}
