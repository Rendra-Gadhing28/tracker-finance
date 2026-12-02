<script>
  import ProgressBar from '$lib/components/ProgressBar.svelte';
  import Icon from '$lib/components/Icon.svelte';
  import { rupiah } from '$lib/format.js';

  /**
   * @typedef {Object} Props
   * @property {string} title - Nama kategori atau nama budget bucket (Needs, Wants, etc.)
   * @property {string} [icon] - Emoji atau representasi ikon
   * @property {number} [spent=0] - Nominal terpakai
   * @property {number} [limit=1] - Nominal batas atau alokasi anggaran
   * @property {string} [statusText] - Teks status kustom
   * @property {'normal' | 'warn' | 'over'} [statusType] - Tipe kondisi status
   * @property {() => void} [onclick] - Callback saat card diklik
   * @property {string} [class] - Custom CSS class
   */
  let {
    title,
    icon = '📁',
    accentColor = 'var(--accent)',
    spent = 0,
    limit = 1,
    statusText = '',
    statusType = undefined,
    onclick = undefined,
    class: className = ''
  } = $props();

  const safeLimit = $derived(Number(limit) > 0 ? Number(limit) : 1);
  const ratio = $derived(spent / safeLimit);
  const isOver = $derived(spent > safeLimit);
  const isNear = $derived(ratio >= 0.8 && !isOver);

  const computedStatusType = $derived(statusType || (isOver ? 'over' : isNear ? 'warn' : 'normal'));

  const barColor = $derived(
    computedStatusType === 'over'
      ? 'var(--expense)'
      : computedStatusType === 'warn'
        ? 'var(--warn)'
        : accentColor
  );

  const badgeTint = $derived(
    computedStatusType === 'over'
      ? 'var(--expense)'
      : computedStatusType === 'warn'
        ? 'var(--warn)'
        : accentColor
  );

  const defaultStatusText = $derived.by(() => {
    if (statusText) return statusText;
    if (isOver) return `Lewat +${rupiah(spent - safeLimit)}`;
    if (isNear) return `Hampir habis · sisa ${rupiah(safeLimit - spent)}`;
    return '';
  });

  const accessibleLabel = $derived.by(() => {
    return `${title}: terpakai ${rupiah(spent)} dari jatah ${rupiah(safeLimit)}${defaultStatusText ? ', ' + defaultStatusText : ''}`;
  });
</script>

<button
  type="button"
  class="flex flex-col gap-2.5 px-4 py-3.5 rounded-[12px] border border-[var(--line)] bg-[var(--bg-raised)] text-left w-full min-h-[48px] font-inherit text-inherit cursor-pointer transition-all duration-150 hover:border-[var(--fg-muted)]/40 active:opacity-80 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-[var(--accent)] focus-visible:outline-offset-2 {className}"
  {onclick}
  aria-label={accessibleLabel}
>
  <div class="flex items-center justify-between gap-3 w-full">
    <div class="flex items-center gap-3 min-w-0">
      <span
        class="w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0"
        style="background: color-mix(in srgb, {badgeTint} 15%, transparent); color: {badgeTint};"
        aria-hidden="true"
      >
        <Icon name={icon} size={18} />
      </span>
      <span class="text-[var(--fs-body,16px)] font-semibold text-[var(--fg)] truncate">{title}</span>
    </div>
    <div class="text-[var(--fs-sm,14px)] font-num num tabular-nums text-right shrink-0">
      <span
        class="font-semibold text-[var(--fg)]"
        class:text-[var(--expense)]={computedStatusType === 'over'}
      >
        {rupiah(spent)}
      </span>
      <span class="text-[var(--fg-muted)]"> / {rupiah(safeLimit)}</span>
    </div>
  </div>

  <ProgressBar value={ratio} color={barColor} height={6} />

  {#if defaultStatusText}
    <div
      class="text-[var(--fs-cap,13px)] font-num num tabular-nums"
      class:text-[var(--expense)]={computedStatusType === 'over'}
      class:text-[var(--warn)]={computedStatusType === 'warn'}
      class:text-[var(--fg-muted)]={computedStatusType === 'normal'}
    >
      {defaultStatusText}
    </div>
  {/if}
</button>
