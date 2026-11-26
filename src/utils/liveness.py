"""
Module Kiểm Tra Khuôn Mặt Sống / Chống Giả Mạo (Face Anti-Spoofing & Liveness Detection).
Phục vụ mục tiêu 1.1.5 & 1.2.3 trong Luận văn tốt nghiệp:
Ngăn chặn các hình thức gian lận chấm công bằng:
  1. Ảnh in trên giấy (Print attack)
  2. Ảnh hoặc video phát trên màn hình điện thoại/máy tính bảng (Replay/Screen attack)

Phương pháp kết hợp:
  - Phân tích kết cấu da & độ nét (Laplacian Variance & Texture sharpness)
  - Phân tích hiện tượng nhiễu Moiré & phổ tần số cao (Fourier Transform - FFT)
  - Phân tích phân bố không gian màu da tự nhiên (YCbCr / HSV Color distribution)
  - Phân tích vi chuyển động và tính đàn hồi của các điểm mốc khuôn mặt (Landmark dynamics)
"""
import time
import cv2
import numpy as np
from PIL import Image


class LivenessDetector:
    def __init__(self, liveness_threshold: float = 0.60):
        self.threshold = liveness_threshold
        # Lưu lịch sử vị trí landmarks và bounding box theo thời gian để kiểm tra chuyển động
        self.history = {}  # {session_id: list of landmark states}
        self.cleanup_time = time.time()

    def _cleanup_history(self):
        """Dọn dẹp lịch sử cũ sau mỗi 60 giây."""
        now = time.time()
        if now - self.cleanup_time > 60:
            self.history.clear()
            self.cleanup_time = now

    def _check_laplacian_sharpness(self, face_bgr: np.ndarray) -> tuple[float, float]:
        """
        Đo phương sai Laplacian để kiểm tra độ tương phản và kết cấu bề mặt.
        - Ảnh in giấy hoặc màn hình chất lượng thấp thường bị mờ (variance quá thấp)
        - Hoặc nhiễu hạt in ấn quá thô (variance bất thường)
        """
        gray = cv2.cvtColor(face_bgr, cv2.COLOR_BGR2GRAY)
        laplacian = cv2.Laplacian(gray, cv2.CV_64F)
        var = float(laplacian.var())

        # Ngưỡng tối ưu cho webcam thông thường (kể cả ảnh nén 480x360): 30 - 2200
        if var < 25:
            score = max(0.10, var / 25.0 * 0.35)
        elif var > 2400:
            score = 0.30  # Nhiễu hạt in ấn hoặc moiré quá gắt
        else:
            score = min(1.0, 0.72 + (var - 25) / 300.0 * 0.28)
        return score, var

    def _check_fft_screen_moire(self, face_bgr: np.ndarray) -> tuple[float, float]:
        """
        Phân tích miền tần số Fourier 2D để phát hiện nhiễu Moiré (lưới điểm ảnh của màn hình).
        Màn hình điện thoại/máy tính có các dải tần số cao tuần hoàn đặc trưng.
        """
        gray = cv2.cvtColor(face_bgr, cv2.COLOR_BGR2GRAY)
        resized = cv2.resize(gray, (128, 128))
        f = np.fft.fft2(resized)
        fshift = np.fft.fftshift(f)
        magnitude_spectrum = 20 * np.log(np.abs(fshift) + 1e-8)

        # Tính tỷ lệ năng lượng ở vùng viền tần số cao so với vùng trung tâm
        h, w = magnitude_spectrum.shape
        cy, cx = h // 2, w // 2
        r_inner = 20
        r_outer = 50

        y, x = np.ogrid[:h, :w]
        dist_from_center = np.sqrt((x - cx) ** 2 + (y - cy) ** 2)

        mask_mid_high = (dist_from_center >= r_inner) & (dist_from_center <= r_outer)
        high_energy_ratio = float(np.mean(magnitude_spectrum[mask_mid_high]) / (np.mean(magnitude_spectrum) + 1e-8))

        # Da thật có phổ tần số liên tục mềm mại, màn hình LCD có gợn sóng sắc nhọn hoặc ảnh in quá phẳng
        if high_energy_ratio > 1.32:
            score = 0.25  # Khả năng cao là màn hình kỹ thuật số (Moiré)
        elif high_energy_ratio < 0.88:
            score = 0.30  # Ảnh 2D quá phẳng / mờ
        else:
            score = 0.95
        return score, high_energy_ratio

    def _check_skin_color_distribution(self, face_bgr: np.ndarray) -> tuple[float, dict]:
        """
        Kiểm tra tính sinh lý học của màu da trong không gian YCrCb và HSV.
        - Da người thật có dải sắc thái Cr và Cb nằm trong vùng elip sinh học xác định.
        - Màn hình điện thoại thường phát tán nhiều ánh sáng xanh (blue shift)
          và phản xạ ánh sáng trắng (specular reflection / glare).
        """
        ycrcb = cv2.cvtColor(face_bgr, cv2.COLOR_BGR2YCrCb)
        hsv = cv2.cvtColor(face_bgr, cv2.COLOR_BGR2HSV)

        cr = ycrcb[:, :, 1]
        cb = ycrcb[:, :, 2]
        sat = hsv[:, :, 1]
        val = hsv[:, :, 2]

        # Vùng da người chuẩn: Cr ∈ [130, 175], Cb ∈ [75, 130]
        skin_mask = (cr >= 130) & (cr <= 175) & (cb >= 75) & (cb <= 130)
        skin_ratio = float(np.mean(skin_mask))

        # Kiểm tra độ lóa màn hình (vùng quá sáng Saturation thấp, Value rất cao)
        glare_mask = (val > 235) & (sat < 35)
        glare_ratio = float(np.mean(glare_mask))

        # Kiểm tra ám xanh ánh sáng nền màn hình LCD/OLED (Blue-cast)
        b_mean = float(np.mean(face_bgr[:, :, 0]))
        r_mean = float(np.mean(face_bgr[:, :, 2]))
        blue_cast_ratio = b_mean / (r_mean + 1e-5)

        if glare_ratio > 0.08:
            # Hiện tượng phản xạ ánh sáng trên kính điện thoại / giấy bóng
            color_score = 0.20
        elif blue_cast_ratio > 1.18:
            # Ánh sáng nền xanh đặc trưng của màn hình điện tử
            color_score = 0.25
        elif skin_ratio < 0.25:
            color_score = max(0.15, skin_ratio)
        elif skin_ratio > 0.40:
            color_score = min(1.0, 0.72 + skin_ratio * 0.28)
        else:
            color_score = max(0.35, skin_ratio * 1.6)

        return color_score, {
            "skin_ratio": round(skin_ratio, 3),
            "glare_ratio": round(glare_ratio, 3),
            "blue_cast_ratio": round(blue_cast_ratio, 3),
        }

    def _check_2d_frame_border(self, frame_bgr: np.ndarray, box_arr: np.ndarray) -> tuple[bool, int]:
        """
        Phát hiện khung viền hình chữ nhật thẳng (viền điện thoại / mép giấy ảnh 2D)
        bao quanh khuôn mặt trong vùng mở rộng 1.7x bounding box.
        """
        h, w, _ = frame_bgr.shape
        x1, y1, x2, y2 = [int(v) for v in box_arr]
        bw, bh = max(1, x2 - x1), max(1, y2 - y1)
        pad_x, pad_y = int(bw * 0.45), int(bh * 0.45)

        ex1, ey1 = max(0, x1 - pad_x), max(0, y1 - pad_y)
        ex2, ey2 = min(w, x2 + pad_x), min(h, y2 + pad_y)
        region = frame_bgr[ey1:ey2, ex1:ex2]
        if region.size == 0 or region.shape[0] < 40 or region.shape[1] < 40:
            return False, 0

        gray = cv2.cvtColor(region, cv2.COLOR_BGR2GRAY)
        edges = cv2.Canny(cv2.GaussianBlur(gray, (5, 5), 0), 50, 150)

        # Che toàn bộ vùng khuôn mặt để không nhận nhầm đường nét khuôn mặt
        face_x1 = max(0, (x1 - ex1) - 4)
        face_y1 = max(0, (y1 - ey1) - 4)
        face_x2 = min(edges.shape[1], (x2 - ex1) + 4)
        face_y2 = min(edges.shape[0], (y2 - ey1) + 4)
        if face_x2 > face_x1 and face_y2 > face_y1:
            edges[face_y1:face_y2, face_x1:face_x2] = 0

        min_line_len = int(min(bw, bh) * 0.65)
        lines = cv2.HoughLinesP(edges, 1, np.pi / 180, threshold=50,
                                minLineLength=max(35, min_line_len), maxLineGap=10)
        if lines is None:
            return False, 0

        top_or_bottom_h = 0
        left_v = 0
        right_v = 0
        for line in lines[:, 0]:
            lx1, ly1, lx2, ly2 = line
            mx, my = (lx1 + lx2) * 0.5, (ly1 + ly2) * 0.5
            angle = abs(np.degrees(np.arctan2(ly2 - ly1, lx2 - lx1)))
            if angle < 12 or angle > 168:
                if my <= face_y1 + 6 or my >= face_y2 - 6:
                    top_or_bottom_h += 1
            elif 78 < angle < 102:
                if mx <= face_x1 + 6:
                    left_v += 1
                elif mx >= face_x2 - 6:
                    right_v += 1

        # Yêu cầu có cả cạnh trái + cạnh phải + ít nhất 1 cạnh ngang (trên/dưới) bao quanh mặt
        has_2d_frame = (left_v >= 1 and right_v >= 1 and top_or_bottom_h >= 1)
        return has_2d_frame, left_v + right_v + top_or_bottom_h

    def _check_micro_motion(self, session_key: str, landmarks: np.ndarray) -> tuple[float, str]:
        """
        Kiểm tra vi chuyển động khuôn mặt giữa các frame liên tiếp:
        - Ảnh in / màn hình để cố định: khoảng cách landmark gần như bằng 0 (chết tĩnh).
        - Người thật: có vi dao động mắt, hô hấp, cử động đầu tự nhiên (độ xê dịch 0.3px - 50px).
        """
        curr_lm = np.asarray(landmarks, dtype=np.float32)
        self._cleanup_history()
        history = self.history.setdefault(session_key, [])
        now = time.time()
        history.append({"time": now, "landmarks": curr_lm})

        # Chỉ giữ lịch sử trong vòng 5 giây
        history = [h for h in history if now - h["time"] <= 5.0]
        self.history[session_key] = history

        if len(history) < 2:
            return 0.78, "Đang khởi tạo chuỗi frame"

        prev_lm = np.asarray(history[-2]["landmarks"], dtype=np.float32)

        # Tính độ dịch chuyển trung bình của 5 điểm mốc
        disp = float(np.mean(np.linalg.norm(curr_lm - prev_lm, axis=1)))

        if disp < 0.25:
            # Gần như bất động hoàn toàn -> ảnh 2D tĩnh gá cố định
            return 0.15, "Cảnh báo: Khuôn mặt bất động (nghi ngờ ảnh 2D cố định)"
        elif disp > 85.0:
            # Chuyển động quá giật (đưa ảnh nhanh vào ống kính)
            return 0.55, "Chuyển động quá đột ngột"
        else:
            # Vi chuyển động tự nhiên của người sống
            return 0.96, "Chuyển động tự nhiên"

    def check_liveness(
        self,
        frame_rgb: Image.Image | np.ndarray,
        box: np.ndarray | None,
        landmarks: np.ndarray | None,
        session_key: str = "default",
    ) -> dict:
        """
        Đánh giá độ sống (Liveness Score) của khuôn mặt.
        Trả về:
          - is_live: True/False
          - liveness_score: [0.0 - 1.0]
          - liveness_pct: [0% - 100%]
          - details: chi tiết từng phép thử (độ nét, moire, màu da, chuyển động)
          - message: thông báo giải thích
        """
        if isinstance(frame_rgb, Image.Image):
            frame_np = np.array(frame_rgb)
        else:
            frame_np = frame_rgb

        # Chuyển sang BGR cho OpenCV
        frame_bgr = cv2.cvtColor(frame_np, cv2.COLOR_RGB2BGR)
        h, w, _ = frame_bgr.shape

        if box is None:
            return {
                "is_live": False,
                "liveness_score": 0.0,
                "liveness_pct": 0.0,
                "message": "Không tìm thấy hộp giới hạn khuôn mặt.",
            }

        box_arr = np.asarray(box, dtype=np.float32)
        lm_arr = np.asarray(landmarks, dtype=np.float32) if landmarks is not None else None

        # Cắt vùng khuôn mặt
        x1, y1, x2, y2 = [int(v) for v in box_arr]
        x1, y1 = max(0, x1), max(0, y1)
        x2, y2 = min(w, x2), min(h, y2)

        if (x2 - x1) < 20 or (y2 - y1) < 20:
            return {
                "is_live": False,
                "liveness_score": 0.0,
                "liveness_pct": 0.0,
                "message": "Khuôn mặt quá nhỏ hoặc ở quá xa camera.",
            }

        face_crop = frame_bgr[y1:y2, x1:x2]

        # 1. Phân tích độ nét & kết cấu (Laplacian Variance)
        sharp_score, lap_var = self._check_laplacian_sharpness(face_crop)

        # 2. Phân tích Moiré & phổ tần số Fourier (FFT)
        fft_score, high_ratio = self._check_fft_screen_moire(face_crop)

        # 3. Phân tích phân bố sắc tố da (YCbCr / HSV)
        color_score, color_details = self._check_skin_color_distribution(face_crop)

        # 4. Phân tích vi chuyển động tự nhiên nếu có landmarks
        if lm_arr is not None and len(lm_arr) > 0:
            motion_score, motion_msg = self._check_micro_motion(session_key, lm_arr)
        else:
            motion_score, motion_msg = 0.75, "Không có landmarks"

        # 5. Phát hiện khung viền hình chữ nhật (màn hình điện thoại / mép ảnh 2D)
        has_2d_frame, border_lines = self._check_2d_frame_border(frame_bgr, box_arr)

        # Tính điểm tổng hợp (Weighted Ensemble)
        weights = {
            "sharpness": 0.25,
            "fft_moire": 0.25,
            "skin_color": 0.30,
            "micro_motion": 0.20,
        }

        total_score = (
            sharp_score * weights["sharpness"]
            + fft_score * weights["fft_moire"]
            + color_score * weights["skin_color"]
            + motion_score * weights["micro_motion"]
        )

        # Áp dụng cơ chế trừ điểm / phủ quyết khi phát hiện dấu hiệu giả mạo 2D rõ ràng
        spoof_reason = ""
        if has_2d_frame:
            total_score = min(total_score * 0.55, 0.42)
            spoof_reason = "Cảnh báo: Phát hiện khung viền ảnh 2D / màn hình điện thoại — Từ chối chấm công!"
        elif color_details["glare_ratio"] > 0.08 or color_details["blue_cast_ratio"] > 1.18:
            total_score = min(total_score * 0.60, 0.45)
            spoof_reason = "Cảnh báo: Phát hiện ánh sáng phản chiếu / màn hình thiết bị phát lại (Ảnh 2D) — Từ chối chấm công!"
        elif fft_score <= 0.35:
            total_score = min(total_score * 0.60, 0.46)
            spoof_reason = "Cảnh báo: Phát hiện nhiễu Moiré / kết cấu ảnh 2D (Replay Attack) — Từ chối chấm công!"
        elif sharp_score <= 0.35:
            total_score = min(total_score * 0.65, 0.48)
            spoof_reason = "Cảnh báo: Phát hiện ảnh in 2D / hình ảnh không tự nhiên (Print Attack) — Từ chối chấm công!"
        elif motion_score <= 0.20:
            total_score = min(total_score * 0.65, 0.49)
            spoof_reason = "Cảnh báo: Khuôn mặt bất động như ảnh tĩnh 2D — Từ chối chấm công!"

        total_score = round(min(1.0, max(0.0, total_score)), 3)
        is_live = total_score >= self.threshold

        if is_live:
            msg = "Xác thực người thật (Live Person)"
        else:
            msg = spoof_reason or "Cảnh báo: Phát hiện giả mạo ảnh 2D — Từ chối chấm công!"

        return {
            "is_live": is_live,
            "liveness_score": total_score,
            "liveness_pct": round(total_score * 100, 1),
            "message": msg,
            "details": {
                "sharpness_score": round(sharp_score, 3),
                "laplacian_var": round(lap_var, 1),
                "fft_score": round(fft_score, 3),
                "color_score": round(color_score, 3),
                "motion_score": round(motion_score, 3),
                "motion_msg": motion_msg,
                "skin_ratio": color_details["skin_ratio"],
                "glare_ratio": color_details["glare_ratio"],
                "blue_cast_ratio": color_details["blue_cast_ratio"],
                "has_2d_frame": has_2d_frame,
                "border_lines": border_lines,
            },
        }


# Khởi tạo singleton instance
liveness_detector = LivenessDetector(liveness_threshold=0.60)
