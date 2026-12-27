import { pickState, pressed, type PickKey } from "../../utils/filter.ts";
import { pickName } from "../../utils/drawerWords.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import PickChip from "./PickChip.tsx";

import type { TrayProps } from "./Tray.tsx";
import type { ReactNode } from "react";

/** The choices of one kind as chips, each with what it would leave. */
export default function Chips({ pick, values, mode, filter, names, left, onChange }: TrayProps & { pick: PickKey; values: ReadonlyArray<string> }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const picks = filter[pick];

	return (
		<div className="flex flex-wrap gap-1.5">
			{values.map((value) => (
				<PickChip
					key={value}
					count={left(pick, value)}
					state={pickState(picks, value)}
					name={pickName(pick, value, mode, t, names)}
					onPress={(): void => onChange({ [pick]: pressed(picks, value) })}
				/>
			))}
		</div>
	);
}
