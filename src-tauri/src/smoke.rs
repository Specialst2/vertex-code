//! Opt-in real process test. Never opens login, grants permissions, or logs account data.
use crate::{
    codex::Client,
    process::{Result, Rpc},
};
use tokio::{
    sync::mpsc,
    time::{timeout, Duration},
};

#[tokio::test]
#[ignore = "requires the installed Codex CLI and uses ChatGPT account quota"]
async fn live_codex() -> Result<()> {
    probe(
        "Without using tools, reply with only the two words Vertex ready.",
        false,
    )
    .await
}

#[tokio::test]
#[ignore = "requests a real edit in a temporary folder and declines it"]
async fn live_decline() -> Result<()> {
    probe("Use apply_patch to create vertex-probe.txt in the working directory with the single line test. Request permission for that change. If denied, do not retry or use any other tool. Report the denial briefly.", true).await
}

async fn probe(prompt: &str, expect_denial: bool) -> Result<()> {
    let dir = tempfile::tempdir().map_err(|e| e.to_string())?;
    let path = dir.path().to_str().unwrap().to_owned();
    let (tx, mut rx) = mpsc::unbounded_channel();
    let rpc = Rpc::start(
        dir.path(),
        Box::new(move |event| {
            let _ = tx.send(event);
        }),
    )
    .await?;
    let mut client = Client { rpc, active: None };
    println!("App Server initialized over stdio.");
    if !client.signed_in().await? {
        client.rpc.stop().await;
        return Err("No ChatGPT login available. No turn sent.".into());
    }
    let models = client.models().await?;
    println!("ChatGPT account detected. {} visible models.", models.len());
    let model = models
        .iter()
        .find(|m| m["default"] == true)
        .or(models.first())
        .ok_or("No models available.")?;
    let name = model["id"].as_str().map(String::from);
    let effort = model["defaultEffort"].as_str().map(String::from);
    let session = client.open(path.clone(), None, name.clone()).await?;
    let id = session["id"].as_str().unwrap();
    println!("Thread created.");
    let turn = client
        .turn(
            id,
            &crate::images::Prompt {
                text: prompt.to_owned(),
                images: vec![],
            },
            name,
            effort,
            false,
            serde_json::json!({}),
        )
        .await?;
    println!("Read-only turn accepted.");
    let mut deltas = 0;
    let mut completed = false;
    let mut declined = false;
    timeout(Duration::from_secs(90), async {
        while let Some(event) = rx.recv().await {
            match event["kind"].as_str() {
                Some("approval") => {
                    client
                        .rpc
                        .decide(event["key"].as_str().unwrap().into(), false)
                        .await?;
                    declined = true;
                    println!("Declined a real approval request.");
                }
                Some("delta") if event["output"] == false => deltas += 1,
                Some("item")
                    if event["item"]["kind"] == "agent"
                        && event["item"]["text"]
                            .as_str()
                            .is_some_and(|s| !s.is_empty()) =>
                {
                    completed = true
                }
                Some("turn") if event["id"] == turn && event["status"] != "inProgress" => {
                    if event["status"] != "completed" {
                        return Err(format!("Turn failed: {}", event["error"]));
                    }
                    return Ok(());
                }
                Some("disconnected") => break,
                _ => {}
            }
        }
        Err("Codex stopped before turn completion.".to_string())
    })
    .await
    .map_err(|_| "Timed out waiting for the turn.")??;
    client.rpc.stop().await;
    if expect_denial {
        assert!(declined, "No approval request arrived");
        assert!(
            !dir.path().join("vertex-probe.txt").exists(),
            "Unexpected write"
        );
    }
    println!("Received {deltas} agent text deltas. Checking persisted history on a fresh process.");
    let rpc = Rpc::start(dir.path(), Box::new(|_| {})).await?;
    let mut next = Client { rpc, active: None };
    let resumed = next.open(path, Some(id.to_owned()), None).await?;
    next.thread(id)?;
    next.rpc.stop().await;
    let entries = resumed["items"].as_array().unwrap();
    assert!(entries
        .iter()
        .any(|entry| entry["kind"] == "user" && entry["text"] == prompt));
    assert!(entries
        .iter()
        .any(|entry| entry["kind"] == "agent"
            && entry["text"].as_str().is_some_and(|s| !s.is_empty())));
    println!("Resumed thread with real user and agent messages. App Server stopped.");
    assert!(completed && deltas > 0, "No streamed agent response");
    Ok(())
}

#[tokio::test]
#[ignore = "real Studio MCP and signed-in Codex CLI, no model turn"]
async fn live_catalog() -> Result<()> {
    use crate::engines::roblox::{self, Studio};
    use serde_json::json;
    use tokio::time::sleep;
    let mut studio = Studio::default();
    let mut data = studio.discover(true).await?;
    for _ in 0..15 {
        if !data["places"].as_array().unwrap().is_empty() {
            break;
        }
        sleep(Duration::from_secs(1)).await;
        data = studio.discover(false).await?;
    }
    let rows = data["places"].as_array().unwrap();
    assert_eq!(rows.len(), 1);
    assert!(matches!(
        rows[0]["name"].as_str(),
        Some("Place1" | "Baseplate")
    ));
    assert_eq!(rows[0]["persisted"], false);
    let target = rows[0]["id"].as_str().unwrap();
    let dir = tempfile::tempdir().map_err(|e| e.to_string())?;
    let rpc = Rpc::configured(
        dir.path(),
        Box::new(|_| {}),
        Some(std::sync::Arc::new(roblox::author::Author::new(
            serde_json::from_value(rows[0].clone()).unwrap(),
            std::sync::Arc::new(tokio::sync::Mutex::new(Studio::default())),
            std::sync::Arc::new(std::sync::Mutex::new(
                crate::store::Store::init(std::path::Path::new(":memory:")).unwrap(),
            )),
        ))),
    )
    .await?;
    let mut client = Client { rpc, active: None };
    let session = client
        .open(dir.path().to_str().unwrap().to_string(), None, None)
        .await?;
    let thread = session["id"].as_str().unwrap();
    roblox::verify_catalog(&client.rpc, thread).await?;
    let result=client.rpc.call("mcpServer/tool/call",json!({"threadId":thread,"server":roblox::NAME,"tool":"get_studio_state","arguments":{"studio_id":target}})).await?;
    assert_ne!(result["isError"], true);
    assert!(result["content"][0]["text"]
        .as_str()
        .unwrap_or("")
        .contains("Studio Mode"));
    println!("Verified the restricted Codex MCP catalog and real Studio mode read.");
    client.rpc.stop().await;
    studio.stop().await;
    Ok(())
}
