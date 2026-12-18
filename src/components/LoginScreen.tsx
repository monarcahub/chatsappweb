import React, { useState, useRef, useEffect } from 'react';
import {
  MessageSquare,
  Lock,
  Mail,
  ArrowRight,
  ArrowLeft,
  Sparkles,
  UserPlus,
  LogIn,
  X,
  Shield,
  Eye,
  EyeOff,
  AlertCircle,
  Building2,
  Briefcase,
  UserCheck,
  Info,
  Gift,
  Bot,
  Smartphone,
  ChevronDown,
  ChevronUp,
  User,
  CheckCircle2,
  KeyRound,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isValidRecoveryEmail, validateRecoveryPassword } from '../lib/authRecovery';

interface LoginScreenProps {
  darkMode?: boolean;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ darkMode = true }) => {
  const {
    login,
    registerAccount,
    isPasswordRecovery,
    recoveryLinkError,
    passwordResetNotice,
    clearRecoveryLinkError,
    clearPasswordResetNotice,
    requestPasswordReset,
    completePasswordRecovery,
    cancelPasswordRecovery,
  } = useAuth();

  const [mode, setMode] = useState<'login' | 'register' | 'forgot_password'>('login');
  const [registerStep, setRegisterStep] = useState<1 | 2 | 3>(1);
  const [isTrialRulesOpen, setIsTrialRulesOpen] = useState(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [registerError, setRegisterError] = useState<string | null>(null);
  const [isPrivacyModalOpen, setIsPrivacyModalOpen] = useState(false);

  // Estado do fluxo "Esqueceu sua senha?"
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [isSendingRecovery, setIsSendingRecovery] = useState(false);
  const [recoveryRequestError, setRecoveryRequestError] = useState<string | null>(null);
  const [recoveryEmailSent, setRecoveryEmailSent] = useState(false);

  // Estado do fluxo de redefinição de senha (PASSWORD_RECOVERY)
  const [resetPassword, setResetPassword] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [showResetConfirmPassword, setShowResetConfirmPassword] = useState(false);
  const [isResettingPassword, setIsResettingPassword] = useState(false);
  const [resetPasswordError, setResetPasswordError] = useState<string | null>(null);

  // Form de cadastro de nova empresa
  const [newCompanyName, setNewCompanyName] = useState('');
  const [newCompanySegment, setNewCompanySegment] = useState('');
  const [newAdminName, setNewAdminName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newWhatsappPhone, setNewWhatsappPhone] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newConfirmPassword, setNewConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showNewConfirmPassword, setShowNewConfirmPassword] = useState(false);

  // Estado para detecção de empresa possivelmente já cadastrada
  const [duplicateWarning, setDuplicateWarning] = useState<{ message: string; detail: string } | null>(null);
  const [isAlreadyMemberModalOpen, setIsAlreadyMemberModalOpen] = useState(false);

  // Refs para foco e rolagem adequados ao navegar entre etapas
  const cardTopRef = useRef<HTMLDivElement>(null);
  const companyNameInputRef = useRef<HTMLInputElement>(null);
  const adminNameInputRef = useRef<HTMLInputElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);
  const prevStepRef = useRef<1 | 2 | 3>(1);

  useEffect(() => {
    if (mode !== 'register' || duplicateWarning) return;
    if (prevStepRef.current !== registerStep) {
      prevStepRef.current = registerStep;
      const targetInput =
        registerStep === 1
          ? companyNameInputRef.current
          : registerStep === 2
          ? adminNameInputRef.current
          : passwordInputRef.current;

      requestAnimationFrame(() => {
        if (cardTopRef.current) {
          const rect = cardTopRef.current.getBoundingClientRect();
          if (rect.top < 0 || rect.top > window.innerHeight * 0.4) {
            cardTopRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }
        }
        targetInput?.focus({ preventScroll: true });
      });
    }
  }, [registerStep, mode, duplicateWarning]);

  // Lista de países com DDI, bandeiras e placeholders
  const COUNTRY_OPTIONS = [
    { code: 'BR', name: 'Brasil', ddi: '+55', flag: '🇧🇷', placeholder: '(11) 99999-9999' },
    { code: 'US', name: 'Estados Unidos', ddi: '+1', flag: '🇺🇸', placeholder: '555-883-6346' },
    { code: 'PT', name: 'Portugal', ddi: '+351', flag: '🇵🇹', placeholder: '912 345 678' },
    { code: 'ES', name: 'Espanha', ddi: '+34', flag: '🇪🇸', placeholder: '612 345 678' },
    { code: 'AR', name: 'Argentina', ddi: '+54', flag: '🇦🇷', placeholder: '9 11 1234-5678' },
    { code: 'MX', name: 'México', ddi: '+52', flag: '🇲🇽', placeholder: '55 1234 5678' },
    { code: 'GB', name: 'Reino Unido', ddi: '+44', flag: '🇬🇧', placeholder: '7911 123456' },
    { code: 'FR', name: 'França', ddi: '+33', flag: '🇫🇷', placeholder: '6 12 34 56 78' },
    { code: 'DE', name: 'Alemanha', ddi: '+49', flag: '🇩🇪', placeholder: '151 23456789' },
    { code: 'IT', name: 'Itália', ddi: '+39', flag: '🇮🇹', placeholder: '312 345 6789' },
    { code: 'CL', name: 'Chile', ddi: '+56', flag: '🇨🇱', placeholder: '9 1234 5678' },
    { code: 'UY', name: 'Uruguai', ddi: '+598', flag: '🇺🇾', placeholder: '91 234 567' },
    { code: 'PY', name: 'Paraguai', ddi: '+595', flag: '🇵🇾', placeholder: '981 123456' },
    { code: 'CO', name: 'Colômbia', ddi: '+57', flag: '🇨🇴', placeholder: '300 123 4567' },
    { code: 'PE', name: 'Peru', ddi: '+51', flag: '🇵🇪', placeholder: '912 345 678' },
    { code: 'OTHER', name: 'Outro País', ddi: '+', flag: '🌐', placeholder: 'Ex: +1 555-883-6346' },
  ];

  const [selectedCountry, setSelectedCountry] = useState(COUNTRY_OPTIONS[0]);

  // Formatação flexível para telefone local ou internacional
  const formatPhone = (val: string, countryCode: string = 'BR') => {
    if (countryCode !== 'BR') {
      // Para números de outros países, permite caracteres internacionais de forma limpa
      return val.replace(/[^\d\s\-()+]/g, '');
    }
    const digits = val.replace(/\D/g, '').slice(0, 11);
    if (digits.length <= 2) return digits.length ? `(${digits}` : '';
    if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
    if (digits.length <= 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7, 11)}`;
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setLoginError(null);
    clearRecoveryLinkError();
    clearPasswordResetNotice();
    setIsLoading(true);

    try {
      const res = await login(email.trim(), password);
      if (!res.success) {
        setLoginError(res.error || 'E-mail ou senha incorretos.');
      }
    } catch (err: any) {
      setLoginError(err?.message || 'Erro inesperado ao realizar login.');
    } finally {
      setIsLoading(false);
    }
  };

  const openForgotPasswordView = () => {
    clearRecoveryLinkError();
    clearPasswordResetNotice();
    setLoginError(null);
    setRecoveryRequestError(null);
    setRecoveryEmailSent(false);
    if (email.trim()) {
      setRecoveryEmail(email.trim());
    }
    setMode('forgot_password');
  };

  const handleBackToLogin = () => {
    clearRecoveryLinkError();
    setRecoveryRequestError(null);
    setRecoveryEmailSent(false);
    setResetPasswordError(null);
    setMode('login');
  };

  const handleForgotPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSendingRecovery) return;

    setRecoveryRequestError(null);
    clearRecoveryLinkError();

    const cleanEmail = recoveryEmail.trim();
    if (!isValidRecoveryEmail(cleanEmail)) {
      setRecoveryRequestError('Por favor, informe um endereço de e-mail válido.');
      return;
    }

    setIsSendingRecovery(true);
    try {
      const res = await requestPasswordReset(cleanEmail);
      if (!res.success) {
        setRecoveryRequestError(
          res.error || 'Não foi possível enviar o link de recuperação. Tente novamente.'
        );
        return;
      }
      setRecoveryEmailSent(true);
    } catch {
      setRecoveryRequestError('Não foi possível enviar a solicitação agora. Tente novamente.');
    } finally {
      setIsSendingRecovery(false);
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isResettingPassword) return;

    setResetPasswordError(null);
    const validation = validateRecoveryPassword(resetPassword, resetConfirmPassword);
    if (!validation.valid) {
      setResetPasswordError(validation.error || 'Verifique os requisitos da nova senha.');
      return;
    }

    setIsResettingPassword(true);
    try {
      const res = await completePasswordRecovery(resetPassword);
      if (!res.success) {
        if (res.isExpiredSession) {
          setResetPassword('');
          setResetConfirmPassword('');
          setMode('forgot_password');
          return;
        }
        setResetPasswordError(res.error || 'Não foi possível redefinir sua senha.');
        return;
      }

      setResetPassword('');
      setResetConfirmPassword('');
      setShowResetPassword(false);
      setShowResetConfirmPassword(false);
      setPassword('');
      setMode('login');
    } catch {
      setResetPasswordError('Erro inesperado ao redefinir a senha. Tente novamente.');
    } finally {
      setIsResettingPassword(false);
    }
  };

  const handleCancelRecovery = async () => {
    if (isResettingPassword) return;
    setResetPassword('');
    setResetConfirmPassword('');
    setResetPasswordError(null);
    await cancelPasswordRecovery();
    setMode('login');
  };

  const validateRegisterStep = (step: 1 | 2 | 3): boolean => {
    if (step === 1) {
      if (!newCompanyName.trim()) {
        setRegisterError('Por favor informe o nome da empresa.');
        companyNameInputRef.current?.focus();
        return false;
      }
      return true;
    }

    if (step === 2) {
      if (!newAdminName.trim()) {
        setRegisterError('Por favor informe seu nome (Gestor).');
        adminNameInputRef.current?.focus();
        return false;
      }
      const digits = newWhatsappPhone.trim().replace(/\D/g, '');
      if (digits.length < 6) {
        setRegisterError('Por favor informe um WhatsApp/telefone comercial válido.');
        return false;
      }
      const cleanMail = newEmail.trim();
      if (!cleanMail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanMail)) {
        setRegisterError('Por favor informe um e-mail corporativo válido.');
        return false;
      }
      return true;
    }

    if (!newPassword || newPassword.length < 6) {
      setRegisterError('A senha de acesso deve conter pelo menos 6 caracteres.');
      return false;
    }
    if (newPassword !== newConfirmPassword) {
      setRegisterError('A confirmação de senha não coincide com a senha digitada.');
      return false;
    }
    return true;
  };

  const handleNextStep = () => {
    if (isLoading) return;
    setRegisterError(null);
    if (!validateRegisterStep(registerStep)) return;
    if (registerStep < 3) {
      setRegisterStep((prev) => (prev === 1 ? 2 : 3));
    }
  };

  const handlePrevStep = () => {
    if (isLoading) return;
    setRegisterError(null);
    if (registerStep > 1) {
      setRegisterStep((prev) => (prev === 3 ? 2 : 1));
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;

    // Se ainda não estiver na Etapa 3 (ex: Enter no teclado), apenas valida e avança sem chamar RPC/signUp
    if (registerStep < 3) {
      handleNextStep();
      return;
    }

    setRegisterError(null);
    setDuplicateWarning(null);

    const cleanCompany = newCompanyName.trim();
    const cleanAdmin = newAdminName.trim();
    const cleanMail = newEmail.trim();
    const cleanPhone = newWhatsappPhone.trim();
    const digits = cleanPhone.replace(/\D/g, '');

    if (!cleanCompany) {
      setRegisterStep(1);
      setRegisterError('Por favor preencha o nome da empresa.');
      return;
    }

    if (!cleanAdmin) {
      setRegisterStep(2);
      setRegisterError('Por favor informe seu nome (Gestor).');
      return;
    }

    if (digits.length < 6) {
      setRegisterStep(2);
      setRegisterError('Por favor informe um WhatsApp/telefone comercial válido.');
      return;
    }

    if (!cleanMail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanMail)) {
      setRegisterStep(2);
      setRegisterError('Por favor informe um e-mail corporativo válido.');
      return;
    }

    if (!newPassword || newPassword.length < 6) {
      setRegisterError('A senha de acesso deve conter pelo menos 6 caracteres.');
      return;
    }

    if (newPassword !== newConfirmPassword) {
      setRegisterError('A confirmação de senha não coincide com a senha digitada.');
      return;
    }

    // Monta o telefone internacional completo com DDI
    let fullPhone = cleanPhone;
    if (!fullPhone.startsWith('+')) {
      const ddi = selectedCountry.ddi.trim();
      fullPhone = ddi === '+' ? `+${fullPhone}` : `${ddi} ${fullPhone}`;
    }

    setIsLoading(true);
    try {
      const res = await registerAccount(
        cleanCompany,
        newCompanySegment.trim() || 'Serviços & Atendimento',
        cleanAdmin,
        cleanMail,
        newPassword,
        fullPhone
      );

      if (!res.success) {
        if (res.isPossibleDuplicate) {
          setDuplicateWarning({
            message: res.error || 'Encontramos uma empresa que pode já estar cadastrada no ChatsApp.',
            detail:
              res.detail ||
              'Para proteger os dados da empresa, não podemos vinculá-la automaticamente à sua conta. Entre em contato com o administrador da empresa para solicitar acesso.',
          });
        } else {
          setRegisterError(res.error || 'Falha ao registrar empresa. Tente novamente.');
        }
      }
    } catch (err: any) {
      setRegisterError(err?.message || 'Erro de conexão ao criar workspace.');
    } finally {
      setIsLoading(false);
    }
  };

  // Identifica etapa relacionada caso um erro final se refira a dados de etapas anteriores
  const getErrorTargetStep = (errorMsg: string | null): 1 | 2 | null => {
    if (!errorMsg) return null;
    const lower = errorMsg.toLowerCase();
    if (lower.includes('e-mail') || lower.includes('email') || lower.includes('whatsapp') || lower.includes('telefone') || lower.includes('gestor')) {
      return 2;
    }
    if (lower.includes('empresa') && !lower.includes('espaço da empresa')) {
      return 1;
    }
    return null;
  };

  const stepMeta: Record<1 | 2 | 3, { title: string; subtitle: string }> = {
    1: { title: 'Sua empresa', subtitle: 'Informe os dados básicos do seu negócio' },
    2: { title: 'Seus dados', subtitle: 'Contato comercial e gestor da conta' },
    3: { title: 'Acesso', subtitle: 'Defina sua senha para começar' },
  };

  return (
    <div
      className={`min-h-screen w-screen flex flex-col justify-between overflow-y-auto ${
        darkMode ? 'bg-[#111b21] text-[#e9edef]' : 'bg-[#f0f2f5] text-[#111b21]'
      }`}
    >
      {/* Top Brand Stripe (WhatsApp Web Style) */}
      <div className="h-28 sm:h-32 bg-[#00a884] w-full flex items-center px-5 sm:px-12 lg:px-20 relative shrink-0 pb-6 sm:pb-8">
        <div className="flex items-center gap-3">
          <img
            src="https://vhibadmtznoomdanosyj.supabase.co/storage/v1/object/public/images/ChatsAppWebAI-favicon.webp"
            alt="ChatsApp Web AI"
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-full object-contain bg-white/20 shadow-sm p-1"
          />
          <div>
            <span className="text-white font-semibold text-base sm:text-xl tracking-tight block leading-tight">
              ChatsApp Web AI
            </span>
            <span className="text-white/85 text-[11px] sm:text-xs block font-medium">
              Plataforma Omnichannel Multi-empresa
            </span>
          </div>
        </div>
      </div>

      {/* Main Centered Card Container */}
      <div ref={cardTopRef} className="flex-1 flex items-center justify-center px-3.5 sm:px-4 -mt-10 sm:-mt-12 z-10 pb-6">
        <div
          className={`w-full max-w-md rounded-2xl shadow-2xl border p-5 sm:p-6 ${
            darkMode ? 'bg-[#202c33] border-[#313d45]' : 'bg-white border-[#e9edef]'
          }`}
        >
          {/* Header do Box */}
          <div className="text-center mb-4">
            <div className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-[#00a884]/15 mb-2 p-1">
              {isPasswordRecovery || mode === 'forgot_password' ? (
                <KeyRound className="w-5 h-5 text-[#00a884]" />
              ) : (
                <img
                  src="https://vhibadmtznoomdanosyj.supabase.co/storage/v1/object/public/images/ChatsAppWebAI-favicon.webp"
                  alt="ChatsApp Web AI Logo"
                  className="w-full h-full object-contain"
                />
              )}
            </div>
            <h1 className="text-lg sm:text-xl font-bold tracking-tight">
              {isPasswordRecovery
                ? 'Redefinir senha'
                : mode === 'forgot_password'
                ? 'Recuperar acesso'
                : mode === 'login'
                ? 'Acesse o painel da sua empresa'
                : 'Cadastre sua nova empresa'}
            </h1>
            <p className="text-xs text-[#8696a0] mt-1 leading-relaxed">
              {isPasswordRecovery
                ? 'Crie uma nova senha segura para acessar sua conta'
                : mode === 'forgot_password'
                ? 'Informe seu e-mail para receber o link de redefinição de senha'
                : mode === 'login'
                ? 'Entre com suas credenciais de atendente ou gestor'
                : 'Crie seu ambiente de atendimento em poucos segundos'}
            </p>
          </div>

          {/* Segmented Control / Tabs (oculto durante recuperação/redefinição de senha) */}
          {!isPasswordRecovery && mode !== 'forgot_password' && (
            <div
              className={`flex p-1 rounded-xl border mb-4 ${
                darkMode ? 'bg-[#111b21] border-[#313d45]' : 'bg-[#f0f2f5] border-[#d1d7db]'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setRegisterError(null);
                }}
                className={`flex-1 py-2 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  mode === 'login'
                    ? 'bg-[#00a884] text-white shadow-sm'
                    : 'text-[#8696a0] hover:text-[#e9edef]'
                }`}
              >
                <LogIn className="w-3.5 h-3.5" />
                Entrar
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setLoginError(null);
                  clearRecoveryLinkError();
                  clearPasswordResetNotice();
                }}
                className={`flex-1 py-2 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  mode === 'register'
                    ? 'bg-[#00a884] text-white shadow-sm'
                    : 'text-[#8696a0] hover:text-[#e9edef]'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" />
                Cadastrar Empresa
              </button>
            </div>
          )}

          {/* Fluxo 1: Tela específica de redefinição de senha (PASSWORD_RECOVERY) */}
          {isPasswordRecovery ? (
            (() => {
              const validation = validateRecoveryPassword(resetPassword, resetConfirmPassword);
              return (
                <form onSubmit={handleResetPasswordSubmit} noValidate className="space-y-4 animate-in fade-in duration-150">
                  {resetPasswordError && (
                    <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-400 text-xs flex items-start gap-2.5 animate-in fade-in">
                      <AlertCircle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
                      <span className="leading-relaxed">{resetPasswordError}</span>
                    </div>
                  )}

                  <div>
                    <label className="text-xs font-medium text-[#8696a0] mb-1.5 block">
                      Nova senha
                    </label>
                    <div
                      className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border transition-colors ${
                        darkMode
                          ? 'bg-[#111b21] border-[#313d45] focus-within:border-[#00a884]'
                          : 'bg-[#f7f9fa] border-[#d1d7db] focus-within:border-[#00a884]'
                      }`}
                    >
                      <Lock className="w-4 h-4 text-[#8696a0] shrink-0" />
                      <input
                        type={showResetPassword ? 'text' : 'password'}
                        required
                        autoComplete="new-password"
                        value={resetPassword}
                        onChange={(e) => {
                          setResetPassword(e.target.value);
                          if (resetPasswordError) setResetPasswordError(null);
                        }}
                        placeholder="Mínimo de 6 caracteres"
                        style={{ colorScheme: darkMode ? 'dark' : 'light' }}
                        className={`w-full bg-transparent text-sm focus:outline-none placeholder:text-[#8696a0] ${
                          darkMode ? 'login-autofill-dark text-[#e9edef]' : 'login-autofill-light text-[#111b21]'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowResetPassword((prev) => !prev)}
                        className={`p-0.5 cursor-pointer ${
                          darkMode ? 'text-[#8696a0] hover:text-[#e9edef]' : 'text-[#54656f] hover:text-[#111b21]'
                        }`}
                        aria-label={showResetPassword ? 'Ocultar nova senha' : 'Visualizar nova senha'}
                        title={showResetPassword ? 'Ocultar senha' : 'Visualizar senha'}
                      >
                        {showResetPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-medium text-[#8696a0] mb-1.5 block">
                      Confirmar nova senha
                    </label>
                    <div
                      className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border transition-colors ${
                        darkMode
                          ? 'bg-[#111b21] border-[#313d45] focus-within:border-[#00a884]'
                          : 'bg-[#f7f9fa] border-[#d1d7db] focus-within:border-[#00a884]'
                      }`}
                    >
                      <Lock className="w-4 h-4 text-[#8696a0] shrink-0" />
                      <input
                        type={showResetConfirmPassword ? 'text' : 'password'}
                        required
                        autoComplete="new-password"
                        value={resetConfirmPassword}
                        onChange={(e) => {
                          setResetConfirmPassword(e.target.value);
                          if (resetPasswordError) setResetPasswordError(null);
                        }}
                        placeholder="Repita a nova senha"
                        style={{ colorScheme: darkMode ? 'dark' : 'light' }}
                        className={`w-full bg-transparent text-sm focus:outline-none placeholder:text-[#8696a0] ${
                          darkMode ? 'login-autofill-dark text-[#e9edef]' : 'login-autofill-light text-[#111b21]'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowResetConfirmPassword((prev) => !prev)}
                        className={`p-0.5 cursor-pointer ${
                          darkMode ? 'text-[#8696a0] hover:text-[#e9edef]' : 'text-[#54656f] hover:text-[#111b21]'
                        }`}
                        aria-label={
                          showResetConfirmPassword
                            ? 'Ocultar confirmação de senha'
                            : 'Visualizar confirmação de senha'
                        }
                        title={showResetConfirmPassword ? 'Ocultar senha' : 'Visualizar senha'}
                      >
                        {showResetConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {/* Checklist de segurança compatível com política do Supabase */}
                  <div
                    className={`p-3 rounded-xl border text-[11px] space-y-1.5 ${
                      darkMode ? 'bg-[#111b21]/70 border-[#313d45]' : 'bg-[#f7f9fa] border-[#e9edef]'
                    }`}
                  >
                    <div
                      className={`flex items-center gap-2 ${
                        validation.hasMinLength ? 'text-[#00a884] font-medium' : 'text-[#8696a0]'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Mínimo de 6 caracteres</span>
                    </div>
                    <div
                      className={`flex items-center gap-2 ${
                        validation.passwordsMatch ? 'text-[#00a884] font-medium' : 'text-[#8696a0]'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>As senhas coincidem</span>
                    </div>
                    <p className="text-[10px] text-[#8696a0] pl-5">
                      Recomendado: combine letras, números e símbolos para maior proteção.
                    </p>
                  </div>

                  <button
                    type="submit"
                    disabled={isResettingPassword}
                    className="w-full py-3 rounded-xl bg-[#00a884] hover:bg-[#009374] active:scale-[0.99] text-white font-semibold text-sm transition-all shadow-md flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                  >
                    {isResettingPassword ? (
                      <span className="flex items-center gap-2">
                        <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                        Redefinindo senha...
                      </span>
                    ) : (
                      <>
                        <KeyRound className="w-4 h-4" />
                        Redefinir senha
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={isResettingPassword}
                    onClick={handleCancelRecovery}
                    className={`w-full py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 ${
                      darkMode
                        ? 'border-[#313d45] bg-[#111b21] hover:bg-[#2a3942] text-[#aebac1]'
                        : 'border-[#d1d7db] bg-[#f7f9fa] hover:bg-gray-200 text-[#54656f]'
                    }`}
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Cancelar e voltar ao login
                  </button>
                </form>
              );
            })()
          ) : mode === 'forgot_password' ? (
            /* Fluxo 2: Solicitação de link de recuperação */
            <form onSubmit={handleForgotPasswordSubmit} noValidate className="space-y-4 animate-in fade-in duration-150">
              {recoveryLinkError && (
                <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 text-xs flex items-start gap-2.5 animate-in fade-in">
                  <AlertCircle className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
                  <span className="leading-relaxed">{recoveryLinkError}</span>
                </div>
              )}

              {recoveryRequestError && (
                <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-400 text-xs flex items-start gap-2.5 animate-in fade-in">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
                  <span className="leading-relaxed">{recoveryRequestError}</span>
                </div>
              )}

              {recoveryEmailSent && (
                <div
                  className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 animate-in fade-in ${
                    darkMode
                      ? 'bg-[#00a884]/15 border-[#00a884]/35 text-emerald-200'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-[#00a884] mt-0.5" />
                  <span className="leading-relaxed">
                    Se este e-mail estiver cadastrado em nossa base, enviaremos em instantes um link para redefinir sua senha. Verifique também sua caixa de spam ou lixo eletrônico.
                  </span>
                </div>
              )}

              <div>
                <label className="text-xs font-medium text-[#8696a0] mb-1.5 block">
                  E-mail de Acesso
                </label>
                <div
                  className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border transition-colors ${
                    darkMode
                      ? 'bg-[#111b21] border-[#313d45] focus-within:border-[#00a884]'
                      : 'bg-[#f7f9fa] border-[#d1d7db] focus-within:border-[#00a884]'
                  }`}
                >
                  <Mail className="w-4 h-4 text-[#8696a0] shrink-0" />
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={recoveryEmail}
                    onChange={(e) => {
                      setRecoveryEmail(e.target.value);
                      if (recoveryRequestError) setRecoveryRequestError(null);
                      if (recoveryLinkError) clearRecoveryLinkError();
                    }}
                    placeholder="seu.email@empresa.com.br"
                    style={{ colorScheme: darkMode ? 'dark' : 'light' }}
                    className={`w-full bg-transparent text-sm focus:outline-none placeholder:text-[#8696a0] ${
                      darkMode ? 'login-autofill-dark text-[#e9edef]' : 'login-autofill-light text-[#111b21]'
                    }`}
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSendingRecovery}
                className="w-full py-3 rounded-xl bg-[#00a884] hover:bg-[#009374] active:scale-[0.99] text-white font-semibold text-sm transition-all shadow-md flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {isSendingRecovery ? (
                  <span className="flex items-center gap-2">
                    <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                    Enviando link...
                  </span>
                ) : (
                  <>
                    Enviar link de recuperação
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isSendingRecovery}
                onClick={handleBackToLogin}
                className={`w-full py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 ${
                  darkMode
                    ? 'border-[#313d45] bg-[#111b21] hover:bg-[#2a3942] text-[#aebac1]'
                    : 'border-[#d1d7db] bg-[#f7f9fa] hover:bg-gray-200 text-[#54656f]'
                }`}
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Voltar ao login
              </button>
            </form>
          ) : mode === 'login' ? (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              {passwordResetNotice && (
                <div
                  className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 animate-in fade-in ${
                    darkMode
                      ? 'bg-[#00a884]/15 border-[#00a884]/35 text-emerald-200'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-[#00a884] mt-0.5" />
                  <span className="leading-relaxed">{passwordResetNotice}</span>
                </div>
              )}

              {recoveryLinkError && (
                <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 text-xs flex items-start gap-2.5 animate-in fade-in">
                  <AlertCircle className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
                  <div className="flex-1 space-y-1.5">
                    <span className="block leading-relaxed">{recoveryLinkError}</span>
                    <button
                      type="button"
                      onClick={openForgotPasswordView}
                      className="text-[11px] font-semibold text-[#00a884] hover:underline cursor-pointer"
                    >
                      Solicitar novo link de recuperação →
                    </button>
                  </div>
                </div>
              )}

              {loginError && (
                <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-400 text-xs flex items-center gap-2.5 animate-in fade-in">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
                  <span>{loginError}</span>
                </div>
              )}

              <div>
                <label className="text-xs font-medium text-[#8696a0] mb-1.5 block">
                  E-mail de Acesso
                </label>
                <div
                  className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border transition-colors ${
                    darkMode
                      ? 'bg-[#111b21] border-[#313d45] focus-within:border-[#00a884]'
                      : 'bg-[#f7f9fa] border-[#d1d7db] focus-within:border-[#00a884]'
                  }`}
                >
                  <Mail className="w-4 h-4 text-[#8696a0] shrink-0" />
                  <input
                    type="email"
                    required
                    autoComplete="username email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (loginError) setLoginError(null);
                      if (passwordResetNotice) clearPasswordResetNotice();
                    }}
                    placeholder="seu.email@empresa.com.br"
                    style={{ colorScheme: darkMode ? 'dark' : 'light' }}
                    className={`w-full bg-transparent text-sm focus:outline-none placeholder:text-[#8696a0] ${
                      darkMode ? 'login-autofill-dark text-[#e9edef]' : 'login-autofill-light text-[#111b21]'
                    }`}
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-[#8696a0] mb-1.5 block">
                  Senha
                </label>
                <div
                  className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border transition-colors ${
                    darkMode
                      ? 'bg-[#111b21] border-[#313d45] focus-within:border-[#00a884]'
                      : 'bg-[#f7f9fa] border-[#d1d7db] focus-within:border-[#00a884]'
                  }`}
                >
                  <Lock className="w-4 h-4 text-[#8696a0] shrink-0" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (loginError) setLoginError(null);
                    }}
                    placeholder="Digite sua senha"
                    style={{ colorScheme: darkMode ? 'dark' : 'light' }}
                    className={`w-full bg-transparent text-sm focus:outline-none placeholder:text-[#8696a0] ${
                      darkMode ? 'login-autofill-dark text-[#e9edef]' : 'login-autofill-light text-[#111b21]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="text-[#8696a0] hover:text-[#e9edef] p-0.5 cursor-pointer"
                    title={showPassword ? 'Ocultar senha' : 'Ver senha'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs pt-1">
                <label
                  className={`flex items-center gap-2 cursor-pointer select-none ${
                    darkMode ? 'text-[#8696a0] hover:text-white' : 'text-[#54656f] hover:text-[#111b21]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="rounded accent-[#00a884] w-3.5 h-3.5"
                  />
                  Lembrar de mim
                </label>
                <button
                  type="button"
                  onClick={openForgotPasswordView}
                  className="text-[#00a884] hover:underline font-medium cursor-pointer"
                >
                  Esqueceu sua senha?
                </button>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full mt-2 py-3 rounded-xl bg-[#00a884] hover:bg-[#009374] active:scale-[0.99] text-white font-semibold text-sm transition-all shadow-md flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {isLoading ? (
                  <span className="flex items-center gap-2">
                    <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                    Entrando...
                  </span>
                ) : (
                  <>
                    Entrar no Painel
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          ) : duplicateWarning ? (
            /* Alerta Amigável de Empresa Possivelmente Já Cadastrada */
            <div className="space-y-4 animate-in fade-in duration-200">
              <div
                className={`p-4 rounded-2xl border flex items-start gap-3 ${
                  darkMode
                    ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                <Shield className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1.5">
                  <h3 className="font-semibold text-sm leading-snug">
                    {duplicateWarning.message}
                  </h3>
                  <p className="text-xs leading-relaxed opacity-90">
                    {duplicateWarning.detail}
                  </p>
                </div>
              </div>

              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setIsAlreadyMemberModalOpen(true)}
                  className="w-full py-3 rounded-xl bg-[#00a884] hover:bg-[#009374] active:scale-[0.99] text-white font-semibold text-sm transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer"
                >
                  <UserCheck className="w-4 h-4" />
                  Já faço parte desta empresa
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setDuplicateWarning(null);
                    setRegisterError(null);
                    setRegisterStep(2);
                  }}
                  className={`w-full py-2.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                    darkMode
                      ? 'border-[#313d45] hover:bg-[#313d45] text-[#8696a0]'
                      : 'border-gray-300 hover:bg-gray-100 text-gray-700'
                  }`}
                >
                  Tentar com outro WhatsApp ou dados
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setDuplicateWarning(null);
                    setMode('login');
                    setEmail(newEmail);
                  }}
                  className="w-full text-center text-xs text-[#00a884] hover:underline pt-1 cursor-pointer"
                >
                  Ir para o Login com meu e-mail
                </button>
              </div>
            </div>
          ) : (
            /* Formulário Progressivo de Cadastro em 3 Etapas */
            <form onSubmit={handleRegisterSubmit} noValidate className="space-y-3.5">
              {/* Apresentação Compacta do Trial */}
              <div
                id="register-trial-highlight"
                className={`p-3 rounded-xl border transition-all ${
                  darkMode
                    ? 'bg-[#111b21]/85 border-[#00a884]/30'
                    : 'bg-emerald-50/80 border-emerald-200'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#00a884] mb-2 tracking-wide">
                  <Gift className="w-3.5 h-3.5 shrink-0" />
                  <span>EXPERIMENTE GRÁTIS!</span>
                </div>

                {/* Benefícios visuais e compactos */}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <div
                    className={`px-2 py-1 rounded-lg border inline-flex items-center gap-1.5 ${
                      darkMode ? 'bg-[#202c33]/80 border-[#313d45] text-[#e9edef]' : 'bg-white border-emerald-100 text-[#111b21]'
                    }`}
                  >
                    <Sparkles className="w-3 h-3 text-[#00a884] shrink-0" />
                    <span className="font-semibold">7 dias gratuitos</span>
                  </div>
                  <div
                    className={`px-2 py-1 rounded-lg border inline-flex items-center gap-1.5 ${
                      darkMode ? 'bg-[#202c33]/80 border-[#313d45] text-[#e9edef]' : 'bg-white border-emerald-100 text-[#111b21]'
                    }`}
                  >
                    <Bot className="w-3 h-3 text-[#00a884] shrink-0" />
                    <span className="font-semibold">500 respostas da IA</span>
                  </div>
                  <div
                    className={`px-2 py-1 rounded-lg border inline-flex items-center gap-1.5 ${
                      darkMode ? 'bg-[#202c33]/80 border-[#313d45] text-[#e9edef]' : 'bg-white border-emerald-100 text-[#111b21]'
                    }`}
                  >
                    <Smartphone className="w-3 h-3 text-[#00a884] shrink-0" />
                    <span className="font-semibold">1 canal ativo</span>
                  </div>
                  <div
                    className={`px-2 py-1 rounded-lg border inline-flex items-center gap-1.5 ${
                      darkMode ? 'bg-[#202c33]/80 border-[#313d45] text-[#e9edef]' : 'bg-white border-emerald-100 text-[#111b21]'
                    }`}
                  >
                    <Briefcase className="w-3 h-3 text-[#00a884] shrink-0" />
                    <span className="font-semibold">CRM e Funil de Vendas Grátis</span>
                  </div>
                </div>

                {/* Link que expande/recolhe as regras completas inline */}
                <button
                  type="button"
                  onClick={() => setIsTrialRulesOpen((prev) => !prev)}
                  aria-expanded={isTrialRulesOpen}
                  className="mt-2 text-[11px] text-[#00a884] hover:underline font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <Info className="w-3 h-3 shrink-0" />
                  <span>Como funciona a avaliação gratuita?</span>
                  {isTrialRulesOpen ? (
                    <ChevronUp className="w-3 h-3 shrink-0" />
                  ) : (
                    <ChevronDown className="w-3 h-3 shrink-0" />
                  )}
                </button>

                {isTrialRulesOpen && (
                  <div
                    id="register-trial-rules"
                    className={`mt-2 pt-2 border-t text-[11px] leading-relaxed space-y-1 animate-in fade-in duration-150 ${
                      darkMode ? 'border-[#313d45] text-[#aebac1]' : 'border-emerald-200 text-[#3b4a54]'
                    }`}
                  >
                    <p>• O período gratuito de 7 dias começa na criação da empresa.</p>
                    <p>• É permitido substituir o canal ativo em Conexões.</p>
                    <p>• O atendimento humano permanece disponível após esgotar as 500 respostas da IA, enquanto o trial estiver válido.</p>
                    <p>• Após sete dias, será necessário contratar um plano para continuar enviando mensagens pelo ChatsApp.</p>
                    <p>• Histórico e configurações são preservados.</p>
                  </div>
                )}
              </div>

              {/* Indicador Visual de Progresso (1 de 3, 2 de 3, 3 de 3) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span
                    className={`font-semibold flex items-center gap-1.5 ${
                      darkMode ? 'text-[#e9edef]' : 'text-[#111b21]'
                    }`}
                  >
                    <span className="text-[#00a884]">Etapa {registerStep} de 3</span>
                    <span className="text-[#8696a0]">•</span>
                    <span>{stepMeta[registerStep].title}</span>
                  </span>
                  <span className="text-[#8696a0] hidden sm:inline">{stepMeta[registerStep].subtitle}</span>
                </div>

                <div className="grid grid-cols-3 gap-1.5" role="progressbar" aria-valuenow={registerStep} aria-valuemin={1} aria-valuemax={3}>
                  {[1, 2, 3].map((step) => {
                    const isCompletedOrCurrent = step <= registerStep;
                    return (
                      <div
                        key={step}
                        className={`h-1.5 rounded-full transition-all duration-200 ${
                          isCompletedOrCurrent
                            ? 'bg-[#00a884]'
                            : darkMode
                            ? 'bg-[#313d45]'
                            : 'bg-[#d1d7db]'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>

              {/* Exibição Clara de Erros com Atalho para Etapa Correspondente */}
              {registerError && (
                <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-400 text-xs flex items-start gap-2.5 animate-in fade-in">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
                  <div className="flex-1 space-y-1">
                    <span className="block leading-snug">{registerError}</span>
                    {(() => {
                      const targetStep = getErrorTargetStep(registerError);
                      if (!targetStep || targetStep === registerStep) return null;
                      return (
                        <button
                          type="button"
                          onClick={() => {
                            setRegisterStep(targetStep);
                            setRegisterError(null);
                          }}
                          className="text-[11px] font-semibold text-[#00a884] hover:underline cursor-pointer"
                        >
                          Voltar para a Etapa {targetStep} para corrigir →
                        </button>
                      );
                    })()}
                  </div>
                </div>
              )}

              {/* ETAPA 1 — Sua empresa */}
              {registerStep === 1 && (
                <div className="space-y-3 animate-in fade-in duration-150">
                  <div>
                    <label className="text-xs font-medium text-[#8696a0] mb-1 block">
                      Nome da Empresa
                    </label>
                    <div
                      className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border transition-colors ${
                        darkMode
                          ? 'bg-[#111b21] border-[#313d45] focus-within:border-[#00a884]'
                          : 'bg-[#f7f9fa] border-[#d1d7db] focus-within:border-[#00a884]'
                      }`}
                    >
                      <Building2 className="w-4 h-4 text-[#8696a0] shrink-0" />
                      <input
                        ref={companyNameInputRef}
                        type="text"
                        placeholder="Ex: Prime Odonto, Imóveis Alpha"
                        value={newCompanyName}
                        onChange={(e) => {
                          setNewCompanyName(e.target.value);
                          if (registerError) setRegisterError(null);
                        }}
                        className={`w-full bg-transparent text-sm focus:outline-none placeholder:text-[#8696a0] ${
                          darkMode ? 'text-[#e9edef]' : 'text-[#111b21]'
                        }`}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-medium text-[#8696a0] mb-1 block">
                      Segmento / Ramo <span className="text-[10px] opacity-75">(opcional)</span>
                    </label>
                    <div
                      className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border transition-colors ${
                        darkMode
                          ? 'bg-[#111b21] border-[#313d45] focus-within:border-[#00a884]'
                          : 'bg-[#f7f9fa] border-[#d1d7db] focus-within:border-[#00a884]'
                      }`}
                    >
                      <Briefcase className="w-4 h-4 text-[#8696a0] shrink-0" />
                      <input
                        type="text"
                        placeholder="Ex: Saúde, Imóveis, Comércio"
                        value={newCompanySegment}
                        onChange={(e) => setNewCompanySegment(e.target.value)}
                        className={`w-full bg-transparent text-sm focus:outline-none placeholder:text-[#8696a0] ${
                          darkMode ? 'text-[#e9edef]' : 'text-[#111b21]'
                        }`}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* ETAPA 2 — Seus dados */}
              {registerStep === 2 && (
                <div className="space-y-2.5 animate-in fade-in duration-150">
                  <div>
                    <label className="text-xs font-medium text-[#8696a0] mb-1 block">
                      Seu Nome (Gestor)
                    </label>
                    <div
                      className={`flex items-center gap-2.5 px-3.5 py-2 rounded-xl border transition-colors ${
                        darkMode
                          ? 'bg-[#111b21] border-[#313d45] focus-within:border-[#00a884]'
                          : 'bg-[#f7f9fa] border-[#d1d7db] focus-within:border-[#00a884]'
                      }`}
                    >
                      <User className="w-4 h-4 text-[#8696a0] shrink-0" />
                      <input
                        ref={adminNameInputRef}
                        type="text"
                        placeholder="Ex: João Silva"
                        value={newAdminName}
                        onChange={(e) => {
                          setNewAdminName(e.target.value);
                          if (registerError) setRegisterError(null);
                        }}
                        className={`w-full bg-transparent text-sm focus:outline-none placeholder:text-[#8696a0] ${
                          darkMode ? 'text-[#e9edef]' : 'text-[#111b21]'
                        }`}
                      />
                    </div>
                  </div>

                  {/* WhatsApp Comercial da Empresa com Seletor de País */}
                  <div>
                    <label className="text-xs font-medium text-[#8696a0] mb-1 block">
                      WhatsApp Comercial da Empresa
                    </label>
                    <div
                      className={`flex items-center gap-2 px-3 py-2 rounded-xl border transition-colors ${
                        darkMode
                          ? 'bg-[#111b21] border-[#313d45] focus-within:border-[#00a884]'
                          : 'bg-[#f7f9fa] border-[#d1d7db] focus-within:border-[#00a884]'
                      }`}
                    >
                      {/* Seletor de País com Bandeira e DDI */}
                      <div className="flex items-center gap-1 shrink-0 pr-2 border-r border-[#313d45]/40">
                        <span className="text-sm select-none leading-none">{selectedCountry.flag}</span>
                        <select
                          value={selectedCountry.code}
                          onChange={(e) => {
                            const found = COUNTRY_OPTIONS.find((c) => c.code === e.target.value);
                            if (found) {
                              setSelectedCountry(found);
                              setNewWhatsappPhone('');
                            }
                          }}
                          className={`bg-transparent text-xs font-semibold focus:outline-none cursor-pointer pr-1 py-0.5 ${
                            darkMode ? 'text-[#e9edef]' : 'text-[#111b21]'
                          }`}
                          aria-label="Código DDI do País"
                        >
                          {COUNTRY_OPTIONS.map((c) => (
                            <option
                              key={c.code}
                              value={c.code}
                              className={darkMode ? 'bg-[#202c33] text-[#e9edef]' : 'bg-white text-[#111b21]'}
                            >
                              {c.flag} {c.ddi} ({c.name})
                            </option>
                          ))}
                        </select>
                      </div>

                      <input
                        type="tel"
                        placeholder={selectedCountry.placeholder}
                        value={newWhatsappPhone}
                        onChange={(e) => {
                          setNewWhatsappPhone(formatPhone(e.target.value, selectedCountry.code));
                          if (registerError) setRegisterError(null);
                        }}
                        className={`w-full bg-transparent text-sm focus:outline-none placeholder:text-[#8696a0] ${
                          darkMode ? 'text-[#e9edef]' : 'text-[#111b21]'
                        }`}
                      />
                    </div>
                    <p className="text-[10px] text-[#8696a0] mt-0.5 pl-1">
                      Exemplo ({selectedCountry.name}): <span className="font-mono">{selectedCountry.ddi} {selectedCountry.placeholder}</span>
                    </p>
                  </div>

                  <div>
                    <label className="text-xs font-medium text-[#8696a0] mb-1 block">
                      E-mail Corporativo
                    </label>
                    <div
                      className={`flex items-center gap-2.5 px-3.5 py-2 rounded-xl border transition-colors ${
                        darkMode
                          ? 'bg-[#111b21] border-[#313d45] focus-within:border-[#00a884]'
                          : 'bg-[#f7f9fa] border-[#d1d7db] focus-within:border-[#00a884]'
                      }`}
                    >
                      <Mail className="w-4 h-4 text-[#8696a0] shrink-0" />
                      <input
                        type="email"
                        autoComplete="email"
                        placeholder="admin@suaempresa.com.br"
                        value={newEmail}
                        onChange={(e) => {
                          setNewEmail(e.target.value);
                          if (registerError) setRegisterError(null);
                        }}
                        style={{ colorScheme: darkMode ? 'dark' : 'light' }}
                        className={`w-full bg-transparent text-sm focus:outline-none placeholder:text-[#8696a0] ${
                          darkMode ? 'login-autofill-dark text-[#e9edef]' : 'login-autofill-light text-[#111b21]'
                        }`}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* ETAPA 3 — Acesso */}
              {registerStep === 3 && (
                <div className="space-y-3 animate-in fade-in duration-150">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-xs font-medium text-[#8696a0] mb-1 block">
                        Criar Senha
                      </label>
                      <div
                        className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border transition-colors ${
                          darkMode
                            ? 'bg-[#111b21] border-[#313d45] focus-within:border-[#00a884]'
                            : 'bg-[#f7f9fa] border-[#d1d7db] focus-within:border-[#00a884]'
                        }`}
                      >
                        <Lock className="w-4 h-4 text-[#8696a0] shrink-0" />
                        <input
                          ref={passwordInputRef}
                          type={showNewPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          placeholder="Mín. 6 dígitos"
                          value={newPassword}
                          onChange={(e) => {
                            setNewPassword(e.target.value);
                            if (registerError) setRegisterError(null);
                          }}
                          style={{ colorScheme: darkMode ? 'dark' : 'light' }}
                          className={`w-full bg-transparent text-xs focus:outline-none placeholder:text-[#8696a0] ${
                            darkMode ? 'login-autofill-dark text-[#e9edef]' : 'login-autofill-light text-[#111b21]'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewPassword(!showNewPassword)}
                          className="text-[#8696a0] hover:text-[#e9edef] p-0.5 cursor-pointer"
                        >
                          {showNewPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-medium text-[#8696a0] mb-1 block">
                        Confirmar Senha
                      </label>
                      <div
                        className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border transition-colors ${
                          darkMode
                            ? 'bg-[#111b21] border-[#313d45] focus-within:border-[#00a884]'
                            : 'bg-[#f7f9fa] border-[#d1d7db] focus-within:border-[#00a884]'
                        }`}
                      >
                        <Lock className="w-4 h-4 text-[#8696a0] shrink-0" />
                        <input
                          type={showNewConfirmPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          placeholder="Repita a senha"
                          value={newConfirmPassword}
                          onChange={(e) => {
                            setNewConfirmPassword(e.target.value);
                            if (registerError) setRegisterError(null);
                          }}
                          style={{ colorScheme: darkMode ? 'dark' : 'light' }}
                          className={`w-full bg-transparent text-xs focus:outline-none placeholder:text-[#8696a0] ${
                            darkMode ? 'login-autofill-dark text-[#e9edef]' : 'login-autofill-light text-[#111b21]'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewConfirmPassword(!showNewConfirmPassword)}
                          className="text-[#8696a0] hover:text-[#e9edef] p-0.5 cursor-pointer"
                        >
                          {showNewConfirmPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>
                  </div>

                  <p className="text-[11px] text-[#8696a0] leading-relaxed">
                    Sua senha é protegida com criptografia avançada para acesso seguro e sincronização multi-dispositivo.
                  </p>
                </div>
              )}

              {/* Ações de Navegação e Envio */}
              <div className="flex items-center gap-2.5 pt-1">
                {registerStep > 1 && (
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={handlePrevStep}
                    className={`px-4 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 ${
                      darkMode
                        ? 'border-[#313d45] bg-[#111b21] hover:bg-[#2a3942] text-[#d1d7db]'
                        : 'border-[#d1d7db] bg-[#f7f9fa] hover:bg-gray-200 text-[#111b21]'
                    }`}
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Voltar</span>
                  </button>
                )}

                {registerStep < 3 ? (
                  <button
                    type="button"
                    onClick={handleNextStep}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-[#00a884] hover:bg-[#009374] active:scale-[0.99] text-white font-semibold text-sm transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>Continuar</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={isLoading}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-[#00a884] hover:bg-[#009374] active:scale-[0.99] text-white font-semibold text-sm transition-all shadow-md flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                  >
                    {isLoading ? (
                      <span className="flex items-center gap-2">
                        <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                        Criando conta...
                      </span>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" />
                        <span>Criar minha conta grátis</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Footer com Links e Créditos */}
      <footer className="py-3.5 text-center text-xs text-[#8696a0] shrink-0 border-t border-[#313d45]/40 flex flex-col sm:flex-row items-center justify-center gap-1.5 sm:gap-4 px-4">
        <button
          type="button"
          onClick={() => setIsPrivacyModalOpen(true)}
          className="hover:text-[#00a884] transition-colors underline-offset-4 hover:underline cursor-pointer"
        >
          Políticas de Privacidade
        </button>
        <span className="hidden sm:inline text-[#8696a0]/40">•</span>
        <span className="font-medium text-[#e9edef]/80">
          Desenvolvido por <span className="text-[#00a884] font-semibold">MonarcaHub</span>
        </span>
      </footer>

      {/* Modal de Políticas de Privacidade */}
      {isPrivacyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fadeIn">
          <div
            className={`w-full max-w-lg rounded-2xl shadow-2xl border p-6 max-h-[85vh] overflow-y-auto ${
              darkMode ? 'bg-[#202c33] border-[#313d45] text-[#e9edef]' : 'bg-white border-[#d1d7db] text-[#111b21]'
            }`}
          >
            <div className="flex items-center justify-between pb-4 border-b border-[#313d45]/60 mb-4">
              <div className="flex items-center gap-2.5">
                <Shield className="w-5 h-5 text-[#00a884]" />
                <h2 className="text-base font-bold">Políticas de Privacidade</h2>
              </div>
              <button
                type="button"
                onClick={() => setIsPrivacyModalOpen(false)}
                className="p-1 rounded-lg hover:bg-white/10 text-[#8696a0] hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 text-xs leading-relaxed text-[#8696a0]">
              <div>
                <h3 className="font-semibold text-sm text-[#e9edef] mb-1">
                  1. Proteção de Dados e Sigilo Comercial
                </h3>
                <p>
                  O <strong>ChatsApp Web AI</strong> foi projetado segundo as melhores práticas da LGPD (Lei Geral de Proteção de Dados - Lei nº 13.709/2018). As informações trafegadas nas conversas do WhatsApp, contatos, mídias e notas de atendimento são de propriedade restrita da empresa contratante.
                </p>
              </div>

              <div>
                <h3 className="font-semibold text-sm text-[#e9edef] mb-1">
                  2. Isolamento de Contas
                </h3>
                <p>
                  Cada empresa possui ambiente e dados estritamente segregados. Nenhuma outra empresa ou atendente de outro workspace possui acesso ou visualização das suas mensagens, clientes ou números de WhatsApp.
                </p>
              </div>

              <div>
                <h3 className="font-semibold text-sm text-[#e9edef] mb-1">
                  3. Tratamento de Mensagens e Inteligência Artificial
                </h3>
                <p>
                  O Agente IA processa mensagens recebidas exclusivamente para atender os chamados e contatos da respectiva empresa, respeitando as instruções de prompt e limites operacionais definidos no seu painel.
                </p>
              </div>

              <div>
                <h3 className="font-semibold text-sm text-[#e9edef] mb-1">
                  4. Suporte e Contato
                </h3>
                <p>
                  Dúvidas sobre privacidade e gestão dos dados podem ser direcionadas diretamente à equipe da <strong>MonarcaHub</strong> através dos canais oficiais de suporte.
                </p>
              </div>
            </div>

            <div className="mt-6 pt-4 border-t border-[#313d45]/60 flex justify-end">
              <button
                type="button"
                onClick={() => setIsPrivacyModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-[#00a884] hover:bg-[#009374] text-white font-semibold text-xs transition-colors"
              >
                Entendi e Concordo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Explicativo: Já faço parte desta empresa */}
      {isAlreadyMemberModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fadeIn">
          <div
            className={`w-full max-w-md rounded-2xl shadow-2xl border p-6 ${
              darkMode ? 'bg-[#202c33] border-[#313d45] text-[#e9edef]' : 'bg-white border-[#d1d7db] text-[#111b21]'
            }`}
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#313d45]/60 mb-4">
              <div className="flex items-center gap-2.5">
                <UserCheck className="w-5 h-5 text-[#00a884]" />
                <h2 className="text-base font-bold">Acesso à Empresa Existente</h2>
              </div>
              <button
                type="button"
                onClick={() => setIsAlreadyMemberModalOpen(false)}
                className="p-1 rounded-lg hover:bg-white/10 text-[#8696a0] hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs leading-relaxed">
              <div
                className={`p-3.5 rounded-xl border flex items-start gap-2.5 ${
                  darkMode ? 'bg-[#111b21] border-[#313d45] text-[#8696a0]' : 'bg-gray-50 border-gray-200 text-gray-700'
                }`}
              >
                <Info className="w-4 h-4 text-[#00a884] shrink-0 mt-0.5" />
                <span>
                  Por questões rigorosas de segurança e sigilo de dados, nenhuma conta de usuário é vinculada automaticamente a uma empresa cadastrada.
                </span>
              </div>

              <p className={darkMode ? 'text-[#8696a0]' : 'text-[#667781]'}>
                Para ter acesso ao ambiente da empresa, solicite ao <strong>administrador / gestor</strong> da mesma que adicione seu e-mail (<strong>{newEmail || 'seu e-mail corporativo'}</strong>) na lista de atendentes do ChatsApp.
              </p>

              <p className={darkMode ? 'text-[#8696a0]' : 'text-[#667781]'}>
                Assim que ele conceder seu acesso, basta fazer login com seu e-mail e senha para gerenciar seus canais e atendimentos.
              </p>
            </div>

            <div className="mt-5 pt-3 border-t border-[#313d45]/60 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsAlreadyMemberModalOpen(false);
                  setDuplicateWarning(null);
                  setMode('login');
                  setEmail(newEmail);
                }}
                className="px-4 py-2.5 rounded-xl bg-[#00a884] hover:bg-[#009374] text-white font-semibold text-xs transition-colors cursor-pointer"
              >
                Ir para o Login
              </button>
              <button
                type="button"
                onClick={() => setIsAlreadyMemberModalOpen(false)}
                className={`px-3 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                  darkMode ? 'border-[#313d45] hover:bg-[#313d45] text-[#8696a0]' : 'border-gray-300 hover:bg-gray-100 text-gray-700'
                }`}
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
