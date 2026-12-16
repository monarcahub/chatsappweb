import { Message, SanitizedMetaAdReferral } from '../types';

export interface LatestConversationAdReferral {
  referral: SanitizedMetaAdReferral;
  messageId: string;
  createdAt?: string;
}

/**
 * Valida URLs externas vindas de metadados da Meta, permitindo exclusivamente
 * protocolos http: e https: sem credenciais embutidas (bloqueia javascript:, data:, etc.).
 */
export function sanitizeExternalHttpUrl(rawUrl: unknown): string | undefined {
  if (typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return undefined;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return undefined;
    }
    if (parsed.username || parsed.password) {
      return undefined;
    }
    return parsed.toString();
  } catch {
    return undefined;
  }
}

/**
 * Sanitiza textos externos recebidos no payload da Meta, garantindo retorno seguro como string pura.
 */
export function sanitizeMetaText(rawValue: unknown, preserveNewlines = false): string | undefined {
  if (typeof rawValue !== 'string' && typeof rawValue !== 'number') {
    return undefined;
  }
  const str = String(rawValue)
    .replace(/\u0000/g, '')
    .replace(preserveNewlines ? /[\u0001-\u0009\u000B-\u001F\u007F]/g : /[\u0001-\u001F\u007F]/g, ' ')
    .trim();

  return str.length > 0 ? str : undefined;
}

function normalizeMediaType(
  rawMediaType: unknown,
  videoUrl?: string
): {
  mediaType?: 'image' | 'video' | 'other';
  mediaTypeLabel?: 'Imagem' | 'Vídeo';
} {
  const normalized = typeof rawMediaType === 'string' ? rawMediaType.trim().toLowerCase() : '';

  if (normalized === 'video' || normalized === 'reel') {
    return { mediaType: 'video', mediaTypeLabel: 'Vídeo' };
  }
  if (normalized === 'image' || normalized === 'photo' || normalized === 'picture') {
    return { mediaType: 'image', mediaTypeLabel: 'Imagem' };
  }
  if (!normalized && videoUrl) {
    return { mediaType: 'video', mediaTypeLabel: 'Vídeo' };
  }
  if (normalized) {
    return { mediaType: 'other', mediaTypeLabel: undefined };
  }
  return {};
}

/**
 * Extrai e sanitiza os dados de anúncio da Meta a partir de `metadata.referral`.
 * Nunca expõe `ctwa_clid` nem presume plataforma a partir do domínio de `source_url`.
 */
export function extractMetaAdReferral(metadata: unknown): SanitizedMetaAdReferral | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return null;
  }

  const metaObj = metadata as Record<string, unknown>;
  if (metaObj.isSystemEvent === true) {
    return null;
  }

  const rawReferral = metaObj.referral;
  if (!rawReferral || typeof rawReferral !== 'object' || Array.isArray(rawReferral)) {
    return null;
  }

  const ref = rawReferral as Record<string, unknown>;
  const sourceType =
    typeof ref.source_type === 'string' ? ref.source_type.trim().toLowerCase() : '';

  if (sourceType !== 'ad') {
    return null;
  }

  const sourceId = sanitizeMetaText(ref.source_id);
  const sourceUrl = sanitizeExternalHttpUrl(ref.source_url);
  const headline = sanitizeMetaText(ref.headline);
  const body = sanitizeMetaText(ref.body, true);
  const videoUrl = sanitizeExternalHttpUrl(ref.video_url);
  const thumbnailUrl =
    sanitizeExternalHttpUrl(ref.thumbnail_url) || sanitizeExternalHttpUrl(ref.image_url);

  const { mediaType, mediaTypeLabel } = normalizeMediaType(ref.media_type, videoUrl);

  return {
    sourceType: 'ad',
    ...(sourceId ? { sourceId } : {}),
    ...(sourceUrl ? { sourceUrl } : {}),
    ...(headline ? { headline } : {}),
    ...(body ? { body } : {}),
    ...(mediaType ? { mediaType } : {}),
    ...(mediaTypeLabel ? { mediaTypeLabel } : {}),
    ...(thumbnailUrl ? { thumbnailUrl } : {}),
    ...(videoUrl ? { videoUrl } : {}),
  };
}

function getSafeTimestampMs(createdAt?: string): number {
  if (!createdAt) return 0;
  const parsed = new Date(createdAt).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Recupera o anúncio Meta mais recente dentre uma lista de mensagens em memória,
 * ignorando eventos de sistema e mensagens de saída.
 */
export function findLatestMetaAdReferralInMessages(
  messages: Message[]
): LatestConversationAdReferral | null {
  if (!Array.isArray(messages) || messages.length === 0) {
    return null;
  }

  let best: LatestConversationAdReferral | null = null;
  let bestTimeMs = -1;

  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i];
    if (!msg) continue;

    const rawSender = String(msg.sender_type || msg.senderType || '').toLowerCase().trim();
    if (
      msg.senderType === 'system' ||
      rawSender === 'system' ||
      msg.metadata?.isSystemEvent === true
    ) {
      continue;
    }

    const isIncoming =
      rawSender === '' ||
      rawSender === 'contact' ||
      rawSender === 'customer' ||
      rawSender === 'client' ||
      rawSender === 'lead' ||
      msg.senderType === 'contact' ||
      msg.senderType === 'customer';

    if (!isIncoming) continue;

    const referral = extractMetaAdReferral(msg.metadata);
    if (!referral) continue;

    const timeMs = getSafeTimestampMs(msg.createdAt);
    if (!best || timeMs >= bestTimeMs) {
      best = {
        referral,
        messageId: msg.id,
        createdAt: msg.createdAt,
      };
      bestTimeMs = timeMs;
    }
  }

  return best;
}

/**
 * Seleciona o anúncio mais recente comparando a consulta completa no banco com o estado em memória.
 */
export function pickMoreRecentAdReferral(
  dbReferral: LatestConversationAdReferral | null,
  memoryReferral: LatestConversationAdReferral | null
): LatestConversationAdReferral | null {
  if (!dbReferral) return memoryReferral;
  if (!memoryReferral) return dbReferral;

  const dbTime = getSafeTimestampMs(dbReferral.createdAt);
  const memTime = getSafeTimestampMs(memoryReferral.createdAt);
  return memTime > dbTime ? memoryReferral : dbReferral;
}
