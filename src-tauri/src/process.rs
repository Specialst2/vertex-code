//! One private, newline-delimited App Server connection per desktop window.
use crate::engines::roblox::author::Author;
use crate::protocol::{self, Approvals};
use serde_json::{json, Value};
use std::sync::Arc;
use std::{
    collections::HashMap,
    env,
    path::{Path, PathBuf},
    process::Stdio,
    time::Duration,
};
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader},
    process::{ChildStdin, Command},
    sync::{mpsc, oneshot},
    task::JoinHandle,
    time::timeout,
};

pub type Result<T> = std::result::Result<T, String>;
pub type Events = Box<dyn Fn(Value) + Send + Sync>;
type Reply = oneshot::Sender<Result<Value>>;

pub(crate) fn executable() -> Result<PathBuf> {
    let name = if cfg!(windows) { "codex.exe" } else { "codex" };
    if let Some(path) = env::var_os("VERTEX_CODEX_PATH") {
        let path = PathBuf::from(path);
        if path.is_absolute() && path.is_file() {
            return Ok(path);
        }
        return Err("VERTEX_CODEX_PATH must point to an existing absolute executable path.".into());
    }
    let mut paths = Vec::new();
    if let Some(home) = dirs::home_dir() {
        paths.push(home.join(".local/bin"));
        paths.push(home.join(".codex/packages/standalone/current/bin"));
    }
    paths.extend(env::split_paths(&env::var_os("PATH").unwrap_or_default()));
    #[cfg(target_os = "macos")]
    paths.extend(["/opt/homebrew/bin".into(), "/usr/local/bin".into()]);
    #[cfg(windows)]
    if let Some(appdata) = dirs::config_dir() {
        paths.push(appdata.join("npm"));
    }
    for dir in paths.into_iter().filter(|dir| dir.is_absolute()) {
        let file = dir.join(name);
        if file.is_file() {
            return Ok(file);
        }
        // npm's Windows shim is a .cmd. Launch its native binary directly without cmd.exe.
        #[cfg(windows)]
        for arch in ["x86_64", "aarch64"] {
            let tag = if arch == "x86_64" { "x64" } else { "arm64" };
            let vendor = format!("vendor/{arch}-pc-windows-msvc/codex/codex.exe");
            let package = dir.join("node_modules/@openai/codex");
            for root in [
                package.join(format!("node_modules/@openai/codex-win32-{tag}")),
                package,
            ] {
                let file = root.join(&vendor);
                if file.is_file() {
                    return Ok(file);
                }
            }
        }
    }
    Err(
        "Codex CLI was not found. Install Codex or set VERTEX_CODEX_PATH and restart Vertex Code."
            .into(),
    )
}

// Some Codex runtimes display image tool results in history while failing
// to deliver them to inference. Submit a user-approved viewport as an image
// input on the exact active turn. Geometry remains the text tool result.
async fn share_viewport(actions: &mpsc::WeakSender<Action>, p: &Value, url: String) -> Result<()> {
    let params = json!({"threadId":p["threadId"],"expectedTurnId":p["turnId"],
        "input":[{"type":"text","text":crate::images::VIEWPORT,"text_elements":[]},{"type":"image","url":url}]});
    let (tx, rx) = oneshot::channel();
    let error="Viewport delivery unconfirmed. Do not assume the image was received or retry automatically.";
    actions
        .upgrade()
        .ok_or(error)?
        .send(Action::Call("turn/steer", params, tx))
        .await
        .map_err(|_| error)?;
    match timeout(Duration::from_secs(15), rx).await {
        Ok(Ok(Ok(response))) if response["turnId"] == p["turnId"] => Ok(()),
        _ => Err(error.into()),
    }
}
enum Action {
    Call(&'static str, Value, Reply),
    Decide(String, bool, Reply),
    Stop(Option<&'static str>),
}

pub struct Rpc {
    pub studio: Option<Arc<Author>>,
    actions: mpsc::Sender<Action>,
    worker: JoinHandle<()>,
}

async fn write(input: &mut ChildStdin, message: Value) -> std::io::Result<()> {
    let mut line = serde_json::to_vec(&message)?;
    line.push(b'\n');
    timeout(Duration::from_secs(10), input.write_all(&line)).await?
}

impl Rpc {
    #[cfg(test)]
    pub async fn start(cwd: &Path, events: Events) -> Result<Self> {
        Self::configured(cwd, events, None).await
    }

    pub async fn configured(
        cwd: &Path,
        events: Events,
        studio: Option<Arc<Author>>,
    ) -> Result<Self> {
        let mut command = Command::new(executable()?);
        command
            .current_dir(cwd)
            .args([
                "app-server",
                "--listen",
                "stdio://",
                "-c",
                "model_provider=\"openai\"",
            ])
            .env_remove("OPENAI_API_KEY")
            .env_remove("CODEX_API_KEY")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .kill_on_drop(true);
        crate::engines::roblox::configure(&mut command, studio.is_some())?;
        #[cfg(windows)]
        command.creation_flags(0x08000000); // CREATE_NO_WINDOW
        let mut child = command
            .spawn()
            .map_err(|e| format!("Could not start Codex: {e}"))?;
        let mut input = child.stdin.take().unwrap();
        let mut lines = BufReader::new(child.stdout.take().unwrap()).lines();
        let (actions, mut rx) = mpsc::channel(32);
        let channel = actions.downgrade();
        let author = studio.clone();
        let events = Arc::new(events);
        let (responses, mut replies) = mpsc::channel::<Value>(8);
        let worker = tokio::spawn(async move {
            let mut requests = HashMap::<u64, Reply>::new();
            let mut approvals = Approvals::default();
            let mut sequence = 0u64;
            let failure = loop {
                let outgoing = tokio::select! {
                    response=replies.recv()=>response,
                    action = rx.recv() => match action {
                        Some(Action::Call(method, params, reply)) => {
                            sequence += 1;
                            requests.insert(sequence, reply);
                            Some(json!({"id": sequence, "method": method, "params": params}))
                        }
                        Some(Action::Decide(key, allow, reply)) => {
                            let result = approvals.answer(&key, allow);
                            match result {
                                Ok(response) => {
                                    if write(&mut input, response).await.is_err() {
                                        break Some("Codex could not receive the approval decision.");
                                    }
                                    let _ = reply.send(Ok(Value::Null));
                                }
                                Err(e) => { let _ = reply.send(Err(e)); }
                            }
                            None
                        }
                        Some(Action::Stop(reason)) => break reason,
                        None => break None,
                    },
                    line = lines.next_line() => {
                        let Ok(Some(line)) = line else { break Some("Codex disconnected. Check the CLI installation and reconnect."); };
                        let Ok(msg) = serde_json::from_str::<Value>(&line) else { break Some("Invalid JSON received from Codex."); };
                        match (msg["method"].as_str(), msg.get("id")) {
                            (Some("item/tool/call"),Some(id)) if author.is_some()=>{
                                let engine=author.as_ref().unwrap().clone();
                                let (request,p)=(id.clone(),msg["params"].clone());
                                let (send,events)=(responses.clone(),events.clone());
                                let channel=channel.clone();
                                tokio::spawn(async move{
                                    let result:Result<String>=async {
                                        let reply=engine.handle(&request,&p,&events).await?;
                                        if let Some(url)=reply.viewport {
                                            share_viewport(&channel,&p,url).await?;
                                        }
                                        Ok(reply.text)
                                    }.await;
                                    let success=result.is_ok();
                                    let text=result.unwrap_or_else(|error|error);
                                    let _=send.send(json!({"id":request,"result":{"success":success,"contentItems":[{"type":"inputText","text":text}]}})).await;
                                });
                                None
                            }
                            (Some(method), Some(id)) => approvals.request(method, id, &msg["params"], &events),
                            (Some(method), None) => {
                                if let Some(a)=&author{a.notify(method,&msg["params"])}
                                protocol::notify(method, &msg["params"], &mut approvals, &events);
                                None
                            }
                            (None, Some(id)) => {
                                if let Some(reply) = id.as_u64().and_then(|id| requests.remove(&id)) {
                                    let result = msg.get("result").cloned().ok_or_else(||
                                        msg["error"]["message"].as_str().unwrap_or("Codex request failed.").to_owned());
                                    // The first successful response completes the initialize handshake.
                                    if id == 1 && result.is_ok() &&
                                        write(&mut input, json!({"method":"initialized","params":{}})).await.is_err() {
                                        break Some("Could not initialize Codex.");
                                    }
                                    let _ = reply.send(result);
                                }
                                None
                            }
                            _ => break Some("Invalid App Server message."),
                        }
                    }
                };
                if let Some(msg) = outgoing {
                    if write(&mut input, msg).await.is_err() {
                        break Some("Could not write to Codex.");
                    }
                }
            };
            if let Some(a) = &author {
                a.cancel()
            }
            drop(input);
            rx.close();
            if let Some(error) = failure {
                events(json!({"kind":"disconnected","error":error}));
                for reply in requests.into_values() {
                    let _ = reply.send(Err(error.into()));
                }
            }
            if timeout(Duration::from_secs(2), child.wait()).await.is_err() {
                let _ = child.kill().await;
            }
        });
        let rpc = Self {
            actions,
            worker,
            studio,
        };
        rpc.call("initialize", json!({"capabilities":{"experimentalApi":true},"clientInfo":{"name":"vertex_code","title":"Vertex Code","version":env!("CARGO_PKG_VERSION")}})).await?;
        Ok(rpc)
    }

    async fn send(&self, action: Action, reply: oneshot::Receiver<Result<Value>>) -> Result<Value> {
        let disconnected = || "Codex is disconnected. Reconnect in Settings.".to_string();
        // Starting a chat can include cold MCP initialization. Other calls keep their original bound.
        let limit = if matches!(&action, Action::Call("thread/start", ..)) {
            120
        } else {
            60
        };
        let timeout_message=match &action {
            Action::Call("thread/start", ..)=>"Codex couldn't start a new chat in time. Reconnect and try again. Your prompt wasn't sent.",
            Action::Call("thread/resume", ..)=>"Codex couldn’t reopen the chat in time. Reconnect and select the chat again.",
            _=>"Codex timed out. Reconnect in Settings and check chat history before retrying.",
        };
        self.actions
            .send(action)
            .await
            .map_err(|_| disconnected())?;
        match timeout(Duration::from_secs(limit), reply).await {
            Ok(response) => response.map_err(|_| disconnected())?,
            Err(_) => {
                let message = timeout_message;
                let _ = self.actions.send(Action::Stop(Some(message))).await;
                Err(message.into())
            }
        }
    }

    pub async fn call(&self, method: &'static str, params: Value) -> Result<Value> {
        let (tx, rx) = oneshot::channel();
        self.send(Action::Call(method, params, tx), rx).await
    }

    pub async fn decide(&self, key: String, allow: bool) -> Result<()> {
        if key.starts_with("studio-") {
            return self
                .studio
                .as_ref()
                .ok_or("Studio detached.")?
                .decide(&key, allow);
        }
        let (tx, rx) = oneshot::channel();
        self.send(Action::Decide(key, allow, tx), rx)
            .await
            .map(|_| ())
    }

    pub async fn stop(self) {
        let _ = self.actions.send(Action::Stop(None)).await;
        let _ = self.worker.await;
    }
}
