/** Riconoscimento vocale del browser (su Chrome Android usa i server Google: serve la rete). */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Recognition = any;

const Ctor: (new () => Recognition) | undefined =
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;

export const speechSupported = Boolean(Ctor);

export interface Listening {
  /** Le alternative proposte per la frase detta (fino a 3). */
  result: Promise<string[]>;
  stop: () => void;
}

export function listen(onInterim: (text: string) => void): Listening {
  const rec: Recognition = new Ctor!();
  rec.lang = 'it-IT';
  rec.interimResults = true;
  rec.maxAlternatives = 3;
  rec.continuous = false;

  const result = new Promise<string[]>((resolve, reject) => {
    let finals: string[] = [];
    rec.onresult = (ev: Recognition) => {
      const res = ev.results[ev.results.length - 1];
      if (res.isFinal) {
        finals = Array.from(res as ArrayLike<{ transcript: string }>, (a) => a.transcript.trim()).filter(Boolean);
        onInterim(finals[0] ?? '');
      } else {
        onInterim(res[0].transcript);
      }
    };
    rec.onerror = (ev: Recognition) => {
      if (ev.error === 'no-speech' || ev.error === 'aborted') resolve([]);
      else reject(new Error(ev.error === 'not-allowed' ? 'Permesso microfono negato' : `Errore microfono: ${ev.error}`));
    };
    rec.onend = () => resolve(finals);
  });

  rec.start();
  return { result, stop: () => rec.stop() };
}
