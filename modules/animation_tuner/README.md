# Animation Tuner

Changes how the desktop moves: faster, slower, smoother, bouncier, or not at all. It is a Tier A
module that sets the writable values in `Appearance.animation`, patches no stock file, and puts the
stock values back when it is disabled or removed.

## Interaction

Open **Settings > Modules > Installed > Animation Tuner**. A small desktop at the top plays every
motion with the current values. Each choice applies to the running shell at once and can be undone.
The desktop rests after four rounds, about 20 seconds. A new choice or the pointer on it plays it again.

| Choice | Effect |
|---|---|
| Speed: Off, Fast, Default, Slow | Sets every duration to 0, 60 %, 100 % or 160 % of stock |
| Feel: Smooth, Default, Bouncy | Changes the curve of what moves, grows or appears |
| Adjust one by one | Opens duration and curve of a single motion |

Neither choice is highlighted while single motions differ from it. Choosing one then overwrites the
durations or the curves of all motions.

In **Adjust one by one** the small desktop plays only the selected motion. Pick a curve by its shape,
drag its points, move them with the arrow keys (`Shift` for larger steps), or type the numbers. The
field also reads the four numbers of a CSS or Hyprland Bezier curve. **+** next to the shapes keeps
the current curve for later; the arrow at the end of a row brings its stock value back.

## Installation

From the repository root, run:

```bash
iimod validate modules/animation_tuner/
iimod check modules/animation_tuner/
iimod install modules/animation_tuner/
```

## Motions

| Name | Token | Where the stock shell uses it |
|---|---|---|
| Slide | `elementMove` | Panels, chat and list items that move or change width |
| Workspaces | `elementMoveSmall` | Workspace markers in the bar |
| Appear | `elementMoveEnter` | Overview, on-screen display |
| Colour | `elementMoveFast` | Hover, toggles and other colour changes |
| Resize | `elementResize` | Tray menus, desktop clock |
| Button press | `clickBounce` | Grouped buttons |
| Scroll | `scroll` | Lists and pages |

**Speed** also sets `elementMoveExit`, which nothing in the stock shell uses outside the Settings
window. **Feel** leaves Colour and Scroll as they are, because an overshoot looks like an error there.

## Configuration

The settings page writes only `~/.config/illogical-impulse/modules/animation_tuner.json`. The file
holds one versioned document as a JSON string:

| Key | Default | Description |
|---|---|---|
| `reducedMotion` | `false` | Speed: Off. The other values are kept |
| `overrides` | `{}` | Motions that differ from stock, by token |
| `customPresets` | `[]` | Saved curves |
| `springLab` | stock values | Used by 1.0 only; kept unchanged |

A damaged file, or one with an unknown schema version, is not applied: the shell keeps its stock motion
and the settings page says so. Entries for unknown tokens are kept but not applied.

## Limitations

- Some stock components spell out their own animation or use the read-only `Appearance.animationCurves`.
  A module that patches nothing cannot reach them, so they keep the stock motion. This includes all
  spring animations.
- The Settings window is a process of its own and keeps the stock motion.
- Quickshell 0.2.1 reports no system-wide preference for reduced motion, so **Off** has to be chosen here.
- The delay of a token and the spring lab of 1.0 only affected its preview and have no controls any more.

## Implementation notes

- A curve is Qt's `[c1x, c1y, c2x, c2y, endX, endY, …]` with one to four segments. It ends at `(1, 1)`,
  segment ends increase in x, control points stay inside their segment, and y stays within `-2..3`.
- The velocity of a token follows its duration. Only a few stock sliders and buttons read it.
- A motion with stock values has no override, so **Default** equals a file that was never changed.

## Development

```bash
node --test modules/animation_tuner/tests/*.test.mjs
iimod validate modules/animation_tuner/
iimod check modules/animation_tuner/
```
