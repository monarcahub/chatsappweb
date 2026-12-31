import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  buildChannelReportCsv,
  buildChannelReportCsvFilename,
  classifyReportMessage,
  escapeCsvCell,
  normalizeChannelReportPayload,
  resolveReportDateRange,
  resolveValidTimezone,
  sortChannelReportRows,
} from '../src/utils/channelReports';
import { CHANNEL_REPORTS_RPC_SQL } from '../src/data/channelReportsSql';
import { ChannelReportsSection } from '../src/components/reports/ChannelReportsSection';

test('resolveReportDateRange respeita fuso America/Sao_Paulo e outros fusos IANA sem sobreposição', () => {
  const fixedNow = new Date('2026-12-31T02:30:00.000Z'); // 30/12/2026 23:30 em São Paulo (UTC-3)

  const todaySp = resolveReportDateRange('today', {
    timeZone: 'America/Sao_Paulo',
    now: fixedNow,
  });
  assert.equal(todaySp.startDateKey, '2026-12-30');
  assert.equal(todaySp.endDateKey, '2026-12-30');
  assert.equal(todaySp.startAtIso, '2026-12-30T03:00:00.000Z');
  assert.equal(todaySp.endAtIso, '2026-12-31T03:00:00.000Z');

  const todayUtc = resolveReportDateRange('today', {
    timeZone: 'UTC',
    now: fixedNow,
  });
  assert.equal(todayUtc.startDateKey, '2026-12-31');
  assert.equal(todayUtc.startAtIso, '2026-12-31T00:00:00.000Z');

  const yesterdaySp = resolveReportDateRange('yesterday', {
    timeZone: 'America/Sao_Paulo',
    now: fixedNow,
  });
  assert.equal(yesterdaySp.startDateKey, '2026-12-29');
  assert.equal(yesterdaySp.endAtIso, todaySp.startAtIso);

  const monthSp = resolveReportDateRange('month', {
    timeZone: 'America/Sao_Paulo',
    now: fixedNow,
  });
  assert.equal(monthSp.startDateKey, '2026-12-01');
  assert.equal(monthSp.endDateKey, '2026-12-30');

  const customSwapped = resolveReportDateRange('custom', {
    timeZone: 'America/Sao_Paulo',
    customStart: '2026-12-20',
    customEnd: '2026-12-10',
  });
  assert.equal(customSwapped.startDateKey, '2026-12-10');
  assert.equal(customSwapped.endDateKey, '2026-12-20');

  assert.equal(resolveValidTimezone('Fuso/Invalido'), 'America/Sao_Paulo');
  assert.equal(resolveValidTimezone('America/Manaus'), 'America/Manaus');
});

test('classifyReportMessage classifica remetentes reais, coexistência, eventos técnicos e falhas/pendentes', () => {
  assert.equal(classifyReportMessage({ sender_type: 'contact', status: 'delivered' }), 'customer');
  assert.equal(classifyReportMessage({ sender_type: 'customer', status: 'read' }), 'customer');
  assert.equal(classifyReportMessage({ sender_type: 'ai', status: 'sent' }), 'ai');
  assert.equal(classifyReportMessage({ sender_type: 'bot', status: 'delivered' }), 'ai');
  assert.equal(classifyReportMessage({ sender_type: 'agent', status: 'read' }), 'human_platform');
  assert.equal(
    classifyReportMessage({ sender_type: 'coexistence_mobile', status: 'sent' }),
    'human_coexistence'
  );
  assert.equal(
    classifyReportMessage({
      sender_type: 'contact',
      status: 'sent',
      metadata: { fromMe: true },
    }),
    'human_coexistence'
  );
  assert.equal(
    classifyReportMessage({ sender_type: 'system', status: 'delivered' }),
    'excluded_system'
  );
  assert.equal(
    classifyReportMessage({
      sender_type: 'contact',
      status: 'delivered',
      metadata: { isSystemEvent: true },
    }),
    'excluded_system'
  );
  assert.equal(
    classifyReportMessage({ sender_type: 'agent', status: 'pending' }),
    'excluded_status'
  );
  assert.equal(
    classifyReportMessage({ sender_type: 'ai', status: 'failed' }),
    'excluded_status'
  );
  assert.equal(
    classifyReportMessage({ sender_type: 'agent', status: '' }),
    'excluded_status'
  );
  assert.equal(
    classifyReportMessage({ sender_type: 'agent', status: 'played' }),
    'human_platform'
  );
  assert.equal(
    classifyReportMessage({ sender_type: 'contact', content_type: 'call', status: 'delivered' }),
    'excluded_system'
  );
  assert.equal(
    classifyReportMessage({ sender_type: 'unknown_role', status: 'delivered' }),
    'excluded_unknown'
  );
});

test('normalizeChannelReportPayload garante consistência entre totais gerais, subtotais, canais inativos e sem movimentação (2 WA + 10 IG)', () => {
  const range = resolveReportDateRange('30d', {
    timeZone: 'America/Sao_Paulo',
    now: new Date('2026-12-31T12:00:00.000Z'),
  });

  const payload = {
    time_zone: 'America/Sao_Paulo',
    channels: [
      {
        channel_id: 'wa-1',
        channel_name: 'WhatsApp Principal',
        channel_type: 'whatsapp',
        is_active: true,
        customer_messages: 50,
        ai_messages: 40,
        human_platform_messages: 10,
        human_coexistence_messages: 5,
        active_conversations: 20,
      },
      {
        channel_id: 'wa-2',
        channel_name: 'WhatsApp Antigo',
        channel_type: 'whatsapp',
        is_active: false, // Inativo com histórico preservado
        customer_messages: 15,
        ai_messages: 10,
        human_platform_messages: 5,
        human_coexistence_messages: 0,
        active_conversations: 6,
      },
      ...Array.from({ length: 10 }, (_, idx) => ({
        channel_id: `ig-${idx + 1}`,
        channel_name: `Instagram Loja ${idx + 1}`,
        channel_type: 'instagram',
        is_active: true,
        customer_messages: idx < 4 ? 10 : 0,
        ai_messages: idx < 4 ? 5 : 0,
        human_platform_messages: 0,
        human_coexistence_messages: 0,
        active_conversations: idx < 4 ? 4 : 0,
      })),
    ],
    total_active_conversations: 42,
    divergent_messages_count: 3,
    excluded_system_count: 14,
    excluded_pending_or_failed_count: 2,
    unknown_sender_count: 3,
  };

  const normalized = normalizeChannelReportPayload(payload, {
    accountId: 'acc-1',
    range,
  });

  assert.equal(normalized.channels.length, 12);
  assert.equal(normalized.totals.customerMessages, 50 + 15 + 40);
  assert.equal(normalized.totals.aiMessages, 40 + 10 + 20);
  assert.equal(normalized.totals.humanPlatformMessages, 15);
  assert.equal(normalized.totals.humanCoexistenceMessages, 5);
  assert.equal(normalized.totals.humanTotalMessages, 20);
  assert.equal(normalized.totals.totalMessages, 105 + 70 + 20);
  assert.equal(normalized.totals.activeConversations, 42);
  assert.equal(normalized.totals.inactiveChannelsWithHistory, 1);
  assert.equal(normalized.totals.channelsWithoutActivity, 6);
  assert.equal(normalized.totals.divergentMessagesCount, 3);
  assert.equal(normalized.totals.excludedSystemCount, 14);
  assert.equal(normalized.totals.excludedPendingOrFailedCount, 2);
  assert.equal(normalized.totals.unknownSenderCount, 3);

  const sumTotals = normalized.channels.reduce((acc, c) => acc + c.totalMessages, 0);
  assert.equal(sumTotals, normalized.totals.totalMessages);

  const sortedByName = sortChannelReportRows(normalized.channels, 'name_asc');
  assert.equal(sortedByName[0].channelName, 'Instagram Loja 1');
});

test('buildChannelReportCsv gera CSV Excel PT-BR com BOM, ponto-e-vírgula, CRLF e proteção contra formula injection', () => {
  const range = resolveReportDateRange('30d', {
    timeZone: 'America/Sao_Paulo',
    now: new Date('2026-12-31T12:00:00.000Z'),
  });
  const report = normalizeChannelReportPayload(
    {
      time_zone: 'America/Sao_Paulo',
      channels: [
        {
          channel_id: 'ch-1',
          channel_name: '=SUM(A1:A2); Loja',
          channel_type: 'whatsapp',
          is_active: true,
          customer_messages: 6,
          ai_messages: 2,
          human_platform_messages: 1,
          human_coexistence_messages: 1,
          active_conversations: 3,
        },
      ],
      total_active_conversations: 3,
      divergent_messages_count: 1,
      unknown_sender_count: 2,
    },
    { accountId: 'acc-1', range }
  );

  assert.equal(escapeCsvCell('=1+1'), "'=1+1");
  const csv = buildChannelReportCsv(report, report.channels, {
    accountName: 'Empresa Teste',
    platformFilterLabel: 'Todas as plataformas',
  });

  assert.equal(csv.startsWith('\uFEFF'), true);
  assert.equal(csv.includes('\r\n'), true);
  assert.equal(csv.includes("'=SUM(A1:A2); Loja"), true);
  assert.equal(csv.includes(';100,00;'), true);
  assert.equal(csv.includes('TOTAL GERAL;'), true);
  assert.equal(csv.includes('Aviso de integridade;'), false);
  assert.equal(csv.includes('Aviso de remetentes;'), false);
  assert.equal(csv.includes('sender_type'), false);
  assert.equal(csv.includes('Este relatório considera mensagens válidas e associadas aos canais.'), true);

  const filename = buildChannelReportCsvFilename('Clínica São Paulo!', range);
  assert.equal(filename.startsWith('relatorio-canais-clinica-sao-paulo-'), true);
  assert.equal(filename.endsWith('.csv'), true);
});

test('CHANNEL_REPORTS_RPC_SQL impõe autorização multiempresa e permissões mínimas', () => {
  assert.equal(CHANNEL_REPORTS_RPC_SQL.includes('auth.uid()'), true);
  assert.equal(CHANNEL_REPORTS_RPC_SQL.includes('public.account_users'), true);
  assert.equal(CHANNEL_REPORTS_RPC_SQL.includes('COALESCE(au.is_ai_agent, false) = false'), true);
  assert.equal(CHANNEL_REPORTS_RPC_SQL.includes("SET search_path = ''"), true);
  assert.equal(CHANNEL_REPORTS_RPC_SQL.includes('mc.id::text = rm.msg_channel_key'), true);
  assert.equal(CHANNEL_REPORTS_RPC_SQL.includes('mc.id <> cc.id'), true);
  assert.equal(CHANNEL_REPORTS_RPC_SQL.includes('unknown_sender_count'), true);
  assert.equal(CHANNEL_REPORTS_RPC_SQL.includes('REVOKE ALL ON FUNCTION'), true);
  assert.equal(CHANNEL_REPORTS_RPC_SQL.includes('GRANT EXECUTE ON FUNCTION'), true);
  assert.equal(CHANNEL_REPORTS_RPC_SQL.includes('TO authenticated'), true);
  assert.equal(CHANNEL_REPORTS_RPC_SQL.includes("NOTIFY pgrst, 'reload schema'"), true);
});

test('ChannelReportsSection renderiza indicadores gerenciais sem avisos técnicos internos de banco', () => {
  const range = resolveReportDateRange('30d', {
    timeZone: 'America/Sao_Paulo',
    now: new Date('2026-12-31T12:00:00.000Z'),
  });
  const report = normalizeChannelReportPayload(
    {
      time_zone: 'America/Sao_Paulo',
      channels: [
        {
          channel_id: 'wa-1',
          channel_name: 'WhatsApp Oficial',
          channel_type: 'whatsapp',
          is_active: true,
          customer_messages: 30,
          ai_messages: 20,
          human_platform_messages: 8,
          human_coexistence_messages: 2,
          active_conversations: 12,
        },
        {
          channel_id: 'ig-1',
          channel_name: 'Instagram Comercial',
          channel_type: 'instagram',
          is_active: false,
          customer_messages: 0,
          ai_messages: 0,
          human_platform_messages: 0,
          human_coexistence_messages: 0,
          active_conversations: 0,
        },
      ],
      total_active_conversations: 12,
      divergent_messages_count: 2,
      excluded_system_count: 5,
      excluded_pending_or_failed_count: 1,
      unknown_sender_count: 4,
    },
    { accountId: 'acc-1', range }
  );

  const html = renderToStaticMarkup(
    <ChannelReportsSection
      darkMode={true}
      currentAccount={{ id: 'acc-1', name: 'MonarcaHub', slug: 'monarcahub' }}
      initialReportData={report}
    />
  );

  assert.equal(html.includes('channel-reports-section'), true);
  assert.equal(html.includes('kpi-total-messages'), true);
  assert.equal(html.includes('channel-stacked-chart'), true);
  assert.equal(html.includes('channel-reports-table'), true);
  assert.equal(html.includes('report-divergent-warning'), false);
  assert.equal(html.includes('report-excluded-counts-note'), false);
  assert.equal(html.includes('remetente(s) não classificado(s)'), false);
  assert.equal(html.includes('canal divergente'), false);
  assert.equal(html.includes('report-client-scope-note'), true);
  assert.equal(html.includes('Este relatório considera mensagens válidas e associadas aos canais.'), true);
  assert.equal(html.includes('WhatsApp Oficial'), true);
  assert.equal(html.includes('Instagram Comercial'), true);
  assert.equal(html.includes('Inativo'), true);
  assert.equal(html.includes('Sem movimentação'), true);
  assert.equal(html.includes('Volume operacional (≠ franquia)'), true);
  assert.equal(html.includes('btn-export-channel-report-csv'), true);
});

test('ChannelReportsSection exibe banner honesto e SQL aditivo quando a RPC ainda não existe no banco', () => {
  const range = resolveReportDateRange('30d', {
    timeZone: 'America/Sao_Paulo',
    now: new Date('2026-12-31T12:00:00.000Z'),
  });
  const html = renderToStaticMarkup(
    <ChannelReportsSection
      darkMode={false}
      currentAccount={{ id: 'acc-1', name: 'MonarcaHub', slug: 'monarcahub' }}
      initialReportData={{
        status: 'rpc_missing',
        accountId: 'acc-1',
        timeZone: 'America/Sao_Paulo',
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
        generatedAt: '2026-12-31T12:00:00.000Z',
        error: 'RPC ausente',
      }}
    />
  );

  assert.equal(html.includes('report-rpc-missing-banner'), true);
  assert.equal(html.includes('get_channel_message_report'), true);
  assert.equal(html.includes('Copiar SQL'), true);
});
