/**
 * Near-solid card surface right behind a line of small text, with soft edges. It keeps 4.5:1 over any koi, and the card's own wash can stay light.
 * Trap: it sits at `-z-[5]` in the card's stacking context, so nothing between the card and the text may create its own.
 */
export const SMALL_TEXT_WASH =
	"relative w-fit before:absolute before:-inset-x-1.5 before:-inset-y-0.5 before:-z-5 before:rounded-lg before:bg-[color-mix(in_srgb,var(--ink-surface)_96%,transparent)] before:shadow-[0_0_14px_5px_color-mix(in_srgb,var(--ink-surface)_65%,transparent)]";
