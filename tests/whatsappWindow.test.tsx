import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  WHATSAPP_24H_WINDOW_MS,
  WHATSAPP_WINDOW_CACHE_TTL_MS,
  WHATSAPP_WINDOW_EXPIRED_MESSAGE,
  WHATSAPP_WINDOW_NON_APPLICABLE_TTL_MS,
  WHATSAPP_WINDOW_UNKNOWN_RETRY_TTL_MS,
  WhatsAppWindowSnapshot,
  areWindowSnapshotsEqual,
  calculateWhatsAppWindowState,
  classifyWhatsAppChannel,
  extractOriginalInteractionTimestampMs,
  formatWindowRemaining,
  getLatestEligibleInteractionMs,
  getNextWindowTickDelayMs,
  isEligibleWindowInteraction,
  isMetaApprovedTemplateSend,
  isMetaOfficialWhatsAppChannel,
  isWindowSnapshotCacheValid,
  parseMetaTimestampMs,
} from '../src/utils/whatsappWindow';
import { ChatArea } from '../src/components/ChatArea';
import { ChannelSummary } from '../src/utils/channelDisplay';
import { Conversation, Message } from '../src/types';

function makeConversation(channel: ChannelSummary, status: 'ai' | 'human' | 'closed' = 'ai'): Conversation {
  return {
    id: 'conv-window-1',
    accountId: 'acc-1',
    channelId: channel.id,
    status,
    unreadCount: 0,
    isPinned: false,
    isMuted: false,
    isFavorite: false,
    isGroup: false,
    isArchived: false,
    updatedAt: '2026-12-24T12:00:00.000Z',
    contact: {
      id: 'contact-1',
      name: 'Maria Silva',
      phone: '5511999990000',
      avatarUrl: 'https://example.com/maria.png',
      channel: channel.type || 'whatsapp',
      channelId: channel.id,
      status,
      aiStatus: status === 'ai' ? 'active' : 'inactive',
      coexistenceEnabled: true,
      tags: [],
      crm: { dealStage: 'novo_lead', dealValue: 0, notes: [] },
    },
    lastMessage: {
      text: 'Oi, preciso de ajuda',
      timestamp: '10:00',
      senderType: 'customer',
      status: 'delivered',
      contentType: 'text',
    },
  };
}

function makeMessage(overrides: Partial<Message> = {}): Message {
  return {
    id: overrides.id || 'msg-1',
    accountId: 'acc-1',
    conversationId: 'conv-window-1',
    senderType: overrides.senderType || 'customer',
    content: overrides.content || 'Olá, tudo bem?',
    contentType: overrides.contentType || 'text',
    status: overrides.status || 'delivered',
    timestamp: '10:00',
    createdAt: overrides.createdAt || '2026-12-24T10:00:00.000Z',
    metadata: overrides.metadata || {},
  };
}

test('classifyWhatsAppChannel exige api_type=meta_official E phone_number_id e ignora coexistence_enabled isolado', () => {
  // meta_official: api_type='meta_official' E phone_number_id preenchido (com ou sem coexistence_enabled)
  assert.equal(
    classifyWhatsAppChannel({
      id: 'ch-meta',
      type: 'whatsapp',
      config: { api_type: 'meta_official', phone_number_id: '1234567890', coexistence_enabled: true },
    }),
    'meta_official'
  );
  assert.equal(
    classifyWhatsAppChannel({
      id: 'ch-meta-flat',
      type: 'whatsapp',
      api_type: 'meta_official',
      phone_number_id: '1234567890',
    }),
    'meta_official'
  );
  assert.equal(
    isMetaOfficialWhatsAppChannel({
      id: 'ch-meta-flat-2',
      type: 'whatsapp',
      api_type: 'meta_official',
      phone_number_id: '9876543210',
      coexistence_enabled: 'true',
    }),
    true
  );

  // non_official: monarcahub_standard ou evolution_qr (mesmo com coexistence_enabled=true)
  assert.equal(
    classifyWhatsAppChannel({
      id: 'ch-std',
      type: 'whatsapp',
      config: { api_type: 'monarcahub_standard', coexistence_enabled: true },
    }),
    'non_official'
  );
  assert.equal(
    classifyWhatsAppChannel({
      id: 'ch-evo',
      type: 'whatsapp',
      config: { api_type: 'evolution_qr', coexistence_enabled: true, instance_name: 'instancia_cliente' },
    }),
    'non_official'
  );
  assert.equal(
    classifyWhatsAppChannel({
      id: 'ch-std-flat',
      type: 'whatsapp',
      api_type: 'monarcahub_standard',
      phone_number_id: 'should-lose-precedence',
    }),
    'non_official'
  );

  // Outros canais
  assert.equal(classifyWhatsAppChannel({ id: 'ch-ig', type: 'instagram', config: {} }), 'not_whatsapp');
  assert.equal(classifyWhatsAppChannel({ id: 'ch-tg', type: 'telegram', config: {} }), 'not_whatsapp');
  assert.equal(classifyWhatsAppChannel({ id: 'ch-web', type: 'webchat', config: {} }), 'not_whatsapp');

  // unknown: coexistence_enabled isolado, api_type nulo, sem phone_number_id ou não identificado
  assert.equal(
    classifyWhatsAppChannel({
      id: 'ch-real-null',
      type: 'whatsapp',
      config: { api_type: null, phone_number_id: null, coexistence_enabled: true },
    }),
    'unknown'
  );
  assert.equal(
    classifyWhatsAppChannel({
      id: 'ch-meta-no-phone',
      type: 'whatsapp',
      config: { api_type: 'meta_official', coexistence_enabled: true },
    }),
    'unknown'
  );
  assert.equal(
    classifyWhatsAppChannel({
      id: 'ch-phone-no-api-type',
      type: 'whatsapp',
      config: { phone_number_id: '1234567890', coexistence_enabled: true },
    }),
    'unknown'
  );
  assert.equal(
    classifyWhatsAppChannel({
      id: 'ch-waba-only',
      type: 'whatsapp',
      config: { waba_id: '9876543210', coexistence_enabled: true },
    }),
    'unknown'
  );
  assert.equal(classifyWhatsAppChannel({ id: 'ch-empty', type: 'whatsapp', config: {} }), 'unknown');
  assert.equal(classifyWhatsAppChannel({ id: 'ch-no-cfg', type: 'whatsapp' }), 'unknown');
  assert.equal(
    classifyWhatsAppChannel({ id: 'ch-weird', type: 'whatsapp', api_type: 'custom_gateway_v3' }),
    'unknown'
  );
  assert.equal(classifyWhatsAppChannel(null, 'whatsapp'), 'unknown');
  assert.equal(classifyWhatsAppChannel(null, null), 'unknown');

  assert.equal(
    isMetaOfficialWhatsAppChannel({
      id: 'ch-coex-only',
      type: 'whatsapp',
      config: { coexistence_enabled: true },
    }),
    false
  );
  assert.equal(isMetaOfficialWhatsAppChannel(null, 'whatsapp'), false);
});

test('isEligibleWindowInteraction e timestamp original da Meta descartam timestamps futuros e inválidos', () => {
  const refNowMs = Date.parse('2026-12-24T12:00:00.000Z');
  const metaUnixSec = 1766570400; // 2025-12-24T10:00:00.000Z
  const msgWithMetaTs = {
    sender_type: 'customer',
    content_type: 'text',
    created_at: '2026-12-24T12:00:00.000Z', // importada/gravada depois
    metadata: { meta_timestamp: String(metaUnixSec) },
  };
  assert.equal(isEligibleWindowInteraction(msgWithMetaTs, refNowMs), true);
  assert.equal(extractOriginalInteractionTimestampMs(msgWithMetaTs, refNowMs), metaUnixSec * 1000);

  // Timestamps futuros ou inválidos são descartados
  assert.equal(parseMetaTimestampMs('2026-12-24T12:00:01.000Z', refNowMs), null);
  assert.equal(parseMetaTimestampMs(Math.floor(refNowMs / 1000) + 60, refNowMs), null);
  assert.equal(parseMetaTimestampMs('2009-12-31T23:59:59.000Z', refNowMs), null);
  assert.equal(parseMetaTimestampMs('not-a-timestamp', refNowMs), null);
  assert.equal(parseMetaTimestampMs(-100, refNowMs), null);
  assert.equal(parseMetaTimestampMs(0, refNowMs), null);
  assert.equal(parseMetaTimestampMs(Number.NaN, refNowMs), null);

  // meta_timestamp futuro descarta a interação inteira (NÃO cai para created_at)
  const futureMetaMsg = {
    sender_type: 'customer',
    content_type: 'text',
    created_at: '2026-12-24T11:00:00.000Z',
    metadata: { meta_timestamp: '2099-01-01T00:00:00.000Z' },
  };
  assert.equal(extractOriginalInteractionTimestampMs(futureMetaMsg, refNowMs), null);
  assert.equal(isEligibleWindowInteraction(futureMetaMsg, refNowMs), false);

  // created_at futuro sem meta_timestamp também é descartado
  assert.equal(
    isEligibleWindowInteraction(
      {
        sender_type: 'customer',
        content_type: 'text',
        created_at: '2026-12-24T12:05:00.000Z',
      },
      refNowMs
    ),
    false
  );

  // Importação histórica sem timestamp original da Meta NÃO renova a janela
  const importedWithoutMetaTs = {
    sender_type: 'contact',
    content_type: 'text',
    created_at: '2026-12-24T12:00:00.000Z',
    metadata: { isImported: true, source: 'history_sync' },
  };
  assert.equal(isEligibleWindowInteraction(importedWithoutMetaTs, refNowMs), false);
  assert.equal(extractOriginalInteractionTimestampMs(importedWithoutMetaTs, refNowMs), null);

  // Chamadas recebidas elegíveis renovam a janela (salvo falha técnica)
  assert.equal(
    isEligibleWindowInteraction(
      {
        sender_type: 'customer',
        content_type: 'call',
        created_at: '2026-12-24T11:00:00.000Z',
        metadata: { call: { direction: 'inbound', event: 'accepted' } },
      },
      refNowMs
    ),
    true
  );
  assert.equal(
    isEligibleWindowInteraction(
      {
        sender_type: 'customer',
        content_type: 'voice_call',
        created_at: '2026-12-24T11:00:00.000Z',
        metadata: { call: { direction: 'user_initiated', event: 'ringing' } },
      },
      refNowMs
    ),
    true
  );
  assert.equal(
    isEligibleWindowInteraction(
      {
        sender_type: 'customer',
        content_type: 'call',
        created_at: '2026-12-24T11:00:00.000Z',
        metadata: { call: { direction: 'inbound', event: 'failed' } },
      },
      refNowMs
    ),
    false
  );

  // Chamadas iniciadas pela empresa (outbound / business_initiated) aceitas pelo cliente renovam a janela
  // mesmo quando sender_type='agent' ou fromMe=true
  for (const outboundAcceptedMeta of [
    { direction: 'outbound', accepted: true },
    { fromMe: true, call: { direction: 'outbound', event: 'accepted' } },
    { fromMe: true, call: { direction: 'business_initiated', status: 'connected' } },
    { call: { direction: 'outgoing', event: 'answered' } },
    { call: { direction: 'outbound', event: 'completed', duration: 42 } },
  ]) {
    assert.equal(
      isEligibleWindowInteraction(
        {
          sender_type: 'agent',
          content_type: 'call',
          created_at: '2026-12-24T11:30:00.000Z',
          metadata: outboundAcceptedMeta,
        },
        refNowMs
      ),
      true
    );
  }

  // Chamadas outbound NÃO aceitas (perdidas, rejeitadas, canceladas ou completed com duração 0) NÃO renovam
  for (const outboundRejectedMeta of [
    { direction: 'outbound', call_event: 'missed' },
    { fromMe: true, call: { direction: 'outbound', event: 'rejected' } },
    { call: { direction: 'business_initiated', status: 'no_answer' } },
    { call: { direction: 'outbound', event: 'completed', duration: 0 } },
  ]) {
    assert.equal(
      isEligibleWindowInteraction(
        {
          sender_type: 'agent',
          content_type: 'call',
          created_at: '2026-12-24T11:30:00.000Z',
          metadata: outboundRejectedMeta,
        },
        refNowMs
      ),
      false
    );
  }

  // IA, atendente, celular físico, sistema, status, ausência e fromMe NÃO renovam mensagens comuns
  for (const sender of ['agent', 'ai', 'bot', 'coexistence_mobile', 'system']) {
    assert.equal(
      isEligibleWindowInteraction(
        {
          sender_type: sender,
          content_type: 'text',
          created_at: '2026-12-24T12:00:00.000Z',
        },
        refNowMs
      ),
      false
    );
  }

  // Flags booleanas são verificadas individualmente (sem curto-circuito de COALESCE)
  assert.equal(
    isEligibleWindowInteraction(
      {
        sender_type: 'customer',
        content_type: 'text',
        created_at: '2026-12-24T12:00:00.000Z',
        metadata: { fromMe: 'false', viaCoexistence: 'true' },
      },
      refNowMs
    ),
    false
  );
  assert.equal(
    isEligibleWindowInteraction(
      {
        sender_type: 'customer',
        content_type: 'text',
        created_at: '2026-12-24T12:00:00.000Z',
        metadata: { isAwayMessage: false, away_message: true },
      },
      refNowMs
    ),
    false
  );

  for (const badMeta of [
    { isSystemEvent: true },
    { isStatusEvent: true },
    { isReadReceipt: true },
    { isAwayMessage: true },
    { is_away_message: true },
    { fromMe: true },
    { viaCoexistence: true },
  ]) {
    assert.equal(
      isEligibleWindowInteraction(
        {
          sender_type: 'customer',
          content_type: 'text',
          created_at: '2026-12-24T12:00:00.000Z',
          metadata: badMeta,
        },
        refNowMs
      ),
      false
    );
  }

  assert.equal(
    isEligibleWindowInteraction(
      {
        sender_type: 'customer',
        content_type: 'status',
        created_at: '2026-12-24T12:00:00.000Z',
      },
      refNowMs
    ),
    false
  );

  // Template aprovado pela Meta é preservado
  assert.equal(isMetaApprovedTemplateSend('template', { isMetaTemplate: true }), true);
  assert.equal(isMetaApprovedTemplateSend('template', {}), false);
  assert.equal(isMetaApprovedTemplateSend('text', { isMetaTemplate: true }), false);
});

test('calculateWhatsAppWindowState classifica verde (>2h), laranja (<2h), vermelha (expirada) e bloqueia config unknown', () => {
  const nowMs = Date.parse('2026-12-24T12:00:00.000Z');

  // 22h restantes -> open (verde)
  const openState = calculateWhatsAppWindowState({
    isApplicable: true,
    lastInteractionAtMs: nowMs - 2 * 60 * 60 * 1000,
    nowMs,
  });
  assert.equal(openState.status, 'open');
  assert.equal(openState.isExpired, false);
  assert.equal(openState.canSendFreeform, true);
  assert.equal(openState.formattedRemaining, '22h');
  assert.ok((getNextWindowTickDelayMs(openState) || 0) >= 59_000);

  // 1h 15m restantes -> warning (laranja)
  const warnState = calculateWhatsAppWindowState({
    isApplicable: true,
    lastInteractionAtMs: nowMs - (WHATSAPP_24H_WINDOW_MS - 75 * 60 * 1000),
    nowMs,
  });
  assert.equal(warnState.status, 'warning');
  assert.equal(warnState.isExpired, false);
  assert.equal(warnState.formattedRemaining, '1h 15m');

  // Expirada há 10 min -> expired (vermelha)
  const expiredState = calculateWhatsAppWindowState({
    isApplicable: true,
    lastInteractionAtMs: nowMs - (WHATSAPP_24H_WINDOW_MS + 10 * 60 * 1000),
    nowMs,
  });
  assert.equal(expiredState.status, 'expired');
  assert.equal(expiredState.isExpired, true);
  assert.equal(expiredState.canSendFreeform, false);
  assert.equal(expiredState.canSendMetaTemplate, true);
  assert.equal(getNextWindowTickDelayMs(expiredState), null);

  // Sem interação elegível -> expirada
  const emptyState = calculateWhatsAppWindowState({
    isApplicable: true,
    lastInteractionAtMs: null,
    nowMs,
  });
  assert.equal(emptyState.status, 'expired');
  assert.equal(emptyState.isExpired, true);
  assert.equal(formatWindowRemaining(45_000), '< 1m');

  // Config unknown: não aplica janela Meta, mas NÃO autoriza envio livre indevido
  const unknownState = calculateWhatsAppWindowState({
    isApplicable: false,
    channelClassification: 'unknown',
    lastInteractionAtMs: null,
    nowMs,
  });
  assert.equal(unknownState.status, 'not_applicable');
  assert.equal(unknownState.canSendFreeform, false);

  // getLatestEligibleInteractionMs ignora mensagens de atendente/IA e timestamps futuros
  const latest = getLatestEligibleInteractionMs(
    [
      makeMessage({ id: 'm1', senderType: 'customer', createdAt: '2026-12-23T10:00:00.000Z' }),
      makeMessage({ id: 'm2', senderType: 'agent', createdAt: '2026-12-24T11:59:00.000Z' }),
      makeMessage({ id: 'm3', senderType: 'ai', createdAt: '2026-12-24T11:59:30.000Z' }),
      makeMessage({ id: 'm4', senderType: 'customer', createdAt: '2026-12-24T15:00:00.000Z' }),
    ],
    nowMs
  );
  assert.equal(latest, Date.parse('2026-12-23T10:00:00.000Z'));
});

test('ChatArea exibe indicador colorido, bloqueia mensagens (mas NÃO chamadas) quando expirada e respeita snapshot RPC', () => {
  const nowMs = Date.parse('2026-12-24T12:00:00.000Z');
  const metaChannel: ChannelSummary = {
    id: 'ch-meta-1',
    name: 'WhatsApp Oficial',
    type: 'whatsapp',
    config: { api_type: 'meta_official', phone_number_id: '1234567890', coexistence_enabled: true },
  };
  const evoChannel: ChannelSummary = {
    id: 'ch-evo-1',
    name: 'WhatsApp QR',
    type: 'whatsapp',
    config: { api_type: 'evolution_qr', coexistence_enabled: true, instance_name: 'loja_qr' },
  };
  const igChannel: ChannelSummary = {
    id: 'ch-ig-1',
    name: 'Instagram Loja',
    type: 'instagram',
    config: {},
  };

  // 1. Meta Oficial — Janela aberta (> 2h, verde)
  const openHtml = renderToStaticMarkup(
    <ChatArea
      conversation={makeConversation(metaChannel, 'ai')}
      messages={[makeMessage({ senderType: 'customer', createdAt: '2026-12-24T10:00:00.000Z' })]}
      connectedChannels={[metaChannel]}
      currentTimeMs={nowMs}
      onSendMessage={() => {}}
      onToggleRightPanel={() => {}}
      isRightPanelOpen={false}
      onBackToConversations={() => {}}
      onUpdateStatus={() => {}}
      darkMode={true}
    />
  );
  assert.match(openHtml, /id="whatsapp-24h-window-badge"/);
  assert.match(openHtml, /data-window-status="open"/);
  assert.match(openHtml, /22h/);
  assert.doesNotMatch(openHtml, /id="whatsapp-window-expired-banner"/);

  // 2. Meta Oficial — Janela < 2h (laranja)
  const warningHtml = renderToStaticMarkup(
    <ChatArea
      conversation={makeConversation(metaChannel, 'human')}
      messages={[makeMessage({ senderType: 'customer', createdAt: '2026-12-23T13:30:00.000Z' })]}
      connectedChannels={[metaChannel]}
      currentTimeMs={nowMs}
      onSendMessage={() => {}}
      onToggleRightPanel={() => {}}
      isRightPanelOpen={false}
      onBackToConversations={() => {}}
      onUpdateStatus={() => {}}
      darkMode={false}
    />
  );
  assert.match(warningHtml, /data-window-status="warning"/);
  assert.match(warningHtml, /1h 30m/);

  // 3. Meta Oficial — Expirada (vermelha): bloqueia mensagens, preserva botões IA/Humano, histórico e chamadas
  const expiredHtml = renderToStaticMarkup(
    <ChatArea
      conversation={makeConversation(metaChannel, 'human')}
      messages={[
        makeMessage({
          senderType: 'customer',
          content: 'Mensagem antiga no histórico',
          createdAt: '2026-12-22T10:00:00.000Z',
        }),
      ]}
      connectedChannels={[metaChannel]}
      currentTimeMs={nowMs}
      onSendMessage={() => {}}
      onToggleRightPanel={() => {}}
      isRightPanelOpen={false}
      onBackToConversations={() => {}}
      onUpdateStatus={() => {}}
      darkMode={true}
    />
  );
  assert.match(expiredHtml, /data-window-status="expired"/);
  assert.match(expiredHtml, /id="whatsapp-window-expired-banner"/);
  assert.ok(expiredHtml.includes(WHATSAPP_WINDOW_EXPIRED_MESSAGE));
  assert.match(expiredHtml, /id="chat-input-textarea"[^>]*disabled=""/);
  assert.match(expiredHtml, /id="btn-send-message"[^>]*disabled=""/);
  assert.match(expiredHtml, /id="btn-open-attachments"[^>]*disabled=""/);
  assert.match(expiredHtml, /id="btn-open-emoji-picker"[^>]*disabled=""/);
  assert.match(expiredHtml, /id="btn-return-ai"/);
  assert.match(expiredHtml, /Mensagem antiga no histórico/);
  // Botão de chamada NÃO é bloqueado pela expiração da janela de mensagens
  const callBtnMatch = expiredHtml.match(/<button[^>]*id="btn-chat-video-call"[^>]*>/);
  assert.ok(callBtnMatch, 'botão de chamada deve continuar renderizado');
  assert.doesNotMatch(callBtnMatch[0], /disabled/);

  // 4. Snapshot RPC com channelClassification='unknown' NÃO exibe badge de Meta Oficial
  const unknownSnapshot: WhatsAppWindowSnapshot = {
    channelClassification: 'unknown',
    isApplicable: false,
    lastInteractionAtMs: null,
    expiresAtMs: null,
    serverNowOffsetMs: 0,
    source: 'rpc',
    checkedAtMs: nowMs,
    seq: 1,
  };
  const unknownSnapshotHtml = renderToStaticMarkup(
    <ChatArea
      conversation={makeConversation({ id: 'ch-unk', name: 'WhatsApp', type: 'whatsapp' }, 'human')}
      messages={[makeMessage({ senderType: 'customer', createdAt: '2026-12-24T10:00:00.000Z' })]}
      connectedChannels={[]}
      windowSnapshot={unknownSnapshot}
      currentTimeMs={nowMs}
      onSendMessage={() => {}}
      onToggleRightPanel={() => {}}
      isRightPanelOpen={false}
      onBackToConversations={() => {}}
      onUpdateStatus={() => {}}
      darkMode={true}
    />
  );
  assert.doesNotMatch(unknownSnapshotHtml, /id="whatsapp-24h-window-badge"/);

  // 5. Snapshot RPC com serverNowOffsetMs sincroniza contagem regressiva com o relógio do servidor
  const localNow = Date.now();
  const offsetMs = 3 * 60 * 60 * 1000; // servidor 3h à frente do navegador
  const syncedSnapshot: WhatsAppWindowSnapshot = {
    channelClassification: 'meta_official',
    isApplicable: true,
    lastInteractionAtMs: localNow + offsetMs - 20 * 60 * 60 * 1000,
    expiresAtMs: localNow + offsetMs + 4 * 60 * 60 * 1000 + 30_000, // ~4h restantes segundo o servidor
    serverNowOffsetMs: offsetMs,
    source: 'rpc',
    checkedAtMs: localNow,
    seq: 2,
  };
  const syncedHtml = renderToStaticMarkup(
    <ChatArea
      conversation={makeConversation(metaChannel, 'human')}
      messages={[]}
      connectedChannels={[metaChannel]}
      windowSnapshot={syncedSnapshot}
      onSendMessage={() => {}}
      onToggleRightPanel={() => {}}
      isRightPanelOpen={false}
      onBackToConversations={() => {}}
      onUpdateStatus={() => {}}
      darkMode={true}
    />
  );
  assert.match(syncedHtml, /id="whatsapp-24h-window-badge"/);
  assert.match(syncedHtml, /data-window-status="open"/);
  assert.match(syncedHtml, /4h/);

  // 6. Evolution API e Instagram: sem badge de janela e sem bloqueio
  const evoHtml = renderToStaticMarkup(
    <ChatArea
      conversation={makeConversation(evoChannel, 'human')}
      messages={[makeMessage({ senderType: 'customer', createdAt: '2026-12-20T10:00:00.000Z' })]}
      connectedChannels={[evoChannel]}
      currentTimeMs={nowMs}
      onSendMessage={() => {}}
      onToggleRightPanel={() => {}}
      isRightPanelOpen={false}
      onBackToConversations={() => {}}
      onUpdateStatus={() => {}}
      darkMode={true}
    />
  );
  assert.doesNotMatch(evoHtml, /id="whatsapp-24h-window-badge"/);
  assert.doesNotMatch(evoHtml, /id="whatsapp-window-expired-banner"/);

  const igHtml = renderToStaticMarkup(
    <ChatArea
      conversation={makeConversation(igChannel, 'human')}
      messages={[makeMessage({ senderType: 'customer', createdAt: '2026-12-20T10:00:00.000Z' })]}
      connectedChannels={[igChannel]}
      currentTimeMs={nowMs}
      onSendMessage={() => {}}
      onToggleRightPanel={() => {}}
      isRightPanelOpen={false}
      onBackToConversations={() => {}}
      onUpdateStatus={() => {}}
      darkMode={false}
    />
  );
  assert.doesNotMatch(igHtml, /id="whatsapp-24h-window-badge"/);
  assert.doesNotMatch(igHtml, /id="whatsapp-window-expired-banner"/);
});

test('isWindowSnapshotCacheValid reutiliza cache guiado por expires_at/server_now e sempre revalida forSend em canal oficial', () => {
  const nowMs = Date.UTC(2026, 11, 31, 10, 0, 0);
  const openOfficial: WhatsAppWindowSnapshot = {
    channelClassification: 'meta_official',
    isApplicable: true,
    lastInteractionAtMs: nowMs - 2 * 60 * 60 * 1000,
    expiresAtMs: nowMs + 22 * 60 * 60 * 1000,
    serverNowOffsetMs: 0,
    source: 'rpc',
    checkedAtMs: nowMs - 30_000,
    seq: 1,
    accountId: 'acc-1',
    channelId: 'ch-1',
  };

  // Exibição: válido dentro do TTL quando longe da expiração
  assert.equal(isWindowSnapshotCacheValid(openOfficial, { forSend: false, nowMs }), true);
  // Envio em canal oficial: SEMPRE exige validação definitiva no servidor
  assert.equal(isWindowSnapshotCacheValid(openOfficial, { forSend: true, nowMs }), false);
  // Exibição após TTL expirado: revalida
  assert.equal(
    isWindowSnapshotCacheValid(
      { ...openOfficial, checkedAtMs: nowMs - WHATSAPP_WINDOW_CACHE_TTL_MS - 1 },
      { forSend: false, nowMs }
    ),
    false
  );
  // Exibição quando falta < 60s para expirar: permite revalidação
  assert.equal(
    isWindowSnapshotCacheValid(
      { ...openOfficial, expiresAtMs: nowMs + 30_000 },
      { forSend: false, nowMs }
    ),
    false
  );
  // Expirada validada por RPC: mantém cacheada até Realtime trazer nova interação ou TTL vencer
  assert.equal(
    isWindowSnapshotCacheValid(
      {
        ...openOfficial,
        lastInteractionAtMs: nowMs - 25 * 60 * 60 * 1000,
        expiresAtMs: nowMs - 60 * 60 * 1000,
      },
      { forSend: false, nowMs }
    ),
    true
  );
  // Fonte memory nunca é considerada definitiva
  assert.equal(
    isWindowSnapshotCacheValid({ ...openOfficial, source: 'memory' }, { forSend: false, nowMs }),
    false
  );

  // Não-aplicável: cache mais longo para exibição e envio
  const nonOfficial: WhatsAppWindowSnapshot = {
    ...openOfficial,
    channelClassification: 'non_official',
    isApplicable: false,
    lastInteractionAtMs: null,
    expiresAtMs: null,
    checkedAtMs: nowMs - 5 * 60 * 1000,
  };
  assert.equal(isWindowSnapshotCacheValid(nonOfficial, { forSend: false, nowMs }), true);
  assert.equal(isWindowSnapshotCacheValid(nonOfficial, { forSend: true, nowMs }), true);
  assert.equal(
    isWindowSnapshotCacheValid(
      { ...nonOfficial, checkedAtMs: nowMs - WHATSAPP_WINDOW_NON_APPLICABLE_TTL_MS - 1 },
      { forSend: false, nowMs }
    ),
    false
  );

  // Unknown: TTL curto de retry para exibição e bloqueia cache para envio
  const unknownSnap: WhatsAppWindowSnapshot = {
    ...openOfficial,
    channelClassification: 'unknown',
    isApplicable: false,
    checkedAtMs: nowMs - 5_000,
  };
  assert.equal(isWindowSnapshotCacheValid(unknownSnap, { forSend: false, nowMs }), true);
  assert.equal(isWindowSnapshotCacheValid(unknownSnap, { forSend: true, nowMs }), false);
  assert.equal(
    isWindowSnapshotCacheValid(
      { ...unknownSnap, checkedAtMs: nowMs - WHATSAPP_WINDOW_UNKNOWN_RETRY_TTL_MS - 1 },
      { forSend: false, nowMs }
    ),
    false
  );

  // Comparação de igualdade evita re-renders desnecessários quando seq/checkedAtMs mudam
  assert.equal(
    areWindowSnapshotsEqual(openOfficial, { ...openOfficial, checkedAtMs: nowMs, seq: 99 }),
    true
  );
  assert.equal(
    areWindowSnapshotsEqual(openOfficial, { ...openOfficial, expiresAtMs: nowMs + 1000 }),
    false
  );
});

test('ChatArea exibe botão de carregar mensagens anteriores sob demanda apenas quando hasMoreMessages=true', () => {
  const nowMs = Date.UTC(2026, 11, 31, 10, 0, 0);
  const metaChannel: ChannelSummary = {
    id: 'ch-meta',
    name: 'WhatsApp Oficial',
    type: 'whatsapp',
    config: { api_type: 'meta_official', phone_number_id: '123456' },
  };
  const withMoreHtml = renderToStaticMarkup(
    <ChatArea
      conversation={makeConversation(metaChannel, 'human')}
      messages={[]}
      connectedChannels={[metaChannel]}
      currentTimeMs={nowMs}
      hasMoreMessages={true}
      onLoadOlderMessages={() => {}}
      onSendMessage={() => {}}
      onToggleRightPanel={() => {}}
      isRightPanelOpen={false}
      onBackToConversations={() => {}}
      onUpdateStatus={() => {}}
      darkMode={true}
    />
  );
  assert.match(withMoreHtml, /id="btn-load-older-messages"/);
  assert.match(withMoreHtml, /Carregar mensagens anteriores/);

  const noMoreHtml = renderToStaticMarkup(
    <ChatArea
      conversation={makeConversation(metaChannel, 'human')}
      messages={[]}
      connectedChannels={[metaChannel]}
      currentTimeMs={nowMs}
      hasMoreMessages={false}
      onLoadOlderMessages={() => {}}
      onSendMessage={() => {}}
      onToggleRightPanel={() => {}}
      isRightPanelOpen={false}
      onBackToConversations={() => {}}
      onUpdateStatus={() => {}}
      darkMode={true}
    />
  );
  assert.doesNotMatch(noMoreHtml, /id="btn-load-older-messages"/);
});
