import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PASSWORD_RECOVERY_REDIRECT_URL,
  isExpiredSessionRecoveryError,
  isValidRecoveryEmail,
  mapAuthRecoveryErrorToMessage,
  parseAuthRedirectParams,
  validateRecoveryPassword,
} from '../src/lib/authRecovery';

test('Redirect URL oficial configurada para https://chats.monarcahub.com', () => {
  assert.equal(PASSWORD_RECOVERY_REDIRECT_URL, 'https://chats.monarcahub.com');
});

test('parseAuthRedirectParams identifica recovery implícito sem afetar Magic Link', () => {
  const recovery = parseAuthRedirectParams(
    '',
    '#access_token=tok&expires_in=3600&refresh_token=ref&token_type=bearer&type=recovery'
  );
  assert.equal(recovery.isRecoveryUrl, true);
  assert.equal(recovery.hasAuthError, false);
  assert.equal(recovery.tokenHash, null);

  const magicLink = parseAuthRedirectParams(
    '',
    '#access_token=tok&expires_in=3600&refresh_token=ref&token_type=bearer&type=magiclink'
  );
  assert.equal(magicLink.isRecoveryUrl, false);
  assert.equal(magicLink.hasAuthError, false);
});

test('parseAuthRedirectParams identifica token_hash de recuperação e links expirados/inválidos', () => {
  const tokenHashLink = parseAuthRedirectParams('?token_hash=hash123&type=recovery', '');
  assert.equal(tokenHashLink.isRecoveryUrl, true);
  assert.equal(tokenHashLink.tokenHash, 'hash123');
  assert.equal(tokenHashLink.hasAuthError, false);

  const expiredHash = parseAuthRedirectParams(
    '',
    '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'
  );
  assert.equal(expiredHash.isRecoveryUrl, false);
  assert.equal(expiredHash.hasAuthError, true);
  assert.equal(expiredHash.authErrorCode, 'otp_expired');
  assert.match(expiredHash.friendlyErrorMessage || '', /expirou|inválido|utilizado/i);

  const expiredQuery = parseAuthRedirectParams(
    '?error=access_denied&error_code=flow_state_expired',
    ''
  );
  assert.equal(expiredQuery.hasAuthError, true);
  assert.match(expiredQuery.friendlyErrorMessage || '', /expirou|inválido|utilizado/i);
});

test('validateRecoveryPassword aplica política compatível com Supabase e correspondência', () => {
  const blank = validateRecoveryPassword('   ', '   ');
  assert.equal(blank.valid, false);
  assert.equal(blank.hasMinLength, false);

  const tooShort = validateRecoveryPassword('12345', '12345');
  assert.equal(tooShort.valid, false);
  assert.equal(tooShort.hasMinLength, false);
  assert.match(tooShort.error || '', /6 caracteres/);

  const mismatch = validateRecoveryPassword('Senha@123', 'Senha@456');
  assert.equal(mismatch.valid, false);
  assert.equal(mismatch.hasMinLength, true);
  assert.equal(mismatch.passwordsMatch, false);
  assert.match(mismatch.error || '', /coincide/i);

  const ok = validateRecoveryPassword('Senha@123', 'Senha@123');
  assert.equal(ok.valid, true);
  assert.equal(ok.hasMinLength, true);
  assert.equal(ok.passwordsMatch, true);
});

test('mapAuthRecoveryErrorToMessage traduz erros de política, sessão expirada e rate limit', () => {
  assert.match(
    mapAuthRecoveryErrorToMessage({ code: 'same_password' }),
    /diferente da senha anterior/i
  );
  assert.match(
    mapAuthRecoveryErrorToMessage({ code: 'weak_password', reasons: ['characters'] }),
    /complexidade/i
  );
  assert.match(
    mapAuthRecoveryErrorToMessage({ code: 'weak_password', reasons: ['pwned'] }),
    /vazamentos/i
  );
  assert.match(
    mapAuthRecoveryErrorToMessage({ code: 'over_email_send_rate_limit' }),
    /Aguarde alguns instantes/i
  );
  assert.equal(isExpiredSessionRecoveryError({ code: 'session_not_found' }), true);
  assert.equal(isExpiredSessionRecoveryError({ code: 'same_password' }), false);
});

test('isValidRecoveryEmail valida formato de e-mail corretamente', () => {
  assert.equal(isValidRecoveryEmail('gestor@empresa.com.br'), true);
  assert.equal(isValidRecoveryEmail('  gestor@empresa.com  '), true);
  assert.equal(isValidRecoveryEmail('invalido'), false);
  assert.equal(isValidRecoveryEmail(''), false);
});
