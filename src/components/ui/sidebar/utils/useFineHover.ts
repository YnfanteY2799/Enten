import { useEffect, useState } from "react";

const QUERY = "(hover: hover) and (pointer: fine)";

/** True when the pointer can hover (mouse / trackpad). Touch and coarse pointers stay false. */
export default function useFineHover(): boolean {
	const [fine, setFine] = useState<boolean>(false);

	function observeHover(): () => void {
		const mq = window.matchMedia(QUERY);
		const update = (): void => setFine(mq.matches);
		update();
		mq.addEventListener("change", update);
		return (): void => mq.removeEventListener("change", update);
	}

	useEffect(observeHover, []);
	return fine;
}
