import {
	DEFAULT_MOTION_PRESET,
	MOTION_DURATION,
	MOTION_EASE_EXIT,
	MOTION_EASE_OUT,
	MOTION_PRESETS,
	MOTION_SCALE,
	SPRING_BOUNCE,
	SPRING_MORPH,
	SPRING_POP,
	SPRING_SNAPPY,
	SPRING_SOFT,
	SPRING_SPATIAL,
	SPRING_SPATIAL_CLOSE,
	type MotionPreset,
} from "@/components/ui/animated/shared/motion-presets.ts";

import type { CSSProperties, ReactNode } from "react";
import type { Transition } from "motion/react";

/**
 * Backdrop dimming style applied behind the dialog panel.
 *
 * - `opaque` — solid dark scrim (default)
 * - `blur` — translucent scrim with backdrop blur
 * - `transparent` — no visual dimming; pointer events still handled by the backdrop layer
 */
export type BackdropVariant = "opaque" | "blur" | "transparent";

/**
 * Desktop panel anchor. On viewports ≤ {@link MEDIA_QUERIES.DRAWER | 1023px} the shell
 * switches to a bottom/top **drawer** regardless of this value (except `top` stays top).
 */
export type ModalPosition = "center" | "top" | "bottom" | "left" | "right";

/**
 * Where long dialog content scrolls (HeroUI / NextUI `scrollBehavior`).
 *
 * - `inside` — panel is height-capped; {@link Body} (or the inner area) scrolls
 * - `outside` — the viewport wrapper scrolls the whole panel (header/footer move with it)
 */
export type ScrollBehavior = "inside" | "outside";

/** Resolved scroll mode for panels — `false` means no scroll handling. */
export type DialogScrollMode = false | ScrollBehavior;

/**
 * Prefer `scrollBehavior` when set; otherwise `scrollable` maps to `inside`.
 */
export function resolveDialogScrollMode(scrollable: boolean | undefined, scrollBehavior: ScrollBehavior | undefined): DialogScrollMode {
	if (scrollBehavior === "inside" || scrollBehavior === "outside") return scrollBehavior;
	return scrollable === true ? "inside" : false;
}

/**
 * Maximum width preset for the **desktop** centered or slide panel.
 *
 * Ignored in drawer mode — the sheet always spans the full viewport width.
 *
 * | `size` | Max width |
 * |--------|-----------|
 * | `sm` | `24rem` (384px) |
 * | `default` | `32rem` (512px) |
 * | `lg` | `36rem` (576px) |
 * | `xl` | `42rem` (672px) |
 * | `2xl` | `48rem` (768px) |
 * | `3xl` | `56rem` (896px) |
 * | `4xl` | `64rem` (1024px) |
 * | `fullscreen` | full viewport |
 */
export type ModalSize = "sm" | "default" | "lg" | "xl" | "2xl" | "3xl" | "4xl" | "fullscreen";

/**
 * Enter/exit motion preset for the panel — unified {@link MotionPreset} vocabulary.
 *
 * @see {@link MOTION_PRESETS} for the full list. Default for Dialog {@link Content}: `slide`.
 */
export type AnimationVariant = MotionPreset;

/** All panel animation presets — useful for galleries and Storybook controls. */
export const ANIMATION_VARIANTS = MOTION_PRESETS;
export { DEFAULT_MOTION_PRESET, MOTION_PRESETS, type MotionPreset };

export {
	MEDIA_QUERIES,
	subscribeToMediaQuery,
	getMediaQuerySnapshot,
	getDrawerLayoutServerSnapshot,
	type MediaQueryKey,
} from "@/components/ui/animated/overlay/shared/media-queries.ts";

/** Tailwind classes keyed by {@link BackdropVariant} — used by animated {@link Content}. */
export const backdropClasses: Record<BackdropVariant, string> = {
	blur: "bg-black/30 backdrop-blur-md",
	transparent: "bg-transparent",
	opaque: "bg-black/50",
};

/** Whole class names: Tailwind only writes the ones it can read in the source. Put together from parts, the sheet is as wide as its content. */
const SLIDE_DOCK_WIDTH: Record<ModalSize, string> = {
	// ponytail: 440px matches F86 / Downloads right sheets; centered `sm` stays 24rem via sizeClasses.
	sm: "w-[min(100vw-2rem,27.5rem)]",
	lg: "w-[min(100vw-2rem,36rem)]",
	xl: "w-[min(100vw-2rem,42rem)]",
	"2xl": "w-[min(100vw-2rem,48rem)]",
	"3xl": "w-[min(100vw-2rem,56rem)]",
	"4xl": "w-[min(100vw-2rem,64rem)]",
	default: "w-[min(100vw-2rem,32rem)]",
	fullscreen: "w-screen",
};

/** Desktop-only slide dock shell — explicit fixed width; left/right are bottom sheets on mobile drawer mode. */
export function getSlideDockShellClass(position: "left" | "right", size: ModalSize = "default"): string {
	if (size === "fullscreen") {
		return position === "left"
			? "pointer-events-auto fixed inset-y-0 left-0 flex h-dvh min-h-dvh w-screen flex-col"
			: "pointer-events-auto fixed inset-y-0 right-0 flex h-dvh min-h-dvh w-screen flex-col";
	}

	const edge = position === "left" ? "left-0" : "right-0";

	return `pointer-events-auto fixed inset-y-0 ${edge} flex h-dvh min-h-dvh ${SLIDE_DOCK_WIDTH[size]} flex-col`;
}

/** Mobile drawer shell only respects top vs bottom — left/right map to bottom. */
export function resolveDrawerMobilePosition(position: ModalPosition): "top" | "bottom" {
	return position === "top" ? "top" : "bottom";
}

/** Strip Base UI popup layout so Tailwind + Motion own desktop slide docks. */
export function sanitizeDialogPopupStyle(style?: CSSProperties): CSSProperties {
	if (!style) return {};

	const {
		top: _top,
		left: _left,
		right: _right,
		inset: _inset,
		width: _width,
		height: _height,
		bottom: _bottom,
		maxWidth: _maxWidth,
		minWidth: _minWidth,
		transform: _transform,
		maxHeight: _maxHeight,
		minHeight: _minHeight,
		...rest
	} = style as CSSProperties & { inset?: string };

	return rest;
}

/**
 * Flex alignment for desktop modal wrappers — centering is layout-only; Motion owns transforms.
 */
export const desktopModalWrapperClasses: Record<Extract<ModalPosition, "center" | "top" | "bottom">, string> = {
	center: "items-center",
	top: "items-start pt-[5vh]",
	bottom: "items-end pb-[5vh]",
};

/** Spring for nested drawer stack offset (Motion-driven, not CSS transition). */
export const drawerStackSpring: Transition = SPRING_SOFT;

/** Reads Base UI `--nested-dialogs` from popup inline styles. */
export function getNestedDialogCount(style: CSSProperties | undefined): number {
	if (!style) return 0;
	const raw = (style as CSSProperties & { [key: `--${string}`]: string | number | undefined })["--nested-dialogs"] ?? 0;

	const count = Number(raw);
	return Number.isFinite(count) ? count : 0;
}

/**
 * Max-width tokens for desktop panels (see {@link ModalSize}).
 * Uses explicit `rem` values so sizes are not confused with Tailwind breakpoint names (e.g. `lg`).
 */
export const sizeClasses: Record<ModalSize, string> = {
	sm: "max-w-[24rem]",
	lg: "max-w-[36rem]",
	xl: "max-w-[42rem]",
	"2xl": "max-w-[48rem]",
	"3xl": "max-w-[56rem]",
	"4xl": "max-w-[64rem]",
	default: "max-w-[32rem]",
	fullscreen: "max-w-none w-screen h-screen rounded-none",
};

/** Fast tween used for panel exit transitions when a spring is not appropriate. */
const commonExitTransition: Transition = { type: "tween" as const, duration: MOTION_DURATION.exit, ease: MOTION_EASE_EXIT };

/** Instant transition when `prefers-reduced-motion` matches. */
export const reducedMotionTransition: Transition = { type: "tween" as const, duration: 0.12, ease: [0.22, 1, 0.36, 1] };

/**
 * Builds Motion `initial` / `animate` / `exit` for one {@link AnimationVariant}.
 *
 * @param position - Effective slide origin (drawer mode maps `center` → bottom sheet).
 * @param isDrawer - When true, slide directions follow sheet geometry (vertical sheet).
 * @param animation - Preset to materialize — only this variant is allocated.
 *
 * @example
 * ```tsx
 * const variant = getAnimationVariants("center", true, "slide");
 * <m.div initial={variant.initial} animate={variant.animate} />
 * ```
 */
export function getAnimationVariants(position: ModalPosition, isDrawer: boolean, animation: AnimationVariant) {
	function getSlideDirection(): { y?: number | string; x?: number | string } {
		if (position === "top") return { y: "-100%" };
		if (position === "bottom" || (isDrawer && position === "center")) return { y: "100%" };
		if (position === "left") return { x: "-100%" };
		if (position === "right") return { x: "100%" };
		return { y: 56 };
	}

	function getExitSlideDirection(): { y?: number | string; x?: number | string } {
		if (isDrawer) return position === "top" ? { y: "-100%" } : { y: "100%" };
		if (position === "top") return { y: -20 };
		if (position === "bottom") return { y: 24 };
		if (position === "left") return { x: -24 };
		if (position === "right") return { x: 24 };
		return { y: -16 };
	}

	function toTranslate(dir: { y?: number | string; x?: number | string }): string {
		if (dir.x !== undefined) return `translateX(${typeof dir.x === "number" ? `${dir.x}px` : dir.x})`;
		if (dir.y !== undefined) return `translateY(${typeof dir.y === "number" ? `${dir.y}px` : dir.y})`;
		return "translate(0, 0)";
	}

	function withScale(transform: string, scale: number): string {
		return scale === 1 ? transform : `${transform} scale(${scale})`;
	}

	if (animation === "none") return { initial: {}, animate: {}, exit: {} };

	const exitDir = getExitSlideDirection();
	const slideIn = toTranslate(getSlideDirection());
	const slideOut = toTranslate(exitDir);

	switch (animation) {
		case "slide":
			return {
				animate: { opacity: 1, transform: "translate(0, 0)" },
				initial: { opacity: 0, transform: slideIn },
				exit: { opacity: 0, transform: slideOut },
			};
		case "scale":
			return {
				initial: { opacity: 0, transform: `scale(${MOTION_SCALE.spring})` },
				animate: { opacity: 1, transform: "scale(1)" },
				exit: { opacity: 0, transform: `scale(${MOTION_SCALE.menu})` },
			};
		case "fade":
			return {
				exit: { opacity: 0, transform: withScale("translateY(-8px)", MOTION_SCALE.modal) },
				initial: { opacity: 0, transform: `scale(${MOTION_SCALE.menu})` },
				animate: { opacity: 1, transform: "scale(1)" },
			};
		case "subtle":
			return {
				initial: { opacity: 0, transform: "translateY(8px)" },
				animate: { opacity: 1, transform: "translateY(0)" },
				exit: { opacity: 0, transform: "translateY(-4px)" },
			};
		case "spring":
			return {
				initial: { opacity: 0, transform: `scale(${MOTION_SCALE.menu})` },
				animate: { opacity: 1, transform: "scale(1)" },
				exit: { opacity: 0, transform: `scale(${MOTION_SCALE.modal})` },
			};
		case "pop":
			return {
				initial: { opacity: 0, transform: `scale(${MOTION_SCALE.spring})` },
				animate: { opacity: 1, transform: "scale(1)" },
				exit: { opacity: 0, transform: `scale(${MOTION_SCALE.menu})` },
			};
		case "bounce":
			return isDrawer || position !== "center"
				? {
						animate: { opacity: 1, transform: "translate(0, 0) scale(1)" },
						initial: { opacity: 0, transform: withScale(slideIn, MOTION_SCALE.menu) },
						exit: { opacity: 0, transform: withScale(slideOut, MOTION_SCALE.modal) },
					}
				: {
						initial: { opacity: 0, transform: `scale(${MOTION_SCALE.bounce})` },
						animate: { opacity: 1, transform: "scale(1)" },
						exit: { opacity: 0, transform: `scale(${MOTION_SCALE.menu})` },
					};
		case "morph":
			return {
				animate: { opacity: 1, scale: 1, borderRadius: isDrawer ? 20 : 16 },
				exit: { opacity: 0, scale: MOTION_SCALE.menu, ...(isDrawer ? exitDir : {}) },
				initial: { opacity: 0, scale: MOTION_SCALE.springFloor, borderRadius: 40 },
			};
		case "lift":
			return {
				initial: { opacity: 0, transform: `translateY(16px) scale(${MOTION_SCALE.menu})` },
				exit: { opacity: 0, transform: `translateY(10px) scale(${MOTION_SCALE.modal})` },
				animate: { opacity: 1, transform: "translateY(0) scale(1)" },
			};
		case "blur":
			return {
				initial: { opacity: 0, filter: "blur(5px)", transform: `scale(${MOTION_SCALE.modal})` },
				animate: { opacity: 1, filter: "blur(0px)", transform: "scale(1)" },
				exit: { opacity: 0, filter: "blur(3px)", transform: "scale(0.99)" },
			};
		case "snappy":
			return {
				initial: { opacity: 0, transform: `scale(${MOTION_SCALE.modal})` },
				animate: { opacity: 1, transform: "scale(1)" },
				exit: { opacity: 0, transform: `scale(${MOTION_SCALE.modal})` },
			};
	}
}

/**
 * Picks a spring {@link Transition} tuned for the given {@link AnimationVariant}.
 * Drawer `bounce` stays spatial (iOS curve); centered `bounce` uses true spring overshoot.
 */
export function getSpringConfig(animation: AnimationVariant, isDrawer = false): Transition {
	switch (animation) {
		case "pop":
			return SPRING_POP;
		case "bounce":
			return isDrawer ? SPRING_SPATIAL : SPRING_BOUNCE;
		case "snappy":
			return SPRING_SNAPPY;
		case "slide":
			return SPRING_SPATIAL;
		case "fade":
		case "scale":
		case "lift":
		case "subtle":
			return SPRING_SOFT;
		case "spring":
		case "morph":
			return SPRING_MORPH;
		case "blur":
			return { type: "tween" as const, duration: MOTION_DURATION.enter, ease: MOTION_EASE_OUT };
		default:
			return SPRING_SOFT;
	}
}

/**
 * Exit timing matched to each preset — springs for sheets, soft tween for desktop modals.
 */
export function getExitTransition(animation: AnimationVariant, isDrawer: boolean): Transition {
	if (animation === "none") return reducedMotionTransition;

	if (animation === "bounce") return SPRING_SPATIAL_CLOSE;

	if (animation === "pop" || animation === "snappy") return animation === "snappy" ? SPRING_SNAPPY : { ...SPRING_POP, damping: 36 };

	if (animation === "blur" || animation === "lift") return { type: "tween" as const, duration: MOTION_DURATION.exit, ease: MOTION_EASE_OUT };

	if (isDrawer && (animation === "slide" || animation === "morph" || animation === "spring")) return SPRING_SPATIAL_CLOSE;

	return commonExitTransition;
}

/**
 * Props consumed by animated {@link Content} (in addition to Base UI `Popup` props).
 */
export interface ModalContentProps {
	/** Controlled open flag. Falls back to {@link Dialog} context when omitted. */
	open?: boolean;
	/** Desktop max-width preset. Default `default` (`max-w-lg`). */
	size?: ModalSize;
	/**
	 * Classes merged onto the **motion panel shell** (the visible drawer/modal surface).
	 *
	 * Applied **last** so you can override defaults (borders, padding, background, etc.).
	 * Use {@link size} for width — not `max-w-*` here unless intentionally overriding a preset.
	 *
	 * @example Custom border color
	 * ```tsx
	 * <Content className="border-2 border-primary">…</Content>
	 * ```
	 */
	className?: string;
	children: ReactNode;
	/**
	 * Constrain the panel height and enable vertical scrolling (`inside`).
	 *
	 * Prefer {@link scrollBehavior} for new code. `scrollable` alone is equivalent to
	 * `scrollBehavior="inside"`.
	 */
	scrollable?: boolean;
	/**
	 * Where overflow scrolls when content is taller than the viewport.
	 *
	 * - `inside` — max-height on the panel; {@link Body} (or the inner area) scrolls;
	 *   header/footer stay put
	 * - `outside` — the fixed wrapper scrolls; the whole panel moves together
	 *
	 * When omitted, {@link scrollable} `true` still enables `inside`.
	 */
	scrollBehavior?: ScrollBehavior;
	/**
	 * Allow dismiss via backdrop click, Escape, and outside pointer events.
	 *
	 * Synced to Base UI `disablePointerDismissal` on the root via internal context.
	 */
	dismissible?: boolean;
	/** Desktop anchor position (see {@link ModalPosition}). */
	position?: ModalPosition;
	/**
	 * Show the animated ✕ close button when `dismissible` is true.
	 *
	 * This is **not** {@link Close} — it uses Base UI's close action internally
	 * so focus restoration stays correct, while keeping the button owned by this prop.
	 * Use {@link Close} only for explicit actions (Cancel, etc.) in the footer.
	 */
	showCloseButton?: boolean;
	/** Backdrop scrim style (see {@link BackdropVariant}). */
	backdrop?: BackdropVariant;
	/** Motion preset (see {@link MotionPreset}). @default `"slide"` */
	animation?: AnimationVariant;
	/** Called when the dialog requests close (backdrop, drag dismiss, close button). */
	onOpenChange?: (open: boolean) => void;
	/**
	 * Keep the portal subtree mounted after close (default `false`).
	 *
	 * Set `true` for stateful panels that should preserve DOM between open cycles, or wrap a
	 * form section in {@link OverlayKeepMountedProvider}. Exit animations still run via
	 * `preventUnmountOnClose` + `AnimatePresence`.
	 */
	keepMounted?: boolean;
}

/** Maximum nesting depth (0 = root). Supports 4 stacked modals total (depths 0–3). */
export const DIALOG_MAX_DEPTH = 3;

/**
 * Base z-index for the root dialog backdrop.
 * Above DrawerDown (`DRAWER_DOWN_Z_BASE` 110) so modals win when both are open.
 */
const DIALOG_Z_BASE = 200;

/** Z-index increment per nesting level. */
const DIALOG_Z_STEP = 10;

/** Visible strip height per nested drawer layer (handle + top edge peek). */
export const DRAWER_STACK_PEEK_PX = 48;

/** Z-index for the root backdrop scrim. */
export function getDialogBackdropZIndex(): number {
	return DIALOG_Z_BASE;
}

/**
 * Z-index for a dialog popup wrapper / panel at the given depth.
 * Max panel is 231 (depth 3). Anchored menus use `z-240` so they still clear dialogs.
 */
export function getDialogPanelZIndex(depth: number): number {
	return DIALOG_Z_BASE + depth * DIALOG_Z_STEP + 1;
}

/**
 * @internal Props for the inner motion shell — not part of the public compound API.
 */
export interface InnerModalProps {
	animation: AnimationVariant;
	showCloseButton: boolean;
	position: ModalPosition;
	reduceMotion: boolean;
	dismissible: boolean;
	/** Resolved via {@link resolveDialogScrollMode}. */
	scrollMode: DialogScrollMode;
	onClose: () => void;
	children: ReactNode;
	panelZIndex: number;
	className?: string;
	isDrawer: boolean;
	size: ModalSize;
}
