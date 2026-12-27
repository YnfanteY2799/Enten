import { pickState, pressed, type PickKey } from "../../utils/filter.ts";
import { pickName } from "../../utils/drawerWords.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import PickChip from "./PickChip.tsx";

import type { TrayProps } from "./Tray.tsx";
import type { ReactNode } from "react";

/** The choices of one kind as chips, each with what it would leave. */
export default function Chips({ pick, values, mode, filter, left, onChange }: TrayProps & { pick: PickKey; values: ReadonlyArray<string> }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const picks = filter[pick];
	const counts = values.map((value) => left(pick, value));
	const most = Math.max(1, ...counts);

	return (
		<div className="flex flex-wrap gap-1.75">
			{values.map((value, index) => (
				<PickChip
					key={value}
					most={most}
					count={counts[index] ?? 0}
					state={pickState(picks, value)}
					name={pickName(pick, value, mode, t)}
					onPress={(): void => onChange({ [pick]: pressed(picks, value) })}
				/>
			))}
		</div>
	);
}
