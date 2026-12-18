// Nối giao diện với 2 thuật toán, và dựng chế độ thuyết trình.

const el = (id) => document.getElementById(id);

/* ===================== Chuyển chế độ và chuyển tab ===================== */

el("modeSwitch").addEventListener("click", (event) => {
  const button = event.target.closest(".modeButton");
  if (!button) return;
  document.querySelectorAll(".modeButton").forEach((b) => b.classList.toggle("isActive", b === button));
  const isTalk = button.dataset.mode === "talk";
  el("demoMode").hidden = isTalk;
  el("talkMode").hidden = !isTalk;
  if (isTalk) showSlide(slideIndex); else redrawDemo();
});

el("tabBar").addEventListener("click", (event) => {
  const button = event.target.closest(".tabButton");
  if (!button) return;
  document.querySelectorAll(".tabButton").forEach((b) => b.classList.toggle("isActive", b === button));
  el("tabBeam").classList.toggle("isActive", button.dataset.tab === "beam");
  el("tabOnline").classList.toggle("isActive", button.dataset.tab === "online");
  redrawDemo();
});

/* ===================== Tab Local Beam Search ===================== */

// Trần số vòng. Thực tế thuật toán tự dừng sớm hơn: beamWidth = 1 kẹt ở
// khoảng vòng 24, các giá trị lớn hơn hội tụ quanh vòng 31–36.
const MAX_ROUNDS = 60;

let beamRun = null;
let beamWidth = 5;
let costWeight = 0.1;

function currentWeights() {
  return { pop: 1.0, cost: costWeight, penalty: 5.0 };
}

function restartBeamRun() {
  beamRun = createBeamRun(beamWidth, currentWeights(), 0);
  renderBeam("Đã dựng " + beamWidth + " phương án ngẫu nhiên. Bấm <b>Chạy 1 vòng</b>.");
}

function renderBeam(note) {
  const breakdown = objectiveBreakdown(beamRun.bestState, beamRun.weights);
  const overBudget = breakdown.chiPhi > CONFIG.budget;

  setStats(el("beamStats"), [
    ["Vòng đã chạy", beamRun.roundNo],
    ["Điểm", breakdown.diem.toFixed(4), breakdown.diem > 0 ? "isGood" : "isBad"],
    ["Dân số phục vụ", formatNumber(breakdown.danSoPhucVu)],
    ["Tỷ lệ phục vụ", (breakdown.tyLePhucVu * 100).toFixed(2) + "%"],
    ["Chiều dài tuyến", breakdown.chieuDaiKm.toFixed(2) + " km"],
    ["Chi phí / ngân sách", breakdown.chiPhi.toFixed(1) + " / " + CONFIG.budget,
     overBudget ? "isBad" : "isGood"],
    ["Hình phạt", breakdown.hinhPhat.toFixed(3), breakdown.hinhPhat > 0 ? "isBad" : "isGood"],
  ]);

  drawBeamMap(el("beamMap"), beamRun.bestState, { showCandidates: beamRun.roundNo === 0 });
  drawBeamChart(el("beamChart"), beamRun.history);

  if (note) {
    el("beamNote").innerHTML = note;
  } else if (beamRun.stuck) {
    el("beamNote").innerHTML = beamWidth === 1
      ? "<b>Kẹt rồi.</b> Chỉ giữ 1 phương án nên không còn hàng xóm nào tốt hơn — đây đúng là Hill Climbing mắc ở đỉnh cục bộ. Thử đổi sang beamWidth 5."
      : "Đã <b>" + beamRun.noGainRounds + " vòng</b> không cải thiện. Thuật toán coi như đã hội tụ.";
  } else {
    el("beamNote").innerHTML = "Vòng " + beamRun.roundNo +
      " — đang giữ song song <b>" + beamWidth + "</b> phương án, hiển thị phương án tốt nhất.";
  }
}

el("beamWidthPicker").addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  beamWidth = Number(button.dataset.value);
  document.querySelectorAll("#beamWidthPicker button")
    .forEach((b) => b.classList.toggle("isActive", b === button));
  restartBeamRun();
});

el("costWeightInput").addEventListener("input", (event) => {
  costWeight = Number(event.target.value);
  el("costWeightLabel").textContent = costWeight.toFixed(2);
  restartBeamRun();
});

el("beamStepButton").addEventListener("click", () => {
  beamStep(beamRun);
  renderBeam();
});

el("beamRunButton").addEventListener("click", (event) => {
  const button = event.target;
  button.disabled = true;
  let remaining = MAX_ROUNDS;
  (function nextRound() {
    if (remaining <= 0 || beamRun.stuck) { button.disabled = false; renderBeam(); return; }
    beamStep(beamRun);
    remaining -= 1;
    renderBeam();
    requestAnimationFrame(nextRound);
  })();
});

el("beamResetButton").addEventListener("click", restartBeamRun);

/* ===================== Tab Online Search ===================== */

function fillStationSelects() {
  const options = RAIL.stations
    .map((s) => `<option value="${s.name}">${s.name}</option>`)
    .join("");
  el("startStationInput").innerHTML = options;
  el("goalStationInput").innerHTML = options;
  el("startStationInput").value = onlineState.startName;
  el("goalStationInput").value = onlineState.goalName;
}

function renderOnline(note) {
  const crow = crowFlyKm(onlineState.startName, onlineState.goalName);
  const optimal = shortestKm(RAIL.network, onlineState.startName, onlineState.goalName);

  const rows = [
    ["Lượt đã hoàn thành", onlineState.runNo],
    ["Bước đã đi", onlineState.walkedPath.length - 1],
    ["Quãng đường", onlineState.totalKm.toFixed(2) + " km"],
    ["Khoảng cách chim bay", crow.toFixed(2) + " km"],
    ["Đường ngắn nhất thật", optimal.toFixed(2) + " km"],
  ];
  if (onlineState.runNo >= 1) {
    rows.push(["Lượt đầu", onlineState.firstKm.toFixed(2) + " km"]);
    rows.push(["Lượt đầu tốn gấp", (onlineState.firstKm / optimal).toFixed(2) + " lần",
               onlineState.firstKm / optimal > 2 ? "isBad" : "isGood"]);
  }
  if (onlineState.finished) {
    const gap = onlineState.totalKm - optimal;
    rows.push(["So với tối ưu", gap < 0.01 ? "bằng đúng" : "+" + gap.toFixed(2) + " km",
               gap < 0.01 ? "isGood" : "isBad"]);
  }
  setStats(el("onlineStats"), rows);

  drawOnlineMap(el("onlineMap"));
  renderGuessTable(el("guessTable"));

  if (note) {
    el("onlineNote").innerHTML = note;
  } else if (onlineState.finished) {
    el("onlineNote").innerHTML = "Tới đích sau <b>" + (onlineState.walkedPath.length - 1) +
      " bước</b>, đi <b>" + onlineState.totalKm.toFixed(2) + " km</b>. " +
      "Bấm <b>Đi 1 bước</b> để chạy lượt mới — trí nhớ được giữ nguyên nên lượt sau đi khôn hơn.";
  } else {
    el("onlineNote").innerHTML = "Đang ở <b>" + onlineState.currentName +
      "</b>. Thuật toán vừa sửa lại ước lượng của trạm này.";
  }
}

function stepOnline() {
  if (onlineState.finished) resetTrip(true);
  lrtaStep();
  renderOnline();
}

el("onlineStepButton").addEventListener("click", stepOnline);

el("onlineRunButton").addEventListener("click", () => {
  if (onlineState.finished) resetTrip(true);
  runWholeTrip();
  renderOnline();
});

el("onlineResetButton").addEventListener("click", () => {
  resetTrip(false);
  renderOnline("Đã xoá trí nhớ. Thuật toán quay về chỉ biết khoảng cách chim bay.");
});

["startStationInput", "goalStationInput"].forEach((id) => {
  el(id).addEventListener("change", () => {
    onlineState.startName = el("startStationInput").value;
    onlineState.goalName = el("goalStationInput").value;
    resetTrip(false);
    renderOnline("Đổi chuyến đi, trí nhớ cũ không dùng lại được nên đã xoá.");
  });
});

/* ===================== Chế độ thuyết trình ===================== */

const BEST_STATE = DATA.bestState;

const SLIDES = [
  {
    title: "Hiện trạng: dân đông, trạm thưa",
    draw: () => drawBeamMap(el("slideMap"), null, {}),
    stats: () => {
      const served = servedPopulation([]);
      return [
        ["Số phường", NUM_WARDS],
        ["Tổng dân số", formatNumber(TOTAL_POP)],
        ["Trạm đang có", NUM_EXISTING],
        ["Dân được phục vụ", (served / TOTAL_POP * 100).toFixed(2) + "%", "isBad"],
      ];
    },
    say: "Chấm cam là phường, càng to càng đông dân. Chấm xanh là 39 trạm đang chạy và đang xây. " +
         "Nhìn là thấy ngay: phần lớn chỗ đông dân không có trạm nào trong bán kính 1 km. " +
         "Chỉ 9% dân số được phục vụ.",
  },
  {
    title: "Không gian tìm kiếm: 568 vị trí ứng viên",
    draw: () => drawBeamMap(el("slideMap"), null, { showCandidates: true }),
    stats: () => [
      ["Ứng viên hợp lệ", NUM_CANDIDATES],
      ["Chọn ra", CONFIG.maxNewStations + " vị trí"],
      ["Số cách chọn", "~3 × 10¹⁹"],
    ],
    say: "Chấm xám mờ là 568 vị trí có thể đặt trạm, đã lọc theo ràng buộc khoảng cách. " +
         "Chọn 10 trong 568 là khoảng 3 tỷ tỷ cách. Duyệt hết là bất khả thi, nên phải dùng tìm kiếm cục bộ.",
  },
  {
    title: "beamWidth = 1 — Hill Climbing kẹt ở đỉnh cục bộ",
    prepare: () => { slideRun = runBeamTo(1, MAX_ROUNDS); },
    draw: () => drawBeamMap(el("slideMap"), slideRun.bestState, {}),
    stats: () => beamStatRows(slideRun),
    say: "Chỉ giữ 1 phương án. Mỗi vòng nó nhích sang hàng xóm tốt nhất, tới lúc không còn " +
         "hàng xóm nào tốt hơn thì đứng im. Ở đây nó tắc từ vòng 24 với điểm 0.08. " +
         "Đó là đỉnh cục bộ: tốt nhất trong vùng lân cận, nhưng không phải tốt nhất.",
  },
  {
    title: "beamWidth = 5 — giữ 5 phương án song song thì thoát ra được",
    prepare: () => { slideRun = runBeamTo(5, MAX_ROUNDS); },
    draw: () => drawBeamMap(el("slideMap"), slideRun.bestState, {}),
    stats: () => beamStatRows(slideRun),
    say: "Cùng dữ liệu, cùng điểm xuất phát, chỉ khác là giữ 5 phương án cùng lúc. " +
         "Khi một phương án tắc, bốn phương án còn lại đang ở vùng khác và kéo cả nhóm đi tiếp. " +
         "Chạy tới vòng 36, điểm 0.13 — gấp rưỡi beamWidth = 1.",
  },
  {
    title: "Phương án tốt nhất: 10 trạm mới",
    draw: () => drawBeamMap(el("slideMap"), BEST_STATE, {}),
    stats: () => {
      const b = objectiveBreakdown(BEST_STATE, { pop: 1.0, cost: 0.1, penalty: 5.0 });
      return [
        ["Điểm", b.diem.toFixed(4), "isGood"],
        ["Dân số phục vụ", formatNumber(b.danSoPhucVu)],
        ["Tỷ lệ phục vụ", (b.tyLePhucVu * 100).toFixed(2) + "%", "isGood"],
        ["Chiều dài tuyến", b.chieuDaiKm.toFixed(2) + " km"],
        ["Chi phí / ngân sách", b.chiPhi.toFixed(1) + " / 50", "isGood"],
        ["Hình phạt", b.hinhPhat.toFixed(0), "isGood"],
      ];
    },
    say: "Đây là kết quả chạy đầy đủ trong notebook. Tỷ lệ phục vụ từ 9% lên 21.85%, thêm 1.77 triệu dân. " +
         "Để ý: phương án ở màn trước phủ 23% nhưng tốn 49.3, còn phương án này phủ 21.85% mà chỉ tốn 41.9. " +
         "Điểm chấm cả hai mặt, nên phương án rẻ hơn thắng. Hình phạt bằng 0, không vi phạm ràng buộc nào.",
  },
  {
    title: "Online Search: lượt đầu phải đi mò",
    prepare: () => {
      onlineState.startName = "Văn Thánh (T1)";
      onlineState.goalName = "Thủ Thiêm (T2)";
      resetTrip(false);
      runWholeTrip();
    },
    draw: () => drawOnlineMap(el("slideMap")),
    stats: () => onlineStatRows(),
    say: "Bài toán khác: hành khách đi từ A tới B mà không có bản đồ tuyến. " +
         "Đứng ở trạm nào chỉ biết các trạm nối thẳng với trạm đó. " +
         "Lượt đầu nó đi lạc rất xa, vì khoảng cách chim bay chỉ sai hướng do sông Sài Gòn chắn ngang.",
  },
  {
    title: "Chạy lại lần nữa: đi thẳng, bằng đúng Dijkstra",
    // Dựng lại từ đầu rồi chạy đúng 5 lượt, để đi tới đi lui giữa các màn
    // vẫn luôn ra cùng một con số
    prepare: () => {
      resetTrip(false);
      for (let i = 0; i < 5; i += 1) { resetTrip(true); runWholeTrip(); }
    },
    draw: () => drawOnlineMap(el("slideMap")),
    stats: () => onlineStatRows(),
    say: "Mỗi lần đi qua một trạm, thuật toán sửa lại con số ước lượng của trạm đó. " +
         "Đó là phần học. Tới lượt thứ ba nó đi thẳng, và quãng đường bằng đúng đường ngắn nhất " +
         "mà Dijkstra tính ra khi được đọc trước toàn bộ bản đồ.",
  },
];

let slideRun = null;

// Chạy tới khi hội tụ mất vài giây, không thể để người xem đứng chờ giữa buổi.
// Chạy một lần rồi nhớ lại, và chạy sẵn ngay sau khi trang hiện ra.
const beamRunCache = {};

function runBeamTo(width, rounds) {
  if (beamRunCache[width]) return beamRunCache[width];
  const run = createBeamRun(width, { pop: 1.0, cost: 0.1, penalty: 5.0 }, 0);
  for (let i = 0; i < rounds && !run.stuck; i += 1) beamStep(run);
  beamRunCache[width] = run;
  return run;
}

function beamStatRows(run) {
  const b = objectiveBreakdown(run.bestState, run.weights);
  return [
    ["beamWidth", run.beamWidth],
    ["Vòng đã chạy", run.roundNo],
    ["Điểm", b.diem.toFixed(4), b.diem > 0 ? "isGood" : "isBad"],
    ["Tỷ lệ phục vụ", (b.tyLePhucVu * 100).toFixed(2) + "%"],
    ["Chi phí / ngân sách", b.chiPhi.toFixed(1) + " / 50"],
    ["Hình phạt", b.hinhPhat.toFixed(3), b.hinhPhat > 0 ? "isBad" : "isGood"],
  ];
}

function onlineStatRows() {
  const optimal = shortestKm(RAIL.network, onlineState.startName, onlineState.goalName);
  return [
    ["Lượt", onlineState.runNo],
    ["Số bước", onlineState.walkedPath.length - 1],
    ["Quãng đường", onlineState.totalKm.toFixed(2) + " km"],
    ["Đường ngắn nhất thật", optimal.toFixed(2) + " km"],
    ["Tốn gấp", (onlineState.totalKm / optimal).toFixed(2) + " lần",
     onlineState.totalKm / optimal > 1.05 ? "isBad" : "isGood"],
  ];
}

let slideIndex = 0;

function showSlide(index) {
  slideIndex = Math.max(0, Math.min(SLIDES.length - 1, index));
  const slide = SLIDES[slideIndex];

  el("slideCount").textContent = `Màn ${slideIndex + 1} / ${SLIDES.length}`;
  el("slideTitle").textContent = slide.title;
  el("slideSay").textContent = slide.say;

  if (slide.prepare) slide.prepare();
  setStats(el("slideStats"), slide.stats());
  slide.draw();

  el("slidePrevButton").disabled = slideIndex === 0;
  el("slideNextButton").disabled = slideIndex === SLIDES.length - 1;

  el("slideDots").innerHTML = SLIDES
    .map((_, i) => `<i data-index="${i}"${i === slideIndex ? ' class="isActive"' : ""}></i>`)
    .join("");
}

el("slidePrevButton").addEventListener("click", () => showSlide(slideIndex - 1));
el("slideNextButton").addEventListener("click", () => showSlide(slideIndex + 1));
el("slideDots").addEventListener("click", (event) => {
  const dot = event.target.closest("i");
  if (dot) showSlide(Number(dot.dataset.index));
});

document.addEventListener("keydown", (event) => {
  if (el("talkMode").hidden) return;
  if (event.key === "ArrowRight" || event.key === " ") showSlide(slideIndex + 1);
  if (event.key === "ArrowLeft") showSlide(slideIndex - 1);
});

/* ===================== Khởi động ===================== */

function redrawDemo() {
  if (el("tabBeam").classList.contains("isActive")) renderBeam();
  else renderOnline();
}

window.addEventListener("resize", () => {
  if (el("talkMode").hidden) redrawDemo(); else showSlide(slideIndex);
});

fillStationSelects();
resetTrip(false);
renderOnline();
restartBeamRun();

// Chạy sẵn 2 lượt dùng cho chế độ thuyết trình, để bấm sang màn 3 và 4 là có ngay
setTimeout(() => { runBeamTo(1, MAX_ROUNDS); runBeamTo(5, MAX_ROUNDS); }, 300);
