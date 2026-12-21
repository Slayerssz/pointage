// Application de bureau « Pointage ».
//
// Ce n'est volontairement PAS une application complète : c'est une simple
// fenêtre qui ouvre le site déjà en ligne. Conséquence voulue : quand le
// site est mis à jour, l'application affiche la nouvelle version au
// prochain lancement — rien à réinstaller sur les postes.
//
// LE TITRE DE LA FENÊTRE SUIT CELUI DE LA PAGE (21 décembre 2026).
// Sans cela il restait figé sur celui de la configuration : « Pointage »
// à la connexion, puis « Pointage - Société » une fois la société choisie,
// comme le site le pose lui-même. La fenêtre est donc bâtie ici, depuis
// la configuration (« create »: false), pour y brancher ce suivi.

// MISE À JOUR AUTOMATIQUE (21 décembre 2026) : voir mise_a_jour.rs. Les
// boutons du bandeau naviguent vers https://maj-pointage.invalid/… ; la
// fenêtre intercepte ces adresses (on_navigation) et les annule.

mod mise_a_jour;

use tauri::webview::PageLoadEvent;
use tauri::{Manager, WebviewWindowBuilder};

const TITRE_PAR_DEFAUT: &str = "Pointage";

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .manage(mise_a_jour::MiseAJour::default())
        .setup(|app| {
            let config = app
                .config()
                .app
                .windows
                .iter()
                .find(|f| f.label == "main")
                .cloned()
                .expect("fenêtre « main » absente de tauri.conf.json");
            let pour_boutons = app.handle().clone();
            WebviewWindowBuilder::from_config(app.handle(), &config)?
                .on_navigation(move |url| {
                    if url.host_str() == Some(mise_a_jour::HOTE_ACTIONS) {
                        mise_a_jour::action(&pour_boutons, url);
                        return false;
                    }
                    true
                })
                .on_page_load(|fenetre, charge| {
                    if charge.event() == PageLoadEvent::Finished {
                        mise_a_jour::afficher(fenetre.app_handle());
                    }
                })
                .on_document_title_changed(|fenetre, titre| {
                    let titre = titre.trim();
                    let _ = fenetre.set_title(if titre.is_empty() {
                        TITRE_PAR_DEFAUT
                    } else {
                        titre
                    });
                })
                .build()?;
            mise_a_jour::journal(&format!(
                "ouverture de Pointage {}",
                app.package_info().version
            ));
            mise_a_jour::demarrer(app.handle().clone());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("erreur au lancement de l'application Pointage");
}
