import { FOCUS_RING } from "@/utils/consts/classes.ts";

const PILL = `${FOCUS_RING} inline-flex h-10 shrink-0 items-center rounded-full px-4.5 text-[14px] font-semibold transition-colors`;

/** The one thing to press in the hero. */
export const MAIN_PILL = `${PILL} bg-primary text-primary-foreground hover:bg-primary/90`;

/** What stands beside it. */
export const QUIET_PILL = `${PILL} border border-border/70 bg-card/85 hover:border-foreground/30 hover:bg-card`;

/** A note on the line at the top of the hero that opens something. */
export const NOTE_PILL = `${FOCUS_RING} inline-flex h-8 items-center gap-2 rounded-full border border-border/70 bg-card/85 px-3.5 text-[13px] font-medium transition-colors hover:border-foreground/30`;
