import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BarChart3,
  Bot,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Database,
  Download,
  Globe,
  Info,
  Instagram,
  MessageSquare,
  RefreshCw,
  Search,
  Smartphone,
  User,
  Users,
} from 'lucide-react';
import { Account, ChannelType } from '../../types';
import { TelegramIcon } from '../TelegramIcon';
import { CHANNEL_REPORTS_RPC_SQL } from '../../data/channelReportsSql';
import {
  ReportChannelOption,
  fetchChannelMessageReport,
  fetchReportContext,
} from '../../services/channelReports';
import {
  ChannelReportData,
  ChannelReportRow,
  DEFAULT_REPORT_TIMEZONE,
  ReportPeriodPreset,
  ReportSortKey,
  buildChannelReportCsv,
  buildChannelReportCsvFilename,
  formatDateKeyBr,
  formatReportPercent,
  getPlatformDisplayLabel,
  resolveReportDateRange,
  sortChannelReportRows,
} from '../../utils/channelReports';

interface ChannelReportsSectionProps {
  darkMode: boolean;
  currentAccount?: Account | null;
  refreshTrigger?: number;
  initialReportData?: ChannelReportData | null; // Facilita testes unitários SSR sem rede
  initialChannels?: ReportChannelOption[];
}

const PERIOD_OPTIONS: Array<{ key: ReportPeriodPreset; label: string }> = [
  { key: 'today', label: 'Hoje' },
  { key: 'yesterday', label: 'Ontem' },
  { key: '7d', label: 'Últimos 7 dias' },
  { key: '30d', label: 'Últimos 30 dias' },
  { key: 'month', label: 'Este mês' },
  { key: 'custom', label: 'Personalizado' },
];

const PLATFORM_OPTIONS: Array<{ value: 'all' | ChannelType; label: string }> = [
  { value: 'all', label: 'Todas as plataformas' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'instagram', label: 'Instagram' },
  { value: 'telegram', label: 'Telegram' },
  { value: 'webchat', label: 'Chat do Site' },
];

const SORT_OPTIONS: Array<{ key: ReportSortKey; label: string }> = [
  { key: 'volume_desc', label: 'Maior volume' },
  { key: 'volume_asc', label: 'Menor volume' },
  { key: 'conversations_desc', label: 'Mais conversas' },
  { key: 'customer_desc', label: 'Mais msgs de clientes' },
  { key: 'ai_desc', label: 'Mais respostas da IA' },
  { key: 'human_desc', label: 'Mais msgs humanas' },
  { key: 'name_asc', label: 'Nome (A–Z)' },
];

const NUMBER_FORMATTER = new Intl.NumberFormat('pt-BR');

function renderPlatformIcon(type: ChannelType, className = 'w-4 h-4') {
  switch (type) {
    case 'instagram':
      return <Instagram className={`${className} text-pink-400 shrink-0`} />;
    case 'telegram':
      return <TelegramIcon className={`${className} text-sky-400 shrink-0`} />;
    case 'webchat':
      return <Globe className={`${className} text-teal-400 shrink-0`} />;
    case 'whatsapp':
    default:
      return <MessageSquare className={`${className} text-[#25d366] shrink-0`} />;
  }
}

export const ChannelReportsSection: React.FC<ChannelReportsSectionProps> = ({
  darkMode,
  currentAccount,
  refreshTrigger = 0,
  initialReportData = null,
  initialChannels = [],
}) => {
  const defaultRange = useMemo(
    () => resolveReportDateRange('30d', { timeZone: DEFAULT_REPORT_TIMEZONE }),
    []
  );

  const [periodPreset, setPeriodPreset] = useState<ReportPeriodPreset>('30d');
  const [customStart, setCustomStart] = useState<string>(defaultRange.startDateKey);
  const [customEnd, setCustomEnd] = useState<string>(defaultRange.endDateKey);
  const [platformFilter, setPlatformFilter] = useState<'all' | ChannelType>('all');
  const [selectedChannelIds, setSelectedChannelIds] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<ReportSortKey>('volume_desc');

  const [accountTimeZone, setAccountTimeZone] = useState<string>(
    initialReportData?.timeZone || DEFAULT_REPORT_TIMEZONE
  );
  const [availableChannels, setAvailableChannels] =
    useState<ReportChannelOption[]>(initialChannels);
  const [report, setReport] = useState<ChannelReportData | null>(initialReportData);
  const [isLoading, setIsLoading] = useState<boolean>(!initialReportData);
  const [localRefreshCounter, setLocalRefreshCounter] = useState<number>(0);

  const [isChannelPickerOpen, setIsChannelPickerOpen] = useState<boolean>(false);
  const [channelSearch, setChannelSearch] = useState<string>('');
  const channelPickerRef = useRef<HTMLDivElement>(null);

  const [showSqlDetails, setShowSqlDetails] = useState<boolean>(false);
  const [sqlCopied, setSqlCopied] = useState<boolean>(false);

  const requestSeqRef = useRef<number>(0);
  const availableChannelsRef = useRef<ReportChannelOption[]>(initialChannels);
  availableChannelsRef.current = availableChannels;

  const cardSurface = darkMode
    ? 'bg-[#202c33] border-[#2f3b43] text-[#e9edef]'
    : 'bg-white border-[#e9edef] text-[#111b21]';
  const subSurface = darkMode
    ? 'bg-[#182229] border-[#2f3b43]'
    : 'bg-[#f5f6f6] border-[#d1d7db]';
  const mutedText = darkMode ? 'text-[#8696a0]' : 'text-[#667781]';
  const dividerClass = darkMode ? 'border-[#2f3b43]/70' : 'border-[#e9edef]';

  // Fecha seletor de canais ao clicar fora
  useEffect(() => {
    if (!isChannelPickerOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (channelPickerRef.current && !channelPickerRef.current.contains(e.target as Node)) {
        setIsChannelPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isChannelPickerOpen]);

  // Carrega canais (ativos + inativos) e fuso horário da empresa ao trocar de conta
  useEffect(() => {
    if (initialReportData) return;
    const accountId = currentAccount?.id || '';
    if (!accountId || accountId === 'all') {
      setAvailableChannels([]);
      setSelectedChannelIds([]);
      setAccountTimeZone(DEFAULT_REPORT_TIMEZONE);
      return;
    }

    let cancelled = false;
    setSelectedChannelIds([]);

    void fetchReportContext(accountId).then((ctx) => {
      if (cancelled) return;
      availableChannelsRef.current = ctx.channels;
      setAvailableChannels(ctx.channels);
      setAccountTimeZone(ctx.timeZone);
      // Caso a RPC esteja ausente e o primeiro resultado veio antes da lista de canais, preenche a lista real
      setReport((prev) => {
        if (!prev || prev.status !== 'rpc_missing' || prev.channels.length > 0 || ctx.channels.length === 0) {
          return prev;
        }
        const rows: ChannelReportRow[] = ctx.channels.map((ch) => ({
          channelId: ch.id,
          channelName: ch.name,
          channelType: ch.type,
          platformLabel: ch.platformLabel,
          isActive: ch.isActive,
          customerMessages: 0,
          aiMessages: 0,
          humanPlatformMessages: 0,
          humanCoexistenceMessages: 0,
          humanTotalMessages: 0,
          totalMessages: 0,
          sharePercentage: 0,
          activeConversations: 0,
          hasActivity: false,
        }));
        return {
          ...prev,
          channels: rows,
          totals: {
            ...prev.totals,
            channelsCount: rows.length,
            channelsWithoutActivity: rows.length,
          },
        };
      });
    });

    return () => {
      cancelled = true;
    };
  }, [currentAccount?.id, initialReportData, refreshTrigger, localRefreshCounter]);

  // Limpa canais selecionados que não pertencem à plataforma filtrada
  const channelsForPlatform = useMemo(() => {
    if (platformFilter === 'all') return availableChannels;
    return availableChannels.filter((c) => c.type === platformFilter);
  }, [availableChannels, platformFilter]);

  const effectiveSelectedChannelIds = useMemo(() => {
    if (selectedChannelIds.length === 0) return [];
    const allowed = new Set(channelsForPlatform.map((c) => c.id));
    return selectedChannelIds.filter((id) => allowed.has(id));
  }, [selectedChannelIds, channelsForPlatform]);

  // Consulta agregada única no Supabase (sem baixar milhares de mensagens!)
  useEffect(() => {
    if (initialReportData) return;
    const accountId = currentAccount?.id || '';
    const mySeq = ++requestSeqRef.current;

    if (!accountId || accountId === 'all') {
      setIsLoading(false);
      const range = resolveReportDateRange(periodPreset, {
        timeZone: accountTimeZone,
        customStart,
        customEnd,
      });
      setReport({
        status: 'select_account',
        accountId,
        timeZone: accountTimeZone,
        range,
        channels: [],
        totals: {
          customerMessages: 0,
          aiMessages: 0,
          humanPlatformMessages: 0,
          humanCoexistenceMessages: 0,
          humanTotalMessages: 0,
          totalMessages: 0,
          activeConversations: 0,
          channelsCount: 0,
          activeChannelsWithActivity: 0,
          channelsWithoutActivity: 0,
          inactiveChannelsWithHistory: 0,
          divergentMessagesCount: 0,
          excludedSystemCount: 0,
          excludedPendingOrFailedCount: 0,
          unknownSenderCount: 0,
        },
        generatedAt: new Date().toISOString(),
      });
      return;
    }

    setIsLoading(true);
    void fetchChannelMessageReport(
      {
        accountId,
        preset: periodPreset,
        customStart,
        customEnd,
        channelIds: effectiveSelectedChannelIds,
        platformTypes: platformFilter === 'all' ? undefined : [platformFilter],
        timeZone: accountTimeZone,
      },
      availableChannelsRef.current
    )
      .then((result) => {
        if (mySeq !== requestSeqRef.current) return;
        setReport(result);
      })
      .catch((err) => {
        if (mySeq !== requestSeqRef.current) return;
        console.warn('Falha ao carregar relatório por canal:', err);
        setReport((prev) =>
          prev
            ? {
                ...prev,
                status: 'error',
                error: 'Não foi possível carregar o relatório neste momento.',
              }
            : null
        );
      })
      .finally(() => {
        if (mySeq === requestSeqRef.current) {
          setIsLoading(false);
        }
      });
  }, [
    currentAccount?.id,
    periodPreset,
    customStart,
    customEnd,
    platformFilter,
    effectiveSelectedChannelIds,
    accountTimeZone,
    refreshTrigger,
    localRefreshCounter,
    initialReportData,
  ]);

  const sortedChannels = useMemo<ChannelReportRow[]>(() => {
    if (!report) return [];
    return sortChannelReportRows(report.channels, sortBy);
  }, [report, sortBy]);

  const maxChannelVolume = useMemo(() => {
    return sortedChannels.reduce((max, row) => Math.max(max, row.totalMessages), 0);
  }, [sortedChannels]);

  const filteredChannelOptions = useMemo(() => {
    const term = channelSearch.trim().toLowerCase();
    if (!term) return channelsForPlatform;
    return channelsForPlatform.filter(
      (ch) =>
        ch.name.toLowerCase().includes(term) ||
        ch.platformLabel.toLowerCase().includes(term)
    );
  }, [channelsForPlatform, channelSearch]);

  const toggleChannelSelection = useCallback((channelId: string) => {
    setSelectedChannelIds((prev) =>
      prev.includes(channelId) ? prev.filter((id) => id !== channelId) : [...prev, channelId]
    );
  }, []);

  const handleSortHeaderClick = useCallback(
    (column: 'name' | 'customer' | 'ai' | 'human' | 'volume' | 'conversations') => {
      setSortBy((prev) => {
        if (column === 'volume') return prev === 'volume_desc' ? 'volume_asc' : 'volume_desc';
        if (column === 'name') return 'name_asc';
        if (column === 'customer') return 'customer_desc';
        if (column === 'ai') return 'ai_desc';
        if (column === 'human') return 'human_desc';
        return 'conversations_desc';
      });
    },
    []
  );

  const renderSortIcon = (column: 'name' | 'customer' | 'ai' | 'human' | 'volume' | 'conversations') => {
    if (column === 'volume') {
      if (sortBy === 'volume_desc') return <ArrowDown className="w-3 h-3 text-[#00a884]" />;
      if (sortBy === 'volume_asc') return <ArrowUp className="w-3 h-3 text-[#00a884]" />;
    }
    if (column === 'name' && sortBy === 'name_asc') return <ArrowUp className="w-3 h-3 text-[#00a884]" />;
    if (column === 'customer' && sortBy === 'customer_desc') return <ArrowDown className="w-3 h-3 text-[#00a884]" />;
    if (column === 'ai' && sortBy === 'ai_desc') return <ArrowDown className="w-3 h-3 text-[#00a884]" />;
    if (column === 'human' && sortBy === 'human_desc') return <ArrowDown className="w-3 h-3 text-[#00a884]" />;
    if (column === 'conversations' && sortBy === 'conversations_desc') return <ArrowDown className="w-3 h-3 text-[#00a884]" />;
    return <ArrowUpDown className="w-3 h-3 opacity-40" />;
  };

  const handleExportCsv = useCallback(() => {
    if (!report || report.status !== 'ready') return;
    const platformLabel =
      platformFilter === 'all'
        ? 'Todas as plataformas'
        : getPlatformDisplayLabel(platformFilter);
    const csv = buildChannelReportCsv(report, sortedChannels, {
      accountName: currentAccount?.name,
      platformFilterLabel: platformLabel,
    });
    const filename = buildChannelReportCsvFilename(currentAccount?.name, report.range);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  }, [report, sortedChannels, platformFilter, currentAccount?.name]);

  const handleCopySql = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(CHANNEL_REPORTS_RPC_SQL);
      setSqlCopied(true);
      window.setTimeout(() => setSqlCopied(false), 2500);
    } catch {
      setShowSqlDetails(true);
    }
  }, []);

  const canExport = Boolean(report && report.status === 'ready' && !isLoading);
  const selectedChannelsLabel =
    effectiveSelectedChannelIds.length === 0
      ? 'Todos os canais'
      : effectiveSelectedChannelIds.length === 1
      ? channelsForPlatform.find((c) => c.id === effectiveSelectedChannelIds[0])?.name || '1 canal'
      : `${effectiveSelectedChannelIds.length} canais selecionados`;

  const totals = report?.totals;
  const activeRange = report?.range || defaultRange;

  return (
    <div id="channel-reports-section" className="space-y-4 animate-in fade-in duration-150">
      {/* Cabeçalho do Relatório + Ações */}
      <div className={`p-4 rounded-xl border ${cardSurface}`}>
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <BarChart3 className="w-4.5 h-4.5 text-[#00a884] shrink-0" />
              <h2 className="font-bold text-sm sm:text-base">
                Relatório Comparativo por Canal
              </h2>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                  darkMode
                    ? 'bg-[#182229] border-[#2f3b43] text-[#aebac1]'
                    : 'bg-[#f5f6f6] border-[#d1d7db] text-[#54656f]'
                }`}
                title="Fuso horário utilizado para o recorte diário dos dados"
              >
                <Clock className="w-3 h-3 text-[#00a884]" />
                <span>{report?.timeZone || accountTimeZone}</span>
              </span>
            </div>
            <p className={`text-xs ${mutedText} flex items-center gap-1.5 flex-wrap`}>
              <Calendar className="w-3.5 h-3.5 shrink-0" />
              <span>
                Período: <strong className={darkMode ? 'text-[#e9edef]' : 'text-[#111b21]'}>{formatDateKeyBr(activeRange.startDateKey)}</strong> a{' '}
                <strong className={darkMode ? 'text-[#e9edef]' : 'text-[#111b21]'}>{formatDateKeyBr(activeRange.endDateKey)}</strong>
              </span>
              {totals && report?.status === 'ready' && (
                <span>
                  · {totals.channelsCount} {totals.channelsCount === 1 ? 'canal' : 'canais'} ({totals.activeChannelsWithActivity} com movimentação)
                </span>
              )}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              id="btn-refresh-channel-report"
              disabled={isLoading || currentAccount?.id === 'all'}
              onClick={() => setLocalRefreshCounter((c) => c + 1)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                darkMode
                  ? 'bg-[#182229] hover:bg-[#2a3942] border-[#2f3b43] text-[#e9edef]'
                  : 'bg-[#f5f6f6] hover:bg-[#e9edef] border-[#d1d7db] text-[#111b21]'
              }`}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Atualizar</span>
            </button>

            <button
              type="button"
              id="btn-export-channel-report-csv"
              disabled={!canExport}
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#00a884] hover:bg-[#02906f] text-white transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              title="Exportar relatório consolidado em CSV compatível com Excel em português"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar CSV</span>
            </button>
          </div>
        </div>

        {/* Barra de Filtros */}
        <div className={`mt-4 pt-4 border-t ${dividerClass} space-y-3`}>
          {/* Chips de Período */}
          <div className="flex flex-wrap gap-1.5">
            {PERIOD_OPTIONS.map((opt) => {
              const active = periodPreset === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  id={`report-period-${opt.key}`}
                  onClick={() => setPeriodPreset(opt.key)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#00a884] border-[#00a884] text-white'
                      : darkMode
                      ? 'bg-[#182229] border-[#2f3b43] text-[#aebac1] hover:bg-[#2a3942]'
                      : 'bg-[#f5f6f6] border-[#d1d7db] text-[#54656f] hover:bg-[#e9edef]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Datas personalizadas + Plataforma + Seletor multi-canal + Ordenação */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {periodPreset === 'custom' && (
              <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-2">
                <label className="flex-1 min-w-0">
                  <span className={`block text-[10px] font-semibold uppercase mb-1 ${mutedText}`}>
                    Data inicial
                  </span>
                  <input
                    type="date"
                    id="report-custom-start"
                    value={customStart}
                    onChange={(e) => setCustomStart(e.target.value)}
                    className={`w-full px-2.5 py-1.5 rounded-lg text-xs border outline-none focus:border-[#00a884] ${subSurface} ${
                      darkMode ? 'text-[#e9edef]' : 'text-[#111b21]'
                    }`}
                  />
                </label>
                <label className="flex-1 min-w-0">
                  <span className={`block text-[10px] font-semibold uppercase mb-1 ${mutedText}`}>
                    Data final
                  </span>
                  <input
                    type="date"
                    id="report-custom-end"
                    value={customEnd}
                    onChange={(e) => setCustomEnd(e.target.value)}
                    className={`w-full px-2.5 py-1.5 rounded-lg text-xs border outline-none focus:border-[#00a884] ${subSurface} ${
                      darkMode ? 'text-[#e9edef]' : 'text-[#111b21]'
                    }`}
                  />
                </label>
              </div>
            )}

            {/* Tipo de Plataforma */}
            <div>
              <label className={`block text-[10px] font-semibold uppercase mb-1 ${mutedText}`}>
                Plataforma
              </label>
              <select
                id="report-platform-filter"
                value={platformFilter}
                onChange={(e) => setPlatformFilter(e.target.value as 'all' | ChannelType)}
                className={`w-full px-2.5 py-1.5 rounded-lg text-xs border outline-none focus:border-[#00a884] cursor-pointer ${subSurface} ${
                  darkMode ? 'text-[#e9edef]' : 'text-[#111b21]'
                }`}
              >
                {PLATFORM_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Seletor Multi-Canal */}
            <div ref={channelPickerRef} className="relative">
              <span className={`block text-[10px] font-semibold uppercase mb-1 ${mutedText}`}>
                Canais
              </span>
              <button
                type="button"
                id="report-channel-picker-btn"
                onClick={() => setIsChannelPickerOpen((o) => !o)}
                className={`w-full px-2.5 py-1.5 rounded-lg text-xs border flex items-center justify-between gap-2 cursor-pointer transition-colors ${subSurface} ${
                  darkMode ? 'text-[#e9edef] hover:border-[#00a884]/60' : 'text-[#111b21] hover:border-[#00a884]/60'
                }`}
              >
                <span className="truncate">{selectedChannelsLabel}</span>
                <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-70" />
              </button>

              {isChannelPickerOpen && (
                <div
                  className={`absolute left-0 right-0 mt-1.5 z-30 rounded-xl border shadow-xl p-2 space-y-2 min-w-[240px] ${
                    darkMode
                      ? 'bg-[#202c33] border-[#313d45] text-[#e9edef]'
                      : 'bg-white border-[#d1d7db] text-[#111b21]'
                  }`}
                >
                  <div className="relative">
                    <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ${mutedText}`} />
                    <input
                      type="text"
                      value={channelSearch}
                      onChange={(e) => setChannelSearch(e.target.value)}
                      placeholder="Buscar canal..."
                      className={`w-full pl-8 pr-2.5 py-1.5 rounded-lg text-xs border outline-none focus:border-[#00a884] ${subSurface}`}
                    />
                  </div>

                  <div className="flex items-center justify-between text-[11px] px-1">
                    <button
                      type="button"
                      onClick={() => setSelectedChannelIds([])}
                      className="text-[#00a884] font-semibold hover:underline cursor-pointer"
                    >
                      Todos ({channelsForPlatform.length})
                    </button>
                    {effectiveSelectedChannelIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedChannelIds([])}
                        className={`${mutedText} hover:underline cursor-pointer`}
                      >
                        Limpar seleção
                      </button>
                    )}
                  </div>

                  <div className="max-h-56 overflow-y-auto space-y-0.5 pr-1">
                    {filteredChannelOptions.length === 0 ? (
                      <p className={`text-xs text-center py-3 ${mutedText}`}>
                        Nenhum canal encontrado.
                      </p>
                    ) : (
                      filteredChannelOptions.map((ch) => {
                        const checked = selectedChannelIds.includes(ch.id);
                        return (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => toggleChannelSelection(ch.id)}
                            className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs text-left cursor-pointer transition-colors ${
                              checked
                                ? darkMode
                                  ? 'bg-[#00a884]/15 text-[#e9edef]'
                                  : 'bg-emerald-50 text-[#111b21]'
                                : darkMode
                                ? 'hover:bg-[#2a3942]'
                                : 'hover:bg-[#f5f6f6]'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              {renderPlatformIcon(ch.type, 'w-3.5 h-3.5')}
                              <span className="truncate">{ch.name}</span>
                              {!ch.isActive && (
                                <span className={`px-1.5 py-0.2 rounded text-[9px] font-semibold border ${mutedText} ${dividerClass}`}>
                                  Inativo
                                </span>
                              )}
                            </span>
                            <span
                              className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                checked
                                  ? 'bg-[#00a884] border-[#00a884] text-white'
                                  : darkMode
                                  ? 'border-[#3b4a54]'
                                  : 'border-[#c5cdd2]'
                              }`}
                            >
                              {checked && <Check className="w-3 h-3" />}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Ordenação */}
            <div>
              <label className={`block text-[10px] font-semibold uppercase mb-1 ${mutedText}`}>
                Ordenar por
              </label>
              <select
                id="report-sort-select"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as ReportSortKey)}
                className={`w-full px-2.5 py-1.5 rounded-lg text-xs border outline-none focus:border-[#00a884] cursor-pointer ${subSurface} ${
                  darkMode ? 'text-[#e9edef]' : 'text-[#111b21]'
                }`}
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Estado: Selecionar empresa específica */}
      {report?.status === 'select_account' && (
        <div className={`p-5 rounded-xl border text-xs space-y-2 ${cardSurface}`}>
          <div className="flex items-center gap-2 font-bold text-sm text-[#00a884]">
            <BarChart3 className="w-4 h-4" />
            <span>Selecione uma empresa específica</span>
          </div>
          <p className={mutedText}>
            Para garantir isolamento multiempresa, fuso horário correto e comparação fiel entre canais, selecione uma empresa no seletor superior antes de visualizar o relatório.
          </p>
        </div>
      )}

      {/* Estado: Erro genérico */}
      {report?.status === 'error' && (
        <div
          className={`p-4 rounded-xl border flex items-start gap-3 text-xs ${
            darkMode
              ? 'bg-rose-950/30 border-rose-500/40 text-rose-100'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <AlertCircle className="w-4.5 h-4.5 text-rose-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold">Não foi possível carregar o relatório</p>
            <p>{report.error || 'Ocorreu um erro ao consultar os dados agregados no banco.'}</p>
          </div>
        </div>
      )}

      {/* Estado: RPC agregada ainda não aplicada no Supabase (SQL aditivo para revisão manual) */}
      {report?.status === 'rpc_missing' && (
        <div
          id="report-rpc-missing-banner"
          className={`p-4 rounded-xl border space-y-3 text-xs ${
            darkMode
              ? 'bg-amber-950/25 border-amber-500/40 text-amber-100'
              : 'bg-amber-50 border-amber-300 text-amber-950'
          }`}
        >
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="flex items-start gap-2.5">
              <Database className="w-4.5 h-4.5 text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold text-sm">
                  Função agregada pendente no Supabase
                </p>
                <p className="leading-relaxed opacity-90">
                  Para manter o desempenho e evitar baixar milhares de mensagens para o navegador, o relatório consolidado utiliza a função SQL <code className="font-mono font-semibold">get_channel_message_report</code>. Revise e aplique manualmente o SQL aditivo abaixo no SQL Editor do Supabase.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopySql}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-600 text-black cursor-pointer transition-colors"
              >
                {sqlCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{sqlCopied ? 'SQL copiado!' : 'Copiar SQL'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowSqlDetails((s) => !s)}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                  darkMode
                    ? 'border-amber-500/40 hover:bg-amber-500/15'
                    : 'border-amber-400 hover:bg-amber-100'
                }`}
              >
                <span>{showSqlDetails ? 'Ocultar SQL' : 'Ver SQL'}</span>
                {showSqlDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          {showSqlDetails && (
            <pre
              className={`max-h-72 overflow-auto rounded-lg p-3 text-[11px] font-mono leading-relaxed border ${
                darkMode
                  ? 'bg-[#0b141a] border-[#2f3b43] text-[#d1d7db]'
                  : 'bg-white border-amber-200 text-[#111b21]'
              }`}
            >
              {CHANNEL_REPORTS_RPC_SQL}
            </pre>
          )}
        </div>
      )}

      {/* Cards de Indicadores Gerais (KPIs) */}
      {report && report.status !== 'select_account' && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {/* Total de mensagens */}
            <div className={`p-3.5 rounded-xl border flex flex-col justify-between ${cardSurface}`}>
              <div className={`flex items-center justify-between mb-2 ${mutedText}`}>
                <span className="text-[10px] font-semibold uppercase tracking-wider">
                  Total de Mensagens
                </span>
                <MessageSquare className="w-4 h-4 text-[#00a884] shrink-0" />
              </div>
              <div id="kpi-total-messages" className="text-2xl font-bold">
                {isLoading ? '—' : NUMBER_FORMATTER.format(totals?.totalMessages || 0)}
              </div>
              <span className={`text-[10px] mt-1 ${mutedText}`}>
                Mensagens operacionais no período
              </span>
            </div>

            {/* Clientes */}
            <div className={`p-3.5 rounded-xl border flex flex-col justify-between ${cardSurface}`}>
              <div className={`flex items-center justify-between mb-2 ${mutedText}`}>
                <span className="text-[10px] font-semibold uppercase tracking-wider">
                  Clientes (Recebidas)
                </span>
                <MessageSquare className="w-4 h-4 text-amber-400 shrink-0" />
              </div>
              <div id="kpi-customer-messages" className="text-2xl font-bold text-amber-400">
                {isLoading ? '—' : NUMBER_FORMATTER.format(totals?.customerMessages || 0)}
              </div>
              <span className={`text-[10px] mt-1 ${mutedText}`}>
                {totals && totals.totalMessages > 0
                  ? `${formatReportPercent((totals.customerMessages / totals.totalMessages) * 100)} do volume`
                  : 'Entradas de clientes'}
              </span>
            </div>

            {/* IA */}
            <div className={`p-3.5 rounded-xl border flex flex-col justify-between ${cardSurface}`}>
              <div className={`flex items-center justify-between mb-2 ${mutedText}`}>
                <span className="text-[10px] font-semibold uppercase tracking-wider">
                  Respostas da IA
                </span>
                <Bot className="w-4 h-4 text-purple-400 shrink-0" />
              </div>
              <div id="kpi-ai-messages" className="text-2xl font-bold text-purple-400">
                {isLoading ? '—' : NUMBER_FORMATTER.format(totals?.aiMessages || 0)}
              </div>
              <span className={`text-[10px] mt-1 ${mutedText}`} title="Este número representa o volume operacional de respostas enviadas pela IA no período e não substitui a apuração oficial da franquia contratada exibida em Minha Assinatura.">
                Volume operacional (≠ franquia)
              </span>
            </div>

            {/* Humanos */}
            <div className={`p-3.5 rounded-xl border flex flex-col justify-between ${cardSurface}`}>
              <div className={`flex items-center justify-between mb-2 ${mutedText}`}>
                <span className="text-[10px] font-semibold uppercase tracking-wider">
                  Atendentes Humanos
                </span>
                <User className="w-4 h-4 text-[#53bdeb] shrink-0" />
              </div>
              <div id="kpi-human-messages" className="text-2xl font-bold text-[#53bdeb]">
                {isLoading ? '—' : NUMBER_FORMATTER.format(totals?.humanTotalMessages || 0)}
              </div>
              <span className={`text-[10px] mt-1 leading-tight ${mutedText}`}>
                Plat.: {NUMBER_FORMATTER.format(totals?.humanPlatformMessages || 0)} · Cel.:{' '}
                {NUMBER_FORMATTER.format(totals?.humanCoexistenceMessages || 0)}
              </span>
            </div>

            {/* Conversas com movimentação */}
            <div className={`p-3.5 rounded-xl border flex flex-col justify-between col-span-2 sm:col-span-1 ${cardSurface}`}>
              <div className={`flex items-center justify-between mb-2 ${mutedText}`}>
                <span className="text-[10px] font-semibold uppercase tracking-wider">
                  Conversas Ativas
                </span>
                <Users className="w-4 h-4 text-emerald-400 shrink-0" />
              </div>
              <div id="kpi-active-conversations" className="text-2xl font-bold text-emerald-400">
                {isLoading ? '—' : NUMBER_FORMATTER.format(totals?.activeConversations || 0)}
              </div>
              <span className={`text-[10px] mt-1 ${mutedText}`}>
                Com movimentação no período
              </span>
            </div>
          </div>

          {/* Avisos de Integridade dos Dados */}
          {totals && report.status === 'ready' && totals.divergentMessagesCount > 0 && (
            <div
              id="report-divergent-warning"
              className={`p-3 rounded-xl border flex items-start gap-2.5 text-xs ${
                darkMode
                  ? 'bg-amber-950/25 border-amber-500/35 text-amber-200'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                <strong>{NUMBER_FORMATTER.format(totals.divergentMessagesCount)}</strong>{' '}
                {totals.divergentMessagesCount === 1
                  ? 'mensagem possui canal divergente ou não associado'
                  : 'mensagens possuem canal divergente ou não associado'}{' '}
                entre <code className="font-mono">messages</code> e <code className="font-mono">conversations</code> (contabilizadas por empresa e período, pois não há canal confiável para aplicar filtro de canal, e não atribuídas silenciosamente a nenhum canal).
              </span>
            </div>
          )}

          {/* Gráfico de Barras Horizontais Empilhadas */}
          <div className={`p-4 rounded-xl border space-y-4 ${cardSurface}`}>
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h3 className="font-bold text-sm">
                  Volume Comparativo por Canal
                </h3>
                <p className={`text-[11px] ${mutedText}`}>
                  Distribuição empilhada de mensagens válidas por origem (escala proporcional ao canal de maior volume).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" />
                  <span>Clientes</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-purple-500" />
                  <span>IA</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#53bdeb]" />
                  <span>Atendentes (Plataforma)</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#00a884]" />
                  <span>Celular Físico (Coex.)</span>
                </span>
              </div>
            </div>

            {isLoading ? (
              <div className="space-y-3 py-2 animate-pulse">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="space-y-1.5">
                    <div className={`h-3 w-40 rounded ${darkMode ? 'bg-[#2a3942]' : 'bg-gray-200'}`} />
                    <div className={`h-5 w-full rounded-md ${darkMode ? 'bg-[#182229]' : 'bg-gray-100'}`} />
                  </div>
                ))}
              </div>
            ) : sortedChannels.length === 0 ? (
              <p className={`text-xs py-6 text-center ${mutedText}`}>
                Nenhum canal encontrado para os filtros selecionados.
              </p>
            ) : (
              <div id="channel-stacked-chart" className="space-y-3">
                {sortedChannels.map((ch) => {
                  const trackPercent =
                    maxChannelVolume > 0 ? (ch.totalMessages / maxChannelVolume) * 100 : 0;
                  const custWidth =
                    ch.totalMessages > 0 ? (ch.customerMessages / ch.totalMessages) * 100 : 0;
                  const aiWidth =
                    ch.totalMessages > 0 ? (ch.aiMessages / ch.totalMessages) * 100 : 0;
                  const platWidth =
                    ch.totalMessages > 0 ? (ch.humanPlatformMessages / ch.totalMessages) * 100 : 0;
                  const coexWidth =
                    ch.totalMessages > 0 ? (ch.humanCoexistenceMessages / ch.totalMessages) * 100 : 0;

                  return (
                    <div key={ch.channelId} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          {renderPlatformIcon(ch.channelType, 'w-3.5 h-3.5')}
                          <span className="font-semibold truncate">{ch.channelName}</span>
                          {!ch.isActive && (
                            <span
                              className={`px-1.5 py-0.2 rounded text-[9px] font-semibold border shrink-0 ${
                                darkMode
                                  ? 'bg-[#182229] border-[#3b4a54] text-[#8696a0]'
                                  : 'bg-gray-100 border-gray-300 text-gray-600'
                              }`}
                            >
                              Inativo
                            </span>
                          )}
                          {!ch.hasActivity && (
                            <span className={`text-[10px] shrink-0 ${mutedText}`}>
                              Sem movimentação
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0 text-[11px]">
                          <span className="font-bold">
                            {NUMBER_FORMATTER.format(ch.totalMessages)}
                          </span>
                          <span className={mutedText}>
                            ({formatReportPercent(ch.sharePercentage)})
                          </span>
                        </div>
                      </div>

                      <div
                        className={`h-4 rounded-md overflow-hidden w-full ${
                          darkMode ? 'bg-[#182229]' : 'bg-[#f0f2f5]'
                        }`}
                        title={`${ch.channelName} — Clientes: ${ch.customerMessages} | IA: ${ch.aiMessages} | Atendentes: ${ch.humanPlatformMessages} | Celular físico: ${ch.humanCoexistenceMessages}`}
                      >
                        {ch.totalMessages > 0 && (
                          <div
                            className="h-full flex overflow-hidden rounded-md transition-all duration-300"
                            style={{ width: `${Math.max(trackPercent, 1)}%` }}
                          >
                            {ch.customerMessages > 0 && (
                              <div
                                className="h-full bg-amber-500"
                                style={{ width: `${custWidth}%` }}
                                title={`Clientes: ${ch.customerMessages}`}
                              />
                            )}
                            {ch.aiMessages > 0 && (
                              <div
                                className="h-full bg-purple-500"
                                style={{ width: `${aiWidth}%` }}
                                title={`IA: ${ch.aiMessages}`}
                              />
                            )}
                            {ch.humanPlatformMessages > 0 && (
                              <div
                                className="h-full bg-[#53bdeb]"
                                style={{ width: `${platWidth}%` }}
                                title={`Atendentes (Plataforma): ${ch.humanPlatformMessages}`}
                              />
                            )}
                            {ch.humanCoexistenceMessages > 0 && (
                              <div
                                className="h-full bg-[#00a884]"
                                style={{ width: `${coexWidth}%` }}
                                title={`Celular Físico (Coexistência): ${ch.humanCoexistenceMessages}`}
                              />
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

          {/* Tabela Detalhada por Canal */}
          <div className={`rounded-xl border overflow-hidden ${cardSurface}`}>
            <div className={`px-4 py-3 border-b ${dividerClass} flex items-center justify-between gap-2 flex-wrap`}>
              <h3 className="font-bold text-sm">Detalhamento por Canal</h3>
              {totals && report.status === 'ready' && (
                <span className={`text-[11px] ${mutedText}`}>
                  {totals.channelsWithoutActivity}{' '}
                  {totals.channelsWithoutActivity === 1
                    ? 'canal sem movimentação'
                    : 'canais sem movimentação'}
                  {totals.inactiveChannelsWithHistory > 0
                    ? ` · ${totals.inactiveChannelsWithHistory} inativo(s) com histórico preservado`
                    : ''}
                </span>
              )}
            </div>

            <div className="overflow-x-auto">
              <table id="channel-reports-table" className="w-full text-xs text-left border-collapse min-w-[760px]">
                <thead>
                  <tr
                    className={`border-b text-[10px] uppercase tracking-wider font-semibold ${dividerClass} ${
                      darkMode ? 'bg-[#182229] text-[#8696a0]' : 'bg-[#f5f6f6] text-[#54656f]'
                    }`}
                  >
                    <th className="py-2.5 px-4">
                      <button
                        type="button"
                        onClick={() => handleSortHeaderClick('name')}
                        className="inline-flex items-center gap-1 hover:text-[#00a884] cursor-pointer uppercase"
                      >
                        <span>Canal</span>
                        {renderSortIcon('name')}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleSortHeaderClick('customer')}
                        className="inline-flex items-center gap-1 hover:text-[#00a884] cursor-pointer uppercase ml-auto"
                      >
                        <span>Clientes</span>
                        {renderSortIcon('customer')}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleSortHeaderClick('ai')}
                        className="inline-flex items-center gap-1 hover:text-[#00a884] cursor-pointer uppercase ml-auto"
                      >
                        <span>IA</span>
                        {renderSortIcon('ai')}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleSortHeaderClick('human')}
                        className="inline-flex items-center gap-1 hover:text-[#00a884] cursor-pointer uppercase ml-auto"
                      >
                        <span>Humanos</span>
                        {renderSortIcon('human')}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleSortHeaderClick('volume')}
                        className="inline-flex items-center gap-1 hover:text-[#00a884] cursor-pointer uppercase ml-auto"
                      >
                        <span>Total</span>
                        {renderSortIcon('volume')}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right">Participação</th>
                    <th className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleSortHeaderClick('conversations')}
                        className="inline-flex items-center gap-1 hover:text-[#00a884] cursor-pointer uppercase ml-auto"
                      >
                        <span>Conversas</span>
                        {renderSortIcon('conversations')}
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {isLoading ? (
                    <tr>
                      <td colSpan={7} className={`py-8 text-center ${mutedText}`}>
                        Carregando dados agregados dos canais...
                      </td>
                    </tr>
                  ) : sortedChannels.length === 0 ? (
                    <tr>
                      <td colSpan={7} className={`py-8 text-center ${mutedText}`}>
                        Nenhum canal encontrado para os filtros aplicados.
                      </td>
                    </tr>
                  ) : (
                    sortedChannels.map((ch) => (
                      <tr
                        key={ch.channelId}
                        className={`border-b transition-colors ${dividerClass} ${
                          darkMode ? 'hover:bg-[#2a3942]/45' : 'hover:bg-[#f5f6f6]'
                        } ${!ch.hasActivity ? 'opacity-70' : ''}`}
                      >
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            {renderPlatformIcon(ch.channelType, 'w-4 h-4')}
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-semibold">{ch.channelName}</span>
                                {!ch.isActive && (
                                  <span
                                    className={`px-1.5 py-0.2 rounded text-[9px] font-semibold border ${
                                      darkMode
                                        ? 'bg-[#182229] border-[#3b4a54] text-[#8696a0]'
                                        : 'bg-gray-100 border-gray-300 text-gray-600'
                                    }`}
                                  >
                                    Inativo
                                  </span>
                                )}
                                {!ch.hasActivity && (
                                  <span
                                    className={`px-1.5 py-0.2 rounded text-[9px] font-medium ${
                                      darkMode ? 'bg-[#182229] text-[#8696a0]' : 'bg-gray-100 text-gray-500'
                                    }`}
                                  >
                                    Sem movimentação
                                  </span>
                                )}
                              </div>
                              <div className={`text-[10px] ${mutedText}`}>{ch.platformLabel}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-medium text-amber-400">
                          {NUMBER_FORMATTER.format(ch.customerMessages)}
                        </td>
                        <td className="py-3 px-3 text-right font-medium text-purple-400">
                          {NUMBER_FORMATTER.format(ch.aiMessages)}
                        </td>
                        <td className="py-3 px-3 text-right">
                          <div className="font-medium text-[#53bdeb]">
                            {NUMBER_FORMATTER.format(ch.humanTotalMessages)}
                          </div>
                          {(ch.humanCoexistenceMessages > 0 || ch.humanPlatformMessages > 0) && (
                            <div className={`text-[10px] inline-flex items-center gap-1 ${mutedText}`}>
                              <span>P: {NUMBER_FORMATTER.format(ch.humanPlatformMessages)}</span>
                              <span>·</span>
                              <span className="inline-flex items-center gap-0.5 text-[#00a884]">
                                <Smartphone className="w-2.5 h-2.5" />
                                {NUMBER_FORMATTER.format(ch.humanCoexistenceMessages)}
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-bold">
                          {NUMBER_FORMATTER.format(ch.totalMessages)}
                        </td>
                        <td className={`py-3 px-3 text-right ${mutedText}`}>
                          {formatReportPercent(ch.sharePercentage)}
                        </td>
                        <td className="py-3 px-4 text-right font-medium">
                          {NUMBER_FORMATTER.format(ch.activeConversations)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {totals && sortedChannels.length > 0 && !isLoading && (
                  <tfoot>
                    <tr
                      className={`font-bold border-t-2 ${
                        darkMode
                          ? 'bg-[#182229] border-[#313d45] text-[#e9edef]'
                          : 'bg-[#f5f6f6] border-[#d1d7db] text-[#111b21]'
                      }`}
                    >
                      <td className="py-3 px-4">
                        Total Geral ({sortedChannels.length}{' '}
                        {sortedChannels.length === 1 ? 'canal' : 'canais'})
                      </td>
                      <td className="py-3 px-3 text-right text-amber-400">
                        {NUMBER_FORMATTER.format(totals.customerMessages)}
                      </td>
                      <td className="py-3 px-3 text-right text-purple-400">
                        {NUMBER_FORMATTER.format(totals.aiMessages)}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <div className="text-[#53bdeb]">
                          {NUMBER_FORMATTER.format(totals.humanTotalMessages)}
                        </div>
                        <div className={`text-[10px] font-normal ${mutedText}`}>
                          P: {NUMBER_FORMATTER.format(totals.humanPlatformMessages)} · Cel.:{' '}
                          {NUMBER_FORMATTER.format(totals.humanCoexistenceMessages)}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right">
                        {NUMBER_FORMATTER.format(totals.totalMessages)}
                      </td>
                      <td className="py-3 px-3 text-right">
                        {totals.totalMessages > 0 ? '100,0%' : '0,0%'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {NUMBER_FORMATTER.format(totals.activeConversations)}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>

          {/* Nota metodológica e transparência de contabilização */}
          <div
            className={`p-3.5 rounded-xl border text-[11px] flex items-start gap-2.5 ${
              darkMode
                ? 'bg-[#182229]/70 border-[#2f3b43] text-[#8696a0]'
                : 'bg-[#f5f6f6] border-[#e9edef] text-[#54656f]'
            }`}
          >
            <Info className="w-4 h-4 text-[#00a884] shrink-0 mt-0.5" />
            <div className="space-y-1 leading-relaxed">
              <p>
                <strong>Integridade da contagem:</strong> eventos técnicos e mensagens de sistema, bem como envios pendentes ou com falha, são desconsiderados. Histórico de canais inativos é preservado. O indicador <em>Respostas da IA</em> reflete o volume operacional do período e não substitui a apuração oficial da franquia contratada exibida em <em>Minha Assinatura</em>.
              </p>
              {totals &&
                report.status === 'ready' &&
                (totals.excludedSystemCount > 0 ||
                  totals.excludedPendingOrFailedCount > 0 ||
                  totals.unknownSenderCount > 0) && (
                  <p id="report-excluded-counts-note">
                    Desconsiderados no período (nos canais exibidos):{' '}
                    <strong>{NUMBER_FORMATTER.format(totals.excludedSystemCount)}</strong> evento(s) técnico(s)/sistema ·{' '}
                    <strong>{NUMBER_FORMATTER.format(totals.excludedPendingOrFailedCount)}</strong> envio(s) pendente(s)/falho(s) ou sem confirmação
                    {totals.unknownSenderCount > 0 && (
                      <>
                        {' '}·{' '}
                        <strong>{NUMBER_FORMATTER.format(totals.unknownSenderCount)}</strong> remetente(s) não classificado(s)
                      </>
                    )}
                    .
                  </p>
                )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
