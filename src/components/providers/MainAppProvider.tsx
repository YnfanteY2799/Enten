import type { ReactNode } from "react";

export default function MainAppProvider({ children }: { children: ReactNode }): ReactNode {
	return <>provider{children}</>;
}
