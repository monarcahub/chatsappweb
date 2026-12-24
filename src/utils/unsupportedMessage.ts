export interface UnsupportedMessageCandidate {
  senderType?: string | null;
  sender_type?: string | null;
  contentType?: string | null;
  content_type?: string | null;
  content?: string | null;
  metadata?: Record<string, any> | null;
}

const INCOMING_CUSTOMER_SENDERS = new Set(['contact', 'customer', 'client', 'lead']);

const SUPPORTED_CONTENT_TYPES = new Set([
  'audio',
  'ptt',
  'voice',
  'image',
  'photo',
  'video',
  'document',
  'file',
  'sticker',
  'reaction',
  'location',
  'contacts',
  'contact',
  'vcard',
  'interactive',
  'button',
  'list',
  'order',
  'template',
]);

function normalizeText(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

function hasMetaUnsupportedError(metadata: Record<string, any>): boolean {
  const directCode = metadata.error_code ?? metadata.errorCode ?? metadata.code;
  if (directCode !== undefined && String(directCode).trim() === '131051') {
    return true;
  }

  const errorsList = metadata.errors;
  if (Array.isArray(errorsList)) {
    for (const err of errorsList) {
      if (!err || typeof err !== 'object') continue;
      if (String(err.code ?? '').trim() === '131051') return true;
      const titleNorm = normalizeText(err.title || err.message || '');
      if (
        titleNorm.includes('message type is currently not supported') ||
        titleNorm.includes('unsupported message type')
      ) {
        return true;
      }
    }
  }

  return false;
}

function isExplicitlyUnsupportedMetaFlag(metadata: Record<string, any>): boolean {
  return (
    metadata.unsupported === true ||
    metadata.is_unsupported === true ||
    metadata.isUnsupported === true ||
    hasMetaUnsupportedError(metadata)
  );
}

/**
 * Identifica de forma estrita se uma mensagem recebida do cliente é realmente
 * uma mensagem não suportada pela API oficial do WhatsApp.
 *
 * Regras:
 * 1) Deve ser mensagem recebida do cliente (nunca fromMe, agent, ai, bot, coexistence_mobile ou system).
 * 2) Prioriza content_type e metadata (type, flags de unsupported e código Meta 131051).
 * 3) Nunca confunde formatos suportados (áudio, imagem, vídeo, documento, sticker, reação, etc.).
 * 4) Usa a frase de fallback do sistema apenas quando o tipo/metadata não indicar formato suportado.
 */
export function isUnsupportedWhatsAppMessage(msg: UnsupportedMessageCandidate): boolean {
  const rawSender = normalizeText(msg.sender_type ?? msg.senderType ?? '');
  if (!INCOMING_CUSTOMER_SENDERS.has(rawSender)) {
    return false;
  }

  const metadata =
    msg.metadata && typeof msg.metadata === 'object' ? msg.metadata : {};

  // Ignora ecos de celular físico / coexistência, eventos de sistema e mensagens de ausência
  if (
    metadata.fromMe === true ||
    metadata.from_me === true ||
    metadata.viaCoexistence === true ||
    metadata.isSystemEvent === true ||
    metadata.is_system_event === true ||
    metadata.isAwayMessage === true ||
    metadata.is_away_message === true ||
    metadata.away_message === true ||
    metadata.isOutOfOffice === true
  ) {
    return false;
  }

  const contentType = normalizeText(msg.content_type ?? msg.contentType ?? '');
  const metaType = normalizeText(
    metadata.type ??
      metadata.message_type ??
      metadata.messageType ??
      metadata.whatsapp_type ??
      metadata.raw_type ??
      metadata.original_type ??
      ''
  );

  // Prioridade 1: sinais explícitos de tipo/metadata
  if (
    contentType === 'unsupported' ||
    metaType === 'unsupported' ||
    isExplicitlyUnsupportedMetaFlag(metadata)
  ) {
    return true;
  }

  // Exclui explicitamente formatos suportados normalmente pelo sistema
  if (
    (contentType && SUPPORTED_CONTENT_TYPES.has(contentType)) ||
    (metaType && SUPPORTED_CONTENT_TYPES.has(metaType))
  ) {
    return false;
  }

  // Prioridade 2: frase exata de fallback gerada pelo sistema/n8n
  const contentNorm = normalizeText(msg.content ?? '');
  if (!contentNorm) return false;

  const strippedContent = contentNorm.replace(/^[^a-z0-9[\]]+\s*/i, '').trim();

  if (
    contentNorm.includes('essa mensagem nao pode ser processada pela api do whatsapp') ||
    contentNorm.includes('nao pode ser processada pela api do whatsapp')
  ) {
    return true;
  }

  if (
    strippedContent.startsWith('mensagem nao suportada') &&
    contentNorm.includes('verifique no aplicativo whatsapp business')
  ) {
    return true;
  }

  if (
    strippedContent === 'mensagem nao suportada' ||
    strippedContent === '[mensagem nao suportada]' ||
    contentNorm === '[unsupported]'
  ) {
    return true;
  }

  return false;
}
