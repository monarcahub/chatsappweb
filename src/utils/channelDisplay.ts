import { ChannelType, Conversation, Contact } from '../types';

export interface ChannelSummary {
  id?: string;
  account_id?: string;
  accountId?: string;
  name?: string;
  type?: ChannelType;
  is_active?: boolean;
  /** Metadados sanitizados de provedor (sem tokens/credenciais). */
  api_type?: string | null;
  api_type_camel?: string | null;
  provider?: string | null;
  instance_name?: string | null;
  instance_name_camel?: string | null;
  coexistence_enabled?: boolean | string | null;
  coexistence_enabled_camel?: boolean | string | null;
  phone_number_id?: string | null;
  phone_number_id_camel?: string | null;
  waba_id?: string | null;
  waba_id_camel?: string | null;
  config?: Record<string, any>;
}

export interface ResolvedConversationChannelInfo {
  channelType: ChannelType;
  displayName: string;
  platformLabel: string;
  hasCustomName: boolean;
  identifier?: string;
  matchedChannel?: ChannelSummary | null;
}

export function getDefaultChannelTypeLabel(type?: ChannelType): string {
  switch (type) {
    case 'telegram':
      return 'Telegram';
    case 'instagram':
      return 'Instagram Direct';
    case 'webchat':
      return 'Chat do Site';
    case 'whatsapp':
    default:
      return 'WhatsApp';
  }
}

export function getChannelPlatformLabel(
  type?: ChannelType,
  channel?: ChannelSummary | null
): string {
  switch (type) {
    case 'telegram':
      return 'Telegram';
    case 'instagram':
      return 'Instagram Direct';
    case 'webchat':
      return 'Chat do Site';
    case 'whatsapp':
    default: {
      const apiType = String(channel?.config?.api_type || '').toLowerCase();
      if (apiType === 'monarcahub_standard' || apiType === 'evolution_qr') {
        return 'WhatsApp Padrão';
      }
      return 'WhatsApp Oficial';
    }
  }
}

export function getSafeChannelIdentifier(
  channel?: ChannelSummary | null,
  fallbackType?: ChannelType
): string | undefined {
  if (!channel?.config) return undefined;
  const cfg = channel.config;
  const type = channel.type || fallbackType || 'whatsapp';

  if (type === 'whatsapp') {
    const rawPhone =
      cfg.phone || cfg.phoneNumber || cfg.phone_number || cfg.waba_phone;
    return typeof rawPhone === 'string' && rawPhone.trim()
      ? rawPhone.trim()
      : undefined;
  }

  if (type === 'instagram') {
    const username = cfg.username;
    return typeof username === 'string' && username.trim()
      ? username.trim()
      : undefined;
  }

  if (type === 'telegram') {
    const botUsername = cfg.bot_username;
    return typeof botUsername === 'string' && botUsername.trim()
      ? botUsername.trim()
      : undefined;
  }

  if (type === 'webchat') {
    const domain = cfg.domain;
    return typeof domain === 'string' && domain.trim()
      ? domain.trim()
      : undefined;
  }

  return undefined;
}

export function resolveConversationChannelInfo(
  source: {
    channelId?: string;
    channelName?: string;
    contact?: Partial<Contact>;
  } | Conversation,
  connectedChannels: ChannelSummary[] = []
): ResolvedConversationChannelInfo {
  const convChannelId =
    typeof source.channelId === 'string' ? source.channelId.trim() : '';
  const contactChannelId =
    typeof source.contact?.channelId === 'string'
      ? source.contact.channelId.trim()
      : '';

  const matchedById =
    (convChannelId
      ? connectedChannels.find((ch) => ch?.id && ch.id === convChannelId)
      : undefined) ||
    (contactChannelId
      ? connectedChannels.find((ch) => ch?.id && ch.id === contactChannelId)
      : undefined);

  const matchedByName =
    matchedById ||
    (convChannelId
      ? connectedChannels.find((ch) => ch?.name && ch.name === convChannelId)
      : undefined) ||
    (contactChannelId
      ? connectedChannels.find((ch) => ch?.name && ch.name === contactChannelId)
      : undefined);

  const matchedChannel = matchedById || matchedByName || null;

  const channelType: ChannelType =
    matchedChannel?.type || source.contact?.channel || 'whatsapp';

  const rawResolvedName =
    (typeof matchedChannel?.name === 'string' ? matchedChannel.name.trim() : '') ||
    (typeof source.channelName === 'string' ? source.channelName.trim() : '') ||
    (typeof source.contact?.channelName === 'string'
      ? source.contact.channelName.trim()
      : '');

  const fallbackLabel = getDefaultChannelTypeLabel(channelType);
  const displayName = rawResolvedName || fallbackLabel;
  const platformLabel = getChannelPlatformLabel(channelType, matchedChannel);
  const identifier = getSafeChannelIdentifier(matchedChannel, channelType);

  return {
    channelType,
    displayName,
    platformLabel,
    hasCustomName: Boolean(rawResolvedName),
    identifier,
    matchedChannel,
  };
}
