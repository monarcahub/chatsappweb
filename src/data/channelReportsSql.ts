// =========================================================================
// SQL ADITIVO REVISADO E APLICADO MANUALMENTE — RELATÓRIO POR CANAL
// NÃO EXECUTADO AUTOMATICAMENTE PELO APLICATIVO.
// =========================================================================

export const CHANNEL_REPORTS_RPC_SQL = `-- ChatsApp Web AI: relatório agregado por canal.
-- Corrige o script do Studio AI para o schema conhecido (messages.channel_id é
-- varchar, conversations.channel_id e channels.id são UUID).
-- Não altera registros, tabelas, políticas RLS ou triggers.
-- O índice sugerido pelo Studio pode ser avaliado separadamente.
BEGIN;
SET LOCAL lock_timeout = '3s';

-- A interface usa is_active para distinguir canais ativos/inativos.
-- Não adivinhar o estado se a coluna real ainda não existir.
DO $preflight$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_attribute a
    WHERE a.attrelid = 'public.channels'::regclass
      AND a.attname = 'is_active' AND NOT a.attisdropped
      AND a.atttypid = 'pg_catalog.bool'::regtype
  ) THEN
    RAISE EXCEPTION 'Preflight: confirme o campo booleano channels.is_active antes de instalar o relatorio.';
  END IF;
END;
$preflight$;

CREATE OR REPLACE FUNCTION public.get_channel_message_report(
  p_account_id uuid,
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_channel_ids uuid[] DEFAULT NULL,
  p_platform_types text[] DEFAULT NULL,
  p_timezone text DEFAULT 'America/Sao_Paulo'
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_tz text := 'America/Sao_Paulo';
  v_platform_filters text[];
  v_result jsonb;
BEGIN
  IF v_user_id IS NULL OR p_account_id IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.account_users au
    WHERE au.account_id = p_account_id
      AND au.user_id = v_user_id
      AND COALESCE(au.is_ai_agent, false) = false
  ) THEN
    RAISE EXCEPTION 'Acesso negado para a empresa informada.'
      USING ERRCODE = '42501';
  END IF;

  -- O frontend fornece os limites UTC absolutos (inicio inclusivo, fim exclusivo).
  IF p_start_at IS NULL OR p_end_at IS NULL
     OR NOT isfinite(p_start_at) OR NOT isfinite(p_end_at)
     OR p_start_at >= p_end_at THEN
    RAISE EXCEPTION 'Intervalo de datas invalido.' USING ERRCODE = '22023';
  END IF;
  IF p_end_at - p_start_at > interval '366 days' THEN
    RAISE EXCEPTION 'Intervalo maximo de 366 dias.' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_timezone_names z
    WHERE z.name = btrim(p_timezone)
  ) THEN
    v_tz := btrim(p_timezone);
  END IF;

  SELECT array_agg(DISTINCT lower(btrim(t)))
    INTO v_platform_filters
  FROM unnest(p_platform_types) AS f(t)
  WHERE btrim(t) <> '';

  WITH account_channels AS (
    SELECT
      ch.id,
      ch.name,
      COALESCE(NULLIF(lower(btrim(ch.type)), ''), 'unknown') AS channel_type,
      COALESCE(ch.is_active, true) AS is_active
    FROM public.channels ch
    WHERE ch.account_id = p_account_id
  ),
  scoped_channels AS (
    SELECT ac.*
    FROM account_channels ac
    WHERE (p_channel_ids IS NULL OR cardinality(p_channel_ids) = 0
           OR ac.id = ANY(p_channel_ids))
      AND (v_platform_filters IS NULL OR cardinality(v_platform_filters) = 0
           OR ac.channel_type = ANY(v_platform_filters))
  ),
  raw_messages AS (
    SELECT
      m.id,
      m.conversation_id,
      c.id AS actual_conversation_id,
      c.channel_id AS conv_channel_id,
      NULLIF(lower(btrim(m.channel_id::text)), '') AS msg_channel_key,
      lower(btrim(COALESCE(m.sender_type, ''))) AS raw_sender,
      lower(btrim(COALESCE(m.content_type, ''))) AS raw_content_type,
      lower(btrim(COALESCE(m.status, ''))) AS raw_status,
      CASE WHEN jsonb_typeof(m.metadata) = 'object' THEN m.metadata
           ELSE '{}'::jsonb END AS meta
    FROM public.messages m
    LEFT JOIN public.conversations c
      ON c.id = m.conversation_id AND c.account_id = p_account_id
    WHERE m.account_id = p_account_id
      AND m.created_at >= p_start_at
      AND m.created_at < p_end_at
  ),
  classified AS (
    SELECT
      rm.id AS msg_id,
      rm.conversation_id,
      -- Resolver o texto pelo UUID de um canal real, sem converter texto arbitrario em UUID.
      COALESCE(mc.id, cc.id) AS effective_channel_id,
      (
        rm.actual_conversation_id IS NULL
        OR (rm.msg_channel_key IS NOT NULL AND mc.id IS NULL)
        OR (rm.conv_channel_id IS NOT NULL AND cc.id IS NULL)
        OR (mc.id IS NOT NULL AND cc.id IS NOT NULL AND mc.id <> cc.id)
        OR (mc.id IS NULL AND cc.id IS NULL)
      ) AS is_divergent,
      (
        rm.raw_sender = 'system'
        OR rm.raw_content_type IN (
          'system', 'status', 'receipt', 'read_receipt', 'delivery_receipt',
          'event', 'notification', 'call', 'voice_call'
        )
        OR EXISTS (
          SELECT 1 FROM unnest(ARRAY[
            'isSystemEvent','is_system_event','isStatusEvent','is_status_event',
            'isReadReceipt','is_read_receipt'
          ]) AS flag(k)
          WHERE lower(btrim(COALESCE(rm.meta->>flag.k, '')))
                IN ('true','t','1','yes','on')
        )
      ) AS is_system,
      CASE
        WHEN rm.raw_sender IN ('ai','bot','ia','assistant') THEN 'ai'
        WHEN rm.raw_sender IN ('coexistence_mobile','mobile','device','celular') THEN 'human_coexistence'
        WHEN rm.raw_sender IN ('agent','user') THEN
          CASE WHEN lower(btrim(COALESCE(rm.meta->>'viaCoexistence', '')))
                    IN ('true','t','1','yes','on')
               THEN 'human_coexistence' ELSE 'human_platform' END
        WHEN rm.raw_sender IN ('contact','customer','client','lead') THEN
          CASE WHEN EXISTS (
            SELECT 1 FROM unnest(ARRAY['fromMe','from_me','viaCoexistence']) AS flag(k)
            WHERE lower(btrim(COALESCE(rm.meta->>flag.k, '')))
                  IN ('true','t','1','yes','on')
          ) THEN 'human_coexistence' ELSE 'customer' END
        ELSE 'unknown'
      END AS sender_bucket,
      rm.raw_status
    FROM raw_messages rm
    LEFT JOIN account_channels mc ON mc.id::text = rm.msg_channel_key
    LEFT JOIN account_channels cc ON cc.id = rm.conv_channel_id
  ),
  final_rows AS (
    SELECT
      cl.*,
      (
        (cl.sender_bucket IN ('ai','human_platform','human_coexistence')
          AND cl.raw_status NOT IN ('sent','delivered','read','played'))
        OR (cl.sender_bucket = 'customer'
          AND cl.raw_status IN ('failed','error','erro'))
      ) AS is_excluded_status
    FROM classified cl
  ),
  channel_agg AS (
    SELECT
      sc.id AS channel_id,
      sc.name AS channel_name,
      sc.channel_type,
      sc.is_active,
      count(fr.msg_id) FILTER (WHERE fr.sender_bucket = 'customer') AS customer_messages,
      count(fr.msg_id) FILTER (WHERE fr.sender_bucket = 'ai') AS ai_messages,
      count(fr.msg_id) FILTER (WHERE fr.sender_bucket = 'human_platform') AS human_platform_messages,
      count(fr.msg_id) FILTER (WHERE fr.sender_bucket = 'human_coexistence') AS human_coexistence_messages,
      count(DISTINCT fr.conversation_id) FILTER (
        WHERE fr.sender_bucket IN ('customer','ai','human_platform','human_coexistence')
      ) AS active_conversations
    FROM scoped_channels sc
    LEFT JOIN final_rows fr
      ON fr.effective_channel_id = sc.id
     AND NOT fr.is_system
     AND NOT fr.is_divergent
     AND NOT fr.is_excluded_status
    GROUP BY sc.id, sc.name, sc.channel_type, sc.is_active
  ),
  global_stats AS (
    SELECT
      count(DISTINCT fr.conversation_id) FILTER (
        WHERE NOT fr.is_system AND NOT fr.is_divergent AND NOT fr.is_excluded_status
          AND fr.sender_bucket IN ('customer','ai','human_platform','human_coexistence')
          AND fr.effective_channel_id IN (SELECT id FROM scoped_channels)
      ) AS total_active_conversations,
      -- Sem canal confiavel, nao ha como aplicar filtro de canal: aviso por empresa/periodo.
      count(*) FILTER (
        WHERE NOT fr.is_system AND NOT fr.is_excluded_status AND fr.is_divergent
      ) AS divergent_messages_count,
      count(*) FILTER (
        WHERE fr.is_system AND NOT fr.is_divergent
          AND fr.effective_channel_id IN (SELECT id FROM scoped_channels)
      ) AS excluded_system_count,
      count(*) FILTER (
        WHERE NOT fr.is_system AND NOT fr.is_divergent AND fr.is_excluded_status
          AND fr.effective_channel_id IN (SELECT id FROM scoped_channels)
      ) AS excluded_pending_or_failed_count,
      count(*) FILTER (
        WHERE NOT fr.is_system AND NOT fr.is_divergent
          AND fr.sender_bucket = 'unknown'
          AND fr.effective_channel_id IN (SELECT id FROM scoped_channels)
      ) AS unknown_sender_count
    FROM final_rows fr
  )
  SELECT jsonb_build_object(
    'time_zone', v_tz,
    'channels', COALESCE(
      (SELECT jsonb_agg(
        jsonb_build_object(
          'channel_id', ca.channel_id,
          'channel_name', ca.channel_name,
          'channel_type', ca.channel_type,
          'is_active', ca.is_active,
          'customer_messages', ca.customer_messages,
          'ai_messages', ca.ai_messages,
          'human_platform_messages', ca.human_platform_messages,
          'human_coexistence_messages', ca.human_coexistence_messages,
          'human_total_messages', ca.human_platform_messages + ca.human_coexistence_messages,
          'total_messages', ca.customer_messages + ca.ai_messages
                          + ca.human_platform_messages + ca.human_coexistence_messages,
          'active_conversations', ca.active_conversations
        )
        ORDER BY (ca.customer_messages + ca.ai_messages
                + ca.human_platform_messages + ca.human_coexistence_messages) DESC,
                 ca.channel_name ASC, ca.channel_id ASC
      ) FROM channel_agg ca), '[]'::jsonb
    ),
    'total_active_conversations', gs.total_active_conversations,
    'divergent_messages_count', gs.divergent_messages_count,
    'excluded_system_count', gs.excluded_system_count,
    'excluded_pending_or_failed_count', gs.excluded_pending_or_failed_count,
    'unknown_sender_count', gs.unknown_sender_count
  )
  INTO v_result
  FROM global_stats gs;

  RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_channel_message_report(uuid,timestamptz,timestamptz,uuid[],text[],text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_channel_message_report(uuid,timestamptz,timestamptz,uuid[],text[],text)
  TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;`;
