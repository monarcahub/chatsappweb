import { supabase, isSupabaseConfigured, ensureSupabaseConfig } from '../lib/supabase';
import { ChannelType } from '../types';
import {
  ChannelReportData,
  ChannelReportRow,
  DEFAULT_REPORT_TIMEZONE,
  RawChannelReportRpcPayload,
  ReportPeriodPreset,
  getPlatformDisplayLabel,
  normalizeChannelReportPayload,
  normalizeChannelTypeForReport,
  resolveReportDateRange,
  resolveValidTimezone,
} from '../utils/channelReports';

export interface ReportChannelOption {
  id: string;
  name: string;
  type: ChannelType;
  platformLabel: string;
  isActive: boolean;
}

export interface FetchChannelReportParams {
  accountId: string;
  preset: ReportPeriodPreset;
  customStart?: string;
  customEnd?: string;
  channelIds?: string[]; // vazio/undefined = todos os canais
  platformTypes?: ChannelType[]; // vazio/undefined = todas as plataformas
  timeZone?: string;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isRpcNotFoundError(err: any): boolean {
  const code = String(err?.code || '').trim().toUpperCase();
  const message = String(err?.message || '').toLowerCase();
  return (
    code === '42883' ||
    code === 'PGRST202' ||
    message.includes('could not find the function') ||
    (message.includes('get_channel_message_report') && message.includes('does not exist'))
  );
}

/**
 * Busca a lista real de canais da empresa (incluindo inativos para preservar histórico)
 * e tenta obter o fuso horário configurado em `accounts` ou `ai_schedule_rules` (fallback America/Sao_Paulo).
 */
export async function fetchReportContext(accountId: string): Promise<{
  channels: ReportChannelOption[];
  timeZone: string;
}> {
  if (!accountId || accountId === 'all' || !UUID_REGEX.test(accountId)) {
    return { channels: [], timeZone: DEFAULT_REPORT_TIMEZONE };
  }

  await ensureSupabaseConfig();
  if (!isSupabaseConfigured) {
    return { channels: [], timeZone: DEFAULT_REPORT_TIMEZONE };
  }

  const [channelsRes, rulesRes] = await Promise.all([
    supabase
      .from('channels')
      .select('id, name, type, is_active')
      .eq('account_id', accountId)
      .order('name', { ascending: true }),
    supabase
      .from('ai_schedule_rules')
      .select('timezone')
      .eq('account_id', accountId)
      .eq('is_enabled', true)
      .limit(1)
      .maybeSingle(),
  ]);

  let resolvedTz = resolveValidTimezone(
    (rulesRes?.data as any)?.timezone || DEFAULT_REPORT_TIMEZONE
  );

  // Tenta consultar accounts.timezone apenas se existir no schema sem quebrar caso a coluna não esteja criada
  try {
    const accRes = await supabase
      .from('accounts')
      .select('timezone')
      .eq('id', accountId)
      .maybeSingle();
    if (!accRes.error && (accRes.data as any)?.timezone) {
      resolvedTz = resolveValidTimezone((accRes.data as any).timezone);
    }
  } catch {
    // Fallback silencioso para ai_schedule_rules.timezone ou America/Sao_Paulo
  }

  const channels: ReportChannelOption[] = Array.isArray(channelsRes.data)
    ? channelsRes.data.map((ch: any) => {
        const type = normalizeChannelTypeForReport(ch.type);
        return {
          id: String(ch.id),
          name: String(ch.name || '').trim() || getPlatformDisplayLabel(type),
          type,
          platformLabel: getPlatformDisplayLabel(type),
          isActive: ch.is_active !== false,
        };
      })
    : [];

  return { channels, timeZone: resolvedTz };
}

function buildEmptyChannelRows(
  channels: ReportChannelOption[],
  channelIds?: string[],
  platformTypes?: ChannelType[]
): ChannelReportRow[] {
  const idSet = channelIds && channelIds.length > 0 ? new Set(channelIds) : null;
  const typeSet = platformTypes && platformTypes.length > 0 ? new Set(platformTypes) : null;

  return channels
    .filter((ch) => {
      if (idSet && !idSet.has(ch.id)) return false;
      if (typeSet && !typeSet.has(ch.type)) return false;
      return true;
    })
    .map((ch) => ({
      channelId: ch.id,
      channelName: ch.name,
      channelType: ch.type,
      platformLabel: ch.platformLabel,
      isActive: ch.isActive,
      customerMessages: 0,
      aiMessages: 0,
      humanPlatformMessages: 0,
      humanCoexistenceMessages: 0,
      humanTotalMessages: 0,
      totalMessages: 0,
      sharePercentage: 0,
      activeConversations: 0,
      hasActivity: false,
    }));
}

/**
 * Executa uma ÚNICA consulta agregada no Supabase via RPC `get_channel_message_report`,
 * evitando baixar mensagens para o navegador ou disparar consultas por canal.
 */
export async function fetchChannelMessageReport(
  params: FetchChannelReportParams,
  knownChannels: ReportChannelOption[] = []
): Promise<ChannelReportData> {
  const tz = resolveValidTimezone(params.timeZone);
  const range = resolveReportDateRange(params.preset, {
    timeZone: tz,
    customStart: params.customStart,
    customEnd: params.customEnd,
  });

  if (!params.accountId || params.accountId === 'all') {
    return {
      status: 'select_account',
      accountId: params.accountId || '',
      timeZone: tz,
      range,
      channels: [],
      totals: {
        customerMessages: 0,
        aiMessages: 0,
        humanPlatformMessages: 0,
        humanCoexistenceMessages: 0,
        humanTotalMessages: 0,
        totalMessages: 0,
        activeConversations: 0,
        channelsCount: 0,
        activeChannelsWithActivity: 0,
        channelsWithoutActivity: 0,
        inactiveChannelsWithHistory: 0,
        divergentMessagesCount: 0,
        excludedSystemCount: 0,
        excludedPendingOrFailedCount: 0,
        unknownSenderCount: 0,
      },
      generatedAt: new Date().toISOString(),
    };
  }

  if (!UUID_REGEX.test(params.accountId)) {
    return {
      status: 'error',
      accountId: params.accountId,
      timeZone: tz,
      range,
      channels: [],
      totals: {
        customerMessages: 0,
        aiMessages: 0,
        humanPlatformMessages: 0,
        humanCoexistenceMessages: 0,
        humanTotalMessages: 0,
        totalMessages: 0,
        activeConversations: 0,
        channelsCount: 0,
        activeChannelsWithActivity: 0,
        channelsWithoutActivity: 0,
        inactiveChannelsWithHistory: 0,
        divergentMessagesCount: 0,
        excludedSystemCount: 0,
        excludedPendingOrFailedCount: 0,
        unknownSenderCount: 0,
      },
      generatedAt: new Date().toISOString(),
      error: 'Identificador de empresa inválido.',
    };
  }

  await ensureSupabaseConfig();
  if (!isSupabaseConfigured) {
    return {
      status: 'error',
      accountId: params.accountId,
      timeZone: tz,
      range,
      channels: [],
      totals: {
        customerMessages: 0,
        aiMessages: 0,
        humanPlatformMessages: 0,
        humanCoexistenceMessages: 0,
        humanTotalMessages: 0,
        totalMessages: 0,
        activeConversations: 0,
        channelsCount: 0,
        activeChannelsWithActivity: 0,
        channelsWithoutActivity: 0,
        inactiveChannelsWithHistory: 0,
        divergentMessagesCount: 0,
        excludedSystemCount: 0,
        excludedPendingOrFailedCount: 0,
        unknownSenderCount: 0,
      },
      generatedAt: new Date().toISOString(),
      error: 'Supabase não está configurado neste ambiente.',
    };
  }

  const validChannelIds = (params.channelIds || []).filter((id) => UUID_REGEX.test(id));
  const validPlatforms = (params.platformTypes || []).filter(Boolean);

  const { data, error } = await supabase.rpc('get_channel_message_report', {
    p_account_id: params.accountId,
    p_start_at: range.startAtIso,
    p_end_at: range.endAtIso,
    p_channel_ids: validChannelIds.length > 0 ? validChannelIds : null,
    p_platform_types: validPlatforms.length > 0 ? validPlatforms : null,
    p_timezone: tz,
  });

  if (error) {
    if (isRpcNotFoundError(error)) {
      const placeholderRows = buildEmptyChannelRows(
        knownChannels,
        validChannelIds,
        validPlatforms
      );
      return {
        status: 'rpc_missing',
        accountId: params.accountId,
        timeZone: tz,
        range,
        channels: placeholderRows,
        totals: {
          customerMessages: 0,
          aiMessages: 0,
          humanPlatformMessages: 0,
          humanCoexistenceMessages: 0,
          humanTotalMessages: 0,
          totalMessages: 0,
          activeConversations: 0,
          channelsCount: placeholderRows.length,
          activeChannelsWithActivity: 0,
          channelsWithoutActivity: placeholderRows.length,
          inactiveChannelsWithHistory: 0,
          divergentMessagesCount: 0,
          excludedSystemCount: 0,
          excludedPendingOrFailedCount: 0,
          unknownSenderCount: 0,
        },
        generatedAt: new Date().toISOString(),
        error:
          'A função agregada get_channel_message_report ainda não foi aplicada no Supabase. Revise e execute o SQL aditivo para habilitar os dados agregados sem baixar milhares de mensagens.',
      };
    }

    return {
      status: 'error',
      accountId: params.accountId,
      timeZone: tz,
      range,
      channels: [],
      totals: {
        customerMessages: 0,
        aiMessages: 0,
        humanPlatformMessages: 0,
        humanCoexistenceMessages: 0,
        humanTotalMessages: 0,
        totalMessages: 0,
        activeConversations: 0,
        channelsCount: 0,
        activeChannelsWithActivity: 0,
        channelsWithoutActivity: 0,
        inactiveChannelsWithHistory: 0,
        divergentMessagesCount: 0,
        excludedSystemCount: 0,
        excludedPendingOrFailedCount: 0,
        unknownSenderCount: 0,
      },
      generatedAt: new Date().toISOString(),
      error: error.message || 'Erro ao consultar relatório agregado por canal.',
    };
  }

  return normalizeChannelReportPayload((data || {}) as RawChannelReportRpcPayload, {
    accountId: params.accountId,
    range,
  });
}
