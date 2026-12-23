//! Project protocol messages onto the small subset the webview actually needs.
use crate::process::{Events, Result};
use serde_json::{json, Value};
use std::collections::HashMap;

pub fn item(raw: &Value) -> Option<Value> {
    let id = raw["id"].as_str()?;
    let status = &raw["status"];
    let entry = match raw["type"].as_str()? {
        "userMessage" => {
            let text = raw["content"]
                .as_array()?
                .iter()
                .filter_map(|part| part["text"].as_str())
                .collect::<Vec<_>>()
                .join("\n");
            let images: Vec<_> = raw["content"]
                .as_array()?
                .iter()
                .filter(|part| part["type"] == "image")
                .filter_map(|p| p["url"].as_str())
                .filter(|s| crate::images::valid(s))
                .take(3)
                .collect();
            if text == crate::images::VIEWPORT && images.len() == 1 {
                json!({"id":id,"kind":"tool","tool":"studio","text":"Viewport","status":"completed","images":images})
            } else {
                json!({"id":id,"kind":"user","text":text,"images":images})
            }
        }
        "agentMessage" | "plan" => json!({"id":id,"kind":"agent","text":raw["text"]}),
        "commandExecution" => {
            let output = raw["aggregatedOutput"].as_str().unwrap_or_default();
            let action = &raw["commandActions"][0];
            json!({
                "id":id, "kind":"tool", "tool":"command", "status":status,
                "text":raw["command"], "cwd":raw["cwd"], "exitCode":raw["exitCode"],
                "durationMs":raw["durationMs"], "action":action["type"], "filename":action["name"],
                "detail":output.chars().take(32000).collect::<String>(),
                "truncated":output.chars().nth(32000).is_some()
            })
        }
        "fileChange" => files(&raw["id"], status, &raw["changes"])?,
        "dynamicToolCall" if raw["tool"] == crate::checklist::NAME => {
            if status != "completed" || raw["success"] != true {
                return None;
            }
            crate::checklist::validate(&raw["arguments"]).ok()?;
            json!({"id":id,"kind":"progress","steps":raw["arguments"]["steps"],"text":""})
        }
        "mcpToolCall" if raw["server"] == crate::engines::roblox::NAME => {
            json!({"id":id,"kind":"tool","tool":"studio","operation":raw["tool"],"text":raw["tool"],"status":status,"durationMs":raw["durationMs"]})
        }
        "dynamicToolCall"
            if matches!(
                raw["tool"].as_str(),
                Some(
                    "vertex_studio_edit"
                        | "vertex_studio_playtest"
                        | crate::engines::roblox::scene::SCENE
                )
            ) =>
        {
            let title = raw["arguments"]["summary"]
                .as_str()
                .unwrap_or("Studio operation");
            // Dynamic tools have only a generic failure status. Recognize the
            // host's exact denial response without forwarding any tool output.
            let status = if status == "failed"
                && raw["contentItems"][0]["text"] == crate::engines::roblox::author::DECLINED
            {
                "declined"
            } else {
                status.as_str().unwrap_or_default()
            };
            let mut item = json!({"id":id,"kind":"tool","tool":"studio","operation":raw["tool"],"text":title,"status":status,"durationMs":raw["durationMs"]});
            if raw["tool"] == crate::engines::roblox::scene::SCENE {
                let content = &raw["contentItems"];
                if let Some(data) = content[0]["text"]
                    .as_str()
                    .and_then(|s| serde_json::from_str::<Value>(s).ok())
                    .filter(Value::is_object)
                {
                    item["scene"] = data;
                }
                if let Some(url) = content[1]["imageUrl"]
                    .as_str()
                    .filter(|s| crate::images::valid(s))
                {
                    item["images"] = json!([url]);
                }
            }
            item
        }
        "mcpToolCall" | "dynamicToolCall" => {
            json!({"id":id,"kind":"tool","tool":"extension","text":raw["tool"],"status":status, "durationMs":raw["durationMs"]})
        }
        "webSearch" => {
            json!({"id":id,"kind":"tool","tool":"search","text":raw["query"].as_str().unwrap_or("Web search")})
        }
        _ => return None,
    };
    Some(entry)
}

fn files(id: &Value, status: &Value, changes: &Value) -> Option<Value> {
    let files: Vec<_> = changes
        .as_array()?
        .iter()
        .filter_map(|change| {
            Some(json!({
                "path":change["path"].as_str()?, "diff":change["diff"].as_str().unwrap_or_default(),
                "operation":change["kind"]["type"], "movedTo":change["kind"]["move_path"]
            }))
        })
        .collect();
    Some(
        json!({"id":id,"kind":"tool","tool":"files","text":"File changes","files":files,"status":status}),
    )
}

pub fn notify(method: &str, p: &Value, approvals: &mut Approvals, emit: &Events) {
    let thread = &p["threadId"];
    let event = match method {
        "account/updated" => json!({"kind":"account"}),
        "account/login/completed" => json!({"kind":"login","success":p["success"]}),
        "turn/plan/updated" => {
            let (Some(turn), Some(plan)) = (p["turnId"].as_str(), p["plan"].as_array()) else {
                return;
            };
            // App Server sends complete snapshots. Replace the previous list, including on an empty update.
            let steps: Vec<_> = plan
                .iter()
                .filter_map(|step| {
                    let label = step["step"].as_str()?.trim();
                    let status = step["status"].as_str()?;
                    if label.is_empty() || !matches!(status, "pending" | "inProgress" | "completed")
                    {
                        return None;
                    }
                    Some(json!({"step": label, "status":status}))
                })
                .collect();
            json!({"kind":"item","threadId":thread,"item":{"id":format!("progress-{turn}"),"turnId":turn,"kind":"progress","text":"","steps":steps}})
        }
        "item/fileChange/patchUpdated" => {
            let Some(mut entry) = files(&p["itemId"], &json!("inProgress"), &p["changes"]) else {
                return;
            };
            entry["turnId"] = p["turnId"].clone();
            json!({"kind":"item","threadId":thread,"item":entry})
        }
        "turn/started" | "turn/completed" => {
            let turn = &p["turn"];
            if method == "turn/completed" {
                approvals
                    .0
                    .retain(|_, request| request.thread != *thread || request.turn != turn["id"]);
            }
            json!({"kind":"turn","threadId":thread,"id":turn["id"],"status":turn["status"],"error":turn["error"]["message"]})
        }
        "item/started" | "item/completed" => {
            let Some(mut entry) = item(&p["item"]) else {
                return;
            };
            entry["turnId"] = p["turnId"].clone();
            if entry["kind"] == "tool" && entry["status"].is_null() {
                entry["status"] = json!(if method == "item/started" {
                    "inProgress"
                } else {
                    "completed"
                });
            }
            json!({"kind":"item","threadId":thread,"item":entry})
        }
        "item/agentMessage/delta" | "item/commandExecution/outputDelta" => {
            json!({"kind":"delta","threadId":thread,"id":p["itemId"],"text":p["delta"],"output":method.contains("commandExecution")})
        }
        "serverRequest/resolved" => {
            let key = p["requestId"].to_string();
            approvals.0.remove(&key);
            json!({"kind":"resolved","threadId":thread,"key":key})
        }
        "error" if p["willRetry"] != true => {
            json!({"kind":"error","threadId":thread,"error":p["error"]["message"]})
        }
        _ => return,
    };
    emit(event);
}

struct Pending {
    id: Value,
    thread: Value,
    turn: Value,
    grant: Value,
    deny: Value,
}

#[derive(Default)]
pub struct Approvals(HashMap<String, Pending>);

impl Approvals {
    // Return an immediate error for unsupported server requests. Never silently consent.
    pub fn request(&mut self, method: &str, id: &Value, p: &Value, emit: &Events) -> Option<Value> {
        let (label, grant, deny, detail) = match method {
            "item/commandExecution/requestApproval" => {
                let label = if !p["networkApprovalContext"].is_null() {
                    "Allow network access?"
                } else if p["kind"] == "writeStdin" {
                    "Send input to this process?"
                } else {
                    "Allow this command?"
                };
                let detail = json!({"command":p["command"],"cwd":p["cwd"],"network":p["networkApprovalContext"],"permissions":p["additionalPermissions"]});
                (
                    label,
                    json!({"decision":"accept"}),
                    json!({"decision":"decline"}),
                    detail,
                )
            }
            "item/fileChange/requestApproval" => (
                if p["grantRoot"].is_string() {
                    "Allow writes under this root for the session?"
                } else {
                    "Allow these file changes?"
                },
                json!({"decision":"accept"}),
                json!({"decision":"decline"}),
                json!({"root":p["grantRoot"]}),
            ),
            "item/permissions/requestApproval" => (
                "Grant these permissions for this turn?",
                json!({"permissions":p["permissions"],"scope":"turn"}),
                json!({"permissions":{},"scope":"turn"}),
                json!({"cwd":p["cwd"],"permissions":p["permissions"]}),
            ),
            _ => {
                emit(
                    json!({"kind":"error","threadId":p["threadId"],"error":format!("Unsupported Codex request ({method}) was declined.")}),
                );
                return Some(
                    json!({"id":id,"error":{"code":-32601,"message":"Unsupported request in Vertex Code"}}),
                );
            }
        };
        let available = p["availableDecisions"].as_array();
        let mut detail = detail;
        detail.as_object_mut().unwrap().retain(|_, v| !v.is_null());
        let can_allow = available.is_none_or(|choices| choices.iter().any(|v| v == "accept"))
            && (method != "item/commandExecution/requestApproval"
                || p["command"].is_string()
                || p["networkApprovalContext"].is_object());
        let key = id.to_string();
        self.0.insert(
            key.clone(),
            Pending {
                id: id.clone(),
                thread: p["threadId"].clone(),
                turn: p["turnId"].clone(),
                grant: if can_allow { grant } else { Value::Null },
                deny,
            },
        );
        emit(
            json!({"kind":"approval","key":key,"threadId":p["threadId"],"turnId":p["turnId"],"itemId":p["itemId"],
            "label":label,"reason":p["reason"],"detail":detail,"canAllow":can_allow,
            "scope": if method == "item/permissions/requestApproval" {"turn"}
                else if p["grantRoot"].is_string() {"session"} else {"once"}}),
        );
        None
    }

    pub fn answer(&mut self, key: &str, allow: bool) -> Result<Value> {
        let request = self
            .0
            .get(key)
            .ok_or("This approval request has expired.")?;
        if allow && request.grant.is_null() {
            return Err("This request cannot be approved here.".into());
        }
        let response =
            json!({"id":request.id,"result":if allow {&request.grant} else {&request.deny}});
        self.0.remove(key);
        Ok(response)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn plan_snapshots_are_scoped_and_replaceable() {
        let (send, recv) = std::sync::mpsc::channel();
        let emit: Events = Box::new(move |event| send.send(event).unwrap());
        let mut p = json!({"threadId":"t","turnId":"a","plan":[{"step":" Build course ","status":"inProgress","extra":true},{"step":"Test","status":"pending"},{"step":"?","status":"unknown"}]});
        let mut approvals = Approvals::default();
        notify("turn/plan/updated", &p, &mut approvals, &emit);
        let event = recv.recv().unwrap();
        assert_eq!(event["threadId"], "t");
        assert_eq!(
            event["item"]["steps"],
            json!([{"step":"Build course","status":"inProgress"},{"step":"Test","status":"pending"}])
        );
        p["plan"] = json!([]);
        notify("turn/plan/updated", &p, &mut approvals, &emit);
        let cleared = recv.recv().unwrap();
        assert_eq!(event["item"]["id"], cleared["item"]["id"]);
        assert_eq!(cleared["item"]["steps"], json!([]));
    }

    #[test]
    fn projects_only_inline_references_and_preserves_approved_views() {
        let url = "data:image/jpeg;base64,/9j/2Q==";
        let mut input = json!({"type":"userMessage","id":"v","content":[{"type":"text","text":"check"},{"type":"image","url":url},{"type":"image","url":"https://example.com/invalid"},{"type":"localImage","path":"private"}]});
        let projected = item(&input).unwrap();
        assert_eq!(projected["images"], json!([url]));
        assert_eq!(projected["kind"], "user");
        input["content"][0]["text"] = json!(crate::images::VIEWPORT);
        assert_eq!(item(&input).unwrap()["tool"], "studio");
        let result = json!({"type":"dynamicToolCall","id":"m","tool":"vertex_studio_scene","contentItems":[{"type":"inputText","text":r#"{"objects":[]}"#}]});
        assert_eq!(item(&result).unwrap()["scene"]["objects"], json!([]));
    }
    #[test]
    fn keeps_diffs_attached_to_their_files() {
        let event = json!({"id":"abc", "type":"fileChange","status":"completed","changes":[
            {"kind":{"type":"add"},"path":"a.ts","diff":"added"},
            {"kind":{"type":"update","move_path":"c.ts"},"path":"b.ts","diff":"-one\n+two"}
        ]});
        let entry = item(&event).unwrap();
        assert_eq!(entry["files"][0]["operation"], "add");
        assert_eq!(entry["files"][1]["movedTo"], "c.ts");
        assert_eq!(entry["files"][1]["diff"], "-one\n+two");
    }

    #[test]
    fn a_permission_grant_is_scoped_and_single_use() {
        let mut approvals = Approvals::default();
        let emit: Events = Box::new(|_| {});
        let params =
            json!({"threadId":"t","turnId":"u","permissions":{"network":{"enabled":true}}});
        approvals.request(
            "item/permissions/requestApproval",
            &json!("request"),
            &params,
            &emit,
        );
        let key = json!("request").to_string();
        let result = approvals.answer(&key, true).unwrap();
        assert_eq!(result["id"], "request");
        assert_eq!(result["result"]["scope"], "turn");
        assert_eq!(result["result"]["permissions"], params["permissions"]);
        assert!(approvals.answer(&key, true).is_err());
    }

    #[test]
    fn approvals_expire_and_unknown_requests_fail_closed() {
        let mut approvals = Approvals::default();
        let emit: Events = Box::new(|_| {});
        let params = json!({"threadId":"t","turnId":"u","command":"whoami","availableDecisions":["decline"]});
        approvals.request(
            "item/commandExecution/requestApproval",
            &json!(7),
            &params,
            &emit,
        );
        assert!(approvals.answer("7", true).is_err());
        notify(
            "serverRequest/resolved",
            &json!({"threadId":"t","requestId":7}),
            &mut approvals,
            &emit,
        );
        assert!(approvals.answer("7", false).is_err());
        let response = approvals
            .request("unknown", &json!(8), &params, &emit)
            .unwrap();
        assert_eq!(response["error"]["code"], -32601);
        assert!(approvals.answer("8", true).is_err());
    }

    #[test]
    fn distinguishes_declined_reviews_from_execution_failures() {
        let mut call = json!({"type":"dynamicToolCall","id":"i","tool":"vertex_studio_edit",
            "status":"failed","contentItems":[{"type":"inputText","text":crate::engines::roblox::author::DECLINED}]});
        let projected = item(&call).unwrap();
        assert_eq!(projected["status"], "declined");
        assert!(projected.get("contentItems").is_none());
        call["contentItems"] = Value::Null;
        assert_eq!(item(&call).unwrap()["status"], "failed");
    }
    #[test]
    fn ignores_private_protocol_fields() {
        let tool = json!({"type":"mcpToolCall","tool":"list","id":"i","status":"completed","arguments":{"private":true},"result":"private"});
        let entry = item(&tool).unwrap();
        assert!(entry.get("arguments").is_none() && entry.get("result").is_none());
        assert!(item(&json!({"type":"reasoning","id":"r","content":["private"]})).is_none());
    }
}
