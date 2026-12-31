import React, { useState, useEffect, useRef, useMemo } from 'react';
import { MessageSquare, Bell, X, ExternalLink, Instagram, Globe, Building2, Loader2, LogOut } from 'lucide-react';
import { LeftNavRail, NavRailTab } from './components/LeftNavRail';
import { Sidebar } from './components/Sidebar';
import { ChatArea } from './components/ChatArea';
import { RightPanel } from './components/RightPanel';
import { ArchitectureModal } from './components/ArchitectureModal';
import { NewChatModal } from './components/NewChatModal';
import { CallsNoticeModal } from './components/CallsNoticeModal';
import { StatusSidebar } from './components/StatusSidebar';
import { ChannelsSidebar } from './components/ChannelsSidebar';
import { AIBrainModal } from './components/AIBrainModal';
import { ToolsView } from './components/ToolsView';
import { BottomNavBar } from './components/BottomNavBar';
import { SettingsSidebar } from './components/SettingsSidebar';
import { ProfileScreen } from './components/ProfileScreen';
import { AppLockModal } from './components/AppLockModal';
import { LoginScreen } from './components/LoginScreen';
import { OnboardingScreen } from './components/OnboardingScreen';
import { AuthProvider, useAuth } from './context/AuthContext';
import { useSupabaseChat } from './hooks/useSupabaseChat';
import { useSubscriptionStatus } from './hooks/useSubscriptionStatus';
import { useQuickReplies } from './hooks/useQuickReplies';
import { useConversationAdReferral } from './hooks/useConversationAdReferral';
import { QuickRepliesManagerModal } from './components/QuickRepliesManagerModal';
import { CRMView } from './components/crm/CRMView';
import { CRMDealModal } from './components/crm/CRMDealModal';
import { useCRM } from './hooks/useCRM';
import {
  ChannelType,
  ContactCRMContext,
  CRMCreateDealDraft,
  CRMDeal,
  CRMRightPanelSyncState,
  CRMStageItem,
  Tag,
  ToolsSection,
} from './types';
import { sortContactDealsForPanel } from './utils/crmHelpers';
import { INITIAL_TAGS } from './data/mockData';
import { supabase, isSupabaseConfigured, ensureSupabaseConfig } from './lib/supabase';

const UUID_REGEX_APP = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function AppContent() {
  const {
    isAuthenticated,
    isAuthLoading,
    isPasswordRecovery,
    currentAccount,
    user,
    availableAccounts,
    switchAccount,
    logout,
  } = useAuth();

  const [darkMode, setDarkMode] = useState(true);

  // 1. Aguarda validação real da sessão no Supabase Auth antes de decidir a tela
  if (isAuthLoading) {
    return (
      <div
        className={`min-h-screen w-full flex flex-col items-center justify-center p-6 ${
          darkMode ? 'bg-[#111b21] text-[#e9edef]' : 'bg-[#f0f2f5] text-[#111b21]'
        }`}
      >
        <div
          className={`flex flex-col items-center gap-3 px-6 py-5 rounded-2xl border ${
            darkMode ? 'bg-[#202c33] border-[#2f3b43]' : 'bg-white border-[#d1d7db] shadow-sm'
          }`}
        >
          <Loader2 className="w-6 h-6 text-[#00a884] animate-spin" />
          <p className="text-sm font-medium">Verificando sessão...</p>
        </div>
      </div>
    );
  }

  // 2. Em fluxo de recuperação de senha ou sem sessão autenticada válida: exibe LoginScreen (sem liberar o painel)
  if (isPasswordRecovery || !isAuthenticated || !user?.id) {
    return <LoginScreen darkMode={darkMode} />;
  }

  // 3. Sessão autenticada sem empresa vinculada confirmada em account_users: bloqueia painel
  const hasConfirmedAccount = Boolean(
    currentAccount?.id && availableAccounts.some((acc) => acc.id === currentAccount.id)
  );

  if (!hasConfirmedAccount) {
    return (
      <div
        className={`min-h-screen w-full flex items-center justify-center p-6 ${
          darkMode ? 'bg-[#111b21] text-[#e9edef]' : 'bg-[#f0f2f5] text-[#111b21]'
        }`}
      >
        <div
          className={`w-full max-w-md rounded-2xl border p-6 space-y-4 ${
            darkMode ? 'bg-[#202c33] border-[#2f3b43]' : 'bg-white border-[#d1d7db] shadow-sm'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-full bg-[#00a884]/15 flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5 text-[#00a884]" />
            </div>
            <div>
              <h1 className="text-base font-semibold">Nenhuma empresa vinculada</h1>
              <p className={`text-xs ${darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'}`}>
                {user.email}
              </p>
            </div>
          </div>

          <p className={`text-sm leading-relaxed ${darkMode ? 'text-[#aebac1]' : 'text-[#54656f]'}`}>
            Sua conta está autenticada, mas não possui vínculo ativo com nenhuma empresa no momento. Solicite o vínculo ao administrador da sua organização ou entre com outra conta.
          </p>

          <button
            type="button"
            onClick={() => void logout()}
            className="w-full py-2.5 px-4 rounded-xl bg-[#00a884] hover:bg-[#008f6f] text-[#111b21] font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sair da conta</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <AuthenticatedApp
      key={currentAccount.id}
      darkMode={darkMode}
      setDarkMode={setDarkMode}
      currentAccount={currentAccount}
      user={user}
      availableAccounts={availableAccounts}
      onSwitchAccount={switchAccount}
      onLogout={logout}
    />
  );
}

interface AuthenticatedAppProps {
  darkMode: boolean;
  setDarkMode: React.Dispatch<React.SetStateAction<boolean>>;
  currentAccount: any;
  user: any;
  availableAccounts: any[];
  onSwitchAccount: (id: string) => void;
  onLogout: () => void;
}

const AuthenticatedApp: React.FC<AuthenticatedAppProps> = ({
  darkMode,
  setDarkMode,
  currentAccount,
  user,
  availableAccounts,
  onSwitchAccount,
  onLogout,
}) => {
  const {
    conversations,
    messages,
    selectedId,
    setSelectedId,
    sendMessage,
    updateConversationStatus,
    updateCRMStage,
    addNote,
    addTag,
    removeTag,
    createCustomTag,
    allTags,
    clearMessages,
    markAllAsRead,
    deleteSelectedMessages,
    deleteConversation,
    toggleFavorite,
    toggleArchive,
    togglePin,
    toggleMute,
    toggleMarkUnread,
    updateContact,
    simulateWebhookIncoming,
    startNewConversation,
    isConnectedToSupabase,
    realtimeLatencyMs,
    reloadSupabaseData,
    lastCustomerInteractionByConv,
    windowSnapshotsByConv,
    windowLoadingByConv,
    hasMoreMessagesByConv,
    loadingMoreMessagesByConv,
    hasMoreConversations,
    isLoadingMoreConversations,
    isSearchingConversations,
    refreshWhatsAppWindow,
    loadMessagesForConversation,
    loadOlderMessages,
    loadMoreConversations,
    searchAndFilterConversations,
  } = useSupabaseChat(null, currentAccount?.id || '', user, availableAccounts);

  const {
    ensureFreshForAccount: ensureQuickRepliesFresh,
    refreshAccountQuickReplies,
    getQuickRepliesForAccount,
    isLoadingAccount: isQuickRepliesLoadingAccount,
    getErrorForAccount: getQuickRepliesErrorAccount,
    canManageAccount: canManageQuickRepliesAccount,
    createQuickReply,
    updateQuickReply,
    toggleQuickReplyActive,
    deleteQuickReply,
  } = useQuickReplies(
    currentAccount?.id || '',
    user,
    availableAccounts,
    Boolean(user?.id)
  );

  const [quickRepliesManagerState, setQuickRepliesManagerState] = useState<{
    isOpen: boolean;
    accountId?: string;
    startCreate?: boolean;
  }>({ isOpen: false });

  const openQuickRepliesManager = (accountId?: string, startCreate = false) => {
    setQuickRepliesManagerState({
      isOpen: true,
      accountId: accountId || (currentAccount?.id !== 'all' ? currentAccount?.id : undefined),
      startCreate,
    });
  };

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedFilter, setSelectedFilter] = useState<'all' | 'unread' | 'human' | 'favorites' | 'groups'>('all');
  const [activeRailTab, setActiveRailTab] = useState<NavRailTab>(() => {
    if (typeof window !== 'undefined' && /^\/crm(\/|$)/i.test(window.location.pathname)) {
      return 'crm';
    }
    return 'chats';
  });
  const [selectedChannel, setSelectedChannel] = useState<string>('all');
  const [isRightPanelOpen, setIsRightPanelOpen] = useState(false);
  const [isMobileMode, setIsMobileMode] = useState(false);
  const [isArchitectureModalOpen, setIsArchitectureModalOpen] = useState(false);
  const [isNewChatModalOpen, setIsNewChatModalOpen] = useState(false);
  const [isCallsNoticeOpen, setIsCallsNoticeOpen] = useState(false);
  const [isAIBrainOpen, setIsAIBrainOpen] = useState(false);
  const [crmSettingsTrigger, setCrmSettingsTrigger] = useState(0);
  const [crmInitialOpenDealId, setCrmInitialOpenDealId] = useState<string | null>(null);
  const [chatDealModalState, setChatDealModalState] = useState<{
    isOpen: boolean;
    draft: CRMCreateDealDraft | null;
  }>({ isOpen: false, draft: null });
  const [rightPanelCRMContext, setRightPanelCRMContext] = useState<ContactCRMContext | null>(null);
  const [rightPanelCRMSyncState, setRightPanelCRMSyncState] =
    useState<CRMRightPanelSyncState>('idle');
  const [rightPanelCRMError, setRightPanelCRMError] = useState<string | null>(null);
  const [rightPanelCRMRetryCount, setRightPanelCRMRetryCount] = useState(0);
  const lastRightPanelCRMKeyRef = useRef<string>('');
  const [isAIActiveGlobal, setIsAIActiveGlobal] = useState<boolean>(() => {
    const saved = localStorage.getItem('chatsapp_ai_global_active');
    return saved !== null ? saved === 'true' : true;
  });

  const handleToggleAIGlobal = (newStatus: boolean) => {
    setIsAIActiveGlobal(newStatus);
    localStorage.setItem('chatsapp_ai_global_active', String(newStatus));
  };

  // Sincroniza Status Geral da IA com cerebro_ia e escuta alterações em tempo real (inclusive agendamentos automáticos)
  useEffect(() => {
    const accountId = currentAccount?.id;
    if (!accountId || accountId === 'all') return;

    let cancelled = false;
    const syncGlobalAIStatus = async () => {
      try {
        await ensureSupabaseConfig();
        if (isSupabaseConfigured) {
          const { data, error } = await supabase
            .from('cerebro_ia')
            .select('is_active')
            .eq('account_id', accountId)
            .maybeSingle();

          if (!error && data && typeof data.is_active === 'boolean' && !cancelled) {
            setIsAIActiveGlobal(data.is_active);
            localStorage.setItem('chatsapp_ai_global_active', String(data.is_active));
            return;
          }
        }

        const res = await fetch(`/api/ai-brain?account_id=${encodeURIComponent(accountId)}`);
        if (res.ok) {
          const json = await res.json();
          if (typeof json?.config?.is_active === 'boolean' && !cancelled) {
            setIsAIActiveGlobal(json.config.is_active);
            localStorage.setItem('chatsapp_ai_global_active', String(json.config.is_active));
          }
        }
      } catch (err) {
        console.warn('Aviso ao sincronizar status global da IA:', err);
      }
    };

    syncGlobalAIStatus();

    if (!isSupabaseConfigured) return;

    const brainSub = supabase
      .channel(`cerebro-ia-status-${accountId}-${Date.now()}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'cerebro_ia',
          filter: `account_id=eq.${accountId}`,
        },
        (payload: any) => {
          const nextActive = payload?.new?.is_active;
          if (typeof nextActive === 'boolean' && !cancelled) {
            setIsAIActiveGlobal(nextActive);
            localStorage.setItem('chatsapp_ai_global_active', String(nextActive));
          }
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(brainSub);
    };
  }, [currentAccount?.id]);

  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isAppLocked, setIsAppLocked] = useState(false);
  const [channelsCount, setChannelsCount] = useState<number | null>(null);
  const [connectedChannels, setConnectedChannels] = useState<
    Array<{ id: string; account_id?: string; name: string; type: ChannelType; is_active?: boolean; config?: any }>
  >([]);
  const [hasDismissedOnboarding, setHasDismissedOnboarding] = useState(false);
  const [toolsInitialSection, setToolsInitialSection] = useState<ToolsSection>('overview');
  const [toolsActiveSection, setToolsActiveSection] = useState<ToolsSection>('overview');
  const [toolsSectionTrigger, setToolsSectionTrigger] = useState(0);
  const isToolsReportsExpanded =
    activeRailTab === 'tools' && toolsActiveSection === 'reports';

  const authorizedAccountIds = useMemo(
    () =>
      Array.from(
        new Set(
          (availableAccounts || [])
            .map((a) => (typeof a?.id === 'string' ? a.id.trim() : ''))
            .filter((id) => Boolean(id) && id !== 'all' && UUID_REGEX_APP.test(id))
        )
      ),
    [availableAccounts]
  );
  const authorizedAccountIdsKey = authorizedAccountIds.join(',');
  const channelsFetchInFlightRef = useRef<Promise<void> | null>(null);

  const {
    subscriptionStatus,
    isLoading: isSubscriptionLoading,
    error: subscriptionError,
    refresh: refreshSubscriptionStatus,
  } = useSubscriptionStatus(currentAccount?.id);

  const handleOpenSubscription = () => {
    setToolsInitialSection('subscription');
    setToolsSectionTrigger((prev) => prev + 1);
    setActiveRailTab('tools');
    setSelectedId(null);
  };

  // Consulta canais reais vinculados à empresa no Supabase (com deduplicação de requisições em voo)
  const refreshChannelsCount = async () => {
    if (!currentAccount?.id) {
      setChannelsCount(0);
      setConnectedChannels([]);
      return;
    }
    if (channelsFetchInFlightRef.current) {
      return channelsFetchInFlightRef.current;
    }

    const run = (async () => {
      try {
        await ensureSupabaseConfig();

        // 1. Consulta direta ao Supabase
        if (isSupabaseConfigured) {
          let query = supabase.from('channels').select('id, account_id, name, type, is_active, config');
          if (currentAccount.id === 'all') {
            if (authorizedAccountIds.length > 0) {
              query = query.in('account_id', authorizedAccountIds);
            } else {
              setChannelsCount(0);
              setConnectedChannels([]);
              return;
            }
          } else if (UUID_REGEX_APP.test(currentAccount.id.trim())) {
            query = query.eq('account_id', currentAccount.id.trim());
          } else {
            setChannelsCount(0);
            setConnectedChannels([]);
            return;
          }

          const { data, error } = await query;
          if (!error && Array.isArray(data)) {
            setChannelsCount(data.length);
            setConnectedChannels(data as any);
            return;
          }
        }

        // 2. Fallback para rota backend
        const queryParams = new URLSearchParams();
        queryParams.set('account_id', currentAccount.id);
        if (authorizedAccountIds.length > 0) {
          queryParams.set('account_ids', authorizedAccountIds.join(','));
        }

        const res = await fetch(`/api/channels?${queryParams.toString()}`);
        if (res.ok) {
          const data = await res.json();
          const chs = Array.isArray(data.channels) ? data.channels : [];
          setChannelsCount(chs.length);
          setConnectedChannels(chs);
        }
      } catch (e) {
        console.warn('Erro ao consultar canais:', e);
      } finally {
        if (channelsFetchInFlightRef.current === run) {
          channelsFetchInFlightRef.current = null;
        }
      }
    })();

    channelsFetchInFlightRef.current = run;
    return run;
  };

  useEffect(() => {
    void refreshChannelsCount();

    if (!isSupabaseConfigured || !currentAccount?.id) return;
    const accId = currentAccount.id.trim();
    const filter =
      accId !== 'all' && UUID_REGEX_APP.test(accId)
        ? `account_id=eq.${accId}`
        : authorizedAccountIds.length === 1
        ? `account_id=eq.${authorizedAccountIds[0]}`
        : authorizedAccountIds.length > 1 && authorizedAccountIds.length <= 100
        ? `account_id=in.(${authorizedAccountIds.join(',')})`
        : undefined;

    const sub = supabase
      .channel(`channels-app-realtime-${accId}-${Date.now()}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'channels', ...(filter ? { filter } : {}) },
        () => {
          void refreshChannelsCount();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(sub);
    };
  }, [currentAccount?.id, authorizedAccountIdsKey]);

  // 1. Carregamento do SDK JavaScript da Meta
  const META_APP_ID = '1322580525486349';

  useEffect(() => {
    if (!window.FB) {
      const script = document.createElement('script');
      script.src = 'https://connect.facebook.net/pt_BR/sdk.js';
      script.async = true;
      script.defer = true;
      script.crossOrigin = 'anonymous';
      script.onload = () => {
        window.FB.init({
          appId: META_APP_ID,
          autoLogAppEvents: true,
          xfbml: true,
          version: 'v21.0',
        });
      };
      document.head.appendChild(script);
    }
  }, []);

  // 2. Ouvinte de Mensagens para o Embedded Signup (sessionInfoListener)
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      // Origem segura da Meta
      if (!event.origin.includes('facebook.com')) return;
      try {
        const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (data.type === 'WA_EMBEDDED_SIGNUP') {
          console.log('Evento do Embedded Signup recebido:', data);
          // data.event pode ser 'FINISH', 'CANCEL', etc.
          // data.data contém waba_id, phone_number_id, etc.
        }
      } catch (e) {
        // Ignora mensagens que não sejam JSON
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  // Auto-detect viewport size: phone (<768px), tablet (768-1279px), desktop (>=1280px)
  const [viewportWidth, setViewportWidth] = useState(() => {
    return typeof window !== 'undefined' ? window.innerWidth : 1280;
  });

  useEffect(() => {
    const handleResize = () => {
      setViewportWidth(window.innerWidth);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const isSmallScreen = viewportWidth < 1280;
  const isPhoneScreen = viewportWidth < 768;
  const isMobile = isMobileMode || isSmallScreen;
  const showBottomNav = isMobileMode || isPhoneScreen;

  const selectedConversation = conversations.find((c) => c.id === selectedId) || null;
  const currentMessages = selectedId && messages[selectedId] ? messages[selectedId] : [];
  const totalUnreadCount = conversations.reduce((acc, c) => acc + c.unreadCount, 0);

  const { leadAdReferral } = useConversationAdReferral({
    conversationId: selectedConversation?.id || null,
    conversationAccountId:
      selectedConversation?.accountId || selectedConversation?.contact?.accountId,
    currentAccountId: currentAccount?.id || '',
    allowedAccountIds: authorizedAccountIds,
    loadedMessages: currentMessages,
    enabled: Boolean(selectedConversation && isRightPanelOpen),
  });

  const crm = useCRM({
    currentAccountId: currentAccount?.id || '',
    user,
    availableAccounts,
    connectedChannels,
    enabled:
      activeRailTab === 'crm' ||
      activeRailTab === 'settings' ||
      chatDealModalState.isOpen,
  });

  // Carrega e mantém sincronizado o contexto oficial do CRM (deals, crm_pipelines, crm_stages) para a conversa aberta
  useEffect(() => {
    const convAccountId =
      selectedConversation?.accountId || selectedConversation?.contact?.accountId || '';
    const contactId = selectedConversation?.contact?.id || '';
    const convId = selectedConversation?.id || '';

    if (!isRightPanelOpen || !selectedConversation || !convAccountId || !contactId) {
      lastRightPanelCRMKeyRef.current = '';
      setRightPanelCRMContext(null);
      setRightPanelCRMSyncState('idle');
      setRightPanelCRMError(null);
      return;
    }

    const scopeKey = `${convAccountId}:${contactId}:${convId}`;
    const isNewScope = lastRightPanelCRMKeyRef.current !== scopeKey;
    lastRightPanelCRMKeyRef.current = scopeKey;

    let cancelled = false;
    if (isNewScope) {
      setRightPanelCRMContext(null);
      setRightPanelCRMSyncState('loading');
      setRightPanelCRMError(null);
    }

    crm
      .loadContactCRMContext(convAccountId, contactId, convId)
      .then((ctx) => {
        if (cancelled) return;
        setRightPanelCRMContext(ctx);
        setRightPanelCRMError(null);
        setRightPanelCRMSyncState(ctx.hasCRMConfigured ? 'synced' : 'legacy');
      })
      .catch((err: any) => {
        if (cancelled) return;
        setRightPanelCRMError(err?.message || 'Erro ao carregar informações do CRM.');
        setRightPanelCRMSyncState('error');
      });

    return () => {
      cancelled = true;
    };
  }, [
    isRightPanelOpen,
    selectedConversation?.id,
    selectedConversation?.accountId,
    selectedConversation?.contact?.id,
    crm.syncVersion,
    rightPanelCRMRetryCount,
    crm.loadContactCRMContext,
  ]);

  const rightPanelLinkedDeal = useMemo(() => {
    if (!rightPanelCRMContext?.deals?.length) return null;
    return rightPanelCRMContext.deals.find((d) => d.status === 'open') || null;
  }, [rightPanelCRMContext]);

  const handleMoveCRMDealStageFromPanel = async (
    deal: CRMDeal,
    targetStage: CRMStageItem,
    options?: { lossReason?: string | null; dealValue?: number }
  ) => {
    const result = await crm.moveDealStage(deal.id, targetStage.id, {
      lossReason: options?.lossReason,
      dealValue: options?.dealValue,
      dealContext: deal,
      targetStageContext: targetStage,
    });
    if (result.success && result.deal) {
      const updatedDeal = result.deal;
      setRightPanelCRMContext((prev) => {
        if (!prev) return prev;
        const nextDeals = sortContactDealsForPanel(
          prev.deals.map((d) => (d.id === updatedDeal.id ? updatedDeal : d)),
          prev.conversationId,
          prev.pipelines
        );
        return { ...prev, deals: nextDeals };
      });
      setRightPanelCRMSyncState('synced');
      setRightPanelCRMError(null);
    }
    return result;
  };

  const handleUpdateCRMDealValueFromPanel = async (deal: CRMDeal, nextValue: number) => {
    const result = await crm.updateDeal(deal.id, { dealValue: nextValue }, deal);
    if (result.success && result.deal) {
      const updatedDeal = result.deal;
      setRightPanelCRMContext((prev) => {
        if (!prev) return prev;
        const nextDeals = sortContactDealsForPanel(
          prev.deals.map((d) => (d.id === updatedDeal.id ? updatedDeal : d)),
          prev.conversationId,
          prev.pipelines
        );
        return { ...prev, deals: nextDeals };
      });
      setRightPanelCRMSyncState('synced');
      setRightPanelCRMError(null);
    }
    return result;
  };

  // Sistema de Notificações Visuais Flutuantes In-App (WhatsApp Web Style)
  const [inAppNotification, setInAppNotification] = useState<{
    id: string;
    conversationId?: string;
    title: string;
    body: string;
    icon?: string;
    channel?: string;
    timestamp: string;
  } | null>(null);

  const notificationTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    const handleNewMessage = (e: Event) => {
      const customEvent = e as CustomEvent;
      const detail = customEvent.detail;
      if (!detail) return;

      // Eventos de sistema (ex: "Pra IA", "Assumir atendimento", finalizações) nunca abrem o box de notificação
      const isSystemEvent =
        detail.isSystemEvent === true ||
        detail.sender_type === 'system' ||
        (typeof detail.body === 'string' &&
          (detail.body.includes('reativou o atendimento') ||
           detail.body.includes('assumiu o atendimento') ||
           detail.body.includes('finalizou o atendimento')));

      if (isSystemEvent) {
        return;
      }

      if (notificationTimeoutRef.current) {
        clearTimeout(notificationTimeoutRef.current);
      }

      setInAppNotification({
        id: `${Date.now()}-${Math.random()}`,
        conversationId: detail.conversationId,
        title: detail.title || 'Nova mensagem',
        body: detail.body || '',
        icon: detail.icon,
        channel: detail.channel || 'whatsapp',
        timestamp: detail.timestamp || new Date().toISOString(),
      });

      notificationTimeoutRef.current = setTimeout(() => {
        setInAppNotification(null);
      }, 7000);
    };

    window.addEventListener('chatsapp:new_incoming_message', handleNewMessage);
    return () => {
      window.removeEventListener('chatsapp:new_incoming_message', handleNewMessage);
      if (notificationTimeoutRef.current) clearTimeout(notificationTimeoutRef.current);
    };
  }, []);

  const [exitToastVisible, setExitToastVisible] = useState(false);
  const lastBackPressTimeRef = useRef<number>(0);
  const isNavigatingBackRef = useRef(false);

  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;

  const isRightPanelOpenRef = useRef(isRightPanelOpen);
  isRightPanelOpenRef.current = isRightPanelOpen;

  const isProfileOpenRef = useRef(isProfileOpen);
  isProfileOpenRef.current = isProfileOpen;

  const isNewChatModalOpenRef = useRef(isNewChatModalOpen);
  isNewChatModalOpenRef.current = isNewChatModalOpen;

  const isAIBrainOpenRef = useRef(isAIBrainOpen);
  isAIBrainOpenRef.current = isAIBrainOpen;

  const isArchitectureModalOpenRef = useRef(isArchitectureModalOpen);
  isArchitectureModalOpenRef.current = isArchitectureModalOpen;

  const isCallsNoticeOpenRef = useRef(isCallsNoticeOpen);
  isCallsNoticeOpenRef.current = isCallsNoticeOpen;

  const isQuickRepliesManagerOpenRef = useRef(quickRepliesManagerState.isOpen);
  isQuickRepliesManagerOpenRef.current = quickRepliesManagerState.isOpen;

  const activeRailTabRef = useRef(activeRailTab);
  activeRailTabRef.current = activeRailTab;

  // Intercepta e gerencia o botão Voltar do sistema (Android e gestos de toque no celular)
  useEffect(() => {
    // Garante que a entrada base exista no histórico do navegador
    if (typeof window !== 'undefined' && (!window.history.state || window.history.state.chatsApp !== 'root')) {
      window.history.replaceState({ chatsApp: 'root' }, '');
    }

    const handlePopState = () => {
      isNavigatingBackRef.current = true;

      // 1. Se algum modal estiver aberto, fecha o modal primeiro
      if (isProfileOpenRef.current) {
        setIsProfileOpen(false);
        setTimeout(() => { isNavigatingBackRef.current = false; }, 50);
        return;
      }
      if (isNewChatModalOpenRef.current) {
        setIsNewChatModalOpen(false);
        setTimeout(() => { isNavigatingBackRef.current = false; }, 50);
        return;
      }
      if (isAIBrainOpenRef.current) {
        setIsAIBrainOpen(false);
        setTimeout(() => { isNavigatingBackRef.current = false; }, 50);
        return;
      }
      if (isArchitectureModalOpenRef.current) {
        setIsArchitectureModalOpen(false);
        setTimeout(() => { isNavigatingBackRef.current = false; }, 50);
        return;
      }
      if (isCallsNoticeOpenRef.current) {
        setIsCallsNoticeOpen(false);
        setTimeout(() => { isNavigatingBackRef.current = false; }, 50);
        return;
      }
      if (isQuickRepliesManagerOpenRef.current) {
        setQuickRepliesManagerState({ isOpen: false });
        setTimeout(() => { isNavigatingBackRef.current = false; }, 50);
        return;
      }

      // 2. Se o painel lateral de CRM estiver aberto no mobile, fecha o CRM
      if (isRightPanelOpenRef.current && isMobile) {
        setIsRightPanelOpen(false);
        setTimeout(() => { isNavigatingBackRef.current = false; }, 50);
        return;
      }

      // 3. Se uma conversa estiver aberta no mobile, volta para a tela inicial com a lista de conversas!
      if (selectedIdRef.current) {
        setSelectedId(null);
        setTimeout(() => { isNavigatingBackRef.current = false; }, 50);
        return;
      }

      // 4. Se estiver em outra aba (Status, Canais, CRM, etc.) no mobile, volta para a lista de Conversas
      if (activeRailTabRef.current !== 'chats' && isMobile) {
        setActiveRailTab('chats');
        setTimeout(() => { isNavigatingBackRef.current = false; }, 50);
        return;
      }

      // 4b. No desktop, sincroniza a aba ativa com a URL (/crm <-> /) ao usar voltar/avançar do navegador
      if (!isMobile) {
        const onCRMUrl = /^\/crm(\/|$)/i.test(window.location.pathname);
        if (onCRMUrl && activeRailTabRef.current !== 'crm') {
          setActiveRailTab('crm');
          setTimeout(() => { isNavigatingBackRef.current = false; }, 50);
          return;
        }
        if (!onCRMUrl && activeRailTabRef.current === 'crm') {
          setActiveRailTab('chats');
          setTimeout(() => { isNavigatingBackRef.current = false; }, 50);
          return;
        }
      }

      // 5. Se já está na tela inicial de conversas no mobile e pressionou voltar do celular:
      // Evita sair acidentalmente da plataforma com confirmação rápida de 2 segundos
      if (isMobile) {
        const now = Date.now();
        if (now - lastBackPressTimeRef.current < 2000) {
          // Segundo toque rápido: permite que o navegador saia
          window.history.back();
        } else {
          lastBackPressTimeRef.current = now;
          // Re-insere o estado base para segurar na plataforma
          window.history.pushState({ chatsApp: 'root' }, '');
          setExitToastVisible(true);
          setTimeout(() => {
            setExitToastVisible(false);
          }, 2000);
        }
      }

      setTimeout(() => { isNavigatingBackRef.current = false; }, 50);
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [isMobile, setSelectedId]);

  // Sincroniza abertura de conversa no mobile empurrando um estado no histórico
  const prevSelectedIdRef = useRef<string | null>(selectedId);
  useEffect(() => {
    if (isMobile) {
      if (selectedId && !prevSelectedIdRef.current) {
        if (!isNavigatingBackRef.current && window.history.state?.chatsApp !== 'chat') {
          window.history.pushState({ chatsApp: 'chat', id: selectedId }, '');
        }
      } else if (selectedId && prevSelectedIdRef.current && selectedId !== prevSelectedIdRef.current) {
        if (!isNavigatingBackRef.current) {
          window.history.replaceState({ chatsApp: 'chat', id: selectedId }, '');
        }
      }
    }
    prevSelectedIdRef.current = selectedId;
  }, [selectedId, isMobile]);

  // Sincroniza abertura do CRM no mobile empurrando estado no histórico
  const prevRightPanelRef = useRef<boolean>(isRightPanelOpen);
  useEffect(() => {
    if (isMobile) {
      if (isRightPanelOpen && !prevRightPanelRef.current) {
        if (!isNavigatingBackRef.current && window.history.state?.chatsApp !== 'crm') {
          window.history.pushState({ chatsApp: 'crm' }, '');
        }
      }
    }
    prevRightPanelRef.current = isRightPanelOpen;
  }, [isRightPanelOpen, isMobile]);

  // Mantém a URL sincronizada com o módulo CRM (/crm) para sobreviver a F5 / refresh
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const currentPath = window.location.pathname;
    const onCRMPath = /^\/crm(\/|$)/i.test(currentPath);
    const shouldBeCRM = activeRailTab === 'crm';
    if (shouldBeCRM && !onCRMPath) {
      const nextUrl = `/crm${window.location.search}${window.location.hash}`;
      const nextState =
        window.history.state && typeof window.history.state === 'object'
          ? { ...window.history.state, chatsApp: 'tab', tab: 'crm' }
          : { chatsApp: 'tab', tab: 'crm' };
      if (isNavigatingBackRef.current) {
        window.history.replaceState(nextState, '', nextUrl);
      } else {
        window.history.pushState(nextState, '', nextUrl);
      }
    } else if (!shouldBeCRM && onCRMPath) {
      const nextUrl = `/${window.location.search}${window.location.hash}`;
      const nextState =
        window.history.state && typeof window.history.state === 'object'
          ? { ...window.history.state, chatsApp: 'root', tab: activeRailTab }
          : { chatsApp: 'root', tab: activeRailTab };
      if (isNavigatingBackRef.current) {
        window.history.replaceState(nextState, '', nextUrl);
      } else {
        window.history.pushState(nextState, '', nextUrl);
      }
    }
  }, [activeRailTab]);

  // Sincroniza abertura de abas laterais (Status, Canais, etc.) no mobile
  const prevRailTabRef = useRef<string>(activeRailTab);
  useEffect(() => {
    if (isMobile) {
      if (activeRailTab !== 'chats' && activeRailTab !== 'crm' && prevRailTabRef.current === 'chats') {
        if (!isNavigatingBackRef.current && window.history.state?.chatsApp !== 'tab') {
          window.history.pushState({ chatsApp: 'tab', tab: activeRailTab }, '');
        }
      }
    }
    prevRailTabRef.current = activeRailTab;
  }, [activeRailTab, isMobile]);

  // Sincroniza abertura de modais no mobile
  useEffect(() => {
    if (isMobile && (isProfileOpen || isNewChatModalOpen || isAIBrainOpen || isArchitectureModalOpen || isCallsNoticeOpen || quickRepliesManagerState.isOpen)) {
      if (!isNavigatingBackRef.current && window.history.state?.chatsApp !== 'modal') {
        window.history.pushState({ chatsApp: 'modal' }, '');
      }
    }
  }, [isMobile, isProfileOpen, isNewChatModalOpen, isAIBrainOpen, isArchitectureModalOpen, isCallsNoticeOpen, quickRepliesManagerState.isOpen]);

  // Ação ao clicar no botão Voltar (<) dentro do cabeçalho da conversa
  const handleBackToConversations = () => {
    if (isMobile && window.history.state?.chatsApp === 'chat') {
      window.history.back();
    } else {
      setSelectedId(null);
    }
  };

  const handleSelectConversation = (id: string) => {
    setSelectedId(id);
    if (inAppNotification?.conversationId === id) {
      setInAppNotification(null);
    }
  };

  const handleToggleCRM = () => {
    setIsRightPanelOpen((prev) => !prev);
  };

  const handleOpenCRMModule = () => {
    setActiveRailTab('crm');
    setSelectedId(null);
    setIsRightPanelOpen(false);
  };

  const handleOpenCRMFunnelSettings = () => {
    setActiveRailTab('crm');
    setSelectedId(null);
    setIsRightPanelOpen(false);
    setCrmSettingsTrigger((prev) => prev + 1);
  };

  const handleOpenConversationFromCRM = (conversationId: string) => {
    setActiveRailTab('chats');
    setIsRightPanelOpen(false);
    handleSelectConversation(conversationId);
  };

  const isCRMAdminForCurrentScope = Boolean(
    crm.isAdminForCurrentPipeline ||
      (currentAccount?.id &&
        currentAccount.id !== 'all' &&
        crm.isAdminForAccount(currentAccount.id))
  );

  return (
    <div
      className={`h-screen h-[100dvh] max-h-[100dvh] w-screen overflow-hidden flex flex-col ${
        darkMode ? 'bg-[#0c1317] text-[#e9edef]' : 'bg-[#d1d7db] text-[#111b21]'
      }`}
    >
      {/* ChatsApp Web Desktop Layout Container */}
      <div
        className={`flex-1 flex overflow-hidden ${
          isMobileMode
            ? 'max-w-md mx-auto my-auto h-[95vh] rounded-3xl shadow-2xl border-4 border-[#222e35] relative w-full'
            : 'w-full h-full flex-row'
        }`}
      >
        {/* ChatsApp Web Left Navigation Rail (Dock bar from desktop screenshot) */}
        {!isMobileMode && (
          <div className="hidden md:flex h-full shrink-0">
            <LeftNavRail
              activeTab={activeRailTab}
              onSelectTab={(tab) => {
                if (tab === 'brain') {
                  setIsAIBrainOpen(true);
                }
                if (tab === 'tools') {
                  setToolsInitialSection('overview');
                  setToolsSectionTrigger((prev) => prev + 1);
                }
                if (tab === 'crm') {
                  setSelectedId(null);
                  setIsRightPanelOpen(false);
                }
                setActiveRailTab(tab);
              }}
              unreadChatsCount={totalUnreadCount}
              onOpenCallsNotice={() => setIsCallsNoticeOpen(true)}
              onOpenAIBrain={() => {
                setIsAIBrainOpen(true);
                setActiveRailTab('brain');
              }}
              isAIActive={isAIActiveGlobal}
              onToggleCRM={handleOpenCRMModule}
              isCRMOpen={activeRailTab === 'crm'}
              darkMode={darkMode}
              userName={user?.name}
              userAvatar={user?.avatarUrl}
              companyName={currentAccount?.name}
              onOpenProfile={() => setIsProfileOpen(true)}
            />
          </div>
        )}

        {activeRailTab === 'crm' ? (
          <CRMView
            darkMode={darkMode}
            isMobile={isMobile}
            currentAccount={currentAccount}
            availableAccounts={availableAccounts}
            pipelines={crm.pipelines}
            selectedPipeline={crm.selectedPipeline}
            stages={crm.stages}
            deals={crm.deals}
            agents={crm.agents}
            channels={crm.channels}
            isLoading={crm.isLoading}
            error={crm.error}
            actionError={crm.actionError}
            pendingDealIds={crm.pendingDealIds}
            isAdminForCurrentPipeline={crm.isAdminForCurrentPipeline}
            onClearActionError={crm.clearActionError}
            onBackToChats={() => setActiveRailTab('chats')}
            onSelectPipeline={crm.selectPipeline}
            onRefresh={crm.refresh}
            onOpenConversation={handleOpenConversationFromCRM}
            searchContactsForAccount={crm.searchContactsForAccount}
            loadAccountCreationContext={crm.loadAccountCreationContext}
            loadConversationsForContact={crm.loadConversationsForContact}
            createDeal={crm.createDeal}
            moveDealStage={crm.moveDealStage}
            updateDeal={crm.updateDeal}
            loadDealDetailsData={crm.loadDealDetailsData}
            addDealNote={crm.addDealNote}
            renamePipeline={crm.renamePipeline}
            updateStageSettings={crm.updateStageSettings}
            reorderStages={crm.reorderStages}
            createStage={crm.createStage}
            openDealByIdInWorkspace={crm.openDealByIdInWorkspace}
            initialOpenSettingsTrigger={crmSettingsTrigger}
            initialOpenDealId={crmInitialOpenDealId}
            onConsumeInitialDealId={() => setCrmInitialOpenDealId(null)}
            messagesByConv={messages}
            conversations={conversations}
            windowSnapshotsByConv={windowSnapshotsByConv}
            windowLoadingByConv={windowLoadingByConv}
            onLoadConversationMessages={loadMessagesForConversation}
            onRefreshWindow={refreshWhatsAppWindow}
            onSendMessage={sendMessage}
          />
        ) : (
          <>
        {/* Left Sidebar: Conversations list / Conexões / Ferramentas / Settings */}
        <div
          className={`${
            isToolsReportsExpanded
              ? 'flex flex-1 min-w-0 h-full'
              : `${
                  selectedId ? (isMobile ? 'hidden' : 'hidden xl:flex') : 'flex'
                } flex-col flex-1 min-w-0 xl:flex-none xl:w-[380px] 2xl:w-[430px] xl:shrink-0 h-full`
          } flex-col`}
        >
          {activeRailTab === 'status' ? (
            <StatusSidebar
              darkMode={darkMode}
              onBackToChats={() => setActiveRailTab('chats')}
              subscriptionStatus={subscriptionStatus}
              onOpenSubscription={handleOpenSubscription}
            />
          ) : activeRailTab === 'connections' || activeRailTab === 'channels' ? (
            <ChannelsSidebar
              darkMode={darkMode}
              onBackToChats={() => {
                setActiveRailTab('chats');
                refreshChannelsCount();
              }}
              onFilterByChannel={(ch) => setSelectedChannel(ch)}
              currentChannelFilter={selectedChannel}
              currentAccount={currentAccount}
              isAIActiveGlobal={isAIActiveGlobal}
              onToggleAIGlobal={handleToggleAIGlobal}
              onOpenBrain={() => setIsAIBrainOpen(true)}
              onReactivateChannelAI={() => reloadSupabaseData()}
              subscriptionStatus={subscriptionStatus}
              onOpenSubscription={handleOpenSubscription}
            />
          ) : activeRailTab === 'tools' ? (
            <ToolsView
              darkMode={darkMode}
              onBackToChats={() => setActiveRailTab('chats')}
              currentAccount={currentAccount}
              onOpenChannels={() => setActiveRailTab('connections')}
              onOpenProfile={() => setIsProfileOpen(true)}
              initialSection={toolsInitialSection}
              initialSectionTrigger={toolsSectionTrigger}
              subscriptionStatus={subscriptionStatus}
              isSubscriptionLoading={isSubscriptionLoading}
              subscriptionError={subscriptionError}
              onRefreshSubscription={refreshSubscriptionStatus}
              onSectionChange={setToolsActiveSection}
            />
          ) : activeRailTab === 'settings' ? (
            <SettingsSidebar
              darkMode={darkMode}
              onToggleDarkMode={() => setDarkMode(!darkMode)}
              onBackToChats={() => setActiveRailTab('chats')}
              onOpenCRM={handleOpenCRMModule}
              onOpenCRMSettings={handleOpenCRMFunnelSettings}
              isCRMAdmin={isCRMAdminForCurrentScope}
              currentAccount={currentAccount}
              user={user}
              availableAccounts={availableAccounts}
              onSwitchAccount={onSwitchAccount}
              onLogout={onLogout}
              onOpenProfile={() => setIsProfileOpen(true)}
              onOpenSubscription={handleOpenSubscription}
              subscriptionStatus={subscriptionStatus}
              onOpenQuickRepliesManager={() => openQuickRepliesManager()}
            />
          ) : isMobile &&
            channelsCount === 0 &&
            !hasDismissedOnboarding &&
            !selectedId &&
            conversations.length === 0 ? (
            <OnboardingScreen
              darkMode={darkMode}
              account={currentAccount}
              user={user}
              onOpenChannels={() => setActiveRailTab('connections')}
              onOpenAIBrain={() => setIsAIBrainOpen(true)}
              onGoToConversations={() => {
                setActiveRailTab('chats');
                setHasDismissedOnboarding(true);
              }}
              onSkipToDashboard={() => {
                setActiveRailTab('chats');
                setHasDismissedOnboarding(true);
              }}
              subscriptionStatus={subscriptionStatus}
              isSubscriptionLoading={isSubscriptionLoading}
              onOpenSubscription={handleOpenSubscription}
            />
          ) : (
            <Sidebar
              conversations={conversations}
              selectedId={selectedId}
              onSelectConversation={handleSelectConversation}
              searchTerm={searchTerm}
              onSearchChange={setSearchTerm}
              selectedFilter={selectedFilter}
              onFilterChange={setSelectedFilter}
              selectedChannel={selectedChannel}
              onChannelChange={setSelectedChannel}
              isMobileMode={isMobile}
              onToggleMobileMode={() => setIsMobileMode(!isMobileMode)}
              darkMode={darkMode}
              onToggleDarkMode={() => setDarkMode(!darkMode)}
              onOpenArchitectureModal={() => setIsArchitectureModalOpen(true)}
              onOpenNewChatModal={() => setIsNewChatModalOpen(true)}
              isConnectedToSupabase={isConnectedToSupabase}
              realtimeLatencyMs={realtimeLatencyMs}
              currentAccount={currentAccount}
              availableAccounts={availableAccounts}
              connectedChannels={connectedChannels}
              onSwitchAccount={onSwitchAccount}
              onLogout={onLogout}
              onOpenSettings={() =>
                setActiveRailTab((activeRailTab as string) === 'settings' ? 'chats' : 'settings')
              }
              isSettingsOpen={(activeRailTab as string) === 'settings'}
              onOpenChannels={() => setActiveRailTab('connections')}
              onOpenProfile={() => setIsProfileOpen(true)}
              onOpenCRM={handleOpenCRMModule}
              onMarkAllAsRead={markAllAsRead}
              onLockApp={() => setIsAppLocked(true)}
              onDeleteConversation={deleteConversation}
              onClearMessages={clearMessages}
              onToggleFavorite={toggleFavorite}
              onToggleArchive={toggleArchive}
              onTogglePin={togglePin}
              onToggleMute={toggleMute}
              onToggleMarkUnread={toggleMarkUnread}
              onUpdateContact={updateContact}
              subscriptionStatus={subscriptionStatus}
              onOpenSubscription={handleOpenSubscription}
              hasMoreConversations={hasMoreConversations}
              isLoadingMoreConversations={isLoadingMoreConversations}
              isSearchingConversations={isSearchingConversations}
              onLoadMoreConversations={loadMoreConversations}
              onSearchRemoteConversations={searchAndFilterConversations}
            />
          )}
        </div>

        {/* Central Area: Chat History & Input */}
        <div
          className={`${
            isToolsReportsExpanded
              ? 'hidden'
              : !selectedId
              ? isMobile
                ? 'hidden'
                : 'hidden xl:flex'
              : 'flex'
          } flex-1 flex flex-col h-full min-w-0`}
        >
          {channelsCount === 0 && !hasDismissedOnboarding && !selectedId ? (
            <OnboardingScreen
              darkMode={darkMode}
              account={currentAccount}
              user={user}
              onOpenChannels={() => setActiveRailTab('connections')}
              onOpenAIBrain={() => setIsAIBrainOpen(true)}
              onGoToConversations={() => {
                setActiveRailTab('chats');
                setHasDismissedOnboarding(true);
              }}
              onSkipToDashboard={() => {
                setActiveRailTab('chats');
                setHasDismissedOnboarding(true);
              }}
              subscriptionStatus={subscriptionStatus}
              isSubscriptionLoading={isSubscriptionLoading}
              onOpenSubscription={handleOpenSubscription}
            />
          ) : (
            <ChatArea
              conversation={selectedConversation}
              messages={currentMessages}
              onSendMessage={(text, contentType, mediaUrl, metadata) => {
                if (selectedConversation) {
                  return sendMessage(selectedConversation.id, text, contentType, mediaUrl, metadata);
                }
              }}
              lastCustomerInteractionAtMs={
                selectedConversation &&
                Object.prototype.hasOwnProperty.call(
                  lastCustomerInteractionByConv,
                  selectedConversation.id
                )
                  ? lastCustomerInteractionByConv[selectedConversation.id]
                  : undefined
              }
              windowSnapshot={
                selectedConversation
                  ? windowSnapshotsByConv[selectedConversation.id]
                  : undefined
              }
              isWindowLoading={
                selectedConversation
                  ? Boolean(windowLoadingByConv[selectedConversation.id])
                  : false
              }
              onToggleRightPanel={handleToggleCRM}
              isRightPanelOpen={isRightPanelOpen}
              onBackToConversations={handleBackToConversations}
              darkMode={darkMode}
              onUpdateStatus={updateConversationStatus}
              isMobileMode={isMobile}
              onClearMessages={clearMessages}
              onDeleteConversation={deleteConversation}
              onDeleteSelectedMessages={deleteSelectedMessages}
              onToggleFavorite={toggleFavorite}
              onToggleArchive={toggleArchive}
              availableTags={allTags}
              onAddTag={(tag) => selectedConversation && addTag(selectedConversation.id, tag)}
              onRemoveTag={(tagId) => selectedConversation && removeTag(selectedConversation.id, tagId)}
              onCreateCustomTag={createCustomTag}
              quickReplies={getQuickRepliesForAccount(selectedConversation?.accountId, true)}
              quickRepliesTotalCount={
                getQuickRepliesForAccount(selectedConversation?.accountId, false).length
              }
              isQuickRepliesLoading={isQuickRepliesLoadingAccount(selectedConversation?.accountId)}
              quickRepliesError={getQuickRepliesErrorAccount(selectedConversation?.accountId)}
              canManageQuickReplies={canManageQuickRepliesAccount(selectedConversation?.accountId)}
              onEnsureQuickRepliesFresh={ensureQuickRepliesFresh}
              onRetryQuickReplies={(accountId) => void refreshAccountQuickReplies(accountId)}
              onOpenQuickRepliesManager={openQuickRepliesManager}
              connectedChannels={connectedChannels}
              hasMoreMessages={
                selectedConversation
                  ? Boolean(hasMoreMessagesByConv[selectedConversation.id])
                  : false
              }
              isLoadingOlderMessages={
                selectedConversation
                  ? Boolean(loadingMoreMessagesByConv[selectedConversation.id])
                  : false
              }
              onLoadOlderMessages={
                selectedConversation
                  ? () => void loadOlderMessages(selectedConversation.id)
                  : undefined
              }
            />
          )}
        </div>

        {/* Right Panel: CRM, Coexistence Mode, AI Controls */}
        {selectedConversation && isRightPanelOpen && (
          <div
            className={`${
              isMobile
                ? 'absolute inset-0 z-50 bg-[#111b21] flex flex-col'
                : 'w-full xl:w-[360px] 2xl:w-[400px] shrink-0 h-full border-l z-30'
            }`}
          >
            <RightPanel
              contact={selectedConversation.contact}
              conversationId={selectedConversation.id}
              channelId={selectedConversation.channelId}
              channelName={selectedConversation.channelName}
              connectedChannels={connectedChannels}
              onClose={() => setIsRightPanelOpen(false)}
              onUpdateAIStatus={(aiStatus) =>
                updateConversationStatus(selectedConversation.id, aiStatus === 'active' ? 'ai' : 'human')
              }
              onToggleCoexistence={() => {}}
              onUpdateDealStage={(stage) => updateCRMStage(selectedConversation.id, stage)}
              onUpdateDealValue={() => {}}
              onAddTag={(tag) => addTag(selectedConversation.id, tag)}
              onRemoveTag={(tagId) => removeTag(selectedConversation.id, tagId)}
              onAddNote={(noteText) => addNote(selectedConversation.id, noteText)}
              availableTags={allTags}
              onCreateCustomTag={createCustomTag}
              darkMode={darkMode}
              onUpdateContactName={(newName) => updateContact(selectedConversation.id, { name: newName })}
              leadAdReferral={leadAdReferral}
              crmContext={rightPanelCRMContext}
              crmSyncState={rightPanelCRMSyncState}
              crmError={rightPanelCRMError}
              onRetryCRMSync={() => setRightPanelCRMRetryCount((prev) => prev + 1)}
              onMoveCRMDealStage={handleMoveCRMDealStageFromPanel}
              onUpdateCRMDealValue={handleUpdateCRMDealValueFromPanel}
              linkedOpenDeal={
                rightPanelLinkedDeal
                  ? {
                      id: rightPanelLinkedDeal.id,
                      title: rightPanelLinkedDeal.title,
                      dealValue: rightPanelLinkedDeal.dealValue,
                    }
                  : null
              }
              onCreateDealFromChat={() => {
                const resolvedAccountId =
                  selectedConversation.accountId ||
                  selectedConversation.contact.accountId ||
                  (currentAccount?.id !== 'all' ? currentAccount?.id : undefined);
                setChatDealModalState({
                  isOpen: true,
                  draft: {
                    accountId: resolvedAccountId,
                    contactId: selectedConversation.contact.id,
                    contactName: selectedConversation.contact.name,
                    channelId: selectedConversation.channelId || selectedConversation.contact.channelId,
                    conversationId: selectedConversation.id,
                    title: `Oportunidade — ${selectedConversation.contact.name}`,
                  },
                });
              }}
              onOpenExistingDealInCRM={(dealId) => {
                setCrmInitialOpenDealId(dealId);
                handleOpenCRMModule();
              }}
            />
          </div>
        )}
          </>
        )}
      </div>

      {/* Architecture & DDL Modal */}
      <ArchitectureModal
        isOpen={isArchitectureModalOpen}
        onClose={() => setIsArchitectureModalOpen(false)}
        darkMode={darkMode}
      />

      {/* New Chat & Webhook Simulator Modal */}
      <NewChatModal
        isOpen={isNewChatModalOpen}
        onClose={() => setIsNewChatModalOpen(false)}
        onSimulateIncoming={(data) => {
          simulateWebhookIncoming({
            channel: data.channel,
            senderName: data.name,
            senderPhoneOrUser: data.phone || '+55 11 99999-9999',
            messageText: data.messageText,
          });
        }}
        onStartNewChat={startNewConversation}
        connectedChannels={connectedChannels}
        existingConversations={conversations}
        currentAccountId={currentAccount?.id}
        allowedAccountIds={authorizedAccountIds}
        darkMode={darkMode}
      />

      {/* Calls Notice Warning Modal */}
      <CallsNoticeModal
        isOpen={isCallsNoticeOpen}
        onClose={() => setIsCallsNoticeOpen(false)}
        darkMode={darkMode}
      />

      {/* AI Brain & Knowledge Base Modal */}
      <AIBrainModal
        isOpen={isAIBrainOpen}
        onClose={() => {
          setIsAIBrainOpen(false);
          if (activeRailTab === 'brain') {
            setActiveRailTab('chats');
          }
        }}
        darkMode={darkMode}
        account={currentAccount}
        isAIActiveGlobal={isAIActiveGlobal}
        onToggleAIGlobal={handleToggleAIGlobal}
        onOpenConnections={() => {
          setIsAIBrainOpen(false);
          setActiveRailTab('connections');
        }}
      />

      {/* WhatsApp Business Profile Screen (Screenshot Replica) */}
      {isProfileOpen && (
        <ProfileScreen
          darkMode={darkMode}
          onClose={() => setIsProfileOpen(false)}
          user={user}
        />
      )}

      {/* WhatsApp Web App Lock Modal */}
      <AppLockModal
        isOpen={isAppLocked}
        onUnlock={() => setIsAppLocked(false)}
        onLogout={onLogout}
        darkMode={darkMode}
      />

      {/* Gerenciador de Respostas Rápidas (Ferramentas Comerciais) */}
      <QuickRepliesManagerModal
        isOpen={quickRepliesManagerState.isOpen}
        onClose={() => setQuickRepliesManagerState({ isOpen: false })}
        darkMode={darkMode}
        currentAccount={currentAccount}
        availableAccounts={availableAccounts}
        initialAccountId={quickRepliesManagerState.accountId}
        initialStartCreate={quickRepliesManagerState.startCreate}
        ensureFreshForAccount={ensureQuickRepliesFresh}
        refreshAccountQuickReplies={refreshAccountQuickReplies}
        getQuickRepliesForAccount={getQuickRepliesForAccount}
        isLoadingAccount={isQuickRepliesLoadingAccount}
        getErrorForAccount={getQuickRepliesErrorAccount}
        canManageAccount={canManageQuickRepliesAccount}
        onCreateQuickReply={createQuickReply}
        onUpdateQuickReply={updateQuickReply}
        onToggleQuickReplyActive={toggleQuickReplyActive}
        onDeleteQuickReply={deleteQuickReply}
      />

      {/* Modal de criação de oportunidade a partir do painel da conversa (RightPanel) */}
      <CRMDealModal
        isOpen={chatDealModalState.isOpen}
        darkMode={darkMode}
        currentAccountId={currentAccount?.id || ''}
        availableAccounts={availableAccounts}
        draft={chatDealModalState.draft}
        onClose={() => setChatDealModalState({ isOpen: false, draft: null })}
        searchContactsForAccount={crm.searchContactsForAccount}
        loadAccountCreationContext={crm.loadAccountCreationContext}
        loadConversationsForContact={crm.loadConversationsForContact}
        createDeal={crm.createDeal}
        onOpenExistingDeal={(existingDeal) => {
          setChatDealModalState({ isOpen: false, draft: null });
          setCrmInitialOpenDealId(existingDeal.id);
          handleOpenCRMModule();
        }}
        onDealCreated={(createdDeal) => {
          setRightPanelCRMContext((prev) => {
            if (!prev || prev.contactId !== createdDeal.contactId) return prev;
            const merged = prev.deals.some((d) => d.id === createdDeal.id)
              ? prev.deals.map((d) => (d.id === createdDeal.id ? createdDeal : d))
              : [createdDeal, ...prev.deals];
            return {
              ...prev,
              deals: sortContactDealsForPanel(merged, prev.conversationId, prev.pipelines),
            };
          });
          setRightPanelCRMSyncState('synced');
        }}
      />

      {/* Floating In-App New Message Notification Popup (Posicionado na parte inferior sem bloquear a barra de digitação) */}
      {inAppNotification && (
        <div
          id="in-app-notification-popup"
          className="fixed bottom-24 right-4 sm:right-6 z-40 max-w-sm sm:max-w-md w-full animate-in fade-in slide-in-from-bottom-5 duration-200 select-none shadow-2xl drop-shadow-2xl"
        >
          <div
            onClick={() => {
              if (inAppNotification.conversationId) {
                handleSelectConversation(inAppNotification.conversationId);
                setInAppNotification(null);
              }
            }}
            className={`p-3.5 rounded-2xl border flex items-start gap-3 cursor-pointer transition-all hover:scale-[1.02] ${
              darkMode
                ? 'bg-[#202c33] border-[#00a884]/40 text-[#e9edef] shadow-[#00000080]'
                : 'bg-white border-[#00a884]/30 text-[#111b21] shadow-xl'
            }`}
          >
            {/* Avatar / Icon */}
            <div className="relative shrink-0">
              <img
                src={inAppNotification.icon || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120'}
                alt={inAppNotification.title}
                className="w-11 h-11 rounded-full object-cover ring-2 ring-[#00a884]/50"
              />
              <div className="absolute -bottom-1 -right-1 p-1 rounded-full bg-[#25d366] text-white shadow-xs">
                <MessageSquare className="w-2.5 h-2.5" />
              </div>
            </div>

            {/* Notification Text */}
            <div className="flex-1 min-w-0 pr-1">
              <div className="flex items-center justify-between gap-1 mb-0.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-bold text-sm truncate text-[#00a884]">
                    {inAppNotification.title}
                  </span>
                  <span className="w-1.5 h-1.5 rounded-full bg-[#25d366] animate-ping shrink-0" />
                </div>
                <span className="text-[10px] text-[#8696a0] shrink-0 font-medium">Agora</span>
              </div>
              <p
                className={`text-xs line-clamp-2 leading-relaxed ${
                  darkMode ? 'text-[#d1d7db]' : 'text-[#3b4a54]'
                }`}
              >
                {inAppNotification.body || 'Nova mensagem recebida'}
              </p>
              <div className="mt-1 flex items-center gap-1 text-[11px] text-[#53bdeb] font-semibold">
                <ExternalLink className="w-3 h-3" />
                <span>Clique para abrir conversa</span>
              </div>
            </div>

            {/* Close Button */}
            <button
              type="button"
              id="btn-close-notification-popup"
              onClick={(e) => {
                e.stopPropagation();
                setInAppNotification(null);
              }}
              className={`p-1 rounded-full transition-colors shrink-0 cursor-pointer ${
                darkMode ? 'hover:bg-white/10 text-[#8696a0]' : 'hover:bg-black/5 text-[#54656f]'
              }`}
              title="Fechar notificação"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Mobile Fixed Bottom Navigation Bar (WhatsApp Business Style com 4 Destinos) */}
      {showBottomNav && !selectedId && (
        <BottomNavBar
          activeTab={
            activeRailTab === 'connections' || activeRailTab === 'channels'
              ? 'connections'
              : activeRailTab === 'brain'
              ? 'brain'
              : activeRailTab === 'tools'
              ? 'tools'
              : 'chats'
          }
          onSelectTab={(tab) => {
            if (tab === 'brain') {
              setIsAIBrainOpen(true);
              setActiveRailTab('brain');
            } else {
              if (tab === 'tools') {
                setToolsInitialSection('overview');
                setToolsSectionTrigger((prev) => prev + 1);
              }
              setActiveRailTab(tab);
            }
          }}
          unreadChatsCount={totalUnreadCount}
          connectedChannelsCount={connectedChannels.length}
          isAIActiveGlobal={isAIActiveGlobal}
          darkMode={darkMode}
        />
      )}

      {/* Toast de Confirmação para Sair no Mobile */}
      {exitToastVisible && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2 bg-[#202c33] text-[#e9edef] text-xs font-medium rounded-full shadow-2xl border border-[#313d45] flex items-center gap-2 animate-in fade-in duration-200 pointer-events-none select-none">
          <span>Pressione voltar novamente para sair do ChatsApp</span>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
