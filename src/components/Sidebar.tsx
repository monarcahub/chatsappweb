import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { 
  Search, 
  Pin, 
  BellOff, 
  Bell,
  MessageSquare, 
  Instagram, 
  Globe, 
  Sun, 
  Moon, 
  Plus, 
  CheckCheck, 
  Camera, 
  ChevronDown, 
  MoreVertical, 
  X,
  UserCheck,
  Bot,
  Building2,
  Check,
  LogOut,
  ShieldCheck,
  Mic,
  Archive,
  ArchiveRestore,
  FolderArchive,
  ArrowLeft,
  Filter,
  Sparkles,
  AlertCircle,
} from 'lucide-react';
import { Conversation, ChannelType, ConversationStatus, Account, CRMStage, AccountSubscriptionStatus } from '../types';

export const CRM_STAGES: Array<{ key: CRMStage; label: string; color: string }> = [
  { key: 'novo_lead', label: '1. Novo Lead', color: '#3b82f6' },
  { key: 'qualificado', label: '2. Qualificado', color: '#6366f1' },
  { key: 'agendado', label: '3. Agendado', color: '#f59e0b' },
  { key: 'ganho', label: '4. Ganho (Fechado)', color: '#10b981' },
  { key: 'perdido', label: '5. Perdido', color: '#ef4444' },
];
import { formatSaoPauloDate, formatAudioDuration } from '../utils/dateFormat';
import { TopMoreMenuDropdown } from './TopMoreMenuDropdown';
import { ConversationContextMenu } from './ConversationContextMenu';
import { TelegramIcon } from './TelegramIcon';
import { resolveConversationChannelInfo, ChannelSummary } from '../utils/channelDisplay';
import { supabase, isSupabaseConfigured, ensureSupabaseConfig } from '../lib/supabase';
import {
  requestBrowserNotificationPermission,
  playIncomingNotificationSound,
  getBrowserNotificationPermission,
} from '../utils/notifications';

interface SidebarProps {
  conversations: Conversation[];
  selectedId: string | null;
  onSelectConversation: (id: string) => void;
  searchTerm: string;
  onSearchChange: (val: string) => void;
  selectedFilter: 'all' | 'unread' | 'human' | 'favorites' | 'groups';
  onFilterChange: (filter: 'all' | 'unread' | 'human' | 'favorites' | 'groups') => void;
  selectedChannel: 'all' | ChannelType | string;
  onChannelChange: (channel: 'all' | ChannelType | string) => void;
  isMobileMode: boolean;
  onToggleMobileMode: () => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onOpenArchitectureModal: () => void;
  onOpenNewChatModal: () => void;
  isConnectedToSupabase?: boolean;
  realtimeLatencyMs?: number | null;
  currentAccount?: Account | null;
  availableAccounts?: Account[];
  connectedChannels?: ChannelSummary[];
  onSwitchAccount?: (id: string) => void;
  onLogout?: () => void;
  onOpenSettings?: () => void;
  onOpenProfile?: () => void;
  onOpenCRM?: () => void;
  onMarkAllAsRead?: () => void;
  onLockApp?: () => void;
  isSettingsOpen?: boolean;
  onOpenChannels?: () => void;
  onDeleteConversation?: (id: string) => void;
  onClearMessages?: (id: string) => void;
  onToggleFavorite?: (id: string) => void;
  onToggleArchive?: (id: string) => void;
  onTogglePin?: (id: string) => void;
  onToggleMute?: (id: string, duration?: string) => void;
  onToggleMarkUnread?: (id: string) => void;
  onUpdateContact?: (id: string, data: { name: string; phone?: string }) => void;
  subscriptionStatus?: AccountSubscriptionStatus | null;
  onOpenSubscription?: () => void;
  hasMoreConversations?: boolean;
  isLoadingMoreConversations?: boolean;
  isSearchingConversations?: boolean;
  onLoadMoreConversations?: () => void | Promise<void>;
  onSearchRemoteConversations?: (params: {
    searchTerm?: string;
    filter?: 'all' | 'unread' | 'human' | 'favorites' | 'groups';
    channelId?: string;
    channelIds?: string[];
    archived?: boolean;
  }) => void | Promise<void>;
}

export const Sidebar: React.FC<SidebarProps> = ({
  conversations,
  selectedId,
  onSelectConversation,
  searchTerm,
  onSearchChange,
  selectedFilter,
  onFilterChange,
  selectedChannel,
  onChannelChange,
  isMobileMode = false,
  darkMode,
  onToggleDarkMode,
  onOpenArchitectureModal,
  onOpenNewChatModal,
  isConnectedToSupabase = false,
  realtimeLatencyMs = null,
  currentAccount,
  availableAccounts = [],
  connectedChannels = [],
  onSwitchAccount,
  onLogout,
  onOpenSettings,
  onOpenProfile,
  onOpenCRM,
  onMarkAllAsRead,
  onLockApp,
  isSettingsOpen = false,
  onOpenChannels,
  onDeleteConversation,
  onClearMessages,
  onToggleFavorite,
  onToggleArchive,
  onTogglePin,
  onToggleMute,
  onToggleMarkUnread,
  onUpdateContact,
  subscriptionStatus,
  onOpenSubscription,
  hasMoreConversations = false,
  isLoadingMoreConversations = false,
  isSearchingConversations = false,
  onLoadMoreConversations,
  onSearchRemoteConversations,
}) => {
  const [isViewingArchived, setIsViewingArchived] = useState(false);
  const [showNotificationBanner, setShowNotificationBanner] = useState(() => {
    if (typeof window === 'undefined') return false;
    const dismissed = localStorage.getItem('chatsapp_banner_dismissed') === 'true';
    if (dismissed) return false;
    const permission = getBrowserNotificationPermission();
    return permission !== 'granted';
  });

  const handleEnableDesktopNotifications = async () => {
    const permission = await requestBrowserNotificationPermission();
    playIncomingNotificationSound();
    setShowNotificationBanner(false);
    try {
      localStorage.setItem('chatsapp_banner_dismissed', 'true');
    } catch {}

    if (permission === 'granted') {
      showToast('Notificações ativadas na área de trabalho e no aplicativo!');
    } else {
      showToast('Notificações ativadas no aplicativo (som e avisos visuais)!');
    }
  };

  const handleDismissNotificationBanner = () => {
    setShowNotificationBanner(false);
    try {
      localStorage.setItem('chatsapp_banner_dismissed', 'true');
    } catch {}
  };

  const [isAccountDropdownOpen, setIsAccountDropdownOpen] = useState(false);
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimeoutRef = useRef<any>(null);
  const [contextMenu, setContextMenu] = useState<{
    conversation: Conversation;
    position: { x: number; y: number };
  } | null>(null);
  const moreButtonRef = useRef<HTMLButtonElement>(null);

  // Filtro por Estágio do Funil do CRM
  const [selectedCrmStage, setSelectedCrmStage] = useState<CRMStage | 'all'>('all');
  const [isCrmFilterOpen, setIsCrmFilterOpen] = useState(false);
  const crmFilterRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (crmFilterRef.current && !crmFilterRef.current.contains(e.target as Node)) {
        setIsCrmFilterOpen(false);
      }
    };
    if (isCrmFilterOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isCrmFilterOpen]);

  const showToast = (msg: string) => {
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    setToastMessage(msg);
    toastTimeoutRef.current = setTimeout(() => {
      setToastMessage(null);
    }, 3000);
  };

  // Busca canais internos da conta caso não venham preenchidos via prop
  const [internalChannels, setInternalChannels] = useState<ChannelSummary[]>([]);

  useEffect(() => {
    if (!currentAccount?.id) {
      setInternalChannels([]);
      return;
    }

    const loadChannels = async () => {
      await ensureSupabaseConfig();
      if (!isSupabaseConfigured) return;

      const userAccountIds = (availableAccounts || [])
        .map((a) => a.id)
        .filter((id) => Boolean(id) && id !== 'all');

      let query = supabase.from('channels').select('id, name, type, is_active, account_id, config');
      if (currentAccount.id === 'all') {
        if (userAccountIds.length > 0) {
          query = query.in('account_id', userAccountIds);
        } else {
          setInternalChannels([]);
          return;
        }
      } else {
        query = query.eq('account_id', currentAccount.id);
      }

      const { data } = await query;
      if (data) {
        setInternalChannels(data as any);
      }
    };

    loadChannels();

    // Inscrição em tempo real para sincronização instantânea de novos canais cadastrados
    const channelSub = supabase
      .channel(`sidebar-channels-realtime-${currentAccount.id}-${Date.now()}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'channels' },
        () => {
          loadChannels();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channelSub);
    };
  }, [currentAccount?.id, availableAccounts]);

  // Todos os canais conhecidos (incluindo pausados/inativos) para resolver o nome da conexão nas conversas
  const allKnownChannels = useMemo<ChannelSummary[]>(() => {
    return connectedChannels && connectedChannels.length > 0 ? connectedChannels : internalChannels;
  }, [connectedChannels, internalChannels]);

  // Lista dos canais individuais conectados da empresa selecionada (com nome, tipo e id)
  const connectedChannelsList = useMemo(() => {
    const listMap = new Map<string, { id: string; name: string; type: ChannelType; is_active?: boolean }>();

    const pool = allKnownChannels.filter((ch: any) => ch && ch.is_active !== false);

    for (const ch of pool) {
      const id = String(ch.id || ch.name || `${ch.type}-${Math.random()}`);
      if (!listMap.has(id)) {
        listMap.set(id, {
          id: ch.id || id,
          name: ch.name || (ch.type === 'whatsapp' ? 'WhatsApp' : ch.type === 'instagram' ? 'Instagram' : ch.type === 'telegram' ? 'Telegram' : 'Chat Site'),
          type: (ch.type as ChannelType) || 'whatsapp',
          is_active: ch.is_active,
        });
      }
    }

    // Se nenhum canal estiver registrado em channels mas existirem conversas carregadas:
    if (listMap.size === 0 && conversations.length > 0) {
      const typesFound = new Set<ChannelType>();
      for (const conv of conversations) {
        if (conv.contact?.channel) {
          typesFound.add(conv.contact.channel);
        }
      }
      for (const t of typesFound) {
        listMap.set(t, {
          id: t,
          name: t === 'whatsapp' ? 'WhatsApp' : t === 'instagram' ? 'Instagram' : t === 'telegram' ? 'Telegram' : 'Chat Site',
          type: t,
          is_active: true,
        });
      }
    }

    return Array.from(listMap.values());
  }, [allKnownChannels, conversations]);

  // Reseta canal selecionado se ele não estiver nos canais conectados da empresa
  useEffect(() => {
    if (selectedChannel !== 'all' && connectedChannelsList.length > 0) {
      const exists = connectedChannelsList.some(
        (c) => c.id === selectedChannel || c.name === selectedChannel || c.type === selectedChannel
      );
      if (!exists) {
        onChannelChange('all');
      }
    }
  }, [connectedChannelsList, selectedChannel, onChannelChange]);

  const matchingRemoteChannelIds = useMemo(() => {
    if (selectedChannel === 'all') return [];
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const target = connectedChannelsList.find(
      (c) => c.id === selectedChannel || c.name === selectedChannel
    );
    if (target && uuidRegex.test(String(target.id))) {
      return [String(target.id)];
    }
    const byType = allKnownChannels
      .filter((c) => c.type === selectedChannel && uuidRegex.test(String(c.id || '')))
      .map((c) => String(c.id));
    if (byType.length > 0) return byType;
    return uuidRegex.test(selectedChannel) ? [selectedChannel] : [];
  }, [selectedChannel, connectedChannelsList, allKnownChannels]);

  // Busca remota sob demanda para garantir que pesquisa e filtros considerem conversas além das 200 iniciais
  useEffect(() => {
    if (!onSearchRemoteConversations || !currentAccount?.id) return;
    const trimmedSearch = searchTerm.trim();
    const shouldQueryRemote =
      trimmedSearch.length > 0 ||
      selectedFilter === 'unread' ||
      selectedFilter === 'human' ||
      matchingRemoteChannelIds.length > 0 ||
      isViewingArchived;

    if (!shouldQueryRemote) return;

    const delayMs = trimmedSearch.length > 0 ? 300 : 0;
    const timer = window.setTimeout(() => {
      void onSearchRemoteConversations({
        searchTerm: trimmedSearch,
        filter: selectedFilter,
        channelIds: matchingRemoteChannelIds,
        archived: isViewingArchived,
      });
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [
    onSearchRemoteConversations,
    currentAccount?.id,
    searchTerm,
    selectedFilter,
    matchingRemoteChannelIds,
    isViewingArchived,
  ]);

  // Separação de conversas arquivadas vs ativas
  const archivedConversations = conversations.filter((c) => c.isArchived);
  const activeConversations = conversations.filter((c) => !c.isArchived);
  const archivedCount = archivedConversations.length;
  const archivedUnreadCount = archivedConversations.reduce((acc, c) => acc + c.unreadCount, 0);

  // Lista base a ser filtrada
  const baseConversations = isViewingArchived ? archivedConversations : activeConversations;

  const matchesSelectedChannel = useCallback(
    (conv: Conversation): boolean => {
      if (selectedChannel === 'all') return true;
      const targetChannel = connectedChannelsList.find(
        (c) => c.id === selectedChannel || c.name === selectedChannel
      );

      if (targetChannel) {
        const matchId = Boolean(
          conv.channelId &&
            (conv.channelId === targetChannel.id || conv.channelId === targetChannel.name)
        );
        const matchContactId = Boolean(
          conv.contact?.channelId &&
            (conv.contact.channelId === targetChannel.id ||
              conv.contact.channelId === targetChannel.name)
        );

        // Se só houver 1 canal daquele tipo conectado, associa as conversas daquele tipo
        const sameTypeCount = connectedChannelsList.filter(
          (c) => c.type === targetChannel.type
        ).length;
        const matchFallbackType =
          sameTypeCount === 1 && conv.contact?.channel === targetChannel.type;

        return matchId || matchContactId || matchFallbackType;
      }

      // Caso selectedChannel seja um tipo genérico legado ('whatsapp', 'instagram'...)
      return (
        conv.contact?.channel === selectedChannel || conv.channelId === selectedChannel
      );
    },
    [selectedChannel, connectedChannelsList]
  );

  // Counters for filter chips (apenas conversas ativas normais)
  const totalUnread = activeConversations.reduce((acc, c) => acc + c.unreadCount, 0);
  const totalHuman = useMemo(
    () =>
      activeConversations.filter(
        (c) => c.status === 'human' && matchesSelectedChannel(c)
      ).length,
    [activeConversations, matchesSelectedChannel]
  );

  // Contagem de conversas não lidas por canal individual
  const unreadCountByChannel = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const conv of activeConversations) {
      if (conv.unreadCount > 0) {
        const ch = connectedChannelsList.find(
          (c) =>
            (conv.channelId && (c.id === conv.channelId || c.name === conv.channelId)) ||
            (conv.contact?.channelId && (c.id === conv.contact.channelId || c.name === conv.contact.channelId))
        );
        if (ch) {
          counts[ch.id] = (counts[ch.id] || 0) + conv.unreadCount;
        } else if (conv.contact?.channel) {
          const sameType = connectedChannelsList.filter((c) => c.type === conv.contact.channel);
          if (sameType.length === 1) {
            counts[sameType[0].id] = (counts[sameType[0].id] || 0) + conv.unreadCount;
          }
        }
      }
    }
    return counts;
  }, [activeConversations, connectedChannelsList]);

  // Contagem de conversas por estágio do CRM
  const crmStageCounts = useMemo(() => {
    const counts: Record<string, number> = {
      all: baseConversations.length,
      novo_lead: 0,
      qualificado: 0,
      agendado: 0,
      ganho: 0,
      perdido: 0,
    };
    for (const conv of baseConversations) {
      const rawStage = (conv.crmStage || (conv.contact?.crm?.dealStage as string) || 'novo_lead').toLowerCase();
      const stage: CRMStage =
        rawStage === 'lead' || rawStage === 'novo_lead' ? 'novo_lead' :
        rawStage === 'contacted' || rawStage === 'qualificado' ? 'qualificado' :
        rawStage === 'proposal' || rawStage === 'negotiation' || rawStage === 'agendado' ? 'agendado' :
        rawStage === 'won' || rawStage === 'ganho' ? 'ganho' :
        rawStage === 'lost' || rawStage === 'perdido' ? 'perdido' :
        'novo_lead';
      counts[stage] = (counts[stage] || 0) + 1;
    }
    return counts;
  }, [baseConversations]);

  // Filter conversations
  const filteredConversations = baseConversations.filter((conv) => {
    if (!isViewingArchived) {
      // Channel filter por canal individual ou tipo
      if (!matchesSelectedChannel(conv)) {
        return false;
      }

      // CRM Stage filter
      if (selectedCrmStage !== 'all') {
        const rawStage = (conv.crmStage || (conv.contact?.crm?.dealStage as string) || 'novo_lead').toLowerCase();
        const stage: CRMStage =
          rawStage === 'lead' || rawStage === 'novo_lead' ? 'novo_lead' :
          rawStage === 'contacted' || rawStage === 'qualificado' ? 'qualificado' :
          rawStage === 'proposal' || rawStage === 'negotiation' || rawStage === 'agendado' ? 'agendado' :
          rawStage === 'won' || rawStage === 'ganho' ? 'ganho' :
          rawStage === 'lost' || rawStage === 'perdido' ? 'perdido' :
          'novo_lead';
        if (stage !== selectedCrmStage) return false;
      }

      // Status / Category filter
      if (selectedFilter === 'unread' && conv.unreadCount === 0) return false;
      if (selectedFilter === 'human' && conv.status !== 'human') return false;
      if (selectedFilter === 'favorites' && !conv.isFavorite) return false;
      if (selectedFilter === 'groups' && !conv.isGroup) return false;
    }

    // Search query filter
    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      const matchName = conv.contact.name.toLowerCase().includes(term);
      const matchPhone = conv.contact.phone?.toLowerCase().includes(term);
      const matchMessage = conv.lastMessage.text.toLowerCase().includes(term);
      const matchTags = (conv.contact.tags || []).some((t) => t.name.toLowerCase().includes(term));
      const matchChannel = resolveConversationChannelInfo(conv, allKnownChannels)
        .displayName.toLowerCase()
        .includes(term);
      return matchName || matchPhone || matchMessage || matchTags || matchChannel;
    }

    return true;
  });

  // Ordena conversas: fixadas (isPinned) sempre no topo, como no WhatsApp Web
  const sortedConversations = [...filteredConversations].sort((a, b) => {
    if (a.isPinned && !b.isPinned) return -1;
    if (!a.isPinned && b.isPinned) return 1;
    return 0;
  });

  const renderChannelBadge = (channel: ChannelType) => {
    const ringClass = darkMode ? 'ring-[#111b21]' : 'ring-white';
    switch (channel) {
      case 'telegram':
        return (
          <div
            className={`absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#0088cc] text-white shadow-xs ring-2 ${ringClass} flex items-center justify-center`}
            title="Telegram"
          >
            <TelegramIcon className="w-2.5 h-2.5" />
          </div>
        );
      case 'instagram':
        return (
          <div
            className={`absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-gradient-to-tr from-[#f09433] via-[#e6683c] to-[#bc1888] text-white shadow-xs ring-2 ${ringClass} flex items-center justify-center`}
            title="Instagram Direct"
          >
            <Instagram className="w-2.5 h-2.5" />
          </div>
        );
      case 'webchat':
        return (
          <div
            className={`absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#00a884] text-white shadow-xs ring-2 ${ringClass} flex items-center justify-center`}
            title="Chat do Site"
          >
            <Globe className="w-2.5 h-2.5" />
          </div>
        );
      case 'whatsapp':
      default:
        return (
          <div
            className={`absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#25d366] text-white shadow-xs ring-2 ${ringClass} flex items-center justify-center`}
            title="WhatsApp"
          >
            <MessageSquare className="w-2.5 h-2.5 fill-current" />
          </div>
        );
    }
  };

  const renderStatusPill = (status?: ConversationStatus) => {
    switch (status) {
      case 'human':
        return (
          <span className="px-1.5 py-0.2 rounded text-[9px] font-semibold bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center gap-0.5">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
            <span>Humano</span>
          </span>
        );
      case 'closed':
        return (
          <span className="px-1.5 py-0.2 rounded text-[9px] font-semibold bg-gray-700/40 text-gray-400 border border-gray-600 flex items-center gap-0.5">
            <span className="w-1.5 h-1.5 rounded-full bg-gray-500" />
            <span>Fechada</span>
          </span>
        );
      case 'ai':
      default:
        return (
          <span className="px-1.5 py-0.2 rounded text-[9px] font-semibold bg-emerald-950/60 text-[#34d399] border border-[#34d399]/30 flex items-center gap-0.5">
            <span className="w-1.5 h-1.5 rounded-full bg-[#34d399] animate-pulse" />
            <span>IA</span>
          </span>
        );
    }
  };

  return (
    <div
      className={`flex flex-col h-full select-none border-r transition-colors duration-150 ${
        darkMode ? 'bg-[#111b21] border-[#222e35] text-[#e9edef]' : 'bg-white border-[#e9edef] text-[#111b21]'
      }`}
    >
      {/* Sidebar Header (Matches WhatsApp Web screenshot) */}
      <div
        className={`px-4 pt-[max(env(safe-area-inset-top),0.625rem)] pb-2.5 sm:py-2.5 flex items-center justify-between border-b min-h-[58px] sm:min-h-[60px] sticky top-0 z-20 ${
          darkMode ? 'bg-[#202c33] border-[#222e35]' : 'bg-[#f0f2f5] border-[#e9edef]'
        }`}
      >
        {isViewingArchived ? (
          <div className="flex items-center gap-3">
            <button
              id="btn-back-from-archived"
              onClick={() => setIsViewingArchived(false)}
              className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                darkMode ? 'hover:bg-[#374248] text-[#aebac1]' : 'hover:bg-[#e9edef] text-[#54656f]'
              }`}
              title="Voltar para todas as conversas"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h1 className={`font-bold text-base ${darkMode ? 'text-[#e9edef]' : 'text-[#111b21]'}`}>
                Arquivadas
              </h1>
              <span className="text-[11px] text-[#00a884] font-medium">
                {archivedCount} {archivedCount === 1 ? 'conversa arquivada' : 'conversas arquivadas'}
              </span>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 relative">
            <h1 className={`font-bold text-lg tracking-tight ${darkMode ? 'text-[#e9edef]' : 'text-[#111b21]'}`}>
              ChatsApp
            </h1>

            {/* Tenant / Company Switcher Pill */}
            {currentAccount && (
              <div className="relative">
                <button
                  id="btn-switch-tenant"
                  onClick={() => {
                    if (availableAccounts.length > 1) {
                      setIsAccountDropdownOpen(!isAccountDropdownOpen);
                    }
                  }}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border transition-all ${
                    isAccountDropdownOpen
                      ? 'bg-[#00a884] text-white border-[#00a884]'
                      : darkMode
                      ? 'bg-[#111b21] hover:bg-[#2a3942] text-[#00a884] border-[#00a884]/40'
                      : 'bg-white hover:bg-gray-100 text-[#00a884] border-[#00a884]/40 shadow-xs'
                  }`}
                  title={`Empresa: ${currentAccount.name}`}
                >
                  <Building2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="max-w-[110px] truncate">{currentAccount.name}</span>
                  {availableAccounts.length > 1 && (
                    <ChevronDown className="w-3 h-3 shrink-0 opacity-70" />
                  )}
                </button>

              {/* Dropdown Menu de Empresas */}
              {isAccountDropdownOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setIsAccountDropdownOpen(false)}
                  />
                  <div
                    className={`absolute left-0 top-full mt-2 w-72 rounded-2xl shadow-2xl border p-2 z-50 animate-in fade-in zoom-in-95 duration-100 ${
                      darkMode ? 'bg-[#202c33] border-[#313d45] text-[#e9edef]' : 'bg-white border-[#d1d7db] text-[#111b21]'
                    }`}
                  >
                    <div className="px-3 py-2 border-b border-[#313d45]/40 mb-1.5 flex items-center justify-between">
                      <span className="text-[11px] uppercase font-bold text-[#8696a0] tracking-wider flex items-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5 text-[#00a884]" />
                        Isolamento Multi-Tenant
                      </span>
                      <span className="text-[10px] text-[#00a884] font-medium bg-[#00a884]/15 px-1.5 py-0.5 rounded">
                        RLS Ativo
                      </span>
                    </div>

                    <div className="space-y-1">
                      {availableAccounts.map((acc) => {
                        const isCurrent = acc.id === currentAccount.id;
                        return (
                          <div
                            key={acc.id}
                            onClick={() => {
                              if (onSwitchAccount) onSwitchAccount(acc.id);
                              setIsAccountDropdownOpen(false);
                            }}
                            className={`flex items-center justify-between p-2.5 rounded-xl cursor-pointer transition-all ${
                              isCurrent
                                ? 'bg-[#00a884]/15 text-[#00a884] font-semibold border border-[#00a884]/30'
                                : darkMode
                                ? 'hover:bg-[#111b21] text-[#d1d7db]'
                                : 'hover:bg-gray-100 text-[#111b21]'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div
                                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                                  isCurrent
                                    ? 'bg-[#00a884] text-white'
                                    : darkMode
                                    ? 'bg-[#2a3942] text-[#8696a0]'
                                    : 'bg-gray-200 text-gray-600'
                                }`}
                              >
                                <Building2 className="w-4 h-4" />
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs font-semibold truncate leading-tight">
                                  {acc.name}
                                </p>
                                <p className="text-[10px] text-[#8696a0] truncate">
                                  {acc.segment}
                                </p>
                              </div>
                            </div>

                            {isCurrent && (
                              <Check className="w-4 h-4 text-[#00a884] shrink-0 ml-1.5" />
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {onLogout && (
                      <div className="pt-1.5 mt-1.5 border-t border-[#313d45]/50">
                        <button
                          onClick={() => {
                            setIsAccountDropdownOpen(false);
                            onLogout();
                          }}
                          className="w-full flex items-center gap-2 px-3 py-2 text-xs text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span>Desconectar desta empresa</span>
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
        )}

        {/* Right Header Action Icons */}
        <div className="flex items-center gap-1">
          {/* New Chat Button */}
          <button
            id="btn-open-new-chat-modal"
            onClick={onOpenNewChatModal}
            className={`p-2 rounded-full transition-colors ${
              darkMode ? 'hover:bg-[#374248] text-[#aebac1]' : 'hover:bg-[#e9edef] text-[#54656f]'
            }`}
            title="Nova Conversa"
          >
            <Plus className="w-5 h-5" />
          </button>

          {/* Theme Toggle Button */}
          <button
            id="btn-toggle-theme"
            onClick={onToggleDarkMode}
            className={`p-2 rounded-full transition-colors ${
              darkMode ? 'hover:bg-[#374248] text-[#aebac1]' : 'hover:bg-[#e9edef] text-[#54656f]'
            }`}
            title={darkMode ? 'Modo Claro' : 'Modo Escuro'}
          >
            {darkMode ? <Sun className="w-5 h-5 text-amber-400" /> : <Moon className="w-5 h-5" />}
          </button>

          {/* More options menu (Atalhos e Configurações) */}
          <div className="relative">
            <button
              ref={moreButtonRef}
              id="btn-top-more-options"
              onClick={() => setIsMoreMenuOpen((prev) => !prev)}
              className={`p-2 rounded-full transition-colors ${
                isMoreMenuOpen
                  ? darkMode
                    ? 'bg-[#374248] text-[#e9edef]'
                    : 'bg-[#d1d7db] text-[#111b21]'
                  : darkMode
                  ? 'hover:bg-[#374248] text-[#aebac1]'
                  : 'hover:bg-[#e9edef] text-[#54656f]'
              }`}
              title={isMoreMenuOpen ? 'Fechar menu de opções' : 'Mais opções e configurações'}
            >
              <MoreVertical className="w-5 h-5" />
            </button>

            {/* Dropdown Menu matching WhatsApp Web with icons and solution shortcuts */}
            <TopMoreMenuDropdown
              isOpen={isMoreMenuOpen}
              onClose={() => setIsMoreMenuOpen(false)}
              triggerRef={moreButtonRef}
              isSettingsOpen={isSettingsOpen}
              darkMode={darkMode}
              onOpenSettings={() => {
                if (onOpenSettings) onOpenSettings();
              }}
              onOpenProfile={() => {
                if (onOpenProfile) onOpenProfile();
              }}
              onOpenCRM={onOpenCRM}
              onOpenSubscription={onOpenSubscription}
              onMarkAllAsRead={() => {
                if (onMarkAllAsRead) onMarkAllAsRead();
                setToastMessage('Todas as conversas foram marcadas como lidas');
                setTimeout(() => setToastMessage(null), 3000);
              }}
              onLockApp={() => {
                if (onLockApp) onLockApp();
              }}
              onLogout={onLogout}
              currentAccountName={currentAccount?.name}
              onOpenTenants={
                availableAccounts && availableAccounts.length > 0
                  ? () => setIsAccountDropdownOpen(true)
                  : undefined
              }
            />
          </div>
        </div>
      </div>

      {/* Discreet Trial Indicator Bar (Only for accounts in trial, never for legacy_grandfathered) */}
      {subscriptionStatus && subscriptionStatus.isTrial && !subscriptionStatus.isLegacy && (() => {
        const isTrialExpired = subscriptionStatus.isExpired || subscriptionStatus.daysRemaining === 0;
        return (
          <button
            id="sidebar-trial-status-bar"
            type="button"
            onClick={onOpenSubscription}
            className={`w-full px-3.5 py-2 border-b flex items-center justify-between gap-2 text-[11px] transition-colors cursor-pointer text-left shrink-0 ${
              isTrialExpired
                ? darkMode
                  ? 'bg-rose-950/40 hover:bg-rose-950/60 border-rose-500/35 text-rose-200'
                  : 'bg-rose-50 hover:bg-rose-100/80 border-rose-200 text-rose-800'
                : darkMode
                ? 'bg-[#182229] hover:bg-[#1f2c34] border-[#222e35] text-[#aebac1]'
                : 'bg-emerald-50/70 hover:bg-emerald-100/70 border-[#e9edef] text-[#3b4a54]'
            }`}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              {isTrialExpired ? (
                <AlertCircle className={`w-3.5 h-3.5 shrink-0 ${darkMode ? 'text-rose-400' : 'text-rose-600'}`} />
              ) : (
                <Sparkles className="w-3.5 h-3.5 text-[#00a884] shrink-0" />
              )}
              <span className={`truncate font-medium ${isTrialExpired ? (darkMode ? 'text-rose-300 font-semibold' : 'text-rose-700 font-semibold') : ''}`}>
                {isTrialExpired
                  ? 'Sua avaliação acabou • Assine para voltar a usar'
                  : subscriptionStatus.daysRemaining !== null
                  ? `Trial: ${subscriptionStatus.daysRemaining} ${subscriptionStatus.daysRemaining === 1 ? 'dia restante' : 'dias restantes'}${
                      subscriptionStatus.aiQuota !== null
                        ? ` • IA ${subscriptionStatus.aiEffectiveConsumed}/${subscriptionStatus.aiQuota}`
                        : ''
                    }`
                  : `Avaliação gratuita ativa${
                      subscriptionStatus.aiQuota !== null
                        ? ` • IA ${subscriptionStatus.aiEffectiveConsumed}/${subscriptionStatus.aiQuota}`
                        : ''
                    }`}
              </span>
            </div>
            <span
              className={`font-semibold shrink-0 ${
                isTrialExpired ? (darkMode ? 'text-rose-400' : 'text-rose-600') : 'text-[#00a884]'
              }`}
            >
              {isTrialExpired ? 'Assinar' : 'Assinatura'}
            </span>
          </button>
        );
      })()}

      {/* Floating toast notification */}
      {toastMessage && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-[#00a884] text-white text-xs font-semibold shadow-xl flex items-center gap-2 animate-in fade-in slide-in-from-top-2">
          <CheckCheck className="w-4 h-4" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Search Input Box com Filtro de Funil do CRM */}
      <div className="px-3 pt-2 pb-1.5 flex items-center gap-1.5">
        <div
          className={`flex-1 flex items-center gap-2.5 px-3 py-1.5 rounded-lg border transition-all ${
            darkMode ? 'bg-[#202c33] border-transparent text-[#e9edef]' : 'bg-[#f0f2f5] border-transparent text-[#111b21]'
          }`}
        >
          <Search className={`w-4 h-4 shrink-0 ${darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'}`} />
          <input
            id="input-search-conversations"
            type="text"
            placeholder="Pesquisar ou começar uma nova conversa"
            value={searchTerm}
            onChange={(e) => onSearchChange(e.target.value)}
            className="w-full bg-transparent text-xs sm:text-sm focus:outline-none placeholder:text-[#8696a0]"
          />
          {searchTerm && (
            <button
              onClick={() => onSearchChange('')}
              className={`text-xs ${darkMode ? 'text-[#8696a0] hover:text-[#e9edef]' : 'text-[#54656f] hover:text-black'}`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Botão de Filtro do Funil do CRM */}
        <div className="relative">
          <button
            id="btn-filter-crm"
            type="button"
            onClick={() => setIsCrmFilterOpen((prev) => !prev)}
            className={`p-2 rounded-lg transition-all relative flex items-center justify-center ${
              selectedCrmStage !== 'all'
                ? 'bg-[#00a884] text-white shadow-xs'
                : isCrmFilterOpen
                ? darkMode
                  ? 'bg-[#374248] text-[#e9edef]'
                  : 'bg-gray-200 text-[#111b21]'
                : darkMode
                ? 'bg-[#202c33] hover:bg-[#374248] text-[#8696a0] hover:text-[#e9edef]'
                : 'bg-[#f0f2f5] hover:bg-gray-200 text-[#54656f] hover:text-black'
            }`}
            title="Filtrar conversas pelo Funil do CRM"
          >
            <Filter className="w-4 h-4" />
            {selectedCrmStage !== 'all' && (
              <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-amber-400 rounded-full border-2 border-[#111b21]" />
            )}
          </button>

          {/* CRM Filter Dropdown Popover */}
          {isCrmFilterOpen && (
            <div
              ref={crmFilterRef}
              className={`absolute right-0 top-full mt-2 w-64 rounded-xl shadow-2xl border z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-150 ${
                darkMode ? 'bg-[#202c33] border-[#222e35] text-[#e9edef]' : 'bg-white border-gray-200 text-[#111b21]'
              }`}
            >
              <div
                className={`px-3 py-2.5 border-b flex items-center justify-between ${
                  darkMode ? 'border-[#2a3942] bg-[#111b21]/40' : 'border-gray-100 bg-gray-50'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <Filter className="w-3.5 h-3.5 text-[#00a884]" />
                  <span className="font-semibold text-xs">Funil de Vendas CRM</span>
                </div>
                {selectedCrmStage !== 'all' && (
                  <button
                    onClick={() => {
                      setSelectedCrmStage('all');
                      setIsCrmFilterOpen(false);
                    }}
                    className="text-[10px] text-[#00a884] hover:underline font-medium"
                  >
                    Limpar
                  </button>
                )}
              </div>

              <div className="p-1.5 space-y-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCrmStage('all');
                    setIsCrmFilterOpen(false);
                  }}
                  className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between transition-colors ${
                    selectedCrmStage === 'all'
                      ? darkMode
                        ? 'bg-[#111b21] text-[#00a884] font-semibold'
                        : 'bg-emerald-50 text-[#00a884] font-semibold'
                      : darkMode
                      ? 'hover:bg-[#111b21]/60 text-[#d1d7db]'
                      : 'hover:bg-gray-100 text-[#111b21]'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-gray-400" />
                    <span>Todas as Etapas</span>
                  </div>
                  <span className="text-[11px] text-[#8696a0] font-mono">{crmStageCounts.all}</span>
                </button>

                {CRM_STAGES.map((stage) => {
                  const isSelected = selectedCrmStage === stage.key;
                  const count = crmStageCounts[stage.key] || 0;
                  return (
                    <button
                      key={stage.key}
                      type="button"
                      onClick={() => {
                        setSelectedCrmStage(stage.key);
                        setIsCrmFilterOpen(false);
                      }}
                      className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between transition-colors ${
                        isSelected
                          ? darkMode
                            ? 'bg-[#111b21] font-semibold'
                            : 'bg-gray-100 font-semibold'
                          : darkMode
                          ? 'hover:bg-[#111b21]/60 text-[#d1d7db]'
                          : 'hover:bg-gray-100 text-[#111b21]'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: stage.color }} />
                        <span className={isSelected ? 'text-[#00a884]' : ''}>{stage.label}</span>
                      </div>
                      <span className="text-[11px] text-[#8696a0] font-mono">{count}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Active CRM filter chip indicator (if filter is applied) */}
      {selectedCrmStage !== 'all' && (
        <div className="px-3 pb-1 flex items-center gap-1.5">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] bg-[#00a884]/15 text-[#00a884] border border-[#00a884]/30">
            <span
              className="w-2 h-2 rounded-full"
              style={{
                backgroundColor: CRM_STAGES.find((s) => s.key === selectedCrmStage)?.color || '#00a884',
              }}
            />
            <span className="font-semibold">
              Funil: {CRM_STAGES.find((s) => s.key === selectedCrmStage)?.label} ({filteredConversations.length})
            </span>
            <button
              onClick={() => setSelectedCrmStage('all')}
              className="p-0.5 hover:bg-[#00a884]/20 rounded-full transition-colors ml-0.5"
              title="Remover filtro de funil"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      {/* Omnichannel Channel Filter Tabs - Logo abaixo da caixa de pesquisa */}
      {connectedChannelsList.length > 0 && (
        <div
          className={`px-3 py-1.5 flex items-center gap-1.5 border-b overflow-x-auto no-scrollbar ${
            darkMode ? 'bg-[#111b21] border-[#222e35]' : 'bg-white border-[#e9edef]'
          }`}
        >
          {connectedChannelsList.length > 1 && (
            <button
              id="channel-all"
              type="button"
              onClick={() => onChannelChange('all')}
              className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5 shrink-0 ${
                selectedChannel === 'all'
                  ? 'bg-[#00a884] text-white font-semibold shadow-xs'
                  : darkMode
                  ? 'bg-[#202c33] text-[#8696a0] hover:text-[#e9edef] hover:bg-[#2a3942]'
                  : 'bg-[#e9edef] text-[#54656f] hover:bg-gray-200'
              }`}
              title="Exibir conversas de todos os canais conectados"
            >
              <span>Todos os Canais</span>
              {totalUnread > 0 && (
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[9px] font-bold ${
                    selectedChannel === 'all' ? 'bg-white/25 text-white' : 'bg-[#00a884] text-white'
                  }`}
                >
                  {totalUnread}
                </span>
              )}
            </button>
          )}

          {connectedChannelsList.map((ch) => {
            const isSelected = selectedChannel === ch.id || selectedChannel === ch.name;
            const channelUnreads = unreadCountByChannel[ch.id] || 0;

            return (
              <button
                key={ch.id}
                id={`channel-${ch.id}`}
                type="button"
                onClick={() =>
                  onChannelChange(
                    isSelected && connectedChannelsList.length > 1 ? 'all' : ch.id
                  )
                }
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium flex items-center gap-1.5 transition-all whitespace-nowrap cursor-pointer shrink-0 ${
                  isSelected
                    ? ch.type === 'instagram'
                      ? 'bg-gradient-to-r from-purple-600 to-rose-600 text-white font-semibold shadow-xs'
                      : ch.type === 'telegram'
                      ? 'bg-[#0088cc] text-white font-semibold shadow-xs'
                      : ch.type === 'webchat'
                      ? 'bg-blue-600 text-white font-semibold shadow-xs'
                      : 'bg-[#25d366] text-white font-semibold shadow-xs'
                    : darkMode
                    ? 'bg-[#202c33] text-[#8696a0] hover:text-[#e9edef] hover:bg-[#2a3942]'
                    : 'bg-[#e9edef] text-[#54656f] hover:bg-gray-200'
                }`}
                title={`Filtrar conversas do canal: ${ch.name}`}
              >
                {ch.type === 'instagram' ? (
                  <Instagram className="w-3 h-3 shrink-0" />
                ) : ch.type === 'telegram' ? (
                  <TelegramIcon className="w-3 h-3 shrink-0" />
                ) : ch.type === 'webchat' ? (
                  <Globe className="w-3 h-3 shrink-0" />
                ) : (
                  <MessageSquare className="w-3 h-3 shrink-0" />
                )}
                <span className="truncate max-w-[140px]">{ch.name}</span>
                {channelUnreads > 0 && (
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[9px] font-bold ${
                      isSelected ? 'bg-white/25 text-white' : 'bg-[#00a884] text-white'
                    }`}
                  >
                    {channelUnreads}
                  </span>
                )}
              </button>
            );
          })}

          {/* Botão de Adicionar (+) ao lado do canal existente */}
          {onOpenChannels && (
            <button
              id="btn-add-channel-filter"
              type="button"
              onClick={onOpenChannels}
              className={`p-1 rounded-full transition-all flex items-center justify-center shrink-0 cursor-pointer ${
                darkMode
                  ? 'bg-[#202c33] text-[#8696a0] hover:text-[#00a884] hover:bg-[#2a3942]'
                  : 'bg-[#e9edef] text-[#54656f] hover:text-[#00a884] hover:bg-[#d1d7db]'
              }`}
              title="Conectar ou adicionar canal"
              aria-label="Conectar novo canal"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Filter Chips ("Tudo", "Não lidas", "⚠️ Humano", "Favoritas", "Grupos", "Arquivadas") */}
      <div className="px-3 py-1.5 flex items-center gap-2 overflow-x-auto no-scrollbar">
        <button
          id="filter-all"
          onClick={() => {
            setIsViewingArchived(false);
            onFilterChange('all');
          }}
          className={`px-3 py-1 rounded-full text-xs font-medium transition-colors shrink-0 cursor-pointer ${
            selectedFilter === 'all' && !isViewingArchived
              ? 'bg-[#00a884] text-white font-semibold'
              : darkMode
              ? 'bg-[#202c33] text-[#8696a0] hover:bg-[#374248]'
              : 'bg-[#f0f2f5] text-[#54656f] hover:bg-[#e9edef]'
          }`}
        >
          Tudo
        </button>

        <button
          id="filter-unread"
          onClick={() => {
            setIsViewingArchived(false);
            onFilterChange('unread');
          }}
          className={`px-3 py-1 rounded-full text-xs font-medium transition-colors flex items-center gap-1 shrink-0 cursor-pointer ${
            selectedFilter === 'unread' && !isViewingArchived
              ? 'bg-[#00a884] text-white font-semibold'
              : darkMode
              ? 'bg-[#202c33] text-[#8696a0] hover:bg-[#374248]'
              : 'bg-[#f0f2f5] text-[#54656f] hover:bg-[#e9edef]'
          }`}
        >
          <span>Não lidas</span>
          {totalUnread > 0 && (
            <span
              className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                selectedFilter === 'unread' && !isViewingArchived ? 'bg-white text-[#00a884]' : 'bg-[#25d366] text-black'
              }`}
            >
              {totalUnread}
            </span>
          )}
        </button>

        <button
          id="filter-human"
          onClick={() => {
            setIsViewingArchived(false);
            onFilterChange('human');
          }}
          className={`px-3 py-1 rounded-full text-xs font-medium transition-colors flex items-center gap-1 shrink-0 cursor-pointer ${
            selectedFilter === 'human' && !isViewingArchived
              ? 'bg-amber-500 text-white font-semibold shadow-xs'
              : darkMode
              ? 'bg-[#202c33] text-amber-400 border border-amber-500/25 hover:bg-[#374248]'
              : 'bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100'
          }`}
          title="Filtrar conversas em atendimento humano"
        >
          <span>⚠️ Humano</span>
          {totalHuman > 0 && (
            <span
              id="filter-human-count"
              className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold tabular-nums ${
                selectedFilter === 'human' && !isViewingArchived
                  ? 'bg-white text-amber-600'
                  : 'bg-amber-500 text-[#111b21]'
              }`}
            >
              {totalHuman}
            </span>
          )}
        </button>

        <button
          id="filter-favorites"
          onClick={() => {
            setIsViewingArchived(false);
            onFilterChange('favorites');
          }}
          className={`px-3 py-1 rounded-full text-xs font-medium transition-colors shrink-0 cursor-pointer ${
            selectedFilter === 'favorites' && !isViewingArchived
              ? 'bg-[#00a884] text-white font-semibold'
              : darkMode
              ? 'bg-[#202c33] text-[#8696a0] hover:bg-[#374248]'
              : 'bg-[#f0f2f5] text-[#54656f] hover:bg-[#e9edef]'
          }`}
        >
          Favoritas
        </button>

        <button
          id="filter-groups"
          onClick={() => {
            setIsViewingArchived(false);
            onFilterChange('groups');
          }}
          className={`px-3 py-1 rounded-full text-xs font-medium transition-colors shrink-0 cursor-pointer ${
            selectedFilter === 'groups' && !isViewingArchived
              ? 'bg-[#00a884] text-white font-semibold'
              : darkMode
              ? 'bg-[#202c33] text-[#8696a0] hover:bg-[#374248]'
              : 'bg-[#f0f2f5] text-[#54656f] hover:bg-[#e9edef]'
          }`}
        >
          Grupos
        </button>

        {/* Chip para acesso rápido à pasta Arquivadas */}
        <button
          id="filter-archived"
          onClick={() => setIsViewingArchived(true)}
          className={`px-3 py-1 rounded-full text-xs font-medium transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer ${
            isViewingArchived
              ? 'bg-[#00a884] text-white font-semibold shadow-xs'
              : darkMode
              ? 'bg-[#202c33] text-[#8696a0] hover:bg-[#374248]'
              : 'bg-[#f0f2f5] text-[#54656f] hover:bg-[#e9edef]'
          }`}
          title="Ver pasta de conversas arquivadas"
        >
          <FolderArchive className="w-3.5 h-3.5" />
          <span>Arquivadas</span>
          {archivedCount > 0 && (
            <span
              className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                isViewingArchived ? 'bg-white text-[#00a884]' : 'bg-[#00a884]/20 text-[#00a884]'
              }`}
            >
              {archivedCount}
            </span>
          )}
        </button>
      </div>

      {/* Notification Banner */}
      {showNotificationBanner && !isViewingArchived && (
        <div
          className={`px-3 py-2.5 mx-2 my-1 rounded-xl flex items-center justify-between gap-3 text-xs border ${
            darkMode ? 'bg-[#182229] border-[#222e35]' : 'bg-[#e7fce3] border-[#d1f4cc]'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-[#1e90ff] text-white flex items-center justify-center shrink-0 shadow-xs">
              <Bell className="w-4 h-4" />
            </div>
            <div>
              <p className={`font-medium ${darkMode ? 'text-[#e9edef]' : 'text-[#111b21]'}`}>
                Receba notificações de novas mensagens
              </p>
              <button
                type="button"
                onClick={handleEnableDesktopNotifications}
                className="text-[#53bdeb] text-[11px] hover:underline font-semibold cursor-pointer text-left"
              >
                Ativar notificações da área de trabalho
              </button>
            </div>
          </div>
          <button
            onClick={handleDismissNotificationBanner}
            className={`p-1 rounded-full cursor-pointer ${
              darkMode ? 'text-[#8696a0] hover:text-[#e9edef]' : 'text-[#54656f] hover:text-black'
            }`}
            title="Fechar banner"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Conversation List */}
      <div className={`flex-1 overflow-y-auto divide-y divide-transparent custom-scrollbar ${isMobileMode ? 'pb-20 md:pb-0' : ''}`}>
        {/* Pasta com o título "Arquivadas" (Exibida com destaque no topo da lista quando há conversas arquivadas) */}
        {!isViewingArchived && archivedCount > 0 && (
          <div
            id="folder-archived"
            onClick={() => setIsViewingArchived(true)}
            className={`px-4 py-3 flex items-center justify-between cursor-pointer border-b transition-all group select-none ${
              darkMode
                ? 'hover:bg-[#202c33] bg-[#111b21] border-[#222e35] text-[#e9edef]'
                : 'hover:bg-[#f5f6f6] bg-white border-[#f0f2f5] text-[#111b21]'
            }`}
          >
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-full bg-[#00a884]/15 text-[#00a884] flex items-center justify-center shrink-0 ring-1 ring-[#00a884]/30 shadow-xs group-hover:scale-105 transition-transform">
                <FolderArchive className="w-5 h-5 text-[#00a884]" />
              </div>
              <div className="flex flex-col">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-sm leading-tight tracking-tight">Arquivadas</span>
                  <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.2 rounded bg-[#00a884]/15 text-[#00a884]">
                    Pasta
                  </span>
                </div>
                <span className="text-[11px] text-[#8696a0] mt-0.5">
                  {archivedCount} {archivedCount === 1 ? 'conversa arquivada' : 'conversas arquivadas'}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {archivedUnreadCount > 0 && (
                <span className="w-2 h-2 rounded-full bg-[#00a884] animate-pulse" />
              )}
              <span className="text-xs font-bold text-[#00a884] px-2.5 py-0.5 rounded-full bg-[#00a884]/15 border border-[#00a884]/25">
                {archivedCount}
              </span>
            </div>
          </div>
        )}

        {/* Informative Header Banner inside Pasta Arquivadas */}
        {isViewingArchived && (
          <div
            className={`mx-3 my-2.5 px-3.5 py-2.5 rounded-xl text-xs flex items-start gap-2.5 border select-none ${
              darkMode ? 'bg-[#182229] border-[#222e35] text-[#8696a0]' : 'bg-[#f0f2f5] border-[#e9edef] text-[#54656f]'
            }`}
          >
            <Archive className="w-4 h-4 text-[#00a884] shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Estas conversas permanecem arquivadas quando você recebe novas mensagens, a menos que você as desarquive.
            </p>
          </div>
        )}

        {isSearchingConversations && (
          <div
            id="sidebar-remote-search-indicator"
            className={`px-3 py-1.5 text-[11px] flex items-center justify-center gap-2 border-b ${
              darkMode
                ? 'bg-[#182229] text-[#8696a0] border-[#222e35]/60'
                : 'bg-[#f5f6f6] text-[#667781] border-[#e9edef]'
            }`}
          >
            <span className="w-3 h-3 rounded-full border-2 border-[#00a884] border-t-transparent animate-spin" />
            <span>Buscando conversas no servidor...</span>
          </div>
        )}
        {sortedConversations.length === 0 ? (
          isSearchingConversations ? (
            <div className="p-8 text-center text-xs text-[#8696a0] flex flex-col items-center justify-center gap-2">
              <span className="w-5 h-5 rounded-full border-2 border-[#00a884] border-t-transparent animate-spin" />
              <p className="font-medium">Buscando conversas...</p>
            </div>
          ) : isViewingArchived ? (
            <div className="p-8 text-center text-xs text-[#8696a0] flex flex-col items-center justify-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-gray-500/10 flex items-center justify-center text-[#8696a0]">
                <Archive className="w-6 h-6" />
              </div>
              <p className="font-medium">Nenhuma conversa arquivada.</p>
              <button
                type="button"
                onClick={() => setIsViewingArchived(false)}
                className="px-3.5 py-1.5 rounded-lg bg-[#00a884] hover:bg-[#009374] text-white text-xs font-semibold cursor-pointer transition-colors"
              >
                Voltar para Conversas
              </button>
            </div>
          ) : (
            <div className="p-6 text-center text-xs text-[#8696a0] space-y-3">
              <div className="w-10 h-10 rounded-full bg-gray-500/10 flex items-center justify-center text-[#8696a0] mx-auto">
                <MessageSquare className="w-5 h-5 text-[#00a884]" />
              </div>
              <div>
                <p className="font-semibold text-gray-200">
                  Nenhuma conversa encontrada
                </p>
                <p className="text-[11px] text-[#8696a0] mt-0.5">
                  Empresa ativa: <span className="text-[#00a884] font-medium">{currentAccount?.name}</span>
                </p>
              </div>
              {availableAccounts && availableAccounts.length > 1 && (
                <div className="pt-2 border-t border-[#313d45]/40 space-y-2">
                  <p className="text-[11px] text-[#8696a0]">
                    Alternar empresa:
                  </p>
                  <div className="flex flex-wrap gap-1.5 justify-center">
                    {availableAccounts.map((acc) => (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => onSwitchAccount?.(acc.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                          acc.id === currentAccount?.id
                            ? 'bg-[#00a884] text-white shadow-xs'
                            : 'bg-[#111b21] hover:bg-[#202c33] text-[#00a884] border border-[#00a884]/30'
                        }`}
                      >
                        {acc.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )
        ) : (
          sortedConversations.map((conv) => {
            const isSelected = selectedId === conv.id;
            const convDate = formatSaoPauloDate(conv.updatedAt || conv.lastMessage.timestamp);
            const channelInfo = resolveConversationChannelInfo(conv, allKnownChannels);

            const channelChipStyle =
              channelInfo.channelType === 'instagram'
                ? darkMode
                  ? 'bg-pink-500/10 text-pink-300 border-pink-500/25'
                  : 'bg-pink-50 text-pink-700 border-pink-200'
                : channelInfo.channelType === 'telegram'
                ? darkMode
                  ? 'bg-sky-500/10 text-sky-300 border-sky-500/25'
                  : 'bg-sky-50 text-sky-700 border-sky-200'
                : channelInfo.channelType === 'webchat'
                ? darkMode
                  ? 'bg-teal-500/10 text-teal-300 border-teal-500/25'
                  : 'bg-teal-50 text-teal-700 border-teal-200'
                : darkMode
                ? 'bg-[#25d366]/10 text-[#4ade80] border-[#25d366]/25'
                : 'bg-emerald-50 text-emerald-700 border-emerald-200';

            return (
              <div
                key={conv.id}
                id={`conversation-item-${conv.id}`}
                onClick={() => onSelectConversation(conv.id)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setContextMenu({
                    conversation: conv,
                    position: { x: e.clientX, y: e.clientY },
                  });
                }}
                className={`group relative flex items-center gap-3 px-3 py-3 cursor-pointer transition-all border-b ${
                  darkMode ? 'border-[#222e35]/50' : 'border-[#f0f2f5]'
                } ${
                  isSelected
                    ? darkMode
                      ? 'bg-[#2a3942] rounded-xl mx-2 shadow-sm'
                      : 'bg-[#f0f2f5] rounded-xl mx-2 shadow-sm'
                    : darkMode
                    ? 'hover:bg-[#202c33]/70'
                    : 'hover:bg-[#f5f6f6]'
                }`}
              >
                {/* Avatar with Channel Badge */}
                <div className="relative shrink-0">
                  <img
                    src={conv.contact.avatarUrl}
                    alt={conv.contact.name}
                    className="w-12 h-12 rounded-full object-cover"
                  />
                  {renderChannelBadge(conv.contact.channel)}
                </div>

                {/* Conversation Details */}
                <div className="flex-1 min-w-0">
                  {/* Line 1: Name + Status Pill + Date/Time */}
                  <div className="flex items-center justify-between gap-1 mb-0.5">
                    <div className="flex items-center gap-1.5 truncate">
                      <span
                        className={`font-semibold text-sm truncate ${
                          darkMode ? 'text-[#e9edef]' : 'text-[#111b21]'
                        }`}
                      >
                        {conv.contact.name}
                      </span>
                      {renderStatusPill(conv.status)}
                    </div>
                    <span
                      className={`text-[11px] shrink-0 ${
                        conv.unreadCount > 0 ? 'text-[#25d366] font-semibold' : darkMode ? 'text-[#8696a0]' : 'text-[#667781]'
                      }`}
                    >
                      {convDate}
                    </span>
                  </div>

                  {/* Line 1.5: Connected Channel Name Badge */}
                  <div className="flex items-center gap-1.5 mb-0.5 min-w-0">
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-[1px] rounded text-[10px] font-medium max-w-full truncate border leading-tight ${channelChipStyle}`}
                      title={`Conexão: ${channelInfo.displayName}${channelInfo.identifier ? ` (${channelInfo.identifier})` : ''}`}
                    >
                      {channelInfo.channelType === 'instagram' ? (
                        <Instagram className="w-2.5 h-2.5 shrink-0" />
                      ) : channelInfo.channelType === 'telegram' ? (
                        <TelegramIcon className="w-2.5 h-2.5 shrink-0" />
                      ) : channelInfo.channelType === 'webchat' ? (
                        <Globe className="w-2.5 h-2.5 shrink-0" />
                      ) : (
                        <MessageSquare className="w-2.5 h-2.5 shrink-0" />
                      )}
                      <span className="truncate">{channelInfo.displayName}</span>
                    </span>
                  </div>

                  {/* Line 2: Message preview with tick or camera/mic icon */}
                  {(() => {
                    const rawText = conv.lastMessage?.text || '';
                    const textLower = rawText.toLowerCase().trim();

                    // Identificação de mensagens de áudio
                    const isAudio =
                      conv.lastMessage?.contentType === 'audio' ||
                      textLower === 'audio' ||
                      textLower === 'áudio' ||
                      textLower === '[audio]' ||
                      textLower === '[áudio]' ||
                      textLower.startsWith('audio') ||
                      textLower.startsWith('áudio') ||
                      textLower === 'mensagem de voz' ||
                      /(\.ogg|\.opus|\.mp3|\.wav|\.m4a|\.aac)(\?.*)?$/i.test(rawText);

                    // Extração ou definição da duração do áudio (suporta formato MM:SS, segundos numéricos ou texto)
                    const audioDuration = formatAudioDuration(
                      conv.lastMessage?.mediaDuration || rawText
                    );

                    // Mensagem de saída / enviada (mostra os dois ticks de status do WhatsApp)
                    const isOutgoing =
                      conv.lastMessage?.senderType === 'agent' ||
                      conv.lastMessage?.senderType === 'coexistence_mobile' ||
                      conv.lastMessage?.senderType === 'ai' ||
                      (conv.lastMessage?.senderType !== 'contact' && conv.lastMessage?.senderType !== 'customer') ||
                      (isAudio && (textLower === 'audio' || textLower === 'áudio' || textLower.includes('enviado')));

                    // Identificação de mensagens de mídia
                    const isSticker =
                      conv.lastMessage?.contentType === 'sticker' ||
                      textLower === 'sticker' ||
                      textLower === 'figurinha' ||
                      textLower === '[sticker]' ||
                      /\.webp(\?.*)?$/i.test(rawText);

                    const isGif =
                      conv.lastMessage?.contentType === 'gif' ||
                      textLower === 'gif' ||
                      textLower === '[gif]' ||
                      /\.gif(\?.*)?$/i.test(rawText);

                    const isImage =
                      conv.lastMessage?.contentType === 'image' ||
                      textLower === 'foto' ||
                      textLower === 'imagem' ||
                      /\.(jpg|jpeg|png|avif|bmp)(\?.*)?$/i.test(rawText);

                    return (
                      <div className="flex items-center justify-between gap-2">
                        <div
                          className={`flex items-center gap-1 text-xs truncate ${
                            darkMode ? 'text-[#8696a0]' : 'text-[#667781]'
                          }`}
                        >
                          {isOutgoing && (
                            conv.lastMessage?.status === 'read' ? (
                              <CheckCheck className="w-3.5 h-3.5 text-[#53bdeb] inline shrink-0" />
                            ) : conv.lastMessage?.status === 'delivered' ? (
                              <CheckCheck className="w-3.5 h-3.5 text-[#8696a0] inline shrink-0" />
                            ) : (
                              <Check className="w-3.5 h-3.5 text-[#8696a0] inline shrink-0" />
                            )
                          )}

                          {isAudio ? (
                            <span className="flex items-center gap-1 truncate font-normal">
                              <Mic className={`w-3.5 h-3.5 shrink-0 ${darkMode ? 'text-[#8696a0]' : 'text-[#667781]'}`} />
                              <span>{audioDuration}</span>
                            </span>
                          ) : isSticker ? (
                            <span className="truncate flex items-center gap-1">
                              <span>💟</span>
                              <span>Figurinha</span>
                            </span>
                          ) : isGif ? (
                            <span className="truncate flex items-center gap-1">
                              <span>🎬</span>
                              <span>GIF</span>
                            </span>
                          ) : isImage ? (
                            <span className="flex items-center gap-1 truncate">
                              <Camera className="w-3.5 h-3.5 text-[#8696a0] inline shrink-0" />
                              <span>{rawText && !rawText.startsWith('http') ? rawText : 'Foto'}</span>
                            </span>
                          ) : (
                            <span className="truncate">{conv.lastMessage?.text}</span>
                          )}
                        </div>

                        {/* Pin, Mute, Unread Badges e Setinha de Opções do WhatsApp Web */}
                        <div className="flex items-center gap-1.5 shrink-0">
                          {conv.isMuted && (
                            <span title="Notificações silenciadas">
                              <BellOff className="w-3.5 h-3.5 text-[#8696a0]" />
                            </span>
                          )}
                          {conv.isPinned && (
                            <span title="Conversa fixada">
                              <Pin className="w-3.5 h-3.5 rotate-45 text-[#8696a0]" />
                            </span>
                          )}
                          {conv.unreadCount > 0 && (
                            <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#25d366] text-black text-[10px] font-bold flex items-center justify-center leading-none shadow-sm">
                              {conv.unreadCount}
                            </span>
                          )}

                          {/* Setinha de opções (estilo WhatsApp Web - aparece ao passar o mouse no card ou com menu aberto) */}
                          <button
                            type="button"
                            id={`btn-conv-options-${conv.id}`}
                            title="Menu da conversa"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              const rect = e.currentTarget.getBoundingClientRect();
                              setContextMenu({
                                conversation: conv,
                                position: {
                                  x: Math.max(12, rect.right - 230),
                                  y: rect.bottom + 4,
                                },
                              });
                            }}
                            className={`p-0.5 rounded-full transition-all cursor-pointer ${
                              contextMenu?.conversation.id === conv.id
                                ? 'opacity-100 bg-black/10 dark:bg-white/15 text-[#00a884]'
                                : 'opacity-0 group-hover:opacity-100 text-[#8696a0] hover:text-[#00a884] hover:bg-black/5 dark:hover:bg-white/10'
                            }`}
                          >
                            <ChevronDown className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Tags (IA_INATIVA / IA_ATIVA / CRM) */}
                  {conv.contact.tags && conv.contact.tags.length > 0 && (
                    <div className="flex items-center gap-1 mt-1 flex-wrap">
                      {conv.contact.tags.map((tag) => (
                        <span
                          key={tag.id}
                          style={{
                            backgroundColor: tag.color,
                            color: tag.textColor || '#ffffff',
                          }}
                          className="px-1.5 py-[1px] rounded-[3px] text-[7.5px] sm:text-[8px] font-bold tracking-wide uppercase border border-white/10 leading-tight inline-flex items-center"
                        >
                          {tag.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
        {!isViewingArchived && hasMoreConversations && onLoadMoreConversations && (
          <div className="px-3 py-3 flex justify-center">
            <button
              type="button"
              id="btn-load-more-conversations"
              disabled={isLoadingMoreConversations}
              onClick={() => void onLoadMoreConversations()}
              className={`w-full py-2 px-3 rounded-lg text-xs font-semibold border transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                darkMode
                  ? 'bg-[#202c33] hover:bg-[#2a3942] text-[#00a884] border-[#313d45]'
                  : 'bg-[#f5f6f6] hover:bg-[#e9edef] text-[#008069] border-[#d1d7db]'
              }`}
            >
              {isLoadingMoreConversations ? (
                <>
                  <span className="w-3.5 h-3.5 rounded-full border-2 border-[#00a884] border-t-transparent animate-spin" />
                  <span>Carregando mais conversas...</span>
                </>
              ) : (
                <span>Carregar mais conversas</span>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Menu Contextual do WhatsApp Web (ao clicar na setinha ou botão direito) */}
      {contextMenu && (
        <ConversationContextMenu
          isOpen={Boolean(contextMenu)}
          onClose={() => setContextMenu(null)}
          conversation={contextMenu.conversation}
          position={contextMenu.position}
          darkMode={darkMode}
          onArchive={(id) => {
            const isArchived = contextMenu.conversation.isArchived;
            onToggleArchive?.(id);
            showToast(isArchived ? 'Conversa desarquivada' : 'Conversa movida para Arquivadas');
          }}
          onMute={(id, duration) => {
            const isMuted = contextMenu.conversation.isMuted;
            onToggleMute?.(id, duration);
            showToast(isMuted ? 'Notificações reativadas' : 'Notificações silenciadas');
          }}
          onPin={(id) => {
            const isPinned = contextMenu.conversation.isPinned;
            onTogglePin?.(id);
            showToast(isPinned ? 'Conversa desafixada' : 'Conversa fixada');
          }}
          onToggleUnread={(id) => {
            const isUnread = contextMenu.conversation.unreadCount > 0;
            onToggleMarkUnread?.(id);
            showToast(isUnread ? 'Conversa marcada como lida' : 'Conversa marcada como não lida');
          }}
          onToggleFavorite={(id) => {
            const isFav = contextMenu.conversation.isFavorite;
            onToggleFavorite?.(id);
            showToast(isFav ? 'Removida dos favoritos' : 'Adicionada aos favoritos');
          }}
          onAddTag={(_id) => {
            showToast('Abra a conversa para gerenciar etiquetas');
          }}
          onClearChat={(id) => {
            onClearMessages?.(id);
            showToast('Mensagens apagadas com sucesso');
          }}
          onDeleteChat={(id) => {
            onDeleteConversation?.(id);
            showToast('Conversa apagada com sucesso');
          }}
          onUpdateContact={(id, data) => {
            onUpdateContact?.(id, data);
            showToast('Contato salvo com sucesso');
          }}
        />
      )}
    </div>
  );
};
