import React from 'react';
import {
  AlertCircle,
  Loader2,
  Mic,
  Pause,
  Play,
  Send,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { AudioPlayer } from './AudioPlayer';
import { RecordedAudio, UseAudioRecorderResult } from '../hooks/useAudioRecorder';

interface AudioRecorderBarProps {
  recorder: UseAudioRecorderResult;
  darkMode: boolean;
  compact?: boolean;
  disabled?: boolean;
  onSend: (audio: RecordedAudio) => Promise<void>;
}

export const AudioRecorderBar: React.FC<AudioRecorderBarProps> = ({
  recorder,
  darkMode,
  compact = false,
  disabled = false,
  onSend,
}) => {
  const {
    status,
    elapsedFormatted,
    levels,
    supportsPause,
    recordedAudio,
    errorMessage,
    startRecording,
    pauseRecording,
    resumeRecording,
    stopToPreview,
    finalizeForSend,
    cancelRecording,
  } = recorder;

  if (status === 'idle') return null;

  const isUploading = status === 'uploading';
  const isRecording = status === 'recording';
  const isPaused = status === 'paused';
  const isPreview = status === 'preview' || isUploading;

  const handleSendClick = async () => {
    if (disabled || isUploading) return;
    const audio = await finalizeForSend();
    if (!audio) return;
    await onSend(audio);
  };

  // Estado: erro de permissão / dispositivo / upload sem preview
  if (status === 'error') {
    return (
      <div
        id={compact ? 'crm-audio-recorder-error' : 'chat-audio-recorder-error'}
        className={`flex items-center gap-2 rounded-xl border ${
          compact ? 'px-2.5 py-2 text-[11px]' : 'px-3 py-2.5 text-xs'
        } ${
          darkMode
            ? 'bg-rose-950/35 border-rose-500/40 text-rose-200'
            : 'bg-rose-50 border-rose-200 text-rose-800'
        }`}
      >
        <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
        <span className="flex-1 min-w-0 leading-snug">{errorMessage}</span>
        <button
          type="button"
          onClick={() => void startRecording()}
          className={`px-2 py-1 rounded-md text-[11px] font-semibold shrink-0 cursor-pointer transition-colors ${
            darkMode
              ? 'bg-rose-500/20 hover:bg-rose-500/30 text-rose-100'
              : 'bg-rose-100 hover:bg-rose-200 text-rose-800'
          }`}
        >
          Tentar novamente
        </button>
        <button
          type="button"
          onClick={cancelRecording}
          className="p-1 rounded-full hover:bg-black/10 cursor-pointer shrink-0"
          title="Fechar"
          aria-label="Fechar aviso de microfone"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  // Estado: solicitando acesso ao microfone
  if (status === 'requesting_permission') {
    return (
      <div
        className={`flex items-center gap-2.5 rounded-xl border w-full ${
          compact ? 'px-2.5 py-2 text-[11px]' : 'px-3.5 py-2.5 text-xs'
        } ${
          darkMode
            ? 'bg-[#2a3942] border-[#3b4d57] text-[#e9edef]'
            : 'bg-white border-[#d1d7db] text-[#111b21]'
        }`}
      >
        <Loader2 className="w-4 h-4 animate-spin text-[#00a884] shrink-0" />
        <span className="flex-1 truncate">Solicitando acesso ao microfone...</span>
        <button
          type="button"
          onClick={cancelRecording}
          className={`p-1 rounded-full cursor-pointer ${
            darkMode ? 'hover:bg-[#374248] text-[#aebac1]' : 'hover:bg-[#e9edef] text-[#54656f]'
          }`}
          title="Cancelar"
          aria-label="Cancelar gravação"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    );
  }

  // Estado: pré-escuta antes do envio (ou enviando)
  if (isPreview && recordedAudio) {
    return (
      <div
        id={compact ? 'crm-audio-recorder-preview' : 'chat-audio-recorder-preview'}
        className="w-full space-y-1.5"
      >
        {errorMessage && (
          <div
            className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center gap-1.5 ${
              darkMode
                ? 'bg-rose-950/35 border-rose-500/40 text-rose-200'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-500" />
            <span className="flex-1 min-w-0 leading-snug">{errorMessage}</span>
          </div>
        )}
        <div
          className={`flex items-center gap-2 rounded-xl border w-full ${
            compact ? 'px-2 py-1.5' : 'px-3 py-1.5'
          } ${
            darkMode
              ? 'bg-[#2a3942] border-[#3b4d57] text-[#e9edef]'
              : 'bg-white border-[#d1d7db] text-[#111b21]'
          }`}
        >
          <button
            type="button"
            onClick={cancelRecording}
            disabled={isUploading}
            className={`p-2 rounded-full transition-colors cursor-pointer shrink-0 disabled:opacity-40 ${
              darkMode
                ? 'text-rose-400 hover:bg-rose-500/15'
                : 'text-rose-600 hover:bg-rose-50'
            }`}
            title="Excluir gravação"
            aria-label="Excluir gravação"
          >
            <Trash2 className="w-4 h-4" />
          </button>

          <div className="flex-1 min-w-0">
            <AudioPlayer
              src={recordedAudio.previewUrl}
              duration={recordedAudio.durationFormatted}
              isMe={true}
              darkMode={darkMode}
              compact={compact}
              preloadMode="metadata"
              messageId={`preview-${recordedAudio.fileName}`}
            />
          </div>

          <button
            type="button"
            onClick={handleSendClick}
            disabled={disabled || isUploading}
            className={`${
              compact ? 'w-9 h-9' : 'w-10 h-10'
            } rounded-full bg-[#00a884] hover:bg-[#02906f] text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-50 shadow-sm`}
            title={isUploading ? 'Enviando áudio...' : 'Enviar áudio'}
            aria-label={isUploading ? 'Enviando áudio' : 'Enviar áudio'}
          >
            {isUploading ? (
              <Loader2 className="w-4.5 h-4.5 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
          </button>
        </div>
        <div
          className={`flex items-center justify-between px-1 text-[10px] ${
            darkMode ? 'text-[#8696a0]' : 'text-[#667781]'
          }`}
        >
          <span>
            Pré-escuta · {recordedAudio.extension.toUpperCase()} · {recordedAudio.sizeFormatted}
          </span>
          {isUploading && <span className="text-[#00a884] font-medium">Enviando áudio...</span>}
        </div>
      </div>
    );
  }

  // Estado: gravando ou pausado
  return (
    <div
      id={compact ? 'crm-audio-recorder-active' : 'chat-audio-recorder-active'}
      className={`flex items-center gap-2 rounded-xl border w-full ${
        compact ? 'px-2 py-1.5' : 'px-3 py-2'
      } ${
        darkMode
          ? 'bg-[#2a3942] border-[#3b4d57] text-[#e9edef]'
          : 'bg-white border-[#d1d7db] text-[#111b21]'
      }`}
    >
      {/* Cancelar / Excluir */}
      <button
        type="button"
        onClick={cancelRecording}
        className={`p-1.5 rounded-full transition-colors cursor-pointer shrink-0 ${
          darkMode ? 'text-rose-400 hover:bg-rose-500/15' : 'text-rose-600 hover:bg-rose-50'
        }`}
        title="Cancelar e excluir gravação"
        aria-label="Cancelar e excluir gravação"
      >
        <Trash2 className="w-4 h-4" />
      </button>

      {/* Indicador de gravação + Contador */}
      <div className="flex items-center gap-1.5 shrink-0">
        <span
          className={`w-2.5 h-2.5 rounded-full shrink-0 ${
            isRecording ? 'bg-rose-500 animate-pulse' : 'bg-amber-500'
          }`}
          aria-hidden="true"
        />
        <span className="text-xs font-semibold tabular-nums min-w-[38px]">
          {elapsedFormatted}
        </span>
      </div>

      {/* Barras de nível de áudio */}
      <div
        className="flex-1 flex items-center justify-center gap-[2px] h-6 min-w-0 overflow-hidden"
        aria-hidden="true"
      >
        {levels.map((h, idx) => (
          <span
            key={idx}
            style={{ height: `${isRecording ? h : 18}%` }}
            className={`w-[3px] rounded-full transition-all duration-100 ${
              isRecording
                ? 'bg-[#00a884]'
                : darkMode
                ? 'bg-[#8696a0]/50'
                : 'bg-[#667781]/40'
            }`}
          />
        ))}
      </div>

      {/* Pausar / Continuar (quando suportado pelo navegador) */}
      {supportsPause && (
        <button
          type="button"
          onClick={isPaused ? resumeRecording : pauseRecording}
          className={`p-1.5 rounded-full transition-colors cursor-pointer shrink-0 ${
            darkMode
              ? 'text-[#aebac1] hover:bg-[#374248] hover:text-white'
              : 'text-[#54656f] hover:bg-[#e9edef] hover:text-[#111b21]'
          }`}
          title={isPaused ? 'Continuar gravação' : 'Pausar gravação'}
          aria-label={isPaused ? 'Continuar gravação' : 'Pausar gravação'}
        >
          {isPaused ? <Mic className="w-4 h-4 text-rose-400" /> : <Pause className="w-4 h-4" />}
        </button>
      )}

      {/* Parar para pré-escuta */}
      <button
        type="button"
        onClick={() => void stopToPreview()}
        className={`p-1.5 rounded-full transition-colors cursor-pointer shrink-0 ${
          darkMode
            ? 'text-[#aebac1] hover:bg-[#374248] hover:text-white'
            : 'text-[#54656f] hover:bg-[#e9edef] hover:text-[#111b21]'
        }`}
        title="Ouvir antes de enviar"
        aria-label="Parar e ouvir antes de enviar"
      >
        {isPaused ? <Play className="w-4 h-4" /> : <Square className="w-3.5 h-3.5 fill-current" />}
      </button>

      {/* Enviar diretamente */}
      <button
        type="button"
        onClick={handleSendClick}
        disabled={disabled}
        className={`${
          compact ? 'w-8 h-8' : 'w-9 h-9'
        } rounded-full bg-[#00a884] hover:bg-[#02906f] text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-50 shadow-sm`}
        title="Enviar áudio"
        aria-label="Enviar áudio gravado"
      >
        <Send className="w-4 h-4" />
      </button>
    </div>
  );
};
