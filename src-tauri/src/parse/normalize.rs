/// Lowercase, strip punctuation and season tokens, unify `ou` / `ō` / `oo` for matching.
/// Keeps CJK / kana / Hangul so native titles still normalize to something matchable.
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
            c if is_cjk_kana_or_hangul(c) => out.push(c),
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

/// The same name with plain letters: `Pokémon` → `Pokemon`. What is not a Latin letter stays.
pub fn without_marks(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for ch in input.chars() {
        let plain = match ch {
            // The marks written apart, as macOS names files.
            '\u{0300}'..='\u{036F}' => continue,
            'À'..='Å' | 'Ā' | 'Ă' | 'Ą' => 'A',
            'à'..='å' | 'ā' | 'ă' | 'ą' => 'a',
            'Ç' | 'Ć' | 'Ĉ' | 'Ċ' | 'Č' => 'C',
            'ç' | 'ć' | 'ĉ' | 'ċ' | 'č' => 'c',
            'Ď' | 'Đ' => 'D',
            'ď' | 'đ' => 'd',
            'È'..='Ë' | 'Ē' | 'Ĕ' | 'Ė' | 'Ę' | 'Ě' => 'E',
            'è'..='ë' | 'ē' | 'ĕ' | 'ė' | 'ę' | 'ě' => 'e',
            'Ĝ' | 'Ğ' | 'Ġ' | 'Ģ' => 'G',
            'ĝ' | 'ğ' | 'ġ' | 'ģ' => 'g',
            'Ì'..='Ï' | 'Ĩ' | 'Ī' | 'Ĭ' | 'Į' | 'İ' => 'I',
            'ì'..='ï' | 'ĩ' | 'ī' | 'ĭ' | 'į' | 'ı' => 'i',
            'Ĺ' | 'Ļ' | 'Ľ' | 'Ł' => 'L',
            'ĺ' | 'ļ' | 'ľ' | 'ł' => 'l',
            'Ñ' | 'Ń' | 'Ņ' | 'Ň' => 'N',
            'ñ' | 'ń' | 'ņ' | 'ň' => 'n',
            'Ò'..='Ö' | 'Ø' | 'Ō' | 'Ŏ' | 'Ő' => 'O',
            'ò'..='ö' | 'ø' | 'ō' | 'ŏ' | 'ő' => 'o',
            'Ŕ' | 'Ŗ' | 'Ř' => 'R',
            'ŕ' | 'ŗ' | 'ř' => 'r',
            'Ś' | 'Ŝ' | 'Ş' | 'Š' | 'Ș' => 'S',
            'ś' | 'ŝ' | 'ş' | 'š' | 'ș' => 's',
            'Ţ' | 'Ť' | 'Ț' => 'T',
            'ţ' | 'ť' | 'ț' => 't',
            'Ù'..='Ü' | 'Ũ' | 'Ū' | 'Ŭ' | 'Ů' | 'Ű' | 'Ų' => 'U',
            'ù'..='ü' | 'ũ' | 'ū' | 'ŭ' | 'ů' | 'ű' | 'ų' => 'u',
            'Ý' | 'Ÿ' => 'Y',
            'ý' | 'ÿ' => 'y',
            'Ź' | 'Ż' | 'Ž' => 'Z',
            'ź' | 'ż' | 'ž' => 'z',
            other => other,
        };
        out.push(plain);
    }
    out
}

pub fn is_cjk_kana_or_hangul(c: char) -> bool {
    matches!(
        c,
        '\u{1100}'..='\u{11FF}' // Hangul jamo
            | '\u{3040}'..='\u{309F}' // hiragana
            | '\u{30A0}'..='\u{30FF}' // katakana
            | '\u{31F0}'..='\u{31FF}' // katakana ext
            | '\u{3400}'..='\u{4DBF}' // CJK ext A
            | '\u{4E00}'..='\u{9FFF}' // CJK unified
            | '\u{AC00}'..='\u{D7AF}' // Hangul syllables
            | '\u{F900}'..='\u{FAFF}' // CJK compat
            | '\u{FF66}'..='\u{FF9D}' // halfwidth kana
    )
}

/// Map fullwidth digits `０-９` → ASCII so `第２８話` matches the same path as `第28話`.
pub fn fold_fullwidth_digits(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for c in input.chars() {
        if ('\u{FF10}'..='\u{FF19}').contains(&c) {
            out.push(char::from(b'0' + (c as u32 - 0xFF10) as u8));
        } else {
            out.push(c);
        }
    }
    out
}

fn strip_season_tokens(input: &str) -> String {
    // One-pass rewrite — titles are short; avoid repeated find/replace_range.
    let padded = format!(" {input} ");
    let mut s = padded;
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
        if s.contains(pattern) {
            s = s.replace(pattern, " ");
        }
    }
    while let Some(idx) = s.find(" season ") {
        let after = &s[idx + " season ".len()..];
        let digits = after.chars().take_while(|c| c.is_ascii_digit()).count();
        let end = idx + " season ".len() + digits;
        s.replace_range(idx..end, " ");
    }
    let mut out = String::with_capacity(s.len());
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
    let mut out = String::with_capacity(input.len());
    let mut gap = false;
    for c in input.chars() {
        if c.is_whitespace() {
            gap = !out.is_empty();
        } else {
            if gap {
                out.push(' ');
                gap = false;
            }
            out.push(c);
        }
    }
    out
}
