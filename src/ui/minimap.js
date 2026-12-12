import { getActiveMaze } from '../world/sdfWorld.js';

/**
 * Dual-Biome Real-time Top-Down Procedural Radar / Minimap:
 * - Underwater Biome: Renders dynamic-length cave corridors, 6 player starts, slalom pillars & 1 Exit!
 * - D-Day Fortress Biome: Renders dynamic-length beachhead, zig-zag concrete trench lines, octagonal radar bunkers,
 *   armored turret towers, casemate bunkers, hill contours and five floodlit front-line Entry Gates!
 */
export function createMinimapRenderer(canvasEl) {
  if (!canvasEl) return { update() {} };
  const ctx = canvasEl.getContext('2d');
  const W = canvasEl.width;
  const H = canvasEl.height;

  function drawPlayerChevron(px, py, camera) {
    const fwdX = -camera.matrixWorld.elements[8];
    const fwdZ = -camera.matrixWorld.elements[10];
    const ang = Math.atan2(fwdZ, fwdX);

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(ang);

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 16, -0.45, 0.45);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(5.2, 0);
    ctx.lineTo(-3.8, -3.3);
    ctx.lineTo(-2.0, 0);
    ctx.lineTo(-3.8, 3.3);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();
  }

  function updateUnderwater(camera, fishWorld = null) {
    const maze = getActiveMaze();
    if (!maze || !ctx) return;

    const EXT_X = 112.0;
    const EXT_Z = Math.max(120.0, maze.portalOutZ + 28.0);
    const toMapX = (wx) => ((wx + EXT_X) / (EXT_X * 2)) * W;
    const toMapY = (wz) => ((wz + EXT_Z) / (EXT_Z * 2)) * H;
    const toScale = (r) => (r / (EXT_X * 2)) * W;

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(3, 14, 23, 0.84)';
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = 'rgba(92, 178, 202, 0.18)';
    ctx.lineWidth = 1;
    ctx.strokeRect(
      toMapX(-maze.massifHalfX),
      toMapY(-maze.massifHalfZ),
      toMapX(maze.massifHalfX) - toMapX(-maze.massifHalfX),
      toMapY(maze.massifHalfZ) - toMapY(-maze.massifHalfZ)
    );

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const seg of maze.segments) {
      ctx.beginPath();
      ctx.moveTo(toMapX(seg.ax), toMapY(seg.az));
      ctx.lineTo(toMapX(seg.bx), toMapY(seg.bz));
      ctx.strokeStyle = seg.isPortal ? 'rgba(92, 238, 210, 0.44)' : 'rgba(56, 168, 198, 0.34)';
      ctx.lineWidth = Math.max(2.8, toScale(seg.radius * 1.65));
      ctx.stroke();
    }

    for (const node of maze.nodes) {
      ctx.beginPath();
      ctx.arc(toMapX(node.x), toMapY(node.z), Math.max(2.0, toScale(node.radius * 0.82)), 0, Math.PI * 2);
      ctx.fillStyle = node.isDeadEndSpawn ? 'rgba(168, 132, 255, 0.45)' : 'rgba(64, 188, 218, 0.30)';
      ctx.fill();
    }

    ctx.fillStyle = '#071a26';
    ctx.strokeStyle = 'rgba(215, 238, 245, 0.52)';
    ctx.lineWidth = 0.8;
    for (const pil of maze.pillars) {
      ctx.beginPath();
      ctx.arc(toMapX(pil.x), toMapY(pil.z), Math.max(1.3, toScale(pil.radius * 0.95)), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.font = '700 7.5px Inter, sans-serif';
    ctx.textAlign = 'center';
    for (const ep of maze.entrancePortals) {
      const ex = toMapX(ep.x);
      const ey = toMapY(ep.z);
      ctx.fillStyle = '#3ef2b6';
      ctx.beginPath();
      ctx.arc(ex, ey, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillText(ep.shortLabel, ex, Math.min(H - 3, ey + 9));
    }

    for (const sp of maze.deadEndSpawns) {
      const sx = toMapX(sp.x);
      const sy = toMapY(sp.z);
      ctx.fillStyle = '#c89eff';
      ctx.beginPath();
      ctx.arc(sx, sy, 3.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillText(sp.shortLabel, sx, sy - 4.5);
    }

    // Shoals move on the radar with their true 3-D simulation centroids.
    const shoalColors = {
      anthias: '#ff9d70', chromis: '#77e3ee', butterfly: '#ffe08b'
    };
    for (const school of fishWorld?.schools || []) {
      const sx = toMapX(school.centroid.x);
      const sy = toMapY(school.centroid.z);
      ctx.beginPath();
      ctx.arc(sx, sy, 2.7, 0, Math.PI * 2);
      ctx.fillStyle = shoalColors[school.species] || '#d5f1f2';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(sx, sy, 5.1, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(175, 239, 244, 0.32)';
      ctx.lineWidth = 0.75;
      ctx.stroke();
    }

    const outX = toMapX(maze.exitExterior.x);
    const outY = toMapY(maze.exitExterior.z);
    ctx.fillStyle = '#ffcb57';
    ctx.beginPath();
    ctx.arc(outX, outY, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '700 8.5px Inter, sans-serif';
    ctx.fillText('1 EXIT', outX, Math.max(9, outY - 5));

    drawPlayerChevron(toMapX(camera.position.x), toMapY(camera.position.z), camera);
  }

  function updateDDay(camera, ddayWorld) {
    if (!ddayWorld || !ctx) return;

    const EXT_X = ddayWorld.halfWidthX + 18.0;
    const minZ = ddayWorld.wallZ - 112.0; // include the three courts / inner keep
    const maxZ = ddayWorld.startBeachZ + 28.0;
    const toMapX = (wx) => ((wx + EXT_X) / (EXT_X * 2)) * W;
    const toMapY = (wz) => ((wz - minZ) / (maxZ - minZ)) * H;

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(14, 17, 19, 0.88)';
    ctx.fillRect(0, 0, W, H);

    // Surf zone at bottom (+Z)
    const surfY = toMapY(ddayWorld.startBeachZ + 8);
    ctx.fillStyle = 'rgba(42, 74, 88, 0.35)';
    ctx.fillRect(0, surfY, W, H - surfY);

    // Topographic hill contours are painted below fortifications so the
    // radar conveys real vertical relief, not a flat checkerboard battlefield.
    for (const hill of ddayWorld.hills || []) {
      const cx = toMapX(hill.x);
      const cy = toMapY(hill.z);
      const rx = (hill.radiusX / (EXT_X * 2)) * W;
      const rz = (hill.radiusZ / (maxZ - minZ)) * H;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx * 1.2, rz * 1.2, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(116, 133, 92, 0.08)';
      ctx.fill();
      for (const scale of [0.90, 0.55]) {
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx * scale, rz * scale, 0, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(208, 193, 136, 0.15)';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }
    }

    // 1. Zig-zag concrete trench network & anti-tank moat
    ctx.strokeStyle = 'rgba(155, 146, 128, 0.55)';
    ctx.lineWidth = 2.0;
    ctx.lineCap = 'round';
    for (const seg of ddayWorld.trenchSegments) {
      ctx.beginPath();
      ctx.moveTo(toMapX(seg.ax), toMapY(seg.az));
      ctx.lineTo(toMapX(seg.bx), toMapY(seg.bz));
      ctx.stroke();
    }

    // 2. Seed-specific angular redoubts, splayed arms and walk-in courts.
    // Fill the protected pockets lightly, then draw the EXACT clipped
    // structural facets used for instancing and grounded collision.
    for (const site of ddayWorld.strongpoints || []) {
      ctx.beginPath();
      site.points.forEach((point, i) => {
        if (i === 0) ctx.moveTo(toMapX(point.x), toMapY(point.z));
        else ctx.lineTo(toMapX(point.x), toMapY(point.z));
      });
      ctx.closePath();
      ctx.fillStyle = site.courtyard
        ? 'rgba(234, 190, 119, 0.20)' : 'rgba(184, 203, 198, 0.10)';
      ctx.fill();
    }
    ctx.lineJoin = 'round';
    for (const segment of ddayWorld.wallSegments || []) {
      ctx.strokeStyle = segment.kind === 'redoubt'
        ? 'rgba(243, 219, 174, 0.95)' : 'rgba(207, 222, 222, 0.83)';
      ctx.lineWidth = segment.kind === 'redoubt' ? 2.5 : 1.9;
      ctx.beginPath();
      ctx.moveTo(toMapX(segment.ax), toMapY(segment.az));
      ctx.lineTo(toMapX(segment.bx), toMapY(segment.bz));
      ctx.stroke();
    }

    // 3. Faceted command posts, gun pits, casemates and armored sentries
    ctx.fillStyle = '#8fa4b0';
    for (const b of ddayWorld.octBunkerTransforms) {
      ctx.beginPath();
      ctx.arc(toMapX(b.x), toMapY(b.z), 3.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#e2c088';
    for (const post of [
      ...(ddayWorld.commandTransforms || []),
      ...(ddayWorld.alternateCommandTransforms || [])
    ]) {
      const px = toMapX(post.x);
      const py = toMapY(post.z);
      ctx.beginPath();
      ctx.moveTo(px, py - 3.1);
      ctx.lineTo(px + 3.4, py - 0.9);
      ctx.lineTo(px + 2.4, py + 2.6);
      ctx.lineTo(px - 2.4, py + 2.6);
      ctx.lineTo(px - 3.4, py - 0.9);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#a3b87c';
    for (const t of ddayWorld.turretTransforms) {
      ctx.beginPath();
      ctx.arc(toMapX(t.x), toMapY(t.z), 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#9aa0a4';
    for (const c of ddayWorld.casemateTransforms) {
      ctx.fillRect(toMapX(c.x) - 2.6, toMapY(c.z) - 2.0, 5.2, 4.0);
    }

    // 4. ALL THREE connected 3.6km wall tiers, separated by kill-courts.
    const layers = ddayWorld.wallLayers || [{ z: ddayWorld.wallZ }];
    layers.forEach((layer, i) => {
      const wy = toMapY(layer.z);
      ctx.strokeStyle = ['#dde8e6', '#96b0b8', '#657e8b'][i] || '#657e8b';
      ctx.lineWidth = [5.5, 4.2, 3.3][i] || 3.0;
      ctx.beginPath();
      ctx.moveTo(0, wy);
      ctx.lineTo(W, wy);
      ctx.stroke();
      if (i > 0) {
        ctx.fillStyle = 'rgba(213, 231, 235, 0.75)';
        ctx.font = '700 7px Inter, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(i === 1 ? 'INNER CURTAIN' : 'CITADEL KEEP', 4, wy - 4);
      }
    });

    const wy = toMapY(ddayWorld.wallZ);
    ctx.font = '700 7.5px Inter, sans-serif';
    ctx.textAlign = 'center';
    const localGates = ddayWorld.approachGatePositionsX || ddayWorld.gatePositionsX;
    for (let i = 0; i < localGates.length; i++) {
      const gx = toMapX(localGates[i]);
      for (const layer of layers) {
        ctx.fillStyle = '#ffb84d';
        ctx.fillRect(gx - 3.1, toMapY(layer.z) - 3.2, 6.2, 6.4);
      }
      ctx.fillText(`0${i + 1}`, gx, Math.max(10, wy - 8));
    }

    ctx.fillStyle = '#7ad4e8';
    ctx.fillText('BEACH APPROACH', W * 0.5, H - 5);

    drawPlayerChevron(toMapX(camera.position.x), toMapY(camera.position.z), camera);
  }

  return {
    update(camera, biome = 'underwater', worldHandle = null) {
      if (biome === 'dday') updateDDay(camera, worldHandle);
      else updateUnderwater(camera, worldHandle);
    }
  };
}
