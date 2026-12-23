//! A progress-only dynamic tool for Studio threads where the model has no built-in planner.
//! Only successful calls are projected into chat. No Studio or filesystem operations.
use serde::Deserialize;
use serde_json::{json, Value};

pub const NAME: &str = "vertex_update_tasks";

pub fn tool() -> Value {
    json!({"type":"function","name":NAME,"deferLoading":false,
        "description":"Update the user's live task checklist. For multi-stage work send the full list before starting, after each step, and at completion or a blocker. Use short, concrete steps a player understands. Mark at most one inProgress. Use blocked with a short reason if unable to proceed. Never mark a step complete without evidence. This tool only displays progress.",
        "inputSchema":{"type":"object","additionalProperties":false,"required":["steps"],"properties":{
            "steps":{"type":"array","minItems":1,"maxItems":8,"items":{"type":"object","additionalProperties":false,
            "required":["step","status"],"properties":{"step":{"type":"string","maxLength":120},
            "status":{"type":"string","enum":["pending","inProgress","completed","blocked"]}}}}
        }}
    })
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct List {
    steps: Vec<Step>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Step {
    step: String,
    status: String,
}

pub fn validate(args: &Value) -> crate::process::Result<()> {
    let invalid =
        "Send 1–8 short tasks, each with a step and a valid status. Only one can be in progress.";
    let list: List = serde_json::from_value(args.clone()).map_err(|_| invalid)?;
    if !(1..=8).contains(&list.steps.len())
        || list
            .steps
            .iter()
            .filter(|s| s.status == "inProgress")
            .count()
            > 1
        || list.steps.iter().any(|s| {
            s.step.trim().is_empty()
                || s.step.chars().count() > 120
                || s.step.contains(char::is_control)
                || !matches!(
                    s.status.as_str(),
                    "pending" | "inProgress" | "completed" | "blocked"
                )
        })
    {
        return Err(invalid.into());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_accepted_task_reports_enter_the_conversation() {
        let mut raw = json!({"id":"a","type":"dynamicToolCall","tool":NAME,"status":"inProgress",
            "arguments":{"steps":[{"step":"Check controls","status":"inProgress"},{"step":"Check score","status":"pending"}]}});
        assert!(crate::protocol::item(&raw).is_none());
        raw["status"] = json!("completed");
        raw["success"] = json!(true);
        assert_eq!(
            crate::protocol::item(&raw).unwrap()["steps"],
            raw["arguments"]["steps"]
        );
        raw["arguments"]["steps"][1]["status"] = json!("inProgress");
        assert!(validate(&raw["arguments"]).is_err());
        raw["arguments"]["steps"][1]["status"] = json!("blocked");
        assert!(validate(&raw["arguments"]).is_ok());
        raw["arguments"]["extra"] = json!("rejected");
        assert!(crate::protocol::item(&raw).is_none());
    }
}
