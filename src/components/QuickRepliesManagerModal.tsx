import React, { useState, useEffect, useMemo } from 'react';
import {
  Zap,
  X,
  Plus,
  Search,
  Pencil,
  Trash2,
  Power,
  Check,
  AlertCircle,
  Loader2,
  RefreshCw,
  ArrowLeft,
  Lock,
  Building2,
} from 'lucide-react';
import { Account, QuickReply } from '../types';
import {
  isValidQuickReplyShortcut,
  normalizeQuickReplyShortcutInput,
} from '../utils/quickReplies';
import {
  QuickReplyActionResult,
  QuickReplyMutationPayload,
} from '../hooks/useQuickReplies';

interface QuickRepliesManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  darkMode: boolean;
  currentAccount: Account;
  availableAccounts: Account[];
  initialAccountId?: string | null;
  initialStartCreate?: boolean;
  ensureFreshForAccount: (accountId?: string | null) => void;
  refreshAccountQuickReplies: (accountId: string) => Promise<void>;
  getQuickRepliesForAccount: (accountId?: string | null, onlyActive?: boolean) => QuickReply[];
  isLoadingAccount: (accountId?: string | null) => boolean;
  getErrorForAccount: (accountId?: string | null) => string | null;
  canManageAccount: (accountId?: string | null) => boolean;
  onCreateQuickReply: (payload: QuickReplyMutationPayload) => Promise<QuickReplyActionResult>;
  onUpdateQuickReply: (
    id: string,
    payload: QuickReplyMutationPayload
  ) => Promise<QuickReplyActionResult>;
  onToggleQuickReplyActive: (item: QuickReply) => Promise<QuickReplyActionResult>;
  onDeleteQuickReply: (id: string, accountId: string) => Promise<QuickReplyActionResult>;
}

type StatusFilter = 'all' | 'active' | 'inactive';

export const QuickRepliesManagerModal: React.FC<QuickRepliesManagerModalProps> = ({
  isOpen,
  onClose,
  darkMode,
  currentAccount,
  availableAccounts,
  initialAccountId,
  initialStartCreate = false,
  ensureFreshForAccount,
  refreshAccountQuickReplies,
  getQuickRepliesForAccount,
  isLoadingAccount,
  getErrorForAccount,
  canManageAccount,
  onCreateQuickReply,
  onUpdateQuickReply,
  onToggleQuickReplyActive,
  onDeleteQuickReply,
}) => {
  const realAccounts = useMemo(
    () => (availableAccounts || []).filter((acc) => acc.id && acc.id !== 'all'),
    [availableAccounts]
  );

  const resolveInitialAccountId = (): string => {
    if (
      initialAccountId &&
      initialAccountId !== 'all' &&
      realAccounts.some((acc) => acc.id === initialAccountId)
    ) {
      return initialAccountId;
    }
    if (
      currentAccount?.id &&
      currentAccount.id !== 'all' &&
      realAccounts.some((acc) => acc.id === currentAccount.id)
    ) {
      return currentAccount.id;
    }
    return realAccounts[0]?.id || '';
  };

  const [selectedAccountId, setSelectedAccountId] = useState<string>(resolveInitialAccountId);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [mode, setMode] = useState<'list' | 'form'>('list');
  const [editingItem, setEditingItem] = useState<QuickReply | null>(null);

  const [formName, setFormName] = useState('');
  const [formShortcut, setFormShortcut] = useState('');
  const [formContent, setFormContent] = useState('');
  const [formIsActive, setFormIsActive] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyRowId, setBusyRowId] = useState<string | null>(null);
  const [listActionError, setListActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    const targetAccId = resolveInitialAccountId();
    setSelectedAccountId(targetAccId);
    setSearchTerm('');
    setStatusFilter('all');
    setConfirmDeleteId(null);
    setListActionError(null);
    setFormError(null);

    if (targetAccId) {
      ensureFreshForAccount(targetAccId);
    }

    if (initialStartCreate && targetAccId && canManageAccount(targetAccId)) {
      setEditingItem(null);
      setFormName('');
      setFormShortcut('');
      setFormContent('');
      setFormIsActive(true);
      setMode('form');
    } else {
      setEditingItem(null);
      setMode('list');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialAccountId, initialStartCreate, currentAccount?.id]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (mode === 'form') {
          setMode('list');
          setFormError(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, mode, onClose]);

  if (!isOpen) return null;

  const canManage = canManageAccount(selectedAccountId);
  const items = getQuickRepliesForAccount(selectedAccountId, false);
  const isLoading = isLoadingAccount(selectedAccountId);
  const fetchError = getErrorForAccount(selectedAccountId);
  const selectedAccountObj =
    realAccounts.find((a) => a.id === selectedAccountId) || currentAccount;

  const activeCount = items.filter((i) => i.isActive).length;
  const inactiveCount = items.length - activeCount;

  const filteredItems = items.filter((item) => {
    if (statusFilter === 'active' && !item.isActive) return false;
    if (statusFilter === 'inactive' && item.isActive) return false;
    if (!searchTerm.trim()) return true;
    const q = searchTerm.toLowerCase().replace(/^\/+/, '');
    return (
      item.name.toLowerCase().includes(q) ||
      item.shortcut.toLowerCase().includes(q) ||
      item.content.toLowerCase().includes(q)
    );
  });

  const normalizedShortcutPreview = normalizeQuickReplyShortcutInput(formShortcut);

  const openCreateForm = () => {
    if (!canManage) return;
    setEditingItem(null);
    setFormName('');
    setFormShortcut('');
    setFormContent('');
    setFormIsActive(true);
    setFormError(null);
    setMode('form');
  };

  const openEditForm = (item: QuickReply) => {
    if (!canManage) return;
    setEditingItem(item);
    setFormName(item.name);
    setFormShortcut(item.shortcut);
    setFormContent(item.content);
    setFormIsActive(item.isActive);
    setFormError(null);
    setMode('form');
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !selectedAccountId) return;

    const cleanName = formName.trim();
    const cleanShortcut = normalizeQuickReplyShortcutInput(formShortcut);

    if (!cleanName) {
      setFormError('Informe o nome da resposta rápida.');
      return;
    }
    if (!isValidQuickReplyShortcut(cleanShortcut)) {
      setFormError(
        'O atalho deve começar com letra ou número e conter apenas letras minúsculas, números, ".", "_" ou "-".'
      );
      return;
    }
    if (!formContent.trim()) {
      setFormError('Informe o conteúdo da mensagem.');
      return;
    }

    const isDuplicate = items.some(
      (item) =>
        item.id !== editingItem?.id &&
        item.shortcut.toLowerCase() === cleanShortcut
    );
    if (isDuplicate) {
      setFormError(`Já existe uma resposta rápida com o atalho "/${cleanShortcut}" nesta empresa.`);
      return;
    }

    setIsSaving(true);
    setFormError(null);

    const payload: QuickReplyMutationPayload = {
      accountId: selectedAccountId,
      name: cleanName,
      shortcut: cleanShortcut,
      content: formContent,
      isActive: formIsActive,
    };

    const result = editingItem
      ? await onUpdateQuickReply(editingItem.id, payload)
      : await onCreateQuickReply(payload);

    setIsSaving(false);

    if (!result.success) {
      setFormError(result.error || 'Não foi possível salvar a resposta rápida.');
      return;
    }

    setMode('list');
    setEditingItem(null);
  };

  const handleToggleActive = async (item: QuickReply) => {
    if (!canManage) return;
    setBusyRowId(item.id);
    setListActionError(null);
    const res = await onToggleQuickReplyActive(item);
    setBusyRowId(null);
    if (!res.success) {
      setListActionError(res.error || 'Erro ao alterar status da resposta rápida.');
    }
  };

  const handleConfirmDelete = async (item: QuickReply) => {
    if (!canManage) return;
    setBusyRowId(item.id);
    setListActionError(null);
    const res = await onDeleteQuickReply(item.id, item.accountId);
    setBusyRowId(null);
    setConfirmDeleteId(null);
    if (!res.success) {
      setListActionError(res.error || 'Erro ao excluir resposta rápida.');
    }
  };

  const modalBgClass = darkMode
    ? 'bg-[#202c33] border-[#2f3b43] text-[#e9edef]'
    : 'bg-white border-[#e9edef] text-[#111b21]';

  const subSurfaceClass = darkMode
    ? 'bg-[#111b21] border-[#222e35]'
    : 'bg-[#f7f8fa] border-[#e9edef]';

  const inputClass = darkMode
    ? 'bg-[#111b21] border-[#2f3b43] text-[#e9edef] placeholder:text-[#8696a0]'
    : 'bg-white border-[#d1d7db] text-[#111b21] placeholder:text-[#667781]';

  const mutedTextClass = darkMode ? 'text-[#8696a0]' : 'text-[#54656f]';

  return (
    <div
      id="quick-replies-manager-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-xs animate-in fade-in duration-150"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className={`w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl border shadow-2xl overflow-hidden ${modalBgClass}`}
      >
        {/* Cabeçalho */}
        <div
          className={`px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0 ${
            darkMode ? 'border-[#2f3b43]' : 'border-[#e9edef]'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            {mode === 'form' ? (
              <button
                type="button"
                onClick={() => {
                  setMode('list');
                  setFormError(null);
                }}
                className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                  darkMode ? 'hover:bg-white/10 text-[#aebac1]' : 'hover:bg-gray-100 text-[#54656f]'
                }`}
                title="Voltar para a lista"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            ) : (
              <div className="w-9 h-9 rounded-xl bg-[#00a884]/15 text-[#00a884] flex items-center justify-center shrink-0">
                <Zap className="w-4.5 h-4.5" />
              </div>
            )}

            <div className="min-w-0">
              <h2 className="font-bold text-base truncate">
                {mode === 'form'
                  ? editingItem
                    ? 'Editar resposta rápida'
                    : 'Nova resposta rápida'
                  : 'Respostas rápidas'}
              </h2>
              <p className={`text-xs truncate ${mutedTextClass}`}>
                {selectedAccountObj?.name || 'Empresa ativa'} · Atalhos com "/" no chat
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {mode === 'list' && canManage && (
              <button
                type="button"
                id="btn-new-quick-reply"
                onClick={openCreateForm}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#00a884] hover:bg-[#02906f] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Nova resposta</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                darkMode ? 'hover:bg-white/10 text-[#8696a0]' : 'hover:bg-gray-100 text-[#54656f]'
              }`}
              title="Fechar"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Seletor de empresa quando no modo consolidado "all" */}
        {currentAccount?.id === 'all' && realAccounts.length > 1 && mode === 'list' && (
          <div
            className={`px-5 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 text-xs ${
              darkMode ? 'bg-[#182229] border-[#2f3b43]' : 'bg-[#f7f8fa] border-[#e9edef]'
            }`}
          >
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#00a884] shrink-0" />
              <span className={mutedTextClass}>Empresa selecionada:</span>
            </div>
            <select
              aria-label="Selecionar empresa"
              value={selectedAccountId}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedAccountId(nextId);
                setConfirmDeleteId(null);
                setListActionError(null);
                ensureFreshForAccount(nextId);
              }}
              className={`px-3 py-1.5 rounded-lg border text-xs font-medium outline-none focus:border-[#00a884] ${inputClass}`}
            >
              {realAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Corpo */}
        {mode === 'list' ? (
          <div className="flex-1 flex flex-col min-h-0">
            {/* Barra de busca e filtros */}
            <div className="px-5 pt-4 pb-3 space-y-3 shrink-0">
              {!canManage && (
                <div
                  className={`px-3.5 py-2.5 rounded-xl border flex items-center gap-2.5 text-xs ${subSurfaceClass}`}
                >
                  <Lock className="w-4 h-4 text-[#00a884] shrink-0" />
                  <span className={mutedTextClass}>
                    Somente administradores ou supervisores desta empresa podem criar, editar ou excluir respostas rápidas.
                  </span>
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                <div
                  className={`flex-1 flex items-center gap-2 px-3 py-2 rounded-lg border focus-within:border-[#00a884] transition-colors ${inputClass}`}
                >
                  <Search className={`w-4 h-4 shrink-0 ${mutedTextClass}`} />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Pesquisar por nome, /atalho ou mensagem"
                    className="w-full bg-transparent text-xs outline-none"
                  />
                  {searchTerm && (
                    <button
                      type="button"
                      onClick={() => setSearchTerm('')}
                      className={`${mutedTextClass} hover:text-[#00a884] cursor-pointer`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <div
                    className={`flex items-center p-1 rounded-lg border text-xs ${subSurfaceClass}`}
                  >
                    {(
                      [
                        { id: 'all', label: `Todas (${items.length})` },
                        { id: 'active', label: `Ativas (${activeCount})` },
                        { id: 'inactive', label: `Inativas (${inactiveCount})` },
                      ] as Array<{ id: StatusFilter; label: string }>
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setStatusFilter(tab.id)}
                        className={`px-2.5 py-1 rounded-md font-medium tabular-nums transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          statusFilter === tab.id
                            ? 'bg-[#00a884] text-white'
                            : `${mutedTextClass} hover:text-[#00a884]`
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => selectedAccountId && void refreshAccountQuickReplies(selectedAccountId)}
                    disabled={isLoading}
                    className={`p-2 rounded-lg border transition-colors cursor-pointer disabled:opacity-50 ${subSurfaceClass} ${mutedTextClass} hover:text-[#00a884]`}
                    title="Atualizar lista"
                  >
                    <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              {(listActionError || fetchError) && (
                <div className="px-3.5 py-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-between gap-2 text-xs text-rose-400">
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span className="truncate">{listActionError || fetchError}</span>
                  </div>
                  {fetchError && selectedAccountId && (
                    <button
                      type="button"
                      onClick={() => void refreshAccountQuickReplies(selectedAccountId)}
                      className="text-xs font-semibold underline shrink-0 cursor-pointer"
                    >
                      Tentar novamente
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Lista */}
            <div className="flex-1 overflow-y-auto px-5 pb-5">
              {isLoading && items.length === 0 ? (
                <div className="space-y-2.5">
                  {[0, 1, 2].map((s) => (
                    <div
                      key={s}
                      className={`p-4 rounded-xl border animate-pulse space-y-2 ${subSurfaceClass}`}
                    >
                      <div className="flex items-center justify-between">
                        <div className={`h-3.5 w-44 rounded ${darkMode ? 'bg-[#2a3942]' : 'bg-gray-200'}`} />
                        <div className={`h-3 w-16 rounded ${darkMode ? 'bg-[#2a3942]' : 'bg-gray-200'}`} />
                      </div>
                      <div className={`h-3 w-full rounded ${darkMode ? 'bg-[#2a3942]' : 'bg-gray-200'}`} />
                    </div>
                  ))}
                </div>
              ) : items.length === 0 ? (
                <div
                  className={`p-8 rounded-xl border text-center space-y-3 ${subSurfaceClass}`}
                >
                  <div className="w-11 h-11 rounded-full bg-[#00a884]/15 text-[#00a884] flex items-center justify-center mx-auto">
                    <Zap className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-semibold text-sm">
                      Nenhuma resposta rápida cadastrada
                    </h3>
                    <p className={`text-xs max-w-md mx-auto ${mutedTextClass}`}>
                      Cadastre atalhos como /saudacao, /pix ou /horario para agilizar o atendimento da sua equipe.
                    </p>
                  </div>
                  {canManage && (
                    <button
                      type="button"
                      onClick={openCreateForm}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#00a884] hover:bg-[#02906f] text-white text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Cadastrar primeira resposta rápida</span>
                    </button>
                  )}
                </div>
              ) : filteredItems.length === 0 ? (
                <div className={`p-6 rounded-xl border text-center text-xs ${subSurfaceClass} ${mutedTextClass}`}>
                  Nenhuma resposta rápida corresponde aos filtros atuais.
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredItems.map((item) => {
                    const isRowBusy = busyRowId === item.id;
                    const isConfirmingDelete = confirmDeleteId === item.id;

                    return (
                      <div
                        key={item.id}
                        className={`p-3.5 rounded-xl border transition-colors ${subSurfaceClass} ${
                          !item.isActive ? 'opacity-70' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                              <span className="font-semibold text-sm truncate">
                                {item.name}
                              </span>
                              <span className="font-mono text-xs text-[#00a884]">
                                /{item.shortcut}
                              </span>
                              <span className={`text-[11px] ${mutedTextClass}`}>
                                · {item.isActive ? 'Ativa' : 'Inativa'}
                              </span>
                            </div>

                            <p
                              className={`text-xs mt-1.5 whitespace-pre-wrap break-words line-clamp-3 leading-relaxed ${
                                darkMode ? 'text-[#d1d7db]' : 'text-[#3b4a54]'
                              }`}
                            >
                              {item.content}
                            </p>
                          </div>

                          {canManage && (
                            <div className="flex items-center gap-1 shrink-0">
                              {isConfirmingDelete ? (
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={isRowBusy}
                                    onClick={() => void handleConfirmDelete(item)}
                                    className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                                  >
                                    {isRowBusy ? 'Excluindo...' : 'Confirmar'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isRowBusy}
                                    onClick={() => setConfirmDeleteId(null)}
                                    className={`px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
                                      darkMode
                                        ? 'hover:bg-white/10 text-[#aebac1]'
                                        : 'hover:bg-gray-200 text-[#54656f]'
                                    }`}
                                  >
                                    Cancelar
                                  </button>
                                </div>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    disabled={isRowBusy}
                                    onClick={() => void handleToggleActive(item)}
                                    className={`p-1.5 rounded-lg transition-colors cursor-pointer disabled:opacity-50 ${
                                      item.isActive
                                        ? 'text-[#00a884] hover:bg-[#00a884]/15'
                                        : `${mutedTextClass} hover:bg-white/10`
                                    }`}
                                    title={item.isActive ? 'Desativar resposta' : 'Ativar resposta'}
                                  >
                                    {isRowBusy ? (
                                      <Loader2 className="w-4 h-4 animate-spin" />
                                    ) : (
                                      <Power className="w-4 h-4" />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isRowBusy}
                                    onClick={() => openEditForm(item)}
                                    className={`p-1.5 rounded-lg transition-colors cursor-pointer disabled:opacity-50 ${mutedTextClass} hover:text-[#00a884] hover:bg-[#00a884]/10`}
                                    title="Editar"
                                  >
                                    <Pencil className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isRowBusy}
                                    onClick={() => setConfirmDeleteId(item.id)}
                                    className={`p-1.5 rounded-lg transition-colors cursor-pointer disabled:opacity-50 ${mutedTextClass} hover:text-rose-400 hover:bg-rose-500/10`}
                                    title="Excluir"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Formulário de Criação / Edição */
          <form onSubmit={handleSaveForm} className="flex-1 overflow-y-auto p-5 space-y-4">
            {formError && (
              <div className="px-3.5 py-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center gap-2 text-xs text-rose-400">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold mb-1.5">
                  Nome da resposta rápida
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Ex: Saudação inicial"
                  className={`w-full px-3 py-2 rounded-lg border text-xs outline-none focus:border-[#00a884] ${inputClass}`}
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5">
                  Atalho (digitado após /)
                </label>
                <div
                  className={`flex items-center rounded-lg border focus-within:border-[#00a884] overflow-hidden ${inputClass}`}
                >
                  <span
                    className={`px-2.5 py-2 text-xs font-mono font-bold border-r select-none ${
                      darkMode
                        ? 'bg-[#182229] border-[#2f3b43] text-[#00a884]'
                        : 'bg-[#f0f2f5] border-[#d1d7db] text-[#00a884]'
                    }`}
                  >
                    /
                  </span>
                  <input
                    type="text"
                    maxLength={60}
                    value={formShortcut}
                    onChange={(e) => setFormShortcut(e.target.value)}
                    placeholder="saudacao"
                    className="w-full px-2.5 py-2 bg-transparent text-xs font-mono outline-none"
                  />
                </div>
                <p className={`text-[11px] mt-1 ${mutedTextClass}`}>
                  {normalizedShortcutPreview
                    ? `Será acionado ao digitar /${normalizedShortcutPreview}`
                    : 'Use letras minúsculas, números, ".", "_" ou "-"'}
                </p>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold">
                  Conteúdo da mensagem
                </label>
                <span className={`text-[11px] tabular-nums ${mutedTextClass}`}>
                  {formContent.length} caracteres
                </span>
              </div>
              <textarea
                rows={6}
                value={formContent}
                onChange={(e) => setFormContent(e.target.value)}
                placeholder="Digite a mensagem completa. Quebras de linha, emojis e links serão preservados."
                className={`w-full px-3 py-2.5 rounded-lg border text-xs leading-relaxed outline-none focus:border-[#00a884] resize-y ${inputClass}`}
              />
            </div>

            <label
              className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer ${subSurfaceClass}`}
            >
              <div>
                <div className="text-xs font-semibold">Resposta rápida ativa</div>
                <div className={`text-[11px] ${mutedTextClass}`}>
                  Quando desativada, permanece salva mas não aparece ao digitar "/"
                </div>
              </div>
              <input
                type="checkbox"
                checked={formIsActive}
                onChange={(e) => setFormIsActive(e.target.checked)}
                className="w-4 h-4 accent-[#00a884] cursor-pointer"
              />
            </label>

            <div className="pt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setMode('list');
                  setFormError(null);
                }}
                disabled={isSaving}
                className={`px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                  darkMode
                    ? 'bg-white/10 hover:bg-white/15 text-[#e9edef]'
                    : 'bg-gray-100 hover:bg-gray-200 text-[#111b21]'
                }`}
              >
                Cancelar
              </button>
              <button
                type="submit"
                id="btn-save-quick-reply"
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#00a884] hover:bg-[#02906f] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Salvando...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>{editingItem ? 'Salvar alterações' : 'Criar resposta'}</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
