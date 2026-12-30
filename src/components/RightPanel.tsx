import React, { useState, useEffect } from 'react';
import {
  X,
  Smartphone,
  Bot,
  UserCheck,
  Tag as TagIcon,
  Plus,
  StickyNote,
  DollarSign,
  Briefcase,
  Layers,
  ChevronRight,
  ShieldCheck,
  Check,
  AlertTriangle,
  Code,
  Globe,
  Instagram,
  MessageSquare,
  Mail,
  Phone,
  User,
  Pencil,
  Megaphone,
  ExternalLink,
  Image as ImageIcon,
  Video,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import {
  Contact,
  ContactCRMContext,
  AIStatus,
  Tag,
  CRMDeal,
  CRMRightPanelSyncState,
  CRMStage,
  CRMStageItem,
  SanitizedMetaAdReferral,
} from '../types';
import { TelegramIcon } from './TelegramIcon';
import { resolveConversationChannelInfo, ChannelSummary } from '../utils/channelDisplay';
import {
  formatBRL,
  getDealStatusLabel,
  getStagesForDealPipeline,
  isDealValueDifferent,
  parseDealValueInput,
  selectDefaultConversationDeal,
} from '../utils/crmHelpers';
import { CRMStageTransitionModal } from './crm/CRMStageTransitionModal';

interface RightPanelProps {
  contact: Contact;
  conversationId?: string;
  channelId?: string;
  channelName?: string;
  connectedChannels?: ChannelSummary[];
  onClose: () => void;
  onUpdateAIStatus: (status: AIStatus) => void;
  onToggleCoexistence: () => void;
  onUpdateDealStage: (stage: CRMStage) => void;
  onUpdateDealValue: (value: number) => void;
  onAddTag: (tag: Tag) => void;
  onRemoveTag: (tagId: string) => void;
  onAddNote: (text: string) => void;
  availableTags: Tag[];
  darkMode: boolean;
  onUpdateContactName?: (name: string) => void;
  onCreateCustomTag?: (name: string, color?: string) => Tag;
  leadAdReferral?: SanitizedMetaAdReferral | null;
  linkedOpenDeal?: { id: string; title: string; dealValue?: number } | null;
  crmContext?: ContactCRMContext | null;
  crmSyncState?: CRMRightPanelSyncState;
  crmError?: string | null;
  onRetryCRMSync?: () => void;
  onMoveCRMDealStage?: (
    deal: CRMDeal,
    targetStage: CRMStageItem,
    options?: { lossReason?: string | null; dealValue?: number }
  ) => Promise<{ success: boolean; deal?: CRMDeal; error?: string }>;
  onUpdateCRMDealValue?: (
    deal: CRMDeal,
    nextValue: number
  ) => Promise<{ success: boolean; deal?: CRMDeal; error?: string }>;
  onCreateDealFromChat?: () => void;
  onOpenExistingDealInCRM?: (dealId: string) => void;
}

export const PRESET_TAG_COLORS = [
  '#00a884',
  '#3b82f6',
  '#6366f1',
  '#8b5cf6',
  '#ec4899',
  '#f59e0b',
  '#ef4444',
  '#06b6d4',
  '#10b981',
  '#64748b',
];

export const RightPanel: React.FC<RightPanelProps> = ({
  contact,
  conversationId,
  channelId,
  channelName,
  connectedChannels = [],
  onClose,
  onUpdateAIStatus,
  onToggleCoexistence,
  onUpdateDealStage,
  onUpdateDealValue,
  onAddTag,
  onRemoveTag,
  onAddNote,
  availableTags,
  darkMode,
  onUpdateContactName,
  onCreateCustomTag,
  leadAdReferral = null,
  linkedOpenDeal = null,
  crmContext = null,
  crmSyncState,
  crmError = null,
  onRetryCRMSync,
  onMoveCRMDealStage,
  onUpdateCRMDealValue,
  onCreateDealFromChat,
  onOpenExistingDealInCRM,
}) => {
  const [newNoteText, setNewNoteText] = useState('');
  const [dealValInput, setDealValInput] = useState(() => {
    if (crmContext?.hasCRMConfigured) {
      const initialDeal = selectDefaultConversationDeal(
        crmContext.deals || [],
        conversationId,
        crmContext.pipelines || []
      );
      return initialDeal && Number.isFinite(initialDeal.dealValue)
        ? initialDeal.dealValue.toFixed(2)
        : '';
    }
    return contact.crm.dealValue?.toString() || '';
  });
  const [isDealValueFocused, setIsDealValueFocused] = useState(false);
  const [selectedDealId, setSelectedDealId] = useState<string>('');
  const [isSavingDeal, setIsSavingDeal] = useState(false);
  const [localCrmError, setLocalCrmError] = useState<string | null>(null);
  const [pendingTransition, setPendingTransition] = useState<{
    deal: CRMDeal;
    targetStage: CRMStageItem;
  } | null>(null);
  const [showTagDropdown, setShowTagDropdown] = useState(false);
  const [isCreatingNewTag, setIsCreatingNewTag] = useState(false);
  const [newTagNameInput, setNewTagNameInput] = useState('');
  const [newTagColorInput, setNewTagColorInput] = useState('#00a884');
  const [showJsonPreview, setShowJsonPreview] = useState(false);
  const [isEditingName, setIsEditingName] = useState(false);
  const [editedName, setEditedName] = useState(contact.name);
  const [adThumbError, setAdThumbError] = useState(false);

  const hasCRMConfigured = Boolean(crmContext?.hasCRMConfigured);
  const crmDeals = crmContext?.deals || [];
  const crmPipelines = crmContext?.pipelines || [];
  const crmStages = crmContext?.stages || [];

  const effectiveSyncState: CRMRightPanelSyncState =
    crmSyncState || (hasCRMConfigured ? 'synced' : 'legacy');

  // Mantém a oportunidade selecionada coerente ao trocar de conversa ou atualizar lista
  useEffect(() => {
    setLocalCrmError(null);
    if (!hasCRMConfigured || crmDeals.length === 0) {
      setSelectedDealId('');
      return;
    }
    setSelectedDealId((prev) => {
      if (prev && crmDeals.some((d) => d.id === prev)) return prev;
      const preferred = selectDefaultConversationDeal(crmDeals, conversationId, crmPipelines);
      return preferred?.id || crmDeals[0].id;
    });
  }, [contact.id, conversationId, hasCRMConfigured, crmDeals, crmPipelines]);

  const activeDeal: CRMDeal | null = hasCRMConfigured
    ? crmDeals.find((d) => d.id === selectedDealId) ||
      selectDefaultConversationDeal(crmDeals, conversationId, crmPipelines)
    : null;

  const activePipeline = activeDeal
    ? crmPipelines.find((p) => p.id === activeDeal.pipelineId) || null
    : null;

  const activeDealStages = activeDeal
    ? getStagesForDealPipeline(crmStages, activeDeal.pipelineId)
    : [];

  const hasOpenDealForContact = crmDeals.some((d) => d.status === 'open');

  // Sincroniza o input de valor com o valor real do CRM (deals.deal_value)
  useEffect(() => {
    if (isDealValueFocused) return;
    if (hasCRMConfigured) {
      if (activeDeal) {
        setDealValInput(
          Number.isFinite(activeDeal.dealValue) ? activeDeal.dealValue.toFixed(2) : '0.00'
        );
      } else {
        setDealValInput('');
      }
      return;
    }
    setDealValInput(contact.crm.dealValue !== undefined ? String(contact.crm.dealValue) : '');
  }, [
    hasCRMConfigured,
    activeDeal?.id,
    activeDeal?.dealValue,
    activeDeal?.updatedAt,
    contact.id,
    contact.crm.dealValue,
    isDealValueFocused,
  ]);

  const parsedCurrentInput = parseDealValueInput(dealValInput);
  const isDealValueDirty = Boolean(
    hasCRMConfigured &&
      activeDeal &&
      parsedCurrentInput !== null &&
      isDealValueDifferent(parsedCurrentInput, activeDeal.dealValue)
  );

  useEffect(() => {
    setEditedName(contact.name);
    setIsEditingName(false);
  }, [contact.id, contact.name]);

  useEffect(() => {
    setAdThumbError(false);
  }, [leadAdReferral?.thumbnailUrl, contact.id]);

  const handleSaveName = () => {
    if (editedName.trim() && onUpdateContactName) {
      onUpdateContactName(editedName.trim());
    }
    setIsEditingName(false);
  };

  const handleAddNoteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNoteText.trim()) return;
    onAddNote(newNoteText.trim());
    setNewNoteText('');
  };

  const handleSaveCRMDealValue = async () => {
    if (!hasCRMConfigured || !activeDeal || !onUpdateCRMDealValue) {
      const num = parseDealValueInput(dealValInput);
      if (num !== null) onUpdateDealValue(num);
      return;
    }
    const parsed = parseDealValueInput(dealValInput);
    if (parsed === null) {
      setLocalCrmError('Informe um valor numérico válido (maior ou igual a zero).');
      return;
    }
    if (!isDealValueDifferent(parsed, activeDeal.dealValue)) {
      setDealValInput(activeDeal.dealValue.toFixed(2));
      return;
    }
    setLocalCrmError(null);
    setIsSavingDeal(true);
    try {
      const result = await onUpdateCRMDealValue(activeDeal, parsed);
      if (!result.success) {
        setLocalCrmError(result.error || 'Erro ao atualizar valor da oportunidade.');
        return;
      }
      const savedValue = result.deal?.dealValue ?? parsed;
      setDealValInput(savedValue.toFixed(2));
    } finally {
      setIsSavingDeal(false);
    }
  };

  const handleSelectCRMStage = async (targetStage: CRMStageItem) => {
    if (!activeDeal || !onMoveCRMDealStage || isSavingDeal) return;
    if (activeDeal.stageId === targetStage.id) return;

    // Etapas ganho/perdido usam o mesmo modal de transição do Kanban
    if (targetStage.stageType === 'won' || targetStage.stageType === 'lost') {
      setPendingTransition({ deal: activeDeal, targetStage });
      return;
    }

    setLocalCrmError(null);
    setIsSavingDeal(true);
    try {
      const result = await onMoveCRMDealStage(activeDeal, targetStage);
      if (!result.success) {
        setLocalCrmError(result.error || 'Erro ao atualizar etapa da oportunidade.');
      }
    } finally {
      setIsSavingDeal(false);
    }
  };

  const handleConfirmStageTransition = async (payload: {
    lossReason?: string | null;
    dealValue?: number;
  }) => {
    if (!pendingTransition || !onMoveCRMDealStage) {
      setPendingTransition(null);
      return;
    }
    setLocalCrmError(null);
    setIsSavingDeal(true);
    try {
      const result = await onMoveCRMDealStage(
        pendingTransition.deal,
        pendingTransition.targetStage,
        payload
      );
      if (!result.success) {
        setLocalCrmError(result.error || 'Erro ao mover oportunidade.');
      } else {
        setPendingTransition(null);
      }
    } finally {
      setIsSavingDeal(false);
    }
  };

  // Funil legado (usado exclusivamente quando a empresa ainda não possui funis configurados no CRM)
  const legacyStages: { key: CRMStage; label: string; color: string }[] = [
    { key: 'novo_lead', label: '1. Novo Lead', color: 'bg-blue-500' },
    { key: 'qualificado', label: '2. Qualificado', color: 'bg-indigo-500' },
    { key: 'agendado', label: '3. Agendado', color: 'bg-amber-500' },
    { key: 'ganho', label: '4. Ganho (Fechado)', color: 'bg-emerald-500' },
    { key: 'perdido', label: '5. Perdido', color: 'bg-rose-500' },
  ];

  // Normalização de estágio legado
  const currentStageKey = ((): CRMStage => {
    const s = contact.crm.dealStage as string;
    if (s === 'lead' || s === 'novo_lead') return 'novo_lead';
    if (s === 'contacted' || s === 'qualificado') return 'qualificado';
    if (s === 'proposal' || s === 'negotiation' || s === 'agendado') return 'agendado';
    if (s === 'won' || s === 'ganho') return 'ganho';
    if (s === 'lost' || s === 'perdido') return 'perdido';
    return 'novo_lead';
  })();

  const channelInfo = resolveConversationChannelInfo(
    { channelId: channelId || contact.channelId, channelName, contact },
    connectedChannels
  );

  const channelCombinedLabel =
    channelInfo.hasCustomName &&
    channelInfo.displayName.toLowerCase() !== channelInfo.platformLabel.toLowerCase()
      ? `${channelInfo.platformLabel} • ${channelInfo.displayName}`
      : channelInfo.platformLabel;

  const getChannelIcon = () => {
    switch (channelInfo.channelType) {
      case 'telegram':
        return <TelegramIcon className="w-4 h-4 text-[#0088cc]" />;
      case 'instagram':
        return <Instagram className="w-4 h-4 text-pink-500" />;
      case 'webchat':
        return <Globe className="w-4 h-4 text-blue-500" />;
      case 'whatsapp':
      default:
        return <MessageSquare className="w-4 h-4 text-[#25d366]" />;
    }
  };

  return (
    <div
      className={`w-full xl:w-80 2xl:w-96 flex flex-col h-full border-l shrink-0 transition-colors duration-200 ${
        darkMode ? 'bg-[#111b21] border-[#222e35] text-[#e9edef]' : 'bg-[#f0f2f5] border-[#e9edef] text-[#111b21]'
      }`}
    >
      {/* Panel Header */}
      <div
        className={`px-4 py-3 flex items-center justify-between border-b ${
          darkMode ? 'bg-[#202c33] border-[#222e35]' : 'bg-white border-[#e9edef]'
        }`}
      >
        <div className="flex items-center gap-2 font-semibold text-sm">
          <Briefcase className="w-4 h-4 text-[#00a884]" />
          <span>Dados do Cliente & CRM</span>
        </div>
        <button
          id="btn-close-right-panel"
          onClick={onClose}
          className={`p-1.5 rounded-full ${
            darkMode ? 'hover:bg-[#374248] text-[#8696a0]' : 'hover:bg-[#f0f2f5] text-[#54656f]'
          }`}
          title="Fechar painel"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar">
        {/* Profile Card */}
        <div
          className={`p-4 rounded-xl border flex flex-col items-center text-center ${
            darkMode ? 'bg-[#202c33] border-[#222e35]' : 'bg-white border-[#e9edef]'
          }`}
        >
          <div className="relative mb-3">
            <img
              src={contact.avatarUrl}
              alt={contact.name}
              className="w-20 h-20 rounded-full object-cover ring-4 ring-[#00a884]/20"
            />
            <div
              className={`absolute bottom-0 right-0 w-6 h-6 rounded-full border-2 ${
                darkMode ? 'border-[#202c33]' : 'border-white'
              } flex items-center justify-center shadow-md ${
                contact.channel === 'telegram'
                  ? 'bg-[#0088cc] text-white'
                  : contact.channel === 'instagram'
                  ? 'bg-gradient-to-tr from-[#f09433] via-[#e6683c] to-[#bc1888] text-white'
                  : contact.channel === 'webchat'
                  ? 'bg-[#00a884] text-white'
                  : 'bg-[#25d366] text-white'
              }`}
              title={`Canal: ${channelCombinedLabel}`}
            >
              {contact.channel === 'telegram' ? (
                <TelegramIcon className="w-3.5 h-3.5" />
              ) : contact.channel === 'instagram' ? (
                <Instagram className="w-3.5 h-3.5" />
              ) : contact.channel === 'webchat' ? (
                <Globe className="w-3.5 h-3.5" />
              ) : (
                <MessageSquare className="w-3.5 h-3.5 fill-current" />
              )}
            </div>
          </div>

          {/* Nome com suporte a edição imediata */}
          {isEditingName ? (
            <div className="flex items-center gap-1.5 w-full max-w-[240px]">
              <input
                type="text"
                autoFocus
                value={editedName}
                onChange={(e) => setEditedName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSaveName();
                  if (e.key === 'Escape') setIsEditingName(false);
                }}
                className={`flex-1 px-2.5 py-1 text-sm rounded-lg border outline-hidden transition-all ${
                  darkMode
                    ? 'bg-[#111b21] border-[#00a884] text-[#e9edef]'
                    : 'bg-white border-[#00a884] text-[#111b21]'
                }`}
              />
              <button
                type="button"
                onClick={handleSaveName}
                title="Salvar nome"
                className="p-1.5 bg-[#00a884] text-white rounded-lg hover:bg-[#02906f] transition-colors cursor-pointer shrink-0"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-center gap-2 group max-w-full">
              <h3 className="font-bold text-base truncate max-w-[200px]" title={contact.name}>
                {contact.name}
              </h3>
              {onUpdateContactName && (
                <button
                  type="button"
                  onClick={() => setIsEditingName(true)}
                  title="Editar nome do contato"
                  className="p-1 text-gray-400 hover:text-[#00a884] rounded-md transition-colors cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Dados cadastrais */}
          <div className="w-full mt-3 pt-3 border-t border-gray-700/30 text-xs space-y-1.5 text-left">
            <div className="flex items-start gap-2 text-gray-400">
              <span className="shrink-0 mt-0.5">{getChannelIcon()}</span>
              <div className="min-w-0 flex-1">
                <div
                  id="right-panel-channel-name"
                  className={`font-medium truncate ${darkMode ? 'text-[#e9edef]' : 'text-[#111b21]'}`}
                  title={channelCombinedLabel}
                >
                  {channelCombinedLabel}
                </div>
                {channelInfo.identifier &&
                  channelInfo.identifier.toLowerCase() !== channelInfo.displayName.toLowerCase() && (
                    <div className={`text-[11px] truncate ${darkMode ? 'text-[#8696a0]' : 'text-gray-500'}`}>
                      Conexão: {channelInfo.identifier}
                    </div>
                  )}
              </div>
            </div>
            {contact.phone && (
              <div className="flex items-center gap-2 text-gray-400">
                <Phone className="w-3.5 h-3.5 shrink-0" />
                <span className={`truncate ${darkMode ? 'text-gray-300' : 'text-gray-700'}`}>{contact.phone}</span>
              </div>
            )}
            {contact.instagramUsername && (
              <div className="flex items-center gap-2 text-gray-400">
                <Instagram className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate text-gray-300">@{contact.instagramUsername.replace('@', '')}</span>
              </div>
            )}
            {contact.email && (
              <div className="flex items-center gap-2 text-gray-400">
                <Mail className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate text-gray-300">{contact.email}</span>
              </div>
            )}
          </div>
        </div>

        {/* Origem do lead (Meta Ads) — exibida apenas quando houver mensagem com referral.source_type === 'ad' */}
        {leadAdReferral && (
          <div
            data-testid="right-panel-lead-origin"
            className={`p-3.5 rounded-xl border ${
              darkMode ? 'bg-[#202c33] border-[#222e35]' : 'bg-white border-[#e9edef]'
            }`}
          >
            <div className="flex items-center justify-between mb-2.5 gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-xs text-[#00a884]">
                <Megaphone className="w-3.5 h-3.5 shrink-0" />
                <span>Origem do lead</span>
              </div>
              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border shrink-0 ${
                  darkMode
                    ? 'bg-[#00a884]/15 text-[#34d399] border-[#00a884]/30'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                }`}
              >
                Meta Ads
              </span>
            </div>

            <div className="flex items-start gap-2.5">
              {(leadAdReferral.thumbnailUrl || leadAdReferral.mediaType) && (
                <div
                  className={`w-14 h-14 rounded-lg overflow-hidden shrink-0 flex items-center justify-center border ${
                    darkMode
                      ? 'bg-[#111b21] border-[#2a3942] text-[#8696a0]'
                      : 'bg-[#f0f2f5] border-[#d1d7db] text-[#667781]'
                  }`}
                >
                  {leadAdReferral.thumbnailUrl && !adThumbError ? (
                    <img
                      src={leadAdReferral.thumbnailUrl}
                      alt={leadAdReferral.headline || 'Miniatura do anúncio'}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onError={() => setAdThumbError(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : leadAdReferral.mediaType === 'video' ? (
                    <Video className="w-5 h-5 text-[#00a884]" aria-label="Vídeo" />
                  ) : (
                    <ImageIcon className="w-5 h-5 text-[#00a884]" aria-label="Imagem" />
                  )}
                </div>
              )}

              <div className="min-w-0 flex-1 space-y-1 text-xs">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className={darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'}>Origem:</span>
                  <span className={`font-semibold ${darkMode ? 'text-[#e9edef]' : 'text-[#111b21]'}`}>
                    Meta Ads
                  </span>
                </div>

                {leadAdReferral.headline && (
                  <div>
                    <span className={`block text-[11px] ${darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'}`}>
                      Título do anúncio
                    </span>
                    <p
                      className={`font-medium leading-snug line-clamp-2 break-words ${
                        darkMode ? 'text-[#e9edef]' : 'text-[#111b21]'
                      }`}
                    >
                      {leadAdReferral.headline}
                    </p>
                  </div>
                )}

                {leadAdReferral.mediaTypeLabel && (
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <span className={darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'}>
                      Formato da mídia:
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 font-medium ${
                        darkMode ? 'text-[#d1d7db]' : 'text-[#111b21]'
                      }`}
                    >
                      {leadAdReferral.mediaType === 'video' ? (
                        <Video className="w-3 h-3 text-[#00a884]" />
                      ) : (
                        <ImageIcon className="w-3 h-3 text-[#00a884]" />
                      )}
                      <span>{leadAdReferral.mediaTypeLabel}</span>
                    </span>
                  </div>
                )}

                {leadAdReferral.sourceId && (
                  <div className="flex items-center gap-1.5 text-[11px] min-w-0">
                    <span className={`shrink-0 ${darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'}`}>
                      ID do anúncio:
                    </span>
                    <span
                      className={`font-mono truncate ${
                        darkMode ? 'text-[#d1d7db]' : 'text-[#111b21]'
                      }`}
                      title={leadAdReferral.sourceId}
                    >
                      {leadAdReferral.sourceId}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {leadAdReferral.sourceUrl && (
              <div className="mt-2.5 pt-2 border-t border-gray-700/20">
                <a
                  href={leadAdReferral.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex items-center gap-1.5 text-xs font-medium hover:underline underline-offset-2 ${
                    darkMode ? 'text-[#53bdeb]' : 'text-[#027eb5]'
                  }`}
                >
                  <span>Visualizar publicação</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </a>
              </div>
            )}
          </div>
        )}

        {/* Funil de Vendas (Fonte oficial: deals, crm_pipelines, crm_stages | Fallback legado se sem CRM) */}
        <div
          data-testid="right-panel-funnel-card"
          className={`p-3.5 rounded-xl border ${
            darkMode ? 'bg-[#202c33] border-[#222e35]' : 'bg-white border-[#e9edef]'
          }`}
        >
          <div className="flex items-center justify-between mb-2.5 gap-2">
            <div className="flex items-center gap-1.5 font-semibold text-xs text-[#00a884] min-w-0">
              <Layers className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Funil de Vendas</span>
            </div>
            {isSavingDeal ? (
              <span className="inline-flex items-center gap-1 text-[10px] text-[#00a884] shrink-0">
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>Salvando...</span>
              </span>
            ) : effectiveSyncState === 'loading' ? (
              <span className="inline-flex items-center gap-1 text-[10px] text-gray-400 shrink-0">
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>Carregando...</span>
              </span>
            ) : effectiveSyncState === 'error' || localCrmError ? (
              <span className="inline-flex items-center gap-1 text-[10px] text-rose-400 shrink-0">
                <AlertTriangle className="w-3 h-3" />
                <span>Erro ao sincronizar</span>
              </span>
            ) : isDealValueDirty ? (
              <span className="text-[10px] text-amber-400 shrink-0">Alteração pendente</span>
            ) : hasCRMConfigured && effectiveSyncState === 'synced' ? (
              <span
                id="right-panel-sync-badge"
                className="inline-flex items-center gap-1 text-[10px] text-[#00a884] shrink-0"
              >
                <Check className="w-3 h-3" />
                <span>Sincronizado</span>
              </span>
            ) : effectiveSyncState === 'legacy' ? (
              <span className="text-[10px] text-gray-400 shrink-0">Funil legado</span>
            ) : null}
          </div>

          {localCrmError && (
            <div
              className={`mb-2.5 p-2 rounded-lg border text-[11px] flex items-start gap-1.5 ${
                darkMode
                  ? 'bg-rose-950/35 border-rose-500/40 text-rose-200'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-500" />
              <span className="break-words">{localCrmError}</span>
            </div>
          )}

          {effectiveSyncState === 'loading' && !hasCRMConfigured ? (
            <div className="space-y-2 py-2">
              <div className={`h-8 rounded-lg animate-pulse ${darkMode ? 'bg-[#111b21]' : 'bg-gray-100'}`} />
              <div className={`h-8 rounded-lg animate-pulse ${darkMode ? 'bg-[#111b21]' : 'bg-gray-100'}`} />
              <div className={`h-8 rounded-lg animate-pulse ${darkMode ? 'bg-[#111b21]' : 'bg-gray-100'}`} />
            </div>
          ) : effectiveSyncState === 'error' && !hasCRMConfigured ? (
            <div
              className={`p-3 rounded-lg border text-xs space-y-2 ${
                darkMode
                  ? 'bg-[#111b21] border-rose-500/30 text-[#d1d7db]'
                  : 'bg-rose-50/60 border-rose-200 text-[#111b21]'
              }`}
            >
              <p className="text-[11px] leading-relaxed">
                {crmError || 'Não foi possível carregar os dados comerciais do CRM.'}
              </p>
              {onRetryCRMSync && (
                <button
                  type="button"
                  onClick={onRetryCRMSync}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-[#00a884] hover:bg-[#02906f] text-white transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Tentar novamente</span>
                </button>
              )}
            </div>
          ) : hasCRMConfigured ? (
            crmDeals.length === 0 || !activeDeal ? (
              <div className="space-y-2.5">
                <div
                  className={`p-3 rounded-lg border text-xs ${
                    darkMode
                      ? 'bg-[#111b21] border-[#2a3942] text-[#aebac1]'
                      : 'bg-gray-50 border-gray-200 text-[#54656f]'
                  }`}
                >
                  <p className={`font-medium mb-0.5 ${darkMode ? 'text-[#e9edef]' : 'text-[#111b21]'}`}>
                    Nenhuma oportunidade vinculada
                  </p>
                  <p className="text-[11px] leading-relaxed">
                    Crie uma oportunidade para gerenciar etapa e valor diretamente pelo funil real do CRM.
                  </p>
                </div>
                {onCreateDealFromChat && (
                  <button
                    type="button"
                    id="btn-right-panel-create-crm-deal"
                    onClick={onCreateDealFromChat}
                    className="w-full py-2 px-3 rounded-lg bg-[#00a884] hover:bg-[#02906f] text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Criar oportunidade no Funil</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                {/* Seletor quando existem múltiplas oportunidades para o contato */}
                {crmDeals.length > 1 && (
                  <div>
                    <label
                      htmlFor="select-right-panel-crm-deal"
                      className={`block text-[11px] font-medium mb-1 ${
                        darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'
                      }`}
                    >
                      Oportunidades deste contato ({crmDeals.length})
                    </label>
                    <select
                      id="select-right-panel-crm-deal"
                      value={activeDeal.id}
                      onChange={(e) => {
                        setLocalCrmError(null);
                        setSelectedDealId(e.target.value);
                      }}
                      className={`w-full px-2.5 py-1.5 rounded-lg text-xs border focus:outline-none focus:border-[#00a884] ${
                        darkMode
                          ? 'bg-[#111b21] border-[#2a3942] text-[#e9edef]'
                          : 'bg-gray-50 border-gray-300 text-[#111b21]'
                      }`}
                    >
                      {crmDeals.map((d) => {
                        const pipeName =
                          crmPipelines.find((p) => p.id === d.pipelineId)?.name || 'Funil';
                        const statusLbl = getDealStatusLabel(d.status);
                        const convTag =
                          conversationId && d.conversationId === conversationId
                            ? ' · esta conversa'
                            : '';
                        return (
                          <option key={d.id} value={d.id}>
                            {d.title} — {pipeName} ({statusLbl} · {formatBRL(d.dealValue)}){convTag}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                )}

                {/* Cabeçalho da oportunidade selecionada */}
                <div
                  className={`p-2.5 rounded-lg border text-[11px] ${
                    darkMode ? 'bg-[#111b21] border-[#2a3942]' : 'bg-gray-50 border-gray-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={`font-semibold truncate ${
                        darkMode ? 'text-[#e9edef]' : 'text-[#111b21]'
                      }`}
                      title={activeDeal.title}
                    >
                      {activeDeal.title}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                        activeDeal.status === 'won'
                          ? darkMode
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-emerald-50 text-emerald-700'
                          : activeDeal.status === 'lost'
                          ? darkMode
                            ? 'bg-rose-500/15 text-rose-300'
                            : 'bg-rose-50 text-rose-700'
                          : darkMode
                          ? 'bg-blue-500/15 text-blue-300'
                          : 'bg-blue-50 text-blue-700'
                      }`}
                    >
                      {getDealStatusLabel(activeDeal.status)}
                    </span>
                  </div>
                  <div
                    className={`mt-1 flex items-center justify-between gap-2 text-[10px] ${
                      darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'
                    }`}
                  >
                    <span className="truncate">{activePipeline?.name || 'Funil do CRM'}</span>
                    <span className="font-semibold tabular-nums shrink-0">
                      {formatBRL(activeDeal.dealValue)}
                    </span>
                  </div>
                  {conversationId &&
                    activeDeal.conversationId &&
                    activeDeal.conversationId !== conversationId && (
                      <p className={`mt-1 text-[10px] ${darkMode ? 'text-amber-300/90' : 'text-amber-700'}`}>
                        Vinculada a outro atendimento deste contato
                      </p>
                    )}
                </div>

                {/* Etapas dinâmicas ativas do funil ao qual a oportunidade pertence */}
                <div className="grid grid-cols-1 gap-1.5">
                  {activeDealStages.map((st) => {
                    const isCurrent = activeDeal.stageId === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        id={`btn-crm-stage-${st.id}`}
                        disabled={isSavingDeal}
                        onClick={() => void handleSelectCRMStage(st)}
                        className={`flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-all cursor-pointer disabled:opacity-60 ${
                          isCurrent
                            ? 'bg-[#00a884] text-white shadow-sm ring-1 ring-white/20'
                            : darkMode
                            ? 'bg-[#111b21] hover:bg-[#2a3942] text-gray-300'
                            : 'bg-gray-100 hover:bg-gray-200 text-gray-700'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{
                              backgroundColor: isCurrent ? '#ffffff' : st.color || '#00a884',
                            }}
                          />
                          <span className="truncate">{st.name}</span>
                        </div>
                        {isCurrent && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                  {activeDealStages.length === 0 && (
                    <p className={`text-[11px] italic ${darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'}`}>
                      Nenhuma etapa ativa encontrada neste funil.
                    </p>
                  )}
                </div>

                {/* Valor real da oportunidade (deals.deal_value) */}
                <div className="mt-3 pt-3 border-t border-gray-700/30">
                  <label
                    htmlFor="input-deal-value"
                    className={`block text-[11px] font-medium mb-1 ${
                      darkMode ? 'text-gray-400' : 'text-[#54656f]'
                    }`}
                  >
                    Valor da Negociação (R$)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <div className="relative flex-1">
                      <span className="absolute left-3 top-2 text-xs text-gray-400">R$</span>
                      <input
                        id="input-deal-value"
                        type="number"
                        step="0.01"
                        min="0"
                        value={dealValInput}
                        disabled={isSavingDeal}
                        onFocus={() => setIsDealValueFocused(true)}
                        onChange={(e) => {
                          setLocalCrmError(null);
                          setDealValInput(e.target.value);
                        }}
                        onBlur={() => {
                          setIsDealValueFocused(false);
                          void handleSaveCRMDealValue();
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.currentTarget.blur();
                          } else if (e.key === 'Escape') {
                            setDealValInput(activeDeal.dealValue.toFixed(2));
                            setLocalCrmError(null);
                            e.currentTarget.blur();
                          }
                        }}
                        placeholder="0.00"
                        className={`w-full pl-9 pr-3 py-1.5 rounded-lg text-xs border tabular-nums ${
                          darkMode
                            ? 'bg-[#111b21] border-gray-700 text-[#e9edef]'
                            : 'bg-gray-50 border-gray-300 text-[#111b21]'
                        } focus:outline-none focus:border-[#00a884] disabled:opacity-60`}
                      />
                    </div>
                    {isDealValueDirty && (
                      <button
                        type="button"
                        id="btn-save-deal-value"
                        disabled={isSavingDeal}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => void handleSaveCRMDealValue()}
                        title="Salvar valor"
                        className="p-2 rounded-lg bg-[#00a884] hover:bg-[#02906f] text-white transition-colors cursor-pointer disabled:opacity-60 shrink-0"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Ações rápidas com o módulo CRM */}
                <div className="pt-2 border-t border-gray-700/30 space-y-2">
                  {onOpenExistingDealInCRM && (
                    <button
                      type="button"
                      id="btn-right-panel-open-crm-deal"
                      onClick={() => onOpenExistingDealInCRM(activeDeal.id)}
                      className={`w-full py-2 px-3 rounded-lg border text-xs font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        darkMode
                          ? 'bg-[#111b21] border-[#00a884]/40 text-[#00a884] hover:bg-[#182229]'
                          : 'bg-emerald-50/70 border-[#00a884]/40 text-[#008f6f] hover:bg-emerald-50'
                      }`}
                    >
                      <span className="truncate">Abrir oportunidade: {activeDeal.title}</span>
                      <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  )}
                  {!hasOpenDealForContact && onCreateDealFromChat && (
                    <button
                      type="button"
                      id="btn-right-panel-create-crm-deal"
                      onClick={onCreateDealFromChat}
                      className="w-full py-2 px-3 rounded-lg bg-[#00a884] hover:bg-[#02906f] text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Criar nova oportunidade</span>
                    </button>
                  )}
                </div>
              </div>
            )
          ) : (
            /* Compatibilidade para empresas sem funis configurados no CRM */
            <>
              <div className="grid grid-cols-1 gap-1.5">
                {legacyStages.map((st) => {
                  const isCurrent = currentStageKey === st.key;
                  return (
                    <button
                      key={st.key}
                      id={`btn-stage-${st.key}`}
                      onClick={() => onUpdateDealStage(st.key)}
                      className={`flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-all ${
                        isCurrent
                          ? 'bg-[#00a884] text-white shadow-sm ring-1 ring-white/20'
                          : darkMode
                          ? 'bg-[#111b21] hover:bg-[#2a3942] text-gray-300'
                          : 'bg-gray-100 hover:bg-gray-200 text-gray-700'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-2 h-2 rounded-full ${
                            isCurrent ? 'bg-white' : st.color
                          }`}
                        />
                        <span>{st.label}</span>
                      </div>
                      {isCurrent && <Check className="w-3.5 h-3.5" />}
                    </button>
                  );
                })}
              </div>

              {(linkedOpenDeal || onCreateDealFromChat) && (
                <div className="mt-3 pt-3 border-t border-gray-700/30">
                  {linkedOpenDeal && onOpenExistingDealInCRM ? (
                    <button
                      type="button"
                      id="btn-right-panel-open-crm-deal"
                      onClick={() => onOpenExistingDealInCRM(linkedOpenDeal.id)}
                      className={`w-full py-2 px-3 rounded-lg border text-xs font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        darkMode
                          ? 'bg-[#111b21] border-[#00a884]/40 text-[#00a884] hover:bg-[#182229]'
                          : 'bg-emerald-50/70 border-[#00a884]/40 text-[#008f6f] hover:bg-emerald-50'
                      }`}
                    >
                      <span className="truncate">Abrir oportunidade: {linkedOpenDeal.title}</span>
                      <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  ) : onCreateDealFromChat ? (
                    <button
                      type="button"
                      id="btn-right-panel-create-crm-deal"
                      onClick={onCreateDealFromChat}
                      className="w-full py-2 px-3 rounded-lg bg-[#00a884] hover:bg-[#02906f] text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Criar oportunidade no Funil</span>
                    </button>
                  ) : null}
                </div>
              )}
            </>
          )}
        </div>

        {/* Tags / Etiquetas (tags text[]) */}
        <div
          className={`p-3.5 rounded-xl border ${
            darkMode ? 'bg-[#202c33] border-[#222e35]' : 'bg-white border-[#e9edef]'
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-1.5 font-semibold text-xs text-[#00a884]">
              <TagIcon className="w-3.5 h-3.5" />
              <span>Etiquetas (tags)</span>
            </div>
            <button
              id="btn-add-tag-dropdown"
              onClick={() => setShowTagDropdown(!showTagDropdown)}
              className="p-1 rounded-md hover:bg-[#111b21] text-xs flex items-center gap-1 text-[#53bdeb]"
            >
              <Plus className="w-3 h-3" />
              <span>Adicionar</span>
            </button>
          </div>

          {showTagDropdown && (
            <div
              className={`p-3 mb-2.5 rounded-xl border space-y-2.5 shadow-lg animate-in fade-in duration-150 ${
                darkMode ? 'bg-[#182229] border-[#2a3942]' : 'bg-gray-50 border-gray-200'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#8696a0]">Etiquetas Disponíveis:</span>
                <button
                  type="button"
                  onClick={() => setIsCreatingNewTag(!isCreatingNewTag)}
                  className="text-[11px] text-[#00a884] hover:underline font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>{isCreatingNewTag ? 'Fechar Criação' : 'Criar Nova'}</span>
                </button>
              </div>

              {/* Lista de tags existentes */}
              <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto custom-scrollbar pr-0.5">
                {availableTags.map((tag) => {
                  const isAssigned = (contact.tags || []).some(
                    (t) => t.id === tag.id || t.name.toLowerCase() === tag.name.toLowerCase()
                  );
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      disabled={isAssigned}
                      onClick={() => {
                        onAddTag(tag);
                      }}
                      style={{
                        backgroundColor: isAssigned ? '#374248' : tag.color,
                        color: tag.textColor || '#fff',
                        opacity: isAssigned ? 0.6 : 1,
                      }}
                      className={`px-2 py-1 rounded-md text-[10px] font-bold uppercase transition-all flex items-center gap-1 shadow-xs ${
                        isAssigned ? 'cursor-not-allowed line-through' : 'hover:scale-105 cursor-pointer'
                      }`}
                    >
                      <span>{isAssigned ? '✓ ' + tag.name : '+ ' + tag.name}</span>
                    </button>
                  );
                })}
              </div>

              {/* Formulário para Criar Nova Etiqueta Customizada */}
              {isCreatingNewTag && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newTagNameInput.trim()) return;
                    let tagToAssign: Tag;
                    if (onCreateCustomTag) {
                      tagToAssign = onCreateCustomTag(newTagNameInput.trim(), newTagColorInput);
                    } else {
                      tagToAssign = {
                        id: `tag-${Date.now()}`,
                        name: newTagNameInput.trim(),
                        color: newTagColorInput,
                        textColor: '#ffffff',
                      };
                    }
                    onAddTag(tagToAssign);
                    setNewTagNameInput('');
                    setIsCreatingNewTag(false);
                  }}
                  className={`pt-2 border-t space-y-2 ${darkMode ? 'border-[#2a3942]' : 'border-gray-200'}`}
                >
                  <div className="text-[11px] font-bold text-[#e9edef] flex items-center gap-1">
                    <span>Criar e Atribuir Nova Etiqueta</span>
                  </div>

                  <input
                    type="text"
                    required
                    value={newTagNameInput}
                    onChange={(e) => setNewTagNameInput(e.target.value)}
                    placeholder="Nome da etiqueta (ex: VIP, Em Negociação)..."
                    className={`w-full p-2 rounded-lg text-xs border focus:outline-none focus:border-[#00a884] ${
                      darkMode ? 'bg-[#202c33] border-[#313d45] text-[#e9edef]' : 'bg-white border-gray-300 text-gray-900'
                    }`}
                  />

                  {/* Seletor de cores da etiqueta */}
                  <div>
                    <span className="text-[10px] text-[#8696a0] block mb-1">Escolha a cor:</span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {PRESET_TAG_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setNewTagColorInput(c)}
                          style={{ backgroundColor: c }}
                          className={`w-5 h-5 rounded-full transition-transform flex items-center justify-center cursor-pointer ${
                            newTagColorInput === c ? 'scale-125 ring-2 ring-white ring-offset-1 shadow' : 'hover:scale-110'
                          }`}
                        >
                          {newTagColorInput === c && <Check className="w-3 h-3 text-white" />}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex justify-end gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setIsCreatingNewTag(false)}
                      className="px-2.5 py-1 rounded-md text-[11px] text-[#8696a0] hover:bg-[#202c33] cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={!newTagNameInput.trim()}
                      className="px-3 py-1 rounded-md text-[11px] font-bold bg-[#00a884] hover:bg-[#00a884]/90 text-white disabled:opacity-50 cursor-pointer"
                    >
                      Salvar e Atribuir
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          <div className="flex flex-wrap gap-1.5">
            {contact.tags.length === 0 ? (
              <span className="text-xs text-gray-500 italic">Nenhuma etiqueta atribuída</span>
            ) : (
              contact.tags.map((t) => (
                <span
                  key={t.id}
                  style={{ backgroundColor: t.color, color: t.textColor || '#fff' }}
                  className="px-2 py-0.5 rounded text-[10px] font-bold uppercase flex items-center gap-1 shadow-sm"
                >
                  <span>{t.name}</span>
                  <button
                    onClick={() => onRemoveTag(t.id)}
                    className="hover:text-red-300 ml-0.5"
                    title="Remover etiqueta"
                  >
                    ×
                  </button>
                </span>
              ))
            )}
          </div>
        </div>

        {/* Anotações Rápidas (notes text) */}
        <div
          className={`p-3.5 rounded-xl border ${
            darkMode ? 'bg-[#202c33] border-[#222e35]' : 'bg-white border-[#e9edef]'
          }`}
        >
          <div className="flex items-center gap-1.5 font-semibold text-xs text-[#00a884] mb-2">
            <StickyNote className="w-3.5 h-3.5" />
            <span>Anotações Internas (notes)</span>
          </div>

          <form onSubmit={handleAddNoteSubmit} className="mb-3">
            <textarea
              id="input-crm-note"
              rows={2}
              value={newNoteText}
              onChange={(e) => setNewNoteText(e.target.value)}
              placeholder="Adicionar nota sobre o cliente ou acordo..."
              className={`w-full p-2 rounded-lg text-xs border ${
                darkMode
                  ? 'bg-[#111b21] border-gray-700 text-[#e9edef]'
                  : 'bg-gray-50 border-gray-300 text-[#111b21]'
              } focus:outline-none focus:border-[#00a884] mb-1.5 resize-none`}
            />
            <button
              type="submit"
              id="btn-save-crm-note"
              disabled={!newNoteText.trim()}
              className="w-full py-1.5 px-3 rounded-lg text-xs font-semibold bg-[#00a884] text-white disabled:opacity-50 disabled:cursor-not-allowed transition-all"
            >
              Salvar Anotação
            </button>
          </form>

          <div className="space-y-2 max-h-48 overflow-y-auto">
            {contact.crm.notes?.length === 0 ? (
              <span className="text-xs text-gray-500 italic">Nenhuma anotação ainda</span>
            ) : (
              contact.crm.notes.map((n) => (
                <div
                  key={n.id}
                  className={`p-2 rounded-lg text-xs border ${
                    darkMode ? 'bg-[#111b21] border-gray-800' : 'bg-gray-50 border-gray-200'
                  }`}
                >
                  <p className="whitespace-pre-wrap leading-relaxed text-gray-300">{n.text}</p>
                  <div className="flex justify-between items-center text-[10px] text-gray-500 mt-1.5">
                    <span>{n.author}</span>
                    <span>{n.createdAt}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Visualizador de JSON para Integração / Webhooks */}
        <div
          className={`p-3 rounded-xl border ${
            darkMode ? 'bg-[#202c33] border-[#222e35]' : 'bg-white border-[#e9edef]'
          }`}
        >
          <button
            onClick={() => setShowJsonPreview(!showJsonPreview)}
            className="w-full flex items-center justify-between text-xs font-medium text-gray-400 hover:text-[#00a884]"
          >
            <div className="flex items-center gap-1.5">
              <Code className="w-3.5 h-3.5" />
              <span>Payload da Conversa (JSON)</span>
            </div>
            <span>{showJsonPreview ? 'Recolher' : 'Expandir'}</span>
          </button>

          {showJsonPreview && (
            <pre className="mt-2 p-2 rounded-lg bg-[#0c1317] text-[#34d399] text-[10px] font-mono overflow-x-auto">
              {JSON.stringify(
                {
                  contact_id: contact.id,
                  name: contact.name,
                  channel: contact.channel,
                  channel_id: channelId || contact.channelId,
                  channel_name: channelInfo.displayName,
                  crm_stage: currentStageKey,
                  ...(activeDeal
                    ? {
                        crm_deal_id: activeDeal.id,
                        crm_pipeline_id: activeDeal.pipelineId,
                        crm_stage_id: activeDeal.stageId,
                        crm_deal_value: activeDeal.dealValue,
                        crm_deal_status: activeDeal.status,
                      }
                    : {}),
                  tags: contact.tags.map((t) => t.name),
                  ai_status: contact.aiStatus,
                  coexistence_enabled: contact.coexistenceEnabled,
                },
                null,
                2
              )}
            </pre>
          )}
        </div>
      </div>

      {/* Modal de transição ganho/perdido consistente com o Kanban */}
      <CRMStageTransitionModal
        isOpen={Boolean(pendingTransition)}
        deal={pendingTransition?.deal || null}
        targetStage={pendingTransition?.targetStage || null}
        darkMode={darkMode}
        isSubmitting={isSavingDeal}
        onCancel={() => {
          if (!isSavingDeal) setPendingTransition(null);
        }}
        onConfirm={(payload) => void handleConfirmStageTransition(payload)}
      />
    </div>
  );
};
