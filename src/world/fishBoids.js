import * as THREE from 'three';
import { clamp, mulberry32, smoothstep } from '../math/noise.js';

export const FISH_SPECIES = Object.freeze({
  anthias: { name: 'Lyretail anthias', speed: 1.50, size: [0.38, 0.53] },
  chromis: { name: 'Blue-green chromis', speed: 1.30, size: [0.34, 0.46] },
  butterfly: { name: 'Reef butterflyfish', speed: 1.12, size: [0.47, 0.61] }
});

const FIXED_STEP = 1 / 30;
const PLAYER_RADIUS = 11.5;
const PLAYER_PERSONAL_SPACE = 1.35;
const EPS = 0.65;

/**
 * Fixed-step 3D flock dynamics, independent of the renderer. Fish align with
 * their own school, separate instead of interpenetrating, cohere to a slowly
 * roaming shoal, feel out cave walls with a forward SDF probe and dart around
 * the player. Seeded, with no per-frame random jitter or frame-rate coupling.
 * The SDF is POSITIVE in swimmable water and NEGATIVE inside solid reef.
 */
export function createFishBoids(habitats, seed, sampleSDF, surfaceY = 22) {
  const rng = mulberry32((seed ^ 0x49b5e41f) >>> 0);
  const schools = [];
  const fish = [];
  let ticks = 0;
  let time = 0;
  let accumulator = 0;

  function sdf(x, y, z) {
    return sampleSDF(x, y, z);
  }

  function safeSpawn(center, radius, size) {
    for (let attempt = 0; attempt < 40; attempt++) {
      const angle = rng() * Math.PI * 2;
      const r = (0.18 + Math.sqrt(rng()) * 0.48) * radius;
      const x = center.x + Math.cos(angle) * r;
      const y = clamp(center.y + (rng() - 0.5) * 3.4,
        -13.0, surfaceY - 2.4);
      const z = center.z + Math.sin(angle) * r;
      if (sdf(x, y, z) > size * 0.75 + 1.0) {
        return new THREE.Vector3(x, y, z);
      }
    }
    // An unsuitable candidate site is skipped, never materialized in rock.
    if (sdf(center.x, center.y, center.z) > size * 0.75 + 1.0) {
      return new THREE.Vector3(center.x, center.y, center.z);
    }
    return null;
  }

  for (let si = 0; si < habitats.length; si++) {
    const h = habitats[si];
    const species = FISH_SPECIES[h.species];
    if (!species) throw new Error(`Unknown fish species: ${h.species}`);
    const center = new THREE.Vector3(h.x, h.y, h.z);
    const school = {
      id: si,
      species: h.species,
      center,
      centroid: center.clone(),
      radius: h.radius ?? 10,
      phase: rng() * Math.PI * 2,
      handedness: rng() < 0.5 ? -1 : 1,
      members: []
    };
    const heading = rng() * Math.PI * 2;
    for (let i = 0; i < h.count; i++) {
      const size = species.size[0] + rng() * (species.size[1] - species.size[0]);
      const position = safeSpawn(center, school.radius, size);
      if (!position) continue;
      const a = heading + (rng() - 0.5) * 1.35;
      const baseSpeed = species.speed * (0.81 + rng() * 0.36);
      const velocity = new THREE.Vector3(Math.cos(a) * baseSpeed,
        (rng() - 0.5) * 0.23, Math.sin(a) * baseSpeed);
      const member = {
        id: fish.length, schoolId: si, species: h.species,
        position, velocity, size, baseSpeed,
        phase: rng() * Math.PI * 2,
        flee: 0, turnBank: 0,
        steering: new THREE.Vector3(),
        rockAvoid: new THREE.Vector3()
      };
      school.members.push(member);
      fish.push(member);
    }
    if (school.members.length) schools.push(school);
  }

  function caveGradient(x, y, z, out) {
    const dx = sdf(x + EPS, y, z) - sdf(x - EPS, y, z);
    const dy = sdf(x, y + EPS, z) - sdf(x, y - EPS, z);
    const dz = sdf(x, y, z + EPS) - sdf(x, y, z - EPS);
    out.set(dx, dy, dz);
    if (out.lengthSq() < 1e-5) out.set(0, 1, 0);
    return out.normalize();
  }

  function simulate(playerPosition) {
    time += FIXED_STEP;
    ticks++;

    // Calculate steering from a snapshot of positions/velocities before any
    // member moves; simulation order never affects the shoal's topology.
    for (const school of schools) {
      const members = school.members;
      const orbitX = school.center.x +
        Math.sin(time * 0.22 + school.phase) * school.radius * 0.24;
      const orbitZ = school.center.z +
        Math.cos(time * 0.17 + school.phase) * school.radius * 0.22;
      const orbitY = school.center.y + Math.sin(time * 0.30 + school.phase) * 0.6;

      for (const f of members) {
        const { position: p, velocity: v, steering: s } = f;
        let separateX = 0, separateY = 0, separateZ = 0;
        let alignX = 0, alignY = 0, alignZ = 0;
        let centerX = 0, centerY = 0, centerZ = 0;
        let nearCount = 0;
        for (const other of members) {
          if (other === f) continue;
          const dx = p.x - other.position.x;
          const dy = p.y - other.position.y;
          const dz = p.z - other.position.z;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > 64) continue;
          if (d2 < 7.3) {
            const repulse = 1 / Math.max(d2, 0.32);
            separateX += dx * repulse;
            separateY += dy * repulse;
            separateZ += dz * repulse;
          }
          nearCount++;
          alignX += other.velocity.x;
          alignY += other.velocity.y;
          alignZ += other.velocity.z;
          centerX += other.position.x;
          centerY += other.position.y;
          centerZ += other.position.z;
        }

        s.set(separateX * 2.4, separateY * 1.9, separateZ * 2.4);
        if (nearCount) {
          const inv = 1 / nearCount;
          s.x += (alignX * inv - v.x) * 0.82 +
            (centerX * inv - p.x) * 0.16;
          s.y += (alignY * inv - v.y) * 0.65 +
            (centerY * inv - p.y) * 0.12;
          s.z += (alignZ * inv - v.z) * 0.82 +
            (centerZ * inv - p.z) * 0.16;
        }

        // Weak, living home-field; stronger only at the edge of the chamber.
        const homeDx = orbitX - p.x;
        const homeDy = orbitY - p.y;
        const homeDz = orbitZ - p.z;
        const homeD = Math.hypot(homeDx, homeDz);
        const homeStrength = 0.09 +
          smoothstep(school.radius * 0.50, school.radius * 1.5, homeD) * 0.80;
        s.x += homeDx * homeStrength;
        s.y += homeDy * 0.36;
        s.z += homeDz * homeStrength;
        s.x += Math.sin(time * 0.78 + f.phase) * 0.18;
        s.z += Math.cos(time * 0.64 + f.phase * 1.3) * 0.18;

        // Escape is a 3-D, side-stepping maneuver, not teleportation or an
        // instantaneous 180° turn. Each school peels around a different side.
        if (playerPosition) {
          const dx = p.x - playerPosition.x;
          const dy = (p.y - playerPosition.y) * 0.82;
          const dz = p.z - playerPosition.z;
          const distance = Math.hypot(dx, dy, dz);
          const alarm = 1 - smoothstep(2.8, PLAYER_RADIUS, distance);
          f.flee = Math.max(f.flee * Math.exp(-FIXED_STEP * 1.7), alarm);
          if (alarm > 0) {
            const horizontal = Math.hypot(dx, dz) || 1;
            const invD = 1 / Math.max(distance, 0.35);
            const sign = school.handedness;
            const avoid = alarm * 13.0;
            s.x += (dx * invD * 0.92 - dz / horizontal * sign * 0.64) * avoid;
            s.y += dy * invD * avoid * 0.62;
            s.z += (dz * invD * 0.92 + dx / horizontal * sign * 0.64) * avoid;
          }
        } else {
          f.flee *= Math.exp(-FIXED_STEP * 1.7);
        }

        // Predict a fish-length or two ahead; use the ACTUAL cave SDF so a
        // shoal bends around rock pillars and cannot leave through cave walls.
        if ((ticks + f.id) % 3 === 0) {
          const look = 0.85 + f.flee * 0.24;
          const px = p.x + v.x * look;
          const py = p.y + v.y * look;
          const pz = p.z + v.z * look;
          const clearance = sdf(px, py, pz);
          if (clearance < 4.9) {
            caveGradient(px, py, pz, f.rockAvoid);
            f.rockAvoid.multiplyScalar(
              clamp((4.9 - clearance) / 3.9, 0, 2.0) * 10.5);
          } else {
            f.rockAvoid.multiplyScalar(0.32);
          }
        }
        s.add(f.rockAvoid);
        // Avoid breaching the surface, even when FreeLook flies above it.
        if (p.y > surfaceY - 3.5) s.y -= (p.y - (surfaceY - 3.5)) * 4;
        s.clampLength(0, 24.0);
      }
    }

    for (const school of schools) {
      const centroid = school.centroid.set(0, 0, 0);
      for (const f of school.members) {
        const oldX = f.velocity.x;
        const oldZ = f.velocity.z;
        f.velocity.addScaledVector(f.steering, FIXED_STEP);
        const desiredSpeed = f.baseSpeed * (1.0 + f.flee * 1.75);
        if (f.velocity.lengthSq() < 0.012) f.velocity.set(1, 0, 0);
        f.velocity.setLength(THREE.MathUtils.lerp(
          f.velocity.length(), desiredSpeed, 0.16 + f.flee * 0.10));
        f.velocity.y = clamp(f.velocity.y, -desiredSpeed * 0.35,
          desiredSpeed * 0.35);
        f.position.addScaledVector(f.velocity, FIXED_STEP);

        const p = f.position;
        p.y = Math.min(p.y, surfaceY - 2.2);
        // Resolve a penetrating fish against the same SDF as the diver.
        // Near-wall fish sample more often; open-water fish less often.
        if (f.rockAvoid.lengthSq() > 0.5 || (ticks + f.id) % 4 === 0) {
          const d = sdf(p.x, p.y, p.z);
          const minClearance = f.size * 0.72 + 0.45;
          if (d < minClearance) {
            caveGradient(p.x, p.y, p.z, f.rockAvoid);
            p.addScaledVector(f.rockAvoid, minClearance - d + 0.12);
            f.velocity.addScaledVector(f.rockAvoid, 0.45);
            f.rockAvoid.multiplyScalar(7.0);
          }
        }

        // The wide alarm radius makes a shoal turn *before* the diver arrives;
        // this short-range constraint covers fast FreeLook dives and camera
        // presets. Redirect inward velocity into a sideways swim instead of
        // letting even one frame put a fish through the first-person camera.
        if (playerPosition) {
          const dx = p.x - playerPosition.x;
          const dy = p.y - playerPosition.y;
          const dz = p.z - playerPosition.z;
          const distance = Math.hypot(dx, dy, dz);
          const clearance = PLAYER_PERSONAL_SPACE + f.size * 1.35;
          if (distance < clearance) {
            const inv = distance > 1e-5 ? 1 / distance : 0;
            const nx = inv ? dx * inv : Math.cos(f.phase);
            const ny = inv ? dy * inv : 0;
            const nz = inv ? dz * inv : Math.sin(f.phase);
            p.x += nx * (clearance - distance);
            p.y += ny * (clearance - distance);
            p.z += nz * (clearance - distance);
            // At the surface, finish the deflection sideways instead of
            // pushing a fleeing fish out of the water.
            p.y = Math.min(p.y, surfaceY - 2.2);
            const height = p.y - playerPosition.y;
            const neededHorizontalSq = clearance * clearance - height * height;
            if (neededHorizontalSq > 0) {
              const hx = p.x - playerPosition.x;
              const hz = p.z - playerPosition.z;
              const horizontal = Math.hypot(hx, hz);
              const needed = Math.sqrt(neededHorizontalSq);
              if (horizontal < needed) {
                const ux = horizontal > 1e-5 ? hx / horizontal : Math.cos(f.phase);
                const uz = horizontal > 1e-5 ? hz / horizontal : Math.sin(f.phase);
                p.x = playerPosition.x + ux * needed;
                p.z = playerPosition.z + uz * needed;
              }
            }
            const inward = Math.min(0,
              f.velocity.x * nx + f.velocity.y * ny + f.velocity.z * nz);
            f.velocity.x -= inward * nx;
            f.velocity.y -= inward * ny;
            f.velocity.z -= inward * nz;
            const horizontal = Math.hypot(nx, nz);
            const tx = horizontal > 1e-5 ? -nz / horizontal : Math.cos(f.phase);
            const tz = horizontal > 1e-5 ? nx / horizontal : Math.sin(f.phase);
            f.velocity.x += tx * school.handedness * 0.85;
            f.velocity.z += tz * school.handedness * 0.85;
            f.flee = Math.max(f.flee, 0.85);
            f.velocity.setLength(f.baseSpeed * (1 + f.flee * 1.75));
          }
        }
        const turn = oldX * f.velocity.z - oldZ * f.velocity.x;
        f.turnBank += (clamp(turn * 0.15, -0.27, 0.27) - f.turnBank) * 0.20;
        centroid.add(p);
      }
      centroid.multiplyScalar(1 / school.members.length);
    }
  }

  return {
    fish, schools,
    update(dt, playerPosition = null) {
      accumulator = Math.min(accumulator + Math.max(0, Math.min(dt, 0.12)),
        FIXED_STEP * 3);
      while (accumulator + 1e-9 >= FIXED_STEP) {
        simulate(playerPosition);
        accumulator -= FIXED_STEP;
      }
    },
    get elapsed() { return time; }
  };
}
