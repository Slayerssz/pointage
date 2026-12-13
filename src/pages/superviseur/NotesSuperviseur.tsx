import NotesPage from '../NotesPage'

/**
 * SES NOTES — LES MÊMES QUE CELLES DU BUREAU.
 *
 * Pas un carnet à part : les notes typées du logiciel, avec leurs
 * types, leurs filtres et leurs permissions. Ce qu'il écrit, le bureau
 * et l'administrateur le lisent — c'est tout l'intérêt de le noter.
 */
export default function NotesSuperviseur() {
  return (
    <div className="[&_h1]:text-lg">
      <NotesPage />
    </div>
  )
}
