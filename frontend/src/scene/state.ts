/** Where the camera is and what it does right now. Plain numbers, changed on every frame, read by the interface too. */
export const rig = {
  /** Position in the row of rooms: 0 is the middle of the first one. Written by scrolling. */
  want: 0, at: 0, speed: 0,
  /** Part of the window that is free for the picture, in pixels. */
  stage: { x: 0, y: 0, w: 1, h: 1 }, pointer: { x: 0, y: 0 },
}
