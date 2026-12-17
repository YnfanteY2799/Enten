import { DEFAULT_SWITCH_MOTION, type SwitchMotion } from "@/components/ui/animated/form/switch/utils/switch-motion.ts";
import { deriveSwitchView, resolveSwitchChecked } from "@/components/ui/animated/form/switch/utils/switch-derive.ts";
import { SwitchFieldChrome } from "@/components/ui/animated/form/switch/parts/SwitchFieldChrome.tsx";
import useFormControlState from "@/components/ui/animated/form/addons/use-form-control-state.ts";
import { SwitchControl } from "@/components/ui/animated/form/switch/parts/SwitchControl.tsx";
import { toggleOffSound, toggleOnSound } from "@/utils/sound/sounds/toggle.ts";
import useControlledState from "@/utils/hooks/useControlledState.ts";
import { useId, useState, type ReactNode, type Ref } from "react";
import { MotionConfig, useReducedMotion } from "motion/react";
import { useSound } from "@/utils/sound/index.tsx";

import type { SwitchSize, SwitchTone } from "@/components/ui/animated/form/switch/utils/switch-shared.ts";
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
export default function Switch(props: SwitchProps): ReactNode {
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

	// Hooks
	const generatedId = useId();
	const reduce = useReducedMotion();
	const playOn = useSound(toggleOnSound, { enabled: sound });
	const playOff = useSound(toggleOffSound, { enabled: sound });

	// Constants
	const resolvedChecked = resolveSwitchChecked(checkedProp, value);
	const validationInvalid = invalid || ariaInvalidProp === true;

	// Dependant Hooks
	const { effectiveState, isBusy, dismissSuccessOnEdit } = useFormControlState({
		state: stateProp,
		validationInvalid,
		onStateChange,
	});
	const view = deriveSwitchView({
		idProp,
		generatedId,
		description,
		size,
		motionPreset,
		reduce,
		loading,
		isBusy,
		disabled,
		readOnly,
		isPressed,
		ariaLabel,
		label,
		effectiveState,
		errorMessage,
		successMessage,
		ariaDescribedByProp,
		ariaInvalidProp,
		uncheckedIcon,
		checkedIcon,
	});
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
		if (!view.canInteract) return;
		dismissSuccessOnEdit();
		if (checked) playOff();
		else playOn();
		setChecked(!checked);
	}

	return (
		<MotionConfig reducedMotion="user">
			<SwitchFieldChrome
				id={view.id}
				control={
					<SwitchControl
						id={view.id}
						name={name}
						checked={checked}
						busy={view.busy}
						disabled={disabled}
						readOnly={readOnly}
						required={required}
						tone={tone}
						size={size}
						motionPreset={motionPreset}
						motion={view.motion}
						staticMotion={view.staticMotion}
						squish={view.squish}
						shake={view.shake}
						showIcons={view.showIcons}
						effectiveState={effectiveState}
						accessibleName={view.accessibleName}
						ariaDescribedBy={view.ariaDescribedBy}
						ariaInvalid={view.ariaInvalid}
						uncheckedIcon={uncheckedIcon}
						checkedIcon={checkedIcon}
						metricsTrack={view.metrics.track}
						ref={ref}
						onToggle={toggle}
						onPress={press}
						onRelease={release}
					/>
				}
				className={className}
				label={label}
				description={description}
				descriptionId={view.descriptionId}
				layout={layout}
				labelSide={labelSide}
				effectiveState={effectiveState}
				showError={view.showError}
				showSuccess={view.showSuccess}
				errorId={view.errorId}
				successId={view.successId}
				errorMessage={errorMessage}
				successMessage={successMessage}
				prefersReducedMotion={Boolean(reduce)}
				isBusy={view.busy}
				isDisabled={disabled || view.busy}
				readOnly={readOnly}
			/>
		</MotionConfig>
	);
}

// Re-Exports
export type { SwitchMotion } from "@/components/ui/animated/form/switch/utils/switch-motion.ts";
export type { SwitchSize, SwitchTone } from "@/components/ui/animated/form/switch/utils/switch-shared.ts";
export { SWITCH_MOTIONS, DEFAULT_SWITCH_MOTION } from "@/components/ui/animated/form/switch/utils/switch-motion.ts";
export { SWITCH_TONES } from "@/components/ui/animated/form/switch/utils/switch-shared.ts";
