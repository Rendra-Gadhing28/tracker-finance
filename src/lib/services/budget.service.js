/**
 * FinMate - Budget Allocation Engine Service
 * Sesuai arsitektur target Briefing.md Phase 3:
 * - Dual Allocation Mode: Per Income Allocation & Period-Based Allocation
 * - Preset 50/30/20, 70/20/10, 60/20/20, dan Custom Allocation
 * - Perhitungan pembulatan deterministik bebas sisa (Largest Remainder Method)
 * - Idempotensi alokasi: mencegah alokasi ganda dan menyimpan snapshot event alokasi
 */

import { BUDGET_BUCKETS, BUCKET_METADATA } from './transaction.service.js';
import { ALLOCATION_STATUS } from './income.service.js';
import { toWIBISOString } from '../week.js';

export const ALLOCATION_PRESETS = [
  {
    id: '50-30-20',
    label: '50 / 30 / 20',
    name: 'Keseimbangan FinMate',
    description: '50% Kebutuhan, 30% Keinginan, 20% Tabungan',
    percentages: {
      [BUDGET_BUCKETS.NEEDS]: 50,
      [BUDGET_BUCKETS.WANTS]: 30,
      [BUDGET_BUCKETS.GOALS]: 20
    }
  },
  {
    id: '70-20-10',
    label: '70 / 20 / 10',
    name: 'Fokus Kebutuhan',
    description: '70% Kebutuhan, 20% Keinginan, 10% Tabungan',
    percentages: {
      [BUDGET_BUCKETS.NEEDS]: 70,
      [BUDGET_BUCKETS.WANTS]: 20,
      [BUDGET_BUCKETS.GOALS]: 10
    }
  },
  {
    id: '60-20-20',
    label: '60 / 20 / 20',
    name: 'Gaya Hidup Terukur',
    description: '60% Kebutuhan, 20% Keinginan, 20% Tabungan',
    percentages: {
      [BUDGET_BUCKETS.NEEDS]: 60,
      [BUDGET_BUCKETS.WANTS]: 20,
      [BUDGET_BUCKETS.GOALS]: 20
    }
  }
];

/**
 * Validasi apakah persentase alokasi berjumlah tepat 100%
 * @param {Record<string, number>} percentages
 * @returns {{ valid: boolean, sum: number, error?: string }}
 */
export function validatePercentages(percentages) {
  if (!percentages || typeof percentages !== 'object') {
    return { valid: false, sum: 0, error: 'Format persentase tidak valid' };
  }

  const buckets = [BUDGET_BUCKETS.NEEDS, BUDGET_BUCKETS.WANTS, BUDGET_BUCKETS.GOALS];
  let sum = 0;

  for (const b of buckets) {
    const val = Number(percentages[b]) || 0;
    if (val < 0) {
      return { valid: false, sum: 0, error: 'Persentase tidak boleh negatif' };
    }
    sum += val;
  }

  const roundedSum = Math.round(sum * 100) / 100;
  if (roundedSum !== 100) {
    return {
      valid: false,
      sum: roundedSum,
      error: `Total persentase harus tepat 100% (saat ini ${roundedSum}%)`
    };
  }

  return { valid: true, sum: roundedSum };
}

/**
 * Menghitung pembagian nominal per bucket secara deterministik
 * Menggunakan Largest Remainder Method sehingga sum(amounts) === totalNominal tanpa sisa 1 rupiah pun.
 *
 * @param {number} totalNominal
 * @param {Record<string, number>} percentages
 * @returns {Record<string, { amount: number, percentage: number, label: string, icon: string }>}
 */
export function calculateBucketAllocation(totalNominal, percentages) {
  const nominal = Math.max(0, Math.round(Number(totalNominal)) || 0);
  const buckets = [BUDGET_BUCKETS.NEEDS, BUDGET_BUCKETS.WANTS, BUDGET_BUCKETS.GOALS];

  if (nominal === 0) {
    const result = {};
    for (const b of buckets) {
      result[b] = {
        amount: 0,
        percentage: Number(percentages[b]) || 0,
        label: BUCKET_METADATA[b]?.label || b,
        icon: BUCKET_METADATA[b]?.icon || '📁'
      };
    }
    return result;
  }

  const floors = buckets.map((bucketId) => {
    const pct = Number(percentages[bucketId]) || 0;
    const exact = (nominal * pct) / 100;
    const integer = Math.floor(exact);
    const remainder = exact - integer;
    return { bucketId, pct, exact, integer, remainder };
  });

  const sumInteger = floors.reduce((acc, f) => acc + f.integer, 0);
  const diff = Math.max(0, nominal - sumInteger);

  // Bagikan sisa rupiah berdasarkan remainder terbesar
  const sorted = [...floors].sort((a, b) => b.remainder - a.remainder);
  const bonusSet = new Set(sorted.slice(0, diff).map((f) => f.bucketId));

  const finalAllocations = {};
  for (const f of floors) {
    const finalAmount = bonusSet.has(f.bucketId) ? f.integer + 1 : f.integer;
    finalAllocations[f.bucketId] = {
      amount: finalAmount,
      percentage: f.pct,
      label: BUCKET_METADATA[f.bucketId]?.label || f.bucketId,
      icon: BUCKET_METADATA[f.bucketId]?.icon || '📁'
    };
  }

  return finalAllocations;
}

/**
 * Mengeksekusi event alokasi:
 * 1. Membuat snapshot event alokasi
 * 2. Mengubah status transaksi pemasukan yang belum dialokasikan menjadi 'allocated' (unallocated_amount = 0)
 * 3. Menghasilkan event log yang idempoten
 *
 * @param {Object} options
 * @param {Array} options.transactions - Daftar seluruh transaksi
 * @param {string} options.methodId - ID preset ('50-30-20' dsb) atau 'custom'
 * @param {Record<string, number>} options.percentages - Nilai persentase per bucket
 * @param {number} options.totalNominal - Total nominal yang dialokasikan
 * @returns {{ event: Object, updatedTransactions: Array, allocationAmounts: Record<string, number> }}
 */
export function executeAllocationEvent({ transactions = [], methodId = '50-30-20', percentages, totalNominal }) {
  const activePercentages = percentages || ALLOCATION_PRESETS.find(p => p.id === methodId)?.percentages || ALLOCATION_PRESETS[0].percentages;
  const allocations = calculateBucketAllocation(totalNominal, activePercentages);
  const amounts = {};
  for (const [k, v] of Object.entries(allocations)) {
    amounts[k] = v.amount;
  }

  const eventId = `alloc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const nowWIB = toWIBISOString(new Date());

  const event = {
    event_id: eventId,
    method_id: methodId,
    percentages: { ...activePercentages },
    allocated_amounts: amounts,
    total_income: totalNominal,
    created_at: nowWIB
  };

  // Cari transaksi 'masuk' yang memiliki unallocated_amount > 0
  const updatedTransactions = transactions.map((tx) => {
    if (tx.tipe === 'masuk') {
      const unallocated = tx.unallocated_amount !== undefined
        ? Number(tx.unallocated_amount)
        : (tx.allocation_status === ALLOCATION_STATUS.ALLOCATED ? 0 : Number(tx.nominal) || 0);

      if (unallocated > 0) {
        return {
          ...tx,
          allocation_status: ALLOCATION_STATUS.ALLOCATED,
          allocated_amount: Number(tx.nominal) || 0,
          unallocated_amount: 0,
          allocation_event_id: eventId
        };
      }
    }
    return tx;
  });

  return {
    event,
    updatedTransactions,
    allocationAmounts: amounts
  };
}
