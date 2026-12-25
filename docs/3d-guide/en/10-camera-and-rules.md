# 10. Cameras, do and don't

[Contents](../README.md) · [← 09-marina-bay](09-marina-bay.md) · [11-troubleshooting →](11-troubleshooting.md)

## Cameras and composition

Users see your circuit through five cameras. The first two matter most.

| Camera | Position | What shows most |
| --- | --- | --- |
| `heli` (default) | 36 m behind, 25 m up, 15 m to the right, FOV 44 | Roofs, ground behind the barrier, stands, water |
| `chase` | 6 m behind, 1.7 m up, FOV 50 to 57 | Barriers, boards, walls, sky |
| `tcam` | Above the driver's head | The road ahead |
| `cockpit` | Inside the car | The road ahead |
| `orbit` | Free, from far away | The whole track |

What this means for your work:

- **Roofs must look good.** The default camera looks down on them.
- **The first 30 m behind the barrier must not be empty**, above all on the left as the helicopter sees it.
- In the chase camera the car fills 28 to 34 percent of the screen width, and the horizon is about 40 percent from the top. The skyline is always visible, so give it something typical.
- **The end of a straight is the best place** for a famous building, because it stays in view the longest.
- The chase camera must not go through walls. Do not place anything between the left and right barrier.

The helicopter numbers are in one place: `HELI_CAM` in `nightflight-types.ts`. The camera and Recipe D share them. With a real town (`planHeli: true`, Monaco and Baku) they are only the preferred position: there the helicopter climbs up to 68 m or changes sides where a house is in the way. If you change them, the height limit of the buildings changes too, so run `measure` again ([12-checks](12-checks.md)) for Monaco and for your circuit.

## Do and don't

This list comes from comparing three reference games and from corrections by the project owner.

### Road

| Do | Don't |
| --- | --- |
| Calm grey asphalt with wide, soft changes of colour | Dark lines, cracks, seams or skid marks |
| Kerbs only at the apex and at the exit of a corner | Kerbs along the whole road |
| White lines that stay smooth in tight corners | Lines made of straight pieces |

Asphalt, kerbs and lines are made once for all circuits. Do not make your own version in a venue.

### Barriers

| Do | Don't |
| --- | --- |
| Barriers with a real shape: three rails, or concrete with a sloping foot | Plain boxes |
| A fence of 3.5 to 4 m whose posts bend inwards, fading in the distance | A dense mesh that flickers |
| Foam blocks only where a car could hit the wall head-on | Foam blocks at every corner |
| Six board designs per circuit | A different board on every panel |

This is automatic too. You only set `street` and `armco`.

### Buildings

| Do | Don't |
| --- | --- |
| Right behind the barrier if the real ones are | All at the same distance from the road |
| Balconies, recesses and awnings on the near row | A box with a picture of windows near the camera |
| Fill the roofs | Flat empty roofs |
| Put the foot 4 m into the ground | Buildings that float on a slope |

### People

| Do | Don't |
| --- | --- |
| Stands filled 88 to 96 percent | Empty stands, or 100 percent full without a gap |
| Groups of two to five at the barrier | People spaced evenly like posts |
| Marshals and photographers at corners | People standing in the run-off |

### Way of working

| Do | Don't |
| --- | --- |
| Compare side by side with real photos and the references | Rely on memory |
| Throw away a bad part and make it again | Patch it over and over |
| Watch a full lap yourself before you say it is done | Assume it is fine because the checks pass |
