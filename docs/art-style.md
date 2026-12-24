# Art style of the home

Everything in the home is a flat picture that stands in a room seen straight on, like a paper theater.
The app adds the perspective, the shadows on the floor, the glow of lamps and the time of day.
A picture only has to show one thing, from the front.

## The look

- Cut paper and dry paint: flat shapes in three to five close tones each, with a slightly rough edge.
- No outlines, no gradients, no photographic texture, no text.
- Light comes from the upper left. The right side and the underside of everything are darker.
- Shadows lean toward plum (`#2a1a2e`), never black. Highlights lean toward cream (`#ffedcf`), never white.
- Cozy but not childish: real furniture with believable proportions, a little wobbly, never with a face.
- Rich, muted colors. Good anchors are rust `#c0583a`, mustard `#e2ac48`, teal `#3f7f7a`, plum `#7d4b78`, moss `#4b8f5e`, honey wood `#b9783f` and night blue `#28315f`.
- Fine speckles, as from an old print, over everything.

## The files

- WebP with transparency, named after the key: `core/home/art/<key>.webp`.
- 4 pixels are 1 centimeter. A sofa that is 210 cm wide is 840 pixels wide. A room is 270 cm high.
- Leave 3 cm of empty space on every side, and nothing beyond it. Furniture on the floor stands on the lower edge of that space.
- No ground shadow and no background. The app draws the shadow.

| What | View | Size |
| --- | --- | --- |
| Furniture on the floor | From the front, at eye level | As in real life |
| On a wall | Straight on, even for the side walls | As in real life |
| On the ceiling | From the front, with its cord reaching the top edge | As in real life |
| Rug | From straight above | As in real life |
| Window | From the front, with fully transparent glass | The sky shows through |
| Medal | On its ribbon, over a dark splash of ink in its own color | 138 by 168 cm |
| Trophy | On a dark plinth, over the same splash | 138 by 168 cm |

A room needs four sheets without transparency, at 3 pixels per centimeter:
`<room>-wall` (570 by 270 cm), `<room>-side` (324 by 270), `<room>-floor` (570 by 324) and `<room>-ceiling` (570 by 324).
Boards on a floor run up and down.

## Asking a model for a picture

Send two or three pictures from `core/home/art/` along as references, chosen from the same kind and the same room.
Then ask for one thing at a time:

> A single {name}, {short description}, seen straight from the front, in exactly the style of the reference pictures.
> Flat cut-paper shapes in three to five close muted tones per color, slightly rough hand-cut edges, fine print speckles.
> Light from the upper left, plum shadows, cream highlights.
> No outline, no gradient, no text, no floor, no shadow on the ground, no other objects.
> Transparent background.

## The pictures that ship

They are drawn by the scripts in `art/`, not by a model.
`ink.mjs` holds the brush, `parts.mjs` what several rooms share, and `rooms/` one file for each room.
