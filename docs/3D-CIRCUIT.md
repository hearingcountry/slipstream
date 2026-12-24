# 3D Circuit

The 3D Circuit opens from the Race Weekend header (`/2026/race/1/3d`). `/night-flight` opens the default round.

It replays the qualifying laps on the real track layout and elevation. You can pick daylight, dusk or night, five cameras, and a V6 hybrid, V8 or V10 engine sound. The sound is synthesised live from speed, gear and throttle. The page opens paused in the helicopter camera.

| Mode | What it shows | `?vs=` |
| --- | --- | --- |
| Solo | One car | none |
| Battle | An opponent from the same session as a see-through ghost, with the live gap | `battle` or `2025-LEC` |
| Teammates | The same, against the other car of the team | `teammate` |
| Seasons | The same, against a lap from another season on this circuit. It starts with the same driver one season earlier | `season` or `2024-VER` |
| Poles | The pole laps of every season on this layout together, since 2018 when telemetry starts | `poles` |
| Top 10 | The front of the grid | `top10` |

`?driver=VER` picks the main car and `?mode=` the camera (`track`, `chase`, `tcam`, `cockpit`; none is the helicopter). So `/2025/race/8/3d?driver=VER&vs=2024-VER` is Verstappen's 2025 Monaco lap against his 2024 one.

**Run-up.** A qualifying lap starts about 10 seconds before the line, with the real telemetry of the end of the lap before. The clock is negative until the car crosses the line, and all cars in a duel cross it together. Without that telemetry the replay starts at the line. Race laps always do.

**Laps from other seasons.** The position data of each season has its own offset, from 0 m (Monaco) to about 530 m (Yas Marina). `fitLapToCircuit` in `nightflight-duel.ts` moves the other lap onto this season's track. If a part of it still runs more than 50 m from the track, the layout was changed and the page says so instead of showing a duel. Changes smaller than that are not noticed. A wet session is named next to the gap.

The track and its elevation come from telemetry. Banked corners, raised kerbs and worn asphalt sit on top. Each 2026 circuit is shown at its real start time (day, dusk or night) and has its own landmarks, such as Monaco's tunnel, Albert Park's lake, Suzuka's figure-8 crossover and Spa's Raidillon climb.

The landscape, stands and buildings are a stylised impression of each venue, not a survey.

It needs WebGL 2. On slower GPUs the page lowers anti-aliasing, then resolution, to stay smooth.

Progress and known weak spots are in [PROGRESS-3D.md](PROGRESS-3D.md). Third-party model, texture and sound credits are in [DATA.md](DATA.md#sources-and-credits).
