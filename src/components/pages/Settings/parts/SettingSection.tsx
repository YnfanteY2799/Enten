import type { ReactNode } from "react";

type SettingSectionProps = {
	title: string;
	mark: string;
	children: ReactNode;
};

/**
 * Pane chrome: Mincho section title with a kanji mark, then the rows.
 *
 * @example
 * ```tsx
 * <SettingSection title="Appearance" mark="外見">…</SettingSection>
 * ```
 */
export default function SettingSection({ title, mark, children }: SettingSectionProps): ReactNode {
	return (
		<div className="min-w-0">
			<h2 className="mb-5 flex items-baseline gap-3 font-heading text-[28px] leading-none font-bold tracking-[-0.02em] max-md:text-[22px]">
				{title}
				<span aria-hidden className="text-[13px] font-semibold tracking-[0.28em] text-primary/80">
					{mark}
				</span>
			</h2>
			<div className="rounded-[16px] border border-border/70 bg-foreground/1.5 px-4 max-md:px-3">{children}</div>
		</div>
	);
}
