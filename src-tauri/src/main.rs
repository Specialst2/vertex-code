#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod checklist;
mod codex;
mod development;
mod engines;
mod images;
mod process;
mod protocol;
#[cfg(test)]
mod smoke;
mod store;

use codex::Client;
use engines::roblox::{
    author::{Author, Engine, Mode},
    Studio, Target,
};
use process::{Result, Rpc};
use serde_json::{json, Value};
use std::sync::Arc;
use std::sync::Mutex;
use store::Store;
use tauri::{ipc::Channel, Manager, State};
use tokio::sync::Mutex as AsyncMutex;

struct Workspace {
    db: store::SharedStore,
    studio: Engine,
    server: AsyncMutex<Option<Client>>,
    opening: Mutex<Option<tokio::sync::oneshot::Sender<()>>>,
    directory: std::path::PathBuf,
}

impl Workspace {
    fn store(&self) -> Result<std::sync::MutexGuard<'_, Store>> {
        self.db
            .lock()
            .map_err(|_| "Local database is unavailable.".into())
    }

    async fn client(&self) -> Result<tokio::sync::MappedMutexGuard<'_, Client>> {
        tokio::sync::MutexGuard::try_map(self.server.lock().await, Option::as_mut)
            .map_err(|_| "Connect to Codex first.".into())
    }
}

#[tauri::command]
fn library(state: State<Workspace>) -> Result<Value> {
    state.store()?.library().map_err(|e| e.to_string())
}

#[tauri::command]
fn dependencies() -> Value {
    json!({"codex":process::executable().is_ok(),"studio":engines::roblox::executable().is_some()})
}

#[tauri::command]
fn setup_guide(studio: bool) -> Result<()> {
    open::that_detached(if studio {
        "https://create.roblox.com/docs/studio/mcp"
    } else {
        "https://developers.openai.com/codex/cli/"
    })
    .map_err(|_| "The setup guide could not open in your browser.".into())
}

// Keep Studio-only threads in their own sandbox root, separate from the database.
#[tauri::command]
fn studio_project(state: State<Workspace>) -> Result<Value> {
    let mut path = dirs::home_dir().ok_or("Choose a local project folder to continue.")?;
    for leaf in [".vertex-code", "Studio projects"] {
        path.push(leaf);
        match std::fs::create_dir(&path) {
            Ok(()) => {}
            Err(e)
                if e.kind() == std::io::ErrorKind::AlreadyExists
                    && path.symlink_metadata().is_ok_and(|m| m.is_dir()) => {}
            _ => {
                return Err(
                    "Could not create the Studio projects folder. Choose a local folder instead."
                        .into(),
                )
            }
        }
    }
    state
        .store()?
        .select(path.to_str().ok_or("Invalid project folder.")?)
        .map_err(|e| e.to_string())?;
    library(state)
}

#[tauri::command]
fn change_project(
    state: State<Workspace>,
    project: String,
    change: store::ProjectChange,
) -> Result<()> {
    state.store()?.change_project(&project, change)
}

#[tauri::command]
fn session_model(
    state: State<Workspace>,
    project: String,
    id: String,
    model: String,
    effort: Option<String>,
) -> Result<()> {
    state
        .store()?
        .session_model(&project, &id, &model, effort.as_deref())
}

#[tauri::command]
fn rename_session(
    state: State<Workspace>,
    project: String,
    id: String,
    title: String,
) -> Result<Value> {
    state.store()?.rename(&project, &id, &title)?;
    library(state)
}

#[tauri::command]
async fn choose_project(
    state: State<'_, Workspace>,
    recent: Option<String>,
) -> Result<Option<Value>> {
    let path = if let Some(path) = recent {
        state.store()?.validate(&path, None)?;
        path
    } else {
        let Some(folder) = rfd::AsyncFileDialog::new()
            .set_title("Choose a project folder")
            .pick_folder()
            .await
        else {
            return Ok(None);
        };
        folder
            .path()
            .to_str()
            .ok_or("This path cannot be represented as UTF-8.")?
            .to_owned()
    };
    if !std::path::Path::new(&path).is_dir() {
        return Err("Folder unavailable. Choose another project.".into());
    }
    state.store()?.select(&path).map_err(|e| e.to_string())?;
    library(state).map(Some)
}

#[tauri::command]
async fn studio_discover(state: State<'_, Workspace>, refresh: bool) -> Result<Value> {
    state.studio.lock().await.discover(refresh).await
}

#[tauri::command]
async fn studio_query(
    state: State<'_, Workspace>,
    studio_id: String,
    action: String,
    path: String,
    from: u32,
) -> Result<Value> {
    state
        .studio
        .lock()
        .await
        .query(&studio_id, &action, &path, from)
        .await
}

#[tauri::command]
async fn studio_capture(state: State<'_, Workspace>) -> Result<String> {
    let client = state.client().await?;
    let author = client
        .rpc
        .studio
        .as_ref()
        .ok_or("Share a Studio place first.")?;
    state
        .studio
        .lock()
        .await
        .capture(&author.target, &engines::roblox::scene::Query::default())
        .await
}

#[tauri::command]
async fn studio_play(state: State<'_, Workspace>, target: Target, start: bool) -> Result<()> {
    state.studio.lock().await.play(&target, start).await
}

#[tauri::command]
async fn studio_close(state: State<'_, Workspace>) -> Result<()> {
    state.studio.lock().await.stop().await;
    Ok(())
}

#[tauri::command]
async fn connect(
    state: State<'_, Workspace>,
    events: Channel<Value>,
    studio: Option<Target>,
) -> Result<()> {
    let mut server = state.server.lock().await;
    if let Some(old) = server.take() {
        old.rpc.stop().await;
    }
    {
        let mut adapter = state.studio.lock().await;
        adapter.clear_index();
        if let Some(target) = &studio {
            adapter.check_shared(target).await?;
        }
    }
    let rpc = Rpc::configured(
        &state.directory,
        Box::new(move |message| {
            let _ = events.send(message);
        }),
        studio.map(|target| Arc::new(Author::new(target, state.studio.clone(), state.db.clone()))),
    )
    .await?;
    *server = Some(Client { rpc, active: None });
    Ok(())
}

#[tauri::command]
async fn account(state: State<'_, Workspace>) -> Result<Value> {
    let client = state.client().await?;
    let signed_in = client.signed_in().await?;
    let models = if signed_in {
        client.models().await?
    } else {
        vec![]
    };
    Ok(json!({"signedIn":signed_in,"models":models}))
}

#[tauri::command]
async fn login(state: State<'_, Workspace>) -> Result<()> {
    state.client().await?.login().await
}

#[tauri::command]
fn studio_history(state: State<Workspace>, project: String, id: String) -> Result<Value> {
    let db = state.store()?;
    db.validate(&project, Some(&id))?;
    db.history(&id)
}

#[tauri::command]
async fn open_session(
    state: State<'_, Workspace>,
    project: String,
    session: Option<String>,
    model: Option<String>,
) -> Result<Value> {
    state.store()?.validate(&project, session.as_deref())?;
    let mut client = state.client().await?;
    if session.is_some() {
        return client.open(project, session, model).await;
    }
    // Only a blank thread may be abandoned here. turn/start is a separate command.
    let (tx, rx) = tokio::sync::oneshot::channel();
    *state.opening.lock().unwrap() = Some(tx);
    let result = tokio::select! {
        response=client.open(project,None,model)=>response,
        _=rx=>Err("Chat canceled. Your prompt wasn't sent.".into()),
    };
    state.opening.lock().unwrap().take();
    result
}

#[tauri::command]
fn cancel_opening(state: State<Workspace>) {
    if let Some(tx) = state.opening.lock().unwrap().take() {
        let _ = tx.send(());
    }
}

#[derive(serde::Deserialize, Default)]
struct Modes {
    studio: Mode,
    vision: bool,
}

#[tauri::command]
async fn send_prompt(
    state: State<'_, Workspace>,
    id: String,
    prompt: images::Prompt,
    model: Option<String>,
    effort: Option<String>,
    writable: bool,
    modes: Modes,
) -> Result<Value> {
    let client = state.client().await?;
    client.thread(&id)?;
    let attached = client.rpc.studio.is_some();
    let intent = development::Mode::infer(&prompt.text, attached);
    let mut guidance = engines::roblox::skills::route(intent, &prompt.text);
    let access = if attached {
        match modes.studio {
            Mode::Read=>"Studio read only. If asked to edit, explain how to choose Review edits in the Studio connection menu.",
            Mode::Ask=>"Live Studio changes require review.",
            Mode::Workspace=>"Workspace access for supported changes in the connected place only."
        }
    } else {
        "Studio disconnected. For live game requests, invite the user to connect Roblox Studio below the prompt. Do not substitute local changes for live edits."
    };
    guidance.context["vertex_partner"] =
        json!({"kind":"application","value":format!("{} {}",development::PARTNER,access)});
    let mut observation = json!({"status":"detached"});
    if let Some(studio) = &client.rpc.studio {
        let mut adapter = state.studio.lock().await;
        adapter.check_shared(&studio.target).await?;
        if intent != development::Mode::General {
            observation = adapter
                .add_context(&studio.target, &prompt.text, &mut guidance)
                .await;
            adapter.check_shared(&studio.target).await?;
        }
    }
    let receipt =
        json!({"mode":intent,"vision":modes.vision,"skills":guidance.skills,"index":observation});
    if let Some(studio) = &client.rpc.studio {
        studio.arm(&id, modes.studio, receipt.clone())?;
    }
    let turn = match client
        .turn(
            &id,
            &prompt,
            model.clone(),
            effort.clone(),
            writable,
            guidance.context,
        )
        .await
    {
        Ok(turn) => turn,
        Err(e) => {
            if let Some(a) = &client.rpc.studio {
                a.cancel()
            }
            return Err(e);
        }
    };
    // A local storage error must not make a sent turn appear safe to submit twice.
    let project = &client.thread(&id)?.project;
    let recorded = state.store().is_ok_and(|store| {
        store
            .record(
                project,
                &id,
                &prompt.text,
                model.as_deref(),
                effort.as_deref(),
            )
            .is_ok()
    });
    Ok(json!({"turn":turn, "recorded":recorded,"guidance":receipt}))
}

#[tauri::command]
async fn studio_reconcile(
    state: State<'_, Workspace>,
    id: String,
    operation: String,
) -> Result<Value> {
    let client = state.client().await?;
    client.thread(&id)?;
    client
        .rpc
        .studio
        .as_ref()
        .ok_or("Studio detached.")?
        .reconcile(&id, &operation)
        .await
}

#[tauri::command]
async fn studio_restore(
    state: State<'_, Workspace>,
    id: String,
    key: String,
    studio_mode: Mode,
) -> Result<()> {
    let client = state.client().await?;
    client.thread(&id)?;
    client
        .rpc
        .studio
        .as_ref()
        .ok_or("Studio detached.")?
        .restore(&id, &key, studio_mode)
        .await
}

#[tauri::command]
async fn interrupt(state: State<'_, Workspace>, id: String, turn: String) -> Result<()> {
    state.client().await?.interrupt(&id, &turn).await
}

#[tauri::command]
async fn decide(state: State<'_, Workspace>, key: String, allow: bool) -> Result<()> {
    state.client().await?.rpc.decide(key, allow).await
}

#[cfg(target_os = "macos")]
fn workspace_menu(app: &tauri::AppHandle) -> tauri::Result<tauri::menu::Menu<tauri::Wry>> {
    use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
    let menu = Menu::default(app)?;
    let workspace = Submenu::new(app, "Workspace", true)?;
    for (id, title, shortcut) in [
        ("new", "New Chat", "Cmd+N"),
        ("open", "Open Project…", "Cmd+O"),
        ("search", "Search Chats…", "Cmd+K"),
        ("sidebar", "Toggle Sidebar", "Cmd+B"),
        ("studio", "Toggle Studio Tools", "Cmd+J"),
        ("focus", "Focus Prompt", "Cmd+L"),
        ("settings", "Settings…", "Cmd+Comma"),
    ] {
        if id == "sidebar" || id == "settings" {
            workspace.append(&PredefinedMenuItem::separator(app)?)?;
        }
        workspace.append(&MenuItem::with_id(
            app,
            format!("workspace-{id}"),
            title,
            true,
            Some(shortcut),
        )?)?;
    }
    menu.insert(&workspace, 3)?;
    Ok(menu)
}

fn main() {
    let builder = tauri::Builder::default();
    #[cfg(target_os = "macos")]
    let builder = builder.menu(workspace_menu).on_menu_event(|app, event| {
        use tauri::Emitter;
        if let Some(action) = event.id().as_ref().strip_prefix("workspace-") {
            let _ = app.emit_to("main", "workspace-action", action);
        }
    });
    let app = builder
        .setup(|app| {
            let directory = app.path().app_data_dir()?;
            std::fs::create_dir_all(&directory)?;
            let db = Arc::new(Mutex::new(Store::init(&directory.join("vertex.sqlite3"))?));
            app.manage(Workspace {
                db,
                studio: Arc::new(AsyncMutex::new(Studio::default())),
                server: AsyncMutex::new(None),
                opening: Mutex::new(None),
                directory,
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            library,
            dependencies,
            setup_guide,
            studio_project,
            change_project,
            session_model,
            rename_session,
            choose_project,
            studio_discover,
            studio_query,
            studio_play,
            studio_capture,
            studio_close,
            studio_restore,
            studio_reconcile,
            studio_history,
            connect,
            account,
            login,
            open_session,
            cancel_opening,
            send_prompt,
            interrupt,
            decide
        ])
        .build(tauri::generate_context!())
        .expect("Vertex Code could not start");
    app.run(|app, event| {
        if let tauri::RunEvent::Exit = event {
            tauri::async_runtime::block_on(async {
                let state = app.state::<Workspace>();
                let mut guard = state.server.lock().await;
                if let Some(client) = guard.take() {
                    client.rpc.stop().await;
                }
                state.studio.lock().await.stop().await;
            });
        }
    });
}
