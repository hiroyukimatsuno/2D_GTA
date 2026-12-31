import { TILE, TILE_SIZE, WORLD_W, WORLD_H } from './constants.js';
import { createTreeSprites, getVehicleStack } from './sprites.js?v=7';
import { JR_VIADUCT_COL } from './maps/shinjuku_data.js';
import { WebGLFXOverlay } from './webgl_fx.js';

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

function drawTexturedParallelogram(ctx, img, pTL, pTR, pBL) {
  const iw = img.width;
  const ih = img.height;
  const ux = (pTR.x - pTL.x) / iw;
  const uy = (pTR.y - pTL.y) / iw;
  const vx = (pBL.x - pTL.x) / ih;
  const vy = (pBL.y - pTL.y) / ih;
  ctx.save();
  ctx.transform(ux, uy, vx, vy, pTL.x, pTL.y);
  ctx.drawImage(img, 0, 0);
  ctx.restore();
}

// Perspective-correct textured trapezoid wall (top edge slightly wider than bottom edge,
// just like a real 3D camera looking down from above — completely eliminates reverse-perspective!)
function drawPerspectiveWall(ctx, img, pTL, pTR, pBR, pBL, strips = 10) {
  const iw = img.width;
  const ih = img.height;
  const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

  for (let i = 0; i < strips; i++) {
    const t0 = i / strips;
    const t1 = (i + 1) / strips;
    const sy = t0 * ih;
    const sh = (t1 - t0) * ih;

    const tl = lerp(pTL, pBL, t0);
    const tr = lerp(pTR, pBR, t0);
    const bl = lerp(pTL, pBL, t1);

    const ux = (tr.x - tl.x) / iw;
    const uy = (tr.y - tl.y) / iw;
    const vx = (bl.x - tl.x) / sh;
    const vy = (bl.y - tl.y) / sh;

    ctx.save();
    ctx.transform(ux, uy, vx, vy, tl.x, tl.y);
    ctx.drawImage(img, 0, sy, iw, sh + 0.6, 0, 0, iw, sh + 0.6);
    ctx.restore();
  }
}

function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class Renderer {
  constructor(canvas, minimapCanvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.minimapCanvas = minimapCanvas;
    this.mctx = minimapCanvas.getContext('2d');
    this.webglFx = new WebGLFXOverlay(
      typeof document !== 'undefined' && document.getElementById ? document.getElementById('webgl-fx-canvas') : null
    );

    this.treeSprites = createTreeSprites();

    // Gentle BOTW-style drifting sunlit wind motes / fireflies
    this.windMotes = Array.from({ length: 28 }, () => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      vx: 14 + Math.random() * 18,
      vy: 6 + Math.random() * 10,
      size: 1.5 + Math.random() * 2.2,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.25 + Math.random() * 0.35,
    }));

    // Dynamic Shinjuku Rain streaks & street puddle ripples
    this.rainDrops = Array.from({ length: 90 }, () => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      len: 14 + Math.random() * 14,
      spd: 720 + Math.random() * 260,
      alpha: 0.22 + Math.random() * 0.26,
    }));
    this.puddleRipples = Array.from({ length: 26 }, (_, i) => ({
      ox: ((i * 197) % 900) - 450,
      oy: ((i * 313) % 720) - 360,
      phase: (i * 0.77) % (Math.PI * 2),
    }));

    this.camX = WORLD_W / 2;
    this.camY = WORLD_H / 2;
    this.camYaw = 0; // current smooth camera rotation (radians; 0 = North up, PI = 180° South up!)
    this.targetCamYaw = 0;
    this.zoom = 1.05;
    this.time = 0;

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
  }

  rotateCameraBy(deltaRad) {
    this.targetCamYaw += deltaRad;
  }

  // Transform world ground coordinate (wx, wy) into camera-space (x=right, y=down/depth)
  worldToCamGround(wx, wy) {
    const dx = wx - this.camX;
    const dy = wy - this.camY;
    const c = Math.cos(-this.camYaw);
    const s = Math.sin(-this.camYaw);
    return {
      x: dx * c - dy * s,
      y: dx * s + dy * c,
    };
  }

  // Full 3D oblique-perspective projection with horizontal parallax at ANY camera yaw!
  project3D(wx, wy, wz = 0) {
    const g = this.worldToCamGround(wx, wy);
    const shiftX = Math.max(-44, Math.min(44, g.x * 0.00145 * wz));
    return {
      x: g.x + shiftX,
      y: g.y - wz,
      depth: g.y,
    };
  }

  // Inverse ground projection for mouse aiming at ANY camera yaw!
  screenToWorld(sx, sy) {
    const gx = (sx - this.canvas.width / 2) / this.zoom;
    const gy = (sy - this.canvas.height / 2) / this.zoom;
    const c = Math.cos(this.camYaw);
    const s = Math.sin(this.camYaw);
    return {
      x: this.camX + gx * c - gy * s,
      y: this.camY + gx * s + gy * c,
    };
  }

  render(world, dt) {
    this.time += dt;
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;

    // If player is inside an enterable 3/4 building interior, delegate rendering cleanly!
    if (world.interiors && world.interiors.isInside) {
      world.interiors.render(ctx, w, h, this, world);
      this.drawMinimapInterior(world);
      return;
    }

    // Smooth camera position, yaw & speed-based zoom
    const targetX = world.player.x + (world.player.vehicle ? world.player.vehicle.vx * 0.22 : 0);
    const targetY = world.player.y + (world.player.vehicle ? world.player.vehicle.vy * 0.22 : 0);
    const followRate = 1 - Math.exp(-8 * dt);
    this.camX += (targetX - this.camX) * followRate;
    this.camY += (targetY - this.camY) * followRate;

    const yawDiff = normalizeAngle(this.targetCamYaw - this.camYaw);
    this.camYaw += yawDiff * (1 - Math.exp(-9 * dt));

    const spd = world.player.vehicle ? world.player.vehicle.speed : 0;
    const targetZoom = world.player.vehicle ? Math.max(0.82, 1.05 - (spd / 540) * 0.23) : 1.18;
    this.zoom += (targetZoom - this.zoom) * (1 - Math.exp(-4.5 * dt));

    const shakeX = world.shake > 0 ? (Math.random() - 0.5) * world.shake * 2 : 0;
    const shakeY = world.shake > 0 ? (Math.random() - 0.5) * world.shake * 2 : 0;

    ctx.fillStyle = '#5bb5cc';
    ctx.fillRect(0, 0, w, h);

    // Compute world-space culling radius (accounts for arbitrary 360° camera rotation!)
    const cullRad = Math.hypot(w / 2, h / 2) / this.zoom + 320;
    const inView = (x, y) => Math.abs(x - this.camX) < cullRad && Math.abs(y - this.camY) < cullRad;

    ctx.save();
    ctx.translate(w / 2 + shakeX, h / 2 + shakeY);
    ctx.scale(this.zoom, this.zoom);

    // =========================================================================
    // PASS 1: FLAT GROUND LAYER (rotated smoothly by -camYaw around camX, camY)
    // =========================================================================
    ctx.save();
    ctx.rotate(-this.camYaw);
    ctx.translate(-this.camX, -this.camY);

    const sx = Math.max(0, Math.floor(this.camX - cullRad));
    const sy = Math.max(0, Math.floor(this.camY - cullRad));
    const sw = Math.min(WORLD_W - sx, Math.ceil(cullRad * 2));
    const sh = Math.min(WORLD_H - sy, Math.ceil(cullRad * 2));
    if (sw > 0 && sh > 0) {
      // Draw only the 1024px ground chunks that intersect the visible rect
      for (const ch of world.city.groundChunks) {
        const cw = ch.canvas.width;
        const chh = ch.canvas.height;
        if (ch.x + cw < sx || ch.x > sx + sw || ch.y + chh < sy || ch.y > sy + sh) continue;
        ctx.drawImage(ch.canvas, ch.x, ch.y);
      }
    }

    // Building ground shadows
    for (const b of world.city.buildings) {
      if (!inView(b.x + b.w / 2, b.y + b.h / 2) || !b.sprite) continue;
      ctx.drawImage(b.sprite.shadowCanvas, b.x, b.y);
    }

    // Skid marks & scorch craters
    for (const s of world.skids) {
      if (!inView(s.x, s.y)) continue;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      ctx.fillStyle = `rgba(38, 42, 58, ${s.alpha * 0.35})`;
      ctx.fillRect(-5, -2, 10, 4);
      ctx.restore();
    }

    for (const sc of world.scorches) {
      if (!inView(sc.x, sc.y)) continue;
      const grad = ctx.createRadialGradient(sc.x, sc.y, 4, sc.x, sc.y, sc.r);
      grad.addColorStop(0, 'rgba(34, 34, 46, 0.55)');
      grad.addColorStop(1, 'rgba(34, 34, 46, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(sc.x, sc.y, sc.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ground markers: wet rain reflections, doorways, train stations, roadblocks, safehouse garage, payphones, services
    if (world.weather === 'rain') {
      this.drawWetStreetReflections(ctx, world, inView);
    }
    this.drawDoorways(ctx, world);
    this.drawTrainStations(ctx, world);
    this.drawRoadblockMarkers(ctx, world);
    this.drawSafehouseGarageBay(ctx, world);
    this.drawPayphones(ctx, world);
    this.drawServiceZones(ctx, world);
    this.drawMissionZone(ctx, world);

    for (const npc of world.npcs) {
      if (npc.state !== 'dead' || !inView(npc.x, npc.y)) continue;
      this.drawDeadNPC(ctx, npc);
    }

    if (!world.player.vehicle && !world.player.dead && world.started) {
      this.drawPlayerAimGuide(ctx, world);
    }

    ctx.restore(); // back to camera-space (x=right, y=down)

    // =========================================================================
    // PASS 2: DEPTH-SORTED 3D DIORAMA LAYER (in camera-space, sorted by depth!)
    // =========================================================================
    const renderList = [];

    for (const b of world.city.buildings) {
      if (!inView(b.x + b.w / 2, b.y + b.h / 2) || !b.sprite) continue;
      const g0 = this.worldToCamGround(b.x, b.y);
      const g1 = this.worldToCamGround(b.x + b.w, b.y);
      const g2 = this.worldToCamGround(b.x + b.w, b.y + b.h);
      const g3 = this.worldToCamGround(b.x, b.y + b.h);
      const maxDepth = Math.max(g0.y, g1.y, g2.y, g3.y);
      renderList.push({ sortY: maxDepth - 4, kind: 'building', obj: b });
    }

    for (const t of world.city.trees) {
      if (!inView(t.x, t.y)) continue;
      const g = this.worldToCamGround(t.x, t.y);
      renderList.push({ sortY: g.y, kind: 'tree', obj: t, camPt: g });
    }

    for (const sp of world.city.streetProps) {
      if (!inView(sp.x, sp.y)) continue;
      const g = this.worldToCamGround(sp.x, sp.y);
      renderList.push({ sortY: g.y, kind: 'prop', obj: sp, camPt: g });
    }

    for (const lm of world.city.landmarks) {
      if (!inView(lm.x, lm.y)) continue;
      const g = this.worldToCamGround(lm.x, lm.y);
      renderList.push({ sortY: g.y + (lm.type === 'godzilla' ? 35 : 14), kind: 'landmark', obj: lm });
    }

    // Working 3D Traffic Signal Poles at Major Shinjuku Intersections
    for (const tl of world.city.trafficLights) {
      if (!inView(tl.x, tl.y)) continue;
      const poleX = tl.x - 44;
      const poleY = tl.y - 44;
      const g = this.worldToCamGround(poleX, poleY);
      renderList.push({ sortY: g.y + 10, kind: 'traffic_light', obj: tl, poleX, poleY });
    }

    // Elevated JR Yamanote Line Viaduct & Shinjuku O-Guard Green Steel Girder Overpasses!
    const viaductX = (JR_VIADUCT_COL + 0.5) * TILE_SIZE;
    if (Math.abs(viaductX - this.camX) < cullRad + 160) {
      for (let r = 2; r < world.city.rows - 2; r++) {
        const segY = (r + 0.5) * TILE_SIZE;
        if (!inView(viaductX, segY)) continue;
        const isUnderpass = world.city.underpassRows.has(r);
        const g = this.worldToCamGround(viaductX, segY);
        // Underpass girder spans at z=36..44 sort above cars driving underneath (car sortY = g.y + 8)
        renderList.push({
          sortY: g.y + (isUnderpass ? 46 : 16),
          kind: 'viaduct_seg',
          obj: { x: viaductX, y: segY, r, isUnderpass },
        });
      }

      // Moving 5-Car JR Yamanote Line Train gliding along the elevated viaduct at z=43..57!
      const train = world.city.train;
      for (let ci = 0; ci < train.cars; ci++) {
        const carY = train.y - ci * 72;
        if (!inView(train.x, carY)) continue;
        const g = this.worldToCamGround(train.x, carY);
        renderList.push({
          sortY: g.y + 62,
          kind: 'train_car',
          obj: { x: train.x, y: carY, isLead: ci === 0, isTail: ci === train.cars - 1 },
        });
      }
    }

    for (const pk of world.pickups) {
      if (!inView(pk.x, pk.y)) continue;
      const g = this.worldToCamGround(pk.x, pk.y);
      renderList.push({ sortY: g.y, kind: 'pickup', obj: pk, camPt: g });
    }

    for (const v of world.vehicles) {
      if (!inView(v.x, v.y)) continue;
      const g = this.worldToCamGround(v.x, v.y);
      // Airborne helicopters sort above buildings so they visibly soar over rooftops!
      const altBias = v.isHeli && v.altitude > 18 ? 10000 : 8;
      renderList.push({ sortY: g.y + altBias, kind: 'vehicle', obj: v });
    }

    for (const npc of world.npcs) {
      if (npc.state === 'dead' || !inView(npc.x, npc.y)) continue;
      const g = this.worldToCamGround(npc.x, npc.y);
      renderList.push({ sortY: g.y, kind: 'npc', obj: npc, camPt: g });
    }

    if (!world.player.vehicle && !world.player.dead) {
      const g = this.worldToCamGround(world.player.x, world.player.y);
      renderList.push({ sortY: g.y, kind: 'player', obj: world.player, camPt: g });
    }

    renderList.sort((a, b) => a.sortY - b.sortY);

    for (const item of renderList) {
      if (item.kind === 'building') {
        this.drawBuilding3D(ctx, item.obj, world.player, world.timeOfDay);
      } else if (item.kind === 'landmark') {
        this.drawLandmark3D(ctx, item.obj, world.timeOfDay);
      } else if (item.kind === 'traffic_light') {
        this.drawTrafficLight3D(ctx, item.obj, item.poleX, item.poleY, world.timeOfDay);
      } else if (item.kind === 'viaduct_seg') {
        this.drawViaductSegment3D(ctx, item.obj);
      } else if (item.kind === 'train_car') {
        this.drawYamanoteTrainCar3D(ctx, item.obj, world.timeOfDay);
      } else if (item.kind === 'tree') {
        this.drawTree(ctx, item.obj, item.camPt);
      } else if (item.kind === 'prop') {
        this.drawStandingProp(ctx, item.obj, item.camPt, world.timeOfDay);
      } else if (item.kind === 'pickup') {
        this.drawPickup(ctx, item.obj, item.camPt);
      } else if (item.kind === 'vehicle') {
        this.drawVehicle(ctx, item.obj, world.timeOfDay);
      } else if (item.kind === 'npc') {
        const n = item.obj;
        this.drawCharacter34(
          ctx,
          item.camPt.x,
          item.camPt.y,
          n.angle - this.camYaw,
          n.shirtColor,
          n.skinColor,
          n.walkAnim,
          n.role,
          'pistol',
          0,
          n
        );
      } else if (item.kind === 'player') {
        const p = item.obj;
        this.drawCharacter34(
          ctx,
          item.camPt.x,
          item.camPt.y,
          p.angle - this.camYaw,
          '#3b82b8',
          '#f5cfa0',
          p.walkAnim,
          'player',
          p.weapon.id,
          p.muzzleFlash
        );
      }
    }

    // Projectiles (projected at z=12 gun height!)
    for (const p of world.projectiles) {
      const a = this.project3D(p.prevX, p.prevY, 12);
      const b = this.project3D(p.x, p.y, 12);
      ctx.strokeStyle = 'rgba(255, 232, 140, 0.45)';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      ctx.strokeStyle = '#fffef2';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    // Particles & Floating Text (projected into camera-space)
    this.drawParticles(ctx, world.particles);

    ctx.font = '700 14px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    for (const ft of world.floatingTexts) {
      const pt = this.project3D(ft.x, ft.y, 26);
      ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
      ctx.fillStyle = 'rgba(22, 28, 44, 0.72)';
      ctx.fillText(ft.text, pt.x + 1, pt.y + 1.5);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, pt.x, pt.y);
    }
    ctx.globalAlpha = 1;

    // Objective arrow orbiting player (Mission -> Turf War -> GPS Waypoint -> First-Play Guide!)
    const obj =
      world.missions.getObjectivePos() ||
      (world.turf && world.turf.getObjectivePos()) ||
      (world.waypoint ? { x: world.waypoint.x, y: world.waypoint.y, color: '#38bdf8' } : null) ||
      (world.onboarding && world.onboarding.getGuideTarget());
    if (obj && !world.player.dead) {
      const pCam = this.worldToCamGround(world.player.x, world.player.y);
      const tCam = this.worldToCamGround(obj.x, obj.y);
      this.drawObjectiveArrow(ctx, pCam.x, pCam.y, tCam.x, tCam.y, obj.color);
    }

    // In-World Floating [E] Action Callout directly over the nearest interactable target!
    if (world.started && !world.player.dead && !world.ridingTrain) {
      this.drawWorldInteractCallout(ctx, world);
    }

    // Pulsing cyan ground beacon for custom GPS Waypoint Pin
    if (world.waypoint && inView(world.waypoint.x, world.waypoint.y)) {
      const wp = this.worldToCamGround(world.waypoint.x, world.waypoint.y);
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 6);
      ctx.strokeStyle = `rgba(56, 189, 248, ${0.65 + pulse * 0.35})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(wp.x, wp.y, 18 + pulse * 7, 10 + pulse * 4, 0, 0, Math.PI * 2);
      ctx.stroke();
      const pinTop = this.project3D(world.waypoint.x, world.waypoint.y, 38 + pulse * 6);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.7)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(wp.x, wp.y);
      ctx.lineTo(pinTop.x, pinTop.y);
      ctx.stroke();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(pinTop.x, pinTop.y, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fffef7';
      ctx.beginPath();
      ctx.arc(pinTop.x, pinTop.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    // Gentle BOTW dynamic Day / Sunset / Night lighting + Shinjuku rain + wind motes
    this.drawAtmosphere(ctx, w, h, dt, world.timeOfDay, world.weather);

    // Hardware-accelerated WebGL GPU Dynamic Lighting, Bloom & Wet-Street Specular Shimmer
    if (this.webglFx) this.webglFx.render(world, this);

    // Rotating Minimap with North compass
    this.drawMinimap(world);
  }

  // True 4-Sided 3D Building Renderer with genuine top-wider-than-bottom 3D perspective
  // (roof is slightly closer to the camera than the ground, eliminating reverse-perspective!)
  // and upright 3/4 rooftop props that stay right-side-up even at 180° camera flip!
  drawBuilding3D(ctx, b, player, timeOfDay = 12) {
    const sp = b.sprite;
    const H = sp.facadeH;

    const G0 = this.worldToCamGround(b.x, b.y);
    const G1 = this.worldToCamGround(b.x + b.w, b.y);
    const G2 = this.worldToCamGround(b.x + b.w, b.y + b.h);
    const G3 = this.worldToCamGround(b.x, b.y + b.h);

    const centerCam = this.worldToCamGround(b.x + b.w / 2, b.y + b.h / 2);
    const shiftX = Math.max(-38, Math.min(38, centerCam.x * 0.00145 * H));
    // Natural 3D perspective: roof is slightly closer to camera -> ~5% wider than ground base!
    const roofScale = 1 + Math.min(H, 110) * 0.00072;
    const projectRoofCorner = (g) => ({
      x: centerCam.x + shiftX + (g.x - centerCam.x) * roofScale,
      y: centerCam.y - H + (g.y - centerCam.y) * roofScale,
    });

    const R0 = projectRoofCorner(G0);
    const R1 = projectRoofCorner(G1);
    const R2 = projectRoofCorner(G2);
    const R3 = projectRoofCorner(G3);

    const pCam = this.worldToCamGround(player.x, player.y);
    const minRx = Math.min(R0.x, R1.x, R2.x, R3.x);
    const maxRx = Math.max(R0.x, R1.x, R2.x, R3.x);
    const minRy = Math.min(R0.y, R1.y, R2.y, R3.y);
    const maxGy = Math.max(G0.y, G1.y, G2.y, G3.y);
    const occluded =
      pCam.x > minRx - 8 &&
      pCam.x < maxRx + 8 &&
      pCam.y < maxGy - 4 &&
      pCam.y > minRy - 8;

    ctx.save();
    if (occluded) ctx.globalAlpha = 0.52;

    // All 4 outward-facing vertical walls: [RoofLeft, RoofRight, GroundRight, GroundLeft, texture]
    const walls = [
      { ra: R3, rb: R2, gb: G2, ga: G3, img: sp.frontFacade }, // South (Front storefront)
      { ra: R2, rb: R1, gb: G1, ga: G2, img: sp.sideFacade }, // East side
      { ra: R1, rb: R0, gb: G0, ga: G1, img: sp.backFacade }, // North (Back alley facade!)
      { ra: R0, rb: R3, gb: G3, ga: G0, img: sp.sideFacade }, // West side
    ];

    for (const w of walls) {
      const area = (w.rb.x - w.ra.x) * (w.ga.y - w.ra.y) - (w.rb.y - w.ra.y) * (w.ga.x - w.ra.x);
      if (area > 4) {
        drawPerspectiveWall(ctx, w.img, w.ra, w.rb, w.gb, w.ga, 8);
      }
    }

    // Draw rotated 3D rooftop cleanly aligned to R0, R1, R3
    drawTexturedParallelogram(ctx, sp.roofCanvas, R0, R1, R3);

    // Draw upright 3/4 rooftop props (always right-side-up at ANY camera yaw including 180°!)
    const roofPt = (u, v) => ({
      x: R0.x + (R1.x - R0.x) * u + (R3.x - R0.x) * v,
      y: R0.y + (R1.y - R0.y) * u + (R3.y - R0.y) * v,
    });

    if (b.palette.roofStyle === 'pitched') {
      const ch = roofPt(0.26, 0.34);
      ctx.fillStyle = 'rgba(24, 30, 56, 0.25)';
      ctx.fillRect(ch.x - 4, ch.y, 15, 9);
      ctx.fillStyle = b.palette.wallShade;
      ctx.fillRect(ch.x - 6, ch.y - 8, 12, 11);
      ctx.fillStyle = b.palette.trim;
      ctx.fillRect(ch.x - 7, ch.y - 11, 14, 4);
      ctx.fillStyle = '#333a4f';
      ctx.fillRect(ch.x - 4, ch.y - 10, 8, 2.5);
    } else if (!b.hasHelipad) {
      if (b.hasWaterTower && b.w >= 120) {
        const wt = roofPt(0.84, 0.28);
        ctx.fillStyle = 'rgba(24, 32, 60, 0.24)';
        ctx.beginPath();
        ctx.ellipse(wt.x + 4, wt.y + 3, 11, 5.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#6e472b';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(wt.x - 6, wt.y + 2);
        ctx.lineTo(wt.x - 4, wt.y - 7);
        ctx.moveTo(wt.x + 6, wt.y + 2);
        ctx.lineTo(wt.x + 4, wt.y - 7);
        ctx.stroke();
        ctx.fillStyle = '#bf7e45';
        roundRect(ctx, wt.x - 9, wt.y - 18, 18, 13, 3);
        ctx.fill();
        ctx.fillStyle = '#8c5630';
        ctx.beginPath();
        ctx.moveTo(wt.x - 11, wt.y - 17);
        ctx.lineTo(wt.x, wt.y - 24);
        ctx.lineTo(wt.x + 11, wt.y - 17);
        ctx.closePath();
        ctx.fill();
      }
      if (b.hasGarden && b.w >= 120) {
        const gp = roofPt(0.22, 0.25);
        ctx.fillStyle = '#996033';
        roundRect(ctx, gp.x - 16, gp.y - 4, 32, 10, 2);
        ctx.fill();
        for (const [bx, by, br] of [[-9, -5, 5.5], [0, -7, 6.5], [9, -5, 5.5]]) {
          ctx.fillStyle = '#2d9949';
          ctx.beginPath();
          ctx.arc(gp.x + bx, gp.y + by, br, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#6be075';
          ctx.beginPath();
          ctx.arc(gp.x + bx - 1.5, gp.y + by - 2, br * 0.55, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Soft additive neon signboard bloom at Sunset & Night on visible front storefronts!
    const isDark = timeOfDay >= 17.0 || timeOfDay < 6.5;
    if (isDark && b.sign && b.accentColor && !occluded) {
      const frontMidX = (R3.x + R2.x) * 0.5;
      const frontMidY = (R3.y + R2.y) * 0.5 + 12;
      const bloomR = Math.min(82, b.w * 0.48);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.24;
      const ng = ctx.createRadialGradient(frontMidX, frontMidY, 4, frontMidX, frontMidY, bloomR);
      ng.addColorStop(0, b.accentColor);
      ng.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = ng;
      ctx.beginPath();
      ctx.arc(frontMidX, frontMidY, bloomR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  drawTree(ctx, tree, camPt) {
    const sp = this.treeSprites[tree.variant % this.treeSprites.length];
    const dw = sp.w * tree.scale;
    const dh = sp.h * tree.scale;
    const sway = Math.sin(this.time * 1.8 + tree.x * 0.02 + tree.y * 0.01) * 1.1;
    ctx.drawImage(sp.canvas, camPt.x - sp.anchorX * tree.scale + sway, camPt.y - sp.anchorY * tree.scale, dw, dh);
  }

  drawStandingProp(ctx, sp, camPt, timeOfDay = 12) {
    if (sp.type === 'bench') {
      ctx.save();
      ctx.translate(camPt.x, camPt.y);
      if (sp.broken) {
        // Splintered wooden bench slats lying scattered on pavement
        ctx.rotate((sp.fallAngle || 0.4) - this.camYaw);
        ctx.fillStyle = '#8c5a34';
        ctx.fillRect(-14, -3, 12, 3.5);
        ctx.fillStyle = '#c48652';
        ctx.fillRect(2, -1, 13, 3.5);
        ctx.fillRect(-6, 3, 11, 3);
      } else {
        ctx.fillStyle = 'rgba(28, 36, 62, 0.22)';
        ctx.fillRect(-13, 0, 28, 7);
        ctx.fillStyle = '#8c5a34';
        ctx.fillRect(-13, -10, 26, 5);
        ctx.fillStyle = '#c48652';
        ctx.fillRect(-14, -5, 28, 5);
        ctx.fillStyle = '#5c3c24';
        ctx.fillRect(-12, 0, 3, 4);
        ctx.fillRect(9, 0, 3, 4);
      }
      ctx.restore();
      return;
    }

    if (sp.type === 'hydrant') {
      if (sp.broken) {
        // Smashed hydrant base + tall animated 3D water geyser!
        ctx.fillStyle = '#6e2824';
        ctx.beginPath();
        ctx.ellipse(camPt.x, camPt.y, 5, 3, 0, 0, Math.PI * 2);
        ctx.fill();
        if (sp.geyserTimer > 0) {
          const h = 38 + Math.sin(this.time * 18 + sp.x) * 7;
          const wg = ctx.createLinearGradient(camPt.x, camPt.y, camPt.x, camPt.y - h);
          wg.addColorStop(0, 'rgba(147, 224, 255, 0.85)');
          wg.addColorStop(0.7, 'rgba(224, 248, 255, 0.72)');
          wg.addColorStop(1, 'rgba(255, 255, 255, 0)');
          ctx.fillStyle = wg;
          ctx.beginPath();
          ctx.moveTo(camPt.x - 3, camPt.y);
          ctx.lineTo(camPt.x - 10, camPt.y - h);
          ctx.lineTo(camPt.x + 10, camPt.y - h);
          ctx.lineTo(camPt.x + 3, camPt.y);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = 'rgba(224, 248, 255, 0.75)';
          ctx.beginPath();
          ctx.ellipse(camPt.x, camPt.y - h + 4, 11, 5, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        return;
      }

      ctx.fillStyle = 'rgba(26, 36, 62, 0.25)';
      ctx.beginPath();
      ctx.ellipse(camPt.x + 2, camPt.y + 1, 5, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#c44b43';
      roundRect(ctx, camPt.x - 3.5, camPt.y - 10, 7, 10, 2);
      ctx.fill();
      ctx.fillStyle = '#e0685f';
      ctx.fillRect(camPt.x - 2.5, camPt.y - 9, 2.5, 8);
      ctx.fillStyle = '#f2d272';
      ctx.beginPath();
      ctx.arc(camPt.x, camPt.y - 10, 3.2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    if (sp.type === 'lamp') {
      if (sp.broken) {
        // Knocked-down streetlamp pole lying flat on the asphalt
        ctx.save();
        ctx.translate(camPt.x, camPt.y);
        ctx.rotate((sp.fallAngle || 0.7) - this.camYaw);
        ctx.strokeStyle = '#475469';
        ctx.lineWidth = 3.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(26, 0);
        ctx.stroke();
        ctx.fillStyle = '#384354';
        ctx.beginPath();
        ctx.arc(27, 0, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        return;
      }
      const isDark = timeOfDay >= 17.2 || timeOfDay < 6.5;
      const top = this.project3D(sp.x, sp.y, 28);

      ctx.fillStyle = 'rgba(26, 36, 62, 0.22)';
      ctx.beginPath();
      ctx.ellipse(camPt.x + 6, camPt.y + 2, 10, 3.5, 0.15, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#475469';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(camPt.x, camPt.y);
      ctx.lineTo(top.x, top.y + 2);
      ctx.stroke();

      roundRect(ctx, camPt.x - 4, camPt.y - 4, 8, 5, 2);
      ctx.fillStyle = '#384354';
      ctx.fill();

      const glowR = isDark ? 68 : 34;
      const glowA = isDark ? 0.45 : 0.16;
      const glow = ctx.createRadialGradient(top.x, top.y, 2, top.x, top.y, glowR);
      glow.addColorStop(0, `rgba(255, 232, 155, ${glowA})`);
      glow.addColorStop(1, 'rgba(255, 232, 155, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(top.x, top.y, glowR, 0, Math.PI * 2);
      ctx.fill();

      // Warm glass lantern housing (or red Japanese chochin lantern in Kabukicho/Golden Gai!)
      if (sp.lantern) {
        ctx.fillStyle = isDark ? '#ff6b5c' : '#d94c44';
        ctx.beginPath();
        ctx.ellipse(top.x, top.y, 4.8, 6.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = isDark ? '#fff3bf' : '#ffd8a8';
        ctx.beginPath();
        ctx.ellipse(top.x, top.y, 2.4, 3.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#242938';
        ctx.fillRect(top.x - 3, top.y - 6.5, 6, 1.8);
        ctx.fillRect(top.x - 3, top.y + 5, 6, 1.8);
      } else {
        ctx.fillStyle = isDark ? '#fff9d6' : '#f7eab8';
        roundRect(ctx, top.x - 4, top.y - 4, 8, 7, 2);
        ctx.fill();
        ctx.fillStyle = '#384354';
        ctx.beginPath();
        ctx.moveTo(top.x - 6, top.y - 3);
        ctx.lineTo(top.x, top.y - 8);
        ctx.lineTo(top.x + 6, top.y - 3);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  // Iconic 3D Shinjuku Kabukicho Landmarks: 「歌舞伎町一番街」 Red Arch, Hanazono Torii Gate, TOHO Godzilla Head!
  drawLandmark3D(ctx, lm, timeOfDay = 12) {
    const isDark = timeOfDay >= 17 || timeOfDay < 6.5;

    if (lm.type === 'arch') {
      const halfW = lm.width / 2;
      const bL = this.project3D(lm.x - halfW, lm.y, 0);
      const bR = this.project3D(lm.x + halfW, lm.y, 0);
      const tL = this.project3D(lm.x - halfW, lm.y, 56);
      const tR = this.project3D(lm.x + halfW, lm.y, 56);
      const topL = this.project3D(lm.x - halfW, lm.y, 74);
      const topR = this.project3D(lm.x + halfW, lm.y, 74);

      // Pillars
      ctx.strokeStyle = '#c93832';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bL.x, bL.y);
      ctx.lineTo(topL.x, topL.y);
      ctx.moveTo(bR.x, bR.y);
      ctx.lineTo(topR.x, topR.y);
      ctx.stroke();

      // Overhead glowing red neon arch signboard spanning the street!
      ctx.beginPath();
      ctx.moveTo(topL.x, topL.y);
      ctx.lineTo(topR.x, topR.y);
      ctx.lineTo(tR.x, tR.y);
      ctx.lineTo(tL.x, tL.y);
      ctx.closePath();
      ctx.fillStyle = isDark ? '#e64239' : '#cc3b33';
      ctx.fill();
      ctx.strokeStyle = '#fff5d6';
      ctx.lineWidth = 2;
      ctx.stroke();

      if (isDark) {
        const cx = (tL.x + tR.x) / 2;
        const cy = (topL.y + tR.y) / 2;
        const glow = ctx.createRadialGradient(cx, cy, 8, cx, cy, 78);
        glow.addColorStop(0, 'rgba(255, 92, 82, 0.34)');
        glow.addColorStop(1, 'rgba(255, 92, 82, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(cx, cy, 78, 0, Math.PI * 2);
        ctx.fill();
      }

      // Bold white Japanese lettering 「歌舞伎町一番街」 aligned along the arch beam
      const mx = (topL.x + topR.x + tL.x + tR.x) / 4;
      const my = (topL.y + topR.y + tL.y + tR.y) / 4;
      const ang = Math.atan2(topR.y - topL.y, topR.x - topL.x);
      ctx.save();
      ctx.translate(mx, my);
      ctx.rotate(ang);
      ctx.fillStyle = '#fffef7';
      ctx.font = '900 13px "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(lm.text || '歌舞伎町一番街', 0, 5);
      ctx.restore();
      return;
    }

    if (lm.type === 'torii') {
      const halfW = lm.width / 2;
      const bL = this.project3D(lm.x - halfW, lm.y, 0);
      const bR = this.project3D(lm.x + halfW, lm.y, 0);
      const mL = this.project3D(lm.x - halfW - 6, lm.y, 38);
      const mR = this.project3D(lm.x + halfW + 6, lm.y, 38);
      const tL = this.project3D(lm.x - halfW - 10, lm.y, 48);
      const tR = this.project3D(lm.x + halfW + 10, lm.y, 48);

      // Vermilion Torii pillars
      ctx.strokeStyle = '#cf3f32';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bL.x, bL.y);
      ctx.lineTo(tL.x + 8, tL.y + 4);
      ctx.moveTo(bR.x, bR.y);
      ctx.lineTo(tR.x - 8, tR.y + 4);
      // Nuki crossbeam
      ctx.moveTo(mL.x, mL.y);
      ctx.lineTo(mR.x, mR.y);
      ctx.stroke();

      // Top Kasagi beam (vermilion + dark slate cap)
      ctx.strokeStyle = '#cf3f32';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(tL.x, tL.y);
      ctx.lineTo(tR.x, tR.y);
      ctx.stroke();
      ctx.strokeStyle = '#2c3240';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(tL.x - 2, tL.y - 3);
      ctx.lineTo(tR.x + 2, tR.y - 3);
      ctx.stroke();
      return;
    }

    if (lm.type === 'godzilla') {
      // Iconic TOHO Cinemas kaiju head peering over the terrace!
      const pt = this.project3D(lm.x, lm.y, lm.z);
      ctx.save();
      ctx.translate(pt.x, pt.y);

      // Dorsal fins behind head
      ctx.fillStyle = isDark ? '#74d6ff' : '#5c6b7a';
      ctx.beginPath();
      ctx.moveTo(-12, -16);
      ctx.lineTo(-4, -29);
      ctx.lineTo(4, -18);
      ctx.lineTo(12, -26);
      ctx.lineTo(16, -12);
      ctx.closePath();
      ctx.fill();

      // Sculpted dark charcoal-slate kaiju head
      ctx.fillStyle = '#363f4a';
      roundRect(ctx, -18, -16, 36, 26, 8);
      ctx.fill();
      ctx.fillStyle = '#4a5563';
      roundRect(ctx, -14, -14, 28, 12, 5);
      ctx.fill();

      // Snout & white teeth row
      ctx.fillStyle = '#252c36';
      roundRect(ctx, -12, 2, 24, 9, 3);
      ctx.fill();
      ctx.fillStyle = '#f8f6ee';
      for (let tx = -9; tx <= 7; tx += 4) {
        ctx.fillRect(tx, 3, 2, 3);
      }

      // Glowing amber eyes!
      ctx.fillStyle = isDark ? '#ffda55' : '#f2b84b';
      ctx.beginPath();
      ctx.arc(-7, -5, 2.6, 0, Math.PI * 2);
      ctx.arc(7, -5, 2.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  // Standing 3D Shinjuku Traffic Signal Pole + Overhead Cantilever Arm with Live NS/EW Lamps!
  drawTrafficLight3D(ctx, tl, poleX, poleY, timeOfDay = 12) {
    const base = this.project3D(poleX, poleY, 0);
    const armRoot = this.project3D(poleX, poleY, 34);
    const armTipNS = this.project3D(poleX + 26, poleY + 6, 34);
    const armTipEW = this.project3D(poleX + 6, poleY + 26, 34);
    const isDark = timeOfDay >= 17 || timeOfDay < 6.5;

    // Ground shadow
    ctx.fillStyle = 'rgba(24, 32, 56, 0.25)';
    ctx.beginPath();
    ctx.ellipse(base.x + 4, base.y + 2, 8, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Steel pole & overhead signal arms
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(armRoot.x, armRoot.y);
    ctx.lineWidth = 3;
    ctx.lineTo(armTipNS.x, armTipNS.y);
    ctx.moveTo(armRoot.x, armRoot.y + 3);
    ctx.lineTo(armTipEW.x, armTipEW.y);
    ctx.stroke();

    const drawHead = (pt, state) => {
      const col = state === 'green' ? '#4ade80' : state === 'yellow' ? '#facc15' : '#ff6b6b';
      const glowR = isDark ? 24 : 15;
      const g = ctx.createRadialGradient(pt.x, pt.y, 1, pt.x, pt.y, glowR);
      g.addColorStop(0, state === 'green' ? 'rgba(74, 222, 128, 0.5)' : state === 'yellow' ? 'rgba(250, 204, 21, 0.5)' : 'rgba(255, 107, 107, 0.5)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, glowR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#1e293b';
      roundRect(ctx, pt.x - 8, pt.y - 4, 16, 8, 3);
      ctx.fill();
      const idx = state === 'green' ? -4.5 : state === 'yellow' ? 0 : 4.5;
      ctx.fillStyle = '#334155';
      for (const lx of [-4.5, 0, 4.5]) {
        ctx.beginPath();
        ctx.arc(pt.x + lx, pt.y, 2.0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(pt.x + idx, pt.y, 2.4, 0, Math.PI * 2);
      ctx.fill();
    };

    drawHead(armTipNS, tl.nsState);
    drawHead(armTipEW, tl.ewState);
  }

  // Elevated JR Yamanote Line Concrete Viaduct & Iconic Green Steel Shinjuku O-Guard Bridge!
  drawViaductSegment3D(ctx, seg) {
    const hw = 27;
    const hh = TILE_SIZE * 0.52;
    const zLow = 34;
    const zDeck = 42;

    // 1. Concrete support pillars on non-underpass rows (underpasses stay wide open for cars to drive beneath!)
    if (!seg.isUnderpass) {
      for (const px of [seg.x - 19, seg.x + 19]) {
        const b = this.project3D(px, seg.y, 0);
        const t = this.project3D(px, seg.y, zLow);
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 8;
        ctx.lineCap = 'butt';
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(t.x, t.y);
        ctx.stroke();
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(b.x - 1.5, b.y);
        ctx.lineTo(t.x - 1.5, t.y);
        ctx.stroke();
      }
    } else {
      // Soft bridge shadow cast onto the O-Guard asphalt road underneath!
      const s0 = this.worldToCamGround(seg.x - hw, seg.y - hh);
      const s1 = this.worldToCamGround(seg.x + hw, seg.y - hh);
      const s2 = this.worldToCamGround(seg.x + hw, seg.y + hh);
      const s3 = this.worldToCamGround(seg.x - hw, seg.y + hh);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
      ctx.beginPath();
      ctx.moveTo(s0.x, s0.y);
      ctx.lineTo(s1.x, s1.y);
      ctx.lineTo(s2.x, s2.y);
      ctx.lineTo(s3.x, s3.y);
      ctx.closePath();
      ctx.fill();
    }

    // 2. Elevated Girder / Concrete Side Walls (z = 34..42)
    // Shinjuku O-Guard is famous for its green steel plate girder bridge over Yasukuni-dori!
    const sideCol = seg.isUnderpass ? '#3d7a64' : '#94a3b8';
    const sideTrim = seg.isUnderpass ? '#59a388' : '#e2e8f0';

    const L0 = this.project3D(seg.x - hw, seg.y - hh, zDeck);
    const R0 = this.project3D(seg.x + hw, seg.y - hh, zDeck);
    const R1 = this.project3D(seg.x + hw, seg.y + hh, zDeck);
    const L1 = this.project3D(seg.x - hw, seg.y + hh, zDeck);

    const bL0 = this.project3D(seg.x - hw, seg.y - hh, zLow);
    const bR0 = this.project3D(seg.x + hw, seg.y - hh, zLow);
    const bR1 = this.project3D(seg.x + hw, seg.y + hh, zLow);
    const bL1 = this.project3D(seg.x - hw, seg.y + hh, zLow);

    const drawQuad = (a, b, c, d, fill) => {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(c.x, c.y);
      ctx.lineTo(d.x, d.y);
      ctx.closePath();
      ctx.fill();
    };

    // Visible outer girder faces
    drawQuad(L1, R1, bR1, bL1, sideCol);
    drawQuad(R0, R1, bR1, bR0, sideCol);
    drawQuad(L0, L1, bL1, bL0, sideCol);

    // 3. Elevated Railway Track Bed & Twin Steel Rails at z = zDeck
    drawQuad(L0, R0, R1, L1, '#64748b');
    const tL0 = this.project3D(seg.x - 14, seg.y - hh, zDeck + 0.5);
    const tR0 = this.project3D(seg.x + 14, seg.y - hh, zDeck + 0.5);
    const tR1 = this.project3D(seg.x + 14, seg.y + hh, zDeck + 0.5);
    const tL1 = this.project3D(seg.x - 14, seg.y + hh, zDeck + 0.5);
    drawQuad(tL0, tR0, tR1, tL1, '#475569');

    // Steel rails & side parapet acoustic walls
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.6;
    for (const rx of [seg.x - 8, seg.x + 8]) {
      const a = this.project3D(rx, seg.y - hh, zDeck + 1);
      const b = this.project3D(rx, seg.y + hh, zDeck + 1);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.strokeStyle = sideTrim;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(L0.x, L0.y);
    ctx.lineTo(L1.x, L1.y);
    ctx.moveTo(R0.x, R0.y);
    ctx.lineTo(R1.x, R1.y);
    ctx.stroke();
  }

  // Moving 3D Silver & Lime-Green JR Yamanote Line Train Car gliding along z = 43..57!
  drawYamanoteTrainCar3D(ctx, car, timeOfDay = 12) {
    const drawAngle = Math.PI / 2 - this.camYaw; // heading South (+Y)
    const isDark = timeOfDay >= 17 || timeOfDay < 6.5;

    // Headlight beam ahead of lead car on elevated tracks
    if (car.isLead) {
      const frontPt = this.project3D(car.x, car.y + 34, 46);
      ctx.save();
      ctx.translate(frontPt.x, frontPt.y);
      ctx.rotate(drawAngle);
      const g = ctx.createLinearGradient(0, 0, 85, 0);
      g.addColorStop(0, isDark ? 'rgba(255, 250, 210, 0.55)' : 'rgba(255, 250, 210, 0.25)');
      g.addColorStop(1, 'rgba(255, 250, 210, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(85, -24);
      ctx.lineTo(85, 24);
      ctx.lineTo(0, 10);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Stacked 3D Stainless-Steel & Yamanote-Green body slices (z = 44..57)
    for (let z = 44; z <= 56; z += 2) {
      const pt = this.project3D(car.x, car.y, z);
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(drawAngle);

      if (z === 44) {
        // Bogies / undercarriage
        ctx.fillStyle = '#1e293b';
        roundRect(ctx, -32, -11, 64, 22, 3);
        ctx.fill();
      } else if (z <= 54) {
        // Stainless silver body + iconic Yamanote Line lime-green belt (#7bc944)!
        ctx.fillStyle = z === 48 || z === 50 ? '#7bc944' : '#e2e8f0';
        roundRect(ctx, -33, -12.5, 66, 25, 4);
        ctx.fill();

        // Glowing passenger windows along both sides
        if (z === 50 || z === 52) {
          ctx.fillStyle = isDark ? '#fff3b0' : '#38bdf8';
          for (let wx = -24; wx <= 20; wx += 11) {
            ctx.fillRect(wx, -13, 7, 1.8);
            ctx.fillRect(wx, 11.2, 7, 1.8);
          }
          if (car.isLead) {
            ctx.fillStyle = '#7bc944';
            ctx.fillRect(31, -11, 2.5, 22);
            ctx.fillStyle = '#fff9db';
            ctx.fillRect(32, -9, 2, 4);
            ctx.fillRect(32, 5, 2, 4);
          }
          if (car.isTail) {
            ctx.fillStyle = '#ef4444';
            ctx.fillRect(-33.5, -9, 2, 4);
            ctx.fillRect(-33.5, 5, 2, 4);
          }
        }
      } else {
        // Cooler AC units on silver roof
        ctx.fillStyle = '#cbd5e1';
        roundRect(ctx, -32, -11.5, 64, 23, 4);
        ctx.fill();
        ctx.fillStyle = '#94a3b8';
        roundRect(ctx, -18, -7, 14, 14, 2);
        ctx.fill();
        roundRect(ctx, 4, -7, 14, 14, 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }


  drawPickup(ctx, p, camPt) {
    const bob = Math.sin(this.time * 4.5) * 2.5;
    ctx.fillStyle = 'rgba(26, 36, 62, 0.22)';
    ctx.beginPath();
    ctx.ellipse(camPt.x, camPt.y + 4, 8, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(camPt.x, camPt.y - 8 + bob);
    const col =
      p.type === 'cash'
        ? '#68d688'
        : p.type === 'medkit'
        ? '#eb6a6a'
        : p.type === 'armor'
        ? '#69c2eb'
        : '#f2cf66';

    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 15);
    glow.addColorStop(0, 'rgba(255, 255, 240, 0.5)');
    glow.addColorStop(1, 'rgba(255, 255, 240, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 252, 240, 0.8)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.font = '800 10px "Hiragino Kaku Gothic ProN", "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#1f2636';
    const sym = p.type === 'cash' ? '$' : p.type === 'medkit' ? '♥' : p.type === 'armor' ? '🛡' : '弾';
    ctx.fillText(sym, 0, 3.6);
    ctx.restore();
  }

  // 3D Sprite-Stacked Vehicle (plus Motorcycles, Tank with rotating turret & flying Helicopter with spinning rotor!)
  drawVehicle(ctx, v, timeOfDay = 12) {
    if (v.isBike) {
      this.drawBike3D(ctx, v, timeOfDay);
      return;
    }
    if (v.isTank) {
      this.drawTank3D(ctx, v);
      return;
    }
    if (v.isHeli) {
      this.drawHeli3D(ctx, v, timeOfDay);
      return;
    }
    const st = getVehicleStack(v.typeKey, v.color, v.isPolice, v.isTaxi, v.destroyed);
    const hl = v.length / 2;
    const hw = v.width / 2;
    const drawAngle = v.angle - this.camYaw;
    const base = this.project3D(v.x, v.y, 0);
    const isNight = timeOfDay >= 18.5 || timeOfDay < 5.5;

    // 1. Soft ground shadow
    ctx.save();
    ctx.translate(base.x + 4, base.y + 4);
    ctx.rotate(drawAngle);
    ctx.fillStyle = 'rgba(24, 32, 56, 0.34)';
    roundRect(ctx, -hl, -hw, v.length, v.width, 9);
    ctx.fill();
    ctx.restore();

    // 2. Headlight beam cone on road (brighter and longer at sunset & night!)
    if (!v.destroyed && v.driver) {
      const beamLen = isNight ? 145 : 92;
      const beamAlpha = isNight ? 0.44 : 0.2;
      ctx.save();
      ctx.translate(base.x, base.y);
      ctx.rotate(drawAngle);
      const beam = ctx.createLinearGradient(hl, 0, hl + beamLen, 0);
      beam.addColorStop(0, `rgba(255, 248, 200, ${beamAlpha})`);
      beam.addColorStop(1, 'rgba(255, 248, 200, 0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(hl, -hw + 4);
      ctx.lineTo(hl + beamLen, -hw - 26);
      ctx.lineTo(hl + beamLen, hw + 26);
      ctx.lineTo(hl, hw - 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    const drawSlice = (img, z) => {
      const pt = this.project3D(v.x, v.y, z);
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(drawAngle);
      ctx.drawImage(img, -st.cw / 2, -st.ch / 2, st.cw, st.ch);
      ctx.restore();
    };

    drawSlice(st.tireLayer, 1);
    drawSlice(st.tireLayer, 2.5);
    for (let z = 4; z <= 7; z += 1.5) drawSlice(st.lowerBodyLayer, z);
    drawSlice(st.upperBodyLayer, 8.5);
    for (let z = 10; z < st.totalHeight; z += 1.5) drawSlice(st.cabinLayer, z);
    drawSlice(st.roofLayer, st.totalHeight);

    // Visual vehicle body damage (dents, scorch scuffs & cracked windshield when HP drops!)
    const hpRatio = v.hp / Math.max(1, v.maxHp);
    if (!v.destroyed && hpRatio < 0.72) {
      const top = this.project3D(v.x, v.y, st.totalHeight + 0.5);
      ctx.save();
      ctx.translate(top.x, top.y);
      ctx.rotate(drawAngle);
      ctx.fillStyle = 'rgba(22, 26, 36, 0.38)';
      ctx.beginPath();
      ctx.ellipse(hl * 0.45, -hw * 0.25, 6, 3.5, 0.4, 0, Math.PI * 2);
      ctx.fill();
      if (hpRatio < 0.45) {
        // Cracked windshield lines & rear bumper dent
        ctx.strokeStyle = 'rgba(240, 248, 255, 0.65)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(4, -hw * 0.45);
        ctx.lineTo(10, 1);
        ctx.lineTo(6, hw * 0.35);
        ctx.stroke();
        ctx.fillStyle = 'rgba(20, 22, 30, 0.48)';
        ctx.beginPath();
        ctx.ellipse(-hl * 0.35, hw * 0.2, 5.5, 3, -0.3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Emergency lightbar on Police, Ambulance & Firetruck roofs
    if (!v.destroyed && (v.isPolice || v.isAmbulance || v.isFiretruck)) {
      const flash = Math.sin(v.sirenPhase) > 0;
      const top = this.project3D(v.x, v.y, st.totalHeight + 2);
      ctx.save();
      ctx.translate(top.x, top.y);
      ctx.rotate(drawAngle);
      ctx.fillStyle = '#2c3547';
      roundRect(ctx, -4, -hw + 5, 8, v.width - 10, 2);
      ctx.fill();
      const leftOn = v.isPolice ? '#ff5c6c' : '#ff4d4d';
      const rightOn = v.isPolice ? '#56ccf2' : '#ff7b7b';
      ctx.fillStyle = v.sirenOn ? (flash ? leftOn : '#7a2530') : '#a83c48';
      ctx.fillRect(-3, -hw + 6, 6, hw - 6.5);
      ctx.fillStyle = v.sirenOn ? (!flash ? rightOn : '#1f506e') : v.isPolice ? '#3b82b8' : '#a83c48';
      ctx.fillRect(-3, 0.5, 6, hw - 6.5);

      if (v.sirenOn) {
        const glow = ctx.createRadialGradient(0, flash ? -8 : 8, 2, 0, flash ? -8 : 8, 38);
        glow.addColorStop(
          0,
          flash || !v.isPolice ? 'rgba(255, 92, 108, 0.45)' : 'rgba(86, 204, 242, 0.45)'
        );
        glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, flash ? -8 : 8, 38, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    if (!v.destroyed && v.braking) {
      const rear = this.project3D(v.x, v.y, 5);
      ctx.save();
      ctx.translate(rear.x, rear.y);
      ctx.rotate(drawAngle);
      ctx.fillStyle = 'rgba(255, 75, 75, 0.45)';
      ctx.beginPath();
      ctx.arc(-hl, -hw + 5.5, 6.5, 0, Math.PI * 2);
      ctx.arc(-hl, hw - 5.5, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Nitro blue-gold twin afterburner flame cones!
    if (!v.destroyed && v.nitroActive) {
      const rear = this.project3D(v.x, v.y, 4);
      ctx.save();
      ctx.translate(rear.x, rear.y);
      ctx.rotate(drawAngle);
      const fl = 14 + Math.random() * 10;
      ctx.fillStyle = 'rgba(86, 224, 255, 0.85)';
      ctx.beginPath();
      ctx.moveTo(-hl, -6);
      ctx.lineTo(-hl - fl, -4);
      ctx.lineTo(-hl, -2);
      ctx.moveTo(-hl, 2);
      ctx.lineTo(-hl - fl, 4);
      ctx.lineTo(-hl, 6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  // Sculpted 3D Motorcycle (ZEPHYR 400 /KABUKI SCOOTER) with Leaning 3/4 Rider & Single Headlight!
  drawBike3D(ctx, v, timeOfDay = 12) {
    const drawAngle = v.angle - this.camYaw;
    const base = this.project3D(v.x, v.y, 0);
    const isNight = timeOfDay >= 18.5 || timeOfDay < 5.5;
    const hl = v.length / 2;
    const isScooter = v.typeKey === 'scooter';

    // 1. Ground shadow
    ctx.save();
    ctx.translate(base.x + 3, base.y + 3);
    ctx.rotate(drawAngle);
    ctx.fillStyle = 'rgba(24, 32, 56, 0.32)';
    ctx.beginPath();
    ctx.ellipse(0, 0, hl, 7.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 2. Crisp single motorcycle headlight cone
    if (!v.destroyed && v.driver) {
      const beamLen = isNight ? 135 : 84;
      ctx.save();
      ctx.translate(base.x, base.y);
      ctx.rotate(drawAngle);
      const beam = ctx.createLinearGradient(hl, 0, hl + beamLen, 0);
      beam.addColorStop(0, `rgba(255, 248, 200, ${isNight ? 0.45 : 0.22})`);
      beam.addColorStop(1, 'rgba(255, 248, 200, 0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(hl, -3);
      ctx.lineTo(hl + beamLen, -22);
      ctx.lineTo(hl + beamLen, 22);
      ctx.lineTo(hl, 3);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    const leanShift = (v.leanAngle || 0) * 8;

    // 3. Stacked 3D tires, chrome pipes, fuel tank & handlebars
    for (let z = 2; z <= 11; z += 2.2) {
      const pt = this.project3D(v.x, v.y, z);
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(drawAngle);
      ctx.translate(0, leanShift * (z / 12));

      if (z <= 5) {
        // Front & rear rubber tires
        ctx.fillStyle = '#1e2430';
        roundRect(ctx, -hl + 1, -3.2, 11, 6.4, 2.5);
        ctx.fill();
        roundRect(ctx, hl - 12, -3.0, 11, 6.0, 2.5);
        ctx.fill();
        // Chrome exhaust muffler & engine casing
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(-hl + 4, 2.6, 18, 2.2);
        ctx.fillStyle = '#475569';
        roundRect(ctx, -6, -4, 12, 8, 2);
        ctx.fill();
      } else if (z <= 9) {
        // Sculpted tank, seat & rear tail cowl
        ctx.fillStyle = v.destroyed ? '#3f4654' : v.color;
        if (isScooter) {
          roundRect(ctx, -hl + 3, -5.5, 16, 11, 4);
          ctx.fill();
          roundRect(ctx, 5, -5, 10, 10, 3);
          ctx.fill();
        } else {
          roundRect(ctx, -hl + 2, -4.5, v.length - 8, 9, 4);
          ctx.fill();
        }
        // Leather saddle
        ctx.fillStyle = '#262b36';
        roundRect(ctx, -10, -4.2, 12, 8.4, 3);
        ctx.fill();
      } else {
        // Chrome handlebars, front fork & glowing round headlight!
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(8, -8.5);
        ctx.lineTo(11, 0);
        ctx.lineTo(8, 8.5);
        ctx.stroke();
        if (!v.destroyed) {
          ctx.fillStyle = '#fff9db';
          ctx.beginPath();
          ctx.arc(hl - 3, 0, 3.0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = v.braking ? '#ff4d4d' : '#c93c3c';
          ctx.beginPath();
          ctx.arc(-hl + 2, 0, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // Nitro exhaust flame on bike!
    if (!v.destroyed && v.nitroActive) {
      const rear = this.project3D(v.x, v.y, 4);
      ctx.save();
      ctx.translate(rear.x, rear.y);
      ctx.rotate(drawAngle);
      ctx.fillStyle = '#56e0ff';
      ctx.beginPath();
      ctx.moveTo(-hl, -2.5);
      ctx.lineTo(-hl - 18 - Math.random() * 8, 0);
      ctx.lineTo(-hl, 2.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 4. Visible 3/4 Rider leaning into turns on the saddle!
    if (!v.destroyed && v.driver) {
      const rPt = this.project3D(v.x, v.y, 13);
      ctx.save();
      ctx.translate(rPt.x, rPt.y);
      ctx.rotate(drawAngle);
      ctx.translate(-2, leanShift);

      // Rider jacket & arms reaching to handlebars
      const jacketCol = v.driver === 'player' ? '#3b82b8' : v.isPolice ? '#2d4f8a' : '#334155';
      ctx.strokeStyle = jacketCol;
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -5);
      ctx.lineTo(10, -7.5);
      ctx.moveTo(0, 5);
      ctx.lineTo(10, 7.5);
      ctx.stroke();

      ctx.fillStyle = jacketCol;
      roundRect(ctx, -6, -6.5, 11, 13, 4.5);
      ctx.fill();

      // Glossy rider helmet at z = 18
      const hPt = this.project3D(v.x, v.y, 18.5);
      ctx.restore();
      ctx.save();
      ctx.translate(hPt.x, hPt.y);
      ctx.rotate(drawAngle);
      ctx.translate(1, leanShift * 1.15);
      ctx.fillStyle = v.driver === 'player' ? '#f8fafc' : '#e2e8f0';
      ctx.beginPath();
      ctx.arc(0, 0, 5.8, 0, Math.PI * 2);
      ctx.fill();
      // Dark tinted visor facing forward
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(1.8, 0, 4.4, -0.85, 0.85);
      ctx.fill();
      ctx.restore();
    }
  }



  // 3D Stacked TYPE-97 Tank with armored treads & independently rotating 3D cannon turret!
  drawTank3D(ctx, v) {
    const drawAngle = v.angle - this.camYaw;
    const turretAngle = (v.turretAngle ?? v.angle) - this.camYaw;
    const base = this.project3D(v.x, v.y, 0);

    // Ground shadow
    ctx.save();
    ctx.translate(base.x + 5, base.y + 5);
    ctx.rotate(drawAngle);
    ctx.fillStyle = 'rgba(24, 32, 56, 0.38)';
    roundRect(ctx, -32, -20, 64, 40, 5);
    ctx.fill();
    ctx.restore();

    // Stacked armored treads & olive hull (z = 2..11)
    for (let z = 2; z <= 10; z += 2) {
      const pt = this.project3D(v.x, v.y, z);
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(drawAngle);
      if (z <= 6) {
        // Heavy dark tracks
        ctx.fillStyle = '#2a3038';
        roundRect(ctx, -31, -19, 62, 8, 2);
        ctx.fill();
        roundRect(ctx, -31, 11, 62, 8, 2);
        ctx.fill();
      }
      // Olive armored hull
      ctx.fillStyle = v.destroyed ? '#3b3f47' : z >= 9 ? '#6b8562' : '#4e6647';
      roundRect(ctx, -28, -15, 56, 30, 4);
      ctx.fill();
      ctx.restore();
    }

    // Independently rotating 3D turret & long cannon barrel at z = 14..18!
    for (let z = 13; z <= 17; z += 2) {
      const pt = this.project3D(v.x, v.y, z);
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(turretAngle);
      ctx.fillStyle = v.destroyed ? '#2e323b' : z >= 16 ? '#7a9470' : '#536b4b';
      roundRect(ctx, -14, -11, 26, 22, 6);
      ctx.fill();
      if (z === 15) {
        // Heavy main cannon barrel
        ctx.fillStyle = '#3a4a36';
        roundRect(ctx, 8, -3, 30, 6, 2);
        ctx.fill();
        ctx.fillStyle = '#253023';
        roundRect(ctx, 35, -3.8, 5, 7.6, 1.5);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // 3D Flying Helicopter: ground shadow stays on street (z=0), fuselage rises to z=altitude with spinning rotor!
  drawHeli3D(ctx, v, timeOfDay = 12) {
    const drawAngle = v.angle - this.camYaw;
    const alt = v.altitude || 0;
    const base = this.project3D(v.x, v.y, 0);
    const isPoliceChopper = v.driver === 'police' || v.isPolice;

    // ★5 Police Helicopter Sweeping Searchlight Cone onto the Shinjuku street below!
    if (!v.destroyed && isPoliceChopper && alt > 20) {
      const heliPt = this.project3D(v.x, v.y, alt + 4);
      const sweepX = base.x + Math.cos(drawAngle) * 34 + Math.sin(this.time * 2.3) * 18;
      const sweepY = base.y + Math.sin(drawAngle) * 34 + Math.cos(this.time * 1.9) * 14;

      const coneGrad = ctx.createLinearGradient(heliPt.x, heliPt.y, sweepX, sweepY);
      coneGrad.addColorStop(0, 'rgba(255, 250, 210, 0.34)');
      coneGrad.addColorStop(1, 'rgba(255, 250, 200, 0.08)');
      ctx.fillStyle = coneGrad;
      ctx.beginPath();
      ctx.moveTo(heliPt.x, heliPt.y);
      ctx.lineTo(sweepX - 36, sweepY);
      ctx.lineTo(sweepX + 36, sweepY);
      ctx.closePath();
      ctx.fill();

      const spot = ctx.createRadialGradient(sweepX, sweepY, 4, sweepX, sweepY, 44);
      spot.addColorStop(0, 'rgba(255, 252, 220, 0.35)');
      spot.addColorStop(1, 'rgba(255, 252, 220, 0)');
      ctx.fillStyle = spot;
      ctx.beginPath();
      ctx.ellipse(sweepX, sweepY, 44, 28, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Shadow stays glued to street (scales down slightly as helicopter climbs!)
    const shScale = Math.max(0.55, 1 - alt * 0.005);
    ctx.save();
    ctx.translate(base.x + 8 + alt * 0.28, base.y + 8 + alt * 0.18);
    ctx.rotate(drawAngle);
    ctx.scale(shScale, shScale);
    ctx.fillStyle = 'rgba(22, 30, 52, 0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 28, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Landing skids at z = alt + 2
    const skidPt = this.project3D(v.x, v.y, alt + 2);
    ctx.save();
    ctx.translate(skidPt.x, skidPt.y);
    ctx.rotate(drawAngle);
    ctx.strokeStyle = '#364152';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-16, -13);
    ctx.lineTo(18, -13);
    ctx.moveTo(-16, 13);
    ctx.lineTo(18, 13);
    ctx.stroke();
    ctx.restore();

    // Stacked fuselage + tail boom + glass bubble cockpit (z = alt + 6 .. alt + 16)
    for (let z = 6; z <= 14; z += 2.5) {
      const pt = this.project3D(v.x, v.y, alt + z);
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(drawAngle);
      const bodyCol = v.destroyed
        ? '#3b3f47'
        : isPoliceChopper
        ? z > 10
          ? '#f8fafc'
          : '#1e293b'
        : z > 10
        ? '#5089bd'
        : '#35608a';
      // Tail boom
      ctx.fillStyle = bodyCol;
      roundRect(ctx, -36, -3.5, 28, 7, 2);
      ctx.fill();
      // Tail stabilizer fin
      roundRect(ctx, -37, -9, 6, 18, 2);
      ctx.fill();
      // Main rounded cabin body
      roundRect(ctx, -14, -12, 32, 24, 9);
      ctx.fill();
      // Glossy panoramic front cockpit glass
      if (!v.destroyed && z >= 8.5) {
        ctx.fillStyle = '#8ce8ff';
        roundRect(ctx, 4, -9.5, 13, 19, 6);
        ctx.fill();
      }
      if (!v.destroyed && isPoliceChopper && z >= 11) {
        const flash = Math.sin(this.time * 14) > 0;
        ctx.fillStyle = flash ? '#ff5c6c' : '#56ccf2';
        ctx.beginPath();
        ctx.arc(-4, 0, 3.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Fast-spinning 4-blade main rotor at z = alt + 19!
    const rotPt = this.project3D(v.x, v.y, alt + 19);
    ctx.save();
    ctx.translate(rotPt.x, rotPt.y);
    ctx.rotate(v.rotorAngle);
    // Subtle motion blur disc when flying
    if (v.driver || alt > 5) {
      ctx.fillStyle = 'rgba(240, 248, 255, 0.14)';
      ctx.beginPath();
      ctx.arc(0, 0, 38, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(30, 36, 52, 0.78)';
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-38, 0);
    ctx.lineTo(38, 0);
    ctx.moveTo(0, -38);
    ctx.lineTo(0, 38);
    ctx.stroke();
    ctx.fillStyle = '#f2d06b';
    ctx.beginPath();
    ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Sculpted 3/4 Upright Zelda-Style Character (angle is already screen-relative: worldAngle - camYaw!)
  drawCharacter34(ctx, x, y, angle, shirtColor, skinColor, walkAnim, role, weaponId = 'pistol', muzzleFlash = 0, npcRef = null) {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const sideAmt = Math.abs(cos);
    const dirX = cos >= 0 ? 1 : -1;
    const facingNorth = sin < -0.35;
    const bob = Math.abs(Math.sin(walkAnim)) * 2.2;
    const stride = Math.sin(walkAnim) * 4.5;

    ctx.save();
    ctx.translate(x, y);

    if (role === 'target') {
      const isBoss = !!(npcRef && npcRef.isBoss);
      ctx.strokeStyle = isBoss ? 'rgba(247, 213, 96, 0.92)' : 'rgba(235, 87, 87, 0.72)';
      ctx.lineWidth = isBoss ? 2.6 : 2;
      ctx.beginPath();
      ctx.ellipse(0, 2, isBoss ? 18 : 14, isBoss ? 11 : 9, 0, 0, Math.PI * 2);
      ctx.stroke();

      if (npcRef && (isBoss || npcRef.hp < npcRef.maxHp)) {
        const bw = isBoss ? 48 : 28;
        roundRect(ctx, -bw / 2, isBoss ? -44 : -36, bw, isBoss ? 6 : 4.5, 2);
        ctx.fillStyle = 'rgba(20, 26, 38, 0.8)';
        ctx.fill();
        roundRect(ctx, -bw / 2 + 1, isBoss ? -43 : -35, (bw - 2) * Math.max(0, npcRef.hp / npcRef.maxHp), isBoss ? 4 : 2.5, 1.5);
        ctx.fillStyle = isBoss ? '#f7d560' : '#f26d6d';
        ctx.fill();
        if (isBoss && npcRef.bossName) {
          ctx.fillStyle = '#fff5cc';
          ctx.font = '800 9.5px "Hiragino Kaku Gothic ProN", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(`★ ${npcRef.bossName}`, 0, -49);
        }
      }
    }

    ctx.fillStyle = 'rgba(26, 36, 62, 0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 3, 10 - sideAmt * 1.5, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();

    const torsoY = -17 - bob;
    const torsoW = 15 - sideAmt * 4.2;
    const halfTW = torsoW / 2;

    const isArmed = role === 'player' || role === 'cop' || role === 'target';
    const drawWeapon = () => {
      if (!isArmed || weaponId === 'fist') return;
      const gunLen = weaponId === 'rpg' ? 22 : weaponId === 'shotgun' ? 16 : weaponId === 'smg' ? 13 : 10;
      const gx = cos * 6.5;
      const gy = torsoY + 6 + sin * 4.5;

      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(angle);
      ctx.fillStyle = skinColor;
      ctx.beginPath();
      ctx.arc(2.5, 0, 2.6, 0, Math.PI * 2);
      ctx.fill();
      if (weaponId === 'rpg') {
        ctx.fillStyle = '#4a6b48';
        roundRect(ctx, -4, -3, gunLen, 6, 2);
        ctx.fill();
        ctx.fillStyle = '#c95b42';
        roundRect(ctx, gunLen - 5, -2.5, 5, 5, 1.5);
        ctx.fill();
      } else {
        ctx.fillStyle = weaponId === 'shotgun' ? '#8c5a36' : '#3a4252';
        roundRect(ctx, 2.5, -1.8, gunLen, 3.6, 1.2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.42)';
        ctx.fillRect(4.5, -1.2, gunLen - 4, 1);
      }

      if (muzzleFlash > 0) {
        const mg = ctx.createRadialGradient(gunLen + 4, 0, 1, gunLen + 4, 0, 12);
        mg.addColorStop(0, '#ffffff');
        mg.addColorStop(0.4, 'rgba(255, 224, 115, 0.9)');
        mg.addColorStop(1, 'rgba(255, 160, 60, 0)');
        ctx.fillStyle = mg;
        ctx.beginPath();
        ctx.arc(gunLen + 4, 0, 12, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };

    if (facingNorth) drawWeapon();

    ctx.fillStyle = '#364152';
    if (sideAmt > 0.55) {
      roundRect(ctx, -2.5 - stride * dirX, -5.5, 5.5, 8, 2);
      ctx.fill();
      ctx.fillStyle = '#475569';
      roundRect(ctx, -2.5 + stride * dirX, -5.5, 5.5, 8, 2);
      ctx.fill();
    } else {
      roundRect(ctx, -5.2, -5.5 + Math.max(0, stride * 0.45), 4.5, 8, 2);
      ctx.fill();
      roundRect(ctx, 0.8, -5.5 + Math.max(0, -stride * 0.45), 4.5, 8, 2);
      ctx.fill();
    }

    if (role === 'player' && !facingNorth && sideAmt > 0.35) {
      const bpX = -cos * (halfTW + 1.5) - 3;
      ctx.fillStyle = '#b87642';
      roundRect(ctx, bpX, torsoY + 1.5, 6, 9.5, 2.5);
      ctx.fill();
      ctx.fillStyle = '#d99962';
      roundRect(ctx, bpX + 0.8, torsoY + 2, 4.4, 4, 1.5);
      ctx.fill();
    }

    ctx.fillStyle = shirtColor;
    roundRect(ctx, -halfTW, torsoY, torsoW, 14, 4.5);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 252, 235, 0.24)';
    roundRect(ctx, -halfTW + 1, torsoY + 1, torsoW * 0.42, 11, 2.5);
    ctx.fill();
    ctx.fillStyle = 'rgba(28, 36, 64, 0.18)';
    roundRect(ctx, halfTW - torsoW * 0.35, torsoY + 1, torsoW * 0.3, 12, 2);
    ctx.fill();

    if (!facingNorth) {
      ctx.fillStyle = '#f8f2e4';
      ctx.beginPath();
      ctx.moveTo(cos * 2.5 - 2.5, torsoY);
      ctx.lineTo(cos * 2.5 + 2.5, torsoY);
      ctx.lineTo(cos * 3.2, torsoY + 4.2);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = '#6e4c36';
    ctx.fillRect(-halfTW + 0.5, torsoY + 9.5, torsoW - 1, 2.5);
    if (role === 'player' && !facingNorth) {
      ctx.fillStyle = '#f2d06b';
      ctx.fillRect(cos * 2.5 - 1.8, torsoY + 9.2, 3.6, 3);
    }

    if (role === 'player' && facingNorth) {
      ctx.fillStyle = '#b87642';
      roundRect(ctx, -6, torsoY + 1.5, 12, 9.5, 3);
      ctx.fill();
      ctx.fillStyle = '#d99962';
      roundRect(ctx, -5, torsoY + 2, 10, 4, 2);
      ctx.fill();
    }

    if (!isArmed || weaponId === 'fist') {
      const armSwing = Math.sin(walkAnim) * 3.5;
      ctx.fillStyle = shirtColor;
      if (sideAmt > 0.55) {
        roundRect(ctx, -2 + armSwing * dirX, torsoY + 3, 4.5, 7.5, 2);
        ctx.fill();
      } else {
        roundRect(ctx, -halfTW - 2.2, torsoY + 2.5 - armSwing * 0.4, 3.4, 7.5, 1.8);
        ctx.fill();
        roundRect(ctx, halfTW - 1.2, torsoY + 2.5 + armSwing * 0.4, 3.4, 7.5, 1.8);
        ctx.fill();
      }
    }

    const headY = -23 - bob;
    const headGrad = ctx.createRadialGradient(-2.5, headY - 2.5, 1.5, 0, headY, 8.5);
    headGrad.addColorStop(0, '#ffe4be');
    headGrad.addColorStop(0.7, skinColor);
    headGrad.addColorStop(1, '#cfa174');
    ctx.fillStyle = headGrad;
    ctx.beginPath();
    ctx.arc(0, headY, 7.6, 0, Math.PI * 2);
    ctx.fill();

    if (!facingNorth && sideAmt > 0.45) {
      ctx.fillStyle = skinColor;
      ctx.beginPath();
      ctx.arc(cos * 7.5, headY + 1.2, 2.0, 0, Math.PI * 2);
      ctx.fill();
    }

    if (role === 'cop') {
      ctx.fillStyle = '#2d4f8a';
      ctx.beginPath();
      ctx.arc(0, headY - 1.5, 7.8, Math.PI * 0.9, Math.PI * 2.1);
      ctx.fill();
      ctx.fillRect(-7.6, headY - 3, 15.2, 3.5);
      ctx.fillStyle = '#1b263b';
      ctx.beginPath();
      ctx.ellipse(cos * 6.0, headY - 0.8 + sin * 2.6, 4.8, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
      if (!facingNorth) {
        ctx.fillStyle = '#f7d972';
        ctx.beginPath();
        ctx.arc(cos * 4.5, headY - 3.2, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      const hairCol = role === 'player' ? '#4a3728' : role === 'target' ? '#9e3636' : '#5c4636';
      const hairLit = role === 'player' ? '#7a5c43' : role === 'target' ? '#c95353' : '#82644e';

      ctx.fillStyle = hairCol;
      if (facingNorth) {
        ctx.beginPath();
        ctx.arc(0, headY - 0.5, 8.0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, headY - 1.6, 8.0, Math.PI * 0.92, Math.PI * 2.08);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(-cos * 3.8, headY - 0.2, 6.2, 0, Math.PI * 2);
        ctx.fill();
        if (sideAmt > 0.35) {
          ctx.beginPath();
          ctx.moveTo(-cos * 6.5, headY - 4);
          ctx.lineTo(-cos * 10.5, headY - 2);
          ctx.lineTo(-cos * 7.2, headY + 1.5);
          ctx.closePath();
          ctx.fill();
        }
      }

      ctx.strokeStyle = hairLit;
      ctx.lineWidth = 2.1;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(-1, headY - 2, 5.2, Math.PI * 1.1, Math.PI * 1.65);
      ctx.stroke();

      if (!facingNorth) {
        ctx.fillStyle = '#242938';
        if (sideAmt > 0.65) {
          ctx.beginPath();
          ctx.arc(cos * 4.8, headY + 0.6 + sin * 1.2, 1.45, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const cxEye = cos * 3.6;
          const cyEye = headY + 0.8 + sin * 1.2;
          const spread = 2.5 * (1 - sideAmt * 0.35);
          ctx.beginPath();
          ctx.arc(cxEye - spread, cyEye, 1.35, 0, Math.PI * 2);
          ctx.arc(cxEye + spread, cyEye, 1.35, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    if (!facingNorth) drawWeapon();
    ctx.restore();
  }

  drawPlayerAimGuide(ctx, world) {
    const p = world.player;
    const weapon = p.weapon;
    let lineDist = 145;
    if (world.controlMode === 'kbm') {
      const aimWorld = this.screenToWorld(world.mouse.x, world.mouse.y);
      lineDist = Math.hypot(aimWorld.x - p.x, aimWorld.y - p.y);
    }

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);

    ctx.strokeStyle = 'rgba(255, 240, 175, 0.72)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 17, -0.55, 0.55);
    ctx.stroke();

    ctx.fillStyle = '#fff5cc';
    ctx.beginPath();
    ctx.moveTo(23, 0);
    ctx.lineTo(18, -3.5);
    ctx.lineTo(18, 3.5);
    ctx.closePath();
    ctx.fill();

    if (!weapon.melee) {
      const lineLen = Math.min(lineDist, weapon.range * 0.55);
      if (lineLen > 28) {
        const grad = ctx.createLinearGradient(22, 0, lineLen, 0);
        grad.addColorStop(0, 'rgba(255, 245, 200, 0.42)');
        grad.addColorStop(1, 'rgba(255, 245, 200, 0)');
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 6]);
        ctx.beginPath();
        ctx.moveTo(24, 0);
        ctx.lineTo(lineLen, 0);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    ctx.restore();
  }

  // Wet Shinjuku Neon Reflections & Raindrop Puddle Ripples on Streets!
  drawWetStreetReflections(ctx, world, inView) {
    const isDark = world.timeOfDay >= 16.5 || world.timeOfDay < 7.0;
    const baseAlpha = isDark ? 0.28 : 0.14;

    // Shimmering neon pools on wet pavement under street arches, doorways, lanterns & traffic signals
    for (const lm of world.city.landmarks) {
      if (lm.type !== 'arch' || !inView(lm.x, lm.y)) continue;
      const g = ctx.createRadialGradient(lm.x, lm.y + 18, 6, lm.x, lm.y + 18, 72);
      g.addColorStop(0, `rgba(255, 88, 82, ${baseAlpha * 1.25})`);
      g.addColorStop(1, 'rgba(255, 88, 82, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(lm.x, lm.y + 18, 72, 34, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const d of world.city.doorways) {
      if (!inView(d.wx, d.wy)) continue;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = d.color;
      ctx.globalAlpha = baseAlpha * 0.85;
      ctx.beginPath();
      ctx.ellipse(d.wx, d.wy + 16, 26, 18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    // Elongated wet asphalt neon shimmer pools in front of lit commercial buildings
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const b of world.city.buildings) {
      if (!b.sign || !b.accentColor || !inView(b.x + b.w / 2, b.y + b.h)) continue;
      ctx.fillStyle = b.accentColor;
      ctx.globalAlpha = baseAlpha * 0.42;
      ctx.beginPath();
      ctx.ellipse(b.x + b.w * 0.5, b.y + b.h + 22, b.w * 0.34, 15, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    for (const tl of world.city.trafficLights) {
      if (!inView(tl.x, tl.y)) continue;
      const col = tl.nsState === 'green' ? '74, 222, 128' : tl.nsState === 'yellow' ? '250, 204, 21' : '255, 107, 107';
      const g = ctx.createRadialGradient(tl.x, tl.y, 4, tl.x, tl.y, 56);
      g.addColorStop(0, `rgba(${col}, ${baseAlpha})`);
      g.addColorStop(1, `rgba(${col}, 0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(tl.x, tl.y, 56, 0, Math.PI * 2);
      ctx.fill();
    }

    // Animated raindrop ripple rings around camera viewport
    const snapX = Math.floor(this.camX / 240) * 240;
    const snapY = Math.floor(this.camY / 240) * 240;
    ctx.lineWidth = 1.2;
    for (const rp of this.puddleRipples) {
      const rx = snapX + rp.ox;
      const ry = snapY + rp.oy;
      const prog = (this.time * 1.4 + rp.phase) % 1;
      const rad = 3 + prog * 14;
      ctx.strokeStyle = `rgba(215, 240, 255, ${(1 - prog) * 0.34})`;
      ctx.beginPath();
      ctx.arc(rx, ry, rad, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Enterable Building Welcome Mats & Upright Doorway Badges!
  drawDoorways(ctx, world) {
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 5.0);
    for (const d of world.city.doorways) {
      const glow = ctx.createRadialGradient(d.wx, d.wy, 3, d.wx, d.wy, 28 + pulse * 5);
      glow.addColorStop(0, 'rgba(255, 248, 215, 0.45)');
      glow.addColorStop(1, 'rgba(255, 248, 215, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(d.wx, d.wy, 28 + pulse * 5, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = d.color;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(d.wx, d.wy, 14 + pulse * 3, 0, Math.PI * 2);
      ctx.stroke();

      ctx.save();
      ctx.translate(d.wx, d.wy);
      ctx.rotate(this.camYaw);
      ctx.fillStyle = 'rgba(22, 29, 42, 0.84)';
      roundRect(ctx, -38, 13, 76, 15, 5);
      ctx.fill();
      ctx.strokeStyle = d.color;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = '#fffef7';
      ctx.font = '800 9px "Hiragino Kaku Gothic ProN", "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      const shortName =
        d.id === 'donki'
          ? '🚪 ドンキ入店'
          : d.id === 'bank'
          ? '🚪 新宿銀行'
          : d.id === 'ramen_bar'
          ? '🚪 BAR琥珀'
          : d.id === 'safehouse'
          ? '🚪 アジト'
          : '🚪 裏カジノ';
      ctx.fillText(shortName, 0, 23.5);
      ctx.restore();
    }
  }

  // JR Yamanote Line Boarding Platforms (JR 新大久保駅 / JR 新宿駅)
  drawTrainStations(ctx, world) {
    const stopped = world.city.train.stoppedStation;
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 5.5);
    for (const st of world.city.trainStations) {
      const active = stopped && stopped.id === st.id;
      ctx.save();
      ctx.translate(st.x, st.y);
      ctx.fillStyle = active ? `rgba(140, 233, 84, ${0.28 + pulse * 0.18})` : 'rgba(140, 233, 84, 0.14)';
      roundRect(ctx, -20, -28, 40, 56, 6);
      ctx.fill();
      ctx.strokeStyle = active ? '#8ce954' : 'rgba(140, 233, 84, 0.65)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.rotate(this.camYaw);
      ctx.fillStyle = 'rgba(20, 28, 40, 0.86)';
      roundRect(ctx, -44, -9, 88, 18, 5);
      ctx.fill();
      ctx.fillStyle = '#8ce954';
      ctx.font = '800 9px "Hiragino Kaku Gothic ProN", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(active ? `🚃 ${st.name} 停車中!` : `🚃 ${st.name}`, 0, 3);
      ctx.restore();
    }
  }

  // ★3+ Police Roadblock Barricade Cones & Hazard Stripes
  drawRoadblockMarkers(ctx, world) {
    if (!world.roadblocks || world.roadblocks.length === 0) return;
    const flash = Math.sin(this.time * 12) > 0;
    for (const rb of world.roadblocks) {
      ctx.save();
      ctx.translate(rb.x, rb.y);
      ctx.rotate(rb.angle);
      ctx.fillStyle = '#f97316';
      roundRect(ctx, -48, -5, 96, 10, 2);
      ctx.fill();
      ctx.fillStyle = '#fffef7';
      for (let x = -42; x < 42; x += 18) {
        ctx.fillRect(x, -5, 9, 10);
      }
      ctx.fillStyle = flash ? '#ff5c6c' : '#56ccf2';
      ctx.beginPath();
      ctx.arc(-44, 0, 4, 0, Math.PI * 2);
      ctx.arc(44, 0, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // Personal Vehicle Save Garage Bay right outside the Kabukicho Safehouse!
  drawSafehouseGarageBay(ctx, world) {
    const box = world.city.safehouseGarageBox;
    if (!box) return;
    const owned = world.save && world.save.ownedSafehouse;
    const col = owned ? 'rgba(105, 240, 130, 0.72)' : 'rgba(203, 213, 225, 0.45)';

    ctx.save();
    ctx.translate(box.x, box.y);
    ctx.fillStyle = owned ? 'rgba(105, 240, 130, 0.12)' : 'rgba(148, 163, 184, 0.08)';
    roundRect(ctx, -24, -34, 48, 68, 6);
    ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.rotate(this.camYaw);
    ctx.fillStyle = owned ? '#69f082' : '#cbd5e1';
    ctx.font = '800 8.5px "Hiragino Kaku Gothic ProN", "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(owned ? 'MY GARAGE' : 'アジト車庫', 0, -2);
    ctx.fillText(owned ? '(駐車保存)' : '($2,500)', 0, 9);
    ctx.restore();
  }

  drawPayphones(ctx, world) {
    if (world.missions.active) return;
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 4.5);
    for (const ph of world.city.payphones) {
      const glow = ctx.createRadialGradient(ph.x, ph.y, 4, ph.x, ph.y, 26 + pulse * 6);
      glow.addColorStop(0, 'rgba(255, 230, 130, 0.48)');
      glow.addColorStop(1, 'rgba(255, 230, 130, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(ph.x, ph.y, 26 + pulse * 6, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(255, 238, 168, ${0.55 + pulse * 0.35})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ph.x, ph.y, 14 + pulse * 4, 0, Math.PI * 2);
      ctx.stroke();

      ctx.save();
      ctx.translate(ph.x, ph.y);
      ctx.rotate(this.camYaw);
      ctx.fillStyle = '#f5d26b';
      roundRect(ctx, -24, -10, 48, 20, 10);
      ctx.fill();
      ctx.strokeStyle = '#242c3d';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = '#1c2433';
      ctx.font = '900 9.5px "Hiragino Kaku Gothic ProN", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('📞 仕事', 0, 3.5);
      ctx.restore();
    }
  }


  drawServiceZones(ctx, world) {
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 3.5);
    for (const g of world.city.garages) {
      ctx.fillStyle = `rgba(116, 204, 242, ${0.14 + pulse * 0.08})`;
      ctx.beginPath();
      ctx.arc(g.x, g.y, g.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(138, 224, 255, 0.72)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.rotate(this.camYaw);
      ctx.fillStyle = '#fffef7';
      ctx.font = '800 9.5px "Hiragino Kaku Gothic ProN", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🔧 修理・改造', 0, -2);
      ctx.fillStyle = '#8ae0ff';
      ctx.fillText(`$${g.cost}〜`, 0, 10);
      ctx.restore();
    }

    for (const s of world.city.shops) {
      ctx.fillStyle = `rgba(247, 213, 96, ${0.14 + pulse * 0.08})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(247, 213, 96, 0.75)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(this.camYaw);
      ctx.fillStyle = '#fffef7';
      ctx.font = '800 9.5px "Hiragino Kaku Gothic ProN", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🛍 補給', 0, -2);
      ctx.fillStyle = '#f7d560';
      ctx.fillText(`$${s.cost}`, 0, 10);
      ctx.restore();
    }
  }

  // Floating [E] / [△] Action Bubble directly above nearby Vehicle, Doorway, Payphone, Station, or Garage!
  drawWorldInteractCallout(ctx, world) {
    const p = world.player;
    const key = world.controlMode === 'pad' ? '△' : 'E';
    let target = null;

    if (p.vehicle && !p.vehicle.destroyed && p.vehicle.speed < 70 && !p.vehicle.isTank && !p.vehicle.isHeli) {
      const g = world.city.garages.find((gg) => Math.hypot(p.x - gg.x, p.y - gg.y) < gg.radius + 14);
      const box = world.city.safehouseGarageBox;
      const inOwn = world.save.ownedSafehouse && Math.hypot(p.x - box.x, p.y - box.y) < box.radius + 16;
      if (g || inOwn) {
        target = { x: p.x, y: p.y, z: 36, label: `[${key}] 🔧 修理・カスタム`, color: '#74ccf2' };
      }
    } else if (!p.vehicle) {
      const st = world.city.trainStations.find((s) => Math.hypot(p.x - s.x, p.y - s.y) < 52);
      const door = world.city.doorways.find((d) => Math.hypot(p.x - d.wx, p.y - d.wy) < 46);
      const ph = !world.missions.active
        ? world.city.payphones.find((pp) => Math.hypot(p.x - pp.x, p.y - pp.y) < 44)
        : null;
      const car = world.vehicles.find(
        (v) => world.isBoardable(v) && Math.hypot(p.x - v.x, p.y - v.y) < 72
      );

      if (st) {
        target = { x: st.x, y: st.y, z: 34, label: `[${key}] 🚃 ${st.name}から乗車`, color: '#8ce954' };
      } else if (door) {
        target = { x: door.wx, y: door.wy, z: 34, label: `[${key}] ${door.label}に入る`, color: door.color };
      } else if (ph) {
        target = { x: ph.x, y: ph.y, z: 34, label: `[${key}] 📞 仕事を受ける`, color: '#f7d560' };
      } else if (car) {
        target = { x: car.x, y: car.y, z: 34, label: `[${key}] ${car.name} に乗る`, color: '#fff5cc' };
      }
    }

    if (!target) return;
    const bob = Math.sin(this.time * 5.5) * 2.5;
    const pt = this.project3D(target.x, target.y, target.z + bob);
    ctx.save();
    ctx.font = '800 11px "Hiragino Kaku Gothic ProN", sans-serif';
    const tw = ctx.measureText(target.label).width;
    const pw = tw + 18;
    const ph = 22;
    const x = pt.x - pw / 2;
    const y = pt.y - ph - 6;

    ctx.fillStyle = 'rgba(16, 22, 34, 0.9)';
    roundRect(ctx, x, y, pw, ph, 8);
    ctx.fill();
    ctx.strokeStyle = target.color;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Small downward pointer triangle
    ctx.fillStyle = target.color;
    ctx.beginPath();
    ctx.moveTo(pt.x - 4, y + ph);
    ctx.lineTo(pt.x + 4, y + ph);
    ctx.lineTo(pt.x, y + ph + 5);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#fffef7';
    ctx.textAlign = 'center';
    ctx.fillText(target.label, pt.x, y + 15);
    ctx.restore();
  }


  drawMissionZone(ctx, world) {
    const m = world.missions.active;
    if (!m || m.type === 'hit' || m.type === 'survival') return;
    const tx = m.type === 'convoy' && m.convoy ? m.convoy.x : m.targetX;
    const ty = m.type === 'convoy' && m.convoy ? m.convoy.y : m.targetY;
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 5);
    const rgb =
      m.type === 'convoy'
        ? '255, 89, 94'
        : m.type === 'race'
        ? '116, 204, 242'
        : m.type === 'getaway' || (m.type === 'heist' && m.stage === 2)
        ? '120, 230, 155'
        : '255, 224, 120';

    const grad = ctx.createRadialGradient(tx, ty, 10, tx, ty, m.radius);
    grad.addColorStop(0, `rgba(${rgb}, 0.08)`);
    grad.addColorStop(0.85, `rgba(${rgb}, 0.28)`);
    grad.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(tx, ty, m.radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = `rgba(${rgb}, ${0.65 + pulse * 0.3})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(tx, ty, m.radius * (0.9 + pulse * 0.08), 0, Math.PI * 2);
    ctx.stroke();
  }

  drawDeadNPC(ctx, npc) {
    ctx.save();
    ctx.translate(npc.x, npc.y);
    ctx.rotate(npc.angle);
    ctx.fillStyle = 'rgba(180, 60, 60, 0.35)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 12, 8, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = npc.shirtColor;
    roundRect(ctx, -8, -4.5, 14, 9, 3.5);
    ctx.fill();
    ctx.fillStyle = npc.skinColor;
    ctx.beginPath();
    ctx.arc(8, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawParticles(ctx, particles) {
    for (const pt of particles) {
      const ratio = Math.max(0, pt.life / pt.maxLife);
      const pos = this.project3D(pt.x, pt.y, 10);
      ctx.save();
      ctx.globalAlpha = Math.min(1, ratio * 1.25);

      if (pt.kind === 'puff') {
        const rad = pt.size * (0.65 + (1 - ratio) * 0.55);
        const pg = ctx.createRadialGradient(pos.x - rad * 0.25, pos.y - rad * 0.25, rad * 0.1, pos.x, pos.y, rad);
        pg.addColorStop(0, '#fffef7');
        pg.addColorStop(0.55, pt.color);
        pg.addColorStop(1, 'rgba(180, 190, 210, 0.15)');
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, rad, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, pt.size * ratio, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }


  drawObjectiveArrow(ctx, px, py, tx, ty, color) {
    const ang = Math.atan2(ty - py, tx - px);
    const d = Math.hypot(tx - px, ty - py);
    if (d < 85) return;

    ctx.save();
    ctx.translate(px + Math.cos(ang) * 48, py + Math.sin(ang) * 48);
    ctx.rotate(ang);
    ctx.fillStyle = color;
    ctx.strokeStyle = 'rgba(24, 30, 48, 0.65)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(13, 0);
    ctx.lineTo(-6, -6.5);
    ctx.lineTo(-3, 0);
    ctx.lineTo(-6, 6.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  drawAtmosphere(ctx, w, h, dt, timeOfDay = 12, weather = 'clear') {
    // Distinct, atmospheric Morning (朝) / Day (昼) / Sunset (夕) / Kabukicho Night (夜) + Rain (雨)!
    let morning = 0;
    let sunset = 0;
    let night = 0;

    if (timeOfDay >= 5 && timeOfDay < 9.5) {
      morning = Math.sin(((timeOfDay - 5) / 4.5) * Math.PI);
    }
    if (timeOfDay >= 15.5 && timeOfDay < 19.5) {
      sunset = Math.sin(((timeOfDay - 15.5) / 4.0) * Math.PI);
    }
    if (timeOfDay >= 18.5 || timeOfDay < 6.0) {
      if (timeOfDay >= 18.5 && timeOfDay < 20.5) night = (timeOfDay - 18.5) / 2;
      else if (timeOfDay >= 4.5 && timeOfDay < 6.0) night = 1 - (timeOfDay - 4.5) / 1.5;
      else night = 1;
    }

    // Crisp sunlit glow during Clear Day
    const dayAlpha = weather === 'rain' ? 0.03 : Math.max(0.02, 0.14 * (1 - night * 0.9));
    const sunGrad = ctx.createRadialGradient(w * 0.12, h * 0.08, 20, w * 0.15, h * 0.15, Math.max(w, h) * 0.9);
    sunGrad.addColorStop(0, `rgba(255, 246, 212, ${dayAlpha})`);
    sunGrad.addColorStop(0.55, `rgba(255, 242, 200, ${dayAlpha * 0.3})`);
    sunGrad.addColorStop(1, 'rgba(40, 62, 108, 0.05)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, w, h);

    // Morning (朝): Fresh pale rose-cyan sunrise mist from East
    if (morning > 0.01) {
      const mGrad = ctx.createLinearGradient(w, 0, 0, h);
      mGrad.addColorStop(0, `rgba(255, 210, 175, ${morning * 0.24})`);
      mGrad.addColorStop(1, `rgba(170, 215, 255, ${morning * 0.14})`);
      ctx.fillStyle = mGrad;
      ctx.fillRect(0, 0, w, h);
    }

    // Sunset (夕): Rich warm amber-orange golden hour wash
    if (sunset > 0.01) {
      const sGrad = ctx.createLinearGradient(0, 0, w, h);
      sGrad.addColorStop(0, `rgba(255, 138, 76, ${sunset * 0.30})`);
      sGrad.addColorStop(1, `rgba(145, 72, 118, ${sunset * 0.18})`);
      ctx.fillStyle = sGrad;
      ctx.fillRect(0, 0, w, h);
    }

    // Night (夜): Deep cozy Shinjuku twilight indigo + subtle neon magenta/cyan night ambiance
    if (night > 0.01) {
      ctx.fillStyle = `rgba(14, 22, 52, ${night * 0.46})`;
      ctx.fillRect(0, 0, w, h);
      const neonGlow = ctx.createRadialGradient(w * 0.5, h * 0.45, 40, w * 0.5, h * 0.45, Math.max(w, h) * 0.65);
      neonGlow.addColorStop(0, `rgba(255, 110, 140, ${night * (weather === 'rain' ? 0.13 : 0.07)})`);
      neonGlow.addColorStop(1, 'rgba(10, 16, 38, 0.12)');
      ctx.fillStyle = neonGlow;
      ctx.fillRect(0, 0, w, h);
    }

    // Rainy Shinjuku Weather: cool misty slate wash + slanted falling rain streaks!
    if (weather === 'rain') {
      ctx.fillStyle = 'rgba(26, 42, 68, 0.18)';
      ctx.fillRect(0, 0, w, h);

      ctx.lineCap = 'round';
      ctx.lineWidth = 1.3;
      for (const rd of this.rainDrops) {
        rd.x -= rd.spd * 0.22 * dt;
        rd.y += rd.spd * dt;
        if (rd.y > h + 20) {
          rd.y = -20;
          rd.x = Math.random() * (w + 180);
        }
        if (rd.x < -30) rd.x = w + 20;
        ctx.strokeStyle = `rgba(205, 232, 255, ${rd.alpha})`;
        ctx.beginPath();
        ctx.moveTo(rd.x, rd.y);
        ctx.lineTo(rd.x - rd.len * 0.22, rd.y + rd.len);
        ctx.stroke();
      }
      return;
    }

    // Floating morning mist motes / daytime petals / night neon fireflies!
    ctx.fillStyle = night > 0.4 ? '#ffe08a' : morning > 0.4 ? '#fff4e6' : '#fff9de';
    for (const m of this.windMotes) {
      m.x += m.vx * dt;
      m.y += (m.vy + Math.sin(this.time * 2 + m.phase) * 8) * dt;
      if (m.x > w + 10) m.x = -10;
      if (m.y > h + 10) m.y = -10;
      ctx.globalAlpha = m.alpha * (0.65 + 0.35 * Math.sin(this.time * 2.5 + m.phase));
      ctx.beginPath();
      ctx.ellipse(m.x, m.y, m.size * 1.3, m.size * 0.75, m.phase + this.time * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  drawMinimapInterior(world) {
    const mctx = this.mctx;
    const mw = this.minimapCanvas.width;
    const mh = this.minimapCanvas.height;
    const r = world.interiors.active;
    mctx.fillStyle = '#182234';
    mctx.fillRect(0, 0, mw, mh);
    if (!r) return;

    mctx.strokeStyle = 'rgba(242, 224, 174, 0.45)';
    mctx.lineWidth = 2;
    mctx.strokeRect(24, 34, mw - 48, mh - 68);

    const sx = (mw - 48) / r.w;
    const sy = (mh - 68) / r.h;
    for (const st of r.stations) {
      mctx.fillStyle = st.color;
      mctx.beginPath();
      mctx.arc(24 + st.x * sx, 34 + st.y * sy, 4, 0, Math.PI * 2);
      mctx.fill();
    }
    // Exit pip
    mctx.fillStyle = '#69f082';
    mctx.fillRect(24 + r.exitX * sx - 6, 34 + r.exitY * sy - 3, 12, 5);

    // Player pip
    mctx.fillStyle = '#fffef7';
    mctx.beginPath();
    mctx.arc(24 + r.px * sx, 34 + r.py * sy, 4.5, 0, Math.PI * 2);
    mctx.fill();

    mctx.fillStyle = '#f5e0a8';
    mctx.font = '800 9.5px "Hiragino Kaku Gothic ProN", sans-serif';
    mctx.textAlign = 'center';
    mctx.fillText('INDOOR FLOOR MAP', mw / 2, 20);
  }

  // Minimap rotates smoothly with camYaw + displays JR Yamanote Line, Enterable Buildings & North compass pip!
  drawMinimap(world) {
    const mctx = this.mctx;
    const mw = this.minimapCanvas.width;
    const mh = this.minimapCanvas.height;
    const scale = 0.072;

    mctx.fillStyle = '#4e9eb5';
    mctx.fillRect(0, 0, mw, mh);

    mctx.save();
    mctx.translate(mw / 2, mh / 2);
    mctx.rotate(-this.camYaw);

    const px = world.player.x;
    const py = world.player.y;
    const rad = Math.hypot(mw / 2, mh / 2) / scale;

    const tileStep = TILE_SIZE * scale;
    const cStart = Math.max(0, Math.floor((px - rad) / TILE_SIZE));
    const cEnd = Math.min(world.city.cols - 1, Math.ceil((px + rad) / TILE_SIZE));
    const rStart = Math.max(0, Math.floor((py - rad) / TILE_SIZE));
    const rEnd = Math.min(world.city.rows - 1, Math.ceil((py + rad) / TILE_SIZE));

    for (let r = rStart; r <= rEnd; r++) {
      for (let c = cStart; c <= cEnd; c++) {
        const t = world.city.grid[r][c];
        const mx = (c * TILE_SIZE - px) * scale;
        const my = (r * TILE_SIZE - py) * scale;
        if (t === TILE.ROAD) mctx.fillStyle = '#5c6575';
        else if (t === TILE.RAIL) mctx.fillStyle = '#689f7c';
        else if (t === TILE.BUILDING) mctx.fillStyle = '#c47b60';
        else if (t === TILE.PARK) mctx.fillStyle = '#7ac26b';
        else if (t === TILE.WATER) mctx.fillStyle = '#5bb5cc';
        else mctx.fillStyle = '#e6dcc5';
        mctx.fillRect(mx, my, tileStep + 0.6, tileStep + 0.6);
      }
    }

    // Moving Yamanote Line green train indicator on radar!
    const tr = world.city.train;
    mctx.fillStyle = '#8ce954';
    mctx.fillRect((tr.x - px) * scale - 2, (tr.y - tr.cars * 36 - py) * scale, 4, tr.cars * 72 * scale);

    // Enterable Building Doorways on radar
    for (const d of world.city.doorways) {
      mctx.fillStyle = d.color;
      mctx.beginPath();
      mctx.arc((d.wx - px) * scale, (d.wy - py) * scale, 3.6, 0, Math.PI * 2);
      mctx.fill();
      mctx.strokeStyle = '#141b26';
      mctx.lineWidth = 1;
      mctx.stroke();
    }

    mctx.fillStyle = '#74ccf2';
    for (const g of world.city.garages) {
      mctx.fillRect((g.x - px) * scale - 3, (g.y - py) * scale - 3, 6, 6);
    }
    mctx.fillStyle = '#f7d560';
    for (const s of world.city.shops) {
      mctx.fillRect((s.x - px) * scale - 2.5, (s.y - py) * scale - 2.5, 5, 5);
    }

    if (!world.missions.active) {
      mctx.fillStyle = '#f5d26b';
      for (const ph of world.city.payphones) {
        mctx.beginPath();
        mctx.arc((ph.x - px) * scale, (ph.y - py) * scale, 3, 0, Math.PI * 2);
        mctx.fill();
      }
    }

    const flash = Math.sin(this.time * 12) > 0;
    for (const v of world.vehicles) {
      if ((v.isPolice || v.driver === 'police') && !v.destroyed && v.driver === 'police') {
        mctx.fillStyle = flash ? '#ff5c6c' : '#56ccf2';
        mctx.beginPath();
        mctx.arc((v.x - px) * scale, (v.y - py) * scale, v.isHeli ? 4.4 : 3.2, 0, Math.PI * 2);
        mctx.fill();
      }
    }

    const obj =
      world.missions.getObjectivePos() ||
      (world.turf && world.turf.getObjectivePos()) ||
      (world.waypoint ? { x: world.waypoint.x, y: world.waypoint.y, color: '#38bdf8' } : null);
    if (obj) {
      let mx = (obj.x - px) * scale;
      let my = (obj.y - py) * scale;
      const lim = mw / 2 - 12;
      const d = Math.hypot(mx, my);
      if (d > lim) {
        mx = (mx / d) * lim;
        my = (my / d) * lim;
      }
      mctx.fillStyle = obj.color;
      mctx.beginPath();
      mctx.arc(mx, my, 4.5, 0, Math.PI * 2);
      mctx.fill();
      mctx.strokeStyle = 'rgba(20, 26, 38, 0.8)';
      mctx.lineWidth = 1.5;
      mctx.stroke();
    }

    // Player arrow in world orientation (rotates naturally with minimap!)
    mctx.rotate(world.player.vehicle ? world.player.vehicle.angle : world.player.angle);
    mctx.fillStyle = '#fffef7';
    mctx.strokeStyle = 'rgba(20, 26, 38, 0.75)';
    mctx.lineWidth = 1.5;
    mctx.beginPath();
    mctx.moveTo(7, 0);
    mctx.lineTo(-4, -4.5);
    mctx.lineTo(-2, 0);
    mctx.lineTo(-4, 4.5);
    mctx.closePath();
    mctx.fill();
    mctx.stroke();

    mctx.restore();

    // North compass badge orbiting radar edge!
    const nx = mw / 2 + Math.sin(-this.camYaw) * (mw / 2 - 12);
    const ny = mh / 2 - Math.cos(-this.camYaw) * (mh / 2 - 12);
    mctx.fillStyle = 'rgba(22, 29, 42, 0.85)';
    mctx.beginPath();
    mctx.arc(nx, ny, 8, 0, Math.PI * 2);
    mctx.fill();
    mctx.fillStyle = '#f27474';
    mctx.font = '800 9px "Trebuchet MS", sans-serif';
    mctx.textAlign = 'center';
    mctx.fillText('N', nx, ny + 3.2);
  }
}
