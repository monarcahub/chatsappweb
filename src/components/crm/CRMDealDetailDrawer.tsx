import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  X,
  MessageSquare,
  Phone,
  Mail,
  Instagram,
  Save,
  StickyNote,
  History,
  Send,
  Loader2,
  AlertCircle,
  Check,
  Maximize2,
  Minimize2,
  Clock,
  Lock,
} from 'lucide-react';
import {
  CRMActivity,
  CRMAgentOption,
  CRMDeal,
  CRMStageHistoryItem,
  CRMStageItem,
  Message,
  MessageContentType,
} from '../../types';
import { UserAvatar } from '../UserAvatar';
import {
  formatBRL,
  formatCRMMessagePreviewText,
  getDealStatusLabel,
  toDateInputValue,
} from '../../utils/crmHelpers';
import {
  formatSaoPauloFull,
  formatSaoPauloTime,
  getChatDateSeparatorLabel,
} from '../../utils/dateFormat';
import { WhatsAppFormattedText } from '../../utils/whatsappFormatter';
import { ChannelSummary } from '../../utils/channelDisplay';
import {
  WHATSAPP_CHANNEL_UNKNOWN_MESSAGE,
  WHATSAPP_WINDOW_EXPIRED_MESSAGE,
  WhatsAppWindowSnapshot,
  calculateWhatsAppWindowState,
  classifyWhatsAppChannel,
  getLatestEligibleInteractionMs,
} from '../../utils/whatsappWindow';
import { MoveDealOptions, UpdateDealPayload, CRMActionResult } from '../../hooks/useCRM';

interface CRMDealDetailDrawerProps {
  deal: CRMDeal | null;
  stages: CRMStageItem[];
  agents: CRMAgentOption[];
  darkMode: boolean;
  isMoving?: boolean;
  onClose: () => void;
  onOpenConversation: (conversationId: string) => void;
  onUpdateDeal: (dealId: string, payload: UpdateDealPayload) => Promise<CRMActionResult>;
  onRequestStageMove: (
    deal: CRMDeal,
    targetStage: CRMStageItem,
    options?: MoveDealOptions
  ) => void;
  loadDealDetailsData: (
    dealId: string,
    accountId: string
  ) => Promise<{ activities: CRMActivity[]; history: CRMStageHistoryItem[] }>;
  addDealNote: (
    dealId: string,
    accountId: string,
    contactId: string | null | undefined,
    noteText: string
  ) => Promise<{ success: boolean; activity?: CRMActivity; error?: string }>;
  conversationMessages?: Message[];
  channel?: ChannelSummary | null;
  windowSnapshot?: WhatsAppWindowSnapshot;
  isWindowLoading?: boolean;
  onLoadConversationMessages?: (conversationId: string) => void | Promise<void>;
  onRefreshWindow?: (
    conversationId: string,
    options?: { channelId?: string | null; accountId?: string | null }
  ) => void | Promise<unknown>;
  onSendMessage?: (
    conversationId: string,
    text: string,
    contentType?: MessageContentType,
    mediaUrl?: string,
    metadata?: Record<string, any>
  ) => void | Promise<{ ok?: boolean; blocked?: boolean; reason?: string; error?: string } | void>;
  currentTimeMs?: number;
}

function isSafePreviewImageUrl(url?: string | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  return /^https?:\/\//i.test(trimmed) || /^data:image\//i.test(trimmed);
}

export const CRMDealDetailDrawer: React.FC<CRMDealDetailDrawerProps> = ({
  deal,
  stages,
  agents,
  darkMode,
  isMoving = false,
  onClose,
  onOpenConversation,
  onUpdateDeal,
  onRequestStageMove,
  loadDealDetailsData,
  addDealNote,
  conversationMessages = [],
  channel = null,
  windowSnapshot,
  isWindowLoading = false,
  onLoadConversationMessages,
  onRefreshWindow,
  onSendMessage,
  currentTimeMs,
}) => {
  const [title, setTitle] = useState('');
  const [dealValueInput, setDealValueInput] = useState('');
  const [assignedAgentId, setAssignedAgentId] = useState('');
  const [expectedCloseDate, setExpectedCloseDate] = useState('');
  const [lossReason, setLossReason] = useState('');

  const [activities, setActivities] = useState<CRMActivity[]>([]);
  const [history, setHistory] = useState<CRMStageHistoryItem[]>([]);
  const [isLoadingDetails, setIsLoadingDetails] = useState(false);

  const [noteInput, setNoteInput] = useState('');
  const [isSavingNote, setIsSavingNote] = useState(false);
  const [isSavingDeal, setIsSavingDeal] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Conversation preview & quick message state
  const [isLoadingChat, setIsLoadingChat] = useState(false);
  const [isChatExpanded, setIsChatExpanded] = useState(false);
  const [quickMsgInput, setQuickMsgInput] = useState('');
  const [isSendingQuickMsg, setIsSendingQuickMsg] = useState(false);
  const [quickMsgError, setQuickMsgError] = useState<string | null>(null);
  const [quickMsgFeedback, setQuickMsgFeedback] = useState<string | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!deal) return;
    setTitle(deal.title);
    setDealValueInput(String(deal.dealValue ?? 0));
    setAssignedAgentId(deal.assignedAgentId || '');
    setExpectedCloseDate(toDateInputValue(deal.expectedCloseDate));
    setLossReason(deal.lossReason || '');
    setSaveFeedback(null);
    setErrorMsg(null);
    setQuickMsgError(null);
    setQuickMsgFeedback(null);

    let cancelled = false;
    setIsLoadingDetails(true);
    loadDealDetailsData(deal.id, deal.accountId)
      .then((res) => {
        if (cancelled) return;
        setActivities(res.activities);
        setHistory(res.history);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingDetails(false);
      });

    return () => {
      cancelled = true;
    };
  }, [deal?.id, deal?.stageId, deal?.status]);

  // Reset quick message draft when switching deals
  useEffect(() => {
    setQuickMsgInput('');
    setQuickMsgError(null);
    setQuickMsgFeedback(null);
  }, [deal?.id]);

  // Load conversation preview messages & 24h window when drawer opens for a linked conversation
  useEffect(() => {
    const convId = deal?.conversationId;
    if (!deal || !convId) {
      setIsLoadingChat(false);
      return;
    }

    let cancelled = false;
    if (onLoadConversationMessages) {
      setIsLoadingChat(true);
      Promise.resolve(onLoadConversationMessages(convId))
        .catch(() => {
          // Best-effort preview load
        })
        .finally(() => {
          if (!cancelled) setIsLoadingChat(false);
        });
    }
    if (onRefreshWindow) {
      void Promise.resolve(
        onRefreshWindow(convId, {
          channelId: deal.channelId,
          accountId: deal.accountId,
        })
      ).catch(() => {});
    }

    return () => {
      cancelled = true;
    };
  }, [deal?.id, deal?.conversationId]);

  const visibleMessages = useMemo(() => {
    const filtered = conversationMessages.filter((m) => m.senderType !== 'system');
    return filtered.slice(-40);
  }, [conversationMessages]);

  // Auto-scroll preview to latest message
  useEffect(() => {
    if (!chatScrollRef.current) return;
    chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
  }, [deal?.conversationId, visibleMessages.length, isChatExpanded]);

  const effectiveNowMs =
    currentTimeMs ?? Date.now() + (windowSnapshot?.serverNowOffsetMs ?? 0);

  const channelClassification = windowSnapshot
    ? windowSnapshot.channelClassification
    : classifyWhatsAppChannel(channel, deal?.channelType);

  const isOfficialWindowApplicable = channelClassification === 'meta_official';
  const latestEligibleFromMessages = useMemo(
    () =>
      isOfficialWindowApplicable && windowSnapshot?.source !== 'rpc'
        ? getLatestEligibleInteractionMs(conversationMessages, effectiveNowMs)
        : null,
    [isOfficialWindowApplicable, windowSnapshot?.source, conversationMessages, effectiveNowMs]
  );

  const windowState = useMemo(() => {
    const lastInteraction =
      windowSnapshot?.source === 'rpc' || windowSnapshot?.source === 'realtime'
        ? windowSnapshot.lastInteractionAtMs
        : latestEligibleFromMessages;
    return calculateWhatsAppWindowState({
      isApplicable: isOfficialWindowApplicable,
      channelClassification,
      lastInteractionAtMs: lastInteraction,
      expiresAtMs:
        windowSnapshot &&
        (windowSnapshot.source === 'rpc' || windowSnapshot.source === 'realtime')
          ? windowSnapshot.expiresAtMs
          : undefined,
      nowMs: effectiveNowMs,
      isLoading: isWindowLoading && windowSnapshot === undefined,
    });
  }, [
    isOfficialWindowApplicable,
    channelClassification,
    windowSnapshot,
    latestEligibleFromMessages,
    effectiveNowMs,
    isWindowLoading,
  ]);

  if (!deal) return null;

  const accountAgents = agents.filter((a) => a.accountId === deal.accountId);
  const currentStage = stages.find((s) => s.id === deal.stageId);
  const isChannelUnknownBlocked =
    Boolean(deal.conversationId) &&
    windowSnapshot !== undefined &&
    windowSnapshot.channelClassification === 'unknown';
  const isQuickSendBlocked =
    isChannelUnknownBlocked || (isOfficialWindowApplicable && windowState.isExpired);

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSaveFeedback(null);

    const parsedValue = parseFloat(dealValueInput.replace(',', '.'));
    const chosenAgent =
      accountAgents.find((a) => (a.userId || a.id) === assignedAgentId) || null;

    setIsSavingDeal(true);
    const res = await onUpdateDeal(deal.id, {
      title: title.trim(),
      dealValue: Number.isFinite(parsedValue) && parsedValue >= 0 ? parsedValue : 0,
      assignedAgentId: chosenAgent ? chosenAgent.userId || chosenAgent.id : null,
      assignedAgentName: chosenAgent ? chosenAgent.name : null,
      expectedCloseDate: expectedCloseDate || null,
      ...(deal.status === 'lost' ? { lossReason: lossReason.trim() || null } : {}),
    });
    setIsSavingDeal(false);

    if (!res.success) {
      setErrorMsg(res.error || 'Erro ao atualizar oportunidade.');
      return;
    }
    setSaveFeedback('Alterações salvas');
    setTimeout(() => setSaveFeedback(null), 2500);
  };

  const handleSendQuickMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!deal.conversationId || !onSendMessage) return;
    const text = quickMsgInput.trim();
    if (!text || isSendingQuickMsg || isQuickSendBlocked) return;

    setQuickMsgError(null);
    setQuickMsgFeedback(null);
    setIsSendingQuickMsg(true);

    try {
      const res = await onSendMessage(deal.conversationId, text, 'text');
      if (res && (res.blocked || res.ok === false)) {
        setQuickMsgError(res.error || 'Não foi possível enviar a mensagem.');
        return;
      }
      setQuickMsgInput('');
      setQuickMsgFeedback('Mensagem enviada');
      setTimeout(() => setQuickMsgFeedback(null), 2200);
    } catch (err: any) {
      setQuickMsgError(err?.message || 'Erro ao enviar mensagem.');
    } finally {
      setIsSendingQuickMsg(false);
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteInput.trim()) return;
    setErrorMsg(null);
    setIsSavingNote(true);

    const res = await addDealNote(
      deal.id,
      deal.accountId,
      deal.contactId,
      noteInput.trim()
    );
    setIsSavingNote(false);

    if (!res.success || !res.activity) {
      setErrorMsg(res.error || 'Não foi possível salvar a anotação.');
      return;
    }
    setActivities((prev) => [res.activity!, ...prev]);
    setNoteInput('');
  };

  const inputClass = `w-full px-3 py-2 rounded-lg text-xs border focus:outline-none focus:border-[#00a884] ${
    darkMode
      ? 'bg-[#111b21] border-[#2f3b43] text-[#e9edef]'
      : 'bg-[#f0f2f5] border-[#d1d7db] text-[#111b21]'
  }`;

  const labelClass = `block text-[11px] font-medium mb-1 ${
    darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'
  }`;

  const statusBadgeClass =
    deal.status === 'won'
      ? darkMode
        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : deal.status === 'lost'
      ? darkMode
        ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
        : 'bg-rose-50 text-rose-700 border-rose-200'
      : darkMode
      ? 'bg-[#00a884]/15 text-[#00a884] border-[#00a884]/30'
      : 'bg-teal-50 text-teal-700 border-teal-200';

  const windowBadgeClass =
    windowState.status === 'expired'
      ? darkMode
        ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
        : 'bg-rose-50 text-rose-700 border-rose-200'
      : windowState.status === 'warning'
      ? darkMode
        ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
        : 'bg-amber-50 text-amber-700 border-amber-200'
      : darkMode
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
      : 'bg-emerald-50 text-emerald-700 border-emerald-200';

  let lastDayKey = '';

  return (
    <div className="fixed inset-0 z-[60] flex justify-end bg-black/55 backdrop-blur-[1px]">
      <div className="flex-1" onClick={onClose} />
      <aside
        className={`w-full sm:w-[460px] h-full flex flex-col border-l shadow-2xl ${
          darkMode
            ? 'bg-[#111b21] border-[#222e35] text-[#e9edef]'
            : 'bg-white border-[#e9edef] text-[#111b21]'
        }`}
      >
        {/* Header */}
        <div
          className={`px-5 py-3.5 border-b flex items-center justify-between gap-3 shrink-0 ${
            darkMode ? 'bg-[#202c33] border-[#222e35]' : 'bg-[#f0f2f5] border-[#e9edef]'
          }`}
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${statusBadgeClass}`}
              >
                {getDealStatusLabel(deal.status)}
              </span>
              {currentStage && (
                <span className={`text-[11px] truncate ${darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'}`}>
                  {currentStage.name}
                </span>
              )}
            </div>
            <h2 className="font-semibold text-sm truncate mt-1" title={deal.title}>
              {deal.title}
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {deal.conversationId && (
              <button
                type="button"
                onClick={() => onOpenConversation(deal.conversationId!)}
                className="px-3 py-1.5 rounded-lg bg-[#00a884] hover:bg-[#02906f] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Abrir conversa</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                darkMode ? 'hover:bg-[#374248] text-[#aebac1]' : 'hover:bg-[#e2e6ea] text-[#54656f]'
              }`}
              title="Fechar painel"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {errorMsg && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                darkMode
                  ? 'bg-rose-950/35 border-rose-500/40 text-rose-200'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Contact Summary */}
          <section
            className={`p-3.5 rounded-xl border ${
              darkMode ? 'bg-[#202c33] border-[#2a3942]' : 'bg-[#f8fafb] border-[#e9edef]'
            }`}
          >
            <div className="flex items-center gap-3">
              <UserAvatar
                name={deal.contact?.name || 'Cliente'}
                avatarUrl={deal.contact?.avatarUrl}
                size="md"
              />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-sm truncate">
                  {deal.contact?.name || 'Contato vinculado'}
                </p>
                <div
                  className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] mt-1 ${
                    darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'
                  }`}
                >
                  {deal.contact?.phone && (
                    <span className="inline-flex items-center gap-1">
                      <Phone className="w-3 h-3" />
                      {deal.contact.phone}
                    </span>
                  )}
                  {deal.contact?.instagramUsername && (
                    <span className="inline-flex items-center gap-1">
                      <Instagram className="w-3 h-3" />@{deal.contact.instagramUsername.replace('@', '')}
                    </span>
                  )}
                  {deal.contact?.email && (
                    <span className="inline-flex items-center gap-1 truncate">
                      <Mail className="w-3 h-3" />
                      {deal.contact.email}
                    </span>
                  )}
                </div>
              </div>
            </div>
            {deal.channelName && (
              <div
                className={`mt-2.5 pt-2 border-t text-[11px] flex items-center justify-between ${
                  darkMode ? 'border-[#2a3942] text-[#aebac1]' : 'border-[#e9edef] text-[#54656f]'
                }`}
              >
                <span>Canal de origem</span>
                <span className="font-medium">{deal.channelName}</span>
              </div>
            )}
          </section>

          {/* Commercial Details Form */}
          <form
            onSubmit={handleSaveDetails}
            className={`p-4 rounded-xl border space-y-3.5 ${
              darkMode ? 'bg-[#202c33] border-[#2a3942]' : 'bg-white border-[#e9edef]'
            }`}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#00a884]">
                Dados da oportunidade
              </h3>
              <span className="text-xs font-bold tabular-nums">{formatBRL(deal.dealValue)}</span>
            </div>

            <div>
              <label className={labelClass}>Título</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className={inputClass}
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>Valor comercial (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={dealValueInput}
                  onChange={(e) => setDealValueInput(e.target.value)}
                  className={`${inputClass} tabular-nums`}
                />
              </div>

              <div>
                <label className={labelClass}>Etapa do funil</label>
                <select
                  value={deal.stageId}
                  disabled={isMoving}
                  onChange={(e) => {
                    const nextStage = stages.find((s) => s.id === e.target.value);
                    if (nextStage && nextStage.id !== deal.stageId) {
                      onRequestStageMove(deal, nextStage);
                    }
                  }}
                  className={inputClass}
                >
                  {stages.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>Responsável</label>
                <select
                  value={assignedAgentId}
                  onChange={(e) => setAssignedAgentId(e.target.value)}
                  className={inputClass}
                >
                  <option value="">Sem responsável</option>
                  {accountAgents.map((ag) => (
                    <option key={ag.id} value={ag.userId || ag.id}>
                      {ag.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className={labelClass}>Previsão de fechamento</label>
                <input
                  type="date"
                  value={expectedCloseDate}
                  onChange={(e) => setExpectedCloseDate(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>

            {deal.status === 'lost' && (
              <div>
                <label className={labelClass}>Motivo da perda</label>
                <input
                  type="text"
                  value={lossReason}
                  onChange={(e) => setLossReason(e.target.value)}
                  placeholder="Informe o motivo da perda..."
                  className={inputClass}
                />
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              {saveFeedback ? (
                <span className="text-xs text-[#00a884] font-medium inline-flex items-center gap-1">
                  <Check className="w-3.5 h-3.5" />
                  {saveFeedback}
                </span>
              ) : (
                <span />
              )}
              <button
                type="submit"
                disabled={isSavingDeal}
                className="px-3.5 py-1.5 rounded-lg bg-[#00a884] hover:bg-[#02906f] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
              >
                {isSavingDeal ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>Salvar alterações</span>
              </button>
            </div>
          </form>

          {/* Inline Conversation Preview & Quick Message (above Anotações Comerciais) */}
          <section
            id="crm-deal-conversation-preview"
            className={`p-4 rounded-xl border space-y-3 ${
              darkMode ? 'bg-[#202c33] border-[#2a3942]' : 'bg-white border-[#e9edef]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#00a884] min-w-0">
                <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Conversa do lead</span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {deal.conversationId && isOfficialWindowApplicable && windowState.status !== 'not_applicable' && (
                  <span
                    id="crm-deal-window-badge"
                    data-window-status={windowState.status}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border inline-flex items-center gap-1 ${windowBadgeClass}`}
                    title="Janela de atendimento de 24h da API Oficial do WhatsApp"
                  >
                    <Clock className="w-2.5 h-2.5" />
                    <span>{windowState.isLoading ? '...' : windowState.formattedRemaining}</span>
                  </span>
                )}
                {deal.conversationId && (
                  <button
                    type="button"
                    onClick={() => setIsChatExpanded((v) => !v)}
                    className={`p-1 rounded-md transition-colors cursor-pointer ${
                      darkMode
                        ? 'text-[#aebac1] hover:bg-[#2a3942]'
                        : 'text-[#54656f] hover:bg-[#f0f2f5]'
                    }`}
                    title={isChatExpanded ? 'Reduzir preview' : 'Expandir preview'}
                    aria-label={isChatExpanded ? 'Reduzir preview da conversa' : 'Expandir preview da conversa'}
                  >
                    {isChatExpanded ? (
                      <Minimize2 className="w-3.5 h-3.5" />
                    ) : (
                      <Maximize2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}
              </div>
            </div>

            {!deal.conversationId ? (
              <p className={`text-xs italic ${darkMode ? 'text-[#8696a0]' : 'text-[#667781]'}`}>
                Nenhuma conversa vinculada a esta oportunidade.
              </p>
            ) : (
              <>
                {/* Message Preview Feed */}
                <div
                  ref={chatScrollRef}
                  className={`rounded-xl border overflow-y-auto px-2.5 py-2.5 space-y-1.5 transition-all ${
                    isChatExpanded ? 'max-h-96 min-h-[220px]' : 'max-h-56 min-h-[120px]'
                  } ${
                    darkMode
                      ? 'bg-[#0b141a] border-[#2a3942]'
                      : 'bg-[#efeae2]/65 border-[#d1d7db]'
                  }`}
                >
                  {isLoadingChat && visibleMessages.length === 0 ? (
                    <div className="py-6 flex items-center justify-center gap-2 text-xs text-[#8696a0]">
                      <Loader2 className="w-4 h-4 animate-spin text-[#00a884]" />
                      <span>Carregando conversa...</span>
                    </div>
                  ) : visibleMessages.length === 0 ? (
                    <p
                      className={`py-6 text-center text-xs italic ${
                        darkMode ? 'text-[#8696a0]' : 'text-[#667781]'
                      }`}
                    >
                      Nenhuma mensagem registrada nesta conversa ainda.
                    </p>
                  ) : (
                    visibleMessages.map((msg) => {
                      const isIncoming = msg.senderType === 'contact' || msg.senderType === 'customer';
                      const { label: dayLabel, dayKey } = getChatDateSeparatorLabel(
                        msg.createdAt || msg.timestamp
                      );
                      const showDaySeparator = dayKey !== lastDayKey;
                      lastDayKey = dayKey;

                      const senderTag =
                        msg.senderType === 'ai'
                          ? 'IA'
                          : msg.senderType === 'coexistence_mobile'
                          ? 'Celular'
                          : msg.senderType === 'agent'
                          ? 'Atendente'
                          : null;

                      const isImage =
                        msg.contentType === 'image' && isSafePreviewImageUrl(msg.mediaUrl);
                      const hasNonTextMedia =
                        msg.contentType && msg.contentType !== 'text' && !isImage;
                      const formattedPreview = hasNonTextMedia
                        ? formatCRMMessagePreviewText(msg.content, msg.contentType)
                        : msg.content;

                      return (
                        <React.Fragment key={msg.id}>
                          {showDaySeparator && (
                            <div className="flex justify-center my-1.5">
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-medium ${
                                  darkMode
                                    ? 'bg-[#182229] text-[#8696a0]'
                                    : 'bg-white/90 text-[#54656f]'
                                }`}
                              >
                                {dayLabel}
                              </span>
                            </div>
                          )}
                          <div className={`flex ${isIncoming ? 'justify-start' : 'justify-end'}`}>
                            <div
                              className={`max-w-[86%] rounded-lg px-2.5 py-1.5 text-xs shadow-xs ${
                                isIncoming
                                  ? darkMode
                                    ? 'bg-[#202c33] text-[#e9edef]'
                                    : 'bg-white text-[#111b21]'
                                  : darkMode
                                  ? 'bg-[#005c4b] text-[#e9edef]'
                                  : 'bg-[#d9fdd3] text-[#111b21]'
                              }`}
                            >
                              {!isIncoming && senderTag && (
                                <span
                                  className={`block text-[9px] font-semibold mb-0.5 ${
                                    darkMode ? 'text-emerald-200/80' : 'text-[#008f6f]'
                                  }`}
                                >
                                  {senderTag}
                                </span>
                              )}
                              {isImage && (
                                <img
                                  src={msg.mediaUrl}
                                  alt="Mídia enviada"
                                  className="rounded-md max-h-32 w-auto object-cover mb-1"
                                  loading="lazy"
                                />
                              )}
                              {(!isImage || (msg.content && !/^https?:\/\//i.test(msg.content.trim()))) && (
                                <div className="whitespace-pre-wrap break-words leading-snug">
                                  {hasNonTextMedia ? (
                                    <span>{formattedPreview}</span>
                                  ) : (
                                    <WhatsAppFormattedText text={formattedPreview || ''} />
                                  )}
                                </div>
                              )}
                              <div
                                className={`text-[9px] text-right mt-0.5 tabular-nums ${
                                  darkMode ? 'text-[#aebac1]/75' : 'text-[#667781]'
                                }`}
                              >
                                {formatSaoPauloTime(msg.createdAt || msg.timestamp)}
                              </div>
                            </div>
                          </div>
                        </React.Fragment>
                      );
                    })
                  )}
                </div>

                {/* Window Expired / Unknown Warning */}
                {isQuickSendBlocked && (
                  <div
                    id="crm-deal-window-blocked-banner"
                    className={`p-2.5 rounded-lg border text-[11px] flex items-start gap-2 ${
                      isChannelUnknownBlocked
                        ? darkMode
                          ? 'bg-amber-950/35 border-amber-500/40 text-amber-200'
                          : 'bg-amber-50 border-amber-200 text-amber-800'
                        : darkMode
                        ? 'bg-rose-950/35 border-rose-500/40 text-rose-200'
                        : 'bg-rose-50 border-rose-200 text-rose-800'
                    }`}
                  >
                    <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>
                      {isChannelUnknownBlocked
                        ? WHATSAPP_CHANNEL_UNKNOWN_MESSAGE
                        : WHATSAPP_WINDOW_EXPIRED_MESSAGE}
                    </span>
                  </div>
                )}

                {quickMsgError && (
                  <div
                    className={`p-2 rounded-lg border text-[11px] flex items-center gap-1.5 ${
                      darkMode
                        ? 'bg-rose-950/35 border-rose-500/40 text-rose-200'
                        : 'bg-rose-50 border-rose-200 text-rose-800'
                    }`}
                  >
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-500" />
                    <span>{quickMsgError}</span>
                  </div>
                )}

                {/* Quick Message Composer */}
                {onSendMessage && (
                  <form onSubmit={handleSendQuickMessage} className="space-y-2">
                    <div className="flex items-end gap-2">
                      <textarea
                        id="crm-quick-message-input"
                        rows={2}
                        value={quickMsgInput}
                        disabled={isQuickSendBlocked || isSendingQuickMsg}
                        onChange={(e) => setQuickMsgInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            void handleSendQuickMessage();
                          }
                        }}
                        placeholder={
                          isQuickSendBlocked
                            ? 'Envio bloqueado para este canal/janela.'
                            : 'Enviar mensagem rápida para o cliente...'
                        }
                        className={`${inputClass} resize-none flex-1 disabled:opacity-60`}
                      />
                      <button
                        id="crm-quick-message-send"
                        type="submit"
                        disabled={
                          isQuickSendBlocked || isSendingQuickMsg || !quickMsgInput.trim()
                        }
                        className="px-3 py-2 rounded-lg bg-[#00a884] hover:bg-[#02906f] text-white text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer disabled:opacity-50 shrink-0 h-[38px]"
                        title="Enviar mensagem rápida"
                        aria-label="Enviar mensagem rápida"
                      >
                        {isSendingQuickMsg ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                    <div className="flex items-center justify-between text-[10px]">
                      {quickMsgFeedback ? (
                        <span className="text-[#00a884] font-medium inline-flex items-center gap-1">
                          <Check className="w-3 h-3" />
                          {quickMsgFeedback}
                        </span>
                      ) : (
                        <span className={darkMode ? 'text-[#8696a0]' : 'text-[#667781]'}>
                          Enter para enviar · Shift+Enter quebra linha
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenConversation(deal.conversationId!)}
                        className="text-[#00a884] hover:underline font-medium cursor-pointer"
                      >
                        Abrir conversa completa
                      </button>
                    </div>
                  </form>
                )}
              </>
            )}
          </section>

          {/* Commercial Notes (crm_activities) */}
          <section
            className={`p-4 rounded-xl border space-y-3 ${
              darkMode ? 'bg-[#202c33] border-[#2a3942]' : 'bg-white border-[#e9edef]'
            }`}
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#00a884]">
              <StickyNote className="w-3.5 h-3.5" />
              <span>Anotações comerciais</span>
            </div>

            <form onSubmit={handleAddNote} className="space-y-2">
              <textarea
                rows={2}
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Registrar observação, negociação ou próximo passo..."
                className={`${inputClass} resize-none`}
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={isSavingNote || !noteInput.trim()}
                  className="px-3 py-1.5 rounded-lg bg-[#00a884] hover:bg-[#02906f] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isSavingNote ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>Adicionar nota</span>
                </button>
              </div>
            </form>

            {isLoadingDetails ? (
              <div className="py-3 text-xs text-[#8696a0] flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#00a884]" />
                <span>Carregando anotações...</span>
              </div>
            ) : activities.length === 0 ? (
              <p className={`text-xs italic ${darkMode ? 'text-[#8696a0]' : 'text-[#667781]'}`}>
                Nenhuma anotação registrada nesta oportunidade.
              </p>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-0.5">
                {activities.map((act) => (
                  <div
                    key={act.id}
                    className={`p-2.5 rounded-lg border text-xs ${
                      darkMode ? 'bg-[#111b21] border-[#2a3942]' : 'bg-[#f8fafb] border-[#e9edef]'
                    }`}
                  >
                    <p className="whitespace-pre-wrap leading-relaxed">{act.description}</p>
                    <div
                      className={`mt-1.5 flex items-center justify-between text-[10px] ${
                        darkMode ? 'text-[#8696a0]' : 'text-[#667781]'
                      }`}
                    >
                      <span>{act.authorName || 'Anotação'}</span>
                      <span>{formatSaoPauloFull(act.createdAt)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Read-only Stage Movement History (crm_stage_history) */}
          <section
            className={`p-4 rounded-xl border space-y-3 ${
              darkMode ? 'bg-[#202c33] border-[#2a3942]' : 'bg-white border-[#e9edef]'
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#00a884]">
                <History className="w-3.5 h-3.5" />
                <span>Histórico de movimentações</span>
              </div>
              <span className={`text-[10px] ${darkMode ? 'text-[#8696a0]' : 'text-[#667781]'}`}>
                Somente leitura
              </span>
            </div>

            {isLoadingDetails ? (
              <div className="py-3 text-xs text-[#8696a0] flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#00a884]" />
                <span>Carregando histórico...</span>
              </div>
            ) : history.length === 0 ? (
              <p className={`text-xs italic ${darkMode ? 'text-[#8696a0]' : 'text-[#667781]'}`}>
                Nenhuma mudança de etapa registrada ainda.
              </p>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-0.5">
                {history.map((item) => (
                  <div
                    key={item.id}
                    className={`p-2.5 rounded-lg border text-xs ${
                      darkMode ? 'bg-[#111b21] border-[#2a3942]' : 'bg-[#f8fafb] border-[#e9edef]'
                    }`}
                  >
                    <div className="font-medium leading-snug">
                      {item.fromStageName ? (
                        <span>
                          {item.fromStageName} → <span className="text-[#00a884]">{item.toStageName || 'Nova etapa'}</span>
                        </span>
                      ) : (
                        <span>
                          Criada em <span className="text-[#00a884]">{item.toStageName || 'Etapa inicial'}</span>
                        </span>
                      )}
                    </div>
                    <div
                      className={`mt-1 flex items-center justify-between text-[10px] ${
                        darkMode ? 'text-[#8696a0]' : 'text-[#667781]'
                      }`}
                    >
                      <span>{item.changedByName || ''}</span>
                      <span>{formatSaoPauloFull(item.createdAt)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </aside>
    </div>
  );
};
