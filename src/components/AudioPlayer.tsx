import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  ExternalLink,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import {
  formatAudioSeconds,
  isSafeAudioPlaybackUrl,
} from '../utils/audioMedia';
import {
  extractMediaStorageRef,
  getTemporaryMediaUrl,
  isTemporarySignedStorageUrl,
  resolveMediaPlaybackUrl,
} from '../services/mediaStorage';

interface AudioPlayerProps {
  src: string;
  duration?: string;
  senderType?: string;
  isMe?: boolean;
  darkMode?: boolean;
  messageId?: string;
  storageProvider?: string | null;
  storageBucket?: string | null;
  storagePath?: string | null;
  compact?: boolean;
  preloadMode?: 'none' | 'metadata' | 'auto';
}

// Sanitiza e limpa a URL do áudio removendo pontuações residuais
const sanitizeAudioUrl = (rawUrl: string): string => {
  if (!rawUrl) return '';
  let clean = rawUrl.trim();
  clean = clean.replace(/^["'<(\[]+|["'>)\]]+$/g, '');
  clean = clean.replace(/[.,;:)\]>]+$/, '');
  return clean;
};

const isSafeExternalLink = (rawUrl: string): boolean => {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
};

export const AudioPlayer: React.FC<AudioPlayerProps> = ({
  src,
  duration = '',
  isMe = false,
  darkMode = true,
  messageId,
  storageProvider = null,
  storageBucket = null,
  storagePath = null,
  compact = false,
  preloadMode = 'none',
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const blobUrlRef = useRef<string | null>(null);
  const pendingPlayAfterLoadRef = useRef(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [totalDuration, setTotalDuration] = useState<number>(0);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [isMuted, setIsMuted] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [activeUrl, setActiveUrl] = useState<string>('');
  const [hasActivatedLoad, setHasActivatedLoad] = useState<boolean>(
    preloadMode !== 'none'
  );
  // 0: direto, 1: refresh de URL temporária no provedor, 2: proxy auto, 3: proxy mp3, 4: blob local, 5: falha
  const [fallbackStep, setFallbackStep] = useState<number>(0);

  const storageRef = React.useMemo(
    () =>
      extractMediaStorageRef({
        storage_provider: storageProvider,
        storage_bucket: storageBucket,
        storage_path: storagePath,
      }),
    [storageProvider, storageBucket, storagePath]
  );
  const hasPrivateRef = Boolean(storageRef);
  const cleanSrc = sanitizeAudioUrl(src);
  const hasAnySource = Boolean((cleanSrc && isSafeAudioPlaybackUrl(cleanSrc)) || hasPrivateRef);

  // Limpa Blob URL ao desmontar
  useEffect(() => {
    return () => {
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
    };
  }, []);

  const checkCanPlayOgg = useCallback(() => {
    if (typeof document === 'undefined') return true;
    const testAudio = document.createElement('audio');
    const canOpus = testAudio.canPlayType('audio/ogg; codecs=opus');
    const canOgg = testAudio.canPlayType('audio/ogg');
    return Boolean(canOpus || canOgg);
  }, []);

  const getInitialPlayUrl = useCallback(
    (rawUrl: string): { url: string; initialStep: number } => {
      const cleaned = sanitizeAudioUrl(rawUrl);
      if (!cleaned || !isSafeAudioPlaybackUrl(cleaned)) {
        return { url: '', initialStep: 0 };
      }

      if (cleaned.startsWith('blob:') || cleaned.startsWith('/')) {
        return { url: cleaned, initialStep: 0 };
      }

      if (cleaned.startsWith('http://') || cleaned.startsWith('https://')) {
        const canPlayOgg = checkCanPlayOgg();
        const isOggOrOpus = /\.og[ga]|\.opus/i.test(cleaned);
        if (isOggOrOpus && !canPlayOgg) {
          return {
            url: `/api/audio-proxy?url=${encodeURIComponent(cleaned)}&format=mp3`,
            initialStep: 3,
          };
        }
        return { url: cleaned, initialStep: 0 };
      }

      return { url: '', initialStep: 0 };
    },
    [checkCanPlayOgg]
  );

  // Sincroniza estado quando src ou referência privada mudam (sem disparar download automático quando preloadMode='none')
  useEffect(() => {
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }
    setIsPlaying(false);
    setCurrentTime(0);
    setTotalDuration(0);
    setHasError(false);
    setErrorMessage('');
    pendingPlayAfterLoadRef.current = false;

    if (preloadMode !== 'none' && cleanSrc && isSafeAudioPlaybackUrl(cleanSrc)) {
      const { url, initialStep } = getInitialPlayUrl(cleanSrc);
      setActiveUrl(url);
      setFallbackStep(initialStep);
      setHasActivatedLoad(true);
    } else {
      setActiveUrl('');
      setFallbackStep(0);
      setHasActivatedLoad(preloadMode !== 'none');
    }
  }, [cleanSrc, storageBucket, storagePath, preloadMode, getInitialPlayUrl]);

  // Global Audio Coordinator: quando qualquer áudio der Play, pausa os outros
  useEffect(() => {
    const playerKey = messageId || cleanSrc || storagePath || '';
    const handleGlobalPlay = (e: Event) => {
      const customEvent = e as CustomEvent<{ playerId: string }>;
      if (customEvent.detail?.playerId !== playerKey) {
        if (audioRef.current && !audioRef.current.paused) {
          audioRef.current.pause();
          setIsPlaying(false);
        }
      }
    };

    window.addEventListener('chatsapp:audio:play', handleGlobalPlay);
    return () => {
      window.removeEventListener('chatsapp:audio:play', handleGlobalPlay);
    };
  }, [messageId, cleanSrc, storagePath]);

  const attemptPlayOnAudioElement = useCallback(async () => {
    const el = audioRef.current;
    if (!el) return;
    el.playbackRate = playbackRate;
    el.muted = isMuted;
    await el.play();
    setIsPlaying(true);
    setIsLoading(false);
    setHasError(false);
  }, [playbackRate, isMuted]);

  // Quando uma nova URL for carregada sob demanda após clique em Play, inicia reprodução
  useEffect(() => {
    if (!activeUrl || !pendingPlayAfterLoadRef.current) return;
    const el = audioRef.current;
    if (!el) return;
    pendingPlayAfterLoadRef.current = false;
    el.load();
    attemptPlayOnAudioElement().catch(() => {
      // onError ou fallback assumirão o tratamento
    });
  }, [activeUrl, attemptPlayOnAudioElement]);

  // Resolve URL sob demanda via camada compartilhada de armazenamento (compatível com arquivos legados)
  const resolveUrlForDemand = useCallback(
    async (forceFreshSigned: boolean): Promise<string> => {
      const safeFallback =
        cleanSrc && isSafeAudioPlaybackUrl(cleanSrc) ? cleanSrc : null;
      const resolved = await resolveMediaPlaybackUrl({
        storageRef,
        fallbackUrl: safeFallback,
        forceRefresh: forceFreshSigned,
      });
      if (!resolved) return '';
      const { url } = getInitialPlayUrl(resolved);
      return url || resolved;
    },
    [storageRef, cleanSrc, getInitialPlayUrl]
  );

  // Tenta o próximo nível de contingência
  const advanceToNextFallback = useCallback(async () => {
    // 1. Se houver objeto no provedor de armazenamento e ainda não tentamos renovar a URL temporária
    if (storageRef && fallbackStep < 1) {
      setFallbackStep(1);
      setIsLoading(true);
      const refreshed = await getTemporaryMediaUrl(storageRef);
      if (refreshed) {
        const { url } = getInitialPlayUrl(refreshed);
        pendingPlayAfterLoadRef.current = true;
        setActiveUrl(url || refreshed);
        return;
      }
    }

    const proxyTarget = cleanSrc;
    if (!proxyTarget || !proxyTarget.startsWith('http')) {
      setFallbackStep(5);
      setHasError(true);
      setErrorMessage('Arquivo de áudio indisponível');
      setIsLoading(false);
      setIsPlaying(false);
      return;
    }

    if (fallbackStep < 2) {
      setFallbackStep(2);
      pendingPlayAfterLoadRef.current = true;
      setActiveUrl(`/api/audio-proxy?url=${encodeURIComponent(proxyTarget)}`);
    } else if (fallbackStep === 2) {
      setFallbackStep(3);
      pendingPlayAfterLoadRef.current = true;
      setActiveUrl(`/api/audio-proxy?url=${encodeURIComponent(proxyTarget)}&format=mp3`);
    } else if (fallbackStep === 3) {
      setFallbackStep(4);
      setIsLoading(true);
      try {
        const resp = await fetch(`/api/audio-proxy?url=${encodeURIComponent(proxyTarget)}`);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const blob = await resp.blob();
        if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
        const bUrl = URL.createObjectURL(blob);
        blobUrlRef.current = bUrl;
        pendingPlayAfterLoadRef.current = true;
        setActiveUrl(bUrl);
        setIsLoading(false);
      } catch {
        setFallbackStep(5);
        setHasError(true);
        setErrorMessage('Arquivo de áudio indisponível ou formato incompatível');
        setIsLoading(false);
        setIsPlaying(false);
      }
    } else {
      setFallbackStep(5);
      setHasError(true);
      setErrorMessage('Arquivo de áudio indisponível ou formato incompatível');
      setIsLoading(false);
      setIsPlaying(false);
    }
  }, [storageRef, fallbackStep, cleanSrc, getInitialPlayUrl]);

  // Alterna Play/Pause (com carregamento sob demanda real e sem simulação)
  const togglePlay = async (e: React.MouseEvent) => {
    e.stopPropagation();

    if (!hasAnySource) {
      setHasError(true);
      setErrorMessage('Arquivo de áudio indisponível');
      return;
    }

    const playerKey = messageId || cleanSrc || storagePath || '';

    // Pausar se já estiver tocando
    if (isPlaying && audioRef.current) {
      audioRef.current.pause();
      setIsPlaying(false);
      return;
    }

    // Notifica outros players para pausarem
    window.dispatchEvent(
      new CustomEvent('chatsapp:audio:play', {
        detail: { playerId: playerKey },
      })
    );

    // Retry após erro ou primeiro carregamento sob demanda
    if (hasError || !hasActivatedLoad || !activeUrl) {
      setHasError(false);
      setErrorMessage('');
      setIsLoading(true);
      setHasActivatedLoad(true);
      setFallbackStep(0);

      const resolvedUrl = await resolveUrlForDemand(hasError && hasPrivateRef);
      if (!resolvedUrl) {
        setHasError(true);
        setErrorMessage('Arquivo de áudio indisponível');
        setIsLoading(false);
        return;
      }

      if (resolvedUrl === activeUrl && audioRef.current) {
        try {
          await attemptPlayOnAudioElement();
        } catch {
          void advanceToNextFallback();
        }
      } else {
        pendingPlayAfterLoadRef.current = true;
        setActiveUrl(resolvedUrl);
      }
      return;
    }

    if (!audioRef.current) return;

    try {
      setIsLoading(true);
      setHasError(false);
      await attemptPlayOnAudioElement();
    } catch {
      setIsLoading(false);
      void advanceToNextFallback();
    }
  };

  // Clique na barra de progresso para avançar / retroceder
  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (!progressBarRef.current || !audioRef.current) return;
    if (!activeUrl || totalDuration <= 0) return;

    const rect = progressBarRef.current.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const width = rect.width;
    if (width <= 0) return;
    const percentage = Math.max(0, Math.min(1, clickX / width));

    const targetTime = totalDuration * percentage;
    audioRef.current.currentTime = targetTime;
    setCurrentTime(targetTime);
  };

  // Alterna velocidade de reprodução (1x -> 1.5x -> 2x)
  const toggleSpeed = (e: React.MouseEvent) => {
    e.stopPropagation();
    const speeds = [1, 1.5, 2];
    const nextIndex = (speeds.indexOf(playbackRate) + 1) % speeds.length;
    const nextSpeed = speeds[nextIndex];
    setPlaybackRate(nextSpeed);
    if (audioRef.current) {
      audioRef.current.playbackRate = nextSpeed;
    }
  };

  const toggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (audioRef.current) {
      audioRef.current.muted = !isMuted;
      setIsMuted(!isMuted);
    }
  };

  const handleAudioError = () => {
    if (!activeUrl) return;
    setIsLoading(false);
    setIsPlaying(false);
    void advanceToNextFallback();
  };

  // Parser de duração passada por prop (ex: "0:42" ou "1:15")
  const parsedPropDuration = (() => {
    if (!duration || typeof duration !== 'string') return 0;
    const parts = duration.split(':');
    if (parts.length === 2) {
      const m = parseInt(parts[0], 10);
      const s = parseInt(parts[1], 10);
      if (!isNaN(m) && !isNaN(s)) return m * 60 + s;
    }
    return 0;
  })();

  const effectiveDuration = totalDuration > 0 ? totalDuration : parsedPropDuration;
  const progressPercent =
    effectiveDuration > 0
      ? Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100))
      : 0;
  const displayTimeLabel = isPlaying
    ? formatAudioSeconds(currentTime)
    : totalDuration > 0
    ? formatAudioSeconds(totalDuration)
    : duration || '0:00';

  const waveformHeights = compact
    ? [38, 65, 88, 50, 95, 72, 48, 62, 90, 68, 52, 82, 60, 44, 70]
    : [40, 65, 85, 50, 95, 75, 45, 60, 90, 100, 70, 50, 80, 90, 60, 45, 70, 85, 60, 40];

  const showUnavailable = !hasAnySource;

  return (
    <div
      className={`flex flex-col select-none transition-colors rounded-lg ${
        compact ? 'py-1 px-0.5 min-w-[205px] max-w-[265px]' : 'py-1.5 px-1 min-w-[236px] max-w-[320px]'
      } ${darkMode ? 'text-[#e9edef]' : 'text-[#111b21]'}`}
    >
      {/* Elemento de áudio com carregamento sob demanda */}
      <audio
        ref={audioRef}
        src={activeUrl || undefined}
        preload={preloadMode}
        playsInline
        onTimeUpdate={() => {
          if (audioRef.current) {
            setCurrentTime(audioRef.current.currentTime);
          }
        }}
        onLoadedMetadata={() => {
          if (audioRef.current) {
            const d = audioRef.current.duration;
            if (isFinite(d) && d > 0) {
              setTotalDuration(d);
            }
            audioRef.current.playbackRate = playbackRate;
          }
        }}
        onDurationChange={() => {
          if (audioRef.current) {
            const d = audioRef.current.duration;
            if (isFinite(d) && d > 0) {
              setTotalDuration(d);
            }
          }
        }}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
          if (audioRef.current) {
            audioRef.current.currentTime = 0;
          }
        }}
        onWaiting={() => {
          if (activeUrl) setIsLoading(true);
        }}
        onCanPlay={() => setIsLoading(false)}
        onError={handleAudioError}
      />

      <div className={`flex items-center ${compact ? 'gap-2' : 'gap-3'}`}>
        {/* Botão Play / Pause / Retry */}
        <button
          type="button"
          onClick={togglePlay}
          disabled={showUnavailable || (isLoading && !isPlaying && !hasError)}
          className={`${compact ? 'w-8.5 h-8.5' : 'w-10 h-10'} rounded-full flex items-center justify-center shrink-0 shadow-sm transition-transform active:scale-95 ${
            showUnavailable
              ? 'bg-[#8696a0]/35 text-[#8696a0] cursor-not-allowed'
              : hasError
              ? 'bg-amber-600/80 hover:bg-amber-600 text-white cursor-pointer'
              : 'bg-[#00a884] hover:bg-[#008f6f] text-white cursor-pointer'
          }`}
          title={
            showUnavailable
              ? 'Áudio indisponível'
              : hasError
              ? 'Tentar novamente'
              : isPlaying
              ? 'Pausar áudio'
              : 'Reproduzir áudio'
          }
          aria-label={
            showUnavailable
              ? 'Áudio indisponível'
              : hasError
              ? 'Tentar reproduzir áudio novamente'
              : isPlaying
              ? 'Pausar áudio'
              : 'Reproduzir áudio'
          }
        >
          {isLoading ? (
            <Loader2 className={`${compact ? 'w-4 h-4' : 'w-5 h-5'} animate-spin`} />
          ) : hasError ? (
            <RotateCcw className="w-4 h-4" />
          ) : isPlaying ? (
            <Pause className={`${compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} fill-current`} />
          ) : (
            <Play className={`${compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} fill-current ml-0.5`} />
          )}
        </button>

        {/* Barra de Progresso e Waveform */}
        <div className="flex-1 flex flex-col justify-center min-w-0">
          <div
            ref={progressBarRef}
            onClick={handleSeek}
            role="slider"
            aria-label="Progresso do áudio"
            aria-valuemin={0}
            aria-valuemax={Math.round(effectiveDuration)}
            aria-valuenow={Math.round(currentTime)}
            className="relative h-6 flex items-center gap-[2px] cursor-pointer group py-1"
            title="Clique para avançar ou retroceder"
          >
            <div className="w-full flex items-center justify-between gap-[2px] h-full">
              {waveformHeights.map((h, i) => {
                const barPercent = (i / waveformHeights.length) * 100;
                const isPassed = progressPercent >= barPercent && progressPercent > 0;

                return (
                  <div
                    key={i}
                    style={{ height: `${h}%` }}
                    className={`${compact ? 'w-[3px]' : 'w-1'} rounded-full transition-all duration-100 ${
                      isPassed
                        ? 'bg-[#00a884]'
                        : darkMode
                        ? 'bg-[#8696a0]/40 group-hover:bg-[#8696a0]/60'
                        : 'bg-[#667781]/30 group-hover:bg-[#667781]/50'
                    }`}
                  />
                );
              })}
            </div>

            {!showUnavailable && (
              <div
                className="absolute top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-[#00a884] shadow-md pointer-events-none transition-all duration-75"
                style={{ left: `calc(${progressPercent}% - 5px)` }}
              />
            )}
          </div>

          {/* Rodapé do áudio: Tempo, Velocidade e Ações */}
          <div className="flex justify-between items-center text-[10.5px] mt-0.5 gap-2">
            <span className={`tabular-nums ${darkMode ? 'text-[#8696a0]' : 'text-[#667781]'}`}>
              {displayTimeLabel}
            </span>

            <div className="flex items-center gap-1.5">
              {/* Seletor de Velocidade (1x / 1.5x / 2x) */}
              <button
                type="button"
                onClick={toggleSpeed}
                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full transition-colors cursor-pointer ${
                  playbackRate > 1
                    ? 'bg-[#00a884]/20 text-[#00a884]'
                    : darkMode
                    ? 'text-[#8696a0] hover:bg-[#374248]'
                    : 'text-[#667781] hover:bg-[#e9edef]'
                }`}
                title="Mudar velocidade de reprodução (1x, 1.5x, 2x)"
                aria-label={`Velocidade de reprodução ${playbackRate}x`}
              >
                {playbackRate}x
              </button>

              {!compact && (
                <button
                  type="button"
                  onClick={toggleMute}
                  className={`p-0.5 rounded-full transition-colors cursor-pointer ${
                    darkMode
                      ? 'text-[#8696a0] hover:text-[#e9edef]'
                      : 'text-[#667781] hover:text-[#111b21]'
                  }`}
                  title={isMuted ? 'Ativar som' : 'Silenciar'}
                  aria-label={isMuted ? 'Ativar som' : 'Silenciar áudio'}
                >
                  {isMuted ? (
                    <VolumeX className="w-3.5 h-3.5 text-amber-500" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5" />
                  )}
                </button>
              )}

              {!compact &&
                isSafeExternalLink(cleanSrc) &&
                !hasPrivateRef &&
                !isTemporarySignedStorageUrl(cleanSrc) && (
                <a
                  href={cleanSrc}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className={`p-0.5 rounded-full transition-colors ${
                    darkMode
                      ? 'text-[#8696a0] hover:text-[#e9edef]'
                      : 'text-[#667781] hover:text-[#111b21]'
                  }`}
                  title="Abrir arquivo de áudio original em nova aba"
                  aria-label="Abrir áudio original em nova aba"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Alerta de indisponibilidade ou erro */}
      {(hasError || showUnavailable) && (
        <div className="mt-1.5 px-2 py-1 rounded bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 text-[10.5px] flex items-center gap-1.5">
          <AlertCircle className="w-3 h-3 shrink-0" />
          <span className="truncate">
            {errorMessage || 'Arquivo de áudio indisponível'}
          </span>
        </div>
      )}
    </div>
  );
};
