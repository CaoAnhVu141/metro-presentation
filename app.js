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

/* ===================== Chế độ thuyết trình (Slide Deck) ===================== */

const BEST_STATE = DATA.bestState;

const SLIDES = [
  {
    badge: "Mở đầu",
    title: "Đồ án Trí tuệ nhân tạo — Nhóm 14",
    html: () => `
      <div class="slideCover">
        <div class="slideCoverSchool">
          Trường ĐH Công nghệ Kỹ thuật TP.HCM · Khoa CNTT · Bộ môn Trí tuệ nhân tạo
        </div>
        <h1 class="slideCoverTitle">Tìm hiểu về thuật toán<br>Local Beam Search và Online Search</h1>
        <div class="slideCoverSub">Ứng dụng tối ưu mạng lưới trạm Metro TP.HCM &amp; tìm đường LRTA*</div>
        <div class="slideCoverMeta">
          <div class="slideBox">
            <h3>Sinh viên thực hiện (Nhóm 14)</h3>
            <ul class="slideList">
              <li><b>Cao Anh Vũ</b> — <span>25810254</span></li>
              <li><b>Tô Minh Tú</b> — <span>25810250</span></li>
            </ul>
          </div>
          <div class="slideBox isAccent">
            <h3>Thông tin đồ án</h3>
            <ul class="slideList">
              <li>GVHD: <b>ThS. Lê Minh Tân</b></li>
              <li>Khóa: <span>2026 – 2028</span></li>
            </ul>
          </div>
        </div>
      </div>
    `,
    notes: "Em xin chào thầy Lê Minh Tân. Hôm nay Nhóm 14 xin trình bày đồ án tìm hiểu hai thuật toán tìm kiếm: <b>Local Beam Search</b> và <b>Online Search (LRTA*)</b>, cùng ứng dụng thực nghiệm trên dữ liệu mạng lưới Metro TP.HCM.",
  },
  {
    badge: "Tổng quan",
    title: "Nội dung trình bày",
    html: () => `
      <div class="slideGrid3">
        <div class="slideBox">
          <h3>Chương 1 · Lý thuyết liên quan</h3>
          <ul class="slideList">
            <li>Bài toán Tìm kiếm cục bộ &amp; điểm yếu của Leo đồi (Hill Climbing).</li>
            <li><b>Local Beam Search:</b> ý tưởng, mã giả, ví dụ, biến thể Stochastic.</li>
            <li><b>Online Search (LRTA*):</b> tác tử không biết bản đồ, tính lạc quan &amp; ví dụ.</li>
          </ul>
        </div>
        <div class="slideBox isAccent">
          <h3>Chương 2 · Ứng dụng Metro TP.HCM</h3>
          <ul class="slideList">
            <li><b>Local Beam Search:</b> Chọn tối đa 10 trạm mới từ 568 ứng viên trên 167 phường/xã.</li>
            <li><b>LRTA*:</b> Tìm đường trên mạng 38 trạm khi hành khách không có sơ đồ tuyến.</li>
            <li>Đối chiếu với thuật toán Dijkstra &amp; khảo sát tham số.</li>
          </ul>
        </div>
        <div class="slideBox isWarn">
          <h3>Chương 3 · Kết luận</h3>
          <ul class="slideList">
            <li>Tổng hợp kết quả đạt được của 2 thuật toán.</li>
            <li>Các hạn chế về dữ liệu &amp; mô hình hóa.</li>
            <li>Hướng phát triển tiếp theo.</li>
          </ul>
        </div>
      </div>
      <div class="slideCallout isBlue">
        <b>Mã nguồn &amp; dữ liệu thực nghiệm:</b> Python 3 (Jupyter Notebook) · <code>github.com/CaoAnhVu141/metro-lbs</code>
      </div>
    `,
    notes: "Bài trình bày gồm 3 phần chính: Chương 1 trình bày nền tảng lý thuyết của hai thuật toán; Chương 2 áp dụng thực nghiệm trên dữ liệu Metro TP.HCM; và Chương 3 là kết luận, hướng phát triển.",
  },
  {
    badge: "Chương 1.1",
    title: "Tìm kiếm cục bộ (Local Search) & Leo đồi (Hill Climbing)",
    html: () => `
      <div class="slideGrid2">
        <div class="slideBox">
          <h3>Khi nào cần Tìm kiếm cục bộ?</h3>
          <ul class="slideList">
            <li>Không quan tâm đường đi, chỉ cần tìm <b>một trạng thái cuối cùng tốt nhất</b> (xếp 8 hậu, xếp lịch, đặt trạm xe).</li>
            <li>Không gian trạng thái cực lớn → duyệt cạn (BFS/DFS/A*) bất khả thi.</li>
            <li><b>Khái niệm:</b> Trạng thái, Hàm mục tiêu <code>f(s)</code>, Hàng xóm, Cực đại toàn cục &amp; Cực đại địa phương.</li>
          </ul>
          <h3 style="margin-top:14px">Hill Climbing &amp; Điểm yếu</h3>
          <ul class="slideList">
            <li>Xuất phát ngẫu nhiên → luôn nhảy sang hàng xóm tốt nhất → dừng khi không còn hàng xóm tốt hơn.</li>
            <li><b>Nhược điểm:</b> rất dễ mắc kẹt ở <b>Cực đại địa phương</b>, vùng bằng phẳng hoặc sườn núi hẹp.</li>
          </ul>
        </div>
        <div class="slideBox isAccent">
          <h3>Hình 1.1 · Không gian trạng thái dạng dãy núi</h3>
          <svg class="slideSvg" viewBox="0 0 460 250" aria-label="Không gian trạng thái">
            <line x1="34" y1="215" x2="440" y2="215" stroke="#9ca3af" stroke-width="1.5"/>
            <line x1="34" y1="20" x2="34" y2="215" stroke="#9ca3af" stroke-width="1.5"/>
            <path d="M40 205 Q85 95 120 110 T185 160 Q215 125 235 165 L275 165 Q310 165 345 48 Q380 48 430 195"
                  fill="rgba(37,99,235,0.10)" stroke="#2563eb" stroke-width="2.5"/>
            <circle cx="115" cy="108" r="5" fill="#ea580c"/>
            <text x="65" y="95" fill="#ea580c" font-size="11.5" font-weight="600">Cực đại địa phương</text>
            <circle cx="152" cy="148" r="5" fill="#dc2626"/>
            <text x="158" y="144" fill="#dc2626" font-size="11" font-weight="600">Trạng thái hiện tại</text>
            <line x1="235" y1="165" x2="275" y2="165" stroke="#d97706" stroke-width="3"/>
            <text x="218" y="185" fill="#d97706" font-size="11" font-weight="600">Vùng bằng phẳng</text>
            <circle cx="362" cy="48" r="6" fill="#16a34a"/>
            <text x="312" y="34" fill="#16a34a" font-size="12" font-weight="700">Cực đại toàn cục</text>
            <text x="200" y="236" fill="#4b5563" font-size="11">Không gian trạng thái</text>
            <text x="8" y="125" fill="#4b5563" font-size="11" transform="rotate(-90 12 125)">f(s)</text>
          </svg>
          <div class="slideCallout" style="margin-top:10px">
            Để thoát bẫy cực đại địa phương: dùng Random Restart, Simulated Annealing hoặc <b>Local Beam Search</b>.
          </div>
        </div>
      </div>
    `,
    notes: "Khác với BFS/DFS/A* đi tìm đường đi, tìm kiếm cục bộ chỉ cần tìm một cấu hình tốt nhất. Thuật toán đơn giản nhất là Leo đồi (Hill Climbing), nhưng nhược điểm chí mạng của nó là chỉ nhìn 1 điểm nên rất dễ kẹt ở đỉnh nhỏ (cực đại địa phương).",
  },
  {
    badge: "Chương 1.2",
    title: "Local Beam Search: Ý tưởng, Mã giả & Ví dụ minh họa",
    html: () => `
      <div class="slideGrid2">
        <div class="slideBox">
          <h3>Ý tưởng &amp; 5 bước thuật toán</h3>
          <ul class="slideList">
            <li>Duy trì đồng thời <b>k trạng thái</b> (độ rộng chùm — <i>Beam width</i>).</li>
            <li><b>1. Khởi tạo:</b> Sinh ngẫu nhiên k trạng thái.</li>
            <li><b>2. Mở rộng:</b> Sinh hàng xóm của cả k trạng thái, <b>gộp chung vào một rổ</b> (bỏ trùng).</li>
            <li><b>3. Chọn lọc:</b> Chấm điểm và giữ lại <b>k trạng thái tốt nhất</b>.</li>
            <li><b>4. Dừng:</b> Đạt đích, hết <code>max_vong</code> hoặc quá <code>patience</code> vòng không tăng.</li>
          </ul>
          <pre class="slideCode" style="margin-top:10px">function LOCAL-BEAM-SEARCH(k, max_vong, patience):
  chum &lt;- k trang thai ngau nhien
  tot_nhat &lt;- max(chum theo f)
  for vong = 1 to max_vong:
    ro &lt;- tap tat ca hang xom cua moi s in chum
    chum &lt;- top k trang thai cao nhat trong ro
    cap nhat tot_nhat (dung neu patience lan khong tang)
  return tot_nhat</pre>
        </div>
        <div class="slideBox isAccent">
          <h3>Ví dụ minh họa (x ∈ [0..10], k = 2, chùm đầu {1, 5})</h3>
          <div style="font-size:12.5px;color:var(--textSecondary);margin-bottom:8px">
            Đỉnh phụ tại <b>x = 2 (f = 5)</b> · Đỉnh toàn cục tại <b>x = 8 (f = 9)</b>. Leo đồi từ x = 1 sẽ kẹt tại x = 2.
          </div>
          <table class="slideTable">
            <thead>
              <tr><th>Vòng</th><th>Chùm hiện tại</th><th>Rổ hàng xóm (x: f)</th><th>Chùm mới</th></tr>
            </thead>
            <tbody>
              <tr><td>1</td><td>{1, 5}</td><td>0:1, 2:5, 4:2, 6:6</td><td><b>{6, 2}</b></td></tr>
              <tr><td>2</td><td>{6, 2}</td><td>5:3, 7:8, 1:3, 3:4</td><td><b>{7, 3}</b></td></tr>
              <tr class="isHighlight"><td>3</td><td>{7, 3}</td><td>6:6, 8:9, 2:5, 4:2</td><td><b>{8, 6}</b> (x=8, f=9)</td></tr>
              <tr><td>4</td><td>{8, 6}</td><td>7:8, 9:7, 5:3</td><td>{7, 9} → Dừng</td></tr>
            </tbody>
          </table>
          <div class="slideCallout" style="margin-top:10px">
            <b>Điểm mấu chốt ở vòng 3:</b> Cả hai phần tử chùm mới (8 và 6) đều đến từ nhánh <code>x = 5</code>. Nhánh xuất phát từ <code>x = 1</code> bị loại bỏ vì kém hơn → <b>tập trung nguồn lực vào vùng triển vọng</b>.
          </div>
        </div>
      </div>
    `,
    notes: "Local Beam Search giữ k trạng thái cùng lúc. Điểm hay nhất thể hiện ở vòng 3 trong ví dụ: khi nhánh x=5 tìm được vùng dốc cao hơn, cả 2 suất trong chùm mới đều dồn về nhánh đó và tự động loại bỏ nhánh kẹt ở x=2.",
  },
  {
    badge: "Chương 1.2 (tiếp)",
    title: "So sánh với k lần Leo đồi & Biến thể Stochastic",
    html: () => `
      <div class="slideGrid2">
        <div class="slideBox">
          <h3>Khác biệt cốt lõi với k lần Leo đồi độc lập</h3>
          <ul class="slideList">
            <li><b>k lần leo đồi độc lập:</b> mỗi người tự đi, rơi vào vùng kém vẫn tự loay hoay ở đó.</li>
            <li><b>Local Beam Search:</b> các trạng thái <b>chia sẻ thông tin</b> qua rổ hàng xóm chung sau mỗi vòng.</li>
            <li><b>Trường hợp đặc biệt:</b> Khi <code>k = 1</code>, Local Beam Search trùng với Leo đồi dốc nhất.</li>
          </ul>
          <h3 style="margin-top:14px">Đánh giá độ phức tạp</h3>
          <ul class="slideList">
            <li>Bộ nhớ: <b>O(k × b)</b> (nhỏ hơn rất nhiều so với BFS/A*).</li>
            <li>Không đầy đủ &amp; không tối ưu toàn cục, đổi lấy tốc độ tìm lời giải <b>đủ tốt</b>.</li>
          </ul>
        </div>
        <div class="slideBox isAccent">
          <h3>Biến thể: Stochastic Local Beam Search</h3>
          <ul class="slideList">
            <li><b>Vấn đề của bản chuẩn:</b> Dễ <b>mất đa dạng</b> nếu 1 trạng thái vượt trội chiếm hết k suất.</li>
            <li><b>Giải pháp:</b> Chọn ngẫu nhiên có trọng số (giống chọn lọc tự nhiên) thay vì lấy cứng top k.</li>
            <li><b>Cách nhóm cài đặt:</b> Chia trọng số theo <b>thứ hạng 1/r</b> thay vì điểm thô → ổn định, không phụ thuộc thang điểm phạt.</li>
          </ul>
          <table class="slideTable" style="margin-top:10px">
            <thead>
              <tr><th>Thuật toán</th><th>Số trạng thái</th><th>Cách thoát bẫy</th></tr>
            </thead>
            <tbody>
              <tr><td>Leo đồi</td><td>1</td><td>Không có</td></tr>
              <tr><td>Random Restart</td><td>1 (nhiều lần)</td><td>Khởi động lại (không chia sẻ)</td></tr>
              <tr><td>Local Beam</td><td>k</td><td>Chia sẻ thông tin rổ chung</td></tr>
              <tr class="isHighlight"><td>Stochastic Beam</td><td>k</td><td>Bốc thăm trọng số (giữ đa dạng)</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    `,
    notes: "Cần phân biệt rõ: Local Beam Search không phải chạy k lần leo đồi song song vì các nhánh có chia sẻ thông tin. Tuy nhiên bản chuẩn dễ mất đa dạng, nên biến thể Stochastic chọn ngẫu nhiên theo thứ hạng 1/r giúp giữ cơ hội cho các nhánh khác.",
  },
  {
    badge: "Chương 1.3",
    title: "Online Search & Thuật toán LRTA*",
    html: () => `
      <div class="slideGrid2">
        <div class="slideBox">
          <h3>Tìm kiếm Offline vs Tìm kiếm Online</h3>
          <table class="slideTable">
            <thead>
              <tr><th>Tiêu chí</th><th>Offline (BFS, A*, Beam)</th><th>Online (LRTA*)</th></tr>
            </thead>
            <tbody>
              <tr><td>Thông tin biết trước</td><td>Toàn bộ bản đồ</td><td><b>Chỉ trạng thái kề cận</b></td></tr>
              <tr><td>Thời điểm hành động</td><td>Tính xong mới đi</td><td><b>Vừa đi vừa tính</b></td></tr>
              <tr><td>Chi phí thử sai</td><td>Không có (trong RAM)</td><td><b>Có thật</b> (tốn quãng đường)</td></tr>
            </tbody>
          </table>
          <div class="slideCallout isBlue" style="margin-top:12px">
            <b>Vì sao không dùng trực tiếp A*?</b> A* nhảy tự do giữa các nút xa nhau trong hàng đợi ưu tiên; còn tác tử online mang <b>vị trí vật lý thật</b>, muốn biết nút B phải đi tới B.
          </div>
        </div>
        <div class="slideBox isAccent">
          <h3>Ý tưởng LRTA* (Learning Real-Time A*)</h3>
          <ul class="slideList">
            <li>Duy trì bảng <code>H(s)</code> lưu ước lượng chi phí còn lại tới đích (khởi tạo bằng hàm <code>h(s)</code> mang tính <b>lạc quan / admissible</b> — không vượt quá thực tế).</li>
            <li>Mỗi bước thực hiện 3 thao tác: <b>Nhìn</b> (<code>c(s,n) + H(n)</code>) → <b>Học</b> (cập nhật <code>H[s]</code> bằng min) → <b>Đi</b> (sang hàng xóm min).</li>
            <li><b>Đảm bảo đến đích</b> khi: không gian hữu hạn, khám phá an toàn (<i>safely explorable</i>), chi phí bước <b>&gt; 0</b> (trường hợp xấu nhất ~n² bước).</li>
          </ul>
          <pre class="slideCode" style="margin-top:10px">while current != goal:
  for each neighbor n of current:
    if n not in H: H[n] &lt;- h(n)   # uoc luong lac quan
  best &lt;- argmin_n (cost(current, n) + H[n])
  H[current] &lt;- cost(current, best) + H[best]  # HOC
  current &lt;- best                              # DI THAT</pre>
        </div>
      </div>
    `,
    notes: "Sang phần Online Search: tác tử không biết bản đồ trước nên không thể chạy A*. LRTA* giải quyết bằng cách vừa đi vừa cập nhật bảng H(s). Hàm ước lượng ban đầu h(s) phải mang tính lạc quan (nhỏ hơn hoặc bằng thực tế) để tác tử dám đi thử các hướng mới.",
  },
  {
    badge: "Chương 1.3 (tiếp)",
    title: "Ví dụ minh họa LRTA* & So sánh với Local Beam Search",
    html: () => `
      <div class="slideGrid2">
        <div class="slideBox">
          <h3>Ví dụ: X – S – Y – G (X là ngõ cụt, xuất phát S → đích G)</h3>
          <div style="font-size:12.5px;color:var(--textSecondary);margin-bottom:8px">
            Cạnh: <code>X–S = 1</code>, <code>S–Y = 1,5</code>, <code>Y–G = 2</code> · Ban đầu: <code>h(X)=1, h(S)=3, h(Y)=2, h(G)=0</code>
          </div>
          <table class="slideTable">
            <thead>
              <tr><th>Bước</th><th>Tại</th><th>Tính (c + H)</th><th>Cập nhật H</th><th>Đi tới</th></tr>
            </thead>
            <tbody>
              <tr><td>1</td><td>S</td><td>X: 1+1=<b>2</b> · Y: 1,5+2=3,5</td><td>H(S): 3 → 2</td><td>X (nhầm)</td></tr>
              <tr><td>2</td><td>X</td><td>S: 1+2=3 (cụt)</td><td><b>H(X): 1 → 3</b></td><td>S</td></tr>
              <tr><td>3</td><td>S</td><td>X: 1+3=4 · Y: 1,5+2=<b>3,5</b></td><td><b>H(S): 2 → 3,5</b></td><td>Y</td></tr>
              <tr><td>4</td><td>Y</td><td>G: 2+0=<b>2</b></td><td>H(Y) = 2</td><td>G (đích)</td></tr>
            </tbody>
          </table>
          <div class="slideCallout" style="margin-top:10px">
            <b>Lần 1:</b> tổng <b>5,5</b> (do vào ngõ cụt X). <b>Lần 2 (giữ H):</b> tại S thấy sang Y (3,5) rẻ hơn sang X (4) → đi thẳng S → Y → G dài <b>3,5</b> (ngắn nhất).
          </div>
        </div>
        <div class="slideBox isAccent">
          <h3>So sánh Local Beam Search và LRTA*</h3>
          <table class="slideTable">
            <thead>
              <tr><th>Tiêu chí</th><th>Local Beam Search</th><th>LRTA*</th></tr>
            </thead>
            <tbody>
              <tr><td>Phân loại</td><td>Tìm kiếm Offline, cục bộ</td><td>Tìm kiếm Online</td></tr>
              <tr><td>Thông tin có</td><td>Toàn bộ không gian</td><td>Chỉ trạng thái kề cận</td></tr>
              <tr><td>Kết quả</td><td>1 trạng thái tốt nhất</td><td>Lộ trình tới đích</td></tr>
              <tr><td>Lưu trữ</td><td>k trạng thái hiện tại</td><td>Vị trí + bảng H(s)</td></tr>
              <tr class="isHighlight"><td>Thoát bẫy</td><td>Duy trì k nhánh song song</td><td>Cập nhật tăng H(s)</td></tr>
              <tr class="isHighlight"><td>Học qua các lần</td><td>Không</td><td><b>Có (giữ bảng H)</b></td></tr>
            </tbody>
          </table>
        </div>
      </div>
    `,
    notes: "Trong ví dụ X-S-Y-G, vì h(X)=1 quá lạc quan nên lần 1 tác tử đi nhầm vào ngõ cụt X mất 5,5. Nhưng ngay khi quay ra, H(X) được tăng lên 3 và H(S) lên 3,5, giúp lần 2 đi thẳng tới đích với chi phí tối ưu 3,5.",
  },
  {
    badge: "Chương 2.2",
    title: "Ứng dụng Local Beam Search: Chọn vị trí 10 trạm Metro TP.HCM",
    html: () => `
      <div class="slideGridWideLeft">
        <div class="slideMapWrap">
          <div class="mapBox"><canvas id="slideMap"></canvas></div>
        </div>
        <div class="slideBox">
          <h3>Bài toán &amp; Dữ liệu đầu vào</h3>
          <ul class="slideList">
            <li><b>167 phường/xã</b> (13.793.648 dân — Niên giám 2025, đã loại Côn Đảo).</li>
            <li><b>39 trạm hiện hữu / đang xây</b> mới phủ 18/167 phường (~<b>9% dân số</b>).</li>
            <li>Sinh 15.295 điểm → lọc còn <b>568 ứng viên</b> (C(568,10) ≈ <b>8,9 × 10²⁰</b>).</li>
          </ul>
          <h3 style="margin-top:12px">Hàm mục tiêu &amp; Phạt mềm</h3>
          <div class="slideFormula">
            f(S) = 1.0·Pop(S)/Pop_tổng − 0.1·Cost(S)/50 − 5.0·Penalty(S)
          </div>
          <ul class="slideList" style="margin-top:10px">
            <li><b>Cost(S):</b> <code>số_trạm×1 + dài_tuyến_MST×2</code> (Prim nối về mạng cũ).</li>
            <li><b>Phạt mềm:</b> khoảng cách &lt; 1 km, &gt; 10 trạm, vượt ngân sách 50 → giữ không gian tìm kiếm liền mạch.</li>
          </ul>
        </div>
      </div>
    `,
    draw: () => drawBeamMap(el("slideMap"), null, { showCandidates: true }),
    notes: "Sang Chương 2: Nhóm áp dụng Local Beam Search để chọn tối đa 10 trạm Metro mới cho TP.HCM. Trên bản đồ là 167 phường (chấm cam theo dân số), 39 trạm hiện có (xanh dương) và 568 vị trí ứng viên hợp lệ (xám mờ).",
  },
  {
    badge: "Chương 2.2 (tiếp)",
    title: "Kết quả thực nghiệm Local Beam Search & Lợi ích hành khách",
    html: () => `
      <div class="slideGridWideLeft">
        <div class="slideMapWrap">
          <div class="mapBox"><canvas id="slideMap"></canvas></div>
        </div>
        <div style="display:flex;flex-direction:column;gap:12px">
          <div class="slideBox">
            <h3>Khảo sát độ rộng chùm k &amp; 4 thuật toán (5 seed × 20 vòng)</h3>
            <table class="slideTable">
              <thead>
                <tr><th>Cấu hình</th><th>Điểm TB</th><th>Độ lệch</th><th>Cao nhất</th><th>T.gian</th></tr>
              </thead>
              <tbody>
                <tr><td>Leo đồi (k=1)</td><td>0,1271</td><td>0,0092</td><td>0,1362</td><td>15,7s</td></tr>
                <tr class="isHighlight"><td>Local Beam k=3</td><td><b>0,1327</b></td><td><b>0,0020</b></td><td>0,1356</td><td>68,6s</td></tr>
                <tr><td>Local Beam k=5</td><td>0,1323</td><td>0,0026</td><td>0,1356</td><td>120,0s</td></tr>
                <tr><td>Stochastic k=5</td><td>0,1281</td><td>0,0059</td><td><b>0,1363</b></td><td>134,3s</td></tr>
                <tr><td>Random Restart</td><td>-0,0809</td><td>0,3664</td><td>0,0830</td><td>124,1s</td></tr>
              </tbody>
            </table>
          </div>
          <div class="slideBox isAccent">
            <h3>Phương án tốt nhất (k=5, seed=0)</h3>
            <ul class="slideList">
              <li>Điểm <b>0,1346</b> · Phủ <b>21,85%</b> (<b>3.013.669</b> dân, +1,77 triệu) · Phạt = <b>0</b>.</li>
              <li>Tuyến dài <b>15,97 km</b> (nối ga Khánh Hội), chi phí <b>41,9 / 50</b>.</li>
              <li><b>P. Phú Định → Bến Thành:</b> giảm từ <b>102 phút → 30 phút</b> (đi bộ 8,09 km → 0,45 km, tiết kiệm ~70%).</li>
            </ul>
          </div>
        </div>
      </div>
    `,
    draw: () => drawBeamMap(el("slideMap"), BEST_STATE, {}),
    notes: "Thực nghiệm cho thấy k=3 cân bằng tốt nhất giữa chất lượng và thời gian, còn Local Beam ổn định vượt trội so với Leo đồi và Random Restart. Phương án tốt nhất tập trung 10 trạm ở phía tây nam trung tâm, nâng độ phủ từ 9% lên 21,85% và giảm 70% thời gian đi lại cho người dân P. Phú Định.",
  },
  {
    badge: "Chương 2.3",
    title: "Ứng dụng Online Search (LRTA*): Tìm đường trên mạng Metro",
    html: () => `
      <div class="slideGridWideLeft">
        <div class="slideMapWrap">
          <div class="mapBox"><canvas id="slideMap"></canvas></div>
        </div>
        <div style="display:flex;flex-direction:column;gap:12px">
          <div class="slideBox">
            <h3>Đồ thị mạng lưới &amp; Xử lý lỗi dữ liệu</h3>
            <ul class="slideList">
              <li><b>38 trạm, 38 cạnh</b> (34 đoạn ray + 4 điểm chuyển tuyến đi bộ ≤ 1 km).</li>
              <li><b>Phát hiện lỗi:</b> ga Bình Khánh (Cần Giờ) bị trùng tọa độ 0 km với Bình Khánh (T2) gây lặp vô hạn → đã lọc bỏ trong code; loại cạnh giả tuyến 2.</li>
            </ul>
          </div>
          <div class="slideBox isAccent">
            <h3>Thử nghiệm: Văn Thánh (T1) → Thủ Thiêm (T2)</h3>
            <table class="slideTable">
              <thead>
                <tr><th>Lượt chạy</th><th>Số bước</th><th>Quãng đường</th><th>Ghi chú</th></tr>
              </thead>
              <tbody>
                <tr><td>Lượt 1 (màu cam)</td><td>36</td><td>43,46 km</td><td>Bị chim bay (3,42 km) kéo qua Thảo Điền</td></tr>
                <tr><td>Lượt 2</td><td>14</td><td>14,22 km</td><td>Học tăng ước lượng nhánh cụt</td></tr>
                <tr class="isHighlight"><td>Lượt 3 → 5 (xanh)</td><td><b>8</b></td><td><b>8,22 km</b></td><td>Bằng đúng Dijkstra (cả 4 cặp ga đều hội tụ)</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `,
    prepare: () => {
      onlineState.startName = "Văn Thánh (T1)";
      onlineState.goalName = "Thủ Thiêm (T2)";
      resetTrip(false);
      for (let i = 0; i < 5; i += 1) { resetTrip(true); runWholeTrip(); }
    },
    draw: () => drawOnlineMap(el("slideMap")),
    notes: "Ở bài toán 2, nhóm dựng đồ thị 38 trạm và phát hiện lỗi trùng tọa độ ga Bình Khánh gây vòng lặp 0 km. Khi đi từ Văn Thánh sang Thủ Thiêm, lượt 1 tác tử đi lạc tới 43,46 km do sông Sài Gòn chắn ngang; nhưng sau khi tự học bảng H(s), từ lượt 3 nó đi thẳng 8,22 km — khớp 100% Dijkstra.",
  },
  {
    badge: "Chương 3",
    title: "Kết luận, Hạn chế & Hướng phát triển",
    html: () => `
      <div class="slideGrid2">
        <div class="slideBox isAccent">
          <h3>Kết quả đạt được</h3>
          <ul class="slideList">
            <li><b>Local Beam Search:</b> làm rõ cơ chế chia sẻ thông tin, cài đặt biến thể Stochastic theo thứ hạng 1/r, nâng độ phủ Metro TP.HCM từ 9% lên <b>21,85%</b>.</li>
            <li><b>Online Search (LRTA*):</b> cài đặt tác tử không bản đồ trên 38 trạm, hội tụ đúng <b>Dijkstra</b> trên 4/4 cặp ga thử nghiệm từ lượt 3.</li>
            <li>Xây dựng trang web trực quan (<b>Demo tương tác</b> &amp; <b>Thuyết trình</b>) để kiểm chứng tham số trực tiếp.</li>
          </ul>
        </div>
        <div class="slideBox isWarn">
          <h3>Hạn chế &amp; Hướng phát triển</h3>
          <ul class="slideList">
            <li><b>Hạn chế:</b> tọa độ thu thập tự động còn vài điểm lệch; độ phủ mới tính theo tâm phường; chiều dài tuyến theo cây khung nhỏ nhất; mới chạy 5 seed / 4 cặp ga.</li>
            <li><b>Hướng phát triển:</b>
              <span>mở rộng 20 seed × 50 vòng; so sánh thêm với Simulated Annealing &amp; Genetic Algorithm; mô phỏng sự cố đóng ga đột xuất; chạy LRTA* trên chính mạng lưới 10 trạm mới đề xuất.</span>
            </li>
          </ul>
        </div>
      </div>
      <div class="slideCallout">
        <b>Cảm ơn Thầy đã lắng nghe!</b> Nhóm xin chuyển sang tab <b>Demo</b> nếu Thầy muốn thử thay đổi tham số trực tiếp.
      </div>
    `,
    notes: "Tóm lại, đồ án đã hoàn thành cả lý thuyết lẫn thực nghiệm cho hai thuật toán. Phần trình bày xin kết thúc tại đây, nhóm em rất mong nhận được góp ý từ thầy và sẵn sàng chuyển sang tab Demo để chạy thử trực tiếp theo yêu cầu của thầy.",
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

let slideIndex = 0;

function showSlide(index) {
  slideIndex = Math.max(0, Math.min(SLIDES.length - 1, index));
  const slide = SLIDES[slideIndex];

  el("slideBadge").textContent = slide.badge;
  el("slideCount").textContent = `Slide ${slideIndex + 1} / ${SLIDES.length}`;
  el("slideTitle").textContent = slide.title;

  if (slide.prepare) slide.prepare();
  el("slideContent").innerHTML = slide.html();
  el("slideNotes").innerHTML = "<b>Gợi ý lời nói:</b> " + slide.notes;

  if (slide.draw) requestAnimationFrame(() => slide.draw());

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

el("slideNotesToggle").addEventListener("click", () => {
  const notesEl = el("slideNotes");
  notesEl.hidden = !notesEl.hidden;
  el("slideNotesToggle").classList.toggle("isActive", !notesEl.hidden);
});

el("slideFullscreenButton").addEventListener("click", () => {
  const stage = el("talkMode");
  if (!document.fullscreenElement) {
    stage.requestFullscreen?.();
  } else {
    document.exitFullscreen?.();
  }
});

document.addEventListener("keydown", (event) => {
  if (el("talkMode").hidden) return;
  if (event.key === "ArrowRight" || event.key === " ") {
    event.preventDefault();
    showSlide(slideIndex + 1);
  }
  if (event.key === "ArrowLeft") showSlide(slideIndex - 1);
  if (event.key.toLowerCase() === "n") el("slideNotesToggle").click();
  if (event.key.toLowerCase() === "f") el("slideFullscreenButton").click();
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
