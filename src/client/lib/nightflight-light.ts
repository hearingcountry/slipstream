import type { NightFlightAtmosphere } from "./nightflight-types";

// Each race is built and shown only in the light of its real start time (local). Day is the default.
// Night circuits get no day build, and day circuits get no night lamps.
const RACE_LIGHT: Record<string, NightFlightAtmosphere> = {
  "marina-bay": "midnight", // 20:00 start
  "las-vegas": "midnight", // 20:00 start, dark for the whole race
  lusail: "midnight", // 19:00 start, after sunset
  jeddah: "midnight", // 20:00 start
  bahrain: "dusk", // 18:00 start, sunset about 18:20
  "yas-marina": "dusk", // 17:00 start, finishes after dark
};

export function lightFor(circuitId: string): NightFlightAtmosphere {
  return RACE_LIGHT[circuitId] ?? "daylight";
}
