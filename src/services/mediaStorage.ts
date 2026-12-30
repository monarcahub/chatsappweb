import { supabase, ensureSupabaseConfig, isSupabaseConfigured } from '../lib/supabase';

export type MediaStorageProviderId = 'supabase' | 's3' | (string & {});
export type MediaCategory = 'audio' | 'image' | 'video' | 'document';

export const DEFAULT_MEDIA_STORAGE_PROVIDER: MediaStorageProviderId = 'supabase';
export const DEFAULT_PRIVATE_MEDIA_BUCKET = 'chat-media';
export const DEFAULT_TEMP_URL_EXPIRES_SECONDS = 3600; // 1 hora

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface MediaStorageRef {
  provider: MediaStorageProviderId;
  bucket: string;
  path: string;
}

export interface StoredMediaAsset {
  messageId: string;
  storageProvider: MediaStorageProviderId;
  storageBucket: string;
  storagePath: string;
  /** URL temporária efêmera (uso exclusivo em reprodução imediata/webhook — não persistir no banco). */
  temporaryUrl: string;
  /** Alias retrocompatível para temporaryUrl. */
  signedUrl: string;
  mimeType: string;
  extension: string;
  fileName: string;
  sizeBytes: number;
  durationSeconds: number;
}

export interface MediaUploadRequest {
  blob: Blob;
  accountId: string;
  conversationId: string;
  messageId: string;
  category: MediaCategory;
  mimeType: string;
  extension: string;
  fileName: string;
  durationSeconds?: number;
  bucket?: string;
}

export interface MediaUploadResult {
  ok: boolean;
  asset?: StoredMediaAsset;
  error?: string;
}

export interface MediaStorageProvider {
  readonly id: MediaStorageProviderId;
  upload(request: MediaUploadRequest): Promise<MediaUploadResult>;
  getTemporaryUrl(ref: MediaStorageRef, expiresInSeconds?: number): Promise<string | null>;
  download?(ref: MediaStorageRef): Promise<Blob | null>;
}

export function isValidUuid(value?: string | null): boolean {
  return Boolean(value && UUID_REGEX.test(value.trim()));
}

export function isValidStorageObjectPath(path?: string | null): boolean {
  if (!path || typeof path !== 'string') return false;
  const trimmed = path.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') || trimmed.includes('..') || trimmed.includes('\\')) {
    return false;
  }
  return true;
}

export function buildTenantMediaStoragePath(params: {
  accountId: string;
  conversationId: string;
  category: MediaCategory;
  messageId: string;
  extension: string;
}): string {
  const accountId = params.accountId.trim();
  const conversationId = params.conversationId.trim();
  const messageId = params.messageId.trim();
  const safeExt = params.extension.toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';

  if (!isValidUuid(accountId) || accountId === 'all') {
    throw new Error('Empresa inválida ou não autorizada para armazenamento de mídia.');
  }
  if (!isValidUuid(conversationId)) {
    throw new Error('Conversa inválida para armazenamento de mídia.');
  }
  if (!isValidUuid(messageId)) {
    throw new Error('Identificador da mensagem inválido para armazenamento de mídia.');
  }

  return `${accountId}/${conversationId}/${params.category}/${messageId}.${safeExt}`;
}

/**
 * Identifica URLs assinadas temporárias (Supabase Storage ou S3 compatível)
 * que não devem ser persistidas como referência definitiva no banco de dados.
 */
export function isTemporarySignedStorageUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    const pathLower = parsed.pathname.toLowerCase();
    if (pathLower.includes('/storage/v1/object/sign/')) return true;
    const params = parsed.searchParams;
    if (
      params.has('X-Amz-Signature') ||
      params.has('x-amz-signature') ||
      params.has('X-Amz-Credential') ||
      params.has('x-amz-credential') ||
      params.has('AWSAccessKeyId')
    ) {
      return true;
    }
    if (params.has('token') && pathLower.includes('/sign/')) return true;
    return false;
  } catch {
    return /\/storage\/v1\/object\/sign\//i.test(trimmed) || /[?&]x-amz-signature=/i.test(trimmed);
  }
}

/**
 * Extrai a referência persistente do objeto (`provider`, `bucket`, `path`) a partir dos
 * metadados da mensagem, mantendo compatibilidade com registros antigos sem `storage_provider`.
 */
export function extractMediaStorageRef(
  metadata?: Record<string, any> | null
): MediaStorageRef | null {
  if (!metadata || typeof metadata !== 'object') return null;

  const rawBucket = metadata.storage_bucket ?? metadata.storageBucket;
  const rawPath = metadata.storage_path ?? metadata.storagePath;
  const rawProvider = metadata.storage_provider ?? metadata.storageProvider;

  const bucket = typeof rawBucket === 'string' ? rawBucket.trim() : '';
  const path = typeof rawPath === 'string' ? rawPath.trim() : '';

  if (!bucket || !path || !isValidStorageObjectPath(path)) {
    return null;
  }

  const provider =
    typeof rawProvider === 'string' && rawProvider.trim()
      ? (rawProvider.trim().toLowerCase() as MediaStorageProviderId)
      : DEFAULT_MEDIA_STORAGE_PROVIDER;

  return { provider, bucket, path };
}

/**
 * Remove campos de URL temporária antes da persistência definitiva em `messages.metadata`,
 * preservando apenas `storage_provider`, `storage_bucket`, `storage_path` e metadados úteis.
 */
export function stripTemporaryMediaUrlMetadata(
  metadata?: Record<string, any> | null
): Record<string, any> {
  if (!metadata || typeof metadata !== 'object') return {};
  const clone: Record<string, any> = { ...metadata };
  delete clone.signedUrl;
  delete clone.signed_url;
  delete clone.signedUrlExpiresAt;
  delete clone.signed_url_expires_at;
  delete clone.temporaryUrl;
  delete clone.temporary_url;
  delete clone.temporaryUrlExpiresAt;
  delete clone.temporary_url_expires_at;
  delete clone.mediaUrl;
  delete clone.media_url;
  return clone;
}

/**
 * Implementação inicial: Supabase Storage privado com isolamento por empresa e URLs assinadas.
 */
const supabaseMediaStorageProvider: MediaStorageProvider = {
  id: 'supabase',

  async upload(request: MediaUploadRequest): Promise<MediaUploadResult> {
    const bucket = (request.bucket || DEFAULT_PRIVATE_MEDIA_BUCKET).trim();
    let storagePath: string;
    try {
      storagePath = buildTenantMediaStoragePath({
        accountId: request.accountId,
        conversationId: request.conversationId,
        category: request.category,
        messageId: request.messageId,
        extension: request.extension,
      });
    } catch (err: any) {
      return {
        ok: false,
        error: err?.message || 'Dados inválidos para armazenamento de mídia.',
      };
    }

    await ensureSupabaseConfig();
    if (!isSupabaseConfigured) {
      return {
        ok: false,
        error:
          'Armazenamento privado indisponível: Supabase não está configurado neste ambiente.',
      };
    }

    try {
      const { error: uploadError } = await supabase.storage
        .from(bucket)
        .upload(storagePath, request.blob, {
          contentType: request.mimeType,
          cacheControl: '3600',
          upsert: false,
        });

      if (uploadError) {
        const msg = String(uploadError.message || '');
        if (/bucket.*not found/i.test(msg)) {
          return {
            ok: false,
            error: `Bucket privado '${bucket}' não encontrado no Supabase Storage. Crie o bucket e as políticas RLS antes de enviar.`,
          };
        }
        if (/row-level security|policy|permission|not authorized|403/i.test(msg)) {
          return {
            ok: false,
            error:
              'Sem permissão para enviar mídias nesta empresa. Verifique as políticas do Supabase Storage.',
          };
        }
        return {
          ok: false,
          error: `Falha ao enviar mídia para o armazenamento seguro: ${msg}`,
        };
      }

      const { data: signedData, error: signedError } = await supabase.storage
        .from(bucket)
        .createSignedUrl(storagePath, DEFAULT_TEMP_URL_EXPIRES_SECONDS);

      if (signedError || !signedData?.signedUrl) {
        return {
          ok: false,
          error:
            signedError?.message ||
            'Mídia salva, mas não foi possível gerar URL temporária de acesso.',
        };
      }

      const durationSeconds =
        Number.isFinite(request.durationSeconds) && (request.durationSeconds as number) >= 0
          ? Math.round(request.durationSeconds as number)
          : 0;

      return {
        ok: true,
        asset: {
          messageId: request.messageId,
          storageProvider: 'supabase',
          storageBucket: bucket,
          storagePath,
          temporaryUrl: signedData.signedUrl,
          signedUrl: signedData.signedUrl,
          mimeType: request.mimeType,
          extension: request.extension,
          fileName: request.fileName,
          sizeBytes: request.blob.size,
          durationSeconds,
        },
      };
    } catch (err: any) {
      return {
        ok: false,
        error: err?.message || 'Erro inesperado ao enviar arquivo de mídia.',
      };
    }
  },

  async getTemporaryUrl(
    ref: MediaStorageRef,
    expiresInSeconds: number = DEFAULT_TEMP_URL_EXPIRES_SECONDS
  ): Promise<string | null> {
    if (!ref.bucket || !isValidStorageObjectPath(ref.path)) return null;

    await ensureSupabaseConfig();
    if (!isSupabaseConfigured) return null;

    try {
      const { data, error } = await supabase.storage
        .from(ref.bucket)
        .createSignedUrl(ref.path, expiresInSeconds);
      if (error || !data?.signedUrl) return null;
      return data.signedUrl;
    } catch {
      return null;
    }
  },

  async download(ref: MediaStorageRef): Promise<Blob | null> {
    if (!ref.bucket || !isValidStorageObjectPath(ref.path)) return null;

    await ensureSupabaseConfig();
    if (!isSupabaseConfigured) return null;

    try {
      const { data, error } = await supabase.storage.from(ref.bucket).download(ref.path);
      if (error || !data) return null;
      return data;
    } catch {
      return null;
    }
  },
};

/**
 * Ponto de extensão preparado para provedores S3 compatíveis hospedados em VPS
 * (ex.: MinIO, Cloudflare R2, Wasabi, Ceph) via endpoints server-side com URLs pré-assinadas.
 */
const unconfiguredS3MediaStorageProvider: MediaStorageProvider = {
  id: 's3',

  async upload(): Promise<MediaUploadResult> {
    return {
      ok: false,
      error:
        'Provedor de armazenamento S3 compatível ainda não foi configurado neste ambiente.',
    };
  },

  async getTemporaryUrl(): Promise<string | null> {
    return null;
  },

  async download(): Promise<Blob | null> {
    return null;
  },
};

const providerRegistry = new Map<MediaStorageProviderId, MediaStorageProvider>([
  ['supabase', supabaseMediaStorageProvider],
  ['s3', unconfiguredS3MediaStorageProvider],
]);

let configuredDefaultProvider: MediaStorageProviderId | null = null;

function readEnvDefaultProvider(): MediaStorageProviderId {
  try {
    const envVal = (import.meta as any)?.env?.VITE_MEDIA_STORAGE_PROVIDER;
    if (typeof envVal === 'string' && envVal.trim()) {
      return envVal.trim().toLowerCase() as MediaStorageProviderId;
    }
  } catch {
    // Ambiente Node/SSR sem import.meta.env
  }
  return DEFAULT_MEDIA_STORAGE_PROVIDER;
}

export function registerMediaStorageProvider(provider: MediaStorageProvider): void {
  providerRegistry.set(provider.id.toLowerCase() as MediaStorageProviderId, provider);
}

export function getActiveMediaStorageProviderId(): MediaStorageProviderId {
  return configuredDefaultProvider || readEnvDefaultProvider();
}

export function setActiveMediaStorageProvider(providerId: MediaStorageProviderId | null): void {
  configuredDefaultProvider = providerId
    ? (providerId.trim().toLowerCase() as MediaStorageProviderId)
    : null;
}

export function getMediaStorageProvider(
  providerId?: MediaStorageProviderId | null
): MediaStorageProvider | null {
  const key = (providerId || getActiveMediaStorageProviderId())
    .trim()
    .toLowerCase() as MediaStorageProviderId;
  return providerRegistry.get(key) || null;
}

export async function uploadMediaToStorage(
  request: MediaUploadRequest,
  providerId?: MediaStorageProviderId | null
): Promise<MediaUploadResult> {
  const targetId = providerId || getActiveMediaStorageProviderId();
  const provider = getMediaStorageProvider(targetId);
  if (!provider) {
    return {
      ok: false,
      error: `Provedor de armazenamento '${targetId}' não está registrado.`,
    };
  }
  return provider.upload(request);
}

export async function getTemporaryMediaUrl(
  ref: MediaStorageRef,
  expiresInSeconds: number = DEFAULT_TEMP_URL_EXPIRES_SECONDS
): Promise<string | null> {
  const provider = getMediaStorageProvider(ref.provider);
  if (!provider) return null;
  return provider.getTemporaryUrl(ref, expiresInSeconds);
}

export async function downloadMediaFromStorage(
  ref: MediaStorageRef
): Promise<Blob | null> {
  const provider = getMediaStorageProvider(ref.provider);
  if (!provider || typeof provider.download !== 'function') return null;
  return provider.download(ref);
}

/**
 * Resolve uma URL utilizável para reprodução/visualização:
 * 1. Se houver referência de objeto (`provider`, `bucket`, `path`) e `forceRefresh` ou ausência de fallback válido,
 *    solicita uma nova URL temporária ao provedor correspondente.
 * 2. Preserva compatibilidade com arquivos antigos que possuem apenas URL direta legada (`fallbackUrl`).
 */
export async function resolveMediaPlaybackUrl(params: {
  storageRef?: MediaStorageRef | null;
  fallbackUrl?: string | null;
  forceRefresh?: boolean;
  expiresInSeconds?: number;
}): Promise<string | null> {
  const {
    storageRef = null,
    fallbackUrl = null,
    forceRefresh = false,
    expiresInSeconds = DEFAULT_TEMP_URL_EXPIRES_SECONDS,
  } = params;

  const cleanFallback = typeof fallbackUrl === 'string' ? fallbackUrl.trim() : '';

  if (storageRef && (forceRefresh || !cleanFallback || isTemporarySignedStorageUrl(cleanFallback))) {
    const resolved = await getTemporaryMediaUrl(storageRef, expiresInSeconds);
    if (resolved) return resolved;
  }

  if (cleanFallback) return cleanFallback;

  if (storageRef) {
    return getTemporaryMediaUrl(storageRef, expiresInSeconds);
  }

  return null;
}
