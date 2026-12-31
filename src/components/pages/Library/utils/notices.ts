import { FOCUS_RING } from "@/utils/consts/classes.ts";

/** A line over the shelf that says something, and what can be pressed in it. */
export const NOTICE_LINE = "mb-6 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[20px] border border-border/70 bg-card/70 py-2 pr-2 pl-5 text-[14px]";
export const NOTICE_PRESS = `${FOCUS_RING} h-9 rounded-full bg-foreground/8 px-4 text-[13.5px] font-medium transition-colors hover:bg-foreground/15`;
