import type { ReactNode } from "react";

/** One quiet sentence where a tab of the detail sheet has nothing to show. */
export default function DetailEmpty({ children }: { children: ReactNode }): ReactNode {
	return <p className="rounded-2xl border border-dashed border-border px-6 py-12 text-center text-[13.5px] text-pretty text-muted-foreground">{children}</p>;
}
