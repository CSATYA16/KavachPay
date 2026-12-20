import {
  BehavioralAnomalyInfo,
  ConsoleTransaction,
  RiskEvaluationInput,
  RiskEvaluationResult,
  RiskLevel,
  TransactionStatus,
  TransactionType,
} from '../engine/riskEngine';

function resolveDefaultApiBaseUrl(): string {
  const envUrl = import.meta.env.VITE_API_URL as string | undefined;
  if (envUrl && envUrl.trim()) {
    return envUrl.trim().replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined' && window.location.hostname) {
    return `http://${window.location.hostname}:8000`;
  }
  return 'http://localhost:8000';
}

export const API_BASE_URL = resolveDefaultApiBaseUrl();

export interface DemoSenderOption {
  id: string;
  upiId: string;
  label: string;
  shortLabel: string;
}

export const DEMO_SENDERS: DemoSenderOption[] = [
  {
    id: 'user_satya',
    upiId: 'satya@bharatflow',
    label: 'Satya Reddy (satya@bharatflow)',
    shortLabel: 'Satya (Primary)',
  },
  {
    id: 'user_rahul',
    upiId: 'rahul@bharatflow',
    label: 'Rahul Verma (rahul@bharatflow)',
    shortLabel: 'Rahul (User 2)',
  },
  {
    id: 'user_priya',
    upiId: 'priya@bharatflow',
    label: 'Priya Nair (priya@bharatflow)',
    shortLabel: 'Priya (User 3)',
  },
];

export interface BlocklistEntry {
  upi_id: string;
  reason: string;
  blocked_by: string;
  blocked_at: string;
}

export interface UpiAccount {
  upi_id: string;
  sender_id: string;
  name: string;
  bank_name: string;
  account_last4: string;
  balance: number;
  is_verified_merchant: boolean;
  avg_txn_amount: number;
  known_payees: string[];
}

export interface CollectRequestItem {
  id: string;
  requester_upi: string;
  requester_name: string;
  payer_upi: string;
  amount: number;
  note: string;
  status: 'PENDING' | 'PAID' | 'DECLINED' | 'BLOCKED';
  created_at: string;
}

export interface LedgerEntry {
  id: string;
  utr: string;
  txn_id: string;
  from_upi: string;
  to_upi: string;
  from_name: string;
  to_name: string;
  amount: number;
  note: string;
  payment_type: 'transfer' | 'pay' | 'collect';
  status: 'COMPLETED' | 'BLOCKED';
  created_at: string;
}

export interface UpiAccountBundle {
  account: UpiAccount;
  balance: number;
  pending_collect_requests: CollectRequestItem[];
  sent_collect_requests: CollectRequestItem[];
  ledger_entries: LedgerEntry[];
}

export interface SettlePaymentResult {
  utr: string;
  new_balance: number;
  payee_new_balance: number;
  ledger_entry: LedgerEntry;
}

export type ApiActionOutcome =
  | 'BLOCKED'
  | 'CANCELLED_SAFELY'
  | 'TRUSTED_CONTACT_HOLD'
  | 'APPROVED';

export interface BackendFactorScore {
  key:
    | 'callCoercion'
    | 'collectBait'
    | 'payeeRisk'
    | 'muleVelocity'
    | 'behavioralAnomaly';
  label?: string;
  label_en: string;
  label_hi: string;
  label_mr?: string;
  detail?: string;
  points: number;
  max_points: number;
  percent: number;
}

export interface BackendTriggeredSignal {
  id: string;
  label_en: string;
  label_hi: string;
  label_mr?: string;
  severity: 'medium' | 'high';
}

export interface BackendExplanationLocale {
  headline: string;
  summary: string;
  reasons: string[];
  guidance: string;
}

export interface BackendEvaluationPayload {
  risk_score: number;
  risk_tier: RiskLevel;
  latency_ms: number;
  mule_distinct_senders?: number;
  is_blocklisted?: boolean;
  explanation_source?: 'gemini_ai' | 'edge_rules';
  behavioral_anomaly?: BehavioralAnomalyInfo | null;
  factor_breakdown: {
    call_coercion: BackendFactorScore;
    collect_bait: BackendFactorScore;
    payee_risk: BackendFactorScore;
    mule_velocity: BackendFactorScore;
    behavioral_anomaly?: BackendFactorScore;
  };
  triggered_signals: BackendTriggeredSignal[];
  explanations: {
    en: BackendExplanationLocale;
    hi: BackendExplanationLocale;
    mr?: BackendExplanationLocale;
  };
}

export interface GuardianApprovalItem {
  id: string;
  transaction_id: string;
  sender_upi: string;
  sender_name: string;
  guardian_name: string;
  payee_name: string;
  payee_upi_id: string;
  amount: number;
  risk_score: number;
  triggered_signals: BackendTriggeredSignal[];
  status: 'PENDING' | 'APPROVED' | 'BLOCKED';
  created_at: string;
  resolved_at: string | null;
}

export interface BackendEvaluateResponse extends BackendEvaluationPayload {
  transaction_id: string;
  timestamp: string;
  sender_id?: string;
  sender_name?: string;
  status: string;
}

export interface BackendTransactionRecord {
  transaction_id: string;
  timestamp: string;
  sender_id?: string;
  sender_name?: string;
  payee_name: string;
  payee_upi_id: string;
  amount: number;
  note: string;
  payment_type: 'transfer' | 'collect';
  signals: {
    active_unknown_call: boolean;
    screen_sharing_active: boolean;
    first_time_payee: boolean;
    high_mule_velocity: boolean;
  };
  evaluation: BackendEvaluationPayload;
  mule_distinct_senders?: number;
  is_blocklisted?: boolean;
  status: string;
}

export interface ConsoleSummary {
  transactionsChecked: number;
  scamsBlocked: number;
  trustedContactHolds: number;
  moneySaved: number;
  avgLatencyMs: number;
}

export interface BackendTransactionsResponse {
  transactions: BackendTransactionRecord[];
  summary: {
    transactions_checked: number;
    scams_blocked: number;
    trusted_contact_holds: number;
    money_saved: number;
    avg_latency_ms: number;
  };
}

export interface EvaluateApiResult {
  transactionId: string;
  evaluation: RiskEvaluationResult;
  roundTripMs: number;
}

function mapFactor(factor: BackendFactorScore) {
  return {
    key: factor.key,
    labelEn: factor.label_en,
    labelHi: factor.label_hi,
    labelMr: factor.label_mr,
    detail: factor.detail,
    points: factor.points,
    maxPoints: factor.max_points,
    percent: factor.percent,
  };
}

export function mapBackendEvaluation(
  payload: BackendEvaluationPayload,
  latencyOverrideMs?: number,
): RiskEvaluationResult {
  return {
    score: payload.risk_score,
    level: payload.risk_tier,
    latencyMs: latencyOverrideMs ?? Math.round(payload.latency_ms),
    muleDistinctSenders: payload.mule_distinct_senders ?? 0,
    isBlocklisted: Boolean(payload.is_blocklisted),
    explanationSource: payload.explanation_source ?? 'edge_rules',
    behavioralAnomaly: payload.behavioral_anomaly ?? null,
    factors: {
      callCoercion: mapFactor(payload.factor_breakdown.call_coercion),
      collectBait: mapFactor(payload.factor_breakdown.collect_bait),
      payeeRisk: mapFactor(payload.factor_breakdown.payee_risk),
      muleVelocity: mapFactor(payload.factor_breakdown.mule_velocity),
      ...(payload.factor_breakdown.behavioral_anomaly
        ? {
            behavioralAnomaly: mapFactor(
              payload.factor_breakdown.behavioral_anomaly,
            ),
          }
        : {}),
    },
    triggeredSignals: payload.triggered_signals.map((sig) => ({
      id: sig.id,
      labelEn: sig.label_en,
      labelHi: sig.label_hi,
      labelMr: sig.label_mr,
      severity: sig.severity,
    })),
    explanation: {
      en: payload.explanations.en,
      hi: payload.explanations.hi,
      ...(payload.explanations.mr ? { mr: payload.explanations.mr } : {}),
    },
  };
}

export function mapBackendStatusToUi(status: string): TransactionStatus {
  switch (status.toUpperCase()) {
    case 'BLOCKED':
    case 'CANCELLED_SAFELY':
      return 'Blocked';
    case 'TRUSTED_CONTACT_HOLD':
      return 'Trusted Contact Hold';
    case 'APPROVED':
    case 'GUARDIAN_APPROVED':
      return 'Approved';
    case 'PENDING':
      return 'Pending';
    default:
      return 'Pending';
  }
}

export function mapUiStatusToBackendAction(
  status: TransactionStatus,
): ApiActionOutcome {
  switch (status) {
    case 'Blocked':
      return 'BLOCKED';
    case 'Trusted Contact Hold':
      return 'TRUSTED_CONTACT_HOLD';
    case 'Approved':
      return 'APPROVED';
    default:
      return 'CANCELLED_SAFELY';
  }
}

export function mapBackendTransaction(
  record: BackendTransactionRecord,
): ConsoleTransaction {
  const txType: TransactionType =
    record.payment_type === 'collect' ? 'collect' : 'pay';
  return {
    id: record.transaction_id,
    timestamp: record.timestamp,
    senderId: record.sender_id,
    senderName: record.sender_name,
    payeeName: record.payee_name,
    payeeUpiId: record.payee_upi_id,
    amount: record.amount,
    note: record.note,
    transactionType: txType,
    signals: {
      activeUnknownCall: record.signals.active_unknown_call,
      screenSharingActive: record.signals.screen_sharing_active,
      firstTimePayee: record.signals.first_time_payee,
      highMuleVelocity: record.signals.high_mule_velocity,
    },
    evaluation: mapBackendEvaluation(record.evaluation),
    muleDistinctSenders: record.mule_distinct_senders ?? 0,
    isBlocklisted: Boolean(record.is_blocklisted),
    status: mapBackendStatusToUi(record.status),
  };
}

export function mapSummary(
  summary: BackendTransactionsResponse['summary'],
): ConsoleSummary {
  return {
    transactionsChecked: summary.transactions_checked,
    scamsBlocked: summary.scams_blocked,
    trustedContactHolds: summary.trusted_contact_holds,
    moneySaved: summary.money_saved,
    avgLatencyMs: Math.round(summary.avg_latency_ms),
  };
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 3500,
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } finally {
    window.clearTimeout(timer);
  }
}

export async function checkApiHealth(): Promise<boolean> {
  try {
    const res = await fetchWithTimeout(`${API_BASE_URL}/api/health`, {}, 2000);
    if (!res.ok) return false;
    const data = await res.json();
    return data?.status === 'ok';
  } catch {
    return false;
  }
}

export async function evaluateViaApi(
  input: RiskEvaluationInput,
  senderId = 'user_satya',
  senderUpi?: string,
): Promise<EvaluateApiResult> {
  const startedAt = performance.now();
  const res = await fetchWithTimeout(`${API_BASE_URL}/api/evaluate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      payee_name: input.payeeName,
      payee_upi_id: input.payeeUpiId,
      amount: input.amount,
      payment_type: input.transactionType === 'collect' ? 'collect' : 'transfer',
      note: input.note,
      sender_id: senderId,
      sender_upi: senderUpi,
      signals: {
        active_unknown_call: input.signals.activeUnknownCall,
        screen_sharing_active: input.signals.screenSharingActive,
        first_time_payee: input.signals.firstTimePayee,
        high_mule_velocity: input.signals.highMuleVelocity,
      },
    }),
  });

  if (!res.ok) {
    throw new Error(`Evaluate API failed with HTTP ${res.status}`);
  }

  const data: BackendEvaluateResponse = await res.json();
  const roundTripMs = Math.max(1, Math.round(performance.now() - startedAt));

  return {
    transactionId: data.transaction_id,
    roundTripMs,
    evaluation: mapBackendEvaluation(data, roundTripMs),
  };
}

export async function recordTransactionAction(
  transactionId: string,
  action: ApiActionOutcome,
): Promise<{ transaction: ConsoleTransaction; summary: ConsoleSummary }> {
  const res = await fetchWithTimeout(
    `${API_BASE_URL}/api/transactions/${encodeURIComponent(transactionId)}/action`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    },
  );

  if (!res.ok) {
    throw new Error(`Action API failed with HTTP ${res.status}`);
  }

  const data: {
    transaction: BackendTransactionRecord;
    summary: BackendTransactionsResponse['summary'];
  } = await res.json();

  return {
    transaction: mapBackendTransaction(data.transaction),
    summary: mapSummary(data.summary),
  };
}

export async function fetchTransactions(): Promise<{
  transactions: ConsoleTransaction[];
  summary: ConsoleSummary;
}> {
  const res = await fetchWithTimeout(`${API_BASE_URL}/api/transactions`, {}, 3000);
  if (!res.ok) {
    throw new Error(`Transactions API failed with HTTP ${res.status}`);
  }
  const data: BackendTransactionsResponse = await res.json();
  return {
    transactions: data.transactions.map(mapBackendTransaction),
    summary: mapSummary(data.summary),
  };
}

export async function fetchBlocklist(): Promise<BlocklistEntry[]> {
  const res = await fetchWithTimeout(`${API_BASE_URL}/api/blocklist`, {}, 3000);
  if (!res.ok) {
    throw new Error(`Blocklist API failed with HTTP ${res.status}`);
  }
  const data: { blocklist: BlocklistEntry[] } = await res.json();
  return data.blocklist ?? [];
}

export async function addToBlocklist(
  upiId: string,
  reason = 'Confirmed fraud flagged from Bank Risk Console',
): Promise<BlocklistEntry> {
  const res = await fetchWithTimeout(`${API_BASE_URL}/api/blocklist`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ upi_id: upiId, reason }),
  });
  if (!res.ok) {
    throw new Error(`Add to blocklist failed with HTTP ${res.status}`);
  }
  const data: { entry: BlocklistEntry } = await res.json();
  return data.entry;
}

export async function removeFromBlocklist(upiId: string): Promise<void> {
  const res = await fetchWithTimeout(
    `${API_BASE_URL}/api/blocklist/${encodeURIComponent(upiId)}`,
    { method: 'DELETE' },
  );
  if (!res.ok && res.status !== 404) {
    throw new Error(`Remove from blocklist failed with HTTP ${res.status}`);
  }
}

// ---------------------------------------------------------------------------
// Sprint 3: Sandbox UPI Accounts, Live Collect Requests & Atomic Settlement
// ---------------------------------------------------------------------------

export async function fetchUpiAccounts(): Promise<UpiAccount[]> {
  const res = await fetchWithTimeout(`${API_BASE_URL}/api/upi/accounts`, {}, 3000);
  if (!res.ok) {
    throw new Error(`Fetch accounts failed with HTTP ${res.status}`);
  }
  const data: { accounts: UpiAccount[] } = await res.json();
  return data.accounts ?? [];
}

export async function fetchUpiAccountDetail(
  upiId: string,
): Promise<UpiAccountBundle> {
  const res = await fetchWithTimeout(
    `${API_BASE_URL}/api/upi/account/${encodeURIComponent(upiId)}`,
    {},
    3000,
  );
  if (!res.ok) {
    throw new Error(`Fetch account detail failed with HTTP ${res.status}`);
  }
  return await res.json();
}

export async function createCollectRequest(payload: {
  requester_upi: string;
  payer_upi: string;
  amount: number;
  note: string;
  requester_name?: string;
}): Promise<CollectRequestItem> {
  const res = await fetchWithTimeout(`${API_BASE_URL}/api/upi/collect`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Failed to send request' }));
    throw new Error(err?.detail || `Collect failed with HTTP ${res.status}`);
  }
  const data: { collect_request: CollectRequestItem } = await res.json();
  return data.collect_request;
}

export async function declineCollectRequest(
  collectId: string,
  status: 'DECLINED' | 'BLOCKED' = 'DECLINED',
): Promise<CollectRequestItem> {
  const res = await fetchWithTimeout(
    `${API_BASE_URL}/api/upi/collect/${encodeURIComponent(collectId)}/decline`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    },
  );
  if (!res.ok) {
    throw new Error(`Decline collect failed with HTTP ${res.status}`);
  }
  const data: { collect_request: CollectRequestItem } = await res.json();
  return data.collect_request;
}

export async function settleUpiPayment(payload: {
  transaction_id?: string | null;
  sender_upi: string;
  payee_upi: string;
  payee_name: string;
  amount: number;
  note: string;
  payment_type: 'transfer' | 'pay' | 'collect';
  upi_pin: string;
  collect_request_id?: string | null;
}): Promise<SettlePaymentResult> {
  const res = await fetchWithTimeout(`${API_BASE_URL}/api/upi/settle`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...payload,
      transaction_id: payload.transaction_id || undefined,
      collect_request_id: payload.collect_request_id || undefined,
      payment_type: payload.payment_type === 'collect' ? 'collect' : 'transfer',
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Settlement failed' }));
    throw new Error(err?.detail || `Settle failed with HTTP ${res.status}`);
  }
  return await res.json();
}

export async function resetDemoSandbox(): Promise<void> {
  const res = await fetchWithTimeout(`${API_BASE_URL}/api/upi/reset-demo`, {
    method: 'POST',
  });
  if (!res.ok) {
    throw new Error(`Reset demo failed with HTTP ${res.status}`);
  }
}

// ---------------------------------------------------------------------------
// Sprint 4: Live Trusted Family Guardian Approvals
// ---------------------------------------------------------------------------

export async function createGuardianRequest(payload: {
  transaction_id: string;
  sender_upi: string;
  sender_name: string;
  payee_name: string;
  payee_upi_id: string;
  amount: number;
  risk_score: number;
  triggered_signals: BackendTriggeredSignal[];
  guardian_name?: string;
}): Promise<GuardianApprovalItem> {
  const res = await fetchWithTimeout(`${API_BASE_URL}/api/guardian/request`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`Create guardian request failed with HTTP ${res.status}`);
  }
  const data: { request: GuardianApprovalItem } = await res.json();
  return data.request;
}

export async function fetchGuardianRequests(): Promise<{
  requests: GuardianApprovalItem[];
  pending_count: number;
}> {
  const res = await fetchWithTimeout(`${API_BASE_URL}/api/guardian/requests`, {}, 3000);
  if (!res.ok) {
    throw new Error(`Fetch guardian requests failed with HTTP ${res.status}`);
  }
  return await res.json();
}

export async function fetchGuardianRequestById(
  requestId: string,
): Promise<GuardianApprovalItem> {
  const res = await fetchWithTimeout(
    `${API_BASE_URL}/api/guardian/request/${encodeURIComponent(requestId)}`,
    {},
    2500,
  );
  if (!res.ok) {
    throw new Error(`Fetch guardian status failed with HTTP ${res.status}`);
  }
  const data: { request: GuardianApprovalItem } = await res.json();
  return data.request;
}

export async function submitGuardianDecision(
  requestId: string,
  decision: 'BLOCKED' | 'APPROVED',
): Promise<GuardianApprovalItem> {
  const res = await fetchWithTimeout(
    `${API_BASE_URL}/api/guardian/request/${encodeURIComponent(requestId)}/decision`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision }),
    },
  );
  if (!res.ok) {
    throw new Error(`Guardian decision failed with HTTP ${res.status}`);
  }
  const data: { request: GuardianApprovalItem } = await res.json();
  return data.request;
}
