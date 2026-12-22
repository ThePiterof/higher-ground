# Rooftop parkour: design (approved 2026-12-22)

**Intent.** A realistic-feeling first-person parkour game. Movement comes first: weight, momentum, consequences.

**What the player gets**
- Runs in a desktop browser, keyboard + mouse, nothing to install.
- City rooftops at golden hour: long shadows, haze, concrete/brick/glass/metal, streets far below. Atmospheric and believable, not big-studio.
- Moves: sprint, jump, vault low obstacles, grab and climb ledges, wall-run, wall-jump, slide, roll out of a long drop.
- Speed builds gradually; clean moves keep it. A bad landing stumbles you; too far a fall returns you to the last checkpoint.
- Hands and legs visible; camera reacts to impacts; footsteps, breathing, wind.
- One handcrafted 2-3 minute route: checkpoints, timer, best time saved, a safe path plus riskier shortcuts. First rooftops teach the moves.

**Non-goals.** Enemies, weapons, multiplayer, phone controls, level editor.

**Approaches considered**
1. *Three.js + custom character controller (chosen).* Parkour moves need exact control over ledges and walls; a small purpose-built collision layer is easier to tune and can be tested without a browser.
2. Three.js + physics engine (Rapier). Good for tumbling objects, but every parkour move would still be hand-written on top. More weight, less control.
3. Unity/Unreal project. Best graphics ceiling, but needs an install and editor, and could not be tested or handed over as a playable link here.

**My calls.** Realism is split movement first, light second. All textures and sounds are generated in code. Sprint is automatic: holding W builds speed. Shift is slide/roll (Ctrl+W would close the tab).
