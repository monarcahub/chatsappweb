export type ChannelType = 'whatsapp' | 'instagram' | 'webchat' | 'telegram';

export type ChannelName = 'whatsapp_principal' | 'instagram_comercial' | 'chat_site' | string;

// Definição da Empresa / Tenant (Multi-Tenancy)
export interface Account {
  id: string;
  name: string;
  slug: string;
  segment?: string;
  whatsappPhone?: string;
  phone?: string;
  email?: string;
  plan?: string;
  logoUrl?: string;
  createdAt?: string;
  description?: string;
  address?: string;
  coverageArea?: string;
  locationNotes?: string;
  website?: string;
  extraWebsites?: string[];
  bannerUrl?: string;
  businessHours?: Record<string, { enabled: boolean; open: string; close: string }>;
}

// Perfil do Atendente / Usuário Logado
export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'agent' | 'supervisor';
  avatarUrl?: string;
  accountId: string;
  accountName: string;
  commercialName?: string;
  description?: string;
  address?: string;
  coverageArea?: string;
  locationNotes?: string;
  category?: string;
  website?: string;
  phone?: string;
  role_title?: string;
  bio?: string;
  username?: string;
  bannerUrl?: string;
  mood?: string;
}

export interface Channel {
  id: string;
  accountId?: string;
  name: ChannelName;
  type: ChannelType;
  config?: Record<string, any>;
  isActive?: boolean;
}

// CRÍTICO: Indica se a IA está respondendo, se o atendente assumiu ou se a conversa foi finalizada
export type ConversationStatus = 'ai' | 'human' | 'closed';

// Compatibilidade de status de IA
export type AIStatus = 'active' | 'inactive' | 'paused' | 'human_takeover' | ConversationStatus;

// Funil de Vendas do CRM Integrado
export type CRMStage = 'novo_lead' | 'qualificado' | 'agendado' | 'ganho' | 'perdido';

// Tipos de remetente do sistema
export type MessageSenderType =
  | 'contact' // Mensagem enviada pelo cliente (via WhatsApp, Insta ou Site)
  | 'ai' // Mensagem gerada pela Inteligência Artificial
  | 'agent' // Mensagem enviada pelo atendente humano
  | 'system' // Mensagem de sistema (ex: "Atendente assumiu a conversa")
  // Aliases para compatibilidade legada
  | 'customer'
  | 'bot'
  | 'coexistence_mobile';

export type MessageStatus = 'pending' | 'sent' | 'delivered' | 'read' | 'failed';

export type MessageContentType = 'text' | 'audio' | 'image' | 'video' | 'document' | 'template' | 'sticker' | 'gif';

export interface Tag {
  id: string;
  name: string;
  color: string; // hex ou classe tailwind
  textColor?: string;
}

export interface CRMData {
  dealStage: CRMStage | 'lead' | 'contacted' | 'proposal' | 'negotiation' | 'won' | 'lost';
  dealValue?: number;
  assignedAgent?: string;
  notes: Array<{
    id: string;
    text: string;
    createdAt: string;
    author: string;
  }>;
  customFields?: Record<string, string>;
}

export interface Contact {
  id: string;
  accountId?: string;
  name: string;
  phone?: string;
  email?: string;
  instagram_username?: string;
  instagramUsername?: string;
  avatarUrl: string;
  avatarUpdatedAt?: string;
  channel: ChannelType;
  channelId: string;
  channelName?: string;
  coexistenceEnabled: boolean;
  aiStatus: AIStatus;
  status?: ConversationStatus;
  crm: CRMData;
  tags: Tag[];
  createdAt?: string;
}

export interface MetaReferralWelcomeButton {
  type?: string;
  url?: string;
}

export interface MetaReferralWelcomeMessage {
  text?: string;
  button?: MetaReferralWelcomeButton;
}

export interface MetaReferral {
  source_type?: string;
  source_id?: string;
  source_url?: string;
  headline?: string;
  body?: string;
  media_type?: string;
  video_url?: string;
  image_url?: string;
  thumbnail_url?: string;
  ctwa_clid?: string;
  welcome_message?: MetaReferralWelcomeMessage;
  [key: string]: any;
}

export interface SanitizedMetaAdReferral {
  sourceType: 'ad';
  sourceId?: string;
  sourceUrl?: string;
  headline?: string;
  body?: string;
  mediaType?: 'image' | 'video' | 'other';
  mediaTypeLabel?: 'Imagem' | 'Vídeo';
  thumbnailUrl?: string;
  videoUrl?: string;
}

export interface Message {
  id: string;
  accountId?: string;
  conversationId: string;
  senderType: MessageSenderType;
  sender_type?: string;
  senderName?: string;
  contentType: MessageContentType;
  content: string;
  mediaUrl?: string;
  mediaDuration?: string; // para áudio ex: "0:06"
  createdAt?: string; // ISO UTC (timestamptz)
  timestamp: string; // Formatado para exibição rápida no fuso de Brasília
  status: MessageStatus;
  reaction?: string;
  isStarred?: boolean;
  metadata?: {
    metaMessageId?: string;
    coexistenceSource?: 'mobile_app' | 'cloud_api';
    tokensUsed?: number;
    quickReplies?: string[];
    channel?: ChannelType;
    referral?: MetaReferral;
    [key: string]: any;
  };
}

export interface Conversation {
  id: string;
  accountId?: string;
  contactId?: string;
  channelId?: string;
  channelName?: string;
  contact: Contact;
  // CRÍTICO: 'ai' = IA respondendo | 'human' = Atendente assumiu | 'closed' = Conversa finalizada
  status: ConversationStatus;
  crmStage?: CRMStage;
  notes?: string;
  tags?: string[];
  lastMessage: {
    text: string;
    timestamp: string;
    senderType: MessageSenderType;
    status: MessageStatus;
    contentType: MessageContentType;
    mediaDuration?: string;
  };
  unreadCount: number;
  isPinned: boolean;
  isArchived: boolean;
  isFavorite: boolean;
  isMuted?: boolean;
  isGroup: boolean;
  updatedAt: string;
  lastMessageAt?: string;
}

export type SubscriptionStatusType =
  | 'trialing'
  | 'active'
  | 'past_due'
  | 'suspended'
  | 'canceled'
  | 'expired';

export type ToolsSection = 'overview' | 'reports' | 'subscription' | 'billing' | 'addons';

export interface AccountSubscriptionStatus {
  accountId: string;
  hasSubscription: boolean;
  planId: string | null;
  planName: string;
  status: SubscriptionStatusType | string;
  isTrial: boolean;
  isLegacy: boolean;
  isExpired: boolean;
  trialStartedAt: string | null;
  trialEndsAt: string | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  daysRemaining: number | null;
  aiQuota: number | null;
  aiConfirmed: number;
  aiPending: number;
  aiConsumed: number;
  aiActiveReservations: number;
  aiEffectiveConsumed: number;
  aiRemaining: number | null;
  isQuotaExhausted: boolean;
  maxActiveChannels: number | null;
  activeChannelsCount: number;
  allowChannelReplacement: boolean;
  humanAttendancePreserved: boolean;
  rawRpcKeys?: string[];
}

export type AIScheduleScope = 'global' | 'channel';

export type AIScheduleMode = 'active_window' | 'paused_window';

export interface AIScheduleRule {
  id: string;
  account_id: string;
  channel_id: string | null;
  scope: AIScheduleScope;
  name: string;
  mode: AIScheduleMode;
  days_of_week: number[];
  start_time: string;
  end_time: string;
  timezone: string;
  is_enabled: boolean;
  last_slot_key?: string | null;
  last_applied_state?: boolean | null;
  last_executed_at?: string | null;
  created_by?: string | null;
  created_at?: string;
  updated_at?: string;
}

export type AccountUserRole = 'admin' | 'owner' | 'supervisor' | 'agent';

export interface QuickReply {
  id: string;
  accountId: string;
  name: string;
  shortcut: string;
  content: string;
  isActive: boolean;
  createdBy?: string | null;
  updatedBy?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export type CRMStageType = 'open' | 'won' | 'lost';
export type CRMDealStatus = 'open' | 'won' | 'lost';
export type CRMPeriodFilter = 'all' | 'today' | '7d' | '30d' | 'month';

export interface CRMPipeline {
  id: string;
  accountId: string;
  name: string;
  isDefault: boolean;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CRMStageItem {
  id: string;
  accountId: string;
  pipelineId: string;
  name: string;
  color: string;
  position: number;
  stageType: CRMStageType;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CRMContactSummary {
  id: string;
  accountId: string;
  name: string;
  phone?: string;
  email?: string;
  instagramUsername?: string;
  avatarUrl?: string;
}

export interface CRMCustomerMessagePreview {
  text: string;
  contentType?: MessageContentType;
  createdAt: string;
}

export interface CRMDeal {
  id: string;
  accountId: string;
  pipelineId: string;
  stageId: string;
  contactId: string;
  channelId?: string | null;
  conversationId?: string | null;
  title: string;
  dealValue: number;
  currency: string;
  status: CRMDealStatus;
  position: number;
  assignedAgentId?: string | null;
  assignedAgentName?: string | null;
  expectedCloseDate?: string | null;
  lossReason?: string | null;
  closedAt?: string | null;
  createdBy?: string | null;
  createdAt?: string;
  updatedAt?: string;
  contact?: CRMContactSummary | null;
  channelName?: string | null;
  channelType?: ChannelType | null;
  conversationStatus?: ConversationStatus | null;
  lastCustomerMessage?: CRMCustomerMessagePreview | null;
}

export interface CRMActivity {
  id: string;
  accountId: string;
  dealId: string;
  contactId?: string | null;
  activityType: string;
  description: string;
  createdBy?: string | null;
  authorName?: string | null;
  createdAt: string;
}

export interface CRMStageHistoryItem {
  id: string;
  accountId: string;
  dealId: string;
  fromStageId?: string | null;
  toStageId: string;
  fromStageName?: string | null;
  toStageName?: string | null;
  changedBy?: string | null;
  changedByName?: string | null;
  createdAt: string;
}

export interface CRMAgentOption {
  id: string;
  userId?: string | null;
  accountId: string;
  name: string;
  email?: string;
  role: AccountUserRole;
}

export interface CRMConversationOption {
  id: string;
  accountId: string;
  contactId: string;
  channelId?: string | null;
  channelName?: string | null;
  channelType?: ChannelType | null;
  status?: ConversationStatus;
  lastMessageAt?: string;
}

export interface CRMKpiMetrics {
  openCount: number;
  openValue: number;
  wonCount: number;
  wonValue: number;
  lostCount: number;
  lostValue: number;
  closedCount: number;
  conversionRate: number | null;
}

export interface CRMFilters {
  search: string;
  stageOrStatus: string; // 'all' | 'status:open' | 'status:won' | 'status:lost' | 'stage:<id>'
  assignedAgentId: string; // 'all' | '<id>'
  channelId: string; // 'all' | '<id>'
  period: CRMPeriodFilter;
}

export interface CRMCreateDealDraft {
  accountId?: string;
  contactId?: string;
  contactName?: string;
  channelId?: string;
  conversationId?: string;
  pipelineId?: string;
  stageId?: string;
  title?: string;
}

export type CRMRightPanelSyncState =
  | 'idle'
  | 'loading'
  | 'synced'
  | 'saving'
  | 'dirty'
  | 'error'
  | 'legacy';

export interface ContactCRMContext {
  accountId: string;
  contactId: string;
  conversationId?: string | null;
  hasCRMConfigured: boolean;
  pipelines: CRMPipeline[];
  stages: CRMStageItem[];
  deals: CRMDeal[];
}
