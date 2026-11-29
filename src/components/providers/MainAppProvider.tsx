import { LazyMotion, domMax } from "motion/react";

import type { ReactNode } from "react";

export default function MainAppProvider({ children }: { children: ReactNode }): ReactNode {
	return (
		<LazyMotion features={domMax} strict>
			provider{children}
		</LazyMotion>
	);
}
