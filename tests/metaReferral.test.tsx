import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  extractMetaAdReferral,
  findLatestMetaAdReferralInMessages,
  pickMoreRecentAdReferral,
  sanitizeExternalHttpUrl,
} from '../src/utils/metaReferral';
import {
  fetchLatestConversationAdReferral,
  resolveAuthorizedReferralQueryScope,
} from '../src/hooks/useConversationAdReferral';
import { MetaAdReferralCard } from '../src/components/MetaAdReferralCard';
import { RightPanel } from '../src/components/RightPanel';
import { Contact, Message } from '../src/types';

const ACCOUNT_A = '11111111-1111-4111-8111-111111111111';
const ACCOUNT_B = '22222222-2222-4222-8222-222222222222';
const CONV_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CHANNEL_1 = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

function makeContact(overrides: Partial<Contact> = {}): Contact {
  return {
    id: 'contact-1',
    accountId: ACCOUNT_A,
    name: 'Maria Silva',
    phone: '+55 11 99999-0000',
    avatarUrl: 'https://example.com/avatar.jpg',
    channel: 'whatsapp',
    channelId: CHANNEL_1,
    channelName: 'WhatsApp Principal',
    coexistenceEnabled: true,
    aiStatus: 'active',
    crm: { dealStage: 'novo_lead', notes: [] },
    tags: [],
    ...overrides,
  };
}

function makeMessage(overrides: Partial<Message> = {}): Message {
  return {
    id: 'msg-1',
    accountId: ACCOUNT_A,
    conversationId: CONV_1,
    senderType: 'contact',
    contentType: 'text',
    content: 'Olá, quero saber mais!',
    createdAt: '2026-12-16T10:00:00.000Z',
    timestamp: '07:00',
    status: 'read',
    ...overrides,
  };
}

test('Cenário 1: Mensagem recebida com referral completo (card, painel e ocultação de ctwa_clid)', () => {
  const metadata = {
    referral: {
      source_type: 'ad',
      source_id: '120252921588780315',
      source_url: 'https://www.instagram.com/p/DgnyYWAMyuo/',
      headline: 'Converse conosco',
      body: 'Descrição opcional do anúncio',
      media_type: 'video',
      video_url: 'https://www.facebook.com/reel/2430390447494843/',
      thumbnail_url: 'https://cdn.example.com/thumb.jpg',
      ctwa_clid: 'CLID_SECRETO_NAO_EXIBIR',
      welcome_message: {
        text: 'Boas-vindas',
        button: { type: 'url', url: 'https://exemplo.com' },
      },
    },
  };

  const referral = extractMetaAdReferral(metadata);
  assert.ok(referral);
  assert.equal(referral.sourceType, 'ad');
  assert.equal(referral.sourceId, '120252921588780315');
  assert.equal(referral.sourceUrl, 'https://www.instagram.com/p/DgnyYWAMyuo/');
  assert.equal(referral.headline, 'Converse conosco');
  assert.equal(referral.body, 'Descrição opcional do anúncio');
  assert.equal(referral.mediaType, 'video');
  assert.equal(referral.mediaTypeLabel, 'Vídeo');
  assert.equal(referral.thumbnailUrl, 'https://cdn.example.com/thumb.jpg');
  assert.equal('ctwa_clid' in referral, false);

  const cardHtml = renderToStaticMarkup(
    React.createElement(MetaAdReferralCard, { referral, darkMode: true })
  );
  assert.match(cardHtml, /Anúncio da Meta/);
  assert.match(cardHtml, /Converse conosco/);
  assert.match(cardHtml, /Descrição opcional do anúncio/);
  assert.match(cardHtml, /Vídeo/);
  assert.match(cardHtml, /Visualizar anúncio/);
  assert.match(cardHtml, /https:\/\/www\.instagram\.com\/p\/DgnyYWAMyuo\//);
  assert.doesNotMatch(cardHtml, /CLID_SECRETO_NAO_EXIBIR/);
  // Não presume plataforma apenas pelo domínio de source_url
  assert.doesNotMatch(cardHtml, />Instagram</i);

  const panelHtml = renderToStaticMarkup(
    React.createElement(RightPanel, {
      contact: makeContact(),
      onClose: () => {},
      onUpdateAIStatus: () => {},
      onToggleCoexistence: () => {},
      onUpdateDealStage: () => {},
      onUpdateDealValue: () => {},
      onAddTag: () => {},
      onRemoveTag: () => {},
      onAddNote: () => {},
      availableTags: [],
      darkMode: false,
      leadAdReferral: referral,
    })
  );
  assert.match(panelHtml, /Origem do lead/);
  assert.match(panelHtml, /Meta Ads/);
  assert.match(panelHtml, /Converse conosco/);
  assert.match(panelHtml, /120252921588780315/);
  assert.match(panelHtml, /Visualizar publicação/);
  assert.doesNotMatch(panelHtml, /CLID_SECRETO_NAO_EXIBIR/);
});

test('Cenário 2: Mensagem com referral parcial (campos opcionais ausentes)', () => {
  const referral = extractMetaAdReferral({
    referral: {
      source_type: 'ad',
      headline: 'Oferta Relâmpago',
    },
  });
  assert.ok(referral);
  assert.equal(referral.headline, 'Oferta Relâmpago');
  assert.equal(referral.body, undefined);
  assert.equal(referral.sourceUrl, undefined);
  assert.equal(referral.thumbnailUrl, undefined);
  assert.equal(referral.sourceId, undefined);

  const cardHtml = renderToStaticMarkup(
    React.createElement(MetaAdReferralCard, { referral, darkMode: false })
  );
  assert.match(cardHtml, /Anúncio da Meta/);
  assert.match(cardHtml, /Oferta Relâmpago/);
  assert.doesNotMatch(cardHtml, /Visualizar anúncio/);
  assert.doesNotMatch(cardHtml, /<img /);
});

test('Cenário 3 e 4: Mensagem sem referral, metadata vazio/nulo e ocultação da seção no CRM', () => {
  assert.equal(extractMetaAdReferral(null), null);
  assert.equal(extractMetaAdReferral(undefined), null);
  assert.equal(extractMetaAdReferral({}), null);
  assert.equal(extractMetaAdReferral({ wamid: 'wamid.123' }), null);
  assert.equal(extractMetaAdReferral({ referral: null }), null);
  assert.equal(extractMetaAdReferral({ referral: { source_type: 'organic' } }), null);

  const panelHtml = renderToStaticMarkup(
    React.createElement(RightPanel, {
      contact: makeContact(),
      onClose: () => {},
      onUpdateAIStatus: () => {},
      onToggleCoexistence: () => {},
      onUpdateDealStage: () => {},
      onUpdateDealValue: () => {},
      onAddTag: () => {},
      onRemoveTag: () => {},
      onAddNote: () => {},
      availableTags: [],
      darkMode: true,
      leadAdReferral: null,
    })
  );
  assert.doesNotMatch(panelHtml, /Origem do lead/);
  assert.doesNotMatch(panelHtml, /Orgânico/i);
});

test('Cenário 5: Miniatura indisponível usa ícone representativo do formato (vídeo / imagem)', () => {
  const videoRef = extractMetaAdReferral({
    referral: {
      source_type: 'ad',
      media_type: 'video',
      headline: 'Vídeo sem thumb',
    },
  });
  assert.ok(videoRef);
  const videoHtml = renderToStaticMarkup(
    React.createElement(MetaAdReferralCard, { referral: videoRef, darkMode: true })
  );
  assert.doesNotMatch(videoHtml, /<img /);
  assert.match(videoHtml, /aria-label="Formato de vídeo"/);

  const imageRef = extractMetaAdReferral({
    referral: {
      source_type: 'ad',
      media_type: 'image',
      headline: 'Imagem sem thumb',
    },
  });
  assert.ok(imageRef);
  const imageHtml = renderToStaticMarkup(
    React.createElement(MetaAdReferralCard, { referral: imageRef, darkMode: false })
  );
  assert.doesNotMatch(imageHtml, /<img /);
  assert.match(imageHtml, /aria-label="Formato de imagem"/);
});

test('Cenário 6: Cliente envia mensagens posteriores sem referral sem apagar a origem identificada', () => {
  const messages: Message[] = [
    makeMessage({
      id: 'm1',
      createdAt: '2026-12-16T10:00:00.000Z',
      metadata: {
        referral: {
          source_type: 'ad',
          source_id: 'AD-100',
          headline: 'Anúncio Inicial',
        },
      },
    }),
    makeMessage({
      id: 'm2',
      createdAt: '2026-12-16T10:05:00.000Z',
      content: 'Vocês atendem hoje?',
      metadata: {},
    }),
    makeMessage({
      id: 'm3',
      senderType: 'agent',
      createdAt: '2026-12-16T10:06:00.000Z',
      content: 'Sim, atendemos!',
      metadata: undefined,
    }),
  ];

  const latest = findLatestMetaAdReferralInMessages(messages);
  assert.ok(latest);
  assert.equal(latest.messageId, 'm1');
  assert.equal(latest.referral.sourceId, 'AD-100');
  assert.equal(latest.referral.headline, 'Anúncio Inicial');
});

test('Cenário 7: Cliente que retorna através de outro anúncio exibe o anúncio mais recente', () => {
  const messages: Message[] = [
    makeMessage({
      id: 'm1',
      createdAt: '2026-12-10T10:00:00.000Z',
      metadata: {
        referral: {
          source_type: 'ad',
          source_id: 'AD-ANTIGO',
          headline: 'Campanha Antiga',
        },
      },
    }),
    makeMessage({
      id: 'm2',
      createdAt: '2026-12-12T10:00:00.000Z',
      content: 'Oi',
      metadata: {},
    }),
    makeMessage({
      id: 'm3',
      createdAt: '2026-12-16T12:00:00.000Z',
      metadata: {
        referral: {
          source_type: 'ad',
          source_id: 'AD-NOVO',
          headline: 'Campanha Nova Black',
        },
      },
    }),
  ];

  const latest = findLatestMetaAdReferralInMessages(messages);
  assert.ok(latest);
  assert.equal(latest.messageId, 'm3');
  assert.equal(latest.referral.sourceId, 'AD-NOVO');
  assert.equal(latest.referral.headline, 'Campanha Nova Black');
});

test('Cenário 8: Conversa com histórico paginado recupera o anúncio do banco fora da página carregada', async () => {
  let capturedFilters: Array<{ op: string; col: string; val: unknown }> = [];

  const mockSupabaseClient = {
    from: (_table: string) => {
      const chain: any = {
        select: () => chain,
        eq: (col: string, val: unknown) => {
          capturedFilters.push({ op: 'eq', col, val });
          return chain;
        },
        order: () => chain,
        limit: async () => ({
          data: [
            {
              id: 'msg-antiga-fora-da-pagina',
              account_id: ACCOUNT_A,
              conversation_id: CONV_1,
              sender_type: 'contact',
              created_at: '2026-12-01T09:00:00.000Z',
              metadata: {
                referral: {
                  source_type: 'ad',
                  source_id: 'AD-HISTORICO-PAGINADO',
                  headline: 'Anúncio da Primeira Mensagem',
                  media_type: 'image',
                },
              },
            },
          ],
          error: null,
        }),
      };
      return chain;
    },
  };

  const scope = resolveAuthorizedReferralQueryScope({
    conversationId: CONV_1,
    conversationAccountId: ACCOUNT_A,
    currentAccountId: ACCOUNT_A,
    allowedAccountIds: [ACCOUNT_A],
  });
  assert.ok(scope);

  const dbLatest = await fetchLatestConversationAdReferral(scope, mockSupabaseClient as any);
  assert.ok(dbLatest);
  assert.equal(dbLatest.referral.sourceId, 'AD-HISTORICO-PAGINADO');
  assert.ok(
    capturedFilters.some((f) => f.col === 'account_id' && f.val === ACCOUNT_A) &&
      capturedFilters.some((f) => f.col === 'conversation_id' && f.val === CONV_1) &&
      capturedFilters.some((f) => f.col === 'metadata->referral->>source_type' && f.val === 'ad')
  );

  // Página atual carregada só contém mensagens recentes sem referral
  const loadedPageOnly: Message[] = [
    makeMessage({ id: 'msg-recente', createdAt: '2026-12-16T10:00:00.000Z', metadata: {} }),
  ];
  const memLatest = findLatestMetaAdReferralInMessages(loadedPageOnly);
  assert.equal(memLatest, null);

  const combined = pickMoreRecentAdReferral(dbLatest, memLatest);
  assert.ok(combined);
  assert.equal(combined.referral.sourceId, 'AD-HISTORICO-PAGINADO');
});

test('Cenário 9: Eventos de sistema que utilizam metadata são ignorados pelo extrator de anúncios', () => {
  const sysMsg = makeMessage({
    id: 'sys-1',
    senderType: 'system',
    sender_type: 'system',
    metadata: {
      isSystemEvent: true,
      eventType: 'takeover',
      actor: 'Atendente',
      action: 'assumiu o atendimento',
      // Mesmo se houver referral residual em metadata de evento de sistema, nunca deve renderizar card
      referral: { source_type: 'ad', headline: 'Não deve aparecer' },
    },
  });

  assert.equal(extractMetaAdReferral(sysMsg.metadata), null);
  assert.equal(findLatestMetaAdReferralInMessages([sysMsg]), null);
});

test('Cenário 10 e Segurança: Isolamento entre empresas, validação de URLs e sanitização XSS', () => {
  // Bloqueio em modo consolidado 'all' quando conversa não pertence às empresas autorizadas ou usa 'all'
  assert.equal(
    resolveAuthorizedReferralQueryScope({
      conversationId: CONV_1,
      conversationAccountId: 'all',
      currentAccountId: 'all',
      allowedAccountIds: [ACCOUNT_A],
    }),
    null
  );

  // Bloqueio cross-tenant (conversa da Empresa B acessada enquanto Empresa A está selecionada)
  assert.equal(
    resolveAuthorizedReferralQueryScope({
      conversationId: CONV_1,
      conversationAccountId: ACCOUNT_B,
      currentAccountId: ACCOUNT_A,
      allowedAccountIds: [ACCOUNT_A, ACCOUNT_B],
    }),
    null
  );

  // Bloqueio de empresa não autorizada no modo 'all'
  assert.equal(
    resolveAuthorizedReferralQueryScope({
      conversationId: CONV_1,
      conversationAccountId: ACCOUNT_B,
      currentAccountId: 'all',
      allowedAccountIds: [ACCOUNT_A],
    }),
    null
  );

  // Permitido no modo 'all' quando conversationAccountId é válido e autorizado
  const validAllScope = resolveAuthorizedReferralQueryScope({
    conversationId: CONV_1,
    conversationAccountId: ACCOUNT_B,
    currentAccountId: 'all',
    allowedAccountIds: [ACCOUNT_A, ACCOUNT_B],
  });
  assert.deepEqual(validAllScope, { accountId: ACCOUNT_B, conversationId: CONV_1 });

  // Validação rigorosa de URLs (bloqueia javascript:, data:, credenciais e inválidos)
  assert.equal(sanitizeExternalHttpUrl('javascript:alert(1)'), undefined);
  assert.equal(sanitizeExternalHttpUrl('data:text/html,<script>alert(1)</script>'), undefined);
  assert.equal(sanitizeExternalHttpUrl('https://user:pass@evil.com/x'), undefined);
  assert.equal(sanitizeExternalHttpUrl('/local/path'), undefined);
  assert.equal(
    sanitizeExternalHttpUrl('https://www.facebook.com/ads/123'),
    'https://www.facebook.com/ads/123'
  );

  // Sanitização XSS na renderização React
  const xssReferral = extractMetaAdReferral({
    referral: {
      source_type: 'ad',
      headline: '<script>alert("xss")</script>Título Seguro',
      body: '<img src=x onerror=alert(1)>',
      source_url: 'javascript:alert(1)',
      thumbnail_url: 'data:text/html,<script>alert(1)</script>',
      ctwa_clid: 'SHOULD_NOT_APPEAR',
    },
  });
  assert.ok(xssReferral);
  assert.equal(xssReferral.sourceUrl, undefined);
  assert.equal(xssReferral.thumbnailUrl, undefined);

  const html = renderToStaticMarkup(
    React.createElement(MetaAdReferralCard, { referral: xssReferral, darkMode: false })
  );
  assert.doesNotMatch(html, /<script>/);
  assert.doesNotMatch(html, /javascript:/);
  assert.doesNotMatch(html, /SHOULD_NOT_APPEAR/);
  assert.match(html, /&lt;script&gt;alert/);
});
