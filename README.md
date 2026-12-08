# MicroProfiler Reader

Đọc file dump MicroProfiler của Roblox ngay trong trình duyệt, kèm giải thích tiếng Việt cho từng scope.

**Dùng ngay:** https://phuongthanh2002.github.io/mp-reader/

Không cần cài đặt gì. File dump được đọc trên máy bạn, không tải lên bất kỳ đâu.

## Làm được gì

- **Phát hiện tự động:** chỉ ra vấn đề hay gặp, ví dụ quá nhiều đèn có `Shadows = true` (`ShadowObjectSpot` chạy hàng chục lần mỗi frame), shadow map bị vẽ lại vì nhân vật/NPC animate (`drawFrustums`), quá nhiều vật trong tầm nhìn (`updateRenderQueue`), GUI nặng, chi phí riêng của Studio hoặc của chính MicroProfiler.
- **Tổng quan frame:** trung bình, p50, p95, chậm nhất, FPS ước tính, tô màu theo mục tiêu bạn đặt (mặc định trung bình < 10 ms, trần ≤ 12 ms).
- **So sánh trước/sau:** mở 2 dump, mọi con số hiện mức thay đổi.
- **Ngân sách frame của RBX Main:** một frame chia theo nhóm việc (Render, Bóng đổ, GUI, Script, Vật lý, Present, Studio/Profiler) so với mục tiêu.
- **Biểu đồ từng frame** dạng cột chồng màu; bấm vào một cột để xem riêng frame đó.
- **Bảng luồng, bảng scope** (self, gồm con, số lần mỗi frame) và **cây lời gọi** của từng luồng.
- **Flamegraph:** cây lời gọi vẽ thành các thanh, bề rộng tỉ lệ với thời gian. Bấm để phóng to một nhánh, rê chuột để xem chi tiết và giải thích.
- **Flamegraph so sánh:** khi mở 2 dump, tô màu từng nhánh của B theo mức thay đổi so với A (xanh nhanh hơn, đỏ chậm hơn).
- **Xuất JSON:** tải bản tóm tắt (số liệu, luồng, scope, cây lời gọi, phát hiện), có thể kèm số liệu từng frame.
- **Nhiều dump:** mở hoặc kéo thả từ 3 file trở lên, ra bảng tổng hợp sắp xếp được, tải về CSV.
- **Lịch sử:** nhớ 8 dump gần nhất trong trình duyệt để so sánh nhanh.
- **Chép tóm tắt:** một đoạn chữ ngắn với các số chính, để dán vào ghi chú hoặc gửi người khác.

Phím tắt: `O` mở dump · `B` mở dump để so sánh · `C` chép tóm tắt · `J` tải JSON · `M` mở nhiều dump · `/` tìm scope · `←` `→` chuyển frame · `Esc` bỏ chọn frame.

## Dùng bằng dòng lệnh (CLI)

Cần [Node.js](https://nodejs.org/) 18 trở lên. Tải repo về (hoặc `git clone`), rồi chạy trong thư mục repo:

```
node cli.js summary <dump>              In bản tóm tắt (giống nút "Chép tóm tắt")
node cli.js json <dump> [--frames]      Xuất JSON (giống nút "Tải JSON")
node cli.js diff <dump A> <dump B>      So sánh hai dump: B so với A
node cli.js batch <thư mục|dump...>     Bảng tổng hợp nhiều dump, thêm --csv để ra CSV
```

Tùy chọn: `--out <file>` ghi ra file, `--target-avg <ms>` và `--target-max <ms>` đổi mục tiêu, `--thread <tên>` và `--top <n>` cho lệnh `diff`. Chạy `node cli.js --help` để xem đủ.

Ví dụ:

```
node cli.js diff microprofile-truoc.x.html microprofile-sau.x.html --top 10
node cli.js json microprofile-20261125-173751.gprx --frames --out ket-qua.json
node cli.js batch "$env:LOCALAPPDATA\Roblox\logs" --csv --out tong-hop.csv
```

Trên Windows, nếu chữ tiếng Việt trong terminal bị lỗi font, dùng Windows Terminal hoặc chạy `chcp 65001` trước.

## Lấy file dump

1. Trong Roblox (Client hoặc Studio) bấm **Ctrl+F6** để mở MicroProfiler.
2. Đứng ở chỗ muốn đo vài giây, bấm **Dump** trên thanh menu của MicroProfiler.
3. File nằm ở `%LOCALAPPDATA%\Roblox\logs\microprofile-*.x.html` (hoặc `.gprx` nếu chọn "Dump in binary format"). Kéo nó vào trang.

Nên đo trên **Roblox Client** thay vì Studio: Studio tự cộng thêm khoảng 2 ms mỗi frame (handle chọn đối tượng, giao diện editor), nên số đo trong Studio luôn chậm hơn khi chơi thật.

## Cấu trúc

| File | Nội dung |
|---|---|
| `index.html` | Giao diện |
| `app.js` | Hiển thị, so sánh, flamegraph, lịch sử |
| `mp-core.js` | Bộ giải mã dump định dạng LibMP (`.x.html`: header hex, payload LZ4 + Base64; `.gprx`: header và payload nhị phân; bảng FlatBuffers) và phép tính thời gian |
| `mp-report.js` | Số liệu tổng hợp, phát hiện tự động, bản tóm tắt, JSON và phép so sánh; dùng chung cho web và CLI |
| `glossary.js` | Giải thích tiếng Việt cho các scope |
| `cli.js` | Dòng lệnh: `summary`, `json`, `diff`, `batch` |

Không dùng thư viện ngoài hay bước build nào. Mở `index.html` qua một web server bất kỳ là chạy (ví dụ `python -m http.server`).

## Giới hạn

- Đọc được `.x.html` (Dump thông thường) và `.gprx` (Dump in binary format). Chưa đọc được dump kiểu cũ trước LibMP (file `.html` không có `.x`) và file `.raw`.
- File `.gprx` không kèm thông tin máy (bản Roblox, CPU, GPU, màn hình), nên phần đó sẽ trống.
- Thời gian GPU chỉ để tham khảo: timestamp GPU trong dump không ổn định giữa các lần đo.
- Scope kéo dài qua ranh giới hai frame chỉ được tính ở frame nó kết thúc.
- Một số giải thích được ghi "Phỏng đoán": đó là rút ra khi đo thực tế, tài liệu Roblox chưa mô tả.

Đây là công cụ cộng đồng, không phải sản phẩm chính thức của Roblox. Định dạng dump được tìm hiểu từ mã nguồn [Roblox/libmp](https://github.com/Roblox/libmp).

## Giấy phép

[MIT](LICENSE)
