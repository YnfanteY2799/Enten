import type { ReactNode } from "react";

/**
 * Title and intro line at the top of a Setup step.
 *
 * @example
 * ```tsx
 * <SetupStepHeader title={t("setup.folders.title")} body={t("setup.folders.body")} />
 * ```
 */
export default function SetupStepHeader({ title, body }: { title: string; body: string }): ReactNode {
	return (
		<div>
			<h2 className="font-heading text-[28px] leading-[1.15] font-bold tracking-[-0.02em] text-balance">{title}</h2>
			<p className="mt-2.5 max-w-[42ch] text-[14px] leading-relaxed text-pretty text-muted-foreground">{body}</p>
		</div>
	);
}
