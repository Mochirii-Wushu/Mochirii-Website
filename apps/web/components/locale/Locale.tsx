"use client";

import { hostedReview } from "@/lib/public-urls";
import { useEffect, useSyncExternalStore } from "react";

const languages = {
  en: "English", "zh-Hans": "简体中文", "zh-Hant": "繁體中文", ja: "日本語", ko: "한국어",
  vi: "Tiếng Việt", th: "ไทย", ms: "Bahasa Melayu", de: "Deutsch", es: "Español",
  fr: "Français", "pt-BR": "Português (BR)", ru: "Русский",
};
type Locale = keyof typeof languages;
type Words = ReadonlyMap<string, string>;
const key = "mochirii.language";
const english = { locale: "en" as Locale, words: new Map() as Words };
const listeners = new Set<() => void>();
let current = english;
let revision = 0;
let explicit: Locale | undefined;

function match(tag: string | null): Locale | undefined {
  if (!tag) return;
  const id = tag.toLowerCase();
  if (/^zh(?:-|$)/.test(id)) return /^zh-(hant|tw|hk|mo)(-|$)/.test(id) ? "zh-Hant" : "zh-Hans";
  return (Object.keys(languages) as Locale[]).find(code => code.split("-")[0] === id.split("-")[0]);
}

function canLocalizeUrl(path: string) {
  if (hostedReview && (path === "/social" || path === "/forums")) return true;
  return !/^\/(auth|api|oauth|forums|social|spinner)(\/|$)/.test(path);
}

async function apply(locale: Locale) {
  const version = ++revision;
  let next = english;
  if (locale !== "en") {
    try {
      const { dictionary } = await import("./dictionary");
      next = { locale, words: dictionary(locale) };
    } catch {
      // Keep English available if the optional language bundle is offline.
    }
  }
  if (version !== revision) return;
  current = next;
  document.documentElement.lang = next.locale;
  for (const notify of listeners) notify();
}

function sync() {
  const url = new URL(location.href);
  const deepLink = canLocalizeUrl(url.pathname) ? match(url.searchParams.get("lang")) : undefined;
  try { explicit ??= match(localStorage.getItem(key)); } catch { /* Session-only preference. */ }
  void apply(deepLink ?? explicit ?? navigator.languages.map(match).find(Boolean) ?? "en");
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => { listeners.delete(notify); };
}

export function useLanguage() {
  const { locale, words } = useSyncExternalStore(subscribe, () => current, () => english);
  return { locale, t: (text: string) => words.get(text) ?? text };
}

export function Phrase({ id }: { id: string }) {
  const { locale, t } = useLanguage();
  const text = t(id);
  return locale === "en" ? text : <span lang={text === id ? "en" : locale}>{text}</span>;
}

const hydrated = () => true;
const prerender = () => false;

export function LanguageControl({ mobile = false, path }: { mobile?: boolean; path?: string }) {
  const { locale, t } = useLanguage();
  const ready = useSyncExternalStore(subscribe, hydrated, prerender);
  useEffect(() => {
    if (mobile) return;
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, [path, mobile]);

  function choose(code: Locale) {
    const url = new URL(location.href);
    if (canLocalizeUrl(url.pathname)) {
      // Make the preceding language explicit so Back also restores the first choice.
      if (!url.searchParams.has("lang")) {
        url.searchParams.set("lang", locale);
        history.replaceState(null, "", url);
      }
      url.searchParams.set("lang", code);
      history.pushState(null, "", url);
    }
    explicit = code;
    try { localStorage.setItem(key, code); } catch { /* Storage can be disabled. */ }
    void apply(code);
  }

  // Reserve the same space until browser preferences and history are available.
  if (!ready) return <span className="guild-language" aria-hidden="true">EN</span>;
  return (
    <label className="guild-language">
      <span aria-hidden="true">{mobile ? t("Language") : locale.toUpperCase()}</span>
      <select aria-label={t("Language")} value={locale} title={languages[locale]}
        onChange={event => choose(event.target.value as Locale)}>
        {Object.entries(languages).map(([code, name]) => <option lang={code} value={code} key={code}>{name}</option>)}
      </select>
    </label>
  );
}

export function LanguageNotice() {
  const { locale, t } = useLanguage();
  return locale === "en" ? null : <p className="guild-language-note container" lang={locale}>{t("English fallback")}</p>;
}
