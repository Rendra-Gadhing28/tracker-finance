<script>
  import BottomSheet from '$lib/components/BottomSheet.svelte';
  import Button from '$lib/components/Button.svelte';
  import ProgressBar from '$lib/components/ProgressBar.svelte';
  import Icon from '$lib/components/Icon.svelte';
  import { rupiah } from '$lib/format.js';
  import {
    ALLOCATION_PRESETS,
    calculateBucketAllocation,
    validatePercentages
  } from '$lib/services/budget.service.js';
  import { BUDGET_BUCKETS, BUCKET_METADATA } from '$lib/services/transaction.service.js';

  /**
   * @typedef {Object} Props
   * @property {boolean} [open]
   * @property {number} [totalIncome=0]
   * @property {Array} [transactions=[]]
   * @property {(result: { methodId: string, percentages: Record<string, number>, amounts: Record<string, number> }) => void} [onallocate]
   * @property {() => void} [onclose]
   */
  let {
    open = $bindable(false),
    totalIncome = 0,
    transactions = [],
    onallocate = undefined,
    onclose = undefined
  } = $props();

  let activeTab = $state('allocate'); // 'allocate' | 'history'
  let selectedPresetId = $state('50-30-20');
  let customPercentages = $state({
    [BUDGET_BUCKETS.NEEDS]: 50,
    [BUDGET_BUCKETS.WANTS]: 30,
    [BUDGET_BUCKETS.GOALS]: 20
  });

  const activePercentages = $derived.by(() => {
    if (selectedPresetId === 'custom') {
      return customPercentages;
    }
    const preset = ALLOCATION_PRESETS.find((p) => p.id === selectedPresetId);
    return preset?.percentages || ALLOCATION_PRESETS[0].percentages;
  });

  const validation = $derived(validatePercentages(activePercentages));

  const calculatedAllocation = $derived(
    calculateBucketAllocation(totalIncome, activePercentages)
  );

  function handleSelectPreset(id) {
    selectedPresetId = id;
    if (id !== 'custom') {
      const preset = ALLOCATION_PRESETS.find((p) => p.id === id);
      if (preset) {
        customPercentages = { ...preset.percentages };
      }
    }
  }

  function handleApplyAllocation() {
    if (!validation.valid || totalIncome <= 0) return;
    const amounts = {};
    for (const [bId, data] of Object.entries(calculatedAllocation)) {
      amounts[bId] = data.amount;
    }

    onallocate?.({
      methodId: selectedPresetId,
      percentages: { ...activePercentages },
      amounts
    });
    open = false;
  }

  const allocationHistory = $derived.by(() => {
    const list = (transactions || []).filter((tx) =>
      tx.tipe === 'masuk' && (tx.allocation_status === 'allocated' || tx.allocation_event_id)
    );
    return [...list].sort(
      (a, b) => new Date(b.tanggal || 0).getTime() - new Date(a.tanggal || 0).getTime()
    );
  });
</script>

<BottomSheet bind:open title="Alokasi Anggaran" {onclose}>
  <div class="flex flex-col gap-4 p-1">
    <!-- Tab Navigation: Alokasi Baru vs Riwayat Alokasi -->
    <div class="flex rounded-lg bg-[var(--surface)] p-1 border border-[var(--line)]" role="tablist" aria-label="Navigasi Alokasi">
      <button
        type="button"
        class="flex-1 py-2 text-xs font-semibold rounded-md transition-all min-h-[44px] flex items-center justify-center cursor-pointer {activeTab === 'allocate' ? 'bg-[var(--fg)] text-[var(--bg)] shadow-xs' : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'}"
        role="tab"
        aria-selected={activeTab === 'allocate'}
        onclick={() => (activeTab = 'allocate')}
      >
        Alokasi Baru
      </button>
      <button
        type="button"
        class="flex-1 py-2 text-xs font-semibold rounded-md transition-all min-h-[44px] flex items-center justify-center cursor-pointer {activeTab === 'history' ? 'bg-[var(--fg)] text-[var(--bg)] shadow-xs' : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'}"
        role="tab"
        aria-selected={activeTab === 'history'}
        onclick={() => (activeTab = 'history')}
      >
        Riwayat Alokasi {allocationHistory.length > 0 ? `(${allocationHistory.length})` : ''}
      </button>
    </div>

    {#if activeTab === 'allocate'}
      <!-- Total Unallocated Income Banner -->
      <div class="flex flex-col gap-1 p-4 rounded-[var(--r,10px)] bg-[var(--bg)] border border-[var(--line)]">
        <span class="text-xs font-medium uppercase tracking-wider text-[var(--fg-muted)]">
          Pemasukan Siap Dialokasikan
        </span>
        <div class="text-2xl font-bold font-num num tabular-nums text-[var(--accent)] font-display">
          {rupiah(totalIncome)}
        </div>
        <span class="text-xs text-[var(--fg-muted)]">
          Dibagikan ke 3 pos anggaran utama FinMate
        </span>
      </div>

    <!-- Preset Selection Pills -->
    <div class="flex flex-col gap-2">
      <span class="text-xs font-semibold text-[var(--fg)]">
        Pilih Metode Alokasi:
      </span>
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2" role="radiogroup" aria-label="Metode Alokasi">
        {#each ALLOCATION_PRESETS as preset}
          <button
            type="button"
            class="flex flex-col items-center justify-center p-2.5 rounded-[var(--r,10px)] border border-[var(--line)] bg-[var(--bg)] min-h-[48px] cursor-pointer transition-all duration-150 hover:border-[var(--fg-muted)] active:scale-95 focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
            class:border-[var(--accent)]={selectedPresetId === preset.id}
            class:bg-[var(--accent)]={selectedPresetId === preset.id}
            class:text-[var(--on-accent)]={selectedPresetId === preset.id}
            onclick={() => handleSelectPreset(preset.id)}
            role="radio"
            aria-checked={selectedPresetId === preset.id}
          >
            <span class="text-xs font-bold font-num num">{preset.label}</span>
            <span class="text-[10px] opacity-80 truncate">{preset.name}</span>
          </button>
        {/each}

        <!-- Custom Preset Pill -->
        <button
          type="button"
          class="flex flex-col items-center justify-center p-2.5 rounded-[var(--r,10px)] border border-[var(--line)] bg-[var(--bg)] min-h-[48px] cursor-pointer transition-all duration-150 hover:border-[var(--fg-muted)] active:scale-95 focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
          class:border-[var(--accent)]={selectedPresetId === 'custom'}
          class:bg-[var(--accent)]={selectedPresetId === 'custom'}
          class:text-[var(--on-accent)]={selectedPresetId === 'custom'}
          onclick={() => handleSelectPreset('custom')}
          role="radio"
          aria-checked={selectedPresetId === 'custom'}
        >
          <span class="text-xs font-bold">Kustom</span>
          <span class="text-[10px] opacity-80">Persentase Bebas</span>
        </button>
      </div>
    </div>

    <!-- Custom Percentage Adjuster (if custom) -->
    {#if selectedPresetId === 'custom'}
      <div class="flex flex-col gap-2.5 p-3 rounded-[var(--r,10px)] bg-[var(--bg)] border border-[var(--line)]">
        <div class="flex items-center justify-between text-xs">
          <span class="font-semibold text-[var(--fg)]">Atur Persentase Tiap Pos:</span>
          <span
            class="font-mono font-bold"
            class:text-[var(--accent)]={validation.valid}
            class:text-[var(--expense)]={!validation.valid}
          >
            Total: {validation.sum}% {validation.valid ? '✓ Pas' : '(Harus 100%)'}
          </span>
        </div>

        {#each [BUDGET_BUCKETS.NEEDS, BUDGET_BUCKETS.WANTS, BUDGET_BUCKETS.GOALS] as bId}
          {@const bMeta = BUCKET_METADATA[bId]}
          <div class="flex items-center justify-between gap-3 text-xs">
            <span class="flex items-center gap-1.5 font-medium text-[var(--fg)] w-28">
              <Icon name={bMeta.icon} size={15} class="shrink-0 text-[var(--fg-muted)]" />
              <span>{bMeta.name}</span>
            </span>
            <input
              type="range"
              min="0"
              max="100"
              step="5"
              class="flex-1 accent-[var(--accent)] cursor-pointer"
              bind:value={customPercentages[bId]}
            />
            <span class="font-mono font-bold text-right w-12 text-[var(--fg)]">
              {customPercentages[bId]}%
            </span>
          </div>
        {/each}
      </div>
    {/if}

    <!-- Calculated Preview per Bucket -->
    <div class="flex flex-col gap-2 pt-1">
      <span class="text-xs font-semibold text-[var(--fg)]">
        Rincian Hasil Alokasi:
      </span>
      <div class="flex flex-col gap-2">
        {#each [BUDGET_BUCKETS.NEEDS, BUDGET_BUCKETS.WANTS, BUDGET_BUCKETS.GOALS] as bId}
          {@const alloc = calculatedAllocation[bId]}
          {@const bMeta = BUCKET_METADATA[bId]}
          <div class="flex flex-col gap-1 p-3 rounded-[var(--r,10px)] bg-[var(--bg-raised)] border border-[var(--line)]">
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-2">
                <Icon name={alloc.icon} size={17} class="shrink-0 text-[var(--fg-muted)]" />
                <span class="text-sm font-semibold text-[var(--fg)]">{alloc.label}</span>
                <span class="text-xs text-[var(--fg-muted)]">({alloc.percentage}%)</span>
              </div>
              <span class="text-sm font-bold font-num num tabular-nums text-[var(--fg)]">
                {rupiah(alloc.amount)}
              </span>
            </div>
            <ProgressBar value={alloc.percentage / 100} color={bMeta.color} height={4} />
          </div>
        {/each}
      </div>
    </div>

    <!-- Action Button -->
    <div class="pt-2">
      <Button
        variant="primary"
        full
        size="lg"
        disabled={!validation.valid || totalIncome <= 0}
        onclick={handleApplyAllocation}
      >
        Terapkan Alokasi Anggaran
      </Button>
    </div>
    {:else}
      <!-- ALLOCATION HISTORY LIST -->
      {#if allocationHistory.length === 0}
        <div class="flex flex-col items-center justify-center p-8 text-center rounded-[var(--r,10px)] bg-[var(--bg)] border border-[var(--line)]">
          <Icon name="clipboard" size={32} class="mb-2 text-[var(--fg-muted)]" />
          <p class="text-sm font-semibold text-[var(--fg)] mb-1">Belum Ada Riwayat Alokasi</p>
          <p class="text-xs text-[var(--fg-muted)] mb-4">
            Pemasukan yang Anda alokasikan ke pos anggaran akan tercatat rapi di sini.
          </p>
          {#if totalIncome > 0}
            <Button variant="secondary" size="sm" onclick={() => (activeTab = 'allocate')}>
              Alokasikan Sekarang ({rupiah(totalIncome)})
            </Button>
          {/if}
        </div>
      {:else}
        <div class="flex flex-col gap-2.5 max-h-[380px] overflow-y-auto pr-0.5">
          {#each allocationHistory as item (item.id || item.event_id || Math.random())}
            {@const nom = Number(item.nominal) || 0}
            <div class="flex flex-col gap-2 p-3.5 rounded-[var(--r,10px)] bg-[var(--bg-raised)] border border-[var(--line)]">
              <div class="flex items-center justify-between">
                <div class="flex items-center gap-2">
                  <span class="text-xs font-bold px-2 py-0.5 rounded-full bg-[var(--track)] text-[var(--fg)] border border-[var(--line)]">
                    {item.source_name || item.catatan || 'Pemasukan'}
                  </span>
                  <span class="text-[11px] text-[var(--fg-muted)]">
                    {item.tanggal ? new Date(item.tanggal).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : ''}
                  </span>
                </div>
                <span class="text-sm font-bold font-num num tabular-nums text-[var(--accent)] font-display">
                  +{rupiah(nom)}
                </span>
              </div>

              <!-- Pos distribution chips -->
              <div class="grid grid-cols-3 gap-1.5 pt-1 border-t border-[var(--line)] text-[11px]">
                <div class="flex flex-col items-center p-1 rounded bg-[var(--bg)]">
                  <span class="inline-flex items-center gap-1 text-[10px] text-[var(--fg-muted)]">
                    <Icon name="home" size={11} /> Needs (50%)
                  </span>
                  <span class="font-semibold tabular-nums text-[var(--fg)]">{rupiah(Math.round(nom * 0.5))}</span>
                </div>
                <div class="flex flex-col items-center p-1 rounded bg-[var(--bg)]">
                  <span class="inline-flex items-center gap-1 text-[10px] text-[var(--fg-muted)]">
                    <Icon name="sparkles" size={11} /> Wants (30%)
                  </span>
                  <span class="font-semibold tabular-nums text-[var(--fg)]">{rupiah(Math.round(nom * 0.3))}</span>
                </div>
                <div class="flex flex-col items-center p-1 rounded bg-[var(--bg)]">
                  <span class="inline-flex items-center gap-1 text-[10px] text-[var(--fg-muted)]">
                    <Icon name="target" size={11} /> Goals (20%)
                  </span>
                  <span class="font-semibold tabular-nums text-[var(--fg)]">{rupiah(Math.round(nom * 0.2))}</span>
                </div>
              </div>
            </div>
          {/each}
        </div>
      {/if}
    {/if}
  </div>
</BottomSheet>
