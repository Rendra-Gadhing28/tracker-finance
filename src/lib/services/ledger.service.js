/**
 * FinMate - Budget Ledger & Rollover Service
 * Sesuai arsitektur target Briefing.md Phase 4:
 * - Category-Based Expense Deduction per Bucket
 * - Manual Bucket Override support
 * - Budget Exceeded & Deficit Tracking (tanpa memotong Financial Goals)
 * - Budget Rollover: Saldo sisa dibawa ke periode berikutnya
 *   Saldo tersedia = Alokasi baru + Rollover + Refund + Transfer masuk - Pengeluaran - Transfer keluar
 */

import { BUDGET_BUCKETS, BUCKET_METADATA } from './transaction.service.js';

export const LEDGER_ENTRY_TYPES = {
  ALLOCATION: 'ALLOCATION',
  EXPENSE: 'EXPENSE',
  REFUND: 'REFUND',
  TRANSFER_IN: 'TRANSFER_IN',
  TRANSFER_OUT: 'TRANSFER_OUT',
  ROLLOVER: 'ROLLOVER',
  ADJUSTMENT: 'ADJUSTMENT',
  REVERSAL: 'REVERSAL'
};

/**
 * Menghitung ringkasan pergerakan saldo per bucket
 * Rumus resmi Briefing.md Section 9:
 * Saldo tersedia = Alokasi baru + Rollover + Refund + Transfer masuk - Pengeluaran - Transfer keluar
 *
 * @param {Object} options
 * @param {Array} options.transactions - Transaksi pada periode aktif
 * @param {Record<string, number>} [options.allocations={}] - Alokasi awal periode per bucket
 * @param {Record<string, number>} [options.rollovers={}] - Saldo rollover dari periode sebelumnya
 * @param {Array} [options.transfers=[]] - Transfer antar bucket
 * @param {Array} [options.refunds=[]] - Refund transaksi per bucket
 * @returns {Record<string, { id: string, name: string, label: string, icon: string, color: string, allocation: number, rollover: number, refund: number, transferIn: number, transferOut: number, spent: number, limit: number, balance: number, isOver: boolean, deficit: number, surplus: number, ratio: number }>}
 */
export function calculateBucketLedger({
  transactions = [],
  allocations = {},
  rollovers = {},
  transfers = [],
  refunds = []
} = {}) {
  const buckets = [BUDGET_BUCKETS.NEEDS, BUDGET_BUCKETS.WANTS, BUDGET_BUCKETS.GOALS];
  const summary = {};

  // Baseline proporsional 50/30/20 jika alokasi periode belum diatur
  const defaultBaseAllocation = {
    [BUDGET_BUCKETS.NEEDS]: 72500,
    [BUDGET_BUCKETS.WANTS]: 43500,
    [BUDGET_BUCKETS.GOALS]: 29000
  };

  for (const bId of buckets) {
    const meta = BUCKET_METADATA[bId];
    const alloc = allocations[bId] !== undefined ? Number(allocations[bId]) || 0 : (defaultBaseAllocation[bId] || 0);
    const roll = Number(rollovers[bId]) || 0;

    summary[bId] = {
      id: bId,
      name: meta?.name || bId,
      label: meta?.label || bId,
      icon: meta?.icon || '📁',
      color: meta?.color || 'var(--accent)',
      allocation: alloc,
      rollover: roll,
      refund: 0,
      transferIn: 0,
      transferOut: 0,
      spent: 0,
      limit: Math.max(1, alloc + roll),
      balance: alloc + roll,
      isOver: false,
      deficit: 0,
      surplus: Math.max(0, alloc + roll),
      ratio: 0
    };
  }

  // Akumulasikan transaksi sesuai budget_bucket_id dan entry_type
  for (const tx of transactions) {
    const bId = tx.budget_bucket_id || BUDGET_BUCKETS.WANTS;
    const nominal = Math.abs(Number(tx.nominal)) || 0;
    const targetBucket = summary[bId] ? summary[bId] : summary[BUDGET_BUCKETS.WANTS];

    if (tx.is_refund === true || tx.entry_type === LEDGER_ENTRY_TYPES.REFUND || tx.tipe === 'refund') {
      targetBucket.refund += nominal;
    } else if (tx.entry_type === LEDGER_ENTRY_TYPES.TRANSFER_IN) {
      targetBucket.transferIn += nominal;
    } else if (tx.entry_type === LEDGER_ENTRY_TYPES.TRANSFER_OUT) {
      targetBucket.transferOut += nominal;
    } else if (tx.tipe === 'keluar') {
      targetBucket.spent += nominal;
    } else if (tx.tipe === 'tabung') {
      summary[BUDGET_BUCKETS.GOALS].spent += nominal;
    }
  }

  // Akumulasikan transfer antar bucket jika ada
  for (const tr of transfers) {
    const amt = Math.abs(Number(tr.amount)) || 0;
    if (summary[tr.fromBucketId]) summary[tr.fromBucketId].transferOut += amt;
    if (summary[tr.toBucketId]) summary[tr.toBucketId].transferIn += amt;
  }

  // Akumulasikan refund eksplisit jika ada
  for (const rf of refunds) {
    const amt = Math.abs(Number(rf.amount)) || 0;
    if (summary[rf.bucketId]) summary[rf.bucketId].refund += amt;
  }

  // Hitung saldo akhir sesuai rumus Briefing.md Section 9:
  // Saldo tersedia = Alokasi baru + Rollover + Refund + Transfer masuk - Pengeluaran - Transfer keluar
  for (const bId of buckets) {
    const b = summary[bId];
    b.limit = Math.max(1, b.allocation + b.rollover + b.transferIn - b.transferOut);
    b.balance = (b.allocation + b.rollover + b.refund + b.transferIn) - (b.spent + b.transferOut);
    b.isOver = b.balance < 0;
    b.deficit = b.isOver ? Math.abs(b.balance) : 0;
    b.surplus = !b.isOver ? b.balance : 0;
    b.ratio = b.limit > 0 ? b.spent / b.limit : 0;
  }

  return summary;
}

/**
 * Membuat entri pemindahan anggaran antar bucket (FinMate Briefing.md Section 8 & 12)
 * @param {Object} params
 * @param {string} params.fromBucketId - Bucket asal
 * @param {string} params.toBucketId - Bucket tujuan
 * @param {number} params.amount - Nominal yang dipindahkan
 * @param {string} [params.note=''] - Catatan transfer
 * @returns {{ id: string, fromBucketId: string, toBucketId: string, amount: number, note: string, createdAt: string }}
 */
export function createBucketTransfer({ fromBucketId, toBucketId, amount, note = '' }) {
  const nom = Math.max(0, Math.round(Number(amount)) || 0);
  return {
    id: `tr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    fromBucketId,
    toBucketId,
    amount: nom,
    note: note.slice(0, 60).trim(),
    createdAt: new Date().toISOString()
  };
}

/**
 * Mencatat refund transaksi pengeluaran ke bucket asalnya (FinMate Briefing.md Section 8 & 16)
 * @param {Object} tx - Transaksi pengeluaran asal
 * @param {number} [amount] - Nominal refund
 * @param {string} [note=''] - Catatan refund
 * @returns {Object} payload refund
 */
export function prepareRefundPayload(tx, amount = null, note = '') {
  const origNominal = Number(tx.nominal) || 0;
  const refundAmount = amount !== null ? Math.min(origNominal, Math.max(0, Number(amount))) : origNominal;
  return {
    id: `rf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    original_tx_id: tx.id,
    bucketId: tx.budget_bucket_id || BUDGET_BUCKETS.WANTS,
    amount: refundAmount,
    note: (note || `Refund: ${tx.catatan || 'Pengeluaran'}`).slice(0, 60).trim(),
    is_refund: true,
    entry_type: LEDGER_ENTRY_TYPES.REFUND,
    createdAt: new Date().toISOString()
  };
}

/**
 * Menghasilkan rollover untuk periode berikutnya
 * Saldo positif menjadi surplus pembuka, defisit menjadi saldo negatif pembuka
 * @param {Record<string, { balance: number }>} bucketLedger
 * @returns {Record<string, number>}
 */
export function calculateNextPeriodRollover(bucketLedger) {
  const rollovers = {};
  for (const [bId, data] of Object.entries(bucketLedger || {})) {
    rollovers[bId] = data.balance || 0;
  }
  return rollovers;
}
