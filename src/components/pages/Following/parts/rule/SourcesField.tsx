import { useT } from "@/utils/i18n/IntlProvider.tsx";
import Fold from "@/components/pages/Search/parts/Fold.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { Source } from "@/api/Sources/index.ts";
import type { ReactNode } from "react";

type Picked = { sourceIds: Array<string>; backupSourceIds: Array<string> };

type SourcesFieldProps = Picked & {
	installed: ReadonlyArray<Source>;
	onChange: (next: Picked) => void;
};

type Chip = { id: string; name: string };

type ChipsProps = { chips: ReadonlyArray<Chip>; picked: ReadonlyArray<string>; onToggle: (id: string) => void };

function Chips({ chips, picked, onToggle }: ChipsProps): ReactNode {
	// Constants
	const on = new Set(picked);

	return (
		<div className="mt-2 flex flex-wrap gap-2">
			{chips.map(({ id, name }) => (
				<button
					key={id}
					type="button"
					aria-pressed={on.has(id)}
					onClick={(): void => onToggle(id)}
					className={cn(
						FOCUS_RING,
						"h-8 max-w-full truncate rounded-full border px-3.5 text-[13px] font-medium transition-colors",
						on.has(id) ? "border-primary bg-primary text-primary-foreground" : "border-border/70 hover:bg-foreground/8",
					)}
				>
					{name}
				</button>
			))}
		</div>
	);
}

/**
 * Which sources a rule asks, and which ones stand behind them when none of those answers (F178). Without a pick all of them are asked, so
 * there is nothing to stand behind.
 *
 * Trap: a picked source that was removed still has a chip. Without it the rule would ask nobody, and nothing here would say why.
 *
 * @example
 * ```tsx
 * <SourcesField installed={installed} sourceIds={rule.sourceIds} backupSourceIds={rule.backupSourceIds} onChange={(next) => setRule({ ...rule, ...next })} />
 * ```
 */
export default function SourcesField({ installed, sourceIds, backupSourceIds, onChange }: SourcesFieldProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const asked = new Set(sourceIds);
	const used = new Set([...sourceIds, ...backupSourceIds]);
	const shown = installed.filter((source) => source.enabled || used.has(source.id)).map(({ id, name }): Chip => ({ id, name }));
	const gone = [...used].filter((id) => !installed.some((source) => source.id === id)).map((id): Chip => ({ id, name: t("rules.sources.gone") }));
	const chips = [...shown, ...gone];
	const first = chips.filter(({ id }) => shown.some((one) => one.id === id) || asked.has(id));
	const behind = chips.filter(({ id }) => !asked.has(id));
	if (chips.length < 2 && sourceIds.length === 0) return null;

	// Functions
	function toggleFirst(id: string): void {
		const picked = sourceIds.includes(id) ? sourceIds.filter((one) => one !== id) : [...sourceIds, id];
		const taken = new Set(picked);
		onChange({ sourceIds: picked, backupSourceIds: backupSourceIds.filter((one) => !taken.has(one)) });
	}

	function toggleBehind(id: string): void {
		const picked = backupSourceIds.includes(id) ? backupSourceIds.filter((one) => one !== id) : [...backupSourceIds, id];
		onChange({ sourceIds, backupSourceIds: picked });
	}

	return (
		<div data-rule-sources className="border-b border-border/50 py-3.5">
			<fieldset className="m-0 border-0 p-0">
				<legend className="float-left w-full p-0 text-[13.5px] font-medium">{t("rules.sources")}</legend>
				<p className="clear-both mt-0.5 text-[12px] leading-snug text-muted-foreground">
					{t(sourceIds.length === 0 ? "rules.sources.all" : "rules.sources.some")}
				</p>
				<Chips chips={first} picked={sourceIds} onToggle={toggleFirst} />
			</fieldset>
			<Fold open={sourceIds.length > 0 && behind.length > 0}>
				<fieldset data-rule-behind className="m-0 border-0 p-0 pt-4">
					<legend className="float-left w-full p-0 text-[13.5px] font-medium">{t("rules.sources.behind")}</legend>
					<p className="clear-both mt-0.5 text-[12px] leading-snug text-muted-foreground">{t("rules.sources.behind.hint")}</p>
					<Chips chips={behind} picked={backupSourceIds} onToggle={toggleBehind} />
				</fieldset>
			</Fold>
		</div>
	);
}
