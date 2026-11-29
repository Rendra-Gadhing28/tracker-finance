import assert from 'node:assert/strict';
import {
  BUDGET_BUCKETS,
  BUCKET_METADATA,
  DEFAULT_CATEGORY_BUCKET_MAP,
  resolveDefaultBucket,
  validateTransaction,
  prepareTransaction
} from '../src/lib/services/transaction.service.js';
import {
  INCOME_TYPES,
  ALLOCATION_STATUS,
  calculateIncomeSummary
} from '../src/lib/services/income.service.js';
import {
  ALLOCATION_PRESETS,
  calculateBucketAllocation,
  validatePercentages,
  executeAllocationEvent
} from '../src/lib/services/budget.service.js';
import {
  calculateBucketLedger,
  calculateNextPeriodRollover,
  createBucketTransfer,
  prepareRefundPayload
} from '../src/lib/services/ledger.service.js';
import {
  calculateBucketBreakdown,
  calculateStats
} from '../src/lib/stats.js';

console.log('--- RUNNING FINMATE CORE SERVICES TESTS ---');

// 1. Transaction Service & Bucket Resolution
assert.equal(resolveDefaultBucket('bensin', 'keluar'), BUDGET_BUCKETS.NEEDS);
assert.equal(resolveDefaultBucket('pulsa', 'keluar'), BUDGET_BUCKETS.NEEDS);
assert.equal(resolveDefaultBucket('jajan', 'keluar'), BUDGET_BUCKETS.WANTS);
assert.equal(resolveDefaultBucket('tabung', 'tabung'), BUDGET_BUCKETS.GOALS);
assert.equal(resolveDefaultBucket('unknown', 'keluar'), BUDGET_BUCKETS.UNCLASSIFIED);

const validTx = {
  nominal: 50000,
  tipe: 'keluar',
  kategori_id: 'jajan',
  tanggal: '2026-11-29T10:00:00.000Z'
};
assert.equal(validateTransaction(validTx).valid, true);
assert.equal(validateTransaction({ ...validTx, nominal: -100 }).valid, false);

const prepared = prepareTransaction(validTx);
assert.ok(prepared.id.startsWith('tx_'));
assert.equal(prepared.budget_bucket_id, BUDGET_BUCKETS.WANTS);
assert.equal(prepared.verification_status, 'verified');
console.log('✓ Transaction service and bucket mapping verified');

// 2. Flexible Income Service
const mockTxs = [
  { id: '1', tipe: 'masuk', nominal: 1000000, allocation_status: ALLOCATION_STATUS.UNALLOCATED },
  { id: '2', tipe: 'masuk', nominal: 500000, allocation_status: ALLOCATION_STATUS.ALLOCATED },
  { id: '3', tipe: 'keluar', nominal: 200000 }
];
const incSummary = calculateIncomeSummary(mockTxs);
assert.equal(incSummary.totalIncome, 1500000);
assert.equal(incSummary.unallocatedIncome, 1000000);
assert.equal(incSummary.allocatedIncome, 500000);
assert.equal(incSummary.hasUnallocated, true);
console.log('✓ Flexible income summary and allocation status verified');

// 3. Budget Allocation Engine (Deterministic 100% sum)
const alloc503020 = calculateBucketAllocation(200000, {
  [BUDGET_BUCKETS.NEEDS]: 50,
  [BUDGET_BUCKETS.WANTS]: 30,
  [BUDGET_BUCKETS.GOALS]: 20
});
assert.equal(alloc503020[BUDGET_BUCKETS.NEEDS].amount, 100000);
assert.equal(alloc503020[BUDGET_BUCKETS.WANTS].amount, 60000);
assert.equal(alloc503020[BUDGET_BUCKETS.GOALS].amount, 40000);
const sumAlloc = Object.values(alloc503020).reduce((sum, b) => sum + b.amount, 0);
assert.equal(sumAlloc, 200000);

// Largest remainder rounding check on odd numbers
const oddAlloc = calculateBucketAllocation(100001, {
  [BUDGET_BUCKETS.NEEDS]: 50,
  [BUDGET_BUCKETS.WANTS]: 30,
  [BUDGET_BUCKETS.GOALS]: 20
});
const oddSum = Object.values(oddAlloc).reduce((sum, b) => sum + b.amount, 0);
assert.equal(oddSum, 100001, 'Allocation must equal exact nominal without losing or inventing rupiah');

// Allocation event execution
const eventResult = executeAllocationEvent({
  transactions: mockTxs,
  methodId: '50-30-20',
  totalNominal: 1000000
});
assert.ok(eventResult.event.event_id.startsWith('alloc_'));
assert.equal(eventResult.event.total_income, 1000000);
const updatedTx1 = eventResult.updatedTransactions.find(t => t.id === '1');
assert.equal(updatedTx1.allocation_status, ALLOCATION_STATUS.ALLOCATED);
console.log('✓ Allocation engine deterministic math and event execution verified');

// 4. Budget Ledger & Rollover
const nowIso = new Date().toISOString();
const ledgerTxs = [
  { tipe: 'keluar', nominal: 80000, budget_bucket_id: BUDGET_BUCKETS.NEEDS, tanggal: nowIso },
  { tipe: 'keluar', nominal: 30000, budget_bucket_id: BUDGET_BUCKETS.WANTS, tanggal: nowIso },
  { tipe: 'tabung', nominal: 20000, budget_bucket_id: BUDGET_BUCKETS.GOALS, tanggal: nowIso }
];
const ledgerSummary = calculateBucketLedger({
  transactions: ledgerTxs,
  allocations: {
    [BUDGET_BUCKETS.NEEDS]: 70000,
    [BUDGET_BUCKETS.WANTS]: 50000,
    [BUDGET_BUCKETS.GOALS]: 30000
  }
});
assert.equal(ledgerSummary[BUDGET_BUCKETS.NEEDS].isOver, true);
assert.equal(ledgerSummary[BUDGET_BUCKETS.NEEDS].deficit, 10000);
assert.equal(ledgerSummary[BUDGET_BUCKETS.NEEDS].balance, -10000);
assert.equal(ledgerSummary[BUDGET_BUCKETS.WANTS].balance, 20000);
assert.equal(ledgerSummary[BUDGET_BUCKETS.GOALS].balance, 10000);

const rollovers = calculateNextPeriodRollover(ledgerSummary);
assert.equal(rollovers[BUDGET_BUCKETS.NEEDS], -10000);
assert.equal(rollovers[BUDGET_BUCKETS.WANTS], 20000);
console.log('✓ Budget ledger deficit tracking and rollover verified');

// 4b. Inter-Bucket Transfer & Refund Verification
const transfer = createBucketTransfer({
  fromBucketId: BUDGET_BUCKETS.WANTS,
  toBucketId: BUDGET_BUCKETS.NEEDS,
  amount: 10000,
  note: 'Cover Needs deficit'
});
assert.ok(transfer.id.startsWith('tr_'));
assert.equal(transfer.amount, 10000);

const refund = prepareRefundPayload(ledgerTxs[0], 15000, 'Refund sebagian bensin');
assert.ok(refund.id.startsWith('rf_'));
assert.equal(refund.bucketId, BUDGET_BUCKETS.NEEDS);
assert.equal(refund.amount, 15000);

const ledgerWithTransferAndRefund = calculateBucketLedger({
  transactions: ledgerTxs,
  allocations: {
    [BUDGET_BUCKETS.NEEDS]: 70000,
    [BUDGET_BUCKETS.WANTS]: 50000,
    [BUDGET_BUCKETS.GOALS]: 30000
  },
  transfers: [transfer],
  refunds: [refund]
});
// Needs: alloc (70000) + refund (15000) + transferIn (10000) - spent (80000) = 15000 balance (deficit resolved!)
assert.equal(ledgerWithTransferAndRefund[BUDGET_BUCKETS.NEEDS].balance, 15000);
assert.equal(ledgerWithTransferAndRefund[BUDGET_BUCKETS.NEEDS].isOver, false);
// Wants: alloc (50000) - spent (30000) - transferOut (10000) = 10000 balance
assert.equal(ledgerWithTransferAndRefund[BUDGET_BUCKETS.WANTS].balance, 10000);
console.log('✓ Inter-bucket transfer and refund restoration verified');

// 5. Bucket Breakdown & Stats ViewType
const bucketBreakdown = calculateBucketBreakdown({
  transactions: ledgerTxs,
  weeklyAllowance: 150000
});
assert.equal(bucketBreakdown.items.length, 3);
const needsItem = bucketBreakdown.items.find(i => i.id === BUDGET_BUCKETS.NEEDS);
assert.equal(needsItem.terpakaiNominal, 80000);

const statsWithBuckets = calculateStats({
  transactions: ledgerTxs,
  budgets: [],
  viewType: 'buckets',
  weeklyAllowance: 150000
});
assert.equal(statsWithBuckets.viewType, 'buckets');
assert.equal(statsWithBuckets.categoryList.length, 3);
console.log('✓ Bucket breakdown and statistics integration verified');

console.log('--- ALL FINMATE CORE TESTS PASSED! ---');
