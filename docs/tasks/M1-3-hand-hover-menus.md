# M1-3 Hand, proxies and hover menus

Role: engine
Status: Object pie menus in review in [#103](https://github.com/creditunionfruitfly/tuxedocafe/pull/103)
Budget share: 3% of week A
Model tier: GPT-6 Sol
Depends on: M1-1

## Goal

The hand rides the surface under the pointer, rays hit cheap proxies instead of meshes, and resting on an object opens README's hover menu.

## Object controls

Use the same circular buttons as cat interactions for all café objects. Leave the tutorial guide and HUD in place. The water chore uses **Pick up** on the bowl, **Fill** at the tap and **Place** on the mat. Other valid surfaces also offer **Place** while carrying an object.

Hovering another object for the configured dwell time switches the pie. A tap or click pins the choice to that spot, so moving toward a button cannot change the drop point. Cancel or Escape closes the pie without dropping a carried object. The left-handed layout mirrors the buttons and preserves the shortcut order.

## Read

- AGENTS.md (golden rules 1, 9 and 11)
- README: Hand and controls spec (the hand, hit testing and hover-menu bullets), UI spec (the radial hover menu), Technical decisions (D12)

## Files to touch

- `src/interaction/proxies.ts`: boxes for bowls, the scoop, litter boxes and perch tops, and the floor plane. The bone-attached cat capsules wait for M2's rig. A hit returns `{ target, region, point, normal }`.
- `src/interaction/hand.ts`: a placeholder hand (simple meshes until M1-5's model) whose palm sits on the hit point along the normal, offset slightly toward the camera.
- `src/ui/hover-menu.ts`: a DOM radial menu at the projected hit point, with the actions from README (fill, clean, pick up, place for objects), keys 1–4, and long-press on touch. It stays on screen near the edges and mirrors in the left-handed layout.
- `src/ui/styles.css`: the Frutiger Aero glass panel, the specular strip and the README palette, with the blur off on low phones.
- `tests/unit/proxies.test.ts`: ray hits and misses, and region lookup.

## Done when

- [x] Hovering a bowl for 250 ms shows its menu and key 1 triggers its first action event.
- [x] Object picking still uses proxies only.
- [x] The object actions are playable. No new flag is needed for this follow-up.

## Acceptance

```bash
npm run check && npm run build && npm run test:e2e
```
