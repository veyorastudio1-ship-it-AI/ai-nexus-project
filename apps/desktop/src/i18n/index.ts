import en from "./en";
import id from "./id";

export type Language = "en" | "id";
export type TranslationKey = keyof typeof en;

const dictionaries: Record<Language, Record<TranslationKey, string>> = {
  en,
  id,
};

export function translate(language: Language, key: TranslationKey): string {
  return dictionaries[language]?.[key] ?? dictionaries.en[key] ?? key;
}

export { en, id };
