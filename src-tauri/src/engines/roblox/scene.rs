use super::{plan, Studio, Target};
use crate::process::Result;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

pub const CAPTURE: &str = "screen_capture";
pub const SCENE: &str = "vertex_studio_scene";
pub fn tool() -> Value {
    let vec3 = json!({"type":"array","items":{"type":"number"},"minItems":3,"maxItems":3});
    json!({"type":"function","name":SCENE,
    "description":"Read Studio geometry in Edit mode. Up to 8 Workspace parts/models. World center, dimensions, orientation, world min/max, relative coordinates and center distances from first path. offset [x,y,z] returns aligned world points in each bounds frame. overlaps checks part geometry or model bounds. Optional boxCenter + boxSize + boxYaw in degrees query occupancy. capture=true requests explicit consent for one real viewport image, optionally from temporary cameraPosition + lookAt. For a running game use client=true with capture only. Repeat a view to compare. No edits.",
    "inputSchema":{"type":"object","required":["summary"],"additionalProperties":false,"properties":{
        "summary":{"type":"string"},"paths":{"type":"array","items":{"type":"string"}},
        "overlaps":{"type":"boolean"},"offset":vec3,"boxCenter":vec3,"boxSize":vec3,"boxYaw":{"type":"number"},
        "capture":{"type":"boolean"},"client":{"type":"boolean"},"cameraPosition":vec3,"lookAt":vec3
    }}})
}

#[derive(Default, Deserialize, Serialize)]
#[serde(default, deny_unknown_fields, rename_all = "camelCase")]
pub struct Query {
    pub summary: String,
    pub paths: Vec<String>,
    pub overlaps: bool,
    pub offset: Option<[f64; 3]>,
    pub box_center: Option<[f64; 3]>,
    pub box_size: Option<[f64; 3]>,
    pub box_yaw: Option<f64>,
    pub capture: bool,
    pub client: bool,
    pub camera_position: Option<[f64; 3]>,
    pub look_at: Option<[f64; 3]>,
}
impl Query {
    pub fn parse(value: Value) -> Result<Self> {
        let q: Self =
            serde_json::from_value(value).map_err(|_| "Use numeric [x,y,z] scene coordinates.")?;
        if q.summary.trim().is_empty()
            || q.summary.len() > 240
            || q.paths.len() > 8
            || q.paths
                .iter()
                .any(|p| !p.starts_with("Workspace.") || !plan::path_ok(p, false))
            || q.box_center.is_some() != q.box_size.is_some()
            || q.box_yaw
                .is_some_and(|n| q.box_center.is_none() || n.abs() > 360.)
            || q.box_size
                .is_some_and(|v| v.iter().any(|n| *n <= 0. || *n > 4096.))
            || [q.offset, q.box_center, q.camera_position, q.look_at]
                .into_iter()
                .flatten()
                .flatten()
                .any(|v| v.abs() > 1e6)
            || (q.client && (!q.capture || !q.paths.is_empty() || q.box_center.is_some()))
            || q.camera_position.is_some() != q.look_at.is_some()
            || (q.camera_position.is_some() && (!q.capture || q.camera_position == q.look_at))
        {
            return Err("Invalid scene request. Pair cameraPosition with a distinct lookAt, and boxCenter with positive boxSize. Only Edit supports measurements.".into());
        }
        Ok(q)
    }
    pub fn mode(&self) -> &'static str {
        if self.client {
            "Play"
        } else {
            "Edit"
        }
    }
}

impl Studio {
    pub async fn measure(&mut self, target: &Target, q: &Query) -> Result<Value> {
        if self.tools.is_empty() {
            self.discover(false).await?;
        }
        self.program(target, "Edit", json!(q), include_str!("scene.luau"))
            .await
    }
    pub async fn capture(&mut self, target: &Target, q: &Query) -> Result<String> {
        if self.tools.is_empty() {
            self.discover(false).await?;
        }
        if !self.tools.iter().any(|s| s == CAPTURE) {
            return Err("This Studio version does not offer viewport capture.".into());
        }
        self.require_mode(target, q.mode()).await?;
        let mut args = json!({"studio_id":target.id,"datamodel_type":if q.client{"Client"}else{"Edit"},
            "capture_id":format!("ScreenCapture_{}",std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_micros())});
        if let (Some(pos), Some(look)) = (q.camera_position, q.look_at) {
            args["camera_position"] = json!(pos);
            args["look_at_position"] = json!(look);
        }
        let mut response = self
            .rpc("tools/call", json!({"name":CAPTURE,"arguments":args}))
            .await?;
        self.require_mode(target, q.mode()).await?;
        if response["isError"] != true {
            for block in response["content"].as_array_mut().into_iter().flatten() {
                if block["type"] != "image" {
                    continue;
                }
                if let (Some(mime), Some(data)) =
                    (block["mimeType"].as_str(), block["data"].as_str())
                {
                    let url = format!("data:{mime};base64,{data}");
                    if crate::images::valid(&url) {
                        return Ok(url);
                    }
                }
            }
        }
        Err("No usable viewport image. Check the visible Studio view, permissions and image size. No capture was sent.".into())
    }
}
#[test]
fn validates_scene_scope() {
    for args in [
        json!({"paths":["ServerStorage.A"]}),
        json!({"boxCenter":[1,2,3]}),
        json!({"capture":true,"cameraPosition":[1,2,3]}),
        json!({"capture":true,"client":true,"paths":["Workspace.A"]}),
        json!({"cameraPosition":[1,1,1],"lookAt":[1,1,1],"capture":true}),
    ] {
        let mut args = args;
        args["summary"] = json!("probe");
        assert!(Query::parse(args).is_err());
    }
    assert!(Query::parse(json!({"summary":"clearance","paths":["Workspace.Start"],"boxCenter":[0,1,2],"boxSize":[1,2,3]})).is_ok());
}
