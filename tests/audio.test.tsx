import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  buildPrivateAudioStoragePath,
  detectBestAudioRecordingFormat,
  formatAudioBytes,
  formatAudioSeconds,
  getAudioExtension,
  isAudioMessageRecord,
  isSafeAudioPlaybackUrl,
  isSupportedAudioMimeOrFile,
  normalizeAudioMimeType,
  PRIVATE_AUDIO_BUCKET,
} from '../src/utils/audioMedia';
import {
  extractMediaStorageRef,
  isTemporarySignedStorageUrl,
  registerMediaStorageProvider,
  resolveMediaPlaybackUrl,
  setActiveMediaStorageProvider,
  stripTemporaryMediaUrlMetadata,
  uploadMediaToStorage,
} from '../src/services/mediaStorage';
import {
  buildOutgoingWebhookHeaders,
  buildPendingMessageInsertPayload,
  evaluateOutgoingWebhookNetworkError,
  evaluateOutgoingWebhookResponse,
  normalizeChannelId,
} from '../src/utils/outgoingWebhook';
import { AudioPlayer } from '../src/components/AudioPlayer';
import { CRMDealDetailDrawer } from '../src/components/crm/CRMDealDetailDrawer';
import { WhatsAppWindowSnapshot } from '../src/utils/whatsappWindow';
import { CRMDeal, CRMStageItem, Message } from '../src/types';

const ACCOUNT_A = '11111111-1111-4111-8111-111111111111';
const CONV_1 = '88888888-8888-4888-8888-888888888881';
const MSG_1 = '99999999-9999-4999-8999-999999999991';
const PIPELINE_1 = '33333333-3333-4333-8333-333333333333';
const STAGE_OPEN = '44444444-4444-4444-8444-444444444441';
const CONTACT_1 = '55555555-5555-4555-8555-555555555551';
const CHANNEL_1 = '66666666-6666-4666-8666-666666666661';

const SAMPLE_STAGES: CRMStageItem[] = [
  {
    id: STAGE_OPEN,
    accountId: ACCOUNT_A,
    pipelineId: PIPELINE_1,
    name: 'Novo Lead',
    color: '#3b82f6',
    position: 0,
    stageType: 'open',
    isActive: true,
  },
];

const SAMPLE_DEAL: CRMDeal = {
  id: '77777777-7777-4777-8777-777777777771',
  accountId: ACCOUNT_A,
  pipelineId: PIPELINE_1,
  stageId: STAGE_OPEN,
  contactId: CONTACT_1,
  channelId: CHANNEL_1,
  conversationId: CONV_1,
  title: 'Orçamento Áudio',
  dealValue: 1200,
  currency: 'BRL',
  status: 'open',
  position: 0,
  createdAt: '2026-12-28T12:00:00.000Z',
  contact: {
    id: CONTACT_1,
    accountId: ACCOUNT_A,
    name: 'Cliente Teste',
    phone: '+55 11 99999-0000',
  },
  channelName: 'WhatsApp Oficial',
  channelType: 'whatsapp',
};

test('detectBestAudioRecordingFormat prioriza ogg/opus, depois mp4, depois webm/opus e fallback', () => {
  const oggFirst = detectBestAudioRecordingFormat((m) =>
    ['audio/ogg;codecs=opus', 'audio/webm;codecs=opus'].includes(m)
  );
  assert.equal(oggFirst.mimeType, 'audio/ogg;codecs=opus');
  assert.equal(oggFirst.extension, 'ogg');
  assert.equal(oggFirst.normalizedMimeType, 'audio/ogg');

  const mp4Next = detectBestAudioRecordingFormat((m) =>
    ['audio/mp4', 'audio/webm;codecs=opus'].includes(m)
  );
  assert.equal(mp4Next.mimeType, 'audio/mp4');
  assert.equal(mp4Next.extension, 'm4a');
  assert.equal(mp4Next.normalizedMimeType, 'audio/mp4');

  const webmNext = detectBestAudioRecordingFormat((m) => m === 'audio/webm;codecs=opus');
  assert.equal(webmNext.mimeType, 'audio/webm;codecs=opus');
  assert.equal(webmNext.extension, 'webm');

  const fallback = detectBestAudioRecordingFormat(() => false);
  assert.equal(fallback.mimeType, '');
  assert.equal(fallback.extension, 'webm');
  assert.equal(fallback.normalizedMimeType, 'audio/webm');
});

test('buildPrivateAudioStoragePath isola por empresa/conversa/audio/mensagem e bloqueia valores inválidos', () => {
  const path = buildPrivateAudioStoragePath({
    accountId: ACCOUNT_A,
    conversationId: CONV_1,
    messageId: MSG_1,
    extension: 'OGG',
  });
  assert.equal(path, `${ACCOUNT_A}/${CONV_1}/audio/${MSG_1}.ogg`);
  assert.equal(PRIVATE_AUDIO_BUCKET, 'chat-audio');

  assert.throws(() =>
    buildPrivateAudioStoragePath({
      accountId: 'all',
      conversationId: CONV_1,
      messageId: MSG_1,
      extension: 'ogg',
    })
  );
  assert.throws(() =>
    buildPrivateAudioStoragePath({
      accountId: '../other-account',
      conversationId: CONV_1,
      messageId: MSG_1,
      extension: 'ogg',
    })
  );
  assert.throws(() =>
    buildPrivateAudioStoragePath({
      accountId: ACCOUNT_A,
      conversationId: 'invalid-conv',
      messageId: MSG_1,
      extension: 'ogg',
    })
  );
});

test('normalizeAudioMimeType, getAudioExtension e isSupportedAudioMimeOrFile', () => {
  assert.equal(normalizeAudioMimeType('audio/ogg; codecs=opus'), 'audio/ogg');
  assert.equal(normalizeAudioMimeType('audio/mp3'), 'audio/mpeg');
  assert.equal(normalizeAudioMimeType('audio/x-m4a'), 'audio/mp4');
  assert.equal(normalizeAudioMimeType('', 'voz.opus'), 'audio/ogg');
  assert.equal(getAudioExtension('audio/mp4'), 'm4a');
  assert.equal(getAudioExtension('audio/ogg;codecs=opus'), 'ogg');
  assert.equal(isSupportedAudioMimeOrFile('audio/webm;codecs=opus'), true);
  assert.equal(isSupportedAudioMimeOrFile('application/octet-stream', 'gravacao.m4a'), true);
  assert.equal(isSupportedAudioMimeOrFile('image/png', 'foto.png'), false);
});

test('isAudioMessageRecord detecta áudios corretamente sem confundir vídeos webm', () => {
  assert.equal(isAudioMessageRecord({ contentType: 'audio' }), true);
  assert.equal(
    isAudioMessageRecord({ contentType: 'text', metadata: { mime_type: 'audio/ogg' } }),
    true
  );
  assert.equal(
    isAudioMessageRecord({ mediaUrl: 'https://cdn.site/msg.opus?token=abc' }),
    true
  );
  assert.equal(
    isAudioMessageRecord({
      mediaUrl: `https://proj.supabase.co/storage/v1/object/sign/chat-media/${ACCOUNT_A}/${CONV_1}/audio/${MSG_1}.webm?token=xyz`,
    }),
    true
  );
  assert.equal(
    isAudioMessageRecord({
      contentType: 'video',
      mediaUrl: 'https://cdn.site/videos/demo.webm',
    }),
    false
  );
});

test('isSafeAudioPlaybackUrl bloqueia data: e javascript: e permite origens seguras', () => {
  assert.equal(isSafeAudioPlaybackUrl('https://cdn.example.com/a.ogg'), true);
  assert.equal(isSafeAudioPlaybackUrl('http://cdn.example.com/a.mp3'), true);
  assert.equal(isSafeAudioPlaybackUrl('blob:https://app.example.com/123'), true);
  assert.equal(isSafeAudioPlaybackUrl('/api/audio-proxy?url=https%3A%2F%2Fcdn.example.com%2Fa.ogg'), true);
  assert.equal(isSafeAudioPlaybackUrl('/uploads/sample.ogg'), true);
  assert.equal(isSafeAudioPlaybackUrl('data:audio/ogg;base64,T2dnUw=='), false);
  assert.equal(isSafeAudioPlaybackUrl('javascript:alert(1)'), false);
  assert.equal(isSafeAudioPlaybackUrl(''), false);
});

test('formatAudioSeconds e formatAudioBytes formatam corretamente', () => {
  assert.equal(formatAudioSeconds(0), '0:00');
  assert.equal(formatAudioSeconds(9), '0:09');
  assert.equal(formatAudioSeconds(75), '1:15');
  assert.equal(formatAudioSeconds(-5), '0:00');
  assert.equal(formatAudioBytes(512), '512 B');
  assert.equal(formatAudioBytes(2048), '2.0 KB');
  assert.equal(formatAudioBytes(2 * 1024 * 1024), '2.00 MB');
});

test('AudioPlayer usa preload="none", exibe erro honesto sem arquivo e oculta link externo para bucket privado', () => {
  const unavailableHtml = renderToStaticMarkup(
    <AudioPlayer src="" duration="0:12" darkMode={true} messageId="m-empty" />
  );
  assert.match(unavailableHtml, /preload="none"/);
  assert.match(unavailableHtml, /Arquivo de áudio indisponível/);
  assert.match(unavailableHtml, /disabled=""/);
  assert.match(unavailableHtml, /1x/);

  const privateHtml = renderToStaticMarkup(
    <AudioPlayer
      src="https://proj.supabase.co/storage/v1/object/sign/chat-audio/a.ogg?token=123"
      duration="0:42"
      darkMode={true}
      messageId={MSG_1}
      storageBucket={PRIVATE_AUDIO_BUCKET}
      storagePath={`${ACCOUNT_A}/${CONV_1}/audio/${MSG_1}.ogg`}
      compact={true}
    />
  );
  assert.match(privateHtml, /preload="none"/);
  assert.match(privateHtml, /role="slider"/);
  assert.match(privateHtml, /0:42/);
  assert.match(privateHtml, /1x/);
  assert.doesNotMatch(privateHtml, /Abrir áudio original em nova aba/);
  assert.doesNotMatch(privateHtml, /Arquivo de áudio indisponível/);

  const publicHtml = renderToStaticMarkup(
    <AudioPlayer
      src="https://cdn.example.com/audio.mp3"
      duration="1:05"
      darkMode={false}
      messageId="m-pub"
    />
  );
  assert.match(publicHtml, /preload="none"/);
  assert.match(publicHtml, /Abrir áudio original em nova aba/);
});

test('CRMDealDetailDrawer reutiliza gravador de áudio, player compacto e respeita janela de 24h', () => {
  const nowMs = Date.parse('2026-12-28T18:00:00.000Z');
  const audioMessages: Message[] = [
    {
      id: MSG_1,
      accountId: ACCOUNT_A,
      conversationId: CONV_1,
      senderType: 'contact',
      content: 'Mensagem de voz',
      contentType: 'audio',
      mediaDuration: '0:18',
      mediaUrl: 'https://cdn.example.com/in.ogg',
      status: 'delivered',
      timestamp: '14:00',
      createdAt: '2026-12-28T17:00:00.000Z',
    },
    {
      id: '99999999-9999-4999-8999-999999999992',
      accountId: ACCOUNT_A,
      conversationId: CONV_1,
      senderType: 'agent',
      content: 'Mensagem de voz (0:09)',
      contentType: 'audio',
      mediaDuration: '0:09',
      status: 'sent',
      timestamp: '14:01',
      createdAt: '2026-12-28T17:01:00.000Z',
      metadata: {
        storageBucket: PRIVATE_AUDIO_BUCKET,
        storagePath: `${ACCOUNT_A}/${CONV_1}/audio/99999999-9999-4999-8999-999999999992.ogg`,
      },
    },
  ];

  const openSnapshot: WhatsAppWindowSnapshot = {
    channelClassification: 'meta_official',
    isApplicable: true,
    lastInteractionAtMs: nowMs - 60 * 60 * 1000,
    expiresAtMs: nowMs + 23 * 60 * 60 * 1000,
    serverNowOffsetMs: 0,
    source: 'rpc',
    checkedAtMs: nowMs,
    seq: 1,
  };

  const openHtml = renderToStaticMarkup(
    <CRMDealDetailDrawer
      deal={SAMPLE_DEAL}
      stages={SAMPLE_STAGES}
      agents={[]}
      darkMode={true}
      onClose={() => {}}
      onOpenConversation={() => {}}
      onUpdateDeal={async () => ({ success: true })}
      onRequestStageMove={() => {}}
      loadDealDetailsData={async () => ({ activities: [], history: [] })}
      addDealNote={async () => ({ success: false })}
      conversationMessages={audioMessages}
      windowSnapshot={openSnapshot}
      onSendMessage={async () => ({ ok: true, status: 'sent' })}
      currentTimeMs={nowMs}
    />
  );

  assert.match(openHtml, /id="crm-send-voice-note"/);
  assert.match(openHtml, /0:18/);
  assert.match(openHtml, /0:09/);
  assert.match(openHtml, /preload="none"/);
  assert.match(openHtml, /role="slider"/);
  assert.doesNotMatch(openHtml, /Arquivo de áudio indisponível/);

  const expiredSnapshot: WhatsAppWindowSnapshot = {
    ...openSnapshot,
    lastInteractionAtMs: nowMs - 26 * 60 * 60 * 1000,
    expiresAtMs: nowMs - 2 * 60 * 60 * 1000,
  };
  const expiredHtml = renderToStaticMarkup(
    <CRMDealDetailDrawer
      deal={SAMPLE_DEAL}
      stages={SAMPLE_STAGES}
      agents={[]}
      darkMode={true}
      onClose={() => {}}
      onOpenConversation={() => {}}
      onUpdateDeal={async () => ({ success: true })}
      onRequestStageMove={() => {}}
      loadDealDetailsData={async () => ({ activities: [], history: [] })}
      addDealNote={async () => ({ success: false })}
      conversationMessages={audioMessages}
      windowSnapshot={expiredSnapshot}
      onSendMessage={async () => ({ ok: false })}
      currentTimeMs={nowMs}
    />
  );
  assert.doesNotMatch(expiredHtml, /id="crm-send-voice-note"/);
  assert.match(expiredHtml, /id="crm-quick-message-send"[^>]*disabled=""/);
});

test('evaluateOutgoingWebhookResponse diferencia aceito (sent), rejeição explícita (failed) e falha incerta (pending)', () => {
  const withWamid = evaluateOutgoingWebhookResponse({
    httpOk: true,
    httpStatus: 200,
    body: { ok: true, wamid: 'wamid.HBgMNTUxMTk5OTk5MDAwMA==' },
  });
  assert.equal(withWamid.outcome, 'accepted');
  assert.equal(withWamid.accepted, true);
  assert.equal(withWamid.status, 'sent');
  assert.equal(withWamid.wamid, 'wamid.HBgMNTUxMTk5OTk5MDAwMA==');
  assert.equal(withWamid.error, '');

  const withMessagesArray = evaluateOutgoingWebhookResponse({
    httpOk: true,
    httpStatus: 200,
    body: { messages: [{ id: 'wamid.META123' }] },
  });
  assert.equal(withMessagesArray.outcome, 'accepted');
  assert.equal(withMessagesArray.accepted, true);
  assert.equal(withMessagesArray.status, 'sent');
  assert.equal(withMessagesArray.wamid, 'wamid.META123');

  const okFalse200 = evaluateOutgoingWebhookResponse({
    httpOk: true,
    httpStatus: 200,
    body: { ok: false, error: 'Número inválido no canal', wamid: 'wamid.SHOULD_IGNORE' },
  });
  assert.equal(okFalse200.outcome, 'rejected');
  assert.equal(okFalse200.accepted, false);
  assert.equal(okFalse200.status, 'failed');
  assert.equal(okFalse200.wamid, '');
  assert.equal(okFalse200.error, 'Número inválido no canal');

  for (const status of [400, 401, 403, 404, 405, 422]) {
    const clientReject = evaluateOutgoingWebhookResponse({
      httpOk: false,
      httpStatus: status,
      body: { error: `Erro ${status}` },
    });
    assert.equal(clientReject.outcome, 'rejected');
    assert.equal(clientReject.accepted, false);
    assert.equal(clientReject.status, 'failed');
    assert.equal(clientReject.error, `Erro ${status}`);
  }

  for (const status of [408, 429, 500, 502, 504]) {
    const uncertainResp = evaluateOutgoingWebhookResponse({
      httpOk: false,
      httpStatus: status,
      body: { message: 'Gateway timeout' },
    });
    assert.equal(uncertainResp.outcome, 'uncertain');
    assert.equal(uncertainResp.accepted, false);
    assert.equal(uncertainResp.status, 'pending');
    assert.equal(uncertainResp.wamid, '');
    assert.equal(uncertainResp.error, 'Gateway timeout');
  }

  const netErr = evaluateOutgoingWebhookNetworkError(new Error('Failed to fetch'));
  assert.equal(netErr.outcome, 'uncertain');
  assert.equal(netErr.accepted, false);
  assert.equal(netErr.status, 'pending');
  assert.equal(netErr.wamid, '');
  assert.equal(netErr.error, 'Failed to fetch');
});

test('mediaStorage: extrai referência persistente, detecta/remove URLs temporárias e suporta múltiplos provedores (S3 compatível)', async () => {
  // Referência com provider explícito
  const s3Ref = extractMediaStorageRef({
    storage_provider: 's3',
    storage_bucket: 'vps-chat-media',
    storage_path: `${ACCOUNT_A}/${CONV_1}/audio/${MSG_1}.ogg`,
  });
  assert.deepEqual(s3Ref, {
    provider: 's3',
    bucket: 'vps-chat-media',
    path: `${ACCOUNT_A}/${CONV_1}/audio/${MSG_1}.ogg`,
  });

  // Compatibilidade com registros anteriores sem storage_provider -> default supabase
  const legacyRef = extractMediaStorageRef({
    storageBucket: 'chat-media',
    storagePath: `${ACCOUNT_A}/${CONV_1}/audio/${MSG_1}.ogg`,
  });
  assert.equal(legacyRef?.provider, 'supabase');
  assert.equal(legacyRef?.bucket, 'chat-media');

  // Rejeita traversal
  assert.equal(
    extractMediaStorageRef({
      storage_provider: 'supabase',
      storage_bucket: 'chat-media',
      storage_path: '../other/secret.ogg',
    }),
    null
  );

  // Detecta URLs temporárias assinadas (Supabase e S3)
  assert.equal(
    isTemporarySignedStorageUrl(
      'https://proj.supabase.co/storage/v1/object/sign/chat-media/a.ogg?token=abc'
    ),
    true
  );
  assert.equal(
    isTemporarySignedStorageUrl(
      'https://minio.vps.local/chat-media/a.ogg?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature=deadbeef'
    ),
    true
  );
  assert.equal(isTemporarySignedStorageUrl('https://cdn.example.com/legacy/a.mp3'), false);

  // Remove URLs temporárias dos metadados persistentes
  const sanitized = stripTemporaryMediaUrlMetadata({
    storage_provider: 'supabase',
    storage_bucket: 'chat-media',
    storage_path: `${ACCOUNT_A}/${CONV_1}/audio/${MSG_1}.ogg`,
    signedUrl: 'https://proj.supabase.co/storage/v1/object/sign/x?token=1',
    signedUrlExpiresAt: '2026-12-30T18:00:00Z',
    temporaryUrl: 'https://proj.supabase.co/storage/v1/object/sign/x?token=1',
    mediaUrl: 'https://proj.supabase.co/storage/v1/object/sign/x?token=1',
    mimeType: 'audio/ogg',
  });
  assert.equal('signedUrl' in sanitized, false);
  assert.equal('signedUrlExpiresAt' in sanitized, false);
  assert.equal('temporaryUrl' in sanitized, false);
  assert.equal('mediaUrl' in sanitized, false);
  assert.equal(sanitized.storage_provider, 'supabase');
  assert.equal(sanitized.mimeType, 'audio/ogg');

  // Provedor customizado S3 compatível plugado na camada compartilhada
  const mockProviderId = 's3-test-vps';
  registerMediaStorageProvider({
    id: mockProviderId,
    async upload(req) {
      return {
        ok: true,
        asset: {
          messageId: req.messageId,
          storageProvider: mockProviderId,
          storageBucket: req.bucket || 'vps-media',
          storagePath: `${req.accountId}/${req.conversationId}/audio/${req.messageId}.${req.extension}`,
          temporaryUrl: 'https://s3.vps.example/signed-upload-temp',
          signedUrl: 'https://s3.vps.example/signed-upload-temp',
          mimeType: req.mimeType,
          extension: req.extension,
          fileName: req.fileName,
          sizeBytes: req.blob.size,
          durationSeconds: req.durationSeconds || 0,
        },
      };
    },
    async getTemporaryUrl(ref) {
      return `https://s3.vps.example/${ref.bucket}/${ref.path}?X-Amz-Signature=fresh`;
    },
  });

  setActiveMediaStorageProvider(mockProviderId);
  try {
    const res = await uploadMediaToStorage({
      blob: new Blob(['abc'], { type: 'audio/ogg' }),
      accountId: ACCOUNT_A,
      conversationId: CONV_1,
      messageId: MSG_1,
      category: 'audio',
      mimeType: 'audio/ogg',
      extension: 'ogg',
      fileName: 'teste.ogg',
      bucket: 'vps-media',
    });
    assert.equal(res.ok, true);
    assert.equal(res.asset?.storageProvider, mockProviderId);

    const resolved = await resolveMediaPlaybackUrl({
      storageRef: {
        provider: mockProviderId,
        bucket: 'vps-media',
        path: `${ACCOUNT_A}/${CONV_1}/audio/${MSG_1}.ogg`,
      },
    });
    assert.match(resolved || '', /^https:\/\/s3\.vps\.example\/vps-media\/.+\?X-Amz-Signature=fresh$/);

    // Fallback para arquivo antigo sem referência de storage
    const legacyResolved = await resolveMediaPlaybackUrl({
      storageRef: null,
      fallbackUrl: 'https://cdn.example.com/antigo.mp3',
    });
    assert.equal(legacyResolved, 'https://cdn.example.com/antigo.mp3');
  } finally {
    setActiveMediaStorageProvider(null);
  }
});

test('AudioPlayer suporta storageProvider S3 e oculta link externo para URLs assinadas temporárias', () => {
  const s3PlayerHtml = renderToStaticMarkup(
    <AudioPlayer
      src=""
      duration="0:21"
      darkMode={true}
      messageId={MSG_1}
      storageProvider="s3"
      storageBucket="vps-media"
      storagePath={`${ACCOUNT_A}/${CONV_1}/audio/${MSG_1}.ogg`}
    />
  );
  assert.match(s3PlayerHtml, /preload="none"/);
  assert.doesNotMatch(s3PlayerHtml, /Arquivo de áudio indisponível/);
  assert.doesNotMatch(s3PlayerHtml, /Abrir áudio original em nova aba/);

  const tempSignedHtml = renderToStaticMarkup(
    <AudioPlayer
      src="https://proj.supabase.co/storage/v1/object/sign/chat-media/a.ogg?token=123"
      duration="0:15"
      darkMode={true}
      messageId="m-temp"
    />
  );
  assert.doesNotMatch(tempSignedHtml, /Abrir áudio original em nova aba/);
});

test('buildOutgoingWebhookHeaders inclui Authorization Bearer quando há token de sessão e omite quando vazio', () => {
  assert.deepEqual(buildOutgoingWebhookHeaders('eyJhbGciOiJIUzI1NiJ9.token'), {
    'Content-Type': 'application/json',
    Authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.token',
  });
  assert.deepEqual(buildOutgoingWebhookHeaders('  '), {
    'Content-Type': 'application/json',
  });
  assert.deepEqual(buildOutgoingWebhookHeaders(null), {
    'Content-Type': 'application/json',
  });
});

test('buildPendingMessageInsertPayload preserva channel_id real, identificadores e metadados do áudio sem URL temporária', () => {
  const pendingPayload = buildPendingMessageInsertPayload({
    id: MSG_1,
    accountId: ACCOUNT_A,
    conversationId: CONV_1,
    channelId: `  ${CHANNEL_1}  `,
    senderType: 'agent',
    senderName: 'Atendente',
    content: 'Mensagem de voz (0:12)',
    mediaUrl: null,
    contentType: 'audio',
    createdAt: '2026-12-30T16:45:00.000Z',
    metadata: {
      agent_id: 'agent-1',
      storage_provider: 'supabase',
      storage_bucket: PRIVATE_AUDIO_BUCKET,
      storage_path: `${ACCOUNT_A}/${CONV_1}/audio/${MSG_1}.ogg`,
      mimeType: 'audio/ogg',
      durationSeconds: 12,
    },
  });

  assert.equal(pendingPayload.id, MSG_1);
  assert.equal(pendingPayload.account_id, ACCOUNT_A);
  assert.equal(pendingPayload.conversation_id, CONV_1);
  assert.equal(pendingPayload.channel_id, CHANNEL_1);
  assert.equal(pendingPayload.sender_type, 'agent');
  assert.equal(pendingPayload.content_type, 'audio');
  assert.equal(pendingPayload.status, 'pending');
  assert.equal(pendingPayload.media_url, null);
  assert.equal(pendingPayload.metadata.storage_bucket, 'chat-audio');
  assert.equal(
    pendingPayload.metadata.storage_path,
    `${ACCOUNT_A}/${CONV_1}/audio/${MSG_1}.ogg`
  );

  assert.equal(normalizeChannelId('all'), null);
  assert.equal(normalizeChannelId('   '), null);
  assert.equal(normalizeChannelId(undefined), null);
  assert.equal(normalizeChannelId(CHANNEL_1), CHANNEL_1);
});
