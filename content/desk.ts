/**
 * Words on the canvas's own chrome and cards that no other content file owns: the Résumé and
 * Contact cards, the Now card's date line and the Go to menu's empty state.
 *
 * Copy only. See CLAUDE.md: nothing in `components/` should contain a sentence.
 */
export const desk = {
  resume: {
    open: 'Open the site →',
    pdf: 'Download PDF ↓',
  },
  contact: {
    lede: 'One message away.',
  },
  /** Before the Now card's month, "November 2026". */
  nowUpdated: 'Last updated',
  /** The Go to menu, with nothing open. */
  gotoNone: 'Nothing open yet.',
} as const
