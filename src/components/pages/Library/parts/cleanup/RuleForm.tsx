import useCleanupSet, { USUAL, type CleanupTarget } from "../../utils/cleanup.ts";
import { cleanupLookOptions, libraryListOptions, type CleanupRule, type CleanupLook, type LibraryItem } from "@/api/Library/index.ts";
import { formatSizeBytes, isTauriRuntime } from "@/utils/functions/helpers.ts";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import NumberStepper from "@/components/ui/settings/NumberStepper.tsx";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useState, type ReactNode } from "react";

import type { Mode } from "@/types/common.ts";

type Kind = "none" | "clean" | "never";

type RuleFormProps = {
	mode: Mode;
	target: CleanupTarget;
	/** The one it has now. */
	was: CleanupRule | null;
	onBack: () => void;
};

/** How many series the look names. */
const NAMED = 4;

/** What would go now, by name unless it is the rule of one series. */
function CleanupSay({ look, items, isOne }: { look: CleanupLook | undefined; items: ReadonlyArray<LibraryItem>; isOne: boolean }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const titles = new Map(items.map((item) => [item.seriesId, item.title]));
	const named = (look?.series ?? []).slice(0, NAMED).flatMap((one) => titles.get(one.seriesId) ?? []);
	const more = (look?.series.length ?? 0) - named.length;

	return (
		<div role="status" className="rounded-[14px] bg-primary/8 px-4 py-3 text-[13.5px] leading-relaxed tabular-nums">
			<p className="font-medium">{look ? t("library.cleanup.look", { count: look.files, size: formatSizeBytes(look.bytes) }) : t("library.cleanup.looking")}</p>
			{named.length > 0 && !isOne && (
				<p className="text-foreground/80">{more > 0 ? t("library.cleanup.look.more", { list: named.join(", "), count: more }) : named.join(", ")}</p>
			)}
			<p className="mt-1 text-foreground/80">{t("library.cleanup.safe")}</p>
		</div>
	);
}

/**
 * One cleanup rule: nothing of its own, after some days, or never. Before it is saved it says what would go now (D-93).
 *
 * @example
 * ```tsx
 * <RuleForm mode="anime" target={EVERYTHING} was={null} onBack={back} />
 * ```
 */
export default function RuleForm({ mode, target, was, onBack }: RuleFormProps): ReactNode {
	const { seriesId, collectionId } = target;
	const all = seriesId === null && collectionId === null;

	// State
	const [kind, setKind] = useState<Kind>(was === null ? "clean" : was.never ? "never" : "clean");
	const [numbers, setNumbers] = useState<CleanupRule>({ ...(was ?? USUAL), never: false });

	// Hooks
	const t = useT();
	const { mutate, isPending } = useCleanupSet(mode, onBack);
	const { data: look } = useQuery({
		...cleanupLookOptions(mode, { seriesId, collectionId }, numbers),
		enabled: isTauriRuntime() && kind === "clean",
		placeholderData: keepPreviousData,
	});
	const { data: items = [] } = useQuery({ ...libraryListOptions(mode), enabled: isTauriRuntime() });

	// Constants
	const kinds: Array<Kind> = all ? ["none", "clean"] : ["none", "clean", "never"];

	// Functions
	function renderNumber(name: "days" | "keep", max: number): ReactNode {
		const label = t(`library.cleanup.${name}`, { mode });
		return (
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div className="min-w-0 flex-1">
					<p aria-hidden className="text-[14.5px] font-medium">
						{label}
					</p>
					<p className="text-[13px] text-pretty text-muted-foreground">{t(`library.cleanup.${name}.hint`, { mode })}</p>
				</div>
				<NumberStepper
					min={0}
					max={max}
					step={1}
					value={numbers[name]}
					ariaLabel={label}
					onChange={(value): void => setNumbers({ ...numbers, [name]: value })}
				/>
			</div>
		);
	}

	return (
		<form
			data-cleanup-form
			onSubmit={(event): void => {
				event.preventDefault();
				mutate({ target, was, rule: kind === "none" ? null : { ...numbers, never: kind === "never" } });
			}}
			className="flex flex-col gap-5 pt-5"
		>
			<Segmented
				aria-label={t("library.cleanup.kind")}
				value={kind}
				onValueChange={setKind}
				options={kinds.map((value) => ({ value, label: t(all && value === "none" ? "library.cleanup.kind.off" : `library.cleanup.kind.${value}`) }))}
			/>
			{kind === "clean" ? (
				<>
					{renderNumber("days", 365)}
					{renderNumber("keep", 99)}
					<CleanupSay look={look} items={items} isOne={Boolean(target.seriesId)} />
				</>
			) : (
				<p role="status" className="rounded-[14px] bg-primary/8 px-4 py-3 text-[13.5px] leading-relaxed">
					{t(kind === "never" ? "library.cleanup.never.hint" : all ? "library.cleanup.off.hint" : "library.cleanup.none.hint")}
				</p>
			)}
			<div className="flex justify-end gap-2">
				<Button type="button" variant="ghost" onClick={onBack} className="h-9 rounded-full px-4 text-[13px]">
					{t("series.cancel")}
				</Button>
				<Button type="submit" data-cleanup-save disabled={isPending} className="h-9 rounded-full px-5 text-[13px]">
					{t("library.cleanup.save")}
				</Button>
			</div>
		</form>
	);
}
