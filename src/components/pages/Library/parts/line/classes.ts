import { FIELD_CLASS, FOCUS_RING } from "@/utils/consts/classes.ts";

/** A small action in words. */
export const LINK = `${FOCUS_RING} h-8 rounded-md text-[13px] font-semibold underline decoration-border underline-offset-4 transition-colors hover:decoration-foreground disabled:opacity-50`;

/** The name in front of a choice. */
export const NAMED = "flex items-center gap-2 text-[13px] text-muted-foreground";

/** Its word. In a filtered line of a narrow window it is only for screen readers: the line has to stay one row. */
export const NAME = "in-data-[filtered=true]:max-[1400px]:sr-only";

/** What is picked, as a pill that opens the choices. */
export const PICKED = `${FIELD_CLASS} ${FOCUS_RING} cursor-pointer font-medium field-sizing-content [&>option]:bg-card [&>option]:text-foreground`;
