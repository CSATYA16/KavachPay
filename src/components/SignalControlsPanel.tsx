import React from 'react';
import {
  PhoneCall,
  MonitorSmartphone,
  UserPlus,
  Users,
  RotateCcw,
  User,
  ShieldBan,
  AlertOctagon,
} from 'lucide-react';
import { BlocklistEntry, DEMO_SENDERS } from '../api/kavachApi';
import {
  RiskEvaluationInput,
  RiskEvaluationResult,
  SignalToggles,
  TransactionType,
  evaluateTransactionRisk,
} from '../engine/riskEngine';

interface SignalControlsPanelProps {
  input: RiskEvaluationInput;
  senderId: string;
  onSenderChange: (senderId: string) => void;
  blocklist: BlocklistEntry[];
  lastEvaluation?: RiskEvaluationResult | null;
  onChange: (next: RiskEvaluationInput) => void;
  onResetSimulator: () => void;
}

interface ToggleRowConfig {
  key: keyof SignalToggles;
  label: string;
  description: string;
  icon: React.ReactNode;
}

const SIGNAL_TOGGLES: ToggleRowConfig[] = [
  {
    key: 'activeUnknownCall',
    label: 'Active Call with Unknown Number',
    description: 'Simulates an ongoing voice call from an unsaved contact.',
    icon: <PhoneCall className="w-4 h-4 text-slate-600" />,
  },
  {
    key: 'screenSharingActive',
    label: 'Screen Sharing App Active',
    description: 'Detects AnyDesk, TeamViewer, or active screen-cast session.',
    icon: <MonitorSmartphone className="w-4 h-4 text-slate-600" />,
  },
  {
    key: 'firstTimePayee',
    label: 'Brand-New / First-Time Payee',
    description: 'No prior transaction history with this UPI ID.',
    icon: <UserPlus className="w-4 h-4 text-slate-600" />,
  },
  {
    key: 'highMuleVelocity',
    label: 'High Mule Velocity',
    description: 'Many unrelated senders paying the same UPI ID rapidly.',
    icon: <Users className="w-4 h-4 text-slate-600" />,
  },
];

export const SignalControlsPanel: React.FC<SignalControlsPanelProps> = ({
  input,
  senderId,
  onSenderChange,
  blocklist,
  lastEvaluation,
  onChange,
  onResetSimulator,
}) => {
  const preview = evaluateTransactionRisk(input);
  const normalizedPayee = input.payeeUpiId.trim().toLowerCase();
  const isCurrentlyBlocklisted =
    Boolean(normalizedPayee) &&
    (blocklist.some((b) => b.upi_id.toLowerCase() === normalizedPayee) ||
      Boolean(lastEvaluation?.isBlocklisted));
  const autoMuleCount =
    lastEvaluation && (lastEvaluation.muleDistinctSenders ?? 0) >= 3
      ? lastEvaluation.muleDistinctSenders ?? 0
      : 0;

  const updateField = <K extends keyof RiskEvaluationInput>(
    field: K,
    value: RiskEvaluationInput[K],
  ) => {
    onChange({
      ...input,
      [field]: value,
    });
  };

  const toggleSignal = (key: keyof SignalToggles) => {
    onChange({
      ...input,
      signals: {
        ...input.signals,
        [key]: !input.signals[key],
      },
    });
  };

  const levelColor =
    preview.level === 'CRITICAL'
      ? 'text-red-700 bg-red-50 border-red-200'
      : preview.level === 'WARNING'
        ? 'text-amber-700 bg-amber-50 border-amber-200'
        : 'text-emerald-700 bg-emerald-50 border-emerald-200';

  return (
    <aside
      aria-label="Live Signal Controls"
      className="w-full bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
    >
      <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-100">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Live Signal Controls
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Modify transaction inputs or phone SDK signals, then click Proceed to Pay.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`px-2.5 py-1 text-xs font-mono font-semibold border rounded-md ${levelColor}`}
          >
            {preview.score}/100 · {preview.level}
          </span>
          <button
            type="button"
            onClick={onResetSimulator}
            title="Reset simulator view"
            aria-label="Reset simulator view"
            className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Compact Simulated Sender Selector + Live DB Alert Chips */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80">
        <div className="flex items-center gap-2 min-w-0">
          <User className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <label
            htmlFor="simulated-sender"
            className="text-xs font-medium text-slate-600 whitespace-nowrap"
          >
            Simulated Sender
          </label>
          <select
            id="simulated-sender"
            value={senderId}
            onChange={(e) => onSenderChange(e.target.value)}
            className="px-2.5 py-1 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 cursor-pointer"
          >
            {DEMO_SENDERS.map((sender) => (
              <option key={sender.id} value={sender.id}>
                {sender.shortLabel}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {isCurrentlyBlocklisted && (
            <span
              data-testid="control-chip-blocklisted"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-red-100 text-red-700 border border-red-200"
            >
              <ShieldBan className="w-3 h-3" />
              Bank Blocklisted
            </span>
          )}
          {autoMuleCount >= 3 && (
            <span
              data-testid="control-chip-mule-ring"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800 border border-amber-200"
            >
              <AlertOctagon className="w-3 h-3" />
              Mule Ring ({autoMuleCount} senders)
            </span>
          )}
        </div>
      </div>

      {/* Transaction Fields */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label
            htmlFor="payee-name"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            Payee Name
          </label>
          <input
            id="payee-name"
            type="text"
            value={input.payeeName}
            onChange={(e) => updateField('payeeName', e.target.value)}
            className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            placeholder="e.g. Sharma Tea Stall"
          />
        </div>

        <div>
          <label
            htmlFor="payee-upi"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            Payee UPI ID
          </label>
          <input
            id="payee-upi"
            type="text"
            value={input.payeeUpiId}
            onChange={(e) => updateField('payeeUpiId', e.target.value)}
            className="w-full px-3 py-2 text-sm font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            placeholder="e.g. sharmatea@okicici"
          />
        </div>

        <div>
          <label
            htmlFor="amount-inr"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            Amount (₹ INR)
          </label>
          <input
            id="amount-inr"
            type="number"
            min={1}
            max={100000}
            value={input.amount || ''}
            onChange={(e) => {
              const val = Number(e.target.value);
              updateField('amount', Number.isNaN(val) ? 0 : val);
            }}
            className="w-full px-3 py-2 text-sm font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            placeholder="180"
          />
        </div>

        <div>
          <span className="block text-xs font-medium text-slate-700 mb-1.5">
            Transaction Type
          </span>
          <div
            role="group"
            aria-label="Transaction Type"
            className="grid grid-cols-2 p-1 bg-slate-100 rounded-lg border border-slate-200/70"
          >
            {(['pay', 'collect'] as TransactionType[]).map((type) => {
              const active = input.transactionType === type;
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => updateField('transactionType', type)}
                  className={`py-1.5 px-2.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {type === 'pay' ? 'Pay' : 'Collect Request'}
                </button>
              );
            })}
          </div>
        </div>

        <div className="sm:col-span-2">
          <label
            htmlFor="payment-note"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            Payment Note / Remark
          </label>
          <input
            id="payment-note"
            type="text"
            value={input.note}
            onChange={(e) => updateField('note', e.target.value)}
            className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            placeholder="e.g. Chai"
          />
        </div>
      </div>

      {/* SDK Context Toggles */}
      <div className="pt-2 border-t border-slate-100">
        <div className="flex items-center justify-between mb-2.5">
          <h3 className="text-xs font-semibold text-slate-700">
            Phone SDK Coercion & Device Signals
          </h3>
          <span className="text-xs text-slate-400">On-device telemetry</span>
        </div>

        <div className="space-y-2">
          {SIGNAL_TOGGLES.map((item) => {
            const enabled = input.signals[item.key];
            return (
              <div
                key={item.key}
                className={`flex items-center justify-between gap-3 px-3 py-2 rounded-xl border transition-colors ${
                  enabled
                    ? 'bg-slate-900/[0.03] border-slate-300'
                    : 'bg-white border-slate-200/80'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="mt-0.5 shrink-0">{item.icon}</div>
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 leading-snug">
                      {item.label}
                    </div>
                    <div className="text-xs text-slate-500 leading-snug mt-0.5">
                      {item.description}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  aria-label={item.label}
                  onClick={() => toggleSignal(item.key)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                    enabled ? 'bg-indigo-600' : 'bg-slate-200'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
                      enabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </aside>
  );
};
