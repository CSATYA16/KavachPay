import {
  ConsoleTransaction,
  RiskEvaluationInput,
  evaluateTransactionRisk,
} from '../engine/riskEngine';

export interface DemoPreset {
  id: 'safe_pay' | 'fake_collect' | 'impersonation_call';
  buttonLabel: string;
  shortDesc: string;
  input: RiskEvaluationInput;
}

export const DEMO_PRESETS: DemoPreset[] = [
  {
    id: 'safe_pay',
    buttonLabel: '1. Safe Pay',
    shortDesc: 'Trusted local merchant · ₹180',
    input: {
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
    },
  },
  {
    id: 'fake_collect',
    buttonLabel: '2. Fake Collect Trap',
    shortDesc: 'Cashback lure · Collect ₹4,999',
    input: {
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
    },
  },
  {
    id: 'impersonation_call',
    buttonLabel: '3. Impersonation Call',
    shortDesc: 'Live unknown call + Mule ID · ₹24,500',
    input: {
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
    },
  },
];

function buildInitialTx(
  id: string,
  timestamp: string,
  input: RiskEvaluationInput,
  status: ConsoleTransaction['status'],
): ConsoleTransaction {
  return {
    id,
    timestamp,
    payeeName: input.payeeName,
    payeeUpiId: input.payeeUpiId,
    amount: input.amount,
    note: input.note,
    transactionType: input.transactionType,
    signals: { ...input.signals },
    evaluation: evaluateTransactionRisk(input),
    status,
  };
}

export const INITIAL_TRANSACTIONS: ConsoleTransaction[] = [
  buildInitialTx(
    'TXN-98412',
    '11:18:42',
    {
      payeeName: 'Customs Clearance Desk',
      payeeUpiId: 'customs.desk04@ybl',
      amount: 38500,
      note: 'Urgent Parcel Verification Fee',
      transactionType: 'pay',
      signals: {
        activeUnknownCall: true,
        screenSharingActive: true,
        firstTimePayee: true,
        highMuleVelocity: true,
      },
    },
    'Blocked',
  ),
  buildInitialTx(
    'TXN-98409',
    '11:14:09',
    {
      payeeName: 'OLX Army Buyer',
      payeeUpiId: 'army.pay91@okaxis',
      amount: 12000,
      note: 'Receive Token Advance - Enter PIN',
      transactionType: 'collect',
      signals: {
        activeUnknownCall: false,
        screenSharingActive: false,
        firstTimePayee: true,
        highMuleVelocity: false,
      },
    },
    'Blocked',
  ),
  buildInitialTx(
    'TXN-98405',
    '11:09:51',
    {
      payeeName: 'RBI Compliance Support',
      payeeUpiId: 'rbi.verify72@ibl',
      amount: 19900,
      note: 'Account Unblock Deposit',
      transactionType: 'pay',
      signals: {
        activeUnknownCall: true,
        screenSharingActive: false,
        firstTimePayee: true,
        highMuleVelocity: true,
      },
    },
    'Trusted Contact Hold',
  ),
  buildInitialTx(
    'TXN-98401',
    '11:02:18',
    {
      payeeName: 'BigBasket Fresh',
      payeeUpiId: 'bigbasket@okhdfcbank',
      amount: 1420,
      note: 'Weekly Groceries',
      transactionType: 'pay',
      signals: {
        activeUnknownCall: false,
        screenSharingActive: false,
        firstTimePayee: false,
        highMuleVelocity: false,
      },
    },
    'Approved',
  ),
  buildInitialTx(
    'TXN-98396',
    '10:54:33',
    {
      payeeName: 'Apollo Pharmacy',
      payeeUpiId: 'apollomed@oksbi',
      amount: 645,
      note: 'Prescription Refill',
      transactionType: 'pay',
      signals: {
        activeUnknownCall: false,
        screenSharingActive: false,
        firstTimePayee: false,
        highMuleVelocity: false,
      },
    },
    'Approved',
  ),
  buildInitialTx(
    'TXN-98391',
    '10:47:12',
    {
      payeeName: 'Cashback Reward Claim',
      payeeUpiId: 'reward.claim21@paytm',
      amount: 2999,
      note: 'Claim ₹2999 Diwali Cashback',
      transactionType: 'collect',
      signals: {
        activeUnknownCall: false,
        screenSharingActive: false,
        firstTimePayee: true,
        highMuleVelocity: false,
      },
    },
    'Blocked',
  ),
];
