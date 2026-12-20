import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  X,
  ShieldAlert,
  ShieldCheck,
  ShieldBan,
  AlertTriangle,
  Clock,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Volume2,
  Square,
  Sparkles,
  Cpu,
} from 'lucide-react';
import { BlocklistEntry, ConsoleSummary } from '../api/kavachApi';
import {
  ConsoleTransaction,
  Language,
  TransactionStatus,
  formatINR,
} from '../engine/riskEngine';
import {
  getListenLabels,
  speakVoiceAlert,
  stopVoiceAlert,
} from '../utils/voiceAlert';

interface BankConsoleProps {
  transactions: ConsoleTransaction[];
  summary?: ConsoleSummary | null;
  blocklist?: BlocklistEntry[];
  onBlockUpi?: (upiId: string, reason: string) => Promise<void> | void;
  onUnblockUpi?: (upiId: string) => Promise<void> | void;
}

type StatusFilter = 'All' | Exclude<TransactionStatus, 'Pending'>;

export const BankConsole: React.FC<BankConsoleProps> = ({
  transactions,
  summary,
  blocklist = [],
  onBlockUpi,
  onUnblockUpi,
}) => {
  const [selectedTxId, setSelectedTxId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
  const [panelLang, setPanelLang] = useState<Language>('en');
  const [blocklistOpen, setBlocklistOpen] = useState<boolean>(false);
  const [blockBusy, setBlockBusy] = useState<boolean>(false);
  const [speaking, setSpeaking] = useState<boolean>(false);

  useEffect(() => {
    stopVoiceAlert();
    setSpeaking(false);
  }, [panelLang, selectedTxId]);

  useEffect(() => () => stopVoiceAlert(), []);

  const blocklistedSet = useMemo(
    () => new Set(blocklist.map((entry) => entry.upi_id.toLowerCase())),
    [blocklist],
  );

  const isUpiBlocklisted = (upiId: string) =>
    blocklistedSet.has(upiId.trim().toLowerCase());

  const handleBlockToggle = async (upiId: string, payeeName: string) => {
    if (blockBusy) return;
    setBlockBusy(true);
    try {
      if (isUpiBlocklisted(upiId)) {
        await onUnblockUpi?.(upiId);
      } else {
        await onBlockUpi?.(
          upiId,
          `Confirmed fraud reported for ${payeeName || upiId}`,
        );
      }
    } finally {
      setBlockBusy(false);
    }
  };

  const kpis = useMemo(() => {
    if (summary) {
      return {
        totalChecked: summary.transactionsChecked,
        blockedCount: summary.scamsBlocked,
        holdCount: summary.trustedContactHolds,
        moneySaved: summary.moneySaved,
        avgLatency: summary.avgLatencyMs,
      };
    }

    const totalChecked = transactions.length;
    const blockedCount = transactions.filter(
      (t) => t.status === 'Blocked',
    ).length;
    const holdCount = transactions.filter(
      (t) => t.status === 'Trusted Contact Hold',
    ).length;
    const moneySaved = transactions
      .filter((t) => t.status === 'Blocked' || t.status === 'Trusted Contact Hold')
      .reduce((acc, t) => acc + t.amount, 0);
    const avgLatency =
      totalChecked > 0
        ? Math.round(
            transactions.reduce((acc, t) => acc + t.evaluation.latencyMs, 0) /
              totalChecked,
          )
        : 118;

    return {
      totalChecked,
      blockedCount,
      holdCount,
      moneySaved,
      avgLatency,
    };
  }, [transactions, summary]);

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions.filter((t) => {
      const matchesStatus = statusFilter === 'All' || t.status === statusFilter;
      const matchesQuery =
        !q ||
        t.payeeUpiId.toLowerCase().includes(q) ||
        t.payeeName.toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [transactions, searchQuery, statusFilter]);

  const selectedTx = useMemo(
    () => transactions.find((t) => t.id === selectedTxId) ?? null,
    [transactions, selectedTxId],
  );

  const getScoreBadgeClass = (score: number) => {
    if (score >= 75) {
      return 'bg-red-500/15 text-red-300 border-red-500/30';
    }
    if (score >= 40) {
      return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
    }
    return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
  };

  const getStatusTextClass = (status: TransactionStatus) => {
    if (status === 'Blocked') return 'text-red-400';
    if (status === 'Trusted Contact Hold') return 'text-amber-300';
    if (status === 'Pending') return 'text-slate-400';
    return 'text-emerald-400';
  };

  return (
    <div
      data-testid="bank-risk-console"
      className="min-h-[calc(100vh-57px)] bg-slate-950 text-slate-100"
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* Console Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-display font-bold text-white tracking-tight">
              Bank &amp; PSP Pre-PIN Risk Console
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Real-time UPI coercion telemetry, mule velocity intercepts, and customer warning audit logs.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              data-testid="blocklist-toggle-pill"
              onClick={() => setBlocklistOpen((prev) => !prev)}
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                blocklist.length > 0
                  ? 'bg-red-500/15 border-red-500/30 text-red-300 hover:bg-red-500/25'
                  : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <ShieldBan className="w-3.5 h-3.5" />
              <span className="tabular-nums">
                Blocklisted IDs: {blocklist.length}
              </span>
              {blocklistOpen ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
            <div className="text-xs text-slate-400 font-mono">
              Click any transaction row to inspect risk breakdown
            </div>
          </div>
        </div>

        {/* Toggleable Live Blocklist Drawer */}
        {blocklistOpen && (
          <div
            data-testid="blocklist-drawer"
            className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold text-slate-200 flex items-center gap-2">
                <ShieldBan className="w-4 h-4 text-red-400" />
                <span>Live Bank Fraud Blocklist ({blocklist.length})</span>
              </div>
              <button
                type="button"
                onClick={() => setBlocklistOpen(false)}
                className="text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Close
              </button>
            </div>
            {blocklist.length === 0 ? (
              <p className="text-xs text-slate-400">
                No UPI IDs are currently blocklisted. Select any transaction row and click Block UPI ID to add one live.
              </p>
            ) : (
              <div className="divide-y divide-slate-800/80 border border-slate-800 rounded-lg overflow-hidden">
                {blocklist.map((entry) => (
                  <div
                    key={entry.upi_id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-950/60"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-semibold text-red-300 truncate">
                        {entry.upi_id}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {entry.reason} · Blocked {entry.blocked_at}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onUnblockUpi?.(entry.upi_id)}
                      className="px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Unblock
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 4 Top KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-400">
              Transactions Checked
            </div>
            <div
              data-testid="kpi-checked"
              className="mt-2 text-2xl font-display font-bold text-white tabular-nums"
            >
              {kpis.totalChecked}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Pre-PIN SDK evaluations
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-400">
              Scams Blocked Pre-PIN
            </div>
            <div
              data-testid="kpi-blocked"
              className="mt-2 text-2xl font-display font-bold text-red-400 tabular-nums"
            >
              {kpis.blockedCount}
            </div>
            <div className="mt-1 text-xs text-slate-500 tabular-nums">
              {kpis.holdCount} on Trusted Contact Hold
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-400">
              Money Saved (₹)
            </div>
            <div
              data-testid="kpi-saved"
              className="mt-2 text-2xl font-display font-bold text-emerald-400 tabular-nums"
            >
              {formatINR(kpis.moneySaved)}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Prevented fraudulent debits
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-400">
              Avg SDK Latency
            </div>
            <div
              data-testid="kpi-latency"
              className="mt-2 text-2xl font-display font-bold text-white tabular-nums"
            >
              ~{kpis.avgLatency}ms
            </div>
            <div className="mt-1 text-xs text-slate-500">
              On-device + edge scoring
            </div>
          </div>
        </div>

        {/* Main Grid: Transaction Table + Optional Right Risk Breakdown Panel */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Table Section */}
          <div
            className={`${
              selectedTx ? 'lg:col-span-7 xl:col-span-8' : 'lg:col-span-12'
            } bg-slate-900 border border-slate-800 rounded-xl overflow-hidden`}
          >
            {/* Table Toolbar */}
            <div className="p-4 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-xs">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search UPI ID or payee..."
                  aria-label="Search transactions"
                  className="w-full pl-9 pr-3 py-1.5 text-sm bg-slate-950 border border-slate-800 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div
                role="group"
                aria-label="Filter by status"
                className="flex items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-lg overflow-x-auto"
              >
                {(
                  [
                    'All',
                    'Blocked',
                    'Trusted Contact Hold',
                    'Approved',
                  ] as StatusFilter[]
                ).map((status) => {
                  const active = statusFilter === status;
                  return (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setStatusFilter(status)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-slate-800 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {status}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Responsive Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] font-medium text-slate-400 bg-slate-950/50">
                    <th className="py-3 px-4 whitespace-nowrap">Time</th>
                    <th className="py-3 px-4 whitespace-nowrap">Payee UPI ID</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">
                      Amount (₹)
                    </th>
                    <th className="py-3 px-4 whitespace-nowrap">
                      Triggered Signals
                    </th>
                    <th className="py-3 px-4 whitespace-nowrap">Risk Score</th>
                    <th className="py-3 px-4 whitespace-nowrap">Status</th>
                    <th className="py-3 px-3 w-8" aria-label="Inspect" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 text-sm">
                  {filteredTransactions.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="py-10 px-4 text-center text-slate-400"
                      >
                        <div className="text-sm font-medium text-slate-300">
                          No matching transactions found
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setSearchQuery('');
                            setStatusFilter('All');
                          }}
                          className="mt-3 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-800 hover:bg-slate-700 text-white cursor-pointer"
                        >
                          Clear filters
                        </button>
                      </td>
                    </tr>
                  ) : (
                    filteredTransactions.map((tx) => {
                      const isSelected = tx.id === selectedTxId;
                      return (
                        <tr
                          key={tx.id}
                          onClick={() => setSelectedTxId(tx.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedTxId(tx.id);
                            }
                          }}
                          tabIndex={0}
                          aria-selected={isSelected}
                          className={`transition-colors cursor-pointer focus:outline-none focus-visible:bg-slate-800/80 ${
                            isSelected
                              ? 'bg-indigo-500/10'
                              : 'hover:bg-slate-800/40'
                          }`}
                        >
                          <td className="py-3 px-4 font-mono text-xs text-slate-400 whitespace-nowrap">
                            {tx.timestamp}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs text-slate-100 whitespace-nowrap">
                                {tx.payeeUpiId}
                              </span>
                              {(isUpiBlocklisted(tx.payeeUpiId) ||
                                tx.isBlocklisted) && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-red-500/20 border border-red-500/30 text-red-300 whitespace-nowrap">
                                  Blocklisted
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-400 truncate max-w-[180px]">
                              {tx.payeeName}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-white whitespace-nowrap">
                            {formatINR(tx.amount)}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-300">
                            {tx.evaluation.triggeredSignals.length === 0 ? (
                              <span className="text-slate-500">None</span>
                            ) : (
                              <span className="line-clamp-1">
                                {tx.evaluation.triggeredSignals
                                  .map((s) => s.labelEn)
                                  .join(' · ')}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded border text-xs font-mono font-semibold ${getScoreBadgeClass(
                                tx.evaluation.score,
                              )}`}
                            >
                              {tx.evaluation.score}/100
                            </span>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span
                              className={`text-xs font-semibold ${getStatusTextClass(
                                tx.status,
                              )}`}
                            >
                              {tx.status}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-slate-500">
                            <ChevronRight className="w-4 h-4" />
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right-Side Risk Breakdown Panel */}
          {selectedTx && (
            <aside
              data-testid="risk-breakdown-panel"
              aria-label="Risk Breakdown Panel"
              className="lg:col-span-5 xl:col-span-4 bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-5"
            >
              {/* Panel Header */}
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-800">
                <div className="min-w-0">
                  <div className="text-xs font-mono text-slate-400">
                    {selectedTx.id} · {selectedTx.timestamp}
                  </div>
                  <h2 className="text-base font-display font-bold text-white mt-0.5 truncate">
                    {selectedTx.payeeName}
                  </h2>
                  <div className="text-xs font-mono text-slate-300 truncate flex items-center gap-2">
                    <span className="truncate">{selectedTx.payeeUpiId}</span>
                    {isUpiBlocklisted(selectedTx.payeeUpiId) && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-red-500/20 border border-red-500/40 text-red-300 shrink-0">
                        BLOCKLISTED
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedTxId(null)}
                  aria-label="Close Risk Breakdown Panel"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Live Bank Blocklist Action */}
              {onBlockUpi && onUnblockUpi && (
                <button
                  type="button"
                  data-testid="inspector-block-toggle-btn"
                  disabled={blockBusy}
                  onClick={() =>
                    handleBlockToggle(
                      selectedTx.payeeUpiId,
                      selectedTx.payeeName,
                    )
                  }
                  className={`w-full py-2 px-3 rounded-lg text-xs font-semibold border inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60 ${
                    isUpiBlocklisted(selectedTx.payeeUpiId)
                      ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/30 text-emerald-300'
                      : 'bg-red-500/15 hover:bg-red-500/25 border-red-500/30 text-red-300'
                  }`}
                >
                  <ShieldBan className="w-3.5 h-3.5" />
                  <span>
                    {isUpiBlocklisted(selectedTx.payeeUpiId)
                      ? 'Unblock UPI ID'
                      : 'Block UPI ID'}
                  </span>
                </button>
              )}

              {/* Score Meter */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    {selectedTx.evaluation.level === 'CRITICAL' ? (
                      <ShieldAlert className="w-4 h-4 text-red-400" />
                    ) : selectedTx.evaluation.level === 'WARNING' ? (
                      <AlertTriangle className="w-4 h-4 text-amber-400" />
                    ) : (
                      <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    )}
                    <span className="text-xs font-semibold text-slate-200">
                      Risk Score ({selectedTx.evaluation.level})
                    </span>
                  </div>
                  <span className="text-lg font-mono font-bold text-white tabular-nums">
                    {selectedTx.evaluation.score}/100
                  </span>
                </div>
                <div className="w-full h-2.5 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
                  <div
                    className={`h-full transition-all duration-200 ${
                      selectedTx.evaluation.score >= 75
                        ? 'bg-red-500'
                        : selectedTx.evaluation.score >= 40
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                    }`}
                    style={{ width: `${selectedTx.evaluation.score}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Amount: {formatINR(selectedTx.amount)}</span>
                  <span className="inline-flex items-center gap-1 font-mono">
                    <Clock className="w-3 h-3" />
                    {selectedTx.evaluation.latencyMs}ms
                  </span>
                </div>
              </div>

              {/* Factor Bars (including Behavioral Anomaly) */}
              <div className="space-y-3 pt-2 border-t border-slate-800">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-300">
                    Factor Contributions
                  </h3>
                  {selectedTx.evaluation.behavioralAnomaly &&
                    selectedTx.evaluation.behavioralAnomaly.spend_multiple >= 3 && (
                      <span
                        data-testid="console-anomaly-chip"
                        className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-amber-500/15 border border-amber-500/30 text-amber-300"
                      >
                        {selectedTx.evaluation.behavioralAnomaly.spend_multiple}× avg ₹
                        {Math.round(
                          selectedTx.evaluation.behavioralAnomaly.avg_txn_amount,
                        )}
                      </span>
                    )}
                </div>
                {Object.values(selectedTx.evaluation.factors).map((factor) => {
                  if (!factor) return null;
                  const barColor =
                    factor.percent >= 70
                      ? 'bg-red-500'
                      : factor.percent >= 35
                        ? 'bg-amber-500'
                        : factor.percent > 0
                          ? 'bg-indigo-400'
                          : 'bg-slate-700';

                  return (
                    <div key={factor.key} className="space-y-1">
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="text-slate-300">{factor.labelEn}</span>
                        <span className="font-mono text-slate-400 tabular-nums shrink-0">
                          {factor.points}/{factor.maxPoints} pts ({factor.percent}%)
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-950 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${barColor}`}
                          style={{ width: `${factor.percent}%` }}
                        />
                      </div>
                      {factor.detail && (
                        <div className="text-[11px] text-slate-400">
                          {factor.detail}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Customer-Facing Plain-Language Explanation */}
              <div className="space-y-2.5 pt-2 border-t border-slate-800">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <h3 className="text-xs font-semibold text-slate-300">
                      Customer Warning
                    </h3>
                    <span
                      data-testid="explainer-source-badge"
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                        selectedTx.evaluation.explanationSource === 'gemini_ai'
                          ? 'bg-indigo-500/15 border-indigo-400/30 text-indigo-300'
                          : 'bg-slate-800 border-slate-700 text-slate-400'
                      }`}
                    >
                      {selectedTx.evaluation.explanationSource === 'gemini_ai' ? (
                        <>
                          <Sparkles className="w-2.5 h-2.5" />
                          Gemini AI
                        </>
                      ) : (
                        <>
                          <Cpu className="w-2.5 h-2.5" />
                          Edge Explainer
                        </>
                      )}
                    </span>
                  </div>
                  <div
                    role="group"
                    aria-label="Customer warning language"
                    className="inline-flex p-0.5 bg-slate-950 border border-slate-800 rounded-md"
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
                        onClick={() => setPanelLang(langOpt.id)}
                        className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                          panelLang === langOpt.id
                            ? 'bg-slate-800 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {langOpt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {(() => {
                  const exp =
                    selectedTx.evaluation.explanation[panelLang] ??
                    selectedTx.evaluation.explanation.en;
                  const listenLbl = getListenLabels(panelLang);
                  return (
                    <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-sm font-semibold text-white">
                          {exp.headline}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (speaking) {
                              stopVoiceAlert();
                              setSpeaking(false);
                              return;
                            }
                            const ok = speakVoiceAlert(
                              `${exp.headline}. ${exp.summary}. ${exp.reasons[0] ?? ''}`,
                              panelLang,
                              () => setSpeaking(false),
                            );
                            if (ok) setSpeaking(true);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-medium text-slate-200 shrink-0 cursor-pointer"
                        >
                          {speaking ? (
                            <>
                              <Square className="w-2.5 h-2.5 text-red-400 fill-red-400" />
                              {listenLbl.stop}
                            </>
                          ) : (
                            <>
                              <Volume2 className="w-3 h-3 text-indigo-400" />
                              {listenLbl.listen}
                            </>
                          )}
                        </button>
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        {exp.summary}
                      </p>
                      <ul className="space-y-1.5 pt-2 border-t border-slate-800/80">
                        {exp.reasons.map((reason, idx) => (
                          <li
                            key={idx}
                            className="text-xs text-slate-400 leading-relaxed flex items-start gap-2"
                          >
                            <span className="mt-1.5 w-1 h-1 rounded-full bg-slate-500 shrink-0" />
                            <span>{reason}</span>
                          </li>
                        ))}
                      </ul>
                      <div className="pt-2 border-t border-slate-800/80 text-xs font-medium text-indigo-300">
                        {exp.guidance}
                      </div>
                    </div>
                  );
                })()}
              </div>
            </aside>
          )}
        </div>
      </div>
    </div>
  );
};
