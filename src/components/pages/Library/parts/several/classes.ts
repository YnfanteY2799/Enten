import { FOCUS_RING } from "@/utils/consts/classes.ts";

/** An action on the bar of *Select*. */
export const BAR_BUTTON = `${FOCUS_RING} inline-flex h-9 shrink-0 items-center gap-2 rounded-full px-3 text-[13.5px] font-medium transition-colors hover:bg-foreground/8 disabled:pointer-events-none disabled:opacity-40 data-popup-open:bg-foreground/10`;

/** Its words. In a narrow window only the drawing stays, and screen readers still hear them. */
export const BAR_WORDS = "max-[1360px]:sr-only";
