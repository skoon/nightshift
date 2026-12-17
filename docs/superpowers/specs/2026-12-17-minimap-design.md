# Map dialog mini-map: design

**Why.** Players can find interactable places only by wandering until a prompt appears. The M map
should show the district and mark where the places are.

**What the player sees.** Pressing M opens the existing map dialog with a mini-map of District 01
above the "Places you know" list.
- Buildings are dark blocks, streets lighter, and alleys and plazas in between.
- The map is turned to match the 45° camera, so up on the map is up on screen. The district shows
  as a diamond.
- Every location has a marker at its door, stall or kiosk.
  - A place you know is cyan and labelled with its travel key (1–9), the same number as in the list.
    Its name shows on hover.
  - A place you haven't visited is a dim "?" with no name.
- On the street, a bright dot marks you. Indoors, the place you're in is highlighted instead.
- Travel is unchanged: number keys and list buttons work only for places you know.

**Goals.** You can see where every place is. Discovery still matters, because names and travel come
from visiting.
**Non-goals.** No live-updating minimap in the HUD, no zoom or pan, and no maps of interiors or of
the other districts (they aren't in this build).
**Anti-goals.** A map that costs frame time during play. A map whose up is not the screen's up.

**Approaches.**
- **2D canvas from the tile grid (picked).** Exact, cheap, and needs no new art or dependencies.
- **A top-down render of the 3D scene to a texture.** Looks like the game, but adds a render pass,
  reads dark at night, and is more code.
- **A schematic drawing from the street strips.** Clean, but more code than the tiles and less
  faithful.

**Decided with Scott.** Unvisited places get unnamed "?" markers.
**Left to the builder.** Exact shades, marker size, and canvas resolution (256 px is the starting point).
