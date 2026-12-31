import { ArrowDownIcon, ArrowUpIcon, PlusIcon, XIcon } from "@phosphor-icons/react";
import { groupName, waitText } from "../../utils/words.ts";
import { groupKey, WAITS, withGroup } from "../../utils/prefs.ts";
import { ANY, TRUSTED, type GroupWait } from "@/api/Rules/index.ts";
import { FIELD_CLASS, FOCUS_RING } from "@/utils/consts/classes.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useId, useState, type ReactNode } from "react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import Select from "@/components/ui/Select.tsx";

type GroupOrderProps = {
	groups: ReadonlyArray<GroupWait>;
	onChange: (groups: Array<GroupWait>) => void;
	/** Groups that have brought out this series, to pick from. */
	known?: ReadonlyArray<string>;
	/** What counts while the list is empty. */
	empty: string;
};

/** How many known groups are offered beside the field. */
const OFFERED = 4;
const ICON =
	"grid size-8 shrink-0 place-items-center rounded-full text-foreground/60 transition-colors hover:bg-foreground/8 hover:text-foreground disabled:opacity-30";
const OFFER =
	"inline-flex h-8 items-center gap-1.5 rounded-full border border-dashed border-border px-3 text-[13px] font-medium text-foreground/80 transition-colors hover:bg-foreground/8 hover:text-foreground";

/**
 * The groups in the order they are wanted, each with how long to wait for the ones over it (`trackers-rules.md` §5).
 *
 * @example
 * ```tsx
 * <GroupOrder groups={prefs.groups} known={["SubsPlease"]} empty="Any group" onChange={(groups) => patch({ groups })} />
 * ```
 */
export default function GroupOrder({ groups, onChange, known = [], empty }: GroupOrderProps): ReactNode {
	// State
	const [draft, setDraft] = useState<string>("");

	// Hooks
	const t = useT();
	const listId = useId();

	// Constants
	const taken = new Set(groups.map(({ name }) => groupKey(name)));
	const free = known.filter((name) => !taken.has(groupKey(name)));
	const offers = [...free.slice(0, OFFERED), TRUSTED, ANY].filter((name) => !taken.has(groupKey(name)));
	const closed = groups.length > 0 && !taken.has(groupKey(ANY));

	// Functions
	function add(name: string): void {
		const clean = name.trim();
		if (clean !== "" && !taken.has(groupKey(clean))) onChange(withGroup(groups, clean));
		setDraft("");
	}

	function move(at: number, by: -1 | 1): void {
		const next = [...groups];
		const [one] = next.splice(at, 1);
		if (one) next.splice(at + by, 0, one);
		onChange(next);
	}

	function setWait(at: number, minutes: number): void {
		onChange(groups.map((one, index) => (index === at ? { ...one, afterMin: minutes } : one)));
	}

	return (
		<div data-group-order className="flex flex-col gap-3">
			{groups.length === 0 ? (
				<p className="text-[13.5px] text-muted-foreground">{empty}</p>
			) : (
				<ol className="m-0 list-none divide-y divide-border/50 rounded-[18px] border border-border/60 p-0 px-3">
					{groups.map(({ name, afterMin }, at) => {
						const label = groupName(name, t);
						const waits = WAITS.includes(afterMin) ? WAITS : [...WAITS, afterMin].sort((a, b) => a - b);
						return (
							<li key={name} data-group={name} className="flex items-center gap-2 py-2 max-sm:flex-wrap">
								<span className="w-5 shrink-0 text-center text-[13px] text-muted-foreground tabular-nums">{at + 1}</span>
								<span title={label} className="min-w-24 flex-1 truncate text-[14px] font-semibold">
									{label}
								</span>
								<Select
									value={String(afterMin)}
									ariaLabel={t("rules.wait.label", { name: label })}
									onChange={(next): void => setWait(at, Number(next))}
									options={waits.map((minutes) => ({
										value: String(minutes),
										label: minutes === 0 ? t("rules.wait.none") : t("rules.wait.after", { wait: waitText(minutes, t) }),
									}))}
								/>
								<button
									type="button"
									disabled={at === 0}
									aria-label={t("rules.group.up", { name: label })}
									onClick={(): void => move(at, -1)}
									className={cn(FOCUS_RING, ICON)}
								>
									<ArrowUpIcon aria-hidden weight="bold" className="size-3.5" />
								</button>
								<button
									type="button"
									disabled={at === groups.length - 1}
									aria-label={t("rules.group.down", { name: label })}
									onClick={(): void => move(at, 1)}
									className={cn(FOCUS_RING, ICON)}
								>
									<ArrowDownIcon aria-hidden weight="bold" className="size-3.5" />
								</button>
								<button
									type="button"
									aria-label={t("rules.group.remove", { name: label })}
									onClick={(): void => onChange(groups.filter((_, index) => index !== at))}
									className={cn(FOCUS_RING, ICON)}
								>
									<XIcon aria-hidden weight="bold" className="size-3.5" />
								</button>
							</li>
						);
					})}
				</ol>
			)}
			<div className="flex flex-wrap items-center gap-2">
				<input
					type="text"
					value={draft}
					list={listId}
					maxLength={80}
					autoComplete="off"
					spellCheck={false}
					aria-label={t("rules.group.add")}
					placeholder={t("rules.group.add")}
					className={cn(FIELD_CLASS, "w-44")}
					onChange={(event): void => setDraft(event.target.value)}
					onKeyDown={(event): void => {
						if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
						// The form around it is not finished.
						event.preventDefault();
						add(draft);
					}}
				/>
				<datalist id={listId}>
					{free.map((name) => (
						<option key={name} value={name} />
					))}
				</datalist>
				{draft.trim() !== "" && (
					<Button type="button" variant="outline" onClick={(): void => add(draft)} className="h-8 rounded-full px-4 text-[13px]">
						{t("rules.add")}
					</Button>
				)}
				{offers.map((name) => (
					<button key={name} type="button" data-offer={name} onClick={(): void => add(name)} className={cn(FOCUS_RING, OFFER)}>
						<PlusIcon aria-hidden weight="bold" className="size-3" />
						{groupName(name, t)}
					</button>
				))}
			</div>
			{groups.length > 0 && (
				<p className="text-[12.5px] leading-snug text-pretty text-muted-foreground">{t(closed ? "rules.group.closed" : "rules.group.hint")}</p>
			)}
		</div>
	);
}
