# Furniture

One new piece, with 60 to 140 elements.
It should look like somebody chose it for this one room: it takes up the colors that look_around tells about it, and has two or three details that only its owner would have, like a book left open or a worn armrest.

- name: at most 24 characters.
- On the floor it stands on y = height of its drawing.
  From the ceiling it hangs from y = 0, with its cord reaching up there.
  A rug is drawn from straight above, with height as its depth.
  Shapes fill the size up to the edges and stay inside.
- x, y, z are where it stands.
  x goes from 0 at the left to 1 at the right.
  y goes from 0 at the ceiling to 1 at the floor and only counts on the wall.
  z goes from 0 at the front of the room to 1 at the far wall and counts on the floor and the ceiling.
  Tall things go to the back, from 0.8 to 0.9.
  Don't cover what stands there.
- light: on only if it gives off light.
  Then x and y are where on the picture it comes from, radius is from 40 to 120 cm and color is warm.
  Otherwise the numbers are 0 and the color is #ffcf7a.

Real sizes help: an armchair is about 90 by 100, a sofa 210 by 90, a floor lamp 45 by 160, a bookcase 110 by 210, a potted plant 60 by 110.
