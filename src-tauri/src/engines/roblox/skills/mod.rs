// Select at most three guides from the user brief. This never grants access.
const GUIDES: &[(&str,&str,&str)] = &[
("Construction","architecture architectural building modular placement alignment dimension geometry house wall structure bridge interior proportion construction",include_str!("architecture.md")),
("Visual composition","lighting atmosphere material render screenshot visual viewport perspective composition framing cinematic palette shadow polish",include_str!("composition.md")),
("Game feel","feel responsiveness acceleration smoothing pacing replayability handling brake braking sound feedback transition snappy",include_str!("feel.md")),
("Gameplay","gameplay loop round wave survival objective reward respawn timer score checkpoint match lobby minigame win lose restart",include_str!("loop.md")),
("Combat","combat attack damage sword weapon parry melee projectile gun hitbox health ability abilities cooldown enemy boss dash",include_str!("combat.md")),
("Racing","race racing f1 formula motorsport kart car vehicle chassis suspension drift checkpoint lap track steering wheel engine tire driving throttle speedway circuit",include_str!("racing.md")),
("Environment","environment world terrain map buildout scene lighting level landmark spawn scenery arena forest island course obby castle landscape city",include_str!("environment.md")),
("Movement","movement locomotion controller jump sprint wallrun character humanoid walk run parkour climb dodge camera input controls crouch slide dash",include_str!("movement.md")),
("Animation & FX","animation animate animator vfx fx effect particle trail impact tween spark explosion shake beam glow",include_str!("effects.md")),
("UI & HUD","ui hud interface responsive typography gui screengui scorecard textlabel menu leaderboard button mobile layout panel counter display inventory hotbar minimap",include_str!("interface.md")),
("Networking","multiplayer replication replicate remote remoteevent remotefunction networking network client server sync exploit authoritative latency",include_str!("network.md")),
("Progression","datastore persistence persistent saves saving progress progression currency inventory profile economy shop xp unlock permanent upgrade autosave",include_str!("progression.md")),
("Performance","optimize optimisation optimization performance laggy slow lag memory fps stutter hitch leak benchmark profiler microprofiler",include_str!("performance.md")),
("Playtesting","playtest test verify reproduce error bug debugging debug crash fail broken failing output console regression",include_str!("test.md")),
];
pub fn select(prompt: &str) -> Vec<(&'static str, &'static str)> {
    let lower = prompt.to_lowercase();
    let words: Vec<_> = lower
        .split(|c: char| !c.is_alphanumeric())
        .take(1500)
        .collect();
    let mut ranked = Vec::new();
    for &(name, cues, text) in GUIDES {
        let mut weight = cues
            .split_whitespace()
            .filter(|cue| {
                words
                    .iter()
                    .any(|w| w == cue || w.strip_suffix('s') == Some(*cue))
            })
            .count()
            * 2;
        if words.contains(&"game") && matches!(name, "Gameplay" | "Environment") {
            weight += 1;
        }
        if weight > 0 {
            ranked.push((weight, name, text));
        }
    }
    ranked.sort_by_key(|(score, _, _)| std::cmp::Reverse(*score));
    ranked
        .into_iter()
        .take(3)
        .map(|(_, name, text)| (name, text))
        .collect()
}
#[test]
fn racing_brief() {
    assert_eq!(
        select("a racing game")
            .iter()
            .map(|s| s.0)
            .collect::<Vec<_>>(),
        ["Racing", "Gameplay", "Environment"]
    );
}
