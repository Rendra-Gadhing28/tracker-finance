/**
 * FinMate - Flexible Income Service
 * Sesuai arsitektur target Briefing.md Phase 2:
 * - Mendukung pola Regular Income, Flexible Income, dan Mixed Income
 * - Pencatatan sumber pemasukan aktual
 * - Pelacakan status alokasi (unallocated, allocated, partial)
 * - Mencegah duplikasi alokasi pemasukan pada Phase 3 Allocation Engine
 */

export const INCOME_TYPES = {
  REGULAR: 'regular',
  FLEXIBLE: 'flexible'
};

export const ALLOCATION_STATUS = {
  UNALLOCATED: 'unallocated',
  ALLOCATED: 'allocated',
  PARTIAL: 'partial'
};

export const DEFAULT_INCOME_SOURCES = [
  {
    id: 'gaji',
    name: 'Gaji / Uang Saku',
    type: INCOME_TYPES.REGULAR,
    icon: '💼',
    description: 'Pemasukan rutin berkala'
  },
  {
    id: 'freelance',
    name: 'Freelance',
    type: INCOME_TYPES.FLEXIBLE,
    icon: '💻',
    description: 'Proyek lepas atau jasa'
  },
  {
    id: 'proyek',
    name: 'Proyek / Komisi',
    type: INCOME_TYPES.FLEXIBLE,
    icon: '📈',
    description: 'Komisi penjualan / bagi hasil'
  },
  {
    id: 'bonus',
    name: 'Bonus / Hadiah',
    type: INCOME_TYPES.FLEXIBLE,
    icon: '🎁',
    description: 'Bonus kerja, THR, atau hadiah'
  }
];

/**
 * Validasi dan standarisasi entitas pemasukan
 * @param {Object} input
 * @returns {Object} Enriched income record
 */
export function prepareIncomePayload(input) {
  const nominal = Math.max(0, Math.round(Number(input.nominal)) || 0);
  const sourceId = input.source_id || 'gaji';
  const matchingPreset = DEFAULT_INCOME_SOURCES.find((s) => s.id === sourceId);
  
  const source_name = input.source_name || matchingPreset?.name || 'Pemasukan';
  const income_type = input.income_type || matchingPreset?.type || INCOME_TYPES.REGULAR;
  const allocated_amount = Math.min(nominal, Math.max(0, Math.round(Number(input.allocated_amount)) || 0));
  const unallocated_amount = Math.max(0, nominal - allocated_amount);

  let allocation_status = ALLOCATION_STATUS.UNALLOCATED;
  if (allocated_amount >= nominal && nominal > 0) {
    allocation_status = ALLOCATION_STATUS.ALLOCATED;
  } else if (allocated_amount > 0) {
    allocation_status = ALLOCATION_STATUS.PARTIAL;
  }

  return {
    source_id: sourceId,
    source_name,
    income_type,
    nominal,
    allocation_status,
    allocated_amount,
    unallocated_amount
  };
}

/**
 * Menghitung ringkasan pemasukan aktual yang belum dialokasikan
 * @param {Array} transactions 
 * @returns {{ totalIncome: number, unallocatedIncome: number, countUnallocated: number }}
 */
export function calculateIncomeSummary(transactions = []) {
  let totalIncome = 0;
  let unallocatedIncome = 0;
  let countUnallocated = 0;

  for (const tx of transactions) {
    if (tx.tipe === 'masuk') {
      const nominal = Number(tx.nominal) || 0;
      totalIncome += nominal;
      
      const unallocated = tx.unallocated_amount !== undefined 
        ? Number(tx.unallocated_amount) 
        : (tx.allocation_status === ALLOCATION_STATUS.ALLOCATED ? 0 : nominal);
      
      if (unallocated > 0) {
        unallocatedIncome += unallocated;
        countUnallocated += 1;
      }
    }
  }

  const allocatedIncome = Math.max(0, totalIncome - unallocatedIncome);

  return {
    totalIncome,
    unallocatedIncome,
    allocatedIncome,
    countUnallocated,
    hasUnallocated: unallocatedIncome > 0
  };
}
