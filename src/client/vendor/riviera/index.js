// A town drawn from a map file: land, streets, houses, trees and boats.
// Everything is built in the metres of the map; nightflight-map.ts lays it on the circuit.
import {Group} from 'three'
import {setTrack} from './track.js'
import {rng} from './world/mesh.js'
import {setFootprints,footprints} from './world/footprints.js'
import {sunDir,sunOnMap} from './world/lighting.js'
import {landGeometry,landMaterial,quaysAndStreets,noiseTexture} from './world/ground.js'
import {fieldAt} from './world/surface.js'
import {city} from './world/city.js'
import {garden} from './world/vegetation.js'
import {createFleet} from './fleet.js'

export {landGeometry}
export const landHeight=terrain=>fieldAt({terrain})

/** Starts a map; everything built afterwards belongs to it. */
export function openMap(map,turn=0){
 setFootprints(map);setTrack(map.line,map.step,map.length,map.tunnel)
 // The same sun, seen from a map that is turned
 const c=Math.cos(turn),s=Math.sin(turn);sunOnMap.set(sunDir.x*c+sunDir.z*s,sunDir.y,sunDir.z*c-sunDir.x*s)
}
export const makeNoise=()=>noiseTexture(256,rng(94547))

/**
 * maps: {stone, noise, reflection, photos}; landmarks(g, maps, town): what is special about one city, may return objects with update({camera, time}).
 */
export function buildTown({land,maps,night,blocked,height,skip,infills,landmarks,plant,streets,boats=false,townStyle='riviera'}){
 const g=new Group(),live=[],all={...maps,terrain:land}
 const ground=maps.photos?.length>1?landMaterial(all,maps.photos):null
 quaysAndStreets(g,streets,height)
 const houses=new Group();g.add(houses)
 const town=city(houses,all,{skip:new Set(skip),infills,blocked,night,townStyle});town.update&&live.push(town)
 for(const o of landmarks?.(g,all,town)??[])if(o?.update)live.push(o)
 const trees=garden(g,town,{skip:plant,own:!!landmarks});live.push(trees)
 const fleet=boats?createFleet(g,all):null
 // One camera, one layer
 g.traverse(o=>o.layers.set(0))
 return {root:g,ground,people:{patrons:town.patrons,perches:town.perches},trees,fleet,update(ctx){for(const o of live)o.update(ctx);fleet?.update(ctx)}}
}

