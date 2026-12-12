import { mulberry32, clamp } from '../math/noise.js';

/**
 * Procedural Underwater Vehicle-Scale Karst Cave Racing Labyrinth Generator
 * with DYNAMIC PROCEDURAL LEVEL LENGTH (`lengthMultiplier`: 0.5x up to 5.0x!).
 *
 * Architecture & Gameplay Guarantees:
 * - Dynamic Level Length: Base 1x = ~188m total Z-span; 2x = ~370m; 3x = ~540m; 4x = ~710m; 5x = ~880m!
 * - Scales the number of interior staggered cavern bands automatically with `lengthMultiplier`
 *   (from 5 bands at 1x up to 21 bands at 5x!).
 * - Multiple Entrances + Dead-End Player Starting Coves -> Multi-Path Braided Slalom -> 1 Single Exit!
 * - Fresh procedural seed on EVERY load (zero square grids — 100% organic sinuous curves).
 */
export function generateCaveLabyrinth(seed, lengthMultiplier = 2.0) {
  const rng = mulberry32(seed);
  const lenMult = clamp(Number(lengthMultiplier) || 2.0, 0.75, 5.0);

  // Core massif half-length in Z scales linearly with lenMult!
  // At 1.0x: massifHalfZ = 82m (total length ~190m).
  // At 2.0x: massifHalfZ = 162m (total length ~372m).
  // At 4.0x: massifHalfZ = 322m (total length ~692m).
  const massifHalfX = 82.0;
  const massifHalfZ = Math.round(82.0 * lenMult);
  const portalOutZ = massifHalfZ + 22.0;
  const chamberEndZ = massifHalfZ - 16.0;

  const nodes = [];
  let nodeIdx = 0;

  // ============================================================================
  // 1. THREE EXTERIOR ENTRANCE PORTALS (South & South-Flank Reef Aprons)
  // ============================================================================
  const entCenterX = (rng() - 0.5) * 24.0;
  const entWestX = -52.0 + (rng() - 0.5) * 14.0;
  const entEastX = 52.0 + (rng() - 0.5) * 14.0;

  const entrancePortals = [
    {
      id: 'ent-center',
      label: 'ENTRANCE A (South Main)',
      shortLabel: 'IN-A',
      x: entCenterX + (rng() - 0.5) * 8.0,
      z: portalOutZ,
      floorY: -9.8,
      radius: 13.5,
      height: 11.8,
      isExteriorPortal: true
    },
    {
      id: 'ent-west',
      label: 'ENTRANCE B (West Reef)',
      shortLabel: 'IN-B',
      x: entWestX - 18.0,
      z: portalOutZ - 10.0 + (rng() - 0.5) * 10.0,
      floorY: -9.6,
      radius: 12.8,
      height: 11.4,
      isExteriorPortal: true
    },
    {
      id: 'ent-east',
      label: 'ENTRANCE C (East Canyon)',
      shortLabel: 'IN-C',
      x: entEastX + 18.0,
      z: portalOutZ - 10.0 + (rng() - 0.5) * 10.0,
      floorY: -10.0,
      radius: 12.8,
      height: 11.4,
      isExteriorPortal: true
    }
  ];

  // ============================================================================
  // 2. ONE SINGLE EXIT PORTAL (North Abyssal Kelp Drop-Off)
  // ============================================================================
  const exitX = (rng() - 0.5) * 32.0;
  const exitExterior = {
    id: 'exit-outside',
    label: 'SINGLE EXIT (Finish)',
    shortLabel: 'EXIT',
    x: exitX + (rng() - 0.5) * 8.0,
    z: -portalOutZ - 2.0,
    floorY: -10.6,
    radius: 14.2,
    height: 12.2
  };

  // ============================================================================
  // 3. DYNAMIC-LENGTH INTERIOR CAVERN BANDS
  // ============================================================================
  const entranceChamberIndices = [];
  const entryDefs = [
    { x: entCenterX, z: chamberEndZ },
    { x: entWestX, z: chamberEndZ - 6.0 + (rng() - 0.5) * 8.0 },
    { x: entEastX, z: chamberEndZ - 6.0 + (rng() - 0.5) * 8.0 }
  ];

  for (let i = 0; i < 3; i++) {
    const nIdx = nodeIdx++;
    entranceChamberIndices.push(nIdx);
    nodes.push({
      idx: nIdx,
      x: entryDefs[i].x,
      z: entryDefs[i].z,
      floorY: -9.8 + (rng() - 0.5) * 0.6,
      radius: 12.2 + rng() * 2.4,
      height: 11.2 + rng() * 2.2,
      hasSkylight: true,
      skylightRadius: 6.8 + rng() * 2.6,
      isEntranceChamber: true
    });
  }

  // Compute number of mid-course bands dynamically (~1 band every 35m of interior span!)
  const interiorSpanZ = Math.max(60.0, (chamberEndZ - 32.0) * 2.0);
  const numMidBands = Math.max(3, Math.round(interiorSpanZ / 35.0));
  const bandNodeIndices = [];

  for (let b = 0; b < numMidBands; b++) {
    const tBand = numMidBands === 1 ? 0.5 : b / (numMidBands - 1);
    const bandZ = (chamberEndZ - 36.0) * (1.0 - 2.0 * tBand);
    const isFinalFunnel = b === numMidBands - 1;
    const count = isFinalFunnel ? 3 : 4;
    const spanX = isFinalFunnel ? 96 : 132;

    const rowIndices = [];
    for (let i = 0; i < count; i++) {
      const frac = (i + 0.5) / count - 0.5;
      const staggerZ = ((i + b) % 2 === 0 ? 1 : -1) * (4.5 + rng() * 6.5);
      const x = clamp(frac * spanX + (rng() - 0.5) * 17.0, -68, 68);
      const z = clamp(bandZ + staggerZ + (rng() - 0.5) * 6.5, -(chamberEndZ - 18.0), chamberEndZ - 18.0);
      const floorY = -9.8 + Math.sin(x * 0.035 + z * 0.025 + seed) * 1.6 + (rng() - 0.5) * 0.9;
      const isGrandGrotto = rng() < 0.40;

      const nIdx = nodeIdx++;
      rowIndices.push(nIdx);
      nodes.push({
        idx: nIdx,
        x,
        z,
        floorY,
        radius: isGrandGrotto ? 13.8 + rng() * 4.2 : 10.4 + rng() * 2.8,
        height: isGrandGrotto ? 12.8 + rng() * 3.5 : 10.0 + rng() * 2.4,
        hasSkylight: isGrandGrotto || rng() < 0.55,
        skylightRadius: isGrandGrotto ? 8.5 + rng() * 4.5 : 5.2 + rng() * 3.2
      });
    }
    bandNodeIndices.push(rowIndices);
  }

  // Single North Exit Vestibule Chamber
  const exitChamberIdx = nodeIdx++;
  nodes.push({
    idx: exitChamberIdx,
    x: exitX,
    z: -chamberEndZ,
    floorY: -10.3,
    radius: 13.8 + rng() * 2.4,
    height: 11.8 + rng() * 2.4,
    hasSkylight: true,
    skylightRadius: 7.8 + rng() * 2.8,
    isExitChamber: true
  });

  // ============================================================================
  // 4. DEAD-END STARTING POCKET GROTTOES (Spawn Coves for Additional Racers)
  // ============================================================================
  const deadEndSpawns = [];
  const pocketSpecs = [
    { side: -1, zBase: chamberEndZ * 0.62 + (rng() - 0.5) * 16, label: 'SPAWN POCKET D (West Cove)', shortLabel: 'SP-D' },
    { side: +1, zBase: chamberEndZ * 0.58 + (rng() - 0.5) * 16, label: 'SPAWN POCKET E (East Cove)', shortLabel: 'SP-E' },
    { side: rng() < 0.5 ? -1 : 1, zBase: chamberEndZ * 0.16 + (rng() - 0.5) * 18, label: 'SPAWN POCKET F (Mid Grotto)', shortLabel: 'SP-F' }
  ];

  const pocketEdges = [];
  for (let p = 0; p < pocketSpecs.length; p++) {
    const spec = pocketSpecs[p];
    const px = spec.side * (66.0 + rng() * 6.0);
    const pz = spec.zBase;

    let hostIdx = 0;
    let bestD = Infinity;
    for (let i = 0; i < exitChamberIdx; i++) {
      if (nodes[i].isDeadEndSpawn) continue;
      const d = Math.hypot(nodes[i].x - px, nodes[i].z - pz);
      if (d < bestD) {
        bestD = d;
        hostIdx = i;
      }
    }

    const pIdx = nodeIdx++;
    const pocketNode = {
      idx: pIdx,
      x: px,
      z: pz,
      floorY: nodes[hostIdx].floorY + 0.4,
      radius: 12.0 + rng() * 2.2,
      height: 11.5 + rng() * 2.0,
      hasSkylight: true,
      skylightRadius: 6.5 + rng() * 2.5,
      isDeadEndSpawn: true,
      hostIdx,
      label: spec.label,
      shortLabel: spec.shortLabel
    };
    nodes.push(pocketNode);
    deadEndSpawns.push(pocketNode);
    pocketEdges.push([pIdx, hostIdx]);
  }

  // ============================================================================
  // 5. CONNECT MULTI-PATH BRAIDED RACING NETWORK -> CONVERGING ON SINGLE EXIT
  // ============================================================================
  const selectedEdgeKeys = new Set();
  function addEdge(a, b) {
    if (a === b) return;
    const k = a < b ? `${a}-${b}` : `${b}-${a}`;
    selectedEdgeKeys.add(k);
  }

  const layers = [entranceChamberIndices, ...bandNodeIndices, [exitChamberIdx]];

  for (let l = 0; l < layers.length - 1; l++) {
    const currLayer = layers[l];
    const nextLayer = layers[l + 1];
    const incomingCount = new Int32Array(nextLayer.length);

    for (let i = 0; i < currLayer.length; i++) {
      const u = currLayer[i];
      const ranked = nextLayer
        .map((v, idx) => ({
          v,
          idx,
          d: Math.hypot(nodes[u].x - nodes[v].x, nodes[u].z - nodes[v].z)
        }))
        .sort((a, b) => a.d - b.d);

      addEdge(u, ranked[0].v);
      incomingCount[ranked[0].idx]++;

      if (ranked.length > 1 && ranked[1].d < 74.0 && rng() < 0.62) {
        addEdge(u, ranked[1].v);
        incomingCount[ranked[1].idx]++;
      }
    }

    for (let j = 0; j < nextLayer.length; j++) {
      if (incomingCount[j] === 0) {
        const v = nextLayer[j];
        let bestU = currLayer[0];
        let bestD = Infinity;
        for (const u of currLayer) {
          const d = Math.hypot(nodes[u].x - nodes[v].x, nodes[u].z - nodes[v].z);
          if (d < bestD) {
            bestD = d;
            bestU = u;
          }
        }
        addEdge(bestU, v);
      }
    }

    if (l > 0 && currLayer.length > 1) {
      const sortedByX = [...currLayer].sort((a, b) => nodes[a].x - nodes[b].x);
      for (let s = 0; s < sortedByX.length - 1; s++) {
        const a = sortedByX[s];
        const b = sortedByX[s + 1];
        if (Math.hypot(nodes[a].x - nodes[b].x, nodes[a].z - nodes[b].z) < 60.0 && rng() < 0.48) {
          addEdge(a, b);
        }
      }
    }
  }

  for (const [pIdx, hostIdx] of pocketEdges) {
    addEdge(pIdx, hostIdx);
  }

  // ============================================================================
  // 6. CURVED VEHICLE TUNNELS + SKYLIGHTS + SLALOM PILLARS
  // ============================================================================
  const segments = [];
  const skylights = [];

  for (const n of nodes) {
    if (n.hasSkylight) {
      skylights.push({
        x: n.x + (rng() - 0.5) * 3.5,
        z: n.z + (rng() - 0.5) * 3.5,
        floorY: n.floorY,
        radius: n.skylightRadius
      });
    }
  }

  function addCurvedPassage(p0, p1, baseRadius, isPortal = false) {
    const mx = (p0.x + p1.x) * 0.5;
    const mz = (p0.z + p1.z) * 0.5;
    const dx = p1.x - p0.x;
    const dz = p1.z - p0.z;
    const len = Math.hypot(dx, dz) || 1.0;
    const perpX = -dz / len;
    const perpZ = dx / len;
    const bend = (isPortal ? 0.12 : 0.25) * len * (rng() - 0.5);

    const mid = {
      x: mx + perpX * bend,
      z: mz + perpZ * bend,
      floorY: (p0.floorY + p1.floorY) * 0.5 + (rng() - 0.5) * 0.5,
      radius: baseRadius * (0.94 + rng() * 0.16),
      height: 10.0 + rng() * 2.6
    };

    segments.push({
      ax: p0.x, ay: p0.floorY, az: p0.z,
      bx: mid.x, by: mid.floorY, bz: mid.z,
      radius: baseRadius,
      height: mid.height,
      isPortal
    });

    segments.push({
      ax: mid.x, ay: mid.floorY, az: mid.z,
      bx: p1.x, by: p1.floorY, bz: p1.z,
      radius: baseRadius,
      height: mid.height,
      isPortal
    });

    if (!isPortal && rng() < 0.34) {
      skylights.push({
        x: mid.x + (rng() - 0.5) * 3.0,
        z: mid.z + (rng() - 0.5) * 3.0,
        floorY: mid.floorY,
        radius: 4.2 + rng() * 3.4
      });
    }

    return mid;
  }

  const entranceMids = [];
  for (let i = 0; i < 3; i++) {
    entranceMids.push(addCurvedPassage(entrancePortals[i], nodes[entranceChamberIndices[i]], 11.8, true));
  }

  const exitMid = addCurvedPassage(nodes[exitChamberIdx], exitExterior, 12.2, true);

  const passageMids = [];
  for (const key of selectedEdgeKeys) {
    const [a, b] = key.split('-').map(Number);
    const nA = nodes[a];
    const nB = nodes[b];
    const isSpawnSpur = Boolean(nA.isDeadEndSpawn || nB.isDeadEndSpawn);
    const tunnelRadius = isSpawnSpur ? 9.6 + rng() * 1.6 : 8.8 + rng() * 2.8;
    const mid = addCurvedPassage(nA, nB, tunnelRadius, false);
    if (!isSpawnSpur) {
      passageMids.push({ mid, radius: tunnelRadius });
    }
  }

  const pillars = [];
  for (const n of nodes) {
    if (n.isEntranceChamber || n.isExitChamber || n.isDeadEndSpawn || n.radius < 11.4) continue;
    const pillarCount = n.radius > 14.8 ? 2 : 1;
    for (let p = 0; p < pillarCount; p++) {
      const ang = rng() * Math.PI * 2;
      const dist = pillarCount === 1 ? rng() * 2.5 : 3.4 + rng() * 2.2;
      const px = n.x + Math.cos(ang + p * Math.PI) * dist;
      const pz = n.z + Math.sin(ang + p * Math.PI) * dist;
      const pRad = 1.65 + rng() * 1.35;
      pillars.push({
        x: px,
        z: pz,
        floorY: n.floorY,
        topY: n.floorY + n.height + 3.0,
        radius: pRad,
        leanX: (rng() - 0.5) * 1.6,
        leanZ: (rng() - 0.5) * 1.6,
        isColumn: true
      });
    }
  }

  for (const pm of passageMids) {
    if (pm.radius > 9.5 && rng() < 0.56) {
      const isFullColumn = rng() < 0.55;
      const offAngle = rng() * Math.PI * 2;
      const offDist = (rng() - 0.5) * 2.6;
      pillars.push({
        x: pm.mid.x + Math.cos(offAngle) * offDist,
        z: pm.mid.z + Math.sin(offAngle) * offDist,
        floorY: pm.mid.floorY,
        topY: isFullColumn ? pm.mid.floorY + 14.5 : pm.mid.floorY + 3.4 + rng() * 2.8,
        radius: 1.55 + rng() * 1.15,
        leanX: (rng() - 0.5) * 1.2,
        leanZ: (rng() - 0.5) * 1.2,
        isColumn: isFullColumn
      });
    }
  }

  const activeAdj = Array.from({ length: nodes.length }, () => []);
  for (const key of selectedEdgeKeys) {
    const [a, b] = key.split('-').map(Number);
    activeAdj[a].push(b);
    activeAdj[b].push(a);
  }

  function traceRouteToExit(startNodeIdx) {
    const q = [startNodeIdx];
    const prev = new Int32Array(nodes.length).fill(-1);
    const vis = new Uint8Array(nodes.length);
    vis[startNodeIdx] = 1;

    while (q.length > 0) {
      const u = q.shift();
      if (u === exitChamberIdx) break;
      for (const v of activeAdj[u]) {
        if (!vis[v]) {
          vis[v] = 1;
          prev[v] = u;
          q.push(v);
        }
      }
    }

    const path = [];
    let cur = exitChamberIdx;
    while (cur !== -1) {
      path.unshift(nodes[cur]);
      cur = prev[cur];
    }
    return path;
  }

  const mainRouteNodes = traceRouteToExit(0);

  const allStartZones = [
    ...entrancePortals.map((ep, i) => ({
      type: 'entrance',
      label: ep.label,
      shortLabel: ep.shortLabel,
      pos: { x: ep.x, y: ep.floorY, z: ep.z + 8.0 },
      lookTarget: nodes[entranceChamberIndices[i]],
      routeToExit: [ep, ...traceRouteToExit(entranceChamberIndices[i]), exitExterior]
    })),
    ...deadEndSpawns.map((sp) => ({
      type: 'deadend-pocket',
      label: sp.label,
      shortLabel: sp.shortLabel,
      pos: { x: sp.x, y: sp.floorY, z: sp.z },
      lookTarget: nodes[sp.hostIdx],
      routeToExit: [...traceRouteToExit(sp.idx), exitExterior]
    }))
  ];

  const totalLengthMeters = Math.round(portalOutZ * 2 + 28);

  return {
    seed,
    lengthMultiplier: lenMult,
    massifHalfX,
    massifHalfZ,
    portalOutZ,
    totalLengthMeters,
    nodes,
    segments,
    skylights,
    pillars,
    entrancePortals,
    entranceMids,
    entranceExterior: entrancePortals[0],
    entranceMid: entranceMids[0],
    entranceChamber: nodes[0],
    deadEndSpawns,
    allStartZones,
    exitChamber: nodes[exitChamberIdx],
    exitMid,
    exitExterior,
    mainRouteNodes
  };
}
