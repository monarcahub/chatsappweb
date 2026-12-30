import { useState, useRef, useCallback, useEffect } from 'react';
import {
  MAX_AUDIO_DURATION_SECONDS,
  MAX_AUDIO_SIZE_BYTES,
  detectBestAudioRecordingFormat,
  formatAudioBytes,
  formatAudioSeconds,
  getAudioExtension,
  normalizeAudioMimeType,
} from '../utils/audioMedia';

export type AudioRecorderStatus =
  | 'idle'
  | 'requesting_permission'
  | 'recording'
  | 'paused'
  | 'preview'
  | 'uploading'
  | 'error';

export interface RecordedAudio {
  blob: Blob;
  previewUrl: string;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  sizeFormatted: string;
  durationSeconds: number;
  durationFormatted: string;
  fileName: string;
}

export interface UseAudioRecorderResult {
  status: AudioRecorderStatus;
  elapsedSeconds: number;
  elapsedFormatted: string;
  levels: number[];
  supportsPause: boolean;
  recordedAudio: RecordedAudio | null;
  errorMessage: string | null;
  isActive: boolean;
  startRecording: () => Promise<boolean>;
  pauseRecording: () => void;
  resumeRecording: () => void;
  stopToPreview: () => Promise<RecordedAudio | null>;
  finalizeForSend: () => Promise<RecordedAudio | null>;
  setUploading: (uploading: boolean) => void;
  setUploadError: (message: string | null) => void;
  cancelRecording: () => void;
}

const DEFAULT_LEVELS = [18, 22, 18, 26, 20, 24, 18, 22, 20, 18, 24, 20];

function mapMicErrorMessage(err: any): string {
  const name = String(err?.name || '');
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Permissão de microfone negada. Libere o acesso ao microfone nas configurações do navegador.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'Nenhum microfone foi encontrado neste dispositivo.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'O microfone está em uso por outro aplicativo ou indisponível no momento.';
  }
  if (name === 'OverconstrainedError') {
    return 'As configurações de áudio solicitadas não são suportadas pelo microfone.';
  }
  if (name === 'NotSupportedError' || name === 'SecurityError') {
    return 'Gravação de áudio não suportada neste navegador ou conexão (use HTTPS).';
  }
  return err?.message || 'Não foi possível iniciar a gravação de áudio.';
}

export function useAudioRecorder(resetKey?: string | null): UseAudioRecorderResult {
  const [status, setStatus] = useState<AudioRecorderStatus>('idle');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [levels, setLevels] = useState<number[]>(DEFAULT_LEVELS);
  const [recordedAudio, setRecordedAudio] = useState<RecordedAudio | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [supportsPause, setSupportsPause] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const previewUrlRef = useRef<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAtMsRef = useRef<number>(0);
  const accumulatedMsRef = useRef<number>(0);
  const formatRef = useRef(detectBestAudioRecordingFormat());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRafRef = useRef<number | null>(null);
  const pendingStopActionRef = useRef<'preview' | 'discard' | null>(null);
  const stopPromiseResolveRef = useRef<((audio: RecordedAudio | null) => void) | null>(null);
  const statusRef = useRef<AudioRecorderStatus>('idle');
  statusRef.current = status;

  const stopMeter = useCallback(() => {
    if (analyserRafRef.current !== null) {
      cancelAnimationFrame(analyserRafRef.current);
      analyserRafRef.current = null;
    }
    if (audioCtxRef.current) {
      try {
        void audioCtxRef.current.close();
      } catch {
        // Ignora erro ao fechar AudioContext
      }
      audioCtxRef.current = null;
    }
    setLevels(DEFAULT_LEVELS);
  }, []);

  const stopTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const releaseStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignora erro ao encerrar track
        }
      });
      streamRef.current = null;
    }
  }, []);

  const revokePreviewUrl = useCallback(() => {
    if (previewUrlRef.current) {
      try {
        URL.revokeObjectURL(previewUrlRef.current);
      } catch {
        // Ignora erro ao revogar URL
      }
      previewUrlRef.current = null;
    }
  }, []);

  const getCurrentDurationSeconds = useCallback((): number => {
    let totalMs = accumulatedMsRef.current;
    if (statusRef.current === 'recording' && startedAtMsRef.current > 0) {
      totalMs += Date.now() - startedAtMsRef.current;
    }
    return Math.max(0, totalMs / 1000);
  }, []);

  const startTimer = useCallback(() => {
    stopTimer();
    timerRef.current = setInterval(() => {
      const secs = getCurrentDurationSeconds();
      setElapsedSeconds(secs);
      if (secs >= MAX_AUDIO_DURATION_SECONDS) {
        // Para automaticamente no limite máximo para evitar arquivos gigantes
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          pendingStopActionRef.current = 'preview';
          try {
            mediaRecorderRef.current.stop();
          } catch {
            // Ignora
          }
        }
      }
    }, 200);
  }, [getCurrentDurationSeconds, stopTimer]);

  const startMeter = useCallback((stream: MediaStream) => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.72;
      source.connect(analyser);
      audioCtxRef.current = ctx;

      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (statusRef.current !== 'recording') return;
        analyser.getByteFrequencyData(dataArray);
        const bars: number[] = [];
        const bucketCount = 12;
        const step = Math.max(1, Math.floor(dataArray.length / bucketCount));
        for (let i = 0; i < bucketCount; i++) {
          const val = dataArray[Math.min(i * step, dataArray.length - 1)] || 0;
          bars.push(Math.max(15, Math.min(100, Math.round((val / 255) * 100))));
        }
        setLevels(bars);
        analyserRafRef.current = requestAnimationFrame(tick);
      };
      analyserRafRef.current = requestAnimationFrame(tick);
    } catch {
      // Medidor visual é opcional; gravação continua normalmente sem Web Audio
    }
  }, []);

  const buildRecordedAudio = useCallback(
    (chunks: Blob[], durationSec: number): RecordedAudio | null => {
      if (!chunks || chunks.length === 0) return null;
      const detected = formatRef.current;
      const rawMime =
        chunks[0]?.type ||
        detected.mimeType ||
        detected.normalizedMimeType ||
        'audio/webm';
      const normalizedMime = normalizeAudioMimeType(rawMime);
      const extension = getAudioExtension(normalizedMime);
      const blob = new Blob(chunks, { type: normalizedMime });
      if (blob.size <= 0) return null;

      revokePreviewUrl();
      const previewUrl = URL.createObjectURL(blob);
      previewUrlRef.current = previewUrl;
      const roundedDuration = Math.max(1, Math.round(durationSec));
      return {
        blob,
        previewUrl,
        mimeType: normalizedMime,
        extension,
        sizeBytes: blob.size,
        sizeFormatted: formatAudioBytes(blob.size),
        durationSeconds: roundedDuration,
        durationFormatted: formatAudioSeconds(roundedDuration),
        fileName: `audio-${Date.now()}.${extension}`,
      };
    },
    [revokePreviewUrl]
  );

  const cancelRecording = useCallback(() => {
    stopTimer();
    stopMeter();
    pendingStopActionRef.current = 'discard';

    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        // Ignora
      }
    }
    mediaRecorderRef.current = null;
    releaseStream();
    revokePreviewUrl();
    chunksRef.current = [];
    accumulatedMsRef.current = 0;
    startedAtMsRef.current = 0;

    if (stopPromiseResolveRef.current) {
      stopPromiseResolveRef.current(null);
      stopPromiseResolveRef.current = null;
    }

    setRecordedAudio(null);
    setElapsedSeconds(0);
    setErrorMessage(null);
    setStatus('idle');
  }, [releaseStream, revokePreviewUrl, stopMeter, stopTimer]);

  const startRecording = useCallback(async (): Promise<boolean> => {
    if (
      typeof window === 'undefined' ||
      !navigator?.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setErrorMessage(
        'Gravação de áudio não é suportada neste navegador. Use um navegador atualizado em HTTPS ou envie um arquivo de áudio.'
      );
      setStatus('error');
      return false;
    }

    if (window.isSecureContext === false) {
      setErrorMessage(
        'A gravação de áudio exige conexão segura (HTTPS) para acessar o microfone.'
      );
      setStatus('error');
      return false;
    }

    cancelRecording();
    setStatus('requesting_permission');
    setErrorMessage(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      streamRef.current = stream;
      const chosenFormat = detectBestAudioRecordingFormat();
      formatRef.current = chosenFormat;

      const options: MediaRecorderOptions = {};
      if (chosenFormat.mimeType) {
        options.mimeType = chosenFormat.mimeType;
      }

      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(stream, options);
      } catch {
        // Fallback para formato padrão do navegador se opção específica falhar
        recorder = new MediaRecorder(stream);
      }

      setSupportsPause(
        typeof recorder.pause === 'function' && typeof recorder.resume === 'function'
      );

      chunksRef.current = [];
      accumulatedMsRef.current = 0;
      startedAtMsRef.current = Date.now();
      pendingStopActionRef.current = null;

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onerror = () => {
        stopTimer();
        stopMeter();
        releaseStream();
        setErrorMessage('Ocorreu um erro durante a gravação do áudio.');
        setStatus('error');
        if (stopPromiseResolveRef.current) {
          stopPromiseResolveRef.current(null);
          stopPromiseResolveRef.current = null;
        }
      };

      recorder.onstop = () => {
        const finalDuration = getCurrentDurationSeconds();
        stopTimer();
        stopMeter();
        releaseStream();

        const action = pendingStopActionRef.current;
        pendingStopActionRef.current = null;
        mediaRecorderRef.current = null;

        if (action === 'discard') {
          chunksRef.current = [];
          if (stopPromiseResolveRef.current) {
            stopPromiseResolveRef.current(null);
            stopPromiseResolveRef.current = null;
          }
          return;
        }

        const audio = buildRecordedAudio(chunksRef.current, finalDuration);
        chunksRef.current = [];

        if (!audio) {
          setErrorMessage('Nenhum áudio foi capturado. Tente gravar novamente.');
          setStatus('error');
          if (stopPromiseResolveRef.current) {
            stopPromiseResolveRef.current(null);
            stopPromiseResolveRef.current = null;
          }
          return;
        }

        if (audio.sizeBytes > MAX_AUDIO_SIZE_BYTES) {
          revokePreviewUrl();
          setErrorMessage(
            `O áudio gravado excede o limite de ${formatAudioBytes(MAX_AUDIO_SIZE_BYTES)}.`
          );
          setStatus('error');
          if (stopPromiseResolveRef.current) {
            stopPromiseResolveRef.current(null);
            stopPromiseResolveRef.current = null;
          }
          return;
        }

        setRecordedAudio(audio);
        setElapsedSeconds(audio.durationSeconds);
        setStatus('preview');

        if (stopPromiseResolveRef.current) {
          stopPromiseResolveRef.current(audio);
          stopPromiseResolveRef.current = null;
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setStatus('recording');
      startTimer();
      startMeter(stream);
      return true;
    } catch (err: any) {
      releaseStream();
      setErrorMessage(mapMicErrorMessage(err));
      setStatus('error');
      return false;
    }
  }, [
    buildRecordedAudio,
    cancelRecording,
    getCurrentDurationSeconds,
    releaseStream,
    revokePreviewUrl,
    startMeter,
    startTimer,
    stopMeter,
    stopTimer,
  ]);

  const pauseRecording = useCallback(() => {
    const rec = mediaRecorderRef.current;
    if (!rec || rec.state !== 'recording' || typeof rec.pause !== 'function') return;
    try {
      rec.pause();
      if (startedAtMsRef.current > 0) {
        accumulatedMsRef.current += Date.now() - startedAtMsRef.current;
        startedAtMsRef.current = 0;
      }
      stopTimer();
      stopMeter();
      setElapsedSeconds(accumulatedMsRef.current / 1000);
      setStatus('paused');
    } catch {
      // Alguns navegadores móveis anunciam pause() mas lançam exceção
      setSupportsPause(false);
    }
  }, [stopMeter, stopTimer]);

  const resumeRecording = useCallback(() => {
    const rec = mediaRecorderRef.current;
    if (!rec || rec.state !== 'paused' || typeof rec.resume !== 'function') return;
    try {
      rec.resume();
      startedAtMsRef.current = Date.now();
      setStatus('recording');
      startTimer();
      if (streamRef.current) {
        startMeter(streamRef.current);
      }
    } catch {
      setSupportsPause(false);
    }
  }, [startMeter, startTimer]);

  const stopToPreview = useCallback(async (): Promise<RecordedAudio | null> => {
    const rec = mediaRecorderRef.current;
    if (!rec || rec.state === 'inactive') {
      return recordedAudio;
    }
    if (statusRef.current === 'recording' && startedAtMsRef.current > 0) {
      accumulatedMsRef.current += Date.now() - startedAtMsRef.current;
      startedAtMsRef.current = 0;
    }
    pendingStopActionRef.current = 'preview';
    return new Promise<RecordedAudio | null>((resolve) => {
      stopPromiseResolveRef.current = resolve;
      try {
        rec.stop();
      } catch {
        stopPromiseResolveRef.current = null;
        resolve(null);
      }
    });
  }, [recordedAudio]);

  const finalizeForSend = useCallback(async (): Promise<RecordedAudio | null> => {
    if (statusRef.current === 'preview' && recordedAudio) {
      return recordedAudio;
    }
    if (statusRef.current === 'recording' || statusRef.current === 'paused') {
      return stopToPreview();
    }
    return null;
  }, [recordedAudio, stopToPreview]);

  const setUploading = useCallback((uploading: boolean) => {
    setStatus((prev) => {
      if (uploading) return 'uploading';
      return prev === 'uploading' ? 'preview' : prev;
    });
  }, []);

  const setUploadError = useCallback((message: string | null) => {
    setErrorMessage(message);
    if (message) {
      setStatus((prev) => (prev === 'uploading' ? 'preview' : prev));
    }
  }, []);

  // Cancela e libera microfone ao trocar de conversa
  const prevResetKeyRef = useRef<string | null | undefined>(resetKey);
  useEffect(() => {
    if (prevResetKeyRef.current !== resetKey) {
      prevResetKeyRef.current = resetKey;
      if (statusRef.current !== 'idle') {
        cancelRecording();
      }
    }
  }, [resetKey, cancelRecording]);

  // Cleanup absoluto ao desmontar (desliga LED do microfone + revoga Blob URL)
  useEffect(() => {
    return () => {
      stopTimer();
      stopMeter();
      pendingStopActionRef.current = 'discard';
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignora
        }
      }
      releaseStream();
      revokePreviewUrl();
    };
  }, [releaseStream, revokePreviewUrl, stopMeter, stopTimer]);

  return {
    status,
    elapsedSeconds,
    elapsedFormatted: formatAudioSeconds(elapsedSeconds),
    levels,
    supportsPause,
    recordedAudio,
    errorMessage,
    isActive: status !== 'idle',
    startRecording,
    pauseRecording,
    resumeRecording,
    stopToPreview,
    finalizeForSend,
    setUploading,
    setUploadError,
    cancelRecording,
  };
}
