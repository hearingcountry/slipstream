import {Vector3} from 'three'
import {SUN_DIR} from '../../../lib/nightflight-sky'
/** The day's sun in the world, and as seen from the turned map. */
export const sunDir=SUN_DIR.daylight
export const sunOnMap=new Vector3().copy(sunDir)
