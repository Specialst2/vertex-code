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

pub const NAME: &str = "Roblox_Studio";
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
        let Some(name) = p["name"].as_str() else {
            continue;
        };
        if id.is_empty() || p["mode"] == "StartPage" {
            continue;
        }
        list.push(json!({
            "id":id, "name":name, "mode":p["mode"], "persisted":p["persistedToCloud"],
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
    place_id: Option<String>,
    game_id: Option<String>,
}

impl Target {
    fn matches(&self, place: &Value) -> bool {
        place["id"] == self.id
            && place["name"] == self.name
            && place["placeId"].as_str() == self.place_id.as_deref()
            && place["gameId"].as_str() == self.game_id.as_deref()
    }
}

fn only_target(list: &[Value], target: &Target) -> Result<()> {
    match list {
        [place] if target.matches(place) => Ok(()),
        [_, _, ..] => {
            Err("Keep only the shared Studio place open or detach it before sending.".into())
        }
        _ => Err("Shared place disconnected. Reopen it or detach Studio before sending.".into()),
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
    index: Option<context::Index>,
    server: Option<Server>,
    tools: Vec<String>,
}
impl Studio {
    pub fn clear_index(&mut self) {
        self.index = None;
    }
    pub async fn stop(&mut self) {
        self.index = None;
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
        if refresh {
            self.index = None;
        }
        let list = places(self.invoke(LIST, json!({})).await?)?;
        if self.index.as_ref().is_some_and(|i| !i.matches_edit(&list)) {
            self.index = None;
        }
        if list.is_empty() {
            self.tools.clear()
        } else if refresh || self.tools.is_empty() {
            let result = self.rpc("tools/list", json!({})).await?;
            self.tools = catalog(&result)?;
        }
        Ok(json!({"places":list,"tools":self.tools}))
    }

    pub async fn check_shared(&mut self, target: &Target) -> Result<()> {
        let list = places(self.invoke(LIST, json!({})).await?)?;
        if self.index.as_ref().is_some_and(|i| !i.matches_edit(&list)) {
            self.index = None;
        }
        only_target(&list, target)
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

// Per-process Codex overrides. Never write the user's config, and never give a
// model the panel's play controls, a Luau evaluator, uploads or cloud APIs.
pub fn configure(command: &mut Command, shared: bool) -> Result<()> {
    let exe = executable();
    if shared && exe.is_none() {
        return Err("Roblox Studio MCP is unavailable.".into());
    }
    // Override individual keys so stricter per-tool approval and deny rules
    // in the user's Codex configuration remain in effect.
    let mut set = |field: &str, value: Value| {
        command
            .arg("-c")
            .arg(format!("mcp_servers.{NAME}.{field}={value}"));
    };
    if cfg!(windows) {
        set("command", json!("cmd.exe"));
        set("args", json!(["/d", "/c", r".\mcp.bat"]));
        if let Some(path) = &exe {
            set("cwd", json!(path.parent().unwrap()));
        }
    } else {
        let path = exe.unwrap_or_else(|| {
            PathBuf::from("/Applications/RobloxStudio.app/Contents/MacOS/StudioMCP")
        });
        set("command", json!(path));
        set("args", json!([]));
    }
    set("enabled", json!(shared));
    set("enabled_tools", json!(READ));
    set("startup_timeout_sec", json!(18));
    Ok(())
}

pub async fn verify_catalog(rpc: &crate::process::Rpc, thread: &str) -> Result<()> {
    let reply = rpc
        .call(
            "mcpServerStatus/list",
            json!({"threadId":thread,"serverName":NAME,"detail":"toolsAndAuthOnly"}),
        )
        .await?;
    let registration = reply["data"]
        .as_array()
        .and_then(|rows| rows.iter().find(|item| item["name"] == NAME));
    if let Some(server) = registration {
        if let Some(tools) = server["tools"].as_object() {
            if !tools.is_empty() && tools.keys().all(|name| READ.contains(&name.as_str())) {
                return Ok(());
            }
        }
    }
    Err("Codex couldn't confirm the read-only Studio tools. Check Studio and reconnect before sending.".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::time::{sleep, Duration};

    #[test]
    fn parses_truncation_and_rejects_unscoped_tools() {
        let response = parse(
            r#"Note: Output limited

[{"fullPath":"Workspace","name":"Workspace","className":"Workspace"}]"#,
        )
        .unwrap();
        assert_eq!(tree(response, "").unwrap()[0]["path"], "Workspace");
        let unscoped = json!({"tools":[
            {"name":"upload_image"},
            {"name":"start_stop_play","inputSchema":{"properties":{"is_start":{}}}}
        ]});
        assert!(catalog(&unscoped).unwrap().is_empty());
        for forbidden in [
            PLAY,
            "multi_edit",
            "execute_luau",
            "upload_image",
            "open_place",
        ] {
            assert!(!READ.contains(&forbidden));
        }
    }

    #[test]
    fn requires_one_matching_place_and_preserves_plain_text() {
        let list = places(json!({"studios":[
            {"name":"Start","id":"home","mode":"StartPage"},
            {"name":"Local","id":"a","placeId":0,"gameId":null},
            {"name":"Saved","id":"b","placeId":"1234","universeId":5678}
        ]}))
        .unwrap();
        assert_eq!(list.len(), 2);
        assert!(list[0]["placeId"].is_null() && list[0]["gameId"].is_null());
        assert_eq!(list[1]["gameId"], "5678");
        let target: Target = serde_json::from_value(list[0].clone()).unwrap();
        assert!(only_target(&list, &target).is_err());
        assert!(only_target(&list[..1], &target).is_ok());
        assert!(only_target(&list[1..], &target).is_err());
        assert!(only_target(&[], &target).is_err());
        assert!(only_target(&[json!({"id":"a","name":"Other"})], &target).is_err());
        assert!(only_target(&[json!({"id":"a","name":"Local","placeId":"42"})], &target).is_err());
        assert_eq!(
            content(json!({"content":[{"text":"[42]"}]}), true).unwrap(),
            "[42]"
        );
    }

    #[tokio::test]
    #[ignore = "starts and stops play only on a user-authorized disposable Studio Baseplate"]
    async fn live_studio() -> Result<()> {
        assert_eq!(
            std::env::var("VERTEX_DISPOSABLE_BASEPLATE").as_deref(),
            Ok("yes")
        );
        let mut studio = Studio::default();
        let mut data = studio.discover(true).await?;
        for _ in 0..15 {
            if !data["places"].as_array().unwrap().is_empty() {
                break;
            }
            sleep(Duration::from_secs(1)).await;
            data = studio.discover(false).await?;
        }
        let entries = data["places"].as_array().unwrap();
        assert_eq!(entries.len(), 1);
        let p = &entries[0];
        assert!(matches!(p["name"].as_str(), Some("Place1" | "Baseplate")));
        assert_eq!(p["persisted"], false);
        assert!(p["placeId"].is_null());
        assert_eq!(p["mode"], "Edit");
        let id = p["id"].as_str().unwrap();
        let items = studio.query(id, "children", "Workspace", 1).await?;
        assert!(items
            .as_array()
            .unwrap()
            .iter()
            .any(|n| n["path"] == "Workspace.Baseplate"));
        let info = studio
            .query(id, "inspect", "Workspace.Baseplate", 1)
            .await?;
        assert_eq!(info[0]["properties"]["Anchored"], true);
        let scripts = studio.query(id, "scripts", "", 1).await?;
        assert!(scripts.as_array().unwrap().is_empty());
        println!(
            "Confirmed unsaved Baseplate, hierarchy, properties and no game scripts. Tools: {:?}",
            studio.tools
        );
        let _ = studio.query(id, "output", "", 1).await?;
        let target: Target = serde_json::from_value(p.clone()).unwrap();
        studio.play(&target, true).await?;
        // Attempt cleanup even if the read fails. Never repeat a state-changing call.
        let observed = inspect_playtest(&mut studio, id).await;
        if studio.target(id).await?["mode"] == "Play" {
            studio.play(&target, false).await?;
        }
        for _ in 0..15 {
            sleep(Duration::from_secs(1)).await;
            if studio.target(id).await?["mode"] == "Edit" {
                println!("Returned to Edit mode.");
                studio.stop().await;
                return observed;
            }
        }
        Err("Please stop the disposable playtest in Studio.".into())
    }

    async fn inspect_playtest(studio: &mut Studio, id: &str) -> Result<()> {
        for _ in 0..15 {
            sleep(Duration::from_secs(1)).await;
            if studio.target(id).await?["mode"] != "Play" {
                continue;
            }
            println!("Confirmed Play mode.");
            let state = studio
                .invoke("get_studio_state", json!({"studio_id":id}))
                .await?;
            if !state.as_str().unwrap_or_default().contains("Client") {
                println!("No client data model reported, skipping runtime script check.");
                return Ok(());
            }
            // The Baseplate has no authored scripts. Check only a default player
            // script in the temporary client. Never print player paths or source.
            sleep(Duration::from_secs(2)).await;
            let rows=tree(studio.invoke("search_game_tree",json!({
                "studio_id":id,"datamodel_type":"Client","instance_type":"LuaSourceContainer",
                "path":"Players","max_depth":6,"head_limit":100
            })).await?, "Players")?;
            if let Some(path) = rows
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(|n| n["path"].as_str())
                .find(|s| {
                    s.ends_with(".PlayerScripts.PlayerModule")
                        || s.ends_with(".PlayerScripts.PlayerScriptsLoader")
                })
            {
                let source = studio
                    .invoke(
                        "script_read",
                        json!({
                           "studio_id":id,"datamodel_type":"Client","target_file":path,
                           "should_read_entire_file":false,"start_line_one_indexed":1,
                           "end_line_one_indexed_inclusive":4
                        }),
                    )
                    .await?;
                if !source
                    .as_str()
                    .is_some_and(|s| s.lines().any(|line| line.trim_start().starts_with("1→")))
                {
                    return Err("Studio did not return the expected numbered script lines.".into());
                }
                println!("Read a numbered source excerpt from a built-in client script.");
            } else {
                println!("No default player module available, skipping source read.");
            }
            return Ok(());
        }
        Err("Studio did not report Play mode.".into())
    }
}
