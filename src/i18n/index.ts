import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import LanguageDetector from 'i18next-browser-languagedetector';

import en from './locales/en.json';
import ja from './locales/ja.json';
// don't want to use this?
// have a look at the Quick start guide
// for passing in lng and translations on init
export const resources = {
  en: {
    translation: en
  },
  ja: {
    translation: ja
  }
};

const languageDetector = new LanguageDetector();

void i18n
  .use(languageDetector)
  // pass the i18n instance to react-i18next.
  .use(initReactI18next)
  // init i18next
  // for all options read: https://www.i18next.com/overview/configuration-options
  .init({
    lng: 'en',
    detection: { caches: [], convertDetectedLanguage: (lng) => lng.split('-')[0] },
    fallbackLng: 'en',
    debug: import.meta.env.MODE === 'development',
    resources,
    interpolation: {
      escapeValue: false // not needed for react as it escapes by default
    }
  });

export const applyPreferredLanguage = async () => {
  await i18n.changeLanguage();
  document.documentElement.lang = i18n.resolvedLanguage ?? 'en';
  i18n.on('languageChanged', (lng) => {
    document.documentElement.lang = i18n.resolvedLanguage ?? 'en';
    languageDetector.cacheUserLanguage(lng, ['localStorage']);
  });
};

export type Locale = 'en' | 'ja' | string;

export default i18n;
