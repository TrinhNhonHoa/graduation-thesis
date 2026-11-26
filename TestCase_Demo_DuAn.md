# Kịch Bản Kiểm Thử Demo Dự Án (Live Demo Test Cases)

**Đề tài:** Hệ thống Chấm công Nhận diện Khuôn mặt & Quản lý Nhân sự Nội bộ (FaceID Attendance & Internal HR)  
**URL cục bộ:** `http://127.0.0.1:5000/login`  
**Lệnh chạy server:** `.\venv\Scripts\python.exe app.py`

---

## Chuẩn bị trước khi Demo

- [ ] Khởi động Flask server tại `http://127.0.0.1:5000` (kiểm tra tải thành công mô hình ArcFace `models/best_model.pth`).
- [ ] Cấp quyền **Camera** và **Vị trí (GPS)** cho `http://127.0.0.1:5000` trên trình duyệt.
- [ ] Mở sẵn 2 cửa sổ trình duyệt song song: 1 cửa sổ thường cho **Admin** (`admin` / `admin123`), 1 cửa sổ ẩn danh cho **Nhân viên** (`NV001` / `123456`).
- [ ] Chuẩn bị đạo cụ kiểm thử bảo mật:
  - 1 điện thoại mở sẵn ảnh chân dung rõ nét của chính chủ (*Replay Attack*).
  - 1 ảnh in giấy nếu có (*Print Attack*).
  - 1 người khác hoặc tài khoản thứ 2 để kiểm thử **Chống chấm công hộ** và **Người lạ**.

---

## Nhóm 1: Đăng nhập, Phân quyền (RBAC) & Nhật ký bảo mật

| Mã TC | Tình huống kiểm thử | Thao tác Demo trực tiếp | Kết quả mong muốn | Kết quả thực tế | Trạng thái (Pass/Fail) |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **DEMO-01** | Đăng nhập sai mật khẩu | Tab **Cổng Nhân Viên**, nhập `NV001` + mật khẩu sai `000000` → nhấn Đăng nhập. | Báo lỗi sai thông tin, không vào được hệ thống; ghi nhận 1 dòng trạng thái **Thất bại** vào bảng `login_logs`. | | |
| **DEMO-02** | Đăng nhập Nhân viên thành công | Nhập `NV001` / `123456` → nhấn Đăng nhập. | Chuyển vào Cổng Nhân Viên (`/`), hiển thị đủ 3 tab: *Quét Mặt Chấm Công*, *Xin Nghỉ Phép*, *Ngày Công & Lương Cá Nhân*. | | |
| **DEMO-03** | Chặn truy cập trái phép trang Admin (RBAC) | Khi đang đăng nhập tài khoản Nhân viên, gõ trực tiếp URL `/admin` lên thanh địa chỉ. | Hệ thống chặn truy cập và tự động điều hướng về `/login` (hoặc trang nhân viên), không lộ dữ liệu quản trị. | | |
| **DEMO-04** | Đăng nhập Quản trị viên (Admin) | Đăng xuất → chuyển tab **Cổng Người Quản Lý**, nhập `admin` / `admin123`. | Chuyển vào `/admin` với đủ 8 tab quản trị; ghi nhận log đăng nhập **Thành công** kèm IP và trình duyệt. | | |

---

## Nhóm 2: Quản trị Nhân sự, Ca làm việc & Đăng ký 3–5 góc mặt

| Mã TC | Tình huống kiểm thử | Thao tác Demo trực tiếp | Kết quả mong muốn | Kết quả thực tế | Trạng thái (Pass/Fail) |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **DEMO-05** | Tạo/Cấu hình Ca làm việc linh hoạt | Tab **Ca Làm Việc** → kiểm tra hoặc tạo mới ca (*Ca Sáng 08:00–12:00*, *Ca Chiều 13:00–17:00*, *Ca Toàn Ngày 08:00–17:00*, `grace_minutes = 15`). | Lưu thành công, hiển thị trong danh sách ca và dropdown gán ca cho nhân viên. | | |
| **DEMO-06** | Đăng ký nhân viên mới bằng quét Camera đa góc (3–5 góc) | Tab **Quản Lý Nhân Viên** → Thêm mới → nhập Mã NV, Họ tên, Phòng ban, Lương cơ bản, chọn Ca làm việc → mở Camera quét: **Nhìn thẳng → Nghiêng trái (15–30°) → Nghiêng phải (15–30°)**. | Khung nhận diện bám mặt mượt theo thời gian thực (lật gương đúng chiều); lưu thành công 3–5 vector embedding 512-D vào CSDL; mật khẩu mặc định là `123456`. | | |
| **DEMO-07** | Kiểm tra trùng mã nhân viên | Thử thêm nhân viên mới với mã `emp_code` đã tồn tại (VD: `NV001`). | Hệ thống báo lỗi trùng mã nhân viên, không tạo bản ghi trùng lặp. | | |
| **DEMO-08** | Đăng ký / cập nhật bằng ảnh tải lên (Fallback) | Trong form thêm/sửa nhân viên, tải lên 1 ảnh chân dung từ máy tính. | Hệ thống trích xuất vector embedding từ ảnh và lưu thành công. | | |
| **DEMO-09** | Gán / Đổi ca làm việc cho nhân viên | Chỉnh sửa ca làm việc của 1 nhân viên (VD: chuyển sang *Ca Chiều*) và lưu lại. | Cập nhật thành công; các lần chấm công sau áp dụng khung giờ chuẩn của ca mới để tính Đúng giờ / Đi muộn. | | |

---

## Nhóm 3: Chấm công khuôn mặt Check-in / Check-out thời gian thực

| Mã TC | Tình huống kiểm thử | Thao tác Demo trực tiếp | Kết quả mong muốn | Kết quả thực tế | Trạng thái (Pass/Fail) |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **DEMO-10** | Nhận diện & bám khung khuôn mặt thời gian thực | Đăng nhập Nhân viên → tab **Quét Mặt Chấm Công** → nhìn vào camera và di chuyển nhẹ đầu sang trái/phải. | Khung theo dõi bám sát khuôn mặt liên tục (chu kỳ 350ms), hiển thị đúng chiều gương. | | |
| **DEMO-11** | Check-in khuôn mặt chính chủ (nhìn thẳng) | Nhấn **Check-in** khi nhìn thẳng vào camera. | Khung chuyển xanh, phát âm thanh phản hồi (beep), hiển thị Tên + Độ tương đồng (≥ 60%) + Điểm Liveness (≥ 60%) + Tọa độ GPS (hoặc `"Tại Văn phòng (Web Terminal)"`) + Trạng thái (*Đúng giờ* hoặc *Đi muộn* nếu sau giờ vào + 15 phút). | | |
| **DEMO-12** | Kiểm thử độ bền góc nghiêng (Multi-angle) | Ở lượt quét tiếp theo (hoặc tài khoản khác), xoay nhẹ mặt sang trái/phải khoảng 15–25° rồi chấm công. | Vẫn nhận diện chính xác nhờ so khớp **Max Cosine Similarity** trên tập 3–5 vector đa góc đã đăng ký. | | |
| **DEMO-13** | Check-out khi chưa Check-in trong ngày | Dùng 1 tài khoản chưa Check-in hôm nay, bấm thẳng nút **Check-out**. | Hệ thống cảnh báo chưa có lượt Check-in hôm nay, không ghi nhận sai dữ liệu. | | |
| **DEMO-14** | Check-out thành công & tính tổng giờ làm | Sau khi đã Check-in (và hết thời gian cooldown), nhấn **Check-out**. | Cập nhật giờ ra (`check_out`), tự động tính `work_hours` và hiển thị trong lịch sử chấm công. | | |

---

## Nhóm 4: Bảo mật sinh trắc học — Chống giả mạo (Liveness) & Chống chấm công hộ

| Mã TC | Tình huống kiểm thử | Thao tác Demo trực tiếp | Kết quả mong muốn | Kết quả thực tế | Trạng thái (Pass/Fail) |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **DEMO-15** | Tấn công phát lại qua màn hình điện thoại (*Replay Attack*) | Bật **Liveness = ON** → mở ảnh chân dung chính chủ trên điện thoại đưa trước webcam → bấm Check-in. | Cảnh báo đỏ **Phát hiện giả mạo (Spoof)** do điểm tổng hợp 4 đặc trưng (`S_sharp`, `S_fft`, `S_color`, `S_motion`) < 60%; từ chối chấm công. | | |
| **DEMO-16** | Tấn công bằng ảnh in giấy (*Print Attack*) | Đưa ảnh in mặt người ra trước webcam → bấm Check-in. | Cảnh báo đỏ **Giả mạo**, từ chối chấm công do thiếu chuyển động vi mô và bất thường phổ tần số/màu sắc. | | |
| **DEMO-17** | Bật/Tắt nhanh module Liveness để đối chứng | Click nút `#liveness-status-pill` để tắt Liveness (so sánh hành vi) rồi bật lại ON. | Khi OFF, hệ thống bỏ qua lớp kiểm tra Liveness; khi bật lại ON, lớp bảo vệ chống giả mạo hoạt động trở lại ngay lập tức. | | |
| **DEMO-18** | Chống chấm công hộ (*Proxy Attendance*) | Đang đăng nhập tài khoản `NV001`, đưa mặt của **nhân viên khác** (`NV002`, đã có trong CSDL) vào quét. | Hệ thống phát hiện không khớp chủ tài khoản (`wrong_account = True`), báo đỏ **"Nghiêm cấm chấm công hộ"** và từ chối ghi công. | | |
| **DEMO-19** | Khuôn mặt người lạ (không có trong CSDL) | Đưa khuôn mặt của người chưa đăng ký vào camera → bấm Check-in. | Độ tương đồng Cosine < 60% → từ chối nhận diện, không gán nhầm sang bất kỳ nhân viên nào trong CSDL. | | |
| **DEMO-20** | Chống spam quét trùng liên tiếp (Cooldown 180s) | Vừa Check-in thành công xong, bấm Check-in lại ngay trong vòng 3 phút. | Hệ thống chặn thao tác và thông báo còn trong thời gian chờ (`ATTENDANCE_COOLDOWN_SEC = 180` giây), không sinh bản ghi trùng. | | |

---

## Nhóm 5: Quy trình Xin nghỉ phép xác thực FaceID (≥ 3 ngày) & Phê duyệt

| Mã TC | Tình huống kiểm thử | Thao tác Demo trực tiếp | Kết quả mong muốn | Kết quả thực tế | Trạng thái (Pass/Fail) |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **DEMO-21** | Chặn đơn xin nghỉ gửi gấp (< 3 ngày) | Tab **Xin Nghỉ Phép** → chọn ngày nghỉ là ngày mai hoặc sau 2 ngày → nhập lý do → gửi đơn. | Hệ thống chặn và báo lỗi quy định phải gửi đơn **trước ít nhất 3 ngày** (`min_days = 3`). | | |
| **DEMO-22** | Chặn đơn nghỉ phép khi quét mặt giả mạo / sai người | Chọn ngày nghỉ hợp lệ (≥ 3 ngày tới), nhưng đưa ảnh điện thoại hoặc mặt người khác vào xác thực FaceID. | Từ chối tạo đơn do không vượt qua Liveness hoặc không khớp chủ tài khoản. | | |
| **DEMO-23** | Gửi đơn nghỉ phép hợp lệ kèm xác thực FaceID | Chọn ngày nghỉ ≥ 3 ngày tới, nhập lý do, xác thực bằng khuôn mặt chính chủ → Gửi đơn. | Tạo đơn thành công với trạng thái **Chờ duyệt** và gắn huy hiệu **Đã xác thực FaceID**. | | |
| **DEMO-24** | Admin duyệt / từ chối đơn & đồng bộ sang nhân viên | Đăng nhập Admin → tab **Duyệt Nghỉ Phép** → kiểm tra huy hiệu FaceID → bấm **Phê duyệt** (hoặc Từ chối). | Trạng thái đơn cập nhật ngay; bên Cổng Nhân Viên hiển thị **Đã duyệt** và tự động cộng vào số ngày nghỉ phép có lương khi tính công. | | |

---

## Nhóm 6: Lịch chấm công, Thống kê, Bảng lương, Xuất báo cáo & Nhật ký đăng nhập

| Mã TC | Tình huống kiểm thử | Thao tác Demo trực tiếp | Kết quả mong muốn | Kết quả thực tế | Trạng thái (Pass/Fail) |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **DEMO-25** | Lọc & Chỉnh sửa / Thêm công thủ công (Admin) | Tab **Lịch Chấm Công** → lọc theo Ngày/Tuần/Tháng/Nhân viên → thử thêm hoặc sửa 1 dòng chấm công thủ công. | Bảng lọc đúng điều kiện; thao tác thêm/sửa lưu thành công và cập nhật tức thì. | | |
| **DEMO-26** | In biểu mẫu A4 (`Mẫu số: 02-LĐTL`) & Xuất CSV | Tại tab **Lịch Chấm Công**, nhấn **In bảng chấm công A4** và **Xuất CSV**. | Mở bản xem trước in chuẩn hành chính Việt Nam (`Mẫu số: 02-LĐTL`) và tải xuống file `.csv` đọc đúng tiếng Việt UTF-8. | | |
| **DEMO-27** | Thống kê tổng hợp theo thời gian & phòng ban | Tab **Thống Kê Báo Cáo** → chuyển bộ lọc Ngày / Tuần / Tháng và lọc theo Phòng ban. | Hiển thị đúng tỷ lệ & số liệu: *Đúng giờ, Đi muộn, Về sớm, Vắng mặt, Nghỉ phép đã duyệt*. | | |
| **DEMO-28** | Kiểm chứng công thức Bảng lương (Admin & Nhân viên) | Mở tab **Bảng Lương & Ngày Công** (Admin) và **Ngày Công & Lương Cá Nhân** (Nhân viên), chọn tháng hiện tại. | Hiển thị đầy đủ (không kẹt `"Đang tải..."`); tính khớp công thức: `Lương thực nhận = max(0, round((Ngày công + Nghỉ phép duyệt) × (Lương cơ bản / 26) - Số lần đi muộn × 50.000))`. | | |
| **DEMO-29** | Kiểm tra Báo cáo Nhật ký Đăng nhập (Audit Trail) | Tab **Báo Cáo Đăng Nhập** (Admin) → lọc theo vai trò (Admin/Nhân viên) và ngày. | Hiển thị đầy đủ lịch sử đăng nhập **Thành công** (`DEMO-02`, `DEMO-04`) và **Thất bại** (`DEMO-01`) kèm thời gian, địa chỉ IP và trình duyệt. | | |

---

## Tổng kết kết quả Demo

- **Tổng số Test Case:** 29
- **Số lượng Pass:** ___ / 29
- **Số lượng Fail:** ___ / 29
- **Người thực hiện / Ngày kiểm thử:** ______________________
