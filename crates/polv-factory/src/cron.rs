use chrono::{DateTime, Datelike, Timelike, Utc};

/// Matcher mínimo de cron UTC (5 campos: minuto hora dia mês dia-da-semana).
/// Aceita `*`, `*/n`, listas, faixas e descritores @hourly/@daily/@weekly/@monthly/@yearly.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum CronSpec {
    Fields {
        minute: Vec<u32>,
        hour: Vec<u32>,
        day: Vec<u32>,
        month: Vec<u32>,
        weekday: Vec<u32>,
    },
    EverySeconds(u64),
}

fn parse_u32_range(raw: &str, min: u32, max: u32) -> Result<Vec<u32>, String> {
    let mut out = Vec::new();
    for part in raw.split(',') {
        let part = part.trim();
        if part.is_empty() {
            return Err("campo cron vazio".into());
        }
        let (base, step) = match part.split_once('/') {
            Some((base, step)) => {
                let step: u32 = step
                    .parse()
                    .map_err(|_| format!("passo cron inválido: {part}"))?;
                if step == 0 {
                    return Err("passo cron zero".into());
                }
                (base, Some(step))
            }
            None => (part, None),
        };
        let (start, end) = if base == "*" {
            (min, max)
        } else if let Some((a, b)) = base.split_once('-') {
            let a: u32 = a
                .parse()
                .map_err(|_| format!("faixa cron inválida: {part}"))?;
            let b: u32 = b
                .parse()
                .map_err(|_| format!("faixa cron inválida: {part}"))?;
            (a, b)
        } else {
            let value: u32 = base
                .parse()
                .map_err(|_| format!("valor cron inválido: {part}"))?;
            (value, value)
        };
        if start < min || end > max || start > end {
            return Err(format!("valor cron fora da faixa {min}-{max}: {part}"));
        }
        let step = step.unwrap_or(1);
        let mut v = start;
        while v <= end {
            if !out.contains(&v) {
                out.push(v);
            }
            v = v.saturating_add(step);
        }
    }
    out.sort_unstable();
    Ok(out)
}

pub fn parse(expr: &str) -> Result<CronSpec, String> {
    let raw = expr.trim();
    if raw.is_empty() {
        return Err("expressão cron vazia".into());
    }
    if let Some(rest) = raw.strip_prefix("@every ") {
        let rest = rest.trim();
        let (num, unit) = if let Some(v) = rest.strip_suffix('s') {
            (v, 1)
        } else if let Some(v) = rest.strip_suffix('m') {
            (v, 60)
        } else if let Some(v) = rest.strip_suffix('h') {
            (v, 3600)
        } else if let Some(v) = rest.strip_suffix('d') {
            (v, 86_400)
        } else {
            return Err("@every exige sufixo s, m, h ou d".into());
        };
        let n: u64 = num
            .trim()
            .parse()
            .map_err(|_| format!("intervalo inválido em {raw}"))?;
        if n == 0 {
            return Err("intervalo @every não pode ser zero".into());
        }
        return Ok(CronSpec::EverySeconds(n * unit));
    }
    match raw {
        "@hourly" => return parse("0 * * * *"),
        "@daily" | "@midnight" => return parse("0 0 * * *"),
        "@weekly" => return parse("0 0 * * 0"),
        "@monthly" => return parse("0 0 1 * *"),
        "@yearly" | "@annually" => return parse("0 0 1 1 *"),
        _ => {}
    }
    let parts: Vec<&str> = raw.split_whitespace().collect();
    if parts.len() != 5 {
        return Err(format!("cron deve ter 5 campos: {raw}"));
    }
    let minute = parse_u32_range(parts[0], 0, 59)?;
    let hour = parse_u32_range(parts[1], 0, 23)?;
    let day = parse_u32_range(parts[2], 1, 31)?;
    let month = parse_u32_range(parts[3], 1, 12)?;
    // cron: 0 e 7 = domingo
    let weekday_raw = parse_u32_range(parts[4], 0, 7)?;
    let weekday = weekday_raw
        .into_iter()
        .map(|d| if d == 7 { 0 } else { d })
        .collect();
    Ok(CronSpec::Fields {
        minute,
        hour,
        day,
        month,
        weekday,
    })
}

pub fn matches(expr: &str, at: DateTime<Utc>) -> bool {
    match parse(expr) {
        Ok(CronSpec::Fields {
            minute,
            hour,
            day,
            month,
            weekday,
        }) => {
            let cron_weekday = at.weekday().num_days_from_sunday();
            minute.contains(&at.minute())
                && hour.contains(&at.hour())
                && day.contains(&at.day())
                && month.contains(&at.month())
                && weekday.contains(&cron_weekday)
        }
        Ok(CronSpec::EverySeconds(_)) | Err(_) => false,
    }
}

/// Millisegundos desde o início do minuto UTC atual.
pub fn minute_start_ms(at: DateTime<Utc>) -> i64 {
    (at.timestamp() / 60) * 60_000
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    #[test]
    fn parses_descriptors_and_fields() {
        assert!(parse("@daily").is_ok());
        assert!(parse("*/15 9-17 * * 1-5").is_ok());
        assert!(parse("not a cron").is_err());
        assert!(parse("@every 2h").is_ok());
    }

    #[test]
    fn matches_utc_minute() {
        let at = Utc.with_ymd_and_hms(2026, 12, 22, 14, 30, 0).unwrap();
        assert!(matches("30 14 * * *", at));
        assert!(matches("*/15 * * * *", at));
        assert!(!matches("0 * * * *", at));
        assert!(matches(
            "@hourly",
            Utc.with_ymd_and_hms(2026, 12, 22, 14, 0, 0).unwrap()
        ));
    }
}
