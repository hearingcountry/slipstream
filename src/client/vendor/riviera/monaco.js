// What is special about Monaco: the hand-made houses, in the order in which they depend on each other.
import {casino} from './world/casino.js'
import {hairpin} from './world/hairpin.js'
import {rascasse} from './world/rascasse.js'
import {oldTown} from './world/rocher.js'
import {albertI} from './world/boulevard.js'
import {yachtClub} from './world/club.js'
import {galleries} from './world/quai.js'

export const monacoTown={
 // Numbers of the mapped houses that a landmark replaces
 skip:[1321,1325,789,792,1457,1100,1099,1323,4,1101,71,72,1,59,1182],
 infills:[[-192,-13,26,14,7,1],[-170,-12,15,16,5,0],[-89,-12.3,27,17,13,3],[-59,-12.6,22,18,7,1],[-12,-14.5,42,16,9,5],[149,-11.7,39,19,17,3],[284,-12.9,26,20,6,2],[868,-16,18,12,6,4],[1117,-13.5,30,18,7,1],[1170,-14.4,22,24,24,3]],
 oldTown:(x,z,y)=>z>=459&&z<605&&x>-102&&x<385&&y>26,
 landmarks:(g,maps,town)=>[casino(g,maps,town),hairpin(g,maps,town),rascasse(g,maps,town),oldTown(g,maps,town),albertI(g,maps,town,null),yachtClub(g,maps,town),galleries(g,maps,town)],
}
