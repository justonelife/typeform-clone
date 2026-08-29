# Formly — typeform-clone

Web app tạo form kiểu **một câu hỏi một màn hình**: soạn form → xuất bản → gửi link → xem
thống kê. Không cần đăng nhập, không có build step, client là file tĩnh thuần.

```bash
npm install
npm start          # http://localhost:3300
npm test           # 57 test
```

## Kiến trúc

```
server/
  index.js      Express: static + REST. createApp({db}) tách khỏi phần listen để test dùng lại.
  db.js         Mở better-sqlite3 + schema. Nhận đường dẫn file, ':memory:' cho test.
  store.js      Toàn bộ SQL: đọc/ghi form, nộp bài, tổng hợp thống kê.
  validate.js   Chuẩn hoá payload builder + kiểm tra bài nộp. Sai thì throw ValidationError.
client/
  index.html    Vỏ trang quản lý (home / builder / results).
  fill.html     Trang điền form, tách riêng để tải nhẹ nhất có thể.
  common.js     owner key, gọi API, tạo DOM, toast, theme.
  app.js        Router + trang chủ + trình soạn + trang kết quả.
  fill.js       Luồng điền form một câu một màn hình.
  style.css     Hệ thống token + component (xem phần Giao diện).
test/
  forms.test.js       CRUD form, xuất bản, phân quyền
  responses.test.js   nộp bài + lưu đúng
  stats.test.js       đếm, phần trăm, trung bình sao
  validation.test.js  bắt buộc trả lời + chặn dữ liệu rác
  app-dom.test.js     chạy thật app.js trên jsdom
  fill-dom.test.js    chạy thật fill.js trên jsdom
  helpers.js / dom-helpers.js   tiện ích dùng chung (không phải file test)
```

## Mô hình dữ liệu

`forms` → `questions` → `options`, và `responses` → `answers` → `answer_options`.

Lựa chọn của câu choice/checkbox nằm ở bảng nối `answer_options` thay vì một cột JSON,
nhờ vậy thống kê chỉ là một câu `GROUP BY` chứ không phải parse JSON từng dòng.
Mọi khoá ngoại đều `ON DELETE CASCADE` — xoá form là sạch luôn câu trả lời.

**5 loại câu hỏi**: `choice` (1 đáp án), `checkbox` (nhiều đáp án), `short_text`,
`long_text`, `rating` (1–5 sao). Mặc định mọi câu đều bắt buộc trả lời.

## Quyền sở hữu form

Không có tài khoản. Trình duyệt tự sinh một **owner key** ngẫu nhiên và giữ trong
`localStorage`; key này gửi kèm ở header `x-owner-key`. Server chỉ trả về form và kết quả
cho đúng key đã tạo form đó — người khác nhận **404** (không phải 403, để không tiết lộ
form id nào có tồn tại).

Đánh đổi: xoá dữ liệu trình duyệt là mất quyền quản lý form. Đúng như thiết kế của MVP
không đăng nhập, và giao diện có ghi rõ điều này ở trang chủ.

## API

| Method | Đường dẫn | Quyền | Việc |
|---|---|---|---|
| GET | `/api/health` | công khai | health check cho Render |
| GET | `/api/forms` | owner | danh sách form của mình + số lượt trả lời |
| POST | `/api/forms` | owner | tạo form (trạng thái `draft`) |
| GET | `/api/forms/:id` | công khai nếu đã xuất bản | đọc form để điền |
| PUT | `/api/forms/:id` | owner | ghi đè tiêu đề/mô tả/câu hỏi |
| POST | `/api/forms/:id/publish` | owner | chuyển sang `published` |
| DELETE | `/api/forms/:id` | owner | xoá form + toàn bộ câu trả lời |
| POST | `/api/forms/:id/responses` | công khai | nộp bài (chỉ khi đã xuất bản) |
| GET | `/api/forms/:id/results` | owner | thống kê + bảng từng lượt trả lời |

Trang: `/` (form của tôi) · `/form/:id/edit` · `/form/:id/results` · `/f/:id` (link chia sẻ).

### Sửa form sau khi đã có người trả lời

`PUT` ghi đè danh sách câu hỏi nhưng **giữ nguyên `id`** của câu/đáp án được gửi kèm `id`.
Nhờ vậy sửa chính tả tiêu đề không làm mất dữ liệu đã thu. Câu bị bỏ khỏi payload thì xoá
thật. Riêng khi **đổi loại** một câu (ví dụ text → rating), câu trả lời cũ bị xoá — giữ lại
sẽ khiến thống kê đọc nhầm dữ liệu không còn ý nghĩa.

### Phần trăm được tính thế nào

Mẫu số là **số người đã trả lời câu đó**, không phải tổng lượt nộp. Với `checkbox` một
người chọn nhiều ô nên tổng phần trăm có thể vượt 100% — giao diện ghi rõ điều này.

## Giao diện

Làm theo bộ skill `ui-design` (`designer-skills`):

- **Token ngữ nghĩa** (`--bg`, `--surface-1..3`, `--text`, `--accent`): đổi theme chỉ đổi
  một khối biến, không đụng vào bố cục.
- **Dark mode** phân cấp bề mặt bằng độ sáng chứ không bằng đổ bóng; chữ là trắng ngà
  (`#e6e9ef`) chứ không phải trắng tinh. Có theme sáng, mặc định theo hệ điều hành, nút ◐
  để chọn tay và ghi nhớ lựa chọn.
- **Tương phản**: chữ thường ≥ 4.5:1, chữ mờ `--text-muted` 7.2:1 trên nền tối. Màu nhấn có
  hai biến thể — `--accent` để tô nền nút, `--accent-ink` sáng hơn để làm chữ.
- **Thang chữ** tỉ lệ 1.25, thân bài 16px, câu hỏi `clamp(25px, 6.4vw, 40px)`.
- **Khoảng cách** bội số 4px (`--s-1`…`--s-8`), không có giá trị tự chế.
- **Độ dài dòng** giới hạn `62ch` cho đoạn văn, `22ch` cho câu hỏi cỡ lớn.
- **Von Restorff**: mỗi màn hình chỉ một nút màu đặc; nút còn lại là viền hoặc chữ trơn.
- **Vùng chạm** ≥ 44px, tôn trọng `env(safe-area-inset-*)`.
- **Chuyển câu** trượt nhẹ 0.34s; `prefers-reduced-motion` → chuyển tức thì (và câu chọn
  một đáp án cũng bỏ luôn độ trễ tự nhảy).
- **Biểu đồ** là cột CSS thuần, nhãn nằm ngay trên cột nên không cần chú giải và vẫn đọc
  được khi in đen trắng.

Trang điền form khoá cuộn ở cấp trang (`height: 100dvh; overflow: hidden`), mỗi màn hình tự
cuộn bên trong — câu hỏi dài vẫn đọc hết mà chuyển câu không bị nhảy vị trí.

Phím tắt khi điền: `A`/`B`/`C`… chọn đáp án, `1`–`5` chấm sao, `Enter` đi tiếp
(`Ctrl`/`Cmd` + `Enter` cho ô văn bản dài).

## Test

`npm test` chạy 57 test bằng `node --test`, không cần dịch vụ ngoài:

| File | Số test | Nội dung |
|---|---|---|
| `forms.test.js` | 9 | tạo form, sửa/xoá câu hỏi giữ id, xuất bản, chặn người lạ |
| `responses.test.js` | 7 | nộp bài, lưu đúng từng loại, cascade khi xoá form |
| `stats.test.js` | 7 | đếm phiếu, phần trăm, trung bình sao, form rỗng |
| `validation.test.js` | 14 | bắt buộc trả lời (cả 5 loại), rating ngoài 1–5, option lạ |
| `app-dom.test.js` | 11 | chạy thật `app.js`: builder, autosave, xuất bản, biểu đồ |
| `fill-dom.test.js` | 9 | chạy thật `fill.js`: khoá nút Next, progress, quay lại, nộp bài |

Test API mở server thật trên cổng `0` (OS tự chọn) nên không bao giờ đụng cổng nhau. Test
DOM nạp thẳng module client vào `jsdom` — không có bản sao logic nào trong test, sai ở
client là test đỏ.

`jsdom` chỉ nằm ở `devDependencies`; production vẫn là Express + better-sqlite3.

## Deploy (Render)

`render.yaml` là blueprint sẵn: New → Blueprint → chọn repo.

Filesystem của Render free tier là **ephemeral** — `FORM_DATA_DIR=/tmp/form-data` nói đúng
bản chất đó: form và câu trả lời mất sau mỗi lần deploy, restart, hoặc thức dậy từ sleep.
Muốn giữ lâu dài thì cần persistent disk (bản trả phí) hoặc chuyển sang Postgres.

## Biến môi trường

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `PORT` | `3300` | cổng HTTP |
| `HOST` | `0.0.0.0` | địa chỉ lắng nghe |
| `FORM_DATA_DIR` | `./data` | thư mục chứa `forms.db` |
