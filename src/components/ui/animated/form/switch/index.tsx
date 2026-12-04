import { SIZES, toneCheckedIconClass, toneCheckedTrackClass, type SwitchSize, type SwitchTone } from "@/components/ui/animated/form/switch/utils/switch-shared";
import { DEFAULT_SWITCH_MOTION, SWITCH_MOTION, type SwitchMotion } from "@/components/ui/animated/form/switch/utils/switch-motion";
import { SwitchFieldChrome } from "@/components/ui/animated/form/switch/parts/SwitchFieldChrome.tsx";
import useFormControlState from "@/components/ui/animated/form/addons/use-form-control-state.ts";
import { toggleOffSound, toggleOnSound } from "@/utils/sound/sounds/toggle.ts";
import { useEffect, useId, useState, type ReactNode, type Ref } from "react";
import Loader from "@/components/ui/animated/Icons/loaders/index.tsx";
import useControlledState from "@/utils/hooks/useControlledState.ts";
import { m, MotionConfig, useReducedMotion } from "motion/react";
import { useSound } from "@/utils/sound/index.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { FormControlState } from "@/components/ui/animated/form/addons/form-control-state.ts";

export type SwitchProps = {
	/** Controlled on/off. Prefer with `onCheckedChange`. */
	checked?: boolean;
	/** Uncontrolled initial on/off. */
	defaultChecked?: boolean;
	/** Called with the new state when the switch is toggled. */
	onCheckedChange?: (checked: boolean) => void;
	/**
	 * Boolean field value for RHF `{...field}` spreads. Maps onto `checked`
	 * when `checked` is omitted.
	 */
	value?: boolean;
	/** RHF `{...field}` change handler — same payload as `onCheckedChange`. */
	onChange?: (checked: boolean) => void;
	/** Native form field name — renders a hidden input that tracks the value. */
	name?: string;
	/** Dims the switch and stops it from toggling. */
	disabled?: boolean;
	/** Shows state but refuses flips — no disabled opacity. */
	readOnly?: boolean;
	/** Marks the control required for assistive tech / form semantics. */
	required?: boolean;
	/** Locks the control and shows a busy thumb while a save is in flight. */
	loading?: boolean;
	/** Semantic track tone. @default `"default"` */
	tone?: SwitchTone;
	/** Track/thumb scale. @default `"default"` */
	size?: SwitchSize;
	/**
	 * Thumb travel + press feel.
	 * `throw` (default) · `bouncy` · `snappy` · `soft` · `elastic` · `slide` · `none`
	 */
	motion?: SwitchMotion;
	/** Visible text beside the switch, also its accessible name. */
	label?: ReactNode;
	/** Supporting copy under the label. */
	description?: ReactNode;
	/** Accessible name when there is no visible `label`. */
	ariaLabel?: string;
	/** Icon in the unchecked (left) end of the track. */
	uncheckedIcon?: ReactNode;
	/** Icon in the checked (right) end of the track. */
	checkedIcon?: ReactNode;
	/**
	 * `inline` — control + label in a row.
	 * `between` — settings row: label block left, switch right.
	 * @default `"inline"`
	 */
	layout?: "inline" | "between";
	/** Label side in `inline` layout. @default `"end"` */
	labelSide?: "start" | "end";
	/** Play a rising blip on, a falling one off. Off by default; a `SoundProvider` can mute it app-wide. */
	sound?: boolean;
	/** Classes merged onto the root element. */
	className?: string;
	id?: string;
	state?: FormControlState;
	errorMessage?: ReactNode;
	successMessage?: ReactNode;
	onStateChange?: (state: FormControlState) => void;
	/** FormStepper field bag. Chrome uses `state` / `errorMessage` — not a DOM attribute. */
	invalid?: boolean;
	"aria-describedby"?: string;
	"aria-invalid"?: boolean;
	/** Focus target — the switch button. */
	ref?: Ref<HTMLButtonElement>;
};

/**
 * On/off control with a bouncy thumb. Hold squashes toward the travel direction;
 * disabled presses shake; loading locks the thumb with a spinner.
 *
 * Boolean `value` + `onChange` is the RHF `{...field}` path. `layout="between"`
 * is the settings-row recipe (label left, switch right). `tone` provides a
 * semantic variant (`default` / `destructive`). `state` + feedback mirror the
 * rest of the animated form family.
 *
 * @example
 * ```tsx
 * <Switch label="Notifications" description="Push and email." checked={on} onCheckedChange={setOn} />
 * <Switch motion="snappy" layout="between" label="Dark mode" {...field} />
 * ```
 */
export function Switch(props: SwitchProps): ReactNode {
	// Props
	const {
		checked: checkedProp,
		defaultChecked = false,
		onCheckedChange,
		value,
		onChange,
		name,
		disabled = false,
		readOnly = false,
		required = false,
		loading = false,
		tone = "default",
		size = "default",
		motion: motionPreset = DEFAULT_SWITCH_MOTION,
		label,
		description,
		ariaLabel,
		uncheckedIcon,
		checkedIcon,
		layout = "inline",
		labelSide = "end",
		sound = false,
		className,
		id: idProp,
		state: stateProp = "idle",
		errorMessage,
		successMessage,
		onStateChange,
		invalid = false,
		"aria-describedby": ariaDescribedByProp,
		"aria-invalid": ariaInvalidProp,
		ref,
	} = props;

	// State
	const [isPressed, setIsPressed] = useState<boolean>(false);
	const [shake, setShake] = useState<boolean>(false);

	// Hooks
	const generatedId = useId();
	const reduce = useReducedMotion();
	const playOn = useSound(toggleOnSound, { enabled: sound });
	const playOff = useSound(toggleOffSound, { enabled: sound });
	const prefersReducedMotion = Boolean(reduce);

	// Constants
	const id = idProp ?? generatedId;
	const descriptionId = description ? `${id}-description` : undefined;
	const errorId = `${id}-error`;
	const successId = `${id}-success`;
	const metrics = SIZES[size];
	const motion = SWITCH_MOTION[motionPreset];
	const staticMotion = reduce || motionPreset === "none";
	const resolvedChecked = checkedProp ?? (typeof value === "boolean" ? value : undefined);
	const validationInvalid = invalid || ariaInvalidProp === true;
	const { effectiveState, isBusy, dismissSuccessOnEdit } = useFormControlState({
		state: stateProp,
		validationInvalid,
		onStateChange,
	});
	const busy = loading || isBusy;
	const canInteract = !disabled && !busy && !readOnly;
	const squish = canInteract && isPressed && !staticMotion;
	const accessibleName = ariaLabel ?? (typeof label === "string" ? label : undefined);
	const showError = effectiveState === "error" && Boolean(errorMessage);
	const showSuccess = effectiveState === "success" && Boolean(successMessage);
	const ariaInvalid = effectiveState === "error" ? true : ariaInvalidProp;
	const ariaDescribedBy =
		[ariaDescribedByProp, descriptionId, showError ? errorId : undefined, showSuccess ? successId : undefined].filter(Boolean).join(" ") || undefined;

	// Dependant Hooks
	const [checked, setChecked] = useControlledState({
		value: resolvedChecked,
		defaultValue: defaultChecked,
		onChange: (next: boolean): void => {
			onCheckedChange?.(next);
			onChange?.(next);
		},
	});

	// Functions
	function press(): void {
		setIsPressed(true);
	}

	function release(): void {
		setIsPressed(false);
	}

	function toggle(): void {
		if (!canInteract) return;
		dismissSuccessOnEdit();
		if (checked) playOff();
		else playOn();
		setChecked(!checked);
	}

	function clearShake(): void {
		setShake(false);
	}

	// Effects
	useEffect(() => {
		if (staticMotion || !disabled || !isPressed) return;
		setShake(true);
	}, [disabled, isPressed, staticMotion]);

	const control = (
		<span className="relative inline-flex shrink-0">
			{name !== undefined && name !== "" ? <input type="hidden" name={name} value={checked ? "true" : "false"} /> : null}
			<m.button
				ref={ref}
				id={id}
				type="button"
				role="switch"
				initial={false}
				data-size={size}
				data-motion={motionPreset}
				onClick={toggle}
				onPointerUp={release}
				onPointerDown={press}
				aria-checked={checked}
				onPointerLeave={release}
				onPointerCancel={release}
				aria-label={accessibleName}
				disabled={disabled || busy}
				aria-busy={busy || undefined}
				onAnimationComplete={clearShake}
				aria-describedby={ariaDescribedBy}
				data-loading={busy || undefined}
				aria-readonly={readOnly || undefined}
				aria-required={required || undefined}
				aria-invalid={ariaInvalid}
				data-readonly={readOnly || undefined}
				data-state={checked ? "checked" : "unchecked"}
				transition={staticMotion ? motion.press : { scale: motion.press, x: motion.shake }}
				animate={
					staticMotion
						? undefined
						: {
								scale: squish ? motion.pressScale : 1,
								x: shake ? [0, -3, 3, -2, 0] : 0,
							}
				}
				className={cn(
					"peer relative inline-flex shrink-0 cursor-pointer items-center rounded-full border border-transparent outline-none",
					"focus-visible:ring-3 focus-visible:ring-ring/50",
					"disabled:cursor-not-allowed disabled:opacity-60",
					readOnly && "cursor-default",
					busy && "cursor-wait",
					effectiveState === "success" && "border-green-600/60 ring-3 ring-green-600/20 dark:border-green-500/60 dark:ring-green-500/25",
					effectiveState === "error" && "border-destructive/60 ring-3 ring-destructive/20 dark:border-destructive/50 dark:ring-destructive/40",
					metrics.track,
				)}
			>
				<span aria-hidden className="absolute inset-0 rounded-full bg-muted-foreground/60" />
				<m.span
					aria-hidden
					initial={false}
					animate={{ opacity: checked ? 1 : 0 }}
					transition={motion.track}
					className={cn("absolute inset-0 rounded-full", toneCheckedTrackClass(tone))}
				/>
				{(uncheckedIcon || checkedIcon) && !busy ? (
					<span aria-hidden className={cn("pointer-events-none absolute inset-0 flex items-center justify-between", metrics.iconInset)}>
						<m.span
							initial={false}
							animate={{ opacity: checked ? 0 : 0.9 }}
							transition={motion.track}
							className={cn("grid place-items-center text-background", metrics.icon)}
						>
							{uncheckedIcon}
						</m.span>
						<m.span
							initial={false}
							animate={{ opacity: checked ? 0.9 : 0 }}
							transition={motion.track}
							className={cn("grid place-items-center", toneCheckedIconClass(tone), metrics.icon)}
						>
							{checkedIcon}
						</m.span>
					</span>
				) : null}
				<m.div
					initial={false}
					style={{ originX: checked ? 1 : 0, originY: 0.5 }}
					transition={
						staticMotion
							? motion.thumb
							: {
									x: motion.thumb,
									scaleX: motion.press,
									scaleY: motion.press,
								}
					}
					animate={{
						x: checked ? metrics.travel : 0,
						scaleX: squish ? motion.squishX : 1,
						scaleY: squish ? motion.squishY : 1,
					}}
					className={cn("pointer-events-none absolute grid place-items-center rounded-full bg-background shadow-md will-change-transform", metrics.thumb)}
				>
					{busy ? <Loader variant="ascii-line" size={metrics.loader} className="text-muted-foreground" /> : null}
				</m.div>
			</m.button>
		</span>
	);

	return (
		<MotionConfig reducedMotion="user">
			<SwitchFieldChrome
				id={id}
				control={control}
				className={className}
				label={label}
				description={description}
				descriptionId={descriptionId}
				layout={layout}
				labelSide={labelSide}
				effectiveState={effectiveState}
				showError={showError}
				showSuccess={showSuccess}
				errorId={errorId}
				successId={successId}
				errorMessage={errorMessage}
				successMessage={successMessage}
				prefersReducedMotion={prefersReducedMotion}
				isBusy={busy}
				isDisabled={disabled || busy}
				readOnly={readOnly}
			/>
		</MotionConfig>
	);
}

// Re-Exports
export type { SwitchMotion } from "@/components/ui/animated/form/switch/utils/switch-motion";
export type { SwitchSize, SwitchTone } from "@/components/ui/animated/form/switch/utils/switch-shared";
export { SWITCH_MOTIONS, DEFAULT_SWITCH_MOTION } from "@/components/ui/animated/form/switch/utils/switch-motion";
export { SWITCH_TONES } from "@/components/ui/animated/form/switch/utils/switch-shared";
