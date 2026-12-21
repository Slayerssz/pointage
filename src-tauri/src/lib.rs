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

use tauri::WebviewWindowBuilder;

const TITRE_PAR_DEFAUT: &str = "Pointage";

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .setup(|app| {
            let config = app
                .config()
                .app
                .windows
                .iter()
                .find(|f| f.label == "main")
                .cloned()
                .expect("fenêtre « main » absente de tauri.conf.json");
            WebviewWindowBuilder::from_config(app.handle(), &config)?
                .on_document_title_changed(|fenetre, titre| {
                    let titre = titre.trim();
                    let _ = fenetre.set_title(if titre.is_empty() {
                        TITRE_PAR_DEFAUT
                    } else {
                        titre
                    });
                })
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("erreur au lancement de l'application Pointage");
}
