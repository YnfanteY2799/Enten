import type { HomeEmptyReason } from "@/api/Home/index.ts";

/** Faces for sections with nothing to show (F117). Several can be on Home at once, so these are small and calm. */
export const HOME_FACES: Record<HomeEmptyReason, ReadonlyArray<string>> = {
	no_items: ["( ˘ω˘ )", "(・ω・)", "(´-ω-`)", "( ・_・)", "(－ω－)", "(¯ー¯)"],
	no_source: ["(・o・)", "( ・ω・)ﾉ", "(・・ )?", "(つ・・)つ"],
	source_off: ["(－_－) zzZ", "(－ω－) zzZ", "( ˘ω˘ )zzZ"],
	no_tracker: ["(・・ )?", "(・o・)", "( ・ω・)ﾉ"],
	error: ["(×_×)", "(；´Д｀)", "(T_T)", "(´;ω;`)"],
};
