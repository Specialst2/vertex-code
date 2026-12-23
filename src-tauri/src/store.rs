use crate::process::Result;
use rusqlite::{params, Connection};
use serde_json::{json, Value};
use std::path::Path;
use std::sync::{Arc, Mutex};

pub type SharedStore = Arc<Mutex<Store>>;

// Only a local index. The source of truth for conversation content is Codex.
pub struct Store(Connection);

#[derive(serde::Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ProjectChange {
    Pin {
        value: bool,
    },
    Collapse {
        value: bool,
    },
    DefaultModel {
        model: Option<String>,
        effort: Option<String>,
    },
}

impl Store {
    pub fn init(path: &Path) -> rusqlite::Result<Self> {
        let db = Connection::open(path)?;
        db.execute_batch(
            "
            PRAGMA foreign_keys = ON;
            CREATE TABLE IF NOT EXISTS projects (
                path TEXT PRIMARY KEY NOT NULL, opened REAL NOT NULL
            );
            CREATE TABLE IF NOT EXISTS sessions (
                id TEXT PRIMARY KEY NOT NULL, project TEXT NOT NULL REFERENCES projects(path),
                title TEXT NOT NULL, updated REAL NOT NULL
            );
            CREATE INDEX IF NOT EXISTS by_project ON sessions(project, updated DESC);
            CREATE TABLE IF NOT EXISTS studio_reviews(
                seq INTEGER PRIMARY KEY, thread TEXT NOT NULL, operation TEXT UNIQUE NOT NULL,
                summary TEXT NOT NULL, created INTEGER NOT NULL DEFAULT (unixepoch())
            );
            CREATE INDEX IF NOT EXISTS by_thread ON studio_reviews(thread, seq DESC);
        ",
        )?;
        // Upgrade the existing index in place. Older chats have no known model.
        if db.pragma_query_value(None, "user_version", |r| r.get::<_, i64>(0))? == 0 {
            db.execute_batch(
                "BEGIN IMMEDIATE;
                 ALTER TABLE projects ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0;
                 ALTER TABLE projects ADD COLUMN collapsed INTEGER NOT NULL DEFAULT 0;
                 ALTER TABLE projects ADD COLUMN model TEXT;
                 ALTER TABLE projects ADD COLUMN effort TEXT;
                 ALTER TABLE sessions ADD COLUMN model TEXT;
                 ALTER TABLE sessions ADD COLUMN effort TEXT;
                 PRAGMA user_version = 1;
                 COMMIT;",
            )?;
        }
        Ok(Self(db))
    }

    pub fn select(&self, project: &str) -> rusqlite::Result<()> {
        self.0.execute(
            "INSERT INTO projects(path,opened) VALUES (?1, max(unixepoch('subsec'),
                COALESCE((SELECT MAX(opened) FROM projects), 0) + 0.001))
            ON CONFLICT(path) DO UPDATE SET opened = excluded.opened",
            [project],
        )?;
        Ok(())
    }

    pub fn validate(&self, project: &str, session: Option<&str>) -> Result<()> {
        let exists: bool = self
            .0
            .query_row(
                "SELECT EXISTS (
            SELECT 1 FROM projects WHERE path = ?1 AND
            (?2 IS NULL OR EXISTS (SELECT 1 FROM sessions WHERE project = ?1 AND id = ?2)))",
                params![project, session],
                |r| r.get(0),
            )
            .map_err(|e| e.to_string())?;
        if !exists {
            return Err("Select the folder and session from the local library.".into());
        }
        Ok(())
    }

    pub fn change_project(&self, project: &str, change: ProjectChange) -> Result<()> {
        let affected = match change {
            ProjectChange::Pin { value } => self.0.execute(
                "UPDATE projects SET pinned=?2 WHERE path=?1",
                params![project, value],
            ),
            ProjectChange::Collapse { value } => self.0.execute(
                "UPDATE projects SET collapsed=?2 WHERE path=?1",
                params![project, value],
            ),
            ProjectChange::DefaultModel { model, effort } => self.0.execute(
                "UPDATE projects SET model=?2, effort=?3 WHERE path=?1",
                params![project, model, effort],
            ),
        }
        .map_err(|e| e.to_string())?;
        if affected == 0 {
            return Err("Select a project from the local library.".into());
        }
        Ok(())
    }

    pub fn session_model(
        &self,
        project: &str,
        id: &str,
        model: &str,
        effort: Option<&str>,
    ) -> Result<()> {
        let changed = self
            .0
            .execute(
                "UPDATE sessions SET model=?3, effort=?4 WHERE project=?1 AND id=?2",
                params![project, id, model, effort],
            )
            .map_err(|e| e.to_string())?;
        if changed == 0 {
            return Err("Session unavailable in this project.".into());
        }
        Ok(())
    }

    pub fn record(
        &self,
        project: &str,
        id: &str,
        prompt: &str,
        model: Option<&str>,
        effort: Option<&str>,
    ) -> rusqlite::Result<()> {
        let title: String = prompt
            .trim()
            .lines()
            .next()
            .unwrap_or("New chat")
            .chars()
            .take(72)
            .collect();
        self.0.execute("INSERT INTO sessions(id, project, title, updated, model, effort)
            VALUES (?1, ?2, ?3, max(unixepoch('subsec'),
            COALESCE((SELECT MAX(updated) FROM sessions WHERE project = ?2), 0) + 0.001), ?4, ?5)
            ON CONFLICT(id) DO UPDATE SET updated = excluded.updated,
              model = COALESCE(sessions.model, excluded.model),
              effort = CASE WHEN sessions.model IS NULL THEN excluded.effort ELSE sessions.effort END
            WHERE project = excluded.project",
            params![id, project, title, model, effort])?;
        Ok(())
    }

    pub fn rename(&self, project: &str, id: &str, title: &str) -> Result<()> {
        let title = title.trim();
        if title.is_empty() || title.chars().count() > 120 || title.contains(['\r', '\n']) {
            return Err("Use a single line of 1 to 120 characters.".into());
        }
        let affected = self
            .0
            .execute(
                "UPDATE sessions SET title = ?1 WHERE project = ?2 AND id = ?3",
                params![title, project, id],
            )
            .map_err(|e| e.to_string())?;
        if affected == 0 {
            return Err("Session unavailable in this project.".into());
        }
        Ok(())
    }

    pub fn library(&self) -> rusqlite::Result<Value> {
        let mut stmt = self
            .0
            .prepare("SELECT path, pinned, collapsed, model, effort FROM projects ORDER BY opened DESC, rowid DESC")?;
        let projects = stmt
            .query_map([], |r| {
                Ok(json!({
                    "path": r.get::<_,String>(0)?, "pinned": r.get::<_,bool>(1)?,
                    "collapsed": r.get::<_,bool>(2)?, "model": r.get::<_,Option<String>>(3)?,
                    "effort": r.get::<_,Option<String>>(4)?
                }))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        let mut stmt = self.0.prepare(
            "SELECT id, title, updated,
            EXISTS(SELECT 1 FROM studio_reviews WHERE thread = sessions.id), project, model, effort
            FROM sessions ORDER BY updated DESC, rowid DESC",
        )?;
        let sessions = stmt.query_map([], |r| Ok(json!({
            "id":r.get::<_,String>(0)?, "title":r.get::<_,String>(1)?, "updated":r.get::<_,f64>(2)?,
            "hasReviews":r.get::<_,bool>(3)?, "project":r.get::<_,String>(4)?,
            "model":r.get::<_,Option<String>>(5)?, "effort":r.get::<_,Option<String>>(6)?
        })))?.collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(json!({"projects":projects, "sessions":sessions}))
    }

    // Commit a journal entry before any live write. Never serialize the raw
    // review: it can contain source, console output and live restore handles.
    pub fn journal(&self, thread: &str, review: &Value) -> Result<()> {
        let mut summary = json!({"id":review["id"],"place":review["place"],"kind":review["kind"],
            "status":review["status"],"summary":review["summary"],"archived":true,
            "progress":review["progress"],"mode":review["mode"],"skills":review["skills"],"index":review["index"]});
        let mut objects = vec![];
        for obj in review["changes"].as_array().into_iter().flatten() {
            let fields = obj["properties"]
                .as_object()
                .into_iter()
                .flat_map(|m| m.keys())
                .collect::<Vec<_>>();
            objects.push(
                json!({"op":obj["op"],"path":obj["path"],"destination":obj["destination"],
                "className":obj["className"],"properties":{},"fields":fields,
                "scriptChanged":obj.get("source").is_some(),"outcome":obj["outcome"]}),
            );
        }
        summary["changes"] = json!(objects);
        let count = self.0.execute("INSERT INTO studio_reviews(thread,operation,summary) VALUES(?1,?2,?3)
            ON CONFLICT(operation) DO UPDATE SET summary=excluded.summary WHERE thread=excluded.thread",
            params![thread,review["id"].as_str().ok_or("Missing operation ID.")?,summary.to_string()])
            .map_err(|_|"Cannot save Studio history. Check local storage.")?;
        if count != 1 {
            return Err("Could not match this operation to its session.".into());
        }
        Ok(())
    }

    pub fn mark_restore(&self, thread: &str, id: &str, index: usize, status: &str) -> Result<()> {
        let count = self
            .0
            .execute(
                "UPDATE studio_reviews SET summary=json_set(summary,?3,?4)
            WHERE thread=?1 AND operation=?2",
                params![thread, id, format!("$.changes[{index}].outcome"), status],
            )
            .map_err(|_| "Could not record restoration.")?;
        if count != 1 {
            return Err("Missing restore history.".into());
        }
        Ok(())
    }

    pub fn history(&self, thread: &str) -> Result<Value> {
        let mut query=self.0.prepare("SELECT summary, created FROM studio_reviews WHERE thread=?1 ORDER BY seq DESC LIMIT 100").map_err(|e|e.to_string())?;
        let rows = query
            .query_map([thread], |r| {
                Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?))
            })
            .map_err(|e| e.to_string())?;
        let mut result = vec![];
        for row in rows {
            let (summary, created) = row.map_err(|e| e.to_string())?;
            let mut review: Value =
                serde_json::from_str(&summary).map_err(|_| "Cannot read Studio history.")?;
            review["created"] = json!(created);
            match review["status"].as_str() {
                Some("working") => {
                    review["status"] = json!("interrupted");
                }
                Some("pending") => {
                    review["status"] = json!("expired");
                }
                _ => {}
            }
            result.push(review);
        }
        Ok(json!(result))
    }
}

#[test]
fn journal_survives_reopening_and_redacts_live_state() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("local.db");
    let mut row = json!({"id":"action","status":"working","changes":[{"source":"private","restore":"secret","properties":{"Text":"private"}}],"report":{"recentOutput":"private"}});
    Store::init(&path).unwrap().journal("one", &row).unwrap();
    let db = Store::init(&path).unwrap();
    let history = db.history("one").unwrap();
    assert_eq!(history[0]["status"], "interrupted");
    assert!(!history.to_string().contains("private") && !history.to_string().contains("secret"));
    assert_eq!(db.history("two").unwrap(), json!([]));
    db.journal("two", &json!({"id":"request","status":"pending"}))
        .unwrap();
    assert_eq!(db.history("two").unwrap()[0]["status"], "expired");
    assert!(db.journal("two", &row).is_err());
    row["status"] = json!("partial");
    db.journal("one", &row).unwrap();
    db.mark_restore("one", "action", 0, "restored").unwrap();
    let saved = db.history("one").unwrap();
    assert_eq!(saved.as_array().unwrap().len(), 1);
    assert_eq!(saved[0]["status"], "partial");
    assert_eq!(saved[0]["changes"][0]["outcome"], "restored");
}

#[test]
fn scopes_sessions_and_keeps_first_title() {
    let store = Store::init(Path::new(":memory:")).unwrap();
    assert!(store.validate("unknown", None).is_err());
    store.select("first").unwrap();
    store
        .record("first", "a", "First prompt\nPrivate detail", None, None)
        .unwrap();
    store.record("first", "a", "Follow-up", None, None).unwrap();
    assert_eq!(
        store.library().unwrap()["sessions"][0]["title"],
        "First prompt"
    );
    assert_eq!(store.library().unwrap()["sessions"][0]["hasReviews"], false);
    store
        .journal("a", &json!({"id":"review","status":"pending"}))
        .unwrap();
    assert_eq!(store.library().unwrap()["sessions"][0]["hasReviews"], true);
    store.select("second").unwrap();
    let library = store.library().unwrap();
    assert_eq!(library["projects"][0]["path"], "second");
    assert_eq!(library["sessions"][0]["project"], "first");
    assert!(store.validate("second", Some("a")).is_err());
    assert!(store.validate("first", Some("a")).is_ok());
    assert!(store.rename("second", "a", "Wrong project").is_err());
    assert!(store.rename("first", "a", "   ").is_err());
    store.rename("first", "a", "My session").unwrap();
    store.select("first").unwrap();
    store.record("first", "a", "Next turn", None, None).unwrap();
    assert_eq!(
        store.library().unwrap()["sessions"][0]["title"],
        "My session"
    );
}

#[test]
fn upgrades_and_keeps_folder_defaults_separate_from_chat_choices() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("library.db");
    Connection::open(&path).unwrap().execute_batch("
        CREATE TABLE projects(path TEXT PRIMARY KEY, opened REAL);
        CREATE TABLE sessions(id TEXT PRIMARY KEY, project TEXT REFERENCES projects(path), title TEXT, updated REAL);
        INSERT INTO projects VALUES ('alpha',1);
        INSERT INTO sessions VALUES ('one','alpha','Old chat',1);
    ").unwrap();
    {
        let store = Store::init(&path).unwrap();
        assert!(store.library().unwrap()["sessions"][0]["model"].is_null());
        store.select("beta").unwrap();
        store
            .record("beta", "two", "Second chat", Some("a"), Some("low"))
            .unwrap();
        store
            .change_project("alpha", ProjectChange::Pin { value: true })
            .unwrap();
        store
            .change_project("alpha", ProjectChange::Collapse { value: true })
            .unwrap();
        store
            .change_project(
                "alpha",
                ProjectChange::DefaultModel {
                    model: Some("b".into()),
                    effort: Some("high".into()),
                },
            )
            .unwrap();
        assert!(store.session_model("beta", "one", "c", None).is_err());
        store
            .session_model("alpha", "one", "c", Some("medium"))
            .unwrap();
        // A turn accepted after a picker change must not replace the next choice.
        store
            .record("alpha", "one", "Follow up", Some("a"), Some("low"))
            .unwrap();
    }
    let db = Store::init(&path).unwrap();
    let library = db.library().unwrap();
    assert_eq!(library["projects"][0]["path"], "beta");
    assert_eq!(
        library["projects"][1],
        json!({"path":"alpha","model":"b","effort":"high","pinned":true,"collapsed":true})
    );
    let chats = library["sessions"].as_array().unwrap();
    assert_eq!(chats.len(), 2);
    let old = chats.iter().find(|s| s["id"] == "one").unwrap();
    assert_eq!(old["title"], "Old chat");
    assert_eq!(old["model"], "c");
    assert_eq!(old["effort"], "medium");
    assert_eq!(
        chats.iter().find(|s| s["id"] == "two").unwrap()["model"],
        "a"
    );
}
