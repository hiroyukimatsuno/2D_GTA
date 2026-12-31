// Unified 3/4 Oblique Zelda-Diorama Sprite & Building Baker (Link's Awakening / BOTW gentle painterly style)
// Strict camera law: every vertical height Z projects straight upward (-Y).
// Buildings, trees (with trunks), and rooftop props all share this exact 3/4 diorama angle.

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function hexToRgb(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function shadeHex(hex, factor, blueShift = 0) {
  const [r, g, b] = hexToRgb(hex);
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return `rgb(${clamp(r * factor)}, ${clamp(g * factor)}, ${clamp(b * factor + blueShift)})`;
}

// ---------------------------------------------------------------------------
// 1. UNIFIED 3/4 ZELDA-DIORAMA BUILDING BAKER
// ---------------------------------------------------------------------------
// Helper to bake a detailed architectural facade wall of any width (front, back, or side!)
function bakeWallCanvas(w, facadeH, pal, b, variant) {
  const canvas = makeCanvas(w, facadeH);
  const ctx = canvas.getContext('2d');
  const isBack = variant === 'back';
  const isSide = variant === 'side';

  const wallGrad = ctx.createLinearGradient(0, 0, w, facadeH);
  if (isBack || isSide) {
    wallGrad.addColorStop(0, pal.wallMid);
    wallGrad.addColorStop(1, pal.wallShade);
  } else {
    wallGrad.addColorStop(0, pal.wallLit);
    wallGrad.addColorStop(0.65, pal.wallMid);
    wallGrad.addColorStop(1, pal.wallShade);
  }
  ctx.fillStyle = wallGrad;
  ctx.fillRect(0, 0, w, facadeH);

  // Corner pilasters
  ctx.fillStyle = 'rgba(255, 252, 240, 0.22)';
  ctx.fillRect(0, 0, 6, facadeH);
  ctx.fillStyle = 'rgba(28, 36, 64, 0.16)';
  ctx.fillRect(w - 6, 0, 6, facadeH);

  // Subtle horizontal plaster/stone courses
  ctx.fillStyle = 'rgba(30, 35, 55, 0.04)';
  for (let y = 9; y < facadeH - 22; y += 10) {
    ctx.fillRect(6, y, w - 12, 1.5);
  }

  // Stone ground-floor plinth
  const gfH = Math.min(26, Math.round(facadeH * 0.38));
  const gfY = facadeH - gfH;
  ctx.fillStyle = pal.plinth;
  ctx.fillRect(0, gfY, w, gfH);
  ctx.fillStyle = pal.trim;
  ctx.fillRect(0, gfY - 2.5, w, 3.5);
  ctx.fillStyle = 'rgba(25, 32, 58, 0.18)';
  ctx.fillRect(0, gfY + 1, w, 2.5);

  // Upper-story recessed windows
  const upperH = gfY - 8;
  const numUpperFloors = Math.max(1, Math.min(12, Math.floor(upperH / 20)));
  const floorStep = upperH / numUpperFloors;
  const cols = Math.max(2, Math.floor((w - 22) / 26));
  const colStep = (w - 24) / cols;
  const seedOff = isBack ? 101 : isSide ? 211 : 0;

  for (let f = 0; f < numUpperFloors; f++) {
    const wy = Math.round(8 + f * floorStep + (floorStep - 14) * 0.45);
    const wh = Math.min(14, Math.max(10, Math.round(floorStep * 0.6)));
    const ww = Math.min(16, Math.max(11, Math.round(colStep * 0.58)));

    for (let c = 0; c < cols; c++) {
      const wx = Math.round(12 + c * colStep + (colStep - ww) * 0.5);
      const hash = ((b.seed + seedOff + f * 37 + c * 19) * 2654435761) >>> 24;
      const isWarmLit = hash < 75;

      ctx.fillStyle = 'rgba(26, 34, 58, 0.42)';
      roundRect(ctx, wx - 1.5, wy - 1.5, ww + 3, wh + 2.5, 2);
      ctx.fill();

      const gGrad = ctx.createLinearGradient(wx, wy, wx, wy + wh);
      if (isWarmLit) {
        gGrad.addColorStop(0, '#fff5b8');
        gGrad.addColorStop(1, '#f2b450');
      } else {
        gGrad.addColorStop(0, '#4b86b0');
        gGrad.addColorStop(0.55, '#6cb4db');
        gGrad.addColorStop(1, '#305675');
      }
      ctx.fillStyle = gGrad;
      ctx.fillRect(wx, wy, ww, wh);

      ctx.fillStyle = 'rgba(20, 28, 50, 0.25)';
      ctx.fillRect(wx, wy, ww, 2.5);

      ctx.fillStyle = pal.trim;
      ctx.fillRect(wx + Math.floor(ww / 2), wy, 1.2, wh);
      ctx.fillRect(wx, wy + Math.floor(wh * 0.54), ww, 1.2);

      ctx.fillStyle = pal.trim;
      ctx.fillRect(wx - 2, wy + wh, ww + 4, 2.5);
      ctx.fillStyle = 'rgba(26, 34, 58, 0.22)';
      ctx.fillRect(wx - 1, wy + wh + 2.5, ww + 2, 2);
    }
  }

  // Ground-floor details: ONLY place doors/shopfronts on walls that actually face open street/sidewalk!
  if (variant === 'front' && b.openS !== false) {
    const doorW = 15;
    const doorH = Math.min(19, gfH - 3);
    const doorX = Math.round(w / 2 - doorW / 2);
    const doorY = facadeH - doorH;

    if (w >= 96) {
      const winW = Math.min(34, Math.floor((w - doorW - 34) / 2));
      const winH = Math.min(15, gfH - 6);
      const winY = facadeH - winH - 3;
      for (const wx of [10, w - 10 - winW]) {
        ctx.fillStyle = '#2d4c66';
        ctx.fillRect(wx - 1, winY - 1, winW + 2, winH + 2);
        const sg = ctx.createLinearGradient(wx, winY, wx, winY + winH);
        sg.addColorStop(0, '#a5e6ff');
        sg.addColorStop(1, '#5ca4cc');
        ctx.fillStyle = sg;
        ctx.fillRect(wx, winY, winW, winH);
      }
    }

    ctx.fillStyle = pal.trim;
    roundRect(ctx, doorX - 2, doorY - 2, doorW + 4, doorH + 2, 4);
    ctx.fill();
    ctx.fillStyle = '#7c4a2d';
    roundRect(ctx, doorX, doorY, doorW, doorH, 3);
    ctx.fill();
    ctx.fillStyle = '#9c623e';
    ctx.fillRect(doorX + 2, doorY + 2, doorW - 4, doorH * 0.42);
    ctx.fillStyle = '#ffda55';
    ctx.beginPath();
    ctx.arc(doorX + doorW - 4, doorY + doorH * 0.56, 1.4, 0, Math.PI * 2);
    ctx.fill();

    if (b.hasAwning) {
      const awX = 6;
      const awW = w - 12;
      const awY = gfY - 2;
      const awH = 9;
      ctx.fillStyle = 'rgba(22, 28, 52, 0.28)';
      ctx.fillRect(awX + 1, awY + awH, awW - 2, 4);

      const stripeCount = Math.max(6, Math.floor(awW / 9));
      const sw = awW / stripeCount;
      for (let s = 0; s < stripeCount; s++) {
        const sx = awX + s * sw;
        ctx.fillStyle = s % 2 === 0 ? pal.awningA : pal.awningB;
        ctx.fillRect(sx, awY, sw + 0.5, awH - 2);
        ctx.beginPath();
        ctx.arc(sx + sw / 2, awY + awH - 2, sw / 2, 0, Math.PI);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fillRect(awX, awY, awW, 2.2);
    }

    if (b.sign) {
      const bw = Math.min(w - 18, b.sign.length * 7.5 + 16);
      const bx = (w - bw) / 2;
      const by = 4;
      ctx.fillStyle = 'rgba(22, 28, 52, 0.3)';
      roundRect(ctx, bx + 1.5, by + 2.5, bw, 14, 3);
      ctx.fill();
      roundRect(ctx, bx, by, bw, 14, 3);
      ctx.fillStyle = b.accentColor;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 252, 240, 0.8)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = '#fffef8';
      ctx.font = '800 9px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(b.sign, w / 2, by + 10.2);
    }

    // Vertical Japanese neon projecting signboard (袖看板) on multi-story commercial walls
    if (facadeH >= 64 && w >= 96 && b.accentColor && (b.seed % 3 !== 0)) {
      const sx = (b.seed % 2 === 0) ? 7 : w - 18;
      const sy = 22;
      const sh = Math.min(facadeH - gfH - 28, 36);
      if (sh >= 18) {
        ctx.fillStyle = 'rgba(22, 28, 52, 0.28)';
        roundRect(ctx, sx + 1.5, sy + 2, 11, sh, 2.5);
        ctx.fill();
        ctx.fillStyle = b.accentColor;
        roundRect(ctx, sx, sy, 11, sh, 2.5);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 250, 232, 0.85)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = '#fffef7';
        for (let ly = sy + 6; ly < sy + sh - 4; ly += 7) {
          ctx.fillRect(sx + 3, ly, 5, 2.5);
        }
      }
    }
  } else if (isBack && b.openN !== false) {
    // Rear service entrance door + cozy back-wall vents & planter!
    const doorW = 14;
    const doorH = Math.min(18, gfH - 3);
    const doorX = Math.round(w * 0.32 - doorW / 2);
    const doorY = facadeH - doorH;
    ctx.fillStyle = '#4e5869';
    roundRect(ctx, doorX - 1.5, doorY - 1.5, doorW + 3, doorH + 1.5, 2);
    ctx.fill();
    ctx.fillStyle = '#687487';
    ctx.fillRect(doorX, doorY, doorW, doorH);
    ctx.fillStyle = '#d9dee6';
    ctx.fillRect(doorX + doorW - 4, doorY + doorH * 0.52, 2.5, 1.8);

    // Wall-mounted ventilation grill on right side of rear wall
    if (w >= 96) {
      const vx = Math.round(w * 0.68);
      const vy = gfY + 6;
      ctx.fillStyle = '#475263';
      roundRect(ctx, vx, vy, 18, 12, 2);
      ctx.fill();
      ctx.fillStyle = '#2a3240';
      for (let ly = vy + 2.5; ly < vy + 10; ly += 2.5) {
        ctx.fillRect(vx + 2, ly, 14, 1.2);
      }
    }
  }

  // Eaves shadow at top of wall
  const eaveShadow = ctx.createLinearGradient(0, 0, 0, 11);
  eaveShadow.addColorStop(0, 'rgba(22, 28, 54, 0.42)');
  eaveShadow.addColorStop(1, 'rgba(22, 28, 54, 0)');
  ctx.fillStyle = eaveShadow;
  ctx.fillRect(0, 0, w, 11);

  ctx.strokeStyle = 'rgba(34, 42, 68, 0.34)';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(0.5, 0.5, w - 1, facadeH - 1);

  return canvas;
}

export function bakeBuildingSprite(b) {
  // Wall height grows non-linearly so Nishi-Shinjuku towers read as skyscrapers:
  // Golden Gai bar (0.65) ~47px, mid-rise (1.35) ~65px, Tocho (2.75) ~215px.
  const tall = Math.max(0, b.height - 1.6);
  const facadeH = Math.round(30 + b.height * 26 + Math.pow(tall, 1.6) * 90);
  const pal = b.palette;

  // --- A. Ground Cast Shadow Canvas ---
  const shX = Math.round(facadeH * 0.38);
  const shY = Math.round(facadeH * 0.24);
  const shadowCanvas = makeCanvas(b.w + shX + 12, b.h + shY + 14);
  const sctx = shadowCanvas.getContext('2d');
  sctx.fillStyle = 'rgba(26, 36, 66, 0.22)';
  sctx.beginPath();
  sctx.moveTo(b.w, 0);
  sctx.lineTo(b.w + shX, shY);
  sctx.lineTo(b.w + shX, b.h + shY);
  sctx.lineTo(shX, b.h + shY);
  sctx.lineTo(0, b.h);
  sctx.closePath();
  sctx.fill();

  // --- B. All 4 Architectural Walls (Front South, Back North, Side East/West) ---
  const frontFacade = bakeWallCanvas(b.w, facadeH, pal, b, 'front');
  const backFacade = bakeWallCanvas(b.w, facadeH, pal, b, 'back');
  const sideFacade = bakeWallCanvas(b.h, facadeH, pal, b, 'side');

  // --- C. Rooftop Canvas (exact b.w x b.h footprint so it rotates cleanly to ANY camera yaw!) ---
  const roofCanvas = makeCanvas(b.w, b.h);
  const rctx = roofCanvas.getContext('2d');
  if (pal.roofStyle === 'pitched') {
    bakePitched34Roof(rctx, 4, 4, b.w - 8, b.h - 8, pal);
  } else {
    bakeFlat34Roof(rctx, 0, 0, b.w, b.h, pal, b);
  }

  return {
    shadowCanvas,
    frontFacade,
    backFacade,
    sideFacade,
    roofCanvas,
    facadeH,
  };
}

// True 3/4 Pitched Roof (Link's Awakening / Minish Cap style):
// Ridge is shifted UPWARD (-Y) so the south-facing roof slope is prominently angled toward the camera!
function bakePitched34Roof(ctx, rx, ry, w, h, pal) {
  const ox = rx - 4;
  const oy = ry - 4;
  const rw = w + 8;
  const rh = h + 8;

  // In 3/4 oblique view, the raised ridge sits HIGHER up (~34% from top instead of 50% center!)
  const ridgeY = oy + rh * 0.34;
  const insetX = Math.min(rw * 0.22, 28);
  const r1 = [ox + insetX, ridgeY];
  const r2 = [ox + rw - insetX, ridgeY];

  const tl = [ox, oy];
  const tr = [ox + rw, oy];
  const br = [ox + rw, oy + rh];
  const bl = [ox, oy + rh];

  const fillPoly = (pts, colA, colB, gx0, gy0, gx1, gy1) => {
    const g = ctx.createLinearGradient(gx0, gy0, gx1, gy1);
    g.addColorStop(0, colA);
    g.addColorStop(1, colB);
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
  };

  // Back (north) foreshortened slope — darker & narrower
  fillPoly([tl, tr, r2, r1], pal.roofShade, pal.roofMid, ox, oy, ox, ridgeY);
  // Front (south) dominant sunlit slope — prominently visible in 3/4!
  fillPoly([bl, br, r2, r1], pal.roofLit, pal.roofMid, ox, ridgeY, ox, oy + rh);
  // Left (west) sunlit hip triangle
  fillPoly([tl, r1, bl], pal.roofLit, pal.roofMid, ox, oy, ox + insetX, oy);
  // Right (east) shaded hip triangle
  fillPoly([tr, r2, br], pal.roofShade, shadeHex(pal.roofShade, 0.86, 8), ox + rw - insetX, oy, ox + rw, oy);

  // Scalloped horizontal shingle/tile rows on the prominent front slope
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(bl[0], bl[1]);
  ctx.lineTo(br[0], br[1]);
  ctx.lineTo(r2[0], r2[1]);
  ctx.lineTo(r1[0], r1[1]);
  ctx.closePath();
  ctx.clip();
  for (let y = ridgeY + 8; y < oy + rh; y += 9) {
    ctx.strokeStyle = 'rgba(28, 22, 40, 0.16)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(ox, y);
    ctx.lineTo(ox + rw, y);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 250, 235, 0.18)';
    ctx.beginPath();
    ctx.moveTo(ox, y - 1.2);
    ctx.lineTo(ox + rw, y - 1.2);
    ctx.stroke();
  }
  ctx.restore();

  // Warm eaves fascia thickness lip along bottom edge of roof (3/4 thickness!)
  ctx.fillStyle = shadeHex(pal.roofShade, 0.82, 6);
  ctx.fillRect(ox, oy + rh - 3, rw, 4);

  // Ridge beam stone cap
  ctx.strokeStyle = pal.trim;
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(r1[0], r1[1]);
  ctx.lineTo(r2[0], r2[1]);
  ctx.stroke();
}

// True 3/4 Flat Roof with visible parapet thickness & standing 3D rooftop structures!
function bakeFlat34Roof(ctx, rx, ry, w, h, pal, b) {
  // Outer parapet wall thickness (south face thickness visible at bottom edge of roof!)
  ctx.fillStyle = pal.trim;
  roundRect(ctx, rx, ry, w, h, 3);
  ctx.fill();

  // Recessed gravel terrace deck
  const deckGrad = ctx.createLinearGradient(rx + 6, ry + 8, rx + w - 6, ry + h - 6);
  deckGrad.addColorStop(0, pal.roofLit);
  deckGrad.addColorStop(1, pal.roofShade);
  ctx.fillStyle = deckGrad;
  ctx.fillRect(rx + 6, ry + 8, w - 12, h - 14);

  // Visible inner south-facing wall of the NORTH parapet (gives real 3/4 depth!)
  ctx.fillStyle = pal.wallShade;
  ctx.fillRect(rx + 6, ry + 5, w - 12, 6);
  ctx.fillStyle = 'rgba(24, 32, 60, 0.22)';
  ctx.fillRect(rx + 6, ry + 11, w - 12, 5);
  ctx.fillRect(rx + 6, ry + 11, 5, h - 17);

  // South parapet cap lip
  ctx.fillStyle = pal.trim;
  ctx.fillRect(rx, ry + h - 6, w, 6);
  ctx.fillStyle = 'rgba(28, 36, 62, 0.22)';
  ctx.fillRect(rx, ry + h - 2, w, 2);

  if (b.hasHelipad) {
    const hx = rx + w / 2;
    const hy = ry + h / 2 + 2;
    ctx.fillStyle = '#3c465e';
    ctx.beginPath();
    ctx.ellipse(hx, hy, 42, 36, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffda55';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.ellipse(hx, hy, 35, 30, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffda55';
    ctx.font = '900 28px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('H', hx, hy + 10);
  } else {
    // 3/4 Raised Skylight Box (with visible south frame thickness!)
    if (b.hasSkylight) {
      const sw = Math.min(68, w * 0.44);
      const sh = Math.min(34, h * 0.34);
      const sx = rx + (w - sw) / 2;
      const sy = ry + (h - sh) / 2;
      ctx.fillStyle = 'rgba(24, 32, 60, 0.24)';
      ctx.fillRect(sx + 4, sy + 6, sw, sh + 4);
      // Raised front rim of skylight
      ctx.fillStyle = pal.wallShade;
      ctx.fillRect(sx, sy + sh - 1, sw, 6);
      // Angled glass top
      const sg = ctx.createLinearGradient(sx, sy, sx + sw, sy + sh);
      sg.addColorStop(0, '#99ecff');
      sg.addColorStop(0.55, '#52b4e3');
      sg.addColorStop(1, '#2b77a3');
      ctx.fillStyle = sg;
      ctx.fillRect(sx, sy, sw, sh);
      ctx.strokeStyle = pal.trim;
      ctx.lineWidth = 2;
      ctx.strokeRect(sx, sy, sw, sh);
    }

    // Standing rooftop planter & water tower are drawn upright in renderer.js so they never flip upside-down at 180°!
  }

  ctx.strokeStyle = 'rgba(34, 42, 68, 0.34)';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(rx + 0.5, ry + 0.5, w - 1, h - 1);
}

// ---------------------------------------------------------------------------
// 2. STANDING 3/4 PAINTERLY ZELDA TREES (with visible wooden trunk & raised crown!)
// ---------------------------------------------------------------------------
export function createTreeSprites() {
  const variants = [];
  const palettes = [
    { dark: '#236b3c', mid: '#3da658', lit: '#72d96c', spec: '#c0f283' },
    { dark: '#1e6948', mid: '#32a168', lit: '#64d486', spec: '#aef0a1' },
    { dark: '#2c7338', mid: '#52b54c', lit: '#8ee060', spec: '#d6f786' },
  ];

  for (let v = 0; v < 3; v++) {
    const w = 88;
    const h = 104;
    const c = makeCanvas(w, h);
    const ctx = c.getContext('2d');
    const cx = w / 2;
    const baseY = h - 18; // ground contact anchor!
    const p = palettes[v];

    // Soft oval ground shadow at trunk base
    ctx.fillStyle = 'rgba(26, 40, 68, 0.25)';
    ctx.beginPath();
    ctx.ellipse(cx + 6, baseY + 2, 22, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    // Standing 3/4 warm wooden tree trunk rising from baseY upward!
    const trunkGrad = ctx.createLinearGradient(cx - 7, 0, cx + 7, 0);
    trunkGrad.addColorStop(0, '#9c6c46');
    trunkGrad.addColorStop(0.65, '#7a5031');
    trunkGrad.addColorStop(1, '#54351e');
    ctx.fillStyle = trunkGrad;
    ctx.beginPath();
    ctx.moveTo(cx - 7, baseY + 2);
    ctx.quadraticCurveTo(cx - 5, baseY - 12, cx - 5, baseY - 24);
    ctx.lineTo(cx + 5, baseY - 24);
    ctx.quadraticCurveTo(cx + 5, baseY - 12, cx + 8, baseY + 2);
    ctx.closePath();
    ctx.fill();

    // Raised 3/4 leafy canopy floating cleanly above trunk!
    const cy = baseY - 34;
    const lobes = [
      [0, 0, 21],
      [-15, 2, 15],
      [15, 2, 15],
      [-11, -11, 14],
      [11, -11, 14],
      [0, -16, 15],
      [0, 9, 14],
    ];

    // Underside cool shadow foliage
    ctx.fillStyle = p.dark;
    for (const [lx, ly, lr] of lobes) {
      ctx.beginPath();
      ctx.arc(cx + lx + 1.5, cy + ly + 4, lr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Midtone crown
    ctx.fillStyle = p.mid;
    for (const [lx, ly, lr] of lobes) {
      ctx.beginPath();
      ctx.arc(cx + lx - 1, cy + ly, lr * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }

    // Sunlit top-left foliage clusters
    ctx.fillStyle = p.lit;
    for (const [lx, ly, lr] of lobes.slice(0, 5)) {
      ctx.beginPath();
      ctx.arc(cx + lx - 4, cy + ly - 4, lr * 0.66, 0, Math.PI * 2);
      ctx.fill();
    }

    // Soft cel sunlight highlights
    ctx.fillStyle = p.spec;
    ctx.beginPath();
    ctx.arc(cx - 10, cy - 13, 6.5, 0, Math.PI * 2);
    ctx.arc(cx - 1, cy - 18, 5, 0, Math.PI * 2);
    ctx.arc(cx - 16, cy - 5, 4, 0, Math.PI * 2);
    ctx.fill();

    variants.push({ canvas: c, w, h, anchorX: cx, anchorY: baseY });
  }
  return variants;
}

// ---------------------------------------------------------------------------
// 3. 3D SPRITE-STACKED 3/4 VEHICLE LAYER SLICES (True 3D Volume at Any Angle!)
// ---------------------------------------------------------------------------
// Instead of one flat 90° top-down rectangle, each vehicle consists of 5 distinct horizontal
// 3D cross-section slices stacked upward in screen -Y:
//   z=0..1  : Shadow + Tires/Wheel wells
//   z=2..6  : Lower sculpted body (doors, fenders, front grille/headlights, rear bumper/taillights)
//   z=7..10 : Tapered glass cabin (windshield, side windows, rear window)
//   z=11..12: Sculpted roof + racing stripes / taxi sign / police lightbar base
const vehicleStackCache = new Map();

export function getVehicleStack(typeKey, color, isPolice, isTaxi, destroyed) {
  const key = `${typeKey}|${color}|${isPolice}|${isTaxi}|${destroyed}`;
  if (vehicleStackCache.has(key)) return vehicleStackCache.get(key);

  const dims = {
    sports: [54, 28, 12],
    sedan: [52, 28, 13],
    taxi: [52, 28, 13],
    muscle: [56, 30, 13],
    van: [62, 32, 16],
    police: [55, 29, 13],
    swat: [62, 33, 17],
    ambulance: [60, 31, 16],
    firetruck: [66, 33, 17],
  }[typeKey] || [52, 28, 13];
  const isBoxVan = typeKey === 'van' || typeKey === 'swat' || typeKey === 'ambulance' || typeKey === 'firetruck';
  const isSwat = typeKey === 'swat';
  const isAmbulance = typeKey === 'ambulance';
  const isFiretruck = typeKey === 'firetruck';

  const len = dims[0];
  const wid = dims[1];
  const totalHeight = dims[2];
  const hl = len / 2;
  const hw = wid / 2;

  const baseCol = destroyed ? '#444854' : color;
  const litCol = destroyed ? '#5c6170' : shadeHex(color, 1.18, 6);
  const darkCol = destroyed ? '#2b2e38' : shadeHex(color, 0.72, 14);
  const sideCol = destroyed ? '#363a45' : shadeHex(color, 0.85, 8);

  const scale = 2;
  const cw = 84;
  const ch = 48;

  const makeLayer = (drawFn) => {
    const c = makeCanvas(cw * scale, ch * scale);
    const ctx = c.getContext('2d');
    ctx.scale(scale, scale);
    ctx.translate(cw / 2, ch / 2);
    drawFn(ctx);
    return c;
  };

  // Layer 0: Underbody & Tires
  const tireLayer = makeLayer((ctx) => {
    ctx.fillStyle = '#232733';
    for (const tx of [-hl + 11, hl - 11]) {
      roundRect(ctx, tx - 5.5, -hw - 1.5, 11, 4, 1.5);
      ctx.fill();
      roundRect(ctx, tx - 5.5, hw - 2.5, 11, 4, 1.5);
      ctx.fill();
    }
    ctx.fillStyle = '#2c3140';
    roundRect(ctx, -hl + 2, -hw + 2, len - 4, wid - 4, 6);
    ctx.fill();
  });

  // Layer 1: Lower Body (bumpers, lower doors, headlights, taillights)
  const lowerBodyLayer = makeLayer((ctx) => {
    roundRect(ctx, -hl, -hw, len, wid, isBoxVan ? 5 : 8);
    ctx.fillStyle = sideCol;
    ctx.fill();

    if (!destroyed) {
      if (isSwat) {
        // Armored SWAT side stripe & heavy front steel bullbar
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(-hl + 6, -hw, len - 14, 2.2);
        ctx.fillRect(-hl + 6, hw - 2.2, len - 14, 2.2);
        ctx.fillStyle = '#0f172a';
        roundRect(ctx, hl - 2.5, -hw + 1, 4, wid - 2, 2);
        ctx.fill();
      } else if (isAmbulance) {
        // Tokyo Fire Dept red stripe along white ambulance body
        ctx.fillStyle = '#d93b3b';
        ctx.fillRect(-hl + 4, -hw, len - 10, 3.0);
        ctx.fillRect(-hl + 4, hw - 3.0, len - 10, 3.0);
      } else if (isFiretruck) {
        // White reflective stripe & silver pump panel on crimson firetruck
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(-hl + 6, -hw, len - 14, 2.6);
        ctx.fillRect(-hl + 6, hw - 2.6, len - 14, 2.6);
      } else if (isPolice) {
        ctx.fillStyle = '#dfe7f0';
        ctx.fillRect(-hl * 0.42, -hw, len * 0.48, wid);
      }
      // Front bumper & glowing headlights
      ctx.fillStyle = '#fff9db';
      ctx.fillRect(hl - 2.5, -hw + 3, 2.8, 5.5);
      ctx.fillRect(hl - 2.5, hw - 8.5, 2.8, 5.5);
      // Front dark radiator grille
      ctx.fillStyle = '#242936';
      ctx.fillRect(hl - 1.8, -hw + 9.5, 2, wid - 19);
      // Rear taillights
      ctx.fillStyle = '#c93c3c';
      ctx.fillRect(-hl - 0.3, -hw + 3, 2.5, 5.5);
      ctx.fillRect(-hl - 0.3, hw - 8.5, 2.5, 5.5);
    }

    roundRect(ctx, -hl, -hw, len, wid, isBoxVan ? 5 : 8);
    ctx.strokeStyle = 'rgba(22, 28, 48, 0.32)';
    ctx.lineWidth = 1;
    ctx.stroke();
  });

  // Layer 2: Upper Hood / Trunk Deck (sunlit top surface of hood & trunk!)
  const upperBodyLayer = makeLayer((ctx) => {
    const g = ctx.createLinearGradient(0, -hw, 0, hw);
    g.addColorStop(0, litCol);
    g.addColorStop(0.6, baseCol);
    g.addColorStop(1, darkCol);
    roundRect(ctx, -hl + 0.5, -hw + 0.5, len - 1, wid - 1, isBoxVan ? 5 : 8);
    ctx.fillStyle = g;
    ctx.fill();

    if (!destroyed) {
      ctx.save();
      roundRect(ctx, -hl + 0.5, -hw + 0.5, len - 1, wid - 1, isBoxVan ? 5 : 8);
      ctx.clip();
      if (isPolice && !isSwat) {
        ctx.fillStyle = '#f5f8fc';
        ctx.fillRect(-hl * 0.42, -hw, len * 0.48, wid);
      }
      if (typeKey === 'sports' || typeKey === 'muscle') {
        ctx.fillStyle = 'rgba(255, 252, 240, 0.85)';
        ctx.fillRect(-hl + 3, -3.5, len - 6, 2.2);
        ctx.fillRect(-hl + 3, 1.3, len - 6, 2.2);
      }
      ctx.restore();
    }
  });

  // Layer 3: Tapered Glass Cabin (creates true 3D sloped windshield & side windows!)
  const cabinX = isBoxVan ? -hl * 0.84 : -hl * 0.58;
  const cabinLen = isBoxVan ? len * 0.78 : len * 0.56;
  const cabinWid = wid - 5;

  const cabinLayer = makeLayer((ctx) => {
    const gg = ctx.createLinearGradient(cabinX, -cabinWid / 2, cabinX + cabinLen, cabinWid / 2);
    gg.addColorStop(0, '#85dfff');
    gg.addColorStop(0.5, '#3b95c4');
    gg.addColorStop(1, '#1e4b70');
    roundRect(ctx, cabinX, -cabinWid / 2, cabinLen, cabinWid, 4.5);
    ctx.fillStyle = destroyed ? '#2b303b' : isSwat ? '#283c57' : gg;
    ctx.fill();
    if (!destroyed && isSwat) {
      // Armored front visor windshield on SWAT van
      ctx.fillStyle = '#7cd4f8';
      roundRect(ctx, cabinX + cabinLen - 9, -cabinWid / 2 + 2, 8, cabinWid - 4, 2);
      ctx.fill();
    }
    // Side pillars
    ctx.fillStyle = isPolice && !isSwat ? '#f1f5f9' : sideCol;
    ctx.fillRect(cabinX + cabinLen * 0.45, -cabinWid / 2, 3, cabinWid);
  });

  // Layer 4: Sculpted Roof Cap (top-most surface with crisp gloss highlight!)
  const roofX = isBoxVan ? -hl * 0.82 : -hl * 0.44;
  const roofLen = isBoxVan ? len * 0.68 : len * 0.38;
  const roofWid = wid - 8.5;

  const roofLayer = makeLayer((ctx) => {
    const rg = ctx.createLinearGradient(0, -roofWid / 2, 0, roofWid / 2);
    rg.addColorStop(0, isSwat ? '#324b6e' : isPolice ? '#ffffff' : litCol);
    rg.addColorStop(1, isSwat ? '#1d2f47' : isPolice ? '#dce6f2' : baseCol);
    roundRect(ctx, roofX, -roofWid / 2, roofLen, roofWid, 4);
    ctx.fillStyle = destroyed ? '#3d424f' : rg;
    ctx.fill();

    if (!destroyed) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      roundRect(ctx, roofX + 3, -roofWid / 2 + 1.5, roofLen - 6, 3, 1.5);
      ctx.fill();

      if (typeKey === 'sports') {
        ctx.fillStyle = darkCol;
        roundRect(ctx, -hl + 1.5, -hw + 2, 4, wid - 4, 1.5);
        ctx.fill();
      }
      if (isTaxi) {
        roundRect(ctx, -4, -6, 8, 12, 2);
        ctx.fillStyle = '#fff3a1';
        ctx.fill();
      }
      if (isAmbulance) {
        // Red medical cross emblem on ambulance roof
        ctx.fillStyle = '#d93b3b';
        ctx.fillRect(-10, -2.5, 12, 5);
        ctx.fillRect(-6.5, -6, 5, 12);
      }
      if (isFiretruck) {
        // Silver extendable rooftop ladder rails & rungs
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(-hl + 6, -5.5, len - 18, 2.2);
        ctx.fillRect(-hl + 6, 3.3, len - 18, 2.2);
        for (let rx = -hl + 10; rx < hl - 14; rx += 6) {
          ctx.fillRect(rx, -4.5, 1.8, 9);
        }
      }
    }

    roundRect(ctx, roofX, -roofWid / 2, roofLen, roofWid, 4);
    ctx.strokeStyle = 'rgba(22, 28, 48, 0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();
  });

  const entry = {
    cw,
    ch,
    len,
    wid,
    totalHeight,
    tireLayer,
    lowerBodyLayer,
    upperBodyLayer,
    cabinLayer,
    roofLayer,
  };
  vehicleStackCache.set(key, entry);
  return entry;
}
