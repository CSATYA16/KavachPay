import React, { useCallback, useEffect, useState } from 'react';
import {
  Camera,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  Shield,
  Smartphone,
  Users,
  X,
} from 'lucide-react';
import {
  BlocklistEntry,
  CollectRequestItem,
  ConsoleSummary,
  DEMO_SENDERS,
  UpiAccount,
  UpiAccountBundle,
  addToBlocklist,
  checkApiHealth,
  evaluateViaApi,
  fetchBlocklist,
  fetchGuardianRequests,
  fetchTransactions,
  fetchUpiAccountDetail,
  fetchUpiAccounts,
  mapUiStatusToBackendAction,
  recordTransactionAction,
  removeFromBlocklist,
  resetDemoSandbox,
} from './api/kavachApi';
import {
  ConsoleTransaction,
  RiskEvaluationInput,
  RiskEvaluationResult,
  TransactionStatus,
  evaluateTransactionRisk,
} from './engine/riskEngine';
import { DEMO_PRESETS, DemoPreset, INITIAL_TRANSACTIONS } from './data/presets';
import {
  MobileSimulator,
  SimulatorStage,
  UpiTab,
} from './components/MobileSimulator';
import { SignalControlsPanel } from './components/SignalControlsPanel';
import { BankConsole } from './components/BankConsole';
import { FamilyGuardianView } from './components/FamilyGuardianView';

type AppMode = 'demo' | 'mobile' | 'guardian' | 'console';
type ApiStatus = 'checking' | 'live' | 'offline';

function getInitialMode(): AppMode {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const m = params.get('mode');
    if (m === 'mobile') return 'mobile';
    if (m === 'guardian') return 'guardian';
    if (m === 'console') return 'console';
  }
  return 'demo';
}

function isUrlFullscreenMode(): boolean {
  if (typeof window === 'undefined') return false;
  const m = new URLSearchParams(window.location.search).get('mode');
  return m === 'mobile' || m === 'guardian';
}

export default function App() {
  const [mode, setMode] = useState<AppMode>(getInitialMode);
  const [urlFullscreen] = useState<boolean>(isUrlFullscreenMode);
  const [screenshotMode, setScreenshotMode] = useState<boolean>(false);
  const [guardianPendingCount, setGuardianPendingCount] = useState<number>(0);
  const [controlsOpen, setControlsOpen] = useState<boolean>(true);
  const [activePresetId, setActivePresetId] = useState<DemoPreset['id'] | null>(
    'safe_pay',
  );

  const [input, setInput] = useState<RiskEvaluationInput>(
    () => DEMO_PRESETS[0].input,
  );
  const [senderId, setSenderId] = useState<string>('user_satya');
  const [activeUpiId, setActiveUpiId] = useState<string>('satya@bharatflow');
  const [accounts, setAccounts] = useState<UpiAccount[]>([]);
  const [accountBundle, setAccountBundle] = useState<UpiAccountBundle | null>(
    null,
  );
  const [upiTab, setUpiTab] = useState<UpiTab>('home');
  const [activeCollectRequestId, setActiveCollectRequestId] = useState<
    string | null
  >(null);

  const [blocklist, setBlocklist] = useState<BlocklistEntry[]>([]);
  const [stage, setStage] = useState<SimulatorStage>('checkout');
  const [evaluation, setEvaluation] = useState<RiskEvaluationResult | null>(
    null,
  );
  const [currentTransactionId, setCurrentTransactionId] = useState<
    string | null
  >(null);
  const [transactions, setTransactions] = useState<ConsoleTransaction[]>(
    INITIAL_TRANSACTIONS,
  );
  const [consoleSummary, setConsoleSummary] = useState<ConsoleSummary | null>(
    null,
  );
  const [apiStatus, setApiStatus] = useState<ApiStatus>('checking');
  const [resetBusy, setResetBusy] = useState<boolean>(false);

  const refreshActiveAccount = useCallback(
    async (targetUpi?: string) => {
      const upi = (targetUpi ?? activeUpiId).trim().toLowerCase();
      if (!upi) return;
      try {
        const bundle = await fetchUpiAccountDetail(upi);
        setAccountBundle(bundle);
        setApiStatus('live');
      } catch {
        // non-fatal during transient polls
      }
    },
    [activeUpiId],
  );

  const syncFromBackend = useCallback(async () => {
    const healthy = await checkApiHealth();
    setApiStatus(healthy ? 'live' : 'offline');
    if (!healthy) return;

    try {
      const [txData, blData, accList, accBundle] = await Promise.all([
        fetchTransactions(),
        fetchBlocklist(),
        fetchUpiAccounts(),
        fetchUpiAccountDetail(activeUpiId).catch(() => null),
      ]);
      setTransactions(txData.transactions);
      setConsoleSummary(txData.summary);
      setBlocklist(blData);
      setAccounts(accList);
      if (accBundle) setAccountBundle(accBundle);
    } catch {
      setApiStatus('offline');
    }
  }, [activeUpiId]);

  const handleSwitchAccount = useCallback(
    (nextUpiId: string, nextSenderId: string) => {
      setActiveUpiId(nextUpiId);
      setSenderId(nextSenderId);
      setActiveCollectRequestId(null);
      setEvaluation(null);
      setCurrentTransactionId(null);
      setStage('checkout');
      void refreshActiveAccount(nextUpiId);
    },
    [refreshActiveAccount],
  );

  const handleSenderDropdownChange = useCallback(
    (nextSenderId: string) => {
      setSenderId(nextSenderId);
      const fromAcc = accounts.find((a) => a.sender_id === nextSenderId);
      const fromDemo = DEMO_SENDERS.find((s) => s.id === nextSenderId);
      const targetUpi = fromAcc?.upi_id ?? fromDemo?.upiId;
      if (targetUpi) {
        setActiveUpiId(targetUpi);
        void refreshActiveAccount(targetUpi);
      }
    },
    [accounts, refreshActiveAccount],
  );

  const handleBlockUpi = useCallback(async (upiId: string, reason: string) => {
    try {
      await addToBlocklist(upiId, reason);
      const [txData, blData] = await Promise.all([
        fetchTransactions(),
        fetchBlocklist(),
      ]);
      setTransactions(txData.transactions);
      setConsoleSummary(txData.summary);
      setBlocklist(blData);
      setApiStatus('live');
    } catch {
      setBlocklist((prev) => [
        {
          upi_id: upiId.trim().toLowerCase(),
          reason,
          blocked_by: 'Bank Risk Operations Team (Local)',
          blocked_at: new Date().toISOString().slice(0, 19).replace('T', ' '),
        },
        ...prev.filter((b) => b.upi_id !== upiId.trim().toLowerCase()),
      ]);
    }
  }, []);

  const handleUnblockUpi = useCallback(async (upiId: string) => {
    try {
      await removeFromBlocklist(upiId);
      const [txData, blData] = await Promise.all([
        fetchTransactions(),
        fetchBlocklist(),
      ]);
      setTransactions(txData.transactions);
      setConsoleSummary(txData.summary);
      setBlocklist(blData);
      setApiStatus('live');
    } catch {
      const target = upiId.trim().toLowerCase();
      setBlocklist((prev) => prev.filter((b) => b.upi_id !== target));
    }
  }, []);

  const handleResetDemoSandbox = useCallback(async () => {
    if (resetBusy) return;
    setResetBusy(true);
    try {
      await resetDemoSandbox();
      setActiveCollectRequestId(null);
      setEvaluation(null);
      setCurrentTransactionId(null);
      setStage('checkout');
      await syncFromBackend();
    } catch {
      // non-fatal
    } finally {
      setResetBusy(false);
    }
  }, [resetBusy, syncFromBackend]);

  // Initial sync on mount
  useEffect(() => {
    void syncFromBackend();
  }, [syncFromBackend]);

  // Refresh live transactions whenever user opens the Bank Risk Console
  useEffect(() => {
    if (mode === 'console') {
      void syncFromBackend();
    }
  }, [mode, syncFromBackend]);

  // Poll pending Guardian alerts for the live red badge count on desktop navbar
  useEffect(() => {
    if (urlFullscreen) return;
    const poll = () => {
      void fetchGuardianRequests()
        .then((res) => setGuardianPendingCount(res.pending_count ?? 0))
        .catch(() => {});
    };
    poll();
    const timer = window.setInterval(poll, 2500);
    return () => window.clearInterval(timer);
  }, [urlFullscreen]);

  // Poll active sandbox account every 2.5s for live Collect Requests & balance changes
  useEffect(() => {
    if (mode === 'console' || mode === 'guardian') return;
    const timer = window.setInterval(() => {
      void refreshActiveAccount();
    }, 2500);
    return () => window.clearInterval(timer);
  }, [mode, refreshActiveAccount]);

  // Allow pressing Escape to exit Screenshot Mode
  useEffect(() => {
    if (!screenshotMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setScreenshotMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screenshotMode]);

  const handleSelectPreset = (preset: DemoPreset) => {
    setActivePresetId(preset.id);
    setActiveCollectRequestId(null);
    setInput({
      ...preset.input,
      signals: { ...preset.input.signals },
    });
    setUpiTab('pay');
    setStage('checkout');
    setEvaluation(null);
    setCurrentTransactionId(null);
  };

  const handleInputChange = (next: RiskEvaluationInput) => {
    setActivePresetId(null);
    setInput(next);
    if (stage !== 'checkout') {
      setStage('checkout');
      setEvaluation(null);
      setCurrentTransactionId(null);
    }
  };

  const handleEvaluateComplete = (
    result: RiskEvaluationResult,
    transactionId: string | null,
    source: 'api' | 'local',
  ) => {
    setEvaluation(result);
    setCurrentTransactionId(transactionId);
    setApiStatus(source === 'api' ? 'live' : 'offline');
    if (source === 'api') {
      void fetchTransactions()
        .then((data) => {
          setTransactions(data.transactions);
          setConsoleSummary(data.summary);
        })
        .catch(() => {});
    }
  };

  const handlePayPendingCollect = useCallback(
    async (item: CollectRequestItem) => {
      const collectInput: RiskEvaluationInput = {
        payeeName: item.requester_name,
        payeeUpiId: item.requester_upi,
        amount: item.amount,
        note: item.note,
        transactionType: 'collect',
        signals: {
          activeUnknownCall: input.signals.activeUnknownCall,
          screenSharingActive: input.signals.screenSharingActive,
          firstTimePayee: !(accountBundle?.account.known_payees ?? [])
            .map((p) => p.toLowerCase())
            .includes(item.requester_upi.toLowerCase()),
          highMuleVelocity: input.signals.highMuleVelocity,
        },
      };
      setActivePresetId(null);
      setActiveCollectRequestId(item.id);
      setInput(collectInput);
      setUpiTab('pay');
      setStage('scanning');

      const startedAt = performance.now();
      let result: RiskEvaluationResult;
      let txId: string | null = null;
      let source: 'api' | 'local' = 'api';
      try {
        const res = await evaluateViaApi(collectInput, senderId, activeUpiId);
        result = res.evaluation;
        txId = res.transactionId;
        source = 'api';
      } catch {
        result = evaluateTransactionRisk(collectInput);
        txId = null;
        source = 'local';
      }
      handleEvaluateComplete(result, txId, source);

      const remaining = Math.max(0, 140 - (performance.now() - startedAt));
      window.setTimeout(() => {
        if (result.level === 'SAFE') {
          setStage('safe_verified');
        } else if (result.level === 'WARNING') {
          setStage('warning_sheet');
        } else {
          setStage('critical_shield');
        }
      }, remaining);
    },
    [accountBundle, activeUpiId, input.signals, senderId],
  );

  const handleLogOutcome = (
    evalResult: RiskEvaluationResult,
    status: TransactionStatus,
  ) => {
    if (currentTransactionId) {
      const txId = currentTransactionId;
      const backendAction = mapUiStatusToBackendAction(status);
      setCurrentTransactionId(null);

      void recordTransactionAction(txId, backendAction)
        .then((res) => {
          setApiStatus('live');
          setConsoleSummary(res.summary);
          setTransactions((prev) => {
            const exists = prev.some((t) => t.id === res.transaction.id);
            if (exists) {
              return prev.map((t) =>
                t.id === res.transaction.id ? res.transaction : t,
              );
            }
            return [res.transaction, ...prev];
          });
          void refreshActiveAccount();
        })
        .catch(() => {
          setApiStatus('offline');
          const fallbackTx: ConsoleTransaction = {
            id: txId,
            timestamp: new Date().toTimeString().slice(0, 8),
            payeeName: input.payeeName || 'Unnamed Payee',
            payeeUpiId: input.payeeUpiId,
            amount: input.amount,
            note: input.note,
            transactionType: input.transactionType,
            signals: { ...input.signals },
            evaluation: evalResult,
            status,
          };
          setConsoleSummary(null);
          setTransactions((prev) => [
            fallbackTx,
            ...prev.filter((t) => t.id !== txId),
          ]);
        });
      return;
    }

    const newTx: ConsoleTransaction = {
      id: `TXN-${Math.floor(98415 + transactions.length)}`,
      timestamp: new Date().toTimeString().slice(0, 8),
      payeeName: input.payeeName || 'Unnamed Payee',
      payeeUpiId: input.payeeUpiId,
      amount: input.amount,
      note: input.note,
      transactionType: input.transactionType,
      signals: { ...input.signals },
      evaluation: evalResult,
      status,
    };
    setConsoleSummary(null);
    setTransactions((prev) => [newTx, ...prev]);
  };

  const handleResetSimulator = () => {
    setStage('checkout');
    setEvaluation(null);
    setCurrentTransactionId(null);
    setActiveCollectRequestId(null);
  };

  const handleToggleScreenshotMode = () => {
    if (mode !== 'demo') {
      setMode('demo');
    }
    setScreenshotMode((prev) => !prev);
  };

  const isDarkCanvas =
    (mode === 'console' || mode === 'guardian') && !screenshotMode;
  const hideNavbar = screenshotMode || urlFullscreen;

  return (
    <div
      className={`min-h-screen transition-colors ${
        isDarkCanvas ? 'bg-slate-950 text-slate-100' : 'bg-slate-100 text-slate-900'
      }`}
    >
      {/* Slim Top Navigation Bar (Hidden in Screenshot Mode or ?mode=mobile / ?mode=guardian) */}
      {!hideNavbar && (
        <header
          className={`relative z-40 border-b ${
            isDarkCanvas
              ? 'bg-slate-950 border-slate-800'
              : 'bg-white border-slate-200'
          }`}
        >
          <div className="max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-2 sm:gap-4 min-w-0">
            {/* Zone 1: Brand Wordmark */}
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                setMode('demo');
              }}
              className={`flex items-center gap-1.5 sm:gap-2 text-base sm:text-lg font-display font-bold tracking-tight whitespace-nowrap shrink-0 ${
                isDarkCanvas ? 'text-white' : 'text-slate-900'
              }`}
            >
              <Shield className="w-4 h-4 sm:w-5 sm:h-5 text-indigo-500" />
              <span>KavachPay</span>
            </a>

            {/* Zone 2: Scroll-safe Navigation Tabs for Split-Screen */}
            <nav
              aria-label="Primary Navigation"
              className="flex-1 min-w-0 flex items-center justify-center sm:justify-start lg:justify-center gap-2 sm:gap-4 xl:gap-7 overflow-x-auto no-scrollbar px-1"
            >
              <button
                type="button"
                onClick={() => setMode('demo')}
                className={`py-4 px-1 text-xs sm:text-[13px] font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === 'demo'
                    ? isDarkCanvas
                      ? 'border-indigo-400 text-white'
                      : 'border-indigo-600 text-slate-900'
                    : isDarkCanvas
                      ? 'border-transparent text-slate-400 hover:text-slate-200'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                Sandbox Studio
              </button>
              <button
                type="button"
                data-testid="nav-standalone-mobile"
                onClick={() => setMode('mobile')}
                className={`py-4 px-1 text-xs sm:text-[13px] font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer ${
                  mode === 'mobile'
                    ? isDarkCanvas
                      ? 'border-indigo-400 text-white'
                      : 'border-indigo-600 text-slate-900'
                    : isDarkCanvas
                      ? 'border-transparent text-slate-400 hover:text-slate-200'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>Standalone UPI App</span>
              </button>
              <button
                type="button"
                data-testid="nav-family-guardian"
                onClick={() => setMode('guardian')}
                className={`py-4 px-1 text-xs sm:text-[13px] font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer ${
                  mode === 'guardian'
                    ? isDarkCanvas
                      ? 'border-indigo-400 text-white'
                      : 'border-indigo-600 text-slate-900'
                    : isDarkCanvas
                      ? 'border-transparent text-slate-400 hover:text-slate-200'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Family Guardian</span>
                {guardianPendingCount > 0 && (
                  <span
                    data-testid="guardian-nav-badge"
                    className="min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center animate-pulse"
                  >
                    {guardianPendingCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setMode('console')}
                className={`py-4 px-1 text-xs sm:text-[13px] font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === 'console'
                    ? isDarkCanvas
                      ? 'border-indigo-400 text-white'
                      : 'border-indigo-600 text-slate-900'
                    : isDarkCanvas
                      ? 'border-transparent text-slate-400 hover:text-slate-200'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                Bank Risk Console
              </button>
            </nav>

            {/* Zone 3: Live API Status Pill + Screenshot Mode */}
            <div className="flex items-center gap-2 shrink-0">
              <span
                data-testid="api-status-pill"
                title={
                  apiStatus === 'live'
                    ? 'Connected to local FastAPI engine'
                    : apiStatus === 'offline'
                      ? 'FastAPI unreachable — using local fallback risk engine'
                      : 'Checking FastAPI backend connection'
                }
                className={`hidden md:inline-flex items-center gap-1.5 px-2 py-1 rounded-full text-[11px] font-medium border whitespace-nowrap shrink-0 ${
                  apiStatus === 'live'
                    ? isDarkCanvas
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    : apiStatus === 'offline'
                      ? isDarkCanvas
                        ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                        : 'bg-amber-50 border-amber-200 text-amber-700'
                      : isDarkCanvas
                        ? 'bg-slate-900 border-slate-700 text-slate-400'
                        : 'bg-slate-100 border-slate-200 text-slate-500'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    apiStatus === 'live'
                      ? 'bg-emerald-500'
                      : apiStatus === 'offline'
                        ? 'bg-amber-500'
                        : 'bg-slate-400 animate-pulse'
                  }`}
                />
                <span className="hidden xl:inline">
                  {apiStatus === 'live'
                    ? 'API Live • FastAPI'
                    : apiStatus === 'offline'
                      ? 'Local Fallback'
                      : 'Checking API...'}
                </span>
                <span className="xl:hidden">
                  {apiStatus === 'live'
                    ? 'Live'
                    : apiStatus === 'offline'
                      ? 'Local'
                      : '...'}
                </span>
              </span>

              {mode === 'demo' && (
                <button
                  type="button"
                  onClick={handleToggleScreenshotMode}
                  title="Screenshot Mode"
                  className="hidden sm:inline-flex items-center gap-1.5 px-2.5 xl:px-3 py-1.5 rounded-lg text-xs font-semibold border bg-slate-900 border-slate-900 text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span className="hidden xl:inline">Screenshot Mode</span>
                </button>
              )}
            </div>
          </div>
        </header>
      )}

      {/* Floating Exit Button in Screenshot Mode */}
      {screenshotMode && (
        <button
          type="button"
          onClick={() => setScreenshotMode(false)}
          aria-label="Exit Screenshot Mode"
          className="fixed top-4 right-4 z-50 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900/80 hover:bg-slate-900 text-white text-xs font-medium backdrop-blur-sm transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
          <span>Exit Screenshot Mode</span>
        </button>
      )}

      {/* MAIN VIEW */}
      <main>
        {mode === 'guardian' ? (
          <FamilyGuardianView
            fullscreen={urlFullscreen}
            onPendingCountChange={setGuardianPendingCount}
            onDecisionMade={() => void syncFromBackend()}
          />
        ) : mode === 'mobile' ? (
          <div className="flex justify-center">
            <MobileSimulator
              input={input}
              senderId={senderId}
              activeUpiId={activeUpiId}
              accounts={accounts}
              accountBundle={accountBundle}
              currentTransactionId={currentTransactionId}
              activeCollectRequestId={activeCollectRequestId}
              activeTab={upiTab}
              stage={stage}
              evaluation={evaluation}
              fullscreen
              onTabChange={setUpiTab}
              onSwitchAccount={handleSwitchAccount}
              onInputChange={handleInputChange}
              onStageChange={setStage}
              onEvaluate={handleEvaluateComplete}
              onLogOutcome={handleLogOutcome}
              onReset={handleResetSimulator}
              onPayPendingCollect={handlePayPendingCollect}
              onCollectUpdated={() => void refreshActiveAccount()}
              onAccountRefresh={() => void refreshActiveAccount()}
              onApiStatusChange={(online) =>
                setApiStatus(online ? 'live' : 'offline')
              }
            />
          </div>
        ) : mode === 'demo' || screenshotMode ? (
          <div
            className={`max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 ${
              screenshotMode ? 'pt-14 pb-6 sm:py-6' : 'pt-5 pb-5'
            }`}
          >
            {/* Workspace Toolbar: 3 One-Click Scenario Presets + Reset Sandbox + Collapse Controls */}
            {!screenshotMode && (
              <div className="mb-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-slate-200/80">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-slate-500 mr-1">
                    Scenario Presets:
                  </span>
                  {DEMO_PRESETS.map((preset) => {
                    const active = activePresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectPreset(preset)}
                        className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-indigo-600 border-indigo-600 text-white'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {preset.buttonLabel}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
                  <button
                    type="button"
                    disabled={resetBusy}
                    onClick={() => void handleResetDemoSandbox()}
                    title="Reset demo balances to ₹50,000 and restore initial logs"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{resetBusy ? 'Resetting...' : 'Reset Balances'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setControlsOpen((prev) => !prev)}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {controlsOpen ? (
                      <>
                        <PanelRightClose className="w-4 h-4 text-slate-500" />
                        <span>Hide Signal Controls</span>
                      </>
                    ) : (
                      <>
                        <PanelRightOpen className="w-4 h-4 text-slate-500" />
                        <span>Show Signal Controls</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Simulator + Collapsible Controls Layout */}
            <div
              className={`grid gap-8 items-start ${
                !screenshotMode && controlsOpen
                  ? 'grid-cols-1 lg:grid-cols-12'
                  : 'grid-cols-1'
              }`}
            >
              <div
                className={
                  !screenshotMode && controlsOpen
                    ? 'lg:col-span-6 xl:col-span-5 flex justify-center'
                    : 'flex justify-center'
                }
              >
                <MobileSimulator
                  input={input}
                  senderId={senderId}
                  activeUpiId={activeUpiId}
                  accounts={accounts}
                  accountBundle={accountBundle}
                  currentTransactionId={currentTransactionId}
                  activeCollectRequestId={activeCollectRequestId}
                  activeTab={upiTab}
                  stage={stage}
                  evaluation={evaluation}
                  onTabChange={setUpiTab}
                  onSwitchAccount={handleSwitchAccount}
                  onInputChange={handleInputChange}
                  onStageChange={setStage}
                  onEvaluate={handleEvaluateComplete}
                  onLogOutcome={handleLogOutcome}
                  onReset={handleResetSimulator}
                  onPayPendingCollect={handlePayPendingCollect}
                  onCollectUpdated={() => void refreshActiveAccount()}
                  onAccountRefresh={() => void refreshActiveAccount()}
                  onApiStatusChange={(online) =>
                    setApiStatus(online ? 'live' : 'offline')
                  }
                />
              </div>

              {!screenshotMode && controlsOpen && (
                <div className="lg:col-span-6 xl:col-span-7">
                  <SignalControlsPanel
                    input={input}
                    senderId={senderId}
                    onSenderChange={handleSenderDropdownChange}
                    blocklist={blocklist}
                    lastEvaluation={evaluation}
                    onChange={handleInputChange}
                    onResetSimulator={handleResetSimulator}
                  />
                </div>
              )}
            </div>
          </div>
        ) : (
          <BankConsole
            transactions={transactions}
            summary={consoleSummary}
            blocklist={blocklist}
            onBlockUpi={handleBlockUpi}
            onUnblockUpi={handleUnblockUpi}
          />
        )}
      </main>
    </div>
  );
}
