import Segmented, { type SegmentedOption } from "@/components/ui/animated/form/segmented/index.tsx";
import SettingRow from "./SettingRow.tsx";

import type { ReactNode } from "react";

type SegmentedRowProps<T extends string> = {
	value: T;
	/** Also the group's accessible name. */
	title: string;
	hint?: ReactNode;
	disabled?: boolean;
	onChange: (value: T) => void;
	options: Array<SegmentedOption<T>>;
};

/**
 * A settings row with a segmented choice.
 *
 * @example
 * ```tsx
 * <SegmentedRow title="Then" value={action} options={[{ value: "pause", label: "Pause" }]} onChange={setAction} />
 * ```
 */
export default function SegmentedRow<T extends string>({ title, hint, value, options, disabled, onChange }: SegmentedRowProps<T>): ReactNode {
	return (
		<SettingRow title={title} hint={hint}>
			<Segmented aria-label={title} value={value} options={options} disabled={disabled} onValueChange={onChange} />
		</SettingRow>
	);
}
