// Filled from the map file (public/3d/<circuit>.map) before anything is built.
export const footprints={}
export function setFootprints(map){for(const k in footprints)delete footprints[k];Object.assign(footprints,map)}
