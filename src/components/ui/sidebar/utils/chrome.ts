import { EASE_OUT_STRONG, DURATION, PRESS_SCALE } from "./motion.ts";

/** Static (non-animated) Tailwind class strings for sidebar chrome. Motion handles every transition. */

export const PLATE =
	"pointer-events-none absolute inset-0 z-0 bg-[color-mix(in_oklab,var(--sidebar)_58%,transparent)] shadow-[inset_1px_0_0_color-mix(in_oklab,white_38%,transparent),inset_0_1px_0_color-mix(in_oklab,white_30%,transparent),inset_-1px_0_0_color-mix(in_oklab,black_8%,transparent)] dark:shadow-[inset_1px_0_0_color-mix(in_oklab,white_22%,transparent),inset_0_1px_0_color-mix(in_oklab,white_16%,transparent),inset_-1px_0_0_color-mix(in_oklab,black_8%,transparent)]";

export const WASHI =
	"pointer-events-none absolute inset-0 z-[2] bg-[image:repeating-linear-gradient(115deg,transparent_0_2px,rgb(80_60_40)_2.5px,transparent_3px),repeating-linear-gradient(-20deg,transparent_0_3px,rgb(80_60_40)_3.5px,transparent_5px)] bg-[length:17px_23px,29px_13px] opacity-[0.04] mix-blend-multiply dark:opacity-[0.06] dark:mix-blend-overlay";

export const READ =
	"pointer-events-none absolute inset-0 z-[3] [mask-image:linear-gradient(to_bottom,#000_0%,#000e_42%,#0008_72%,#0002_100%)] [-webkit-mask-image:linear-gradient(to_bottom,#000_0%,#000e_42%,#0008_72%,#0002_100%)] bg-[linear-gradient(to_bottom,color-mix(in_oklab,var(--sidebar)_72%,transparent)_0%,color-mix(in_oklab,var(--sidebar)_52%,transparent)_38%,color-mix(in_oklab,var(--sidebar)_22%,transparent)_68%,color-mix(in_oklab,var(--sidebar)_6%,transparent)_100%)] supports-[backdrop-filter]:bg-[linear-gradient(to_bottom,color-mix(in_oklab,var(--sidebar)_48%,transparent)_0%,color-mix(in_oklab,var(--sidebar)_28%,transparent)_42%,color-mix(in_oklab,var(--sidebar)_10%,transparent)_72%,color-mix(in_oklab,var(--sidebar)_2%,transparent)_100%)] supports-[backdrop-filter]:[backdrop-filter:blur(14px)_saturate(1.16)] supports-[backdrop-filter]:[-webkit-backdrop-filter:blur(14px)_saturate(1.16)] dark:bg-[linear-gradient(to_bottom,color-mix(in_oklab,var(--sidebar)_78%,transparent)_0%,color-mix(in_oklab,var(--sidebar)_56%,transparent)_38%,color-mix(in_oklab,var(--sidebar)_24%,transparent)_68%,color-mix(in_oklab,var(--sidebar)_8%,transparent)_100%)] dark:supports-[backdrop-filter]:bg-[linear-gradient(to_bottom,color-mix(in_oklab,var(--sidebar)_54%,transparent)_0%,color-mix(in_oklab,var(--sidebar)_32%,transparent)_42%,color-mix(in_oklab,var(--sidebar)_12%,transparent)_72%,color-mix(in_oklab,var(--sidebar)_3%,transparent)_100%)]";

export const FLYOUT_GLASS =
	"border border-[color-mix(in_oklab,var(--sidebar-border)_70%,white_14%)] bg-[color-mix(in_oklab,var(--popover)_82%,transparent)] shadow-[0_24px_50px_-24px_rgba(0,0,0,0.55),inset_0_1px_0_color-mix(in_oklab,white_30%,transparent)] supports-[backdrop-filter]:bg-[color-mix(in_oklab,var(--popover)_68%,transparent)] supports-[backdrop-filter]:[backdrop-filter:blur(16px)_saturate(1.2)] supports-[backdrop-filter]:[-webkit-backdrop-filter:blur(16px)_saturate(1.2)] dark:shadow-[0_24px_50px_-24px_rgba(0,0,0,0.55),inset_0_1px_0_color-mix(in_oklab,white_16%,transparent)]";

export const ENTER_INK =
	"pointer-events-none absolute inset-0 z-[8] w-full bg-[linear-gradient(90deg,var(--sidebar)_0%,var(--sidebar)_72%,color-mix(in_oklab,var(--sidebar)_40%,transparent)_88%,transparent_100%)]";

export const ENTER_SHOJI =
	"pointer-events-none absolute inset-0 z-[8] bg-[linear-gradient(90deg,color-mix(in_oklab,var(--paper)_55%,transparent),transparent_70%),repeating-linear-gradient(90deg,color-mix(in_oklab,var(--foreground)_7%,transparent)_0_1px,transparent_1px_28px)]";

export const ENTER_KATANA = "pointer-events-none absolute inset-[-40%] z-[8] w-[70%] bg-sidebar";

export const ENTER_SLASH =
	"pointer-events-none absolute top-[-20%] bottom-[-20%] left-0 z-[8] w-[14%] bg-[linear-gradient(90deg,transparent,color-mix(in_oklab,white_80%,var(--primary)_16%)_45%,transparent)] mix-blend-soft-light";

export const ENTER_NEON =
	"pointer-events-none absolute inset-0 z-[8] bg-[color-mix(in_oklab,var(--primary)_8%,transparent)] shadow-[inset_0_0_28px_color-mix(in_oklab,var(--primary)_45%,transparent),inset_0_0_80px_color-mix(in_oklab,var(--manga)_25%,transparent)]";

export const SIDEBAR_ROOT =
	"group/sidebar relative z-10 isolate flex h-full w-full shrink-0 flex-col overflow-hidden border-r border-[color-mix(in_oklab,var(--sidebar-border)_70%,white_14%)] bg-transparent text-sidebar-foreground";

export const SIDEBAR_UI = "relative z-[4] flex h-full flex-col px-3 pt-5 pb-3";

/** In the rail the link is only the 40px ring; the faded title still sits beside it, outside the box. */
export const BRAND = "flex items-center rounded-lg border-0 bg-transparent p-0 leading-none text-foreground [&_svg]:block group-data-[collapsed]/sidebar:w-10";
export const ICON_BTN =
	"grid size-9 min-h-9 min-w-9 place-items-center rounded-full border-0 bg-transparent p-0 leading-none text-muted-foreground appearance-none [&_svg]:block group-data-[collapsed]/sidebar:size-10 group-data-[collapsed]/sidebar:min-h-10 group-data-[collapsed]/sidebar:min-w-10 group-data-[collapsed]/sidebar:gap-0";

export const PALETTE_BTN =
	"inline-flex h-8 min-h-8 items-center justify-center gap-1 rounded-[0.5625rem] border-0 bg-transparent px-1.5 leading-none text-muted-foreground appearance-none [&_svg]:block group-data-[collapsed]/sidebar:size-10 group-data-[collapsed]/sidebar:min-h-10 group-data-[collapsed]/sidebar:min-w-10 group-data-[collapsed]/sidebar:gap-0 group-data-[collapsed]/sidebar:rounded-full group-data-[collapsed]/sidebar:px-0";

export const FOOTER =
	"flex w-full items-center justify-between rounded-[0.8125rem] bg-[color-mix(in_oklab,var(--foreground)_4%,transparent)] p-1 shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--foreground)_8%,transparent)] group-data-[collapsed]/sidebar:rounded-full group-data-[collapsed]/sidebar:p-0 group-data-[entrance-preset=shoji]/sidebar:origin-left group-data-[collapsed]/sidebar:ml-1.5 group-data-[collapsed]/sidebar:w-10 group-data-[collapsed]/sidebar:flex-col group-data-[collapsed]/sidebar:items-center group-data-[collapsed]/sidebar:justify-start group-data-[collapsed]/sidebar:gap-1";

export const FOOTER_TOOLS =
	"flex items-center gap-0.5 group-data-[collapsed]/sidebar:w-10 group-data-[collapsed]/sidebar:flex-col group-data-[collapsed]/sidebar:items-center group-data-[collapsed]/sidebar:justify-start group-data-[collapsed]/sidebar:gap-1";

export const NAV_GROUP = "relative flex w-full flex-col gap-0.5";

export const NAV_GOO = "absolute inset-y-0 left-0 w-[18px] overflow-hidden";
/** The active pill, tinted with the palette's accent from the bar outward: a full row when expanded, the 40px tile on the rail. `SidebarMarker` sets its place and size. */
export const HASHIRA_WASH =
	"absolute top-0 left-0 rounded-[0.625rem] bg-[linear-gradient(90deg,color-mix(in_oklab,var(--primary)_17%,transparent),color-mix(in_oklab,var(--primary)_6%,transparent)_70%,color-mix(in_oklab,var(--foreground)_5%,transparent))] shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--primary)_16%,transparent)] dark:bg-[linear-gradient(90deg,color-mix(in_oklab,var(--primary)_24%,transparent),color-mix(in_oklab,var(--primary)_9%,transparent)_70%,color-mix(in_oklab,var(--foreground)_6%,transparent))] dark:shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--primary)_20%,transparent)]";
/** Drop and bar are centred on the row: their negative margin is half their height. At rest the drop hides behind the bar; it shows in the glide. */
export const HASHIRA_DROP = "absolute top-0 left-1 -mt-[0.1875rem] size-1.5 rounded-full bg-primary";
export const HASHIRA_BAR = "absolute top-0 left-[0.34375rem] z-[1] -mt-[0.5625rem] h-[1.125rem] w-[0.1875rem] rounded-full bg-primary";
/** Expanded rows start the icon at 18px so it clears the hashira bar and drop (they end near 10px). */
export const NAV_ITEM = "relative z-[1] flex h-10 w-full items-center gap-3 rounded-xl border-0 bg-transparent pr-3 pl-4.5";

/** Child row link, a step below a parent row: 32px tall, 13px label, 16px icon. Its height must match `CHILD_ROW.height` in navTree.ts. */
/** Its focus ring is inside it: the group it folds in cuts what is outside. */
export const CHILD_ITEM =
	"relative z-[1] flex h-8 w-full items-center gap-2 rounded-md border-0 bg-transparent px-2.5 text-[13px] leading-none [--enten-focus-offset:-3px]";

/** Rail tile hint that the item has children (listed in its flyout or the expanded sidebar). */
export const RAIL_CHILD_DOT = "pointer-events-none absolute bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full bg-current";

export const CHILD_ITEM_HOVER = "hover:bg-[color-mix(in_oklab,var(--foreground)_4%,transparent)] hover:text-foreground";

/**
 * Active pill on a child row: a soft, low-contrast fill with no outline, 8px radius, sized to the 32px row.
 * Dark gets only a faint top edge so the pill reads against the dark glass; the parent wash keeps its brighter edge.
 */
export const CHILD_WASH =
	"absolute top-0 left-0 rounded-md bg-[color-mix(in_oklab,var(--foreground)_5.5%,transparent)] dark:bg-[color-mix(in_oklab,var(--foreground)_7%,transparent)] dark:shadow-[inset_0_1px_0_color-mix(in_oklab,white_4%,transparent)]";
export const NAV_ICON = "relative grid size-5 shrink-0 place-items-center leading-none [&_svg]:block";

export const NAV_CLIP = "pointer-events-none absolute inset-0 overflow-hidden rounded-[0.625rem]";

export const NAV_WASH =
	"absolute inset-0 bg-[color-mix(in_oklab,var(--foreground)_3.5%,transparent)] shadow-[inset_0_1px_0_color-mix(in_oklab,white_10%,transparent)] dark:bg-[color-mix(in_oklab,var(--foreground)_5%,transparent)] group-active/nav:bg-[color-mix(in_oklab,var(--foreground)_8%,transparent)]";

export const NAV_SHEEN =
	"pointer-events-none absolute top-0 left-0 size-[72px] rounded-full bg-[radial-gradient(circle,color-mix(in_oklab,white_18%,transparent),transparent_68%)] mix-blend-overlay";

export const BADGE =
	"pointer-events-none absolute top-px -right-0.5 z-[2] grid h-3.5 min-w-3.5 place-items-center rounded-full bg-primary px-[3px] text-[10px] font-semibold leading-none text-primary-foreground tabular-nums origin-center shadow-[0_0_0_1.5px_color-mix(in_oklab,var(--sidebar)_72%,white_10%)] dark:shadow-[0_0_0_1.5px_color-mix(in_oklab,var(--sidebar)_80%,black_8%)]";

export const BADGE_WARN = "bg-[#c27a1e] text-[#fff8ee] dark:bg-[#e2b34a] dark:text-[#1c1408]";

/** A badge laid out in the row (a child row's right end) instead of pinned to the icon corner. */
export const BADGE_INLINE = "relative top-auto right-auto shadow-none";

export const BADGE_DOT = "size-2 min-w-2 p-0";

export const BADGE_NUM_WRAP = "relative grid h-3.5 min-w-[1ch] place-items-center overflow-hidden";

export const BADGE_NUM = "block leading-none tabular-nums";

/** Compact rail sizes are rem so F36 text scale keeps the blob on the 動/画 cells. */
export const MODE_TRACK =
	"relative grid w-full grid-cols-2 overflow-hidden rounded-full box-border border border-[color-mix(in_oklab,var(--sidebar-border)_70%,white_14%)] bg-[color-mix(in_oklab,var(--foreground)_8%,color-mix(in_oklab,var(--sidebar)_36%,transparent))] p-[0.1875rem] shadow-[inset_0_1px_0_color-mix(in_oklab,white_30%,transparent)] dark:shadow-[inset_0_1px_0_color-mix(in_oklab,white_16%,transparent)] group-data-[compact]/mode:h-[4.5rem] group-data-[compact]/mode:w-10 group-data-[compact]/mode:grid-cols-[2rem] group-data-[compact]/mode:grid-rows-[2rem_2rem] group-data-[compact]/mode:justify-center group-data-[compact]/mode:justify-items-center group-data-[compact]/mode:p-[0.1875rem]";

export const MODE_GOO = "pointer-events-none absolute inset-[0.1875rem] z-0";

export const MODE_BLOB = "absolute top-0 left-0 h-full w-1/2 rounded-full bg-primary group-data-[compact]/mode:size-8";

/** Its switch cuts what is outside it, and the stronger ring only fits right on its edge. */
export const MODE_BTN =
	"in-[.strong-focus]:[--enten-focus-offset:0px] relative z-[1] grid h-8 w-full min-h-0 min-w-0 place-items-center rounded-full border-0 bg-transparent p-0 text-[13px] font-semibold leading-none text-muted-foreground appearance-none [&_svg]:block group-data-[compact]/mode:size-8 group-data-[compact]/mode:min-h-8 group-data-[compact]/mode:min-w-8 group-data-[compact]/mode:font-heading group-data-[compact]/mode:text-[15px] group-data-[compact]/mode:font-bold";

export const SEASON_LABEL =
	"relative z-0 m-0 w-full p-0 leading-none text-muted-foreground group-data-[collapsed]/sidebar:ml-1.5 group-data-[collapsed]/sidebar:w-10 group-data-[collapsed]/sidebar:text-center group-data-[collapsed]/sidebar:text-[15px]";

export const RAIL_RULE = "absolute top-0 left-[14px] h-px w-6 bg-sidebar-border";

const TAP = {
	scale: PRESS_SCALE,
	transition: { duration: DURATION.press, ease: EASE_OUT_STRONG },
} as const;

export function tapProp(reduce: boolean): typeof TAP | undefined {
	return reduce ? undefined : TAP;
}

/** Collapse toggle skin: bare until hovered, rounded like the nav pills. The rail keeps the plain round button. */
export const TOGGLE_BTN = "rounded-[0.625rem] group-data-[collapsed]/sidebar:rounded-full";

/** Footer tools: 32px in the dock, the usual 40px round button on the rail. */
export const DOCK_BTN = "size-8 min-h-8 min-w-8 rounded-[0.5625rem] group-data-[collapsed]/sidebar:rounded-full";

/** Thin rule between nav groups, fading at both ends; a short centred one on the rail. */
export const GROUP_RULE =
	"pointer-events-none mx-4.5 my-2.5 h-px bg-[linear-gradient(90deg,transparent,color-mix(in_oklab,var(--foreground)_14%,transparent)_12%,color-mix(in_oklab,var(--foreground)_14%,transparent)_70%,transparent)] group-data-[collapsed]/sidebar:mx-0 group-data-[collapsed]/sidebar:ml-3.5 group-data-[collapsed]/sidebar:w-6 group-data-[collapsed]/sidebar:bg-sidebar-border";

/**
 * Hover skins are CSS, not `whileHover`: Motion resolves `var()` / `color-mix()` targets to concrete colours and
 * parks them as inline styles, so a palette or light/dark change mid-hover (or right after) left the control on the old
 * palette. A class re-resolves with the variables, and `hover:` is already gated to hover-capable pointers.
 */
export const ICON_HOVER = "hover:bg-[color-mix(in_oklab,var(--foreground)_6%,transparent)] hover:text-foreground";

export const TRANSFER_HOVER =
	"hover:border-[color-mix(in_oklab,var(--foreground)_16%,var(--sidebar-border))] hover:bg-[color-mix(in_oklab,var(--foreground)_4%,transparent)]";

export const NAV_HOVER = "hover:text-foreground";

export const WASH_TWEEN = { duration: 0.14, ease: EASE_OUT_STRONG } as const;
export const SHEEN_TWEEN = { duration: 0.16, ease: EASE_OUT_STRONG } as const;
