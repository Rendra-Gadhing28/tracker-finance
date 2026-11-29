<script>
  import AnimatedNumber from '$lib/components/AnimatedNumber.svelte';
  import { rupiah } from '$lib/format.js';

  /**
   * @typedef {Object} Props
   * @property {string} [label] - Label judul saldo hero
   * @property {number} [amount=0] - Nominal saldo utama
   * @property {number} [walletBalance=0] - Saldo dompet riil
   * @property {boolean} [isBalanceHidden=false] - Mode privasi saldo disembunyikan
   * @property {string} [statusLabel] - Teks status di bawah nominal
   * @property {string} [statusColor] - Warna indikator status (hex atau var)
   * @property {() => void} [ontoggleprivacy] - Callback toggle privasi dompet
   * @property {string} [class] - Extra class names
   */
  let {
    label = 'Sisa uang minggu ini',
    amount = 0,
    walletBalance = 0,
    isBalanceHidden = false,
    statusLabel = '',
    statusColor = 'var(--accent)',
    ontoggleprivacy = undefined,
    class: className = ''
  } = $props();
</script>

<section
  class="flex flex-col gap-2 py-2 {className}"
  aria-label={label}
>
  <div class="flex items-center justify-between min-h-[44px]">
    <span class="text-[var(--fs-sm,14px)] text-[var(--fg-muted)] leading-none">
      {label}
    </span>
    <button
      type="button"
      class="border border-[var(--line)] bg-[var(--bg-raised)] text-[var(--fg-muted)] hover:text-[var(--fg)] hover:border-[var(--fg-muted)] rounded-[var(--r,10px)] px-3 py-1.5 text-xs inline-flex items-center gap-1.5 min-h-[36px] cursor-pointer transition-all duration-150 active:scale-95 select-none focus-visible:outline-2 focus-visible:outline-[var(--accent)] focus-visible:outline-offset-2"
      onclick={ontoggleprivacy}
      aria-label={isBalanceHidden ? 'Tampilkan saldo dompet' : 'Sembunyikan saldo dompet'}
    >
      <span class="font-medium">Dompet</span>
      <span class="text-[var(--fg)] font-medium font-num num tabular-nums">
        {#if isBalanceHidden}••••••{:else}{rupiah(walletBalance)}{/if}
      </span>
    </button>
  </div>

  <div class="flex items-baseline my-0.5" aria-live="polite">
    <h2
      class="font-[var(--font-display)] text-[var(--fs-hero,clamp(40px,11vw,48px))] font-normal leading-[1.1] m-0 -tracking-[0.02em] text-[var(--fg)] font-num num tabular-nums"
      class:text-[var(--expense)]={amount < 0}
    >
      {#if isBalanceHidden}
        Rp •••••••
      {:else}
        <AnimatedNumber value={amount} />
      {/if}
    </h2>
  </div>

  {#if statusLabel}
    <div class="flex items-center gap-2 text-[var(--fs-sm,14px)] font-medium mt-0.5">
      <span
        class="w-2 h-2 rounded-full shrink-0"
        style:background={statusColor}
        aria-hidden="true"
      ></span>
      <span class="leading-none" style:color={statusColor}>
        {statusLabel}
      </span>
    </div>
  {/if}
</section>
