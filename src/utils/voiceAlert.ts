import { Language } from '../engine/riskEngine';

const SPEECH_LANG_MAP: Record<Language, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  mr: 'mr-IN',
};

function hasNativeAndroidTts(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.KavachAndroidBridge?.speak === 'function'
  );
}

export function isSpeechSupported(): boolean {
  if (hasNativeAndroidTts()) return true;
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance !== 'undefined'
  );
}

export function stopVoiceAlert(): void {
  if (
    typeof window !== 'undefined' &&
    typeof window.KavachAndroidBridge?.stopSpeaking === 'function'
  ) {
    try {
      window.KavachAndroidBridge.stopSpeaking();
    } catch {
      // ignore native bridge cancel errors
    }
    return;
  }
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
  if (!text.trim()) return false;

  // Prefer native Android TextToSpeech when running inside KavachPay Android WebView
  if (hasNativeAndroidTts()) {
    try {
      window.KavachAndroidBridge!.speak(text, lang);
      return true;
    } catch {
      // fall through to browser speechSynthesis
    }
  }

  if (
    typeof window === 'undefined' ||
    !('speechSynthesis' in window) ||
    typeof window.SpeechSynthesisUtterance === 'undefined'
  ) {
    return false;
  }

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
