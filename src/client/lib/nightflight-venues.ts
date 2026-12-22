import type { Venue } from "./nightflight-scenery";
import { marinaBay } from "./nightflight-venue-marina-bay";
import { monaco } from "./nightflight-venue-monaco";
import { spa } from "./nightflight-venue-spa";

// Circuits with hand-made surroundings; every other circuit gets the generic scenery.
export const VENUES: Record<string, Venue | undefined> = { "marina-bay": marinaBay, monaco, "spa-francorchamps": spa };
