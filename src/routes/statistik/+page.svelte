<script>
  import { getContext, onMount } from 'svelte';
  import { slide, fade } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import Card from '$lib/components/Card.svelte';
  import DonutChart from '$lib/components/DonutChart.svelte';
  import Icon from '$lib/components/Icon.svelte';
  import MonthlyRecapSheet from '$lib/components/MonthlyRecapSheet.svelte';
  import { formatRp } from '$lib/money.js';
  import { getWIBParts } from '$lib/week.js';
  import { calculateStats, INDO_DAYS, INDO_MONTHS } from '$lib/stats.js';
  import { floatView } from '$lib/actions/floatView.js';
  import { shouldTriggerMonthlyRecap, getMonthlyRecapKey } from '$lib/recap.js';
  import { resolveDefaultBucket } from '$lib/services/transaction.service.js';
  import {
    transactions,
    budgets,
    settings
  } from '$lib/stores/index.js';

  const txManager = getContext('txManager');

  const INDO_MONTHS_FULL = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];

  let viewType = $state('kategori'); // 'kategori' | 'buckets'
  let period = $state('minggu'); // 'minggu' | 'bulan'
  let mode = $state('terpakai'); // 'terpakai' | 'rencana'
  let weekOffset = $state(0);
  let monthOffset = $state(0);

  let selectedSliceId = $state(null);
  let unfoldedCatId = $state(null);
  let showAllTx = $state(false);
  let activeBarTooltip = $state(null);
  let showMonthlyRecap = $state(false);

  onMount(() => {
    try {
      const lastSeen = localStorage.getItem('last_seen_recap');
      if (shouldTriggerMonthlyRecap(lastSeen)) {
        showMonthlyRecap = true;
        localStorage.setItem('last_seen_recap', getMonthlyRecapKey());
      }
    } catch (e) {
      // localStorage may fail in restricted sandboxes
    }
  });

  const isCurrentPeriod = $derived(
    period === 'minggu' ? weekOffset === 0 : monthOffset === 0
  );

  // Ambang Batas Jatah Rata-rata Statistik: hitung A dari kategori 'keluar' (default 116.000)
  const weeklyA = $derived.by(() => {
    const keluarCats = ($budgets || []).filter((b) => b.tipe === 'keluar');
    return keluarCats.length > 0
      ? keluarCats.reduce((sum, b) => sum + (Number(b.limit_mingguan) || 0), 0)
      : 116000;
  });

  // Compute stats
  const stats = $derived.by(() => {
    return calculateStats({
      transactions: $transactions,
      budgets: $budgets,
      period,
      mode,
      viewType,
      weekOffset,
      monthOffset,
      startDayOfWeek: $settings?.awal_minggu ?? 1,
      weeklyAllowance: weeklyA,
      now: new Date()
    });
  });

  // Period label: e.g. "12–18 Okt 2026" or "Oktober 2026"
  const periodLabel = $derived.by(() => {
    const startP = getWIBParts(stats.range.start);
    const endP = getWIBParts(new Date(stats.range.end.getTime() - 1000));

    if (period === 'minggu') {
      if (startP.month === endP.month) {
        return `${startP.date}–${endP.date} ${INDO_MONTHS[startP.month]} ${startP.year}`;
      }
      return `${startP.date} ${INDO_MONTHS[startP.month]} – ${endP.date} ${INDO_MONTHS[endP.month]} ${endP.year}`;
    }

    return `${INDO_MONTHS_FULL[startP.month]} ${startP.year}`;
  });

  function handlePrevPeriod() {
    if (period === 'minggu') {
      weekOffset -= 1;
    } else {
      monthOffset -= 1;
    }
    selectedSliceId = null;
    unfoldedCatId = null;
    showAllTx = false;
    activeBarTooltip = null;
  }

  function handleNextPeriod() {
    if (isCurrentPeriod) return;
    if (period === 'minggu') {
      weekOffset += 1;
    } else {
      monthOffset += 1;
    }
    selectedSliceId = null;
    unfoldedCatId = null;
    showAllTx = false;
    activeBarTooltip = null;
  }

  function handleCategoryRowClick(cat) {
    if (selectedSliceId === cat.id) {
      selectedSliceId = null;
      unfoldedCatId = null;
      showAllTx = false;
    } else {
      selectedSliceId = cat.id;
      unfoldedCatId = cat.id;
      showAllTx = false;
    }
  }

  // Get transactions for unfolded category/bucket in period, sorted largest nominal first
  const unfoldedTransactions = $derived.by(() => {
    if (!unfoldedCatId) return [];
    const startMs = stats.range.start.getTime();
    const endMs = stats.range.end.getTime();
    const knownCatIds = new Set(($budgets || []).map((b) => b.id));

    return ($transactions || [])
      .filter((t) => {
        const d = new Date(t.tanggal).getTime();
        let matches = false;
        if (viewType === 'buckets') {
          const bId = t.budget_bucket_id || resolveDefaultBucket(t.kategori_id, t.tipe);
          matches = bId === unfoldedCatId;
        } else {
          matches =
            unfoldedCatId === 'lainnya'
              ? (!t.kategori_id || !knownCatIds.has(t.kategori_id) || t.kategori_id === 'lainnya')
              : t.kategori_id === unfoldedCatId;
        }

        return (
          d >= startMs &&
          d < endMs &&
          matches &&
          (t.tipe === 'keluar' || t.tipe === 'tabung')
        );
      })
      .sort((a, b) => (Number(b.nominal) || 0) - (Number(a.nominal) || 0));
  });

  // Calculate maximum value for daily bars scale
  const maxBarValue = $derived.by(() => {
    const maxVal = Math.max(...stats.dailyBars.map((b) => b.value), 1);
    const threshold = stats.dailySpending?.averageBudget || stats.dailyBars?.[0]?.threshold || 1;
    return Math.max(maxVal, threshold * 1.25);
  });
</script>

<svelte:head>
  <title>Statistik · Neko Dompet</title>
</svelte:head>

<div class="stats-page">
  <!-- 1. Period & Mode Controls -->
  <div class="controls-card glass-panel float-item" use:floatView>
    <!-- View Type Segmented [ Kategori ] [ Pos Utama ] -->
    <div class="segmented-control" role="tablist" aria-label="Tampilan Analisis">
      <button
        type="button"
        class="seg-btn interactive-tap {viewType === 'kategori' ? 'active' : ''}"
        onclick={() => { viewType = 'kategori'; selectedSliceId = null; unfoldedCatId = null; }}
      >
        Kategori
      </button>
      <button
        type="button"
        class="seg-btn interactive-tap {viewType === 'buckets' ? 'active' : ''}"
        onclick={() => { viewType = 'buckets'; selectedSliceId = null; unfoldedCatId = null; }}
      >
        Pos Utama (3 Bucket)
      </button>
    </div>

    <!-- Period Segmented [ Minggu ] [ Bulan ] -->
    <div class="segmented-control" role="tablist">
      <button
        type="button"
        class="seg-btn interactive-tap {period === 'minggu' ? 'active' : ''}"
        onclick={() => { period = 'minggu'; weekOffset = 0; selectedSliceId = null; }}
      >
        Minggu
      </button>
      <button
        type="button"
        class="seg-btn interactive-tap {period === 'bulan' ? 'active' : ''}"
        onclick={() => { period = 'bulan'; monthOffset = 0; selectedSliceId = null; }}
      >
        Bulan
      </button>
    </div>

    <!-- Period Navigator ‹ Label › -->
    <div class="period-navigator">
      <button
        type="button"
        class="period-nav-arrow interactive-tap"
        onclick={handlePrevPeriod}
        aria-label="Periode sebelumnya"
      >
        ‹
      </button>
      <div class="period-title-wrap">
        {#key periodLabel}
          <span class="period-title font-num" in:fade={{ duration: 220, easing: cubicOut }}>
            {periodLabel}
          </span>
        {/key}
      </div>
      <button
        type="button"
        class="period-nav-arrow interactive-tap"
        disabled={isCurrentPeriod}
        onclick={handleNextPeriod}
        aria-label="Periode berikutnya"
      >
        ›
      </button>
    </div>

    <!-- Mode Segmented [ Terpakai ] [ Rencana ] -->
    <div class="mode-control-row">
      <div class="segmented-control mode-seg" role="tablist">
        <button
          type="button"
          class="seg-btn interactive-tap {mode === 'terpakai' ? 'active' : ''}"
          onclick={() => (mode = 'terpakai')}
        >
          Terpakai
        </button>
        <button
          type="button"
          class="seg-btn interactive-tap {mode === 'rencana' ? 'active' : ''}"
          onclick={() => (mode = 'rencana')}
        >
          Rencana
        </button>
      </div>
    </div>

    <!-- Tombol Rekap Bulanan -->
    <div class="recap-btn-row">
      <button
        type="button"
        class="recap-trigger-btn interactive-tap"
        onclick={() => (showMonthlyRecap = true)}
      >
        <Icon name="calendar" size={15} />
        <span>Rekap Bulanan</span>
      </button>
    </div>
  </div>

  <!-- 2. Donut Chart Section (PRD 19.4) -->
  <div class="float-item" use:floatView>
    <Card variant="neutral" class="donut-card">
      <DonutChart
        slices={stats.slices}
        totalAmount={stats.totalAmount}
        {mode}
        periodKey={`${period}_${weekOffset}_${monthOffset}`}
        bind:selectedSliceId
      />
    </Card>
  </div>

  <!-- 3. Insights (PRD 19.7) -->
  {#if stats.insights.length > 0}
    <div class="insights-box float-item" use:floatView>
      {#each stats.insights as insight}
        <div class="insight-row">
          <Icon name="sparkles" size={15} class="insight-sparkle" aria-hidden="true" />
          <span class="insight-text">{insight}</span>
        </div>
      {/each}
    </div>
  {/if}

  <!-- 4. Category Breakdown List (PRD 19.5 & FinMate Phase 5) -->
  <section class="breakdown-section float-item" use:floatView aria-label={viewType === 'buckets' ? 'Rincian Pos Utama' : 'Rincian Kategori'}>
    <h3 class="section-title">
      {viewType === 'buckets' ? 'Rincian Pos Utama (Budget vs Actual)' : 'Rincian Kategori'}
    </h3>
    <div class="category-breakdown-list">
      {#each stats.categoryList as cat, i}
        {@const isZero = cat.nominal === 0}
        {@const isSelected = selectedSliceId === cat.id}

        <div class="cat-breakdown-wrapper animate-stagger float-item" style="--i: {i}" use:floatView>
          <Card
            variant={cat.warna || 'jajan'}
            interactive
            class="cat-row-card {isZero ? 'zero-nominal' : ''} {isSelected ? 'selected-row' : ''}"
            onclick={() => handleCategoryRowClick(cat)}
          >
            <div class="cat-row-top">
              <div class="cat-identity">
                <span class="cat-icon"><Icon name={cat.ikon} size={18} /></span>
                <div class="cat-names">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="cat-name">{cat.nama}</span>
                    {#if cat.sublabel}
                      <span class="text-[11px] text-[var(--fg-muted)] font-normal">· {cat.sublabel}</span>
                    {/if}
                  </div>
                  {#if mode === 'terpakai' && !isZero}
                    <span class="selisih-label {cat.selisihType}">
                      {cat.selisihText}
                    </span>
                  {/if}
                </div>
              </div>

              <div class="cat-figures tabular-nums">
                <span class="cat-amount">{formatRp(cat.nominal)}</span>
                <span class="cat-pct">{Math.round(cat.persen)}%</span>
              </div>
            </div>

            <!-- Relative bar -->
            <div class="cat-bar-track">
              <div
                class="cat-bar-fill"
                style="width: {cat.barPercent}%; background-color: {cat.borderHex || 'var(--accent)'};"
              ></div>
            </div>
          </Card>

          <!-- Unfolded Top Transactions (PRD 19.5) -->
          {#if unfoldedCatId === cat.id && unfoldedTransactions.length > 0}
            {@const displayedTxs = showAllTx ? unfoldedTransactions : unfoldedTransactions.slice(0, 3)}
            <div
              class="unfolded-txs-container"
              transition:slide={{ duration: 260, easing: cubicOut }}
            >
              <span class="unfolded-header">Transaksi terbesar:</span>
              <div class="unfolded-items">
                {#each displayedTxs as tx}
                  <div
                    class="unfolded-item"
                    role="button"
                    tabindex="0"
                    onclick={() => txManager?.openEdit?.(tx)}
                    onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && txManager?.openEdit?.(tx)}
                  >
                    <span class="tx-note">{tx.catatan || cat.nama}</span>
                    <span class="tx-val tabular-nums">−{formatRp(tx.nominal)}</span>
                  </div>
                {/each}
              </div>

              {#if unfoldedTransactions.length > 3}
                <button
                  type="button"
                  class="btn-see-all interactive-tap"
                  onclick={() => (showAllTx = !showAllTx)}
                >
                  {showAllTx ? 'Tutup' : `Lihat semua (${unfoldedTransactions.length})`}
                </button>
              {/if}
            </div>
          {/if}
        </div>
      {/each}
    </div>
  </section>

  <!-- 5. Daily Spending Bars (PRD 19.6) -->
  <section class="daily-bars-section float-item" use:floatView aria-label="Pengeluaran per Hari">
    <div class="daily-bars-header">
      <h3 class="section-title">
        {period === 'minggu' ? 'Pengeluaran per hari' : 'Pengeluaran per minggu'}
      </h3>
      <span class="average-hint">
        ┄ rata-rata {formatRp(stats.dailySpending?.averageBudget || stats.dailyBars?.[0]?.threshold || 0)}
      </span>
    </div>

    <Card variant="neutral" class="daily-bars-card">
      <div class="bars-container">
        <!-- Average threshold dashed line -->
        {#if (stats.dailySpending?.averageBudget || stats.dailyBars?.[0]?.threshold)}
          {@const thresholdVal = stats.dailySpending?.averageBudget || stats.dailyBars?.[0]?.threshold}
          {@const thresholdPct = Math.round((thresholdVal / maxBarValue) * 100)}
          <div
            class="threshold-line"
            style="bottom: {thresholdPct}%"
            aria-hidden="true"
          ></div>
        {/if}

        <!-- Bars -->
        {#each stats.dailyBars as bar, bIdx}
          {@const heightPct = Math.min(100, Math.round((bar.value / maxBarValue) * 100))}
          <div
            class="bar-column {bar.isFuture ? 'future' : ''}"
            style="--bar-i: {bIdx};"
            onclick={() => (activeBarTooltip = activeBarTooltip === bar.label ? null : bar.label)}
            role="button"
            tabindex="0"
            onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && (activeBarTooltip = bar.label)}
            aria-label="{bar.label}: {formatRp(bar.value)}"
          >
            {#if activeBarTooltip === bar.label}
              <div class="bar-tooltip tabular-nums" transition:fade={{ duration: 160, easing: cubicOut }}>
                {formatRp(bar.value)}
              </div>
            {/if}

            <div class="bar-pillar-wrap">
              {#key `${period}_${weekOffset}_${monthOffset}`}
                <div
                  class="bar-pillar {(bar.isOver || bar.isOverBudget) ? 'over' : ''}"
                  style="height: {heightPct}%; --bar-i: {bIdx};"
                ></div>
              {/key}
            </div>

            <span class="bar-label">{bar.shortLabel || bar.label}</span>
          </div>
        {/each}
      </div>
    </Card>
  </section>
</div>

<MonthlyRecapSheet
  bind:open={showMonthlyRecap}
  transactions={$transactions}
  categories={$budgets}
/>

<style>
  .stats-page {
    display: flex;
    flex-direction: column;
    gap: 14px;
    width: 100%;
    box-sizing: border-box;
  }

  /* 1. Controls Card */
  .controls-card {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 14px 16px;
    border-radius: 22px;
  }

  .segmented-control {
    display: flex;
    background: var(--bg);
    border: 1px solid var(--line);
    border-radius: var(--r, 10px);
    padding: 3px;
    gap: 4px;
  }

  .mode-seg {
    width: 100%;
  }

  .seg-btn {
    flex: 1;
    min-height: 38px;
    border: none;
    background: transparent;
    border-radius: var(--r-bar, 4px);
    font-size: 13px;
    font-weight: 600;
    color: var(--fg-muted);
    cursor: pointer;
    transition: background-color 200ms cubic-bezier(0.2, 0.9, 0.3, 1),
                color 200ms cubic-bezier(0.2, 0.9, 0.3, 1),
                transform 150ms ease,
                border-color 200ms ease;
  }

  .seg-btn:active {
    transform: scale(0.97);
  }

  .seg-btn.active {
    background: var(--fg);
    color: var(--bg);
    border: 1px solid var(--fg);
    box-shadow: none;
  }

  .period-navigator {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 2px 4px;
  }

  .period-title-wrap {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 24px;
    text-align: center;
  }

  .period-nav-arrow {
    position: relative;
    border: none;
    background: var(--bg-raised);
    border: 1px solid var(--line);
    font-size: 22px;
    line-height: 1;
    color: var(--fg);
    cursor: pointer;
    width: 36px;
    height: 36px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 50%;
    transition: background-color 180ms ease,
                border-color 180ms ease,
                transform 150ms cubic-bezier(0.2, 0.9, 0.3, 1),
                opacity 150ms ease;
  }

  .period-nav-arrow::before {
    content: '';
    position: absolute;
    inset: -4px;
  }

  @media (hover: hover) {
    .period-nav-arrow:hover:not(:disabled) {
      background: var(--line);
      border-color: var(--line);
      transform: scale(1.08);
    }
  }

  .period-nav-arrow:active:not(:disabled) {
    transform: scale(0.92);
  }

  .period-nav-arrow:disabled {
    opacity: 0.2;
    cursor: not-allowed;
    border-color: transparent;
  }

  .period-title {
    font-size: 15px;
    font-weight: 700;
    color: var(--fg);
    display: inline-block;
  }

  .recap-btn-row {
    display: flex;
    justify-content: center;
    padding-top: 2px;
  }

  .recap-trigger-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    width: 100%;
    min-height: 38px;
    padding: 6px 14px;
    border-radius: var(--r-bar, 4px);
    border: 1px solid var(--line);
    background: var(--bg);
    color: var(--fg);
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    transition: background-color 180ms ease,
                border-color 180ms ease,
                color 180ms ease,
                transform 150ms ease;
  }

  @media (hover: hover) {
    .recap-trigger-btn:hover {
      background: var(--bg-raised);
      border-color: var(--accent);
      color: var(--accent);
      transform: translateY(-1px);
    }
  }

  .recap-trigger-btn:active {
    transform: scale(0.98);
  }

  /* 2. Donut Card */
  .donut-card {
    display: flex;
    justify-content: center;
    padding: 14px 10px;
    border-radius: var(--r, 10px);
    transition: border-color 200ms ease, box-shadow 200ms ease;
  }

  /* 3. Insights Box */
  .insights-box {
    display: flex;
    flex-direction: column;
    gap: 8px;
    background: var(--bg-raised);
    border: 1px solid var(--line);
    border-radius: var(--r, 10px);
    padding: 12px 16px;
    box-shadow: none;
    transition: transform 220ms cubic-bezier(0.2, 0.9, 0.3, 1),
                box-shadow 220ms cubic-bezier(0.2, 0.9, 0.3, 1);
  }

  @media (hover: hover) {
    .insights-box:hover {
      transform: translateY(-1px);
      box-shadow: 0 4px 14px -2px rgba(0, 0, 0, 0.05);
    }
  }

  .insight-row {
    display: flex;
    align-items: baseline;
    gap: 8px;
  }

  .insight-sparkle {
    color: var(--accent);
    font-size: 14px;
    text-shadow: none;
    display: inline-block;
    animation: sparkleBreathing 3s ease-in-out infinite;
  }

  @keyframes sparkleBreathing {
    0%, 100% {
      transform: scale(1);
      opacity: 0.85;
    }
    50% {
      transform: scale(1.22);
      opacity: 1;
    }
  }

  .insight-text {
    font-size: 13px;
    font-weight: 500;
    color: var(--fg);
    line-height: 1.45;
  }

  /* 4. Category Breakdown List */
  .breakdown-section {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .section-title {
    font-family: var(--font-display);
    font-size: 15px;
    font-weight: 700;
    color: var(--fg);
    padding-left: 2px;
    margin: 0;
  }

  .category-breakdown-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .cat-breakdown-wrapper {
    display: flex;
    flex-direction: column;
  }

  .cat-row-card {
    display: flex;
    flex-direction: column;
    gap: 8px;
    transition: transform 220ms cubic-bezier(0.2, 0.9, 0.3, 1),
                box-shadow 220ms cubic-bezier(0.2, 0.9, 0.3, 1),
                border-color 180ms ease,
                opacity 180ms ease;
  }

  @media (hover: hover) {
    .cat-row-card:hover {
      transform: translateY(-2px);
      box-shadow: 0 4px 16px -2px rgba(0, 0, 0, 0.08);
    }
  }

  .cat-row-card:active {
    transform: scale(0.985);
  }

  .cat-row-card.zero-nominal {
    opacity: 0.45;
  }

  .cat-row-card.selected-row {
    border-color: var(--accent);
    box-shadow: 0 0 0 1px var(--accent);
  }

  .cat-row-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .cat-identity {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .cat-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    font-size: 18px;
    color: var(--fg);
    transition: transform 180ms ease;
  }

  .cat-breakdown-wrapper:hover .cat-icon {
    transform: scale(1.08);
  }

  .cat-names {
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .cat-name {
    font-size: 14px;
    font-weight: 600;
    color: var(--fg);
  }

  .selisih-label {
    font-size: 11px;
    font-weight: 600;
    transition: color 200ms ease;
  }

  .selisih-label.hemat {
    color: var(--accent);
  }

  .selisih-label.lewat {
    color: var(--expense);
  }

  .selisih-label.pas {
    color: var(--fg-muted);
  }

  .cat-figures {
    display: flex;
    align-items: baseline;
    gap: 6px;
  }

  .cat-amount {
    font-size: 14px;
    font-weight: 600;
    color: var(--fg);
    letter-spacing: -0.01em;
  }

  .cat-pct {
    font-size: 12px;
    font-weight: 600;
    color: var(--fg-muted);
  }

  .cat-bar-track {
    width: 100%;
    height: 8px;
    background-color: var(--track);
    border-radius: var(--r-bar, 4px);
    overflow: hidden;
  }

  .cat-bar-fill {
    height: 100%;
    border-radius: var(--r-bar, 4px);
    transition: width 550ms cubic-bezier(0.16, 1, 0.3, 1), background-color 300ms ease;
    will-change: width;
  }

  /* Unfolded transactions */
  .unfolded-txs-container {
    background: var(--bg-raised);
    border: 1px solid var(--line);
    border-top: none;
    border-bottom-left-radius: var(--r, 10px);
    border-bottom-right-radius: var(--r, 10px);
    padding: 10px 14px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-top: -6px;
    overflow: hidden;
  }

  .unfolded-header {
    font-size: 11px;
    font-weight: 600;
    color: var(--fg-muted);
  }

  .unfolded-items {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .unfolded-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 12px;
    padding: 6px 10px;
    border-radius: var(--r-bar, 4px);
    background-color: transparent;
    border: 1px solid transparent;
    cursor: pointer;
    transition: background-color 140ms ease,
                border-color 140ms ease,
                transform 140ms ease;
  }

  @media (hover: hover) {
    .unfolded-item:hover {
      background-color: var(--line);
      border-color: var(--line);
      transform: translateX(3px);
    }
  }

  .unfolded-item:active {
    transform: scale(0.98);
  }

  .tx-note {
    color: var(--fg);
    font-weight: 500;
  }

  .tx-val {
    color: var(--fg);
    font-weight: 600;
  }

  .btn-see-all {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: transparent;
    border: 1px solid var(--line);
    padding: 6px 14px;
    font-family: inherit;
    font-size: 12px;
    font-weight: 600;
    color: var(--accent);
    cursor: pointer;
    border-radius: var(--r, 10px);
    margin-top: 4px;
    align-self: center;
    transition: background-color 140ms ease,
                border-color 140ms ease,
                opacity 120ms ease,
                transform 140ms ease;
  }

  @media (hover: hover) {
    .btn-see-all:hover {
      background: var(--line);
      border-color: var(--line);
      transform: translateY(-1px);
    }
  }

  .btn-see-all:active {
    transform: scale(0.97);
  }

  /* 5. Daily Spending Bars */
  .daily-bars-section {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-top: 4px;
  }

  .daily-bars-header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    padding: 0 2px;
  }

  .average-hint {
    font-size: 11px;
    color: var(--fg-muted);
    font-weight: 500;
  }

  .daily-bars-card {
    padding: 20px 14px 14px;
    border-radius: var(--r, 10px);
  }

  .bars-container {
    position: relative;
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    height: 130px;
    width: 100%;
  }

  .threshold-line {
    position: absolute;
    left: 0;
    right: 0;
    border-top: 1.5px dashed var(--warn);
    z-index: 1;
    pointer-events: none;
    opacity: 0.65;
    transition: bottom 500ms cubic-bezier(0.16, 1, 0.3, 1);
    will-change: bottom;
  }

  .bar-column {
    position: relative;
    flex: 1;
    height: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-end;
    gap: 6px;
    cursor: pointer;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
    transition: transform 180ms cubic-bezier(0.2, 0.9, 0.3, 1), opacity 200ms ease;
  }

  @media (hover: hover) {
    .bar-column:hover:not(.future) {
      transform: translateY(-2px);
    }
    .bar-column:hover .bar-pillar {
      filter: brightness(1.08);
    }
  }

  .bar-column.future {
    opacity: 0.25;
  }

  .bar-pillar-wrap {
    width: 14px;
    height: calc(100% - 24px);
    display: flex;
    align-items: flex-end;
    background-color: var(--track);
    border-radius: var(--r-bar, 4px);
    overflow: hidden;
  }

  .bar-pillar {
    width: 100%;
    background: var(--accent);
    box-shadow: none;
    border-radius: var(--r-bar, 4px);
    transform-origin: bottom;
    transition: height 550ms cubic-bezier(0.16, 1, 0.3, 1),
                background-color 300ms ease,
                filter 180ms ease;
    will-change: height;
    animation: barGrowUp 550ms cubic-bezier(0.16, 1, 0.3, 1) both;
    animation-delay: calc(var(--bar-i, 0) * 40ms);
  }

  @keyframes barGrowUp {
    from {
      transform: scaleY(0);
      opacity: 0.35;
    }
    to {
      transform: scaleY(1);
      opacity: 1;
    }
  }

  .bar-pillar.over {
    background: var(--expense);
    box-shadow: none;
  }

  .bar-label {
    font-size: 11px;
    font-weight: 600;
    color: var(--fg-muted);
    line-height: 1;
  }

  .bar-tooltip {
    position: absolute;
    bottom: calc(100% + 6px);
    left: 50%;
    transform: translateX(-50%);
    background: var(--fg);
    border: 1px solid var(--line);
    color: var(--bg);
    font-family: var(--font-ui);
    font-size: 11px;
    font-weight: 600;
    padding: 5px 10px;
    border-radius: 6px;
    white-space: nowrap;
    z-index: 10;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.16);
  }

  @media (prefers-reduced-motion: reduce) {
    .bar-pillar,
    .cat-bar-fill,
    .threshold-line,
    .insight-sparkle,
    .period-nav-arrow,
    .seg-btn,
    .cat-row-card,
    .unfolded-item,
    .recap-trigger-btn,
    .btn-see-all {
      animation: none !important;
      transition: none !important;
      transform: none !important;
    }
  }
</style>
