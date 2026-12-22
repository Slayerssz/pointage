import { useParamUrl } from '../../lib/urlEtat'
import GardeFou from '../../components/GardeFou'
import VerrouMotDePasse from '../../components/VerrouMotDePasse'
import UsersPage from './UsersPage'
import OrganisationsPage from './OrganisationsPage'
import AnalyticsPage from './AnalyticsPage'
import ConnexionsPage from './ConnexionsPage'
import JournalAdmin from './JournalAdmin'
import CorbeillePage from './CorbeillePage'
import { useOption } from '../../lib/options'

/**
 * GESTION — CE QUI RÈGLE LE LOGICIEL LUI-MÊME.
 *
 * Trois entrées de menu pour trois écrans qu'on ouvre une fois par
 * mois : les comptes, les sociétés, les chiffres. Elles occupaient
 * autant de place que le pointage, qu'on ouvre dix fois par jour.
 *
 * Une seule entrée désormais, et trois fenêtres dedans, comme
 * « Sortie » et comme les sous-sections des Paramètres. Rien n'est
 * perdu : chaque fenêtre est l'écran d'avant, entier.
 *
 * La fenêtre ouverte vit dans l'adresse (« ?vue=entreprises ») : les
 * anciens liens retombent sur la bonne, et l'on partage un lien qui
 * ouvre ce qu'on regardait.
 *
 * Analytics garde son verrou : le mot de passe se redemande à
 * l'ouverture de la carte, et pas avant — sinon toute la section se
 * fermerait derrière lui.
 */
const VUES = [
  { cle: 'utilisateurs', titre: 'Utilisateurs',
    aide: 'Les comptes, leurs rôles et les sociétés qu’ils ouvrent.' },
  { cle: 'entreprises', titre: 'Entreprises',
    aide: 'Les sociétés du groupe, leurs papiers et leurs réglages.' },
  { cle: 'analytics', titre: 'Analytics',
    aide: 'Les effectifs et les chiffres de l’ensemble.' },
  { cle: 'connexions', titre: 'Connexions',
    aide: 'Qui est entré, depuis quel poste et quand.' },
  // BLOC 104 — paraît seulement quand l'option est allumée.
  { cle: 'journal', titre: 'Journal',
    aide: 'Qui a changé quoi : pointage, paie, paramètres.' },
  // BLOC 119 — paraît seulement quand l'option est allumée.
  { cle: 'corbeille', titre: 'Corbeille',
    aide: 'Restaurer ce qui a été supprimé (30 jours).' },
] as const

type Vue = (typeof VUES)[number]['cle']

export default function GestionPage() {
  const [vue, setVue] = useParamUrl('vue', 'utilisateurs')
  const optionJournal = useOption('opt_journal_admin')
  const optionCorbeille = useOption('opt_corbeille')
  const vues = VUES.filter((v) => (v.cle !== 'journal' || optionJournal)
    && (v.cle !== 'corbeille' || optionCorbeille))
  const courante: Vue = vue === 'entreprises' ? 'entreprises'
    : vue === 'analytics' ? 'analytics'
    : vue === 'connexions' ? 'connexions'
    : vue === 'journal' && optionJournal ? 'journal'
    : vue === 'corbeille' && optionCorbeille ? 'corbeille' : 'utilisateurs'

  const titre = VUES.find((v) => v.cle === courante)!.titre

  return (
    <div className="mx-auto w-full max-w-none">
      <div className="mb-5">
        <h1 className="mb-1 text-xl font-semibold text-slate-900">Gestion</h1>
        <p className="text-sm text-slate-500">
          Ce qui règle le logiciel lui-même : qui s’en sert, pour quelles sociétés,
          et ce que l’ensemble donne.
        </p>
      </div>

      <div className={`mb-5 grid gap-2 sm:grid-cols-2 ${vues.length > 5 ? 'lg:grid-cols-6' : vues.length > 4 ? 'lg:grid-cols-5' : 'lg:grid-cols-4'}`}>
        {vues.map((v) => {
          const actif = courante === v.cle
          return (
            <button
              key={v.cle}
              onClick={() => setVue(v.cle)}
              className={`rounded-xl border p-3.5 text-left transition ${
                actif
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white hover:border-slate-400'
              }`}
            >
              <span className="block text-sm font-semibold">{v.titre}</span>
              <span className={`mt-0.5 block text-xs ${
                actif ? 'text-slate-300' : 'text-slate-500'
              }`}>
                {v.aide}
              </span>
            </button>
          )
        })}
      </div>

      {/* Chaque fenêtre dans son filet, et remis à zéro quand on change :
          une panne dans l'une n'emporte pas l'autre. */}
      <GardeFou nom={titre} key={courante}>
        {courante === 'utilisateurs' && <UsersPage />}
        {courante === 'entreprises' && <OrganisationsPage />}
        {courante === 'connexions' && <ConnexionsPage />}
        {courante === 'journal' && <JournalAdmin />}
        {courante === 'corbeille' && <CorbeillePage />}
        {courante === 'analytics' && (
          <VerrouMotDePasse
            titre="Analytics"
            explication="Cet écran affiche l’ensemble des effectifs et des chiffres de l’entreprise. Ressaisissez votre mot de passe pour l’ouvrir, même si la session est déjà ouverte."
          >
            <AnalyticsPage />
          </VerrouMotDePasse>
        )}
      </GardeFou>
    </div>
  )
}
