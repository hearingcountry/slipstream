import type { Venue } from "./nightflight-scenery";
import { marinaBay } from "./nightflight-venue-marina-bay";
import { monaco } from "./nightflight-venue-monaco";
import { spa } from "./nightflight-venue-spa";
import { melbourne } from "./nightflight-venue-melbourne";
import { shanghai } from "./nightflight-venue-shanghai";
import { suzuka } from "./nightflight-venue-suzuka";
import { miami } from "./nightflight-venue-miami";
import { montreal } from "./nightflight-venue-montreal";
import { catalunya } from "./nightflight-venue-catalunya";
import { spielberg } from "./nightflight-venue-spielberg";
import { silverstone } from "./nightflight-venue-silverstone";
import { hungaroring } from "./nightflight-venue-hungaroring";
import { zandvoort } from "./nightflight-venue-zandvoort";
import { monza } from "./nightflight-venue-monza";
import { madring } from "./nightflight-venue-madring";
import { baku } from "./nightflight-venue-baku";
import { sepang } from "./nightflight-venue-sepang";
import { austin } from "./nightflight-venue-austin";
import { mexicoCity } from "./nightflight-venue-mexico-city";
import { interlagos } from "./nightflight-venue-interlagos";
import { lasVegas } from "./nightflight-venue-las-vegas";
import { lusail } from "./nightflight-venue-lusail";
import { jeddah } from "./nightflight-venue-jeddah";
import { yasMarina } from "./nightflight-venue-yas-marina";

// Circuits with hand-made surroundings; every other circuit gets the generic scenery.
export const VENUES: Record<string, Venue | undefined> = {
  "marina-bay": marinaBay, monaco, "spa-francorchamps": spa, melbourne, shanghai, suzuka, miami, montreal, catalunya, spielberg, silverstone, hungaroring, zandvoort, monza, madring, baku, sepang, austin, "mexico-city": mexicoCity, interlagos, "las-vegas": lasVegas, lusail, jeddah, "yas-marina": yasMarina,
};
