import { create } from "zustand";

/** A chapter or a volume that someone wants to read, with what the messages call it. */
export type ReadTarget = { fileId: number; name: string };

type ReaderState = {
	/** Asks which program opens manga. `target`: what waits for the answer, `null` from Settings. `lost`: the one that was picked is gone. */
	picking: { target: ReadTarget | null; lost: boolean } | null;
};

export const useReaderStore = create<ReaderState>(() => ({ picking: null }));
