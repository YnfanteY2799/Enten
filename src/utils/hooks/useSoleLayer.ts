import { useEffect, type RefObject } from "react";

/** What a PIN pad listens for on the window. Every other key does its own work (Tab, Enter on a button, typing) and goes no further. */
const PASSES = /^(?:[0-9]|Backspace)$/;

function holdKey(event: KeyboardEvent): void {
	if (event.ctrlKey || event.metaKey || event.altKey || !PASSES.test(event.key)) event.stopPropagation();
}

function holdPaste(event: ClipboardEvent): void {
	event.stopPropagation();
}

/**
 * Makes everything in the body but `layer` out of reach, also what is added later. Returns what gives it back.
 * An element whose owner says `inert` by itself in the meantime keeps what the owner said last.
 */
function closeOthers(layer: HTMLElement): () => void {
	const closed = new Set<Element>();
	const watch = new MutationObserver((records) => {
		for (const { type, target, addedNodes } of records) {
			if (type === "childList") for (const node of addedNodes) close(node);
			else if (target instanceof HTMLElement) {
				if (target.inert) closed.delete(target);
				else close(target);
			}
		}
		watch.takeRecords();
	});

	function close(node: Node): void {
		if (!(node instanceof HTMLElement) || node === layer || node.parentElement !== document.body) return;
		if (!node.inert) {
			node.inert = true;
			closed.add(node);
		}
		watch.observe(node, { attributes: true, attributeFilter: ["inert"] });
	}

	for (const node of document.body.children) close(node);
	watch.takeRecords();
	watch.observe(document.body, { childList: true });

	return (): void => {
		watch.disconnect();
		for (const node of closed) node.removeAttribute("inert");
	};
}

/**
 * While `active`, the layer is all there is: the focus goes into it, Tab stays in it, and no shortcut or paste reaches the page behind. Then the
 * focus goes back to where it was.
 *
 * Trap: the layer has to be a child of `body` and take focus (`tabIndex={-1}`). Listeners of React inside it get no keys but digits and Backspace.
 *
 * @example
 * ```tsx
 * useSoleLayer(layerRef, locked);
 * ```
 */
export default function useSoleLayer(layerRef: RefObject<HTMLElement | null>, active: boolean): void {
	useEffect(() => {
		const layer = layerRef.current;
		if (!active || !layer) return;
		const before = document.activeElement;
		const giveBack = closeOthers(layer);
		layer.focus({ preventScroll: true });
		window.addEventListener("keydown", holdKey, true);
		window.addEventListener("paste", holdPaste, true);

		return (): void => {
			window.removeEventListener("keydown", holdKey, true);
			window.removeEventListener("paste", holdPaste, true);
			giveBack();
			if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
		};
	}, [active, layerRef]);
}
