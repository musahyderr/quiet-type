//! Quiet Type: switch to the speech model that suits the chosen language.
//!
//! Picking Hindi or Urdu switches to Whisper (Parakeet cannot write those
//! scripts); picking English switches back to Parakeet, which is faster. "Auto" and other languages leave the current model alone. Only
//! models that are already downloaded are used, so this never starts a download.

use std::sync::Arc;

use log::{info, warn};
use tauri::{AppHandle, Manager};

use crate::managers::model::ModelManager;
use crate::settings;

/// Catalog ids of the models to try for a language, best first.
pub(crate) fn preferred_models(language: &str) -> &'static [&'static str] {
    match language {
        "hi" | "ur" => &["whisper-small"],
        "en" => &["parakeet-tdt-0.6b-v3"],
        _ => &[],
    }
}

/// Registry ids (what the model manager and settings use) of the preferred
/// models for `language` that Quiet Type offers.
fn preferred_registry_ids(language: &str) -> Vec<String> {
    preferred_models(language)
        .iter()
        .filter_map(|id| crate::catalog::registry_id(id))
        .collect()
}

/// The first preferred model for `language` that is downloaded.
fn downloaded_model_for(app: &AppHandle, language: &str) -> Option<String> {
    let models = app.state::<Arc<ModelManager>>();
    preferred_registry_ids(language)
        .into_iter()
        .find(|id| models.get_model_info(id).is_some_and(|m| m.is_downloaded))
}

/// Called after the language changes (settings window or tray). Loads in the
/// background so the language menu never waits for a model.
pub fn switch_for_language(app: &AppHandle, language: &str) {
    let Some(model_id) = downloaded_model_for(app, language) else {
        if !preferred_models(language).is_empty() {
            info!(
                "quiet type: no downloaded model suited to '{language}'; keeping the current one"
            );
        }
        return;
    };
    if settings::get_settings(app).selected_model == model_id {
        return;
    }
    let app = app.clone();
    let language = language.to_string();
    std::thread::spawn(move || {
        match crate::commands::models::switch_active_model(&app, &model_id) {
            Ok(()) => info!("quiet type: switched to {model_id} for '{language}'"),
            Err(e) => warn!("quiet type: could not switch to {model_id} for '{language}': {e}"),
        }
    });
}

#[cfg(test)]
mod tests {
    use super::{preferred_models, preferred_registry_ids};

    #[test]
    fn hindi_and_urdu_prefer_whisper_small() {
        assert_eq!(preferred_models("hi")[0], "whisper-small");
        assert_eq!(preferred_models("ur")[0], "whisper-small");
    }

    #[test]
    fn english_prefers_parakeet() {
        assert!(preferred_models("en")[0].starts_with("parakeet"));
    }

    #[test]
    fn auto_and_other_languages_do_not_switch() {
        assert!(preferred_models("auto").is_empty());
        assert!(preferred_models("fr").is_empty());
    }

    #[test]
    fn every_preferred_model_is_offered() {
        for language in ["hi", "ur", "en"] {
            assert_eq!(
                preferred_registry_ids(language).len(),
                preferred_models(language).len(),
                "{language}"
            );
        }
    }
}
