import {
	switchButtonAnimate,
	switchButtonClassName,
	switchButtonTransition,
	switchDataState,
	switchHiddenValue,
	switchTrackFillOpacity,
} from "@/components/ui/animated/form/switch/utils/switch-control-motion.ts";
import { toneCheckedTrackClass, type SwitchSize, type SwitchTone } from "@/components/ui/animated/form/switch/utils/switch-shared.ts";
import type { SwitchMotion, SwitchMotionConfig } from "@/components/ui/animated/form/switch/utils/switch-motion.ts";
import { SwitchTrackIcons } from "@/components/ui/animated/form/switch/parts/SwitchTrackIcons.tsx";
import { SwitchThumb } from "@/components/ui/animated/form/switch/parts/SwitchThumb.tsx";
import type { FormControlState } from "@/components/ui/animated/form/addons/form-control-state.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { m } from "motion/react";

import type { ReactNode, Ref } from "react";

export type SwitchControlProps = {
	id: string;
	name?: string;
	checked: boolean;
	busy: boolean;
	disabled: boolean;
	readOnly: boolean;
	required: boolean;
	tone: SwitchTone;
	size: SwitchSize;
	motionPreset: SwitchMotion;
	motion: SwitchMotionConfig;
	staticMotion: boolean;
	squish: boolean;
	shake: boolean;
	showIcons: boolean;
	effectiveState: FormControlState;
	accessibleName: string | undefined;
	ariaDescribedBy: string | undefined;
	ariaInvalid: boolean | undefined;
	uncheckedIcon?: ReactNode;
	checkedIcon?: ReactNode;
	metricsTrack: string;
	ref?: Ref<HTMLButtonElement>;
	onToggle: () => void;
	onPress: () => void;
	onRelease: () => void;
};

/**
 * The switch button itself: track, optional end-cap icons, and the sliding thumb.
 */
export function SwitchControl(props: SwitchControlProps): ReactNode {
	// Props
	const {
		id,
		name,
		checked,
		busy,
		disabled,
		readOnly,
		required,
		tone,
		size,
		motionPreset,
		motion,
		staticMotion,
		squish,
		shake,
		showIcons,
		effectiveState,
		accessibleName,
		ariaDescribedBy,
		ariaInvalid,
		uncheckedIcon,
		checkedIcon,
		metricsTrack,
		ref,
		onToggle,
		onPress,
		onRelease,
	} = props;

	// Constants
	const hiddenName = Boolean(name);
	const buttonClassName = switchButtonClassName({ readOnly, busy, effectiveState, metricsTrack });
	const buttonAnimate = switchButtonAnimate(staticMotion, squish, shake, motion);
	const buttonTransition = switchButtonTransition(staticMotion, motion);

	return (
		<span className="relative inline-flex shrink-0">
			{hiddenName ? <input type="hidden" name={name} value={switchHiddenValue(checked)} /> : null}
			<m.button
				ref={ref}
				id={id}
				type="button"
				role="switch"
				initial={false}
				data-size={size}
				data-motion={motionPreset}
				onClick={onToggle}
				onPointerUp={onRelease}
				onPointerDown={onPress}
				aria-checked={checked}
				onPointerLeave={onRelease}
				onPointerCancel={onRelease}
				aria-label={accessibleName}
				disabled={disabled || busy}
				aria-busy={busy || undefined}
				aria-describedby={ariaDescribedBy}
				data-loading={busy || undefined}
				aria-readonly={readOnly || undefined}
				aria-required={required || undefined}
				aria-invalid={ariaInvalid}
				data-readonly={readOnly || undefined}
				data-state={switchDataState(checked)}
				transition={buttonTransition}
				animate={buttonAnimate}
				className={buttonClassName}
			>
				<span aria-hidden className="absolute inset-0 rounded-full bg-muted-foreground/60" />
				<m.span
					aria-hidden
					initial={false}
					animate={{ opacity: switchTrackFillOpacity(checked) }}
					transition={motion.track}
					className={cn("absolute inset-0 rounded-full", toneCheckedTrackClass(tone))}
				/>
				{showIcons ? (
					<SwitchTrackIcons
						checked={checked}
						tone={tone}
						size={size}
						trackTransition={motion.track}
						uncheckedIcon={uncheckedIcon}
						checkedIcon={checkedIcon}
					/>
				) : null}
				<SwitchThumb checked={checked} busy={busy} squish={squish} staticMotion={staticMotion} size={size} motion={motion} />
			</m.button>
		</span>
	);
}
