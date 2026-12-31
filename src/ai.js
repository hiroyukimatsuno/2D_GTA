// Traffic and police driving AI.
// Pure functions over the game world so they can be exercised directly by tests/run.mjs.
import { TILE, TILE_SIZE } from './constants.js';
import { NPC, Projectile, clamp, dist, normalizeAngle } from './entities.js';
import { sfx } from './audio.js';

export function driveTrafficAI(world, v, dt) {
  v.aiTurnCooldown -= dt;

  // 0. Off-Road Recovery: if ever knocked onto a sidewalk/plaza, steer straight back to nearest asphalt tile!
  if (!world.city.isRoad(v.x, v.y)) {
    const nearest = world.city.findNearestRoadCenter(v.x, v.y, 6);
    if (nearest) {
      const toRoad = Math.atan2(nearest.y - v.y, nearest.x - v.x);
      const diff = normalizeAngle(toRoad - v.angle);
      const steer = clamp(diff * 3.2, -1, 1);
      v.aiTargetAngle = Math.round(toRoad / (Math.PI / 2)) * (Math.PI / 2);
      v.applyDriving(dt, v.speed < 95 ? 0.5 : 0.1, steer, Math.abs(diff) > 1.1 && v.speed > 90, world);
      return;
    }
  }

  const snapCardinal = (a) => Math.round(a / (Math.PI / 2)) * (Math.PI / 2);
  const hasRoadInDir = (ang, d1 = 46, d2 = 88) =>
    world.city.isRoad(v.x + Math.cos(ang) * d1, v.y + Math.sin(ang) * d1) &&
    world.city.isRoad(v.x + Math.cos(ang) * d2, v.y + Math.sin(ang) * d2);

  // 1. Early Corner Lookahead (62px & 104px so cars slow down & turn BEFORE overshooting curbs!)
  const curDir = snapCardinal(v.aiTargetAngle);
  const dirX = Math.round(Math.cos(curDir));
  const dirY = Math.round(Math.sin(curDir));
  const roadAheadNear = world.city.isRoad(v.x + dirX * 58, v.y + dirY * 58);
  const roadAheadFar = world.city.isRoad(v.x + dirX * 102, v.y + dirY * 102);

  if (!roadAheadNear) {
    const leftDir = curDir - Math.PI / 2;
    const rightDir = curDir + Math.PI / 2;
    const backDir = curDir + Math.PI;
    const validTurns = [];
    // Prefer left turns slightly in Japanese left-hand traffic (tighter, zero oncoming lane crossing!)
    if (hasRoadInDir(leftDir, 42, 76)) validTurns.push(leftDir, leftDir);
    if (hasRoadInDir(rightDir, 56, 96)) validTurns.push(rightDir);

    if (validTurns.length > 0) {
      v.aiTargetAngle = validTurns[Math.floor(Math.random() * validTurns.length)];
      v.aiTurnCooldown = 1.8;
    } else if (world.city.isRoad(v.x + Math.cos(backDir) * 48, v.y + Math.sin(backDir) * 48)) {
      v.aiTargetAngle = backDir;
      v.aiTurnCooldown = 1.8;
    }
  } else if (v.aiTurnCooldown <= 0) {
    for (const inter of world.city.intersections) {
      if (dist(v.x, v.y, inter.x, inter.y) < 36) {
        const candidates = [curDir, curDir, curDir];
        if (hasRoadInDir(curDir - Math.PI / 2, 46, 88)) candidates.push(curDir - Math.PI / 2);
        if (hasRoadInDir(curDir + Math.PI / 2, 58, 96)) candidates.push(curDir + Math.PI / 2);
        v.aiTargetAngle = candidates[Math.floor(Math.random() * candidates.length)];
        v.aiTurnCooldown = 2.6;
        break;
      }
    }
  }

  // 2. Obey Red/Yellow Shinjuku Traffic Signals (except getaway/convoy mission targets!)
  if (!v.missionTarget && world.city.shouldStopForTrafficLight(v.x, v.y, v.angle)) {
    v.applyDriving(dt, -0.35, 0, true, world);
    return;
  }

  // 3. Stop smoothly with generous 1.5-car queue spacing (50px & 82px) so red-light queues NEVER rear-end onto sidewalks!
  let blockedByActor = false;
  for (const lookDist of [44, 78]) {
    const lookX = v.x + Math.cos(v.angle) * lookDist;
    const lookY = v.y + Math.sin(v.angle) * lookDist;
    if (dist(lookX, lookY, world.player.x, world.player.y) < 34) {
      blockedByActor = true;
      break;
    }
    for (const other of world.vehicles) {
      if (other === v || (other.isHeli && other.altitude > 18)) continue;
      const dOther = dist(lookX, lookY, other.x, other.y);
      if (dOther < 36) {
        const sameHeading = Math.cos(v.angle - other.angle) > -0.35;
        if (sameHeading || dOther < 22) {
          blockedByActor = true;
          break;
        }
      }
    }
    if (blockedByActor) break;
  }

  if (blockedByActor) {
    v.applyDriving(dt, -0.35, 0, true, world);
    return;
  }

  // 4. Japanese Left-Hand Lane-Center Tracking (locks vehicle cleanly onto the center of its left-hand tile lane!)
  const targetDir = snapCardinal(v.aiTargetAngle);
  let diff = normalizeAngle(targetDir - v.angle);
  let laneSteer = 0;

  if (Math.abs(diff) < 0.5) {
    const c = Math.floor(v.x / TILE_SIZE);
    const r = Math.floor(v.y / TILE_SIZE);
    const tdx = Math.round(Math.cos(targetDir));
    const tdy = Math.round(Math.sin(targetDir));
    // Left vector relative to travel direction (tdx, tdy) is (tdy, -tdx)
    const leftC = c + tdy;
    const leftR = r - tdx;
    const hasLeftLane = world.city.grid[leftR]?.[leftC] === TILE.ROAD;
    const targetC = hasLeftLane ? leftC : c;
    const targetR = hasLeftLane ? leftR : r;
    const laneCenterX = (targetC + 0.5) * TILE_SIZE;
    const laneCenterY = (targetR + 0.5) * TILE_SIZE;
    // Signed lateral offset: positive means target lane center is to the RIGHT of current position
    const rightVecX = -tdy;
    const rightVecY = tdx;
    const latErr = (laneCenterX - v.x) * rightVecX + (laneCenterY - v.y) * rightVecY;
    laneSteer = clamp(latErr * 0.028, -0.5, 0.5);
  }

  const steer = clamp(diff * 3.1 + laneSteer, -1, 1);
  const approachingCorner = !roadAheadFar || Math.abs(diff) > 0.4;
  const targetSpeed = approachingCorner ? 98 : v.missionTarget ? 245 : 185;
  const needBrake = approachingCorner && v.speed > 115;
  const throttle = needBrake ? -0.45 : v.speed < targetSpeed ? 0.58 : 0.1;
  v.applyDriving(dt, throttle, steer, needBrake, world);
}

export function drivePoliceAI(world, v, dt) {
  v.sirenOn = true;
  const dToPlayer = dist(v.x, v.y, world.player.x, world.player.y);

  // ★5 MPD Police Helicopter Aerial Pursuit & Searchlight Gunfire!
  if (v.isHeli) {
    const desiredAngle = Math.atan2(world.player.y - v.y, world.player.x - v.x);
    const diff = normalizeAngle(desiredAngle - v.angle);
    const steer = clamp(diff * 2.2, -1, 1);
    const throttle = dToPlayer > 175 ? 0.88 : dToPlayer < 105 ? -0.25 : 0.28;
    v.applyDriving(dt, throttle, steer, dToPlayer < 140, world);

    if (dToPlayer < 440 && v.weaponCooldown <= 0 && !world.player.dead) {
      v.weaponCooldown = 1.15;
      const spread = (Math.random() - 0.5) * 0.2;
      world.projectiles.push(
        new Projectile(
          v.x + Math.cos(desiredAngle) * 26,
          v.y + Math.sin(desiredAngle) * 26,
          desiredAngle + spread,
          720,
          10,
          460,
          'enemy',
          '#ffda55'
        )
      );
      sfx.gunshot('smg');
    }
    return;
  }

  // If close to player and player is on foot or slow, dismount cop(s) (SWAT dismounts 2 tactical officers!)
  if (dToPlayer < 170 && !v.dismountedCop && (!world.player.vehicle || world.player.vehicle.speed < 115)) {
    v.dismountedCop = true;
    const count = v.isSwat ? 2 : 1;
    for (let c = 0; c < count; c++) {
      const safe = world.city.resolveCircleCollision(v.x + 26 - c * 52, v.y + 26, 11);
      const cop = new NPC(safe.x, safe.y, 'cop');
      cop.state = 'chase';
      if (v.isSwat) {
        cop.hp = 105;
        cop.maxHp = 105;
        cop.shirtColor = '#1e3a5f';
      }
      world.npcs.push(cop);
    }
  }

  // 1. If knocked off-road onto a sidewalk/plaza (and not in immediate melee ramming range), recover onto asphalt!
  if (!world.city.isRoad(v.x, v.y) && dToPlayer > 110) {
    const nearest = world.city.findNearestRoadCenter(v.x, v.y, 6);
    if (nearest) {
      const toRoad = Math.atan2(nearest.y - v.y, nearest.x - v.x);
      const diff = normalizeAngle(toRoad - v.angle);
      v.aiTargetAngle = Math.round(toRoad / (Math.PI / 2)) * (Math.PI / 2);
      v.applyDriving(dt, v.speed < 130 ? 0.65 : 0.2, clamp(diff * 3.0, -1, 1), Math.abs(diff) > 1.1, world);
      return;
    }
  }

  // 2. Smart O-Guard & Road Network Pursuit Routing:
  //    If player is on the opposite side of the JR Viaduct (col 24), aim for the nearest O-Guard road underpass first!
  let goalX = world.player.x;
  let goalY = world.player.y;
  const viaductX = 24.5 * TILE_SIZE;
  if ((v.x - viaductX) * (world.player.x - viaductX) < 0 && Math.abs(v.x - viaductX) > 36) {
    const underpassYs = [12.5, 21.5, 36.5, 50.0, 61.5, 76.5].map((r) => r * TILE_SIZE);
    let bestUy = underpassYs[0];
    let bestScore = Infinity;
    for (const uy of underpassYs) {
      const score = Math.abs(v.y - uy) + Math.abs(world.player.y - uy) * 0.6;
      if (score < bestScore) {
        bestScore = score;
        bestUy = uy;
      }
    }
    goalX = viaductX;
    goalY = bestUy;
  }

  // Within 150px on clear line-of-sight, steer directly to intercept player; otherwise follow asphalt road grid!
  const directAngle = Math.atan2(goalY - v.y, goalX - v.x);
  v.aiTurnCooldown -= dt;

  if (dToPlayer > 150) {
    const curDir = Math.round(v.aiTargetAngle / (Math.PI / 2)) * (Math.PI / 2);
    const aheadRoad = world.city.isRoad(v.x + Math.cos(curDir) * 54, v.y + Math.sin(curDir) * 54);
    if (!aheadRoad || v.aiTurnCooldown <= 0) {
      const dirs = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
      let bestDir = curDir;
      let bestAlign = -Infinity;
      for (const cand of dirs) {
        // Avoid instant 180° U-turn unless road ahead is blocked
        if (aheadRoad && Math.cos(cand - curDir) < -0.5) continue;
        const okNear = world.city.isRoad(v.x + Math.cos(cand) * 48, v.y + Math.sin(cand) * 48);
        const okFar = world.city.isRoad(v.x + Math.cos(cand) * 88, v.y + Math.sin(cand) * 88);
        if (okNear && okFar) {
          const align = Math.cos(cand - directAngle);
          if (align > bestAlign) {
            bestAlign = align;
            bestDir = cand;
          }
        }
      }
      v.aiTargetAngle = bestDir;
      v.aiTurnCooldown = 0.55;
    }
  } else {
    v.aiTargetAngle = directAngle;
  }

  let diff = normalizeAngle(v.aiTargetAngle - v.angle);
  // Curb avoidance so speeding police cruisers stay cleanly on roads during chases
  const lRoad = world.city.isRoad(v.x + Math.cos(v.angle - Math.PI / 2) * 20, v.y + Math.sin(v.angle - Math.PI / 2) * 20);
  const rRoad = world.city.isRoad(v.x + Math.cos(v.angle + Math.PI / 2) * 20, v.y + Math.sin(v.angle + Math.PI / 2) * 20);
  let curbNudge = 0;
  if (!lRoad && rRoad) curbNudge = 0.35;
  else if (!rRoad && lRoad) curbNudge = -0.35;

  const steer = clamp(diff * 2.7 + curbNudge, -1, 1);
  const turning = Math.abs(diff) > 0.7;
  const throttle = dToPlayer < 95 ? 0.25 : turning && v.speed > 190 ? -0.25 : 0.94;
  v.applyDriving(dt, throttle, steer, Math.abs(diff) > 1.15 && v.speed > 175, world);
}

// Shared road-grid navigation helper toward (goalX, goalY), routing cleanly through JR O-Guard underpasses!
function steerRoadToward(world, v, dt, goalX, goalY, maxCruise = 0.88) {
  if (!world.city.isRoad(v.x, v.y)) {
    const nearest = world.city.findNearestRoadCenter(v.x, v.y, 6);
    if (nearest) {
      const toRoad = Math.atan2(nearest.y - v.y, nearest.x - v.x);
      const diff = normalizeAngle(toRoad - v.angle);
      v.aiTargetAngle = Math.round(toRoad / (Math.PI / 2)) * (Math.PI / 2);
      v.applyDriving(dt, v.speed < 120 ? 0.6 : 0.15, clamp(diff * 3.0, -1, 1), Math.abs(diff) > 1.1, world);
      return;
    }
  }

  let gx = goalX;
  let gy = goalY;
  const viaductX = 24.5 * TILE_SIZE;
  if ((v.x - viaductX) * (goalX - viaductX) < 0 && Math.abs(v.x - viaductX) > 36) {
    const underpassYs = [12.5, 21.5, 36.5, 50.0, 61.5, 76.5].map((r) => r * TILE_SIZE);
    let bestUy = underpassYs[0];
    let bestScore = Infinity;
    for (const uy of underpassYs) {
      const sc = Math.abs(v.y - uy) + Math.abs(goalY - uy) * 0.6;
      if (sc < bestScore) {
        bestScore = sc;
        bestUy = uy;
      }
    }
    gx = viaductX;
    gy = bestUy;
  }

  const directAngle = Math.atan2(gy - v.y, gx - v.x);
  v.aiTurnCooldown -= dt;
  const curDir = Math.round(v.aiTargetAngle / (Math.PI / 2)) * (Math.PI / 2);
  const aheadRoad = world.city.isRoad(v.x + Math.cos(curDir) * 56, v.y + Math.sin(curDir) * 56);
  if (!aheadRoad || v.aiTurnCooldown <= 0) {
    const dirs = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
    let bestDir = curDir;
    let bestAlign = -Infinity;
    for (const cand of dirs) {
      if (aheadRoad && Math.cos(cand - curDir) < -0.5) continue;
      if (
        world.city.isRoad(v.x + Math.cos(cand) * 48, v.y + Math.sin(cand) * 48) &&
        world.city.isRoad(v.x + Math.cos(cand) * 88, v.y + Math.sin(cand) * 88)
      ) {
        const align = Math.cos(cand - directAngle);
        if (align > bestAlign) {
          bestAlign = align;
          bestDir = cand;
        }
      }
    }
    v.aiTargetAngle = bestDir;
    v.aiTurnCooldown = 0.55;
  }

  const diff = normalizeAngle(v.aiTargetAngle - v.angle);
  const lRoad = world.city.isRoad(v.x + Math.cos(v.angle - Math.PI / 2) * 20, v.y + Math.sin(v.angle - Math.PI / 2) * 20);
  const rRoad = world.city.isRoad(v.x + Math.cos(v.angle + Math.PI / 2) * 20, v.y + Math.sin(v.angle + Math.PI / 2) * 20);
  let curbNudge = 0;
  if (!lRoad && rRoad) curbNudge = 0.35;
  else if (!rRoad && lRoad) curbNudge = -0.35;

  const steer = clamp(diff * 2.8 + curbNudge, -1, 1);
  const turning = Math.abs(diff) > 0.65;
  const throttle = turning && v.speed > 180 ? -0.25 : maxCruise;
  v.applyDriving(dt, throttle, steer, Math.abs(diff) > 1.1 && v.speed > 170, world);
}

// Competitive AI Rival Racer for Greater Shinjuku Street Race
export function driveRivalRaceAI(world, v, dt) {
  const m = world.missions.active;
  if (!m || m.type !== 'race' || v.racerLapDone) {
    v.driver = 'traffic';
    return;
  }
  const cp = m.checkpoints[v.racerCp];
  if (!cp) {
    v.racerLapDone = true;
    v.driver = 'traffic';
    return;
  }

  if (dist(v.x, v.y, cp.x, cp.y) < 92) {
    v.racerCp++;
    if (v.racerCp >= m.checkpoints.length) {
      v.racerLapDone = true;
      v.driver = 'traffic';
      return;
    }
  }
  const target = m.checkpoints[v.racerCp];
  steerRoadToward(world, v, dt, target.x, target.y, 0.86);
}

// Tokyo Fire Dept Ambulance & Firetruck Emergency Response AI
export function driveEmergencyAI(world, v, dt) {
  v.sirenOn = true;
  const t = v.emergencyTarget;
  if (!t) {
    v.sirenOn = false;
    v.driver = 'traffic';
    return;
  }

  const d = dist(v.x, v.y, t.x, t.y);
  if (d < 115) {
    v.applyDriving(dt, -0.3, 0, true, world);
    v.emergencyTimer += dt;

    if (v.isFiretruck) {
      v.sprayTimer -= dt;
      if (v.sprayTimer <= 0) {
        v.sprayTimer = 0.04;
        const ang = Math.atan2(t.y - v.y, t.x - v.x) + (Math.random() - 0.5) * 0.14;
        world.spawnParticle(
          v.x + Math.cos(ang) * 20,
          v.y + Math.sin(ang) * 20,
          Math.cos(ang) * 280,
          Math.sin(ang) * 280,
          '#bae6fd',
          6 + Math.random() * 4,
          0.42,
          'puff'
        );
      }
    } else if (v.isAmbulance) {
      v.sprayTimer -= dt;
      if (v.sprayTimer <= 0) {
        v.sprayTimer = 0.28;
        world.spawnParticle(t.x + (Math.random() - 0.5) * 16, t.y + (Math.random() - 0.5) * 16, 0, -28, '#6ef07c', 5, 0.45, 'dot');
      }
      if (!world.player.dead && world.player.hp < world.player.maxHp && dist(world.player.x, world.player.y, v.x, v.y) < 105 && !v._healedPlayer) {
        v._healedPlayer = true;
        world.player.hp = Math.min(world.player.maxHp, world.player.hp + 20);
        world.spawnFloatingText(world.player.x, world.player.y - 22, '+20 救急手当', '#6ef07c');
      }
    }

    if (v.emergencyTimer >= 4.5) {
      v.sirenOn = false;
      v.emergencyTarget = null;
      v.driver = 'traffic';
    }
    return;
  }

  steerRoadToward(world, v, dt, t.x, t.y, 0.84);
}
