/**
 * Camera poses of the hero scene, shared by the live 3D stage and by the still
 * image that stands in for it until the WebGL scene has compiled.
 */

export interface Pose {
  px: number;
  py: number;
  rx: number;
  ry: number;
  rz: number;
  cam: number;
  tx: number;
  ty: number;
}

export const FOV = 30;
export const TAN = Math.tan((FOV / 2) * (Math.PI / 180));

/** Key poses: hero, exploded, final. */
export function keyPoses(aspect: number) {
  const vertical = aspect < 1;
  if (vertical) {
    // watch diameter ≈ 72% of the width, but never more than 36% of the height
    const camH = Math.max(4.4 / (0.72 * 2 * TAN * aspect), 4.4 / (0.36 * 2 * TAN));
    const fitW = camH / 1.42;
    // exploded: the stack fills the height, the discs keep to the left 56% and the notes take the rest
    const camX = Math.max(16.4 / (2 * TAN), 4.1 / 0.56 / (2 * TAN * aspect));
    const visW = 2 * TAN * camX * aspect;
    return {
      vertical,
      // centred about 30% from the top, leaving the lower half for the copy
      H: { px: 0, py: 0.2 * 2 * TAN * camH, rx: -0.3, ry: 0.42, rz: 0.04, cam: camH, tx: 0, ty: 0 },
      X: { px: -visW / 2 + 2.4, py: -0.35, rx: -1.1, ry: 0, rz: 0, cam: camX, tx: 0, ty: 0 },
      F: { px: 0, py: 0.09 * 2 * TAN * camH, rx: -0.2, ry: -0.3, rz: 0, cam: Math.max(18, fitW * 1.3), tx: 0, ty: 0 },
    };
  }
  return {
    vertical,
    H: { px: -2.55, py: 0.05, rx: -0.3, ry: 0.5, rz: 0.05, cam: 13.4, tx: 0, ty: 0 },
    // slightly smaller than before so every part can carry its note
    X: { px: -0.7, py: 0, rx: 0.06, ry: 1.08, rz: 0, cam: Math.max(20, 20.5 / (2 * TAN * aspect)), tx: 0, ty: 0 },
    F: { px: 0, py: 0.35, rx: -0.2, ry: -0.36, rz: 0, cam: 15, tx: 0, ty: 0 },
  };
}

/** World-unit box (around the watch centre) that the still images cover. */
export const HERO_STILL_BOX = { w: 9, h: 12.5 };

/**
 * Where the still sits on a stage of the given size so it lines up with the
 * first frame of the 3D hero: left/top/width/height in CSS pixels, and which image to use.
 */
export function heroStillPlacement(width: number, height: number) {
  const { H, vertical } = keyPoses(width / height);
  const s = height / (2 * TAN * H.cam); // CSS pixels per world unit on the watch plane
  const w = HERO_STILL_BOX.w * s;
  const h = HERO_STILL_BOX.h * s;
  const cx = width / 2 + H.px * s;
  const cy = height / 2 - H.py * s;
  return { left: cx - w / 2, top: cy - h / 2, width: w, height: h, vertical };
}
