use serde_json::Value;
pub(super) fn select(rows: &[Value], prompt: &str, skills: &[&str]) -> Vec<Value> {
    let lower = prompt.to_lowercase();
    let words: Vec<_> = lower
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| {
            w.len() >= 3
                && !matches!(
                    *w,
                    "the"
                        | "and"
                        | "for"
                        | "with"
                        | "from"
                        | "this"
                        | "that"
                        | "use"
                        | "only"
                        | "can"
                        | "new"
                )
        })
        .take(90)
        .collect();
    let mut candidates: Vec<_> = rows
        .iter()
        .map(|r| {
            let path = r["path"].as_str().unwrap_or("");
            let class = r["class"].as_str().unwrap_or("");
            let source = r.to_string().to_lowercase();
            let mut score = words
                .iter()
                .filter(|w| source.contains(**w))
                .take(4)
                .count()
                * 4;
            if r.get("side").is_some() {
                score += 4
            }
            if class.contains("Remote") {
                score += 5
            }
            if class == "ScreenGui" || class == "SpawnLocation" {
                score += 3
            }
            if path.matches('.').count() == 1 {
                score += 1
            }
            for skill in skills {
                let prefix = match *skill {
                    "UI & HUD" => "StarterGui.",
                    "Movement" => "StarterPlayer.",
                    "Environment" | "Racing" => "Workspace.",
                    "Networking" => "ReplicatedStorage.",
                    "Progression" | "Gameplay" => "ServerScriptService.",
                    _ => continue,
                };
                if path.starts_with(prefix) {
                    score += 3
                }
            }
            (score, r)
        })
        .collect();
    candidates.sort_by_key(|(score, _)| std::cmp::Reverse(*score));
    let mut result = Vec::new();
    let mut remaining = 3400usize;
    for (_, row) in candidates {
        let cost = row.to_string().len() + 1;
        if cost <= remaining {
            result.push(row.clone());
            remaining -= cost;
        }
        if result.len() == 24 {
            break;
        }
    }
    result
}
