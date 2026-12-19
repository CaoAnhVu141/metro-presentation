// Khối Online Search: LRTA* đi tìm đường khi chưa biết sơ đồ tuyến.

const RAIL = buildRailNetwork();
const STATION_BY_NAME = Object.fromEntries(RAIL.stations.map((s) => [s.name, s]));

function crowFlyKm(fromName, toName) {
  const a = STATION_BY_NAME[fromName];
  const b = STATION_BY_NAME[toName];
  return distanceKm(a.lat, a.lon, b.lat, b.lon);
}

// Trạng thái của cả tab: giữ lại giữa các lượt chạy, vì trí nhớ của thuật toán
// nằm ở guessToGoal và đó chính là thứ nó học được.
const onlineState = {
  startName: "Văn Thánh (T1)",
  goalName: "Thủ Thiêm (T2)",
  guessToGoal: {},
  currentName: null,
  walkedPath: [],
  totalKm: 0,
  firstPath: null,
  firstKm: 0,
  runNo: 0,
  lastChangedName: null,
  finished: false,
};

function resetTrip(keepMemory) {
  if (!keepMemory) {
    onlineState.guessToGoal = {};
    onlineState.firstPath = null;
    onlineState.firstKm = 0;
    onlineState.runNo = 0;
  }
  onlineState.currentName = onlineState.startName;
  onlineState.walkedPath = [onlineState.startName];
  onlineState.totalKm = 0;
  onlineState.lastChangedName = null;
  onlineState.finished = onlineState.startName === onlineState.goalName;
}

// Một bước của LRTA*: nhìn các trạm đi thẳng tới được, sửa lại ước lượng của
// trạm đang đứng, rồi đi sang trạm cho tổng nhỏ nhất.
function lrtaStep() {
  const state = onlineState;
  if (state.finished) return false;

  const here = state.currentName;
  const guess = state.guessToGoal;

  // Công thức LRTA* cho từng trạm kề:
  //
  //   F(here -> next) = cost(here, next) + H(next, goal)
  //
  // Trong đó:
  // - cost(here, next): khoảng cách đi qua đoạn ray hiện tại;
  // - H(next, goal): ước lượng từ trạm kề tới đích.
  //
  // Nếu trạm `next` chưa từng được quan sát, H được khởi tạo bằng khoảng
  // cách chim bay. Những lần chạy sau sẽ dùng giá trị đã học trong
  // `guessToGoal`, thay vì tính lại từ đầu.

  let bestName = null;
  let bestGuess = Infinity;

  for (const [nextName, km] of Object.entries(RAIL.network[here])) {
    if (!(nextName in guess)) {
      guess[nextName] = crowFlyKm(nextName, state.goalName);
    }
    // Tính F cho trạm kề; LRTA* chọn F nhỏ nhất.
    const totalGuess = km + guess[nextName];
    if (totalGuess < bestGuess) {
      bestGuess = totalGuess;
      bestName = nextName;
    }
  }

  // H(here, goal) <- min_next F(here -> next)
  // Đây là bước "học": nếu hướng hiện tại không tốt như tưởng tượng,
  // ước lượng của trạm đang đứng sẽ tăng lên để các lượt sau tránh hướng đó.
  guess[here] = bestGuess;
  state.lastChangedName = here;

  // Di chuyển thật sang trạm có F nhỏ nhất và cộng chi phí đoạn đường.
  state.totalKm += RAIL.network[here][bestName];
  state.currentName = bestName;
  state.walkedPath.push(bestName);

  if (bestName === state.goalName) {
    state.finished = true;
    state.runNo += 1;
    if (state.runNo === 1) {
      state.firstPath = state.walkedPath.slice();
      state.firstKm = state.totalKm;
    }
  }
  return true;
}

function runWholeTrip(maxSteps = 400) {
  let steps = 0;
  while (!onlineState.finished && steps < maxSteps) {
    lrtaStep();
    steps += 1;
  }
}

function drawOnlineMap(canvas) {
  const { ctx, width, height } = createCanvas(canvas);
  const project = createProjection(boundsOf(RAIL.stations, 0.012), width, height, 26);

  // Nền: toàn bộ các đoạn nối trong mạng lưới
  ctx.lineWidth = 1;
  ctx.strokeStyle = "rgba(51,140,237,0.30)";
  for (const [fromName, nexts] of Object.entries(RAIL.network)) {
    const a = STATION_BY_NAME[fromName];
    for (const toName of Object.keys(nexts)) {
      const b = STATION_BY_NAME[toName];
      ctx.beginPath();
      ctx.moveTo(project.x(a.lon), project.y(a.lat));
      ctx.lineTo(project.x(b.lon), project.y(b.lat));
      ctx.stroke();
    }
  }

  RAIL.stations.forEach((s) => {
    drawDot(ctx, project.x(s.lon), project.y(s.lat), 3.5, COLOR.existing);
  });

  function drawPath(path, color, lineWidth, alpha) {
    if (!path || path.length < 2) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineWidth = lineWidth;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.strokeStyle = color;
    ctx.beginPath();
    path.forEach((name, i) => {
      const s = STATION_BY_NAME[name];
      const px = project.x(s.lon);
      const py = project.y(s.lat);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.restore();
  }

  // Lượt đầu vẽ mờ phía dưới để so với lượt đang chạy
  if (onlineState.runNo >= 1) drawPath(onlineState.firstPath, COLOR.before, 2.5, 0.55);
  drawPath(onlineState.walkedPath, COLOR.after, 3, 1);

  const start = STATION_BY_NAME[onlineState.startName];
  const goal = STATION_BY_NAME[onlineState.goalName];
  const here = STATION_BY_NAME[onlineState.currentName] || start;

  drawDot(ctx, project.x(start.lon), project.y(start.lat), 6, COLOR.textPrimary, COLOR.surface);
  drawStar(ctx, project.x(goal.lon), project.y(goal.lat), 10, COLOR.warning, COLOR.surface);
  drawDot(ctx, project.x(here.lon), project.y(here.lat), 7, COLOR.after, COLOR.surface);

  drawLabel(ctx, onlineState.startName, project.x(start.lon) + 10, project.y(start.lat) - 7, COLOR.textPrimary);
  drawLabel(ctx, onlineState.goalName, project.x(goal.lon) + 12, project.y(goal.lat) - 8, COLOR.warning);
}

function renderGuessTable(tableElement) {
  const goal = onlineState.goalName;
  const names = Object.keys(onlineState.guessToGoal);
  if (!names.length) {
    tableElement.innerHTML =
      `<tr><td style="color:var(--textSecondary)">Chưa đi bước nào, bảng còn trống.</td></tr>`;
    return;
  }

  const rows = names
    .map((name) => ({
      name,
      crow: crowFlyKm(name, goal),
      learned: onlineState.guessToGoal[name],
    }))
    .sort((a, b) => (b.learned - b.crow) - (a.learned - a.crow));

  const body = rows
    .map((row) => {
      const classes = [];
      if (row.name === onlineState.lastChangedName) classes.push("justChanged");
      if (row.name === onlineState.currentName) classes.push("isHere");
      const attr = classes.length ? ` class="${classes.join(" ")}"` : "";
      const short = row.name.replace(/ \(T[^)]*\)$/, "");
      return `<tr${attr}><td>${short}</td><td>${row.crow.toFixed(2)}</td><td>${row.learned.toFixed(2)}</td></tr>`;
    })
    .join("");

  tableElement.innerHTML =
    `<thead><tr><th>Trạm</th><th>Chim bay</th><th>Đã học</th></tr></thead><tbody>${body}</tbody>`;
}
