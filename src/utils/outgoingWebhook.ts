export type OutgoingWebhookOutcome = 'accepted' | 'rejected' | 'uncertain';

export interface OutgoingWebhookEvaluation {
  outcome: OutgoingWebhookOutcome;
  accepted: boolean;
  wamid: string;
  error: string;
  /**
   * - HTTP 2xx sem ok:false -> accepted (sent; delivered/read via eventos oficiais)
   * - Rejeição explícita (4xx definitivo ou HTTP 200 com ok:false) -> rejected (failed)
   * - Timeout, erro de rede ou 408/429/5xx -> uncertain (mantém pending sem marcar failed)
   */
  status: 'sent' | 'failed' | 'pending';
}

function extractWamidFromPayload(data: any): string {
  if (!data || typeof data !== 'object') return '';
  if (typeof data.wamid === 'string' && data.wamid.trim()) {
    return data.wamid.trim();
  }
  if (typeof data.id === 'string' && data.id.startsWith('wamid')) {
    return data.id.trim();
  }
  if (typeof data.messages?.[0]?.id === 'string' && data.messages[0].id.trim()) {
    return data.messages[0].id.trim();
  }
  if (typeof data.data?.wamid === 'string' && data.data.wamid.trim()) {
    return data.data.wamid.trim();
  }
  if (data.data?.id !== undefined && data.data?.id !== null && String(data.data.id).trim()) {
    return String(data.data.id).trim();
  }
  if (typeof data.meta_message_id === 'string' && data.meta_message_id.trim()) {
    return data.meta_message_id.trim();
  }
  return '';
}

function extractErrorMessage(data: any, fallback: string): string {
  if (data && typeof data === 'object') {
    if (typeof data.error === 'string' && data.error.trim()) return data.error.trim();
    if (typeof data.error?.message === 'string' && data.error.message.trim()) {
      return data.error.message.trim();
    }
    if (typeof data.message === 'string' && data.message.trim()) return data.message.trim();
    if (typeof data.details === 'string' && data.details.trim()) return data.details.trim();
  }
  return fallback;
}

const DEFINITE_REJECT_HTTP_STATUSES = new Set([400, 401, 403, 404, 405, 422]);

/**
 * Avalia a resposta do webhook de saída:
 * - HTTP 2xx com `{ ok: false }` -> falha explícita (`rejected` / `failed`)
 * - HTTP 400/401/403/404/405/422 -> falha explícita (`rejected` / `failed`)
 * - Timeout, HTTP 408/429/5xx ou status indeterminado -> resultado incerto (`uncertain` / `pending`)
 * - HTTP 2xx sem `ok: false` -> aceito (`accepted` / `sent`; `delivered` e `read` chegam exclusivamente pelos eventos oficiais de status)
 */
export function evaluateOutgoingWebhookResponse(params: {
  httpOk: boolean;
  httpStatus?: number;
  body: any;
}): OutgoingWebhookEvaluation {
  const { httpOk, httpStatus, body } = params;

  if (!httpOk) {
    if (body && typeof body === 'object' && body.ok === false) {
      return {
        outcome: 'rejected',
        accepted: false,
        wamid: '',
        error: extractErrorMessage(
          body,
          httpStatus
            ? `Webhook retornou falha (HTTP ${httpStatus}).`
            : 'Webhook retornou falha no envio.'
        ),
        status: 'failed',
      };
    }

    if (typeof httpStatus === 'number' && DEFINITE_REJECT_HTTP_STATUSES.has(httpStatus)) {
      return {
        outcome: 'rejected',
        accepted: false,
        wamid: '',
        error: extractErrorMessage(body, `Webhook rejeitou a requisição (HTTP ${httpStatus}).`),
        status: 'failed',
      };
    }

    const uncertainFallback = httpStatus
      ? `Resultado do envio incerto (HTTP ${httpStatus}). Aguarde a confirmação do servidor.`
      : 'Resultado do envio incerto. Aguarde a confirmação do servidor.';
    return {
      outcome: 'uncertain',
      accepted: false,
      wamid: '',
      error: extractErrorMessage(body, uncertainFallback),
      status: 'pending',
    };
  }

  if (body && typeof body === 'object' && body.ok === false) {
    return {
      outcome: 'rejected',
      accepted: false,
      wamid: '',
      error: extractErrorMessage(
        body,
        'O provedor retornou falha ao processar o envio (ok: false).'
      ),
      status: 'failed',
    };
  }

  return {
    outcome: 'accepted',
    accepted: true,
    wamid: extractWamidFromPayload(body),
    error: '',
    status: 'sent',
  };
}

/**
 * Classifica falhas de comunicação (timeout, queda de rede, abort) como resultado incerto,
 * evitando marcar como `failed` um envio que pode já ter sido processado pelo backend.
 */
export function evaluateOutgoingWebhookNetworkError(err: unknown): OutgoingWebhookEvaluation {
  const rawMessage =
    err && typeof err === 'object' && 'message' in err && typeof (err as any).message === 'string'
      ? (err as any).message.trim()
      : '';
  return {
    outcome: 'uncertain',
    accepted: false,
    wamid: '',
    error:
      rawMessage ||
      'Comunicação interrompida com o webhook. Aguarde a confirmação do servidor antes de reenviar.',
    status: 'pending',
  };
}

/**
 * Monta os cabeçalhos HTTP para o webhook de saída incluindo o token de sessão
 * autenticado do Supabase (sem uso de chaves privilegiadas ou segredos fixos no frontend).
 */
export function buildOutgoingWebhookHeaders(accessToken?: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const trimmed = typeof accessToken === 'string' ? accessToken.trim() : '';
  if (trimmed) {
    headers.Authorization = `Bearer ${trimmed}`;
  }
  return headers;
}

export interface PendingMessageInsertInput {
  id: string;
  accountId: string;
  conversationId: string;
  channelId?: string | null;
  senderType?: string;
  senderName: string;
  content: string;
  mediaUrl?: string | null;
  contentType: string;
  createdAt: string;
  metadata: Record<string, any>;
}

export function normalizeChannelId(raw?: string | null): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'all') return null;
  return trimmed;
}

/**
 * Monta o payload do registro pendente em `public.messages` antes do disparo ao webhook,
 * garantindo que `channel_id` real da conversa seja persistido junto ao `message_id`,
 * `account_id`, `conversation_id`, `sender_type`, `content_type` e metadados.
 */
export function buildPendingMessageInsertPayload(
  input: PendingMessageInsertInput
): Record<string, any> {
  return {
    id: input.id,
    account_id: input.accountId,
    conversation_id: input.conversationId,
    channel_id: normalizeChannelId(input.channelId),
    sender_type: input.senderType || 'agent',
    sender_name: input.senderName,
    content: input.content,
    media_url: input.mediaUrl ?? null,
    content_type: input.contentType,
    created_at: input.createdAt,
    status: 'pending',
    metadata: input.metadata,
  };
}


