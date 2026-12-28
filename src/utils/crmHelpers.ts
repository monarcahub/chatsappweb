import {
  CRMDeal,
  CRMFilters,
  CRMKpiMetrics,
  CRMStageItem,
  CRMStageType,
} from '../types';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const CRM_STAGE_COLOR_PRESETS = [
  '#3b82f6', // Blue
  '#6366f1', // Indigo
  '#8b5cf6', // Violet
  '#f59e0b', // Amber
  '#06b6d4', // Cyan
  '#00a884', // ChatsApp Emerald
  '#10b981', // Green
  '#ef4444', // Red
  '#ec4899', // Pink
  '#64748b', // Slate
];

const brlFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatBRL(value: number | string | null | undefined): string {
  const num = typeof value === 'number' ? value : parseFloat(String(value ?? '0').replace(',', '.'));
  if (!Number.isFinite(num)) return brlFormatter.format(0);
  return brlFormatter.format(num);
}

export function formatConversionRate(rate: number | null): string {
  if (rate === null || !Number.isFinite(rate)) return '—';
  return `${rate.toLocaleString('pt-BR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })}%`;
}

export function formatExpectedCloseDate(dateStr?: string | null): string {
  if (!dateStr) return '';
  const trimmed = String(dateStr).trim();
  // Match YYYY-MM-DD directly to avoid UTC midnight day-shift
  const isoDateMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoDateMatch) {
    return `${isoDateMatch[3]}/${isoDateMatch[2]}/${isoDateMatch[1]}`;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return trimmed;
  return parsed.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
}

export function toDateInputValue(dateStr?: string | null): string {
  if (!dateStr) return '';
  const match = String(dateStr).trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}

const RAW_MEDIA_URL_REGEX = /^https?:\/\/[^\s]+$/i;
const DATA_MEDIA_URL_REGEX = /^data:(image|audio|video|application)\//i;

export function formatCRMMessagePreviewText(
  content?: string | null,
  contentType?: string | null
): string {
  const type = String(contentType || 'text').trim().toLowerCase();
  const raw = typeof content === 'string' ? content.replace(/\s+/g, ' ').trim() : '';
  const isOnlyUrl = RAW_MEDIA_URL_REGEX.test(raw) || DATA_MEDIA_URL_REGEX.test(raw);

  if (type === 'audio' || type === 'voice' || type === 'ptt') {
    return '🎤 Áudio';
  }
  if (type === 'image') {
    return raw && !isOnlyUrl ? `📷 ${raw}` : '📷 Imagem';
  }
  if (type === 'video') {
    return raw && !isOnlyUrl ? `🎬 ${raw}` : '🎬 Vídeo';
  }
  if (type === 'document' || type === 'file') {
    return raw && !isOnlyUrl ? `📄 ${raw}` : '📄 Documento';
  }
  if (type === 'sticker') {
    return '😊 Figurinha';
  }
  if (type === 'gif') {
    return 'GIF';
  }
  if (type === 'location') {
    return raw && !isOnlyUrl ? `📍 ${raw}` : '📍 Localização';
  }
  if (type === 'contact') {
    return raw && !isOnlyUrl ? `👤 ${raw}` : '👤 Contato';
  }
  if (type === 'call' || type === 'voice_call') {
    return '📞 Ligação';
  }

  if (isOnlyUrl) {
    if (/\.(ogg|opus|mp3|wav|m4a|aac)(\?|$)/i.test(raw)) return '🎤 Áudio';
    if (/\.(jpg|jpeg|png|webp|avif|bmp)(\?|$)/i.test(raw)) return '📷 Imagem';
    if (/\.(mp4|webm|mov)(\?|$)/i.test(raw)) return '🎬 Vídeo';
    if (/\.(pdf|docx?|xlsx?|pptx?|zip)(\?|$)/i.test(raw)) return '📄 Documento';
  }

  return raw || 'Mensagem';
}

export function isCustomerOriginMessageRow(row: {
  sender_type?: string | null;
  senderType?: string | null;
  metadata?: Record<string, any> | null;
  from_me?: boolean | null;
}): boolean {
  const rawSender = String(row.sender_type ?? row.senderType ?? '').trim().toLowerCase();
  if (rawSender !== 'customer' && rawSender !== 'contact' && rawSender !== 'client' && rawSender !== 'lead') {
    return false;
  }
  const meta = row.metadata && typeof row.metadata === 'object' ? row.metadata : {};
  if (
    row.from_me === true ||
    meta.fromMe === true ||
    meta.from_me === true ||
    meta.is_from_me === true ||
    meta.viaCoexistence === true ||
    meta.isSystemEvent === true ||
    meta.is_system_event === true ||
    meta.isStatusEvent === true ||
    meta.is_status_event === true ||
    meta.isReadReceipt === true ||
    meta.is_read_receipt === true
  ) {
    return false;
  }
  return true;
}

export function isValidAuthorizedAccountId(
  accountId: string | undefined | null,
  authorizedAccountIds: string[]
): accountId is string {
  if (!accountId || accountId === 'all') return false;
  const trimmed = accountId.trim();
  return UUID_REGEX.test(trimmed) && authorizedAccountIds.includes(trimmed);
}

export function computeCRMKpiMetrics(deals: CRMDeal[]): CRMKpiMetrics {
  let openCount = 0;
  let openValue = 0;
  let wonCount = 0;
  let wonValue = 0;
  let lostCount = 0;
  let lostValue = 0;

  for (const deal of deals) {
    const val = Number.isFinite(deal.dealValue) ? deal.dealValue : 0;
    if (deal.status === 'won') {
      wonCount += 1;
      wonValue += val;
    } else if (deal.status === 'lost') {
      lostCount += 1;
      lostValue += val;
    } else {
      openCount += 1;
      openValue += val;
    }
  }

  const closedCount = wonCount + lostCount;
  const conversionRate = closedCount > 0 ? (wonCount / closedCount) * 100 : null;

  return {
    openCount,
    openValue,
    wonCount,
    wonValue,
    lostCount,
    lostValue,
    closedCount,
    conversionRate,
  };
}

export function sortStagesByPosition(stages: CRMStageItem[]): CRMStageItem[] {
  return [...stages].sort((a, b) => {
    if (a.position !== b.position) return a.position - b.position;
    return (a.createdAt || '').localeCompare(b.createdAt || '');
  });
}

function getSafeTimestampMs(value?: string | null): number {
  if (!value) return 0;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : 0;
}

export function sortDealsInStage(deals: CRMDeal[]): CRMDeal[] {
  return [...deals].sort((a, b) => {
    const createdDiff = getSafeTimestampMs(b.createdAt) - getSafeTimestampMs(a.createdAt);
    if (createdDiff !== 0) return createdDiff;

    const previewDiff =
      getSafeTimestampMs(b.lastCustomerMessage?.createdAt) -
      getSafeTimestampMs(a.lastCustomerMessage?.createdAt);
    if (previewDiff !== 0) return previewDiff;

    const updatedDiff = getSafeTimestampMs(b.updatedAt) - getSafeTimestampMs(a.updatedAt);
    if (updatedDiff !== 0) return updatedDiff;

    return (b.id || '').localeCompare(a.id || '');
  });
}

function normalizeComparableLabel(value?: string | null): string {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export interface ParsedCRMDealDisplayTitle {
  isMetaAd: boolean;
  customTitle: string | null;
}

export function parseCRMDealDisplayTitle(
  title?: string | null,
  contactName?: string | null
): ParsedCRMDealDisplayTitle {
  const rawTitle = String(title || '').trim();
  if (!rawTitle) {
    return { isMetaAd: false, customTitle: null };
  }

  const metaSuffixRegex = /\s*[—–-]\s*Meta\s*Ads\b/i;
  const metaAnyRegex = /\bMeta\s*Ads\b/i;
  const isMetaAd = metaSuffixRegex.test(rawTitle) || metaAnyRegex.test(rawTitle);

  const cleanedTitle = rawTitle
    .replace(metaSuffixRegex, '')
    .replace(/\(\s*Meta\s*Ads\s*\)/gi, '')
    .replace(/\[\s*Meta\s*Ads\s*\]/gi, '')
    .trim()
    .replace(/\s*[—–-]\s*$/, '')
    .trim();

  if (!cleanedTitle) {
    return { isMetaAd, customTitle: null };
  }

  const normalizedClean = normalizeComparableLabel(cleanedTitle);
  const normalizedContact = normalizeComparableLabel(contactName);
  if (normalizedContact && normalizedClean === normalizedContact) {
    return { isMetaAd, customTitle: null };
  }

  if (isMetaAd && normalizedClean === 'meta ads') {
    return { isMetaAd: true, customTitle: null };
  }

  return { isMetaAd, customTitle: cleanedTitle };
}

export function filterCRMDeals(
  deals: CRMDeal[],
  filters: CRMFilters,
  now: Date = new Date()
): CRMDeal[] {
  const search = filters.search.trim().toLowerCase();

  let periodCutoffMs: number | null = null;
  if (filters.period === 'today') {
    const startOfDay = new Date(now);
    startOfDay.setHours(0, 0, 0, 0);
    periodCutoffMs = startOfDay.getTime();
  } else if (filters.period === '7d') {
    periodCutoffMs = now.getTime() - 7 * 24 * 60 * 60 * 1000;
  } else if (filters.period === '30d') {
    periodCutoffMs = now.getTime() - 30 * 24 * 60 * 60 * 1000;
  } else if (filters.period === 'month') {
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    periodCutoffMs = startOfMonth.getTime();
  }

  return deals.filter((deal) => {
    if (filters.stageOrStatus && filters.stageOrStatus !== 'all') {
      if (filters.stageOrStatus.startsWith('status:')) {
        const targetStatus = filters.stageOrStatus.slice('status:'.length);
        if (deal.status !== targetStatus) return false;
      } else if (filters.stageOrStatus.startsWith('stage:')) {
        const targetStageId = filters.stageOrStatus.slice('stage:'.length);
        if (deal.stageId !== targetStageId) return false;
      }
    }

    if (filters.assignedAgentId && filters.assignedAgentId !== 'all') {
      if (filters.assignedAgentId === 'unassigned') {
        if (deal.assignedAgentId || deal.assignedAgentName) return false;
      } else if (
        deal.assignedAgentId !== filters.assignedAgentId &&
        deal.assignedAgentName !== filters.assignedAgentId
      ) {
        return false;
      }
    }

    if (filters.channelId && filters.channelId !== 'all') {
      if (deal.channelId !== filters.channelId) return false;
    }

    if (periodCutoffMs !== null) {
      const refDateStr = deal.createdAt || deal.updatedAt;
      if (!refDateStr) return false;
      const ms = new Date(refDateStr).getTime();
      if (!Number.isFinite(ms) || ms < periodCutoffMs) return false;
    }

    if (search) {
      const haystack = [
        deal.title,
        deal.contact?.name,
        deal.contact?.phone,
        deal.contact?.email,
        deal.contact?.instagramUsername,
        deal.channelName,
        deal.assignedAgentName,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(search)) return false;
    }

    return true;
  });
}

export function findExistingOpenDeal(
  deals: CRMDeal[],
  accountId: string,
  contactId: string,
  pipelineId: string
): CRMDeal | null {
  return (
    deals.find(
      (d) =>
        d.accountId === accountId &&
        d.contactId === contactId &&
        d.pipelineId === pipelineId &&
        d.status === 'open'
    ) || null
  );
}

export function computeNextStageDealPosition(dealsInTargetStage: CRMDeal[], targetIndex?: number): number {
  const sorted = sortDealsInStage(dealsInTargetStage);
  if (sorted.length === 0) return 0;
  if (targetIndex === undefined || targetIndex >= sorted.length) {
    return (sorted[sorted.length - 1]?.position ?? sorted.length - 1) + 1;
  }
  if (targetIndex <= 0) {
    return Math.max(0, (sorted[0]?.position ?? 1) - 1);
  }
  return targetIndex;
}

export function applyOptimisticDealMove(
  deals: CRMDeal[],
  dealId: string,
  targetStageId: string,
  targetStageType: CRMStageType,
  newPosition: number,
  options?: {
    lossReason?: string | null;
    dealValue?: number;
  }
): CRMDeal[] {
  const nowIso = new Date().toISOString();
  return deals.map((deal) => {
    if (deal.id !== dealId) return deal;
    return {
      ...deal,
      stageId: targetStageId,
      status: targetStageType,
      position: newPosition,
      lossReason:
        targetStageType === 'lost'
          ? options?.lossReason !== undefined
            ? options.lossReason
            : deal.lossReason
          : null,
      dealValue:
        options?.dealValue !== undefined && Number.isFinite(options.dealValue)
          ? options.dealValue
          : deal.dealValue,
      closedAt: targetStageType === 'open' ? null : deal.closedAt || nowIso,
      updatedAt: nowIso,
    };
  });
}

export function getStageTypeLabel(stageType: CRMStageType): string {
  switch (stageType) {
    case 'won':
      return 'Ganho';
    case 'lost':
      return 'Perdido';
    case 'open':
    default:
      return 'Em aberto';
  }
}

export function getDealStatusLabel(status: CRMDeal['status']): string {
  switch (status) {
    case 'won':
      return 'Ganho';
    case 'lost':
      return 'Perdido';
    case 'open':
    default:
      return 'Em aberto';
  }
}

const UUID_CHECK_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const ALLOWED_DEAL_INSERT_COLUMNS = [
  'account_id',
  'contact_id',
  'channel_id',
  'conversation_id',
  'pipeline_id',
  'stage_id',
  'title',
  'deal_value',
  'position',
  'expected_close_date',
  'assigned_agent_id',
  'assigned_agent_name',
  'loss_reason',
] as const;

export const ALLOWED_DEAL_UPDATE_COLUMNS = [
  'stage_id',
  'position',
  'title',
  'deal_value',
  'expected_close_date',
  'assigned_agent_id',
  'assigned_agent_name',
  'loss_reason',
] as const;

export interface RawDealInsertInput {
  accountId: string;
  contactId: string;
  channelId?: string | null;
  conversationId?: string | null;
  pipelineId: string;
  stageId: string;
  title: string;
  dealValue: number;
  position: number;
  expectedCloseDate?: string | null;
  assignedAgentId?: string | null;
  assignedAgentName?: string | null;
  lossReason?: string | null;
}

export interface RawDealUpdateInput {
  stageId?: string;
  position?: number;
  title?: string;
  dealValue?: number;
  expectedCloseDate?: string | null;
  assignedAgentId?: string | null;
  assignedAgentName?: string | null;
  lossReason?: string | null;
}

/**
 * Constroi explicitamente apenas as colunas permitidas para INSERT em public.deals.
 * Colunas controladas pelo trigger crm_prepare_deal / defaults do banco
 * (status, closed_at, created_at, created_by, updated_at, currency, source, pipeline_stage)
 * nunca são enviadas.
 */
export function buildDealInsertPayload(input: RawDealInsertInput): Record<string, any> {
  const safeValue =
    Number.isFinite(input.dealValue) && input.dealValue >= 0 ? input.dealValue : 0;
  const safePosition =
    Number.isFinite(input.position) && input.position >= 0 ? input.position : 0;

  return {
    account_id: input.accountId,
    contact_id: input.contactId,
    channel_id:
      input.channelId && UUID_CHECK_REGEX.test(input.channelId) ? input.channelId : null,
    conversation_id:
      input.conversationId && UUID_CHECK_REGEX.test(input.conversationId)
        ? input.conversationId
        : null,
    pipeline_id: input.pipelineId,
    stage_id: input.stageId,
    title: input.title.trim(),
    deal_value: safeValue,
    position: safePosition,
    expected_close_date: input.expectedCloseDate || null,
    assigned_agent_id:
      input.assignedAgentId && UUID_CHECK_REGEX.test(input.assignedAgentId)
        ? input.assignedAgentId
        : null,
    assigned_agent_name: input.assignedAgentName || null,
    loss_reason: input.lossReason || null,
  };
}

/**
 * Constroi explicitamente apenas as colunas permitidas para UPDATE em public.deals.
 */
export function buildDealUpdatePayload(input: RawDealUpdateInput): Record<string, any> {
  const payload: Record<string, any> = {};

  if (input.stageId !== undefined) {
    payload.stage_id = input.stageId;
  }
  if (input.position !== undefined && Number.isFinite(input.position)) {
    payload.position = input.position;
  }
  if (input.title !== undefined) {
    payload.title = input.title.trim();
  }
  if (input.dealValue !== undefined) {
    payload.deal_value =
      Number.isFinite(input.dealValue) && input.dealValue >= 0 ? input.dealValue : 0;
  }
  if (input.expectedCloseDate !== undefined) {
    payload.expected_close_date = input.expectedCloseDate || null;
  }
  if (input.assignedAgentId !== undefined) {
    payload.assigned_agent_id =
      input.assignedAgentId && UUID_CHECK_REGEX.test(input.assignedAgentId)
        ? input.assignedAgentId
        : null;
  }
  if (input.assignedAgentName !== undefined) {
    payload.assigned_agent_name = input.assignedAgentName || null;
  }
  if (input.lossReason !== undefined) {
    payload.loss_reason = input.lossReason || null;
  }

  return payload;
}

export interface SupabaseErrorLike {
  code?: string | null;
  message?: string | null;
  details?: string | null;
  hint?: string | null;
}

export function formatSupabaseDealError(
  err: SupabaseErrorLike | null | undefined,
  fallbackMessage: string
): string {
  if (!err) return fallbackMessage;

  const code = typeof err.code === 'string' ? err.code.trim() : '';
  if (code === '23505') {
    return 'Este contato já possui uma oportunidade em aberto neste funil.';
  }

  const message = typeof err.message === 'string' ? err.message.trim() : '';
  const details = typeof err.details === 'string' ? err.details.trim() : '';
  const hint = typeof err.hint === 'string' ? err.hint.trim() : '';

  const parts: string[] = [];
  if (code || message) {
    parts.push(`${code ? `[${code}] ` : ''}${message || fallbackMessage}`);
  } else {
    parts.push(fallbackMessage);
  }
  if (details) {
    parts.push(`Detalhes: ${details}`);
  }
  if (hint) {
    parts.push(`Dica: ${hint}`);
  }

  return parts.join(' | ');
}

/**
 * Retorna exclusivamente as etapas ativas pertencentes ao funil especificado,
 * ordenadas por position e createdAt.
 */
export function getStagesForDealPipeline(
  stages: CRMStageItem[],
  pipelineId?: string | null
): CRMStageItem[] {
  if (!pipelineId) return [];
  return sortStagesByPosition(
    stages.filter((s) => s.isActive !== false && s.pipelineId === pipelineId)
  );
}

/**
 * Ordena oportunidades de um contato priorizando:
 * 1) Abertas vinculadas diretamente à conversa atual
 * 2) Abertas (funil padrão primeiro, depois atualização mais recente)
 * 3) Fechadas vinculadas diretamente à conversa atual
 * 4) Demais oportunidades pela atualização mais recente
 */
export function sortContactDealsForPanel(
  deals: CRMDeal[],
  conversationId?: string | null,
  pipelines: Array<{ id: string; isDefault?: boolean }> = []
): CRMDeal[] {
  const defaultPipelineIds = new Set(
    pipelines.filter((p) => p.isDefault).map((p) => p.id)
  );

  const rankDeal = (d: CRMDeal): number => {
    const matchesConv = Boolean(conversationId && d.conversationId === conversationId);
    if (d.status === 'open' && matchesConv) return 0;
    if (d.status === 'open' && defaultPipelineIds.has(d.pipelineId)) return 1;
    if (d.status === 'open') return 2;
    if (matchesConv) return 3;
    return 4;
  };

  return [...deals].sort((a, b) => {
    const rankDiff = rankDeal(a) - rankDeal(b);
    if (rankDiff !== 0) return rankDiff;
    const dateA = a.updatedAt || a.createdAt || '';
    const dateB = b.updatedAt || b.createdAt || '';
    return dateB.localeCompare(dateA);
  });
}

/**
 * Seleciona a oportunidade mais relevante para a conversa atual sem simular registros.
 */
export function selectDefaultConversationDeal(
  deals: CRMDeal[],
  conversationId?: string | null,
  pipelines: Array<{ id: string; isDefault?: boolean }> = []
): CRMDeal | null {
  if (!deals || deals.length === 0) return null;
  const sorted = sortContactDealsForPanel(deals, conversationId, pipelines);
  return sorted[0] || null;
}

/**
 * Compara dois valores monetários com tolerância de arredondamento.
 */
export function isDealValueDifferent(a: number, b: number): boolean {
  const numA = Number.isFinite(a) ? a : 0;
  const numB = Number.isFinite(b) ? b : 0;
  return Math.abs(numA - numB) > 0.001;
}

/**
 * Faz o parse seguro de um valor monetário digitado no formato pt-BR ou decimal.
 */
export function parseDealValueInput(raw: string): number | null {
  const cleaned = raw.trim();
  if (!cleaned) return 0;
  // Se houver vírgula e ponto (ex: 1.250,50), remove pontos de milhar e troca vírgula por ponto
  let normalized = cleaned;
  if (normalized.includes(',') && normalized.includes('.')) {
    normalized = normalized.replace(/\./g, '').replace(',', '.');
  } else {
    normalized = normalized.replace(',', '.');
  }
  const num = Number(normalized);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100) / 100;
}
