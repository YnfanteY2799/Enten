import Button from "@/components/ui/animated/form/button/index.tsx";
import Switch from "@/components/ui/animated/form/switch/index.tsx";
import { relative } from "@/components/pages/Home/utils/words.ts";
import { FIELD_CLASS } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { useId, useState, type ReactNode } from "react";
import { cn } from "@/utils/functions/helpers.ts";
import { PlusIcon } from "@phosphor-icons/react";
import useGroups from "../../utils/useGroups.ts";

import type { Mode } from "@/types/common.ts";

type SwitchLineProps = { label: string; name: string; checked: boolean; onChange: (checked: boolean) => void };

function SwitchLine({ label, name, checked, onChange }: SwitchLineProps): ReactNode {
	return (
		<div className="flex items-center justify-between gap-4 text-[13.5px]">
			<span>{label}</span>
			<Switch size="sm" checked={checked} ariaLabel={`${label}: ${name}`} onCheckedChange={onChange} />
		</div>
	);
}

/**
 * The groups that are followed: when each last brought something out, and whether Enten fetches it. The second switch is only there with the
 * first (`trackers-rules.md` §8).
 *
 * @example
 * ```tsx
 * <GroupRows mode="anime" now={now} />
 * ```
 */
export default function GroupRows({ mode, now }: { mode: Mode; now: number }): ReactNode {
	// State
	const [name, setName] = useState<string>("");

	// Hooks
	const { t, intl } = useIntl();
	const fieldId = useId();
	const { groups, follow, unfollow, change } = useGroups(mode);

	// Functions
	function add(): void {
		if (!name.trim()) return;
		follow(name.trim());
		setName("");
	}

	return (
		<section aria-labelledby="following-groups" data-groups>
			<h3 id="following-groups" className="font-heading text-[19px] font-bold">
				{t("following.groups")}
			</h3>
			<p className="text-[13.5px] text-pretty text-muted-foreground">{t("following.groups.hint", { mode })}</p>
			<form
				className="mt-3 flex max-w-md gap-2"
				onSubmit={(event): void => {
					event.preventDefault();
					add();
				}}
			>
				<label htmlFor={fieldId} className="sr-only">
					{t("following.groups.name")}
				</label>
				<input
					id={fieldId}
					value={name}
					spellCheck={false}
					autoComplete="off"
					placeholder={t("following.groups.name")}
					className={cn(FIELD_CLASS, "h-9 min-w-0 flex-1")}
					onChange={(event): void => setName(event.target.value)}
				/>
				<Button type="submit" variant="outline" disabled={!name.trim()} className="h-9 rounded-full px-4 text-[13px]">
					<PlusIcon aria-hidden weight="bold" className="size-3.5" />
					{t("rules.follow")}
				</Button>
			</form>
			{groups && groups.length > 0 && (
				<ul className="m-0 mt-2 list-none divide-y divide-border/50 p-0">
					{groups.map((group) => (
						<li key={group.id} data-group={group.name} className="py-3.5">
							<div className="flex items-start justify-between gap-4">
								<div className="min-w-0">
									<p title={group.name} className="truncate text-[15px] font-semibold">
										{group.name}
									</p>
									<p className="text-[13.5px] text-muted-foreground tabular-nums">
										{group.lastDropAt === null
											? t("following.groups.quiet")
											: t("following.groups.last", { when: relative(Math.min(group.lastDropAt, now), intl, now) })}
									</p>
								</div>
								<Button
									type="button"
									variant="ghost"
									onClick={(): void => unfollow(group)}
									aria-label={`${t("rules.unfollow")}: ${group.name}`}
									className="-mr-3.5 h-8 shrink-0 rounded-full px-3.5 text-[13px]"
								>
									{t("rules.unfollow")}
								</Button>
							</div>
							<div className="mt-2 flex flex-col gap-2">
								<SwitchLine
									name={group.name}
									checked={group.download}
									label={t("following.groups.download", { mode })}
									onChange={(download): void => change(group, { download })}
								/>
								{group.download && (
									<SwitchLine
										name={group.name}
										checked={group.newSeries}
										label={t("following.groups.newSeries")}
										onChange={(newSeries): void => change(group, { newSeries })}
									/>
								)}
							</div>
						</li>
					))}
				</ul>
			)}
			{groups && groups.length === 0 && <p className="mt-4 max-w-[52ch] text-[14px] text-pretty text-muted-foreground">{t("following.groups.none")}</p>}
		</section>
	);
}
