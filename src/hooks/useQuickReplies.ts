import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { Account, AccountUserRole, AuthUser, QuickReply } from '../types';
import { supabase, isSupabaseConfigured, ensureSupabaseConfig } from '../lib/supabase';
import {
  isValidQuickReplyShortcut,
  normalizeQuickReplyShortcutInput,
} from '../utils/quickReplies';

export const QUICK_REPLIES_CACHE_TTL_MS = 60_000;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const QUICK_REPLY_SELECT =
  'id, account_id, name, shortcut, content, is_active, created_by, updated_by, created_at, updated_at';

const MANAGER_ROLES = new Set<string>(['admin', 'owner', 'supervisor']);

interface CachedAccountQuickReplies {
  items: QuickReply[];
  fetchedAt: number;
}

export interface QuickReplyMutationPayload {
  accountId: string;
  name: string;
  shortcut: string;
  content: string;
  isActive?: boolean;
}

export interface QuickReplyActionResult {
  success: boolean;
  item?: QuickReply;
  error?: string;
}

function mapRowToQuickReply(row: any): QuickReply {
  return {
    id: String(row.id),
    accountId: String(row.account_id),
    name: String(row.name || ''),
    shortcut: String(row.shortcut || '').toLowerCase(),
    content: String(row.content || ''),
    isActive: row.is_active !== false,
    createdBy: row.created_by ?? null,
    updatedBy: row.updated_by ?? null,
    createdAt: row.created_at ?? undefined,
    updatedAt: row.updated_at ?? undefined,
  };
}

function sortQuickReplies(items: QuickReply[]): QuickReply[] {
  return [...items].sort((a, b) => a.shortcut.localeCompare(b.shortcut));
}

export function useQuickReplies(
  currentAccountId: string,
  user: AuthUser | null,
  availableAccounts: Account[],
  isAuthenticated: boolean
) {
  const [quickRepliesByAccount, setQuickRepliesByAccount] = useState<
    Record<string, QuickReply[]>
  >({});
  const [loadingByAccount, setLoadingByAccount] = useState<Record<string, boolean>>({});
  const [errorByAccount, setErrorByAccount] = useState<Record<string, string | null>>({});
  const [rolesByAccount, setRolesByAccount] = useState<Record<string, AccountUserRole>>({});

  const authorizedAccountIds = useMemo(
    () =>
      (availableAccounts || [])
        .map((acc) => acc?.id)
        .filter((id): id is string => Boolean(id) && id !== 'all' && UUID_REGEX.test(id)),
    [availableAccounts]
  );

  const authorizedIdsKey = useMemo(
    () => authorizedAccountIds.join(','),
    [authorizedAccountIds]
  );

  const userId = user?.id && UUID_REGEX.test(user.id) ? user.id : '';
  const contextKey = `${isAuthenticated ? 'auth' : 'anon'}::${userId}::${currentAccountId}::${authorizedIdsKey}`;

  const epochRef = useRef<number>(0);
  const prevContextKeyRef = useRef<string>(contextKey);

  const cacheRef = useRef<Map<string, CachedAccountQuickReplies>>(new Map());
  const inFlightAccountRef = useRef<Map<string, Promise<void>>>(new Map());
  const inFlightRolesRef = useRef<Promise<void> | null>(null);
  const loadedRolesUserRef = useRef<string>('');
  const authorizedIdsRef = useRef<string[]>(authorizedAccountIds);
  authorizedIdsRef.current = authorizedAccountIds;
  const userIdRef = useRef<string>(userId);
  userIdRef.current = userId;
  const rolesByAccountRef = useRef<Record<string, AccountUserRole>>(rolesByAccount);
  rolesByAccountRef.current = rolesByAccount;

  // Limpa cache, requisições em voo e incrementa época ao trocar de empresa ou fazer logout
  if (prevContextKeyRef.current !== contextKey) {
    prevContextKeyRef.current = contextKey;
    epochRef.current += 1;
    cacheRef.current.clear();
    inFlightAccountRef.current.clear();
  }

  useEffect(() => {
    if (!isAuthenticated || !userId) {
      epochRef.current += 1;
      cacheRef.current.clear();
      inFlightAccountRef.current.clear();
      inFlightRolesRef.current = null;
      loadedRolesUserRef.current = '';
      setQuickRepliesByAccount({});
      setLoadingByAccount({});
      setErrorByAccount({});
      setRolesByAccount({});
      return;
    }

    // Ao trocar de empresa, limpa estado visível anterior para evitar vazamento visual entre contextos
    setQuickRepliesByAccount({});
    setLoadingByAccount({});
    setErrorByAccount({});
  }, [contextKey, isAuthenticated, userId]);

  const syncUserRolesIfNeeded = useCallback(
    async (myEpoch: number, myUserId: string) => {
      if (!isSupabaseConfigured || !myUserId || loadedRolesUserRef.current === myUserId) {
        return;
      }
      if (inFlightRolesRef.current) {
        return inFlightRolesRef.current;
      }

      const promise = (async () => {
        try {
          await ensureSupabaseConfig();
          if (myEpoch !== epochRef.current || userIdRef.current !== myUserId) return;

          const { data, error } = await supabase
            .from('account_users')
            .select('account_id, role, is_ai_agent')
            .eq('user_id', myUserId);

          if (myEpoch !== epochRef.current || userIdRef.current !== myUserId || error || !data) {
            return;
          }

          const nextRoles: Record<string, AccountUserRole> = {};
          for (const row of data) {
            if (row && row.account_id && row.is_ai_agent !== true) {
              const role = String(row.role || 'agent').toLowerCase() as AccountUserRole;
              nextRoles[String(row.account_id)] = role;
            }
          }
          loadedRolesUserRef.current = myUserId;
          setRolesByAccount(nextRoles);
        } catch {
          // Mantém fallback seguro sem interromper o uso de respostas rápidas
        } finally {
          inFlightRolesRef.current = null;
        }
      })();

      inFlightRolesRef.current = promise;
      return promise;
    },
    []
  );

  const fetchQuickRepliesForAccount = useCallback(
    async (accountId: string, options?: { force?: boolean }): Promise<void> => {
      if (
        !isAuthenticated ||
        !userIdRef.current ||
        !accountId ||
        accountId === 'all' ||
        !UUID_REGEX.test(accountId) ||
        !authorizedIdsRef.current.includes(accountId)
      ) {
        return;
      }

      const cached = cacheRef.current.get(accountId);
      const isFresh =
        cached !== undefined && Date.now() - cached.fetchedAt < QUICK_REPLIES_CACHE_TTL_MS;

      if (!options?.force && isFresh) {
        return;
      }

      const existingFlight = inFlightAccountRef.current.get(accountId);
      if (existingFlight) {
        return existingFlight;
      }

      const myEpoch = epochRef.current;
      const myUserId = userIdRef.current;

      // Só exibe indicador de carregamento se ainda não houver cache exibível
      if (!cached) {
        setLoadingByAccount((prev) => (prev[accountId] ? prev : { ...prev, [accountId]: true }));
      }
      setErrorByAccount((prev) => (prev[accountId] ? { ...prev, [accountId]: null } : prev));

      const runPromise = (async () => {
        try {
          await ensureSupabaseConfig();
          if (myEpoch !== epochRef.current || userIdRef.current !== myUserId || !isSupabaseConfigured) {
            return;
          }

          void syncUserRolesIfNeeded(myEpoch, myUserId);

          const { data: sessionData } = await supabase.auth.getSession();
          if (
            myEpoch !== epochRef.current ||
            userIdRef.current !== myUserId ||
            !sessionData?.session?.access_token
          ) {
            return;
          }

          const { data, error } = await supabase
            .from('quick_replies')
            .select(QUICK_REPLY_SELECT)
            .eq('account_id', accountId)
            .order('shortcut', { ascending: true });

          // Proteção contra respostas assíncronas de contextos/empresas anteriores
          if (
            myEpoch !== epochRef.current ||
            userIdRef.current !== myUserId ||
            !authorizedIdsRef.current.includes(accountId)
          ) {
            return;
          }

          if (error) {
            setErrorByAccount((prev) => ({
              ...prev,
              [accountId]: 'Não foi possível carregar as respostas rápidas.',
            }));
            return;
          }

          const mapped = sortQuickReplies((data || []).map(mapRowToQuickReply));
          cacheRef.current.set(accountId, {
            items: mapped,
            fetchedAt: Date.now(),
          });

          setQuickRepliesByAccount((prev) => ({
            ...prev,
            [accountId]: mapped,
          }));
          setErrorByAccount((prev) => ({ ...prev, [accountId]: null }));
        } catch {
          if (myEpoch === epochRef.current && userIdRef.current === myUserId) {
            setErrorByAccount((prev) => ({
              ...prev,
              [accountId]: 'Erro de conexão ao carregar respostas rápidas.',
            }));
          }
        } finally {
          if (inFlightAccountRef.current.get(accountId) === runPromise) {
            inFlightAccountRef.current.delete(accountId);
          }
          if (myEpoch === epochRef.current && userIdRef.current === myUserId) {
            setLoadingByAccount((prev) => ({ ...prev, [accountId]: false }));
          }
        }
      })();

      inFlightAccountRef.current.set(accountId, runPromise);
      return runPromise;
    },
    [isAuthenticated, syncUserRolesIfNeeded]
  );

  // Carga única inicial por contexto de empresa
  useEffect(() => {
    if (!isAuthenticated || !userId || !isSupabaseConfigured) return;
    if (!currentAccountId) return;

    const myEpoch = epochRef.current;
    void syncUserRolesIfNeeded(myEpoch, userId);

    if (currentAccountId === 'all') {
      for (const accId of authorizedAccountIds) {
        void fetchQuickRepliesForAccount(accId);
      }
    } else if (UUID_REGEX.test(currentAccountId) && authorizedAccountIds.includes(currentAccountId)) {
      void fetchQuickRepliesForAccount(currentAccountId);
    }
  }, [
    isAuthenticated,
    userId,
    currentAccountId,
    authorizedAccountIds,
    fetchQuickRepliesForAccount,
    syncUserRolesIfNeeded,
  ]);

  // Revalidação leve sob demanda (ao abrir menu "/" ou gerenciador, somente se TTL de 60s expirou)
  const ensureFreshForAccount = useCallback(
    (accountId?: string | null) => {
      if (!accountId || accountId === 'all' || !UUID_REGEX.test(accountId)) return;
      if (!authorizedIdsRef.current.includes(accountId)) return;

      const cached = cacheRef.current.get(accountId);
      if (!cached || Date.now() - cached.fetchedAt >= QUICK_REPLIES_CACHE_TTL_MS) {
        void fetchQuickRepliesForAccount(accountId);
      }
    },
    [fetchQuickRepliesForAccount]
  );

  const canManageAccount = useCallback(
    (accountId?: string | null): boolean => {
      if (!accountId || accountId === 'all' || !authorizedIdsRef.current.includes(accountId)) {
        return false;
      }
      const roleForAccount = rolesByAccountRef.current[accountId];
      if (roleForAccount) {
        return MANAGER_ROLES.has(String(roleForAccount).toLowerCase());
      }
      if (user?.accountId === accountId && user?.role) {
        return MANAGER_ROLES.has(String(user.role).toLowerCase());
      }
      return false;
    },
    [user?.accountId, user?.role]
  );

  const getQuickRepliesForAccount = useCallback(
    (accountId?: string | null, onlyActive = false): QuickReply[] => {
      if (!accountId || accountId === 'all' || !authorizedIdsRef.current.includes(accountId)) {
        return [];
      }
      const list = quickRepliesByAccount[accountId] || [];
      return onlyActive ? list.filter((item) => item.isActive) : list;
    },
    [quickRepliesByAccount]
  );

  const isLoadingAccount = useCallback(
    (accountId?: string | null): boolean => {
      if (!accountId || accountId === 'all') return false;
      return Boolean(loadingByAccount[accountId]);
    },
    [loadingByAccount]
  );

  const getErrorForAccount = useCallback(
    (accountId?: string | null): string | null => {
      if (!accountId || accountId === 'all') return null;
      return errorByAccount[accountId] || null;
    },
    [errorByAccount]
  );

  const createQuickReply = useCallback(
    async (payload: QuickReplyMutationPayload): Promise<QuickReplyActionResult> => {
      const targetAccountId = payload.accountId;
      if (!authorizedIdsRef.current.includes(targetAccountId)) {
        return { success: false, error: 'Empresa não autorizada.' };
      }
      if (!canManageAccount(targetAccountId)) {
        return {
          success: false,
          error: 'Apenas administradores ou supervisores podem criar respostas rápidas.',
        };
      }

      const name = payload.name.trim();
      const shortcut = normalizeQuickReplyShortcutInput(payload.shortcut);
      const content = payload.content;

      if (!name) {
        return { success: false, error: 'Informe um nome para a resposta rápida.' };
      }
      if (!isValidQuickReplyShortcut(shortcut)) {
        return {
          success: false,
          error: 'O atalho deve iniciar com letra ou número e usar apenas letras, números, ".", "_" ou "-".',
        };
      }
      if (!content.trim()) {
        return { success: false, error: 'Informe o conteúdo da mensagem.' };
      }

      const existing = cacheRef.current.get(targetAccountId)?.items || [];
      if (existing.some((item) => item.shortcut.toLowerCase() === shortcut)) {
        return {
          success: false,
          error: `O atalho "/${shortcut}" já existe nesta empresa.`,
        };
      }

      const myEpoch = epochRef.current;

      try {
        await ensureSupabaseConfig();
        if (!isSupabaseConfigured) {
          return { success: false, error: 'Supabase não configurado.' };
        }

        const { data, error } = await supabase
          .from('quick_replies')
          .insert({
            account_id: targetAccountId,
            name,
            shortcut,
            content,
            is_active: payload.isActive !== false,
          })
          .select(QUICK_REPLY_SELECT)
          .single();

        if (error) {
          if (error.code === '23505') {
            return {
              success: false,
              error: `O atalho "/${shortcut}" já existe nesta empresa.`,
            };
          }
          if (error.code === '42501') {
            return {
              success: false,
              error: 'Sem permissão para cadastrar respostas rápidas nesta empresa.',
            };
          }
          return {
            success: false,
            error: 'Não foi possível salvar a resposta rápida.',
          };
        }

        const created = mapRowToQuickReply(data);

        if (myEpoch === epochRef.current && authorizedIdsRef.current.includes(targetAccountId)) {
          const prevItems = cacheRef.current.get(targetAccountId)?.items || [];
          const nextItems = sortQuickReplies([
            ...prevItems.filter((item) => item.id !== created.id),
            created,
          ]);
          cacheRef.current.set(targetAccountId, {
            items: nextItems,
            fetchedAt: Date.now(),
          });
          setQuickRepliesByAccount((prev) => ({
            ...prev,
            [targetAccountId]: nextItems,
          }));
        }

        return { success: true, item: created };
      } catch {
        return { success: false, error: 'Erro ao salvar resposta rápida.' };
      }
    },
    [canManageAccount]
  );

  const updateQuickReply = useCallback(
    async (
      id: string,
      payload: QuickReplyMutationPayload
    ): Promise<QuickReplyActionResult> => {
      const targetAccountId = payload.accountId;
      if (!id || !authorizedIdsRef.current.includes(targetAccountId)) {
        return { success: false, error: 'Empresa não autorizada.' };
      }
      if (!canManageAccount(targetAccountId)) {
        return {
          success: false,
          error: 'Apenas administradores ou supervisores podem editar respostas rápidas.',
        };
      }

      const name = payload.name.trim();
      const shortcut = normalizeQuickReplyShortcutInput(payload.shortcut);
      const content = payload.content;

      if (!name) {
        return { success: false, error: 'Informe um nome para a resposta rápida.' };
      }
      if (!isValidQuickReplyShortcut(shortcut)) {
        return {
          success: false,
          error: 'O atalho deve iniciar com letra ou número e usar apenas letras, números, ".", "_" ou "-".',
        };
      }
      if (!content.trim()) {
        return { success: false, error: 'Informe o conteúdo da mensagem.' };
      }

      const existing = cacheRef.current.get(targetAccountId)?.items || [];
      if (existing.some((item) => item.id !== id && item.shortcut.toLowerCase() === shortcut)) {
        return {
          success: false,
          error: `O atalho "/${shortcut}" já existe nesta empresa.`,
        };
      }

      const myEpoch = epochRef.current;

      try {
        await ensureSupabaseConfig();
        if (!isSupabaseConfigured) {
          return { success: false, error: 'Supabase não configurado.' };
        }

        // Nunca envia account_id, created_by, updated_by, created_at ou updated_at
        const { data, error } = await supabase
          .from('quick_replies')
          .update({
            name,
            shortcut,
            content,
            is_active: payload.isActive !== false,
          })
          .eq('id', id)
          .eq('account_id', targetAccountId)
          .select(QUICK_REPLY_SELECT)
          .single();

        if (error) {
          if (error.code === '23505') {
            return {
              success: false,
              error: `O atalho "/${shortcut}" já existe nesta empresa.`,
            };
          }
          if (error.code === '42501') {
            return {
              success: false,
              error: 'Sem permissão para editar respostas rápidas nesta empresa.',
            };
          }
          return {
            success: false,
            error: 'Não foi possível atualizar a resposta rápida.',
          };
        }

        const updated = mapRowToQuickReply(data);

        if (myEpoch === epochRef.current && authorizedIdsRef.current.includes(targetAccountId)) {
          const prevItems = cacheRef.current.get(targetAccountId)?.items || [];
          const nextItems = sortQuickReplies(
            prevItems.map((item) => (item.id === updated.id ? updated : item))
          );
          cacheRef.current.set(targetAccountId, {
            items: nextItems,
            fetchedAt: Date.now(),
          });
          setQuickRepliesByAccount((prev) => ({
            ...prev,
            [targetAccountId]: nextItems,
          }));
        }

        return { success: true, item: updated };
      } catch {
        return { success: false, error: 'Erro ao atualizar resposta rápida.' };
      }
    },
    [canManageAccount]
  );

  const toggleQuickReplyActive = useCallback(
    async (item: QuickReply): Promise<QuickReplyActionResult> => {
      return updateQuickReply(item.id, {
        accountId: item.accountId,
        name: item.name,
        shortcut: item.shortcut,
        content: item.content,
        isActive: !item.isActive,
      });
    },
    [updateQuickReply]
  );

  const deleteQuickReply = useCallback(
    async (id: string, accountId: string): Promise<QuickReplyActionResult> => {
      if (!id || !authorizedIdsRef.current.includes(accountId)) {
        return { success: false, error: 'Empresa não autorizada.' };
      }
      if (!canManageAccount(accountId)) {
        return {
          success: false,
          error: 'Apenas administradores ou supervisores podem excluir respostas rápidas.',
        };
      }

      const myEpoch = epochRef.current;

      try {
        await ensureSupabaseConfig();
        if (!isSupabaseConfigured) {
          return { success: false, error: 'Supabase não configurado.' };
        }

        const { error } = await supabase
          .from('quick_replies')
          .delete()
          .eq('id', id)
          .eq('account_id', accountId);

        if (error) {
          if (error.code === '42501') {
            return {
              success: false,
              error: 'Sem permissão para excluir respostas rápidas nesta empresa.',
            };
          }
          return {
            success: false,
            error: 'Não foi possível excluir a resposta rápida.',
          };
        }

        if (myEpoch === epochRef.current && authorizedIdsRef.current.includes(accountId)) {
          const prevItems = cacheRef.current.get(accountId)?.items || [];
          const nextItems = prevItems.filter((item) => item.id !== id);
          cacheRef.current.set(accountId, {
            items: nextItems,
            fetchedAt: Date.now(),
          });
          setQuickRepliesByAccount((prev) => ({
            ...prev,
            [accountId]: nextItems,
          }));
        }

        return { success: true };
      } catch {
        return { success: false, error: 'Erro ao excluir resposta rápida.' };
      }
    },
    [canManageAccount]
  );

  return {
    quickRepliesByAccount,
    rolesByAccount,
    ensureFreshForAccount,
    refreshAccountQuickReplies: (accountId: string) =>
      fetchQuickRepliesForAccount(accountId, { force: true }),
    getQuickRepliesForAccount,
    isLoadingAccount,
    getErrorForAccount,
    canManageAccount,
    createQuickReply,
    updateQuickReply,
    toggleQuickReplyActive,
    deleteQuickReply,
  };
}
