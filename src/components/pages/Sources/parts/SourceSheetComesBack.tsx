import Switch from "@/components/ui/animated/form/switch/index.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { Source, SourceHealthSnapshot } from "@/api/Sources/index.ts";
import type { ReactNode } from "react";

type SourceSheetComesBackProps = {
	source: Source;
	health: SourceHealthSnapshot | null;
	disabled: boolean;
	onChange: (waits: boolean) => void;
};

/**
 * *Switch it back on when it answers*. Offered while it is resting and did not answer last: one that answers would be back at the next check.
 *
 * @example
 * ```tsx
 * <SourceSheetComesBack source={source} health={health} disabled={false} onChange={setWaits} />
 * ```
 */
export default function SourceSheetComesBack({ source, health, disabled, onChange }: SourceSheetComesBackProps): ReactNode {
	// Hooks
	const t = useT();
	const scheduled = useSettingsSlice("sources").value.checkEvery !== "never";

	// Constants
	const { enabled, waitsToAnswer } = source;
	const silent = source.health === "failing" || health?.lastOk === false;

	if (enabled || !(waitsToAnswer || silent)) return null;
	return (
		<section className="-mt-2 flex items-center justify-between gap-3" data-test="sheet-comes-back">
			<div>
				<div className="text-[14px] font-medium">{t("sources.sheet.comesBack")}</div>
				<p className="text-[12.5px] text-muted-foreground">{t(scheduled ? "sources.sheet.comesBackHint" : "sources.sheet.comesBackNever")}</p>
			</div>
			<Switch
				checked={waitsToAnswer}
				disabled={disabled || (!scheduled && !waitsToAnswer)}
				ariaLabel={t("sources.sheet.comesBack")}
				onCheckedChange={onChange}
			/>
		</section>
	);
}
