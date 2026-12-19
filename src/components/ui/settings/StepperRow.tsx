import NumberStepper, { type NumberStepperProps } from "./NumberStepper.tsx";
import SettingRow from "./SettingRow.tsx";

import type { ReactNode } from "react";

type StepperRowProps = Omit<NumberStepperProps, "ariaLabel"> & {
	/** Also the field's accessible name. */
	title: string;
	hint?: ReactNode;
};

/**
 * A settings row with a number stepper.
 *
 * @example
 * ```tsx
 * <StepperRow title="Always keep free" unit="GB" min={5} max={500} step={5} value={15} onChange={setReserve} />
 * ```
 */
export default function StepperRow({ title, hint, ...stepper }: StepperRowProps): ReactNode {
	return (
		<SettingRow title={title} hint={hint}>
			<NumberStepper ariaLabel={title} {...stepper} />
		</SettingRow>
	);
}
