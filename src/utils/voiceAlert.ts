import { Language } from '../engine/riskEngine';

const SPEECH_LANG_MAP: Record<Language, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  mr: 'mr-IN',
};

export function isSpeechSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance !== 'undefined'
  );
}

export function stopVoiceAlert(): void {
  if (!isSpeechSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore speech cancel errors
  }
}

export function speakVoiceAlert(
  text: string,
  lang: Language,
  onEnd?: () => void,
): boolean {
  if (!isSpeechSupported() || !text.trim()) return false;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const targetLocale = SPEECH_LANG_MAP[lang] ?? 'en-IN';
    utterance.lang = targetLocale;
    utterance.rate = 0.96;

    const voices = window.speechSynthesis.getVoices();
    const exactMatch = voices.find(
      (v) => v.lang.toLowerCase() === targetLocale.toLowerCase(),
    );
    const prefixMatch = voices.find((v) =>
      v.lang.toLowerCase().startsWith(lang.toLowerCase()),
    );
    if (exactMatch) {
      utterance.voice = exactMatch;
    } else if (prefixMatch) {
      utterance.voice = prefixMatch;
    }

    utterance.onend = () => onEnd?.();
    utterance.onerror = () => onEnd?.();
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    onEnd?.();
    return false;
  }
}

export function getListenLabels(lang: Language): {
  listen: string;
  stop: string;
} {
  if (lang === 'hi') return { listen: 'सुनें', stop: 'रोकें' };
  if (lang === 'mr') return { listen: 'ऐका', stop: 'थांबवा' };
  return { listen: 'Listen', stop: 'Stop' };
}
