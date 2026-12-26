import { useState, type ReactNode } from 'react'
import { useParams } from 'react-router-dom'
import { formatDH, moisLabel, usePeriodeDuMois } from '../../lib/paie'
import { useBulletins, type Bulletin } from '../../lib/bulletin'
import {
  useBulletinsEmis, useEtablirBulletin, useEtablirBulletinDepuisFiche,
} from '../../lib/archiveBulletins'
import ArchiveBulletins from '../../components/ArchiveBulletins'
import { useDuplicata } from '../../lib/duplicata'
import SaisieBulletin from '../../components/SaisieBulletin'
import { useModeleSociete } from '../../lib/modeleSociete'
import BulletinPaiePrint from '../../components/BulletinPaiePrint'
import RecapPaiePrint from '../../components/RecapPaiePrint'
import { EmptyState, ErrorNote, Spinner } from '../../components/ui'
import { useSociete } from '../../lib/queries'
import { useAuth } from '../../contexts/AuthContext'
import { estAdministrateur } from '../../lib/roles'

/**
 * LES BULLETINS DE PAIE.
 *
 * Deux volets. « Les bulletins du mois » : un bulletin par personne,
 * l'état d'ensemble pour la banque et le comptable, ou le bulletin d'un
 * seul employé qu'on cherche par son nom. « Les bulletins établis » :
 * tout ce qui a déjà été remis, conservé tel quel.
 *
 * Tout le monde a droit à un bulletin, quel que soit le mode de règlement.
 */
export default function BulletinsPage() {
  const { companyId } = useParams()
  const maintenant = new Date()
  const [annee, setAnnee] = useState(maintenant.getFullYear())
  const [mois, setMois] = useState(maintenant.getMonth() + 1)
  const { data: periode, isLoading, error } = usePeriodeDuMois(companyId, annee, mois)

  const { data: company } = useSociete(companyId)
  const [onglet, setOnglet] = useState<'mois' | 'archive'>('mois')

  // Le volet de l'archive est replié : sans ce compte, l'administrateur
  // ne saurait pas qu'une demande de modification l'attend derrière.
  const { profile } = useAuth()
  const { data: emis } = useBulletinsEmis(companyId)
  const aRepondre = estAdministrateur(profile?.role)
    ? (emis ?? []).filter((b) => b.modification_demandee_le && !b.modification_autorisee).length
    : 0

  const decaler = (pas: number) => {
    const d = new Date(annee, mois - 1 + pas, 1)
    setAnnee(d.getFullYear())
    setMois(d.getMonth() + 1)
  }
  const estMoisCourant = annee === maintenant.getFullYear() && mois === maintenant.getMonth() + 1

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-5">
        <h1 className="mb-1 text-xl font-semibold text-slate-900">Bulletins de paie</h1>
        <p className="text-sm text-slate-500">
          Un bulletin par personne, ou l’état d’ensemble du mois.
        </p>
      </div>

      <div className="mb-5 flex gap-1 border-b border-slate-200">
        <Onglet actif={onglet === 'mois'} onClick={() => setOnglet('mois')}>
          Les bulletins du mois
        </Onglet>
        <Onglet actif={onglet === 'archive'} onClick={() => setOnglet('archive')} compte={aRepondre}>
          Les bulletins établis
        </Onglet>
      </div>

      {onglet === 'archive' && (
        <ArchiveBulletins companyId={companyId} entreprise={company?.name ?? 'Entreprise'} />
      )}

      {onglet === 'mois' && (
        <>
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <button
            onClick={() => decaler(-1)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-700 hover:bg-slate-50"
            title="Mois précédent"
          >
            ←
          </button>
          <span className="min-w-44 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-center text-sm font-semibold text-slate-900">
            {moisLabel(annee, mois)}
          </span>
          <button
            onClick={() => decaler(1)}
            disabled={estMoisCourant}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            title={estMoisCourant ? 'Le mois en cours est le dernier' : 'Mois suivant'}
          >
            →
          </button>
          {!estMoisCourant && (
            <button
              onClick={() => { setAnnee(maintenant.getFullYear()); setMois(maintenant.getMonth() + 1) }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              Mois en cours
            </button>
          )}
        </div>

        {isLoading && <Spinner label="Ouverture du mois…" />}
        {error && <ErrorNote>Erreur : {error.message}</ErrorNote>}
        {!isLoading && !error && !periode && (
          <EmptyState>Ce mois n’a pas encore commencé.</EmptyState>
        )}

        {periode && (
          <BulletinsDuMois
            periodeId={periode.id}
            entreprise={company?.name ?? 'Entreprise'}
            companyId={companyId}
          />
        )}
        </>
      )}
    </div>
  )
}

/** Un onglet, et s'il y a lieu ce qui attend derrière. */
function Onglet({
  actif, onClick, compte, children,
}: { actif: boolean; onClick: () => void; compte?: number; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`-mb-px flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
        actif
          ? 'border-slate-900 text-slate-900'
          : 'border-transparent text-slate-500 hover:text-slate-800'
      }`}
    >
      {children}
      {Boolean(compte) && (
        <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-xs font-bold text-white tabular-nums">
          {compte}
        </span>
      )}
    </button>
  )
}

/** Ce qu'on peut éditer pour un mois donné, une fois ses bulletins chargés. */
function BulletinsDuMois({
  periodeId, entreprise, companyId,
}: { periodeId: string; entreprise: string; companyId: string | undefined }) {
  const { data: cleModele } = useModeleSociete(companyId)
  // MENTION DUPLICATA (liste 8) : un bulletin déjà imprimé le porte.
  const duplicata = useDuplicata('bulletin', companyId)
  const { data, isLoading, error } = useBulletins(periodeId, null)
  const [forme, setForme] = useState<'individuel' | 'recap' | null>(null)
  // Demander le bulletin de quelqu'un passe par trois questions : le
  // brut, les jours, l'avance. Tant qu'on n'y a pas répondu, rien ne sort.
  const [aSaisir, setASaisir] = useState<string | null>(null)
  // Ce qui s'imprime est la copie conservée par l'archive, jamais un
  // recalcul : le papier et l'archive ne peuvent donc pas diverger.
  const [unSeul, setUnSeul] = useState<Bulletin | null>(null)
  const etablir = useEtablirBulletin(companyId)
  // LE BOUTON « BULLETIN » NE DEMANDE PLUS RIEN (BLOC 113) : le salaire
  // complet de la fiche, sur le mois entier. Un bulletin déjà établi et
  // non rouvert à la modification se rouvre tel qu'il a été remis.
  const depuisFiche = useEtablirBulletinDepuisFiche(companyId)
  const { data: emis } = useBulletinsEmis(companyId)
  const ouvrirBulletin = (employeeId: string) => {
    etablir.reset()
    const deja = (emis ?? []).find(
      (b) => b.periode_id === periodeId && b.employee_id === employeeId)
    if (deja && !deja.modification_autorisee) {
      setUnSeul(deja.document)
      return
    }
    depuisFiche.mutate({ periodeId, employeeId }, { onSuccess: (bulletin) => setUnSeul(bulletin) })
  }
  // L'assistant (« imprime le bulletin de … ») ouvre la page avec ?q=<nom>.
  const [recherche, setRecherche] = useState(() => new URLSearchParams(window.location.search).get('q') ?? '')
  const [siteFiltre, setSiteFiltre] = useState('')

  if (isLoading) return <Spinner label="Préparation des bulletins…" />
  if (error) {
    return (
      <ErrorNote>
        {error.message}
        {error.message.includes('bulletin_paie') && (
          <> Le BLOC 15 n’a peut-être pas encore été exécuté dans Supabase.</>
        )}
      </ErrorNote>
    )
  }
  if (!data || data.length === 0) {
    return (
      <EmptyState>Aucun bulletin pour ce mois : la paie n’a encore personne.</EmptyState>
    )
  }

  // Impression en cours : le document occupe tout l'écran.
  if (forme === 'recap') {
    return <RecapPaiePrint bulletins={data} entreprise={entreprise}
                           modeleDocument={cleModele} onClose={() => setForme(null)} />
  }
  if (forme === 'individuel') {
    return <BulletinPaiePrint bulletins={data} entreprise={entreprise} duplicata={duplicata}
                              modeleDocument={cleModele} onClose={() => setForme(null)} />
  }
  if (unSeul) {
    return (
      <BulletinPaiePrint bulletins={[unSeul]} entreprise={entreprise} duplicata={duplicata}
                         modeleDocument={cleModele} onClose={() => setUnSeul(null)} />
    )
  }

  const q = recherche.trim().toLowerCase()
  // Les sites du mois, tirés des bulletins eux-mêmes : on ne propose
  // que des sites où il y a quelqu'un à payer.
  const sitesDuMois = [...new Set(data.map((b) => b.employe.site_nom ?? '').filter(Boolean))].sort(
    (a, b) => a.localeCompare(b, 'fr'))
  // Le site et le nom se combinent : « les agents de DRISCOLL'S qui
  // s'appellent Fatima ».
  const filtres = data.filter((b) => {
    if (siteFiltre && (b.employe.site_nom ?? '') !== siteFiltre) return false
    if (!q) return true
    return b.employe.nom_prenom.toLowerCase().includes(q)
      || String(b.employe.matricule ?? '').includes(q)
  })
  const total = filtres.reduce((s, b) => s + Number(b.pied.net_a_payer), 0)

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Forme
          titre="Un bulletin par employé"
          pour="À remettre à chacun"
          detail={`${data.length} page${data.length > 1 ? 's' : ''} A4, une par personne, avec le détail de ses cotisations et son net.`}
          onClick={() => setForme('individuel')}
        />
        <Forme
          titre="Un état pour tout le monde"
          pour="Pour la banque et le comptable"
          detail="Une ligne par employé, regroupée par site, avec sous-totaux et total général. A4 paysage."
          onClick={() => setForme('recap')}
        />
      </div>

      <div className="mt-6">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold tracking-wide text-slate-700 uppercase">
            Le bulletin d’une seule personne
          </h2>
          <span className="text-sm text-slate-500">
            {filtres.length}
            {filtres.length !== data.length && ` sur ${data.length}`} employé(s) ·{' '}
            {formatDH(total)}
          </span>
        </div>
        <div className="mb-3 flex flex-wrap gap-2">
          <input
            type="search"
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
            placeholder="Chercher un nom, un matricule…"
            className="w-full max-w-sm rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          {sitesDuMois.length > 1 && (
            <select
              value={siteFiltre}
              onChange={(e) => setSiteFiltre(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Tous les sites</option>
              {sitesDuMois.map((nom) => (
                <option key={nom} value={nom}>{nom}</option>
              ))}
            </select>
          )}
        </div>

        {filtres.length === 0 && (
          <p className="text-sm text-slate-500">
            Personne ne correspond{siteFiltre ? ' à ce site et à cette recherche.' : ' à cette recherche.'}
          </p>
        )}

        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {filtres.map((b) => (
            <li key={b.ligne_id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
              <span className="min-w-0">
                <span className="block text-sm font-medium text-slate-800">
                  {b.employe.matricule != null && (
                    <span className="mr-2 text-slate-400 tabular-nums">{b.employe.matricule}</span>
                  )}
                  {b.employe.nom_prenom}
                </span>
                <span className="block text-xs text-slate-500">
                  {b.employe.site_nom ?? '—'}
                  {b.employe.banque ? ` · ${b.employe.banque}` : ''}
                </span>
              </span>
              <span className="flex items-center gap-3">
                <span className="text-sm font-semibold tabular-nums text-slate-900">
                  {formatDH(b.pied.net_a_payer)}
                </span>
                <button
                  onClick={() => ouvrirBulletin(b.employe.id)}
                  disabled={depuisFiche.isPending}
                  title="Établi avec le salaire complet de la fiche employé, sur le mois entier"
                  className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                >
                  Bulletin
                </button>
                <button
                  onClick={() => setASaisir(b.employe.id)}
                  title="Établir le bulletin avec d'autres chiffres (avance, montant ajouté…)"
                  className="text-xs text-slate-400 underline hover:text-slate-600"
                >
                  Autres chiffres
                </button>
              </span>
            </li>
          ))}
        </ul>
      </div>

      {(etablir.isPending || depuisFiche.isPending) && <Spinner label="Établissement du bulletin…" />}
      {(etablir.error || depuisFiche.error) && (
        <ErrorNote>
          {(etablir.error ?? depuisFiche.error)!.message}
          {(etablir.error ?? depuisFiche.error)!.message.includes('déjà été établi') && (
            <> Rouvrez-le dans « Les bulletins établis », ou demandez-en la modification.</>
          )}
        </ErrorNote>
      )}

      {aSaisir && (
        <SaisieBulletin
          nom={data.find((b) => b.employe.id === aSaisir)?.employe.nom_prenom ?? ''}
          onValider={(saisie) => {
            const employeeId = aSaisir
            setASaisir(null)
            depuisFiche.reset()
            etablir.mutate({ periodeId, employeeId, saisie },
                           { onSuccess: (bulletin) => setUnSeul(bulletin) })
          }}
          onClose={() => setASaisir(null)}
        />
      )}
    </>
  )
}

function Forme({
  titre, pour, detail, onClick,
}: { titre: string; pour: string; detail: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="flex flex-col rounded-xl border border-slate-300 p-4 text-left transition hover:border-slate-900 hover:bg-slate-50"
    >
      <span className="block text-sm font-semibold text-slate-900">{titre}</span>
      <span className="mt-0.5 block text-xs font-medium tracking-wide text-slate-500 uppercase">
        {pour}
      </span>
      <span className="mt-2 block text-sm text-slate-600">{detail}</span>
    </button>
  )
}
