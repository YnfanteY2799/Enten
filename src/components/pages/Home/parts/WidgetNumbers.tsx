import { formatSizeBytes, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { homeBlockDataOptions } from "@/api/Home/index.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { useQuery } from "@tanstack/react-query";
import WidgetCard, { WidgetNothing } from "./WidgetCard.tsx";

import type { HomeBlock } from "@/api/Home/index.ts";
import type { ReactNode } from "react";

/**
 * This mode's library, counted: series, finished, watched or read, and on disk.
 *
 * @example
 * ```tsx
 * <WidgetNumbers block={block} />
 * ```
 */
export default function WidgetNumbers({ block }: { block: HomeBlock }): ReactNode {
	// Props
	const { id, mode } = block;

	// Hooks
	const { t, intl } = useIntl();
	const { data } = useQuery({ ...homeBlockDataOptions(mode, id), enabled: isTauriRuntime() });

	// Constants
	const numbers = data?.numbers;

	if (!numbers || numbers.series === 0) {
		return <WidgetCard block={block}>{data && <WidgetNothing>{t("home.widget.numbers.none")}</WidgetNothing>}</WidgetCard>;
	}

	const facts = [
		{ key: "series", value: numbers.series },
		{ key: "finished", value: numbers.finished },
		{ key: "done", value: numbers.done },
		{ key: "onDisk", value: numbers.onDisk },
	] as const;
	return (
		<WidgetCard block={block} className="justify-between gap-4">
			<dl className="m-0 grid grid-cols-2 gap-x-5 gap-y-4 @lg:grid-cols-4">
				{facts.map(({ key, value }) => (
					<div key={key} className="flex min-w-0 flex-col-reverse justify-end">
						<dt className="text-[12.5px] text-muted-foreground">{t(`home.widget.numbers.${key}`, { mode, count: value })}</dt>
						<dd className="m-0 font-heading text-[30px] leading-tight font-bold tabular-nums">{intl.formatNumber(value)}</dd>
					</div>
				))}
			</dl>
			<p className="text-[13px] text-foreground/75 tabular-nums">{t("home.widget.numbers.size", { size: formatSizeBytes(numbers.bytes) })}</p>
		</WidgetCard>
	);
}
