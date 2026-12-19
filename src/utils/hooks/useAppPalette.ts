import { readAppPalette, type EntenPalette } from "@/utils/consts/palettes.ts";
import { useEffect, useState } from "react";

/** Live `html[data-palette]`, so the sidebar can follow the app theme. */
export default function useAppPalette(): EntenPalette {
	const [palette, setPalette] = useState<EntenPalette>(readAppPalette);

	function observePalette(): () => void {
		const syncPalette = (): void => setPalette(readAppPalette());
		const mo = new MutationObserver(syncPalette);
		mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-palette"] });
		return (): void => mo.disconnect();
	}

	useEffect(observePalette, []);
	return palette;
}
