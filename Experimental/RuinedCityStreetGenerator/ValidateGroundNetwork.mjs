// Standalone Node validation for the unified road + paving ground network.
// Usage: node Experimental/RuinedCityStreetGenerator/ValidateGroundNetwork.mjs [--report /path/report.json]

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  intersectConvexXZ,
  pointInConvexXZ,
  polygonBoundsXZ,
  polygonCentroidXZ,
  signedAreaXZ,
  verifyConvexXZ
} from "./PlanarPolygonPartition.mjs";
import { GROUND_LEVELS, verifyPrismWinding } from "./GroundSurfaceBuilder.mjs";
import {
  NETWORK_PRESETS,
  auditGroundNetwork,
  constructGroundHeightLookup,
  constructGroundNetworkSolids,
  planGroundRoadNetwork
} from "./GroundNetwork.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const reportArgIdx = process.argv.indexOf("--report");
const reportPath = reportArgIdx >= 0 ? process.argv[reportArgIdx + 1] : null;

function loadFacadeRegistry() {
  const html = fs.readFileSync(path.join(here, "RuinedCityStreetGenerator.html"), "utf8");
  const match = html.match(/const FACADE_REGISTRY = (\[[\s\S]*?\n\]);/);
  if (!match) throw new Error("FACADE_REGISTRY literal not found in RuinedCityStreetGenerator.html");
  const specs = Function(`"use strict"; return (${match[1]});`)();
  return specs.map((spec, id) => ({ ...spec, id }));
}

function fingerprintPrisms(prisms) {
  let hash = 0x811c9dc5;
  const mix = (n) => {
    hash ^= n & 0xffffffff;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  };
  for (const pr of prisms) {
    mix(pr.faces.length);
    mix(pr.matKind.length);
    for (const f of pr.faces) {
      mix(f.cut ? 1 : 0);
      for (const v of f.verts) {
        mix(Math.round(v[0] * 1000));
        mix(Math.round(v[1] * 1000));
        mix(Math.round(v[2] * 1000));
      }
    }
  }
  return hash.toString(16).padStart(8, "0");
}

function topPolygonXZ(prism) {
  const top = prism.faces[0];
  return top.verts.map((v) => [v[0], v[2]]);
}

function auditCrackSeparation(network, prisms) {
  const junctionMiters = network.junctions
    .filter((jd) => jd.miterPoly && jd.miterPoly.length >= 3)
    .map((jd) => ({ id: jd.id, poly: jd.miterPoly, b: polygonBoundsXZ(jd.miterPoly) }));
  let cutPrisms = 0;
  let maxIntrusion = 0;
  for (const pr of prisms) {
    if (!pr.faces.some((f) => f.cut)) continue;
    cutPrisms++;
    const top = topPolygonXZ(pr);
    if (!verifyConvexXZ(top, 1e-5)) continue;
    const tb = polygonBoundsXZ(top);
    for (const jm of junctionMiters) {
      if (tb.minX > jm.b.maxX || tb.maxX < jm.b.minX || tb.minZ > jm.b.maxZ || tb.maxZ < jm.b.minZ) continue;
      const hit = intersectConvexXZ(top, jm.poly);
      if (hit.length >= 3) maxIntrusion = Math.max(maxIntrusion, Math.abs(signedAreaXZ(hit)));
    }
  }
  return { cutPrisms, maxJunctionIntrusion: maxIntrusion };
}

function auditHeightLookup(network, lookup) {
  const failures = [];
  const { nx, nz, cannonColumns, sampleY } = lookup;
  if (cannonColumns.length !== nx || cannonColumns.some((col) => col.length !== nz)) {
    failures.push(`cannonColumns shape ${cannonColumns.length}x${cannonColumns[0]?.length} != ${nx}x${nz}`);
  }
  for (let ix = 0; ix < nx; ix++) {
    for (let iz = 0; iz < nz; iz++) {
      const h = cannonColumns[ix][iz];
      if (!Number.isFinite(h) || h < -1e-4 || h > 0.35) {
        failures.push(`non-finite/out-of-range height at ${ix},${iz}: ${h}`);
        return failures;
      }
    }
  }
  const roadY = GROUND_LEVELS.roadY;
  let junctionSamples = 0, armSamples = 0, plinthSamples = 0, rampSamples = 0;
  for (const jd of network.junctions) {
    if (jd.degree < 3) continue;
    const y = sampleY(jd.center[0], jd.center[1]);
    if (y < roadY - 0.004 || y > roadY + 0.012) failures.push(`junction ${jd.id} height ${y.toFixed(4)}`);
    junctionSamples++;
  }
  for (const lk of network.links) {
    for (let qi = 1; qi < lk.quads.length - 1; qi += Math.max(1, Math.floor(lk.quads.length / 3))) {
      const c = polygonCentroidXZ(lk.quads[qi]);
      const y = sampleY(c[0], c[1]);
      if (y < roadY - 0.004 || y > roadY + 0.012) failures.push(`link ${lk.id}[${qi}] height ${y.toFixed(4)}`);
      armSamples++;
    }
  }
  for (const lt of network.placedLots) {
    const y = sampleY(lt.cx, lt.cz);
    if (Math.abs(y - GROUND_LEVELS.plinthY) > 0.004) failures.push(`lot ${lt.specIdx} plinth height ${y.toFixed(4)}`);
    plinthSamples++;
  }
  for (const rp of network.ramps) {
    const run = rp.run;
    const stations = [0.04, run * 0.34, run * 0.67, run - 0.05];
    let prev = -Infinity;
    let firstY = null, lastY = null;
    for (const u of stations) {
      const x = rp.centerAtRoad[0] + rp.inward[0] * u;
      const z = rp.centerAtRoad[1] + rp.inward[1] * u;
      const y = sampleY(x, z);
      if (y < prev - 0.004) failures.push(`ramp ${rp.linkId}@${rp.sCenter.toFixed(1)} non-monotonic ${prev.toFixed(4)} -> ${y.toFixed(4)}`);
      if (firstY == null) firstY = y;
      lastY = y;
      prev = y;
    }
    if (firstY != null && (firstY > rp.yLow + 0.03 || lastY < rp.yHigh - 0.025)) {
      failures.push(`ramp ${rp.linkId}@${rp.sCenter.toFixed(1)} endpoints ${firstY.toFixed(4)}..${lastY.toFixed(4)} vs ${rp.yLow.toFixed(3)}..${rp.yHigh.toFixed(3)}`);
    }
    rampSamples++;
  }
  return { failures, junctionSamples, armSamples, plinthSamples, rampSamples };
}

function main() {
  const tStart = performance.now();
  const registry = loadFacadeRegistry();
  const counts = [5, 8, 15, 24];
  const seeds = [20261206, 123456, 77, 90210];
  const failures = [];
  const matrixRows = [];
  let totalPrisms = 0, totalTriangles = 0, maxPlanMs = 0, maxSolidsMs = 0;
  const degreeTotals = {};

  for (const count of counts) {
    const specs = registry.slice(0, count);
    for (const preset of NETWORK_PRESETS) {
      for (const seed of seeds) {
        const t0 = performance.now();
        const net = planGroundRoadNetwork(specs, seed, { networkPreset: preset.id });
        const t1 = performance.now();
        const built = constructGroundNetworkSolids(net, seed, { crackLevel: 2 });
        const t2 = performance.now();
        const audit = auditGroundNetwork(net, built);
        maxPlanMs = Math.max(maxPlanMs, t1 - t0);
        maxSolidsMs = Math.max(maxSolidsMs, t2 - t1);
        totalPrisms += audit.prismCount;
        totalTriangles += audit.triangleCount;
        for (const [deg, n] of Object.entries(audit.junctionDegreeCounts)) {
          degreeTotals[deg] = (degreeTotals[deg] || 0) + n;
        }
        const label = `${count} facades / ${preset.id} / seed ${seed}`;
        if (!audit.ok) failures.push(`${label}: ${audit.issues.join("; ")}`);
        if (audit.missingLots !== 0 || audit.lotsPlaced !== count) failures.push(`${label}: placed ${audit.lotsPlaced}/${count}`);
        if (audit.junctionQuadRatio !== 1) failures.push(`${label}: junction quad ratio ${audit.junctionQuadRatio}`);
        if (audit.windingFailures !== 0) failures.push(`${label}: ${audit.windingFailures} winding failures`);
        if (audit.capFlushFailures !== 0) failures.push(`${label}: ${audit.capFlushFailures} non-flush arm caps`);
        if (audit.curbRoadArea > 0.08) failures.push(`${label}: curb/walk/landing road intrusion ${audit.curbRoadArea.toFixed(3)} m2`);
        if (audit.linkRibbonDefects !== 0 || audit.bowtieArmQuads !== 0) {
          failures.push(`${label}: ${audit.linkRibbonDefects} link ribbon defects / ${audit.bowtieArmQuads} bowtie arm quads`);
        }
        matrixRows.push({
          count, preset: preset.id, seed, ok: audit.ok,
          planMs: +(t1 - t0).toFixed(1), solidsMs: +(t2 - t1).toFixed(1),
          prisms: audit.prismCount, triangles: audit.triangleCount,
          lots: audit.lotsPlaced, junctions: audit.junctionDegreeCounts,
          capFlushFailures: audit.capFlushFailures, curbRoadArea: +audit.curbRoadArea.toFixed(4),
          linkRibbonDefects: audit.linkRibbonDefects, bowtieArmQuads: audit.bowtieArmQuads,
          alleys: audit.alleyCount, pedRamps: audit.pedRamps, vehicleRamps: audit.vehicleRamps,
          lineCracks: audit.lineCracks
        });
      }
    }
  }

  // Explicit winding + crack/junction separation + height lookup + determinism on full 24-facade networks.
  const detailRows = [];
  const crackTotals = { 0: 0, 1: 0, 2: 0, 3: 0 };
  for (const preset of NETWORK_PRESETS) {
    const specs = registry.slice(0, 24);
    const seed = 20261206;
    const net = planGroundRoadNetwork(specs, seed, { networkPreset: preset.id });

    for (const level of [0, 1, 2, 3]) {
      const built = constructGroundNetworkSolids(net, seed + level * 101, { crackLevel: level });
      crackTotals[level] += built.stats.lineCracks;
      const cutFaces = built.prisms.reduce((sum, pr) => sum + pr.faces.filter((f) => f.cut).length, 0);
      const sep = auditCrackSeparation(net, built.prisms);
      if (level === 0 && (built.stats.lineCracks !== 0 || cutFaces !== 0)) {
        failures.push(`${preset.id} crackLevel 0 produced ${built.stats.lineCracks} cracks / ${cutFaces} cut faces`);
      }
      if (level >= 2 && built.stats.lineCracks === 0) failures.push(`${preset.id} crackLevel ${level} produced zero line cracks`);
      if (sep.maxJunctionIntrusion > 0.01) {
        failures.push(`${preset.id} level ${level}: crack-wall prism intrudes ${sep.maxJunctionIntrusion.toFixed(4)} m2 into junction miter`);
      }
      if (level === 2) {
        let badWinding = 0;
        for (const pr of built.prisms) if (!verifyPrismWinding(pr)) badWinding++;
        if (badWinding > 0) failures.push(`${preset.id}: ${badWinding} prisms failed explicit +Y top / outward wall winding`);
        detailRows.push({ preset: preset.id, prisms: built.prisms.length, cutPrisms: sep.cutPrisms, maxJunctionIntrusion: +sep.maxJunctionIntrusion.toFixed(6), badWinding });
      }
    }

    // Blast cutters along mid-arm road points: extra line cracks only at crackLevel > 0, never through junctions.
    const cutters = net.links
      .filter((lk) => !lk.terminalEnd && lk.quads.length >= 3)
      .slice(0, 6)
      .map((lk) => {
        const c = polygonCentroidXZ(lk.quads[Math.floor(lk.quads.length * 0.5)]);
        return { x: c[0], y: 0.2, z: c[1], reach: 9.0 };
      });
    const blastBuilt = constructGroundNetworkSolids(net, seed, { crackLevel: 2, blastCutters: cutters });
    const blastSep = auditCrackSeparation(net, blastBuilt.prisms);
    if (cutters.length && blastBuilt.stats.blastLineCracks === 0) failures.push(`${preset.id}: blast cutters added zero line cracks`);
    if (blastSep.maxJunctionIntrusion > 0.01) failures.push(`${preset.id}: blast crack intrusion ${blastSep.maxJunctionIntrusion.toFixed(4)} m2`);
    const intactBlast = constructGroundNetworkSolids(net, seed, { crackLevel: 0, blastCutters: cutters });
    if (intactBlast.stats.lineCracks !== 0) failures.push(`${preset.id}: crackLevel 0 with cutters produced ${intactBlast.stats.lineCracks} cracks`);

    const th0 = performance.now();
    const lookup = constructGroundHeightLookup(net, 0.5);
    const th1 = performance.now();
    const hAudit = auditHeightLookup(net, lookup);
    for (const msg of hAudit.failures.slice(0, 6)) failures.push(`${preset.id} height: ${msg}`);
    if (th1 - th0 > 400) failures.push(`${preset.id}: height lookup took ${(th1 - th0).toFixed(0)} ms`);

    const repeatNet = planGroundRoadNetwork(specs, seed, { networkPreset: preset.id });
    const repeatBuilt = constructGroundNetworkSolids(repeatNet, seed, { crackLevel: 2 });
    const plainBuilt = constructGroundNetworkSolids(net, seed, { crackLevel: 2 });
    const fpA = fingerprintPrisms(plainBuilt.prisms);
    const fpB = fingerprintPrisms(repeatBuilt.prisms);
    if (fpA !== fpB) failures.push(`${preset.id}: same-seed rebuild not deterministic (${fpA} vs ${fpB})`);
    const otherBuilt = constructGroundNetworkSolids(planGroundRoadNetwork(specs, seed + 1, { networkPreset: preset.id }), seed + 1, { crackLevel: 2 });
    const fpOther = fingerprintPrisms(otherBuilt.prisms);
    if (fpA === fpOther) failures.push(`${preset.id}: distinct seeds produced identical ground fingerprint`);
    detailRows[detailRows.length - 1].heightLookupMs = +(th1 - th0).toFixed(1);
    detailRows[detailRows.length - 1].heightSamples = hAudit;
    detailRows[detailRows.length - 1].blastLineCracks = blastBuilt.stats.blastLineCracks;
    detailRows[detailRows.length - 1].fingerprint = fpA;
  }

  if (!(crackTotals[0] === 0 && crackTotals[2] > crackTotals[1] && crackTotals[3] >= crackTotals[2])) {
    failures.push(`crack totals not ordered 0 < 1 < 2 <= 3: ${JSON.stringify(crackTotals)}`);
  }

  const elapsedMs = performance.now() - tStart;
  const summary = {
    ok: failures.length === 0,
    matrixRuns: matrixRows.length,
    matrixPassed: matrixRows.filter((r) => r.ok).length,
    totalPrismsAudited: totalPrisms,
    totalTrianglesAudited: totalTriangles,
    maxPlanMs: +maxPlanMs.toFixed(1),
    maxSolidsMs: +maxSolidsMs.toFixed(1),
    junctionDegrees: degreeTotals,
    crackTotals,
    details: detailRows,
    failures,
    elapsedMs: +elapsedMs.toFixed(0)
  };
  if (reportPath) {
    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    fs.writeFileSync(reportPath, JSON.stringify({ summary, matrix: matrixRows }, null, 2));
  }
  console.log(JSON.stringify(summary, null, 2));
  if (failures.length) process.exitCode = 1;
}

main();
