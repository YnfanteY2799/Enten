import { FOCUS_RING } from "@/utils/consts/classes.ts";

/** A small action in words. */
export const LINK = `${FOCUS_RING} h-8 rounded-[3px] border-b border-border text-[14px] font-semibold transition-colors hover:border-foreground disabled:opacity-50`;

/** The name in front of a choice. */
export const NAMED = "flex items-center gap-1 text-[13px] text-muted-foreground";

/** What is picked, as a word that opens the choices. */
export const PICKED = `${FOCUS_RING} h-9 cursor-pointer rounded-[5px] bg-transparent px-1.5 field-sizing-content [&>option]:bg-card [&>option]:text-foreground text-[14px] font-semibold text-foreground`;
