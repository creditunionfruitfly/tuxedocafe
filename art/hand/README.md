# Articulated hand

Run `npm run assets` to regenerate the 14,962-triangle hand. The artist
exporter checks closed surfaces, named pose channels, anchors and joint order
after compression. Wrist, palm and all five digits share a sewn skin surface.
The separate nails and lined cuff use the existing original PBR maps. Local
vertex colors add warmth over joints and finger pads while retaining player
tints on the named `skin` and `sleeve` materials.

In bind pose the wrist is at the origin. +Z points to the fingertips and +Y
points out of the back of the hand. The first 16 joint indices are unchanged.
The `upper_arm`, `elbow`, `forearm_twist`, `wrist` chain points along +Z
from −56 cm, −26 cm, −13 cm and 0 cm respectively. Shoulder to elbow length
is 30 cm. Mirror at the parent for a left hand. The five `<digit>_tip` anchors
sit on the exposed pads. The wrist child `palm_contact` is at (0, −12, 50) mm.

Poses are `hand.open`, `hand.relaxed`, `hand.stroke`, `hand.scratch`, `hand.rub`,
`hand.grab`, `hand.point`, `hand.cup`, `hand.wand` and `hand.leash_grip`.
These static joint targets crossfade independently of arm IK.
