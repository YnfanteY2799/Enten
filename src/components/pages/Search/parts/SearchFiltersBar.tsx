import { emptyFilters, filtersActive, RESOLUTION_STEPS, SEEDER_STEPS, type SearchSort } from "../utils/index.ts";
import { useEffect, useEffectEvent, useState, type ReactNode } from "react";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import Switch from "@/components/ui/animated/form/switch/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import Input from "@/components/ui/animated/form/input/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { SearchFilters } from "@/api/Search/index.ts";

type SearchFiltersBarProps = {
	open: boolean;
	sort: SearchSort;
	filters: SearchFilters;
	onOpenChange: (open: boolean) => void;
	onChange: (next: SearchFilters) => void;
	onSortChange: (sort: SearchSort) => void;
};

/**
 * F1 drawer filters: resolution, group, trusted, min seeders, plus sort.
 *
 * @example
 * ```tsx
 * <SearchFiltersBar filters={filters} sort={sort} open={open} onOpenChange={setOpen} onChange={setFilters} onSortChange={setSort} />
 * ```
 */
export default function SearchFiltersBar({ filters, sort, open, onOpenChange, onChange, onSortChange }: SearchFiltersBarProps): ReactNode {
	// State
	const [groupDraft, setGroupDraft] = useState<string>(filters.group ?? "");

	// Hooks
	const t = useT();

	// Constants
	const active = filtersActive(filters);
	const trustedOnly = filters.trustedOnly === true;
	const minSeeders = filters.minSeeders ?? 0;
	const resolution = filters.resolution ?? "";

	// Memoized Functions
	const commitGroup = useEffectEvent((value: string): void => {
		const trimmed = value.trim();
		const current = filters.group?.trim() ?? "";
		if (trimmed === current) return;
		onChange({ ...filters, group: trimmed || null });
	});

	// Effects
	useEffect(() => {
		const id = window.setTimeout((): void => commitGroup(groupDraft), 350);
		return (): void => window.clearTimeout(id);
	}, [groupDraft]);

	return (
		<div className="flex flex-col gap-3">
			<div className="flex flex-wrap items-center gap-2">
				<Button
					size="sm"
					type="button"
					onClick={(): void => onOpenChange(!open)}
					variant={open || active ? "secondary" : "outline"}
					className={cn("rounded-full", active && "border-primary/40 bg-primary/10")}
				>
					{t("search.filters")}
				</Button>
				{active && (
					<Button
						size="sm"
						type="button"
						variant="ghost"
						className="rounded-full"
						onClick={(): void => {
							setGroupDraft("");
							onChange(emptyFilters(filters.batches ?? null));
						}}
					>
						{t("search.filters.clear")}
					</Button>
				)}
				<div className="ml-auto flex flex-wrap items-center gap-2">
					<span className="text-[12px] text-muted-foreground">{t("search.filters.sort")}</span>
					<Segmented
						size="sm"
						aria-label={t("search.filters.sort")}
						value={sort}
						onValueChange={onSortChange}
						options={[
							{ value: "seeders", label: t("search.filters.sort.seeders") },
							{ value: "size", label: t("search.filters.sort.size") },
							{ value: "date", label: t("search.filters.sort.date") },
						]}
					/>
				</div>
			</div>
			{open && (
				<div className="flex flex-col gap-4 rounded-2xl border border-border/70 bg-card/50 px-4 py-4">
					<div className="flex flex-col gap-2">
						<span className="text-[12.5px] text-muted-foreground">{t("search.filters.resolution")}</span>
						<div className="flex flex-wrap gap-2">
							<button type="button" className={chipClass(!resolution)} onClick={(): void => onChange({ ...filters, resolution: null })}>
								{t("search.filters.any")}
							</button>
							{RESOLUTION_STEPS.map((step) => (
								<button key={step} type="button" className={chipClass(resolution === step)} onClick={(): void => onChange({ ...filters, resolution: step })}>
									{`${step}p`}
								</button>
							))}
						</div>
					</div>

					<Input
						size="sm"
						radius="lg"
						value={groupDraft}
						autoComplete="off"
						spellCheck={false}
						labelPlacement="outside-top"
						onValueChange={setGroupDraft}
						label={t("search.filters.group")}
						placeholder={t("search.filters.groupPlaceholder")}
					/>

					<div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
						<div className="flex items-center justify-between gap-3 sm:justify-start">
							<span className="text-[13.5px] font-medium">{t("search.filters.trusted")}</span>
							<Switch
								checked={trustedOnly}
								ariaLabel={t("search.filters.trusted")}
								onCheckedChange={(checked: boolean): void => onChange({ ...filters, trustedOnly: checked ? true : null })}
							/>
						</div>
						<div className="flex flex-wrap items-center gap-2">
							<span className="text-[12.5px] text-muted-foreground">{t("search.filters.minSeeders")}</span>
							{SEEDER_STEPS.map((step) => (
								<button
									key={step}
									type="button"
									className={chipClass(minSeeders === step)}
									onClick={(): void => onChange({ ...filters, minSeeders: step === 0 ? null : step })}
								>
									{step === 0 ? t("search.filters.minSeedersNone") : String(step)}
								</button>
							))}
						</div>
					</div>
				</div>
			)}
		</div>
	);
}

function chipClass(active: boolean): string {
	return cn(
		"rounded-full border px-3 py-1 text-[12.5px] tabular-nums transition-colors",
		active ? "border-primary/45 bg-primary/10 text-foreground" : "border-border/70 text-muted-foreground hover:border-border hover:text-foreground",
	);
}
