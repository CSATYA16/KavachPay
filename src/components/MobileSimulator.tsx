import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  ShieldBan,
  PhoneCall,
  PhoneIncoming,
  PhoneOff,
  Phone,
  AlertTriangle,
  Lock,
  CheckCircle2,
  XCircle,
  Users,
  ArrowLeft,
  Building2,
  Wifi,
  BatteryFull,
  Delete,
  Home,
  Send,
  ArrowDownLeft,
  BookOpen,
  Eye,
  EyeOff,
  QrCode,
  UserCheck,
  RefreshCw,
  Volume2,
  Square,
  MonitorSmartphone,
} from 'lucide-react';
import type { NativeTelemetryPayload } from '../types/nativeBridge';
import {
  CollectRequestItem,
  LedgerEntry,
  SettlePaymentResult,
  UpiAccount,
  UpiAccountBundle,
  createCollectRequest,
  createGuardianRequest,
  declineCollectRequest,
  evaluateViaApi,
  fetchGuardianRequestById,
  settleUpiPayment,
} from '../api/kavachApi';
import {
  Language,
  RiskEvaluationInput,
  RiskEvaluationResult,
  TransactionStatus,
  evaluateTransactionRisk,
  formatINR,
} from '../engine/riskEngine';
import {
  getListenLabels,
  speakVoiceAlert,
  stopVoiceAlert,
} from '../utils/voiceAlert';
import { QrModal } from './QrModal';

export type SimulatorStage =
  | 'checkout'
  | 'scanning'
  | 'safe_verified'
  | 'warning_sheet'
  | 'critical_shield'
  | 'pin_entry'
  | 'approved'
  | 'blocked'
  | 'trusted_hold';

export type UpiTab = 'home' | 'pay' | 'request' | 'passbook';

interface MobileSimulatorProps {
  input: RiskEvaluationInput;
  senderId: string;
  activeUpiId: string;
  accounts: UpiAccount[];
  accountBundle: UpiAccountBundle | null;
  currentTransactionId: string | null;
  activeCollectRequestId: string | null;
  activeTab: UpiTab;
  stage: SimulatorStage;
  evaluation: RiskEvaluationResult | null;
  fullscreen?: boolean;
  onTabChange: (tab: UpiTab) => void;
  onSwitchAccount: (upiId: string, senderId: string) => void;
  onInputChange: (next: RiskEvaluationInput) => void;
  onStageChange: (stage: SimulatorStage) => void;
  onEvaluate: (
    result: RiskEvaluationResult,
    transactionId: string | null,
    source: 'api' | 'local',
  ) => void;
  onLogOutcome: (
    evaluation: RiskEvaluationResult,
    status: TransactionStatus,
  ) => void;
  onReset: () => void;
  onPayPendingCollect: (item: CollectRequestItem) => void;
  onCollectUpdated: () => void;
  onAccountRefresh: () => void;
  onApiStatusChange?: (online: boolean) => void;
}

const PIN_KEYPAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];

function formatINRDecimals(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

const FALLBACK_ACCOUNTS: UpiAccount[] = [
  {
    upi_id: 'satya@bharatflow',
    sender_id: 'user_satya',
    name: 'Satya Reddy',
    bank_name: 'HDFC Bank',
    account_last4: '4821',
    balance: 50000,
    is_verified_merchant: false,
    avg_txn_amount: 450,
    known_payees: ['sharmatea@okicici', 'rahul@bharatflow', 'priya@bharatflow'],
  },
  {
    upi_id: 'sharmatea@okicici',
    sender_id: 'merchant_sharma',
    name: 'Sharma Tea Stall',
    bank_name: 'ICICI Bank',
    account_last4: '9012',
    balance: 4200,
    is_verified_merchant: true,
    avg_txn_amount: 300,
    known_payees: [],
  },
  {
    upi_id: 'rahul@bharatflow',
    sender_id: 'user_rahul',
    name: 'Rahul Verma',
    bank_name: 'SBI',
    account_last4: '1190',
    balance: 25000,
    is_verified_merchant: false,
    avg_txn_amount: 600,
    known_payees: ['sharmatea@okicici', 'satya@bharatflow'],
  },
  {
    upi_id: 'priya@bharatflow',
    sender_id: 'user_priya',
    name: 'Priya Nair',
    bank_name: 'Axis Bank',
    account_last4: '7742',
    balance: 32000,
    is_verified_merchant: false,
    avg_txn_amount: 500,
    known_payees: ['sharmatea@okicici', 'satya@bharatflow'],
  },
  {
    upi_id: 'refund.desk99@okaxis',
    sender_id: 'scam_refund',
    name: 'Refund Desk Official',
    bank_name: 'Axis Bank',
    account_last4: '3301',
    balance: 0,
    is_verified_merchant: false,
    avg_txn_amount: 500,
    known_payees: [],
  },
  {
    upi_id: 'kyc.verify88@ybl',
    sender_id: 'scam_kyc',
    name: 'KYC Verify Support',
    bank_name: 'Yes Bank',
    account_last4: '6640',
    balance: 0,
    is_verified_merchant: false,
    avg_txn_amount: 500,
    known_payees: [],
  },
];

export const MobileSimulator: React.FC<MobileSimulatorProps> = ({
  input,
  senderId,
  activeUpiId,
  accounts,
  accountBundle,
  currentTransactionId,
  activeCollectRequestId,
  activeTab,
  stage,
  evaluation,
  fullscreen = false,
  onTabChange,
  onSwitchAccount,
  onInputChange,
  onStageChange,
  onEvaluate,
  onLogOutcome,
  onReset,
  onPayPendingCollect,
  onCollectUpdated,
  onAccountRefresh,
  onApiStatusChange,
}) => {
  const [language, setLanguage] = useState<Language>('en');
  const [countdown, setCountdown] = useState<number>(10);
  const [pin, setPin] = useState<string>('');
  const [pinError, setPinError] = useState<string>('');
  const [pinBusy, setPinBusy] = useState<boolean>(false);
  const [pinShake, setPinShake] = useState<boolean>(false);
  const [balanceVisible, setBalanceVisible] = useState<boolean>(true);
  const [qrOpen, setQrOpen] = useState<boolean>(false);
  const [settlement, setSettlement] = useState<SettlePaymentResult | null>(null);
  const [payEditOpen, setPayEditOpen] = useState<boolean>(false);
  const [speaking, setSpeaking] = useState<boolean>(false);
  const [guardianRequestId, setGuardianRequestId] = useState<string | null>(null);
  const [guardianBlockedByFamily, setGuardianBlockedByFamily] =
    useState<boolean>(false);
  const [guardianUnlockedOverride, setGuardianUnlockedOverride] =
    useState<boolean>(false);
  const [guardianBusy, setGuardianBusy] = useState<boolean>(false);
  const [incomingCallOpen, setIncomingCallOpen] = useState<boolean>(false);
  const [callSeconds, setCallSeconds] = useState<number>(0);
  const [nativeConnected, setNativeConnected] = useState<boolean>(() =>
    typeof window !== 'undefined' && Boolean(window.KavachAndroidBridge),
  );
  const [nativeTelemetry, setNativeTelemetry] =
    useState<NativeTelemetryPayload>({
      activeCall: false,
      screenSharing: false,
    });

  // Refs keep the global native telemetry callback stable without stale closures
  const inputRef = React.useRef(input);
  const onInputChangeRef = React.useRef(onInputChange);
  const manualSimCallRef = React.useRef(false);
  const prevNativeCallRef = React.useRef(false);
  const prevNativeScreenRef = React.useRef(false);

  useEffect(() => {
    inputRef.current = input;
  }, [input]);

  useEffect(() => {
    onInputChangeRef.current = onInputChange;
  }, [onInputChange]);

  // Register window.kavachUpdateNativeTelemetry for the Android Kotlin WebView bridge
  useEffect(() => {
    const applyTelemetry = (payload: NativeTelemetryPayload) => {
      if (!payload || typeof payload !== 'object') return;
      setNativeConnected(true);
      setNativeTelemetry({
        activeCall: Boolean(payload.activeCall),
        callLabel: payload.callLabel,
        screenSharing: Boolean(payload.screenSharing),
        screenLabel: payload.screenLabel,
        sdkVersion: payload.sdkVersion,
      });

      const current = inputRef.current;
      let nextCall = current.signals.activeUnknownCall;
      let nextScreen = current.signals.screenSharingActive;
      let changed = false;

      if (payload.activeCall) {
        if (!current.signals.activeUnknownCall) {
          nextCall = true;
          changed = true;
        }
        manualSimCallRef.current = false;
      } else if (prevNativeCallRef.current && !manualSimCallRef.current) {
        if (current.signals.activeUnknownCall) {
          nextCall = false;
          changed = true;
        }
      }

      if (payload.screenSharing) {
        if (!current.signals.screenSharingActive) {
          nextScreen = true;
          changed = true;
        }
      } else if (prevNativeScreenRef.current) {
        if (current.signals.screenSharingActive) {
          nextScreen = false;
          changed = true;
        }
      }

      prevNativeCallRef.current = Boolean(payload.activeCall);
      prevNativeScreenRef.current = Boolean(payload.screenSharing);

      if (changed) {
        onInputChangeRef.current({
          ...current,
          signals: {
            ...current.signals,
            activeUnknownCall: nextCall,
            screenSharingActive: nextScreen,
          },
        });
      }
    };

    window.kavachUpdateNativeTelemetry = applyTelemetry;

    // Pull initial snapshot immediately if already inside KavachPay Android app
    if (window.KavachAndroidBridge) {
      setNativeConnected(true);
      try {
        const raw = window.KavachAndroidBridge.getLatestTelemetryJson?.();
        if (raw) {
          const parsed = JSON.parse(raw) as NativeTelemetryPayload;
          applyTelemetry(parsed);
        }
      } catch {
        // ignore initial pull parse errors
      }
    }

    return () => {
      delete window.kavachUpdateNativeTelemetry;
    };
  }, []);

  // Live ticking timer for simulated ongoing unknown call
  useEffect(() => {
    if (!input.signals.activeUnknownCall) {
      setCallSeconds(0);
      return;
    }
    const timer = window.setInterval(() => {
      setCallSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [input.signals.activeUnknownCall]);

  const formatCallDuration = (secs: number) => {
    const mins = Math.floor(secs / 60)
      .toString()
      .padStart(2, '0');
    const rem = (secs % 60).toString().padStart(2, '0');
    return `${mins}:${rem}`;
  };

  const handleAnswerScamCall = () => {
    manualSimCallRef.current = true;
    setIncomingCallOpen(false);
    setCallSeconds(0);
    onInputChange({
      ...input,
      signals: {
        ...input.signals,
        activeUnknownCall: true,
      },
    });
  };

  const handleEndScamCall = () => {
    manualSimCallRef.current = false;
    setCallSeconds(0);
    onInputChange({
      ...input,
      signals: {
        ...input.signals,
        activeUnknownCall: false,
      },
    });
  };

  // Request Money Tab local form state
  const [reqPayerUpi, setReqPayerUpi] = useState<string>('satya@bharatflow');
  const [reqAmount, setReqAmount] = useState<string>('4999');
  const [reqNote, setReqNote] = useState<string>('Instant Cashback Refund');
  const [reqBusy, setReqBusy] = useState<boolean>(false);
  const [reqFeedback, setReqFeedback] = useState<{
    type: 'ok' | 'err';
    msg: string;
  } | null>(null);

  const availableAccounts = accounts.length > 0 ? accounts : FALLBACK_ACCOUNTS;
  const activeAccount =
    accountBundle?.account ??
    availableAccounts.find(
      (a) => a.upi_id.toLowerCase() === activeUpiId.toLowerCase(),
    ) ??
    availableAccounts[0];
  const liveBalance = accountBundle?.balance ?? activeAccount.balance;
  const pendingCollects = accountBundle?.pending_collect_requests ?? [];
  const sentCollects = accountBundle?.sent_collect_requests ?? [];
  const ledgerEntries: LedgerEntry[] = accountBundle?.ledger_entries ?? [];

  // Keep request payer default different from active user
  useEffect(() => {
    if (reqPayerUpi.toLowerCase() === activeAccount.upi_id.toLowerCase()) {
      const other = availableAccounts.find(
        (a) => a.upi_id.toLowerCase() !== activeAccount.upi_id.toLowerCase(),
      );
      if (other) setReqPayerUpi(other.upi_id);
    }
  }, [activeAccount.upi_id, availableAccounts, reqPayerUpi]);

  // Cancel any active speech alert on language/stage/tab changes or unmount
  useEffect(() => {
    stopVoiceAlert();
    setSpeaking(false);
  }, [language, stage, activeTab]);

  useEffect(() => () => stopVoiceAlert(), []);

  // Poll live Guardian decision every 1.5s while on trusted_hold screen
  useEffect(() => {
    if (stage !== 'trusted_hold' || !guardianRequestId) {
      return;
    }
    const timer = window.setInterval(() => {
      void fetchGuardianRequestById(guardianRequestId)
        .then((req) => {
          if (req.status === 'BLOCKED') {
            window.clearInterval(timer);
            setGuardianRequestId(null);
            setGuardianBlockedByFamily(true);
            setGuardianUnlockedOverride(false);
            onAccountRefresh();
            onStageChange('blocked');
          } else if (req.status === 'APPROVED') {
            window.clearInterval(timer);
            setGuardianRequestId(null);
            setGuardianBlockedByFamily(false);
            setGuardianUnlockedOverride(true);
            onStageChange('pin_entry');
          }
        })
        .catch(() => {});
    }, 1500);
    return () => window.clearInterval(timer);
  }, [stage, guardianRequestId, onAccountRefresh, onStageChange]);

  // Reset countdown and language on stage transitions
  useEffect(() => {
    if (stage === 'checkout') {
      setLanguage('en');
      setPinError('');
      setGuardianRequestId(null);
      setGuardianBlockedByFamily(false);
      setGuardianUnlockedOverride(false);
    }
    if (stage !== 'warning_sheet') {
      return;
    }
    setCountdown(10);
    const timer = window.setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [stage]);

  // Clear PIN when entering pin_entry
  useEffect(() => {
    if (stage === 'pin_entry') {
      setPin('');
      setPinError('');
      setPinShake(false);
    }
  }, [stage]);

  const handleProceedToPay = async (overrideInput?: RiskEvaluationInput) => {
    const evalInput = overrideInput ?? input;
    if (!evalInput.payeeUpiId.trim() || evalInput.amount <= 0) {
      return;
    }
    setSettlement(null);
    onTabChange('pay');
    onStageChange('scanning');
    const startedAt = performance.now();

    let result: RiskEvaluationResult;
    let transactionId: string | null = null;
    let source: 'api' | 'local' = 'api';

    try {
      const apiRes = await evaluateViaApi(
        evalInput,
        senderId,
        activeAccount.upi_id,
      );
      result = apiRes.evaluation;
      transactionId = apiRes.transactionId;
      source = 'api';
      onApiStatusChange?.(true);
    } catch {
      result = evaluateTransactionRisk(evalInput);
      transactionId = null;
      source = 'local';
      onApiStatusChange?.(false);
    }

    onEvaluate(result, transactionId, source);

    const elapsed = performance.now() - startedAt;
    const remainingDelay = Math.max(0, 140 - elapsed);

    window.setTimeout(() => {
      if (result.level === 'SAFE') {
        onStageChange('safe_verified');
      } else if (result.level === 'WARNING') {
        onStageChange('warning_sheet');
      } else {
        onStageChange('critical_shield');
      }
    }, remainingDelay);
  };

  const handleCancelSafe = () => {
    if (evaluation) {
      onLogOutcome(evaluation, 'Blocked');
    }
    if (activeCollectRequestId) {
      void declineCollectRequest(activeCollectRequestId, 'BLOCKED')
        .then(() => {
          onCollectUpdated();
          onAccountRefresh();
        })
        .catch(() => {});
    }
    onStageChange('blocked');
  };

  const handleTrustedApproval = async () => {
    if (guardianBusy) return;
    stopVoiceAlert();
    setSpeaking(false);
    setGuardianBusy(true);
    setGuardianBlockedByFamily(false);
    setGuardianUnlockedOverride(false);

    if (evaluation && currentTransactionId) {
      try {
        const req = await createGuardianRequest({
          transaction_id: currentTransactionId,
          sender_upi: activeAccount.upi_id,
          sender_name: activeAccount.name,
          payee_name: input.payeeName || input.payeeUpiId,
          payee_upi_id: input.payeeUpiId,
          amount: input.amount,
          risk_score: evaluation.score,
          triggered_signals: evaluation.triggeredSignals.map((sig) => ({
            id: sig.id,
            label_en: sig.labelEn,
            label_hi: sig.labelHi,
            label_mr: sig.labelMr,
            severity: sig.severity,
          })),
        });
        setGuardianRequestId(req.id);
        onApiStatusChange?.(true);
        onAccountRefresh();
      } catch {
        setGuardianRequestId(null);
        onLogOutcome(evaluation, 'Trusted Contact Hold');
      }
    } else if (evaluation) {
      setGuardianRequestId(null);
      onLogOutcome(evaluation, 'Trusted Contact Hold');
    }
    setGuardianBusy(false);
    onStageChange('trusted_hold');
  };

  const handlePinKey = (key: string) => {
    if (key === '' || pinBusy) return;
    setPinError('');
    if (key === 'del') {
      setPin((prev) => prev.slice(0, -1));
      return;
    }
    setPin((prev) => {
      if (prev.length >= 4) return prev;
      return prev + key;
    });
  };

  const handleSubmitPin = async () => {
    if (pin.length < 4 || pinBusy) return;
    setPinBusy(true);
    setPinError('');
    try {
      const res = await settleUpiPayment({
        transaction_id: currentTransactionId,
        sender_upi: activeAccount.upi_id,
        payee_upi: input.payeeUpiId.trim(),
        payee_name: input.payeeName.trim() || input.payeeUpiId.trim(),
        amount: input.amount,
        note: input.note,
        payment_type: input.transactionType === 'collect' ? 'collect' : 'transfer',
        upi_pin: pin,
        collect_request_id: activeCollectRequestId,
      });
      setSettlement(res);
      onApiStatusChange?.(true);
      if (evaluation && !currentTransactionId) {
        onLogOutcome(evaluation, 'Approved');
      }
      onAccountRefresh();
      onCollectUpdated();
      onStageChange('approved');
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to settle payment';
      // Distinguish real backend validation errors (wrong PIN / insufficient funds) from offline fallback
      if (
        message.toLowerCase().includes('incorrect') ||
        message.toLowerCase().includes('insufficient') ||
        message.toLowerCase().includes('amount')
      ) {
        setPinError(message);
        setPin('');
        setPinShake(true);
        window.setTimeout(() => setPinShake(false), 320);
      } else {
        // Offline fallback so demo never crashes
        onApiStatusChange?.(false);
        setSettlement(null);
        if (evaluation) {
          onLogOutcome(evaluation, 'Approved');
        }
        onStageChange('approved');
      }
    } finally {
      setPinBusy(false);
    }
  };

  const handleDeclineCollect = async (collectId: string) => {
    try {
      await declineCollectRequest(collectId, 'DECLINED');
      onCollectUpdated();
      onAccountRefresh();
    } catch {
      // non-fatal
    }
  };

  const handleSendCollectRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmt = Number(reqAmount);
    if (!reqPayerUpi.trim() || !Number.isFinite(numericAmt) || numericAmt <= 0) {
      setReqFeedback({ type: 'err', msg: 'Enter a valid UPI ID and amount.' });
      return;
    }
    setReqBusy(true);
    setReqFeedback(null);
    try {
      await createCollectRequest({
        requester_upi: activeAccount.upi_id,
        requester_name: activeAccount.name,
        payer_upi: reqPayerUpi.trim().toLowerCase(),
        amount: numericAmt,
        note: reqNote.trim() || 'Collect Request',
      });
      setReqFeedback({
        type: 'ok',
        msg: `Sent ${formatINR(numericAmt)} request to ${reqPayerUpi.trim().toLowerCase()}`,
      });
      onCollectUpdated();
      onAccountRefresh();
    } catch (err) {
      setReqFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Failed to send request',
      });
    } finally {
      setReqBusy(false);
    }
  };

  const handleQuickContactPay = (acc: UpiAccount) => {
    const isKnown = activeAccount.known_payees
      .map((p) => p.toLowerCase())
      .includes(acc.upi_id.toLowerCase());
    onInputChange({
      ...input,
      payeeName: acc.name,
      payeeUpiId: acc.upi_id,
      amount: acc.is_verified_merchant ? 180 : 500,
      note: acc.is_verified_merchant ? 'Chai' : 'Transfer',
      transactionType: 'pay',
      signals: {
        ...input.signals,
        firstTimePayee: !isKnown,
      },
    });
    setPayEditOpen(false);
    onTabChange('pay');
    onStageChange('checkout');
  };

  const currentEval = evaluation ?? evaluateTransactionRisk(input);
  const localized = currentEval.explanation[language] ?? currentEval.explanation.en;
  const listenLbl = getListenLabels(language);
  const toggleSpeech = () => {
    if (speaking) {
      stopVoiceAlert();
      setSpeaking(false);
      return;
    }
    const speechText = `${localized.headline}. ${localized.summary}. ${localized.reasons.slice(0, 2).join('. ')}`;
    const ok = speakVoiceAlert(speechText, language, () => setSpeaking(false));
    if (ok) setSpeaking(true);
  };
  const payeeInitials = (input.payeeName || 'UP')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

  const isInvalidInput = !input.payeeUpiId.trim() || input.amount <= 0;
  const isOverlayStage =
    stage === 'scanning' ||
    stage === 'warning_sheet' ||
    stage === 'critical_shield' ||
    stage === 'pin_entry' ||
    stage === 'approved' ||
    stage === 'blocked' ||
    stage === 'trusted_hold';

  const contactChoices = availableAccounts.filter(
    (a) =>
      a.upi_id.toLowerCase() !== activeAccount.upi_id.toLowerCase() &&
      !a.sender_id.startsWith('scam_'),
  );

  const shellClass = fullscreen
    ? 'relative w-full max-w-[460px] h-[100dvh] sm:h-[740px] sm:my-4 bg-white sm:rounded-[32px] sm:shadow-2xl sm:border sm:border-slate-200 overflow-hidden flex flex-col mx-auto'
    : 'relative w-[340px] sm:w-[356px] h-[640px] bg-slate-950 rounded-[40px] p-[10px] shadow-2xl shadow-slate-900/20 border border-slate-800';

  const innerClass = fullscreen
    ? 'relative w-full h-full bg-white overflow-hidden flex flex-col'
    : 'relative w-full h-full bg-white rounded-[31px] overflow-hidden flex flex-col';

  return (
    <div className="flex flex-col items-center w-full">
      <div
        data-testid="phone-simulator"
        data-stage={stage}
        data-tab={activeTab}
        className={shellClass}
      >
        <div className={innerClass}>
          {/* Top OS Status Bar (only inside phone hardware frame) */}
          {!fullscreen && (
            <div className="px-5 pt-2.5 pb-1.5 flex items-center justify-between text-[11px] font-semibold text-slate-900 bg-white shrink-0">
              <span className="tabular-nums">11:24</span>
              <div
                aria-hidden="true"
                className="w-18 h-3.5 bg-slate-950 rounded-full"
              />
              <div className="flex items-center gap-1.5 text-slate-800">
                <Wifi className="w-3.5 h-3.5" />
                <BatteryFull className="w-4 h-4" />
              </div>
            </div>
          )}

          {/* Live OS / Simulated Ongoing-Call Bar */}
          {input.signals.activeUnknownCall && (
            <div
              data-testid="ongoing-call-bar"
              className="px-3 py-1.5 bg-red-600 text-white flex items-center justify-between gap-2 text-[11px] font-medium shrink-0"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <PhoneCall className="w-3 h-3 shrink-0 animate-pulse" />
                <span className="truncate tabular-nums">
                  {nativeTelemetry.activeCall
                    ? `Live OS Signal: Active Voice Call Detected${
                        nativeTelemetry.callLabel
                          ? ` (${nativeTelemetry.callLabel})`
                          : ''
                      } • ${formatCallDuration(callSeconds)}`
                    : `Ongoing Call: +91 98XXX-XX412 (Unsaved) • ${formatCallDuration(callSeconds)}`}
                </span>
              </div>
              {!nativeTelemetry.activeCall && (
                <button
                  type="button"
                  data-testid="end-scam-call-btn"
                  onClick={handleEndScamCall}
                  className="px-2 py-0.5 rounded bg-white/20 hover:bg-white/30 text-[10px] font-bold uppercase tracking-wide shrink-0 cursor-pointer"
                >
                  End
                </button>
              )}
            </div>
          )}

          {/* Live OS Screen Sharing / Recording Banner */}
          {nativeTelemetry.screenSharing && (
            <div
              data-testid="native-screen-share-bar"
              className="px-3 py-1.5 bg-amber-600 text-white flex items-center gap-1.5 text-[11px] font-medium shrink-0"
            >
              <MonitorSmartphone className="w-3 h-3 shrink-0 animate-pulse" />
              <span className="truncate">
                Live OS Signal: Screen Sharing / Recording Active
                {nativeTelemetry.screenLabel
                  ? ` (${nativeTelemetry.screenLabel})`
                  : ''}
              </span>
            </div>
          )}

          {/* Main App Viewport */}
          <div className="relative flex-1 flex flex-col overflow-hidden bg-slate-50">
            {/* UPI App Header */}
            <div className="px-3.5 py-2.5 bg-white border-b border-slate-100 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                {stage !== 'checkout' && activeTab === 'pay' ? (
                  <button
                    type="button"
                    onClick={onReset}
                    aria-label="Back to checkout"
                    className="p-1.5 -ml-1 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                ) : (
                  <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center text-xs font-bold shrink-0">
                    ₹
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 leading-tight truncate">
                    BharatFlow UPI
                  </div>
                  {nativeConnected ? (
                    <span
                      data-testid="android-os-telemetry-pill"
                      className="mt-0.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[9px] font-bold text-emerald-700 whitespace-nowrap"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      Android OS Telemetry
                    </span>
                  ) : (
                    <div className="text-[10px] text-slate-500 leading-tight truncate">
                      Protected by KavachPay SDK
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  data-testid="simulate-scam-call-btn"
                  onClick={() => {
                    if (input.signals.activeUnknownCall) {
                      handleEndScamCall();
                    } else {
                      setIncomingCallOpen(true);
                    }
                  }}
                  aria-label="Simulate Unknown Scam Call"
                  title="Simulate Unknown Scam Call"
                  className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                    input.signals.activeUnknownCall
                      ? 'text-red-600 bg-red-50 hover:bg-red-100'
                      : 'text-slate-500 hover:text-red-600 hover:bg-red-50'
                  }`}
                >
                  {input.signals.activeUnknownCall ? (
                    <PhoneOff className="w-4 h-4" />
                  ) : (
                    <Phone className="w-4 h-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setQrOpen(true)}
                  aria-label="Open QR Code"
                  title="My QR / Scan"
                  className="p-1.5 rounded-lg text-slate-600 hover:text-indigo-600 hover:bg-indigo-50 transition-colors cursor-pointer"
                >
                  <QrCode className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onAccountRefresh}
                  aria-label="Refresh balance"
                  title="Refresh live balance"
                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="relative flex-1 flex flex-col overflow-y-auto">
              {/* TAB: HOME */}
              {activeTab === 'home' && !isOverlayStage && (
                <div className="p-3.5 space-y-3">
                  {/* Account Switcher Chip */}
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white border border-slate-200/80">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-7 h-7 rounded-full bg-indigo-100 text-indigo-700 text-[11px] font-bold flex items-center justify-center shrink-0">
                        {activeAccount.name
                          .split(' ')
                          .map((w) => w[0])
                          .slice(0, 2)
                          .join('')}
                      </div>
                      <select
                        aria-label="Active Sandbox Account"
                        data-testid="phone-account-switcher"
                        value={activeAccount.upi_id}
                        onChange={(e) => {
                          const found = availableAccounts.find(
                            (a) => a.upi_id === e.target.value,
                          );
                          if (found) {
                            onSwitchAccount(found.upi_id, found.sender_id);
                          }
                        }}
                        className="text-xs font-semibold text-slate-900 bg-transparent focus:outline-none truncate max-w-[205px] cursor-pointer"
                      >
                        {availableAccounts.map((acc) => (
                          <option key={acc.upi_id} value={acc.upi_id}>
                            {acc.name} • {acc.upi_id}
                          </option>
                        ))}
                      </select>
                    </div>
                    <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  </div>

                  {/* Live Bank Balance Card */}
                  <div className="rounded-2xl bg-gradient-to-br from-indigo-600 via-indigo-700 to-slate-900 text-white p-4 space-y-3 shadow-sm">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Building2 className="w-4 h-4 text-indigo-200" />
                        <span className="text-xs font-semibold text-indigo-100">
                          {activeAccount.bank_name} ••••{' '}
                          {activeAccount.account_last4}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setBalanceVisible((v) => !v)}
                        aria-label="Toggle balance visibility"
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/15 hover:bg-white/25 text-[10px] font-medium cursor-pointer"
                      >
                        {balanceVisible ? (
                          <>
                            <EyeOff className="w-3 h-3" />
                            Hide
                          </>
                        ) : (
                          <>
                            <Eye className="w-3 h-3" />
                            Check
                          </>
                        )}
                      </button>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-indigo-200">
                        Available Sandbox Balance
                      </div>
                      <div
                        data-testid="live-balance-value"
                        className="text-2xl font-display font-bold tabular-nums tracking-tight mt-0.5"
                      >
                        {balanceVisible
                          ? formatINRDecimals(liveBalance)
                          : '₹ ••,•••.••'}
                      </div>
                    </div>
                    <div className="text-[11px] font-mono text-indigo-200/90 flex items-center justify-between">
                      <span>{activeAccount.upi_id}</span>
                      <span className="text-[10px] text-emerald-300">
                        PIN: 1234
                      </span>
                    </div>
                  </div>

                  {/* Live Pending Collect Requests Inbox */}
                  {pendingCollects.length > 0 && (
                    <div
                      data-testid="pending-collect-inbox"
                      className="space-y-2"
                    >
                      <div className="flex items-center justify-between px-0.5">
                        <span className="text-[11px] font-bold text-amber-800 flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                          Pending Collect Requests ({pendingCollects.length})
                        </span>
                      </div>
                      {pendingCollects.map((item) => (
                        <div
                          key={item.id}
                          className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-900 truncate">
                                {item.requester_name}
                              </div>
                              <div className="text-[10px] font-mono text-slate-600 truncate">
                                {item.requester_upi}
                              </div>
                              {item.note && (
                                <div className="text-[11px] text-amber-900 mt-0.5 line-clamp-2">
                                  “{item.note}”
                                </div>
                              )}
                            </div>
                            <div className="text-sm font-mono font-bold text-slate-900 shrink-0">
                              {formatINR(item.amount)}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onPayPendingCollect(item)}
                              className="flex-1 py-1.5 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Pay {formatINR(item.amount)}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeclineCollect(item.id)}
                              className="py-1.5 px-2.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-[11px] font-semibold cursor-pointer"
                            >
                              Decline
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Quick Actions */}
                  <div className="grid grid-cols-4 gap-2">
                    {[
                      {
                        label: 'Pay UPI',
                        icon: <Send className="w-4 h-4 text-indigo-600" />,
                        onClick: () => {
                          setPayEditOpen(true);
                          onTabChange('pay');
                          onStageChange('checkout');
                        },
                      },
                      {
                        label: 'My QR',
                        icon: <QrCode className="w-4 h-4 text-indigo-600" />,
                        onClick: () => setQrOpen(true),
                      },
                      {
                        label: 'Request',
                        icon: (
                          <ArrowDownLeft className="w-4 h-4 text-indigo-600" />
                        ),
                        onClick: () => onTabChange('request'),
                      },
                      {
                        label: 'Passbook',
                        icon: <BookOpen className="w-4 h-4 text-indigo-600" />,
                        onClick: () => onTabChange('passbook'),
                      },
                    ].map((action) => (
                      <button
                        key={action.label}
                        type="button"
                        onClick={action.onClick}
                        className="flex flex-col items-center gap-1.5 py-2.5 px-1 rounded-xl bg-white border border-slate-200/80 hover:border-indigo-300 hover:bg-indigo-50/40 transition-colors cursor-pointer"
                      >
                        <div className="w-8 h-8 rounded-full bg-indigo-50 flex items-center justify-center">
                          {action.icon}
                        </div>
                        <span className="text-[10px] font-semibold text-slate-700">
                          {action.label}
                        </span>
                      </button>
                    ))}
                  </div>

                  {/* Recent Contacts Grid */}
                  <div className="bg-white border border-slate-200/80 rounded-2xl p-3 space-y-2">
                    <div className="text-[11px] font-semibold text-slate-500">
                      Recent Contacts &amp; Merchants
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {contactChoices.slice(0, 3).map((acc) => (
                        <button
                          key={acc.upi_id}
                          type="button"
                          onClick={() => handleQuickContactPay(acc)}
                          className="flex flex-col items-center gap-1 p-2 rounded-xl hover:bg-slate-50 transition-colors cursor-pointer"
                        >
                          <div
                            className={`w-10 h-10 rounded-full flex items-center justify-center text-xs font-bold border ${
                              acc.is_verified_merchant
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-indigo-50 text-indigo-700 border-indigo-100'
                            }`}
                          >
                            {acc.name
                              .split(' ')
                              .map((w) => w[0])
                              .slice(0, 2)
                              .join('')}
                          </div>
                          <span className="text-[11px] font-semibold text-slate-800 truncate w-full text-center">
                            {acc.name.split(' ')[0]}
                          </span>
                          <span className="text-[9px] text-slate-400 truncate w-full text-center">
                            {acc.is_verified_merchant ? 'Verified' : 'Contact'}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB: PAY (Checkout / Safe Verified / Underlying Warning Sheet) */}
              {(activeTab === 'pay' || stage === 'warning_sheet') &&
                (stage === 'checkout' ||
                  stage === 'safe_verified' ||
                  stage === 'warning_sheet') && (
                  <div className="flex-1 flex flex-col justify-between p-3.5">
                    <div className="space-y-2.5">
                      {/* Collect Request Banner */}
                      {input.transactionType === 'collect' && (
                        <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 leading-snug">
                          <span className="font-semibold">
                            Incoming Collect Request:
                          </span>{' '}
                          Payee is requesting a debit of{' '}
                          <span className="font-mono font-semibold">
                            {formatINR(input.amount)}
                          </span>
                          .
                        </div>
                      )}

                      {/* Payee Card */}
                      <div className="bg-white border border-slate-200/80 rounded-2xl p-3 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-10 h-10 rounded-full bg-indigo-50 border border-indigo-100 text-indigo-700 font-display font-bold text-xs flex items-center justify-center shrink-0">
                              {payeeInitials || 'UP'}
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-slate-900 truncate">
                                {input.payeeName || 'Unnamed Payee'}
                              </div>
                              <div className="text-xs font-mono text-slate-500 truncate">
                                {input.payeeUpiId || 'enter-upi@bank'}
                              </div>
                            </div>
                          </div>
                          {stage === 'checkout' && (
                            <button
                              type="button"
                              onClick={() => setPayEditOpen((v) => !v)}
                              className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 px-2 py-1 rounded-md hover:bg-indigo-50 shrink-0 cursor-pointer"
                            >
                              {payEditOpen ? 'Done' : 'Edit'}
                            </button>
                          )}
                        </div>

                        {payEditOpen && stage === 'checkout' ? (
                          <div className="pt-2 border-t border-slate-100 space-y-2">
                            <input
                              type="text"
                              value={input.payeeUpiId}
                              onChange={(e) =>
                                onInputChange({
                                  ...input,
                                  payeeUpiId: e.target.value,
                                })
                              }
                              placeholder="Payee UPI ID (e.g. rahul@bharatflow)"
                              className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                            />
                            <input
                              type="text"
                              value={input.payeeName}
                              onChange={(e) =>
                                onInputChange({
                                  ...input,
                                  payeeName: e.target.value,
                                })
                              }
                              placeholder="Payee Name"
                              className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                            />
                            <div className="grid grid-cols-2 gap-2">
                              <input
                                type="number"
                                min={1}
                                value={input.amount || ''}
                                onChange={(e) =>
                                  onInputChange({
                                    ...input,
                                    amount: Number(e.target.value) || 0,
                                  })
                                }
                                placeholder="Amount ₹"
                                className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                              />
                              <input
                                type="text"
                                value={input.note}
                                onChange={(e) =>
                                  onInputChange({
                                    ...input,
                                    note: e.target.value,
                                  })
                                }
                                placeholder="Note"
                                className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                              />
                            </div>
                          </div>
                        ) : (
                          <div className="pt-2 border-t border-slate-100 text-center">
                            <div className="text-[11px] text-slate-500 mb-0.5">
                              {input.transactionType === 'collect'
                                ? 'Requested Amount'
                                : 'Paying Amount'}
                            </div>
                            <div className="text-2xl font-display font-bold text-slate-900 tabular-nums tracking-tight">
                              {formatINR(input.amount)}
                            </div>
                            {input.note && (
                              <div className="mt-1.5 inline-block px-2.5 py-0.5 bg-slate-100 rounded-md text-[11px] text-slate-700 max-w-full truncate">
                                {input.note}
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Safe Verified Inline Badge */}
                      {stage === 'safe_verified' && (
                        <div
                          data-testid="safe-verified-badge"
                          className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 animate-sheet-up"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
                            <div className="min-w-0">
                              <div className="text-xs font-semibold">
                                Verified Safe • {currentEval.latencyMs}ms
                              </div>
                              <div className="text-[11px] text-emerald-700 truncate">
                                {currentEval.explanation.en.summary}
                              </div>
                            </div>
                          </div>
                          <span className="text-xs font-mono font-bold text-emerald-700 shrink-0">
                            {currentEval.score}/100
                          </span>
                        </div>
                      )}

                      {/* Bank Source Row (Live Balance) */}
                      <div className="bg-white border border-slate-200/80 rounded-2xl p-3 flex items-center justify-between">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center text-slate-700 shrink-0">
                            <Building2 className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 truncate">
                              {activeAccount.bank_name} ••••{' '}
                              {activeAccount.account_last4}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              Bal: {formatINRDecimals(liveBalance)}
                            </div>
                          </div>
                        </div>
                        <span className="text-[11px] font-medium text-indigo-600 shrink-0">
                          Primary
                        </span>
                      </div>
                    </div>

                    {/* Bottom Action Area */}
                    <div className="pt-3 space-y-2">
                      {isInvalidInput && (
                        <p className="text-xs text-red-600 text-center">
                          Enter a valid Payee UPI ID and amount above ₹0.
                        </p>
                      )}
                      {stage === 'checkout' ? (
                        <button
                          type="button"
                          disabled={isInvalidInput}
                          onClick={() => void handleProceedToPay()}
                          className="w-full py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors cursor-pointer"
                        >
                          Proceed to Pay
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onStageChange('pin_entry')}
                          className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors cursor-pointer"
                        >
                          Enter UPI PIN ({formatINR(input.amount)})
                        </button>
                      )}
                      <div className="flex items-center justify-center gap-1.5 text-[10px] text-slate-400">
                        <Lock className="w-3 h-3" />
                        <span>Pre-PIN Coercion &amp; Fraud Check by KavachPay</span>
                      </div>
                    </div>
                  </div>
                )}

              {/* TAB: REQUEST (Live Collect Request Sender) */}
              {activeTab === 'request' && !isOverlayStage && (
                <div className="p-3.5 space-y-3">
                  <div className="bg-white border border-slate-200/80 rounded-2xl p-3.5 space-y-2.5">
                    <div>
                      <div className="text-xs font-bold text-slate-900">
                        Send Live Collect Request
                      </div>
                      <div className="text-[11px] text-slate-500">
                        From:{' '}
                        <span className="font-mono text-indigo-700">
                          {activeAccount.upi_id}
                        </span>
                      </div>
                    </div>

                    <form
                      onSubmit={handleSendCollectRequest}
                      className="space-y-2"
                    >
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-500 mb-1">
                          Target Payer UPI ID
                        </label>
                        <input
                          type="text"
                          value={reqPayerUpi}
                          onChange={(e) => setReqPayerUpi(e.target.value)}
                          placeholder="satya@bharatflow"
                          className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                        />
                        <div className="flex flex-wrap gap-1 mt-1.5">
                          {availableAccounts
                            .filter(
                              (a) =>
                                a.upi_id !== activeAccount.upi_id &&
                                !a.sender_id.startsWith('scam_') &&
                                !a.is_verified_merchant,
                            )
                            .map((acc) => (
                              <button
                                key={acc.upi_id}
                                type="button"
                                onClick={() => setReqPayerUpi(acc.upi_id)}
                                className={`px-2 py-0.5 rounded-md text-[10px] font-medium border cursor-pointer ${
                                  reqPayerUpi === acc.upi_id
                                    ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                                    : 'bg-slate-50 border-slate-200 text-slate-600'
                                }`}
                              >
                                {acc.name.split(' ')[0]}
                              </button>
                            ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500 mb-1">
                            Amount (₹)
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={reqAmount}
                            onChange={(e) => setReqAmount(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500 mb-1">
                            Note
                          </label>
                          <input
                            type="text"
                            value={reqNote}
                            onChange={(e) => setReqNote(e.target.value)}
                            placeholder="Cashback Refund"
                            className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                          />
                        </div>
                      </div>

                      {reqFeedback && (
                        <div
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium ${
                            reqFeedback.type === 'ok'
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : 'bg-red-50 text-red-700 border border-red-200'
                          }`}
                        >
                          {reqFeedback.msg}
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={reqBusy}
                        className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-xs font-semibold cursor-pointer"
                      >
                        {reqBusy ? 'Sending...' : 'Send Collect Request'}
                      </button>
                    </form>
                  </div>

                  {/* Sent Collect Requests History */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-500 px-0.5">
                      Sent Requests ({sentCollects.length})
                    </div>
                    {sentCollects.length === 0 ? (
                      <div className="p-3 rounded-xl bg-white border border-slate-200/80 text-[11px] text-slate-400 text-center">
                        No requests sent from this account yet.
                      </div>
                    ) : (
                      sentCollects.map((item) => (
                        <div
                          key={item.id}
                          className="p-2.5 rounded-xl bg-white border border-slate-200/80 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-mono text-slate-900 truncate">
                              → {item.payer_upi}
                            </div>
                            <div className="text-[10px] text-slate-500 truncate">
                              {item.note}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="text-xs font-mono font-bold text-slate-900">
                              {formatINR(item.amount)}
                            </div>
                            <span
                              className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
                                item.status === 'PAID'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : item.status === 'BLOCKED' ||
                                      item.status === 'DECLINED'
                                    ? 'bg-red-50 text-red-700'
                                    : 'bg-amber-50 text-amber-700'
                              }`}
                            >
                              {item.status}
                            </span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* TAB: PASSBOOK (Live Ledger + Blocked Shields) */}
              {activeTab === 'passbook' && !isOverlayStage && (
                <div className="p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between px-0.5">
                    <div>
                      <div className="text-xs font-bold text-slate-900">
                        Live Passbook
                      </div>
                      <div className="text-[10px] font-mono text-slate-500">
                        {activeAccount.upi_id}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] text-slate-400">Balance</div>
                      <div className="text-xs font-mono font-bold text-slate-900">
                        {formatINRDecimals(liveBalance)}
                      </div>
                    </div>
                  </div>

                  {ledgerEntries.length === 0 ? (
                    <div className="p-6 rounded-2xl bg-white border border-slate-200/80 text-center space-y-1">
                      <BookOpen className="w-6 h-6 text-slate-300 mx-auto" />
                      <div className="text-xs font-semibold text-slate-600">
                        No transactions yet
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Payments and blocked scam attempts will appear here live.
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {ledgerEntries.map((entry) => {
                        const isBlocked = entry.status === 'BLOCKED';
                        const isCredit =
                          !isBlocked &&
                          entry.to_upi.toLowerCase() ===
                            activeAccount.upi_id.toLowerCase();
                        return (
                          <div
                            key={entry.id}
                            className={`p-3 rounded-xl border space-y-1 ${
                              isBlocked
                                ? 'bg-emerald-50/50 border-emerald-200'
                                : 'bg-white border-slate-200/80'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 flex items-start gap-2">
                                {isBlocked ? (
                                  <ShieldBan className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                                ) : isCredit ? (
                                  <ArrowDownLeft className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                                ) : (
                                  <Send className="w-3.5 h-3.5 text-red-500 shrink-0 mt-0.5" />
                                )}
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-slate-900 truncate">
                                    {isBlocked
                                      ? `Blocked: ${entry.to_name}`
                                      : isCredit
                                        ? entry.from_name
                                        : entry.to_name}
                                  </div>
                                  <div className="text-[10px] font-mono text-slate-500 truncate">
                                    {isCredit ? entry.from_upi : entry.to_upi}
                                  </div>
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                {isBlocked ? (
                                  <>
                                    <div className="text-[11px] font-bold text-emerald-700">
                                      ₹0 debited
                                    </div>
                                    <div className="text-[9px] text-emerald-600 font-semibold">
                                      Saved {formatINR(entry.amount)}
                                    </div>
                                  </>
                                ) : (
                                  <div
                                    className={`text-xs font-mono font-bold ${
                                      isCredit
                                        ? 'text-emerald-600'
                                        : 'text-red-600'
                                    }`}
                                  >
                                    {isCredit ? '+' : '-'}
                                    {formatINR(entry.amount)}
                                  </div>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1 border-t border-slate-100">
                              <span className="font-mono truncate">
                                {isBlocked ? 'KavachPay Pre-PIN Shield' : entry.utr}
                              </span>
                              <span className="shrink-0 ml-2">
                                {entry.created_at.slice(11, 19)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* STAGE: Scanning (~140ms) */}
              {stage === 'scanning' && (
                <div className="flex-1 flex flex-col items-center justify-center p-6 text-center bg-white">
                  <div className="w-14 h-14 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center mb-4">
                    <ShieldCheck className="w-7 h-7 text-indigo-600" />
                  </div>
                  <div className="text-sm font-semibold text-slate-900">
                    KavachPay Checking Signals...
                  </div>
                  <p className="text-xs text-slate-500 mt-1 max-w-[230px]">
                    Evaluating call coercion, collect bait, blocklist, and mule velocity before UPI PIN.
                  </p>
                </div>
              )}

              {/* STAGE: Real 4-Digit UPI PIN Keypad */}
              {stage === 'pin_entry' && (
                <div className="flex-1 flex flex-col justify-between bg-slate-900 text-white">
                  <div className="p-4 space-y-2.5">
                    <div className="flex items-center justify-between text-xs text-slate-300 border-b border-slate-800 pb-2.5">
                      <div className="min-w-0">
                        <div className="font-semibold text-white truncate">
                          {input.payeeName}
                        </div>
                        <div className="font-mono text-[11px] text-slate-400 truncate">
                          {input.payeeUpiId}
                        </div>
                      </div>
                      <div className="text-right font-mono font-bold text-base text-white shrink-0">
                        {formatINR(input.amount)}
                      </div>
                    </div>

                    {currentEval.level === 'SAFE' ? (
                      <div className="px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4 shrink-0" />
                        <span>Verified Safe • {currentEval.latencyMs}ms</span>
                      </div>
                    ) : guardianUnlockedOverride ? (
                      <div className="px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 text-xs flex items-center gap-2">
                        <Users className="w-4 h-4 shrink-0" />
                        <span>Unlocked by Priya (Trusted Family)</span>
                      </div>
                    ) : (
                      <div className="px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-200 text-xs flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>Proceeding after 10s risk warning override</span>
                      </div>
                    )}

                    <div className="pt-1 text-center">
                      <div className="text-[11px] uppercase tracking-wider text-slate-400 mb-2">
                        Enter 4-Digit UPI PIN
                      </div>
                      <div
                        className={`flex items-center justify-center gap-3 ${
                          pinShake ? 'animate-pin-shake' : ''
                        }`}
                      >
                        {[0, 1, 2, 3].map((idx) => {
                          const filled = idx < pin.length;
                          return (
                            <div
                              key={idx}
                              className={`w-10 h-11 rounded-xl border flex items-center justify-center text-xl font-mono ${
                                pinError
                                  ? 'border-red-400 bg-red-950/60 text-red-200'
                                  : filled
                                    ? 'border-indigo-400 bg-slate-800 text-white'
                                    : 'border-slate-700 bg-slate-800/50 text-slate-600'
                              }`}
                            >
                              {filled ? '•' : ''}
                            </div>
                          );
                        })}
                      </div>
                      {pinError ? (
                        <div
                          data-testid="pin-error-message"
                          className="mt-2 text-xs font-semibold text-red-400"
                        >
                          {pinError}
                        </div>
                      ) : (
                        <div className="mt-2 flex items-center justify-center gap-2 text-[11px] text-slate-400">
                          <span>Demo PIN: 1234</span>
                          <span>•</span>
                          <button
                            type="button"
                            onClick={() => {
                              setPinError('');
                              setPin('1234');
                            }}
                            className="text-indigo-300 hover:text-indigo-200 underline cursor-pointer"
                          >
                            Quick-fill
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Numeric Keypad */}
                  <div className="bg-slate-950 p-2.5 space-y-2">
                    <div className="grid grid-cols-3 gap-1.5">
                      {PIN_KEYPAD.map((key, idx) => (
                        <button
                          key={idx}
                          type="button"
                          disabled={key === '' || pinBusy}
                          aria-label={
                            key === 'del'
                              ? 'Backspace'
                              : key === ''
                                ? 'Empty'
                                : `Digit ${key}`
                          }
                          onClick={() => handlePinKey(key)}
                          className={`h-9 rounded-lg text-sm font-mono font-semibold flex items-center justify-center transition-colors ${
                            key === ''
                              ? 'opacity-0 pointer-events-none'
                              : 'bg-slate-800 hover:bg-slate-700 text-white cursor-pointer'
                          }`}
                        >
                          {key === 'del' ? <Delete className="w-4 h-4" /> : key}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      disabled={pin.length < 4 || pinBusy}
                      onClick={() => void handleSubmitPin()}
                      className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                    >
                      {pinBusy
                        ? 'Verifying PIN & Settling...'
                        : `Submit PIN & Pay ${formatINR(input.amount)}`}
                    </button>
                  </div>
                </div>
              )}

              {/* STAGE: Payment Approved (with real UTR & Updated Balance) */}
              {stage === 'approved' && (
                <div className="flex-1 flex flex-col justify-between p-5 bg-white text-center">
                  <div className="pt-4 space-y-2.5">
                    <div className="w-14 h-14 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
                      <CheckCircle2 className="w-8 h-8" />
                    </div>
                    <div className="text-lg font-display font-bold text-slate-900">
                      Payment Successful
                    </div>
                    <div className="text-3xl font-display font-bold text-slate-900 tabular-nums">
                      {formatINR(input.amount)}
                    </div>
                    <div className="text-xs text-slate-600">
                      Paid to <span className="font-semibold">{input.payeeName}</span>
                      <div className="font-mono text-slate-500 mt-0.5">
                        {input.payeeUpiId}
                      </div>
                    </div>
                    <div className="mt-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-600 text-left space-y-1.5">
                      {settlement?.utr && (
                        <div className="flex justify-between gap-2">
                          <span>UTR Ref</span>
                          <span
                            data-testid="payment-utr"
                            className="font-mono font-semibold text-slate-900"
                          >
                            {settlement.utr}
                          </span>
                        </div>
                      )}
                      {settlement && (
                        <div className="flex justify-between gap-2">
                          <span>Updated Balance</span>
                          <span
                            data-testid="updated-balance"
                            className="font-mono font-semibold text-emerald-700"
                          >
                            {formatINRDecimals(settlement.new_balance)}
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between gap-2">
                        <span>KavachPay Score</span>
                        <span className="font-mono font-semibold text-slate-900">
                          {currentEval.score}/100 ({currentEval.level})
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>SDK Latency</span>
                        <span className="font-mono text-slate-900">
                          {currentEval.latencyMs}ms
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => {
                        onReset();
                        onTabChange('passbook');
                      }}
                      className="w-full py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                    >
                      View in Passbook
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onReset();
                        onTabChange('home');
                      }}
                      className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold cursor-pointer"
                    >
                      Done
                    </button>
                  </div>
                </div>
              )}

              {/* STAGE: Blocked Confirmation */}
              {stage === 'blocked' && (
                <div className="flex-1 flex flex-col justify-between p-5 bg-white text-center">
                  <div className="pt-8 space-y-3">
                    <div className="w-16 h-16 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
                      <ShieldCheck className="w-9 h-9" />
                    </div>
                    <div className="text-lg font-display font-bold text-slate-900">
                      {guardianBlockedByFamily
                        ? 'Blocked by Trusted Family • ₹0 Left Account'
                        : 'Payment Cancelled Safely'}
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed max-w-[270px] mx-auto">
                      {guardianBlockedByFamily
                        ? 'Priya (Trusted Family) rejected this high-risk payment before any UPI PIN prompt unlocked. '
                        : 'KavachPay blocked the '}
                      <span className="font-mono font-semibold text-slate-900">
                        {formatINR(input.amount)}
                      </span>{' '}
                      request to{' '}
                      <span className="font-mono text-slate-800">
                        {input.payeeUpiId}
                      </span>{' '}
                      before your UPI PIN was entered. No money left your account.
                    </p>
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-600">
                      Incident logged to Bank Risk Console &amp; Passbook
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onReset}
                    className="w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold cursor-pointer"
                  >
                    Return to UPI Checkout
                  </button>
                </div>
              )}

              {/* STAGE: Live Trusted Family Hold */}
              {stage === 'trusted_hold' && (
                <div
                  data-testid="trusted-hold-screen"
                  className="flex-1 flex flex-col justify-between p-5 bg-white text-center"
                >
                  <div className="pt-6 space-y-3">
                    <div className="w-16 h-16 rounded-full bg-amber-50 border-2 border-amber-300 text-amber-600 flex items-center justify-center mx-auto animate-pulse">
                      <Users className="w-8 h-8" />
                    </div>
                    <div className="text-base font-display font-bold text-slate-900">
                      Waiting for Priya (Trusted Family)...
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed max-w-[270px] mx-auto">
                      This{' '}
                      <span className="font-mono font-semibold text-slate-900">
                        {formatINR(input.amount)}
                      </span>{' '}
                      transfer to{' '}
                      <span className="font-mono text-slate-800">
                        {input.payeeUpiId}
                      </span>{' '}
                      is safely paused. Open the <strong>Family Guardian</strong> view to approve or block live.
                    </p>
                    <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 text-left space-y-1 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-amber-950">
                          Priya (Trusted Family)
                        </span>
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-semibold">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                          Live 1.5s
                        </span>
                      </div>
                      <div className="font-mono text-[11px] text-amber-800">
                        {guardianRequestId ?? 'Awaiting response'} · Hold Expires in 30m
                      </div>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (guardianRequestId) {
                          setGuardianRequestId(null);
                        }
                        handleCancelSafe();
                      }}
                      className="w-full py-3 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
                    >
                      Cancel Payment Now
                    </button>
                  </div>
                </div>
              )}

              {/* OVERLAY: Amber Pre-PIN Bottom Sheet (WARNING: 40-74) */}
              {stage === 'warning_sheet' && (
                <div
                  data-testid="warning-bottom-sheet"
                  className="absolute inset-0 bg-slate-950/55 flex flex-col justify-end z-20"
                >
                  <div className="bg-white rounded-t-3xl p-3.5 pb-4 space-y-2.5 border-t-4 border-amber-500 animate-sheet-up max-h-[92%] overflow-y-auto">
                    <div
                      aria-hidden="true"
                      className="w-10 h-1 bg-slate-200 rounded-full mx-auto"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-md bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                          <AlertTriangle className="w-3.5 h-3.5" />
                        </div>
                        <span className="text-[11px] font-mono font-bold text-amber-800">
                          RISK {currentEval.score}/100 · WARNING
                        </span>
                      </div>
                      <div
                        role="group"
                        aria-label="Language Toggle"
                        className="inline-flex p-0.5 rounded-full bg-slate-100 border border-slate-200 shrink-0"
                      >
                        {(
                          [
                            { id: 'en', label: 'EN' },
                            { id: 'hi', label: 'हिंदी' },
                            { id: 'mr', label: 'मराठी' },
                          ] as const
                        ).map((langOpt) => (
                          <button
                            key={langOpt.id}
                            type="button"
                            onClick={() => setLanguage(langOpt.id)}
                            className={`px-2 py-0.5 text-[10px] font-semibold rounded-full transition-colors cursor-pointer ${
                              language === langOpt.id
                                ? 'bg-white text-slate-900 shadow-sm'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {langOpt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200/80 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-xs font-display font-bold text-amber-950 leading-snug">
                          {localized.headline}
                        </h3>
                        <button
                          type="button"
                          onClick={toggleSpeech}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-amber-200 text-[10px] font-semibold text-amber-900 hover:bg-amber-100 shrink-0 cursor-pointer"
                        >
                          {speaking ? (
                            <>
                              <Square className="w-2.5 h-2.5 text-red-600 fill-red-600" />
                              {listenLbl.stop}
                            </>
                          ) : (
                            <>
                              <Volume2 className="w-3 h-3 text-amber-700" />
                              {listenLbl.listen}
                            </>
                          )}
                        </button>
                      </div>
                      <p className="text-[11px] text-amber-900 leading-snug">
                        {localized.summary}
                      </p>
                    </div>

                    <div className="space-y-1">
                      <div className="text-[11px] font-semibold text-slate-500">
                        {language === 'en'
                          ? 'Why KavachPay paused this:'
                          : language === 'mr'
                            ? 'KavachPay ने हे का थांबवले:'
                            : 'KavachPay ने इसे क्यों रोका:'}
                      </div>
                      <ul className="space-y-1">
                        {localized.reasons.map((reason, i) => (
                          <li
                            key={i}
                            className="text-[11px] text-slate-700 leading-snug flex items-start gap-2"
                          >
                            <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                            <span>{reason}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="pt-1 space-y-1.5">
                      <button
                        type="button"
                        onClick={handleCancelSafe}
                        className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors cursor-pointer"
                      >
                        {language === 'en'
                          ? 'Cancel & Stay Safe'
                          : language === 'mr'
                            ? 'रद्द करा आणि सुरक्षित राहा'
                            : 'रद्द करें और सुरक्षित रहें'}
                      </button>
                      <button
                        type="button"
                        disabled={countdown > 0}
                        onClick={() => onStageChange('pin_entry')}
                        className="w-full py-2 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:bg-slate-50 disabled:text-slate-400 text-slate-700 text-xs font-semibold transition-colors tabular-nums cursor-pointer disabled:cursor-not-allowed"
                      >
                        {language === 'en'
                          ? countdown > 0
                            ? `Continue Anyway (${countdown}s)`
                            : 'Continue Anyway'
                          : language === 'mr'
                            ? countdown > 0
                              ? `तरीही पुढे जा (${countdown}s)`
                              : 'तरीही पुढे जा'
                            : countdown > 0
                              ? `फिर भी जारी रखें (${countdown}s)`
                              : 'फिर भी जारी रखें'}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* OVERLAY: Red Full-Screen Coercion / Scam Shield (CRITICAL: 75-100) */}
              {stage === 'critical_shield' && (
                <div
                  data-testid="critical-scam-shield"
                  className="absolute inset-0 bg-red-950 text-white flex flex-col justify-between p-3.5 z-30 overflow-y-auto"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-red-500/20 border border-red-400/40 text-xs font-mono font-bold text-red-100">
                        <ShieldAlert className="w-3.5 h-3.5 text-red-300" />
                        {currentEval.score}/100
                      </span>
                      <div
                        role="group"
                        aria-label="Language Toggle"
                        className="inline-flex p-0.5 rounded-full bg-red-900/80 border border-red-700/70"
                      >
                        {(
                          [
                            { id: 'en', label: 'EN' },
                            { id: 'hi', label: 'हिंदी' },
                            { id: 'mr', label: 'मराठी' },
                          ] as const
                        ).map((langOpt) => (
                          <button
                            key={langOpt.id}
                            type="button"
                            onClick={() => setLanguage(langOpt.id)}
                            className={`px-2 py-0.5 text-[10px] font-semibold rounded-full transition-colors cursor-pointer ${
                              language === langOpt.id
                                ? 'bg-white text-red-950'
                                : 'text-red-200 hover:text-white'
                            }`}
                          >
                            {langOpt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-base font-display font-bold text-white leading-snug">
                          {localized.headline}
                        </h3>
                        <button
                          type="button"
                          onClick={toggleSpeech}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-900/90 hover:bg-red-800 border border-red-400/40 text-[10px] font-semibold text-red-100 shrink-0 cursor-pointer"
                        >
                          {speaking ? (
                            <>
                              <Square className="w-2.5 h-2.5 text-white fill-white" />
                              {listenLbl.stop}
                            </>
                          ) : (
                            <>
                              <Volume2 className="w-3 h-3 text-red-200" />
                              {listenLbl.listen}
                            </>
                          )}
                        </button>
                      </div>
                      <p className="text-[11px] text-red-100/90 leading-snug">
                        {localized.summary}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-1">
                      {currentEval.triggeredSignals.map((sig) => (
                        <span
                          key={sig.id}
                          className="px-2 py-0.5 rounded-md bg-red-900/90 border border-red-500/40 text-[10px] font-medium text-red-100"
                        >
                          {language === 'en'
                            ? sig.labelEn
                            : language === 'mr'
                              ? sig.labelMr ?? sig.labelEn
                              : sig.labelHi}
                        </span>
                      ))}
                    </div>

                    <div className="p-2.5 rounded-xl bg-black/25 border border-red-500/30 space-y-1.5">
                      <p className="text-[11px] font-semibold text-white leading-snug">
                        {localized.guidance}
                      </p>
                      <ul className="space-y-1 pt-1 border-t border-red-500/20">
                        {localized.reasons.map((reason, idx) => (
                          <li
                            key={idx}
                            className="text-[11px] text-red-100/90 leading-snug flex items-start gap-1.5"
                          >
                            <XCircle className="w-3 h-3 text-red-300 shrink-0 mt-0.5" />
                            <span>{reason}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="pt-2.5 space-y-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleCancelSafe}
                      className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-red-50 text-red-950 text-xs font-bold transition-colors cursor-pointer"
                    >
                      {language === 'en'
                        ? 'Cancel Payment (Recommended)'
                        : language === 'mr'
                          ? 'पेमेंट रद्द करा (शिफारस केलेले)'
                          : 'भुगतान रद्द करें (अनुशंसित)'}
                    </button>
                    <button
                      type="button"
                      disabled={guardianBusy}
                      onClick={() => void handleTrustedApproval()}
                      className="w-full py-2 px-4 rounded-xl bg-red-900/80 hover:bg-red-900 disabled:opacity-60 border border-red-400/40 text-white text-xs font-semibold transition-colors cursor-pointer"
                    >
                      {guardianBusy
                        ? 'Notifying Priya...'
                        : language === 'en'
                          ? 'Request Trusted Family Approval'
                          : language === 'mr'
                            ? 'कुटुंबातील विश्वासू व्यक्तीची परवानगी घ्या'
                            : 'परिवार के विश्वसनीय सदस्य से अनुमति मांगें'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Navigation Bar (Home | Pay | Request | Passbook) */}
            {!isOverlayStage && (
              <nav
                aria-label="BharatFlow UPI Navigation"
                className="bg-white border-t border-slate-200/80 px-2 py-1.5 grid grid-cols-4 gap-1 shrink-0"
              >
                {(
                  [
                    {
                      id: 'home',
                      label: 'Home',
                      icon: Home,
                      badge: pendingCollects.length,
                    },
                    { id: 'pay', label: 'Pay', icon: Send, badge: 0 },
                    {
                      id: 'request',
                      label: 'Request',
                      icon: ArrowDownLeft,
                      badge: 0,
                    },
                    {
                      id: 'passbook',
                      label: 'Passbook',
                      icon: BookOpen,
                      badge: 0,
                    },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-testid={`upi-tab-${item.id}`}
                      onClick={() => {
                        if (stage !== 'checkout') onReset();
                        onTabChange(item.id);
                      }}
                      className={`relative flex flex-col items-center gap-0.5 py-1 rounded-lg transition-colors cursor-pointer ${
                        active
                          ? 'text-indigo-600'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span className="text-[10px] font-semibold">
                        {item.label}
                      </span>
                      {item.badge > 0 && (
                        <span className="absolute top-0.5 right-3 min-w-[14px] h-3.5 px-1 rounded-full bg-amber-500 text-white text-[9px] font-bold flex items-center justify-center">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            )}

            {/* Realistic Incoming Unknown Scam Call Overlay */}
            {incomingCallOpen && (
              <div
                data-testid="incoming-call-overlay"
                className="absolute inset-0 z-50 bg-slate-950/95 text-white flex flex-col justify-between items-center px-6 py-10 text-center"
              >
                <div className="space-y-3 pt-4">
                  <div className="text-xs uppercase tracking-widest text-red-400 font-semibold">
                    Incoming Voice Call
                  </div>
                  <div className="w-20 h-20 rounded-full bg-red-500/20 border-2 border-red-400/50 flex items-center justify-center mx-auto animate-pulse">
                    <PhoneIncoming className="w-9 h-9 text-red-300" />
                  </div>
                  <div>
                    <div className="text-xl font-display font-bold tracking-tight tabular-nums">
                      +91 98XXX-XX412
                    </div>
                    <div className="text-xs text-slate-400 mt-1">
                      Unsaved Number • Possible Impersonation
                    </div>
                  </div>
                  <div className="inline-block px-3 py-1 rounded-full bg-slate-900 border border-slate-800 text-[11px] text-slate-300">
                    “Bank KYC Support Desk” (Simulated)
                  </div>
                </div>

                <div className="w-full grid grid-cols-2 gap-4 pb-2">
                  <button
                    type="button"
                    data-testid="decline-scam-call-btn"
                    onClick={() => setIncomingCallOpen(false)}
                    className="flex flex-col items-center gap-2 group cursor-pointer"
                  >
                    <span className="w-14 h-14 rounded-full bg-red-600 group-hover:bg-red-500 flex items-center justify-center transition-colors shadow-lg shadow-red-900/50">
                      <PhoneOff className="w-6 h-6 text-white" />
                    </span>
                    <span className="text-xs font-semibold text-slate-200">
                      Decline
                    </span>
                  </button>
                  <button
                    type="button"
                    data-testid="answer-scam-call-btn"
                    onClick={handleAnswerScamCall}
                    className="flex flex-col items-center gap-2 group cursor-pointer"
                  >
                    <span className="w-14 h-14 rounded-full bg-emerald-600 group-hover:bg-emerald-500 flex items-center justify-center transition-colors shadow-lg shadow-emerald-900/50">
                      <PhoneCall className="w-6 h-6 text-white" />
                    </span>
                    <span className="text-xs font-semibold text-slate-200">
                      Answer
                    </span>
                  </button>
                </div>
              </div>
            )}

            {/* Real Scannable UPI QR & Demo Scanner Modal */}
            <QrModal
              open={qrOpen}
              onClose={() => setQrOpen(false)}
              activeUpiId={activeAccount.upi_id}
              activeName={activeAccount.name}
              onScanDemoQr={(preset) => {
                onInputChange({
                  ...input,
                  payeeName: preset.payeeName,
                  payeeUpiId: preset.payeeUpiId,
                  amount: preset.amount,
                  note: preset.note,
                  transactionType: preset.transactionType,
                  signals: {
                    ...input.signals,
                    firstTimePayee: !activeAccount.known_payees
                      .map((p) => p.toLowerCase())
                      .includes(preset.payeeUpiId.toLowerCase()),
                  },
                });
                setPayEditOpen(false);
                onTabChange('pay');
                onStageChange('checkout');
              }}
            />
          </div>

          {/* Bottom Home Gesture Bar */}
          {!fullscreen && (
            <div className="py-1.5 bg-white flex justify-center shrink-0">
              <div
                aria-hidden="true"
                className="w-24 h-1 bg-slate-300 rounded-full"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
