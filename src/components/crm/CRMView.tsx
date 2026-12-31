import React, { useState, useMemo, useEffect } from 'react';
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowLeft,
  Building2,
  Calendar,
  ChevronRight,
  Columns3,
  List,
  Loader2,
  Megaphone,
  MessageSquare,
  MoreVertical,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  User,
  AlertCircle,
  X,
} from 'lucide-react';
import {
  Account,
  Conversation,
  CRMActivity,
  CRMAgentOption,
  CRMContactSummary,
  CRMConversationOption,
  CRMCreateDealDraft,
  CRMCustomerMessagePreview,
  CRMDeal,
  CRMFilters,
  CRMPeriodFilter,
  CRMPipeline,
  CRMStageHistoryItem,
  CRMStageItem,
  CRMStageType,
  Message,
  MessageContentType,
} from '../../types';
import { ChannelSummary } from '../../utils/channelDisplay';
import { WhatsAppWindowSnapshot } from '../../utils/whatsappWindow';
import {
  formatSaoPauloTime,
  getChatDateSeparatorLabel,
} from '../../utils/dateFormat';
import {
  computeCRMKpiMetrics,
  filterCRMDeals,
  formatBRL,
  formatConversionRate,
  formatCRMMessagePreviewText,
  formatExpectedCloseDate,
  getDealStatusLabel,
  getStageTypeLabel,
  isCustomerOriginMessageRow,
  parseCRMDealDisplayTitle,
  sortDealsInStage,
} from '../../utils/crmHelpers';
import {
  CRMActionResult,
  CreateDealPayload,
  CreateDealResult,
  MoveDealOptions,
  UpdateDealPayload,
} from '../../hooks/useCRM';
import { UserAvatar } from '../UserAvatar';
import { CRMDealModal } from './CRMDealModal';
import { CRMDealDetailDrawer } from './CRMDealDetailDrawer';
import { CRMFunnelSettingsModal } from './CRMFunnelSettingsModal';
import { CRMStageTransitionModal } from './CRMStageTransitionModal';

interface CRMViewProps {
  darkMode: boolean;
  isMobile: boolean;
  currentAccount: Account | null;
  availableAccounts: Account[];
  pipelines: CRMPipeline[];
  selectedPipeline: CRMPipeline | null;
  stages: CRMStageItem[];
  deals: CRMDeal[];
  agents: CRMAgentOption[];
  channels: ChannelSummary[];
  isLoading: boolean;
  error: string | null;
  actionError: string | null;
  pendingDealIds: Set<string>;
  isAdminForCurrentPipeline: boolean;
  onClearActionError: () => void;
  onBackToChats: () => void;
  onSelectPipeline: (pipelineId: string) => void;
  onRefresh: () => void;
  onOpenConversation: (conversationId: string) => void;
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
  moveDealStage: (
    dealId: string,
    targetStageId: string,
    options?: MoveDealOptions
  ) => Promise<CRMActionResult>;
  updateDeal: (dealId: string, payload: UpdateDealPayload) => Promise<CRMActionResult>;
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
  renamePipeline: (
    pipelineId: string,
    accountId: string,
    newName: string
  ) => Promise<CRMActionResult>;
  updateStageSettings: (
    stageId: string,
    accountId: string,
    updates: { name?: string; color?: string; position?: number }
  ) => Promise<CRMActionResult>;
  reorderStages: (accountId: string, orderedStageIds: string[]) => Promise<CRMActionResult>;
  createStage: (
    pipelineId: string,
    accountId: string,
    payload: { name: string; color: string; stageType: CRMStageType }
  ) => Promise<CRMActionResult>;
  openDealByIdInWorkspace: (dealId: string) => Promise<CRMDeal | null>;
  initialOpenSettingsTrigger?: number;
  initialOpenDealId?: string | null;
  onConsumeInitialDealId?: () => void;
  messagesByConv?: Record<string, Message[]>;
  conversations?: Conversation[];
  windowSnapshotsByConv?: Record<string, WhatsAppWindowSnapshot>;
  windowLoadingByConv?: Record<string, boolean>;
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
    | Promise<{
        ok?: boolean;
        blocked?: boolean;
        reason?: string;
        error?: string;
        status?: string;
        messageId?: string;
        pending?: boolean;
        uncertain?: boolean;
      } | void>;
}

function formatShortPreviewTimestamp(createdAt?: string | null): string {
  if (!createdAt) return '';
  const { label, formattedDate } = getChatDateSeparatorLabel(createdAt);
  if (label === 'Hoje') return formatSaoPauloTime(createdAt);
  if (label === 'Ontem') return 'Ontem';
  return formattedDate.slice(0, 5); // dd/MM
}

const DEFAULT_FILTERS: CRMFilters = {
  search: '',
  stageOrStatus: 'all',
  assignedAgentId: 'all',
  channelId: 'all',
  period: 'all',
};

interface DealCardContentProps {
  deal: CRMDeal;
  stages: CRMStageItem[];
  darkMode: boolean;
  isPending: boolean;
  isOverlay?: boolean;
  lastCustomerMessage?: CRMCustomerMessagePreview | null;
  onOpenDetails: (deal: CRMDeal) => void;
  onOpenConversation: (conversationId: string) => void;
  onRequestStageMove: (deal: CRMDeal, targetStage: CRMStageItem) => void;
}

const DealCardContent: React.FC<DealCardContentProps> = ({
  deal,
  stages,
  darkMode,
  isPending,
  isOverlay = false,
  lastCustomerMessage,
  onOpenDetails,
  onOpenConversation,
  onRequestStageMove,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [moveSubmenuOpen, setMoveSubmenuOpen] = useState(false);

  const effectivePreview = lastCustomerMessage ?? deal.lastCustomerMessage ?? null;
  const contactName = deal.contact?.name || 'Contato';
  const { isMetaAd, customTitle } = parseCRMDealDisplayTitle(deal.title, contactName);
  const formattedDate = deal.expectedCloseDate
    ? formatExpectedCloseDate(deal.expectedCloseDate)
    : '';

  const metadataParts = [
    deal.channelName || null,
    deal.assignedAgentName || null,
  ].filter(Boolean) as string[];

  return (
    <div
      onClick={() => {
        if (!isOverlay) onOpenDetails(deal);
      }}
      className={`group relative rounded-xl border p-2.5 transition-colors select-none ${
        isOverlay ? 'shadow-2xl rotate-[1deg]' : 'cursor-pointer'
      } ${isPending ? 'opacity-65 pointer-events-none' : ''} ${
        darkMode
          ? 'bg-[#202c33] border-[#2a3942] hover:border-[#3b4d57] text-[#e9edef]'
          : 'bg-white border-[#e9edef] hover:border-[#cbd5db] text-[#111b21] shadow-xs'
      }`}
    >
      {/* Top row: Avatar + Name + Meta Ads icon + Menu */}
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <UserAvatar
            name={contactName}
            avatarUrl={deal.contact?.avatarUrl}
            size="xs"
            showBorder={false}
          />
          <span
            className={`text-[12.5px] font-semibold truncate ${
              darkMode ? 'text-[#e9edef]' : 'text-[#111b21]'
            }`}
            title={contactName}
          >
            {contactName}
          </span>
          {isMetaAd && (
            <span
              data-meta-ad="true"
              title="Lead de anúncio da Meta (Meta Ads)"
              aria-label="Lead de anúncio da Meta (Meta Ads)"
              className={`inline-flex items-center justify-center shrink-0 rounded-full p-0.5 ${
                darkMode
                  ? 'bg-[#1877f2]/20 text-[#60a5fa]'
                  : 'bg-[#1877f2]/12 text-[#1877f2]'
              }`}
            >
              <Megaphone className="w-3 h-3" />
            </span>
          )}
        </div>

        {!isOverlay && (
          <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => {
                setMenuOpen((v) => !v);
                setMoveSubmenuOpen(false);
              }}
              className={`p-1 rounded-md transition-colors cursor-pointer ${
                darkMode
                  ? 'text-[#8696a0] hover:bg-[#2a3942] hover:text-[#e9edef]'
                  : 'text-[#667781] hover:bg-[#f0f2f5] hover:text-[#111b21]'
              }`}
              aria-label="Ações da oportunidade"
            >
              {isPending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#00a884]" />
              ) : (
                <MoreVertical className="w-3.5 h-3.5" />
              )}
            </button>

            {menuOpen && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => {
                    setMenuOpen(false);
                    setMoveSubmenuOpen(false);
                  }}
                />
                <div
                  className={`absolute right-0 top-7 z-40 w-48 rounded-xl border py-1.5 text-xs shadow-xl ${
                    darkMode
                      ? 'bg-[#233138] border-[#2f3b43] text-[#e9edef]'
                      : 'bg-white border-[#d1d7db] text-[#111b21]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenDetails(deal);
                    }}
                    className={`w-full px-3 py-2 text-left transition-colors cursor-pointer ${
                      darkMode ? 'hover:bg-[#182229]' : 'hover:bg-[#f0f2f5]'
                    }`}
                  >
                    Ver detalhes
                  </button>

                  {deal.conversationId && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenConversation(deal.conversationId!);
                      }}
                      className={`w-full px-3 py-2 text-left transition-colors cursor-pointer ${
                        darkMode ? 'hover:bg-[#182229]' : 'hover:bg-[#f0f2f5]'
                      }`}
                    >
                      Abrir conversa
                    </button>
                  )}

                  <div
                    className={`my-1 border-t ${
                      darkMode ? 'border-[#2f3b43]' : 'border-[#e9edef]'
                    }`}
                  />

                  <button
                    type="button"
                    onClick={() => setMoveSubmenuOpen((v) => !v)}
                    className={`w-full px-3 py-2 text-left flex items-center justify-between transition-colors cursor-pointer ${
                      darkMode ? 'hover:bg-[#182229]' : 'hover:bg-[#f0f2f5]'
                    }`}
                  >
                    <span>Mover etapa</span>
                    <ChevronRight
                      className={`w-3.5 h-3.5 transition-transform ${
                        moveSubmenuOpen ? 'rotate-90' : ''
                      }`}
                    />
                  </button>

                  {moveSubmenuOpen && (
                    <div className="px-1.5 pt-1 space-y-0.5 max-h-44 overflow-y-auto">
                      {stages.map((st) => {
                        const isCurrent = st.id === deal.stageId;
                        return (
                          <button
                            key={st.id}
                            type="button"
                            disabled={isCurrent}
                            onClick={() => {
                              setMenuOpen(false);
                              setMoveSubmenuOpen(false);
                              onRequestStageMove(deal, st);
                            }}
                            className={`w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2 text-[11px] transition-colors ${
                              isCurrent
                                ? 'opacity-45 cursor-default'
                                : darkMode
                                ? 'hover:bg-[#182229] cursor-pointer'
                                : 'hover:bg-[#f0f2f5] cursor-pointer'
                            }`}
                          >
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: st.color }}
                            />
                            <span className="truncate">{st.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Custom Deal Title (only shown when distinct from contact name) */}
      {customTitle && (
        <h4
          className={`font-medium text-[11.5px] leading-snug mt-1 truncate ${
            darkMode ? 'text-[#d1d7db]' : 'text-[#3b4a54]'
          }`}
          title={customTitle}
        >
          {customTitle}
        </h4>
      )}

      {/* Value + Status + Expected Close Date */}
      <div className="mt-1.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-bold text-[#00a884] tabular-nums">
            {formatBRL(deal.dealValue)}
          </span>
          {deal.status !== 'open' && (
            <span
              className={`text-[10px] font-semibold ${
                deal.status === 'won' ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {getDealStatusLabel(deal.status)}
            </span>
          )}
        </div>
        {formattedDate && (
          <span
            className={`inline-flex items-center gap-1 text-[10px] tabular-nums shrink-0 ${
              darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'
            }`}
            title={`Previsão: ${formattedDate}`}
          >
            <Calendar className="w-2.5 h-2.5 shrink-0" />
            <span>{formattedDate}</span>
          </span>
        )}
      </div>

      {/* Last customer message preview (compact) */}
      {effectivePreview && effectivePreview.text && (
        <div
          className={`mt-1.5 px-2 py-1 rounded-md border-l-2 border-[#00a884]/70 ${
            darkMode ? 'bg-[#182229] text-[#d1d7db]' : 'bg-[#f0f2f5] text-[#3b4a54]'
          }`}
          title={effectivePreview.text}
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] leading-snug line-clamp-1 min-w-0 flex-1">
              {effectivePreview.text}
            </p>
            {effectivePreview.createdAt && (
              <span
                className={`text-[9.5px] tabular-nums shrink-0 ${
                  darkMode ? 'text-[#8696a0]' : 'text-[#667781]'
                }`}
              >
                {formatShortPreviewTimestamp(effectivePreview.createdAt)}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Compact inline footer: channel/agent + Abrir conversa */}
      {(metadataParts.length > 0 || (!isOverlay && deal.conversationId)) && (
        <div className="mt-1.5 flex items-center justify-between gap-2">
          <p
            className={`text-[10.5px] truncate min-w-0 flex-1 ${
              darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'
            }`}
            title={metadataParts.join(' · ')}
          >
            {metadataParts.join(' · ')}
          </p>

          {!isOverlay && deal.conversationId && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenConversation(deal.conversationId!);
              }}
              className={`inline-flex items-center gap-1 text-[10.5px] font-medium shrink-0 transition-colors cursor-pointer ${
                darkMode
                  ? 'text-[#00a884] hover:text-[#34d399]'
                  : 'text-[#008f6f] hover:text-[#006b53]'
              }`}
            >
              <MessageSquare className="w-3 h-3" />
              <span>Abrir conversa</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};

interface SortableDealCardProps extends DealCardContentProps {}

const SortableDealCard: React.FC<SortableDealCardProps> = (props) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: props.deal.id,
    data: {
      type: 'deal',
      deal: props.deal,
      stageId: props.deal.stageId,
    },
    disabled: props.isPending,
  });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.35 : 1,
  };

  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners}>
      <DealCardContent {...props} />
    </div>
  );
};

interface KanbanStageColumnProps {
  stage: CRMStageItem;
  deals: CRMDeal[];
  darkMode: boolean;
  pendingDealIds: Set<string>;
  allStages: CRMStageItem[];
  lastCustomerMessageByConv: Map<string, CRMCustomerMessagePreview>;
  onAddDealInStage: (stageId: string) => void;
  onOpenDetails: (deal: CRMDeal) => void;
  onOpenConversation: (conversationId: string) => void;
  onRequestStageMove: (deal: CRMDeal, targetStage: CRMStageItem) => void;
}

const INITIAL_COLUMN_VISIBLE_LIMIT = 50;
const COLUMN_VISIBLE_STEP = 50;

const KanbanStageColumn: React.FC<KanbanStageColumnProps> = ({
  stage,
  deals,
  darkMode,
  pendingDealIds,
  allStages,
  lastCustomerMessageByConv,
  onAddDealInStage,
  onOpenDetails,
  onOpenConversation,
  onRequestStageMove,
}) => {
  const [visibleLimit, setVisibleLimit] = useState(INITIAL_COLUMN_VISIBLE_LIMIT);
  const { setNodeRef, isOver } = useDroppable({
    id: `stage:${stage.id}`,
    data: {
      type: 'stage',
      stageId: stage.id,
    },
  });

  const stageTotal = useMemo(
    () => deals.reduce((acc, d) => acc + (Number.isFinite(d.dealValue) ? d.dealValue : 0), 0),
    [deals]
  );

  const visibleDeals = useMemo(
    () => (deals.length > visibleLimit ? deals.slice(0, visibleLimit) : deals),
    [deals, visibleLimit]
  );
  const remainingCount = Math.max(0, deals.length - visibleDeals.length);

  return (
    <div
      ref={setNodeRef}
      className={`w-[296px] sm:w-[310px] shrink-0 flex flex-col max-h-full rounded-2xl border transition-colors ${
        isOver
          ? 'border-[#00a884] ring-1 ring-[#00a884]/40'
          : darkMode
          ? 'bg-[#182229] border-[#222e35]'
          : 'bg-[#f8fafb] border-[#e9edef]'
      }`}
    >
      {/* Column Header */}
      <div
        className={`px-3.5 py-2.5 border-b flex items-center justify-between gap-2 shrink-0 ${
          darkMode ? 'border-[#222e35]' : 'border-[#e9edef]'
        }`}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: stage.color || '#00a884' }}
            />
            <h3 className="font-semibold text-xs truncate" title={stage.name}>
              {stage.name}
            </h3>
            <span
              className={`text-[11px] font-semibold tabular-nums shrink-0 ${
                darkMode ? 'text-[#8696a0]' : 'text-[#667781]'
              }`}
            >
              {deals.length}
            </span>
          </div>
          <p
            className={`text-[11px] font-medium tabular-nums mt-0.5 pl-4.5 ${
              darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'
            }`}
          >
            {formatBRL(stageTotal)}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onAddDealInStage(stage.id)}
          className={`p-1.5 rounded-lg transition-colors cursor-pointer shrink-0 ${
            darkMode
              ? 'hover:bg-[#2a3942] text-[#aebac1] hover:text-[#00a884]'
              : 'hover:bg-[#e9edef] text-[#54656f] hover:text-[#00a884]'
          }`}
          title={`Nova oportunidade em ${stage.name}`}
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>

      {/* Column Cards */}
      <div className="flex-1 overflow-y-auto p-2 space-y-2 min-h-[140px]">
        <SortableContext
          items={visibleDeals.map((d) => d.id)}
          strategy={verticalListSortingStrategy}
        >
          {visibleDeals.length === 0 ? (
            <div
              className={`py-8 px-3 text-center rounded-xl border border-dashed text-[11px] ${
                darkMode
                  ? 'border-[#2a3942] text-[#667781]'
                  : 'border-[#d1d7db] text-[#8696a0]'
              }`}
            >
              Arraste oportunidades para cá
            </div>
          ) : (
            visibleDeals.map((deal) => (
              <SortableDealCard
                key={deal.id}
                deal={deal}
                stages={allStages}
                darkMode={darkMode}
                isPending={pendingDealIds.has(deal.id)}
                lastCustomerMessage={
                  deal.conversationId
                    ? lastCustomerMessageByConv.get(deal.conversationId) ?? deal.lastCustomerMessage
                    : deal.lastCustomerMessage
                }
                onOpenDetails={onOpenDetails}
                onOpenConversation={onOpenConversation}
                onRequestStageMove={onRequestStageMove}
              />
            ))
          )}
        </SortableContext>

        {remainingCount > 0 && (
          <button
            type="button"
            onClick={() => setVisibleLimit((prev) => prev + COLUMN_VISIBLE_STEP)}
            className={`w-full py-2 px-3 rounded-xl border text-[11px] font-medium transition-colors cursor-pointer ${
              darkMode
                ? 'border-[#2a3942] bg-[#202c33]/70 text-[#aebac1] hover:bg-[#2a3942] hover:text-[#e9edef]'
                : 'border-[#d1d7db] bg-white text-[#54656f] hover:bg-[#f0f2f5] hover:text-[#111b21]'
            }`}
          >
            Mostrar mais ({remainingCount} restantes)
          </button>
        )}
      </div>
    </div>
  );
};

export const CRMView: React.FC<CRMViewProps> = ({
  darkMode,
  isMobile,
  currentAccount,
  availableAccounts,
  pipelines,
  selectedPipeline,
  stages,
  deals,
  agents,
  channels,
  isLoading,
  error,
  actionError,
  pendingDealIds,
  isAdminForCurrentPipeline,
  onClearActionError,
  onBackToChats,
  onSelectPipeline,
  onRefresh,
  onOpenConversation,
  searchContactsForAccount,
  loadAccountCreationContext,
  loadConversationsForContact,
  createDeal,
  moveDealStage,
  updateDeal,
  loadDealDetailsData,
  addDealNote,
  renamePipeline,
  updateStageSettings,
  reorderStages,
  createStage,
  openDealByIdInWorkspace,
  initialOpenSettingsTrigger = 0,
  initialOpenDealId = null,
  onConsumeInitialDealId,
  messagesByConv,
  conversations,
  windowSnapshotsByConv,
  windowLoadingByConv,
  onLoadConversationMessages,
  onRefreshWindow,
  onSendMessage,
}) => {
  const [viewMode, setViewMode] = useState<'kanban' | 'list'>('kanban');
  const [filters, setFilters] = useState<CRMFilters>(DEFAULT_FILTERS);
  const [activeDragDealId, setActiveDragDealId] = useState<string | null>(null);

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [createDraft, setCreateDraft] = useState<CRMCreateDealDraft | null>(null);

  const [selectedDealId, setSelectedDealId] = useState<string | null>(null);
  const [isFunnelSettingsOpen, setIsFunnelSettingsOpen] = useState(false);

  const [pendingTransition, setPendingTransition] = useState<{
    deal: CRMDeal;
    targetStage: CRMStageItem;
    targetIndex?: number;
  } | null>(null);

  // Open settings modal if triggered externally from Configurações -> Ferramentas comerciais
  useEffect(() => {
    if (initialOpenSettingsTrigger > 0 && isAdminForCurrentPipeline) {
      setIsFunnelSettingsOpen(true);
    }
  }, [initialOpenSettingsTrigger, isAdminForCurrentPipeline]);

  // Open specific deal drawer if navigated from RightPanel
  useEffect(() => {
    if (!initialOpenDealId) return;
    let cancelled = false;
    openDealByIdInWorkspace(initialOpenDealId).then((deal) => {
      if (cancelled) return;
      if (deal) {
        setSelectedDealId(deal.id);
      }
      if (onConsumeInitialDealId) onConsumeInitialDealId();
    });
    return () => {
      cancelled = true;
    };
  }, [initialOpenDealId]);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const filteredDeals = useMemo(
    () => sortDealsInStage(filterCRMDeals(deals, filters)),
    [deals, filters]
  );
  const kpiMetrics = useMemo(() => computeCRMKpiMetrics(filteredDeals), [filteredDeals]);

  const selectedDeal = useMemo(
    () => deals.find((d) => d.id === selectedDealId) || null,
    [deals, selectedDealId]
  );

  // Merge live Realtime messages + hydrated preview + conversation lastMessage (customer-origin only)
  const lastCustomerMessageByConv = useMemo(() => {
    const map = new Map<string, CRMCustomerMessagePreview>();

    if (Array.isArray(conversations)) {
      for (const conv of conversations) {
        const lm = conv.lastMessage;
        if (!lm) continue;
        if (lm.senderType === 'contact' || lm.senderType === 'customer') {
          const ts = conv.lastMessageAt || conv.updatedAt || '';
          if (ts) {
            map.set(conv.id, {
              text: formatCRMMessagePreviewText(lm.text, lm.contentType),
              contentType: lm.contentType,
              createdAt: ts,
            });
          }
        }
      }
    }

    for (const deal of deals) {
      if (deal.conversationId && deal.lastCustomerMessage) {
        const existing = map.get(deal.conversationId);
        const existingMs = existing ? Date.parse(existing.createdAt) || 0 : 0;
        const hydratedMs = Date.parse(deal.lastCustomerMessage.createdAt) || 0;
        if (!existing || hydratedMs >= existingMs) {
          map.set(deal.conversationId, deal.lastCustomerMessage);
        }
      }
    }

    if (messagesByConv) {
      for (const [convId, list] of Object.entries(messagesByConv)) {
        if (!Array.isArray(list) || list.length === 0) continue;
        for (let i = list.length - 1; i >= 0; i -= 1) {
          const m = list[i];
          if (!isCustomerOriginMessageRow(m)) continue;
          const ts = m.createdAt || '';
          if (ts) {
            map.set(convId, {
              text: formatCRMMessagePreviewText(m.content, m.contentType),
              contentType: m.contentType,
              createdAt: ts,
            });
          }
          break;
        }
      }
    }

    return map;
  }, [conversations, deals, messagesByConv]);

  const selectedDealChannel = useMemo(() => {
    if (!selectedDeal?.channelId) return null;
    return channels.find((c) => c.id === selectedDeal.channelId) || null;
  }, [channels, selectedDeal?.channelId]);

  const activeDragDeal = useMemo(
    () => deals.find((d) => d.id === activeDragDealId) || null,
    [deals, activeDragDealId]
  );

  const dealsByStageMap = useMemo(() => {
    const map = new Map<string, CRMDeal[]>();
    for (const s of stages) {
      map.set(s.id, []);
    }
    for (const d of filteredDeals) {
      const arr = map.get(d.stageId);
      if (arr) arr.push(d);
    }
    for (const [k, arr] of map.entries()) {
      map.set(k, sortDealsInStage(arr));
    }
    return map;
  }, [stages, filteredDeals]);

  const pipelineAgents = useMemo(() => {
    if (!selectedPipeline) return agents;
    return agents.filter((a) => a.accountId === selectedPipeline.accountId);
  }, [agents, selectedPipeline]);

  const pipelineChannels = useMemo(() => {
    if (!selectedPipeline) return channels;
    return channels.filter(
      (c) => (c.account_id || c.accountId) === selectedPipeline.accountId
    );
  }, [channels, selectedPipeline]);

  const accountNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const acc of availableAccounts) {
      if (acc.id !== 'all') map.set(acc.id, acc.name);
    }
    return map;
  }, [availableAccounts]);

  const handleRequestStageMove = (
    deal: CRMDeal,
    targetStage: CRMStageItem,
    targetIndex?: number
  ) => {
    if (pendingDealIds.has(deal.id)) return;
    if (deal.stageId === targetStage.id && targetIndex === undefined) return;

    if (
      deal.stageId !== targetStage.id &&
      (targetStage.stageType === 'won' || targetStage.stageType === 'lost')
    ) {
      setPendingTransition({ deal, targetStage, targetIndex });
      return;
    }

    void moveDealStage(deal.id, targetStage.id, { targetIndex });
  };

  const handleDragStart = (event: DragStartEvent) => {
    setActiveDragDealId(String(event.active.id));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveDragDealId(null);
    const { active, over } = event;
    if (!over) return;

    const dealId = String(active.id);
    const deal = deals.find((d) => d.id === dealId);
    if (!deal || pendingDealIds.has(dealId)) return;

    const overId = String(over.id);
    let targetStageId = '';
    let targetIndex: number | undefined;

    if (overId.startsWith('stage:')) {
      targetStageId = overId.slice('stage:'.length);
    } else {
      const overDeal = deals.find((d) => d.id === overId);
      if (overDeal) {
        targetStageId = overDeal.stageId;
        const colDeals = dealsByStageMap.get(targetStageId) || [];
        const idx = colDeals.findIndex((d) => d.id === overId);
        if (idx >= 0) targetIndex = idx;
      }
    }

    if (!targetStageId) return;
    const targetStage = stages.find((s) => s.id === targetStageId);
    if (!targetStage) return;

    if (deal.stageId === targetStageId && overId === dealId) return;

    handleRequestStageMove(deal, targetStage, targetIndex);
  };

  const hasActiveFilters =
    Boolean(filters.search.trim()) ||
    filters.stageOrStatus !== 'all' ||
    filters.assignedAgentId !== 'all' ||
    filters.channelId !== 'all' ||
    filters.period !== 'all';

  const openCreateModal = (stageId?: string) => {
    setCreateDraft(
      selectedPipeline
        ? {
            accountId: selectedPipeline.accountId,
            pipelineId: selectedPipeline.id,
            stageId,
          }
        : null
    );
    setIsCreateModalOpen(true);
  };

  const inputClass = `px-2.5 py-1.5 rounded-lg text-xs border focus:outline-none focus:border-[#00a884] ${
    darkMode
      ? 'bg-[#111b21] border-[#2f3b43] text-[#e9edef] placeholder:text-[#8696a0]'
      : 'bg-white border-[#d1d7db] text-[#111b21] placeholder:text-[#667781]'
  }`;

  return (
    <div
      className={`flex-1 flex flex-col h-full min-w-0 overflow-hidden ${
        darkMode ? 'bg-[#0c1317] text-[#e9edef]' : 'bg-[#f0f2f5] text-[#111b21]'
      } ${isMobile ? 'pb-16 md:pb-0' : ''}`}
    >
      {/* Header */}
      <header
        className={`px-4 sm:px-6 py-3 border-b shrink-0 space-y-3 ${
          darkMode ? 'bg-[#202c33] border-[#222e35]' : 'bg-white border-[#e9edef]'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {isMobile && (
              <button
                type="button"
                onClick={onBackToChats}
                className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                  darkMode ? 'hover:bg-[#374248] text-[#aebac1]' : 'hover:bg-[#f0f2f5] text-[#54656f]'
                }`}
                title="Voltar para conversas"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-bold text-base sm:text-lg tracking-tight">
                  Funil de Vendas
                </h1>
                {currentAccount && (
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-medium ${
                      darkMode ? 'text-[#00a884]' : 'text-[#008f6f]'
                    }`}
                  >
                    <Building2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate max-w-[180px]">{currentAccount.name}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right Header Controls */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Pipeline Selector */}
            {pipelines.length > 0 && (
              <select
                aria-label="Selecionar funil de vendas"
                value={selectedPipeline?.id || ''}
                onChange={(e) => onSelectPipeline(e.target.value)}
                className={`${inputClass} max-w-[220px] font-medium`}
              >
                {pipelines.map((p) => {
                  const accName =
                    currentAccount?.id === 'all' ? accountNameById.get(p.accountId) : null;
                  return (
                    <option key={p.id} value={p.id}>
                      {accName ? `${accName} · ${p.name}` : p.name}
                    </option>
                  );
                })}
              </select>
            )}

            {/* View Toggle */}
            <div
              className={`inline-flex rounded-lg border p-0.5 ${
                darkMode ? 'bg-[#111b21] border-[#2f3b43]' : 'bg-[#f0f2f5] border-[#d1d7db]'
              }`}
            >
              <button
                type="button"
                onClick={() => setViewMode('kanban')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  viewMode === 'kanban'
                    ? 'bg-[#00a884] text-white'
                    : darkMode
                    ? 'text-[#aebac1] hover:text-white'
                    : 'text-[#54656f] hover:text-[#111b21]'
                }`}
              >
                <Columns3 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Kanban</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  viewMode === 'list'
                    ? 'bg-[#00a884] text-white'
                    : darkMode
                    ? 'text-[#aebac1] hover:text-white'
                    : 'text-[#54656f] hover:text-[#111b21]'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Lista</span>
              </button>
            </div>

            {/* Refresh */}
            <button
              type="button"
              onClick={onRefresh}
              disabled={isLoading}
              className={`p-2 rounded-lg border transition-colors cursor-pointer disabled:opacity-50 ${
                darkMode
                  ? 'bg-[#111b21] border-[#2f3b43] hover:bg-[#2a3942] text-[#aebac1]'
                  : 'bg-white border-[#d1d7db] hover:bg-[#f0f2f5] text-[#54656f]'
              }`}
              title="Atualizar dados do funil"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-[#00a884]' : ''}`} />
            </button>

            {/* Admin-only Funnel Settings */}
            {isAdminForCurrentPipeline && selectedPipeline && (
              <button
                type="button"
                id="btn-crm-funnel-settings"
                onClick={() => setIsFunnelSettingsOpen(true)}
                className={`px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  darkMode
                    ? 'bg-[#111b21] border-[#2f3b43] hover:bg-[#2a3942] text-[#e9edef]'
                    : 'bg-white border-[#d1d7db] hover:bg-[#f0f2f5] text-[#111b21]'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#00a884]" />
                <span className="hidden md:inline">Configurações do funil</span>
              </button>
            )}

            {/* Nova oportunidade */}
            <button
              type="button"
              id="btn-crm-new-deal"
              onClick={() => openCreateModal()}
              className="px-3.5 py-1.5 rounded-lg bg-[#00a884] hover:bg-[#02906f] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Nova oportunidade</span>
            </button>
          </div>
        </div>

        {/* Filters Row */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-[#8696a0] absolute left-2.5 top-2" />
            <input
              type="text"
              value={filters.search}
              onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
              placeholder="Buscar oportunidade, cliente, telefone..."
              className={`${inputClass} w-full pl-8`}
            />
          </div>

          <select
            aria-label="Filtrar por etapa ou status"
            value={filters.stageOrStatus}
            onChange={(e) => setFilters((f) => ({ ...f, stageOrStatus: e.target.value }))}
            className={inputClass}
          >
            <option value="all">Todas as etapas / status</option>
            <option value="status:open">Status: Em aberto</option>
            <option value="status:won">Status: Ganho</option>
            <option value="status:lost">Status: Perdido</option>
            {stages.map((st) => (
              <option key={st.id} value={`stage:${st.id}`}>
                Etapa: {st.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por responsável"
            value={filters.assignedAgentId}
            onChange={(e) => setFilters((f) => ({ ...f, assignedAgentId: e.target.value }))}
            className={inputClass}
          >
            <option value="all">Todos os responsáveis</option>
            <option value="unassigned">Sem responsável</option>
            {pipelineAgents.map((ag) => (
              <option key={ag.id} value={ag.userId || ag.id}>
                {ag.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por canal"
            value={filters.channelId}
            onChange={(e) => setFilters((f) => ({ ...f, channelId: e.target.value }))}
            className={inputClass}
          >
            <option value="all">Todos os canais</option>
            {pipelineChannels.map((ch) => (
              <option key={ch.id || ch.name} value={ch.id || ''}>
                {ch.name || ch.type}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por período"
            value={filters.period}
            onChange={(e) =>
              setFilters((f) => ({ ...f, period: e.target.value as CRMPeriodFilter }))
            }
            className={inputClass}
          >
            <option value="all">Todo período</option>
            <option value="today">Hoje</option>
            <option value="7d">Últimos 7 dias</option>
            <option value="30d">Últimos 30 dias</option>
            <option value="month">Este mês</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => setFilters(DEFAULT_FILTERS)}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#00a884] hover:underline cursor-pointer"
            >
              Limpar filtros
            </button>
          )}
        </div>
      </header>

      {/* Compact Commercial KPI Strip */}
      <section
        className={`px-4 sm:px-6 py-2.5 border-b shrink-0 ${
          darkMode ? 'bg-[#111b21] border-[#222e35]' : 'bg-[#f8fafb] border-[#e9edef]'
        }`}
      >
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <div
            className={`px-3 py-2 rounded-xl border ${
              darkMode ? 'bg-[#202c33] border-[#2a3942]' : 'bg-white border-[#e9edef]'
            }`}
          >
            <span className={`text-[11px] block ${darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'}`}>
              Em aberto
            </span>
            <span className="text-sm font-bold tabular-nums">{kpiMetrics.openCount}</span>
          </div>

          <div
            className={`px-3 py-2 rounded-xl border ${
              darkMode ? 'bg-[#202c33] border-[#2a3942]' : 'bg-white border-[#e9edef]'
            }`}
          >
            <span className={`text-[11px] block ${darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'}`}>
              Valor em aberto
            </span>
            <span className="text-sm font-bold tabular-nums text-[#00a884]">
              {formatBRL(kpiMetrics.openValue)}
            </span>
          </div>

          <div
            className={`px-3 py-2 rounded-xl border ${
              darkMode ? 'bg-[#202c33] border-[#2a3942]' : 'bg-white border-[#e9edef]'
            }`}
          >
            <span className={`text-[11px] block ${darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'}`}>
              Negócios ganhos
            </span>
            <span className="text-sm font-bold tabular-nums text-emerald-500">
              {kpiMetrics.wonCount}
            </span>
          </div>

          <div
            className={`px-3 py-2 rounded-xl border ${
              darkMode ? 'bg-[#202c33] border-[#2a3942]' : 'bg-white border-[#e9edef]'
            }`}
          >
            <span className={`text-[11px] block ${darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'}`}>
              Valor ganho
            </span>
            <span className="text-sm font-bold tabular-nums text-emerald-500">
              {formatBRL(kpiMetrics.wonValue)}
            </span>
          </div>

          <div
            className={`px-3 py-2 rounded-xl border ${
              darkMode ? 'bg-[#202c33] border-[#2a3942]' : 'bg-white border-[#e9edef]'
            }`}
          >
            <span className={`text-[11px] block ${darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'}`}>
              Negócios perdidos
            </span>
            <span className="text-sm font-bold tabular-nums text-rose-500">
              {kpiMetrics.lostCount}
            </span>
          </div>

          <div
            className={`px-3 py-2 rounded-xl border ${
              darkMode ? 'bg-[#202c33] border-[#2a3942]' : 'bg-white border-[#e9edef]'
            }`}
          >
            <span className={`text-[11px] block ${darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'}`}>
              Taxa de conversão
            </span>
            <span className="text-sm font-bold tabular-nums">
              {formatConversionRate(kpiMetrics.conversionRate)}
            </span>
          </div>
        </div>
      </section>

      {/* Error Banners */}
      {(error || actionError) && (
        <div className="px-4 sm:px-6 pt-3 shrink-0">
          <div
            className={`px-3.5 py-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
              darkMode
                ? 'bg-rose-950/40 border-rose-500/40 text-rose-200'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
              <span className="truncate">{actionError || error}</span>
            </div>
            {actionError && (
              <button
                type="button"
                onClick={onClearActionError}
                className="p-1 rounded hover:bg-black/10 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Workspace */}
      <main className="flex-1 min-h-0 overflow-hidden p-4 sm:p-6">
        {isLoading && pipelines.length === 0 ? (
          <div className="h-full flex items-center justify-center">
            <div className="flex items-center gap-2.5 text-sm text-[#8696a0]">
              <Loader2 className="w-5 h-5 animate-spin text-[#00a884]" />
              <span>Carregando funil de vendas...</span>
            </div>
          </div>
        ) : pipelines.length === 0 ? (
          <div className="h-full flex items-center justify-center">
            <div
              className={`max-w-md p-6 rounded-2xl border text-center space-y-2 ${
                darkMode ? 'bg-[#202c33] border-[#2a3942]' : 'bg-white border-[#e9edef]'
              }`}
            >
              <h2 className="font-semibold text-base">Nenhum funil cadastrado</h2>
              <p className={`text-xs ${darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'}`}>
                Não há funis ativos configurados para a empresa selecionada no momento.
              </p>
            </div>
          </div>
        ) : stages.length === 0 ? (
          <div className="h-full flex items-center justify-center">
            <div
              className={`max-w-md p-6 rounded-2xl border text-center space-y-3 ${
                darkMode ? 'bg-[#202c33] border-[#2a3942]' : 'bg-white border-[#e9edef]'
              }`}
            >
              <h2 className="font-semibold text-base">Funil sem etapas configuradas</h2>
              <p className={`text-xs ${darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'}`}>
                Adicione etapas ao funil para começar a organizar oportunidades.
              </p>
              {isAdminForCurrentPipeline && (
                <button
                  type="button"
                  onClick={() => setIsFunnelSettingsOpen(true)}
                  className="px-4 py-2 rounded-lg bg-[#00a884] hover:bg-[#02906f] text-white text-xs font-semibold cursor-pointer"
                >
                  Configurar etapas do funil
                </button>
              )}
            </div>
          </div>
        ) : viewMode === 'kanban' ? (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCorners}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
          >
            <div className="h-full flex gap-4 overflow-x-auto pb-2 items-stretch">
              {stages.map((stage) => (
                <KanbanStageColumn
                  key={stage.id}
                  stage={stage}
                  deals={dealsByStageMap.get(stage.id) || []}
                  darkMode={darkMode}
                  pendingDealIds={pendingDealIds}
                  allStages={stages}
                  lastCustomerMessageByConv={lastCustomerMessageByConv}
                  onAddDealInStage={(stId) => openCreateModal(stId)}
                  onOpenDetails={(d) => setSelectedDealId(d.id)}
                  onOpenConversation={onOpenConversation}
                  onRequestStageMove={(d, target) => handleRequestStageMove(d, target)}
                />
              ))}
            </div>

            <DragOverlay>
              {activeDragDeal ? (
                <div className="w-[300px]">
                  <DealCardContent
                    deal={activeDragDeal}
                    stages={stages}
                    darkMode={darkMode}
                    isPending={false}
                    isOverlay
                    lastCustomerMessage={
                      activeDragDeal.conversationId
                        ? lastCustomerMessageByConv.get(activeDragDeal.conversationId) ??
                          activeDragDeal.lastCustomerMessage
                        : activeDragDeal.lastCustomerMessage
                    }
                    onOpenDetails={() => {}}
                    onOpenConversation={() => {}}
                    onRequestStageMove={() => {}}
                  />
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>
        ) : (
          /* List View */
          <div
            className={`h-full rounded-2xl border overflow-auto ${
              darkMode ? 'bg-[#111b21] border-[#222e35]' : 'bg-white border-[#e9edef]'
            }`}
          >
            <table className="w-full text-left border-collapse text-xs">
              <thead
                className={`sticky top-0 z-10 border-b ${
                  darkMode ? 'bg-[#202c33] border-[#2a3942] text-[#aebac1]' : 'bg-[#f8fafb] border-[#e9edef] text-[#54656f]'
                }`}
              >
                <tr>
                  <th className="py-3 px-4 font-semibold">Oportunidade</th>
                  <th className="py-3 px-4 font-semibold">Contato</th>
                  <th className="py-3 px-4 font-semibold">Etapa</th>
                  <th className="py-3 px-4 font-semibold text-right">Valor</th>
                  <th className="py-3 px-4 font-semibold">Canal</th>
                  <th className="py-3 px-4 font-semibold">Responsável</th>
                  <th className="py-3 px-4 font-semibold">Previsão</th>
                  <th className="py-3 px-4 font-semibold text-right">Ações</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${darkMode ? 'divide-[#222e35]' : 'divide-[#e9edef]'}`}>
                {filteredDeals.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className={`py-10 text-center ${darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'}`}
                    >
                      Nenhuma oportunidade encontrada para os filtros selecionados.
                    </td>
                  </tr>
                ) : (
                  filteredDeals.map((deal) => {
                    const st = stages.find((s) => s.id === deal.stageId);
                    const contactName = deal.contact?.name || 'Contato';
                    const { isMetaAd, customTitle } = parseCRMDealDisplayTitle(
                      deal.title,
                      contactName
                    );
                    return (
                      <tr
                        key={deal.id}
                        onClick={() => setSelectedDealId(deal.id)}
                        className={`cursor-pointer transition-colors ${
                          darkMode ? 'hover:bg-[#182229]' : 'hover:bg-[#f8fafb]'
                        }`}
                      >
                        <td className="py-2.5 px-4 font-semibold">
                          <div className="inline-flex items-center gap-1.5 min-w-0">
                            <span className="truncate max-w-[220px]">
                              {customTitle || contactName}
                            </span>
                            {isMetaAd && (
                              <span
                                data-meta-ad="true"
                                title="Lead de anúncio da Meta (Meta Ads)"
                                aria-label="Lead de anúncio da Meta (Meta Ads)"
                                className={`inline-flex items-center justify-center shrink-0 rounded-full p-0.5 ${
                                  darkMode
                                    ? 'bg-[#1877f2]/20 text-[#60a5fa]'
                                    : 'bg-[#1877f2]/12 text-[#1877f2]'
                                }`}
                              >
                                <Megaphone className="w-3 h-3" />
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-4">
                          <div className="flex items-center gap-2">
                            <UserAvatar
                              name={contactName}
                              avatarUrl={deal.contact?.avatarUrl}
                              size="xs"
                              showBorder={false}
                            />
                            <div className="min-w-0">
                              <span className="block truncate max-w-[180px]">
                                {contactName}
                              </span>
                              {(() => {
                                const preview = deal.conversationId
                                  ? lastCustomerMessageByConv.get(deal.conversationId) ??
                                    deal.lastCustomerMessage
                                  : deal.lastCustomerMessage;
                                if (!preview?.text) return null;
                                return (
                                  <span
                                    className={`block truncate max-w-[200px] text-[10px] ${
                                      darkMode ? 'text-[#8696a0]' : 'text-[#667781]'
                                    }`}
                                    title={preview.text}
                                  >
                                    {preview.text}
                                  </span>
                                );
                              })()}
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          {st && (
                            <span className="inline-flex items-center gap-1.5">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: st.color }}
                              />
                              <span>{st.name}</span>
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-semibold tabular-nums text-[#00a884]">
                          {formatBRL(deal.dealValue)}
                        </td>
                        <td className="py-3 px-4 text-[#8696a0]">{deal.channelName || '—'}</td>
                        <td className="py-3 px-4 text-[#8696a0]">
                          {deal.assignedAgentName ? (
                            <span className="inline-flex items-center gap-1">
                              <User className="w-3 h-3" />
                              {deal.assignedAgentName}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-3 px-4 tabular-nums text-[#8696a0]">
                          {deal.expectedCloseDate
                            ? formatExpectedCloseDate(deal.expectedCloseDate)
                            : '—'}
                        </td>
                        <td
                          className="py-3 px-4 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {deal.conversationId && (
                            <button
                              type="button"
                              onClick={() => onOpenConversation(deal.conversationId!)}
                              className="inline-flex items-center gap-1 text-[#00a884] hover:underline font-medium cursor-pointer"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                              <span>Abrir chat</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </main>

      {/* Modals & Side Drawer */}
      <CRMDealModal
        isOpen={isCreateModalOpen}
        darkMode={darkMode}
        currentAccountId={currentAccount?.id || ''}
        availableAccounts={availableAccounts}
        draft={createDraft}
        onClose={() => {
          setIsCreateModalOpen(false);
          setCreateDraft(null);
        }}
        searchContactsForAccount={searchContactsForAccount}
        loadAccountCreationContext={loadAccountCreationContext}
        loadConversationsForContact={loadConversationsForContact}
        createDeal={createDeal}
        onOpenExistingDeal={(existingDeal) => {
          if (existingDeal.pipelineId && existingDeal.pipelineId !== selectedPipeline?.id) {
            onSelectPipeline(existingDeal.pipelineId);
          }
          setSelectedDealId(existingDeal.id);
        }}
        onDealCreated={(created) => {
          setSelectedDealId(created.id);
        }}
      />

      <CRMDealDetailDrawer
        deal={selectedDeal}
        stages={stages}
        agents={agents}
        darkMode={darkMode}
        isMoving={selectedDeal ? pendingDealIds.has(selectedDeal.id) : false}
        onClose={() => setSelectedDealId(null)}
        onOpenConversation={onOpenConversation}
        onUpdateDeal={updateDeal}
        onRequestStageMove={(d, target) => handleRequestStageMove(d, target)}
        loadDealDetailsData={loadDealDetailsData}
        addDealNote={addDealNote}
        conversationMessages={
          selectedDeal?.conversationId && messagesByConv
            ? messagesByConv[selectedDeal.conversationId] || []
            : []
        }
        channel={selectedDealChannel}
        windowSnapshot={
          selectedDeal?.conversationId && windowSnapshotsByConv
            ? windowSnapshotsByConv[selectedDeal.conversationId]
            : undefined
        }
        isWindowLoading={
          selectedDeal?.conversationId && windowLoadingByConv
            ? Boolean(windowLoadingByConv[selectedDeal.conversationId])
            : false
        }
        onLoadConversationMessages={onLoadConversationMessages}
        onRefreshWindow={onRefreshWindow}
        onSendMessage={onSendMessage}
      />

      <CRMStageTransitionModal
        isOpen={Boolean(pendingTransition)}
        deal={pendingTransition?.deal || null}
        targetStage={pendingTransition?.targetStage || null}
        darkMode={darkMode}
        isSubmitting={
          pendingTransition ? pendingDealIds.has(pendingTransition.deal.id) : false
        }
        onCancel={() => setPendingTransition(null)}
        onConfirm={async ({ lossReason, dealValue }) => {
          if (!pendingTransition) return;
          const { deal, targetStage, targetIndex } = pendingTransition;
          setPendingTransition(null);
          await moveDealStage(deal.id, targetStage.id, {
            targetIndex,
            lossReason,
            dealValue,
          });
        }}
      />

      <CRMFunnelSettingsModal
        isOpen={isFunnelSettingsOpen}
        pipeline={selectedPipeline}
        stages={stages}
        darkMode={darkMode}
        isAdmin={isAdminForCurrentPipeline}
        onClose={() => setIsFunnelSettingsOpen(false)}
        onRenamePipeline={renamePipeline}
        onUpdateStage={updateStageSettings}
        onReorderStages={reorderStages}
        onCreateStage={createStage}
      />
    </div>
  );
};
