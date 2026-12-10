/**
 * FaceID Attendance System — Employee Portal & Live Cam Controller
 * Hỗ trợ:
 * 1. Quét mặt Vào ca (Check-in) & Ra ca (Check-out) kèm ghi nhận vị trí GPS, thời gian, ca làm.
 * 2. Nộp đơn xin nghỉ phép (bắt buộc trước >= 3 ngày & chụp mặt xác thực trực tiếp qua Camera).
 * 3. Xem số ngày công và bảng lương cá nhân theo tháng.
 */

// ── Biến trạng thái ──────────────────────────────────────────────────────────
let videoStream = null;
let isProcessingFrame = false;
let scanIntervalId = null;
let soundEnabled = true;
let currentFacingMode = 'user';
let lastMatchedCode = null;
let lastMatchedTime = 0;
let popupHideTimer = null;

// Chế độ chấm công tự động thích nghi theo lịch làm việc ('auto')
let currentAttendanceMode = 'auto';
// Tọa độ / Vị trí GPS hiện tại
let currentGpsLocation = 'Văn phòng Công ty (Mặc định)';
// Tab hiện tại của cổng nhân viên ('attendance' | 'leave' | 'payroll')
let currentEmpTab = 'attendance';

// ── DOM Elements ────────────────────────────────────────────────────────────
const videoEl        = document.getElementById('kiosk-video');
const canvasEl       = document.getElementById('kiosk-canvas');
const camDot         = document.getElementById('cam-dot');
const camStatusText  = document.getElementById('cam-status-text');
const matchPopup     = document.getElementById('match-popup');
const popupName      = document.getElementById('popup-name');
const popupCode      = document.getElementById('popup-code');
const popupDept      = document.getElementById('popup-dept');
const popupTime      = document.getElementById('popup-time');
const popupSim       = document.getElementById('popup-sim');
const popupSimBar    = document.getElementById('popup-sim-bar');
const popupAvatar    = document.getElementById('popup-avatar');
const mismatchBadge  = document.getElementById('mismatch-badge');
const mismatchText   = document.getElementById('mismatch-text');
const unregisteredBadge = document.getElementById('unregistered-badge');
let unregisteredHideTimer = null;
const cooldownWarningBadge = document.getElementById('cooldown-warning-badge');
const cooldownWarningText  = document.getElementById('cooldown-warning-text');
const popupStatusPill      = document.getElementById('popup-status-pill');
let cooldownHideTimer = null;
const hudGuide       = document.getElementById('hud-guide');

// Auto status banner & Today status
const autoModeBanner   = document.getElementById('auto-mode-banner');
const todayCheckinEl   = document.getElementById('today-checkin-time');
const todayCheckoutEl  = document.getElementById('today-checkout-time');
const todayWorkHoursEl = document.getElementById('today-work-hours');
const latestStatus     = document.getElementById('latest-status');
const cardStatusBadge  = document.getElementById('card-status-badge');

// GPS Location elements
const gpsLocationText  = document.getElementById('gps-location-text');
const empLocDisplay    = document.getElementById('emp-loc-display');

// Canvas theo dấu khuôn mặt (Face Tracking Overlay)
const trackingCanvas = document.getElementById('face-tracking-canvas');
let clearTrackingTimer = null;

function drawFaceBox(box, label, color = '#10b981') {
  if (!trackingCanvas || !videoEl || !box) return;
  const ctx = trackingCanvas.getContext('2d');

  const rect = videoEl.getBoundingClientRect();
  trackingCanvas.width = rect.width;
  trackingCanvas.height = rect.height;

  ctx.clearRect(0, 0, trackingCanvas.width, trackingCanvas.height);

  const srcW = canvasEl.width || 480;
  const srcH = canvasEl.height || 360;
  const scaleX = rect.width / srcW;
  const scaleY = rect.height / srcH;

  // Vì #kiosk-video có CSS transform: scaleX(-1) (hiệu ứng gương),
  // cần lật ngang tọa độ X của hộp giới hạn để khung vuông bám sát đúng vị trí khuôn mặt trên màn hình:
  const mirroredX1 = (srcW - box[2]) * scaleX;
  const y1 = box[1] * scaleY;
  const w = (box[2] - box[0]) * scaleX;
  const h = (box[3] - box[1]) * scaleY;
  const x1 = mirroredX1;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.shadowColor = color;
  ctx.shadowBlur = 8;

  ctx.beginPath();
  if (ctx.roundRect) {
    ctx.roundRect(x1, y1, w, h, 6);
  } else {
    ctx.rect(x1, y1, w, h);
  }
  ctx.stroke();

  const cLen = Math.min(18, w * 0.25, h * 0.25);
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x1, y1 + cLen); ctx.lineTo(x1, y1); ctx.lineTo(x1 + cLen, y1);
  ctx.moveTo(x1 + w - cLen, y1); ctx.lineTo(x1 + w, y1); ctx.lineTo(x1 + w, y1 + cLen);
  ctx.moveTo(x1, y1 + h - cLen); ctx.lineTo(x1, y1 + h); ctx.lineTo(x1 + cLen, y1 + h);
  ctx.moveTo(x1 + w - cLen, y1 + h); ctx.lineTo(x1 + w, y1 + h); ctx.lineTo(x1 + w, y1 + h - cLen);
  ctx.stroke();

  if (label) {
    ctx.shadowBlur = 0;
    ctx.font = 'bold 13px Inter, sans-serif';
    const tagWidth = ctx.measureText(label).width + 16;
    const tagH = 24;
    const tagX = Math.max(0, x1);
    const tagY = Math.max(0, y1 - tagH - 4);

    ctx.fillStyle = color;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(tagX, tagY, tagWidth, tagH, 4);
    else ctx.rect(tagX, tagY, tagWidth, tagH);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, tagX + 8, tagY + 16);
  }

  ctx.restore();

  clearTimeout(clearTrackingTimer);
  clearTrackingTimer = setTimeout(() => {
    ctx.clearRect(0, 0, trackingCanvas.width, trackingCanvas.height);
  }, 450);
}

function clearFaceBox() {
  if (!trackingCanvas) return;
  const ctx = trackingCanvas.getContext('2d');
  ctx.clearRect(0, 0, trackingCanvas.width, trackingCanvas.height);
}

// ── Đồng hồ thực tế ──────────────────────────────────────────────────────────
function updateClock() {
  const now = new Date();
  const timeStr = now.toLocaleTimeString('vi-VN', { hour12: false });
  const days = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
  const dayName = days[now.getDay()];
  const dateStr = `${dayName}, ${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;

  const ct = document.getElementById('clock-time');
  const cd = document.getElementById('clock-date');
  if (ct) ct.textContent = timeStr;
  if (cd) cd.textContent = dateStr;
}
setInterval(updateClock, 1000);
updateClock();

// ── Định vị GPS (Geolocation API) ────────────────────────────────────────────
function initGeolocation() {
  if (!navigator.geolocation) {
    setLocationDisplay('Trình duyệt không hỗ trợ GPS (Văn phòng)');
    return;
  }

  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      const lat = pos.coords.latitude.toFixed(5);
      const lon = pos.coords.longitude.toFixed(5);
      let locStr = `GPS: ${lat}, ${lon}`;
      setLocationDisplay(locStr);

      try {
        const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=16`);
        if (res.ok) {
          const data = await res.json();
          if (data && data.display_name) {
            const shortAddr = data.display_name.split(',').slice(0, 3).join(',');
            locStr = `${shortAddr} (${lat}, ${lon})`;
            setLocationDisplay(locStr);
          }
        }
      } catch (e) {
        // Giữ nguyên tọa độ GPS nếu không gọi được reverse geocode
      }
    },
    (err) => {
      console.warn('Geolocation warning:', err.message);
      setLocationDisplay('Tại Văn phòng (Web Terminal)');
    },
    { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }
  );
}

function setLocationDisplay(locText) {
  currentGpsLocation = locText;
  if (gpsLocationText) gpsLocationText.textContent = locText;
  if (empLocDisplay) empLocDisplay.textContent = locText;
}

// ── Tự động cập nhật trạng thái Vào ca / Ra ca theo lịch làm việc ────────────
function updateAutoAttendanceUI(hasCheckin, hasCheckout) {
  if (!autoModeBanner) return;
  if (hasCheckin && hasCheckout) {
    autoModeBanner.style.background = '#eff6ff';
    autoModeBanner.style.borderColor = '#bfdbfe';
    autoModeBanner.style.color = '#1d4ed8';
    autoModeBanner.textContent = 'Trạng thái hôm nay: Đã hoàn thành Vào ca & Ra ca';
    if (hudGuide && currentEmpTab === 'attendance') {
      hudGuide.textContent = 'Bạn đã hoàn thành chấm công Vào ca và Ra ca hôm nay';
    }
  } else if (hasCheckin) {
    autoModeBanner.style.background = '#fffbeb';
    autoModeBanner.style.borderColor = '#fde68a';
    autoModeBanner.style.color = '#b45309';
    autoModeBanner.textContent = 'Tự động ghi nhận lượt tiếp theo: Ra ca (Check-out)';
    if (hudGuide && currentEmpTab === 'attendance') {
      hudGuide.textContent = 'Đưa khuôn mặt vào khung hình để tự động ghi nhận RA CA (CHECK-OUT)';
    }
  } else {
    autoModeBanner.style.background = '#ecfdf5';
    autoModeBanner.style.borderColor = '#a7f3d0';
    autoModeBanner.style.color = '#047857';
    autoModeBanner.textContent = 'Tự động ghi nhận lượt hiện tại: Vào ca (Check-in)';
    if (hudGuide && currentEmpTab === 'attendance') {
      hudGuide.textContent = 'Đưa khuôn mặt vào khung hình để tự động ghi nhận VÀO CA (CHECK-IN)';
    }
  }
}

function syncAutoBannerFromDom() {
  const hasIn = todayCheckinEl && todayCheckinEl.textContent.trim() !== '—';
  const hasOut = todayCheckoutEl && todayCheckoutEl.textContent.trim() !== '—';
  updateAutoAttendanceUI(hasIn, hasOut);
}

// ── Chuyển đổi Tab Cổng Nhân Viên ────────────────────────────────────────────
const empTabBtns          = document.querySelectorAll('.emp-tab-btn');
const empMainWorkspace    = document.getElementById('emp-main-workspace');
const empPayrollWorkspace = document.getElementById('emp-payroll-workspace');
const empProfileWorkspace = document.getElementById('emp-profile-workspace');
const rightPanelAtt       = document.getElementById('right-panel-attendance');
const rightPanelLeave     = document.getElementById('right-panel-leave');

function switchEmpTab(tabName) {
  empTabBtns.forEach(b => b.classList.toggle('active', b.dataset.empTab === tabName));
  currentEmpTab = tabName;

  if (tabName === 'payroll') {
    if (empMainWorkspace) empMainWorkspace.classList.add('hidden');
    if (empProfileWorkspace) empProfileWorkspace.classList.add('hidden');
    if (empPayrollWorkspace) empPayrollWorkspace.classList.remove('hidden');
    loadEmployeePayroll();
  } else if (tabName === 'profile') {
    if (empMainWorkspace) empMainWorkspace.classList.add('hidden');
    if (empPayrollWorkspace) empPayrollWorkspace.classList.add('hidden');
    if (empProfileWorkspace) empProfileWorkspace.classList.remove('hidden');
    loadEmployeeProfile();
  } else {
    if (empMainWorkspace) empMainWorkspace.classList.remove('hidden');
    if (empPayrollWorkspace) empPayrollWorkspace.classList.add('hidden');
    if (empProfileWorkspace) empProfileWorkspace.classList.add('hidden');

    if (tabName === 'leave') {
      if (rightPanelAtt) rightPanelAtt.classList.add('hidden');
      if (rightPanelLeave) rightPanelLeave.classList.remove('hidden');
      if (hudGuide) hudGuide.textContent = 'Nhìn thẳng vào camera khi bấm "Quét Mặt Xác Thực & Gửi Đơn"';
      loadMyLeaveRequests();
    } else {
      if (rightPanelAtt) rightPanelAtt.classList.remove('hidden');
      if (rightPanelLeave) rightPanelLeave.classList.add('hidden');
      syncAutoBannerFromDom();
    }
  }
}

empTabBtns.forEach(btn => {
  btn.addEventListener('click', () => switchEmpTab(btn.dataset.empTab));
});

const headerProfilePill = document.getElementById('header-emp-profile-pill');
if (headerProfilePill) {
  headerProfilePill.addEventListener('click', () => switchEmpTab('profile'));
}

// ── Web Audio API: Âm thanh thông báo ───────────────────────────────────────
let audioCtx = null;
function playSuccessBeep() {
  if (!soundEnabled) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();

    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, audioCtx.currentTime + 0.15);

    gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.25);

    osc.connect(gain);
    gain.connect(audioCtx.destination);

    osc.start();
    osc.stop(audioCtx.currentTime + 0.25);
  } catch (e) {
    console.warn('Audio play error:', e);
  }
}

// ── Khởi động Camera ────────────────────────────────────────────────────────
async function startCamera() {
  if (videoStream) {
    videoStream.getTracks().forEach(track => track.stop());
  }

  camStatusText.textContent = 'Đang mở máy ảnh...';
  camDot.className = 'cam-dot warn';

  try {
    const constraints = {
      video: {
        width: { ideal: 640 },
        height: { ideal: 480 },
        facingMode: currentFacingMode
      },
      audio: false
    };

    videoStream = await navigator.mediaDevices.getUserMedia(constraints);
    videoEl.srcObject = videoStream;

    await new Promise(resolve => {
      videoEl.onloadedmetadata = () => {
        videoEl.play();
        resolve();
      };
    });

    camStatusText.textContent = 'Camera sẵn sàng · Đang quét';
    camDot.className = 'cam-dot live';
    startContinuousScanning();
  } catch (err) {
    console.error('Camera error:', err);
    camStatusText.textContent = 'Không thể truy cập camera';
    camDot.className = 'cam-dot';
    hudGuide.textContent = 'Vui lòng cấp quyền truy cập Camera trong trình duyệt.';
  }
}

// ── Quét và Nhận dạng liên tục (350ms) ──────────────────────────────────────
function startContinuousScanning() {
  if (scanIntervalId) clearInterval(scanIntervalId);
  scanIntervalId = setInterval(captureAndRecognize, 350);
}

async function captureFrameBlob() {
  if (!videoStream || videoEl.readyState < 2) return null;
  const targetW = 480;
  const targetH = 360;
  canvasEl.width = targetW;
  canvasEl.height = targetH;
  const ctx = canvasEl.getContext('2d');
  ctx.drawImage(videoEl, 0, 0, targetW, targetH);
  return await new Promise(resolve => canvasEl.toBlob(resolve, 'image/jpeg', 0.85));
}

async function captureAndRecognize() {
  // Quét liên tục ở cả 2 tab có Camera: 'attendance' (Chấm công) và 'leave' (Xin nghỉ phép)
  if (currentEmpTab === 'payroll') return;
  if (isProcessingFrame || !videoStream || videoEl.readyState < 2) return;

  isProcessingFrame = true;

  try {
    const blob = await captureFrameBlob();
    if (!blob) {
      isProcessingFrame = false;
      return;
    }

    const formData = new FormData();
    formData.append('file', blob, 'frame.jpg');
    // Nếu đang ở tab Xin nghỉ phép, gửi mode = 'track'; ngược lại gửi 'auto' để máy chủ tự động nhận biết Vào/Ra
    formData.append('mode', currentEmpTab === 'leave' ? 'track' : 'auto');
    formData.append('location', currentGpsLocation);

    const res = await fetch('/api/attendance/recognize', {
      method: 'POST',
      body: formData
    });

    if (res.ok) {
      const data = await res.json();
      handleRecognitionResult(data);
    }
  } catch (err) {
    console.warn('Frame recognition error:', err);
  } finally {
    isProcessingFrame = false;
  }
}

// ── Xử lý kết quả nhận dạng ─────────────────────────────────────────────────
const spoofWarningBadge = document.getElementById('spoof-warning-badge');
const spoofWarningText  = document.getElementById('spoof-warning-text');
const popupLiveness     = document.getElementById('popup-liveness');
let spoofHideTimer = null;

function handleRecognitionResult(data) {
  const now = Date.now();

  if (!data.box) {
    clearFaceBox();
  }

  // 1. PHÁT HIỆN GIẢ MẠO (ANTI-SPOOFING / ẢNH 2D)
  if (data.is_spoof) {
    drawFaceBox(data.box, '🚫 ẢNH 2D / GIẢ MẠO — TỪ CHỐI!', '#ef4444');
    matchPopup.classList.add('hidden');
    mismatchBadge.classList.add('hidden');
    if (cooldownWarningBadge) cooldownWarningBadge.classList.add('hidden');
    if (unregisteredBadge) unregisteredBadge.classList.add('hidden');

    spoofWarningText.textContent = `🚫 TỪ CHỐI CHẤM CÔNG (Độ sống: ${data.liveness_pct}%) — ${data.message}`;
    spoofWarningBadge.classList.remove('hidden');

    clearTimeout(spoofHideTimer);
    spoofHideTimer = setTimeout(() => {
      spoofWarningBadge.classList.add('hidden');
    }, 4000);
    return;
  }

  // 2. KHUÔN MẶT KHÔNG KHỚP VỚI TÀI KHOẢN ĐANG ĐĂNG NHẬP (CHỐNG CHẤM CÔNG HỘ)
  if (data.wrong_account) {
    drawFaceBox(data.box, '🚫 Sai tài khoản NV!', '#ef4444');
    matchPopup.classList.add('hidden');
    if (unregisteredBadge) {
      const unregText = document.getElementById('unregistered-text');
      if (unregText) unregText.textContent = data.message;
      unregisteredBadge.classList.remove('hidden');
      clearTimeout(unregisteredHideTimer);
      unregisteredHideTimer = setTimeout(() => {
        unregisteredBadge.classList.add('hidden');
      }, 3500);
    }
    return;
  }

  // 2.5. CHẾ ĐỘ BÁM DẤU & XÁC THỰC KHUÔN MẶT LIÊN TỤC Ở TAB XIN NGHỈ PHÉP (track_only)
  if (data.matched && data.track_only) {
    if (cooldownWarningBadge) cooldownWarningBadge.classList.add('hidden');
    mismatchBadge.classList.add('hidden');
    spoofWarningBadge.classList.add('hidden');
    if (unregisteredBadge) unregisteredBadge.classList.add('hidden');
    drawFaceBox(data.box, `✓ ${data.name} (${data.similarity_pct}%) - Sẵn sàng gửi đơn`, '#10b981');
    return;
  }

  // 3. COOLDOWN 3 PHÚT HOẶC CHƯA CHECK-IN MÀ BẤM CHECK-OUT
  if (data.matched && data.already_checked_in) {
    drawFaceBox(data.box, `✓ ${data.name} (${data.similarity_pct}%) - Đã điểm danh`, '#10b981');
    mismatchBadge.classList.add('hidden');
    spoofWarningBadge.classList.add('hidden');
    if (unregisteredBadge) unregisteredBadge.classList.add('hidden');

    if (cooldownWarningBadge && cooldownWarningText) {
      cooldownWarningText.textContent = data.message || `✓ Đã nhận diện ${data.name}! Bạn đã chấm công ca này rồi.`;
      cooldownWarningBadge.classList.remove('hidden');
      clearTimeout(cooldownHideTimer);
      cooldownHideTimer = setTimeout(() => {
        cooldownWarningBadge.classList.add('hidden');
      }, 3500);
    }
    return;
  }

  // 4. ĐIỂM DANH VÀO CA / RA CA THÀNH CÔNG
  if (data.matched && !data.already_checked_in) {
    if (cooldownWarningBadge) cooldownWarningBadge.classList.add('hidden');
    mismatchBadge.classList.add('hidden');
    spoofWarningBadge.classList.add('hidden');
    if (unregisteredBadge) unregisteredBadge.classList.add('hidden');

    const empCode = data.emp_code;
    const empName = data.name;
    const simPct  = data.similarity_pct;
    const livePct = data.liveness_pct || 92;
    const attStatus = data.attendance_status || 'Đúng giờ';
    const checkType = data.check_type || 'Vào ca';
    const isLateOrEarly = (attStatus === 'Đi trễ' || attStatus === 'Đi muộn' || attStatus === 'Về sớm');

    const boxColor = isLateOrEarly ? '#f59e0b' : '#10b981';
    drawFaceBox(data.box, `${empName} - ${checkType} (${attStatus})`, boxColor);

    if (empCode !== lastMatchedCode || (now - lastMatchedTime) > 5000) {
      playSuccessBeep();
      lastMatchedCode = empCode;
      lastMatchedTime = now;
    }

    popupName.textContent = empName;
    popupCode.textContent = empCode;
    popupDept.textContent = `${data.shift_name || 'Ca chuẩn'} · ${checkType}`;
    popupTime.textContent = data.time || '';
    popupSim.textContent = `${simPct}%`;
    popupSimBar.style.width = `${Math.min(simPct, 100)}%`;
    if (popupLiveness) {
      popupLiveness.textContent = `Liveness: ${livePct}% ✓`;
    }

    if (data.avatar_file) {
      popupAvatar.innerHTML = `<img src="/api/avatar/${data.avatar_file}" alt="${empName}" />`;
    } else {
      popupAvatar.textContent = empName.charAt(0).toUpperCase();
    }

    const popupBadge = document.getElementById('popup-badge');
    const popupBadgeText = document.getElementById('popup-badge-text');

    if (popupBadge && popupBadgeText) {
      if (isLateOrEarly) {
        popupBadge.className = 'popup-badge warning';
        popupBadgeText.textContent = `${checkType.toUpperCase()}: ${attStatus.toUpperCase()} ⚠️`;
      } else {
        popupBadge.className = 'popup-badge success';
        popupBadgeText.textContent = `${checkType.toUpperCase()}: ${attStatus.toUpperCase()} ✓`;
      }
    }

    if (popupStatusPill) {
      popupStatusPill.textContent = `${checkType}: ${attStatus}`;
      popupStatusPill.style.background = isLateOrEarly ? '#f59e0b' : '#10b981';
    }

    matchPopup.classList.remove('hidden');

    // Cập nhật thẻ trạng thái hôm nay bên cột phải
    if (checkType === 'Vào ca' && todayCheckinEl) {
      todayCheckinEl.textContent = data.time;
    }
    if (checkType === 'Ra ca') {
      if (todayCheckoutEl) todayCheckoutEl.textContent = data.time;
      if (todayWorkHoursEl && data.work_hours !== undefined) {
        todayWorkHoursEl.textContent = `${data.work_hours} giờ`;
      }
    }
    if (latestStatus) {
      latestStatus.textContent = `${checkType} - ${attStatus}`;
      latestStatus.style.color = isLateOrEarly ? '#f59e0b' : 'var(--success-light)';
    }
    if (cardStatusBadge) {
      cardStatusBadge.textContent = `${checkType}: ${attStatus}`;
      cardStatusBadge.style.color = isLateOrEarly ? '#f59e0b' : 'var(--success-light)';
    }
    syncAutoBannerFromDom();

    clearTimeout(popupHideTimer);
    popupHideTimer = setTimeout(() => {
      matchPopup.classList.add('hidden');
    }, 4000);

  } else {
    // 5. CHƯA ĐẠT NGƯỠNG HOẶC CHƯA ĐĂNG KÝ
    matchPopup.classList.add('hidden');
    spoofWarningBadge.classList.add('hidden');

    if (data.unregistered) {
      drawFaceBox(data.box, 'Chưa đăng ký', '#ef4444');
      if (unregisteredBadge) {
        const unregText = document.getElementById('unregistered-text');
        if (unregText) unregText.textContent = data.message || '⚠️ Khuôn mặt chưa được đăng ký trong hệ thống!';
        unregisteredBadge.classList.remove('hidden');
        mismatchBadge.classList.add('hidden');
        clearTimeout(unregisteredHideTimer);
        unregisteredHideTimer = setTimeout(() => {
          unregisteredBadge.classList.add('hidden');
        }, 3500);
      }
    } else if (data.similarity_pct && data.similarity_pct > 20) {
      drawFaceBox(data.box, 'Đang nhận diện...', '#38bdf8');
      if (unregisteredBadge) unregisteredBadge.classList.add('hidden');
      mismatchText.textContent = `Độ khớp thấp (${data.similarity_pct}%). Vui lòng nhìn thẳng camera.`;
      mismatchBadge.classList.remove('hidden');
      setTimeout(() => mismatchBadge.classList.add('hidden'), 1800);
    } else if (data.box) {
      drawFaceBox(data.box, 'Khuôn mặt', '#94a3b8');
    }
  }
}

// (Bảo mật: Đã vô hiệu hóa nút tắt Anti-Spoofing ở Cổng Nhân viên; chỉ Quản trị viên mới có quyền cấu hình)

// ════════════════════════════════════════════════════════════════════════════
// TAB 2: NỘP ĐƠN XIN NGHỈ PHÉP (TRƯỚC >= 3 NGÀY & QUÉT MẶT XÁC THỰC)
// ════════════════════════════════════════════════════════════════════════════
const btnSubmitLeave     = document.getElementById('btn-submit-leave');
const leaveType          = document.getElementById('leave-type');
const leaveDate          = document.getElementById('leave-date');
const leaveEndDate       = document.getElementById('leave-end-date');
const leaveReason        = document.getElementById('leave-reason');
const leaveResult        = document.getElementById('leave-result');
const lookupResultsList  = document.getElementById('lookup-results-list');
const btnRefreshMyLeaves = document.getElementById('btn-refresh-my-leaves');

// Thiết lập ngày tối thiểu = Hôm nay + 3 ngày
function initLeaveMinDate() {
  const minD = new Date();
  minD.setDate(minD.getDate() + 3);
  const minStr = minD.toISOString().split('T')[0];
  if (leaveDate) {
    leaveDate.min = minStr;
    leaveDate.value = minStr;
  }
  if (leaveEndDate) {
    leaveEndDate.min = minStr;
    leaveEndDate.value = minStr;
  }
}
initLeaveMinDate();

if (leaveDate && leaveEndDate) {
  leaveDate.addEventListener('change', () => {
    if (leaveEndDate.value < leaveDate.value) {
      leaveEndDate.value = leaveDate.value;
    }
    leaveEndDate.min = leaveDate.value;
  });
}

if (btnSubmitLeave) {
  btnSubmitLeave.addEventListener('click', async () => {
    const type = leaveType.value;
    const startDate = leaveDate.value;
    const endDate = leaveEndDate ? (leaveEndDate.value || startDate) : startDate;
    const reason = leaveReason.value.trim();

    if (!startDate || !reason) {
      leaveResult.innerHTML = '<span style="color:#ef4444;">⚠️ Vui lòng chọn ngày nghỉ và nhập lý do chi tiết.</span>';
      return;
    }
    if (reason.length < 5 || reason.length > 500) {
      leaveResult.innerHTML = '<span style="color:#ef4444;">⚠️ Lý do xin nghỉ phép phải từ 5 đến 500 ký tự.</span>';
      return;
    }
    if (endDate < startDate) {
      leaveResult.innerHTML = '<span style="color:#ef4444;">⚠️ Ngày kết thúc không được nhỏ hơn ngày bắt đầu.</span>';
      return;
    }
    const leaveSpan = Math.round((new Date(endDate + 'T00:00:00') - new Date(startDate + 'T00:00:00')) / 86400000) + 1;
    if (leaveSpan > 30) {
      leaveResult.innerHTML = '<span style="color:#ef4444;">⚠️ Mỗi đơn xin nghỉ phép tối đa 30 ngày.</span>';
      return;
    }

    // Kiểm tra nhanh phía client: ngày nghỉ >= hôm nay + 3 ngày
    const today0 = new Date();
    today0.setHours(0, 0, 0, 0);
    const leaveD0 = new Date(startDate + 'T00:00:00');
    const diffDays = Math.round((leaveD0 - today0) / (1000 * 60 * 60 * 24));
    if (diffDays < 3) {
      leaveResult.innerHTML = `<span style="color:#ef4444;">✕ Quy định: Ngày nộp đơn phải trước ngày nghỉ ít nhất 3 ngày (Hiện tại chỉ cách ${diffDays} ngày).</span>`;
      return;
    }

    // Chụp khung hình khuôn mặt từ Camera để xác thực danh tính
    const faceBlob = await captureFrameBlob();
    if (!faceBlob) {
      leaveResult.innerHTML = '<span style="color:#ef4444;">⚠️ Camera chưa sẵn sàng! Vui lòng bật Camera để quét mặt xác thực khi nộp đơn.</span>';
      return;
    }

    btnSubmitLeave.disabled = true;
    btnSubmitLeave.innerHTML = '<span>Đang quét mặt xác thực & gửi đơn...</span>';
    leaveResult.innerHTML = '';

    try {
      const formData = new FormData();
      formData.append('leave_type', type);
      formData.append('leave_date', startDate);
      formData.append('end_leave_date', endDate);
      formData.append('reason', reason);
      formData.append('file', faceBlob, 'leave_face_verify.jpg');

      const res = await fetch('/api/leave-requests', {
        method: 'POST',
        body: formData
      });
      const data = await res.json();

      if (res.ok && data.success) {
        playSuccessBeep();
        leaveResult.innerHTML = `<div style="padding:8px 12px;background:rgba(16,185,129,0.15);border:1px solid #10b981;border-radius:6px;color:#059669;font-weight:600;">✓ ${data.message}</div>`;
        leaveReason.value = '';
        loadMyLeaveRequests();
      } else {
        leaveResult.innerHTML = `<div style="padding:8px 12px;background:rgba(239,68,68,0.15);border:1px solid #ef4444;border-radius:6px;color:#dc2626;font-weight:600;">✕ ${data.error || 'Gửi đơn thất bại'}</div>`;
      }
    } catch (e) {
      leaveResult.innerHTML = '<span style="color:#ef4444;">✕ Lỗi kết nối đến máy chủ.</span>';
    } finally {
      btnSubmitLeave.disabled = false;
      btnSubmitLeave.innerHTML = '<span>Quét Mặt Xác Thực & Gửi Đơn Xin Nghỉ</span>';
    }
  });
}

async function loadMyLeaveRequests() {
  if (!lookupResultsList) return;
  try {
    const empCode = window.CURRENT_EMPLOYEE ? window.CURRENT_EMPLOYEE.emp_code : '';
    const res = await fetch(`/api/leave-requests?emp_code=${encodeURIComponent(empCode)}`);
    const data = await res.json();
    const reqs = data.requests || [];

    if (reqs.length === 0) {
      lookupResultsList.innerHTML = '<div style="font-size:.82rem;color:var(--text-muted);padding:.5rem;text-align:center;">Bạn chưa gửi đơn xin nghỉ phép nào.</div>';
      return;
    }

    lookupResultsList.innerHTML = reqs.map(r => {
      let badgeBg = '#f59e0b';
      if (r.status === 'Đã duyệt') badgeBg = '#10b981';
      else if (r.status === 'Từ chối') badgeBg = '#ef4444';

      const dateRange = (r.end_leave_date && r.end_leave_date !== r.leave_date)
        ? `${r.leave_date} → ${r.end_leave_date} (${r.days_count || 1} ngày)`
        : `${r.leave_date} (${r.days_count || 1} ngày)`;

      const faceTag = r.face_verified
        ? `<span style="color:#059669;font-size:.72rem;font-weight:600;">✓ Đã xác thực FaceID (${r.face_similarity ? (r.face_similarity * 100).toFixed(1) + '%' : ''})</span>`
        : `<span style="color:#b45309;font-size:.72rem;font-weight:600;">🛡️ Quản lý đăng ký (Trường hợp đặc biệt)</span>`;

      return `
        <div style="background:var(--bg-card-2);padding:.65rem .8rem;border-radius:.45rem;border:1px solid var(--border);font-size:.82rem;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:.25rem;">
            <strong style="color:var(--text);">${r.leave_type}: ${dateRange}</strong>
            <span style="background:${badgeBg};color:#fff;padding:2px 8px;border-radius:999px;font-size:.7rem;font-weight:700;">${r.status}</span>
          </div>
          <div style="color:var(--text-secondary);font-size:.78rem;">Lý do: ${r.reason}</div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-top:4px;">
            <span style="font-size:.72rem;color:var(--text-muted);">Ngày nộp: ${r.request_date}</span>
            ${faceTag}
          </div>
          ${r.note ? `<div style="color:#0369a1;font-size:.75rem;margin-top:3px;">💬 Quản lý phản hồi: ${r.note}</div>` : ''}
        </div>
      `;
    }).join('');
  } catch (e) {
    lookupResultsList.innerHTML = `<div style="color:#ef4444;font-size:.82rem;padding:.5rem;">Lỗi tải danh sách đơn.</div>`;
  }
}

if (btnRefreshMyLeaves) btnRefreshMyLeaves.addEventListener('click', loadMyLeaveRequests);

// ════════════════════════════════════════════════════════════════════════════
// TAB 3: XEM SỐ NGÀY CÔNG & BẢNG LƯƠNG CÁ NHÂN
// ════════════════════════════════════════════════════════════════════════════
const empPayrollMonthInput = document.getElementById('emp-payroll-month');
const btnLoadEmpPayroll    = document.getElementById('btn-load-emp-payroll');
const empPayrollLogsTbody  = document.getElementById('emp-payroll-logs-tbody');

if (empPayrollMonthInput) {
  empPayrollMonthInput.value = new Date().toISOString().substring(0, 7);
}
if (btnLoadEmpPayroll) {
  btnLoadEmpPayroll.addEventListener('click', loadEmployeePayroll);
}

function formatVND(num) {
  return Number(num || 0).toLocaleString('vi-VN') + ' đ';
}

async function loadEmployeePayroll() {
  const month = empPayrollMonthInput ? empPayrollMonthInput.value : new Date().toISOString().substring(0, 7);
  if (empPayrollLogsTbody) {
    empPayrollLogsTbody.innerHTML = `<tr><td colspan="7" class="td-empty">Đang tải dữ liệu ngày công...</td></tr>`;
  }
  try {
    const res = await fetch(`/api/employee/payroll?month=${encodeURIComponent(month)}`);
    if (!res.ok) throw new Error('Không thể tải bảng lương');
    const data = await res.json();
    const p = data.payroll;
    if (!p) {
      if (empPayrollLogsTbody) {
        empPayrollLogsTbody.innerHTML = `<tr><td colspan="7" class="td-empty">Chưa có dữ liệu bảng lương trong tháng ${month}.</td></tr>`;
      }
      return;
    }

    const lateCount = p.late_count ?? p.late_days ?? 0;

    document.getElementById('pay-base-salary').textContent = formatVND(p.base_salary);
    document.getElementById('pay-daily-wage').textContent = Number(p.daily_wage || 0).toLocaleString('vi-VN');
    document.getElementById('pay-present-days').textContent = `${p.present_days} ngày`;
    document.getElementById('pay-completed-days').textContent = p.completed_days;
    document.getElementById('pay-leave-days').textContent = `${p.approved_leave_days} ngày`;
    document.getElementById('pay-total-paid-days').textContent = p.total_paid_days;
    document.getElementById('pay-late-count').textContent = `${lateCount} lần`;
    document.getElementById('pay-late-penalty').textContent = Number(p.late_penalty || 0).toLocaleString('vi-VN');
    document.getElementById('pay-net-salary').textContent = formatVND(p.net_salary);
    document.getElementById('pay-total-hours').textContent = p.total_work_hours || 0;

    // Bảng chi tiết từng ngày
    const logs = data.logs || p.daily_logs || [];
    if (logs.length === 0) {
      empPayrollLogsTbody.innerHTML = `<tr><td colspan="7" class="td-empty">Chưa có dữ liệu chấm công trong tháng ${month}.</td></tr>`;
    } else {
      empPayrollLogsTbody.innerHTML = logs.map(l => {
        const isLate = (l.status && (l.status.includes('Đi trễ') || l.status.includes('Đi muộn') || l.status.includes('Về sớm')));
        const badgeStyle = isLate
          ? 'background:rgba(245,158,11,0.18);color:#b45309;border:1px solid rgba(245,158,11,0.4);'
          : 'background:rgba(16,185,129,0.18);color:#059669;border:1px solid rgba(16,185,129,0.4);';

        return `
          <tr>
            <td><strong>${l.date}</strong></td>
            <td>${l.shift_name || 'Ca chuẩn'}</td>
            <td style="color:#059669;font-weight:700;">${l.time || '—'}</td>
            <td style="color:#b45309;font-weight:700;">${l.check_out_time || '<span class="text-muted">Chưa check-out</span>'}</td>
            <td><strong>${l.work_hours ? l.work_hours + ' giờ' : '—'}</strong></td>
            <td style="font-size:0.8rem;color:var(--text-secondary);max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${l.location || ''}">
              📍 ${l.location || 'Văn phòng'}
            </td>
            <td><span style="padding:3px 9px;border-radius:999px;font-size:0.75rem;font-weight:700;${badgeStyle}">${l.status || 'Đúng giờ'}</span></td>
          </tr>
        `;
      }).join('');
    }
  } catch (err) {
    console.warn('Payroll error:', err);
    if (empPayrollLogsTbody) {
      empPayrollLogsTbody.innerHTML = `<tr><td colspan="7" class="td-empty" style="color:#dc2626;">${err.message || 'Lỗi tải dữ liệu bảng lương.'}</td></tr>`;
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
// TAB 4: HỒ SƠ CÁ NHÂN (THÔNG TIN, ĐỔI MẬT KHẨU, LƯƠNG & LỊCH SỬ CHẤM CÔNG)
// ════════════════════════════════════════════════════════════════════════════
const profMonthInput   = document.getElementById('prof-month-input');
const btnProfLoadMonth = document.getElementById('btn-prof-load-month');
const profLogsTbody    = document.getElementById('prof-logs-tbody');
const changePwForm     = document.getElementById('emp-change-pw-form');
const profPwMsg        = document.getElementById('prof-pw-msg');
let lastProfileData    = null;

if (profMonthInput) {
  profMonthInput.value = new Date().toISOString().substring(0, 7);
}
if (btnProfLoadMonth) {
  btnProfLoadMonth.addEventListener('click', loadEmployeeProfile);
}

const btnProfGotoPayroll = document.getElementById('btn-prof-goto-payroll');
if (btnProfGotoPayroll) {
  btnProfGotoPayroll.addEventListener('click', () => switchEmpTab('payroll'));
}

const btnProfPrintPayslip = document.getElementById('btn-prof-print-payslip');
if (btnProfPrintPayslip) {
  btnProfPrintPayslip.addEventListener('click', () => {
    if (!lastProfileData || !lastProfileData.payroll) {
      alert('Chưa có dữ liệu bảng lương tháng này để in phiếu lương.');
      return;
    }
    const e = lastProfileData.employee;
    const p = lastProfileData.payroll;
    const m = lastProfileData.month;
    const win = window.open('', '_blank', 'width=760,height=620');
    if (!win) return;
    win.document.write(`<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Phiếu Lương ${e.emp_code} - ${m}</title>
      <style>body{font-family:'Segoe UI',Arial,sans-serif;padding:28px;color:#0f172a;}
      h2{margin:0 0 4px;text-align:center;} .sub{text-align:center;color:#475569;margin-bottom:20px;font-size:13px;}
      table{width:100%;border-collapse:collapse;margin-top:12px;} td,th{border:1px solid #cbd5e1;padding:9px 12px;font-size:14px;}
      th{background:#f1f5f9;text-align:left;width:45%;} .net{background:#ecfdf5;font-weight:800;color:#047857;font-size:16px;}</style></head>
      <body><h2>PHIẾU LƯƠNG CÁ NHÂN THÁNG ${m}</h2><div class="sub">Hệ thống Chấm công FaceID & Quản trị Nhân sự</div>
      <table>
        <tr><th>Mã nhân viên / Họ tên</th><td><strong>${e.emp_code}</strong> — ${e.name}</td></tr>
        <tr><th>Phòng ban / Chức vụ</th><td>${e.department} · ${e.position}</td></tr>
        <tr><th>Lương cơ bản (26 công chuẩn)</th><td>${formatVND(p.base_salary)} (Đơn giá: ${formatVND(p.daily_wage)}/ngày)</td></tr>
        <tr><th>Số ngày đi làm thực tế</th><td>${p.present_days} ngày (Tổng giờ làm: ${p.total_work_hours || 0} giờ)</td></tr>
        <tr><th>Nghỉ phép hưởng lương (đã duyệt)</th><td>${p.approved_leave_days} ngày (Tổng công hưởng lương: ${p.total_paid_days} ngày)</td></tr>
        <tr><th>Số lần đi trễ / Khấu trừ</th><td>${p.late_count ?? p.late_days ?? 0} lần (-${formatVND(p.late_penalty)})</td></tr>
        <tr><th>LƯƠNG THỰC NHẬN TẠM TÍNH</th><td class="net">${formatVND(p.net_salary)}</td></tr>
      </table><script>window.onload=()=>window.print();<\/script></body></html>`);
    win.document.close();
  });
}

async function loadEmployeeProfile() {
  const month = profMonthInput ? profMonthInput.value : new Date().toISOString().substring(0, 7);
  if (profLogsTbody) {
    profLogsTbody.innerHTML = '<tr><td colspan="6" class="td-empty">Đang tải hồ sơ & lịch sử chấm công...</td></tr>';
  }
  try {
    const res = await fetch(`/api/employee/profile?month=${encodeURIComponent(month)}`);
    if (!res.ok) throw new Error('Không thể tải hồ sơ cá nhân');
    const data = await res.json();
    lastProfileData = data;
    const emp = data.employee;
    const pay = data.payroll;

    const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setTxt('prof-face-angles', emp.face_angles_count || 0);
    setTxt('prof-dept', emp.department || 'Chưa phân bổ');
    setTxt('prof-salary', formatVND(emp.base_salary));
    setTxt('prof-leave-count', `${data.leave_count || 0} đơn`);

    if (pay) {
      setTxt('prof-pay-present', `${pay.present_days} ngày`);
      setTxt('prof-pay-leave', `${pay.approved_leave_days} ngày`);
      setTxt('prof-pay-late', `${pay.late_count ?? pay.late_days ?? 0} lần`);
      setTxt('prof-pay-net', formatVND(pay.net_salary));
    }

    const logs = data.logs || [];
    if (profLogsTbody) {
      if (logs.length === 0) {
        profLogsTbody.innerHTML = `<tr><td colspan="6" class="td-empty">Chưa có lượt chấm công nào trong tháng ${month}.</td></tr>`;
      } else {
        profLogsTbody.innerHTML = logs.map(l => {
          const isLate = l.status && (l.status.includes('Đi trễ') || l.status.includes('Đi muộn') || l.status.includes('Về sớm'));
          const badgeStyle = isLate
            ? 'background:rgba(245,158,11,0.18);color:#b45309;border:1px solid rgba(245,158,11,0.4);'
            : 'background:rgba(16,185,129,0.18);color:#059669;border:1px solid rgba(16,185,129,0.4);';
          return `<tr>
            <td><strong>${l.date}</strong></td>
            <td style="color:#059669;font-weight:700;">${l.time || '—'}</td>
            <td style="color:#b45309;font-weight:700;">${l.check_out_time || '—'}</td>
            <td><strong>${l.work_hours ? l.work_hours + 'g' : '—'}</strong></td>
            <td style="font-size:0.78rem;color:var(--text-secondary);max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${l.location || ''}">📍 ${l.location || 'Văn phòng'}</td>
            <td><span style="padding:2px 8px;border-radius:999px;font-size:0.74rem;font-weight:700;${badgeStyle}">${l.status || 'Đúng giờ'}</span></td>
          </tr>`;
        }).join('');
      }
    }
  } catch (err) {
    if (profLogsTbody) {
      profLogsTbody.innerHTML = `<tr><td colspan="6" class="td-empty" style="color:#dc2626;">${err.message || 'Lỗi tải dữ liệu.'}</td></tr>`;
    }
  }
}

if (changePwForm) {
  changePwForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const curPw = document.getElementById('prof-cur-pw').value;
    const newPw = document.getElementById('prof-new-pw').value;
    const confPw = document.getElementById('prof-confirm-pw').value;
    const btn = document.getElementById('btn-submit-change-pw');

    if (newPw.length < 6) {
      profPwMsg.innerHTML = '<div style="color:#dc2626;font-weight:600;">✕ Mật khẩu mới phải có ít nhất 6 ký tự.</div>';
      return;
    }
    if (newPw !== confPw) {
      profPwMsg.innerHTML = '<div style="color:#dc2626;font-weight:600;">✕ Xác nhận mật khẩu mới không trùng khớp.</div>';
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Đang cập nhật...';
    profPwMsg.innerHTML = '';
    try {
      const res = await fetch('/api/employee/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ current_password: curPw, new_password: newPw, confirm_password: confPw })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        profPwMsg.innerHTML = `<div style="padding:8px 10px;background:#ecfdf5;border:1px solid #10b981;border-radius:6px;color:#047857;font-weight:600;">✓ ${data.message}</div>`;
        changePwForm.reset();
      } else {
        profPwMsg.innerHTML = `<div style="padding:8px 10px;background:#fef2f2;border:1px solid #ef4444;border-radius:6px;color:#dc2626;font-weight:600;">✕ ${data.error || 'Đổi mật khẩu thất bại.'}</div>`;
      }
    } catch (err) {
      profPwMsg.innerHTML = '<div style="color:#dc2626;">✕ Lỗi kết nối máy chủ.</div>';
    } finally {
      btn.disabled = false;
      btn.textContent = 'Cập Nhật Mật Khẩu';
    }
  });
}

// ── Khởi động ứng dụng Cổng Nhân Viên ───────────────────────────────────────
window.addEventListener('DOMContentLoaded', () => {
  initGeolocation();
  startCamera();
  // Nếu hôm nay đã có giờ Check-in nhưng chưa có giờ Check-out thì gợi ý chuyển sang chế độ Check-out
  syncAutoBannerFromDom();
});
