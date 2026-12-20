import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateTransactionRisk, formatINR } from './riskEngine';

test('Safe Pay preset scores SAFE (0-39) with zero triggered signals', () => {
  const result = evaluateTransactionRisk({
    payeeName: 'Sharma Tea Stall',
    payeeUpiId: 'sharmatea@okicici',
    amount: 180,
    note: 'Chai',
    transactionType: 'pay',
    signals: {
      activeUnknownCall: false,
      screenSharingActive: false,
      firstTimePayee: false,
      highMuleVelocity: false,
    },
  });

  assert.equal(result.level, 'SAFE');
  assert.ok(result.score < 40, `Expected SAFE score < 40, got ${result.score}`);
  assert.equal(result.triggeredSignals.length, 0);
  assert.equal(result.latencyMs, 112);
});

test('Fake Collect Trap preset scores WARNING (40-74) with fake collect signal and bilingual guidance', () => {
  const result = evaluateTransactionRisk({
    payeeName: 'Refund Desk Official',
    payeeUpiId: 'refund.desk99@okaxis',
    amount: 4999,
    note: 'Instant Cashback Refund - Enter PIN to Receive',
    transactionType: 'collect',
    signals: {
      activeUnknownCall: false,
      screenSharingActive: false,
      firstTimePayee: true,
      highMuleVelocity: false,
    },
  });

  assert.equal(result.level, 'WARNING');
  assert.ok(
    result.score >= 40 && result.score <= 74,
    `Expected WARNING score 40-74, got ${result.score}`,
  );
  assert.ok(
    result.triggeredSignals.some((s) => s.id === 'fake_collect'),
    'Expected fake_collect signal',
  );
  assert.match(result.explanation.en.headline, /Fake Collect/i);
  assert.match(result.explanation.hi.headline, /नकली कलेक्ट/);
});

test('Impersonation Call preset scores CRITICAL (75-100) at ~94/100', () => {
  const result = evaluateTransactionRisk({
    payeeName: 'KYC Verify Support',
    payeeUpiId: 'kyc.verify88@ybl',
    amount: 24500,
    note: 'Urgent KYC Update',
    transactionType: 'pay',
    signals: {
      activeUnknownCall: true,
      screenSharingActive: false,
      firstTimePayee: true,
      highMuleVelocity: true,
    },
  });

  assert.equal(result.level, 'CRITICAL');
  assert.equal(result.score, 94);
  assert.ok(result.factors.callCoercion.percent === 100);
  assert.ok(result.factors.muleVelocity.points === 28);
  assert.match(result.explanation.en.guidance, /never ask/i);
  assert.match(result.explanation.hi.guidance, /असली बैंक/);
});

test('Screen sharing toggle escalates risk score and caps at 100', () => {
  const result = evaluateTransactionRisk({
    payeeName: 'KYC Verify Support',
    payeeUpiId: 'kyc.verify88@ybl',
    amount: 24500,
    note: 'Urgent KYC Update',
    transactionType: 'pay',
    signals: {
      activeUnknownCall: true,
      screenSharingActive: true,
      firstTimePayee: true,
      highMuleVelocity: true,
    },
  });

  assert.equal(result.level, 'CRITICAL');
  assert.ok(result.score <= 100 && result.score >= 94);
  assert.ok(result.triggeredSignals.some((s) => s.id === 'screen_share'));
});

test('formatINR formats Indian rupee grouping cleanly', () => {
  assert.equal(formatINR(180), '₹180');
  assert.equal(formatINR(24500), '₹24,500');
  assert.equal(formatINR(125000), '₹1,25,000');
});
