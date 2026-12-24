import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { formatDateFr, MOIS_FR } from '../lib/dates'
import { decaler } from '../lib/assistant'
import { astuceDuJour, type NomsConnus } from '../lib/assistantIdees2'
import { partageEcrire, pointages, type Preferences } from '../lib/assistantPlus'
import { traiterPlus2, verifierChecklist, type EnvPlus2, type ReponseP2 } from '../lib/assistantPlus2'

/**
 * L'ASSISTANT — CE QUI ARRIVE TOUT SEUL AVEC LES 210 IDÉES (BLOC 131).
 *
 * Gardé à part du panneau pour qu'il reste lisible : l'ouverture du jour
 * (accueil, astuce, checklist, rappels), les veilles toutes les 5 minutes
 * (site rempli, agents surveillés, seuils d'absents) et ce que l'équipe
 * partage (FAQ, mémos, surnoms, écrans envoyés, délégations, accords).
 * Rien ne se lit avant que l'assistant soit chargé ; chaque message ne
 * vient qu'une fois par jour.
 */
type Ajouter = (de: 'moi' | 'assistant', r: ReponseP2) => void

interface Options {
  b: (n: number) => boolean
  actives2: Set<number>
  ouvert: boolean
  charge: boolean
  jour: string
  cle: string
  prefs: Preferences
  majPrefs: (p: Partial<Preferences>) => void
  ajouter: Ajouter
  env2: () => EnvPlus2
  admin: boolean
  agentOuvert?: { id: string; nom: string }
  premiereFois: boolean
  sitesNoms: () => Promise<string[]>
  /** Une écriture faite ailleurs (synchro instantanée) : le dernier tableau se relit (212). */
  onSynchro: (tables: string[]) => void
}

const lire = <T,>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') as T } catch { return null } }
const ecrire = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* plein */ } }
const heureCasa = () => Number(new Date().toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Africa/Casablanca' }))

export function useIdees2(o: Options) {
  const { b, charge, ouvert, jour, cle } = o
  const [societes, setSocietes] = useState<{ id: string; name: string }[]>([])
  const [faq, setFaq] = useState<{ question: string; reponse: string }[]>([])
  const [memos, setMemos] = useState<{ texte: string; quand: string }[]>([])
  const [delegue, setDelegue] = useState(false)
  const derniereFrappe = useRef(0)
  const enAttente = useRef<ReponseP2[]>([])
  const refO = useRef(o)
  refO.current = o

  /** 131 : un message proposé par l'assistant attend la fin de la saisie du pointage. */
  const proposer = (r: ReponseP2) => {
    if (b(131) && Date.now() - derniereFrappe.current < 30_000) { enAttente.current.push(r); return }
    refO.current.ajouter('assistant', r)
  }
  useEffect(() => {
    if (!b(131)) return
    const frappe = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t?.closest?.('[data-assistant-panneau]')) return
      if (/\/(validation|pointage)/.test(location.pathname)) derniereFrappe.current = Date.now()
    }
    const vider = window.setInterval(() => {
      if (enAttente.current.length && Date.now() - derniereFrappe.current >= 30_000) {
        const l = enAttente.current.splice(0)
        for (const r of l) refO.current.ajouter('assistant', r)
      }
    }, 5_000)
    window.addEventListener('keydown', frappe, true)
    return () => { window.removeEventListener('keydown', frappe, true); window.clearInterval(vider) }
  }, [b])

  /* ── Les sociétés ouvertes au compte (172, 173, 199, 227). ── */
  useEffect(() => {
    if (!charge || !(b(172) || b(173) || b(199) || b(227) || b(268))) return
    void supabase.from('companies').select('id, name').order('name').then(({ data }) => setSocietes((data ?? []) as { id: string; name: string }[]))
  }, [charge, b])

  /* ── Ce que l'équipe partage, lu à l'ouverture : FAQ (210), mémos (319),
        surnoms (138), écrans envoyés (238), délégations (326, 327), accords (191). ── */
  const partageLu = useRef(false)
  useEffect(() => {
    if (!ouvert || !charge || partageLu.current || o.actives2.size === 0) return
    partageLu.current = true
    const e = o.env2()
    void (async () => {
      const genres = ['faq', 'memo', 'apprentissage', 'ecran', 'delegation', 'accord']
      const { data } = await supabase.from('assistant_partage').select('id, genre, contenu, de_user, pour_user, quand, cree_le, lu_le')
        .eq('company_id', e.companyId).in('genre', genres).order('cree_le').limit(500)
      const l = (data ?? []) as { id: string; genre: string; contenu: Record<string, unknown>; de_user: string; pour_user: string | null; quand: string | null; cree_le: string; lu_le: string | null }[]
      if (b(210)) setFaq(l.filter((x) => x.genre === 'faq').map((x) => ({ question: String(x.contenu.question), reponse: String(x.contenu.reponse) })))
      if (b(319)) setMemos(l.filter((x) => x.genre === 'memo' && (!x.quand || x.quand >= jour)).map((x) => ({ texte: String(x.contenu.texte), quand: x.cree_le })).slice(-5))
      if (b(138)) {
        const equipe: Record<string, string> = {}
        for (const x of l.filter((y) => y.genre === 'apprentissage' && y.de_user !== e.userId)) Object.assign(equipe, x.contenu.surnoms as Record<string, string>)
        if (Object.keys(equipe).length) o.majPrefs({ surnoms: { ...equipe, ...(o.prefs.surnoms ?? {}) } })
      }
      const pourMoi = l.filter((x) => x.pour_user === e.userId && !x.lu_le)
      for (const x of pourMoi.filter((y) => y.genre === 'ecran' && b(238))) {
        o.ajouter('assistant', { texte: `Un collègue vous envoie un écran : ${String(x.contenu.titre ?? '')}`, choix: [{ libelle: 'Ouvrir', lien: String(x.contenu.route ?? '') }] })
      }
      const deleg = l.filter((x) => x.genre === 'delegation' && x.pour_user === e.userId && (x.quand ?? '') >= jour)
      if (deleg.some((x) => x.contenu.quoi === 'droits') && b(327)) setDelegue(true)
      for (const x of deleg.filter((y) => y.contenu.quoi === 'alertes' && b(326))) {
        const alertes = (x.contenu.alertes as { site: string; seuil: number }[] | undefined) ?? []
        o.ajouter('assistant', { texte: `Jusqu’au ${formatDateFr(String(x.contenu.au))}, vous recevez aussi les alertes d’un collègue en congé.`, lignes: alertes.map((a) => `${a.site} : plus de ${a.seuil} absent(s)`) })
        if (alertes.length) o.majPrefs({ alertesPerso: [...(o.prefs.alertesPerso ?? []), ...alertes.filter((a) => !(o.prefs.alertesPerso ?? []).some((y) => y.site === a.site))] })
      }
      if (b(191) && o.admin) {
        for (const x of l.filter((y) => y.genre === 'accord' && y.de_user !== e.userId && !y.lu_le && !y.contenu.fait)) {
          const cases = (x.contenu.cases as { employee_id: string; nom: string; date: string; lettre: string }[]) ?? []
          o.ajouter('assistant', {
            texte: `Un collègue attend votre accord : ${String(x.contenu.libelle)} (${cases.length} cases).`,
            choix: [
              { libelle: 'Donner mon accord et l’exécuter', faire: async () => {
                const { executerCasesPubliques } = await import('../lib/assistantPlus')
                const t = await executerCasesPubliques(cases as never)()
                await supabase.from('assistant_partage').update({ lu_le: new Date().toISOString() }).eq('id', x.id)
                return { texte: t }
              } },
              { libelle: 'Refuser', faire: async () => { await supabase.from('assistant_partage').update({ lu_le: new Date().toISOString() }).eq('id', x.id); return { texte: 'Refusé : rien n’est écrit.' } } },
            ],
          })
        }
      }
      const lus = pourMoi.filter((x) => x.genre === 'ecran').map((x) => x.id)
      if (lus.length) void supabase.from('assistant_partage').update({ lu_le: new Date().toISOString() }).in('id', lus)
    })().catch(() => { /* un plus */ })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ouvert, charge])

  /* ── L'OUVERTURE DU JOUR : accueil (219), bonjour/bonsoir (148), astuce (208),
        checklist (133), fin de mois (287), vendredi (239), retours (248),
        RIB changés (316), nouveaux sans site (286), corrections suivies (175).
        Avec 130, tout part en un seul message. ── */
  const ouvertureFaite = useRef(false)
  useEffect(() => {
    if (!ouvert || !charge || ouvertureFaite.current || o.actives2.size === 0) return
    ouvertureFaite.current = true
    const cleJour = `${cle}:idees2-jour`
    if (lire<string>(cleJour) === jour) return
    ecrire(cleJour, jour)
    const e = o.env2()
    void (async () => {
      const lot: ReponseP2[] = []
      const h = heureCasa()
      if (b(219) && o.premiereFois && !lire<boolean>(`${cle}:bienvenue`)) {
        ecrire(`${cle}:bienvenue`, true)
        lot.push({ texte: 'Bienvenue dans Pointage ! Je suis l’assistant : posez vos questions en français ou en darija.', choix: [
          { libelle: 'Lancer la visite guidée', faire: async () => { window.dispatchEvent(new Event('pointage-visite')); return { texte: 'C’est parti pour la visite.' } } },
          { libelle: 'Ce que je sais faire', question: 'Qu’est-ce que tu sais faire ?' }] })
      }
      if (b(148)) {
        if (h < 17) {
          const l = await pointages(e, jour, jour)
          lot.push({ texte: `Bonjour ! ${l.filter((p) => p.type_garde === 'AJ').length} absent(s) et ${l.length} case(s) posée(s) pour l’instant aujourd’hui.`, choix: [{ libelle: 'Avancement du jour', question: 'Combien de cases restent à remplir aujourd’hui ?' }] })
        } else {
          lot.push({ texte: 'Bonsoir ! Ce qui reste à faire aujourd’hui :', choix: [{ libelle: 'Cases restantes', question: 'Combien de cases restent à remplir aujourd’hui ?' }, { libelle: 'Fiches des superviseurs', question: 'Quel superviseur n’a pas envoyé la fiche du jour ?' }] })
        }
      }
      if (b(208)) lot.push({ texte: `Astuce du jour : ${astuceDuJour(jour)}` })
      if (b(133) && o.prefs.checklist?.length) lot.push({ texte: 'Votre checklist du jour :', etapes: await verifierChecklist(e, o.prefs.checklist) })
      const [an, mo] = jour.split('-').map(Number)
      const reste = new Date(Date.UTC(an, mo, 0)).getUTCDate() - Number(jour.slice(8))
      if (b(287) && reste <= 3) lot.push({ texte: `Plus que ${reste} jour(s) avant la fin de ${MOIS_FR[mo - 1]} : la checklist de clôture ?`, choix: [{ libelle: 'Le mois est prêt à clôturer ?', question: 'Le mois est prêt à clôturer ?' }] })
      if (b(239) && new Date(`${jour}T12:00:00Z`).getUTCDay() === 5 && h >= 14) lot.push(await traiterPlus2({ genre: 'plus2', n: 239 }, e, o.actives2))
      if (b(248)) {
        const { data } = await supabase.from('assistant_partage').select('contenu').eq('company_id', e.companyId).eq('genre', 'retour').eq('quand', jour)
        for (const x of (data ?? []) as { contenu: { employee_id: string; nom: string; retour: string } }[]) {
          const p = await pointages(e, x.contenu.retour, jour, { employes: [x.contenu.employee_id] })
          if (!p.some((y) => ['X', 'XX', 'RT'].includes(y.type_garde ?? ''))) lot.push({ texte: `${x.contenu.nom} devait revenir le ${formatDateFr(x.contenu.retour)} : pas de présence depuis.`, choix: [{ libelle: 'Personnes à appeler', question: 'Personnes à appeler aujourd’hui' }] })
        }
      }
      if (b(316) && o.admin) {
        const r = await traiterPlus2({ genre: 'plus2', n: 316 }, e, o.actives2)
        const vus = lire<string>(`${cle}:rib-vus`)
        if (r.tableau && r.tableau.lignes.length && JSON.stringify(r.tableau.lignes) !== vus) { ecrire(`${cle}:rib-vus`, JSON.stringify(r.tableau.lignes)); lot.push({ ...r, texte: `Alerte : ${r.texte}` }) }
      }
      if (b(286)) { const r = await traiterPlus2({ genre: 'plus2', n: 286 }, e, o.actives2); if (r.tableau) lot.push(r) }
      if (b(175) && o.prefs.suivis?.length) {
        const dus = o.prefs.suivis.filter((x) => x.jour < jour)
        for (const s of dus) lot.push({ texte: `Je revérifie la correction d’hier : « ${s.question} ».`, choix: [{ libelle: 'Revérifier', question: s.question }] })
        o.majPrefs({ suivis: o.prefs.suivis.filter((x) => x.jour >= jour) })
      }
      if (b(130) && lot.length > 1) {
        o.ajouter('assistant', { texte: 'Le point à l’ouverture :', lignes: lot.map((x) => x.texte), choix: lot.flatMap((x) => x.choix ?? []).slice(0, 6), etapes: lot.find((x) => x.etapes)?.etapes })
        for (const x of lot.filter((y) => y.tableau)) o.ajouter('assistant', x)
      } else for (const x of lot) proposer(x)
    })().catch(() => { /* un plus */ })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ouvert, charge])

  /* ── LES VEILLES : toutes les 5 minutes, assistant ouvert ou fermé :
        site rempli (132), agents surveillés (213), seuils d'absents (256). ── */
  useEffect(() => {
    if (!charge || !(b(132) || b(213) || b(256))) return
    const tic = async () => {
      const x = refO.current
      const e = x.env2()
      try {
        if (b(132)) for (const a of x.prefs.attentes ?? []) {
          if (a.jour !== x.jour) continue
          const { count: agents } = await supabase.from('employees').select('id', { count: 'exact', head: true }).in('site_id', a.ids).is('date_sortie', null).is('archive_le', null)
          const l = await pointages(e, x.jour, x.jour, { sites: a.ids })
          if ((agents ?? 0) > 0 && new Set(l.map((p) => p.employee_id)).size >= (agents ?? 0)) {
            x.majPrefs({ attentes: (x.prefs.attentes ?? []).filter((y) => y !== a) })
            proposer({ texte: `${a.site} est rempli : toutes les cases d’aujourd’hui sont posées.` })
          }
        }
        if (b(213) && x.prefs.surveilles?.length) {
          const [an, mo] = x.jour.split('-').map(Number)
          const du = `${an}-${String(mo).padStart(2, '0')}-01`
          const l = await pointages(e, du, decaler(du, 40), { employes: x.prefs.surveilles.map((s) => s.id) })
          let change = false
          const neuf = x.prefs.surveilles.map((s) => {
            const emp = l.filter((p) => p.employee_id === s.id).map((p) => `${p.pointed_on}${p.type_garde}`).join(',')
            if (s.empreinte != null && emp !== s.empreinte) {
              change = true
              const avant = new Set((s.empreinte ?? '').split(','))
              const nouv = emp.split(',').filter((c) => c && !avant.has(c)).map((c) => `${c.slice(8, 10)}/${c.slice(5, 7)} : ${c.slice(10)}`)
              proposer({ texte: `${s.nom} : son pointage a changé${nouv.length ? ` (${nouv.slice(0, 5).join(', ')})` : ' (une case effacée)'}.`, agentLien: { id: s.id, nom: s.nom } })
            }
            return { ...s, empreinte: emp }
          })
          if (change) x.majPrefs({ surveilles: neuf })
        }
        if (b(256) && x.prefs.alertesPerso?.length) {
          const dits = lire<{ jour: string; sites: string[] }>(`${x.cle}:seuils`)
          const deja = dits?.jour === x.jour ? dits.sites : []
          for (const a of x.prefs.alertesPerso) {
            if (deja.includes(a.site)) continue
            const s = await e.trouverSite({ ids: null, nom: a.site })
            if (!s) continue
            const l = await pointages(e, x.jour, x.jour, { sites: s.ids, lettres: ['AJ'] })
            if (l.length > a.seuil) {
              ecrire(`${x.cle}:seuils`, { jour: x.jour, sites: [...deja, a.site] })
              proposer({ texte: `Alerte : ${a.site} a ${l.length} absents aujourd’hui (votre seuil : ${a.seuil}).`, choix: [{ libelle: 'Voir les absents', question: `Qui est absent à ${a.site} aujourd’hui ?` }] })
            }
          }
        }
      } catch { /* la veille suivante réessaiera */ }
    }
    const t = window.setInterval(() => { void tic() }, 300_000)
    const premier = window.setTimeout(() => { void tic() }, 20_000)
    return () => { window.clearInterval(t); window.clearTimeout(premier) }
  }, [charge, b])

  /* ── 264 / 265 : les fiches consultées. ── */
  useEffect(() => {
    if (!o.agentOuvert || !(b(264) || b(265))) return
    const l = (o.prefs.agentsRecents ?? []).filter((x) => x.id !== o.agentOuvert!.id)
    o.majPrefs({ agentsRecents: [o.agentOuvert, ...l].slice(0, 10) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [o.agentOuvert?.id])

  /* ── 212 : la synchro instantanée signale une écriture ailleurs. ── */
  useEffect(() => {
    if (!b(212)) return
    const f = (ev: Event) => refO.current.onSynchro((ev as CustomEvent<string[]>).detail ?? [])
    window.addEventListener('pointage:synchro', f)
    return () => window.removeEventListener('pointage:synchro', f)
  }, [b])

  /** Les noms connus pour comprendre « parle-moi de SERCLEAN » ou « compare Souissi et Agdal ». */
  const noms = async (): Promise<NomsConnus> => ({ societes: societes.map((s) => s.name), sites: await o.sitesNoms().catch(() => []) })

  /** 210 : une question proche d'une question de la FAQ. */
  const reponseFaq = (q: string): string | null => {
    if (!b(210) || !faq.length) return null
    const n = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((m) => m.length > 2)
    const mq = new Set(n(q))
    let best: [number, string] | null = null
    for (const f of faq) {
      const mf = n(f.question)
      const commun = mf.filter((m) => mq.has(m)).length
      const score = mf.length ? commun / Math.max(mf.length, mq.size) : 0
      if (score >= 0.6 && (!best || score > best[0])) best = [score, f.reponse]
    }
    return best?.[1] ?? null
  }

  return { societes, memos, delegue, noms, reponseFaq, proposer }
}

/** 217 / 218 : la barre d'avancement. */
export function BarreProgres({ fait, total, libelle }: { fait: number; total: number; libelle: string }) {
  const p = total ? Math.round((fait / total) * 100) : 0
  return (
    <div data-testid="assistant-progres" className="mt-2">
      <div className="h-2.5 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${p}%` }} /></div>
      <p className="mt-0.5 text-[11px] text-slate-500">{fait} / {total} {libelle} · {p} %</p>
    </div>
  )
}

/** 136 : les réponses épinglées, en haut de l'accueil. */
export function Epingles({ epingles, retirer }: { epingles: NonNullable<Preferences['epingles']>; retirer: (k: number) => void }) {
  if (!epingles.length) return null
  return (
    <div data-testid="assistant-epingles" className="fixed top-20 right-4 z-[54] flex w-72 flex-col gap-2 print:hidden">
      {epingles.slice(0, 3).map((e, k) => (
        <div key={k} className="rounded-xl border border-emerald-200 bg-white/95 p-2 text-[12px] shadow-lg">
          <div className="flex items-start justify-between gap-2">
            <p className="font-medium text-slate-800">📌 {e.texte}</p>
            <button type="button" onClick={() => retirer(k)} aria-label="Désépingler" className="text-slate-400 hover:text-slate-700">×</button>
          </div>
          {e.chiffre && <p className="text-2xl font-bold text-emerald-700">{e.chiffre.valeur}</p>}
          {e.lignes?.slice(0, 4).map((l, i) => <p key={i} className="text-slate-600">• {l}</p>)}
          {e.tableau && <p className="text-slate-500">{e.tableau.lignes.length} ligne(s) · {e.tableau.colonnes.join(', ')}</p>}
        </div>
      ))}
    </div>
  )
}


/** 296 : enregistrer une note vocale (60 s au plus), gardée avec l'agent. */
export function EnregistreurVocal({ agent, env, fini }: { agent: { id: string; nom: string }; env: () => EnvPlus2; fini: (t: string) => void }) {
  const [etat, setEtat] = useState<'pret' | 'ecoute' | 'envoi'>('pret')
  const rec = useRef<MediaRecorder | null>(null)
  const commencer = async () => {
    try {
      const flux = await navigator.mediaDevices.getUserMedia({ audio: true })
      const r = new MediaRecorder(flux, { audioBitsPerSecond: 16_000 })
      const morceaux: Blob[] = []
      r.ondataavailable = (e) => morceaux.push(e.data)
      r.onstop = () => {
        flux.getTracks().forEach((t) => t.stop())
        setEtat('envoi')
        const lecteur = new FileReader()
        lecteur.onload = async () => {
          const audio = String(lecteur.result)
          if (audio.length > 900_000) { fini('La note est trop longue : 60 secondes au plus.'); return }
          const e = await partageEcrire(env(), 'note_vocale', { employee_id: agent.id, nom: agent.nom, audio })
          fini(e ? `La note vocale n’a pas pu être gardée : ${e.message}` : `Note vocale gardée sur la fiche de ${agent.nom}.`)
        }
        lecteur.readAsDataURL(new Blob(morceaux, { type: r.mimeType }))
      }
      rec.current = r
      r.start()
      setEtat('ecoute')
      window.setTimeout(() => { if (r.state === 'recording') r.stop() }, 60_000)
    } catch { fini('Le micro n’est pas accessible sur ce poste.') }
  }
  return (
    <button type="button" disabled={etat === 'envoi'} onClick={() => (etat === 'ecoute' ? rec.current?.stop() : void commencer())}
      className={`mt-2 rounded-full px-3 py-1 text-[12px] font-medium text-white ${etat === 'ecoute' ? 'bg-red-600 animate-pulse' : 'bg-emerald-600'}`}>
      {etat === 'ecoute' ? '■ Arrêter' : etat === 'envoi' ? 'Envoi…' : '● Enregistrer'}
    </button>
  )
}

/** 122 : clic droit sur un champ, un bouton ou un interrupteur — « Expliquer ». */
export function ExpliquerClicDroit() {
  const [menu, setMenu] = useState<{ x: number; y: number; libelle: string } | null>(null)
  useEffect(() => {
    const ouvrir = (e: MouseEvent) => {
      if (e.defaultPrevented || e.altKey) return
      const t = e.target as HTMLElement | null
      if (!t || t.closest('[data-assistant-panneau]')) return
      const el = t.closest<HTMLElement>('button, input, select, textarea, label, [role="switch"], [role="checkbox"], th')
      if (!el) return
      const lab = el.getAttribute('aria-label') || el.getAttribute('title') || (el.id && document.querySelector(`label[for="${el.id}"]`)?.textContent)
        || el.closest('label')?.textContent || el.getAttribute('placeholder') || el.closest('li, tr, [data-option]')?.querySelector('p, span, td')?.textContent || el.textContent
      const libelle = (lab ?? '').replace(/\s+/g, ' ').trim().slice(0, 90)
      if (libelle.length < 2) return
      e.preventDefault()
      setMenu({ x: e.clientX, y: e.clientY, libelle })
    }
    const fermer = () => setMenu(null)
    window.addEventListener('contextmenu', ouvrir)
    window.addEventListener('click', fermer)
    window.addEventListener('scroll', fermer, true)
    return () => { window.removeEventListener('contextmenu', ouvrir); window.removeEventListener('click', fermer); window.removeEventListener('scroll', fermer, true) }
  }, [])
  if (!menu) return null
  return (
    <button type="button" data-testid="expliquer-clic-droit" style={{ left: menu.x, top: menu.y }}
      onClick={() => { window.dispatchEvent(new CustomEvent('assistant:demander', { detail: { texte: `Explique « ${menu.libelle} »`, plus2: { genre: 'plus2', n: 122, texte: menu.libelle } } })); setMenu(null) }}
      className="fixed z-[70] rounded-lg bg-slate-900 px-3 py-1.5 text-[13px] text-white shadow-xl hover:bg-slate-700">
      💬 Expliquer « {menu.libelle.length > 40 ? `${menu.libelle.slice(0, 40)}…` : menu.libelle} »
    </button>
  )
}
