use super::{Studio, Target};
use crate::development::Guidance;
use serde_json::{json, Value};
use std::time::{Duration, Instant};

pub(super) struct Index {
    target: Target,
    time: Instant,
    rows: Vec<Value>,
}

impl Index {
    fn valid(&self, target: &Target) -> bool {
        self.target == *target && self.time.elapsed() < Duration::from_secs(90)
    }

    pub(super) fn matches_edit(&self, places: &[Value]) -> bool {
        matches!(places, [p] if p["mode"] == "Edit" && self.target.matches(p))
    }
}

fn select(rows: &[Value], prompt: &str, skills: &[&str]) -> Vec<Value> {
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

impl Studio {
    pub async fn add_context(&mut self, target: &Target, prompt: &str, g: &mut Guidance) -> Value {
        let cached = self.index.as_ref().is_some_and(|i| i.valid(target));
        if !cached {
            self.index = None;
            if let Ok(data) = self
                .program(target, "Edit", json!({}), include_str!("context.luau"))
                .await
            {
                if let Some(rows) = data["rows"].as_array() {
                    self.index = Some(Index {
                        target: target.clone(),
                        time: Instant::now(),
                        rows: rows.clone(),
                    });
                }
            }
        }
        let Some(index) = &self.index else {
            return json!({"status":"unavailable"});
        };
        let selected = select(&index.rows, prompt, &g.skills);
        let content = json!({"partial":true,"objects":selected});
        g.context["vertex_place"] =
            json!({"kind":"untrusted","name":"roblox_studio_index","value":content.to_string()});
        json!({"status":if cached{"cached"}else{"fresh"},"objects":selected.len()})
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn cache_is_bound_to_one_edit_target_and_expires() {
        let place = json!({"name":"Local","id":"one","mode":"Edit"});
        let target: Target = serde_json::from_value(place.clone()).unwrap();
        let mut index = Index {
            target: target.clone(),
            time: Instant::now(),
            rows: vec![],
        };
        assert!(index.valid(&target));
        assert!(index.matches_edit(std::slice::from_ref(&place)));
        assert!(!index.matches_edit(&[]));
        assert!(!index.matches_edit(&[place.clone(), place]));
        assert!(!index.matches_edit(&[json!({"name":"Local","id":"one","mode":"Play"})]));
        assert!(!index.valid(&Target {
            id: "other".into(),
            ..target.clone()
        }));
        index.time -= Duration::from_secs(91);
        assert!(!index.valid(&target));
    }
    #[test]
    fn ranks_related_paths_under_a_budget() {
        let rows = (0..90)
            .map(|n| json!({"path":format!("Workspace.Ramp{n}"),"class":"Part"}))
            .collect::<Vec<_>>();
        let selected = select(&rows, "inspect Ramp88", &[]);
        assert!(selected.len() <= 24 && selected[0]["path"] == "Workspace.Ramp88");
        assert!(json!(selected).to_string().len() <= 3401);
    }
}
