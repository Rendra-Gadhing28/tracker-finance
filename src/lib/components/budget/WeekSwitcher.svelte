<script>
  /**
   * @typedef {Object} Props
   * @property {string} label - Current week label, e.g. "Minggu ini · 24–30 Nov"
   * @property {boolean} [disableNext=false] - Whether next button should be disabled (e.g. current week)
   * @property {() => void} [onprev] - Handler when previous week clicked
   * @property {() => void} [onnext] - Handler when next week clicked
   * @property {string} [class] - Extra class names
   */
  let {
    label = '',
    disableNext = false,
    onprev = undefined,
    onnext = undefined,
    class: className = ''
  } = $props();
</script>

<div
  class="flex items-center gap-1 select-none {className}"
  role="group"
  aria-label="Navigasi rentang minggu"
>
  <button
    type="button"
    class="flex items-center justify-center min-w-[44px] min-h-[44px] p-1 text-[var(--fg)] transition-all duration-150 hover:text-[var(--accent)] active:scale-95 disabled:opacity-30 disabled:pointer-events-none cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--accent)] focus-visible:outline-offset-2 rounded-full"
    onclick={onprev}
    aria-label="Minggu sebelumnya"
  >
    <span
      class="flex items-center justify-center w-7 h-7 rounded-full border border-[var(--line)] bg-[var(--bg-raised)] text-sm font-bold shadow-xs hover:border-[var(--fg-muted)]"
    >
      ‹
    </span>
  </button>

  <span class="text-[var(--fs-cap,13px)] font-medium text-[var(--fg)] px-1 leading-none tracking-tight">
    {label}
  </span>

  <button
    type="button"
    class="flex items-center justify-center min-w-[44px] min-h-[44px] p-1 text-[var(--fg)] transition-all duration-150 hover:text-[var(--accent)] active:scale-95 disabled:opacity-30 disabled:pointer-events-none cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--accent)] focus-visible:outline-offset-2 rounded-full"
    disabled={disableNext}
    onclick={onnext}
    aria-label="Minggu berikutnya"
  >
    <span
      class="flex items-center justify-center w-7 h-7 rounded-full border border-[var(--line)] bg-[var(--bg-raised)] text-sm font-bold shadow-xs hover:border-[var(--fg-muted)]"
    >
      ›
    </span>
  </button>
</div>
