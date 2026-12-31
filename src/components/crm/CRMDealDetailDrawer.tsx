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
  Plus,
  Minus,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ArrowRight,
  SlidersHorizontal,
  Mic,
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
import { AudioPlayer } from '../AudioPlayer';
import { AudioRecorderBar } from '../AudioRecorderBar';
import { useAudioRecorder, RecordedAudio } from '../../hooks/useAudioRecorder';
import {
  formatAudioSeconds,
  isAudioMessageRecord,
  uploadAudioToPrivateStorage,
} from '../../utils/audioMedia';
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
  getNextWindowTickDelayMs,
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
  onLoadConversationMessages?: (
    conversationId: string,
    options?: { ifMissing?: boolean; minFreshMs?: number }
  ) => void | Promise<void>;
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
  ) =>
    | void
    | Promise<
        | {
            ok?: boolean;
            blocked?: boolean;
            reason?: string;
            error?: string;
            status?: string;
            messageId?: string;
            pending?: boolean;
            uncertain?: boolean;
          }
        | void
      >;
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

  // Collapsible layout state — prioritize conversation space by default
  const [isDetailsExpanded, setIsDetailsExpanded] = useState(false);
  const [isNotesExpanded, setIsNotesExpanded] = useState(false);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);

  // Conversation preview & quick message state
  const [isLoadingChat, setIsLoadingChat] = useState(false);
  const [isChatExpanded, setIsChatExpanded] = useState(false);
  const [quickMsgInput, setQuickMsgInput] = useState('');
  const [isSendingQuickMsg, setIsSendingQuickMsg] = useState(false);
  const [quickMsgError, setQuickMsgError] = useState<string | null>(null);
  const [quickMsgFeedback, setQuickMsgFeedback] = useState<string | null>(null);
  const [windowNowMs, setWindowNowMs] = useState<number>(() => currentTimeMs ?? Date.now());
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const noteInputRef = useRef<HTMLTextAreaElement | null>(null);
  const audioRecorder = useAudioRecorder(deal?.conversationId || null);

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

  // Reset UI drafts and collapsed panels when switching deals
  useEffect(() => {
    setQuickMsgInput('');
    setQuickMsgError(null);
    setQuickMsgFeedback(null);
    setIsDetailsExpanded(false);
    setIsNotesExpanded(false);
    setIsHistoryModalOpen(false);
  }, [deal?.id]);

  // Close history modal on Escape key without dismissing the drawer
  useEffect(() => {
    if (!isHistoryModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setIsHistoryModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isHistoryModalOpen]);

  // Focus note input when user expands Anotações comerciais
  useEffect(() => {
    if (isNotesExpanded && noteInputRef.current) {
      noteInputRef.current.focus();
    }
  }, [isNotesExpanded]);

  // Load conversation preview messages & 24h window when drawer opens for a linked conversation
  useEffect(() => {
    const convId = deal?.conversationId;
    if (!deal || !convId) {
      setIsLoadingChat(false);
      return;
    }

    let cancelled = false;
    if (onLoadConversationMessages) {
      const hasCachedMsgs = conversationMessages.length > 0;
      if (!hasCachedMsgs) setIsLoadingChat(true);
      Promise.resolve(onLoadConversationMessages(convId, { minFreshMs: 60_000 }))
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
    return filtered.slice(-60);
  }, [conversationMessages]);

  // Chronological order (oldest -> newest) for the Movement History modal
  const chronologicalHistory = useMemo(() => {
    return [...history].sort((a, b) => {
      const tA = a.createdAt ? Date.parse(a.createdAt) : 0;
      const tB = b.createdAt ? Date.parse(b.createdAt) : 0;
      const safeA = Number.isFinite(tA) ? tA : 0;
      const safeB = Number.isFinite(tB) ? tB : 0;
      if (safeA !== safeB) return safeA - safeB;
      return (a.id || '').localeCompare(b.id || '');
    });
  }, [history]);

  // Auto-scroll preview to latest message
  useEffect(() => {
    if (!chatScrollRef.current) return;
    chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
  }, [deal?.conversationId, visibleMessages.length, isChatExpanded, isDetailsExpanded, isNotesExpanded]);

  const effectiveNowMs =
    currentTimeMs ?? windowNowMs + (windowSnapshot?.serverNowOffsetMs ?? 0);

  const channelClassification = windowSnapshot
    ? windowSnapshot.channelClassification
    : classifyWhatsAppChannel(channel, deal?.channelType);

  const isOfficialWindowApplicable = channelClassification === 'meta_official';
  const latestEligibleFromMessages = useMemo(
    () =>
      isOfficialWindowApplicable &&
      windowSnapshot?.source !== 'rpc' &&
      windowSnapshot?.source !== 'realtime'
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

  // Atualiza localmente apenas no próximo minuto completo / transição de 2h / expiração exata
  useEffect(() => {
    if (currentTimeMs !== undefined) return;
    if (!isOfficialWindowApplicable || !deal?.conversationId) return;
    const delayMs = getNextWindowTickDelayMs(windowState);
    if (delayMs === null) return;
    const timer = window.setTimeout(() => {
      setWindowNowMs(Date.now());
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [
    currentTimeMs,
    isOfficialWindowApplicable,
    deal?.conversationId,
    windowState.status,
    windowState.expiresAtMs,
    windowState.isExpired,
    windowState.isLoading,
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

  const handleStartQuickAudioRecording = async () => {
    if (!deal.conversationId || !onSendMessage) return;
    if (isQuickSendBlocked) return;
    setQuickMsgError(null);
    setQuickMsgFeedback(null);
    await audioRecorder.startRecording();
  };

  const handleSendQuickRecordedAudio = async (recorded: RecordedAudio) => {
    if (!deal.conversationId || !onSendMessage) return;
    if (isQuickSendBlocked) {
      audioRecorder.cancelRecording();
      setQuickMsgError(
        isChannelUnknownBlocked
          ? WHATSAPP_CHANNEL_UNKNOWN_MESSAGE
          : WHATSAPP_WINDOW_EXPIRED_MESSAGE
      );
      return;
    }

    audioRecorder.setUploading(true);
    audioRecorder.setUploadError(null);

    const uploadRes = await uploadAudioToPrivateStorage({
      blob: recorded.blob,
      accountId: deal.accountId,
      conversationId: deal.conversationId,
      mimeType: recorded.mimeType,
      fileName: recorded.fileName,
      durationSeconds: recorded.durationSeconds,
    });

    if (!uploadRes.ok || !uploadRes.asset) {
      audioRecorder.setUploadError(
        uploadRes.error || 'Falha ao enviar áudio para o armazenamento seguro.'
      );
      return;
    }

    const asset = uploadRes.asset;
    try {
      const res = await onSendMessage(
        deal.conversationId,
        `Mensagem de voz (${asset.durationFormatted || formatAudioSeconds(recorded.durationSeconds)})`,
        'audio',
        asset.temporaryUrl,
        {
          messageId: asset.messageId,
          fileName: asset.fileName,
          fileSize: recorded.sizeFormatted,
          sizeBytes: asset.sizeBytes,
          mimeType: asset.mimeType,
          durationSeconds: asset.durationSeconds,
          audioDuration: asset.durationFormatted,
          storageProvider: asset.storageProvider,
          storageBucket: asset.storageBucket,
          storagePath: asset.storagePath,
          isVoiceNote: true,
        }
      );

      if (res && (res.blocked || res.ok === false)) {
        audioRecorder.setUploadError(
          res.error || 'Não foi possível enviar o áudio pelo canal.'
        );
        return;
      }

      audioRecorder.cancelRecording();
      setQuickMsgFeedback(
        res && res.uncertain
          ? 'Envio em processamento. Aguardando confirmação do servidor.'
          : 'Áudio enviado'
      );
      setTimeout(() => setQuickMsgFeedback(null), res && res.uncertain ? 4000 : 2200);
    } catch (err: any) {
      audioRecorder.setUploadError(err?.message || 'Erro ao enviar áudio.');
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

  const contactMetaParts = [
    deal.contact?.phone || null,
    deal.contact?.instagramUsername
      ? `@${deal.contact.instagramUsername.replace('@', '')}`
      : null,
    deal.channelName || null,
  ].filter(Boolean) as string[];

  const latestHistoryItem =
    chronologicalHistory.length > 0
      ? chronologicalHistory[chronologicalHistory.length - 1]
      : null;

  let lastDayKey = '';

  return (
    <div className="fixed inset-0 z-[60] flex justify-end bg-black/55 backdrop-blur-[1px]">
      <div className="flex-1" onClick={onClose} />
      <aside
        className={`w-full ${
          isChatExpanded ? 'sm:w-[620px]' : 'sm:w-[480px]'
        } h-full flex flex-col overflow-hidden border-l shadow-2xl transition-[width] duration-200 ${
          darkMode
            ? 'bg-[#111b21] border-[#222e35] text-[#e9edef]'
            : 'bg-white border-[#e9edef] text-[#111b21]'
        }`}
      >
        {/* Compact Header */}
        <header
          className={`px-4 py-2.5 border-b flex items-center justify-between gap-2.5 shrink-0 ${
            darkMode ? 'bg-[#202c33] border-[#222e35]' : 'bg-[#f0f2f5] border-[#e9edef]'
          }`}
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border shrink-0 ${statusBadgeClass}`}
              >
                {getDealStatusLabel(deal.status)}
              </span>
              {currentStage && (
                <span
                  className={`inline-flex items-center gap-1.5 text-[11px] truncate ${
                    darkMode ? 'text-[#aebac1]' : 'text-[#54656f]'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: currentStage.color || '#00a884' }}
                  />
                  <span className="truncate">{currentStage.name}</span>
                </span>
              )}
              <span className="text-[11px] font-bold text-[#00a884] tabular-nums shrink-0 ml-auto hidden sm:inline">
                {formatBRL(deal.dealValue)}
              </span>
            </div>
            <h2 className="font-semibold text-[13px] truncate mt-0.5" title={deal.title}>
              {deal.title}
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {deal.conversationId && (
              <button
                type="button"
                onClick={() => onOpenConversation(deal.conversationId!)}
                className="px-2.5 py-1.5 rounded-lg bg-[#00a884] hover:bg-[#02906f] text-white text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span className="hidden xs:inline sm:inline">Abrir conversa</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                darkMode ? 'hover:bg-[#374248] text-[#aebac1]' : 'hover:bg-[#e2e6ea] text-[#54656f]'
              }`}
              title="Fechar painel"
              aria-label="Fechar painel"
            >
              <X className="w-4.5 h-4.5" />
            </button>
          </div>
        </header>

        {/* Compact Error Feedback */}
        {errorMsg && (
          <div
            className={`mx-3 mt-2 px-3 py-2 rounded-lg border text-xs flex items-center gap-2 shrink-0 ${
              darkMode
                ? 'bg-rose-950/35 border-rose-500/40 text-rose-200'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
            <span className="flex-1 min-w-0">{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="opacity-70 hover:opacity-100 cursor-pointer"
              aria-label="Fechar aviso"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Compact Contact Summary & Collapsible Opportunity Details */}
        <section
          className={`px-3.5 py-2 border-b shrink-0 ${
            darkMode ? 'bg-[#182229] border-[#222e35]' : 'bg-[#f8fafb] border-[#e9edef]'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <UserAvatar
              name={deal.contact?.name || 'Cliente'}
              avatarUrl={deal.contact?.avatarUrl}
              size="sm"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-[12.5px] truncate">
                  {deal.contact?.name || 'Contato vinculado'}
                </p>
                <span className="text-[11px] font-bold text-[#00a884] tabular-nums shrink-0 sm:hidden">
                  {formatBRL(deal.dealValue)}
                </span>
              </div>
              <div
                className={`flex items-center gap-x-2 text-[10.5px] truncate ${
                  darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'
                }`}
                title={contactMetaParts.join(' · ')}
              >
                {deal.contact?.phone && (
                  <span className="inline-flex items-center gap-0.5 shrink-0">
                    <Phone className="w-2.5 h-2.5" />
                    {deal.contact.phone}
                  </span>
                )}
                {!deal.contact?.phone && deal.contact?.instagramUsername && (
                  <span className="inline-flex items-center gap-0.5 shrink-0">
                    <Instagram className="w-2.5 h-2.5" />@
                    {deal.contact.instagramUsername.replace('@', '')}
                  </span>
                )}
                {!deal.contact?.phone &&
                  !deal.contact?.instagramUsername &&
                  deal.contact?.email && (
                    <span className="inline-flex items-center gap-0.5 truncate">
                      <Mail className="w-2.5 h-2.5 shrink-0" />
                      <span className="truncate">{deal.contact.email}</span>
                    </span>
                  )}
                {deal.channelName && (
                  <span className="truncate opacity-90">· {deal.channelName}</span>
                )}
              </div>
            </div>

            <button
              id="crm-deal-details-toggle"
              type="button"
              onClick={() => setIsDetailsExpanded((v) => !v)}
              aria-expanded={isDetailsExpanded}
              aria-controls="crm-deal-details-form"
              className={`px-2 py-1.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 shrink-0 transition-colors cursor-pointer ${
                isDetailsExpanded
                  ? darkMode
                    ? 'bg-[#00a884]/15 border-[#00a884]/40 text-[#00a884]'
                    : 'bg-teal-50 border-teal-200 text-teal-700'
                  : darkMode
                  ? 'bg-[#202c33] border-[#2a3942] text-[#aebac1] hover:text-[#e9edef]'
                  : 'bg-white border-[#d1d7db] text-[#54656f] hover:text-[#111b21]'
              }`}
              title="Ver ou editar dados da oportunidade"
            >
              <SlidersHorizontal className="w-3 h-3" />
              <span>Dados</span>
              {isDetailsExpanded ? (
                <ChevronUp className="w-3 h-3" />
              ) : (
                <ChevronDown className="w-3 h-3" />
              )}
            </button>
          </div>

          {/* Expanded Opportunity Edit Form */}
          {isDetailsExpanded && (
            <form
              id="crm-deal-details-form"
              onSubmit={handleSaveDetails}
              className={`mt-2.5 pt-2.5 border-t space-y-2.5 max-h-[38vh] overflow-y-auto pr-0.5 ${
                darkMode ? 'border-[#2a3942]' : 'border-[#e9edef]'
              }`}
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px]">
                {deal.contact?.instagramUsername && (
                  <span className={`inline-flex items-center gap-1 ${darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'}`}>
                    <Instagram className="w-3 h-3" />@
                    {deal.contact.instagramUsername.replace('@', '')}
                  </span>
                )}
                {deal.contact?.email && (
                  <span className={`inline-flex items-center gap-1 truncate ${darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'}`}>
                    <Mail className="w-3 h-3 shrink-0" />
                    <span className="truncate">{deal.contact.email}</span>
                  </span>
                )}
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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

              <div className="flex items-center justify-between pt-0.5">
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
                  className="px-3 py-1.5 rounded-lg bg-[#00a884] hover:bg-[#02906f] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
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
          )}
        </section>

        {/* PRIMARY AREA: Conversation Preview & Quick Message (takes all remaining vertical height) */}
        <section
          id="crm-deal-conversation-preview"
          className={`flex-1 min-h-0 flex flex-col ${
            darkMode ? 'bg-[#111b21]' : 'bg-white'
          }`}
        >
          {/* Conversation Toolbar */}
          <div
            className={`px-3.5 py-2 border-b flex items-center justify-between gap-2 shrink-0 ${
              darkMode ? 'bg-[#202c33]/70 border-[#222e35]' : 'bg-[#f8fafb] border-[#e9edef]'
            }`}
          >
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#00a884] min-w-0">
              <MessageSquare className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Conversa do lead</span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {deal.conversationId &&
                isOfficialWindowApplicable &&
                windowState.status !== 'not_applicable' && (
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
                  className={`hidden sm:inline-flex p-1 rounded-md transition-colors cursor-pointer ${
                    darkMode
                      ? 'text-[#aebac1] hover:bg-[#2a3942]'
                      : 'text-[#54656f] hover:bg-[#e9edef]'
                  }`}
                  title={isChatExpanded ? 'Reduzir largura do painel' : 'Ampliar largura do painel'}
                  aria-label={isChatExpanded ? 'Reduzir largura do painel' : 'Ampliar largura do painel'}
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
            <div className="flex-1 flex items-center justify-center p-6">
              <p className={`text-xs italic text-center ${darkMode ? 'text-[#8696a0]' : 'text-[#667781]'}`}>
                Nenhuma conversa vinculada a esta oportunidade.
              </p>
            </div>
          ) : (
            <>
              {/* Full-height Scrollable Message Feed */}
              <div
                ref={chatScrollRef}
                className={`flex-1 min-h-0 overflow-y-auto px-3 py-3 space-y-1.5 ${
                  darkMode ? 'bg-[#0b141a]' : 'bg-[#efeae2]/65'
                }`}
              >
                {isLoadingChat && visibleMessages.length === 0 ? (
                  <div className="h-full flex items-center justify-center gap-2 text-xs text-[#8696a0]">
                    <Loader2 className="w-4 h-4 animate-spin text-[#00a884]" />
                    <span>Carregando conversa...</span>
                  </div>
                ) : visibleMessages.length === 0 ? (
                  <div className="h-full flex items-center justify-center">
                    <p
                      className={`text-center text-xs italic ${
                        darkMode ? 'text-[#8696a0]' : 'text-[#667781]'
                      }`}
                    >
                      Nenhuma mensagem registrada nesta conversa ainda.
                    </p>
                  </div>
                ) : (
                  visibleMessages.map((msg) => {
                    const isIncoming =
                      msg.senderType === 'contact' || msg.senderType === 'customer';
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

                    const isAudio = isAudioMessageRecord({
                      contentType: msg.contentType,
                      mediaUrl: msg.mediaUrl,
                      content: msg.content,
                      metadata: msg.metadata,
                    });
                    const isImage =
                      !isAudio &&
                      msg.contentType === 'image' &&
                      isSafePreviewImageUrl(msg.mediaUrl);
                    const hasNonTextMedia =
                      !isAudio &&
                      msg.contentType &&
                      msg.contentType !== 'text' &&
                      !isImage;
                    const formattedPreview = hasNonTextMedia
                      ? formatCRMMessagePreviewText(msg.content, msg.contentType)
                      : msg.content;
                    const effectiveAudioUrl = String(
                      msg.mediaUrl ||
                        msg.metadata?.mediaUrl ||
                        msg.metadata?.media_url ||
                        msg.metadata?.audioUrl ||
                        ''
                    ).trim();

                    return (
                      <React.Fragment key={msg.id}>
                        {showDaySeparator && (
                          <div className="flex justify-center my-2">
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
                            className={`max-w-[85%] rounded-lg px-2.5 py-1.5 text-xs shadow-xs ${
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
                            {isAudio ? (
                              <AudioPlayer
                                src={effectiveAudioUrl}
                                duration={
                                  msg.mediaDuration ||
                                  msg.metadata?.audioDuration ||
                                  msg.metadata?.durationFormatted ||
                                  ''
                                }
                                senderType={msg.senderType}
                                isMe={!isIncoming}
                                darkMode={darkMode}
                                messageId={msg.id}
                                storageProvider={
                                  msg.metadata?.storageProvider ||
                                  msg.metadata?.storage_provider ||
                                  null
                                }
                                storageBucket={
                                  msg.metadata?.storageBucket ||
                                  msg.metadata?.storage_bucket ||
                                  null
                                }
                                storagePath={
                                  msg.metadata?.storagePath ||
                                  msg.metadata?.storage_path ||
                                  null
                                }
                                compact
                              />
                            ) : (
                              <>
                                {isImage && (
                                  <img
                                    src={msg.mediaUrl}
                                    alt="Mídia enviada"
                                    className="rounded-md max-h-44 w-auto object-cover mb-1"
                                    loading="lazy"
                                  />
                                )}
                                {(!isImage ||
                                  (msg.content && !/^https?:\/\//i.test(msg.content.trim()))) && (
                                  <div className="whitespace-pre-wrap break-words leading-snug">
                                    {hasNonTextMedia ? (
                                      <span>{formattedPreview}</span>
                                    ) : (
                                      <WhatsAppFormattedText text={formattedPreview || ''} />
                                    )}
                                  </div>
                                )}
                              </>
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

              {/* Pinned Bottom Composer & Window Alerts */}
              <div
                className={`px-3 py-2 border-t space-y-1.5 shrink-0 ${
                  darkMode ? 'bg-[#202c33] border-[#222e35]' : 'bg-[#f0f2f5] border-[#e9edef]'
                }`}
              >
                {isQuickSendBlocked && (
                  <div
                    id="crm-deal-window-blocked-banner"
                    className={`p-2 rounded-lg border text-[11px] flex items-start gap-2 ${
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

                {onSendMessage && audioRecorder.isActive ? (
                  <AudioRecorderBar
                    recorder={audioRecorder}
                    darkMode={darkMode}
                    compact
                    disabled={isQuickSendBlocked}
                    onSend={handleSendQuickRecordedAudio}
                  />
                ) : (
                  onSendMessage && (
                    <form onSubmit={handleSendQuickMessage} className="space-y-1">
                      <div className="flex items-end gap-2">
                        <textarea
                          id="crm-quick-message-input"
                          rows={1}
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
                              : 'Enviar mensagem rápida...'
                          }
                          className={`${inputClass} resize-none flex-1 min-h-[38px] max-h-24 disabled:opacity-60`}
                        />
                        {quickMsgInput.trim() || isQuickSendBlocked ? (
                          <button
                            id="crm-quick-message-send"
                            type="submit"
                            disabled={
                              isQuickSendBlocked || isSendingQuickMsg || !quickMsgInput.trim()
                            }
                            className="px-3 py-2 rounded-lg bg-[#00a884] hover:bg-[#02906f] text-white text-xs font-semibold inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50 shrink-0 h-[38px]"
                            title="Enviar mensagem rápida"
                            aria-label="Enviar mensagem rápida"
                          >
                            {isSendingQuickMsg ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Send className="w-3.5 h-3.5" />
                            )}
                          </button>
                        ) : (
                          <button
                            id="crm-send-voice-note"
                            type="button"
                            onClick={() => void handleStartQuickAudioRecording()}
                            disabled={isQuickSendBlocked}
                            className={`px-2.5 py-2 rounded-lg border inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50 shrink-0 h-[38px] ${
                              darkMode
                                ? 'bg-[#111b21] border-[#2f3b43] text-[#aebac1] hover:text-white hover:bg-[#2a3942]'
                                : 'bg-white border-[#d1d7db] text-[#54656f] hover:text-[#111b21] hover:bg-[#e9edef]'
                            }`}
                            title="Gravar mensagem de áudio"
                            aria-label="Gravar mensagem de áudio"
                          >
                            <Mic className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                      <div className="flex items-center justify-between text-[10px] px-0.5">
                        {quickMsgFeedback ? (
                          <span className="text-[#00a884] font-medium inline-flex items-center gap-1">
                            <Check className="w-3 h-3" />
                            {quickMsgFeedback}
                          </span>
                        ) : (
                          <span className={darkMode ? 'text-[#8696a0]' : 'text-[#667781]'}>
                            Enter envia · Shift+Enter quebra linha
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
                  )
                )}
              </div>
            </>
          )}
        </section>

        {/* SECONDARY FOOTER: Compact Collapsible Notes + Clickable Movement History Line */}
        <div
          className={`shrink-0 border-t divide-y ${
            darkMode
              ? 'bg-[#182229] border-[#222e35] divide-[#222e35]'
              : 'bg-[#f8fafb] border-[#e9edef] divide-[#e9edef]'
          }`}
        >
          {/* Objective 2: Anotações comerciais (collapsed by default with note icon + "+" button) */}
          <section id="crm-deal-notes-section">
            <button
              id="crm-deal-notes-toggle"
              type="button"
              onClick={() => setIsNotesExpanded((v) => !v)}
              aria-expanded={isNotesExpanded}
              aria-controls="crm-deal-notes-panel"
              className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                darkMode ? 'hover:bg-[#202c33]' : 'hover:bg-[#f0f2f5]'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <StickyNote className="w-3.5 h-3.5 text-[#00a884] shrink-0" />
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#00a884] truncate">
                  Anotações comerciais
                </span>
                {!isLoadingDetails && activities.length > 0 && (
                  <span
                    className={`text-[11px] font-semibold tabular-nums ${
                      darkMode ? 'text-[#8696a0]' : 'text-[#667781]'
                    }`}
                  >
                    ({activities.length})
                  </span>
                )}
                {isLoadingDetails && (
                  <Loader2 className="w-3 h-3 animate-spin text-[#8696a0] shrink-0" />
                )}
              </div>

              <span
                id="crm-deal-notes-plus-btn"
                aria-hidden="true"
                className={`w-6 h-6 rounded-md border inline-flex items-center justify-center shrink-0 transition-colors ${
                  isNotesExpanded
                    ? darkMode
                      ? 'bg-[#00a884]/20 border-[#00a884]/40 text-[#00a884]'
                      : 'bg-teal-50 border-teal-200 text-teal-700'
                    : darkMode
                    ? 'bg-[#202c33] border-[#2a3942] text-[#e9edef]'
                    : 'bg-white border-[#d1d7db] text-[#111b21]'
                }`}
              >
                {isNotesExpanded ? (
                  <Minus className="w-3.5 h-3.5" />
                ) : (
                  <Plus className="w-3.5 h-3.5" />
                )}
              </span>
            </button>

            {isNotesExpanded && (
              <div
                id="crm-deal-notes-panel"
                className={`px-3.5 pb-3 pt-1 space-y-2.5 max-h-[36vh] overflow-y-auto ${
                  darkMode ? 'bg-[#182229]' : 'bg-[#f8fafb]'
                }`}
              >
                <form onSubmit={handleAddNote} className="space-y-2">
                  <textarea
                    ref={noteInputRef}
                    id="crm-deal-note-input"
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
                  <div className="py-2 text-xs text-[#8696a0] flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#00a884]" />
                    <span>Carregando anotações...</span>
                  </div>
                ) : activities.length === 0 ? (
                  <p className={`text-xs italic ${darkMode ? 'text-[#8696a0]' : 'text-[#667781]'}`}>
                    Nenhuma anotação registrada nesta oportunidade.
                  </p>
                ) : (
                  <div className="space-y-2 pr-0.5">
                    {activities.map((act) => (
                      <div
                        key={act.id}
                        className={`p-2.5 rounded-lg border text-xs ${
                          darkMode
                            ? 'bg-[#111b21] border-[#2a3942]'
                            : 'bg-white border-[#e9edef]'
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
              </div>
            )}
          </section>

          {/* Objective 3: Histórico de movimentações (compact clickable row -> opens modal) */}
          <button
            id="crm-deal-history-trigger"
            type="button"
            onClick={() => setIsHistoryModalOpen(true)}
            className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
              darkMode ? 'hover:bg-[#202c33]' : 'hover:bg-[#f0f2f5]'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <History className="w-3.5 h-3.5 text-[#00a884] shrink-0" />
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#00a884] shrink-0">
                Histórico de movimentações
              </span>
              {!isLoadingDetails && history.length > 0 && (
                <span
                  className={`text-[11px] font-semibold tabular-nums shrink-0 ${
                    darkMode ? 'text-[#8696a0]' : 'text-[#667781]'
                  }`}
                >
                  ({history.length})
                </span>
              )}
              {!isLoadingDetails && latestHistoryItem && (
                <span
                  className={`hidden sm:inline text-[10.5px] truncate ${
                    darkMode ? 'text-[#8696a0]' : 'text-[#667781]'
                  }`}
                  title={formatSaoPauloFull(latestHistoryItem.createdAt)}
                >
                  · {formatSaoPauloFull(latestHistoryItem.createdAt)}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {isLoadingDetails ? (
                <Loader2 className="w-3 h-3 animate-spin text-[#8696a0]" />
              ) : (
                <span className={`text-[10px] ${darkMode ? 'text-[#8696a0]' : 'text-[#667781]'}`}>
                  Ver completo
                </span>
              )}
              <ChevronRight
                className={`w-3.5 h-3.5 ${darkMode ? 'text-[#8696a0]' : 'text-[#667781]'}`}
              />
            </div>
          </button>
        </div>
      </aside>

      {/* Chronological Movement History Modal */}
      {isHistoryModalOpen && (
        <div
          id="crm-deal-history-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="crm-deal-history-modal-title"
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/65 backdrop-blur-[1px]"
          onClick={(e) => {
            e.stopPropagation();
            setIsHistoryModalOpen(false);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-lg max-h-[82vh] flex flex-col rounded-2xl border shadow-2xl overflow-hidden ${
              darkMode
                ? 'bg-[#111b21] border-[#2a3942] text-[#e9edef]'
                : 'bg-white border-[#e9edef] text-[#111b21]'
            }`}
          >
            {/* Modal Header */}
            <div
              className={`px-4 py-3 border-b flex items-center justify-between gap-3 shrink-0 ${
                darkMode ? 'bg-[#202c33] border-[#222e35]' : 'bg-[#f0f2f5] border-[#e9edef]'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <History className="w-4 h-4 text-[#00a884] shrink-0" />
                  <h3
                    id="crm-deal-history-modal-title"
                    className="font-semibold text-sm truncate"
                  >
                    Histórico de movimentações
                  </h3>
                </div>
                <p
                  className={`text-[11px] truncate mt-0.5 ${
                    darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'
                  }`}
                >
                  {deal.title} · ordem cronológica · somente leitura
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsHistoryModalOpen(false)}
                className={`p-1.5 rounded-full transition-colors cursor-pointer shrink-0 ${
                  darkMode
                    ? 'hover:bg-[#374248] text-[#aebac1]'
                    : 'hover:bg-[#e2e6ea] text-[#54656f]'
                }`}
                aria-label="Fechar histórico de movimentações"
                title="Fechar"
              >
                <X className="w-4.5 h-4.5" />
              </button>
            </div>

            {/* Modal Body: Chronological Timeline */}
            <div className="flex-1 overflow-y-auto p-4">
              {isLoadingDetails ? (
                <div className="py-10 flex items-center justify-center gap-2 text-xs text-[#8696a0]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#00a884]" />
                  <span>Carregando histórico...</span>
                </div>
              ) : chronologicalHistory.length === 0 ? (
                <p
                  className={`py-10 text-center text-xs italic ${
                    darkMode ? 'text-[#8696a0]' : 'text-[#667781]'
                  }`}
                >
                  Nenhuma mudança de etapa registrada ainda.
                </p>
              ) : (
                <ol className="relative space-y-3 pl-5">
                  <span
                    aria-hidden="true"
                    className={`absolute left-[7px] top-2 bottom-2 w-px ${
                      darkMode ? 'bg-[#2a3942]' : 'bg-[#d1d7db]'
                    }`}
                  />
                  {chronologicalHistory.map((item, idx) => {
                    const isLatest = idx === chronologicalHistory.length - 1;
                    return (
                      <li key={item.id} className="relative">
                        <span
                          aria-hidden="true"
                          className={`absolute -left-5 top-3 w-3.5 h-3.5 rounded-full border-2 ${
                            isLatest
                              ? 'bg-[#00a884] border-[#00a884]/35'
                              : darkMode
                              ? 'bg-[#202c33] border-[#3b4d57]'
                              : 'bg-white border-[#aebac1]'
                          }`}
                        />
                        <div
                          className={`p-3 rounded-xl border text-xs ${
                            darkMode
                              ? 'bg-[#202c33] border-[#2a3942]'
                              : 'bg-[#f8fafb] border-[#e9edef]'
                          }`}
                        >
                          <div className="font-medium leading-snug flex flex-wrap items-center gap-1.5">
                            {item.fromStageName ? (
                              <>
                                <span>{item.fromStageName}</span>
                                <ArrowRight className="w-3 h-3 text-[#8696a0] shrink-0" />
                                <span className="text-[#00a884] font-semibold">
                                  {item.toStageName || 'Nova etapa'}
                                </span>
                              </>
                            ) : (
                              <span>
                                Criada em{' '}
                                <span className="text-[#00a884] font-semibold">
                                  {item.toStageName || 'Etapa inicial'}
                                </span>
                              </span>
                            )}
                          </div>
                          <div
                            className={`mt-1.5 flex items-center justify-between gap-2 text-[10.5px] ${
                              darkMode ? 'text-[#8696a0]' : 'text-[#667781]'
                            }`}
                          >
                            <span className="truncate">{item.changedByName || ''}</span>
                            <span className="tabular-nums shrink-0">
                              {formatSaoPauloFull(item.createdAt)}
                            </span>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>

            {/* Modal Footer */}
            <div
              className={`px-4 py-2.5 border-t flex items-center justify-between shrink-0 ${
                darkMode ? 'bg-[#182229] border-[#222e35]' : 'bg-[#f8fafb] border-[#e9edef]'
              }`}
            >
              <span className={`text-[11px] tabular-nums ${darkMode ? 'text-[#8696a0]' : 'text-[#667781]'}`}>
                {chronologicalHistory.length}{' '}
                {chronologicalHistory.length === 1 ? 'registro' : 'registros'}
              </span>
              <button
                type="button"
                onClick={() => setIsHistoryModalOpen(false)}
                className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                  darkMode
                    ? 'bg-[#202c33] border-[#2a3942] text-[#e9edef] hover:bg-[#2a3942]'
                    : 'bg-white border-[#d1d7db] text-[#111b21] hover:bg-[#f0f2f5]'
                }`}
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
