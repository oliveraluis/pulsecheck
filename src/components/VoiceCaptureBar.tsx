import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Mic, Square } from 'lucide-react';

interface VoiceCaptureBarProps {
  label?: string;
  hint?: string;
  busy?: boolean;
  onAudioCaptured: (payload: { audioBase64: string; mimeType: string; liveTranscript?: string }) => Promise<void>;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<{ 0?: { transcript?: string } }> }) => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('No se pudo leer el audio grabado.'));
    reader.readAsDataURL(blob);
  });
}

export const VoiceCaptureBar: React.FC<VoiceCaptureBarProps> = ({
  label = 'Dictar por voz con IA',
  hint = 'Pulsa para hablar en español (máx. 30 s)',
  busy = false,
  onAudioCaptured,
}) => {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState('');
  const [livePreview, setLivePreview] = useState('');

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const liveTranscriptRef = useRef('');
  const timerRef = useRef<number | null>(null);

  const cleanup = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => cleanup();
  }, []);

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      cleanup();
      setRecording(false);
    }
  };

  const startRecording = async () => {
    setError('');
    setLivePreview('');
    liveTranscriptRef.current = '';

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Tu navegador no soporta grabación de audio en este contexto. Escribe directamente en el campo.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const chosenMime =
        preferredTypes.find((t) => MediaRecorder.isTypeSupported?.(t)) || '';

      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        const capturedTranscript = liveTranscriptRef.current.trim();
        const mimeType = recorder.mimeType || chosenMime || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mimeType });
        cleanup();
        setRecording(false);
        setSeconds(0);

        if (blob.size < 256 && !capturedTranscript) {
          setError('No se detectó voz suficiente. Intenta hablar más cerca del micrófono.');
          return;
        }
        try {
          const audioBase64 = await blobToBase64(blob);
          await onAudioCaptured({
            audioBase64,
            mimeType,
            liveTranscript: capturedTranscript || undefined,
          });
        } catch (err) {
          setError(err instanceof Error ? err.message : 'No se pudo procesar el audio.');
        }
      };

      // Optional progressive browser Web Speech API hint (server Gemini still handles authoritative transcription)
      const win = window as unknown as {
        SpeechRecognition?: new () => SpeechRecognitionInstance;
        webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
      };
      const SR = win.SpeechRecognition || win.webkitSpeechRecognition;
      if (SR) {
        try {
          const sr = new SR();
          sr.lang = 'es-PE';
          sr.continuous = true;
          sr.interimResults = true;
          sr.onresult = (ev) => {
            const parts: string[] = [];
            for (let i = 0; i < ev.results.length; i += 1) {
              const t = ev.results[i]?.[0]?.transcript;
              if (t) parts.push(t);
            }
            const joined = parts.join(' ').trim();
            liveTranscriptRef.current = joined;
            setLivePreview(joined);
          };
          sr.onerror = () => {};
          sr.start();
          recognitionRef.current = sr;
        } catch {
          // Non-blocking: MediaRecorder + Gemini server transcription still runs
        }
      }

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setSeconds(0);

      timerRef.current = window.setInterval(() => {
        setSeconds((prev) => {
          if (prev + 1 >= 30) {
            stopRecording();
            return 30;
          }
          return prev + 1;
        });
      }, 1000);
    } catch {
      cleanup();
      setRecording(false);
      setError('Permiso de micrófono denegado o no disponible. Puedes escribir directamente.');
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] truncate">
            {recording ? 'Escuchando… habla con naturalidad' : label}
          </p>
          <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB] truncate">
            {recording
              ? livePreview || 'Audio efímero: no se almacena, solo se extrae el texto.'
              : hint}
          </p>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={recording ? stopRecording : startRecording}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition min-h-[44px] min-w-[44px] shrink-0 disabled:opacity-50 ${
            recording
              ? 'bg-[#DE350B] dark:bg-[#F87168] text-white dark:text-[#1D2125]'
              : 'bg-[#0052CC] dark:bg-[#579DFF] text-white dark:text-[#1D2125] hover:opacity-95'
          }`}
        >
          {busy ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Procesando…</span>
            </>
          ) : recording ? (
            <>
              <Square className="h-3.5 w-3.5 fill-current" />
              <span className="font-mono tabular-nums">Detener ({seconds}s)</span>
            </>
          ) : (
            <>
              <Mic className="h-4 w-4" />
              <span>Dictar</span>
            </>
          )}
        </button>
      </div>

      {error && (
        <p className="text-xs text-[#DE350B] dark:text-[#F87168]">{error}</p>
      )}
    </div>
  );
};
