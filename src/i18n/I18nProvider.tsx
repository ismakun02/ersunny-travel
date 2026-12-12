import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { dictionaries as baseDictionaries } from "./dictionaries";
import type { Dict } from "./dictionaries";
import { sectionDicts } from "./sectionDicts";
import {
  DEFAULT_LOCALE,
  isLocale,
  LOCALE_STORAGE_KEY,
  LOCALES,
  type Locale,
} from "./locales";

/** Merge on each lookup so HMR always picks up the latest dict modules. */
function dictFor(locale: Locale): Dict {
  return {
    ...baseDictionaries.en,
    ...sectionDicts.en,
    ...sectionDicts[locale],
    ...baseDictionaries[locale],
  };
}

type I18nContextValue = {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
  locales: typeof LOCALES;
};

const I18nContext = createContext<I18nContextValue | null>(null);

function readStoredLocale(): Locale {
  try {
    const raw = localStorage.getItem(LOCALE_STORAGE_KEY);
    if (raw && isLocale(raw)) return raw;
  } catch {
    /* ignore */
  }
  return DEFAULT_LOCALE;
}

function translate(
  locale: Locale,
  key: string,
  vars?: Record<string, string | number>,
): string {
  const dict = dictFor(locale);
  const fallback = dictFor("en");
  let text = dict[key] ?? fallback[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      text = text.replaceAll(`{${k}}`, String(v));
    }
  }
  return text;
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() =>
    typeof window === "undefined" ? DEFAULT_LOCALE : readStoredLocale(),
  );

  function setLocale(next: Locale) {
    setLocaleState(next);
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, next);
    } catch {
      /* ignore */
    }
  }

  useEffect(() => {
    document.documentElement.lang = locale === "zh" ? "zh-CN" : locale;
  }, [locale]);

  // Native HTML5 bubbles follow the browser UI language (e.g. Spanish
  // "Completa este campo" even when the site is English). Override them
  // with messages from the active page locale.
  useEffect(() => {
    function isField(
      target: EventTarget | null,
    ): target is HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement {
      return (
        target instanceof HTMLInputElement ||
        target instanceof HTMLSelectElement ||
        target instanceof HTMLTextAreaElement
      );
    }

    function messageFor(field: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement) {
      const { validity } = field;
      if (validity.valueMissing) return translate(locale, "validation.required");
      if (validity.typeMismatch) {
        if (field instanceof HTMLInputElement) {
          if (field.type === "email") return translate(locale, "validation.email");
          if (field.type === "url") return translate(locale, "validation.url");
          if (field.type === "tel") return translate(locale, "validation.tel");
        }
        return translate(locale, "validation.required");
      }
      if (validity.badInput) return translate(locale, "validation.number");
      if (validity.rangeUnderflow) {
        return translate(locale, "validation.min", {
          min: field.getAttribute("min") ?? "",
        });
      }
      if (validity.rangeOverflow) {
        return translate(locale, "validation.max", {
          max: field.getAttribute("max") ?? "",
        });
      }
      if (validity.patternMismatch) return translate(locale, "validation.pattern");
      return "";
    }

    function onInvalid(event: Event) {
      if (!isField(event.target)) return;
      const field = event.target;
      field.setCustomValidity("");
      const message = messageFor(field);
      if (message) field.setCustomValidity(message);
    }

    function clearCustom(event: Event) {
      if (!isField(event.target)) return;
      event.target.setCustomValidity("");
    }

    document.addEventListener("invalid", onInvalid, true);
    document.addEventListener("input", clearCustom, true);
    document.addEventListener("change", clearCustom, true);
    return () => {
      document.removeEventListener("invalid", onInvalid, true);
      document.removeEventListener("input", clearCustom, true);
      document.removeEventListener("change", clearCustom, true);
    };
  }, [locale]);

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      t: (key, vars) => translate(locale, key, vars),
      locales: LOCALES,
    }),
    [locale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error("useI18n must be used within I18nProvider");
  }
  return ctx;
}
