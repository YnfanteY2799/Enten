/// Lowercase, strip punctuation and season tokens, unify `ou` / `ō` / `oo` for matching.
/// Keeps CJK / kana so native titles still normalize to something matchable.
pub fn normalize_title(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for ch in input.to_lowercase().chars() {
        match ch {
            'ō' | 'ó' | 'ò' | 'ô' => out.push_str("ou"),
            'ū' | 'ú' | 'ù' | 'û' => out.push_str("uu"),
            'ā' | 'á' | 'à' | 'â' => out.push('a'),
            'ē' | 'é' | 'è' | 'ê' => out.push('e'),
            'ī' | 'í' | 'ì' | 'î' => out.push('i'),
            c if c.is_ascii_alphanumeric() => out.push(c),
            c if is_cjk_or_kana(c) => out.push(c),
            c if (c.is_whitespace() || matches!(c, '-' | '_' | '.' | '\'' | '・' | '：' | ':'))
                && !out.is_empty()
                && !out.ends_with(' ') =>
            {
                out.push(' ');
            }
            _ => {}
        }
    }
    let stripped = strip_season_tokens(out.trim());
    collapse_spaces(&stripped)
}

fn is_cjk_or_kana(c: char) -> bool {
    matches!(
        c,
        '\u{3040}'..='\u{309F}' // hiragana
            | '\u{30A0}'..='\u{30FF}' // katakana
            | '\u{31F0}'..='\u{31FF}' // katakana ext
            | '\u{3400}'..='\u{4DBF}' // CJK ext A
            | '\u{4E00}'..='\u{9FFF}' // CJK unified
            | '\u{F900}'..='\u{FAFF}' // CJK compat
            | '\u{FF66}'..='\u{FF9D}' // halfwidth kana
    )
}

fn strip_season_tokens(input: &str) -> String {
    let mut s = format!(" {input} ");
    for pattern in [
        " 1st season ",
        " 2nd season ",
        " 3rd season ",
        " 4th season ",
        " 5th season ",
        " 第一季 ",
        " 第二季 ",
        " 第三季 ",
        " 第四季 ",
        " 第五季 ",
    ] {
        while let Some(idx) = s.find(pattern) {
            s.replace_range(idx..idx + pattern.len(), " ");
        }
    }
    while let Some(idx) = s.find(" season ") {
        let after = &s[idx + " season ".len()..];
        let digits = after.chars().take_while(|c| c.is_ascii_digit()).count();
        let end = idx + " season ".len() + digits;
        s.replace_range(idx..end, " ");
    }
    let mut out = String::new();
    for word in s.split_whitespace() {
        let is_sxx = word
            .strip_prefix('s')
            .filter(|rest| !rest.is_empty() && rest.chars().all(|c| c.is_ascii_digit()))
            .is_some();
        if !is_sxx {
            if !out.is_empty() {
                out.push(' ');
            }
            out.push_str(word);
        }
    }
    out
}

fn collapse_spaces(input: &str) -> String {
    input.split_whitespace().collect::<Vec<_>>().join(" ")
}
