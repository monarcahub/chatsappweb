import React, { useState } from 'react';
import {
  MessageSquare,
  Sparkles,
  Smartphone,
  Play,
  CheckCircle2,
  ArrowRight,
  ShieldCheck,
  Bot,
  Clock,
  CreditCard,
  AlertCircle,
} from 'lucide-react';
import { Account, AuthUser, AccountSubscriptionStatus } from '../types';
import { formatSaoPauloFull } from '../utils/dateFormat';

interface OnboardingScreenProps {
  darkMode: boolean;
  account: Account;
  user: AuthUser;
  onOpenChannels: () => void;
  onOpenAIBrain: () => void;
  onOpenNewChat?: () => void;
  onGoToConversations?: () => void;
  onSkipToDashboard?: () => void;
  subscriptionStatus?: AccountSubscriptionStatus | null;
  isSubscriptionLoading?: boolean;
  onOpenSubscription?: () => void;
}

export const OnboardingScreen: React.FC<OnboardingScreenProps> = ({
  darkMode,
  account,
  user,
  onOpenChannels,
  onOpenAIBrain,
  onOpenNewChat,
  onGoToConversations,
  onSkipToDashboard,
  subscriptionStatus,
  isSubscriptionLoading = false,
  onOpenSubscription,
}) => {
  const [isPlayingVideo, setIsPlayingVideo] = useState(false);

  const handleStartConversations = onGoToConversations || onSkipToDashboard || onOpenNewChat;
  const showTrialBanner = Boolean(subscriptionStatus && subscriptionStatus.isTrial && !subscriptionStatus.isLegacy);
  const isTrialExpired = Boolean(
    showTrialBanner && (subscriptionStatus?.isExpired || subscriptionStatus?.daysRemaining === 0)
  );

  return (
    <div
      className={`h-full w-full overflow-y-auto p-4 pb-24 sm:p-8 flex flex-col items-center ${
        darkMode ? 'bg-[#111b21] text-[#e9edef]' : 'bg-[#f0f2f5] text-[#111b21]'
      }`}
    >
      <div className="w-full max-w-4xl space-y-6">
        {/* Welcome Header */}
        <div
          className={`rounded-2xl p-6 sm:p-8 border shadow-sm relative overflow-hidden ${
            darkMode ? 'bg-[#202c33] border-[#313d45]' : 'bg-white border-[#e9edef]'
          }`}
        >
          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-[#00a884]/15 text-[#00a884] mb-3">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Workspace Isolado e Seguro</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
                Boas-vindas ao ChatsApp Web, {account.name}!
              </h1>
              <p className={`text-sm mt-2 max-w-xl leading-relaxed ${darkMode ? 'text-[#8696a0]' : 'text-[#667781]'}`}>
                Olá <strong>{user.name}</strong>, seu ambiente corporativo foi criado com sucesso. Siga o guia abaixo para conectar seu canal e ativar seu Agente IA.
              </p>
            </div>

            <div className="shrink-0 flex flex-wrap items-center gap-3">
              {(onSkipToDashboard || onGoToConversations) && (
                <button
                  onClick={handleStartConversations}
                  className={`px-4 py-3 rounded-xl border text-sm font-semibold transition-all cursor-pointer ${
                    darkMode ? 'border-[#313d45] hover:bg-[#313d45] text-[#8696a0]' : 'border-gray-300 hover:bg-gray-100 text-gray-700'
                  }`}
                >
                  Ir para o Painel
                </button>
              )}
              <button
                onClick={onOpenChannels}
                className="px-5 py-3 rounded-xl bg-[#00a884] hover:bg-[#009374] text-white text-sm font-semibold shadow-md flex items-center gap-2 transition-all active:scale-[0.99] cursor-pointer"
              >
                <Smartphone className="w-4 h-4" />
                Conectar Canal
              </button>
            </div>
          </div>
        </div>

        {/* Trial Summary Banner (Only for accounts in trial, never for legacy_grandfathered) */}
        {showTrialBanner && subscriptionStatus && (
          <div
            id="onboarding-trial-banner"
            className={`rounded-2xl p-5 border shadow-sm transition-all ${
              isTrialExpired
                ? darkMode
                  ? 'bg-gradient-to-r from-rose-950/35 to-[#202c33] border-rose-500/40'
                  : 'bg-gradient-to-r from-rose-50 to-white border-rose-200'
                : darkMode
                ? 'bg-gradient-to-r from-[#1a2930] to-[#202c33] border-[#00a884]/35'
                : 'bg-gradient-to-r from-emerald-50 to-white border-emerald-200'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    isTrialExpired
                      ? darkMode
                        ? 'bg-rose-500/15 text-rose-400'
                        : 'bg-rose-100 text-rose-600'
                      : 'bg-[#00a884]/15 text-[#00a884]'
                  }`}
                >
                  {isTrialExpired ? <AlertCircle className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-sm font-bold">{subscriptionStatus.planName}</h2>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        isTrialExpired
                          ? darkMode
                            ? 'bg-rose-500/20 text-rose-400 border-rose-500/30'
                            : 'bg-rose-100 text-rose-600 border-rose-300'
                          : 'bg-[#00a884]/20 text-[#00a884] border-[#00a884]/30'
                      }`}
                    >
                      {isTrialExpired
                        ? 'Sua avaliação acabou'
                        : subscriptionStatus.daysRemaining !== null
                        ? `${subscriptionStatus.daysRemaining} ${subscriptionStatus.daysRemaining === 1 ? 'dia restante' : 'dias restantes'}`
                        : '7 dias gratuitos'}
                    </span>
                  </div>
                  <p
                    className={`text-xs mt-0.5 ${
                      isTrialExpired
                        ? darkMode
                          ? 'text-rose-300'
                          : 'text-rose-700'
                        : darkMode
                        ? 'text-[#8696a0]'
                        : 'text-[#667781]'
                    }`}
                  >
                    {isTrialExpired
                      ? 'Seu prazo de teste grátis expirou. Para voltar a usar a plataforma, é necessário assinar um plano.'
                      : subscriptionStatus.trialEndsAt
                      ? `Avaliação válida até ${formatSaoPauloFull(subscriptionStatus.trialEndsAt)}`
                      : 'Avaliação iniciada na criação da sua empresa'}
                  </p>
                </div>
              </div>

              {onOpenSubscription && (
                <button
                  type="button"
                  onClick={onOpenSubscription}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                    isTrialExpired
                      ? 'border-rose-500/50 bg-rose-600 hover:bg-rose-700 text-white'
                      : darkMode
                      ? 'border-[#00a884]/40 bg-[#111b21]/70 hover:bg-[#111b21] text-[#00a884]'
                      : 'border-[#00a884]/40 bg-white hover:bg-emerald-50 text-[#00a884]'
                  }`}
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>{isTrialExpired ? 'Assinar Plano' : 'Minha Assinatura'}</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div
                className={`p-3 rounded-xl border ${
                  darkMode ? 'bg-[#111b21]/70 border-[#2f3b43]' : 'bg-white border-emerald-100'
                }`}
              >
                <span className="text-[11px] text-[#8696a0] flex items-center gap-1">
                  <Clock className={`w-3 h-3 ${isTrialExpired ? 'text-rose-400' : 'text-[#00a884]'}`} />
                  Período Gratuito
                </span>
                <p
                  className={`font-bold mt-0.5 ${
                    isTrialExpired ? (darkMode ? 'text-rose-400' : 'text-rose-600') : ''
                  }`}
                >
                  {isTrialExpired
                    ? 'Sua avaliação acabou'
                    : subscriptionStatus.daysRemaining !== null
                    ? `${subscriptionStatus.daysRemaining} de 7 dias`
                    : '7 dias corridos'}
                </p>
              </div>
              <div
                className={`p-3 rounded-xl border ${
                  darkMode ? 'bg-[#111b21]/70 border-[#2f3b43]' : 'bg-white border-emerald-100'
                }`}
              >
                <span className="text-[11px] text-[#8696a0] flex items-center gap-1">
                  <Bot className="w-3 h-3 text-purple-400" />
                  Respostas da IA
                </span>
                <p className="font-bold mt-0.5">
                  {isSubscriptionLoading
                    ? '...'
                    : `${subscriptionStatus.aiEffectiveConsumed} / ${subscriptionStatus.aiQuota ?? 500} usadas`}
                </p>
              </div>
              <div
                className={`p-3 rounded-xl border ${
                  darkMode ? 'bg-[#111b21]/70 border-[#2f3b43]' : 'bg-white border-emerald-100'
                }`}
              >
                <span className="text-[11px] text-[#8696a0] flex items-center gap-1">
                  <Smartphone className="w-3 h-3 text-[#25d366]" />
                  Canais Ativos
                </span>
                <p className="font-bold mt-0.5">
                  {subscriptionStatus.activeChannelsCount} / {subscriptionStatus.maxActiveChannels ?? 1} ativo{' '}
                  <span className="font-normal text-[11px] text-[#8696a0]">(substituição permitida)</span>
                </p>
              </div>
            </div>

            <p className={`text-[11px] mt-3 leading-relaxed ${darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'}`}>
              {isTrialExpired
                ? 'Seu período de avaliação gratuita acabou. Para voltar a usar os canais e atendimentos normalmente, é necessário assinar um plano em Minha Assinatura. Seu histórico e configurações permanecem preservados.'
                : 'Se a franquia de 500 respostas terminar nesse teste, o atendimento humano continua disponível. Escolha agora um plano para seguir operando com todo o histórico preservado e sem limite de respostas.'}
            </p>
          </div>
        )}

        {/* Steps Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Passo 1: Conectar Canal */}
          <div
            className={`rounded-2xl p-5 border shadow-sm flex flex-col justify-between transition-all hover:border-[#00a884]/60 ${
              darkMode ? 'bg-[#202c33] border-[#313d45]' : 'bg-white border-[#e9edef]'
            }`}
          >
            <div>
              <div className="w-10 h-10 rounded-xl bg-[#25d366]/20 text-[#25d366] flex items-center justify-center font-bold text-sm mb-3">
                1
              </div>
              <h3 className="text-base font-bold mb-1">Conectar Canal</h3>
              <p className={`text-xs leading-relaxed mb-4 ${darkMode ? 'text-[#8696a0]' : 'text-[#667781]'}`}>
                WhatsApp, direct do Instagram, Telegram ou Chat do site.
              </p>
            </div>
            <button
              onClick={onOpenChannels}
              className={`w-full py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                darkMode ? 'bg-[#111b21] hover:bg-[#2a3942] text-[#00a884]' : 'bg-[#f0f2f5] hover:bg-[#e9edef] text-[#00a884]'
              }`}
            >
              <span>Gerenciar Canais</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Passo 2: Configurar IA */}
          <div
            className={`rounded-2xl p-5 border shadow-sm flex flex-col justify-between transition-all hover:border-[#00a884]/60 ${
              darkMode ? 'bg-[#202c33] border-[#313d45]' : 'bg-white border-[#e9edef]'
            }`}
          >
            <div>
              <div className="w-10 h-10 rounded-xl bg-purple-500/20 text-purple-400 flex items-center justify-center font-bold text-sm mb-3">
                2
              </div>
              <h3 className="text-base font-bold mb-1">Configurar Agente IA</h3>
              <p className={`text-xs leading-relaxed mb-4 ${darkMode ? 'text-[#8696a0]' : 'text-[#667781]'}`}>
                O Agente IA já está configurado e pronto para a sua empresa. Defina catálogo e regras de atendimento.
              </p>
            </div>
            <button
              onClick={onOpenAIBrain}
              className={`w-full py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                darkMode ? 'bg-[#111b21] hover:bg-[#2a3942] text-purple-400' : 'bg-[#f0f2f5] hover:bg-[#e9edef] text-purple-600'
              }`}
            >
              <Bot className="w-3.5 h-3.5" />
              <span>Personalizar IA</span>
            </button>
          </div>

          {/* Passo 3: Iniciar Conversa */}
          <div
            className={`rounded-2xl p-5 border shadow-sm flex flex-col justify-between transition-all hover:border-[#00a884]/60 ${
              darkMode ? 'bg-[#202c33] border-[#313d45]' : 'bg-white border-[#e9edef]'
            }`}
          >
            <div>
              <div className="w-10 h-10 rounded-xl bg-blue-500/20 text-blue-400 flex items-center justify-center font-bold text-sm mb-3">
                3
              </div>
              <h3 className="text-base font-bold mb-1">Novo Atendimento</h3>
              <p className={`text-xs leading-relaxed mb-4 ${darkMode ? 'text-[#8696a0]' : 'text-[#667781]'}`}>
                Inicie um atendimento direto digitando o número do WhatsApp de um cliente ou receba mensagens diretamente dos seus canais conectados.
              </p>
            </div>
            <button
              onClick={handleStartConversations}
              className={`w-full py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                darkMode ? 'bg-[#111b21] hover:bg-[#2a3942] text-blue-400' : 'bg-[#f0f2f5] hover:bg-[#e9edef] text-blue-600'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>comece a conversar!</span>
            </button>
          </div>
        </div>

        {/* Video Tutorial Card */}
        <div
          className={`rounded-2xl p-6 border shadow-sm ${
            darkMode ? 'bg-[#202c33] border-[#313d45]' : 'bg-white border-[#e9edef]'
          }`}
        >
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-red-500/15 text-red-500">
                <Play className="w-4 h-4 fill-current" />
              </div>
              <div>
                <h3 className="text-sm font-bold">Tutorial em Vídeo: Primeiros Passos</h3>
                <p className={`text-xs ${darkMode ? 'text-[#8696a0]' : 'text-[#667781]'}`}>
                  Aprenda a conectar seu WhatsApp e configurar o Agente IA em menos de 3 minutos
                </p>
              </div>
            </div>
            <span className="text-xs px-2 py-1 rounded bg-[#111b21] text-[#8696a0] font-mono">
              03:15
            </span>
          </div>

          <div
            onClick={() => setIsPlayingVideo(!isPlayingVideo)}
            className="w-full h-52 sm:h-72 rounded-xl bg-gradient-to-br from-[#111b21] via-[#1a2730] to-[#0b141a] border border-[#313d45] flex flex-col items-center justify-center relative cursor-pointer group overflow-hidden"
          >
            {isPlayingVideo ? (
              <div className="p-6 text-center max-w-md">
                <div className="w-12 h-12 rounded-full bg-[#00a884]/20 text-[#00a884] flex items-center justify-center mx-auto mb-3">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <h4 className="text-sm font-bold text-white mb-2">Tutorial Interativo Guiado</h4>
                <p className="text-xs text-[#8696a0] mb-4">
                  1. Abra a aba <strong>Canais</strong> no menu esquerdo.<br />
                  2. Clique em <strong>Adicionar Instância WhatsApp</strong>.<br />
                  3. Aponte a câmera do seu celular no QR Code para parear.
                </p>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenChannels();
                  }}
                  className="px-4 py-2 rounded-xl bg-[#00a884] text-white text-xs font-semibold"
                >
                  Ir para Conexão de Canais
                </button>
              </div>
            ) : (
              <>
                <div className="w-16 h-16 rounded-full bg-[#00a884] text-white flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform">
                  <Play className="w-7 h-7 fill-white translate-x-0.5" />
                </div>
                <span className="mt-4 text-xs font-medium text-white/90">
                  Clique para assistir o guia rápido
                </span>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
