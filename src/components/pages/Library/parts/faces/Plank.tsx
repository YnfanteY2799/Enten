import type { CSSProperties, ReactNode } from "react";

/** The plank a cover stands on. Its bright part is how far along the series is, unless that is not shown. */
export default function Plank({ progress }: { progress: boolean }): ReactNode {
	return <span aria-hidden className="lib-plank" style={progress ? undefined : ({ "--p": 0 } as CSSProperties)} />;
}
