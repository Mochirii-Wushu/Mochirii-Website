"use client";

import { useEffect, useState } from "react";
import { useLanguage } from "@/components/locale/Locale";

const locales = ["zh-Hans", "zh-Hant", "ja", "ko", "vi", "th", "ms", "de", "es", "fr", "pt-BR", "ru"];
const labels: Record<string, string> = {
  "sign-in": "Sign-in security",
  "unique-password": "Use a different password for each account",
  "reuse-password": "Reuse the same password",
  "recovery": "Account recovery",
  "private-codes": "Keep recovery codes private",
  "send-codes": "Send recovery codes in chat",
  "privacy": "Profile privacy",
  "choose-sharing": "Review who can see your profile before sharing",
  "share-everything": "Share everything without checking",
  "sessions": "Shared devices",
  "sign-out": "Sign out after use",
  "close-tab": "Only close the tab",
  "Optional checks": "Optional. No account linking or data sharing required.",
  "Safer choice": "Which is safer?",
  "Up to": "Remaining · up to"
};

export function useMemberWords() {
  const { locale, t } = useLanguage();
  const [dictionary, setDictionary] = useState<ReadonlyMap<string, readonly string[]>>();
  useEffect(() => {
    if (locale !== "en" && !dictionary) {
      void import("./member-translations").then(({ translations }) => setDictionary(translations)).catch(() => {});
    }
  }, [locale, dictionary]);
  const column = locales.indexOf(locale);
  return (text: string) => dictionary?.get(text)?.[column] ?? (Object.hasOwn(labels, text) ? labels[text] : t(text));
}
