# Cat sound triggers

`CatFoley` observes each resident after movement and close-up input on the 30 Hz step. It sends `cat:sound` events by resident ID. Playback and captions share the same events. The observer uses a separate seeded stream per cat, so enabling audio cannot change behavior decisions. The animation catalog supplies the contact times. A new action can retrigger a one-shot, but looping the same pose cannot.

| Event IDs, all prefixed with `cat.` | Trigger |
| --- | --- |
| `purr.soft`, `purr.deep`, `clementine.purr` | Kneading, relaxed head rubs and contented strokes. A liked stroke deepens after one breath cycle. Clementine uses her kitten recording. The purr fades on release or at 0.6 overstimulation. |
| `greet`, `reply`, `food.demand` | Tail-up greeting, accepted close-up and an occasional call on choosing a food approach. Chattiness and a cooldown limit requests. |
| `clementine.mew`, `juniper.chat`, `pixel.meow`, `duchess.meow` | Personal voices for replies and food calls. |
| `watch.chatter`, `warn.hiss`, `warn.growl` | Settling on the window perch, hiss animation and entry into the touch warning band. |
| `yawn`, `sleep` | Awake yawn pulse and curled sleep. |
| `eat`, `drink`, `groom`, `juniper.water` | Actual eating, lapping, face or flank grooming, and Juniper pawing water. Approaching a station alone cannot start these sounds. |
| `litter.dig`, `litter.cover`, `scratch` | Digging, covering and scratching the post. The scratch cooldown starts after completing the action to keep the approach eligible during utility rescoring. |
| `land`, `jump`, `rub`, `swat`, `pounce` | Downward and upward contacts, head rub, defensive or playful paw strikes and pounce contact. Adjacent descent and landing clips produce a single thump. |
| `sneeze`, `headshake` | Occasional incidental sounds after litter covering and after lapping. There are no separate sneeze or headshake animations. |
| `zoomies` | Measured gallop during a zoomies goal or the perk sprint marker. Paws fall silent when the run ends early. |
| `catnip.roll` | The `cat.perk.catnip_roll` marker at 0.5 s. The current Perks menu is disabled. Ordinary play rolls do not trigger a catnip sound. |

Run `npx vitest run tests/unit/foley.test.ts` to check marker timing, cancellations, loop recovery, warnings, voice identity and the inventory. The inventory test observes a seeded 20-minute visit for 27 events, an accepted interaction for three more, then exercises the remaining catnip marker through a clip plan.
