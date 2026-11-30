//! Language resolution. The frontend owns the preference (localStorage, via `settings.ts`)
//! and passes it here; no separate config file is needed.

use serde::Deserialize;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LanguagePrefs {
    pub use_system: bool,
    pub selected: String,
}

/// Map a BCP-47 locale (e.g. `zh-CN`, `ja_JP`) onto one of the bundled dictionaries.
fn dictionary(locale: &str) -> &'static str {
    let locale = locale.replace('-', "_").to_lowercase();
    if locale.starts_with("zh") {
        "zh-CN"
    } else if locale.starts_with("ja") || locale.starts_with("jp") {
        "ja-JP"
    } else if locale.starts_with("es") {
        "es-ES"
    } else {
        "en-US"
    }
}

/// Only consult the system locale when the user asked for it; otherwise use the
/// language chosen in Settings.
#[tauri::command]
pub fn resolve_language(prefs: LanguagePrefs) -> String {
    if prefs.use_system {
        sys_locale::get_locale()
            .map(|locale| dictionary(&locale).to_owned())
            .unwrap_or_else(|| "en-US".to_owned())
    } else {
        dictionary(&prefs.selected).to_owned()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_locales_to_dictionaries() {
        assert_eq!(dictionary("zh-CN"), "zh-CN");
        assert_eq!(dictionary("ja-JP"), "ja-JP");
        assert_eq!(dictionary("es-ES"), "es-ES");
        assert_eq!(dictionary("en-US"), "en-US");
        assert_eq!(dictionary("fr-FR"), "en-US");
    }

    #[test]
    fn respects_the_system_language_setting() {
        let manual = LanguagePrefs {
            use_system: false,
            selected: "es-ES".into(),
        };
        assert_eq!(resolve_language(manual), "es-ES");

        let system = LanguagePrefs {
            use_system: true,
            selected: "es-ES".into(),
        };
        let expected = sys_locale::get_locale()
            .map(|l| dictionary(&l).to_owned())
            .unwrap_or_else(|| "en-US".to_owned());
        assert_eq!(resolve_language(system), expected);
    }
}
