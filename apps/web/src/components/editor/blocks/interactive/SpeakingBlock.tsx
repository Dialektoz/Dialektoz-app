'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Lightbulb, Mic, Play, Plus, Square, Trash2, Turtle, Volume2 } from 'lucide-react';
import { defineBlock } from '../types';
import { UploadDropzone } from '../../UploadDropzone';

/**
 * "Record and compare" speaking practice. The student hears a model phrase,
 * records themselves and plays both back. The recording only lives in this
 * component's memory: it is never uploaded or stored. An automatic scorer can
 * later take the same Blob without changing the stored block data.
 */
interface Phrase {
  text: string;
  /** Short pronunciation hint, in Spanish. */
  tip?: string;
  /** Teacher's recording. Without it the device's own English voice reads the phrase. */
  audioUrl?: string;
}
export interface SpeakingData {
  prompt?: string;
  phrases: Phrase[];
}

const LANG = 'en-US';
const NORMAL_RATE = 0.95;
const SLOW_RATE = 0.65;
const MAX_RECORDING_MS = 15_000;

const emptyPhrase = (): Phrase => ({ text: '', tip: '', audioUrl: '' });
const inputClass = 'w-full bg-background border border-border rounded-lg px-3 py-2 text-sm outline-none focus:border-primary';

export const SpeakingBlock = defineBlock<SpeakingData>({
  type: 'speaking',
  label: 'Speaking (grabar y comparar)',
  description: 'El alumno escucha, se graba y compara',
  icon: Mic,
  category: 'interactive',
  keywords: ['speaking', 'hablar', 'pronunciación', 'grabar', 'voz', 'micrófono'],
  createDefault: () => ({ prompt: 'Escucha, repite y compara.', phrases: [emptyPhrase()] }),
  Editor: ({ data, onChange }) => {
    const phrases = data.phrases ?? [];
    const setPhrase = (i: number, patch: Partial<Phrase>) =>
      onChange({ ...data, phrases: phrases.map((p, idx) => (idx === i ? { ...p, ...patch } : p)) });
    return (
      <div className="rounded-2xl border border-primary/30 bg-primary/5 p-5 space-y-4">
        <div className="flex items-center gap-2 text-primary font-bold text-xs uppercase tracking-wide">
          <Mic className="w-4 h-4" /> Speaking
        </div>
        <input value={data.prompt ?? ''} onChange={(e) => onChange({ ...data, prompt: e.target.value })} placeholder="Instrucción (opcional)" className={inputClass} />
        {phrases.map((p, i) => (
          <div key={i} className="rounded-xl border border-border bg-background/60 p-3 space-y-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-muted-foreground w-5">{i + 1}</span>
              <input value={p.text} onChange={(e) => setPhrase(i, { text: e.target.value })} placeholder="Frase en inglés" className={inputClass} />
              <button
                type="button"
                aria-label={`Eliminar frase ${i + 1}`}
                onClick={() => phrases.length > 1 && onChange({ ...data, phrases: phrases.filter((_, idx) => idx !== i) })}
                className="text-muted-foreground hover:text-destructive cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
            <input value={p.tip ?? ''} onChange={(e) => setPhrase(i, { tip: e.target.value })} placeholder="Consejo de pronunciación (opcional)" className={inputClass} />
            {p.audioUrl ? (
              <div className="flex items-center gap-2">
                <audio controls src={p.audioUrl} className="flex-1 min-w-0" />
                <button type="button" onClick={() => setPhrase(i, { audioUrl: '' })} className="text-xs text-muted-foreground hover:text-destructive cursor-pointer">
                  Quitar
                </button>
              </div>
            ) : (
              <UploadDropzone accept="audio/*" label="Audio del profesor (opcional). Sin él se usa la voz del dispositivo" onUploaded={(url) => setPhrase(i, { audioUrl: url })} />
            )}
          </div>
        ))}
        <button type="button" onClick={() => onChange({ ...data, phrases: [...phrases, emptyPhrase()] })} className="text-xs flex items-center gap-1 text-primary font-semibold cursor-pointer">
          <Plus className="w-3.5 h-3.5" /> Añadir frase
        </button>
      </div>
    );
  },
  Renderer: ({ data }) => <SpeakingPractice data={data} />,
});

function SpeakingPractice({ data }: { data: SpeakingData }) {
  const phrases = (data.phrases ?? []).filter((p) => p.text?.trim());
  const [index, setIndex] = useState(0);
  if (phrases.length === 0) return null;
  const current = Math.min(index, phrases.length - 1);

  return (
    <div className="my-6 rounded-2xl border border-border bg-card p-4 sm:p-6">
      {data.prompt && <p className="text-sm text-muted-foreground mb-4">{data.prompt}</p>}
      {/* Keyed by position: changing phrase discards the recording and releases the microphone. */}
      <PhraseCard key={current} phrase={phrases[current]} />
      {phrases.length > 1 && (
        <div className="mt-5 flex items-center justify-between gap-3">
          <button type="button" onClick={() => setIndex(current - 1)} disabled={current === 0} className="flex items-center gap-1 text-sm font-semibold text-muted-foreground hover:text-foreground disabled:opacity-30 cursor-pointer">
            <ChevronLeft className="w-4 h-4" /> Anterior
          </button>
          <span className="text-xs text-muted-foreground">
            {current + 1} de {phrases.length}
          </span>
          <button type="button" onClick={() => setIndex(current + 1)} disabled={current === phrases.length - 1} className="flex items-center gap-1 text-sm font-semibold text-muted-foreground hover:text-foreground disabled:opacity-30 cursor-pointer">
            Siguiente <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
      <p className="mt-4 text-xs text-muted-foreground text-center">Tu grabación se queda en tu dispositivo: no se sube ni se guarda.</p>
    </div>
  );
}

function PhraseCard({ phrase }: { phrase: Phrase }) {
  const { recording, recordingUrl, error, start, stop } = useRecorder();
  const modelRef = useRef<HTMLAudioElement>(null);

  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  const playModel = (rate: number) => {
    if (phrase.audioUrl && modelRef.current) {
      modelRef.current.currentTime = 0;
      modelRef.current.playbackRate = rate;
      void modelRef.current.play();
      return;
    }
    const synth = window.speechSynthesis;
    if (!synth) return;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(phrase.text);
    utterance.lang = LANG;
    utterance.rate = rate;
    // Prefer a voice installed on the device over an online one.
    const voice = synth.getVoices().find((v) => v.lang.replace('_', '-') === LANG && v.localService);
    if (voice) utterance.voice = voice;
    synth.speak(utterance);
  };

  const chip = 'flex items-center gap-2 rounded-full border border-border px-4 py-2 text-sm font-semibold hover:border-primary hover:text-primary transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default';

  return (
    <div className="text-center">
      <p lang="en" className="text-xl sm:text-2xl font-bold text-foreground">{phrase.text}</p>
      {phrase.tip && (
        <p className="mt-2 text-sm text-muted-foreground flex items-start justify-center gap-1.5">
          <Lightbulb className="w-4 h-4 shrink-0 text-primary" /> {phrase.tip}
        </p>
      )}
      {phrase.audioUrl && <audio ref={modelRef} src={phrase.audioUrl} preload="none" />}

      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <button type="button" onClick={() => playModel(NORMAL_RATE)} disabled={recording} className={chip}>
          <Volume2 className="w-4 h-4" /> Escuchar
        </button>
        <button type="button" onClick={() => playModel(SLOW_RATE)} disabled={recording} className={chip}>
          <Turtle className="w-4 h-4" /> Lento
        </button>
      </div>

      <div className="mt-4 flex justify-center">
        <button
          type="button"
          onClick={recording ? stop : start}
          className={`flex items-center gap-2 rounded-full px-6 py-3 font-bold transition-colors cursor-pointer ${recording ? 'bg-destructive text-white animate-pulse' : 'bg-primary text-primary-foreground hover:opacity-90'}`}
        >
          {recording ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          {recording ? 'Parar' : recordingUrl ? 'Grabar otra vez' : 'Grabar'}
        </button>
      </div>

      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}

      {recordingUrl && !recording && (
        <div className="mt-4 space-y-2">
          <p className="text-sm font-semibold flex items-center justify-center gap-1.5">
            <Play className="w-4 h-4 text-primary" /> Tu grabación
          </p>
          <audio controls src={recordingUrl} className="w-full max-w-sm mx-auto" />
          <p className="text-xs text-muted-foreground">Compárala con el modelo. Si suena distinto, repite.</p>
        </div>
      )}
    </div>
  );
}

function useRecorder() {
  const [recording, setRecording] = useState(false);
  const [recordingUrl, setRecordingUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const urlRef = useRef<string | null>(null);
  const mountedRef = useRef(true);
  const startingRef = useRef(false);

  const stop = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stop();
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    };
  }, []);

  const start = async () => {
    if (startingRef.current) return;
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Este navegador no permite grabar. Abre la página en Chrome o Safari.');
      return;
    }
    startingRef.current = true;
    window.speechSynthesis?.cancel();
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // The permission prompt can outlive the card (the student moved to another phrase).
      if (!mountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const active = stream;
      const recorder = new MediaRecorder(active);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => chunks.push(e.data);
      recorder.onstop = () => {
        active.getTracks().forEach((t) => t.stop());
        if (!mountedRef.current) return;
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        urlRef.current = URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType }));
        setRecordingUrl(urlRef.current);
        setRecording(false);
      };
      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      timerRef.current = setTimeout(stop, MAX_RECORDING_MS);
    } catch (e) {
      stream?.getTracks().forEach((t) => t.stop());
      const denied = e instanceof DOMException && e.name === 'NotAllowedError';
      if (mountedRef.current) {
        setError(denied ? 'No tenemos permiso para usar el micrófono. Actívalo en los ajustes del navegador y vuelve a intentarlo.' : 'No se pudo usar el micrófono. Revisa que haya uno conectado y que otra app no lo esté usando.');
      }
    } finally {
      startingRef.current = false;
    }
  };

  return { recording, recordingUrl, error, start, stop };
}
