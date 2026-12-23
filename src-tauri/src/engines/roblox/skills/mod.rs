//! Original Roblox playbooks. Only selected guide bodies enter the turn.
use crate::development::{Mode, Skill};

macro_rules! guide {
    ($file:literal, $name:literal, $cues:literal, $mode:expr) => {
        Skill {
            name: $name,
            cues: $cues,
            guide: include_str!(concat!($file, ".md")),
            preferred: $mode,
        }
    };
}
pub const LIBRARY: &[Skill] = &[
    guide!("architecture", "Construction", "architecture architectural building modular placement alignment dimension geometry house wall structure bridge interior proportion construction",&[]),
    guide!("composition", "Visual composition", "lighting atmosphere material render screenshot visual viewport perspective composition framing cinematic palette shadow polish",&[]),
    guide!("feel", "Game feel", "feel responsiveness acceleration smoothing pacing replayability handling brake braking sound feedback transition snappy",&[]),
    guide!(
        "loop",
        "Gameplay",
        "gameplay loop round wave survival objective reward respawn timer score checkpoint match lobby minigame win lose restart",
        &[Mode::Build]
    ),
    guide!(
        "combat",
        "Combat",
        "combat attack damage sword weapon parry melee projectile gun hitbox health ability abilities cooldown enemy boss dash",
        &[]
    ),
    guide!(
        "racing",
        "Racing",
        "race racing f1 formula motorsport kart car vehicle chassis suspension drift checkpoint lap track steering wheel engine tire driving throttle speedway circuit",
        &[]
    ),
    guide!(
        "environment",
        "Environment",
        "environment world terrain map buildout scene lighting level landmark spawn scenery arena forest island course obby castle landscape city",
        &[Mode::Design]
    ),
    guide!(
        "movement",
        "Movement",
        "movement locomotion controller jump sprint wallrun character humanoid walk run parkour climb dodge camera input controls crouch slide dash",
        &[]
    ),
    guide!(
        "effects",
        "Animation & FX",
        "animation animate animator vfx fx effect particle trail impact tween spark explosion shake beam glow",
        &[]
    ),
    guide!(
        "interface",
        "UI & HUD",
        "ui hud interface responsive typography gui screengui scorecard textlabel menu leaderboard button mobile layout panel counter display inventory hotbar minimap",
        &[]
    ),
    guide!(
        "network",
        "Networking",
        "multiplayer replication replicate remote remoteevent remotefunction networking network client server sync exploit authoritative latency",
        &[]
    ),
    guide!(
        "progression",
        "Progression",
        "datastore persistence persistent saves saving progress progression currency inventory profile economy shop xp unlock permanent upgrade autosave",
        &[]
    ),
    guide!(
        "performance",
        "Performance",
        "optimize optimisation optimization performance laggy slow lag memory fps stutter hitch leak benchmark profiler microprofiler",
        &[]
    ),
    guide!(
        "test",
        "Playtesting",
        "playtest test verify reproduce error bug debugging debug crash fail broken failing output console regression",
        &[Mode::Debug,Mode::Playtest]
    ),
];

pub fn route(mode: Mode, prompt: &str) -> crate::development::Guidance {
    let brief = prompt.to_lowercase();
    let whole_game = mode == Mode::Build
        && brief
            .split(|c: char| !c.is_alphanumeric())
            .any(|s| s == "game");
    if whole_game {
        crate::development::select(mode, &format!("{prompt} gameplay environment"), LIBRARY)
    } else {
        crate::development::select(mode, prompt, LIBRARY)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn beginner_briefs_get_relevant_guides_without_a_selector() {
        let brief = "Make me an F1 racing game.";
        let mode = Mode::infer(brief, true);
        assert_eq!(mode, Mode::Build);
        assert_eq!(
            route(mode, brief).skills,
            ["Racing", "Gameplay", "Environment"]
        );
        let lap = route(Mode::Build,"Add a boost counter to my race so I can see how many yellow pads I hit each lap. Check it in play.");
        assert_eq!(lap.skills, ["Racing", "UI & HUD"]);
        assert_eq!(Mode::infer("Fix my broken lap counter", true), Mode::Debug);
        assert_eq!(Mode::infer("Playtest the map", true), Mode::Playtest);
        assert_eq!(Mode::infer("Polish the HUD", true), Mode::Design);
        assert_eq!(Mode::infer("Add a jump and test it", true), Mode::Build);
        assert_eq!(Mode::infer("What is this?", true), Mode::General);
        assert_eq!(Mode::infer("Fix my tests", false), Mode::General);
    }

    #[test]
    fn matching_is_bounded_and_does_not_include_unrelated_guides() {
        let visual = route(
            Mode::Design,
            "Frame a modular building and compare viewport lighting",
        );
        assert!(
            visual.skills.contains(&"Visual composition")
                && visual.skills.contains(&"Construction")
        );
        assert!(route(Mode::Build, "Tune acceleration and handling")
            .skills
            .contains(&"Game feel"));
        let g = route(Mode::Build, "Build a racing lap HUD with three checkpoints");
        assert!(g.skills.contains(&"Racing") && g.skills.contains(&"UI & HUD"));
        assert!(g.skills.len() <= 3);
        assert!(!g.context.to_string().contains("UpdateAsync"));
        assert_eq!(
            route(Mode::General, "combat").context,
            serde_json::json!({})
        );
        assert!(route(Mode::Debug, "Investigate")
            .skills
            .contains(&"Playtesting"));
        assert!(!route(Mode::Build, "scarcity").skills.contains(&"Racing"));
        assert_eq!(route(Mode::Design, "Style the HUD").skills, ["UI & HUD"]);
        assert_eq!(route(Mode::Playtest, "Check it").skills, ["Playtesting"]);
        assert_eq!(
            route(Mode::Debug, "Test a gate. Do not play, save or upload.").skills,
            ["Playtesting"]
        );
        for skill in LIBRARY {
            let cue = skill.cues.split_whitespace().next().unwrap();
            assert!(route(Mode::Build, cue).skills.contains(&skill.name));
        }
    }
}
