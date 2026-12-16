import { useEffect, useMemo, useRef, useState } from 'react';
import { ensureSupabaseConfig, isSupabaseConfigured, supabase } from '../lib/supabase';
import { Message, SanitizedMetaAdReferral } from '../types';
import {
  extractMetaAdReferral,
  findLatestMetaAdReferralInMessages,
  LatestConversationAdReferral,
  pickMoreRecentAdReferral,
} from '../utils/metaReferral';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface AuthorizedReferralQueryScope {
  accountId: string;
  conversationId: string;
}

/**
 * Valida estritamente o escopo multiempresa antes de consultar mensagens no Supabase.
 * Nunca utiliza 'all', fallback de índice 0 ou consulta sem account_id.
 */
export function resolveAuthorizedReferralQueryScope(params: {
  conversationId?: string | null;
  conversationAccountId?: string | null;
  currentAccountId: string;
  allowedAccountIds: string[];
}): AuthorizedReferralQueryScope | null {
  const convId = typeof params.conversationId === 'string' ? params.conversationId.trim() : '';
  if (!convId || !UUID_REGEX.test(convId)) {
    return null;
  }

  const currentAcc = typeof params.currentAccountId === 'string' ? params.currentAccountId.trim() : '';
  if (!currentAcc) {
    return null;
  }

  const validAllowedIds = (params.allowedAccountIds || [])
    .map((id) => (typeof id === 'string' ? id.trim() : ''))
    .filter((id) => Boolean(id) && id !== 'all' && UUID_REGEX.test(id));

  if (validAllowedIds.length === 0) {
    return null;
  }

  const targetAccountId =
    typeof params.conversationAccountId === 'string' ? params.conversationAccountId.trim() : '';

  if (!targetAccountId || targetAccountId === 'all' || !UUID_REGEX.test(targetAccountId)) {
    return null;
  }

  if (!validAllowedIds.includes(targetAccountId)) {
    return null;
  }

  if (currentAcc !== 'all' && targetAccountId !== currentAcc) {
    return null;
  }

  return {
    accountId: targetAccountId,
    conversationId: convId,
  };
}

/**
 * Consulta no Supabase (via cliente autenticado com RLS, sem service_role)
 * o anúncio Meta mais recente em todo o histórico da conversa,
 * mesmo quando mensagens antigas não estão carregadas na paginação do chat.
 */
export async function fetchLatestConversationAdReferral(
  scope: AuthorizedReferralQueryScope,
  client: Pick<typeof supabase, 'from'> = supabase
): Promise<LatestConversationAdReferral | null> {
  const { data, error } = await client
    .from('messages')
    .select('id, conversation_id, account_id, sender_type, created_at, metadata')
    .eq('account_id', scope.accountId)
    .eq('conversation_id', scope.conversationId)
    .eq('metadata->referral->>source_type', 'ad')
    .order('created_at', { ascending: false })
    .limit(5);

  if (error || !Array.isArray(data)) {
    return null;
  }

  for (const row of data as any[]) {
    if (!row) continue;
    if (String(row.account_id || '') !== scope.accountId) continue;
    if (String(row.conversation_id || '') !== scope.conversationId) continue;

    const rawSender = String(row.sender_type || '').toLowerCase().trim();
    if (rawSender === 'system' || row.metadata?.isSystemEvent === true) continue;

    const isIncoming =
      rawSender === '' ||
      rawSender === 'contact' ||
      rawSender === 'customer' ||
      rawSender === 'client' ||
      rawSender === 'lead';
    if (!isIncoming) continue;

    const referral = extractMetaAdReferral(row.metadata);
    if (!referral) continue;

    return {
      referral,
      messageId: String(row.id),
      createdAt: typeof row.created_at === 'string' ? row.created_at : undefined,
    };
  }

  return null;
}

interface UseConversationAdReferralParams {
  conversationId?: string | null;
  conversationAccountId?: string | null;
  currentAccountId: string;
  allowedAccountIds: string[];
  loadedMessages: Message[];
  enabled: boolean;
}

export function useConversationAdReferral({
  conversationId,
  conversationAccountId,
  currentAccountId,
  allowedAccountIds,
  loadedMessages,
  enabled,
}: UseConversationAdReferralParams): {
  leadAdReferral: SanitizedMetaAdReferral | null;
  isLoading: boolean;
} {
  const allowedKey = useMemo(
    () => (allowedAccountIds || []).filter((id) => Boolean(id) && id !== 'all').join(','),
    [allowedAccountIds]
  );

  const authorizedAllowedIds = useMemo(
    () => (allowedKey ? allowedKey.split(',') : []),
    [allowedKey]
  );

  const queryScope = useMemo(
    () =>
      resolveAuthorizedReferralQueryScope({
        conversationId,
        conversationAccountId,
        currentAccountId,
        allowedAccountIds: authorizedAllowedIds,
      }),
    [conversationId, conversationAccountId, currentAccountId, authorizedAllowedIds]
  );

  // Cache em memória escopado por (currentAccountId + accountId + conversationId)
  const dbCacheRef = useRef<Map<string, LatestConversationAdReferral | null>>(new Map());
  const prevContextKeyRef = useRef<string>(`${currentAccountId}::${allowedKey}`);
  const prevMessagesLenRef = useRef<number>(loadedMessages.length);

  const contextKey = `${currentAccountId}::${allowedKey}`;
  if (prevContextKeyRef.current !== contextKey) {
    prevContextKeyRef.current = contextKey;
    dbCacheRef.current.clear();
  }

  const cacheEntryKey = queryScope
    ? `${currentAccountId}:${queryScope.accountId}:${queryScope.conversationId}`
    : null;

  const [dbResult, setDbResult] = useState<{
    key: string | null;
    data: LatestConversationAdReferral | null;
  }>({ key: null, data: null });
  const [isLoading, setIsLoading] = useState(false);

  // Mensagem mais recente em memória, respeitando estritamente o isolamento de empresa e conversa
  const memoryReferral = useMemo(() => {
    if (!conversationId) return null;

    if (currentAccountId && currentAccountId !== 'all' && conversationAccountId) {
      if (conversationAccountId !== currentAccountId) return null;
    }
    if (currentAccountId === 'all' && conversationAccountId && authorizedAllowedIds.length > 0) {
      if (!authorizedAllowedIds.includes(conversationAccountId)) return null;
    }

    const scopedMessages = loadedMessages.filter((m) => {
      if (m.conversationId && m.conversationId !== conversationId) return false;
      if (m.accountId && conversationAccountId && m.accountId !== conversationAccountId) return false;
      return true;
    });

    return findLatestMetaAdReferralInMessages(scopedMessages);
  }, [conversationId, conversationAccountId, currentAccountId, authorizedAllowedIds, loadedMessages]);

  // Se todas as mensagens da conversa foram limpas em memória, invalida o cache da conversa
  useEffect(() => {
    const prevLen = prevMessagesLenRef.current;
    prevMessagesLenRef.current = loadedMessages.length;
    if (prevLen > 0 && loadedMessages.length === 0 && cacheEntryKey) {
      dbCacheRef.current.delete(cacheEntryKey);
      setDbResult({ key: cacheEntryKey, data: null });
    }
  }, [loadedMessages.length, cacheEntryKey]);

  // Reset imediato ao trocar conversa ou empresa
  useEffect(() => {
    if (!cacheEntryKey) {
      setDbResult({ key: null, data: null });
      setIsLoading(false);
      return;
    }

    if (dbCacheRef.current.has(cacheEntryKey)) {
      setDbResult({
        key: cacheEntryKey,
        data: dbCacheRef.current.get(cacheEntryKey) || null,
      });
    } else {
      setDbResult({ key: cacheEntryKey, data: null });
    }
  }, [cacheEntryKey]);

  useEffect(() => {
    if (!enabled || !queryScope || !cacheEntryKey) {
      setIsLoading(false);
      return;
    }

    let cancelled = false;

    const run = async () => {
      try {
        await ensureSupabaseConfig();
        if (cancelled || !isSupabaseConfigured) {
          return;
        }

        if (!dbCacheRef.current.has(cacheEntryKey)) {
          setIsLoading(true);
        }

        const latest = await fetchLatestConversationAdReferral(queryScope);
        if (cancelled) return;

        dbCacheRef.current.set(cacheEntryKey, latest);
        setDbResult({ key: cacheEntryKey, data: latest });
      } catch (err) {
        if (!cancelled) {
          console.warn('[MetaReferral] Falha ao consultar origem do lead no Supabase:', err);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [enabled, queryScope, cacheEntryKey, loadedMessages.length]);

  const activeDbResult =
    cacheEntryKey && dbResult.key === cacheEntryKey ? dbResult.data : null;

  const resolvedLatest = useMemo(
    () => pickMoreRecentAdReferral(activeDbResult, memoryReferral),
    [activeDbResult, memoryReferral]
  );

  return {
    leadAdReferral: resolvedLatest?.referral || null,
    isLoading,
  };
}
