import { ProhibitIcon, ScalesIcon, ShieldCheckIcon } from "@phosphor-icons/react";

import type { SafetyLevel } from "@/api/Safety/index.ts";
import type { SegmentedOption } from "@/components/ui/animated/form/segmented/index.tsx";
import type { useT } from "@/utils/i18n/IntlProvider.tsx";

const LEVELS: ReadonlyArray<{ value: SafetyLevel; Icon: typeof ScalesIcon }> = [
	{ value: "strict", Icon: ShieldCheckIcon },
	{ value: "balanced", Icon: ScalesIcon },
	{ value: "off", Icon: ProhibitIcon },
];

/**
 * The three safety levels (F31) as segmented options, each with its icon. Settings → Safety and the Downloads sheet both use them.
 *
 * @example
 * ```tsx
 * <SegmentedRow title="Policy" value={safety.level} options={safetyLevelOptions(t)} onChange={setLevel} />
 * ```
 */
export function safetyLevelOptions(t: ReturnType<typeof useT>): Array<SegmentedOption<SafetyLevel>> {
	return LEVELS.map(({ value, Icon }) => ({
		value,
		label: (
			<span className="inline-flex items-center gap-1.5">
				<Icon weight="bold" className="size-3.5" aria-hidden />
				{t(`settings.safety.level.${value}`)}
			</span>
		),
	}));
}
