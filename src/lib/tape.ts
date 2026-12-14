/**
 * Mutable values the 3D scene reads every frame. GSAP writes to this object directly,
 * so scrolling never goes through React state.
 */
export const tape = {
  /** 0 at the top of the year, 1 at the end. */
  progress: 0,
  /** 0 = calm backdrop, 1 = paper is feeding fast (while a review prints). */
  feed: 0,
};
