import type { ReactNode } from "react";

/** How far along the series is, as a line under its cover. Nothing where that is not shown. Decorative: the card says it in words. */
export default function Track({ progress }: { progress: boolean }): ReactNode {
	return progress ? <span aria-hidden className="lib-track" /> : null;
}
