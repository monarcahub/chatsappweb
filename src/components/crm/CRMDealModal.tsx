import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Search,
  Building2,
  User,
  DollarSign,
  Calendar,
  AlertCircle,
  ArrowRight,
  Loader2,
} from 'lucide-react';
import {
  Account,
  CRMAgentOption,
  CRMContactSummary,
  CRMConversationOption,
  CRMCreateDealDraft,
  CRMDeal,
  CRMPipeline,
  CRMStageItem,
} from '../../types';
import { ChannelSummary, resolveConversationChannelInfo } from '../../utils/channelDisplay';
import { CreateDealPayload, CreateDealResult } from '../../hooks/useCRM';
import { sortStagesByPosition } from '../../utils/crmHelpers';

interface CRMDealModalProps {
  isOpen: boolean;
  darkMode: boolean;
  currentAccountId: string;
  availableAccounts: Account[];
  draft?: CRMCreateDealDraft | null;
  onClose: () => void;
  searchContactsForAccount: (accountId: string, query: string) => Promise<CRMContactSummary[]>;
  loadAccountCreationContext: (accountId: string) => Promise<{
    pipelines: CRMPipeline[];
    stages: CRMStageItem[];
    channels: ChannelSummary[];
    agents: CRMAgentOption[];
  }>;
  loadConversationsForContact: (
    accountId: string,
    contactId: string,
    channels?: ChannelSummary[]
  ) => Promise<CRMConversationOption[]>;
  createDeal: (payload: CreateDealPayload) => Promise<CreateDealResult>;
  onOpenExistingDeal: (deal: CRMDeal) => void;
  onDealCreated?: (deal: CRMDeal) => void;
}

export const CRMDealModal: React.FC<CRMDealModalProps> = ({
  isOpen,
  darkMode,
  currentAccountId,
  availableAccounts,
  draft,
  onClose,
  searchContactsForAccount,
  loadAccountCreationContext,
  loadConversationsForContact,
  createDeal,
  onOpenExistingDeal,
  onDealCreated,
}) => {
  const realAccounts = useMemo(
    () => (availableAccounts || []).filter((a) => a.id && a.id !== 'all'),
    [availableAccounts]
  );

  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [pipelines, setPipelines] = useState<CRMPipeline[]>([]);
  const [allStages, setAllStages] = useState<CRMStageItem[]>([]);
  const [channels, setChannels] = useState<ChannelSummary[]>([]);
  const [agents, setAgents] = useState<CRMAgentOption[]>([]);
  const [contacts, setContacts] = useState<CRMContactSummary[]>([]);
  const [conversations, setConversations] = useState<CRMConversationOption[]>([]);

  const [contactSearch, setContactSearch] = useState('');
  const [selectedContactId, setSelectedContactId] = useState('');
  const [title, setTitle] = useState('');
  const [pipelineId, setPipelineId] = useState('');
  const [stageId, setStageId] = useState('');
  const [dealValueInput, setDealValueInput] = useState('');
  const [channelId, setChannelId] = useState('');
  const [conversationId, setConversationId] = useState('');
  const [assignedAgentId, setAssignedAgentId] = useState('');
  const [expectedCloseDate, setExpectedCloseDate] = useState('');

  const [isLoadingContext, setIsLoadingContext] = useState(false);
  const [isSearchingContacts, setIsSearchingContacts] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [existingOpenDeal, setExistingOpenDeal] = useState<CRMDeal | null>(null);

  // Initialize account and draft values on open
  useEffect(() => {
    if (!isOpen) return;
    setFormError(null);
    setExistingOpenDeal(null);

    const initialAccountId =
      draft?.accountId && draft.accountId !== 'all'
        ? draft.accountId
        : currentAccountId !== 'all'
        ? currentAccountId
        : realAccounts.length === 1
        ? realAccounts[0].id
        : '';

    setSelectedAccountId(initialAccountId);
    setSelectedContactId(draft?.contactId || '');
    setContactSearch(draft?.contactName || '');
    setTitle(
      draft?.title || (draft?.contactName ? `Oportunidade — ${draft.contactName}` : '')
    );
    setPipelineId(draft?.pipelineId || '');
    setStageId(draft?.stageId || '');
    setDealValueInput('');
    setChannelId(draft?.channelId || '');
    setConversationId(draft?.conversationId || '');
    setAssignedAgentId('');
    setExpectedCloseDate('');
  }, [isOpen, draft, currentAccountId, realAccounts]);

  // Load pipelines, stages, channels, agents, and initial contacts when account changes
  useEffect(() => {
    if (!isOpen || !selectedAccountId || selectedAccountId === 'all') {
      setPipelines([]);
      setAllStages([]);
      setChannels([]);
      setAgents([]);
      setContacts([]);
      return;
    }

    let cancelled = false;
    setIsLoadingContext(true);

    (async () => {
      try {
        const [ctx, initialContacts] = await Promise.all([
          loadAccountCreationContext(selectedAccountId),
          searchContactsForAccount(selectedAccountId, draft?.contactName || ''),
        ]);
        if (cancelled) return;

        setPipelines(ctx.pipelines);
        setAllStages(ctx.stages);
        setChannels(ctx.channels);
        setAgents(ctx.agents);

        // Ensure draft contact appears in list if not in top 40
        if (
          draft?.contactId &&
          draft.accountId === selectedAccountId &&
          !initialContacts.some((c) => c.id === draft.contactId)
        ) {
          setContacts([
            {
              id: draft.contactId,
              accountId: selectedAccountId,
              name: draft.contactName || 'Contato selecionado',
            },
            ...initialContacts,
          ]);
        } else {
          setContacts(initialContacts);
        }

        const chosenPipeline =
          ctx.pipelines.find((p) => p.id === (draft?.pipelineId || pipelineId)) ||
          ctx.pipelines.find((p) => p.isDefault) ||
          ctx.pipelines[0];

        if (chosenPipeline) {
          setPipelineId(chosenPipeline.id);
          const pipeStages = sortStagesByPosition(
            ctx.stages.filter((s) => s.pipelineId === chosenPipeline.id)
          );
          const chosenStage =
            pipeStages.find((s) => s.id === (draft?.stageId || stageId)) ||
            pipeStages.find((s) => s.stageType === 'open') ||
            pipeStages[0];
          setStageId(chosenStage?.id || '');
        } else {
          setPipelineId('');
          setStageId('');
        }
      } finally {
        if (!cancelled) setIsLoadingContext(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isOpen, selectedAccountId]);

  // Search contacts dynamically when typing
  useEffect(() => {
    if (!isOpen || !selectedAccountId || selectedAccountId === 'all') return;
    if (draft?.contactId && selectedContactId === draft.contactId && contactSearch === draft.contactName) {
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearchingContacts(true);
      try {
        const results = await searchContactsForAccount(selectedAccountId, contactSearch);
        setContacts(results);
      } finally {
        setIsSearchingContacts(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [contactSearch, selectedAccountId, isOpen]);

  // Load conversations when contact changes
  useEffect(() => {
    if (!isOpen || !selectedAccountId || !selectedContactId) {
      setConversations([]);
      return;
    }

    let cancelled = false;
    (async () => {
      const convs = await loadConversationsForContact(
        selectedAccountId,
        selectedContactId,
        channels
      );
      if (cancelled) return;
      setConversations(convs);

      if (draft?.conversationId && convs.some((c) => c.id === draft.conversationId)) {
        setConversationId(draft.conversationId);
      } else if (!conversationId && convs.length === 1) {
        setConversationId(convs[0].id);
        if (!channelId && convs[0].channelId) {
          setChannelId(convs[0].channelId);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isOpen, selectedAccountId, selectedContactId, channels]);

  const stagesForSelectedPipeline = useMemo(
    () => sortStagesByPosition(allStages.filter((s) => s.pipelineId === pipelineId)),
    [allStages, pipelineId]
  );

  if (!isOpen) return null;

  const isAccountLocked = Boolean(
    (currentAccountId && currentAccountId !== 'all') ||
      (draft?.accountId && draft.accountId !== 'all')
  );

  const selectedContact = contacts.find((c) => c.id === selectedContactId) || null;

  const handleAccountChange = (nextAccId: string) => {
    setSelectedAccountId(nextAccId);
    setSelectedContactId('');
    setContactSearch('');
    setPipelineId('');
    setStageId('');
    setChannelId('');
    setConversationId('');
    setAssignedAgentId('');
    setExistingOpenDeal(null);
    setFormError(null);
  };

  const handlePipelineChange = (nextPipeId: string) => {
    setPipelineId(nextPipeId);
    const nextStages = sortStagesByPosition(allStages.filter((s) => s.pipelineId === nextPipeId));
    const defaultStage = nextStages.find((s) => s.stageType === 'open') || nextStages[0];
    setStageId(defaultStage?.id || '');
    setExistingOpenDeal(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setExistingOpenDeal(null);

    if (!selectedAccountId || selectedAccountId === 'all') {
      setFormError('Selecione a empresa proprietária desta oportunidade.');
      return;
    }
    if (!selectedContactId) {
      setFormError('Selecione um contato cadastrado.');
      return;
    }
    if (!title.trim()) {
      setFormError('Informe o título da oportunidade.');
      return;
    }
    if (!pipelineId || !stageId) {
      setFormError('Selecione o funil e a etapa inicial.');
      return;
    }

    const parsedValue = dealValueInput.trim()
      ? parseFloat(dealValueInput.replace(',', '.'))
      : 0;
    const chosenAgent = agents.find((a) => (a.userId || a.id) === assignedAgentId) || null;

    setIsSubmitting(true);
    const result = await createDeal({
      accountId: selectedAccountId,
      pipelineId,
      stageId,
      contactId: selectedContactId,
      title: title.trim(),
      dealValue: Number.isFinite(parsedValue) && parsedValue >= 0 ? parsedValue : 0,
      channelId: channelId || null,
      conversationId: conversationId || null,
      assignedAgentId: chosenAgent ? chosenAgent.userId || chosenAgent.id : null,
      assignedAgentName: chosenAgent ? chosenAgent.name : null,
      expectedCloseDate: expectedCloseDate || null,
    });
    setIsSubmitting(false);

    if (!result.success) {
      setFormError(result.error || 'Não foi possível criar a oportunidade.');
      if (result.existingDeal) {
        setExistingOpenDeal(result.existingDeal);
      }
      return;
    }

    if (result.deal && onDealCreated) {
      onDealCreated(result.deal);
    }
    onClose();
  };

  const inputClass = `w-full px-3 py-2 rounded-lg text-xs border focus:outline-none focus:border-[#00a884] ${
    darkMode
      ? 'bg-[#111b21] border-[#2f3b43] text-[#e9edef] placeholder:text-[#8696a0]'
      : 'bg-[#f0f2f5] border-[#d1d7db] text-[#111b21] placeholder:text-[#667781]'
  }`;

  const labelClass = `block text-[11px] font-medium mb-1 ${
    darkMode ? 'text-[#aebac1]' : 'text-[#54656f]'
  }`;

  return (
    <div className="fixed inset-0 z-[65] flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
      <div
        className={`w-full max-w-xl max-h-[90dvh] flex flex-col rounded-2xl border shadow-2xl overflow-hidden ${
          darkMode
            ? 'bg-[#202c33] border-[#2f3b43] text-[#e9edef]'
            : 'bg-white border-[#d1d7db] text-[#111b21]'
        }`}
      >
        {/* Header */}
        <div
          className={`px-5 py-4 border-b flex items-center justify-between shrink-0 ${
            darkMode ? 'border-[#2a3942]' : 'border-[#e9edef]'
          }`}
        >
          <div>
            <h2 className="font-semibold text-base">Nova oportunidade</h2>
            <p className={`text-xs ${darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'}`}>
              Vincule um contato ao funil de vendas comercial
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`p-1.5 rounded-full transition-colors cursor-pointer ${
              darkMode ? 'hover:bg-[#374248] text-[#8696a0]' : 'hover:bg-[#f0f2f5] text-[#54656f]'
            }`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {formError && (
            <div
              className={`p-3 rounded-xl border text-xs flex flex-col gap-2 ${
                darkMode
                  ? 'bg-rose-950/35 border-rose-500/40 text-rose-200'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
                <span>{formError}</span>
              </div>
              {existingOpenDeal && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenExistingDeal(existingOpenDeal);
                  }}
                  className="self-start inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#00a884] hover:bg-[#02906f] text-white font-semibold text-xs transition-colors cursor-pointer"
                >
                  <span>Abrir oportunidade existente</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Empresa (visível para escolha explícita no modo Todas as Empresas) */}
          {!isAccountLocked && (
            <div>
              <label className={labelClass}>Empresa *</label>
              <div className="relative">
                <Building2 className="w-4 h-4 text-[#8696a0] absolute left-3 top-2.5" />
                <select
                  value={selectedAccountId}
                  onChange={(e) => handleAccountChange(e.target.value)}
                  className={`${inputClass} pl-9`}
                  required
                >
                  <option value="">Selecione a empresa...</option>
                  {realAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* Contato */}
          <div>
            <label className={labelClass}>Contato *</label>
            {draft?.contactId && selectedContact ? (
              <div
                className={`px-3 py-2 rounded-lg border flex items-center justify-between text-xs ${
                  darkMode
                    ? 'bg-[#111b21] border-[#00a884]/50 text-[#e9edef]'
                    : 'bg-[#f0f2f5] border-[#00a884]/50 text-[#111b21]'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <User className="w-4 h-4 text-[#00a884] shrink-0" />
                  <span className="font-medium truncate">{selectedContact.name}</span>
                  {selectedContact.phone && (
                    <span className="text-[#8696a0] truncate">{selectedContact.phone}</span>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-4 h-4 text-[#8696a0] absolute left-3 top-2.5" />
                  <input
                    type="text"
                    disabled={!selectedAccountId || selectedAccountId === 'all'}
                    value={contactSearch}
                    onChange={(e) => setContactSearch(e.target.value)}
                    placeholder={
                      selectedAccountId
                        ? 'Buscar contato por nome, telefone ou e-mail...'
                        : 'Selecione uma empresa primeiro'
                    }
                    className={`${inputClass} pl-9 pr-8`}
                  />
                  {isSearchingContacts && (
                    <Loader2 className="w-3.5 h-3.5 text-[#00a884] animate-spin absolute right-3 top-2.5" />
                  )}
                </div>

                <select
                  value={selectedContactId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedContactId(nextId);
                    setConversationId('');
                    setExistingOpenDeal(null);
                    const c = contacts.find((item) => item.id === nextId);
                    if (c && !title.trim()) {
                      setTitle(`Oportunidade — ${c.name}`);
                    }
                  }}
                  disabled={!selectedAccountId || isLoadingContext}
                  className={inputClass}
                  required
                >
                  <option value="">
                    {contacts.length === 0
                      ? 'Nenhum contato encontrado'
                      : `Selecione um contato (${contacts.length})...`}
                  </option>
                  {contacts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.phone ? ` · ${c.phone}` : c.instagramUsername ? ` · @${c.instagramUsername}` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Título */}
          <div>
            <label className={labelClass}>Título da oportunidade *</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex.: Plano anual · Implantação CRM"
              className={inputClass}
              required
            />
          </div>

          {/* Funil e Etapa */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Funil *</label>
              <select
                value={pipelineId}
                onChange={(e) => handlePipelineChange(e.target.value)}
                disabled={!selectedAccountId || isLoadingContext}
                className={inputClass}
                required
              >
                <option value="">Selecione o funil...</option>
                {pipelines.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Etapa inicial *</label>
              <select
                value={stageId}
                onChange={(e) => setStageId(e.target.value)}
                disabled={!pipelineId || stagesForSelectedPipeline.length === 0}
                className={inputClass}
                required
              >
                <option value="">Selecione a etapa...</option>
                {stagesForSelectedPipeline.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Valor estimado e Previsão de fechamento */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Valor estimado (R$)</label>
              <div className="relative">
                <DollarSign className="w-3.5 h-3.5 text-[#8696a0] absolute left-3 top-2.5" />
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={dealValueInput}
                  onChange={(e) => setDealValueInput(e.target.value)}
                  placeholder="0,00"
                  className={`${inputClass} pl-8 tabular-nums`}
                />
              </div>
            </div>

            <div>
              <label className={labelClass}>Previsão de fechamento</label>
              <div className="relative">
                <Calendar className="w-3.5 h-3.5 text-[#8696a0] absolute left-3 top-2.5 pointer-events-none" />
                <input
                  type="date"
                  value={expectedCloseDate}
                  onChange={(e) => setExpectedCloseDate(e.target.value)}
                  className={`${inputClass} pl-8`}
                />
              </div>
            </div>
          </div>

          {/* Canal de origem e Responsável */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Canal de origem</label>
              <select
                value={channelId}
                onChange={(e) => setChannelId(e.target.value)}
                disabled={!selectedAccountId}
                className={inputClass}
              >
                <option value="">Não vinculado</option>
                {channels.map((ch) => (
                  <option key={ch.id || ch.name} value={ch.id || ''}>
                    {ch.name || ch.type}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Responsável</label>
              <select
                value={assignedAgentId}
                onChange={(e) => setAssignedAgentId(e.target.value)}
                disabled={!selectedAccountId}
                className={inputClass}
              >
                <option value="">Sem responsável definido</option>
                {agents.map((ag) => (
                  <option key={ag.id} value={ag.userId || ag.id}>
                    {ag.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Conversa vinculada */}
          {selectedContactId && (
            <div>
              <label className={labelClass}>Conversa vinculada (opcional)</label>
              <select
                value={conversationId}
                onChange={(e) => {
                  const nextConvId = e.target.value;
                  setConversationId(nextConvId);
                  const found = conversations.find((c) => c.id === nextConvId);
                  if (found?.channelId && !channelId) {
                    setChannelId(found.channelId);
                  }
                }}
                className={inputClass}
              >
                <option value="">Nenhuma conversa vinculada</option>
                {conversations.map((cv) => {
                  const chName =
                    cv.channelName ||
                    (cv.channelId
                      ? resolveConversationChannelInfo({ channelId: cv.channelId }, channels)
                          .displayName
                      : 'Canal');
                  return (
                    <option key={cv.id} value={cv.id}>
                      {chName} · {cv.status === 'human' ? 'Humano' : cv.status === 'closed' ? 'Fechada' : 'IA'}
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          {/* Footer */}
          <div
            className={`pt-3 border-t flex items-center justify-end gap-2 ${
              darkMode ? 'border-[#2a3942]' : 'border-[#e9edef]'
            }`}
          >
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className={`px-4 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                darkMode
                  ? 'bg-[#2a3942] hover:bg-[#374248] text-[#e9edef]'
                  : 'bg-[#f0f2f5] hover:bg-[#e2e6ea] text-[#111b21]'
              }`}
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting || isLoadingContext || !selectedAccountId}
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#00a884] hover:bg-[#02906f] text-white transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
            >
              {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{isSubmitting ? 'Criando...' : 'Criar oportunidade'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
