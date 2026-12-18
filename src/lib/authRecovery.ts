export const PASSWORD_RECOVERY_REDIRECT_URL = 'https://chats.monarcahub.com';
export const PASSWORD_RECOVERY_PENDING_STORAGE_KEY = 'chatsapp_password_recovery_pending';
export const MIN_RECOVERY_PASSWORD_LENGTH = 6;

export interface AuthRedirectParamsSnapshot {
  isRecoveryUrl: boolean;
  tokenHash: string | null;
  hasAuthError: boolean;
  authErrorCode: string | null;
  authErrorDescription: string | null;
  friendlyErrorMessage: string | null;
}

export interface PasswordValidationResult {
  valid: boolean;
  error?: string;
  hasMinLength: boolean;
  hasLetter: boolean;
  hasNumberOrSymbol: boolean;
  passwordsMatch: boolean;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidRecoveryEmail(email: string): boolean {
  return EMAIL_REGEX.test(email.trim());
}

export function parseAuthRedirectParams(
  search: string = '',
  hash: string = ''
): AuthRedirectParamsSnapshot {
  const cleanSearch = search.startsWith('?') ? search.slice(1) : search;
  const cleanHash = hash.startsWith('#') ? hash.slice(1) : hash;

  const searchParams = new URLSearchParams(cleanSearch);
  const hashParams = new URLSearchParams(cleanHash);

  const hashType = (hashParams.get('type') || '').trim().toLowerCase();
  const searchType = (searchParams.get('type') || '').trim().toLowerCase();

  const tokenHash =
    searchType === 'recovery' ? (searchParams.get('token_hash') || '').trim() || null : null;

  const rawError = (hashParams.get('error') || searchParams.get('error') || '').trim() || null;
  const rawErrorCode =
    (hashParams.get('error_code') || searchParams.get('error_code') || '').trim() || null;
  const rawErrorDesc =
    (hashParams.get('error_description') || searchParams.get('error_description') || '').trim() ||
    null;

  const hasAuthError = Boolean(rawError || rawErrorCode || rawErrorDesc);
  const isRecoveryUrl = !hasAuthError && (hashType === 'recovery' || searchType === 'recovery');

  let friendlyErrorMessage: string | null = null;
  if (hasAuthError) {
    friendlyErrorMessage = mapAuthRecoveryErrorToMessage({
      code: rawErrorCode || rawError || undefined,
      message: rawErrorDesc || undefined,
    });
  }

  return {
    isRecoveryUrl,
    tokenHash,
    hasAuthError,
    authErrorCode: rawErrorCode || rawError,
    authErrorDescription: rawErrorDesc,
    friendlyErrorMessage,
  };
}

let cachedInitialRedirectState: AuthRedirectParamsSnapshot | null = null;

export function captureInitialAuthRedirectState(): AuthRedirectParamsSnapshot {
  if (cachedInitialRedirectState) {
    return cachedInitialRedirectState;
  }

  if (typeof window === 'undefined') {
    return parseAuthRedirectParams('', '');
  }

  const snapshot = parseAuthRedirectParams(
    window.location.search || '',
    window.location.hash || ''
  );
  cachedInitialRedirectState = snapshot;

  // Limpa parâmetros de erro ou token_hash da URL após captura para evitar reprocessamento em reload
  if (snapshot.hasAuthError || snapshot.tokenHash) {
    cleanAuthUrlParams();
  }

  return snapshot;
}

export function cleanAuthUrlParams(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    const paramsToStrip = [
      'error',
      'error_code',
      'error_description',
      'token_hash',
      'type',
      'code',
    ];
    let changed = false;

    for (const key of paramsToStrip) {
      if (url.searchParams.has(key)) {
        url.searchParams.delete(key);
        changed = true;
      }
    }

    if (url.hash) {
      const hashParams = new URLSearchParams(url.hash.slice(1));
      const hasAuthHashKeys =
        hashParams.has('error') ||
        hashParams.has('error_code') ||
        hashParams.has('error_description') ||
        hashParams.has('access_token') ||
        hashParams.has('refresh_token') ||
        hashParams.get('type') === 'recovery';
      if (hasAuthHashKeys) {
        url.hash = '';
        changed = true;
      }
    }

    if (changed) {
      window.history.replaceState(window.history.state, '', url.toString());
    }
  } catch {
    // Ignora erros de manipulação de history em ambientes restritos
  }
}

export function hasPasswordRecoveryPendingFlag(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(PASSWORD_RECOVERY_PENDING_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setPasswordRecoveryPendingFlag(pending: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (pending) {
      window.sessionStorage.setItem(PASSWORD_RECOVERY_PENDING_STORAGE_KEY, '1');
    } else {
      window.sessionStorage.removeItem(PASSWORD_RECOVERY_PENDING_STORAGE_KEY);
    }
  } catch {
    // Ignora falhas de storage
  }
}

export function validateRecoveryPassword(
  password: string,
  confirmPassword: string
): PasswordValidationResult {
  const hasMinLength =
    typeof password === 'string' &&
    password.length >= MIN_RECOVERY_PASSWORD_LENGTH &&
    password.trim().length > 0;
  const hasLetter = /[a-zA-Z]/.test(password);
  const hasNumberOrSymbol = /[\d\W_]/.test(password);
  const passwordsMatch = Boolean(password) && password === confirmPassword;

  if (!password || password.trim().length === 0) {
    return {
      valid: false,
      error: 'Informe a nova senha.',
      hasMinLength,
      hasLetter,
      hasNumberOrSymbol,
      passwordsMatch,
    };
  }

  if (password.length < MIN_RECOVERY_PASSWORD_LENGTH) {
    return {
      valid: false,
      error: `A nova senha deve ter pelo menos ${MIN_RECOVERY_PASSWORD_LENGTH} caracteres.`,
      hasMinLength,
      hasLetter,
      hasNumberOrSymbol,
      passwordsMatch,
    };
  }

  if (!passwordsMatch) {
    return {
      valid: false,
      error: 'A confirmação da senha não coincide com a nova senha digitada.',
      hasMinLength,
      hasLetter,
      hasNumberOrSymbol,
      passwordsMatch,
    };
  }

  return {
    valid: true,
    hasMinLength,
    hasLetter,
    hasNumberOrSymbol,
    passwordsMatch,
  };
}

export function mapAuthRecoveryErrorToMessage(err: {
  code?: string;
  message?: string;
  reasons?: string[];
}): string {
  const code = (err?.code || '').toLowerCase();
  const msg = (err?.message || '').toLowerCase();
  const reasons = Array.isArray(err?.reasons)
    ? err.reasons.map((r) => String(r).toLowerCase())
    : [];

  if (
    code === 'otp_expired' ||
    code === 'otp_disabled' ||
    code === 'flow_state_expired' ||
    code === 'flow_state_not_found' ||
    code === 'bad_code_verifier' ||
    code === 'access_denied' ||
    msg.includes('expired') ||
    msg.includes('invalid or has expired') ||
    msg.includes('otp')
  ) {
    return 'Este link de recuperação expirou, é inválido ou já foi utilizado. Solicite um novo link para redefinir sua senha.';
  }

  if (
    code === 'session_not_found' ||
    code === 'session_expired' ||
    code === 'bad_jwt' ||
    code === 'refresh_token_not_found' ||
    msg.includes('auth session missing') ||
    msg.includes('session')
  ) {
    return 'Sua sessão de recuperação expirou ou já foi encerrada. Solicite um novo link de recuperação.';
  }

  if (
    code === 'same_password' ||
    msg.includes('different from the old password') ||
    msg.includes('same password')
  ) {
    return 'A nova senha deve ser diferente da senha anterior.';
  }

  if (code === 'weak_password' || msg.includes('password should be at least') || reasons.length > 0) {
    if (reasons.includes('pwned') || msg.includes('pwned') || msg.includes('known to be')) {
      return 'Esta senha é muito comum ou foi exposta em vazamentos. Escolha uma senha mais forte.';
    }
    if (reasons.includes('characters') || msg.includes('character')) {
      return 'A senha não atende aos requisitos de complexidade (combine letras maiúsculas, minúsculas, números ou símbolos).';
    }
    return `A senha não atende à política de segurança mínima (pelo menos ${MIN_RECOVERY_PASSWORD_LENGTH} caracteres).`;
  }

  if (
    code === 'over_email_send_rate_limit' ||
    code === 'over_request_rate_limit' ||
    msg.includes('rate limit') ||
    msg.includes('security purposes')
  ) {
    return 'Muitas solicitações em sequência. Aguarde alguns instantes e tente novamente.';
  }

  return 'Não foi possível concluir a operação de recuperação. Solicite um novo link e tente novamente.';
}

export function isExpiredSessionRecoveryError(err: { code?: string; message?: string }): boolean {
  const code = (err?.code || '').toLowerCase();
  const msg = (err?.message || '').toLowerCase();
  return (
    code === 'otp_expired' ||
    code === 'session_not_found' ||
    code === 'session_expired' ||
    code === 'bad_jwt' ||
    code === 'refresh_token_not_found' ||
    msg.includes('auth session missing') ||
    msg.includes('session not found') ||
    msg.includes('expired') ||
    msg.includes('jwt')
  );
}
