# Design

Slipstream uses a **dark pit-wall palette** with one red accent. Every animated number uses `tabular-nums`, and motion uses springs.

## Tokens

Surfaces use three named steps: `surface-sunken`, `surface-raised` and `surface-elevated`. `brand` is the F1 red. They are defined in `src/client/index.css`. Use these tokens, not raw hex values.

- Labels use sentence case with an 11 px floor.
- The mono token now maps to the sans font with tabular figures, so numbers line up without a terminal look.

## Phone layout

- Wrap secondary content in `MobileFold` (`src/client/components/ui/mobile-fold.tsx`). It is one button on phones and shows normally from 640 px up.
- The champion banner classes are in `src/shared/season-headline.ts`. The Worker's first paint and the React page must match, so change both together.

## Plain-English telemetry

`src/client/modules/telemetry/lib/lap-story.ts` builds the Story summary: the gap in seconds, metres and car lengths, where time was won or lost, and the corners that decided it. It uses only the aligned telemetry already on screen, so the text cannot disagree with the charts. The glossary lives in `src/client/lib/telemetry-glossary.ts`.

## Brand

The Slipstream mark is three converging streamlines that feed a solid aero tow device. That is the draft the app is named after. It is inline SVG, so it takes `currentColor` and stays sharp from a 16 px favicon to a 40 px sidebar chip.

| Asset | Path |
| --- | --- |
| Symbol | `src/client/assets/brand/slipstream-symbol.svg` |
| App icon | `src/client/assets/brand/slipstream-icon.svg` |
| React component | `src/client/components/brand/SlipstreamMark.tsx` |

## Accessibility

The interface targets WCAG AA. It matters most on the dense telemetry screens.

- Small labels keep a **4.5:1** contrast ratio against the app background. The zinc greys are remapped to pit-wall greys for this reason.
- Team and tyre colours come from liveries, so they are **lifted toward white** before they are used as text.
- Small toggles use `data-touch-target`. On touch screens they get a bigger tap area without any layout shift. Tabs, session pills and other main controls are 40 to 44 px tall on phones.
- The small-text floor is **11 px**. Avatar initials scale with their chip, so the smallest badge stays readable.
- `prefers-reduced-motion` turns off every non-essential animation.

## Motion

Interactions use spring physics, so nothing pops. The presets are in `src/client/lib/motion.ts`. They are shared by the tabs, navigation and command palette.

| Preset | Stiffness / damping | Used for |
| --- | --- | --- |
| `follow` | 900 / 50 | Elements that follow the pointer |
| `settle` | 280 / 22 | Releasing a drag, landing on a value |
| `soft` | 260 / 24 | Panels, sheets, layout shifts |
| `lead` + `trail` | 620 / 36 + 190 / 19 | Rubber-band pills and docks |
| `pop` | 520 / 16 | Icon and badge selection |

## Watermarks

Every image the product gives out has a small Slipstream mark: chart PNG exports, the telemetry export, driver headshots, car liveries, and each frame of the race replay canvas. On the page, the mark is a DOM overlay, so the original image can still be cached. Exports draw the mark into the file.
