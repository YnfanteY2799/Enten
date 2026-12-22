/**
 * Faces for Search's empty places (F117). They match the mood: puzzled when nothing matched, tired when the sources failed.
 * Fresh and Plan share no face, since both can be empty on the open page at once.
 */
export const SEARCH_FACES = {
	nothing: ["(｡•́︿•̀｡)", "(・・ )?", "(´・ω・`)", "(￣▽￣;)", "( ˘•ω•˘ )", "(・_・ヾ"],
	filtered: ["(¬_¬ )", "(・_・;)", "┐(¯ヘ¯)┌", "(￣ー￣;)", "(・・;)", "(°ー°〃)"],
	failed: ["(×_×)", "(°ロ°)", "(；´Д｀)", "(T_T)", "(╥﹏╥)", "(´;ω;`)"],
	sources: ["(・o・)", "( ・ω・)ﾉ", "(つ・・)つ", "(°ー°〃)", "ヽ(°〇°)ﾉ", "(・・ )?"],
	fresh: ["( ˘ω˘ )", "(－ω－) zzZ", "(¯ー¯)", "(´-ω-`)", "(－_－) zzZ", "(・ω・)"],
	plan: ["φ(．．)", "( ・_・)ノ", "(´・ω・)っ", "(¯▽¯)ノ", "(・ω・)ノ", "φ(゜▽゜*)"],
} as const satisfies Record<string, ReadonlyArray<string>>;
