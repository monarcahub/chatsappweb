import { ChannelType } from '../types';
import { getCalendarDateParts } from './dateFormat';

export const DEFAULT_REPORT_TIMEZONE = 'America/Sao_Paulo';

export type ReportPeriodPreset =
  | 'today'
  | 'yesterday'
  | '7d'
  | '30d'
  | 'month'
  | 'custom';

export type ReportSortKey =
  | 'volume_desc'
  | 'volume_asc'
  | 'name_asc'
  | 'conversations_desc'
  | 'customer_desc'
  | 'ai_desc'
  | 'human_desc';

export type ReportSenderBucket =
  | 'customer'
  | 'ai'
  | 'human_platform'
  | 'human_coexistence'
  | 'excluded_system'
  | 'excluded_status'
  | 'excluded_unknown';

export interface ReportDateRange {
  preset: ReportPeriodPreset;
  timeZone: string;
  startAtIso: string;
  endAtIso: string; // Limite exclusivo [startAtIso, endAtIso)
  startDateKey: string; // YYYY-MM-DD no fuso da empresa
  endDateKey: string; // YYYY-MM-DD inclusivo para exibição no fuso da empresa
  label: string;
}

export interface ChannelReportRow {
  channelId: string;
  channelName: string;
  channelType: ChannelType;
  platformLabel: string;
  isActive: boolean;
  customerMessages: number;
  aiMessages: number;
  humanPlatformMessages: number;
  humanCoexistenceMessages: number;
  humanTotalMessages: number;
  totalMessages: number;
  sharePercentage: number;
  activeConversations: number;
  hasActivity: boolean;
}

export interface ChannelReportTotals {
  customerMessages: number;
  aiMessages: number;
  humanPlatformMessages: number;
  humanCoexistenceMessages: number;
  humanTotalMessages: number;
  totalMessages: number;
  activeConversations: number;
  channelsCount: number;
  activeChannelsWithActivity: number;
  channelsWithoutActivity: number;
  inactiveChannelsWithHistory: number;
  divergentMessagesCount: number;
  excludedSystemCount: number;
  excludedPendingOrFailedCount: number;
  unknownSenderCount: number;
}

export interface ChannelReportData {
  status: 'ready' | 'rpc_missing' | 'select_account' | 'error';
  accountId: string;
  timeZone: string;
  range: ReportDateRange;
  channels: ChannelReportRow[];
  totals: ChannelReportTotals;
  generatedAt: string;
  error?: string | null;
}

export interface RawChannelReportRpcRow {
  channel_id?: string | null;
  channel_name?: string | null;
  channel_type?: string | null;
  is_active?: boolean | null;
  customer_messages?: number | string | null;
  ai_messages?: number | string | null;
  human_platform_messages?: number | string | null;
  human_coexistence_messages?: number | string | null;
  human_total_messages?: number | string | null;
  total_messages?: number | string | null;
  active_conversations?: number | string | null;
}

export interface RawChannelReportRpcPayload {
  time_zone?: string | null;
  timezone?: string | null;
  channels?: RawChannelReportRpcRow[] | null;
  total_active_conversations?: number | string | null;
  divergent_messages_count?: number | string | null;
  excluded_system_count?: number | string | null;
  excluded_pending_or_failed_count?: number | string | null;
  unknown_sender_count?: number | string | null;
}

const CUSTOMER_SENDERS = new Set(['contact', 'customer', 'client', 'lead']);
const AI_SENDERS = new Set(['ai', 'bot', 'ia', 'assistant']);
const HUMAN_PLATFORM_SENDERS = new Set(['agent', 'user']);
const HUMAN_COEXISTENCE_SENDERS = new Set(['coexistence_mobile', 'mobile', 'device', 'celular']);
const OUTGOING_CONFIRMED_STATUSES = new Set(['sent', 'delivered', 'read', 'played']);
const CUSTOMER_FAILED_STATUSES = new Set(['failed', 'error', 'erro']);
const SYSTEM_CONTENT_TYPES = new Set([
  'system',
  'status',
  'receipt',
  'read_receipt',
  'delivery_receipt',
  'event',
  'notification',
  'call',
  'voice_call',
]);

export function resolveValidTimezone(raw?: string | null): string {
  const candidate = typeof raw === 'string' ? raw.trim() : '';
  if (!candidate) return DEFAULT_REPORT_TIMEZONE;
  try {
    new Intl.DateTimeFormat('pt-BR', { timeZone: candidate });
    return candidate;
  } catch {
    return DEFAULT_REPORT_TIMEZONE;
  }
}

export function normalizeChannelTypeForReport(raw?: string | null): ChannelType {
  const value = String(raw || '').trim().toLowerCase();
  if (value.includes('instagram') || value === 'ig') return 'instagram';
  if (value.includes('telegram') || value === 'tg') return 'telegram';
  if (value.includes('webchat') || value.includes('site') || value === 'web') return 'webchat';
  return 'whatsapp';
}

export function getPlatformDisplayLabel(type: ChannelType): string {
  switch (type) {
    case 'instagram':
      return 'Instagram';
    case 'telegram':
      return 'Telegram';
    case 'webchat':
      return 'Chat do Site';
    case 'whatsapp':
    default:
      return 'WhatsApp';
  }
}

function getTimeZoneOffsetMs(utcMs: number, timeZone: string): number {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = formatter.formatToParts(new Date(utcMs));
  const map: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = Number(part.value);
    }
  }
  const hour = map.hour === 24 ? 0 : map.hour;
  const asUtc = Date.UTC(map.year, map.month - 1, map.day, hour, map.minute, map.second);
  return asUtc - utcMs;
}

export function zonedDateTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
  timeZone: string = DEFAULT_REPORT_TIMEZONE
): Date {
  const tz = resolveValidTimezone(timeZone);
  const guess = Date.UTC(year, month - 1, day, hour, minute, second);
  const offset1 = getTimeZoneOffsetMs(guess, tz);
  const corrected = guess - offset1;
  const offset2 = getTimeZoneOffsetMs(corrected, tz);
  return new Date(guess - offset2);
}

function addCalendarDays(year: number, month: number, day: number, delta: number) {
  const d = new Date(Date.UTC(year, month - 1, day + delta, 12, 0, 0));
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
  };
}

function toDateKey(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function formatDateKeyBr(dateKey: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return dateKey;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

function parseDateKey(dateKey: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateKey || '').trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

/**
 * Calcula os limites exatos em UTC [startAtIso, endAtIso) para cada filtro de período,
 * respeitando o fuso horário IANA da empresa.
 */
export function resolveReportDateRange(
  preset: ReportPeriodPreset,
  options?: {
    timeZone?: string | null;
    now?: Date;
    customStart?: string;
    customEnd?: string;
  }
): ReportDateRange {
  const tz = resolveValidTimezone(options?.timeZone);
  const now = options?.now || new Date();
  const today = getCalendarDateParts(now, tz);

  let startParts = { year: today.year, month: today.month, day: today.day };
  let endInclusiveParts = { year: today.year, month: today.month, day: today.day };
  let label = 'Últimos 30 dias';

  switch (preset) {
    case 'today':
      startParts = { year: today.year, month: today.month, day: today.day };
      endInclusiveParts = { year: today.year, month: today.month, day: today.day };
      label = 'Hoje';
      break;
    case 'yesterday': {
      const y = addCalendarDays(today.year, today.month, today.day, -1);
      startParts = y;
      endInclusiveParts = y;
      label = 'Ontem';
      break;
    }
    case '7d':
      startParts = addCalendarDays(today.year, today.month, today.day, -6);
      endInclusiveParts = { year: today.year, month: today.month, day: today.day };
      label = 'Últimos 7 dias';
      break;
    case 'month':
      startParts = { year: today.year, month: today.month, day: 1 };
      endInclusiveParts = { year: today.year, month: today.month, day: today.day };
      label = 'Este mês';
      break;
    case 'custom': {
      const parsedStart = parseDateKey(options?.customStart || '');
      const parsedEnd = parseDateKey(options?.customEnd || '');
      if (parsedStart && parsedEnd) {
        const sKey = toDateKey(parsedStart.year, parsedStart.month, parsedStart.day);
        const eKey = toDateKey(parsedEnd.year, parsedEnd.month, parsedEnd.day);
        if (sKey <= eKey) {
          startParts = parsedStart;
          endInclusiveParts = parsedEnd;
        } else {
          startParts = parsedEnd;
          endInclusiveParts = parsedStart;
        }
      } else {
        startParts = addCalendarDays(today.year, today.month, today.day, -29);
        endInclusiveParts = { year: today.year, month: today.month, day: today.day };
      }
      label = 'Período personalizado';
      break;
    }
    case '30d':
    default:
      startParts = addCalendarDays(today.year, today.month, today.day, -29);
      endInclusiveParts = { year: today.year, month: today.month, day: today.day };
      label = 'Últimos 30 dias';
      break;
  }

  const endExclusiveParts = addCalendarDays(
    endInclusiveParts.year,
    endInclusiveParts.month,
    endInclusiveParts.day,
    1
  );

  const startDate = zonedDateTimeToUtc(
    startParts.year,
    startParts.month,
    startParts.day,
    0,
    0,
    0,
    tz
  );
  const endExclusiveDate = zonedDateTimeToUtc(
    endExclusiveParts.year,
    endExclusiveParts.month,
    endExclusiveParts.day,
    0,
    0,
    0,
    tz
  );

  return {
    preset,
    timeZone: tz,
    startAtIso: startDate.toISOString(),
    endAtIso: endExclusiveDate.toISOString(),
    startDateKey: toDateKey(startParts.year, startParts.month, startParts.day),
    endDateKey: toDateKey(
      endInclusiveParts.year,
      endInclusiveParts.month,
      endInclusiveParts.day
    ),
    label,
  };
}

function toBooleanFlag(val: unknown): boolean {
  if (val === true || val === 1) return true;
  if (typeof val === 'string') {
    const normalized = val.trim().toLowerCase();
    return (
      normalized === 'true' ||
      normalized === 't' ||
      normalized === '1' ||
      normalized === 'yes' ||
      normalized === 'on'
    );
  }
  return false;
}

/**
 * Classificação espelho da função SQL `get_channel_message_report` para testes unitários
 * e consistência entre frontend, backend e banco.
 */
export function classifyReportMessage(row: {
  sender_type?: string | null;
  content_type?: string | null;
  status?: string | null;
  metadata?: Record<string, any> | null;
}): ReportSenderBucket {
  const rawSender = String(row.sender_type || '').trim().toLowerCase();
  const rawContentType = String(row.content_type || '').trim().toLowerCase();
  const rawStatus = String(row.status || '').trim().toLowerCase();
  const meta = row.metadata && typeof row.metadata === 'object' ? row.metadata : {};

  if (
    rawSender === 'system' ||
    SYSTEM_CONTENT_TYPES.has(rawContentType) ||
    toBooleanFlag(meta.isSystemEvent) ||
    toBooleanFlag(meta.is_system_event) ||
    toBooleanFlag(meta.isStatusEvent) ||
    toBooleanFlag(meta.is_status_event) ||
    toBooleanFlag(meta.isReadReceipt) ||
    toBooleanFlag(meta.is_read_receipt)
  ) {
    return 'excluded_system';
  }

  const isFromMe =
    toBooleanFlag(meta.fromMe) ||
    toBooleanFlag(meta.from_me) ||
    toBooleanFlag(meta.viaCoexistence);

  let bucket: ReportSenderBucket = 'excluded_unknown';

  if (AI_SENDERS.has(rawSender)) {
    bucket = 'ai';
  } else if (HUMAN_COEXISTENCE_SENDERS.has(rawSender)) {
    bucket = 'human_coexistence';
  } else if (HUMAN_PLATFORM_SENDERS.has(rawSender)) {
    bucket = toBooleanFlag(meta.viaCoexistence)
      ? 'human_coexistence'
      : 'human_platform';
  } else if (CUSTOMER_SENDERS.has(rawSender)) {
    bucket = isFromMe ? 'human_coexistence' : 'customer';
  }

  if (bucket === 'excluded_unknown') {
    return bucket;
  }

  if (bucket === 'customer') {
    return CUSTOMER_FAILED_STATUSES.has(rawStatus) ? 'excluded_status' : 'customer';
  }

  return OUTGOING_CONFIRMED_STATUSES.has(rawStatus) ? bucket : 'excluded_status';
}

function toSafeNonNegativeInt(val: unknown): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.floor(num);
}

/**
 * Normaliza a resposta da RPC garantindo que:
 * - Todos os percentuais somam corretamente sobre o total geral filtrado;
 * - Totais gerais são sempre idênticos à soma dos subtotais por canal;
 * - Canais inativos e canais sem movimentação são preservados com transparência.
 */
export function normalizeChannelReportPayload(
  payload: RawChannelReportRpcPayload,
  params: {
    accountId: string;
    range: ReportDateRange;
  }
): ChannelReportData {
  const rawChannels = Array.isArray(payload.channels) ? payload.channels : [];

  const preliminaryRows = rawChannels.map((row) => {
    const channelType = normalizeChannelTypeForReport(row.channel_type);
    const customerMessages = toSafeNonNegativeInt(row.customer_messages);
    const aiMessages = toSafeNonNegativeInt(row.ai_messages);
    const humanPlatformMessages = toSafeNonNegativeInt(row.human_platform_messages);
    const humanCoexistenceMessages = toSafeNonNegativeInt(row.human_coexistence_messages);
    const humanTotalMessages = humanPlatformMessages + humanCoexistenceMessages;
    const totalMessages = customerMessages + aiMessages + humanTotalMessages;
    const activeConversations = toSafeNonNegativeInt(row.active_conversations);
    const channelName = String(row.channel_name || '').trim() || getPlatformDisplayLabel(channelType);

    return {
      channelId: String(row.channel_id || ''),
      channelName,
      channelType,
      platformLabel: getPlatformDisplayLabel(channelType),
      isActive: row.is_active !== false,
      customerMessages,
      aiMessages,
      humanPlatformMessages,
      humanCoexistenceMessages,
      humanTotalMessages,
      totalMessages,
      activeConversations,
      hasActivity: totalMessages > 0 || activeConversations > 0,
    };
  });

  const sumCustomer = preliminaryRows.reduce((acc, r) => acc + r.customerMessages, 0);
  const sumAi = preliminaryRows.reduce((acc, r) => acc + r.aiMessages, 0);
  const sumHumanPlatform = preliminaryRows.reduce((acc, r) => acc + r.humanPlatformMessages, 0);
  const sumHumanCoexistence = preliminaryRows.reduce(
    (acc, r) => acc + r.humanCoexistenceMessages,
    0
  );
  const sumHumanTotal = sumHumanPlatform + sumHumanCoexistence;
  const grandTotal = sumCustomer + sumAi + sumHumanTotal;
  const sumConversations = preliminaryRows.reduce((acc, r) => acc + r.activeConversations, 0);
  const reportedDistinctConversations =
    payload.total_active_conversations !== null && payload.total_active_conversations !== undefined
      ? toSafeNonNegativeInt(payload.total_active_conversations)
      : sumConversations;

  const channels: ChannelReportRow[] = preliminaryRows.map((row) => ({
    ...row,
    sharePercentage:
      grandTotal > 0
        ? Math.round(((row.totalMessages / grandTotal) * 100 + Number.EPSILON) * 100) / 100
        : 0,
  }));

  const totals: ChannelReportTotals = {
    customerMessages: sumCustomer,
    aiMessages: sumAi,
    humanPlatformMessages: sumHumanPlatform,
    humanCoexistenceMessages: sumHumanCoexistence,
    humanTotalMessages: sumHumanTotal,
    totalMessages: grandTotal,
    activeConversations: reportedDistinctConversations,
    channelsCount: channels.length,
    activeChannelsWithActivity: channels.filter((c) => c.hasActivity).length,
    channelsWithoutActivity: channels.filter((c) => !c.hasActivity).length,
    inactiveChannelsWithHistory: channels.filter((c) => !c.isActive && c.hasActivity).length,
    divergentMessagesCount: toSafeNonNegativeInt(payload.divergent_messages_count),
    excludedSystemCount: toSafeNonNegativeInt(payload.excluded_system_count),
    excludedPendingOrFailedCount: toSafeNonNegativeInt(payload.excluded_pending_or_failed_count),
    unknownSenderCount: toSafeNonNegativeInt(payload.unknown_sender_count),
  };

  const resolvedTz = resolveValidTimezone(
    payload.time_zone || payload.timezone || params.range.timeZone
  );

  return {
    status: 'ready',
    accountId: params.accountId,
    timeZone: resolvedTz,
    range: { ...params.range, timeZone: resolvedTz },
    channels,
    totals,
    generatedAt: new Date().toISOString(),
    error: null,
  };
}

export function sortChannelReportRows(
  rows: ChannelReportRow[],
  sortBy: ReportSortKey
): ChannelReportRow[] {
  const copy = [...rows];
  copy.sort((a, b) => {
    switch (sortBy) {
      case 'volume_asc':
        if (a.totalMessages !== b.totalMessages) return a.totalMessages - b.totalMessages;
        return a.channelName.localeCompare(b.channelName, 'pt-BR');
      case 'name_asc':
        return a.channelName.localeCompare(b.channelName, 'pt-BR');
      case 'conversations_desc':
        if (a.activeConversations !== b.activeConversations) {
          return b.activeConversations - a.activeConversations;
        }
        return b.totalMessages - a.totalMessages;
      case 'customer_desc':
        if (a.customerMessages !== b.customerMessages) {
          return b.customerMessages - a.customerMessages;
        }
        return b.totalMessages - a.totalMessages;
      case 'ai_desc':
        if (a.aiMessages !== b.aiMessages) return b.aiMessages - a.aiMessages;
        return b.totalMessages - a.totalMessages;
      case 'human_desc':
        if (a.humanTotalMessages !== b.humanTotalMessages) {
          return b.humanTotalMessages - a.humanTotalMessages;
        }
        return b.totalMessages - a.totalMessages;
      case 'volume_desc':
      default:
        if (a.totalMessages !== b.totalMessages) return b.totalMessages - a.totalMessages;
        if (a.activeConversations !== b.activeConversations) {
          return b.activeConversations - a.activeConversations;
        }
        return a.channelName.localeCompare(b.channelName, 'pt-BR');
    }
  });
  return copy;
}

const PT_BR_PERCENT = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 2,
});

export function formatReportPercent(value: number): string {
  const safe = Number.isFinite(value) && value >= 0 ? value : 0;
  return `${PT_BR_PERCENT.format(safe)}%`;
}

/**
 * Sanitiza células textuais para evitar injeção de fórmulas ao abrir CSV no Excel/Calc.
 */
export function escapeCsvCell(value: string | number): string {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '0';
  }
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (/[;"\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function formatDecimalPtBr(value: number): string {
  const safe = Number.isFinite(value) && value >= 0 ? value : 0;
  return safe.toFixed(2).replace('.', ',');
}

/**
 * Gera CSV compatível com Microsoft Excel em português:
 * UTF-8 com BOM, separador ';', vírgula decimal, CRLF e linha de TOTAL GERAL consistente.
 */
export function buildChannelReportCsv(
  report: ChannelReportData,
  sortedChannels: ChannelReportRow[],
  options?: { accountName?: string; platformFilterLabel?: string }
): string {
  const BOM = '\uFEFF';
  const SEP = ';';
  const NL = '\r\n';

  const lines: string[] = [];

  lines.push(
    [
      'Empresa',
      options?.accountName || report.accountId,
      'Período',
      `${formatDateKeyBr(report.range.startDateKey)} a ${formatDateKeyBr(report.range.endDateKey)}`,
      'Fuso horário',
      report.timeZone,
    ]
      .map(escapeCsvCell)
      .join(SEP)
  );

  if (options?.platformFilterLabel) {
    lines.push(['Filtro de plataforma', options.platformFilterLabel].map(escapeCsvCell).join(SEP));
  }

  lines.push('');

  const header = [
    'Canal',
    'Tipo de Plataforma',
    'Status do Canal',
    'Mensagens de Clientes',
    'Respostas da IA (Operacional)',
    'Atendentes (Plataforma)',
    'Celular Físico (Coexistência)',
    'Subtotal Humanos',
    'Total de Mensagens',
    'Participação (%)',
    'Conversas com Movimentação',
  ];
  lines.push(header.map(escapeCsvCell).join(SEP));

  for (const row of sortedChannels) {
    lines.push(
      [
        row.channelName,
        row.platformLabel,
        row.isActive ? 'Ativo' : 'Inativo (Histórico)',
        row.customerMessages,
        row.aiMessages,
        row.humanPlatformMessages,
        row.humanCoexistenceMessages,
        row.humanTotalMessages,
        row.totalMessages,
        formatDecimalPtBr(row.sharePercentage),
        row.activeConversations,
      ]
        .map(escapeCsvCell)
        .join(SEP)
    );
  }

  lines.push(
    [
      'TOTAL GERAL',
      'Todos os canais exibidos',
      '-',
      report.totals.customerMessages,
      report.totals.aiMessages,
      report.totals.humanPlatformMessages,
      report.totals.humanCoexistenceMessages,
      report.totals.humanTotalMessages,
      report.totals.totalMessages,
      report.totals.totalMessages > 0 ? '100,00' : '0,00',
      report.totals.activeConversations,
    ]
      .map(escapeCsvCell)
      .join(SEP)
  );

  if (report.totals.divergentMessagesCount > 0 || report.totals.unknownSenderCount > 0) {
    lines.push('');
  }
  if (report.totals.divergentMessagesCount > 0) {
    lines.push(
      [
        'Aviso de integridade',
        `Mensagens com canal divergente ou não associado (contabilizadas por empresa e período, não atribuídas a nenhum canal): ${report.totals.divergentMessagesCount}`,
      ]
        .map(escapeCsvCell)
        .join(SEP)
    );
  }
  if (report.totals.unknownSenderCount > 0) {
    lines.push(
      [
        'Aviso de remetentes',
        `Mensagens com sender_type não reconhecido (não incluídas nos subtotais por canal): ${report.totals.unknownSenderCount}`,
      ]
        .map(escapeCsvCell)
        .join(SEP)
    );
  }

  return `${BOM}${lines.join(NL)}${NL}`;
}

export function buildChannelReportCsvFilename(
  accountName: string | undefined,
  range: ReportDateRange
): string {
  const slug = String(accountName || 'empresa')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `relatorio-canais-${slug || 'empresa'}-${range.startDateKey}_a_${range.endDateKey}.csv`;
}
