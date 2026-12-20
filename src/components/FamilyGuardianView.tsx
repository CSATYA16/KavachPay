import React, { useCallback, useEffect, useState } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  ShieldBan,
  CheckCircle2,
  XCircle,
  Clock,
  Users,
  RefreshCw,
} from 'lucide-react';
import {
  GuardianApprovalItem,
  fetchGuardianRequests,
  submitGuardianDecision,
} from '../api/kavachApi';
import { formatINR } from '../engine/riskEngine';

interface FamilyGuardianViewProps {
  fullscreen?: boolean;
  onPendingCountChange?: (count: number) => void;
  onDecisionMade?: () => void;
}

export const FamilyGuardianView: React.FC<FamilyGuardianViewProps> = ({
  fullscreen = false,
  onPendingCountChange,
  onDecisionMade,
}) => {
  const [requests, setRequests] = useState<GuardianApprovalItem[]>([]);
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>('');

  const loadRequests = useCallback(async () => {
    try {
      const data = await fetchGuardianRequests();
      setRequests(data.requests ?? []);
      setPendingCount(data.pending_count ?? 0);
      onPendingCountChange?.(data.pending_count ?? 0);
      setErrorMsg('');
    } catch {
      setErrorMsg('Unable to reach KavachPay API. Retrying...');
    }
  }, [onPendingCountChange]);

  useEffect(() => {
    void loadRequests();
    const timer = window.setInterval(() => {
      void loadRequests();
    }, 1500);
    return () => window.clearInterval(timer);
  }, [loadRequests]);

  const handleDecision = async (
    requestId: string,
    decision: 'BLOCKED' | 'APPROVED',
  ) => {
    setBusyId(requestId);
    try {
      await submitGuardianDecision(requestId, decision);
      await loadRequests();
      onDecisionMade?.();
    } catch {
      setErrorMsg('Could not record decision. Please try again.');
    } finally {
      setBusyId(null);
    }
  };

  const pendingItems = requests.filter((r) => r.status === 'PENDING');
  const resolvedItems = requests.filter((r) => r.status !== 'PENDING');

  const containerClass = fullscreen
    ? 'min-h-[100dvh] w-full bg-slate-950 text-slate-100 flex flex-col'
    : 'min-h-[calc(100vh-57px)] bg-slate-950 text-slate-100';

  const innerClass = fullscreen
    ? 'w-full max-w-[460px] mx-auto px-4 py-5 space-y-5 flex-1'
    : 'max-w-[960px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6';

  return (
    <div data-testid="family-guardian-view" className={containerClass}>
      <div className={innerClass}>
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-800">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5 text-indigo-300" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-lg sm:text-xl font-display font-bold text-white tracking-tight">
                  Family Guardian Shield
                </h1>
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Live · 1.5s
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Priya (Trusted Family) · Real-time approval console for paused high-risk UPI payments
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadRequests()}
            aria-label="Refresh guardian alerts"
            className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>

        {errorMsg && (
          <div className="px-3.5 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
            {errorMsg}
          </div>
        )}

        {/* Pending High-Risk Alerts */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Pending Alerts ({pendingCount})
            </h2>
          </div>

          {pendingItems.length === 0 ? (
            <div className="p-8 rounded-2xl bg-slate-900 border border-slate-800 text-center space-y-2">
              <div className="w-12 h-12 rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mx-auto">
                <ShieldCheck className="w-6 h-6 text-emerald-400" />
              </div>
              <div className="text-sm font-semibold text-white">
                All Family Members Are Safe
              </div>
              <p className="text-xs text-slate-400 max-w-xs mx-auto">
                When Satya or a family member triggers a critical scam shield and requests approval, it will pop up here instantly.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {pendingItems.map((item) => {
                const isBusy = busyId === item.id;
                return (
                  <div
                    key={item.id}
                    data-testid="guardian-pending-card"
                    className="rounded-2xl bg-red-950/50 border-2 border-red-500/50 p-4 sm:p-5 space-y-4 shadow-lg shadow-red-950/40"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-red-500/20 border border-red-400/40 text-[11px] font-bold text-red-200">
                          <ShieldAlert className="w-3.5 h-3.5 text-red-300" />
                          RISK {item.risk_score}/100 · ACTION NEEDED
                        </div>
                        <div className="text-base font-display font-bold text-white leading-snug">
                          {item.sender_name} is attempting a risky payment
                        </div>
                        <div className="text-xs font-mono text-red-200/80 truncate">
                          From: {item.sender_upi}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-2xl font-display font-bold text-white tabular-nums">
                          {formatINR(item.amount)}
                        </div>
                        <div className="text-[11px] text-red-200/70 inline-flex items-center gap-1 justify-end mt-0.5">
                          <Clock className="w-3 h-3" />
                          {item.created_at.slice(11, 19)}
                        </div>
                      </div>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-950/70 border border-red-500/25 space-y-1">
                      <div className="text-[11px] text-slate-400">
                        Paying To
                      </div>
                      <div className="text-sm font-semibold text-white">
                        {item.payee_name}
                      </div>
                      <div className="text-xs font-mono text-red-300 break-all">
                        {item.payee_upi_id}
                      </div>
                    </div>

                    {item.triggered_signals.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {item.triggered_signals.map((sig, i) => (
                          <span
                            key={`${sig.id}-${i}`}
                            className="px-2 py-0.5 rounded-md bg-red-900/70 border border-red-500/40 text-[11px] font-medium text-red-100"
                          >
                            {sig.label_en}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                      <button
                        type="button"
                        data-testid="guardian-block-btn"
                        disabled={isBusy}
                        onClick={() => void handleDecision(item.id, 'BLOCKED')}
                        className="w-full py-3 px-4 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                      >
                        <ShieldBan className="w-4 h-4" />
                        Block Scam (Recommended)
                      </button>
                      <button
                        type="button"
                        data-testid="guardian-approve-btn"
                        disabled={isBusy}
                        onClick={() => void handleDecision(item.id, 'APPROVED')}
                        className="w-full py-3 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-60 border border-slate-700 text-slate-100 text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                        Approve Transfer
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* History of Resolved Approvals */}
        <section className="space-y-2.5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Resolved History ({resolvedItems.length})
          </h2>
          {resolvedItems.length === 0 ? (
            <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800/80 text-xs text-slate-500 text-center">
              No resolved family approvals yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-800 border border-slate-800 rounded-2xl bg-slate-900 overflow-hidden">
              {resolvedItems.map((item) => {
                const blocked = item.status === 'BLOCKED';
                return (
                  <div
                    key={item.id}
                    className="p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      {blocked ? (
                        <XCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">
                          {item.sender_name} → {item.payee_name}
                        </div>
                        <div className="text-[11px] font-mono text-slate-400 truncate">
                          {item.payee_upi_id} · {item.resolved_at?.slice(11, 19) ?? item.created_at.slice(11, 19)}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-mono font-bold text-white">
                        {formatINR(item.amount)}
                      </div>
                      <span
                        className={`text-[10px] font-bold ${
                          blocked ? 'text-red-400' : 'text-emerald-400'
                        }`}
                      >
                        {blocked ? 'BLOCKED' : 'APPROVED'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
