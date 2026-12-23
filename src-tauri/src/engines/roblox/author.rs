use super::{
    plan::{Batch, Playtest},
    Studio, Target,
};
use crate::process::Result;
use serde_json::{json, Value};
use tokio::time::{sleep, Duration};
fn script(input: &Value, program: &str) -> String {
    // JSON is embedded as a single escaped string literal. In particular, no
    // amount of quotes, backslashes or Luau long-bracket delimiters can end it.
    let literal = input.to_string().replace('\\', "\\\\").replace('"', "\\\"");
    format!(
        r#"local http=game:GetService("HttpService")
local input=http:JSONDecode("{literal}")
{program}
local ok,data=pcall(run)
if not ok then return "VX4!"..tostring(data):sub(1,240) end
return "VX4="..http:JSONEncode(data)"#
    )
}

impl Studio {
    pub(super) async fn run(
        &mut self,
        target: &Target,
        model: &str,
        input: Value,
    ) -> Result<Value> {
        let program = if model == "Edit" {
            include_str!("edit.luau")
        } else {
            include_str!("play.luau")
        };
        self.program(target, model, input, program).await
    }

    pub(super) async fn program(
        &mut self,
        target: &Target,
        model: &str,
        input: Value,
        program: &str,
    ) -> Result<Value> {
        if !self.tools.iter().any(|s| s == "execute_luau") {
            return Err("Studio authoring is unavailable. Refresh the panel.".into());
        }
        let edit = model == "Edit";
        self.require_mode(target, if edit { "Edit" } else { "Play" })
            .await?;
        let code = script(&input, program);
        let response = self
            .invoke(
                "execute_luau",
                json!({"studio_id":target.id,"datamodel_type":model,"code":code}),
            )
            .await?;
        let text = response.as_str().unwrap_or("").trim();
        if let Some(error) = text.strip_prefix("VX4!") {
            return Err(error.to_string());
        }
        text.strip_prefix("VX4=")
            .and_then(|s| serde_json::from_str(s).ok())
            .ok_or_else(|| {
                "Studio did not return a complete verification result. Inspect before continuing."
                    .into()
            })
    }

    pub async fn require_mode(&mut self, target: &Target, mode: &str) -> Result<()> {
        let list = super::places(self.invoke(super::LIST, json!({})).await?)?;
        let place = super::selected(&list, target)?;
        if place["mode"] != mode {
            return Err(format!("Studio must be in {mode} mode."));
        }
        Ok(())
    }
}

pub async fn playtest(studio: &mut Studio, target: &Target, test: Playtest) -> Result<Value> {
    studio.require_mode(target, "Edit").await?;

    studio.play(target, true).await?;
    let result = sample(studio, target, test).await;
    // Even if a turn was interrupted or sampling failed, finish an owned
    // playtest. Never stop an unrelated playtest or replay a mutation.
    let current = studio.target(&target.id).await?;
    if !target.matches(&current) {
        return Err("Place changed during play. Check Studio directly.".into());
    }
    if current["mode"] == "Play" {
        studio.play(target, false).await?
    }
    for _ in 0..15 {
        sleep(Duration::from_millis(500)).await;
        if studio.require_mode(target, "Edit").await.is_ok() {
            return result;
        }
    }
    Err("Could not confirm Edit mode. Check Studio and stop play manually.".into())
}

async fn sample(studio: &mut Studio, target: &Target, test: Playtest) -> Result<Value> {
    for _ in 0..20 {
        sleep(Duration::from_millis(500)).await;
        if studio.require_mode(target, "Play").await.is_ok() {
            break;
        }
    }
    studio.require_mode(target, "Play").await?;
    let args = json!({"paths":test.paths});
    let mut report = json!({});
    for _ in 0..10 {
        sleep(Duration::from_millis(600)).await;
        if let Ok(sample) = studio.run(target, "Client", args.clone()).await {
            let ready = sample["ready"] == true;
            report["before"] = sample;
            if ready {
                break;
            }
        }
    }

    if !test.route.is_empty() {
        let mut steps = vec![];
        for part in test.route {
            let contact = studio.run(target, "Server", json!({"touch":part})).await?;
            if contact["moved"] != true {
                return Err("Could not confirm character movement.".into());
            }
            sleep(Duration::from_millis(850)).await;

            let sample = studio.run(target, "Client", args.clone()).await?;
            steps.push(json!({"part":part,"sample":sample}));
        }
        report["steps"] = json!(steps);
    }
    if let Some(part) = test.touch {
        report["contact"] = match studio.run(target, "Server", json!({"touch":part})).await {
            Ok(v) => v,
            Err(e) => json!({"unavailable":e}),
        };
    }
    for (stage, ms) in [
        ("after", 850),
        ("later", test.wait_seconds.unwrap_or(4) * 1000),
    ] {
        sleep(Duration::from_millis(ms)).await;

        report[stage] = studio
            .run(target, "Client", args.clone())
            .await
            .unwrap_or(json!({"unavailable":true}));
    }
    studio.require_mode(target, "Play").await?;
    let logs = studio.query(&target.id, "output", "", 1).await?;
    let output = logs.as_str().unwrap_or_default();
    let start = output.char_indices().rev().nth(4000).map_or(0, |(i, _)| i);
    report["recentOutput"] = json!(&output[start..]);
    Ok(report)
}

pub async fn edit(
    studio: &mut Studio,
    target: &Target,
    batch: Batch,
    before: &Value,
) -> Result<Value> {
    if before.is_null() {
        let states = studio
            .run(target, "Edit", json!({"changes":batch.changes}))
            .await?;
        if states.as_array().map(Vec::len) != Some(batch.changes.len()) {
            return Err("Incomplete edit preview".into());
        }
        return Ok(json!({"before":states,"batch":batch}));
    }
    if before.as_array().map(Vec::len) != Some(batch.changes.len()) {
        return Err("Snapshot does not match edit".into());
    }
    // Only one bounded page is dispatched for this consent. The fixed program
    // compares every expected value and identity before writing anything.
    let result = studio
        .run(
            target,
            "Edit",
            json!({"changes":batch.changes,"expected":before}),
        )
        .await?;
    if !result.as_array().is_some_and(|rows| {
        rows.len() == batch.changes.len() && rows.iter().all(|r| r["identity"].is_string())
    }) {
        return Err(format!(
            "Edit may be partial. Inspect before continuing. Do not replay. {}",
            result.to_string().chars().take(450).collect::<String>()
        ));
    }
    Ok(json!({"verified":batch.changes.len(),"mode":"Edit"}))
}
