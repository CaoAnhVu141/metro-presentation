// Khối Local Beam Search: chọn 10 vị trí đặt trạm mới.
// Chấm điểm một phương án phải quét 167 phường và 568 ứng viên, nên mọi khoảng
// cách được tính sẵn một lần lúc nạp trang, sau đó chỉ còn tra bảng.

const WARDS = DATA.wards;
const CANDIDATES = DATA.candidates;
const EXISTING = DATA.existing;

const NUM_WARDS = WARDS.ten.length;
const NUM_CANDIDATES = CANDIDATES.ten.length;
const NUM_EXISTING = EXISTING.ten.length;
const MASK_WORDS = CONFIG.numWardMaskWords;

const TOTAL_POP = WARDS.danSo.reduce((a, b) => a + b, 0);
const MAX_WARD_POP = Math.max(...WARDS.danSo);

// Khoảng cách ứng viên ↔ ứng viên, và ứng viên ↔ trạm hiện hữu
const gapCandToCand = new Float32Array(NUM_CANDIDATES * NUM_CANDIDATES);
const gapCandToExisting = new Float32Array(NUM_CANDIDATES * NUM_EXISTING);
const nearestExistingKm = new Float32Array(NUM_CANDIDATES);

(function precomputeDistances() {
  for (let i = 0; i < NUM_CANDIDATES; i += 1) {
    for (let j = i + 1; j < NUM_CANDIDATES; j += 1) {
      const km = distanceKm(CANDIDATES.lat[i], CANDIDATES.lon[i],
                            CANDIDATES.lat[j], CANDIDATES.lon[j]);
      gapCandToCand[i * NUM_CANDIDATES + j] = km;
      gapCandToCand[j * NUM_CANDIDATES + i] = km;
    }
    let nearest = Infinity;
    for (let k = 0; k < NUM_EXISTING; k += 1) {
      const km = distanceKm(CANDIDATES.lat[i], CANDIDATES.lon[i],
                            EXISTING.lat[k], EXISTING.lon[k]);
      gapCandToExisting[i * NUM_EXISTING + k] = km;
      if (km < nearest) nearest = km;
    }
    nearestExistingKm[i] = nearest;
  }
})();

// ---- Dân số được phục vụ ----
// Mỗi ứng viên mang sẵn một dãy bit đánh dấu nó phủ những phường nào, nên gộp
// 10 trạm lại chỉ là phép OR, không phải quét lại khoảng cách.
const coverMask = CANDIDATES.coverMask;
const baseMask = DATA.coveredByExisting;
const scratchMask = new Int32Array(MASK_WORDS);

function servedPopulation(state) {
  for (let w = 0; w < MASK_WORDS; w += 1) scratchMask[w] = baseMask[w];
  for (const idx of state) {
    const mask = coverMask[idx];
    for (let w = 0; w < MASK_WORDS; w += 1) scratchMask[w] |= mask[w];
  }
  let total = 0;
  for (let w = 0; w < MASK_WORDS; w += 1) {
    let bits = scratchMask[w];
    while (bits !== 0) {
      const lowest = bits & -bits;
      const wardIdx = w * 32 + Math.log2(lowest >>> 0);
      total += WARDS.danSo[wardIdx];
      bits ^= lowest;
    }
  }
  return total;
}

// ---- Chiều dài tuyến: cây khung nhỏ nhất nối các trạm mới, cộng đoạn nối
// vào mạng hiện hữu. Giống hệt line_length ở Khối 3. ----
function lineLengthKm(state) {
  const n = state.length;
  if (n === 0) return 0;

  const inLine = new Array(n).fill(false);
  const nearest = new Float64Array(n);
  inLine[0] = true;
  for (let j = 0; j < n; j += 1) {
    nearest[j] = gapCandToCand[state[0] * NUM_CANDIDATES + state[j]];
  }

  let total = 0;
  for (let step = 0; step < n - 1; step += 1) {
    let joinIdx = -1;
    let joinKm = Infinity;
    for (let j = 0; j < n; j += 1) {
      if (!inLine[j] && nearest[j] < joinKm) { joinKm = nearest[j]; joinIdx = j; }
    }
    if (joinIdx < 0) break;
    total += joinKm;
    inLine[joinIdx] = true;
    for (let j = 0; j < n; j += 1) {
      const km = gapCandToCand[state[joinIdx] * NUM_CANDIDATES + state[j]];
      if (km < nearest[j]) nearest[j] = km;
    }
  }

  let connectKm = Infinity;
  for (const idx of state) {
    if (nearestExistingKm[idx] < connectKm) connectKm = nearestExistingKm[idx];
  }
  return total + connectKm;
}

function constructionCost(state) {
  return state.length * CONFIG.costPerStation + lineLengthKm(state) * CONFIG.costPerKm;
}

// ---- Hình phạt: trạm quá sát nhau, quá sát trạm cũ, quá số lượng, vượt ngân sách ----
function penalty(state) {
  const dMin = CONFIG.dMinKm;
  let total = 0;

  for (let i = 0; i < state.length; i += 1) {
    for (let j = i + 1; j < state.length; j += 1) {
      const km = gapCandToCand[state[i] * NUM_CANDIDATES + state[j]];
      if (km < dMin) total += (dMin - km) / dMin;
    }
    const km = nearestExistingKm[state[i]];
    if (km < dMin) total += (dMin - km) / dMin;
  }

  total += Math.max(0, state.length - CONFIG.maxNewStations);
  total += Math.max(0, constructionCost(state) - CONFIG.budget) / CONFIG.budget;
  return total;
}

function objective(state, weights) {
  const popScore = servedPopulation(state) / TOTAL_POP;
  const costScore = constructionCost(state) / CONFIG.budget;
  return weights.pop * popScore - weights.cost * costScore - weights.penalty * penalty(state);
}

function objectiveBreakdown(state, weights) {
  const served = servedPopulation(state);
  return {
    soTramMoi: state.length,
    danSoPhucVu: served,
    tyLePhucVu: served / TOTAL_POP,
    chieuDaiKm: lineLengthKm(state),
    chiPhi: constructionCost(state),
    hinhPhat: penalty(state),
    diem: objective(state, weights),
  };
}

// ---- Sinh phương án và hàng xóm ----
function makeSeededRandom(seed) {
  let value = seed >>> 0;
  return function next() {
    value = (value + 0x6d2b79f5) >>> 0;
    let t = Math.imul(value ^ (value >>> 15), 1 | value);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomState(numStations, random) {
  const order = [...Array(NUM_CANDIDATES).keys()];
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const chosen = [];
  for (const idx of order) {
    const farEnough = chosen.every(
      (other) => gapCandToCand[idx * NUM_CANDIDATES + other] >= CONFIG.dMinKm
    );
    if (farEnough) {
      chosen.push(idx);
      if (chosen.length === numStations) break;
    }
  }
  return chosen.sort((a, b) => a - b);
}

const stateKey = (state) => state.join(",");

// Hàng xóm: dời một trạm sang một vị trí khác, duyệt hết mọi cách dời.
// 10 trạm × 558 vị trí còn lại = 5580 hàng xóm. Bản notebook còn có phép thêm
// và bớt trạm, ở đây bỏ đi vì số trạm luôn cố định là 10.
function neighborsOf(state) {
  const inState = new Set(state);
  const neighbors = [];

  for (let dropPos = 0; dropPos < state.length; dropPos += 1) {
    for (let addIdx = 0; addIdx < NUM_CANDIDATES; addIdx += 1) {
      if (inState.has(addIdx)) continue;
      const next = state.slice();
      next[dropPos] = addIdx;
      next.sort((a, b) => a - b);
      neighbors.push(next);
    }
  }
  return neighbors;
}

// ---- Thuật toán, chạy từng vòng để giao diện vẽ lại được giữa các vòng ----
function createBeamRun(beamWidth, weights, seed, numStations = CONFIG.maxNewStations) {
  const random = makeSeededRandom(seed);
  const beam = [];
  for (let i = 0; i < beamWidth; i += 1) beam.push(randomState(numStations, random));
  const beamScores = beam.map((s) => objective(s, weights));

  let bestIdx = beamScores.indexOf(Math.max(...beamScores));

  const run = {
    beamWidth,
    weights,
    random,
    beam,
    beamScores,
    bestState: beam[bestIdx].slice(),
    bestScore: beamScores[bestIdx],
    roundNo: 0,
    noGainRounds: 0,
    stuck: false,
    history: [{ round: 0, bestScore: beamScores[bestIdx], beamMean: mean(beamScores) }],
  };
  return run;
}

function mean(values) {
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function beamStep(run) {
  // Gom hàng xóm của tất cả phương án vào một rổ chung, bỏ trùng
  const seen = new Set();
  const pool = [];
  for (const state of run.beam) {
    for (const next of neighborsOf(state)) {
      const key = stateKey(next);
      if (seen.has(key)) continue;
      seen.add(key);
      pool.push(next);
    }
  }
  if (!pool.length) { run.stuck = true; return false; }

  const scored = pool.map((state) => ({ state, score: objective(state, run.weights) }));
  scored.sort((a, b) => b.score - a.score);

  run.beam = scored.slice(0, run.beamWidth).map((entry) => entry.state);
  run.beamScores = scored.slice(0, run.beamWidth).map((entry) => entry.score);
  run.roundNo += 1;

  if (run.beamScores[0] > run.bestScore) {
    run.bestScore = run.beamScores[0];
    run.bestState = run.beam[0].slice();
    run.noGainRounds = 0;
  } else {
    run.noGainRounds += 1;
  }

  run.stuck = run.noGainRounds >= 5;
  run.history.push({
    round: run.roundNo,
    bestScore: run.bestScore,
    beamMean: mean(run.beamScores),
  });
  return true;
}

// ---- Vẽ bản đồ khối này ----
function drawBeamMap(canvas, state, options = {}) {
  const { ctx, width, height } = createCanvas(canvas);

  const focusPoints = [];
  for (let i = 0; i < NUM_EXISTING; i += 1) {
    focusPoints.push({ lat: EXISTING.lat[i], lon: EXISTING.lon[i] });
  }
  const project = createProjection(
    { lonMin: 106.50, lonMax: 106.94, latMin: 10.61, latMax: 10.96 },
    width, height, 20
  );

  // Nền: phường, to và đậm theo dân số
  for (let i = 0; i < NUM_WARDS; i += 1) {
    const pop = WARDS.danSo[i];
    const radius = 2 + Math.sqrt(pop / MAX_WARD_POP) * 11;
    ctx.globalAlpha = 0.75;
    drawDot(ctx, project.x(WARDS.lon[i]), project.y(WARDS.lat[i]), radius, popColor(pop, MAX_WARD_POP));
  }
  ctx.globalAlpha = 1;

  // Ứng viên chưa được chọn, rất mờ, chỉ để thấy không gian tìm kiếm
  if (options.showCandidates) {
    ctx.globalAlpha = 0.33;
    for (let i = 0; i < NUM_CANDIDATES; i += 1) {
      drawDot(ctx, project.x(CANDIDATES.lon[i]), project.y(CANDIDATES.lat[i]), 1.4, COLOR.textSecondary);
    }
    ctx.globalAlpha = 1;
  }

  for (let i = 0; i < NUM_EXISTING; i += 1) {
    drawDot(ctx, project.x(EXISTING.lon[i]), project.y(EXISTING.lat[i]), 3.2, COLOR.existing);
  }

  if (!state || !state.length) return;

  // Tuyến nối các trạm mới, dựng lại đúng cây khung mà lineLengthKm dùng
  const edges = mstEdges(state);
  ctx.lineWidth = 2.2;
  ctx.lineCap = "round";
  ctx.strokeStyle = COLOR.after;
  for (const [a, b] of edges) {
    ctx.beginPath();
    ctx.moveTo(project.x(CANDIDATES.lon[state[a]]), project.y(CANDIDATES.lat[state[a]]));
    ctx.lineTo(project.x(CANDIDATES.lon[state[b]]), project.y(CANDIDATES.lat[state[b]]));
    ctx.stroke();
  }

  for (const idx of state) {
    drawStar(ctx, project.x(CANDIDATES.lon[idx]), project.y(CANDIDATES.lat[idx]), 8,
             COLOR.after, COLOR.surface);
  }
}

function mstEdges(state) {
  const n = state.length;
  const inLine = new Array(n).fill(false);
  const nearest = new Float64Array(n);
  const cameFrom = new Int32Array(n);
  inLine[0] = true;
  for (let j = 0; j < n; j += 1) {
    nearest[j] = gapCandToCand[state[0] * NUM_CANDIDATES + state[j]];
  }

  const edges = [];
  for (let step = 0; step < n - 1; step += 1) {
    let joinIdx = -1;
    let joinKm = Infinity;
    for (let j = 0; j < n; j += 1) {
      if (!inLine[j] && nearest[j] < joinKm) { joinKm = nearest[j]; joinIdx = j; }
    }
    if (joinIdx < 0) break;
    edges.push([cameFrom[joinIdx], joinIdx]);
    inLine[joinIdx] = true;
    for (let j = 0; j < n; j += 1) {
      const km = gapCandToCand[state[joinIdx] * NUM_CANDIDATES + state[j]];
      if (km < nearest[j]) { nearest[j] = km; cameFrom[j] = joinIdx; }
    }
  }
  return edges;
}

// ---- Biểu đồ hội tụ ----
function drawBeamChart(canvas, history) {
  const { ctx, width, height } = createCanvas(canvas);
  if (!history || history.length < 2) return;

  const padLeft = 38;
  const padRight = 8;
  const padTop = 10;
  const padBottom = 20;

  const scores = history.flatMap((h) => [h.bestScore, h.beamMean]);
  const minScore = Math.min(...scores);
  const maxScore = Math.max(...scores);
  const span = maxScore - minScore || 1;

  const toX = (i) => padLeft + (i / (history.length - 1)) * (width - padLeft - padRight);
  const toY = (v) => height - padBottom - ((v - minScore) / span) * (height - padTop - padBottom);

  // Lưới mờ và nhãn trục
  ctx.strokeStyle = COLOR.grid;
  ctx.lineWidth = 1;
  ctx.font = "10px system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.fillStyle = COLOR.textSecondary;
  for (let k = 0; k <= 3; k += 1) {
    const value = minScore + (span * k) / 3;
    const y = toY(value);
    ctx.beginPath();
    ctx.moveTo(padLeft, y);
    ctx.lineTo(width - padRight, y);
    ctx.stroke();
    ctx.fillText(value.toFixed(2), 2, y + 3);
  }

  function line(key, color, lineWidth) {
    ctx.beginPath();
    history.forEach((h, i) => {
      const x = toX(i);
      const y = toY(h[key]);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.lineWidth = lineWidth;
    ctx.lineJoin = "round";
    ctx.strokeStyle = color;
    ctx.stroke();
  }

  line("beamMean", COLOR.before, 1.6);
  line("bestScore", COLOR.after, 2.4);

  ctx.fillStyle = COLOR.textSecondary;
  ctx.fillText("vòng", width - padRight - 24, height - 5);
}
