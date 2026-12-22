// MISE À JOUR AUTOMATIQUE DE L'APPLICATION DE BUREAU (21 décembre 2026).
//
// Rappel : le site lui-même n'a jamais besoin de cette mécanique, il arrive
// tout seul à chaque ouverture (l'application ouvre le site en ligne). Ce
// module ne concerne que l'ENVELOPPE (src-tauri) : quand une nouvelle
// version de l'application est publiée sur GitHub, chaque poste :
//
//   1. la voit (vérification 15 s après l'ouverture, puis toutes les 3 h) ;
//   2. la télécharge en silence pendant qu'on continue à travailler ;
//   3. vérifie l'empreinte SHA-256 du fichier téléchargé ;
//   4. affiche en bas à gauche « Une mise à jour est disponible », avec
//      « Mettre à jour » ou « Plus tard » (jamais imposé, 22 déc. 2026) ;
//   5. sur « Mettre à jour » : Windows lance l'installateur en mode
//      mise à jour (petite barre de progression, aucune question), ferme
//      Pointage et le rouvre tout seul.
//
// Sur Mac, le bandeau propose de télécharger la nouvelle version (le
// remplacement de l'application se fait à la main, comme la première fois).
//
// D'OÙ VIENT LA MISE À JOUR : de la dernière « release » publique du dépôt
// GitHub, fichier maj-bureau.json, produit par le workflow « Application de
// bureau ». Rien d'autre n'est lu : pas de base, pas de paie, pas de données.
//
// LE BANDEAU : il est dessiné dans la page par du JavaScript injecté depuis
// ici. Ses boutons ne parlent pas à l'application par le pont Tauri (on ne
// donne aucun droit au site distant) : ils naviguent vers une adresse
// factice https://maj-pointage.invalid/<action>, que la fenêtre intercepte
// et annule (voir lib.rs, on_navigation). La page ne bouge donc pas.
//
// ESSAIS : deux variables d'environnement, sans effet en temps normal.
//   POINTAGE_MAJ_URL  : autre adresse du fichier maj-bureau.json
//                       (https:// ou http://127.0.0.1 uniquement) ;
//   POINTAGE_MAJ_AUTO : « 1 » = installe dès le téléchargement fini, sans
//                       attendre le clic (sert au test automatique Windows).
// Un journal est tenu dans %TEMP%\pointage-maj\journal.txt (ou /tmp).

use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Manager, Url};

/// Adresse factice que les boutons du bandeau « visitent ».
pub const HOTE_ACTIONS: &str = "maj-pointage.invalid";

const MANIFESTE: &str =
    "https://github.com/Slayerssz/pointage/releases/latest/download/maj-bureau.json";
const PREMIERE_VERIFICATION: Duration = Duration::from_secs(15);
const INTERVALLE: Duration = Duration::from_secs(3 * 60 * 60);

#[derive(Deserialize, Clone, Debug)]
struct Fichier {
    url: String,
    sha256: String,
}

#[derive(Deserialize, Clone, Debug)]
struct Manifeste {
    version: String,
    windows: Option<Fichier>,
    macos: Option<Fichier>,
    linux: Option<Fichier>,
}

#[derive(Clone, Debug, Default)]
enum Etat {
    #[default]
    Rien,
    Telechargement { version: String, pct: u8 },
    Pret { version: String, fichier: PathBuf },
    Disponible { version: String, url: String },
    Installation { version: String },
    Erreur { message: String },
}

/// Ce que le bandeau reçoit (sérialisé en JSON, donc sans risque d'injection).
#[derive(Serialize)]
struct VueBandeau<'a> {
    etat: &'a str,
    version: &'a str,
    pct: u8,
    message: &'a str,
}

#[derive(Default)]
pub struct MiseAJour {
    etat: Mutex<Etat>,
    /// « Plus tard » : bandeau caché jusqu'à la prochaine vérification.
    masque: Mutex<bool>,
    /// Une vérification tourne déjà (évite deux téléchargements à la fois).
    en_cours: AtomicBool,
}

// ---------------------------------------------------------------- journal

fn dossier() -> PathBuf {
    std::env::temp_dir().join("pointage-maj")
}

pub fn journal(ligne: &str) {
    let d = dossier();
    let _ = fs::create_dir_all(&d);
    let chemin = d.join("journal.txt");
    if fs::metadata(&chemin).map(|m| m.len() > 200_000).unwrap_or(false) {
        let _ = fs::remove_file(&chemin);
    }
    let t = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    if let Ok(mut f) = fs::OpenOptions::new().create(true).append(true).open(chemin) {
        let _ = writeln!(f, "[{t}] {ligne}");
    }
}

// ---------------------------------------------------------------- bandeau

const SCRIPT_BANDEAU: &str = include_str!("bandeau.js");

/// Redessine le bandeau d'après l'état courant (appelé aussi à chaque
/// chargement de page, car un rechargement l'efface).
pub fn afficher(app: &AppHandle) {
    let maj = app.state::<MiseAJour>();
    let etat = maj.etat.lock().unwrap().clone();
    let masque = *maj.masque.lock().unwrap();
    let (nom, version, pct, message) = match &etat {
        Etat::Rien => ("rien", "", 0, ""),
        Etat::Telechargement { version, pct } => ("telechargement", version.as_str(), *pct, ""),
        Etat::Pret { version, .. } => ("pret", version.as_str(), 100, ""),
        Etat::Disponible { version, .. } => ("disponible", version.as_str(), 0, ""),
        Etat::Installation { version } => ("installation", version.as_str(), 100, ""),
        Etat::Erreur { message } => ("erreur", "", 0, message.as_str()),
    };
    // « Plus tard » cache tout, sauf une installation déjà lancée.
    let nom = if masque && nom != "installation" { "rien" } else { nom };
    let vue = VueBandeau { etat: nom, version, pct, message };
    let json = serde_json::to_string(&vue).unwrap_or_else(|_| "null".into());
    if let Some(fenetre) = app.get_webview_window("main") {
        let _ = fenetre.eval(format!(
            "{SCRIPT_BANDEAU}\n;try{{window.__pointageMaj({json});}}catch(e){{}}"
        ));
    }
}

fn changer(app: &AppHandle, etat: Etat) {
    *app.state::<MiseAJour>().etat.lock().unwrap() = etat;
    afficher(app);
}

// ---------------------------------------------------------------- actions du bandeau

/// Appelée par la fenêtre quand un bouton du bandeau a été cliqué.
pub fn action(app: &AppHandle, url: &Url) {
    let action = url.path().trim_matches('/').to_string();
    journal(&format!("bouton : {action}"));
    let maj = app.state::<MiseAJour>();
    match action.as_str() {
        "redemarrer" => installer(app),
        "plus-tard" | "fermer" => {
            *maj.masque.lock().unwrap() = true;
            if matches!(*maj.etat.lock().unwrap(), Etat::Erreur { .. }) {
                *maj.etat.lock().unwrap() = Etat::Rien;
            }
            afficher(app);
        }
        // Le site a vu que cette version est trop ancienne : on vérifie
        // tout de suite et on réaffiche le bandeau même après « Plus tard ».
        "verifier" => {
            *maj.masque.lock().unwrap() = false;
            afficher(app);
            let app = app.clone();
            std::thread::spawn(move || verifier_une_fois(&app));
        }
        "telecharger" => {
            let lien = match &*maj.etat.lock().unwrap() {
                Etat::Disponible { url, .. } => Some(url.clone()),
                _ => None,
            };
            if let Some(lien) = lien {
                #[allow(deprecated)]
                {
                    use tauri_plugin_shell::ShellExt;
                    let _ = app.shell().open(lien, None);
                }
            }
            *maj.masque.lock().unwrap() = true;
            afficher(app);
        }
        _ => {}
    }
}

fn installer(app: &AppHandle) {
    let (version, fichier) = match &*app.state::<MiseAJour>().etat.lock().unwrap() {
        Etat::Pret { version, fichier } => (version.clone(), fichier.clone()),
        _ => return,
    };
    journal(&format!("installation de la version {version}"));
    changer(app, Etat::Installation { version: version.clone() });

    match lancer_installation(app, &fichier) {
        Ok(()) => {
            // Laisse le temps au bandeau « Installation… » de s'afficher et
            // à l'installateur de démarrer, puis ferme Pointage :
            // l'installateur le rouvrira une fois la mise à jour posée.
            let app = app.clone();
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_millis(700));
                app.exit(0);
            });
        }
        Err(e) => {
            journal(&format!("échec du lancement de l'installation : {e}"));
            changer(
                app,
                Etat::Erreur {
                    message: "La mise à jour n'a pas pu s'installer. Pointage réessaiera plus tard."
                        .into(),
                },
            );
            let _ = fs::remove_file(&fichier);
        }
    }
}

#[cfg(target_os = "windows")]
fn lancer_installation(_app: &AppHandle, fichier: &Path) -> Result<(), String> {
    // /P : mode passif (petite barre de progression, aucune question)
    // /UPDATE : mise à jour (garde raccourcis et emplacement)
    // /R : rouvre Pointage à la fin
    std::process::Command::new(fichier)
        .args(["/P", "/UPDATE", "/R"])
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[cfg(target_os = "linux")]
fn lancer_installation(_app: &AppHandle, fichier: &Path) -> Result<(), String> {
    // Non livré aux postes (Windows et Mac seulement) : sert aux essais.
    // Remplace l'AppImage en cours puis la relance.
    let cible = std::env::var("APPIMAGE").map_err(|_| "pas une AppImage".to_string())?;
    let cible = PathBuf::from(cible);
    let provisoire = cible.with_extension("nouvelle");
    fs::copy(fichier, &provisoire).map_err(|e| e.to_string())?;
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&provisoire, fs::Permissions::from_mode(0o755))
            .map_err(|e| e.to_string())?;
    }
    fs::rename(&provisoire, &cible).map_err(|e| e.to_string())?;
    std::process::Command::new(&cible)
        .env_remove("APPIMAGE")
        .env_remove("POINTAGE_MAJ_AUTO")
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[cfg(not(any(target_os = "windows", target_os = "linux")))]
fn lancer_installation(_app: &AppHandle, _fichier: &Path) -> Result<(), String> {
    Err("installation automatique non prise en charge sur ce système".into())
}

// ---------------------------------------------------------------- vérification

/// Lance la surveillance en tâche de fond (un fil à part, jamais bloquant).
pub fn demarrer(app: AppHandle) {
    std::thread::spawn(move || {
        std::thread::sleep(PREMIERE_VERIFICATION);
        loop {
            verifier_une_fois(&app);
            std::thread::sleep(INTERVALLE);
        }
    });
}

fn verifier_une_fois(app: &AppHandle) {
    let maj = app.state::<MiseAJour>();
    if maj.en_cours.swap(true, Ordering::SeqCst) {
        return;
    }
    if let Err(e) = verifier(app) {
        journal(&format!("vérification : {e}"));
        // Échec de téléchargement : on repart de zéro au prochain tour.
        let telechargement = matches!(*maj.etat.lock().unwrap(), Etat::Telechargement { .. });
        if telechargement {
            changer(app, Etat::Rien);
        }
    }
    maj.en_cours.store(false, Ordering::SeqCst);
}

fn adresse_manifeste() -> (String, bool) {
    match std::env::var("POINTAGE_MAJ_URL") {
        Ok(u) if u.starts_with("https://") => (u, false),
        Ok(u) if u.starts_with("http://127.0.0.1") => (u, true),
        _ => (MANIFESTE.to_string(), false),
    }
}

fn client() -> Result<reqwest::blocking::Client, String> {
    reqwest::blocking::Client::builder()
        .user_agent(concat!("Pointage-bureau/", env!("CARGO_PKG_VERSION")))
        .connect_timeout(Duration::from_secs(20))
        .timeout(Duration::from_secs(15 * 60))
        .build()
        .map_err(|e| e.to_string())
}

fn verifier(app: &AppHandle) -> Result<(), String> {
    let maj = app.state::<MiseAJour>();
    {
        let etat = maj.etat.lock().unwrap().clone();
        match etat {
            Etat::Telechargement { .. } | Etat::Installation { .. } => return Ok(()),
            Etat::Pret { .. } | Etat::Disponible { .. } => {
                // Déjà prête : on la reproposera (après un « Plus tard »).
                *maj.masque.lock().unwrap() = false;
                afficher(app);
                return Ok(());
            }
            _ => {}
        }
    }
    *maj.masque.lock().unwrap() = false;

    let (adresse, essai_local) = adresse_manifeste();
    let client = client()?;
    let manifeste: Manifeste = client
        .get(&adresse)
        .send()
        .and_then(|r| r.error_for_status())
        .map_err(|e| format!("lecture de {adresse} : {e}"))?
        .json()
        .map_err(|e| format!("fichier de version illisible : {e}"))?;

    let actuelle = app.package_info().version.clone();
    let distante = semver::Version::parse(manifeste.version.trim())
        .map_err(|e| format!("numéro de version illisible : {e}"))?;
    if distante <= actuelle {
        journal(&format!("à jour ({actuelle}, publiée {distante})"));
        return Ok(());
    }
    let version = distante.to_string();
    journal(&format!("nouvelle version {version} (installée {actuelle})"));

    let fichier = if cfg!(target_os = "windows") {
        manifeste.windows
    } else if cfg!(target_os = "macos") {
        manifeste.macos
    } else {
        manifeste.linux
    };
    let Some(fichier) = fichier else {
        journal("pas de fichier pour ce système");
        return Ok(());
    };
    let sur = fichier.url.starts_with("https://")
        || (essai_local && fichier.url.starts_with("http://127.0.0.1"));
    if !sur {
        return Err(format!("adresse refusée : {}", fichier.url));
    }

    if cfg!(target_os = "macos") {
        changer(app, Etat::Disponible { version, url: fichier.url });
        return Ok(());
    }

    let chemin = telecharger(app, &client, &version, &fichier)?;
    changer(app, Etat::Pret { version, fichier: chemin });
    if std::env::var("POINTAGE_MAJ_AUTO").as_deref() == Ok("1") {
        journal("installation automatique (essai)");
        let app = app.clone();
        let _ = app.clone().run_on_main_thread(move || installer(&app));
    }
    Ok(())
}

fn empreinte(chemin: &Path) -> Option<String> {
    let mut f = fs::File::open(chemin).ok()?;
    let mut h = Sha256::new();
    let mut tampon = vec![0u8; 64 * 1024];
    loop {
        let n = f.read(&mut tampon).ok()?;
        if n == 0 {
            break;
        }
        h.update(&tampon[..n]);
    }
    Some(h.finalize().iter().map(|b| format!("{b:02x}")).collect())
}

fn telecharger(
    app: &AppHandle,
    client: &reqwest::blocking::Client,
    version: &str,
    fichier: &Fichier,
) -> Result<PathBuf, String> {
    let attendu = fichier.sha256.trim().to_lowercase();
    if attendu.len() != 64 {
        return Err("empreinte absente du fichier de version".into());
    }
    let d = dossier();
    fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    let nom_fichier = fichier
        .url
        .rsplit('/')
        .next()
        .filter(|n| !n.is_empty() && !n.contains(['\\', ':', '?', '#']))
        .unwrap_or("pointage-maj.bin")
        .to_string();
    let chemin = d.join(&nom_fichier);

    // Déjà téléchargée lors d'une ouverture précédente ?
    if empreinte(&chemin).as_deref() == Some(attendu.as_str()) {
        journal("fichier déjà téléchargé et vérifié");
        return Ok(chemin);
    }
    // Nettoie les anciens téléchargements (garde le journal).
    if let Ok(liste) = fs::read_dir(&d) {
        for e in liste.flatten() {
            if e.file_name() != "journal.txt" {
                let _ = fs::remove_file(e.path());
            }
        }
    }

    changer(app, Etat::Telechargement { version: version.into(), pct: 0 });
    let mut reponse = client
        .get(&fichier.url)
        .send()
        .and_then(|r| r.error_for_status())
        .map_err(|e| format!("téléchargement : {e}"))?;
    let total = reponse.content_length().unwrap_or(0);
    let partiel = d.join(format!("{nom_fichier}.partiel"));
    let mut sortie = fs::File::create(&partiel).map_err(|e| e.to_string())?;
    let mut h = Sha256::new();
    let mut recu: u64 = 0;
    let mut dernier_pct = 0u8;
    let mut tampon = vec![0u8; 64 * 1024];
    loop {
        let n = reponse.read(&mut tampon).map_err(|e| format!("téléchargement : {e}"))?;
        if n == 0 {
            break;
        }
        sortie.write_all(&tampon[..n]).map_err(|e| e.to_string())?;
        h.update(&tampon[..n]);
        recu += n as u64;
        if total > 0 {
            let pct = ((recu * 100) / total).min(99) as u8;
            if pct >= dernier_pct + 2 {
                dernier_pct = pct;
                changer(app, Etat::Telechargement { version: version.into(), pct });
            }
        }
    }
    sortie.flush().map_err(|e| e.to_string())?;
    drop(sortie);

    let obtenu: String = h.finalize().iter().map(|b| format!("{b:02x}")).collect();
    if obtenu != attendu {
        let _ = fs::remove_file(&partiel);
        return Err(format!("empreinte différente ({obtenu}), fichier rejeté"));
    }
    fs::rename(&partiel, &chemin).map_err(|e| e.to_string())?;
    journal(&format!("téléchargé et vérifié : {nom_fichier} ({recu} octets)"));
    Ok(chemin)
}
