//! The model describes data. Only these operations and value types reach Studio.
use crate::process::Result;
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::collections::HashSet;

pub const EDIT: &str = "vertex_studio_edit";
pub const TEST: &str = "vertex_studio_playtest";
const CLASSES:&str="Model Folder Part WedgePart CornerWedgePart TrussPart SpawnLocation Attachment PointLight SpotLight SurfaceLight Highlight ProximityPrompt ClickDetector Script LocalScript ModuleScript RemoteEvent RemoteFunction BindableEvent BindableFunction IntValue NumberValue StringValue BoolValue ScreenGui BillboardGui SurfaceGui Frame ScrollingFrame TextLabel TextButton TextBox UIStroke UICorner UIGradient UIPadding UIListLayout UIGridLayout UIScale UITextSizeConstraint UISizeConstraint UIAspectRatioConstraint ParticleEmitter Trail Smoke Fire Sparkles Seat VehicleSeat Sky Atmosphere BloomEffect SunRaysEffect ColorCorrectionEffect";
const PROPERTIES:&str="Size Position Orientation Anchored CanCollide CanTouch CanQuery Massless Transparency CastShadow Color Material Shape Reflectance TopSurface BottomSurface Locked Enabled Duration Brightness Range Shadows Angle Face FillColor OutlineColor FillTransparency OutlineTransparency ActionText ObjectText HoldDuration MaxActivationDistance RequiresLineOfSight KeyboardKeyCode Value ResetOnSpawn DisplayOrder IgnoreGuiInset AlwaysOnTop StudsOffset MaxDistance LightInfluence AnchorPoint BackgroundColor3 BackgroundTransparency BorderSizePixel BorderColor3 Visible ZIndex LayoutOrder AutomaticSize ClipsDescendants Rotation Text TextColor3 TextTransparency TextStrokeColor3 TextStrokeTransparency TextSize TextScaled TextWrapped RichText Font TextXAlignment TextYAlignment AutoButtonColor CornerRadius Thickness ApplyStrokeMode Padding PaddingTop PaddingRight PaddingBottom PaddingLeft FillDirection HorizontalAlignment VerticalAlignment SortOrder CellSize CellPadding Scale AspectRatio Offset Density Haze Glare Decay Threshold Contrast Saturation TintColor Intensity Spread MinSize MaxSize MinTextSize MaxTextSize CanvasSize AutomaticCanvasSize ScrollBarThickness ScrollingDirection LineHeight TextTruncate MaxVisibleGraphemes PlaceholderText PlaceholderColor3 ClearTextOnFocus AutoLocalize Selectable Interactable Active ZIndexBehavior BorderMode DominantAxis AspectType LineJoinMode Rate Lifetime Speed RotSpeed EmissionDirection SpreadAngle LightEmission Drag Acceleration VelocityInheritance LockedToPart TimeScale WindAffectsDrag MaxSpeed Torque TurnSpeed JumpPower WalkSpeed AutoRotate HipHeight UseJumpPower";
const ROOTS:&str="Workspace ServerScriptService ServerStorage ReplicatedStorage ReplicatedFirst StarterGui StarterPlayer StarterPack Lighting SoundService Teams";
fn allowed(list: &str, s: &str) -> bool {
    list.split_ascii_whitespace().any(|v| v == s)
}
pub(super) fn path_ok(path: &str, runtime: bool) -> bool {
    let mut parts = path.split('.');
    let first = parts.next().unwrap_or_default();
    path.len() < 400
        && (allowed(ROOTS, first) || (runtime && first == "$player"))
        && parts.clone().count() > 0
        && parts.all(|s| {
            !s.is_empty()
                && s.trim() == s
                && s.len() <= 100
                && s.chars().all(|c| c.is_alphanumeric() || " _-".contains(c))
        })
}

pub fn tools() -> Value {
    json!([crate::checklist::tool(),super::scene::tool(),
      {"type":"function","name":EDIT,
       "description":format!("Propose one batch of direct Roblox Studio Edit changes. Up to 192 unique expanded paths, no game prefix. Parent paths are sorted first. Non-atomic, dispatched in pages. Use logical groups. create requires className, update existing paths with properties or full Luau source, move alone with destination full path. Properties is a JSON object encoded as a STRING. Use [x,y,z] vectors, [scaleX,offsetX,scaleY,offsetY] UDim2, [scale,offset] UDim, [min,max] NumberRange, #RRGGBB, enum names, numbers and booleans. Omit unused keys. No deletion, external actions or arbitrary commands. Classes: {CLASSES}. Properties: {PROPERTIES}."),
       "inputSchema":{"type":"object","additionalProperties":false,"required":["summary","changes"],"properties":{
       "summary":{"type":"string"},"changes":{"type":"array","items":{"type":"object","additionalProperties":false,"required":["op","path"],"properties":{
       "op":{"type":"string","enum":["create","update","move"]},"path":{"type":"string"},"className":{"type":"string"},"destination":{"type":"string"},
       "properties":{"type":"string","description":"JSON string e.g. {\"Anchored\":true,\"Size\":[2,2,2]}"},
       "layout":{"type":"string","description":"Optional JSON string on anchored Part or wedge create. Appends 01,02,... to path. For repeated parts give count and step [x,y,z] from Position. Or points [[x,y,z],...] for horizontal segments; Size [width,height,1], omit Position and Orientation. Each segment spans consecutive points."},
       "source":{"type":"string","description":"Entire script source. Only valid for scripts."}}}}}}},
      {"type":"function","name":TEST,"description":"Request a single approved local playtest. Automatically inspects runtime values and recent console output and stops. Optional paths array of dotted paths (use $player.leaderstats.Score or $player.PlayerGui.HUD.Score, Workspace.Coin). Optional touch path moves the single test character to a Workspace part. Alternatively supply route, an ordered array of 1-6 Workspace part paths. Samples after each contact. Samples before, shortly after, then after waitSeconds (1-10). Never start or stop with other tools.",
      "inputSchema":{"type":"object","additionalProperties":false,"required":["summary"],"properties":{"summary":{"type":"string"},"paths":{"type":"array","items":{"type":"string"}},"touch":{"type":"string"},"route":{"type":"array","items":{"type":"string"}},"waitSeconds":{"type":"integer"}}}}
    ])
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Change {
    pub op: String,
    pub path: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub class_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub destination: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub source: Option<String>,
    #[serde(default, deserialize_with = "properties")]
    pub properties: Map<String, Value>,
}
fn properties<'de, D: serde::Deserializer<'de>>(
    d: D,
) -> std::result::Result<Map<String, Value>, D::Error> {
    let raw = Value::deserialize(d)?;
    match raw {
        Value::Object(m) => Ok(m),
        Value::String(s) => serde_json::from_str(&s).map_err(serde::de::Error::custom),
        _ => Err(serde::de::Error::custom("Invalid properties")),
    }
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct RawBatch {
    summary: String,
    changes: Vec<Value>,
}
#[derive(Serialize)]
pub struct Batch {
    pub summary: String,
    pub changes: Vec<Change>,
}
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Playtest {
    pub summary: String,
    #[serde(default)]
    pub paths: Vec<String>,
    pub touch: Option<String>,
    #[serde(default)]
    pub route: Vec<String>,
    pub wait_seconds: Option<u64>,
}
fn number(v: &Value) -> bool {
    v.as_f64().is_some_and(|x| x.abs() <= 1e7)
}
impl Batch {
    pub fn parse(raw: Value) -> Result<Self> {
        if raw.to_string().len() > 160000 {
            return Err("Split this batch into smaller edits.".into());
        }
        let input: RawBatch = serde_json::from_value(raw).map_err(|_| {
            "Invalid Studio edit. Provide summary, changes, and properties as valid JSON."
        })?;
        let batch = Self {
            summary: input.summary,
            changes: super::layout::expand(input.changes)?,
        };
        if serde_json::to_vec(&batch).map_err(|e| e.to_string())?.len() > 160000 {
            return Err("Split the expanded layout into smaller batches.".into());
        }
        if batch.summary.trim().is_empty() || batch.summary.len() > 240 || batch.changes.is_empty()
        {
            return Err("Provide a short summary and 1 to 192 changes.".into());
        }
        let mut paths = HashSet::new();
        for c in &batch.changes {
            if !path_ok(&c.path, false) || !paths.insert(&c.path) {
                return Err("Use unique service-relative paths, e.g. Workspace.Coins.Coin1. Avoid dots in names.".into());
            }
            let valid_op = match c.op.as_str() {
                "create" => {
                    c.class_name.as_deref().is_some_and(|s| allowed(CLASSES, s))
                        && c.destination.is_none()
                }
                "update" => {
                    c.destination.is_none() && (c.source.is_some() || !c.properties.is_empty())
                }
                "move" => {
                    batch.changes.len() == 1
                        && c.destination.as_ref().is_some_and(|s| path_ok(s, false))
                        && c.source.is_none()
                        && c.properties.is_empty()
                }
                _ => false,
            };
            if !valid_op {
                return Err("Invalid operation or class. Use create with className, update with properties/source, or a single move with destination.".into());
            }
            if c.source
                .as_ref()
                .is_some_and(|s| s.len() > 48000 || s.contains('\0'))
            {
                return Err("Invalid or oversized script.".into());
            }
            for (name, value) in &c.properties {
                let valid = value.is_boolean()
                    || number(value)
                    || value
                        .as_str()
                        .is_some_and(|s| s.len() <= 4096 && !s.contains('\0'))
                    || value
                        .as_array()
                        .is_some_and(|a| (2..=4).contains(&a.len()) && a.iter().all(number));
                if !allowed(PROPERTIES, name) || !valid {
                    return Err(format!(
                        "Unsupported property or invalid value: {}",
                        name.chars().take(60).collect::<String>()
                    ));
                }
            }
        }
        Ok(batch)
    }
}
impl Playtest {
    pub fn parse(raw: Value) -> Result<Self> {
        let t: Self = serde_json::from_value(raw).map_err(|_| "Invalid playtest parameters.")?;
        if t.route.len() > 6
            || (!t.route.is_empty() && t.touch.is_some())
            || t.route
                .iter()
                .any(|s| !s.starts_with("Workspace.") || !path_ok(s, false))
            || t.paths.iter().collect::<HashSet<_>>().len() != t.paths.len()
            || t.summary.len() > 240
            || t.summary.trim().is_empty()
            || t.paths.len() > 12
            || !t.paths.iter().all(|s| path_ok(s, true))
            || t.touch
                .as_ref()
                .is_some_and(|s| !s.starts_with("Workspace.") || !path_ok(s, false))
            || !(1..=10).contains(&t.wait_seconds.unwrap_or(4))
        {
            return Err("Use up to 12 supported paths, one optional touch or a route of up to 6 Workspace parts and waitSeconds from 1 to 10.".into());
        }
        Ok(t)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn validates_batch_boundaries_and_runtime_scope() {
        let row = json!({"op":"create","path":"Workspace.A","className":"Part","properties":r##"{"Anchored":true,"Color":"#ffee99","Size":[2,2,2]}"##});
        let batch = |changes: Value| Batch::parse(json!({"summary":"part","changes":changes}));
        assert!(batch(json!([row])).is_ok());
        assert!(batch(json!([row, row])).is_err());
        assert!(
            batch(json!([row,{"op":"move","path":"Workspace.B","destination":"Workspace.C"}]))
                .is_err()
        );
        assert!(batch(json!([{"op":"update","path":"Workspace.A","properties":{"X":1}}])).is_err());
        assert!(Playtest::parse(
            json!({"summary":"test","paths":["$player.leaderstats.Score"],"touch":"Workspace.A"})
        )
        .is_ok());
        assert!(Playtest::parse(json!({"summary":"test","waitSeconds":60})).is_err());
    }
    #[test]
    fn limits_ordered_routes_and_accepts_typed_properties() {
        let mut test = json!({"summary":"route","route":["Workspace.Start","Workspace.Split","Workspace.Finish"]});
        assert!(Playtest::parse(test.clone()).is_ok());
        test["touch"] = json!("Workspace.Start");
        assert!(Playtest::parse(test).is_err());
        for route in [
            vec!["Workspace.A"; 7],
            vec!["Workspace.A", "ReplicatedStorage.Part"],
        ] {
            assert!(Playtest::parse(json!({"summary":"route","route":route})).is_err());
        }
        let edits = json!({"summary":"type coverage","changes":[
            {"op":"create","className":"ParticleEmitter","path":"Workspace.Emitter","properties":{"Lifetime":[0.5,1.2],"SpreadAngle":[0,12]}},
            {"op":"create","className":"UITextSizeConstraint","path":"StarterGui.Constraint","properties":{"MinTextSize":12,"MaxTextSize":24}}
        ]});
        assert!(Batch::parse(edits).is_ok());
    }
    #[test]
    fn rejects_escape_hatches() {
        for change in [
            json!({"op":"create","path":"Workspace.C","className":"PackageLink"}),
            json!({"op":"update","path":"Workspace.A","properties":{"Parent":"game"}}),
            json!({"op":"update","path":"CoreGui.A","source":"print(1)"}),
            json!({"op":"create","path":"Workspace.A","className":"Part","code":"run"}),
            json!({"op":"move","path":"Workspace.X","destination":"Workspace..Bad"}),
        ] {
            assert!(Batch::parse(json!({"summary":"example","changes":[change]})).is_err())
        }
        assert!(Playtest::parse(json!({"summary":"test","touch":"ServerStorage.A"})).is_err());
    }
}
