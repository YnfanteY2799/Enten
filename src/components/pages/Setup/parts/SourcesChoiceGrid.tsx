import { CheckIcon, FloppyDiskIcon, GlobeHemisphereEastIcon, LinkSimpleIcon, SkipForwardIcon } from "@phosphor-icons/react";
import type { SetupSourcesChoice } from "@/components/pages/Setup/utils/setup.ts";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { cn } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import type { ReactNode } from "react";

type ChoiceOption = { mark: string; bodyKey: string; titleKey: string; value: SetupSourcesChoice; Icon: typeof GlobeHemisphereEastIcon };

type SourcesChoiceGridProps = {
	choice: SetupSourcesChoice;
	onPick: (next: SetupSourcesChoice) => void;
};

const CHOICES: ReadonlyArray<ChoiceOption> = [
	{ value: "repo", mark: "庫", titleKey: "setup.sources.repo", bodyKey: "setup.sources.repoBody", Icon: GlobeHemisphereEastIcon },
	{ value: "feed", mark: "線", titleKey: "setup.sources.feed", bodyKey: "setup.sources.feedBody", Icon: LinkSimpleIcon },
	{ value: "mihon", mark: "移", titleKey: "setup.sources.mihon", bodyKey: "setup.sources.mihonBody", Icon: FloppyDiskIcon },
	{ value: "skip", mark: "後", titleKey: "setup.sources.skip", bodyKey: "setup.sources.skipBody", Icon: SkipForwardIcon },
];

/**
 * Radio grid for Setup sources: repo, feed, Mihon, or skip.
 */
export default function SourcesChoiceGrid({ choice, onPick }: SourcesChoiceGridProps): ReactNode {
	// Hooks
	const t = useT();
	const reduce = Boolean(useReducedMotion());

	return (
		<fieldset className="m-0 grid grid-cols-2 gap-2.5 border-0 p-0">
			<legend className="sr-only">{t("setup.sources.title")}</legend>
			{CHOICES.map((option) => {
				const selected = choice === option.value;
				const Icon = option.Icon;
				return (
					<label
						key={option.value}
						className={cn(
							"relative flex min-h-32 cursor-pointer flex-col items-start overflow-hidden rounded-2xl border p-3.5 text-left",
							"transition-colors duration-200 ease-out",
							"has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2 has-focus-visible:ring-offset-card has-focus-visible:outline-none",
							selected
								? "border-primary/40 bg-primary/8 shadow-[0_0_0_1px_color-mix(in_oklab,var(--primary)_35%,transparent)]"
								: "border-border/70 bg-foreground/2.5 hover:border-border hover:bg-foreground/4",
						)}
					>
						<input
							type="radio"
							name="setup-sources-choice"
							value={option.value}
							checked={selected}
							onChange={(): void => onPick(option.value)}
							className="sr-only"
						/>
						<span
							aria-hidden
							className="pointer-events-none absolute -right-1 -bottom-3 font-heading text-[3.75rem] leading-none font-bold text-foreground/6 select-none"
						>
							{option.mark}
						</span>
						<AnimatePresence initial={false}>
							{selected && (
								<m.span
									key="check"
									initial={reduce ? false : { opacity: 0, scale: 0.25 }}
									animate={{ opacity: 1, scale: 1 }}
									exit={reduce ? undefined : { opacity: 0, scale: 0.25 }}
									transition={{ type: "spring", duration: 0.28, bounce: 0 }}
									className="absolute top-2.5 right-2.5 z-10 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground"
								>
									<CheckIcon size={12} weight="bold" aria-hidden />
								</m.span>
							)}
						</AnimatePresence>
						<span
							className={cn(
								"relative flex size-8 items-center justify-center rounded-full",
								selected ? "bg-primary text-primary-foreground" : "bg-foreground/7 text-muted-foreground",
							)}
						>
							<Icon size={16} weight={selected ? "fill" : "duotone"} aria-hidden />
						</span>
						<span className="relative mt-auto pt-4">
							<span className="block text-[13.5px] leading-none font-semibold">{t(option.titleKey)}</span>
							<span className="mt-1.5 block text-[12px] leading-snug text-pretty text-muted-foreground">{t(option.bodyKey)}</span>
						</span>
					</label>
				);
			})}
		</fieldset>
	);
}
