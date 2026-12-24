import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { isUnsupportedWhatsAppMessage } from '../src/utils/unsupportedMessage';
import { Sidebar } from '../src/components/Sidebar';
import { Conversation } from '../src/types';

function makeConv(overrides: Partial<Conversation> & { id: string; name: string }): Conversation {
  return {
    id: overrides.id,
    accountId: overrides.accountId || 'acc-1',
    channelId: overrides.channelId || 'ch-wa-1',
    status: overrides.status || 'ai',
    unreadCount: overrides.unreadCount ?? 0,
    isPinned: overrides.isPinned ?? false,
    isMuted: overrides.isMuted ?? false,
    isFavorite: overrides.isFavorite ?? false,
    isGroup: overrides.isGroup ?? false,
    isArchived: overrides.isArchived ?? false,
    updatedAt: overrides.updatedAt || '2026-12-24T10:00:00.000Z',
    contact: overrides.contact || {
      id: `contact-${overrides.id}`,
      name: overrides.name,
      phone: '5511999990000',
      avatarUrl: 'https://example.com/avatar.png',
      channel: 'whatsapp',
      channelId: overrides.channelId || 'ch-wa-1',
      status: overrides.status || 'ai',
      aiStatus: overrides.status === 'human' ? 'inactive' : 'active',
      coexistenceEnabled: false,
      tags: [],
      crm: {
        dealStage: 'novo_lead',
        dealValue: 0,
        notes: [],
      },
    },
    lastMessage: overrides.lastMessage || {
      text: 'Olá',
      timestamp: '10:00',
      senderType: 'contact',
      status: 'delivered',
      contentType: 'text',
    },
  };
}

test('isUnsupportedWhatsAppMessage detecta sinais explícitos e frase exata de fallback', () => {
  assert.equal(
    isUnsupportedWhatsAppMessage({
      sender_type: 'contact',
      content_type: 'unsupported',
      content: 'qualquer texto',
    }),
    true
  );

  assert.equal(
    isUnsupportedWhatsAppMessage({
      senderType: 'customer',
      contentType: 'text',
      metadata: { type: 'unsupported' },
    }),
    true
  );

  assert.equal(
    isUnsupportedWhatsAppMessage({
      sender_type: 'contact',
      content_type: 'text',
      metadata: { message_type: 'unsupported' },
    }),
    true
  );

  assert.equal(
    isUnsupportedWhatsAppMessage({
      sender_type: 'contact',
      content_type: 'text',
      metadata: { is_unsupported: true },
    }),
    true
  );

  assert.equal(
    isUnsupportedWhatsAppMessage({
      sender_type: 'contact',
      content_type: 'text',
      metadata: { errors: [{ code: 131051, title: 'Message type is currently not supported.' }] },
    }),
    true
  );

  assert.equal(
    isUnsupportedWhatsAppMessage({
      sender_type: 'contact',
      content_type: 'text',
      metadata: { error_code: '131051' },
    }),
    true
  );

  assert.equal(
    isUnsupportedWhatsAppMessage({
      sender_type: 'contact',
      content_type: 'text',
      content:
        '⚠️ Mensagem não suportada. Essa mensagem não pôde ser processada pela API do WhatsApp. Verifique no aplicativo WhatsApp Business.',
    }),
    true
  );

  assert.equal(
    isUnsupportedWhatsAppMessage({
      sender_type: 'contact',
      content_type: 'text',
      content: '[unsupported]',
    }),
    true
  );
});

test('isUnsupportedWhatsAppMessage ignora formatos suportados, ecos de coexistência, sistema, ausência e texto comum', () => {
  const supportedTypes = [
    'audio',
    'ptt',
    'image',
    'video',
    'document',
    'sticker',
    'reaction',
    'location',
    'contacts',
    'interactive',
    'button',
    'list',
    'order',
    'template',
  ];

  for (const type of supportedTypes) {
    assert.equal(
      isUnsupportedWhatsAppMessage({
        sender_type: 'contact',
        content_type: type,
        content:
          '⚠️ Mensagem não suportada. Essa mensagem não pôde ser processada pela API do WhatsApp.',
      }),
      false,
      `Formato suportado "${type}" não deve disparar escalonamento`
    );
  }

  for (const sender of ['agent', 'ai', 'bot', 'coexistence_mobile', 'system']) {
    assert.equal(
      isUnsupportedWhatsAppMessage({
        sender_type: sender,
        content_type: 'unsupported',
        content: 'Mensagem não suportada',
      }),
      false,
      `Remetente "${sender}" não deve disparar escalonamento`
    );
  }

  assert.equal(
    isUnsupportedWhatsAppMessage({
      sender_type: 'contact',
      content_type: 'unsupported',
      metadata: { fromMe: true },
    }),
    false
  );

  assert.equal(
    isUnsupportedWhatsAppMessage({
      sender_type: 'contact',
      content_type: 'unsupported',
      metadata: { viaCoexistence: true },
    }),
    false
  );

  assert.equal(
    isUnsupportedWhatsAppMessage({
      sender_type: 'contact',
      content_type: 'unsupported',
      metadata: { isAwayMessage: true },
    }),
    false
  );

  assert.equal(
    isUnsupportedWhatsAppMessage({
      sender_type: 'contact',
      content_type: 'unsupported',
      metadata: { is_away_message: true },
    }),
    false
  );

  assert.equal(
    isUnsupportedWhatsAppMessage({
      sender_type: 'contact',
      content_type: 'text',
      content: 'Oi, minha mensagem não suportada pelo banco falhou no Pix',
    }),
    false
  );
});

test('Sidebar exibe chip ⚠️ Humano imediatamente após Não lidas com contador e filtro exclusivos', () => {
  const conversations: Conversation[] = [
    makeConv({ id: 'c-ai', name: 'Cliente IA', status: 'ai', unreadCount: 2 }),
    makeConv({ id: 'c-human-read', name: 'Cliente Humano Lido', status: 'human', unreadCount: 0 }),
    makeConv({ id: 'c-human-unread', name: 'Cliente Humano Nao Lido', status: 'human', unreadCount: 3 }),
    makeConv({ id: 'c-human-archived', name: 'Cliente Humano Arquivado', status: 'human', isArchived: true }),
    makeConv({ id: 'c-closed', name: 'Cliente Encerrado', status: 'closed', unreadCount: 0 }),
  ];

  const renderSidebar = (selectedFilter: 'all' | 'unread' | 'human' | 'favorites' | 'groups', darkMode: boolean) =>
    renderToStaticMarkup(
      <Sidebar
        conversations={conversations}
        selectedId={null}
        onSelectConversation={() => {}}
        searchTerm=""
        onSearchChange={() => {}}
        selectedFilter={selectedFilter}
        onFilterChange={() => {}}
        selectedChannel="all"
        onChannelChange={() => {}}
        isMobileMode={false}
        onToggleMobileMode={() => {}}
        darkMode={darkMode}
        onToggleDarkMode={() => {}}
        onOpenArchitectureModal={() => {}}
        onOpenNewChatModal={() => {}}
      />
    );

  const darkHumanHtml = renderSidebar('human', true);

  // Ordem exata dos filtros
  const positions = [
    darkHumanHtml.indexOf('id="filter-all"'),
    darkHumanHtml.indexOf('id="filter-unread"'),
    darkHumanHtml.indexOf('id="filter-human"'),
    darkHumanHtml.indexOf('id="filter-favorites"'),
    darkHumanHtml.indexOf('id="filter-groups"'),
    darkHumanHtml.indexOf('id="filter-archived"'),
  ];
  assert.ok(positions.every((p) => p >= 0), 'Todos os filtros devem existir');
  for (let i = 1; i < positions.length; i++) {
    assert.ok(positions[i] > positions[i - 1], `Ordem incorreta no filtro índice ${i}`);
  }

  // Estilo âmbar ativo + contador exato (2 ativas em human: lida + não lida; arquivada ignorada)
  assert.match(darkHumanHtml, /id="filter-human"[^>]*bg-amber-500/);
  assert.match(darkHumanHtml, /⚠️ Humano/);
  assert.match(darkHumanHtml, /id="filter-human-count"[^>]*>2</);

  // Exibe exclusivamente conversas com status === 'human' (ativas)
  assert.match(darkHumanHtml, /Cliente Humano Lido/);
  assert.match(darkHumanHtml, /Cliente Humano Nao Lido/);
  assert.doesNotMatch(darkHumanHtml, /Cliente IA/);
  assert.doesNotMatch(darkHumanHtml, /Cliente Humano Arquivado/);
  assert.doesNotMatch(darkHumanHtml, /Cliente Encerrado/);

  // Tema claro com filtro inativo mantém destaque âmbar e contador
  const lightAllHtml = renderSidebar('all', false);
  assert.match(lightAllHtml, /id="filter-human"[^>]*bg-amber-50 text-amber-700/);
  assert.match(lightAllHtml, /id="filter-human-count"[^>]*>2</);
});
