import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  computeAiQuotaDisplay,
  mapSubscriptionStatusPayload,
} from '../src/hooks/useSubscriptionStatus';
import { ToolsView } from '../src/components/ToolsView';
import { Account } from '../src/types';

const ACCOUNT_ZE_LED = '11111111-1111-4111-8111-111111111111';

const MOCK_ACCOUNT: Account = {
  id: ACCOUNT_ZE_LED,
  name: 'Zé Led',
  slug: 'ze-led',
  segment: 'Iluminação Automotiva',
  createdAt: '2026-12-10T10:00:00.000Z',
};

test('Cenário Zé Led: mapeia ai_confirmed=1, ai_quota=500, ai_pending=0, ai_remaining=499 e calcula 0,2%', () => {
  const mapped = mapSubscriptionStatusPayload({
    accountId: ACCOUNT_ZE_LED,
    rpcData: {
      plan_id: 'trial_7d',
      plan_name: 'Avaliação Gratuita (7 dias)',
      status: 'trialing',
      is_trial: true,
      days_remaining: 6,
      ai_confirmed: 1,
      ai_quota: 500,
      ai_pending: 0,
      ai_remaining: 499,
      active_channels_count: 1,
      max_active_channels: 1,
    },
  });

  assert.equal(mapped.aiConfirmed, 1);
  assert.equal(mapped.aiConsumed, 1);
  assert.equal(mapped.aiPending, 0);
  assert.equal(mapped.aiQuota, 500);
  assert.equal(mapped.aiRemaining, 499);

  const display = computeAiQuotaDisplay(mapped);
  assert.equal(display.confirmed, 1);
  assert.equal(display.quota, 500);
  assert.equal(display.remaining, 499);
  assert.equal(display.barWidthPercentage, 0.2);
  assert.equal(display.formattedPercentage, '0,2');

  const html = renderToStaticMarkup(
    <ToolsView
      darkMode={true}
      onBackToChats={() => {}}
      currentAccount={MOCK_ACCOUNT}
      initialSection="subscription"
      subscriptionStatus={mapped}
    />
  );

  assert.match(html, /1 \/ 500/);
  assert.match(html, /0,2% da franquia utilizada/);
  assert.match(html, /499 respostas restantes/);
  assert.match(html, /width:0\.2%/);
});

test('Reservas pendentes: não calcula consumo confirmado como ai_quota - ai_remaining', () => {
  const mapped = mapSubscriptionStatusPayload({
    accountId: ACCOUNT_ZE_LED,
    rpcData: {
      plan_id: 'trial_7d',
      status: 'trialing',
      ai_confirmed: 1,
      ai_quota: 500,
      ai_pending: 3,
      ai_remaining: 496,
    },
  });

  assert.equal(mapped.aiConfirmed, 1);
  assert.equal(mapped.aiPending, 3);
  assert.equal(mapped.aiEffectiveConsumed, 4);
  assert.equal(mapped.aiRemaining, 496);

  const display = computeAiQuotaDisplay(mapped);
  assert.equal(display.confirmed, 1);
  assert.equal(display.formattedPercentage, '0,2');
  assert.equal(display.remaining, 496);
});

test('Percentuais exatos e clamping visual: 0%, 100%, acima de 100% e dízima até 2 casas decimais', () => {
  const zero = computeAiQuotaDisplay({
    aiConfirmed: 0,
    aiConsumed: 0,
    aiQuota: 500,
    aiRemaining: 500,
  });
  assert.equal(zero.formattedPercentage, '0');
  assert.equal(zero.barWidthPercentage, 0);

  const full = computeAiQuotaDisplay({
    aiConfirmed: 500,
    aiConsumed: 500,
    aiQuota: 500,
    aiRemaining: 0,
  });
  assert.equal(full.formattedPercentage, '100');
  assert.equal(full.barWidthPercentage, 100);

  const over = computeAiQuotaDisplay({
    aiConfirmed: 515,
    aiConsumed: 515,
    aiQuota: 500,
    aiRemaining: 0,
  });
  assert.equal(over.barWidthPercentage, 100);
  assert.equal(over.formattedPercentage, '103');

  const decimal = computeAiQuotaDisplay({
    aiConfirmed: 1,
    aiConsumed: 1,
    aiQuota: 3,
    aiRemaining: 2,
  });
  assert.equal(decimal.formattedPercentage, '33,33');
});

test('Plano ilimitado e valores nulos: preserva ai_quota=null sem assumir 500', () => {
  const unlimitedTrial = mapSubscriptionStatusPayload({
    accountId: ACCOUNT_ZE_LED,
    rpcData: {
      plan_id: 'trial_vip',
      plan_name: 'Avaliação Ilimitada',
      status: 'trialing',
      is_trial: true,
      ai_confirmed: 42,
      ai_quota: null,
      ai_pending: 0,
      ai_remaining: null,
    },
  });

  assert.equal(unlimitedTrial.aiQuota, null);
  assert.equal(unlimitedTrial.aiRemaining, null);
  assert.equal(unlimitedTrial.aiConfirmed, 42);

  const display = computeAiQuotaDisplay(unlimitedTrial);
  assert.equal(display.isUnlimited, true);
  assert.equal(display.barWidthPercentage, 0);

  const html = renderToStaticMarkup(
    <ToolsView
      darkMode={true}
      onBackToChats={() => {}}
      currentAccount={MOCK_ACCOUNT}
      initialSection="subscription"
      subscriptionStatus={unlimitedTrial}
    />
  );

  assert.match(html, /42 \/ Ilimitado/);
  assert.match(html, /Franquia ilimitada/);
  assert.doesNotMatch(html, /\/ 500/);

  const paidWithQuota = mapSubscriptionStatusPayload({
    accountId: ACCOUNT_ZE_LED,
    rpcData: {
      plan_id: 'pro_2000',
      plan_name: 'Plano Pro',
      status: 'active',
      is_trial: false,
      ai_confirmed: 12,
      ai_quota: 2000,
      ai_pending: 2,
      ai_remaining: 1986,
    },
  });

  const paidHtml = renderToStaticMarkup(
    <ToolsView
      darkMode={true}
      onBackToChats={() => {}}
      currentAccount={MOCK_ACCOUNT}
      initialSection="subscription"
      subscriptionStatus={paidWithQuota}
    />
  );

  assert.match(paidHtml, /12 \/ 2000/);
});

test('Valores nulos na RPC (ai_confirmed=null) não calculam ai_quota - ai_remaining', () => {
  const nullConfirmed = mapSubscriptionStatusPayload({
    accountId: ACCOUNT_ZE_LED,
    rpcData: {
      plan_id: 'trial_7d',
      status: 'trialing',
      ai_confirmed: null,
      ai_quota: 500,
      ai_pending: null,
      ai_remaining: 490,
    },
  });

  assert.equal(nullConfirmed.aiConfirmed, 0);
  assert.equal(nullConfirmed.aiPending, 0);
  assert.equal(nullConfirmed.aiRemaining, 490);
});
