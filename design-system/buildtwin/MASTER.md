# BuildTwin design system

> Global source of truth. Page overrides, when present, live under `pages/` and override this file.

**Product:** BuildTwin  
**Mode:** Operate  
**Direction:** Live cue book  
**Design dials:** Variance 8/10 · Motion 5/10 · Density 7/10

## Product mechanism

BuildTwin turns a live conversation signal into cited evidence, a human decision, an ordered agent handoff, executable verification, and a governed safeguard. The interface should make that chain inspectable in seconds.

## Visual world

The visual grammar comes from a stage manager’s cue book: ruled run sheets, clipped evidence strips, cue numbers, approval tape, visible handoffs, and a decisive human “GO.” It avoids the category defaults of a generic KPI dashboard and a dark neon AI overlay.

### Color roles

| Role | Value | Token |
|---|---:|---|
| Ink / action | `#16172A` | `--ink` |
| Paper / app field | `#F3F1EC` | `--paper` |
| Evidence sheet | `#FFFEF8` | `--sheet` |
| Structural field | `#4B46E8` | `--ultramarine` |
| Human approval | `#DFFF58` | `--acid` |
| Conflict / stale evidence | `#FF654D` | `--coral` |
| Live signal / information | `#8DDCE3` | `--cyan` |
| Verified state | `#207558` | `--green` |

Ultramarine owns the global structure, chartreuse is reserved for approval and active navigation, coral marks conflicts, and cyan carries live or explanatory context. Never communicate state through color alone.

## Typography

- Geist Sans is the workhorse interface face.
- Geist Mono is restricted to timestamps, cue IDs, policy versions, source tags, and other measured data.
- Display text uses weight and scale, never gradient text or ornamental italics.
- Body copy should remain within 65–75 characters per line.

## Geometry and depth

- Use 4/8px spacing increments.
- Paper regions use square edges or one softened lower-left corner; avoid generic grids of identical rounded cards.
- Structural borders are one pixel and high contrast.
- Elevation uses a visible vertical offset plus soft blur; glows are not part of the system.
- Lists and ledgers should use dividers and ruled strips before separate containers.

## Interaction

- One primary action per surface.
- Read, Draft, and Act permissions remain separate.
- Every external mutation stops at a human checkpoint.
- Clickable controls have visible hover, pressed, focus, loading, disabled, and success states.
- Motion explains signal capture, run progress, or overlay expansion; it is disabled under reduced motion.
- Desktop uses a persistent rail; mobile uses a five-item bottom navigation.

## Product truth

- Synthetic demonstration data must be labeled.
- CodeBuddy and Confluence are scaffolded demo targets; other integrations remain “Available” until real.
- Model/provider selection stays under Advanced.

## Anti-patterns

- No vanity metrics, generic hero KPIs, nested cards, gradient text, decorative glass, or neon AI glows.
- No emoji or mixed icon families.
- No model selector in primary configuration.
- No “self-improving” claim without a correction, replay evaluation, human promotion, version, and rollback path.
- No hidden or fictional write capability.

## Delivery checks

- Keyboard and touch operable; touch targets at least 44px where space allows.
- Normal text contrast at least 4.5:1.
- No horizontal overflow at 375, 768, 1024, and 1440px.
- The first desktop viewport shows the live signal, decision, evidence, human checkpoint, and agent handoff together.
- Production build and rendered HTML tests pass.
