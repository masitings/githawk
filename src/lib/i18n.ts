import { useSyncExternalStore } from "react";
import enUS from "../../language/en-US.json";
import zhCN from "../../language/zh-CN.json";
import jaJP from "../../language/ja-JP.json";
import esES from "../../language/es-ES.json";

export const LANGUAGES = [
  { id: "en-US", label: "English" },
  { id: "zh-CN", label: "简体中文" },
  { id: "ja-JP", label: "日本語" },
  { id: "es-ES", label: "Español" },
] as const;

export type Language = (typeof LANGUAGES)[number]["id"];

const DICTS: Record<Language, Record<string, string>> = {
  "en-US": enUS as Record<string, string>,
  "zh-CN": zhCN as Record<string, string>,
  "ja-JP": jaJP as Record<string, string>,
  "es-ES": esES as Record<string, string>,
};

/** Settings saved before the locale files were renamed still use the old ids. */
const LEGACY: Record<string, Language> = {
  en_US: "en-US",
  zh_CN: "zh-CN",
  jp_JP: "ja-JP",
  es_ES: "es-ES",
};

export const normalizeLanguage = (lang: string): Language => (LEGACY[lang] ?? lang) as Language;

const KEY = "githawk.language";

function fromLocale(locale: string): Language {
  const l = locale.toLowerCase();
  if (l.startsWith("zh")) return "zh-CN";
  if (l.startsWith("ja") || l.startsWith("jp")) return "ja-JP";
  if (l.startsWith("es")) return "es-ES";
  return "en-US";
}

function detect(): Language {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved) {
      const id = normalizeLanguage(saved);
      if (id in DICTS) return id;
    }
  } catch {
    /* storage unavailable */
  }
  return fromLocale(navigator.language || "");
}

export type LanguagePrefs = { useSystem: boolean; selected: Language };

let current = detect();
let prefs: LanguagePrefs = { useSystem: true, selected: current };
let generation = 0;
const listeners = new Set<() => void>();

export const getLanguage = () => current;
export const getLanguagePrefs = () => prefs;
export const languageLabel = (lang: Language) => LANGUAGES.find((l) => l.id === lang)?.label ?? lang;

function apply(lang: Language) {
  const id = normalizeLanguage(lang);
  if (!(id in DICTS) || id === current) return;
  current = id;
  listeners.forEach((l) => l());
}

/** Called by settings.ts whenever the language preference changes. */
export function setLanguagePrefs(next: LanguagePrefs): number {
  const selected = normalizeLanguage(next.selected);
  prefs = { ...next, selected };
  const token = ++generation;
  if (!next.useSystem) apply(selected);
  return token;
}

/** Directly switch the active language (mainly for manual selection). */
export const setLanguage = (lang: Language) => apply(lang);

/** Applies the language resolved by the backend, ignoring stale responses. */
export function setResolvedLanguage(lang: Language, token: number) {
  if (token === generation && prefs.useSystem) apply(lang);
}

/** Translate a source string. `{name}` placeholders are replaced with `vars.name`. */
export function t(key: string, vars?: Record<string, string | number>): string {
  const raw = DICTS[current][key] ?? DICTS["en-US"][key] ?? key;
  return vars ? raw.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match)) : raw;
}

/** Subscribe a component to language changes; returns the same stable `t` function. */
export function useT() {
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    getLanguage,
    getLanguage,
  );
  return t;
}
