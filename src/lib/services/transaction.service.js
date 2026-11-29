/**
 * FinMate - Transaction Service
 * Sesuai arsitektur target Briefing.md Phase 1:
 * - Single source of truth untuk validasi transaksi
 * - Standarisasi metadata input (input_method, verification_status, scan_reference)
 * - Resolusi pemetaan Category-to-Bucket (Needs, Wants, Goals)
 * - Menyatukan jalur penyimpanan transaksi manual dan hasil AI Vision
 */

import { toWIBISOString } from '../week.js';
import { prepareIncomePayload } from './income.service.js';

export const BUDGET_BUCKETS = {
  NEEDS: 'needs',
  WANTS: 'wants',
  GOALS: 'goals',
  UNCLASSIFIED: 'unclassified'
};

export const BUCKET_METADATA = {
  [BUDGET_BUCKETS.NEEDS]: {
    id: BUDGET_BUCKETS.NEEDS,
    name: 'Needs',
    label: 'Needs',
    sublabel: 'Kebutuhan pokok',
    icon: '🏠',
    color: 'var(--accent)'
  },
  [BUDGET_BUCKETS.WANTS]: {
    id: BUDGET_BUCKETS.WANTS,
    name: 'Wants',
    label: 'Wants',
    sublabel: 'Keinginan & jajan',
    icon: '✨',
    color: 'var(--warn)'
  },
  [BUDGET_BUCKETS.GOALS]: {
    id: BUDGET_BUCKETS.GOALS,
    name: 'Financial Goals',
    label: 'Goals',
    sublabel: 'Tabungan & investasi',
    icon: '🎯',
    color: 'var(--chart-4)'
  },
  [BUDGET_BUCKETS.UNCLASSIFIED]: {
    id: BUDGET_BUCKETS.UNCLASSIFIED,
    name: 'Unclassified',
    label: 'Lainnya',
    sublabel: 'Belum terpetakan',
    icon: '📁',
    color: 'var(--fg-muted)'
  }
};

/**
 * Pemetaan default FinMate:
 * - Bensin & Pulsa -> Needs
 * - Jajan & Jajanin -> Wants
 * - Nabung -> Goals
 */
export const DEFAULT_CATEGORY_BUCKET_MAP = {
  bensin: BUDGET_BUCKETS.NEEDS,
  pulsa: BUDGET_BUCKETS.NEEDS,
  jajan: BUDGET_BUCKETS.WANTS,
  makan: BUDGET_BUCKETS.WANTS,
  jajanin: BUDGET_BUCKETS.WANTS,
  nabung: BUDGET_BUCKETS.GOALS
};

/**
 * Resolusi bucket default berdasarkan id kategori & tipe transaksi
 * @param {string} categoryId 
 * @param {string} [tipe='keluar']
 * @returns {string} bucketId
 */
export function resolveDefaultBucket(categoryId, tipe = 'keluar') {
  if (tipe === 'tabung') return BUDGET_BUCKETS.GOALS;
  if (!categoryId) return BUDGET_BUCKETS.UNCLASSIFIED;
  
  const mapped = DEFAULT_CATEGORY_BUCKET_MAP[categoryId.toLowerCase()];
  return mapped || BUDGET_BUCKETS.UNCLASSIFIED;
}

/**
 * Validasi payload transaksi sebelum disimpan
 * @param {Object} tx
 * @returns {{ valid: boolean, error?: string }}
 */
export function validateTransaction(tx) {
  if (!tx || typeof tx !== 'object') {
    return { valid: false, error: 'Data transaksi tidak valid' };
  }

  const nominal = Number(tx.nominal);
  if (isNaN(nominal) || nominal <= 0) {
    return { valid: false, error: 'Nominal harus lebih dari Rp 0' };
  }

  if (nominal > 100000000) {
    return { valid: false, error: 'Nominal melebihi batas wajar' };
  }

  if (!tx.kategori_id) {
    return { valid: false, error: 'Kategori wajib dipilih' };
  }

  if (tx.tipe && !['keluar', 'masuk', 'tabung'].includes(tx.tipe)) {
    return { valid: false, error: 'Tipe transaksi tidak valid' };
  }

  return { valid: true };
}

/**
 * Standarisasi dan pengayaan metadata transaksi (manual & scan AI)
 * @param {Object} rawTx
 * @returns {Object} enriched transaction
 */
export function prepareTransaction(rawTx) {
  const nominal = Math.round(Number(rawTx.nominal)) || 0;
  const tipe = rawTx.tipe || 'keluar';
  const kategori_id = String(rawTx.kategori_id || '');
  
  // Resolve default bucket jika belum ditentukan
  const budget_bucket_id = rawTx.budget_bucket_id || resolveDefaultBucket(kategori_id, tipe);

  // Flexible Income Enrichment jika tipe masuk (Briefing.md Phase 2)
  const incomeDetails = tipe === 'masuk' ? prepareIncomePayload({
    nominal,
    source_id: rawTx.source_id,
    source_name: rawTx.source_name,
    income_type: rawTx.income_type,
    allocated_amount: rawTx.allocated_amount
  }) : null;

  return {
    id: String(rawTx.id || ('tx_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7))),
    tipe,
    kategori_id,
    nominal,
    catatan: String(rawTx.catatan || '').slice(0, 60).trim(),
    tanggal: rawTx.tanggal || toWIBISOString(new Date()),
    goal_id: tipe === 'tabung' ? String(rawTx.goal_id || '') : '',
    // Metadata FinMate (Briefing.md Section 13 & 15)
    budget_bucket_id,
    input_method: rawTx.input_method === 'scan' ? 'scan' : 'manual',
    verification_status: rawTx.verification_status || 'verified',
    ...(rawTx.scan_reference ? { scan_reference: String(rawTx.scan_reference) } : {}),
    // Metadata Flexible Income (Briefing.md Section 5)
    ...(incomeDetails ? {
      source_id: incomeDetails.source_id,
      source_name: incomeDetails.source_name,
      income_type: incomeDetails.income_type,
      allocation_status: incomeDetails.allocation_status,
      allocated_amount: incomeDetails.allocated_amount,
      unallocated_amount: incomeDetails.unallocated_amount
    } : {})
  };
}
