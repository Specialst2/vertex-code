//! Compile compact construction specifications into the same individual,
//! reviewable operations as handwritten edits. No executable expressions.
use super::plan::Change;
use crate::process::Result;
use serde::Deserialize;
use serde_json::{json, Value};

pub const MAX: usize = 192;
type Point = [f64; 3];
#[derive(Deserialize)]
#[serde(untagged, deny_unknown_fields)]
enum Layout {
    Line { count: usize, step: Point },
    Path { points: Vec<Point> },
}
fn vector(c: &Change, key: &str) -> Result<Point> {
    serde_json::from_value(c.properties.get(key).cloned().unwrap_or(Value::Null))
        .map_err(|_| format!("Provide a 3D {key} for layout."))
}
fn apply(row: &Change, layout: Layout, out: &mut Vec<Change>) -> Result<()> {
    if row.op != "create"
        || !matches!(
            row.class_name.as_deref(),
            Some("Part" | "WedgePart" | "CornerWedgePart" | "TrussPart")
        )
        || row.source.is_some()
        || row.properties.get("Anchored") != Some(&Value::Bool(true))
    {
        return Err("Layouts only create anchored building parts.".into());
    }
    let count = match &layout {
        Layout::Line { count, .. } => *count,
        Layout::Path { points } => points.len().saturating_sub(1),
    };
    if !(1..=MAX - out.len()).contains(&count) {
        return Err("Use 1–192 expanded operations.".into());
    }
    for i in 0..count {
        let mut copy = row.clone();
        copy.path = format!("{}{:02}", row.path, i + 1);
        let position = match &layout {
            Layout::Line { step, .. } => {
                if *step == [0.; 3] {
                    return Err("The step cannot be zero.".into());
                }
                let mut p = vector(row, "Position")?;
                for k in 0..3 {
                    p[k] += i as f64 * step[k]
                }
                p
            }
            Layout::Path { points } => {
                let [x, y, z] = points[i];
                let [u, v, w] = points[i + 1];
                let length = (u - x).hypot(w - z);
                if y != v
                    || !(0.05..=2048.).contains(&length)
                    || row.properties.contains_key("Position")
                    || row.properties.contains_key("Orientation")
                {
                    return Err("Path points must form horizontal segments 0.05–2048 studs long. Omit Position and Orientation.".into());
                }
                let [width, height, _] = vector(row, "Size")?;
                copy.properties
                    .insert("Size".into(), json!([width, height, length]));
                copy.properties.insert(
                    "Orientation".into(),
                    json!([0., (u - x).atan2(w - z).to_degrees(), 0.]),
                );
                [(x + u) / 2., y, (z + w) / 2.]
            }
        };
        copy.properties.insert("Position".into(), json!(position));
        out.push(copy)
    }
    Ok(())
}
pub fn expand(rows: Vec<Value>) -> Result<Vec<Change>> {
    let mut out = Vec::new();
    for mut raw in rows {
        if out.len() >= MAX {
            return Err("Split into batches of at most 192 parts.".into());
        }
        let spec = raw.as_object_mut().and_then(|obj| obj.remove("layout"));
        let change: Change =
            serde_json::from_value(raw).map_err(|_| "Invalid Studio operation or properties.")?;
        if let Some(spec) = spec {
            let layout = serde_json::from_str(spec.as_str().ok_or("Encode layout as JSON text.")?)
                .map_err(|_| "Use count + step, or points.")?;
            apply(&change, layout, &mut out)?;
        } else {
            out.push(change)
        }
    }
    // Stable, so independent siblings retain the order shown in the preview.
    out.sort_by_key(|c| c.path.matches('.').count());
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::super::plan::Batch;
    use super::*;
    #[test]
    fn compiles_before_review_and_rejects_unsafe_expansion() {
        let batch = |spec: Value, props: Value| {
            Batch::parse(json!({"summary":"rail","changes":[
            {"op":"create","className":"Part","path":"Workspace.P.Rail","properties":props,"layout":spec.to_string()},
            {"op":"create","className":"Model","path":"Workspace.P"}]}))
        };
        let props = json!({"Position":[1,2,3],"Anchored":true});
        let plan = batch(json!({"count":3,"step":[0,0,4]}), props.clone()).unwrap();
        assert_eq!(plan.changes[0].path, "Workspace.P");
        assert_eq!(plan.changes[3].path, "Workspace.P.Rail03");
        assert_eq!(plan.changes[3].properties["Position"], json!([1., 2., 11.]));
        let path = json!({"points":[[0,1,0],[3,1,4]]});
        let rail = batch(path.clone(), json!({"Size":[1,2,1],"Anchored":true})).unwrap();
        assert_eq!(rail.changes[1].properties["Size"], json!([1., 2., 5.]));
        assert!(batch(path.clone(), json!({"Anchored":true})).is_err());
        for spec in [
            path,
            json!({"count":192,"step":[1,0,0]}),
            json!({"count":1,"step":[0,0,0]}),
        ] {
            assert!(batch(spec, props.clone()).is_err())
        }
    }
}
