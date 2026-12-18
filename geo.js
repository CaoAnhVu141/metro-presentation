// Khoảng cách, dựng mạng lưới trạm, và các hàm vẽ dùng chung cho cả 2 khối.

const DATA = window.METRO_DATA;
const CONFIG = DATA.config;

const COLOR = {
  existing: "#338ced",
  before: "#e76624",
  after: "#00a888",
  good: "#0aac23",
  warning: "#fbb315",
  bad: "#dc3c3d",
  surface: "#191919",
  grid: "#303030",
  axis: "#474747",
  textPrimary: "#efefef",
  textSecondary: "#9c9c9c",
};

const EARTH_RADIUS_KM = 6371.0;

function distanceKm(fromLat, fromLon, toLat, toLon) {
  const toRad = Math.PI / 180;
  const latGap = (toLat - fromLat) * toRad;
  const lonGap = (toLon - fromLon) * toRad;
  const angleTerm =
    Math.sin(latGap / 2) ** 2 +
    Math.cos(fromLat * toRad) * Math.cos(toLat * toRad) * Math.sin(lonGap / 2) ** 2;
  return EARTH_RADIUS_KM * 2 * Math.asin(Math.sqrt(angleTerm));
}

// ---- Mạng lưới trạm thật, dùng cho khối Online Search ----
// Dữ liệu gốc có trạm bị chép trùng toạ độ. Giữ nguyên thì sinh ra đoạn nối
// dài 0 km, và LRTA* sẽ chạy qua chạy lại giữa 2 trạm đó mãi không dừng.
const NO_RAIL_BETWEEN = new Set(["Depot Tham Lương|Hàm Nghi"]);
const WALK_TRANSFER_KM = 1.0;

function buildRailNetwork() {
  const src = DATA.existing;
  const seen = new Set();
  const stations = [];

  for (let i = 0; i < src.ten.length; i += 1) {
    const key = `${src.lat[i]}|${src.lon[i]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    stations.push({
      ten: src.ten[i],
      tuyen: src.tuyen[i],
      lat: src.lat[i],
      lon: src.lon[i],
      name: `${src.ten[i]} (T${src.tuyen[i]})`,
    });
  }

  const network = {};
  stations.forEach((s) => { network[s.name] = {}; });

  function connect(a, b) {
    const km = distanceKm(a.lat, a.lon, b.lat, b.lon);
    network[a.name][b.name] = km;
    network[b.name][a.name] = km;
  }

  // Đoạn ray: nối các trạm liền kề trên cùng một tuyến
  const byLine = {};
  stations.forEach((s, i) => {
    (byLine[s.tuyen] = byLine[s.tuyen] || []).push(i);
  });
  Object.values(byLine).forEach((order) => {
    for (let k = 0; k + 1 < order.length; k += 1) {
      const a = stations[order[k]];
      const b = stations[order[k + 1]];
      if (NO_RAIL_BETWEEN.has(`${a.ten}|${b.ten}`)) continue;
      connect(a, b);
    }
  });

  // Điểm chuyển tuyến: 2 trạm khác tuyến nằm trong tầm đi bộ
  for (let i = 0; i < stations.length; i += 1) {
    for (let j = i + 1; j < stations.length; j += 1) {
      if (stations[i].tuyen === stations[j].tuyen) continue;
      const km = distanceKm(stations[i].lat, stations[i].lon, stations[j].lat, stations[j].lon);
      if (km <= WALK_TRANSFER_KM) connect(stations[i], stations[j]);
    }
  }

  return { stations, network };
}

// ---- Đường ngắn nhất khi đã biết trước toàn bộ mạng lưới ----
function shortestKm(network, startName, goalName) {
  const bestKm = { [startName]: 0 };
  const queue = [[0, startName]];
  while (queue.length) {
    queue.sort((a, b) => a[0] - b[0]);
    const [km, node] = queue.shift();
    if (node === goalName) return km;
    if (km > (bestKm[node] ?? Infinity)) continue;
    for (const [next, step] of Object.entries(network[node])) {
      const newKm = km + step;
      if (newKm < (bestKm[next] ?? Infinity)) {
        bestKm[next] = newKm;
        queue.push([newKm, next]);
      }
    }
  }
  return Infinity;
}

// ---- Khung vẽ: đổi toạ độ địa lý sang điểm ảnh ----
function createCanvas(canvas) {
  const ratio = window.devicePixelRatio || 1;
  const box = canvas.getBoundingClientRect();
  canvas.width = Math.round(box.width * ratio);
  canvas.height = Math.round(box.height * ratio);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, box.width, box.height);
  return { ctx, width: box.width, height: box.height };
}

function createProjection(bounds, width, height, padding) {
  const { lonMin, lonMax, latMin, latMax } = bounds;
  // Một độ vĩ dài hơn một độ kinh ở vĩ độ này, phải bù lại kẻo bản đồ bị bẹp
  const lonStretch = Math.cos(((latMin + latMax) / 2) * Math.PI / 180);
  const spanX = (lonMax - lonMin) * lonStretch;
  const spanY = latMax - latMin;
  const scale = Math.min((width - padding * 2) / spanX, (height - padding * 2) / spanY);
  const offsetX = (width - spanX * scale) / 2;
  const offsetY = (height - spanY * scale) / 2;

  return {
    x: (lon) => offsetX + (lon - lonMin) * lonStretch * scale,
    y: (lat) => height - offsetY - (lat - latMin) * scale,
  };
}

function boundsOf(points, margin = 0.01) {
  const lons = points.map((p) => p.lon);
  const lats = points.map((p) => p.lat);
  return {
    lonMin: Math.min(...lons) - margin,
    lonMax: Math.max(...lons) + margin,
    latMin: Math.min(...lats) - margin,
    latMax: Math.max(...lats) + margin,
  };
}

function drawDot(ctx, x, y, radius, fill, ring) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (ring) {
    ctx.lineWidth = 2;
    ctx.strokeStyle = ring;
    ctx.stroke();
  }
}

function drawStar(ctx, x, y, radius, fill, ring) {
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 === 0 ? radius : radius * 0.45;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const px = x + Math.cos(angle) * r;
    const py = y + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (ring) {
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = ring;
    ctx.stroke();
  }
}

function drawLabel(ctx, text, x, y, color) {
  ctx.font = "600 11px system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.fillStyle = COLOR.surface;
  ctx.lineWidth = 3;
  ctx.strokeStyle = COLOR.surface;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

// Dải màu nền dân số: cam nhạt tới cam đậm, một tông duy nhất
const POP_RAMP = ["#3a2111", "#5c3215", "#7f4418", "#a8561b", "#d0631f", "#e76624"];

function popColor(value, maxValue) {
  const t = Math.min(1, Math.max(0, value / maxValue));
  const idx = Math.min(POP_RAMP.length - 1, Math.floor(Math.sqrt(t) * POP_RAMP.length));
  return POP_RAMP[idx];
}

function formatNumber(value) {
  return Math.round(value).toLocaleString("vi-VN");
}

function setStats(listElement, rows) {
  listElement.innerHTML = rows
    .map(([label, value, tone]) => {
      const cls = tone ? ` class="${tone}"` : "";
      return `<dt>${label}</dt><dd${cls}>${value}</dd>`;
    })
    .join("");
}
