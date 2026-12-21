import { useEffect, useState } from 'react';
import { SupportedLanguage, getSavedLanguage, LANGUAGE_CHANGE_EVENT } from '../utils/i18n';

/** Current app language, live-updating when the user switches language. */
export function useSavedLanguage(): SupportedLanguage {
  const [language, setLanguage] = useState<SupportedLanguage>(() => {
    try { return getSavedLanguage(); } catch { return 'en'; }
  });
  useEffect(() => {
    const onLang = () => { try { setLanguage(getSavedLanguage()); } catch { /* ignore */ } };
    window.addEventListener(LANGUAGE_CHANGE_EVENT, onLang);
    return () => window.removeEventListener(LANGUAGE_CHANGE_EVENT, onLang);
  }, []);
  return language;
}
