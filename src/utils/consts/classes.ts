/** Uses `--enten-focus-*` so `.strong-focus` (F36) thickens the ring without per-control forks.
 * `outline-solid`, not `outline`: after `outline-none` every other `outline-*` width class takes the style `none`, and nothing is drawn. */
export const FOCUS_RING =
	"outline-none focus-visible:outline-solid focus-visible:outline-[length:var(--enten-focus-width)] focus-visible:outline-offset-[var(--enten-focus-offset)] focus-visible:outline-[color-mix(in_oklab,var(--sidebar-ring)_75%,transparent)]";

/** Shared chrome for the compact native fields (text, number, select) so they line up with `Segmented`. */
export const FIELD_CLASS =
	"h-8 rounded-full border border-border/70 bg-foreground/3 px-3.5 text-[13px] text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-primary disabled:opacity-50";
