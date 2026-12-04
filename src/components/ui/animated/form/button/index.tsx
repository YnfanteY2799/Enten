import { ButtonStatefulContent, type ButtonSpinnerSize, type ButtonStateDisplay } from "@/components/ui/animated/form/button/Stateful.tsx";
import { ButtonPressOverlay } from "@/components/ui/animated/form/button/parts/ButtonPressOverlay.tsx";
import { buttonVariants } from "@/components/ui/animated/form/button/button-variants.ts";
import { useButtonPress } from "@/components/ui/animated/form/button/useButtonPress.ts";
import { isValidElement, type CSSProperties, type ReactNode } from "react";
import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { pressSound } from "@/utils/sound/sounds/press.ts";
import { useSound } from "@/utils/sound/index.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useReducedMotion } from "motion/react";

import type { VariantProps } from "class-variance-authority";
import type { CommonFormStates } from "@/types/index.ts";

type ButtonSize = NonNullable<VariantProps<typeof buttonVariants>["size"]>;

/** Default loader size per button `size` when `loadingSpinnerSize` is omitted. */
const BUTTON_SPINNER_SIZE: Record<ButtonSize, ButtonSpinnerSize> = {
	default: "xs",
	xs: "xs",
	sm: "xs",
	lg: "sm",
	icon: "xs",
	"icon-xs": "xs",
	"icon-sm": "xs",
	"icon-lg": "sm",
};

export type ButtonProps = ButtonPrimitive.Props &
	VariantProps<typeof buttonVariants> & {
		/** CSS press scale. Defaults to 0.97; pass `false` to disable (keeps the 1px nudge only). */
		pressScale?: number | false;
		/** Material-style ripple from the press point. Off by default. */
		ripple?: boolean;
		/**
		 * Soft press on click. With `holdDuration`, mirrors a delete confirm: tap to arm,
		 * close on cancel, crumple on complete. Off by default; a `SoundProvider` can mute it app-wide.
		 */
		sound?: boolean;
		/**
		 * Parent already `mix-blend-difference`s as a group (navbar). Skips extra blend on
		 * the button. Hover / open ink uses `--nav-logo-fill` (same gold pre-image as the logo).
		 */
		blendable?: boolean;
		/** Override loader size while loading. Defaults from button `size`. */
		loadingSpinnerSize?: ButtonSpinnerSize;
		/** Controlled lifecycle — `loading` also disables the control (`aria-busy`). */
		state?: CommonFormStates;
		/**
		 * How non-idle `state` is shown.
		 * `labeled` (default) swaps copy; `icons` keeps idle width and swaps a status glyph;
		 * `trailing` keeps the label and morphs a trailing icon.
		 */
		stateDisplay?: ButtonStateDisplay;
		/** Copy while `state="loading"` (`labeled` mode). @default `"Loading"` */
		loadingText?: ReactNode;
		/** Copy while `state="success"` (`labeled` mode). @default `"Done"` */
		successText?: ReactNode;
		/** Copy while `state="error"` (`labeled` mode). @default `"Try again"` */
		errorText?: ReactNode;
		/** Idle trailing / status-slot glyph — see {@link ButtonStateDisplay}. */
		icon?: ReactNode;
		/**
		 * Positive ms enables hold-to-confirm. Activation goes through `onHoldComplete`,
		 * never `onClick` (swallowed). Pointer is captured so drift does not cancel;
		 * early release, cancel, blur, tab-hide, and window blur abort.
		 *
		 * Does **not** gate implicit form submit (`Enter` in a field). HTML `button`
		 * defaults to `type="submit"` inside a form — pass `type="button"` and submit
		 * from `onHoldComplete`.
		 */
		holdDuration?: number;
		/** Fires once when a hold reaches `holdDuration`. */
		onHoldComplete?: () => void;
	};

type ButtonRootProps = ButtonProps & { pressOverlay?: ReactNode };

function inferNativeButton(render: ButtonProps["render"]): boolean | undefined {
	if (render === undefined || render === null) return undefined;
	if (typeof render === "function") return false;
	if (!isValidElement(render)) return false;
	return render.type === "button";
}

function blendableSurfaceClass(variant: ButtonProps["variant"]): string {
	if (variant === "link") {
		return "border-transparent bg-transparent shadow-none hover:bg-transparent hover:text-(--btn-blend-fill) hover:underline";
	}

	if (variant === "ghost") {
		return "border-transparent bg-transparent shadow-none hover:bg-(--btn-blend-fill)/18 hover:text-(--btn-blend-fill) aria-expanded:bg-(--btn-blend-fill)/18 aria-expanded:text-(--btn-blend-fill)";
	}

	return "border-(--btn-blend-fill)/30 bg-(--btn-blend-fill)/10 text-(--btn-blend-fill) shadow-none hover:bg-(--btn-blend-fill)/18 aria-expanded:bg-(--btn-blend-fill)/18";
}

type ButtonFaceProps = Pick<ButtonRootProps, "icon" | "errorText" | "successText" | "loadingText" | "children"> & {
	isStateful: boolean;
	wrapped: boolean;
	state: CommonFormStates;
	stateDisplay: ButtonStateDisplay;
	loadingSpinnerSize: ButtonSpinnerSize;
};

function ButtonFace({ isStateful, wrapped, children, ...stateful }: ButtonFaceProps): ReactNode {
	const face = isStateful ? <ButtonStatefulContent {...stateful}>{children}</ButtonStatefulContent> : children;
	return wrapped ? <span className="relative z-10 inline-flex items-center justify-center gap-[inherit]">{face}</span> : face;
}

/** Idle is treated as uncontrolled so the label stays optically centered. */
function isStatefulFace(state: ButtonProps["state"], icon: ReactNode, stateDisplay: ButtonStateDisplay): boolean {
	const hasActiveState = state !== undefined && state !== "idle";
	return hasActiveState || (icon !== null && icon !== undefined) || stateDisplay === "icons";
}

type ButtonRootStyleInput = Pick<ButtonProps, "style" | "pressScale" | "blendable" | "aria-haspopup" | "variant"> & { reduce: boolean };

/** CSS scale (not Motion spring) — spring re-rasterizes glyphs every frame and reads as vibration. */
function resolveButtonRootStyle({ style, pressScale, blendable, variant, reduce, "aria-haspopup": ariaHasPopup }: ButtonRootStyleInput): {
	pressEnabled: boolean;
	rootStyle: ButtonProps["style"];
} {
	const hasPopup = ariaHasPopup !== null && ariaHasPopup !== undefined;
	const resolvedPressScale = pressScale === false ? undefined : (pressScale ?? 0.97);
	const pressEnabled = resolvedPressScale !== null && resolvedPressScale !== undefined && !reduce && variant !== "link" && !hasPopup;
	const pressStyle = pressEnabled ? ({ ...style, "--btn-press-scale": resolvedPressScale } as CSSProperties) : style;
	const rootStyle = blendable ? ({ ...pressStyle, "--btn-blend-fill": "var(--nav-logo-fill, var(--primary))" } as CSSProperties) : pressStyle;
	return { pressEnabled, rootStyle };
}

function ButtonWithPressOverlay(props: ButtonProps): ReactNode {
	// Hooks
	const { rootProps, overlayProps } = useButtonPress(props);

	return <ButtonRoot {...props} {...rootProps} pressOverlay={overlayProps ? <ButtonPressOverlay {...overlayProps} /> : undefined} />;
}

function ButtonRoot(props: ButtonRootProps): ReactNode {
	// Props
	const {
		icon,
		size,
		ripple: _ripple,
		onClick,
		onKeyUp,
		variant,
		disabled,
		children,
		errorText,
		onKeyDown,
		className,
		pressScale,
		successText,
		loadingText,
		holdDuration: _holdDuration,
		onPointerDown,
		onPointerUp,
		onHoldComplete: _onHoldComplete,
		onPointerLeave,
		onPointerCancel,
		pressOverlay,
		state: stateProp,
		sound = false,
		blendable = false,
		stateDisplay = "labeled",
		loadingSpinnerSize: loadingSpinnerSizeProp,
		style,
		render,
		nativeButton,
		...rest
	} = props;

	// Hooks
	const reduce = Boolean(useReducedMotion());
	const holdWanted = typeof _holdDuration === "number" && _holdDuration > 0;
	// Hold owns its own arm/cancel/delete sounds — skip the soft press there.
	const play = useSound(pressSound, { enabled: sound && !holdWanted });

	// Constants
	const state = stateProp ?? "idle";
	const isBusy = state === "loading";
	const isStateful = isStatefulFace(stateProp, icon, stateDisplay);
	const { pressEnabled, rootStyle } = resolveButtonRootStyle({ style, pressScale, blendable, variant, reduce, "aria-haspopup": rest["aria-haspopup"] });
	const needsOverlay = pressOverlay !== null && pressOverlay !== undefined;
	const loadingSpinnerSize = loadingSpinnerSizeProp ?? BUTTON_SPINNER_SIZE[size ?? "default"];
	const resolvedNativeButton = nativeButton ?? inferNativeButton(render);

	// Functions
	function handlePointerDown(event: Parameters<NonNullable<ButtonProps["onPointerDown"]>>[0]): void {
		play();
		onPointerDown?.(event);
	}

	function handleClick(event: Parameters<NonNullable<ButtonProps["onClick"]>>[0]): void {
		// `detail` is 0 for a click the keyboard made; a pointer press already sounded.
		if (event.detail === 0) play();
		onClick?.(event);
	}

	return (
		<ButtonPrimitive
			data-slot="button"
			onClick={handleClick}
			onKeyUp={onKeyUp}
			style={rootStyle}
			onKeyDown={onKeyDown}
			onPointerUp={onPointerUp}
			onPointerDown={handlePointerDown}
			disabled={disabled || isBusy}
			aria-busy={isBusy || undefined}
			onPointerLeave={onPointerLeave}
			onPointerCancel={onPointerCancel}
			className={cn(
				buttonVariants({ variant, size }),
				pressEnabled &&
					"origin-center transition-[background-color,border-color,color,box-shadow,scale] duration-150 ease-out active:translate-y-0 active:scale-(--btn-press-scale)",
				needsOverlay && "relative overflow-hidden",
				blendable && blendableSurfaceClass(variant),
				className,
			)}
			{...rest}
			render={render}
			nativeButton={resolvedNativeButton}
		>
			{pressOverlay}
			<ButtonFace
				icon={icon}
				state={state}
				wrapped={needsOverlay}
				errorText={errorText}
				isStateful={isStateful}
				successText={successText}
				loadingText={loadingText}
				stateDisplay={stateDisplay}
				loadingSpinnerSize={loadingSpinnerSize}
			>
				{children}
			</ButtonFace>
		</ButtonPrimitive>
	);
}
/**
 * Pressable Base UI button with optional scale, ripple, hold-to-confirm, and
 * stateful copy/glyphs ({@link ButtonStatefulContent}).
 *
 * Hold / ripple mount a second inner tree so idle Login / navbar buttons skip
 * {@link useHoldPress}. Hold swallows `onClick` — use `onHoldComplete`.
 * `type` defaults to `"button"` while holding so a form cannot submit on a short press.
 * Ripple is skipped while holding or when reduced motion is on. `aria-haspopup` / `link` skip press scale.
 *
 * @example
 * ```tsx
 * <Button variant="secondary" size="sm">Save</Button>
 * ```
 *
 * @example Hold-to-confirm
 * ```tsx
 * <Button type="button" holdDuration={800} onHoldComplete={deleteRow}>
 *   Hold to delete
 * </Button>
 * ```
 */
export default function Button(props: ButtonProps): ReactNode {
	// Constants
	const holdWanted = typeof props.holdDuration === "number" && props.holdDuration > 0;

	return holdWanted || props.ripple ? <ButtonWithPressOverlay {...props} /> : <ButtonRoot {...props} />;
}
