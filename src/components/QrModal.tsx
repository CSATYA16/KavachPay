import React, { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { X, QrCode, ScanLine, ShieldAlert, CheckCircle2 } from 'lucide-react';
import { formatINR } from '../engine/riskEngine';

interface QrModalProps {
  open: boolean;
  onClose: () => void;
  activeUpiId: string;
  activeName: string;
  onScanDemoQr: (preset: {
    payeeName: string;
    payeeUpiId: string;
    amount: number;
    note: string;
    transactionType: 'pay' | 'collect';
  }) => void;
}

const DEMO_QR_TARGETS = [
  {
    id: 'sharma',
    label: 'Sharma Tea Stall',
    subtitle: 'Verified Merchant · sharmatea@okicici',
    amount: 180,
    note: 'Chai & Samosa',
    transactionType: 'pay' as const,
    riskBadge: 'Safe',
    payeeName: 'Sharma Tea Stall',
    payeeUpiId: 'sharmatea@okicici',
  },
  {
    id: 'rahul',
    label: 'Rahul Verma',
    subtitle: 'Contact · rahul@bharatflow',
    amount: 500,
    note: 'Lunch Split',
    transactionType: 'pay' as const,
    riskBadge: 'Known',
    payeeName: 'Rahul Verma',
    payeeUpiId: 'rahul@bharatflow',
  },
  {
    id: 'olx',
    label: 'OLX Army Buyer QR',
    subtitle: 'Suspicious · refund.desk99@okaxis',
    amount: 4999,
    note: 'Instant Cashback Refund - Enter PIN to Receive',
    transactionType: 'collect' as const,
    riskBadge: 'Risky',
    payeeName: 'Refund Desk Official',
    payeeUpiId: 'refund.desk99@okaxis',
  },
  {
    id: 'kyc',
    label: 'KYC Support QR',
    subtitle: 'Suspicious · kyc.verify88@ybl',
    amount: 24500,
    note: 'Urgent KYC Update',
    transactionType: 'pay' as const,
    riskBadge: 'High Risk',
    payeeName: 'KYC Verify Support',
    payeeUpiId: 'kyc.verify88@ybl',
  },
];

export const QrModal: React.FC<QrModalProps> = ({
  open,
  onClose,
  activeUpiId,
  activeName,
  onScanDemoQr,
}) => {
  const [tab, setTab] = useState<'my_qr' | 'scan'>('my_qr');

  if (!open) return null;

  const upiUri = `upi://pay?pa=${encodeURIComponent(activeUpiId)}&pn=${encodeURIComponent(activeName)}`;

  return (
    <div
      data-testid="qr-modal"
      className="absolute inset-0 z-40 bg-slate-950/60 flex items-end sm:items-center justify-center p-2.5"
    >
      <div className="w-full max-w-[330px] bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden animate-sheet-up">
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <QrCode className="w-4 h-4 text-indigo-600" />
            <span className="text-sm font-bold text-slate-900">
              UPI QR &amp; Scanner
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close QR Modal"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Switch */}
        <div className="p-3 pb-0">
          <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-xl border border-slate-200/70">
            <button
              type="button"
              onClick={() => setTab('my_qr')}
              className={`py-1.5 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                tab === 'my_qr'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <QrCode className="w-3.5 h-3.5" />
              My QR
            </button>
            <button
              type="button"
              onClick={() => setTab('scan')}
              className={`py-1.5 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                tab === 'scan'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <ScanLine className="w-3.5 h-3.5" />
              Scan Demo QR
            </button>
          </div>
        </div>

        {tab === 'my_qr' ? (
          <div className="p-4 flex flex-col items-center text-center space-y-3">
            <div className="p-3 bg-white border-2 border-indigo-100 rounded-2xl shadow-sm">
              <QRCodeSVG
                value={upiUri}
                size={164}
                level="M"
                includeMargin={false}
              />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900">{activeName}</div>
              <div className="text-xs font-mono text-indigo-700 mt-0.5">
                {activeUpiId}
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                Scan with any UPI app to pay directly
              </p>
            </div>
          </div>
        ) : (
          <div className="p-3 space-y-2 max-h-[340px] overflow-y-auto">
            <p className="text-[11px] text-slate-500 px-1">
              Quick-scan a demo QR code to auto-fill the Pay screen:
            </p>
            {DEMO_QR_TARGETS.map((item) => {
              const isRisky =
                item.riskBadge === 'Risky' || item.riskBadge === 'High Risk';
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onScanDemoQr({
                      payeeName: item.payeeName,
                      payeeUpiId: item.payeeUpiId,
                      amount: item.amount,
                      note: item.note,
                      transactionType: item.transactionType,
                    });
                    onClose();
                  }}
                  className="w-full p-2.5 rounded-xl border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-slate-900 truncate">
                        {item.label}
                      </span>
                      <span
                        className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                          isRisky
                            ? 'bg-red-50 text-red-700 border border-red-200'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        }`}
                      >
                        {isRisky ? (
                          <ShieldAlert className="w-2.5 h-2.5" />
                        ) : (
                          <CheckCircle2 className="w-2.5 h-2.5" />
                        )}
                        {item.riskBadge}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono truncate mt-0.5">
                      {item.payeeUpiId}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs font-mono font-bold text-slate-900">
                      {formatINR(item.amount)}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {item.transactionType === 'collect' ? 'Collect' : 'Pay'}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
