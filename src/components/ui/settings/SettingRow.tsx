import type { ReactNode } from "react";

type SettingRowProps = {
	title: ReactNode;
	hint?: ReactNode;
	children: ReactNode;
};

/**
 * One settings row: title + optional hint on the left, control on the right.
 *
 * @example
 * ```tsx
 * <SettingRow title="Base" hint="Follows the OS when System is selected.">
 *   <Segmented … />
 * </SettingRow>
 * ```
 */
export default function SettingRow({ title, hint, children }: SettingRowProps): ReactNode {
	return (
		<div className="flex items-center justify-between gap-6 border-b border-border/50 py-3.5 last:border-b-0">
			<div className="min-w-0">
				<div className="text-[13.5px] font-medium text-foreground">{title}</div>
				{hint ? <p className="mt-0.5 text-[12px] leading-snug text-muted-foreground">{hint}</p> : null}
			</div>
			<div className="shrink-0">{children}</div>
		</div>
	);
}
