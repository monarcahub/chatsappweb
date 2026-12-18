import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  ALLOWED_DEAL_INSERT_COLUMNS,
  ALLOWED_DEAL_UPDATE_COLUMNS,
  applyOptimisticDealMove,
  buildDealInsertPayload,
  buildDealUpdatePayload,
  computeCRMKpiMetrics,
  computeNextStageDealPosition,
  filterCRMDeals,
  findExistingOpenDeal,
  formatBRL,
  formatConversionRate,
  formatExpectedCloseDate,
  formatSupabaseDealError,
  isValidAuthorizedAccountId,
} from '../src/utils/crmHelpers';
import { LeftNavRail } from '../src/components/LeftNavRail';
import { TopMoreMenuDropdown } from '../src/components/TopMoreMenuDropdown';
import { CRMView } from '../src/components/crm/CRMView';
import { CRMFunnelSettingsModal } from '../src/components/crm/CRMFunnelSettingsModal';
import { RightPanel } from '../src/components/RightPanel';
import { Account, Contact, CRMDeal, CRMPipeline, CRMStageItem } from '../src/types';

const ACCOUNT_A = '11111111-1111-4111-8111-111111111111';
const ACCOUNT_B = '22222222-2222-4222-8222-222222222222';
const PIPELINE_1 = '33333333-3333-4333-8333-333333333333';
const STAGE_OPEN = '44444444-4444-4444-8444-444444444441';
const STAGE_WON = '44444444-4444-4444-8444-444444444442';
const STAGE_LOST = '44444444-4444-4444-8444-444444444443';
const CONTACT_1 = '55555555-5555-4555-8555-555555555551';
const CONTACT_2 = '55555555-5555-4555-8555-555555555552';
const CHANNEL_1 = '66666666-6666-4666-8666-666666666661';

function makeDeal(overrides: Partial<CRMDeal> = {}): CRMDeal {
  return {
    id: '77777777-7777-4777-8777-777777777771',
    accountId: ACCOUNT_A,
    pipelineId: PIPELINE_1,
    stageId: STAGE_OPEN,
    contactId: CONTACT_1,
    channelId: CHANNEL_1,
    conversationId: '88888888-8888-4888-8888-888888888881',
    title: 'Plano Anual Enterprise',
    dealValue: 2500,
    currency: 'BRL',
    status: 'open',
    position: 0,
    assignedAgentId: '99999999-9999-4999-8999-999999999991',
    assignedAgentName: 'Carlos Vendas',
    expectedCloseDate: '2026-12-30',
    createdAt: '2026-12-17T12:00:00.000Z',
    contact: {
      id: CONTACT_1,
      accountId: ACCOUNT_A,
      name: 'Maria Oliveira',
      phone: '+55 11 98888-1234',
    },
    channelName: 'WhatsApp Principal',
    channelType: 'whatsapp',
    ...overrides,
  };
}

const SAMPLE_STAGES: CRMStageItem[] = [
  {
    id: STAGE_OPEN,
    accountId: ACCOUNT_A,
    pipelineId: PIPELINE_1,
    name: 'Novo Lead',
    color: '#3b82f6',
    position: 0,
    stageType: 'open',
    isActive: true,
  },
  {
    id: STAGE_WON,
    accountId: ACCOUNT_A,
    pipelineId: PIPELINE_1,
    name: 'Fechado Ganho',
    color: '#10b981',
    position: 1,
    stageType: 'won',
    isActive: true,
  },
  {
    id: STAGE_LOST,
    accountId: ACCOUNT_A,
    pipelineId: PIPELINE_1,
    name: 'Perdido',
    color: '#ef4444',
    position: 2,
    stageType: 'lost',
    isActive: true,
  },
];

const SAMPLE_PIPELINE: CRMPipeline = {
  id: PIPELINE_1,
  accountId: ACCOUNT_A,
  name: 'Funil Comercial Padrão',
  isDefault: true,
  isActive: true,
};

const SAMPLE_ACCOUNTS: Account[] = [
  { id: ACCOUNT_A, name: 'Empresa Alpha', slug: 'alpha' },
  { id: ACCOUNT_B, name: 'Empresa Beta', slug: 'beta' },
];

test('KPIs comerciais: soma valores, contagens e protege divisão por zero na taxa de conversão', () => {
  const onlyOpen = [makeDeal({ status: 'open', dealValue: 1500 })];
  const kpiOpenOnly = computeCRMKpiMetrics(onlyOpen);
  assert.equal(kpiOpenOnly.openCount, 1);
  assert.equal(kpiOpenOnly.openValue, 1500);
  assert.equal(kpiOpenOnly.wonCount, 0);
  assert.equal(kpiOpenOnly.lostCount, 0);
  assert.equal(kpiOpenOnly.conversionRate, null);
  assert.equal(formatConversionRate(kpiOpenOnly.conversionRate), '—');

  const mixed = [
    makeDeal({ id: 'd1', status: 'open', dealValue: 1000 }),
    makeDeal({ id: 'd2', status: 'open', dealValue: 2500.5 }),
    makeDeal({ id: 'd3', status: 'won', dealValue: 4000 }),
    makeDeal({ id: 'd4', status: 'won', dealValue: 2000 }),
    makeDeal({ id: 'd5', status: 'lost', dealValue: 3000 }),
  ];
  const kpiMixed = computeCRMKpiMetrics(mixed);
  assert.equal(kpiMixed.openCount, 2);
  assert.equal(kpiMixed.openValue, 3500.5);
  assert.equal(kpiMixed.wonCount, 2);
  assert.equal(kpiMixed.wonValue, 6000);
  assert.equal(kpiMixed.lostCount, 1);
  assert.equal(kpiMixed.closedCount, 3);
  assert.ok(kpiMixed.conversionRate !== null);
  assert.ok(Math.abs(kpiMixed.conversionRate - 66.6666) < 0.01);
  assert.match(formatBRL(kpiMixed.wonValue), /6\.000,00/);
});

test('Formatação de data esperada YYYY-MM-DD sem deslocamento de fuso', () => {
  assert.equal(formatExpectedCloseDate('2026-12-20'), '20/12/2026');
  assert.equal(formatExpectedCloseDate('2026-01-05T00:00:00Z'), '05/01/2026');
});

test('Validação multi-tenant: bloqueia "all" e empresas não autorizadas', () => {
  assert.equal(isValidAuthorizedAccountId('all', [ACCOUNT_A]), false);
  assert.equal(isValidAuthorizedAccountId('', [ACCOUNT_A]), false);
  assert.equal(isValidAuthorizedAccountId(ACCOUNT_B, [ACCOUNT_A]), false);
  assert.equal(isValidAuthorizedAccountId(ACCOUNT_A, [ACCOUNT_A]), true);
});

test('Proteção contra duplicidade de oportunidade em aberto para mesmo contato e funil', () => {
  const closedWon = makeDeal({ id: 'd-won', contactId: CONTACT_1, status: 'won' });
  const openOtherContact = makeDeal({ id: 'd-other', contactId: CONTACT_2, status: 'open' });
  assert.equal(
    findExistingOpenDeal([closedWon, openOtherContact], ACCOUNT_A, CONTACT_1, PIPELINE_1),
    null
  );

  const openSame = makeDeal({ id: 'd-open', contactId: CONTACT_1, status: 'open' });
  const found = findExistingOpenDeal(
    [closedWon, openSame],
    ACCOUNT_A,
    CONTACT_1,
    PIPELINE_1
  );
  assert.equal(found?.id, 'd-open');
});

test('Filtros de busca, etapa/status, responsável, canal e período', () => {
  const now = new Date('2026-12-18T15:00:00.000Z');
  const dRecent = makeDeal({
    id: 'd1',
    title: 'Implantação Loja Centro',
    createdAt: '2026-12-18T10:00:00.000Z',
    status: 'open',
    stageId: STAGE_OPEN,
  });
  const dOldWon = makeDeal({
    id: 'd2',
    title: 'Renovação Matriz',
    createdAt: '2026-10-01T10:00:00.000Z',
    status: 'won',
    stageId: STAGE_WON,
    assignedAgentId: null,
    assignedAgentName: null,
  });

  const bySearch = filterCRMDeals(
    [dRecent, dOldWon],
    {
      search: 'matriz',
      stageOrStatus: 'all',
      assignedAgentId: 'all',
      channelId: 'all',
      period: 'all',
    },
    now
  );
  assert.deepEqual(
    bySearch.map((d) => d.id),
    ['d2']
  );

  const byToday = filterCRMDeals(
    [dRecent, dOldWon],
    {
      search: '',
      stageOrStatus: 'status:open',
      assignedAgentId: 'all',
      channelId: 'all',
      period: 'today',
    },
    now
  );
  assert.deepEqual(
    byToday.map((d) => d.id),
    ['d1']
  );
});

test('Movimentação otimista entre etapas atualiza status, loss_reason e posição', () => {
  const initial = [makeDeal({ id: 'd1', stageId: STAGE_OPEN, status: 'open', dealValue: 1000 })];
  const nextPos = computeNextStageDealPosition([]);
  const movedLost = applyOptimisticDealMove(initial, 'd1', STAGE_LOST, 'lost', nextPos, {
    lossReason: 'Fechou com concorrente',
  });
  assert.equal(movedLost[0].stageId, STAGE_LOST);
  assert.equal(movedLost[0].status, 'lost');
  assert.equal(movedLost[0].lossReason, 'Fechou com concorrente');
  assert.ok(movedLost[0].closedAt);

  const reopened = applyOptimisticDealMove(movedLost, 'd1', STAGE_OPEN, 'open', 0);
  assert.equal(reopened[0].status, 'open');
  assert.equal(reopened[0].lossReason, null);
  assert.equal(reopened[0].closedAt, null);
});

test('Navegação: LeftNavRail e TopMoreMenuDropdown exibem acesso ao CRM — Funil de Vendas', () => {
  const railHtml = renderToStaticMarkup(
    <LeftNavRail
      activeTab="crm"
      onSelectTab={() => {}}
      unreadChatsCount={2}
      onOpenAIBrain={() => {}}
      darkMode={true}
    />
  );
  assert.match(railHtml, /id="rail-btn-crm"/);
  assert.match(railHtml, /title="CRM — Funil de Vendas"/);
  const statusIdx = railHtml.indexOf('id="rail-btn-status"');
  const crmIdx = railHtml.indexOf('id="rail-btn-crm"');
  assert.ok(statusIdx > -1 && crmIdx > statusIdx);

  const menuHtml = renderToStaticMarkup(
    <TopMoreMenuDropdown
      isOpen={true}
      onClose={() => {}}
      darkMode={true}
      onOpenSettings={() => {}}
      onOpenProfile={() => {}}
      onOpenCRM={() => {}}
      onMarkAllAsRead={() => {}}
      onLockApp={() => {}}
    />
  );
  assert.match(menuHtml, /CRM e Funil de Vendas/);
});

test('CRMView exibe Funil de Vendas, KPIs, colunas e oculta Configurações do funil para não-admin', () => {
  const noopAsync = async () => ({ success: true });
  const deals = [makeDeal()];

  const nonAdminHtml = renderToStaticMarkup(
    <CRMView
      darkMode={true}
      isMobile={false}
      currentAccount={SAMPLE_ACCOUNTS[0]}
      availableAccounts={SAMPLE_ACCOUNTS}
      pipelines={[SAMPLE_PIPELINE]}
      selectedPipeline={SAMPLE_PIPELINE}
      stages={SAMPLE_STAGES}
      deals={deals}
      agents={[]}
      channels={[]}
      isLoading={false}
      error={null}
      actionError={null}
      pendingDealIds={new Set()}
      isAdminForCurrentPipeline={false}
      onClearActionError={() => {}}
      onBackToChats={() => {}}
      onSelectPipeline={() => {}}
      onRefresh={() => {}}
      onOpenConversation={() => {}}
      searchContactsForAccount={async () => []}
      loadAccountCreationContext={async () => ({
        pipelines: [],
        stages: [],
        channels: [],
        agents: [],
      })}
      loadConversationsForContact={async () => []}
      createDeal={async () => ({ success: true })}
      moveDealStage={noopAsync}
      updateDeal={noopAsync}
      loadDealDetailsData={async () => ({ activities: [], history: [] })}
      addDealNote={async () => ({ success: true })}
      renamePipeline={noopAsync}
      updateStageSettings={noopAsync}
      reorderStages={noopAsync}
      createStage={noopAsync}
      openDealByIdInWorkspace={async () => null}
    />
  );

  assert.match(nonAdminHtml, /Funil de Vendas/);
  assert.match(nonAdminHtml, /Empresa Alpha/);
  assert.match(nonAdminHtml, /Plano Anual Enterprise/);
  assert.match(nonAdminHtml, /Abrir conversa/);
  assert.doesNotMatch(nonAdminHtml, /id="btn-crm-funnel-settings"/);

  const adminHtml = renderToStaticMarkup(
    <CRMView
      darkMode={false}
      isMobile={false}
      currentAccount={SAMPLE_ACCOUNTS[0]}
      availableAccounts={SAMPLE_ACCOUNTS}
      pipelines={[SAMPLE_PIPELINE]}
      selectedPipeline={SAMPLE_PIPELINE}
      stages={SAMPLE_STAGES}
      deals={deals}
      agents={[]}
      channels={[]}
      isLoading={false}
      error={null}
      actionError={null}
      pendingDealIds={new Set()}
      isAdminForCurrentPipeline={true}
      onClearActionError={() => {}}
      onBackToChats={() => {}}
      onSelectPipeline={() => {}}
      onRefresh={() => {}}
      onOpenConversation={() => {}}
      searchContactsForAccount={async () => []}
      loadAccountCreationContext={async () => ({
        pipelines: [],
        stages: [],
        channels: [],
        agents: [],
      })}
      loadConversationsForContact={async () => []}
      createDeal={async () => ({ success: true })}
      moveDealStage={noopAsync}
      updateDeal={noopAsync}
      loadDealDetailsData={async () => ({ activities: [], history: [] })}
      addDealNote={async () => ({ success: true })}
      renamePipeline={noopAsync}
      updateStageSettings={noopAsync}
      reorderStages={noopAsync}
      createStage={noopAsync}
      openDealByIdInWorkspace={async () => null}
    />
  );
  assert.match(adminHtml, /id="btn-crm-funnel-settings"/);
});

test('CRMFunnelSettingsModal não renderiza para não-admin e preserva stage_type sem exclusão', () => {
  const noopAsync = async () => ({ success: true });
  const blockedHtml = renderToStaticMarkup(
    <CRMFunnelSettingsModal
      isOpen={true}
      pipeline={SAMPLE_PIPELINE}
      stages={SAMPLE_STAGES}
      darkMode={true}
      isAdmin={false}
      onClose={() => {}}
      onRenamePipeline={noopAsync}
      onUpdateStage={noopAsync}
      onReorderStages={noopAsync}
      onCreateStage={noopAsync}
    />
  );
  assert.equal(blockedHtml, '');

  const adminModalHtml = renderToStaticMarkup(
    <CRMFunnelSettingsModal
      isOpen={true}
      pipeline={SAMPLE_PIPELINE}
      stages={SAMPLE_STAGES}
      darkMode={true}
      isAdmin={true}
      onClose={() => {}}
      onRenamePipeline={noopAsync}
      onUpdateStage={noopAsync}
      onReorderStages={noopAsync}
      onCreateStage={noopAsync}
    />
  );
  assert.match(adminModalHtml, /Configurações do funil/);
  assert.match(adminModalHtml, /Adicionar nova etapa/);
  assert.doesNotMatch(adminModalHtml, /Excluir etapa/);
});

test('RightPanel mantém estágios da conversa e exibe ação para criar/abrir oportunidade no funil', () => {
  const contact: Contact = {
    id: CONTACT_1,
    accountId: ACCOUNT_A,
    name: 'Maria Oliveira',
    phone: '+55 11 98888-1234',
    avatarUrl: 'https://example.com/avatar.jpg',
    channel: 'whatsapp',
    channelId: CHANNEL_1,
    coexistenceEnabled: true,
    aiStatus: 'active',
    crm: { dealStage: 'novo_lead', notes: [] },
    tags: [],
  };

  const createBtnHtml = renderToStaticMarkup(
    <RightPanel
      contact={contact}
      onClose={() => {}}
      onUpdateAIStatus={() => {}}
      onToggleCoexistence={() => {}}
      onUpdateDealStage={() => {}}
      onUpdateDealValue={() => {}}
      onAddTag={() => {}}
      onRemoveTag={() => {}}
      onAddNote={() => {}}
      availableTags={[]}
      darkMode={true}
      onCreateDealFromChat={() => {}}
    />
  );
  assert.match(createBtnHtml, /id="btn-right-panel-create-crm-deal"/);
  assert.match(createBtnHtml, /Criar oportunidade no Funil/);

  const openDealHtml = renderToStaticMarkup(
    <RightPanel
      contact={contact}
      onClose={() => {}}
      onUpdateAIStatus={() => {}}
      onToggleCoexistence={() => {}}
      onUpdateDealStage={() => {}}
      onUpdateDealValue={() => {}}
      onAddTag={() => {}}
      onRemoveTag={() => {}}
      onAddNote={() => {}}
      availableTags={[]}
      darkMode={true}
      linkedOpenDeal={{ id: 'd-1', title: 'Plano Anual' }}
      onOpenExistingDealInCRM={() => {}}
    />
  );
  assert.match(openDealHtml, /id="btn-right-panel-open-crm-deal"/);
  assert.match(openDealHtml, /Abrir oportunidade: Plano Anual/);
});

test('Payload INSERT e UPDATE em deals enviam exclusivamente colunas autorizadas', () => {
  const insertPayload = buildDealInsertPayload({
    accountId: ACCOUNT_A,
    contactId: CONTACT_1,
    channelId: CHANNEL_1,
    conversationId: null,
    pipelineId: PIPELINE_1,
    stageId: STAGE_OPEN,
    title: '  Nova Oportunidade  ',
    dealValue: 1850,
    position: 2,
    expectedCloseDate: '2026-12-31',
    assignedAgentId: null,
    assignedAgentName: null,
    lossReason: null,
  });

  const allowedInsertSet = new Set<string>(ALLOWED_DEAL_INSERT_COLUMNS);
  for (const key of Object.keys(insertPayload)) {
    assert.ok(allowedInsertSet.has(key), `Coluna não autorizada no INSERT: ${key}`);
  }
  assert.equal('status' in insertPayload, false);
  assert.equal('currency' in insertPayload, false);
  assert.equal('created_by' in insertPayload, false);
  assert.equal('closed_at' in insertPayload, false);
  assert.equal('pipeline_stage' in insertPayload, false);
  assert.equal(insertPayload.title, 'Nova Oportunidade');

  const updatePayload = buildDealUpdatePayload({
    stageId: STAGE_LOST,
    position: 1,
    title: 'Oportunidade Ajustada',
    dealValue: 900,
    expectedCloseDate: '2026-12-28',
    assignedAgentId: '99999999-9999-4999-8999-999999999991',
    assignedAgentName: 'Carlos Vendas',
    lossReason: 'Sem orçamento',
  });

  const allowedUpdateSet = new Set<string>(ALLOWED_DEAL_UPDATE_COLUMNS);
  for (const key of Object.keys(updatePayload)) {
    assert.ok(allowedUpdateSet.has(key), `Coluna não autorizada no UPDATE: ${key}`);
  }
  assert.equal('status' in updatePayload, false);
  assert.equal('account_id' in updatePayload, false);
  assert.equal('closed_at' in updatePayload, false);
  assert.equal('pipeline_stage' in updatePayload, false);
});

test('Tratamento de erro Supabase: 23505 amigável e código/mensagem/detalhes/hint para demais erros', () => {
  const dupMsg = formatSupabaseDealError(
    { code: '23505', message: 'duplicate key value violates unique constraint' },
    'Erro genérico'
  );
  assert.equal(dupMsg, 'Este contato já possui uma oportunidade em aberto neste funil.');

  const permMsg = formatSupabaseDealError(
    {
      code: '42501',
      message: 'permission denied for table deals',
      details: 'column status not permitted',
      hint: 'Check column grants',
    },
    'Erro genérico'
  );
  assert.match(permMsg, /\[42501\] permission denied for table deals/);
  assert.match(permMsg, /Detalhes: column status not permitted/);
  assert.match(permMsg, /Dica: Check column grants/);
});

