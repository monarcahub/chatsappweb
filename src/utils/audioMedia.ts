import {
  buildTenantMediaStoragePath,
  DEFAULT_TEMP_URL_EXPIRES_SECONDS,
  getTemporaryMediaUrl,
  isValidUuid as isValidStorageUuid,
  MediaStorageProviderId,
  uploadMediaToStorage,
} from '../services/mediaStorage';

export const PRIVATE_AUDIO_BUCKET = 'chat-audio';
export const MAX_AUDIO_SIZE_BYTES = 16 * 1024 * 1024; // 16 MB (limite oficial WhatsApp Cloud API para áudio)
export const MAX_AUDIO_DURATION_SECONDS = 15 * 60; // 15 min
export const SIGNED_URL_EXPIRES_SECONDS = DEFAULT_TEMP_URL_EXPIRES_SECONDS; // 1 hora

export interface AudioRecordingFormat {
  mimeType: string;
  extension: string;
  normalizedMimeType: string;
}

const PREFERRED_RECORDING_FORMATS: AudioRecordingFormat[] = [
  {
    mimeType: 'audio/ogg;codecs=opus',
    extension: 'ogg',
    normalizedMimeType: 'audio/ogg',
  },
  {
    mimeType: 'audio/ogg',
    extension: 'ogg',
    normalizedMimeType: 'audio/ogg',
  },
  {
    mimeType: 'audio/mp4;codecs=mp4a.40.2',
    extension: 'm4a',
    normalizedMimeType: 'audio/mp4',
  },
  {
    mimeType: 'audio/mp4',
    extension: 'm4a',
    normalizedMimeType: 'audio/mp4',
  },
  {
    mimeType: 'audio/webm;codecs=opus',
    extension: 'webm',
    normalizedMimeType: 'audio/webm',
  },
  {
    mimeType: 'audio/webm',
    extension: 'webm',
    normalizedMimeType: 'audio/webm',
  },
];

const MIME_TO_EXT: Record<string, string> = {
  'audio/ogg': 'ogg',
  'audio/opus': 'ogg',
  'audio/webm': 'webm',
  'audio/mp4': 'm4a',
  'audio/m4a': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/aac': 'aac',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/amr': 'amr',
};

const EXT_TO_MIME: Record<string, string> = {
  ogg: 'audio/ogg',
  opus: 'audio/ogg',
  webm: 'audio/webm',
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  aac: 'audio/aac',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  amr: 'audio/amr',
};

export function normalizeAudioMimeType(rawMime?: string | null, fileName?: string | null): string {
  const base = String(rawMime || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (base && base.startsWith('audio/')) {
    if (base === 'audio/mp3') return 'audio/mpeg';
    if (base === 'audio/x-m4a' || base === 'audio/m4a') return 'audio/mp4';
    if (base === 'audio/x-wav') return 'audio/wav';
    return base;
  }
  if (fileName) {
    const ext = fileName.split('.').pop()?.toLowerCase() || '';
    if (EXT_TO_MIME[ext]) return EXT_TO_MIME[ext];
  }
  return 'audio/webm';
}

export function getAudioExtension(rawMime?: string | null, fileName?: string | null): string {
  const normalized = normalizeAudioMimeType(rawMime, fileName);
  if (MIME_TO_EXT[normalized]) return MIME_TO_EXT[normalized];
  if (fileName && fileName.includes('.')) {
    const ext = fileName.split('.').pop()?.toLowerCase() || '';
    if (EXT_TO_MIME[ext]) return ext;
  }
  return 'webm';
}

export function isSupportedAudioMimeOrFile(mimeType?: string | null, fileName?: string | null): boolean {
  const base = String(mimeType || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (base.startsWith('audio/')) return true;
  if (fileName) {
    return /\.(ogg|opus|webm|m4a|aac|mp3|wav|amr)$/i.test(fileName);
  }
  return false;
}

export function detectBestAudioRecordingFormat(
  isTypeSupported?: (mime: string) => boolean
): AudioRecordingFormat {
  const checker =
    isTypeSupported ||
    (typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function'
      ? (m: string) => MediaRecorder.isTypeSupported(m)
      : null);

  if (checker) {
    for (const candidate of PREFERRED_RECORDING_FORMATS) {
      try {
        if (checker(candidate.mimeType)) {
          return candidate;
        }
      } catch {
        // Ignora MIME inválido em navegadores antigos
      }
    }
  }

  return {
    mimeType: '',
    extension: 'webm',
    normalizedMimeType: 'audio/webm',
  };
}

export function formatAudioSeconds(rawSeconds: number): string {
  if (!Number.isFinite(rawSeconds) || rawSeconds < 0) return '0:00';
  const total = Math.floor(rawSeconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatAudioBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function isValidUuid(value?: string | null): boolean {
  return isValidStorageUuid(value);
}

export function buildPrivateAudioStoragePath(params: {
  accountId: string;
  conversationId: string;
  messageId: string;
  extension: string;
}): string {
  return buildTenantMediaStoragePath({
    accountId: params.accountId,
    conversationId: params.conversationId,
    category: 'audio',
    messageId: params.messageId,
    extension: params.extension,
  });
}

export function isSafeAudioPlaybackUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('blob:')) return true;
  if (trimmed.startsWith('/api/audio-proxy?')) return true;
  if (trimmed.startsWith('/uploads/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isAudioMessageRecord(msg: {
  contentType?: string | null;
  mediaUrl?: string | null;
  content?: string | null;
  metadata?: Record<string, any> | null;
}): boolean {
  if (msg.contentType === 'audio') return true;
  const metaMime = String(msg.metadata?.mimeType || msg.metadata?.mime_type || '').toLowerCase();
  if (metaMime.startsWith('audio/')) return true;
  const candidateUrl = String(
    msg.mediaUrl ||
      msg.metadata?.mediaUrl ||
      msg.metadata?.media_url ||
      msg.metadata?.audioUrl ||
      ''
  ).trim();
  if (candidateUrl && /\.(ogg|opus|mp3|wav|m4a|aac|amr)(\?[^\s]*)?$/i.test(candidateUrl)) {
    return true;
  }
  if (
    candidateUrl &&
    /\/audio\/.+\.webm(\?[^\s]*)?$/i.test(candidateUrl)
  ) {
    return true;
  }
  const rawContent = String(msg.content || '');
  if (/https?:\/\/[^\s"'<>]+\.(ogg|opus|mp3|wav|m4a|aac)(\?[^\s"'<>]*)?/i.test(rawContent)) {
    return true;
  }
  return false;
}

export interface UploadedAudioAsset {
  messageId: string;
  storageProvider: MediaStorageProviderId;
  storageBucket: string;
  storagePath: string;
  /** URL temporária efêmera para entrega imediata ao webhook (não persistir no banco). */
  temporaryUrl: string;
  /** Alias retrocompatível para temporaryUrl. */
  signedUrl: string;
  mimeType: string;
  extension: string;
  fileName: string;
  sizeBytes: number;
  durationSeconds: number;
  durationFormatted: string;
}

export interface UploadAudioInput {
  blob: Blob;
  accountId: string;
  conversationId: string;
  messageId?: string;
  mimeType?: string;
  fileName?: string;
  durationSeconds?: number;
  providerId?: MediaStorageProviderId;
}

export interface UploadAudioResult {
  ok: boolean;
  asset?: UploadedAudioAsset;
  error?: string;
}

export function generateAudioMessageId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return (
    '00000000-0000-4000-8000-' +
    Date.now().toString(16).padStart(12, '0').slice(-12)
  );
}

/**
 * Faz upload binário direto através da camada compartilhada de armazenamento (`mediaStorage`),
 * suportando o provedor ativo (Supabase Storage inicialmente; S3 compatível futuramente).
 */
export async function uploadAudioToPrivateStorage(
  input: UploadAudioInput
): Promise<UploadAudioResult> {
  if (!input.blob || input.blob.size <= 0) {
    return { ok: false, error: 'O arquivo de áudio está vazio.' };
  }
  if (input.blob.size > MAX_AUDIO_SIZE_BYTES) {
    return {
      ok: false,
      error: `O áudio excede o limite máximo de ${formatAudioBytes(MAX_AUDIO_SIZE_BYTES)}.`,
    };
  }

  const normalizedMime = normalizeAudioMimeType(
    input.mimeType || input.blob.type,
    input.fileName
  );
  if (!isSupportedAudioMimeOrFile(normalizedMime, input.fileName)) {
    return {
      ok: false,
      error: 'Formato de áudio não suportado. Use OGG, M4A, MP3, WEBM, WAV ou AAC.',
    };
  }

  const messageId =
    input.messageId && isValidUuid(input.messageId)
      ? input.messageId
      : generateAudioMessageId();
  const extension = getAudioExtension(normalizedMime, input.fileName);
  const fileName = input.fileName?.trim() || `audio-${messageId.slice(0, 8)}.${extension}`;
  const durationSeconds =
    Number.isFinite(input.durationSeconds) && (input.durationSeconds as number) >= 0
      ? Math.round(input.durationSeconds as number)
      : 0;

  const uploadRes = await uploadMediaToStorage(
    {
      blob: input.blob,
      accountId: input.accountId,
      conversationId: input.conversationId,
      messageId,
      category: 'audio',
      mimeType: normalizedMime,
      extension,
      fileName,
      durationSeconds,
      bucket: PRIVATE_AUDIO_BUCKET,
    },
    input.providerId
  );

  if (!uploadRes.ok || !uploadRes.asset) {
    return { ok: false, error: uploadRes.error };
  }

  const stored = uploadRes.asset;
  return {
    ok: true,
    asset: {
      messageId: stored.messageId,
      storageProvider: stored.storageProvider,
      storageBucket: stored.storageBucket,
      storagePath: stored.storagePath,
      temporaryUrl: stored.temporaryUrl,
      signedUrl: stored.signedUrl,
      mimeType: stored.mimeType,
      extension: stored.extension,
      fileName: stored.fileName,
      sizeBytes: stored.sizeBytes,
      durationSeconds: stored.durationSeconds,
      durationFormatted: formatAudioSeconds(stored.durationSeconds),
    },
  };
}

/**
 * Solicita uma URL temporária autorizada para reprodução sob demanda
 * via provedor de armazenamento correspondente (Supabase Storage, S3 compatível, etc.).
 */
export async function getSignedAudioPlaybackUrl(
  storageBucket: string,
  storagePath: string,
  expiresInSeconds: number = SIGNED_URL_EXPIRES_SECONDS,
  storageProvider: MediaStorageProviderId = 'supabase'
): Promise<string | null> {
  return getTemporaryMediaUrl(
    {
      provider: storageProvider,
      bucket: storageBucket,
      path: storagePath,
    },
    expiresInSeconds
  );
}
