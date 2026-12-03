import React, { useEffect, useRef } from 'react';
import {
  Zap,
  CornerDownLeft,
  Settings2,
  Plus,
  Loader2,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { QuickReply } from '../types';

interface QuickRepliesMenuProps {
  isOpen: boolean;
  darkMode: boolean;
  query: string;
  items: QuickReply[];
  totalActiveCount: number;
  totalAccountCount: number;
  activeIndex: number;
  isLoading: boolean;
  error: string | null;
  canManage: boolean;
  onChangeActiveIndex: (index: number) => void;
  onSelect: (item: QuickReply) => void;
  onClose: () => void;
  onOpenManager: (startCreate?: boolean) => void;
  onRetry?: () => void;
}

export const QuickRepliesMenu: React.FC<QuickRepliesMenuProps> = ({
  isOpen,
  darkMode,
  query,
  items,
  totalActiveCount,
  totalAccountCount,
  activeIndex,
  isLoading,
  error,
  canManage,
  onChangeActiveIndex,
  onSelect,
  onClose,
  onOpenManager,
  onRetry,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('#chat-input-textarea')) return;
      if (menuRef.current && !menuRef.current.contains(target)) {
        onClose();
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || items.length === 0) return;
    const clampedIndex = Math.max(0, Math.min(activeIndex, items.length - 1));
    const el = itemRefs.current[clampedIndex];
    if (el) {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [isOpen, activeIndex, items.length]);

  if (!isOpen) return null;

  const surfaceClass = darkMode
    ? 'bg-[#233138] border-[#2e3b43] text-[#e9edef] shadow-black/60'
    : 'bg-white border-[#e9edef] text-[#111b21] shadow-black/15';

  const headerFooterClass = darkMode
    ? 'bg-[#1f2c33] border-[#2e3b43] text-[#8696a0]'
    : 'bg-[#f7f8fa] border-[#e9edef] text-[#54656f]';

  const rowHoverClass = darkMode ? 'hover:bg-[#182229]' : 'hover:bg-[#f5f6f6]';
  const rowActiveClass = darkMode ? 'bg-[#182229]' : 'bg-[#f0f2f5]';
  const subTextClass = darkMode ? 'text-[#8696a0]' : 'text-[#54656f]';

  return (
    <div
      ref={menuRef}
      id="quick-replies-floating-menu"
      role="listbox"
      aria-label="Respostas rápidas"
      onMouseDown={(e) => {
        // Mantém o foco no textarea durante cliques no menu
        e.preventDefault();
      }}
      className={`absolute bottom-full left-0 right-0 mb-2 z-40 rounded-xl border shadow-2xl overflow-hidden animate-in fade-in slide-in-from-bottom-1 duration-150 ${surfaceClass}`}
    >
      {/* Cabeçalho compacto */}
      <div
        className={`px-3 py-2 border-b flex items-center justify-between gap-2 text-xs ${headerFooterClass}`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Zap className="w-3.5 h-3.5 text-[#00a884] shrink-0" />
          <span className={`font-semibold truncate ${darkMode ? 'text-[#e9edef]' : 'text-[#111b21]'}`}>
            Respostas rápidas
          </span>
          {query && (
            <span className="font-mono text-[#00a884] truncate">/{query}</span>
          )}
        </div>
        <span className="text-[11px] tabular-nums shrink-0">
          {items.length} {items.length === 1 ? 'opção' : 'opções'}
        </span>
      </div>

      {/* Lista / Estados */}
      <div className="max-h-60 sm:max-h-72 overflow-y-auto divide-y divide-transparent">
        {isLoading && totalAccountCount === 0 ? (
          <div className="p-2.5 space-y-2" aria-busy="true">
            {[0, 1, 2].map((skeleton) => (
              <div
                key={skeleton}
                className={`px-3 py-2.5 rounded-lg animate-pulse flex items-center gap-3 ${
                  darkMode ? 'bg-[#1b262c]' : 'bg-[#f5f6f6]'
                }`}
              >
                <div className="w-4 h-4 rounded bg-[#00a884]/25 shrink-0" />
                <div className="flex-1 space-y-1.5">
                  <div className={`h-3 w-40 rounded ${darkMode ? 'bg-[#2a3942]' : 'bg-gray-200'}`} />
                  <div className={`h-2.5 w-64 rounded ${darkMode ? 'bg-[#2a3942]' : 'bg-gray-200'}`} />
                </div>
              </div>
            ))}
          </div>
        ) : error && totalAccountCount === 0 ? (
          <div className="px-4 py-5 text-center space-y-2.5">
            <div className="flex items-center justify-center gap-2 text-xs text-rose-400">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[#00a884] hover:bg-[#00a884]/10 transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Tentar novamente</span>
              </button>
            )}
          </div>
        ) : totalActiveCount === 0 ? (
          <div className="px-4 py-5 text-center space-y-2.5">
            <p className={`text-xs ${subTextClass}`}>
              {totalAccountCount === 0
                ? 'Nenhuma resposta rápida cadastrada para esta empresa.'
                : 'Nenhuma resposta rápida ativa disponível para esta empresa.'}
            </p>
            {canManage && (
              <button
                type="button"
                id="btn-quick-reply-empty-create"
                onClick={() => onOpenManager(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#00a884] hover:bg-[#02906f] text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Cadastrar primeira resposta rápida</span>
              </button>
            )}
          </div>
        ) : items.length === 0 ? (
          <div className="px-4 py-5 text-center">
            <p className={`text-xs ${subTextClass}`}>
              Nenhum atalho encontrado para{' '}
              <span className="font-mono text-[#00a884]">/{query}</span>.
            </p>
          </div>
        ) : (
          <div className="p-1.5 space-y-0.5">
            {items.map((item, idx) => {
              const isHighlighted = idx === activeIndex;
              const compactPreview = item.content.replace(/\s*\n+\s*/g, ' ↵ ').trim();

              return (
                <button
                  key={item.id}
                  ref={(el) => {
                    itemRefs.current[idx] = el;
                  }}
                  type="button"
                  role="option"
                  aria-selected={isHighlighted}
                  onMouseEnter={() => onChangeActiveIndex(idx)}
                  onClick={() => onSelect(item)}
                  className={`w-full px-3 py-2 rounded-lg flex items-center gap-2.5 text-left transition-colors cursor-pointer ${
                    isHighlighted ? rowActiveClass : rowHoverClass
                  }`}
                >
                  <Zap
                    className={`w-4 h-4 shrink-0 transition-colors ${
                      isHighlighted ? 'text-[#00a884]' : subTextClass
                    }`}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline gap-2 min-w-0">
                      <span
                        className={`text-sm font-medium truncate ${
                          darkMode ? 'text-[#e9edef]' : 'text-[#111b21]'
                        }`}
                      >
                        {item.name}
                      </span>
                      <span className="font-mono text-xs text-[#00a884] shrink-0">
                        /{item.shortcut}
                      </span>
                    </div>
                    <p className={`text-xs truncate mt-0.5 ${subTextClass}`}>
                      {compactPreview}
                    </p>
                  </div>
                  <CornerDownLeft
                    className={`w-3.5 h-3.5 shrink-0 transition-opacity ${
                      isHighlighted
                        ? 'opacity-100 text-[#00a884]'
                        : 'opacity-40 ' + subTextClass
                    }`}
                  />
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Rodapé discreto */}
      <div
        className={`px-3 py-1.5 border-t flex items-center justify-between gap-2 text-[11px] ${headerFooterClass}`}
      >
        <span className="hidden sm:inline truncate">
          ↑↓ navegar · Enter selecionar · Esc fechar
        </span>
        <div className="flex items-center gap-2 ml-auto">
          {isLoading && totalAccountCount > 0 && (
            <Loader2 className="w-3 h-3 animate-spin text-[#00a884]" />
          )}
          <button
            type="button"
            id="btn-manage-quick-replies-from-menu"
            onClick={() => onOpenManager(false)}
            className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#00a884] hover:underline cursor-pointer whitespace-nowrap shrink-0"
          >
            <Settings2 className="w-3.5 h-3.5" />
            <span>{canManage ? 'Gerenciar respostas rápidas' : 'Ver respostas rápidas'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
