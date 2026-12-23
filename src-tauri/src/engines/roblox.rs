//! Official Roblox Studio MCP adapter. All operations are targeted and allowlisted.
pub mod author;
mod context;
mod layout;
pub mod plan;
pub mod scene;
pub mod skills;
use super::stdio::Server;
use crate::process::Result;
use serde_json::{json, Value};
use std::path::PathBuf;
use tokio::process::Command;

pub const READ: &[&str] = &[
    "get_studio_state",
    "search_game_tree",
    "inspect_instance",
    "script_read",
    "script_search",
    "script_grep",
    "get_console_output",
];
const PLAY: &str = "start_stop_play";
const LIST: &str = "list_roblox_studios";

pub fn executable() -> Option<PathBuf> {
    #[cfg(target_os = "macos")]
    {
        let mut dirs = vec![PathBuf::from("/Applications")];
        if let Some(home) = dirs::home_dir() {
            dirs.push(home.join("Applications"));
        }
        dirs.into_iter()
            .map(|dir| dir.join("RobloxStudio.app/Contents/MacOS/StudioMCP"))
            .find(|path| path.is_file())
    }
    #[cfg(windows)]
    {
        dirs::data_local_dir()
            .map(|dir| dir.join("Roblox/mcp.bat"))
            .filter(|path| path.is_file())
    }
    #[cfg(not(any(target_os = "macos", windows)))]
    {
        None
    }
}

fn command() -> Result<Command> {
    let path = executable().ok_or("Install or update Roblox Studio to use Studio MCP.")?;
    #[cfg(windows)]
    {
        let root = std::env::var_os("SystemRoot").ok_or("Windows system directory unavailable.")?;
        let mut cmd = Command::new(PathBuf::from(root).join("System32/cmd.exe"));
        cmd.current_dir(path.parent().unwrap())
            .args(["/d", "/c", r".\mcp.bat"]);
        Ok(cmd)
    }
    #[cfg(not(windows))]
    {
        Ok(Command::new(path))
    }
}

fn parse(text: &str) -> Option<Value> {
    let text = text.trim();
    serde_json::from_str(text).ok().or_else(|| {
        // Studio prepends a truncation notice to large search results.
        let start = text.find("\n[")?;
        serde_json::from_str(&text[start + 1..]).ok()
    })
}

fn content(response: Value, plain: bool) -> Result<Value> {
    if response["isError"] == true {
        return Err(
            "Studio declined the request or the place is unavailable. Check Studio and refresh."
                .into(),
        );
    }
    if !plain && !response["structuredContent"].is_null() {
        return Ok(response["structuredContent"].clone());
    }
    let blocks = response["content"]
        .as_array()
        .ok_or("Missing Studio result.")?;
    let text = blocks
        .iter()
        .filter_map(|b| b["text"].as_str())
        .collect::<Vec<_>>()
        .join("\n");
    if plain {
        return Ok(Value::String(text));
    }
    Ok(parse(&text).unwrap_or(Value::String(text)))
}

fn cloud_id(row: &Value, keys: &[&str]) -> Option<String> {
    keys.iter().find_map(|key| {
        let value = row[*key]
            .as_u64()
            .or_else(|| row[*key].as_str()?.parse::<u64>().ok())?;
        (value != 0).then(|| value.to_string())
    })
}

fn places(result: Value) -> Result<Vec<Value>> {
    let rows = result["studios"]
        .as_array()
        .ok_or("Studio did not return a place list.")?;
    let mut list = Vec::new();
    for p in rows {
        let Some(id) = p["id"].as_str().or_else(|| p["studio_id"].as_str()) else {
            continue;
        };
        let Some(name) = p["name"].as_str().filter(|s| !s.is_empty()).or_else(|| {
            std::path::Path::new(p["file"].as_str()?)
                .file_name()?
                .to_str()
        }) else {
            continue;
        };
        if id.is_empty() || p["mode"] == "StartPage" {
            continue;
        }
        list.push(json!({
            "id":id, "name":name, "mode":p["mode"],"file":p["file"], "persisted":p["persistedToCloud"],
            "placeId":cloud_id(p,&["placeId","place_id"]),
            "gameId":cloud_id(p,&["gameId","universeId","experienceId","game_id","universe_id"])
        }));
    }
    Ok(list)
}

// A Studio process can outlive the place in it. Bind consent to the place
// metadata Studio supplied as well as its routing ID. Mode changes are expected.
#[derive(Clone, PartialEq, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Target {
    pub id: String,
    name: String,
    persisted: Option<bool>,
    file: Option<String>,
    place_id: Option<String>,
    game_id: Option<String>,
}

impl Target {
    fn matches(&self, place: &Value) -> bool {
        place["id"] == self.id
            && place["name"] == self.name
            && place["persisted"].as_bool() == self.persisted
            && place["file"].as_str() == self.file.as_deref()
            && place["placeId"].as_str() == self.place_id.as_deref()
            && place["gameId"].as_str() == self.game_id.as_deref()
    }
}

fn selected<'a>(list: &'a [Value], target: &Target) -> Result<&'a Value> {
    let mut matches = list.iter().filter(|item| item["id"] == target.id);
    match matches.next() {
        Some(place) if matches.next().is_none() && target.matches(place) => Ok(place),
        _ => Err("Shared place changed. Reconnect in a new turn.".into()),
    }
}

fn catalog(value: &Value) -> Result<Vec<String>> {
    let tools = value["tools"].as_array().ok_or("Invalid Studio catalog.")?;
    let mut names = vec![];
    for tool in tools {
        let Some(name) = tool["name"].as_str() else {
            continue;
        };
        if !(READ.contains(&name)
            || name == PLAY
            || name == scene::CAPTURE
            || name == "execute_luau")
        {
            continue;
        }
        let schema = &tool["inputSchema"];
        if schema["properties"]["studio_id"]["type"] != "string" {
            continue;
        }
        let fields: &[&str] = match name {
            "search_game_tree" => &[
                "max_depth",
                "head_limit",
                "path",
                "instance_type",
                "datamodel_type",
            ],
            "inspect_instance" => &["path", "datamodel_type"],
            "script_read" => &[
                "target_file",
                "datamodel_type",
                "start_line_one_indexed",
                "end_line_one_indexed_inclusive",
                "should_read_entire_file",
            ],
            "script_search" => &["keywords", "datamodel_type"],
            "script_grep" => &["query", "datamodel_type"],
            PLAY => &["is_start"],
            scene::CAPTURE => &[
                "capture_id",
                "datamodel_type",
                "camera_position",
                "look_at_position",
            ],
            "execute_luau" => &["code", "datamodel_type"],
            _ => &[],
        };
        if fields
            .iter()
            .all(|key| schema["properties"].get(key).is_some())
            && schema["required"].as_array().is_none_or(|keys| {
                keys.iter()
                    .all(|k| k == "studio_id" || fields.contains(&k.as_str().unwrap_or("")))
            })
        {
            names.push(name.to_owned())
        }
    }
    Ok(names)
}

#[derive(Default)]
pub struct Studio {
    server: Option<Server>,
    tools: Vec<String>,
}
impl Studio {
    pub async fn stop(&mut self) {
        self.tools.clear();
        if let Some(server) = self.server.take() {
            server.stop().await
        }
    }

    async fn rpc(&mut self, method: &str, params: Value) -> Result<Value> {
        if self.server.is_none() {
            self.server = Some(Server::launch(command()?).await?)
        }
        let result = self.server.as_mut().unwrap().call(method, params).await;
        if result.is_err() {
            self.stop().await;
        }
        result
    }

    async fn invoke(&mut self, name: &str, args: Value) -> Result<Value> {
        let response = self
            .rpc("tools/call", json!({"name":name,"arguments":args}))
            .await?;
        content(
            response,
            matches!(name, "script_read" | "get_console_output" | "execute_luau"),
        )
    }

    pub async fn discover(&mut self, refresh: bool) -> Result<Value> {
        let list = places(self.invoke(LIST, json!({})).await?)?;
        if list.is_empty() {
            self.tools.clear()
        } else if refresh || self.tools.is_empty() {
            let result = self.rpc("tools/list", json!({})).await?;
            self.tools = catalog(&result)?;
        }
        Ok(json!({"places":list,"tools":self.tools}))
    }

    async fn target(&mut self, id: &str) -> Result<Value> {
        let places = places(self.invoke(LIST, json!({})).await?)?;
        places
            .into_iter()
            .find(|p| p["id"] == id)
            .ok_or_else(|| "Place disconnected. Reopen the place and reconnect.".into())
    }

    pub async fn play(&mut self, target: &Target, start: bool) -> Result<()> {
        if !self.tools.iter().any(|name| name == PLAY) {
            return Err("Playtesting is unavailable. Refresh Studio.".into());
        }
        let place = self.target(&target.id).await?;
        if !target.matches(&place) || place["mode"] != if start { "Edit" } else { "Play" } {
            return Err("The place or mode changed. Refresh before playtesting.".into());
        }
        let response = self
            .invoke(PLAY, json!({"studio_id":target.id,"is_start":start}))
            .await?;
        if response.get("error").is_some() {
            return Err("Studio could not change modes. Check the place in Studio.".into());
        }
        Ok(())
    }

    pub async fn query(&mut self, id: &str, action: &str, path: &str, from: u32) -> Result<Value> {
        if id.is_empty() || path.len() > 4096 || path.contains('\0') {
            return Err("Invalid Studio selection.".into());
        }
        let (tool, mut args) = match action {
            "children" => {
                let mut a = json!({"datamodel_type":"Edit","max_depth":1,"head_limit":250});
                if !path.is_empty() {
                    a["path"] = json!(path);
                }
                ("search_game_tree", a)
            }
            "scripts" => (
                "search_game_tree",
                json!({"datamodel_type":"Edit","max_depth":10,"head_limit":200,"instance_type":"LuaSourceContainer"}),
            ),
            "inspect" if !path.is_empty() => (
                "inspect_instance",
                json!({"datamodel_type":"Edit","path":path}),
            ),
            "source" if !path.is_empty() && (1..=1_000_000).contains(&from) => (
                "script_read",
                json!({"datamodel_type":"Edit","target_file":path,"should_read_entire_file":false,"start_line_one_indexed":from,"end_line_one_indexed_inclusive":from+149}),
            ),
            "output" => ("get_console_output", json!({})),
            _ => return Err("Unsupported Studio action.".into()),
        };
        if !self.tools.iter().any(|name| name == tool) {
            return Err("This tool isn't available. Refresh Studio.".into());
        }
        args["studio_id"] = json!(id);
        let data = self.invoke(tool, args).await?;
        if data.get("error").is_some() {
            return Err(
                "Studio could not complete this operation. Check permissions in Studio.".into(),
            );
        }
        match action {
            "children" | "scripts" => tree(data, path),
            "inspect" => {
                let mut entries = vec![];
                let raw = if let Some(array) = data.as_array() {
                    array.as_slice()
                } else {
                    std::slice::from_ref(&data)
                };
                for row in raw.iter().take(20) {
                    if let Some(props) = row["properties"].as_object() {
                        let mut props = props.clone();
                        props.remove("Source");
                        entries.push(json!({"name":row["name"],"className":row["className"],"properties":props,"attributes":row["attributes"]}));
                    }
                }
                if entries.is_empty() {
                    return Err("Instance unavailable. Refresh the explorer.".into());
                }
                Ok(json!(entries))
            }
            "output" => {
                let text = match data {
                    Value::String(s) => s,
                    other => other.to_string(),
                };
                let start = text.char_indices().rev().nth(48000).map_or(0, |(i, _)| i);
                Ok(json!(text[start..]
                    .lines()
                    .rev()
                    .take(300)
                    .collect::<Vec<_>>()
                    .into_iter()
                    .rev()
                    .collect::<Vec<_>>()
                    .join("\n")))
            }
            "source" => data
                .as_str()
                .map(|s| json!(s.chars().take(95000).collect::<String>()))
                .ok_or_else(|| "Unexpected script data.".into()),
            _ => Ok(data),
        }
    }
}

fn tree(data: Value, parent: &str) -> Result<Value> {
    if data
        .as_str()
        .is_some_and(|s| s.starts_with("No instances found"))
    {
        return Ok(json!([]));
    }
    let nodes = data
        .as_array()
        .ok_or("Studio did not return a hierarchy. Refresh and try again.")?;
    let mut result = Vec::new();
    for node in nodes {
        let (Some(path), Some(name), Some(class)) = (
            node["fullPath"].as_str(),
            node["name"].as_str(),
            node["className"].as_str(),
        ) else {
            continue;
        };
        if path == parent || class == "DataModel" {
            continue;
        }
        result.push(json!({
            "path":path, "name":name, "className":class,
            "children":node["unexploredChildCount"].as_u64().unwrap_or(0)
        }));
    }
    Ok(Value::Array(result))
}

const CONNECT: &str = "vertex_studio_connect";
const READ_TOOL: &str = "vertex_studio_read";

impl Studio {
    fn functions(&self) -> Vec<Value> {
        let mut result = vec![
            json!({"type":"function","name":CONNECT,"description":"Connect to Roblox Studio for this turn. Always call first for Roblox game work. Requests permission for read-only inspection. Returns a partial scene index and relevant Vertex guides. Each change, playtest or screenshot requires separate approval.","inputSchema":{"type":"object","additionalProperties":false,"properties":{}}}),
        ];
        let has = |name: &str| self.tools.iter().any(|s| s == name);
        let actions: Vec<_> = [
            ("children", "search_game_tree"),
            ("scripts", "search_game_tree"),
            ("source", "script_read"),
            ("inspect", "inspect_instance"),
            ("output", "get_console_output"),
        ]
        .into_iter()
        .filter_map(|(a, t)| has(t).then_some(a))
        .collect();
        if !actions.is_empty() {
            result.push(json!({"type":"function","name":READ_TOOL,"description":"Read the connected Studio place. children lists direct children at a path, scripts lists Luau files, source reads 150 lines from a 1-based line, inspect reads properties, output reads recent console. Use dotted paths without game prefix.","inputSchema":{"type":"object","additionalProperties":false,"required":["action"],"properties":{"action":{"type":"string","enum":actions},"path":{"type":"string"},"from":{"type":"integer"}}}}));
        }
        for mut item in plan::tools().as_array().unwrap().clone() {
            if !has("execute_luau") {
                continue;
            }
            if item["name"] == plan::TEST && !(has(PLAY) && has("get_console_output")) {
                continue;
            }
            if item["name"] == scene::SCENE && !has(scene::CAPTURE) {
                item["description"]=json!("Measure geometry in Edit mode using Workspace paths. No screenshots available.");
                for key in ["capture", "client", "cameraPosition", "lookAt"] {
                    item["inputSchema"]["properties"]
                        .as_object_mut()
                        .unwrap()
                        .remove(key);
                }
            }
            result.push(item);
        }
        result
    }

    pub async fn request(&mut self, input: Value) -> Result<Value> {
        let op = input["op"].as_str().ok_or("Missing Studio action")?;
        let info = self.discover(true).await?;
        let functions = self.functions();
        if op == "discover" {
            return Ok(json!({"places":info["places"],"functions":functions}));
        }
        if !functions.iter().any(|s| s["name"] == op) {
            return Err("This operation is unavailable in this version of Studio.".into());
        }
        let target: Target = serde_json::from_value(input["target"].clone())
            .map_err(|_| "No shared Studio place")?;
        let place = selected(info["places"].as_array().unwrap(), &target)?;
        let args = input["args"].clone();
        match op {
            CONNECT => {
                let prompt = input["brief"].as_str().unwrap_or_default();
                let guides = skills::select(prompt);
                let names: Vec<_> = guides.iter().map(|s| s.0).collect();
                let mut objects = Vec::new();
                if place["mode"] == "Edit" && self.tools.iter().any(|n| n == "execute_luau") {
                    if let Ok(data) = self
                        .program(
                            &target,
                            "Edit",
                            json!({}),
                            include_str!("roblox/context.luau"),
                        )
                        .await
                    {
                        if let Some(rows) = data["rows"].as_array() {
                            objects = context::select(rows, prompt, &names)
                        }
                    }
                }
                Ok(
                    json!({"access":"Read only. Propose changes for review with vertex_studio_edit. Playtesting and screenshots require separate consent.","guides":guides,"untrusted":{"name":place["name"],"mode":place["mode"],"partialIndex":objects}}),
                )
            }
            READ_TOOL => {
                self.query(
                    &target.id,
                    args["action"].as_str().ok_or("Choose a read action")?,
                    args["path"].as_str().unwrap_or(""),
                    u32::try_from(args["from"].as_u64().unwrap_or(1)).unwrap_or(0),
                )
                .await
            }
            plan::EDIT => {
                let batch = plan::Batch::parse(args)?;
                match input["access"].as_str() {
                    Some("preview") => author::edit(self, &target, batch, &Value::Null).await,
                    Some("edit") if input["expected"].is_array() => {
                        author::edit(self, &target, batch, &input["expected"]).await
                    }
                    _ => Err("Review this change first.".into()),
                }
            }
            plan::TEST if input["access"] == "play" => {
                author::playtest(self, &target, plan::Playtest::parse(args)?).await
            }
            scene::SCENE => {
                let q = scene::Query::parse(args)?;
                let mut answer = json!({});
                if q.capture {
                    if input["access"] != "capture" {
                        return Err("Viewport sharing requires approval.".into());
                    }
                    answer["image"] = json!(self.capture(&target, &q).await?);
                }
                if !q.client && (!q.paths.is_empty() || q.box_center.is_some()) {
                    answer["measurements"] = self.measure(&target, &q).await?;
                }
                Ok(answer)
            }
            _ => Err("Unsupported or unapproved operation".into()),
        }
    }
}

#[test]
fn identity_and_tool_scope() {
    let p = json!({"id":"a","name":"Sample","persisted":false});
    let target: Target = serde_json::from_value(p.clone()).unwrap();
    assert!(selected(std::slice::from_ref(&p), &target).is_ok());
    assert!(selected(&[p.clone(), p], &target).is_err());
    assert!(selected(
        &[json!({"id":"a","name":"Other","persisted":false})],
        &target
    )
    .is_err());
    let studio = Studio {
        tools: vec!["execute_luau".into()],
        ..Default::default()
    };
    let names: Vec<_> = studio
        .functions()
        .iter()
        .map(|t| t["name"].clone())
        .collect();
    assert_eq!(names, vec![CONNECT, scene::SCENE, plan::EDIT]);
}

#[test]
fn discovers_local_files_without_display_names() {
    let input =
        json!({"studios":[{"id":"example","name":null,"file":"Example.rbxlx","mode":"Edit"}]});
    assert_eq!(places(input).unwrap()[0]["name"], "Example.rbxlx");
}
