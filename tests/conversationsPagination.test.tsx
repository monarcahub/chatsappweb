import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  buildConversationSearchOrFilter,
  chunkArray,
  mergeConversationsLists,
  resolveConversationLastMessage,
  sanitizePostgrestSearchTerm,
} from '../src/utils/conversationQuery';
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
      aiStatus: overrides.status === 'human' ? 'inactive' : 'active',
      coexistenceEnabled: false,
      tags: [],
      crm: {
        dealStage: 'novo_lead',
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

test('sanitizePostgrestSearchTerm remove operadores PostgREST/LIKE preservando texto útil', () => {
  assert.equal(
    sanitizePostgrestSearchTerm('  Maria, (Silva)* %test% "oi";  '),
    'Maria Silva test oi'
  );
  assert.equal(sanitizePostgrestSearchTerm('+55 11 99999-8888'), '+55 11 99999-8888');
  assert.equal(sanitizePostgrestSearchTerm(''), '');
});

test('buildConversationSearchOrFilter monta filtro seguro com IDs válidos e última mensagem', () => {
  assert.equal(
    buildConversationSearchOrFilter({
      sanitizedTerm: 'orçamento',
      matchedContactIds: ['11111111-1111-1111-1111-111111111111', 'id,invalido)', ''],
    }),
    'contact_id.in.(11111111-1111-1111-1111-111111111111),last_message_text.ilike.%orçamento%'
  );

  assert.equal(
    buildConversationSearchOrFilter({
      sanitizedTerm: 'proposta',
      matchedContactIds: [],
    }),
    'last_message_text.ilike.%proposta%'
  );

  assert.equal(
    buildConversationSearchOrFilter({
      sanitizedTerm: ',()*%',
      matchedContactIds: [],
    }),
    null
  );
});

test('chunkArray divide listas grandes em blocos seguros para consultas .in()', () => {
  const items = Array.from({ length: 230 }, (_, i) => `id-${i}`);
  const chunks = chunkArray(items, 100);
  assert.equal(chunks.length, 3);
  assert.equal(chunks[0].length, 100);
  assert.equal(chunks[1].length, 100);
  assert.equal(chunks[2].length, 30);
});

test('resolveConversationLastMessage preserva metadados anteriores quando latestMsg está fora da pré-carga de 150 mensagens', () => {
  const prevConv = {
    updatedAt: '2026-12-24T12:00:00.000Z',
    lastMessage: {
      text: 'Áudio enviado pelo atendente',
      timestamp: '09:00',
      senderType: 'agent' as const,
      status: 'read' as const,
      contentType: 'audio' as const,
      mediaDuration: '0:42',
    },
  };

  const preserved = resolveConversationLastMessage({
    rowLastMessageText: 'Áudio enviado pelo atendente',
    rowLastMessageAt: '2026-12-24T12:00:00.000Z',
    hasLatestMsg: false,
    prevConv,
    isAudioMsg: true,
    senderType: 'contact',
    status: 'delivered',
    contentType: 'text',
    formatTime: () => '09:00',
  });

  assert.deepEqual(preserved, prevConv.lastMessage);

  // Quando o texto/data mudam, usa last_message_text e last_message_at da conversa
  const updated = resolveConversationLastMessage({
    rowLastMessageText: 'Nova mensagem do cliente',
    rowLastMessageAt: '2026-12-24T12:05:00.000Z',
    hasLatestMsg: false,
    prevConv,
    isAudioMsg: false,
    senderType: 'contact',
    status: 'delivered',
    contentType: 'text',
    formatTime: (iso) => (iso === '2026-12-24T12:05:00.000Z' ? '09:05' : ''),
  });

  assert.equal(updated.text, 'Nova mensagem do cliente');
  assert.equal(updated.timestamp, '09:05');
  assert.equal(updated.senderType, 'contact');
  assert.equal(updated.contentType, 'text');
});

test('mergeConversationsLists mantém páginas carregadas e buscas remotas, remove duplicatas e respeita exclusões', () => {
  const freshTop = [
    makeConv({
      id: 'c-1',
      name: 'Ana Atualizada',
      updatedAt: '2026-12-24T12:00:00.000Z',
      unreadCount: 2,
    }),
  ];
  const existing = [
    makeConv({
      id: 'c-1',
      name: 'Ana Antiga',
      updatedAt: '2026-12-24T11:00:00.000Z',
      unreadCount: 0,
    }),
    makeConv({
      id: 'c-old',
      name: 'Carlos Página 2',
      updatedAt: '2026-12-20T09:00:00.000Z',
      isFavorite: true,
    }),
    makeConv({
      id: 'c-del',
      name: 'Excluída',
      updatedAt: '2026-12-23T09:00:00.000Z',
    }),
  ];

  const deletedSeqMap = new Map([['c-del', { seq: 10 }]]);
  const merged = mergeConversationsLists(freshTop, existing, {
    deletedSeqMap,
    snapshotStartSeq: 5,
  });

  assert.deepEqual(
    merged.map((c) => c.id),
    ['c-1', 'c-old']
  );
  assert.equal(merged[0].contact.name, 'Ana Atualizada');
  assert.equal(merged[0].unreadCount, 2);
  assert.equal(merged[1].isFavorite, true);
});

test('Sidebar exibe botão de paginação apenas quando há mais conversas e mostra indicadores de carregamento', () => {
  const baseProps = {
    conversations: [makeConv({ id: 'c-1', name: 'Lead 1' })],
    selectedId: null,
    onSelectConversation: () => {},
    searchTerm: '',
    onSearchChange: () => {},
    selectedFilter: 'all' as const,
    onFilterChange: () => {},
    selectedChannel: 'all' as const,
    onChannelChange: () => {},
    isMobileMode: false,
    onToggleMobileMode: () => {},
    darkMode: true,
    onToggleDarkMode: () => {},
    onOpenArchitectureModal: () => {},
    onOpenNewChatModal: () => {},
    onLoadMoreConversations: () => {},
  };

  const withoutMore = renderToStaticMarkup(
    <Sidebar {...baseProps} hasMoreConversations={false} />
  );
  assert.equal(withoutMore.includes('btn-load-more-conversations'), false);

  const withMore = renderToStaticMarkup(
    <Sidebar {...baseProps} hasMoreConversations={true} isLoadingMoreConversations={false} />
  );
  assert.equal(withMore.includes('btn-load-more-conversations'), true);
  assert.equal(withMore.includes('Carregar mais conversas'), true);

  const loadingMore = renderToStaticMarkup(
    <Sidebar
      {...baseProps}
      hasMoreConversations={true}
      isLoadingMoreConversations={true}
      isSearchingConversations={true}
    />
  );
  assert.equal(loadingMore.includes('Carregando mais conversas...'), true);
  assert.equal(loadingMore.includes('sidebar-remote-search-indicator'), true);
  assert.equal(loadingMore.includes('disabled=""'), true);
});
