import { Conversation, Message, MessageContentType, MessageSenderType } from '../types';

const SAFE_FILTER_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value?: string | null): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

/**
 * Remove caracteres especiais do PostgREST/LIKE para evitar quebra de sintaxe em filtros .or() / .ilike().
 */
export function sanitizePostgrestSearchTerm(raw: string): string {
  return String(raw || '')
    .replace(/[,()*%\\"';]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

/**
 * Monta a expressão `.or(...)` segura para busca remota de conversas por contatos correspondentes ou última mensagem.
 */
export function buildConversationSearchOrFilter(params: {
  sanitizedTerm: string;
  matchedContactIds: string[];
}): string | null {
  const cleanTerm = sanitizePostgrestSearchTerm(params.sanitizedTerm);
  const safeIds = Array.from(
    new Set(
      (params.matchedContactIds || [])
        .map((id) => String(id || '').trim())
        .filter((id) => id.length > 0 && SAFE_FILTER_ID_REGEX.test(id))
    )
  ).slice(0, 100);

  const clauses: string[] = [];
  if (safeIds.length > 0) {
    clauses.push(`contact_id.in.(${safeIds.join(',')})`);
  }
  if (cleanTerm.length > 0) {
    clauses.push(`last_message_text.ilike.%${cleanTerm}%`);
  }

  return clauses.length > 0 ? clauses.join(',') : null;
}

export function chunkArray<T>(items: T[], chunkSize: number): T[][] {
  if (!Array.isArray(items) || items.length === 0) return [];
  const size = Math.max(1, Math.floor(chunkSize));
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

function toTimestampMs(value?: string | null): number | null {
  if (!value) return null;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
}

export interface ResolveLastMessageParams {
  rowLastMessageText?: string | null;
  rowLastMessageAt?: string | null;
  hasLatestMsg: boolean;
  latestMsgContent?: string | null;
  latestMsgCreatedAt?: string | null;
  prevConv?: Pick<Conversation, 'lastMessage' | 'updatedAt'>;
  isAudioMsg: boolean;
  senderType: MessageSenderType;
  status: Message['status'];
  contentType: MessageContentType;
  mediaDuration?: string;
  formatTime: (iso?: string | null) => string;
}

/**
 * Resolve a prévia da última mensagem sem degradar metadados quando a conversa
 * não está coberta pelo pré-carregamento parcial de mensagens recentes.
 */
export function resolveConversationLastMessage(
  params: ResolveLastMessageParams
): Conversation['lastMessage'] {
  const {
    rowLastMessageText,
    rowLastMessageAt,
    hasLatestMsg,
    latestMsgContent,
    latestMsgCreatedAt,
    prevConv,
    isAudioMsg,
    senderType,
    status,
    contentType,
    mediaDuration,
    formatTime,
  } = params;

  const trimmedRowText = typeof rowLastMessageText === 'string' ? rowLastMessageText.trim() : '';

  if (!hasLatestMsg && prevConv?.lastMessage) {
    const prevText = String(prevConv.lastMessage.text || '').trim();
    const rowTimeMs = toTimestampMs(rowLastMessageAt);
    const prevTimeMs = toTimestampMs(prevConv.updatedAt);

    const timeMatches =
      rowTimeMs === null
        ? Boolean(prevConv.updatedAt)
        : prevTimeMs !== null && Math.abs(rowTimeMs - prevTimeMs) <= 1000;

    const textMatches =
      trimmedRowText.length === 0
        ? prevText.length > 0
        : prevText === trimmedRowText;

    if (timeMatches && textMatches) {
      return prevConv.lastMessage;
    }
  }

  return {
    text:
      rowLastMessageText ||
      (isAudioMsg ? 'audio' : latestMsgContent || 'Conversa iniciada'),
    timestamp: formatTime(rowLastMessageAt || latestMsgCreatedAt),
    senderType,
    status,
    contentType,
    mediaDuration,
  };
}

/**
 * Mescla uma lista recém-buscada (`primary`) com conversas já carregadas (`existing`),
 * preservando páginas anteriores e resultados remotos sem duplicatas e mantendo ordem por `updatedAt DESC`.
 */
export function mergeConversationsLists(
  primary: Conversation[],
  existing: Conversation[],
  options?: {
    deletedSeqMap?: Map<string, { seq: number }>;
    snapshotStartSeq?: number;
  }
): Conversation[] {
  const byId = new Map<string, Conversation>();
  const deletedSeqMap = options?.deletedSeqMap;
  const snapshotStartSeq = options?.snapshotStartSeq;

  const isTombstoned = (id: string): boolean => {
    if (!deletedSeqMap || snapshotStartSeq === undefined) return false;
    const entry = deletedSeqMap.get(id);
    return Boolean(entry && entry.seq > snapshotStartSeq);
  };

  for (const conv of primary) {
    if (!conv?.id || isTombstoned(conv.id)) continue;
    byId.set(conv.id, conv);
  }

  for (const conv of existing) {
    if (!conv?.id || byId.has(conv.id) || isTombstoned(conv.id)) continue;
    byId.set(conv.id, conv);
  }

  return Array.from(byId.values()).sort((a, b) => {
    const timeA = toTimestampMs(a.updatedAt) ?? 0;
    const timeB = toTimestampMs(b.updatedAt) ?? 0;
    if (timeA !== timeB) return timeB - timeA;
    return String(b.id).localeCompare(String(a.id));
  });
}
