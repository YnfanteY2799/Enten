import { MOTION_EASE_EXIT } from "@/components/ui/animated/shared/motion-presets.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { CheckIcon } from "@phosphor-icons/react";
import { m } from "motion/react";

import type { ReactNode } from "react";

type StartGuideProps = {
	repoCount: number;
	sourceCount: number;
	/** True once any source has been checked. */
	checked: boolean;
	onAddRepository: () => void;
	onHide: () => void;
};

type StartStep = { title: string; body: string };

const STEPS: ReadonlyArray<StartStep> = [
	{ title: "Add a repository", body: "A list of sources someone else keeps up. Look inside before you trust it." },
	{ title: "Install a source", body: "Pick the ones you want from Available. Or paste an RSS or Torznab address you already use." },
	{ title: "Check that it answers", body: "A tiny request, not a search. You'll see its speed and how often it answers." },
];

const HIDE_TRANSITION = { duration: 0.2, ease: MOTION_EASE_EXIT } as const;

/**
 * First-run guide: three steps, each ticked as it happens. The page shows it only while something is left to do, and Hide this tucks it away.
 *
 * Trap: exit collapses with `scaleY` from the top (no height tween). Wrap in `AnimatePresence` with a stable key;
 * the page below keeps the slot until exit finishes, then snaps up.
 * ponytail: "Hide this" lasts until the page unmounts. Persisting it is a setting for a later block.
 *
 * @example
 * ```tsx
 * <AnimatePresence initial={false}>
 *   {showStart && <StartGuide key="start" repoCount={1} sourceCount={0} checked={false} onAddRepository={openRepos} onHide={hide} />}
 * </AnimatePresence>
 * ```
 */
export default function StartGuide({ repoCount, sourceCount, checked, onAddRepository, onHide }: StartGuideProps): ReactNode {
	// Constants
	const done = [repoCount > 0, sourceCount > 0, checked];

	return (
		<m.div
			initial={{ opacity: 1, scaleY: 1 }}
			exit={{ opacity: 0, scaleY: 0, transition: HIDE_TRANSITION }}
			style={{ transformOrigin: "top" }}
			className="overflow-hidden"
		>
			<section className="mb-7 rounded-3xl border border-border/70 p-6 max-md:p-4">
				<div className="flex items-baseline justify-between gap-3">
					<h3 className="font-heading text-[20px] font-bold">Start here</h3>
					<button type="button" onClick={onHide} className="text-[12.5px] text-muted-foreground underline underline-offset-[3px] hover:text-foreground">
						Hide this
					</button>
				</div>
				<ol className="mt-4 grid grid-cols-3 gap-6 max-lg:grid-cols-1 max-lg:gap-4">
					{STEPS.map((step, index) => (
						<li key={step.title} className="flex gap-3.5">
							<span
								className={cn(
									"grid size-8 shrink-0 place-items-center rounded-full font-heading text-[15px] font-bold ring-1",
									done[index] ? "bg-primary text-primary-foreground ring-primary" : "ring-foreground/25",
								)}
							>
								{done[index] ? <CheckIcon weight="bold" className="size-4" /> : index + 1}
							</span>
							<div className="min-w-0">
								<div className="text-[14.5px] font-semibold">{step.title}</div>
								<p className="mt-0.5 text-[12.5px] leading-relaxed text-muted-foreground">{step.body}</p>
								{index === 0 && !done[0] && (
									<div className="mt-2.5">
										<Button size="sm" className="h-8 rounded-full px-4 text-[12.5px]" onClick={onAddRepository}>
											Add one
										</Button>
									</div>
								)}
								{/* ponytail: placeholder. Paste a feed lands in block 9. */}
								{index === 1 && !done[1] && (
									<div className="mt-2.5">
										<Button variant="outline" size="sm" className="h-8 rounded-full bg-transparent px-4 text-[12.5px]">
											Paste a feed
										</Button>
									</div>
								)}
							</div>
						</li>
					))}
				</ol>
			</section>
		</m.div>
	);
}
