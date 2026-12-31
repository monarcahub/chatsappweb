import { ChannelType, Message } from '../types';
import { ChannelSummary } from './channelDisplay';

export const WHATSAPP_24H_WINDOW_MS = 24 * 60 * 60 * 1000;
export const WHATSAPP_WARNING_THRESHOLD_MS = 2 * 60 * 60 * 1000;
/** TTL para exibição em tela enquanto a janela está aberta e longe da expiração (revalidação guiada por expires_at + Realtime). */
export const WHATSAPP_WINDOW_CACHE_TTL_MS = 10 * 60 * 1000;
/** TTL mais longo para canais sabidamente não-oficiais ou não-WhatsApp (invalidado via Realtime de channels). */
export const WHATSAPP_WINDOW_NON_APPLICABLE_TTL_MS = 15 * 60 * 1000;
/** TTL curto de retry quando o provedor retorna 'unknown'. */
export const WHATSAPP_WINDOW_UNKNOWN_RETRY_TTL_MS = 15 * 1000;
/** Margem de segurança antes da expiração para considerar cache válido em tela. */
export const WHATSAPP_WINDOW_EXPIRY_MARGIN_MS = 60 * 1000;
export const MIN_VALID_META_TIMESTAMP_MS = Date.UTC(2010, 0, 1);

export const WHATSAPP_WINDOW_EXPIRED_MESSAGE =
  'Janela de atendimento encerrada. O período de 24 horas para envio de mensagens expirou. Aguarde uma nova mensagem do cliente ou utilize um modelo aprovado pela Meta.';

export const WHATSAPP_CHANNEL_UNKNOWN_MESSAGE =
  'Não foi possível confirmar o provedor deste canal WhatsApp. Envio bloqueado por segurança até que a configuração do canal seja validada.';

export type WhatsAppChannelClassification =
  | 'meta_official'
  | 'non_official'
  | 'not_whatsapp'
  | 'unknown';

export type WhatsAppWindowStatus =
  | 'not_applicable'
  | 'loading'
  | 'open'
  | 'warning'
  | 'expired';

export interface WhatsAppWindowSnapshot {
  channelClassification: WhatsAppChannelClassification;
  isApplicable: boolean;
  lastInteractionAtMs: number | null;
  expiresAtMs: number | null;
  serverNowOffsetMs: number;
  source: 'rpc' | 'fallback_query' | 'realtime' | 'memory';
  checkedAtMs: number;
  seq: number;
  accountId?: string | null;
  channelId?: string | null;
}

/**
 * Avalia se um snapshot em cache pode ser reutilizado com segurança sem nova RPC.
 * - Para envio (forSend=true) em canais meta_official ou unknown: SEMPRE revalida no servidor
 *   para impedir envios fora da janela por cache desatualizado.
 * - Para exibição (forSend=false): utiliza expires_at + server_now localmente, mantendo o cache
 *   ativo enquanto estiver válido ou até receber nova interação elegível via Realtime.
 */
export function isWindowSnapshotCacheValid(
  snapshot: WhatsAppWindowSnapshot | undefined | null,
  options?: { forSend?: boolean; nowMs?: number }
): boolean {
  if (!snapshot) return false;
  const nowMs = options?.nowMs ?? Date.now();
  const ageMs = nowMs - snapshot.checkedAtMs;
  if (ageMs < 0) return false;

  if (snapshot.channelClassification === 'unknown') {
    if (options?.forSend) return false;
    return ageMs < WHATSAPP_WINDOW_UNKNOWN_RETRY_TTL_MS;
  }

  if (!snapshot.isApplicable) {
    // Canais não-WhatsApp e não-oficiais (invalidados em Realtime quando channels muda)
    const maxNonAppAge = options?.forSend
      ? WHATSAPP_WINDOW_CACHE_TTL_MS
      : WHATSAPP_WINDOW_NON_APPLICABLE_TTL_MS;
    return ageMs < maxNonAppAge;
  }

  // Para envio em canal oficial da Meta, força sempre validação definitiva no servidor.
  if (options?.forSend) {
    return false;
  }

  // Para exibição em canal oficial da Meta: evita polling constante usando expires_at + server_now
  if (snapshot.source === 'memory') {
    return false;
  }

  if (ageMs >= WHATSAPP_WINDOW_CACHE_TTL_MS) {
    return false;
  }

  const syncedNowMs = nowMs + snapshot.serverNowOffsetMs;
  const expiresAt =
    snapshot.expiresAtMs ??
    (snapshot.lastInteractionAtMs !== null
      ? snapshot.lastInteractionAtMs + WHATSAPP_24H_WINDOW_MS
      : null);

  // Se já expirou e foi validada por fonte autoritativa (RPC/Realtime/fallback),
  // mantém em cache até nova interação elegível via Realtime ou expiração do TTL.
  if (expiresAt === null || expiresAt <= syncedNowMs) {
    return true;
  }

  // Se estiver aberta e prestes a expirar (< 60s), permite revalidação quando requisitado após margem
  return expiresAt - syncedNowMs > WHATSAPP_WINDOW_EXPIRY_MARGIN_MS;
}

/** Compara se dois snapshots produzem exatamente o mesmo estado efetivo (evita re-renders inúteis). */
export function areWindowSnapshotsEqual(
  a: WhatsAppWindowSnapshot | undefined | null,
  b: WhatsAppWindowSnapshot | undefined | null
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.channelClassification === b.channelClassification &&
    a.isApplicable === b.isApplicable &&
    a.lastInteractionAtMs === b.lastInteractionAtMs &&
    a.expiresAtMs === b.expiresAtMs &&
    a.source === b.source &&
    a.accountId === b.accountId &&
    a.channelId === b.channelId
  );
}

export interface WhatsAppWindowState {
  status: WhatsAppWindowStatus;
  channelClassification: WhatsAppChannelClassification;
  isApplicable: boolean;
  isLoading: boolean;
  isExpired: boolean;
  canSendFreeform: boolean;
  /** Futuro gancho para integração com templates aprovados pela Meta. */
  canSendMetaTemplate: boolean;
  lastInteractionAtMs: number | null;
  expiresAtMs: number | null;
  remainingMs: number;
  formattedRemaining: string;
}

export interface WindowMessageCandidate {
  sender_type?: string | null;
  senderType?: string | null;
  content_type?: string | null;
  contentType?: string | null;
  created_at?: string | null;
  createdAt?: string | null;
  metadata?: Record<string, any> | null;
}

const ELIGIBLE_CUSTOMER_SENDERS = new Set(['customer', 'contact']);

const NON_ELIGIBLE_CONTENT_TYPES = new Set([
  'status',
  'receipt',
  'read_receipt',
  'delivery_receipt',
  'system',
  'event',
  'notification',
]);

const INBOUND_CALL_DIRECTIONS = new Set([
  'inbound',
  'incoming',
  'user_initiated',
  'customer_initiated',
]);

const OUTBOUND_CALL_DIRECTIONS = new Set([
  'outbound',
  'outgoing',
  'business_initiated',
]);

const ACCEPTED_CALL_EVENTS = new Set(['accepted', 'connected', 'answered']);
const FAILED_CALL_EVENTS = new Set(['failed', 'error']);

function toBooleanFlag(value: unknown): boolean {
  if (value === true) return true;
  if (typeof value === 'string') {
    const norm = value.trim().toLowerCase();
    return norm === 'true' || norm === '1';
  }
  return false;
}

function readSanitizedChannelFields(channel: ChannelSummary): {
  apiType: string;
  phoneNumberId: string;
} {
  const cfg = channel.config && typeof channel.config === 'object' ? channel.config : {};

  const apiType = String(
    channel.api_type ?? channel.api_type_camel ?? cfg.api_type ?? cfg.apiType ?? ''
  )
    .trim()
    .toLowerCase();
  const phoneNumberId = String(
    channel.phone_number_id ??
      channel.phone_number_id_camel ??
      cfg.phone_number_id ??
      cfg.phoneNumberId ??
      ''
  ).trim();

  return {
    apiType,
    phoneNumberId,
  };
}

/**
 * Classificação unificada (espelhada exatamente na RPC check_whatsapp_24h_window):
 * - 'not_whatsapp': Instagram, Telegram, Webchat etc.
 * - 'non_official': api_type = 'monarcahub_standard' ou 'evolution_qr'.
 * - 'meta_official': exige api_type = 'meta_official' E phone_number_id preenchido.
 *   (coexistence_enabled isoladamente NÃO classifica como Meta Oficial.)
 * - 'unknown': configuração ausente, incompleta ou não identificada.
 */
export function classifyWhatsAppChannel(
  channel?: ChannelSummary | null,
  fallbackType?: ChannelType | string | null
): WhatsAppChannelClassification {
  const rawType = String(channel?.type ?? fallbackType ?? '').trim().toLowerCase();
  if (!rawType) {
    return 'unknown';
  }
  if (rawType !== 'whatsapp') {
    return 'not_whatsapp';
  }
  if (!channel) {
    return 'unknown';
  }

  const { apiType, phoneNumberId } = readSanitizedChannelFields(channel);

  // 1. Canais não oficiais explícitos
  if (apiType === 'monarcahub_standard' || apiType === 'evolution_qr') {
    return 'non_official';
  }

  // 2. API Oficial da Meta exige api_type = 'meta_official' E phone_number_id preenchido
  if (apiType === 'meta_official' && phoneNumberId.length > 0) {
    return 'meta_official';
  }

  // 3. Configuração ausente, incompleta ou não identificada
  return 'unknown';
}

export function isMetaOfficialWhatsAppChannel(
  channel?: ChannelSummary | null,
  fallbackType?: ChannelType | string | null
): boolean {
  return classifyWhatsAppChannel(channel, fallbackType) === 'meta_official';
}

/**
 * Preserva envios explícitos de modelos (templates) aprovados pela Meta.
 */
export function isMetaApprovedTemplateSend(
  contentType?: string | null,
  metadata?: Record<string, any> | null
): boolean {
  return (
    String(contentType ?? '').trim().toLowerCase() === 'template' &&
    Boolean(metadata?.isMetaTemplate === true)
  );
}

/**
 * Converte timestamps em segundos Unix (9–11 dígitos), milissegundos Unix (12–15 dígitos)
 * ou ISO string para ms UTC, descartando timestamps inválidos, anteriores a 2010
 * ou futuros (quando referenceNowMs é fornecido). Regra idêntica à RPC no Supabase.
 */
export function parseMetaTimestampMs(
  value: unknown,
  referenceNowMs?: number
): number | null {
  if (value === null || value === undefined || value === '') return null;

  let parsed: number | null = null;

  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    const rounded = Math.trunc(value);
    if (rounded >= 100_000_000 && rounded < 100_000_000_000) {
      parsed = rounded * 1000;
    } else if (rounded >= 100_000_000_000 && rounded < 1_000_000_000_000_000) {
      parsed = rounded;
    } else {
      return null;
    }
  } else if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;

    if (/^[0-9]{9,11}$/.test(trimmed)) {
      const numeric = Number(trimmed);
      parsed = Number.isFinite(numeric) && numeric > 0 ? numeric * 1000 : null;
    } else if (/^[0-9]{12,15}$/.test(trimmed)) {
      const numeric = Number(trimmed);
      parsed = Number.isFinite(numeric) && numeric > 0 ? numeric : null;
    } else {
      const dateMs = Date.parse(trimmed);
      parsed = Number.isFinite(dateMs) && dateMs > 0 ? dateMs : null;
    }
  }

  if (parsed === null || !Number.isFinite(parsed) || parsed < MIN_VALID_META_TIMESTAMP_MS) {
    return null;
  }

  if (
    typeof referenceNowMs === 'number' &&
    Number.isFinite(referenceNowMs) &&
    parsed > referenceNowMs
  ) {
    return null;
  }

  return parsed;
}

function isHistoricalImportRecord(metadata: Record<string, any>): boolean {
  const source = String(metadata.source ?? metadata.origin ?? '').trim().toLowerCase();
  return (
    toBooleanFlag(metadata.isImported) ||
    toBooleanFlag(metadata.is_imported) ||
    toBooleanFlag(metadata.imported) ||
    toBooleanFlag(metadata.isHistoricalImport) ||
    toBooleanFlag(metadata.is_historical_import) ||
    toBooleanFlag(metadata.historySync) ||
    toBooleanFlag(metadata.history_sync) ||
    source === 'history_sync' ||
    source === 'historical_import' ||
    source === 'import'
  );
}

function isCallRecord(metadata: Record<string, any>, contentType: string): boolean {
  const metaType = String(metadata.type ?? metadata.event_type ?? metadata.eventType ?? '')
    .trim()
    .toLowerCase();
  return (
    contentType === 'call' ||
    contentType === 'voice_call' ||
    metaType === 'call' ||
    metaType === 'voice_call' ||
    Boolean(metadata.call && typeof metadata.call === 'object')
  );
}

/**
 * Avalia elegibilidade de chamadas conforme regras da API de Chamadas da Meta:
 * - Chamadas recebidas (inbound / user_initiated / customer_initiated) renovam a janela (salvo falha técnica).
 * - Chamadas iniciadas pela empresa (outbound / business_initiated) renovam SOMENTE se aceitas/atendidas pelo cliente.
 */
function isEligibleCallEvent(
  metadata: Record<string, any>,
  rawSender: string
): boolean {
  const callObj = metadata.call && typeof metadata.call === 'object' ? metadata.call : {};
  const direction = String(metadata.direction ?? callObj.direction ?? '')
    .trim()
    .toLowerCase();
  const callEvent = String(
    metadata.call_event ??
      metadata.callEvent ??
      callObj.event ??
      callObj.status ??
      ''
  )
    .trim()
    .toLowerCase();
  const acceptedFlag = toBooleanFlag(metadata.accepted) || toBooleanFlag(callObj.accepted);
  const rawDuration = Number(callObj.duration ?? metadata.duration ?? 0);
  const hasPositiveDuration = Number.isFinite(rawDuration) && rawDuration > 0;
  const acceptedByCustomer =
    acceptedFlag ||
    ACCEPTED_CALL_EVENTS.has(callEvent) ||
    (callEvent === 'completed' && hasPositiveDuration);

  if (OUTBOUND_CALL_DIRECTIONS.has(direction)) {
    return acceptedByCustomer;
  }

  if (INBOUND_CALL_DIRECTIONS.has(direction)) {
    return !FAILED_CALL_EVENTS.has(callEvent);
  }

  // Direção omitida: se remetente for o cliente, trata como chamada recebida; caso contrário exige aceite
  if (ELIGIBLE_CUSTOMER_SENDERS.has(rawSender)) {
    return !FAILED_CALL_EVENTS.has(callEvent);
  }

  return acceptedByCustomer;
}

/**
 * Extrai o timestamp original da Meta (quando disponível), descartando timestamps
 * inválidos ou futuros. Para mensagens importadas de histórico sem timestamp original
 * da Meta, retorna null para jamais usar a data de importação como nova interação.
 */
export function extractOriginalInteractionTimestampMs(
  msg: WindowMessageCandidate,
  referenceNowMs: number = Date.now()
): number | null {
  const metadata = msg.metadata && typeof msg.metadata === 'object' ? msg.metadata : {};

  const metaCandidates = [
    metadata.meta_timestamp,
    metadata.metaTimestamp,
    metadata.original_timestamp,
    metadata.originalTimestamp,
    metadata.whatsapp_timestamp,
    metadata.whatsappTimestamp,
    metadata.message_timestamp,
    metadata.messageTimestamp,
    metadata.raw_timestamp,
    metadata.rawTimestamp,
    metadata.timestamp,
    metadata.call?.timestamp,
  ];

  let sawMetaTimestampCandidate = false;
  for (const candidate of metaCandidates) {
    if (candidate === null || candidate === undefined || candidate === '') continue;
    const rawParsed = parseMetaTimestampMs(candidate);
    if (rawParsed !== null) {
      sawMetaTimestampCandidate = true;
      // Descarta timestamp futuro sem usar created_at como substituto
      if (rawParsed > referenceNowMs) {
        return null;
      }
      return rawParsed;
    }
    sawMetaTimestampCandidate = true;
  }

  // Se houve candidato de timestamp da Meta mas todos eram inválidos, descarta se for importação histórica
  if (sawMetaTimestampCandidate && isHistoricalImportRecord(metadata)) {
    return null;
  }

  // Nunca usar data de importação de histórico como nova interação do cliente
  if (isHistoricalImportRecord(metadata)) {
    return null;
  }

  return parseMetaTimestampMs(msg.created_at ?? msg.createdAt, referenceNowMs);
}

/**
 * Verifica se um registro de public.messages é uma interação elegível para abrir
 * ou renovar a janela de 24 horas da API Oficial do WhatsApp.
 *
 * Avalia eventos de chamada primeiro para preservar chamadas iniciadas pela empresa
 * que tenham sido aceitas pelo cliente (mesmo se sender_type='agent' ou fromMe=true).
 */
export function isEligibleWindowInteraction(
  msg: WindowMessageCandidate,
  referenceNowMs: number = Date.now()
): boolean {
  const metadata = msg.metadata && typeof msg.metadata === 'object' ? msg.metadata : {};
  const rawSender = String(msg.sender_type ?? msg.senderType ?? '').trim().toLowerCase();
  const contentType = String(msg.content_type ?? msg.contentType ?? '').trim().toLowerCase();

  // Ignora sempre confirmações de leitura, eventos de status puro e mensagens automáticas de ausência
  if (
    toBooleanFlag(metadata.isStatusEvent) ||
    toBooleanFlag(metadata.is_status_event) ||
    toBooleanFlag(metadata.isReadReceipt) ||
    toBooleanFlag(metadata.is_read_receipt) ||
    toBooleanFlag(metadata.isAwayMessage) ||
    toBooleanFlag(metadata.is_away_message) ||
    toBooleanFlag(metadata.away_message) ||
    toBooleanFlag(metadata.isOutOfOffice) ||
    toBooleanFlag(metadata.is_out_of_office)
  ) {
    return false;
  }

  // 1. Eventos de chamada elegíveis (recebidas ou iniciadas pela empresa e aceitas pelo cliente)
  if (isCallRecord(metadata, contentType)) {
    if (!isEligibleCallEvent(metadata, rawSender)) {
      return false;
    }
    return extractOriginalInteractionTimestampMs(msg, referenceNowMs) !== null;
  }

  // 2. Mensagens comuns: exclui sistema, ecos de coexistência, fromMe e tipos não elegíveis
  if (
    rawSender === 'system' ||
    toBooleanFlag(metadata.isSystemEvent) ||
    toBooleanFlag(metadata.is_system_event) ||
    toBooleanFlag(metadata.fromMe) ||
    toBooleanFlag(metadata.from_me) ||
    toBooleanFlag(metadata.viaCoexistence) ||
    NON_ELIGIBLE_CONTENT_TYPES.has(contentType)
  ) {
    return false;
  }

  if (!ELIGIBLE_CUSTOMER_SENDERS.has(rawSender)) {
    return false;
  }

  return extractOriginalInteractionTimestampMs(msg, referenceNowMs) !== null;
}

/**
 * Retorna o maior timestamp elegível (ms UTC, não futuro e válido) encontrado em uma lista de mensagens.
 */
export function getLatestEligibleInteractionMs(
  messages: Array<WindowMessageCandidate | Message>,
  referenceNowMs: number = Date.now()
): number | null {
  let latest: number | null = null;
  for (const msg of messages) {
    if (!isEligibleWindowInteraction(msg, referenceNowMs)) continue;
    const ts = extractOriginalInteractionTimestampMs(msg, referenceNowMs);
    if (ts !== null && (latest === null || ts > latest)) {
      latest = ts;
    }
  }
  return latest;
}

/**
 * Formata o tempo restante de forma discreta e legível (ex.: "21h 45m", "1h 12m", "42m", "< 1m").
 */
export function formatWindowRemaining(remainingMs: number): string {
  if (remainingMs <= 0) return 'Expirada';

  const totalMinutes = Math.floor(remainingMs / 60_000);
  if (totalMinutes < 1) return '< 1m';

  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours <= 0) {
    return `${minutes}m`;
  }
  if (minutes === 0) {
    return `${hours}h`;
  }
  return `${hours}h ${String(minutes).padStart(2, '0')}m`;
}

/**
 * Calcula o estado completo da janela de 24 horas a partir do último timestamp elegível.
 * Mantém expiresAtMs sincronizado com o retorno do Supabase quando fornecido.
 */
export function calculateWhatsAppWindowState(params: {
  isApplicable: boolean;
  channelClassification?: WhatsAppChannelClassification;
  lastInteractionAtMs: number | null;
  expiresAtMs?: number | null;
  nowMs?: number;
  isLoading?: boolean;
}): WhatsAppWindowState {
  const { isApplicable, lastInteractionAtMs, isLoading = false } = params;
  const channelClassification: WhatsAppChannelClassification =
    params.channelClassification ?? (isApplicable ? 'meta_official' : 'not_whatsapp');
  const nowMs = params.nowMs ?? Date.now();

  if (!isApplicable) {
    return {
      status: 'not_applicable',
      channelClassification,
      isApplicable: false,
      isLoading: false,
      isExpired: false,
      canSendFreeform: channelClassification !== 'unknown',
      canSendMetaTemplate: false,
      lastInteractionAtMs: null,
      expiresAtMs: null,
      remainingMs: 0,
      formattedRemaining: '',
    };
  }

  if (isLoading && lastInteractionAtMs === null && !params.expiresAtMs) {
    return {
      status: 'loading',
      channelClassification,
      isApplicable: true,
      isLoading: true,
      isExpired: false,
      canSendFreeform: true,
      canSendMetaTemplate: true,
      lastInteractionAtMs: null,
      expiresAtMs: null,
      remainingMs: 0,
      formattedRemaining: '...',
    };
  }

  const resolvedExpiresAtMs =
    typeof params.expiresAtMs === 'number' && Number.isFinite(params.expiresAtMs)
      ? params.expiresAtMs
      : lastInteractionAtMs !== null
      ? lastInteractionAtMs + WHATSAPP_24H_WINDOW_MS
      : null;

  if (resolvedExpiresAtMs === null) {
    return {
      status: 'expired',
      channelClassification,
      isApplicable: true,
      isLoading: false,
      isExpired: true,
      canSendFreeform: false,
      canSendMetaTemplate: true,
      lastInteractionAtMs: null,
      expiresAtMs: null,
      remainingMs: 0,
      formattedRemaining: 'Expirada',
    };
  }

  const rawRemaining = resolvedExpiresAtMs - nowMs;
  const remainingMs = Math.max(0, Math.min(rawRemaining, WHATSAPP_24H_WINDOW_MS));

  if (rawRemaining <= 0) {
    return {
      status: 'expired',
      channelClassification,
      isApplicable: true,
      isLoading: false,
      isExpired: true,
      canSendFreeform: false,
      canSendMetaTemplate: true,
      lastInteractionAtMs,
      expiresAtMs: resolvedExpiresAtMs,
      remainingMs: 0,
      formattedRemaining: 'Expirada',
    };
  }

  const status: WhatsAppWindowStatus =
    rawRemaining < WHATSAPP_WARNING_THRESHOLD_MS ? 'warning' : 'open';

  return {
    status,
    channelClassification,
    isApplicable: true,
    isLoading: false,
    isExpired: false,
    canSendFreeform: true,
    canSendMetaTemplate: true,
    lastInteractionAtMs,
    expiresAtMs: resolvedExpiresAtMs,
    remainingMs,
    formattedRemaining: formatWindowRemaining(rawRemaining),
  };
}

/**
 * Calcula quantos milissegundos faltam para a próxima mudança visual relevante
 * (próximo minuto completo, limite de 2h ou expiração exata), evitando timers de 1s.
 */
export function getNextWindowTickDelayMs(windowState: WhatsAppWindowState): number | null {
  if (!windowState.isApplicable || windowState.isExpired || windowState.isLoading) {
    return null;
  }

  const rem = windowState.remainingMs;
  if (rem <= 0) return null;

  // Se faltar menos de 1 minuto, agenda exatamente para o instante de expiração
  if (rem < 60_000) {
    return Math.max(250, rem + 150);
  }

  const msIntoMinute = rem % 60_000;
  return msIntoMinute === 0 ? 60_000 : msIntoMinute + 150;
}
