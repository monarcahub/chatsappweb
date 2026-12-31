import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  Account,
  AccountUserRole,
  AuthUser,
  ChannelType,
  ContactCRMContext,
  CRMActivity,
  CRMAgentOption,
  CRMContactSummary,
  CRMConversationOption,
  CRMCustomerMessagePreview,
  CRMDeal,
  CRMPipeline,
  CRMStageHistoryItem,
  CRMStageItem,
  CRMStageType,
} from '../types';
import { supabase, isSupabaseConfigured, ensureSupabaseConfig } from '../lib/supabase';
import {
  applyOptimisticDealMove,
  buildDealInsertPayload,
  buildDealUpdatePayload,
  computeNextStageDealPosition,
  formatCRMMessagePreviewText,
  formatSupabaseDealError,
  isCustomerOriginMessageRow,
  isValidAuthorizedAccountId,
  sortContactDealsForPanel,
  sortDealsInStage,
  sortStagesByPosition,
} from '../utils/crmHelpers';
import { ChannelSummary, resolveConversationChannelInfo } from '../utils/channelDisplay';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEALS_PAGE_SIZE = 1000;

export interface CreateDealPayload {
  accountId: string;
  pipelineId: string;
  stageId: string;
  contactId: string;
  title: string;
  dealValue: number;
  channelId?: string | null;
  conversationId?: string | null;
  assignedAgentId?: string | null;
  assignedAgentName?: string | null;
  expectedCloseDate?: string | null;
}

export interface CreateDealResult {
  success: boolean;
  deal?: CRMDeal;
  existingDeal?: CRMDeal;
  error?: string;
}

export interface UpdateDealPayload {
  title?: string;
  dealValue?: number;
  assignedAgentId?: string | null;
  assignedAgentName?: string | null;
  expectedCloseDate?: string | null;
  lossReason?: string | null;
}

export interface MoveDealOptions {
  targetIndex?: number;
  lossReason?: string | null;
  dealValue?: number;
  dealContext?: CRMDeal;
  targetStageContext?: CRMStageItem;
}

export interface CRMActionResult {
  success: boolean;
  deal?: CRMDeal;
  error?: string;
}

function mapPipelineRow(row: any): CRMPipeline {
  return {
    id: String(row.id),
    accountId: String(row.account_id),
    name: String(row.name || 'Funil de Vendas'),
    isDefault: Boolean(row.is_default),
    isActive: row.is_active !== false,
    createdAt: row.created_at ?? undefined,
    updatedAt: row.updated_at ?? undefined,
  };
}

function mapStageRow(row: any): CRMStageItem {
  const rawType = String(row.stage_type || 'open').toLowerCase();
  const stageType: CRMStageType =
    rawType === 'won' ? 'won' : rawType === 'lost' ? 'lost' : 'open';
  return {
    id: String(row.id),
    accountId: String(row.account_id),
    pipelineId: String(row.pipeline_id),
    name: String(row.name || 'Etapa'),
    color: String(row.color || '#00a884'),
    position: Number.isFinite(Number(row.position)) ? Number(row.position) : 0,
    stageType,
    isActive: row.is_active !== false,
    createdAt: row.created_at ?? undefined,
    updatedAt: row.updated_at ?? undefined,
  };
}

function mapDealRow(row: any): CRMDeal {
  const rawStatus = String(row.status || 'open').toLowerCase();
  const status: CRMDeal['status'] =
    rawStatus === 'won' ? 'won' : rawStatus === 'lost' ? 'lost' : 'open';
  const parsedValue =
    typeof row.deal_value === 'number'
      ? row.deal_value
      : parseFloat(String(row.deal_value ?? '0'));
  return {
    id: String(row.id),
    accountId: String(row.account_id),
    pipelineId: String(row.pipeline_id),
    stageId: String(row.stage_id),
    contactId: String(row.contact_id),
    channelId: row.channel_id ? String(row.channel_id) : null,
    conversationId: row.conversation_id ? String(row.conversation_id) : null,
    title: String(row.title || ''),
    dealValue: Number.isFinite(parsedValue) ? parsedValue : 0,
    currency: String(row.currency || 'BRL'),
    status,
    position: Number.isFinite(Number(row.position)) ? Number(row.position) : 0,
    assignedAgentId: row.assigned_agent_id ? String(row.assigned_agent_id) : null,
    assignedAgentName: row.assigned_agent_name ? String(row.assigned_agent_name) : null,
    expectedCloseDate: row.expected_close_date ? String(row.expected_close_date) : null,
    lossReason: row.loss_reason ? String(row.loss_reason) : null,
    closedAt: row.closed_at ? String(row.closed_at) : null,
    createdBy: row.created_by ? String(row.created_by) : null,
    createdAt: row.created_at ?? undefined,
    updatedAt: row.updated_at ?? undefined,
  };
}

function mapActivityRow(row: any): CRMActivity {
  return {
    id: String(row.id),
    accountId: String(row.account_id),
    dealId: String(row.deal_id),
    contactId: row.contact_id ? String(row.contact_id) : null,
    activityType: String(row.activity_type || 'whatsapp_note'),
    description: String(row.description ?? row.content ?? row.notes ?? row.title ?? ''),
    createdBy: row.created_by ? String(row.created_by) : null,
    authorName: row.created_by_name ?? row.author_name ?? null,
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

function mapStageHistoryRow(
  row: any,
  stagesById: Map<string, CRMStageItem>
): CRMStageHistoryItem {
  const fromId = row.from_stage_id ?? row.previous_stage_id ?? null;
  const toId = String(row.to_stage_id ?? row.new_stage_id ?? '');
  return {
    id: String(row.id),
    accountId: String(row.account_id),
    dealId: String(row.deal_id),
    fromStageId: fromId ? String(fromId) : null,
    toStageId: toId,
    fromStageName:
      row.from_stage_name ?? (fromId ? stagesById.get(String(fromId))?.name ?? null : null),
    toStageName:
      row.to_stage_name ?? (toId ? stagesById.get(toId)?.name ?? null : null),
    changedBy: row.changed_by ?? row.created_by ?? row.user_id ?? null,
    changedByName: row.changed_by_name ?? null,
    createdAt: String(row.created_at ?? row.changed_at ?? new Date().toISOString()),
  };
}

export function useCRM({
  currentAccountId,
  user,
  availableAccounts,
  connectedChannels = [],
  enabled = true,
}: {
  currentAccountId: string;
  user: AuthUser | null;
  availableAccounts: Account[];
  connectedChannels?: ChannelSummary[];
  enabled?: boolean;
}) {
  const [pipelines, setPipelines] = useState<CRMPipeline[]>([]);
  const [selectedPipelineId, setSelectedPipelineId] = useState<string>('');
  const [stages, setStages] = useState<CRMStageItem[]>([]);
  const [deals, setDeals] = useState<CRMDeal[]>([]);
  const [agents, setAgents] = useState<CRMAgentOption[]>([]);
  const [channels, setChannels] = useState<ChannelSummary[]>([]);
  const [rolesByAccount, setRolesByAccount] = useState<Record<string, AccountUserRole>>({});
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingDealIds, setPendingDealIds] = useState<Set<string>>(new Set());
  const [syncVersion, setSyncVersion] = useState<number>(0);

  const pendingDealIdsRef = useRef<Set<string>>(new Set());
  const dealsRef = useRef<CRMDeal[]>(deals);
  dealsRef.current = deals;
  const stagesRef = useRef<CRMStageItem[]>(stages);
  stagesRef.current = stages;
  const selectedPipelineIdRef = useRef<string>(selectedPipelineId);
  selectedPipelineIdRef.current = selectedPipelineId;
  const epochRef = useRef<number>(0);
  const realtimeReloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const connectedChannelsRef = useRef<ChannelSummary[]>(connectedChannels);
  connectedChannelsRef.current = connectedChannels;

  const bumpSyncVersion = useCallback(() => {
    setSyncVersion((prev) => prev + 1);
  }, []);

  const authorizedAccountIds = useMemo(
    () =>
      Array.from(
        new Set(
          (availableAccounts || [])
            .map((a) => (typeof a?.id === 'string' ? a.id.trim() : ''))
            .filter((id) => Boolean(id) && id !== 'all' && UUID_REGEX.test(id))
        )
      ),
    [availableAccounts]
  );

  const userId = user?.id && UUID_REGEX.test(user.id) ? user.id : '';

  const targetReadAccountIds = useMemo(() => {
    if (currentAccountId === 'all') return authorizedAccountIds;
    if (isValidAuthorizedAccountId(currentAccountId, authorizedAccountIds)) {
      return [currentAccountId];
    }
    return [];
  }, [currentAccountId, authorizedAccountIds]);

  const selectedPipeline = useMemo(
    () => pipelines.find((p) => p.id === selectedPipelineId) || pipelines[0] || null,
    [pipelines, selectedPipelineId]
  );

  const isAdminForAccount = useCallback(
    (accountId?: string | null): boolean => {
      if (!accountId || accountId === 'all') return false;
      if (!isValidAuthorizedAccountId(accountId, authorizedAccountIds)) return false;
      const accountRole = rolesByAccount[accountId];
      if (accountRole) {
        return accountRole === 'admin';
      }
      if (user?.accountId === accountId && user?.role === 'admin') {
        return true;
      }
      return false;
    },
    [authorizedAccountIds, rolesByAccount, user?.accountId, user?.role]
  );

  const hydrateDeals = useCallback(
    async (rawDeals: CRMDeal[], knownChannels: ChannelSummary[]): Promise<CRMDeal[]> => {
      if (rawDeals.length === 0) return [];

      const contactIds = Array.from(
        new Set(rawDeals.map((d) => d.contactId).filter((id) => UUID_REGEX.test(id)))
      );
      const conversationIds = Array.from(
        new Set(
          rawDeals
            .map((d) => d.conversationId)
            .filter((id): id is string => Boolean(id) && UUID_REGEX.test(id))
        )
      );

      const contactsMap = new Map<string, CRMContactSummary>();
      const conversationsMap = new Map<
        string,
        { id: string; status: CRMDeal['conversationStatus']; channelId?: string | null }
      >();

      const dealAccountIds = Array.from(
        new Set(rawDeals.map((d) => d.accountId).filter((id) => UUID_REGEX.test(id)))
      );

      // Busca contatos, conversas e prévias em paralelo para reduzir latência de abertura do CRM
      const fetchContactsPromise = (async () => {
        for (let i = 0; i < contactIds.length; i += 200) {
          const chunk = contactIds.slice(i, i + 200);
          const { data: cRows } = await supabase
            .from('contacts')
            .select('id, account_id, name, phone, email, instagram_username, avatar_url')
            .in('id', chunk);

          if (Array.isArray(cRows)) {
            for (const c of cRows) {
              contactsMap.set(String(c.id), {
                id: String(c.id),
                accountId: String(c.account_id),
                name: String(c.name || 'Contato'),
                phone: c.phone ?? undefined,
                email: c.email ?? undefined,
                instagramUsername: c.instagram_username ?? undefined,
                avatarUrl: c.avatar_url ?? undefined,
              });
            }
          }
        }
      })();

      const fetchConversationsPromise = (async () => {
        for (let i = 0; i < conversationIds.length; i += 200) {
          const chunk = conversationIds.slice(i, i + 200);
          const { data: convRows } = await supabase
            .from('conversations')
            .select('id, status, channel_id')
            .in('id', chunk);

          if (Array.isArray(convRows)) {
            for (const cv of convRows) {
              const st = String(cv.status || 'ai').toLowerCase();
              conversationsMap.set(String(cv.id), {
                id: String(cv.id),
                status: st === 'human' ? 'human' : st === 'closed' ? 'closed' : 'ai',
                channelId: cv.channel_id ? String(cv.channel_id) : null,
              });
            }
          }
        }
      })();

      const lastCustomerMsgMap = new Map<string, CRMCustomerMessagePreview>();
      const fetchPreviewsPromise = (async () => {
        if (conversationIds.length === 0 || dealAccountIds.length === 0) return;
        for (let i = 0; i < conversationIds.length; i += 80) {
          const chunk = conversationIds.slice(i, i + 80);
          try {
            const { data: msgRows } = await supabase
              .from('messages')
              .select('conversation_id, account_id, sender_type, content, content_type, metadata, created_at')
              .in('account_id', dealAccountIds)
              .in('conversation_id', chunk)
              .in('sender_type', ['customer', 'contact', 'client', 'lead'])
              .order('created_at', { ascending: false })
              .limit(Math.min(chunk.length * 4, 320));

            if (Array.isArray(msgRows)) {
              for (const m of msgRows as any[]) {
                const convId = String(m.conversation_id || '');
                if (!convId || lastCustomerMsgMap.has(convId)) continue;
                if (!isCustomerOriginMessageRow(m)) continue;
                const createdAt = m.created_at ? String(m.created_at) : '';
                if (!createdAt) continue;
                lastCustomerMsgMap.set(convId, {
                  text: formatCRMMessagePreviewText(m.content, m.content_type),
                  contentType: m.content_type || 'text',
                  createdAt,
                });
              }
            }
          } catch {
            // Preview is best-effort; never block CRM loading if messages query fails
          }
        }
      })();

      await Promise.all([fetchContactsPromise, fetchConversationsPromise, fetchPreviewsPromise]);

      return rawDeals.map((deal) => {
        const contact = contactsMap.get(deal.contactId) || null;
        const conv = deal.conversationId ? conversationsMap.get(deal.conversationId) : undefined;
        const effectiveChannelId = deal.channelId || conv?.channelId || null;

        let channelName: string | null = null;
        let channelType: ChannelType | null = null;
        if (effectiveChannelId) {
          const chInfo = resolveConversationChannelInfo(
            {
              channelId: effectiveChannelId,
              contact: contact ? { channelId: effectiveChannelId } : undefined,
            },
            knownChannels
          );
          channelName = chInfo.displayName;
          channelType = chInfo.channelType;
        }

        return {
          ...deal,
          channelId: effectiveChannelId,
          contact,
          channelName,
          channelType,
          conversationStatus: conv?.status ?? null,
          lastCustomerMessage: deal.conversationId
            ? lastCustomerMsgMap.get(deal.conversationId) ?? null
            : null,
        };
      });
    },
    []
  );

  const loadCRMData = useCallback(
    async (overridePipelineId?: string) => {
      if (!enabled || !userId || targetReadAccountIds.length === 0) {
        setPipelines([]);
        setStages([]);
        setDeals([]);
        setAgents([]);
        setIsLoading(false);
        return;
      }

      const myEpoch = ++epochRef.current;
      setIsLoading(true);
      setError(null);

      try {
        await ensureSupabaseConfig();
        if (!isSupabaseConfigured || myEpoch !== epochRef.current) return;

        // 1. Carrega account_users, canais (se não já em cache) e funis em paralelo
        const externalChannels = connectedChannelsRef.current || [];
        const hasExternalChannelsForScope =
          externalChannels.length > 0 &&
          targetReadAccountIds.every((accId) =>
            externalChannels.some((ch) => !ch.account_id || String(ch.account_id) === accId)
          );

        const [auRes, chRes, pRes] = await Promise.all([
          supabase
            .from('account_users')
            .select('id, account_id, user_id, name, email, role, is_ai_agent')
            .in('account_id', targetReadAccountIds),
          hasExternalChannelsForScope
            ? Promise.resolve({ data: externalChannels as any[] })
            : supabase
                .from('channels')
                .select('id, account_id, name, type, is_active, config')
                .in('account_id', targetReadAccountIds),
          supabase
            .from('crm_pipelines')
            .select('id, account_id, name, is_default, is_active, created_at, updated_at')
            .in('account_id', targetReadAccountIds)
            .order('is_default', { ascending: false })
            .order('created_at', { ascending: true }),
        ]);

        if (myEpoch !== epochRef.current) return;

        const auRows = auRes.data;
        const chRows = chRes.data;
        const pRows = pRes.data;
        const pError = (pRes as any).error;

        const nextRoles: Record<string, AccountUserRole> = {};
        const nextAgents: CRMAgentOption[] = [];
        if (Array.isArray(auRows)) {
          for (const r of auRows) {
            if (r.is_ai_agent === true) continue;
            const accId = String(r.account_id);
            const role = String(r.role || 'agent').toLowerCase() as AccountUserRole;
            if (r.user_id && String(r.user_id) === userId) {
              nextRoles[accId] = role;
            }
            nextAgents.push({
              id: String(r.id),
              userId: r.user_id ? String(r.user_id) : null,
              accountId: accId,
              name: String(r.name || r.email || 'Atendente'),
              email: r.email ?? undefined,
              role,
            });
          }
        }
        setRolesByAccount((prev) => ({ ...prev, ...nextRoles }));
        setAgents(nextAgents);

        const resolvedChannels: ChannelSummary[] = Array.isArray(chRows)
          ? (chRows as ChannelSummary[])
          : externalChannels;
        setChannels(resolvedChannels);

        if (pError) {
          throw new Error(pError.message || 'Erro ao carregar funis de vendas.');
        }

        const mappedPipelines = (pRows || [])
          .map(mapPipelineRow)
          .filter((p) => p.isActive);
        setPipelines(mappedPipelines);

        if (mappedPipelines.length === 0) {
          setSelectedPipelineId('');
          setStages([]);
          setDeals([]);
          setIsLoading(false);
          return;
        }

        const candidateId = overridePipelineId || selectedPipelineId;
        const activePipeline =
          mappedPipelines.find((p) => p.id === candidateId) ||
          mappedPipelines.find((p) => p.isDefault) ||
          mappedPipelines[0];

        if (activePipeline.id !== selectedPipelineId) {
          setSelectedPipelineId(activePipeline.id);
        }

        // 4. Load crm_stages for the active pipeline
        const { data: sRows, error: sError } = await supabase
          .from('crm_stages')
          .select(
            'id, account_id, pipeline_id, name, color, position, stage_type, is_active, created_at, updated_at'
          )
          .eq('account_id', activePipeline.accountId)
          .eq('pipeline_id', activePipeline.id)
          .order('position', { ascending: true });

        if (myEpoch !== epochRef.current) return;
        if (sError) {
          throw new Error(sError.message || 'Erro ao carregar etapas do funil.');
        }

        const mappedStages = sortStagesByPosition(
          (sRows || []).map(mapStageRow).filter((s) => s.isActive)
        );
        setStages(mappedStages);

        // 5. Load ALL deals for the active pipeline (full dataset for accurate KPIs)
        const allDealRows: any[] = [];
        let from = 0;
        let hasMore = true;
        while (hasMore) {
          const { data: dRows, error: dError } = await supabase
            .from('deals')
            .select(
              'id, account_id, pipeline_id, stage_id, contact_id, channel_id, conversation_id, title, deal_value, currency, status, position, assigned_agent_id, assigned_agent_name, expected_close_date, loss_reason, closed_at, created_by, created_at, updated_at'
            )
            .eq('account_id', activePipeline.accountId)
            .eq('pipeline_id', activePipeline.id)
            .order('created_at', { ascending: false })
            .order('id', { ascending: false })
            .range(from, from + DEALS_PAGE_SIZE - 1);

          if (myEpoch !== epochRef.current) return;
          if (dError) {
            throw new Error(dError.message || 'Erro ao carregar oportunidades do CRM.');
          }

          const batch = dRows || [];
          allDealRows.push(...batch);
          if (batch.length < DEALS_PAGE_SIZE) {
            hasMore = false;
          } else {
            from += DEALS_PAGE_SIZE;
          }
        }

        const hydrated = await hydrateDeals(allDealRows.map(mapDealRow), resolvedChannels);
        if (myEpoch !== epochRef.current) return;
        setDeals(hydrated);
      } catch (err: any) {
        if (myEpoch !== epochRef.current) return;
        setError(err?.message || 'Erro inesperado ao carregar CRM.');
      } finally {
        if (myEpoch === epochRef.current) {
          setIsLoading(false);
        }
      }
    },
    [
      enabled,
      userId,
      targetReadAccountIds,
      selectedPipelineId,
      hydrateDeals,
    ]
  );

  useEffect(() => {
    if (enabled) {
      void loadCRMData();
    }
  }, [enabled, currentAccountId, selectedPipelineId, targetReadAccountIds.join(',')]);

  const loadCRMDataRef = useRef(loadCRMData);
  loadCRMDataRef.current = loadCRMData;
  const authorizedAccountIdsRef = useRef(authorizedAccountIds);
  authorizedAccountIdsRef.current = authorizedAccountIds;
  const targetReadAccountIdsRef = useRef(targetReadAccountIds);
  targetReadAccountIdsRef.current = targetReadAccountIds;
  const channelsRef = useRef(channels);
  channelsRef.current = channels;
  const hydrateDealsRef = useRef(hydrateDeals);
  hydrateDealsRef.current = hydrateDeals;

  // Realtime sync bidirecional (deals, crm_stages, crm_pipelines) respeitando isolamento multiempresa
  const targetAccountIdsKey = targetReadAccountIds.join(',');
  useEffect(() => {
    if (!enabled || !userId || !targetAccountIdsKey) return;

    let cancelled = false;
    let activeChannel: any = null;

    const scheduleReload = () => {
      if (realtimeReloadTimerRef.current) {
        clearTimeout(realtimeReloadTimerRef.current);
      }
      realtimeReloadTimerRef.current = setTimeout(() => {
        if (!cancelled) {
          void loadCRMDataRef.current();
          bumpSyncVersion();
        }
      }, 250);
    };

    const isAllowedEventAccount = (payload: any): boolean => {
      const accId = String(payload?.new?.account_id || payload?.old?.account_id || '');
      if (!accId) return false;
      return (
        targetReadAccountIdsRef.current.includes(accId) &&
        authorizedAccountIdsRef.current.includes(accId)
      );
    };

    (async () => {
      await ensureSupabaseConfig();
      if (cancelled || !isSupabaseConfigured) return;

      const singleAccountId =
        targetReadAccountIdsRef.current.length === 1
          ? targetReadAccountIdsRef.current[0]
          : null;
      const filterClause = singleAccountId ? `account_id=eq.${singleAccountId}` : undefined;
      const topicSuffix = singleAccountId || 'multi';

      activeChannel = supabase
        .channel(`crm-realtime-${topicSuffix}-${userId.slice(0, 8)}-${Date.now()}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'deals',
            ...(filterClause ? { filter: filterClause } : {}),
          },
          (payload: any) => {
            if (cancelled || !isAllowedEventAccount(payload)) return;
            const eventType = String(payload?.eventType || '').toUpperCase();
            const newRow = payload?.new;
            const oldRow = payload?.old;
            const dealId = String(newRow?.id || oldRow?.id || '');

            // Evita sobrescrever movimentações otimistas em andamento pelo próprio cliente
            if (dealId && pendingDealIdsRef.current.has(dealId)) return;

            if (eventType === 'DELETE' && dealId) {
              setDeals((prev) => prev.filter((d) => d.id !== dealId));
              bumpSyncVersion();
              return;
            }

            if (eventType === 'UPDATE' && newRow && dealId) {
              const mapped = mapDealRow(newRow);
              const existingIdx = dealsRef.current.findIndex((d) => d.id === dealId);
              if (existingIdx >= 0) {
                setDeals((prev) =>
                  prev.map((d) =>
                    d.id === dealId
                      ? {
                          ...d,
                          ...mapped,
                          contact: d.contact,
                          channelName: d.channelName,
                          channelType: d.channelType,
                          conversationStatus: d.conversationStatus,
                          lastCustomerMessage: d.lastCustomerMessage,
                        }
                      : d
                  )
                );
                bumpSyncVersion();
                return;
              }
              if (
                mapped.pipelineId &&
                mapped.pipelineId === selectedPipelineIdRef.current
              ) {
                void hydrateDealsRef.current([mapped], channelsRef.current).then((res) => {
                  if (cancelled || !res[0]) return;
                  setDeals((prev) =>
                    prev.some((d) => d.id === res[0].id)
                      ? prev.map((d) => (d.id === res[0].id ? res[0] : d))
                      : [res[0], ...prev]
                  );
                });
              }
              bumpSyncVersion();
              return;
            }

            if (eventType === 'INSERT' && newRow && dealId) {
              const mapped = mapDealRow(newRow);
              if (
                mapped.pipelineId &&
                mapped.pipelineId === selectedPipelineIdRef.current
              ) {
                void hydrateDealsRef.current([mapped], channelsRef.current).then((res) => {
                  if (cancelled || !res[0]) return;
                  setDeals((prev) =>
                    prev.some((d) => d.id === res[0].id)
                      ? prev.map((d) => (d.id === res[0].id ? res[0] : d))
                      : [res[0], ...prev]
                  );
                });
                bumpSyncVersion();
                return;
              }
              if (!mapped.pipelineId) {
                scheduleReload();
                return;
              }
              bumpSyncVersion();
              return;
            }

            scheduleReload();
          }
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'crm_stages',
            ...(filterClause ? { filter: filterClause } : {}),
          },
          (payload: any) => {
            if (cancelled || !isAllowedEventAccount(payload)) return;
            scheduleReload();
          }
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'crm_pipelines',
            ...(filterClause ? { filter: filterClause } : {}),
          },
          (payload: any) => {
            if (cancelled || !isAllowedEventAccount(payload)) return;
            scheduleReload();
          }
        )
        .subscribe();
    })();

    return () => {
      cancelled = true;
      if (realtimeReloadTimerRef.current) {
        clearTimeout(realtimeReloadTimerRef.current);
        realtimeReloadTimerRef.current = null;
      }
      if (activeChannel) {
        supabase.removeChannel(activeChannel);
      }
    };
  }, [enabled, userId, targetAccountIdsKey, bumpSyncVersion]);

  const selectPipeline = useCallback((pipelineId: string) => {
    setSelectedPipelineId(pipelineId);
  }, []);

  const searchContactsForAccount = useCallback(
    async (accountId: string, searchQuery: string): Promise<CRMContactSummary[]> => {
      if (!isValidAuthorizedAccountId(accountId, authorizedAccountIds)) return [];
      await ensureSupabaseConfig();
      if (!isSupabaseConfigured) return [];

      let query = supabase
        .from('contacts')
        .select('id, account_id, name, phone, email, instagram_username, avatar_url')
        .eq('account_id', accountId)
        .order('name', { ascending: true })
        .limit(40);

      const trimmed = searchQuery.trim();
      if (trimmed) {
        const safeTerm = trimmed.replace(/[%_,]/g, '');
        if (safeTerm) {
          query = query.or(
            `name.ilike.%${safeTerm}%,phone.ilike.%${safeTerm}%,email.ilike.%${safeTerm}%,instagram_username.ilike.%${safeTerm}%`
          );
        }
      }

      const { data } = await query;
      if (!Array.isArray(data)) return [];
      return data.map((c) => ({
        id: String(c.id),
        accountId: String(c.account_id),
        name: String(c.name || 'Contato'),
        phone: c.phone ?? undefined,
        email: c.email ?? undefined,
        instagramUsername: c.instagram_username ?? undefined,
        avatarUrl: c.avatar_url ?? undefined,
      }));
    },
    [authorizedAccountIds]
  );

  const loadAccountCreationContext = useCallback(
    async (
      accountId: string
    ): Promise<{
      pipelines: CRMPipeline[];
      stages: CRMStageItem[];
      channels: ChannelSummary[];
      agents: CRMAgentOption[];
    }> => {
      if (!isValidAuthorizedAccountId(accountId, authorizedAccountIds)) {
        return { pipelines: [], stages: [], channels: [], agents: [] };
      }
      await ensureSupabaseConfig();
      if (!isSupabaseConfigured) {
        return { pipelines: [], stages: [], channels: [], agents: [] };
      }

      const [pRes, sRes, chRes, auRes] = await Promise.all([
        supabase
          .from('crm_pipelines')
          .select('id, account_id, name, is_default, is_active, created_at, updated_at')
          .eq('account_id', accountId)
          .order('is_default', { ascending: false })
          .order('created_at', { ascending: true }),
        supabase
          .from('crm_stages')
          .select(
            'id, account_id, pipeline_id, name, color, position, stage_type, is_active, created_at, updated_at'
          )
          .eq('account_id', accountId)
          .order('position', { ascending: true }),
        supabase
          .from('channels')
          .select('id, account_id, name, type, is_active, config')
          .eq('account_id', accountId),
        supabase
          .from('account_users')
          .select('id, account_id, user_id, name, email, role, is_ai_agent')
          .eq('account_id', accountId),
      ]);

      return {
        pipelines: (pRes.data || []).map(mapPipelineRow).filter((p) => p.isActive),
        stages: sortStagesByPosition(
          (sRes.data || []).map(mapStageRow).filter((s) => s.isActive)
        ),
        channels: (chRes.data || []) as ChannelSummary[],
        agents: (auRes.data || [])
          .filter((r: any) => r.is_ai_agent !== true)
          .map((r: any) => ({
            id: String(r.id),
            userId: r.user_id ? String(r.user_id) : null,
            accountId: String(r.account_id),
            name: String(r.name || r.email || 'Atendente'),
            email: r.email ?? undefined,
            role: String(r.role || 'agent').toLowerCase() as AccountUserRole,
          })),
      };
    },
    [authorizedAccountIds]
  );

  const loadConversationsForContact = useCallback(
    async (
      accountId: string,
      contactId: string,
      knownChannels?: ChannelSummary[]
    ): Promise<CRMConversationOption[]> => {
      if (!isValidAuthorizedAccountId(accountId, authorizedAccountIds) || !UUID_REGEX.test(contactId)) {
        return [];
      }
      await ensureSupabaseConfig();
      if (!isSupabaseConfigured) return [];

      const { data } = await supabase
        .from('conversations')
        .select('id, account_id, contact_id, channel_id, status, last_message_at')
        .eq('account_id', accountId)
        .eq('contact_id', contactId)
        .order('last_message_at', { ascending: false })
        .limit(20);

      if (!Array.isArray(data)) return [];
      const chPool = knownChannels && knownChannels.length > 0 ? knownChannels : channels;
      return data.map((row) => {
        const chInfo = row.channel_id
          ? resolveConversationChannelInfo({ channelId: String(row.channel_id) }, chPool)
          : null;
        return {
          id: String(row.id),
          accountId: String(row.account_id),
          contactId: String(row.contact_id),
          channelId: row.channel_id ? String(row.channel_id) : null,
          channelName: chInfo?.displayName ?? null,
          channelType: chInfo?.channelType ?? null,
          status:
            row.status === 'human' ? 'human' : row.status === 'closed' ? 'closed' : 'ai',
          lastMessageAt: row.last_message_at ?? undefined,
        };
      });
    },
    [authorizedAccountIds, channels]
  );

  const createDeal = useCallback(
    async (payload: CreateDealPayload): Promise<CreateDealResult> => {
      setActionError(null);
      if (!isValidAuthorizedAccountId(payload.accountId, authorizedAccountIds)) {
        return {
          success: false,
          error: 'Selecione uma empresa válida e autorizada antes de criar a oportunidade.',
        };
      }
      if (!payload.title.trim()) {
        return { success: false, error: 'Informe o título da oportunidade.' };
      }
      if (!UUID_REGEX.test(payload.contactId)) {
        return { success: false, error: 'Selecione um contato válido.' };
      }
      if (!UUID_REGEX.test(payload.pipelineId) || !UUID_REGEX.test(payload.stageId)) {
        return { success: false, error: 'Selecione um funil e etapa válidos.' };
      }

      try {
        await ensureSupabaseConfig();
        if (!isSupabaseConfigured) {
          return { success: false, error: 'Conexão com o banco de dados não configurada.' };
        }

        // 1. Verificar existência de oportunidade em aberto para mesmo (account_id, contact_id, pipeline_id)
        const { data: openMatches, error: dupErr } = await supabase
          .from('deals')
          .select(
            'id, account_id, pipeline_id, stage_id, contact_id, channel_id, conversation_id, title, deal_value, currency, status, position, assigned_agent_id, assigned_agent_name, expected_close_date, loss_reason, closed_at, created_by, created_at, updated_at'
          )
          .eq('account_id', payload.accountId)
          .eq('contact_id', payload.contactId)
          .eq('pipeline_id', payload.pipelineId)
          .eq('status', 'open')
          .limit(1);

        if (dupErr) {
          return {
            success: false,
            error: formatSupabaseDealError(dupErr, 'Erro ao verificar oportunidades existentes.'),
          };
        }

        if (Array.isArray(openMatches) && openMatches.length > 0) {
          const hydratedExisting = await hydrateDeals([mapDealRow(openMatches[0])], channels);
          return {
            success: false,
            existingDeal: hydratedExisting[0],
            error: `Este contato já possui uma oportunidade em aberto neste funil (${hydratedExisting[0].title}).`,
          };
        }

        // 2. Validar que a etapa pertence ao mesmo funil e empresa
        const { data: stageRow, error: stErr } = await supabase
          .from('crm_stages')
          .select('id, account_id, pipeline_id, stage_type')
          .eq('id', payload.stageId)
          .eq('account_id', payload.accountId)
          .eq('pipeline_id', payload.pipelineId)
          .maybeSingle();

        if (stErr || !stageRow) {
          return {
            success: false,
            error: stErr
              ? formatSupabaseDealError(
                  stErr,
                  'Erro ao validar etapa do funil selecionado.'
                )
              : 'A etapa selecionada não pertence ao funil e empresa informados.',
          };
        }

        const dealsInTargetStage = dealsRef.current.filter(
          (d) => d.pipelineId === payload.pipelineId && d.stageId === payload.stageId
        );
        const nextPos = computeNextStageDealPosition(dealsInTargetStage);

        // Envia exclusivamente as colunas autorizadas para INSERT em public.deals.
        // Campos como status, closed_at, created_at, created_by, updated_at, source,
        // pipeline_stage e currency (default BRL) são controlados pelo banco/trigger crm_prepare_deal.
        const insertBody = buildDealInsertPayload({
          accountId: payload.accountId,
          contactId: payload.contactId,
          channelId: payload.channelId ?? null,
          conversationId: payload.conversationId ?? null,
          pipelineId: payload.pipelineId,
          stageId: payload.stageId,
          title: payload.title,
          dealValue: payload.dealValue,
          position: nextPos,
          expectedCloseDate: payload.expectedCloseDate ?? null,
          assignedAgentId: payload.assignedAgentId ?? null,
          assignedAgentName: payload.assignedAgentName ?? null,
          lossReason: null,
        });

        const { data: inserted, error: insErr } = await supabase
          .from('deals')
          .insert(insertBody)
          .select(
            'id, account_id, pipeline_id, stage_id, contact_id, channel_id, conversation_id, title, deal_value, currency, status, position, assigned_agent_id, assigned_agent_name, expected_close_date, loss_reason, closed_at, created_by, created_at, updated_at'
          )
          .single();

        if (insErr || !inserted) {
          if (insErr?.code === '23505') {
            const { data: existingRows } = await supabase
              .from('deals')
              .select(
                'id, account_id, pipeline_id, stage_id, contact_id, channel_id, conversation_id, title, deal_value, currency, status, position, assigned_agent_id, assigned_agent_name, expected_close_date, loss_reason, closed_at, created_by, created_at, updated_at'
              )
              .eq('account_id', payload.accountId)
              .eq('contact_id', payload.contactId)
              .eq('pipeline_id', payload.pipelineId)
              .eq('status', 'open')
              .limit(1);

            const hydratedDup =
              Array.isArray(existingRows) && existingRows.length > 0
                ? (await hydrateDeals([mapDealRow(existingRows[0])], channels))[0]
                : undefined;

            return {
              success: false,
              existingDeal: hydratedDup,
              error: hydratedDup
                ? `Este contato já possui uma oportunidade em aberto neste funil (${hydratedDup.title}).`
                : 'Este contato já possui uma oportunidade em aberto neste funil.',
            };
          }

          return {
            success: false,
            error: formatSupabaseDealError(insErr, 'Erro ao criar oportunidade.'),
          };
        }

        const [hydrated] = await hydrateDeals([mapDealRow(inserted)], channels);
        if (hydrated && hydrated.pipelineId === selectedPipeline?.id) {
          setDeals((prev) =>
            prev.some((d) => d.id === hydrated.id)
              ? prev.map((d) => (d.id === hydrated.id ? hydrated : d))
              : [...prev, hydrated]
          );
        }
        bumpSyncVersion();

        return { success: true, deal: hydrated };
      } catch (err: any) {
        return {
          success: false,
          error: formatSupabaseDealError(err, 'Erro ao criar oportunidade.'),
        };
      }
    },
    [authorizedAccountIds, bumpSyncVersion, channels, hydrateDeals, selectedPipeline?.id]
  );

  const moveDealStage = useCallback(
    async (
      dealId: string,
      targetStageId: string,
      options?: MoveDealOptions
    ): Promise<CRMActionResult> => {
      setActionError(null);

      // Concurrency lock per deal
      if (pendingDealIdsRef.current.has(dealId)) {
        return { success: false, error: 'Movimentação já em andamento para esta oportunidade.' };
      }

      const existingDeal =
        dealsRef.current.find((d) => d.id === dealId) ||
        (options?.dealContext?.id === dealId ? options.dealContext : undefined);
      if (!existingDeal) {
        return { success: false, error: 'Oportunidade não encontrada.' };
      }

      if (!isValidAuthorizedAccountId(existingDeal.accountId, authorizedAccountIds)) {
        return { success: false, error: 'Empresa não autorizada para esta operação.' };
      }

      const targetStage =
        stagesRef.current.find(
          (s) => s.id === targetStageId && s.accountId === existingDeal.accountId
        ) ||
        (options?.targetStageContext?.id === targetStageId &&
        options.targetStageContext.accountId === existingDeal.accountId &&
        options.targetStageContext.pipelineId === existingDeal.pipelineId
          ? options.targetStageContext
          : undefined);
      if (!targetStage) {
        return { success: false, error: 'Etapa de destino inválida.' };
      }

      const stageDeals = dealsRef.current.filter(
        (d) =>
          d.pipelineId === existingDeal.pipelineId &&
          d.stageId === targetStageId &&
          d.id !== dealId
      );
      const newPosition = computeNextStageDealPosition(stageDeals, options?.targetIndex);

      if (
        existingDeal.stageId === targetStageId &&
        existingDeal.position === newPosition &&
        options?.lossReason === undefined &&
        options?.dealValue === undefined
      ) {
        return { success: true, deal: existingDeal };
      }

      const isInCurrentDeals = dealsRef.current.some((d) => d.id === dealId);
      const snapshot = dealsRef.current;
      pendingDealIdsRef.current.add(dealId);
      setPendingDealIds(new Set(pendingDealIdsRef.current));

      // Optimistic update quando a oportunidade estiver carregada no pipeline atual
      if (isInCurrentDeals) {
        setDeals((prev) =>
          applyOptimisticDealMove(
            prev,
            dealId,
            targetStageId,
            targetStage.stageType,
            newPosition,
            {
              lossReason: options?.lossReason,
              dealValue: options?.dealValue,
            }
          )
        );
      }

      try {
        await ensureSupabaseConfig();
        // Envia exclusivamente colunas autorizadas para UPDATE em public.deals
        // (status e closed_at são recalculados automaticamente pelo trigger crm_prepare_deal).
        const updatePayload = buildDealUpdatePayload({
          stageId: targetStageId,
          position: newPosition,
          lossReason:
            targetStage.stageType === 'lost'
              ? options?.lossReason !== undefined
                ? options.lossReason || null
                : undefined
              : null,
          dealValue:
            options?.dealValue !== undefined &&
            Number.isFinite(options.dealValue) &&
            options.dealValue >= 0
              ? options.dealValue
              : undefined,
        });

        const { data: updatedRow, error: updErr } = await supabase
          .from('deals')
          .update(updatePayload)
          .eq('id', dealId)
          .eq('account_id', existingDeal.accountId)
          .select(
            'id, account_id, pipeline_id, stage_id, contact_id, channel_id, conversation_id, title, deal_value, currency, status, position, assigned_agent_id, assigned_agent_name, expected_close_date, loss_reason, closed_at, created_by, created_at, updated_at'
          )
          .single();

        if (updErr || !updatedRow) {
          const msg = formatSupabaseDealError(updErr, 'Erro ao mover oportunidade.');
          if (isInCurrentDeals) setDeals(snapshot);
          setActionError(msg);
          return { success: false, error: msg };
        }

        const mapped = mapDealRow(updatedRow);
        const mergedDeal: CRMDeal = {
          ...existingDeal,
          ...mapped,
          contact: existingDeal.contact,
          channelName: existingDeal.channelName,
          channelType: existingDeal.channelType,
          conversationStatus: existingDeal.conversationStatus,
          lastCustomerMessage: existingDeal.lastCustomerMessage,
        };

        if (isInCurrentDeals) {
          setDeals((prev) =>
            prev.map((d) =>
              d.id === dealId
                ? {
                    ...d,
                    ...mapped,
                    contact: d.contact,
                    channelName: d.channelName,
                    channelType: d.channelType,
                    conversationStatus: d.conversationStatus,
                    lastCustomerMessage: d.lastCustomerMessage,
                  }
                : d
            )
          );
        }
        bumpSyncVersion();
        return { success: true, deal: mergedDeal };
      } catch (err: any) {
        // Rollback on failure
        if (isInCurrentDeals) setDeals(snapshot);
        const msg = formatSupabaseDealError(
          err,
          'Não foi possível atualizar a etapa da oportunidade.'
        );
        setActionError(msg);
        return { success: false, error: msg };
      } finally {
        pendingDealIdsRef.current.delete(dealId);
        setPendingDealIds(new Set(pendingDealIdsRef.current));
      }
    },
    [authorizedAccountIds, bumpSyncVersion]
  );

  const updateDeal = useCallback(
    async (
      dealId: string,
      payload: UpdateDealPayload,
      dealContext?: CRMDeal
    ): Promise<CRMActionResult> => {
      setActionError(null);
      const existing =
        dealsRef.current.find((d) => d.id === dealId) ||
        (dealContext?.id === dealId ? dealContext : undefined);
      if (!existing || !isValidAuthorizedAccountId(existing.accountId, authorizedAccountIds)) {
        return { success: false, error: 'Oportunidade ou empresa inválida.' };
      }

      if (payload.title !== undefined && !payload.title.trim()) {
        return { success: false, error: 'O título da oportunidade não pode ficar vazio.' };
      }

      const updateFields = buildDealUpdatePayload({
        title: payload.title,
        dealValue: payload.dealValue,
        assignedAgentId: payload.assignedAgentId,
        assignedAgentName: payload.assignedAgentName,
        expectedCloseDate: payload.expectedCloseDate,
        lossReason: payload.lossReason,
      });

      if (Object.keys(updateFields).length === 0) {
        return { success: true, deal: existing };
      }

      pendingDealIdsRef.current.add(dealId);
      setPendingDealIds(new Set(pendingDealIdsRef.current));

      try {
        await ensureSupabaseConfig();
        const { data: updatedRow, error: updErr } = await supabase
          .from('deals')
          .update(updateFields)
          .eq('id', dealId)
          .eq('account_id', existing.accountId)
          .select(
            'id, account_id, pipeline_id, stage_id, contact_id, channel_id, conversation_id, title, deal_value, currency, status, position, assigned_agent_id, assigned_agent_name, expected_close_date, loss_reason, closed_at, created_by, created_at, updated_at'
          )
          .single();

        if (updErr || !updatedRow) {
          const msg = formatSupabaseDealError(updErr, 'Erro ao salvar alterações.');
          setActionError(msg);
          return { success: false, error: msg };
        }

        const mapped = mapDealRow(updatedRow);
        const mergedDeal: CRMDeal = {
          ...existing,
          ...mapped,
          contact: existing.contact,
          channelName: existing.channelName,
          channelType: existing.channelType,
          conversationStatus: existing.conversationStatus,
          lastCustomerMessage: existing.lastCustomerMessage,
        };

        setDeals((prev) =>
          prev.map((d) =>
            d.id === dealId
              ? {
                  ...d,
                  ...mapped,
                  contact: d.contact,
                  channelName: d.channelName,
                  channelType: d.channelType,
                  conversationStatus: d.conversationStatus,
                  lastCustomerMessage: d.lastCustomerMessage,
                }
              : d
          )
        );
        bumpSyncVersion();
        return { success: true, deal: mergedDeal };
      } catch (err: any) {
        const msg = formatSupabaseDealError(err, 'Erro ao atualizar oportunidade.');
        setActionError(msg);
        return { success: false, error: msg };
      } finally {
        pendingDealIdsRef.current.delete(dealId);
        setPendingDealIds(new Set(pendingDealIdsRef.current));
      }
    },
    [authorizedAccountIds, bumpSyncVersion]
  );

  const loadDealDetailsData = useCallback(
    async (
      dealId: string,
      accountId: string
    ): Promise<{ activities: CRMActivity[]; history: CRMStageHistoryItem[] }> => {
      if (!UUID_REGEX.test(dealId) || !isValidAuthorizedAccountId(accountId, authorizedAccountIds)) {
        return { activities: [], history: [] };
      }
      await ensureSupabaseConfig();
      if (!isSupabaseConfigured) return { activities: [], history: [] };

      const [actRes, histRes] = await Promise.all([
        supabase
          .from('crm_activities')
          .select('*')
          .eq('account_id', accountId)
          .eq('deal_id', dealId)
          .order('created_at', { ascending: false })
          .limit(100),
        supabase
          .from('crm_stage_history')
          .select('*')
          .eq('account_id', accountId)
          .eq('deal_id', dealId)
          .order('created_at', { ascending: false })
          .limit(100),
      ]);

      const stagesById = new Map<string, CRMStageItem>(
        stagesRef.current.map((s) => [s.id, s] as [string, CRMStageItem])
      );
      return {
        activities: Array.isArray(actRes.data) ? actRes.data.map(mapActivityRow) : [],
        history: Array.isArray(histRes.data)
          ? histRes.data.map((row) => mapStageHistoryRow(row, stagesById))
          : [],
      };
    },
    [authorizedAccountIds]
  );

  const addDealNote = useCallback(
    async (
      dealId: string,
      accountId: string,
      contactId: string | null | undefined,
      noteText: string
    ): Promise<{ success: boolean; activity?: CRMActivity; error?: string }> => {
      const trimmed = noteText.trim();
      if (!trimmed) return { success: false, error: 'Escreva uma anotação antes de salvar.' };
      if (!isValidAuthorizedAccountId(accountId, authorizedAccountIds)) {
        return { success: false, error: 'Empresa inválida para registrar anotação.' };
      }

      try {
        await ensureSupabaseConfig();
        const basePayload: Record<string, any> = {
          account_id: accountId,
          deal_id: dealId,
          contact_id: contactId && UUID_REGEX.test(contactId) ? contactId : null,
          activity_type: 'whatsapp_note',
          title: 'Anotação comercial',
          description: trimmed,
          created_by: userId || null,
        };

        let { data, error: insErr } = await supabase
          .from('crm_activities')
          .insert(basePayload)
          .select('*')
          .single();

        // Fallback defensivo caso a tabela em produção use `content` ou não possua coluna `title`/`created_by`
        if (insErr && (insErr.code === 'PGRST204' || insErr.code === '42703')) {
          const fallbackPayload: Record<string, any> = {
            account_id: accountId,
            deal_id: dealId,
            contact_id: contactId && UUID_REGEX.test(contactId) ? contactId : null,
            activity_type: 'whatsapp_note',
          };
          const msg = String(insErr.message || '');
          if (msg.includes('description')) {
            fallbackPayload.content = trimmed;
          } else {
            fallbackPayload.description = trimmed;
          }
          if (!msg.includes('created_by') && userId) {
            fallbackPayload.created_by = userId;
          }
          const retry = await supabase
            .from('crm_activities')
            .insert(fallbackPayload)
            .select('*')
            .single();
          data = retry.data;
          insErr = retry.error;
        }

        if (insErr || !data) {
          return { success: false, error: insErr?.message || 'Erro ao salvar anotação.' };
        }

        return { success: true, activity: mapActivityRow(data) };
      } catch (err: any) {
        return { success: false, error: err?.message || 'Erro ao salvar anotação.' };
      }
    },
    [authorizedAccountIds, userId]
  );

  // Admin-only Funnel Settings operations
  const renamePipeline = useCallback(
    async (pipelineId: string, accountId: string, newName: string): Promise<CRMActionResult> => {
      if (!isAdminForAccount(accountId)) {
        return { success: false, error: 'Apenas administradores podem alterar configurações do funil.' };
      }
      const trimmed = newName.trim();
      if (!trimmed) return { success: false, error: 'Informe um nome válido para o funil.' };

      const { data, error: err } = await supabase
        .from('crm_pipelines')
        .update({ name: trimmed })
        .eq('id', pipelineId)
        .eq('account_id', accountId)
        .select('id, account_id, name, is_default, is_active, created_at, updated_at')
        .single();

      if (err || !data) {
        return { success: false, error: err?.message || 'Erro ao renomear funil.' };
      }
      const updated = mapPipelineRow(data);
      setPipelines((prev) => prev.map((p) => (p.id === pipelineId ? updated : p)));
      bumpSyncVersion();
      return { success: true };
    },
    [bumpSyncVersion, isAdminForAccount]
  );

  const updateStageSettings = useCallback(
    async (
      stageId: string,
      accountId: string,
      updates: { name?: string; color?: string; position?: number }
    ): Promise<CRMActionResult> => {
      if (!isAdminForAccount(accountId)) {
        return { success: false, error: 'Apenas administradores podem editar etapas do funil.' };
      }
      // Explicitly never allow changing stage_type or deleting/deactivating stages in v1
      const safeUpdate: Record<string, any> = {};
      if (updates.name !== undefined) {
        const trimmed = updates.name.trim();
        if (!trimmed) return { success: false, error: 'O nome da etapa não pode ficar vazio.' };
        safeUpdate.name = trimmed;
      }
      if (updates.color !== undefined) {
        safeUpdate.color = updates.color;
      }
      if (updates.position !== undefined && Number.isFinite(updates.position)) {
        safeUpdate.position = updates.position;
      }

      const { data, error: err } = await supabase
        .from('crm_stages')
        .update(safeUpdate)
        .eq('id', stageId)
        .eq('account_id', accountId)
        .select(
          'id, account_id, pipeline_id, name, color, position, stage_type, is_active, created_at, updated_at'
        )
        .single();

      if (err || !data) {
        return { success: false, error: err?.message || 'Erro ao atualizar etapa.' };
      }
      const updated = mapStageRow(data);
      setStages((prev) =>
        sortStagesByPosition(prev.map((s) => (s.id === stageId ? updated : s)))
      );
      bumpSyncVersion();
      return { success: true };
    },
    [bumpSyncVersion, isAdminForAccount]
  );

  const reorderStages = useCallback(
    async (accountId: string, orderedStageIds: string[]): Promise<CRMActionResult> => {
      if (!isAdminForAccount(accountId)) {
        return { success: false, error: 'Apenas administradores podem reordenar etapas.' };
      }
      const snapshot = stagesRef.current;
      const reordered = orderedStageIds
        .map((id, idx) => {
          const found = snapshot.find((s) => s.id === id);
          return found ? { ...found, position: idx } : null;
        })
        .filter((s): s is CRMStageItem => Boolean(s));

      setStages(reordered);

      try {
        for (let idx = 0; idx < orderedStageIds.length; idx++) {
          const stageId = orderedStageIds[idx];
          const { error: err } = await supabase
            .from('crm_stages')
            .update({ position: idx })
            .eq('id', stageId)
            .eq('account_id', accountId);
          if (err) throw new Error(err.message);
        }
        bumpSyncVersion();
        return { success: true };
      } catch (err: any) {
        setStages(snapshot);
        return { success: false, error: err?.message || 'Erro ao reordenar etapas.' };
      }
    },
    [bumpSyncVersion, isAdminForAccount]
  );

  const createStage = useCallback(
    async (
      pipelineId: string,
      accountId: string,
      payload: { name: string; color: string; stageType: CRMStageType }
    ): Promise<CRMActionResult> => {
      if (!isAdminForAccount(accountId)) {
        return { success: false, error: 'Apenas administradores podem criar etapas.' };
      }
      const trimmed = payload.name.trim();
      if (!trimmed) return { success: false, error: 'Informe o nome da nova etapa.' };

      const maxPos = stagesRef.current.reduce((max, s) => Math.max(max, s.position), -1);
      const { data, error: err } = await supabase
        .from('crm_stages')
        .insert({
          account_id: accountId,
          pipeline_id: pipelineId,
          name: trimmed,
          color: payload.color || '#00a884',
          position: maxPos + 1,
          stage_type: payload.stageType,
          is_active: true,
        })
        .select(
          'id, account_id, pipeline_id, name, color, position, stage_type, is_active, created_at, updated_at'
        )
        .single();

      if (err || !data) {
        return { success: false, error: err?.message || 'Erro ao criar nova etapa.' };
      }

      const created = mapStageRow(data);
      setStages((prev) => sortStagesByPosition([...prev, created]));
      bumpSyncVersion();
      return { success: true };
    },
    [bumpSyncVersion, isAdminForAccount]
  );

  const findOpenDealByContactInCurrentScope = useCallback(
    async (
      accountId: string,
      contactId: string
    ): Promise<CRMDeal | null> => {
      if (!isValidAuthorizedAccountId(accountId, authorizedAccountIds) || !UUID_REGEX.test(contactId)) {
        return null;
      }
      await ensureSupabaseConfig();
      if (!isSupabaseConfigured) return null;

      const { data } = await supabase
        .from('deals')
        .select(
          'id, account_id, pipeline_id, stage_id, contact_id, channel_id, conversation_id, title, deal_value, currency, status, position, assigned_agent_id, assigned_agent_name, expected_close_date, loss_reason, closed_at, created_by, created_at, updated_at'
        )
        .eq('account_id', accountId)
        .eq('contact_id', contactId)
        .eq('status', 'open')
        .order('updated_at', { ascending: false })
        .limit(1);

      if (!Array.isArray(data) || data.length === 0) return null;
      const hydrated = await hydrateDeals([mapDealRow(data[0])], channels);
      return hydrated[0] || null;
    },
    [authorizedAccountIds, channels, hydrateDeals]
  );

  const openDealByIdInWorkspace = useCallback(
    async (dealId: string): Promise<CRMDeal | null> => {
      const inState = dealsRef.current.find((d) => d.id === dealId);
      if (inState) return inState;
      if (!UUID_REGEX.test(dealId) || targetReadAccountIds.length === 0) return null;

      const { data } = await supabase
        .from('deals')
        .select(
          'id, account_id, pipeline_id, stage_id, contact_id, channel_id, conversation_id, title, deal_value, currency, status, position, assigned_agent_id, assigned_agent_name, expected_close_date, loss_reason, closed_at, created_by, created_at, updated_at'
        )
        .eq('id', dealId)
        .in('account_id', targetReadAccountIds)
        .maybeSingle();

      if (!data) return null;
      const mapped = mapDealRow(data);
      if (mapped.pipelineId && mapped.pipelineId !== selectedPipelineId) {
        setSelectedPipelineId(mapped.pipelineId);
      }
      const hydrated = await hydrateDeals([mapped], channels);
      return hydrated[0] || null;
    },
    [channels, hydrateDeals, selectedPipelineId, targetReadAccountIds]
  );

  const sortedDealsByStage = useMemo(() => {
    const map = new Map<string, CRMDeal[]>();
    for (const s of stages) {
      map.set(s.id, []);
    }
    for (const d of deals) {
      const list = map.get(d.stageId);
      if (list) {
        list.push(d);
      }
    }
    for (const [k, list] of map.entries()) {
      map.set(k, sortDealsInStage(list));
    }
    return map;
  }, [deals, stages]);

  const loadContactCRMContext = useCallback(
    async (
      accountId: string,
      contactId: string,
      conversationId?: string | null
    ): Promise<ContactCRMContext> => {
      if (
        !isValidAuthorizedAccountId(accountId, authorizedAccountIds) ||
        !UUID_REGEX.test(contactId)
      ) {
        throw new Error('Empresa ou contato inválido para consulta ao CRM.');
      }

      await ensureSupabaseConfig();
      if (!isSupabaseConfigured) {
        throw new Error('Conexão com o banco de dados não configurada.');
      }

      const [pRes, sRes, dRes] = await Promise.all([
        supabase
          .from('crm_pipelines')
          .select('id, account_id, name, is_default, is_active, created_at, updated_at')
          .eq('account_id', accountId)
          .order('is_default', { ascending: false })
          .order('created_at', { ascending: true }),
        supabase
          .from('crm_stages')
          .select(
            'id, account_id, pipeline_id, name, color, position, stage_type, is_active, created_at, updated_at'
          )
          .eq('account_id', accountId)
          .order('position', { ascending: true }),
        supabase
          .from('deals')
          .select(
            'id, account_id, pipeline_id, stage_id, contact_id, channel_id, conversation_id, title, deal_value, currency, status, position, assigned_agent_id, assigned_agent_name, expected_close_date, loss_reason, closed_at, created_by, created_at, updated_at'
          )
          .eq('account_id', accountId)
          .eq('contact_id', contactId)
          .order('updated_at', { ascending: false }),
      ]);

      if (pRes.error) {
        throw new Error(formatSupabaseDealError(pRes.error, 'Erro ao carregar funis do CRM.'));
      }
      if (sRes.error) {
        throw new Error(formatSupabaseDealError(sRes.error, 'Erro ao carregar etapas do CRM.'));
      }
      if (dRes.error) {
        throw new Error(
          formatSupabaseDealError(dRes.error, 'Erro ao carregar oportunidades do contato.')
        );
      }

      const activePipelines = (pRes.data || []).map(mapPipelineRow).filter((p) => p.isActive);
      const activePipelineIds = new Set(activePipelines.map((p) => p.id));
      const activeStages = sortStagesByPosition(
        (sRes.data || [])
          .map(mapStageRow)
          .filter((s) => s.isActive && activePipelineIds.has(s.pipelineId))
      );

      const rawDeals = (dRes.data || []).map(mapDealRow);
      const sortedDeals = sortContactDealsForPanel(rawDeals, conversationId, activePipelines);
      const hasCRMConfigured = activePipelines.length > 0 && activeStages.length > 0;

      return {
        accountId,
        contactId,
        conversationId: conversationId ?? null,
        hasCRMConfigured,
        pipelines: activePipelines,
        stages: activeStages,
        deals: sortedDeals,
      };
    },
    [authorizedAccountIds]
  );

  return {
    pipelines,
    selectedPipeline,
    selectedPipelineId: selectedPipeline?.id || '',
    selectPipeline,
    stages,
    deals,
    sortedDealsByStage,
    agents,
    channels,
    rolesByAccount,
    isLoading,
    error,
    actionError,
    clearActionError: () => setActionError(null),
    pendingDealIds,
    syncVersion,
    isAdminForCurrentPipeline: isAdminForAccount(selectedPipeline?.accountId),
    isAdminForAccount,
    refresh: () => loadCRMData(),
    searchContactsForAccount,
    loadAccountCreationContext,
    loadConversationsForContact,
    loadContactCRMContext,
    createDeal,
    moveDealStage,
    updateDeal,
    loadDealDetailsData,
    addDealNote,
    renamePipeline,
    updateStageSettings,
    reorderStages,
    createStage,
    findOpenDealByContactInCurrentScope,
    openDealByIdInWorkspace,
  };
}
