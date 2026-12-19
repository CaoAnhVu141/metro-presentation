# Metro LBS — trang demo

Trang demo cho đồ án *Ứng dụng thuật toán Local Beam Search trong tối ưu hoá
thiết kế mạng lưới trạm Metro tại Thành phố Hồ Chí Minh*.

Không cần cài gì, không cần server. Mở `index.html` bằng trình duyệt là chạy.

## Hai chế độ

**Demo** — tự nghịch tham số, dùng khi thầy hỏi "thử cái này xem".

| Tab | Làm gì |
|---|---|
| Local Beam Search | Chọn `beamWidth`, chỉnh trọng số chi phí, chạy từng vòng, xem 10 trạm dịch chuyển dần |
| Online Search | Chọn trạm đi và trạm đến, bấm từng bước, xem bảng ước lượng được sửa |

**Thuyết trình** — 11 slide trình chiếu lý thuyết & thực nghiệm theo báo cáo, hỗ trợ toàn màn hình (`F`) và gợi ý lời nói (`N`).
Bấm mũi tên trái phải trên bàn phím để chuyển màn.

## Các file

| File | Nội dung |
|---|---|
| `index.html` | Khung trang |
| `style.css` | Giao diện nền tối |
| `data.js` | Dữ liệu sinh từ notebook: 167 phường, 568 ứng viên, 39 trạm |
| `geo.js` | Khoảng cách, dựng mạng lưới trạm, các hàm vẽ dùng chung |
| `beam.js` | Local Beam Search và hàm mục tiêu |
| `online.js` | LRTA\* |
| `app.js` | Nối giao diện, kịch bản thuyết trình |

## Số liệu đã đối chiếu với notebook

| Đại lượng | Trang web | Notebook |
|---|---|---|
| Số trạm sau khi bỏ trùng toạ độ | 38 | 38 |
| Đường ngắn nhất Văn Thánh → Thủ Thiêm | 8.22 km | 8.22 km |
| LRTA\* lượt 1 / lượt 3 | 43.47 / 8.22 km | 43.46 / 8.22 km |
| Điểm phương án tốt nhất | 0.1346 | 0.1346 |
| Tỷ lệ phục vụ | 21.85% | 21.85% |

## Cập nhật dữ liệu

`data.js` sinh ra từ notebook, không sửa tay. Khi dữ liệu đổi thì chạy lại
script xuất trong repo `metro-lbs`.

## Đưa lên Vercel

Trang tĩnh, không cần cấu hình build.

```bash
npm i -g vercel
cd metro-presentation
vercel
```

Hoặc kéo thả cả thư mục vào <https://vercel.com/new>.

Dù đã đưa lên mạng, vẫn nên giữ bản trong máy: lúc thuyết trình mà mạng trường
chập chờn thì mở thẳng `index.html` là xong.
