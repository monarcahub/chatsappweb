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
  formatCRMMessagePreviewText,
  formatExpectedCloseDate,
  formatSupabaseDealError,
  getStagesForDealPipeline,
  isCustomerOriginMessageRow,
  isDealValueDifferent,
  isValidAuthorizedAccountId,
  parseCRMDealDisplayTitle,
  parseDealValueInput,
  selectDefaultConversationDeal,
  sortContactDealsForPanel,
  sortDealsInStage,
} from '../src/utils/crmHelpers';
import { LeftNavRail } from '../src/components/LeftNavRail';
import { TopMoreMenuDropdown } from '../src/components/TopMoreMenuDropdown';
import { CRMView } from '../src/components/crm/CRMView';
import { CRMDealDetailDrawer } from '../src/components/crm/CRMDealDetailDrawer';
import { CRMFunnelSettingsModal } from '../src/components/crm/CRMFunnelSettingsModal';
import { RightPanel } from '../src/components/RightPanel';
import { WhatsAppWindowSnapshot } from '../src/utils/whatsappWindow';
import { Account, Contact, CRMDeal, CRMPipeline, CRMStageItem, Message } from '../src/types';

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

test('Helpers de sincronização: etapas ativas por funil, prioridade de seleção e parse pt-BR', () => {
  const PIPELINE_2 = '33333333-3333-4333-8333-333333333334';
  const STAGE_P1_A = '44444444-4444-4444-8444-444444444410';
  const STAGE_P1_B = '44444444-4444-4444-8444-444444444411';
  const STAGE_P1_INACTIVE = '44444444-4444-4444-8444-444444444412';
  const STAGE_P2_A = '44444444-4444-4444-8444-444444444413';

  const stages = [
    { id: STAGE_P1_B, accountId: ACCOUNT_A, pipelineId: PIPELINE_1, name: 'Proposta', color: '#f59e0b', position: 2, stageType: 'open' as const, isActive: true },
    { id: STAGE_P1_INACTIVE, accountId: ACCOUNT_A, pipelineId: PIPELINE_1, name: 'Arquivada', color: '#64748b', position: 1, stageType: 'open' as const, isActive: false },
    { id: STAGE_P1_A, accountId: ACCOUNT_A, pipelineId: PIPELINE_1, name: 'Contato Inicial', color: '#3b82f6', position: 0, stageType: 'open' as const, isActive: true },
    { id: STAGE_P2_A, accountId: ACCOUNT_A, pipelineId: PIPELINE_2, name: 'Outro Funil', color: '#8b5cf6', position: 0, stageType: 'open' as const, isActive: true },
  ];

  const p1Stages = getStagesForDealPipeline(stages, PIPELINE_1);
  assert.deepEqual(p1Stages.map((s) => s.name), ['Contato Inicial', 'Proposta']);

  const convCurrent = '88888888-8888-4888-8888-888888888890';
  const convOther = '88888888-8888-4888-8888-888888888891';
  const deals = [
    makeDeal({ id: 'd-won-curr', status: 'won', conversationId: convCurrent, updatedAt: '2026-12-20T12:00:00Z' }),
    makeDeal({ id: 'd-open-other', status: 'open', conversationId: convOther, pipelineId: PIPELINE_2, updatedAt: '2026-12-21T12:00:00Z' }),
    makeDeal({ id: 'd-open-curr', status: 'open', conversationId: convCurrent, pipelineId: PIPELINE_1, updatedAt: '2026-12-19T12:00:00Z' }),
  ];

  const sorted = sortContactDealsForPanel(deals, convCurrent, [
    { id: PIPELINE_1, isDefault: true },
    { id: PIPELINE_2, isDefault: false },
  ]);
  assert.equal(sorted[0].id, 'd-open-curr');
  assert.equal(selectDefaultConversationDeal(deals, convCurrent)?.id, 'd-open-curr');

  assert.equal(parseDealValueInput('850,00'), 850);
  assert.equal(parseDealValueInput('1.250,75'), 1250.75);
  assert.equal(parseDealValueInput('850.5'), 850.5);
  assert.equal(parseDealValueInput(''), 0);
  assert.equal(parseDealValueInput('-10'), null);
  assert.equal(isDealValueDifferent(850, 850.0), false);
  assert.equal(isDealValueDifferent(850, 900), true);
});

test('RightPanel unificado exibe etapa/valor reais do CRM, seletor múltiplo, empty state sem simulação e badge honesto', () => {
  const STAGE_PROPOSTA = '44444444-4444-4444-8444-444444444455';
  const STAGE_CONTATO = '44444444-4444-4444-8444-444444444454';
  const CONV_ID = '88888888-8888-4888-8888-888888888881';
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
    crm: { dealStage: 'novo_lead', dealValue: 0, notes: [] },
    tags: [],
  };

  const customStages: CRMStageItem[] = [
    { id: STAGE_CONTATO, accountId: ACCOUNT_A, pipelineId: PIPELINE_1, name: 'Atendimento Inicial', color: '#3b82f6', position: 0, stageType: 'open', isActive: true },
    { id: STAGE_PROPOSTA, accountId: ACCOUNT_A, pipelineId: PIPELINE_1, name: 'Proposta', color: '#f59e0b', position: 1, stageType: 'open', isActive: true },
    { id: STAGE_WON, accountId: ACCOUNT_A, pipelineId: PIPELINE_1, name: 'Venda Concluída', color: '#10b981', position: 2, stageType: 'won', isActive: true },
  ];

  const dealProposta = makeDeal({
    id: 'deal-proposta',
    title: 'Projeto Iluminação LED',
    stageId: STAGE_PROPOSTA,
    dealValue: 850,
    conversationId: CONV_ID,
  });

  // 1. Com CRM configurado e oportunidade vinculada: exibe Proposta e R$ 850,00 (NÃO exibe etapas estáticas)
  const syncedHtml = renderToStaticMarkup(
    <RightPanel
      contact={contact}
      conversationId={CONV_ID}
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
      crmSyncState="synced"
      crmContext={{
        accountId: ACCOUNT_A,
        contactId: CONTACT_1,
        conversationId: CONV_ID,
        hasCRMConfigured: true,
        pipelines: [SAMPLE_PIPELINE],
        stages: customStages,
        deals: [dealProposta],
      }}
      onOpenExistingDealInCRM={() => {}}
    />
  );
  assert.match(syncedHtml, /Proposta/);
  assert.match(syncedHtml, /Atendimento Inicial/);
  assert.match(syncedHtml, /Venda Concluída/);
  assert.match(syncedHtml, /value="850\.00"/);
  assert.match(syncedHtml, /850,00/);
  assert.match(syncedHtml, /id="right-panel-sync-badge"/);
  assert.match(syncedHtml, /Sincronizado/);
  assert.doesNotMatch(syncedHtml, /1\. Novo Lead/);
  assert.doesNotMatch(syncedHtml, /2\. Qualificado/);

  // 2. Sem oportunidade vinculada em empresa com CRM: exibe botão de criação sem simular Novo Lead
  const emptyCrmHtml = renderToStaticMarkup(
    <RightPanel
      contact={contact}
      conversationId={CONV_ID}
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
      crmSyncState="synced"
      crmContext={{
        accountId: ACCOUNT_A,
        contactId: CONTACT_1,
        conversationId: CONV_ID,
        hasCRMConfigured: true,
        pipelines: [SAMPLE_PIPELINE],
        stages: customStages,
        deals: [],
      }}
      onCreateDealFromChat={() => {}}
    />
  );
  assert.match(emptyCrmHtml, /Nenhuma oportunidade vinculada/);
  assert.match(emptyCrmHtml, /id="btn-right-panel-create-crm-deal"/);
  assert.doesNotMatch(emptyCrmHtml, /1\. Novo Lead/);
  assert.doesNotMatch(emptyCrmHtml, /id="btn-crm-stage-/);

  // 3. Múltiplas oportunidades para o mesmo contato: exibe seletor identificando cada uma
  const secondDeal = makeDeal({
    id: 'deal-hist',
    title: 'Compra Anterior',
    status: 'won',
    stageId: STAGE_WON,
    dealValue: 420,
    conversationId: null,
  });
  const multiHtml = renderToStaticMarkup(
    <RightPanel
      contact={contact}
      conversationId={CONV_ID}
      onClose={() => {}}
      onUpdateAIStatus={() => {}}
      onToggleCoexistence={() => {}}
      onUpdateDealStage={() => {}}
      onUpdateDealValue={() => {}}
      onAddTag={() => {}}
      onRemoveTag={() => {}}
      onAddNote={() => {}}
      availableTags={[]}
      darkMode={false}
      crmSyncState="synced"
      crmContext={{
        accountId: ACCOUNT_A,
        contactId: CONTACT_1,
        conversationId: CONV_ID,
        hasCRMConfigured: true,
        pipelines: [SAMPLE_PIPELINE],
        stages: customStages,
        deals: [dealProposta, secondDeal],
      }}
    />
  );
  assert.match(multiHtml, /id="select-right-panel-crm-deal"/);
  assert.match(multiHtml, /Projeto Iluminação LED/);
  assert.match(multiHtml, /Compra Anterior/);
  assert.match(multiHtml, /esta conversa/);

  // 4. Em estado de carregamento ou erro: NÃO exibe badge Sincronizado
  const loadingHtml = renderToStaticMarkup(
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
      crmSyncState="loading"
    />
  );
  assert.doesNotMatch(loadingHtml, /id="right-panel-sync-badge"/);
  assert.match(loadingHtml, /Carregando\.\.\./);

  const errorHtml = renderToStaticMarkup(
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
      crmSyncState="error"
      crmError="Falha de permissão"
      onRetryCRMSync={() => {}}
    />
  );
  assert.doesNotMatch(errorHtml, /id="right-panel-sync-badge"/);
  assert.match(errorHtml, /Erro ao sincronizar/);
  assert.match(errorHtml, /Falha de permissão/);

  // 5. Empresa sem funis configurados: mantém compatibilidade com funil legado
  const legacyHtml = renderToStaticMarkup(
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
      crmSyncState="legacy"
      crmContext={{
        accountId: ACCOUNT_A,
        contactId: CONTACT_1,
        hasCRMConfigured: false,
        pipelines: [],
        stages: [],
        deals: [],
      }}
    />
  );
  assert.match(legacyHtml, /Funil legado/);
  assert.doesNotMatch(legacyHtml, /id="right-panel-sync-badge"/);
  assert.match(legacyHtml, /1\. Novo Lead/);
});

test('CRM: formatCRMMessagePreviewText e isCustomerOriginMessageRow filtram mensagens do cliente', () => {
  assert.equal(formatCRMMessagePreviewText('Olá, quero orçamento!', 'text'), 'Olá, quero orçamento!');
  assert.equal(formatCRMMessagePreviewText('https://cdn.site/audio.ogg', 'audio'), '🎤 Áudio');
  assert.equal(formatCRMMessagePreviewText('https://cdn.site/foto.jpg', 'image'), '📷 Imagem');
  assert.equal(formatCRMMessagePreviewText('Olha esse modelo', 'image'), '📷 Olha esse modelo');
  assert.equal(formatCRMMessagePreviewText('https://cdn.site/proposta.pdf', 'document'), '📄 Documento');
  assert.equal(formatCRMMessagePreviewText('', 'sticker'), '😊 Figurinha');
  assert.equal(formatCRMMessagePreviewText('', 'call'), '📞 Ligação');
  assert.equal(formatCRMMessagePreviewText('https://cdn.site/video.mp4', 'text'), '🎬 Vídeo');

  assert.equal(isCustomerOriginMessageRow({ sender_type: 'customer' }), true);
  assert.equal(isCustomerOriginMessageRow({ senderType: 'contact' }), true);
  assert.equal(isCustomerOriginMessageRow({ sender_type: 'agent' }), false);
  assert.equal(isCustomerOriginMessageRow({ sender_type: 'ai' }), false);
  assert.equal(isCustomerOriginMessageRow({ sender_type: 'system' }), false);
  assert.equal(isCustomerOriginMessageRow({ sender_type: 'customer', metadata: { fromMe: true } }), false);
  assert.equal(isCustomerOriginMessageRow({ sender_type: 'customer', metadata: { viaCoexistence: true } }), false);
  assert.equal(isCustomerOriginMessageRow({ sender_type: 'customer', metadata: { isReadReceipt: true } }), false);
});

test('CRMView exibe preview da última mensagem do cliente nos cards do Kanban (priorizando Realtime)', () => {
  const convId = '88888888-8888-4888-8888-888888888881';
  const dealWithPreview = makeDeal({
    conversationId: convId,
    lastCustomerMessage: {
      text: 'Mensagem antiga hidratada do banco',
      contentType: 'text',
      createdAt: '2026-12-28T10:00:00.000Z',
    },
  });

  const liveMessages: Record<string, Message[]> = {
    [convId]: [
      {
        id: 'm1',
        accountId: ACCOUNT_A,
        conversationId: convId,
        senderType: 'contact',
        content: 'Vocês entregam hoje em SP?',
        contentType: 'text',
        status: 'delivered',
        timestamp: '14:15',
        createdAt: '2026-12-28T17:15:00.000Z',
      },
      {
        id: 'm2',
        accountId: ACCOUNT_A,
        conversationId: convId,
        senderType: 'agent',
        content: 'Resposta do atendente que não deve substituir o preview do cliente',
        contentType: 'text',
        status: 'sent',
        timestamp: '14:16',
        createdAt: '2026-12-28T17:16:00.000Z',
      },
    ],
  };

  const html = renderToStaticMarkup(
    <CRMView
      darkMode={true}
      isMobile={false}
      currentAccount={SAMPLE_ACCOUNTS[0]}
      availableAccounts={SAMPLE_ACCOUNTS}
      pipelines={[SAMPLE_PIPELINE]}
      selectedPipeline={SAMPLE_PIPELINE}
      stages={SAMPLE_STAGES}
      deals={[dealWithPreview]}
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
      createDeal={async () => ({ success: false })}
      moveDealStage={async () => ({ success: true })}
      updateDeal={async () => ({ success: true })}
      loadDealDetailsData={async () => ({ activities: [], history: [] })}
      addDealNote={async () => ({ success: false })}
      renamePipeline={async () => ({ success: true })}
      updateStageSettings={async () => ({ success: true })}
      reorderStages={async () => ({ success: true })}
      createStage={async () => ({ success: true })}
      openDealByIdInWorkspace={async () => null}
      messagesByConv={liveMessages}
    />
  );

  assert.match(html, /Vocês entregam hoje em SP\?/);
  assert.doesNotMatch(html, /Resposta do atendente que não deve substituir/);
  assert.doesNotMatch(html, /Mensagem antiga hidratada do banco/);
});

test('CRMDealDetailDrawer exibe preview da conversa acima de Anotações comerciais com envio rápido e bloqueio de janela 24h', () => {
  const nowMs = Date.parse('2026-12-28T18:00:00.000Z');
  const deal = makeDeal();
  const sampleMsgs: Message[] = [
    {
      id: 'm-in',
      accountId: ACCOUNT_A,
      conversationId: deal.conversationId!,
      senderType: 'contact',
      content: 'Qual o prazo de instalação?',
      contentType: 'text',
      status: 'delivered',
      timestamp: '14:00',
      createdAt: '2026-12-28T17:00:00.000Z',
    },
    {
      id: 'm-out',
      accountId: ACCOUNT_A,
      conversationId: deal.conversationId!,
      senderType: 'ai',
      content: 'Instalamos em até 48h úteis.',
      contentType: 'text',
      status: 'read',
      timestamp: '14:01',
      createdAt: '2026-12-28T17:01:00.000Z',
    },
  ];

  // Janela aberta -> preview acima de Anotações comerciais e envio rápido habilitado
  const openSnapshot: WhatsAppWindowSnapshot = {
    channelClassification: 'meta_official',
    isApplicable: true,
    lastInteractionAtMs: nowMs - 2 * 60 * 60 * 1000,
    expiresAtMs: nowMs + 22 * 60 * 60 * 1000,
    serverNowOffsetMs: 0,
    source: 'rpc',
    checkedAtMs: nowMs,
    seq: 1,
  };

  const openHtml = renderToStaticMarkup(
    <CRMDealDetailDrawer
      deal={deal}
      stages={SAMPLE_STAGES}
      agents={[]}
      darkMode={true}
      onClose={() => {}}
      onOpenConversation={() => {}}
      onUpdateDeal={async () => ({ success: true })}
      onRequestStageMove={() => {}}
      loadDealDetailsData={async () => ({ activities: [], history: [] })}
      addDealNote={async () => ({ success: false })}
      conversationMessages={sampleMsgs}
      windowSnapshot={openSnapshot}
      onSendMessage={async () => ({ ok: true })}
      currentTimeMs={nowMs}
    />
  );

  const previewIdx = openHtml.indexOf('id="crm-deal-conversation-preview"');
  const notesIdx = openHtml.indexOf('Anotações comerciais');
  const historyIdx = openHtml.indexOf('id="crm-deal-history-trigger"');
  assert.ok(previewIdx > 0, 'preview da conversa deve estar renderizado');
  assert.ok(notesIdx > previewIdx, 'preview da conversa deve ficar acima de Anotações comerciais');
  assert.ok(historyIdx > notesIdx, 'Histórico de movimentações deve ficar abaixo de Anotações comerciais');
  assert.match(openHtml, /id="crm-deal-conversation-preview"[^>]*flex-1/);
  assert.match(openHtml, /id="crm-deal-details-toggle"[^>]*aria-expanded="false"/);
  assert.doesNotMatch(openHtml, /id="crm-deal-details-form"/);
  assert.match(openHtml, /id="crm-deal-notes-toggle"[^>]*aria-expanded="false"/);
  assert.match(openHtml, /id="crm-deal-notes-plus-btn"/);
  assert.doesNotMatch(openHtml, /id="crm-deal-notes-panel"/);
  assert.doesNotMatch(openHtml, /id="crm-deal-history-modal"/);
  assert.match(openHtml, /Qual o prazo de instalação\?/);
  assert.match(openHtml, /Instalamos em até 48h úteis\./);
  assert.match(openHtml, /id="crm-deal-window-badge"/);
  assert.match(openHtml, /data-window-status="open"/);
  assert.match(openHtml, /id="crm-quick-message-input"/);
  assert.doesNotMatch(openHtml, /id="crm-deal-window-blocked-banner"/);

  // Janela expirada -> bloqueia envio rápido e exibe aviso
  const expiredSnapshot: WhatsAppWindowSnapshot = {
    ...openSnapshot,
    lastInteractionAtMs: nowMs - 26 * 60 * 60 * 1000,
    expiresAtMs: nowMs - 2 * 60 * 60 * 1000,
  };
  const expiredHtml = renderToStaticMarkup(
    <CRMDealDetailDrawer
      deal={deal}
      stages={SAMPLE_STAGES}
      agents={[]}
      darkMode={true}
      onClose={() => {}}
      onOpenConversation={() => {}}
      onUpdateDeal={async () => ({ success: true })}
      onRequestStageMove={() => {}}
      loadDealDetailsData={async () => ({ activities: [], history: [] })}
      addDealNote={async () => ({ success: false })}
      conversationMessages={sampleMsgs}
      windowSnapshot={expiredSnapshot}
      onSendMessage={async () => ({ ok: false })}
      currentTimeMs={nowMs}
    />
  );
  assert.match(expiredHtml, /data-window-status="expired"/);
  assert.match(expiredHtml, /id="crm-deal-window-blocked-banner"/);
  assert.match(expiredHtml, /id="crm-quick-message-input"[^>]*disabled=""/);
  assert.match(expiredHtml, /id="crm-quick-message-send"[^>]*disabled=""/);
});

test('CRM: parseCRMDealDisplayTitle remove nome duplicado e identifica Meta Ads', () => {
  assert.deepEqual(
    parseCRMDealDisplayTitle('Luciano Borges 🙏🙏🙏 — Meta Ads', 'Luciano Borges 🙏🙏🙏'),
    { isMetaAd: true, customTitle: null }
  );
  assert.deepEqual(
    parseCRMDealDisplayTitle('Luan - Meta Ads', 'luan'),
    { isMetaAd: true, customTitle: null }
  );
  assert.deepEqual(
    parseCRMDealDisplayTitle('Proposta LED 10 un — Meta Ads', 'Luciano Borges'),
    { isMetaAd: true, customTitle: 'Proposta LED 10 un' }
  );
  assert.deepEqual(
    parseCRMDealDisplayTitle('Maria Oliveira', 'Maria Oliveira'),
    { isMetaAd: false, customTitle: null }
  );
  assert.deepEqual(
    parseCRMDealDisplayTitle('Plano Anual Enterprise', 'Maria Oliveira'),
    { isMetaAd: false, customTitle: 'Plano Anual Enterprise' }
  );
});

test('CRM: sortDealsInStage ordena por entrada mais recente primeiro (ignorando position aleatório)', () => {
  const olderPos0 = makeDeal({
    id: 'deal-older',
    position: 0,
    createdAt: '2026-12-18T09:00:00.000Z',
  });
  const newestPos99 = makeDeal({
    id: 'deal-newest',
    position: 99,
    createdAt: '2026-12-21T14:36:00.000Z',
  });
  const middlePos5 = makeDeal({
    id: 'deal-middle',
    position: 5,
    createdAt: '2026-12-19T12:00:00.000Z',
  });

  const sorted = sortDealsInStage([olderPos0, newestPos99, middlePos5]);
  assert.deepEqual(
    sorted.map((d) => d.id),
    ['deal-newest', 'deal-middle', 'deal-older']
  );
});

test('CRMView: card Meta Ads compacto não repete nome, exibe ícone, ordena mais recente primeiro e pagina coluna grande', () => {
  const olderMetaDeal = makeDeal({
    id: 'meta-older',
    title: 'Luciano Borges 🙏🙏🙏 — Meta Ads',
    position: 0,
    createdAt: '2026-12-18T10:00:00.000Z',
    contact: {
      id: CONTACT_1,
      accountId: ACCOUNT_A,
      name: 'Luciano Borges 🙏🙏🙏',
    },
  });
  const newerMetaDeal = makeDeal({
    id: 'meta-newer',
    title: 'Luan — Meta Ads',
    position: 10,
    createdAt: '2026-12-21T10:00:00.000Z',
    contact: {
      id: CONTACT_2,
      accountId: ACCOUNT_A,
      name: 'Luan',
    },
  });

  const compactHtml = renderToStaticMarkup(
    <CRMView
      darkMode={true}
      isMobile={false}
      currentAccount={SAMPLE_ACCOUNTS[0]}
      availableAccounts={SAMPLE_ACCOUNTS}
      pipelines={[SAMPLE_PIPELINE]}
      selectedPipeline={SAMPLE_PIPELINE}
      stages={SAMPLE_STAGES}
      deals={[olderMetaDeal, newerMetaDeal]}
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
      createDeal={async () => ({ success: false })}
      moveDealStage={async () => ({ success: true })}
      updateDeal={async () => ({ success: true })}
      loadDealDetailsData={async () => ({ activities: [], history: [] })}
      addDealNote={async () => ({ success: false })}
      renamePipeline={async () => ({ success: true })}
      updateStageSettings={async () => ({ success: true })}
      reorderStages={async () => ({ success: true })}
      createStage={async () => ({ success: true })}
      openDealByIdInWorkspace={async () => null}
    />
  );

  // Ícone Meta Ads presente e texto "— Meta Ads" removido do card
  assert.match(compactHtml, /data-meta-ad="true"/);
  assert.doesNotMatch(compactHtml, /— Meta Ads/);
  // Nome do contato não aparece duplicado em tag <h4>
  assert.doesNotMatch(compactHtml, /<h4[^>]*>.*Luciano Borges/);
  // Lead mais recente (Luan) aparece antes do mais antigo (Luciano)
  const luanIdx = compactHtml.indexOf('Luan');
  const lucianoIdx = compactHtml.indexOf('Luciano Borges');
  assert.ok(luanIdx > 0 && lucianoIdx > luanIdx, 'Luan deve vir antes de Luciano Borges');

  // Coluna com 55 leads exibe contagem total 55 e botão "Mostrar mais (5 restantes)"
  const manyDeals = Array.from({ length: 55 }, (_, i) =>
    makeDeal({
      id: `bulk-${i}`,
      title: `Lead ${i}`,
      createdAt: new Date(Date.UTC(2026, 11, 1, 12, i)).toISOString(),
      contact: {
        id: `c-${i}`,
        accountId: ACCOUNT_A,
        name: `Lead ${i}`,
      },
    })
  );

  const bulkHtml = renderToStaticMarkup(
    <CRMView
      darkMode={true}
      isMobile={false}
      currentAccount={SAMPLE_ACCOUNTS[0]}
      availableAccounts={SAMPLE_ACCOUNTS}
      pipelines={[SAMPLE_PIPELINE]}
      selectedPipeline={SAMPLE_PIPELINE}
      stages={SAMPLE_STAGES}
      deals={manyDeals}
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
      createDeal={async () => ({ success: false })}
      moveDealStage={async () => ({ success: true })}
      updateDeal={async () => ({ success: true })}
      loadDealDetailsData={async () => ({ activities: [], history: [] })}
      addDealNote={async () => ({ success: false })}
      renamePipeline={async () => ({ success: true })}
      updateStageSettings={async () => ({ success: true })}
      reorderStages={async () => ({ success: true })}
      createStage={async () => ({ success: true })}
      openDealByIdInWorkspace={async () => null}
    />
  );

  assert.match(bulkHtml, /Mostrar mais \(5 restantes\)/);
  assert.match(bulkHtml, />55</);
});

