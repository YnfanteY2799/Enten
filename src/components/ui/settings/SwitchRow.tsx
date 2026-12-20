import Switch from "@/components/ui/animated/form/switch/index.tsx";
import SettingRow from "./SettingRow.tsx";

import type { ReactNode } from "react";

type SwitchRowProps = {
	/** Also the switch's accessible name. */
	title: string;
	hint?: ReactNode;
	checked: boolean;
	disabled?: boolean;
	onChange: (checked: boolean) => void;
};

/**
 * A settings row with a switch.
 *
 * @example
 * ```tsx
 * <SwitchRow title="Keep seeding private torrents" checked={on} onChange={setOn} />
 * ```
 */
export default function SwitchRow({ title, hint, checked, disabled, onChange }: SwitchRowProps): ReactNode {
	return (
		<SettingRow title={title} hint={hint}>
			<Switch disabled={disabled} checked={checked} ariaLabel={title} onCheckedChange={onChange} />
		</SettingRow>
	);
}
