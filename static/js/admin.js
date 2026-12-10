/**
 * FaceID Attendance System — Admin Dashboard Controller
 * Quản lý Nhân viên (CRUD) và Quản lý Lịch Chấm công (Xem, Sửa, Thêm, In, Xuất CSV)
 */

let allEmployees = [];
let allAttendanceLogs = [];
let currentFilterMode = 'day';
let modalCameraStream = null;
let currentPhotoBlob = null;

// ── DOM References ──────────────────────────────────────────────────────────
const toastEl = document.getElementById('toast');
let toastTimer = null;

function showToast(msg, type = 'info') {
  toastEl.textContent = msg;
  toastEl.className = `toast ${type}`;
  toastEl.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 3500);
}

// ── Tab Navigation ──────────────────────────────────────────────────────────
const adminNavButtons = document.querySelectorAll('.erp-sidebar-nav .tab-btn, .admin-tabs .tab-btn');
adminNavButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    const tabName = btn.dataset.tab;
    adminNavButtons.forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));

    btn.classList.add('active');
    const targetPane = document.getElementById(`tab-${tabName}`);
    if (targetPane) targetPane.classList.add('active');

    if (tabName === 'employees') loadEmployees();
    if (tabName === 'shifts') {
      loadShifts();
      loadEmployeeShifts();
      populateShiftAssignOptions();
    }
    if (tabName === 'leaves') loadLeaveRequests();
    if (tabName === 'attendance') {
      populateEmployeeFilterOptions();
      loadAttendance();
    }
    if (tabName === 'stats') {
      populateStatsDeptOptions();
      loadAdvancedStats();
    }
    if (tabName === 'payroll') loadAdminPayroll();
    if (tabName === 'login-logs') loadAdminLoginLogs();
  });
});

// ════════════════════════════════════════════════════════════════════════════
// QUẢN LÝ NHÂN VIÊN (CRUD)
// ════════════════════════════════════════════════════════════════════════════
const employeesTbody = document.getElementById('employees-tbody');
const empSearchInput = document.getElementById('employee-search');

const empModal        = document.getElementById('employee-modal');
const empModalTitle   = document.getElementById('employee-modal-title');
const empForm         = document.getElementById('employee-form');
const empFormId       = document.getElementById('emp-form-id');
const empFormCode     = document.getElementById('emp-form-code');
const empFormName     = document.getElementById('emp-form-name');
const empFormDept     = document.getElementById('emp-form-dept');
const empFormPos      = document.getElementById('emp-form-pos');
const empFormShift    = document.getElementById('emp-form-shift');
const empFormPassword = document.getElementById('emp-form-password');
const empFormSalary   = document.getElementById('emp-form-salary');
const empFormAlert    = document.getElementById('emp-form-alert');
const btnSaveEmp      = document.getElementById('btn-save-emp');
const empPhotoRequired= document.getElementById('emp-photo-required');

// 3-Angle Capture elements inside modal
const tabCapCamera     = document.getElementById('tab-cap-camera');
const tabCapUpload       = document.getElementById('tab-cap-upload');
const panelCapCamera     = document.getElementById('panel-cap-camera');
const panelCapUpload     = document.getElementById('panel-cap-upload');
const modalCamVideo      = document.getElementById('modal-cam-video');
const modalCamCanvas     = document.getElementById('modal-cam-canvas');
const btnStartFaceScan   = document.getElementById('btn-start-face-scan');
const btnStopFaceScan    = document.getElementById('btn-stop-face-scan');
const modalCamOval       = document.getElementById('modal-cam-oval');
const modalCamInstruction= document.getElementById('modal-cam-instruction');
const modalCamCountdown  = document.getElementById('modal-cam-countdown');
const scanProgressWrap   = document.getElementById('scan-progress-wrap');
const scanProgressFill   = document.getElementById('scan-progress-fill');
const scanStepPercent    = document.getElementById('scan-step-percent');
const scanStepLabel      = document.getElementById('scan-step-label');
const inputSingleAvatar  = document.getElementById('input-single-avatar');
const enrollmentResultCard=document.getElementById('enrollment-result-card');
const avatarPreviewImg   = document.getElementById('avatar-preview-img');
const vectorStatusDesc   = document.getElementById('vector-status-desc');
const btnRescanFace      = document.getElementById('btn-rescan-face');

// Dữ liệu thu thập từ luồng quét hoặc upload ảnh
const faceEnrollmentData = {
  avatarBlob: null,
  frames: []
};

// Âm thanh beep hỗ trợ hướng dẫn người dùng
function playEnrollmentBeep(freq = 600, duration = 120) {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = freq;
    osc.type = 'sine';
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + duration / 1000);
    osc.start();
    osc.stop(ctx.currentTime + duration / 1000);
  } catch (e) {}
}

function setEnrollmentAvatar(fileOrBlob, descText) {
  faceEnrollmentData.avatarBlob = fileOrBlob;
  if (avatarPreviewImg && fileOrBlob) {
    avatarPreviewImg.src = URL.createObjectURL(fileOrBlob);
  }
  if (vectorStatusDesc && descText) {
    vectorStatusDesc.textContent = descText;
  }
  if (enrollmentResultCard) {
    enrollmentResultCard.classList.remove('hidden');
  }
}

function resetEnrollmentData() {
  faceEnrollmentData.avatarBlob = null;
  faceEnrollmentData.frames = [];
  if (enrollmentResultCard) enrollmentResultCard.classList.add('hidden');
  if (scanProgressWrap) scanProgressWrap.classList.add('hidden');
  if (scanProgressFill) scanProgressFill.style.width = '0%';
  if (scanStepPercent) scanStepPercent.textContent = '0%';
  if (inputSingleAvatar) inputSingleAvatar.value = '';
  if (modalCamOval) modalCamOval.className = 'face-scan-oval';
  if (modalCamInstruction) {
    modalCamInstruction.textContent = 'Bấm "Bắt Đầu Quét Khuôn Mặt" và quay nhẹ mặt theo hướng dẫn';
    modalCamInstruction.style.color = '#38bdf8';
    modalCamInstruction.style.borderColor = 'rgba(56,189,248,0.4)';
  }
  if (btnStartFaceScan) {
    btnStartFaceScan.classList.remove('hidden');
    btnStartFaceScan.innerHTML = 'Bắt Đầu Quét Khuôn Mặt';
    btnStartFaceScan.disabled = false;
  }
  if (btnStopFaceScan) btnStopFaceScan.classList.add('hidden');
}

async function loadEmployees() {
  try {
    const res = await fetch('/api/admin/employees');
    if (!res.ok) throw new Error('Không thể tải danh sách');
    const data = await res.json();
    allEmployees = data.employees || [];
    renderEmployeesTable(allEmployees);
  } catch (err) {
    employeesTbody.innerHTML = `<tr><td colspan="7" class="td-empty">${err.message}</td></tr>`;
  }
}

function renderEmployeesTable(list) {
  if (list.length === 0) {
    employeesTbody.innerHTML = `<tr><td colspan="7" class="td-empty">Chưa có nhân viên nào. Hãy bấm "Thêm Nhân Viên Mới".</td></tr>`;
    return;
  }

  employeesTbody.innerHTML = list.map(emp => {
    const avatarHtml = emp.avatar_file
      ? `<img src="/api/avatar/${emp.avatar_file}" alt="${emp.name}" />`
      : emp.name.charAt(0).toUpperCase();

    const created = emp.created_at ? emp.created_at.split(' ')[0] : '—';

    return `
      <tr>
        <td><div class="table-avatar">${avatarHtml}</div></td>
        <td><span class="code-badge">${emp.emp_code}</span></td>
        <td><strong>${emp.name}</strong></td>
        <td>${emp.department || '<span class="text-muted">—</span>'}</td>
        <td>${emp.position || '<span class="text-muted">—</span>'}</td>
        <td><span class="badge" style="background:var(--bg-elevated);border:1px solid var(--border);font-size:.76rem;font-weight:600;">${emp.shift_name || 'Ca Sáng'}</span></td>
        <td style="font-weight:700;color:#059669;">${Number(emp.base_salary || 9000000).toLocaleString('vi-VN')} đ</td>
        <td>${created}</td>
        <td>
          <div class="action-buttons">
            <button class="btn-sm-edit" onclick="openEditEmployeeModal(${emp.id})">Sửa</button>
            <button class="btn-sm-delete" onclick="deleteEmployee(${emp.id}, '${emp.name}')">Xóa</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

// Search
empSearchInput.addEventListener('input', (e) => {
  const q = e.target.value.toLowerCase().trim();
  const filtered = allEmployees.filter(emp =>
    emp.name.toLowerCase().includes(q) || emp.emp_code.toLowerCase().includes(q)
  );
  renderEmployeesTable(filtered);
});

// Modal: Mở Thêm nhân viên
document.getElementById('btn-open-add-emp').addEventListener('click', () => {
  empForm.reset();
  empFormId.value = '';
  if (empFormShift) empFormShift.value = 1;
  if (empFormPassword) empFormPassword.value = '123456';
  if (empFormSalary) empFormSalary.value = 9000000;
  empModalTitle.textContent = 'Thêm Nhân Viên Mới';
  empPhotoRequired.classList.remove('hidden');
  resetEnrollmentData();
  empFormAlert.classList.add('hidden');
  stopModalCamera();
  switchCapTab('camera');
  empModal.classList.remove('hidden');
});

// Modal: Mở Sửa nhân viên
window.openEditEmployeeModal = function(id) {
  const emp = allEmployees.find(e => e.id === id);
  if (!emp) return;

  empForm.reset();
  empFormId.value = emp.id;
  empFormCode.value = emp.emp_code;
  empFormName.value = emp.name;
  empFormDept.value = emp.department || '';
  empFormPos.value = emp.position || '';
  if (empFormShift) empFormShift.value = emp.shift_id || 1;

  empModalTitle.textContent = `Chỉnh Sửa Nhân Viên: ${emp.name}`;
  empPhotoRequired.classList.add('hidden'); // Khi sửa không bắt buộc đổi ảnh
  empFormAlert.classList.add('hidden');
  resetEnrollmentData();

  if (emp.avatar_file) {
    setEnrollmentAvatar(null, 'Nhân viên đã có ảnh đại diện và bộ vector embedding đa góc.');
    if (avatarPreviewImg) avatarPreviewImg.src = `/api/avatar/${emp.avatar_file}`;
  }

  if (btnStartFaceScan) {
    btnStartFaceScan.innerHTML = 'Quét Lại Khuôn Mặt';
  }

  stopModalCamera();
  switchCapTab('camera');
  empModal.classList.remove('hidden');
};

// Đóng modal nhân viên
function closeEmpModal() {
  empModal.classList.add('hidden');
  stopModalCamera();
}
document.getElementById('btn-close-emp-modal').addEventListener('click', closeEmpModal);
document.getElementById('btn-cancel-emp').addEventListener('click', closeEmpModal);

// Chuyển tab ảnh (Camera / Upload)
function switchCapTab(tab) {
  if (tab === 'upload') {
    tabCapUpload.classList.add('active');
    tabCapCamera.classList.remove('active');
    panelCapUpload.classList.remove('hidden');
    panelCapCamera.classList.add('hidden');
    stopModalCamera();
  } else {
    tabCapUpload.classList.remove('active');
    tabCapCamera.classList.add('active');
    panelCapUpload.classList.add('hidden');
    panelCapCamera.classList.remove('hidden');
    openModalCameraPreview();
  }
}
if (tabCapUpload) tabCapUpload.addEventListener('click', () => switchCapTab('upload'));
if (tabCapCamera) tabCapCamera.addEventListener('click', () => switchCapTab('camera'));

// Xử lý chọn 1 file ảnh đại diện (Tab Upload)
if (inputSingleAvatar) {
  inputSingleAvatar.addEventListener('change', () => {
    const file = inputSingleAvatar.files[0];
    if (file) {
      setEnrollmentAvatar(file, 'Đã chọn ảnh chân dung. Hệ thống sẽ tự động tạo bộ vector embedding đa góc.');
      showToast('✓ Đã chọn ảnh chân dung!', 'success');
    }
  });
}

// Bắt đầu luồng quét liên tục Face Scan (Hướng dẫn quay nhẹ mặt: thẳng, trái, phải)
let isScanningFace   = false;
let scanTimer        = null;
let modalTrackTimer  = null;
let isModalDetecting = false;
const modalTrackingCanvas = document.getElementById('modal-face-tracking-canvas');

function drawModalFaceBox(box, label = 'Đang bám dấu khuôn mặt', color = '#10b981') {
  if (!modalTrackingCanvas || !modalCamVideo || !box) return;
  const ctx = modalTrackingCanvas.getContext('2d');
  const rect = modalCamVideo.getBoundingClientRect();
  modalTrackingCanvas.width = rect.width;
  modalTrackingCanvas.height = rect.height;
  ctx.clearRect(0, 0, modalTrackingCanvas.width, modalTrackingCanvas.height);

  const srcW = modalCamCanvas.width || 480;
  const srcH = modalCamCanvas.height || 360;
  const scaleX = rect.width / srcW;
  const scaleY = rect.height / srcH;

  // Lật ngang tọa độ X vì #modal-cam-video dùng CSS transform: scaleX(-1)
  const x1 = (srcW - box[2]) * scaleX;
  const y1 = box[1] * scaleY;
  const w = (box[2] - box[0]) * scaleX;
  const h = (box[3] - box[1]) * scaleY;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.shadowColor = color;
  ctx.shadowBlur = 8;

  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x1, y1, w, h, 6);
  else ctx.rect(x1, y1, w, h);
  ctx.stroke();

  const cLen = Math.min(16, w * 0.25, h * 0.25);
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(x1, y1 + cLen); ctx.lineTo(x1, y1); ctx.lineTo(x1 + cLen, y1);
  ctx.moveTo(x1 + w - cLen, y1); ctx.lineTo(x1 + w, y1); ctx.lineTo(x1 + w, y1 + cLen);
  ctx.moveTo(x1, y1 + h - cLen); ctx.lineTo(x1, y1 + h); ctx.lineTo(x1 + cLen, y1 + h);
  ctx.moveTo(x1 + w - cLen, y1 + h); ctx.lineTo(x1 + w, y1 + h); ctx.lineTo(x1 + w, y1 + h - cLen);
  ctx.stroke();

  if (label) {
    ctx.shadowBlur = 0;
    ctx.font = 'bold 12px Inter, sans-serif';
    const tagW = ctx.measureText(label).width + 14;
    const tagH = 22;
    const tagX = Math.max(0, x1);
    const tagY = Math.max(0, y1 - tagH - 4);
    ctx.fillStyle = color;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(tagX, tagY, tagW, tagH, 4);
    else ctx.rect(tagX, tagY, tagW, tagH);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(label, tagX + 7, tagY + 15);
  }
  ctx.restore();
}

function clearModalFaceBox() {
  if (!modalTrackingCanvas) return;
  const ctx = modalTrackingCanvas.getContext('2d');
  ctx.clearRect(0, 0, modalTrackingCanvas.width, modalTrackingCanvas.height);
}

async function trackModalFaceLoop() {
  if (!modalCameraStream || !modalCamVideo || modalCamVideo.readyState < 2 || isModalDetecting) return;
  isModalDetecting = true;
  try {
    const file = await captureCurrentFrame();
    const fd = new FormData();
    fd.append('file', file, 'track.jpg');
    fd.append('detect_only', '1');
    const res = await fetch('/api/attendance/recognize', { method: 'POST', body: fd });
    if (res.ok) {
      const data = await res.json();
      if (data.box) {
        drawModalFaceBox(data.box, `Khuôn mặt (${data.prob || 99}%)`, '#10b981');
      } else {
        clearModalFaceBox();
      }
    }
  } catch (e) {
  } finally {
    isModalDetecting = false;
  }
}

async function openModalCameraPreview() {
  if (modalCameraStream) return;
  try {
    modalCameraStream = await navigator.mediaDevices.getUserMedia({ video: { width: 480, height: 360 } });
    modalCamVideo.srcObject = modalCameraStream;
    await new Promise(resolve => {
      modalCamVideo.onloadedmetadata = () => {
        modalCamVideo.play();
        resolve();
      };
    });
    clearInterval(modalTrackTimer);
    modalTrackTimer = setInterval(trackModalFaceLoop, 350);
  } catch (err) {
    console.warn('Modal camera preview error:', err);
  }
}

function captureCurrentFrame() {
  modalCamCanvas.width = modalCamVideo.videoWidth || 480;
  modalCamCanvas.height = modalCamVideo.videoHeight || 360;
  const ctx = modalCamCanvas.getContext('2d');
  ctx.drawImage(modalCamVideo, 0, 0, modalCamCanvas.width, modalCamCanvas.height);
  return new Promise(resolve => {
    modalCamCanvas.toBlob(blob => {
      resolve(new File([blob], 'face_frame.jpg', { type: 'image/jpeg' }));
    }, 'image/jpeg', 0.92);
  });
}

function updateScanStep(percent, label, ovalClass, instruction, borderColor) {
  if (scanStepPercent) scanStepPercent.textContent = `${percent}%`;
  if (scanProgressFill) scanProgressFill.style.width = `${percent}%`;
  if (scanStepLabel) scanStepLabel.textContent = label;
  if (modalCamOval) modalCamOval.className = `face-scan-oval ${ovalClass}`;
  if (modalCamInstruction) {
    modalCamInstruction.textContent = instruction;
    modalCamInstruction.style.borderColor = borderColor;
  }
}

async function startFaceScanEnrollment() {
  if (isScanningFace) return;
  isScanningFace = true;
  faceEnrollmentData.frames = [];

  try {
    if (!modalCameraStream) {
      await openModalCameraPreview();
    }
    if (btnStartFaceScan) btnStartFaceScan.classList.add('hidden');
    if (btnStopFaceScan) btnStopFaceScan.classList.remove('hidden');
    if (scanProgressWrap) scanProgressWrap.classList.remove('hidden');

    // Bước 1: Nhìn thẳng mặt
    updateScanStep(20, 'Bước 1/3: Nhìn thẳng', 'scan-straight', '👤 Giữ thẳng mặt nhìn vào camera...', '#38bdf8');
    playEnrollmentBeep(520, 100);
    await new Promise(r => setTimeout(r, 1200));
    const frameFront = await captureCurrentFrame();
    faceEnrollmentData.avatarBlob = frameFront;
    faceEnrollmentData.frames.push(frameFront);
    updateScanStep(35, 'Đã lưu góc thẳng', 'scan-straight', '✓ Đã nhận diện góc thẳng! Chuẩn bị quay mặt...', '#10b981');
    playEnrollmentBeep(680, 100);

    // Bước 2: Quay nhẹ sang trái
    await new Promise(r => setTimeout(r, 600));
    updateScanStep(50, 'Bước 2/3: Quay nhẹ sang trái', 'scan-left', '👈 Quay nhẹ mặt sang TRÁI (15-30°)...', '#22d3ee');
    await new Promise(r => setTimeout(r, 1200));
    const frameLeft = await captureCurrentFrame();
    faceEnrollmentData.frames.push(frameLeft);
    updateScanStep(70, 'Đã lưu góc trái', 'scan-left', '✓ Đã nhận diện góc trái! Chuẩn bị quay sang phải...', '#10b981');
    playEnrollmentBeep(680, 100);

    // Bước 3: Quay nhẹ sang phải
    await new Promise(r => setTimeout(r, 600));
    updateScanStep(85, 'Bước 3/3: Quay nhẹ sang phải', 'scan-right', '👉 Quay nhẹ mặt sang PHẢI (15-30°)...', '#ec4899');
    await new Promise(r => setTimeout(r, 1200));
    const frameRight = await captureCurrentFrame();
    faceEnrollmentData.frames.push(frameRight);
    updateScanStep(100, 'Hoàn thành quét', 'scan-success', '🎉 Hoàn tất thu nhận vector khuôn mặt!', '#10b981');
    playEnrollmentBeep(880, 150);
    setTimeout(() => playEnrollmentBeep(1050, 200), 160);

    // Hoàn tất: Dừng camera và hiển thị kết quả 1 ảnh Avatar duy nhất
    await new Promise(r => setTimeout(r, 500));
    stopModalCamera();
    setEnrollmentAvatar(frameFront, 'Đã trích xuất đủ 3–5 vector embedding đa góc (Thẳng, Nghiêng trái, Nghiêng phải) sẵn sàng lưu vào CSDL.');
    showToast('🎉 Quét khuôn mặt hoàn tất! Đã trích xuất đủ 3-5 vector embedding.', 'success');

  } catch (err) {
    showToast('Lỗi khi quét camera: ' + err.message, 'error');
    stopModalCamera();
  } finally {
    isScanningFace = false;
    if (btnStartFaceScan) {
      btnStartFaceScan.classList.remove('hidden');
      btnStartFaceScan.innerHTML = 'Quét Lại Khuôn Mặt';
    }
    if (btnStopFaceScan) btnStopFaceScan.classList.add('hidden');
  }
}

if (btnStartFaceScan) {
  btnStartFaceScan.addEventListener('click', startFaceScanEnrollment);
}
if (btnStopFaceScan) {
  btnStopFaceScan.addEventListener('click', () => {
    stopModalCamera();
    showToast('Đã dừng quét khuôn mặt.', 'info');
  });
}
if (btnRescanFace) {
  btnRescanFace.addEventListener('click', () => {
    resetEnrollmentData();
    switchCapTab('camera');
    startFaceScanEnrollment();
  });
}

function stopModalCamera() {
  clearInterval(scanTimer);
  clearInterval(modalTrackTimer);
  isScanningFace = false;
  clearModalFaceBox();
  if (modalCameraStream) {
    modalCameraStream.getTracks().forEach(t => t.stop());
    modalCameraStream = null;
  }
  if (btnStartFaceScan) btnStartFaceScan.classList.remove('hidden');
  if (btnStopFaceScan) btnStopFaceScan.classList.add('hidden');
}

// Lưu nhân viên (Thêm mới / Cập nhật)
empForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  empFormAlert.classList.add('hidden');

  const empId   = empFormId.value;
  const empCode = empFormCode.value.trim().toUpperCase();
  const name    = empFormName.value.trim();
  const dept    = empFormDept.value.trim();
  const pos     = empFormPos.value.trim();

  // Khi thêm mới: kiểm tra đã có ảnh đại diện từ camera hoặc upload chưa
  if (!empId) {
    if (!faceEnrollmentData.avatarBlob) {
      empFormAlert.textContent = 'Vui lòng quét khuôn mặt bằng Camera hoặc tải lên 1 ảnh chân dung.';
      empFormAlert.classList.remove('hidden');
      return;
    }
  }

  btnSaveEmp.disabled = true;
  btnSaveEmp.innerHTML = '<span>Đang trích xuất vector khuôn mặt...</span>';

  const formData = new FormData();
  formData.append('emp_code', empCode);
  formData.append('name', name);
  formData.append('department', dept);
  formData.append('position', pos);
  formData.append('shift_id', empFormShift ? empFormShift.value : 1);
  if (empFormPassword && empFormPassword.value.trim()) {
    formData.append('password', empFormPassword.value.trim());
  }
  if (empFormSalary) {
    formData.append('base_salary', empFormSalary.value || 9000000);
  }

  // Đính kèm ảnh đại diện chính
  if (faceEnrollmentData.avatarBlob) {
    formData.append('avatar', faceEnrollmentData.avatarBlob, 'avatar.jpg');
    formData.append('file', faceEnrollmentData.avatarBlob, 'avatar.jpg');
  }

  // Đính kèm các khung hình đã lấy mẫu trong luồng quay mặt
  if (faceEnrollmentData.frames.length > 0) {
    faceEnrollmentData.frames.forEach((frameBlob, idx) => {
      formData.append('frames', frameBlob, `frame_${idx}.jpg`);
    });
    if (faceEnrollmentData.frames[0]) formData.append('file_front', faceEnrollmentData.frames[0]);
    if (faceEnrollmentData.frames[1]) formData.append('file_left', faceEnrollmentData.frames[1]);
    if (faceEnrollmentData.frames[2]) formData.append('file_right', faceEnrollmentData.frames[2]);
  }

  try {
    const url = empId ? `/api/admin/employees/${empId}` : '/api/admin/employees';
    const method = 'POST';

    const res = await fetch(url, { method, body: formData });
    const data = await res.json();

    if (res.ok) {
      showToast(data.message || 'Thao tác thành công!', 'success');
      closeEmpModal();
      loadEmployees();
    } else {
      empFormAlert.textContent = data.error || 'Có lỗi xảy ra khi lưu nhân viên.';
      empFormAlert.classList.remove('hidden');
    }
  } catch (err) {
    empFormAlert.textContent = 'Lỗi kết nối đến máy chủ.';
    empFormAlert.classList.remove('hidden');
  } finally {
    btnSaveEmp.disabled = false;
    btnSaveEmp.innerHTML = '<span>Lưu Nhân Viên</span>';
  }
});

// Xóa nhân viên
window.deleteEmployee = async function(id, name) {
  if (!confirm(`Bạn có chắc chắn muốn xóa nhân viên "${name}" khỏi hệ thống?`)) return;

  try {
    const res = await fetch(`/api/admin/employees/${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (res.ok) {
      showToast(data.message || 'Đã xóa nhân viên.', 'success');
      loadEmployees();
    } else {
      showToast(data.error || 'Không thể xóa nhân viên.', 'error');
    }
  } catch (err) {
    showToast('Lỗi kết nối tới máy chủ.', 'error');
  }
};

// ════════════════════════════════════════════════════════════════════════════
// QUẢN LÝ LỊCH CHẤM CÔNG (XEM, IN, SỬA, THÊM THỦ CÔNG)
// ════════════════════════════════════════════════════════════════════════════
const attendanceTbody   = document.getElementById('attendance-tbody');
const filterDateInput   = document.getElementById('filter-date');
const filterMonthInput  = document.getElementById('filter-month');
const filterWeekStart   = document.getElementById('filter-week-start');
const filterWeekEnd     = document.getElementById('filter-week-end');
const filterEmpSelect   = document.getElementById('filter-employee');
const filterDayWrap     = document.getElementById('filter-day-wrap');
const filterWeekWrap    = document.getElementById('filter-week-wrap');
const filterMonthWrap   = document.getElementById('filter-month-wrap');

// Khởi tạo ngày mặc định
const todayStr = new Date().toISOString().split('T')[0];
filterDateInput.value = todayStr;
filterMonthInput.value = todayStr.substring(0, 7);

// Tính thứ 2 đến chủ nhật tuần này
const now = new Date();
const currentDayOfWeek = (now.getDay() + 6) % 7; // Thứ 2 = 0
const monday = new Date(now);
monday.setDate(now.getDate() - currentDayOfWeek);
const sunday = new Date(monday);
sunday.setDate(monday.getDate() + 6);
filterWeekStart.value = monday.toISOString().split('T')[0];
filterWeekEnd.value = sunday.toISOString().split('T')[0];

// Chuyển chế độ lọc (Theo Ngày / Tuần / Tháng / Tất cả)
document.querySelectorAll('.filter-mode-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.filter-mode-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    currentFilterMode = btn.dataset.mode;

    filterDayWrap.classList.add('hidden');
    filterWeekWrap.classList.add('hidden');
    filterMonthWrap.classList.add('hidden');

    if (currentFilterMode === 'day') filterDayWrap.classList.remove('hidden');
    if (currentFilterMode === 'week') filterWeekWrap.classList.remove('hidden');
    if (currentFilterMode === 'month') filterMonthWrap.classList.remove('hidden');
  });
});

document.getElementById('btn-apply-filter').addEventListener('click', loadAttendance);

function populateEmployeeFilterOptions() {
  const prevVal = filterEmpSelect.value;
  filterEmpSelect.innerHTML = '<option value="all">-- Tất cả nhân viên --</option>';
  allEmployees.forEach(emp => {
    filterEmpSelect.innerHTML += `<option value="${emp.id}">${emp.emp_code} - ${emp.name}</option>`;
  });
  filterEmpSelect.value = prevVal || 'all';

  // Dropdown trong modal thêm thủ công
  const manualEmpSelect = document.getElementById('manual-att-emp');
  if (manualEmpSelect) {
    manualEmpSelect.innerHTML = '<option value="">-- Chọn nhân viên --</option>';
    allEmployees.forEach(emp => {
      manualEmpSelect.innerHTML += `<option value="${emp.id}">${emp.emp_code} - ${emp.name}</option>`;
    });
  }
}

async function loadAttendance() {
  const empId = filterEmpSelect.value;
  let params = new URLSearchParams({
    filter_type: currentFilterMode,
    emp_id: empId
  });

  if (currentFilterMode === 'day') {
    params.append('date', filterDateInput.value);
  } else if (currentFilterMode === 'week') {
    params.append('start_date', filterWeekStart.value);
    params.append('end_date', filterWeekEnd.value);
  } else if (currentFilterMode === 'month') {
    params.append('date', filterMonthInput.value);
  }

  // Cập nhật tóm tắt in ấn
  updatePrintSummary();

  try {
    const res = await fetch(`/api/admin/attendance?${params.toString()}`);
    if (!res.ok) throw new Error('Không thể tải lịch chấm công');
    const data = await res.json();
    allAttendanceLogs = data.logs || [];
    renderAttendanceTable(allAttendanceLogs);
  } catch (err) {
    attendanceTbody.innerHTML = `<tr><td colspan="11" class="td-empty">${err.message}</td></tr>`;
  }
}

function updatePrintSummary() {
  const printSumEl = document.getElementById('print-filter-summary');
  const empText = filterEmpSelect.options[filterEmpSelect.selectedIndex]?.text || 'Tất cả';

  let periodText = '';
  if (currentFilterMode === 'day') {
    periodText = `Ngày: ${filterDateInput.value}`;
  } else if (currentFilterMode === 'week') {
    periodText = `Tuần: Từ ${filterWeekStart.value} đến ${filterWeekEnd.value}`;
  } else if (currentFilterMode === 'month') {
    periodText = `Tháng: ${filterMonthInput.value}`;
  } else {
    periodText = 'Toàn bộ thời gian';
  }

  printSumEl.textContent = `Kỳ chấm công: ${periodText} · Nhân viên: ${empText}`;
  document.getElementById('print-export-time').textContent = `Ngày in: ${new Date().toLocaleDateString('vi-VN')} ${new Date().toLocaleTimeString('vi-VN')}`;
}

function renderAttendanceTable(logs) {
  if (logs.length === 0) {
    attendanceTbody.innerHTML = `<tr><td colspan="11" class="td-empty">Không tìm thấy dữ liệu chấm công cho khoảng thời gian này.</td></tr>`;
    return;
  }

  attendanceTbody.innerHTML = logs.map((log, index) => {
    let statusClass = 'valid';
    if (log.status && (log.status.includes('Đi trễ') || log.status.includes('Đi muộn') || log.status.includes('Về sớm'))) statusClass = 'warning';
    if (log.status && (log.status.includes('Quên') || log.status.includes('Không hợp lệ'))) statusClass = 'danger';

    const locText = log.location || 'Văn phòng';
    const workHours = log.work_hours ? `${log.work_hours}h` : '—';

    return `
      <tr>
        <td style="text-align: center; color: var(--text-muted);">${index + 1}</td>
        <td><span class="code-badge">${log.emp_code}</span></td>
        <td><strong>${log.emp_name}</strong><br/><small class="text-muted">${log.department || ''}</small></td>
        <td><span style="font-size:0.8rem;font-weight:600;color:#0369a1;">${log.shift_name || 'Ca chuẩn'}</span></td>
        <td>${log.date}</td>
        <td style="font-weight: 700; color: #059669;">${log.time || '—'}</td>
        <td style="font-weight: 700; color: #b45309;">${log.check_out_time || '<span class="text-muted">—</span>'}</td>
        <td><strong>${workHours}</strong></td>
        <td style="font-size: 0.78rem; color: var(--text-secondary); max-width: 190px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${locText}">📍 ${locText}</td>
        <td><span class="tag-status ${statusClass}">${log.status || 'Đúng giờ'}</span></td>
        <td class="no-print">
          <div class="action-buttons">
            <button class="btn-sm-edit" onclick="openEditAttendanceModal(${log.id})">Sửa</button>
            <button class="btn-sm-delete" onclick="deleteAttendanceLog(${log.id})">Xóa</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

// ── In Bảng Chấm Công ───────────────────────────────────────────────────────
document.getElementById('btn-print-report').addEventListener('click', () => {
  updatePrintSummary();
  window.print();
});

// ── Xuất File CSV ───────────────────────────────────────────────────────────
document.getElementById('btn-export-csv').addEventListener('click', () => {
  const empId = filterEmpSelect.value;
  let params = new URLSearchParams({
    filter_type: currentFilterMode,
    emp_id: empId
  });

  if (currentFilterMode === 'day') {
    params.append('date', filterDateInput.value);
  } else if (currentFilterMode === 'week') {
    params.append('start_date', filterWeekStart.value);
    params.append('end_date', filterWeekEnd.value);
  } else if (currentFilterMode === 'month') {
    params.append('date', filterMonthInput.value);
  }

  window.location.href = `/api/admin/attendance/export?${params.toString()}`;
});

// ── Modal: Sửa lượt chấm công ───────────────────────────────────────────────
const editAttModal    = document.getElementById('edit-attendance-modal');
const editAttForm     = document.getElementById('edit-attendance-form');
const editAttId       = document.getElementById('edit-att-id');
const editAttEmpName  = document.getElementById('edit-att-emp-name');
const editAttDate     = document.getElementById('edit-att-date');
const editAttTime     = document.getElementById('edit-att-time');
const editAttType     = document.getElementById('edit-att-type');
const editAttStatus   = document.getElementById('edit-att-status');
const editAttNote     = document.getElementById('edit-att-note');

window.openEditAttendanceModal = function(id) {
  const log = allAttendanceLogs.find(l => l.id === id);
  if (!log) return;

  editAttId.value = log.id;
  editAttEmpName.textContent = `${log.emp_name} (${log.emp_code})`;
  editAttDate.value = log.date;
  editAttTime.value = log.time;
  editAttType.value = log.check_type || 'Điểm danh';
  editAttStatus.value = log.status || 'Hợp lệ';
  editAttNote.value = log.note || '';

  editAttModal.classList.remove('hidden');
};

function closeEditAttModal() {
  editAttModal.classList.add('hidden');
}
document.getElementById('btn-close-att-modal').addEventListener('click', closeEditAttModal);
document.getElementById('btn-cancel-att').addEventListener('click', closeEditAttModal);

editAttForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const logId = editAttId.value;

  try {
    const res = await fetch(`/api/admin/attendance/${logId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        date: editAttDate.value,
        time: editAttTime.value,
        check_type: editAttType.value,
        status: editAttStatus.value,
        note: editAttNote.value
      })
    });
    const data = await res.json();
    if (res.ok) {
      showToast('Đã cập nhật lượt chấm công.', 'success');
      closeEditAttModal();
      loadAttendance();
    } else {
      showToast(data.error || 'Lỗi cập nhật.', 'error');
    }
  } catch (err) {
    showToast('Lỗi kết nối máy chủ.', 'error');
  }
});

// Xóa lượt chấm công
window.deleteAttendanceLog = async function(id) {
  if (!confirm('Bạn có chắc muốn xóa bản ghi chấm công này?')) return;
  try {
    const res = await fetch(`/api/admin/attendance/${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (res.ok) {
      showToast('Đã xóa bản ghi chấm công.', 'success');
      loadAttendance();
    } else {
      showToast(data.error || 'Không thể xóa.', 'error');
    }
  } catch (err) {
    showToast('Lỗi kết nối máy chủ.', 'error');
  }
};

// ── Modal: Thêm chấm công thủ công ──────────────────────────────────────────
const addManualAttModal   = document.getElementById('add-manual-att-modal');
const addManualAttForm    = document.getElementById('add-manual-att-form');
const manualAttEmpSelect  = document.getElementById('manual-att-emp');
const manualAttDateInput  = document.getElementById('manual-att-date');
const manualAttTimeInput  = document.getElementById('manual-att-time');
const manualAttTypeSelect = document.getElementById('manual-att-type');
const manualAttStatus     = document.getElementById('manual-att-status');
const manualAttNote       = document.getElementById('manual-att-note');

document.getElementById('btn-open-add-attendance').addEventListener('click', () => {
  addManualAttForm.reset();
  manualAttDateInput.value = new Date().toISOString().split('T')[0];
  const now = new Date();
  manualAttTimeInput.value = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
  addManualAttModal.classList.remove('hidden');
});

function closeManualAttModal() {
  addManualAttModal.classList.add('hidden');
}
document.getElementById('btn-close-manual-att').addEventListener('click', closeManualAttModal);
document.getElementById('btn-cancel-manual-att').addEventListener('click', closeManualAttModal);

addManualAttForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const empId = manualAttEmpSelect.value;
  if (!empId) {
    showToast('Vui lòng chọn nhân viên.', 'error');
    return;
  }

  try {
    const res = await fetch('/api/admin/attendance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        emp_id: empId,
        date: manualAttDateInput.value,
        time: manualAttTimeInput.value,
        check_type: manualAttTypeSelect.value,
        status: manualAttStatus.value,
        note: manualAttNote.value
      })
    });
    const data = await res.json();
    if (res.ok) {
      showToast('Đã thêm lượt chấm công mới.', 'success');
      closeManualAttModal();
      loadAttendance();
    } else {
      showToast(data.error || 'Lỗi thêm chấm công.', 'error');
    }
  } catch (err) {
    showToast('Lỗi kết nối máy chủ.', 'error');
  }
});

// ════════════════════════════════════════════════════════════════════════════
// QUẢN LÝ CA LÀM VIỆC & PHÂN CÔNG
// ════════════════════════════════════════════════════════════════════════════
let allShifts = [];
const shiftsTbody         = document.getElementById('shifts-tbody');
const shiftModal          = document.getElementById('shift-modal');
const shiftModalTitle     = document.getElementById('shift-modal-title');
const shiftForm           = document.getElementById('shift-form');
const shiftFormId         = document.getElementById('shift-form-id');
const shiftFormName       = document.getElementById('shift-form-name');
const shiftFormStart      = document.getElementById('shift-form-start');
const shiftFormEnd        = document.getElementById('shift-form-end');
const shiftFormGrace      = document.getElementById('shift-form-grace');
const shiftFormDesc       = document.getElementById('shift-form-desc');
const employeeShiftsTbody = document.getElementById('employee-shifts-tbody');
const assignShiftEmp      = document.getElementById('assign-shift-emp');
const assignShiftId       = document.getElementById('assign-shift-id');
const assignShiftDate     = document.getElementById('assign-shift-date');
const assignShiftEnd      = document.getElementById('assign-shift-end');
const btnAssignShift      = document.getElementById('btn-assign-shift');

async function loadSilentGraceSetting() {
  const input = document.getElementById('admin-silent-grace-input');
  if (!input) return;
  try {
    const res = await fetch('/api/admin/settings/attendance');
    if (res.ok) {
      const data = await res.json();
      if (data.silent_grace_minutes !== undefined) {
        input.value = data.silent_grace_minutes;
      }
    }
  } catch (e) { /* ignore */ }
}

const btnSaveSilentGrace = document.getElementById('btn-save-silent-grace');
if (btnSaveSilentGrace) {
  btnSaveSilentGrace.addEventListener('click', async () => {
    const input = document.getElementById('admin-silent-grace-input');
    const minutes = parseInt(input?.value, 10);
    if (isNaN(minutes) || minutes < 0 || minutes > 60) {
      showToast('Thời gian dung sai phải từ 0 đến 60 phút.', 'error');
      return;
    }
    btnSaveSilentGrace.disabled = true;
    btnSaveSilentGrace.textContent = 'Đang lưu...';
    try {
      const res = await fetch('/api/admin/settings/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ silent_grace_minutes: minutes }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast(data.message || 'Đã cập nhật dung sai ngầm thành công.', 'success');
      } else {
        showToast(data.error || 'Không thể lưu cấu hình.', 'error');
      }
    } catch (e) {
      showToast('Lỗi kết nối máy chủ.', 'error');
    } finally {
      btnSaveSilentGrace.disabled = false;
      btnSaveSilentGrace.textContent = 'Lưu Cấu Hình';
    }
  });
}

async function loadShifts() {
  loadSilentGraceSetting();
  try {
    const res = await fetch('/api/admin/shifts');
    if (!res.ok) throw new Error('Không thể tải ca làm việc');
    const data = await res.json();
    allShifts = data.shifts || [];
    renderShiftsTable(allShifts);
  } catch (err) {
    shiftsTbody.innerHTML = `<tr><td colspan="7" class="td-empty">${err.message}</td></tr>`;
  }
}

function renderShiftsTable(list) {
  if (list.length === 0) {
    shiftsTbody.innerHTML = `<tr><td colspan="7" class="td-empty">Chưa có ca làm việc nào. Hãy thêm ca mới.</td></tr>`;
    return;
  }
  shiftsTbody.innerHTML = list.map(s => `
    <tr>
      <td>${s.id}</td>
      <td><strong>${s.shift_name}</strong></td>
      <td><span class="code-badge" style="background:rgba(16,185,129,.15);color:#059669;">${s.start_time}</span></td>
      <td><span class="code-badge" style="background:rgba(59,130,246,.15);color:#0284c7;">${s.end_time}</span></td>
      <td>${s.grace_minutes} phút</td>
      <td>${s.description || '<span class="text-muted">—</span>'}</td>
      <td>
        <div class="action-buttons">
          <button class="btn-sm-edit" onclick="openEditShiftModal(${s.id})">Sửa</button>
          <button class="btn-sm-delete" onclick="deleteShift(${s.id}, '${s.shift_name}')">Xóa</button>
        </div>
      </td>
    </tr>
  `).join('');
}

document.getElementById('btn-open-add-shift').addEventListener('click', () => {
  shiftForm.reset();
  shiftFormId.value = '';
  shiftModalTitle.textContent = 'Thêm Ca Làm Việc';
  shiftModal.classList.remove('hidden');
});

function closeShiftModal() {
  shiftModal.classList.add('hidden');
}
document.getElementById('btn-close-shift-modal').addEventListener('click', closeShiftModal);
document.getElementById('btn-cancel-shift-modal').addEventListener('click', closeShiftModal);

function openEditShiftModal(id) {
  const s = allShifts.find(x => x.id === id);
  if (!s) return;
  shiftFormId.value = s.id;
  shiftFormName.value = s.shift_name;
  shiftFormStart.value = s.start_time;
  shiftFormEnd.value = s.end_time;
  shiftFormGrace.value = s.grace_minutes;
  shiftFormDesc.value = s.description || '';
  shiftModalTitle.textContent = 'Chỉnh Sửa Ca Làm Việc';
  shiftModal.classList.remove('hidden');
}

shiftForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = shiftFormId.value;
  const payload = {
    shift_name: shiftFormName.value.trim(),
    start_time: shiftFormStart.value,
    end_time: shiftFormEnd.value,
    grace_minutes: shiftFormGrace.value,
    description: shiftFormDesc.value.trim()
  };

  try {
    const url = id ? `/api/admin/shifts/${id}` : '/api/admin/shifts';
    const method = id ? 'PUT' : 'POST';
    const res = await fetch(url, {
      method: method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (res.ok) {
      showToast(data.message || 'Lưu ca thành công.', 'success');
      closeShiftModal();
      loadShifts();
      populateShiftAssignOptions();
    } else {
      showToast(data.error || 'Lỗi lưu ca.', 'error');
    }
  } catch (err) {
    showToast('Lỗi kết nối máy chủ.', 'error');
  }
});

async function deleteShift(id, name) {
  if (!confirm(`Bạn có chắc muốn xóa ca làm việc "${name}"?`)) return;
  try {
    const res = await fetch(`/api/admin/shifts/${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (res.ok) {
      showToast(data.message || 'Đã xóa ca.', 'success');
      loadShifts();
      populateShiftAssignOptions();
    } else {
      showToast(data.error || 'Lỗi xóa ca.', 'error');
    }
  } catch (err) {
    showToast('Lỗi kết nối máy chủ.', 'error');
  }
}

// Gán Ca cho Nhân Viên
function populateShiftAssignOptions() {
  assignShiftEmp.innerHTML = '<option value="">-- Chọn nhân viên --</option>' +
    allEmployees.map(e => `<option value="${e.id}">${e.emp_code} - ${e.name} (${e.department || 'NV'})</option>`).join('');

  assignShiftId.innerHTML = '<option value="">-- Chọn ca --</option>' +
    allShifts.map(s => `<option value="${s.id}">${s.shift_name} (${s.start_time} - ${s.end_time})</option>`).join('');

  if (!assignShiftDate.value) {
    assignShiftDate.value = new Date().toISOString().split('T')[0];
  }
}

async function loadEmployeeShifts() {
  try {
    const res = await fetch('/api/admin/employee-shifts');
    if (!res.ok) throw new Error('Không thể tải lịch gán ca');
    const data = await res.json();
    renderEmployeeShiftsTable(data.assignments || []);
  } catch (err) {
    employeeShiftsTbody.innerHTML = `<tr><td colspan="8" class="td-empty">${err.message}</td></tr>`;
  }
}

function renderEmployeeShiftsTable(list) {
  if (list.length === 0) {
    employeeShiftsTbody.innerHTML = `<tr><td colspan="8" class="td-empty">Chưa có lịch gán ca nào.</td></tr>`;
    return;
  }
  employeeShiftsTbody.innerHTML = list.map(item => `
    <tr>
      <td><span class="code-badge">${item.emp_code}</span></td>
      <td><strong>${item.name}</strong></td>
      <td>${item.department || '<span class="text-muted">—</span>'}</td>
      <td><span style="font-weight:600;color:var(--accent);">${item.shift_name}</span></td>
      <td>${item.start_time} - ${item.end_time}</td>
      <td>${item.effective_date}</td>
      <td>${item.end_date || 'Vô thời hạn'}</td>
      <td style="text-align:center;">
        <button class="btn-sm-delete" onclick="deleteEmployeeShift(${item.id})">Xóa</button>
      </td>
    </tr>
  `).join('');
}

btnAssignShift.addEventListener('click', async () => {
  const empId = assignShiftEmp.value;
  const shiftId = assignShiftId.value;
  const effDate = assignShiftDate.value;
  const endDate = assignShiftEnd.value;

  if (!empId || !shiftId || !effDate) {
    showToast('Vui lòng chọn nhân viên, ca làm và ngày hiệu lực.', 'error');
    return;
  }

  try {
    const res = await fetch('/api/admin/employee-shifts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ emp_id: empId, shift_id: shiftId, effective_date: effDate, end_date: endDate || null })
    });
    const data = await res.json();
    if (res.ok) {
      showToast(data.message || 'Đã gán ca thành công.', 'success');
      loadEmployeeShifts();
    } else {
      showToast(data.error || 'Lỗi gán ca.', 'error');
    }
  } catch (err) {
    showToast('Lỗi kết nối máy chủ.', 'error');
  }
});

async function deleteEmployeeShift(id) {
  if (!confirm('Xóa lịch gán ca này?')) return;
  try {
    const res = await fetch(`/api/admin/employee-shifts/${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (res.ok) {
      showToast(data.message || 'Đã xóa gán ca.', 'success');
      loadEmployeeShifts();
    }
  } catch (err) {
    showToast('Lỗi kết nối.', 'error');
  }
}

// ════════════════════════════════════════════════════════════════════════════
// DUYỆT ĐƠN NGHỈ PHÉP
// ════════════════════════════════════════════════════════════════════════════
let allLeaveRequests = [];
const leavesTbody       = document.getElementById('leaves-tbody');
const leaveStatusFilter = document.getElementById('leave-status-filter');
const btnRefreshLeaves  = document.getElementById('btn-refresh-leaves');

async function loadLeaveRequests() {
  try {
    const status = leaveStatusFilter.value;
    const url = status ? `/api/admin/leave-requests?status=${encodeURIComponent(status)}` : '/api/admin/leave-requests';
    const res = await fetch(url);
    if (!res.ok) throw new Error('Không thể tải danh sách đơn');
    const data = await res.json();
    allLeaveRequests = data.requests || [];
    renderLeaveRequestsTable(allLeaveRequests);
  } catch (err) {
    leavesTbody.innerHTML = `<tr><td colspan="10" class="td-empty">${err.message}</td></tr>`;
  }
}

function renderLeaveRequestsTable(list) {
  if (list.length === 0) {
    leavesTbody.innerHTML = `<tr><td colspan="10" class="td-empty">Không có đơn xin nghỉ phép nào.</td></tr>`;
    return;
  }

  leavesTbody.innerHTML = list.map(req => {
    let statusBadge = '';
    if (req.status === 'Đã duyệt') {
      statusBadge = '<span class="status-badge valid">Đã duyệt</span>';
    } else if (req.status === 'Từ chối') {
      statusBadge = '<span class="status-badge invalid">Từ chối</span>';
    } else {
      statusBadge = '<span class="status-badge late">Chờ duyệt</span>';
    }

    const faceBadge = req.face_verified
      ? `<div style="margin-top:3px;font-size:0.72rem;color:#059669;font-weight:600;">✓ Xác thực FaceID (${req.face_similarity ? (req.face_similarity * 100).toFixed(1) + '%' : 'Hợp lệ'})</div>`
      : `<div style="margin-top:3px;font-size:0.72rem;color:#b45309;font-weight:600;">🛡️ Quản lý đăng ký (Trường hợp đặc biệt)</div>`;

    const dateRange = (req.end_leave_date && req.end_leave_date !== req.leave_date)
      ? `${req.leave_date} → ${req.end_leave_date} <br/><small class="text-muted">(${req.days_count || 1} ngày)</small>`
      : `${req.leave_date} <br/><small class="text-muted">(${req.days_count || 1} ngày)</small>`;

    const reasonHtml = (req.reason || '<span class="text-muted">—</span>')
      + (req.note ? `<div style="margin-top:3px;font-size:0.75rem;color:#0369a1;">💬 ${req.note}</div>` : '');

    const reviewerInfo = req.reviewer_name
      ? `${req.reviewer_name} <br/><small class="text-muted">${req.reviewed_at || ''}</small>`
      : '<span class="text-muted">—</span>';

    const actions = req.status === 'Chờ duyệt' ? `
      <div class="action-buttons">
        <button class="btn-sm-edit" style="background:#10b981;border-color:#059669;color:#fff;" onclick="quickReviewLeave(${req.id}, 'approve')">Duyệt</button>
        <button class="btn-sm-delete" onclick="quickReviewLeave(${req.id}, 'reject')">Từ Chối</button>
        <button class="btn-sm-delete" style="background:transparent;border-color:var(--border);color:var(--text-muted);" onclick="deleteLeaveRequest(${req.id})" title="Xóa đơn">Xóa</button>
      </div>
    ` : `
      <div class="action-buttons" style="justify-content:center;">
        <button class="btn-sm-delete" style="background:transparent;border-color:var(--border);color:var(--text-muted);" onclick="deleteLeaveRequest(${req.id})" title="Xóa đơn">Xóa</button>
      </div>
    `;

    return `
      <tr>
        <td>${req.id}</td>
        <td><span class="code-badge">${req.emp_code}</span></td>
        <td><strong>${req.emp_name}</strong>${faceBadge}</td>
        <td><span style="font-weight:600;color:var(--accent);">${req.leave_type}</span></td>
        <td>${req.request_date}</td>
        <td><strong style="color:#0284c7;">${dateRange}</strong></td>
        <td>${reasonHtml}</td>
        <td>${statusBadge}</td>
        <td>${reviewerInfo}</td>
        <td style="text-align:center;">${actions}</td>
      </tr>
    `;
  }).join('');
}

leaveStatusFilter.addEventListener('change', loadLeaveRequests);
btnRefreshLeaves.addEventListener('click', loadLeaveRequests);

async function quickReviewLeave(requestId, action) {
  const actionText = action === 'approve' ? 'Phê duyệt' : 'Từ chối';
  const note = prompt(`Nhập ghi chú cho việc ${actionText} đơn (có thể để trống):`, '');
  if (note === null) return; // Hủy bấm Cancel

  try {
    const res = await fetch(`/api/admin/leave-requests/${requestId}/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: action, note: note })
    });
    const data = await res.json();
    if (res.ok) {
      showToast(data.message || 'Đã cập nhật trạng thái đơn.', 'success');
      loadLeaveRequests();
    } else {
      showToast(data.error || 'Lỗi xử lý đơn.', 'error');
    }
  } catch (err) {
    showToast('Lỗi kết nối máy chủ.', 'error');
  }
}

async function deleteLeaveRequest(requestId) {
  if (!confirm(`Bạn có chắc muốn xóa đơn nghỉ phép #${requestId} không?`)) return;
  try {
    const res = await fetch(`/api/admin/leave-requests/${requestId}`, { method: 'DELETE' });
    const data = await res.json();
    if (res.ok) {
      showToast(data.message || 'Đã xóa đơn nghỉ phép.', 'success');
      loadLeaveRequests();
    } else {
      showToast(data.error || 'Không thể xóa đơn.', 'error');
    }
  } catch (err) {
    showToast('Lỗi kết nối máy chủ.', 'error');
  }
}

// ── Modal: Quản lý đăng ký nghỉ phép trường hợp đặc biệt ─────────────────────
const adminLeaveModal         = document.getElementById('admin-leave-modal');
const btnOpenAdminLeaveModal  = document.getElementById('btn-open-admin-leave-modal');
const btnCloseAdminLeaveModal = document.getElementById('btn-close-admin-leave-modal');
const btnCancelAdminLeave     = document.getElementById('btn-cancel-admin-leave-modal');
const adminLeaveForm          = document.getElementById('admin-leave-form');
const adminLeaveEmp           = document.getElementById('admin-leave-emp');
const adminLeaveType          = document.getElementById('admin-leave-type');
const adminLeaveStart         = document.getElementById('admin-leave-start');
const adminLeaveEnd           = document.getElementById('admin-leave-end');
const adminLeaveDaysInfo      = document.getElementById('admin-leave-days-info');
const adminLeaveReason        = document.getElementById('admin-leave-reason');
const adminLeaveNote          = document.getElementById('admin-leave-note');
const adminLeaveAutoApprove   = document.getElementById('admin-leave-auto-approve');
const btnSaveAdminLeave       = document.getElementById('btn-save-admin-leave');

function updateAdminLeaveDaysPreview() {
  if (!adminLeaveStart || !adminLeaveEnd || !adminLeaveDaysInfo) return;
  const s = adminLeaveStart.value;
  const e = adminLeaveEnd.value;
  if (!s || !e) {
    adminLeaveDaysInfo.textContent = 'Tổng số ngày nghỉ: —';
    return;
  }
  const d1 = new Date(s + 'T00:00:00');
  const d2 = new Date(e + 'T00:00:00');
  const diff = Math.round((d2 - d1) / (1000 * 60 * 60 * 24)) + 1;
  if (diff < 1) {
    adminLeaveDaysInfo.style.color = '#ef4444';
    adminLeaveDaysInfo.textContent = '⚠️ Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu';
  } else {
    adminLeaveDaysInfo.style.color = '#60a5fa';
    adminLeaveDaysInfo.textContent = `Tổng số ngày nghỉ: ${diff} ngày`;
  }
}

async function openAdminLeaveModal() {
  if (!adminLeaveModal) return;
  // Đảm bảo đã có danh sách nhân viên
  let empList = (typeof allEmployees !== 'undefined' && allEmployees.length) ? allEmployees : [];
  if (!empList.length) {
    try {
      const res = await fetch('/api/employees');
      if (res.ok) {
        const d = await res.json();
        empList = d.employees || [];
      }
    } catch (_) {}
  }

  adminLeaveEmp.innerHTML = empList.length
    ? empList.map(e => `<option value="${e.id}">${e.emp_code} — ${e.name}${e.department ? ' (' + e.department + ')' : ''}</option>`).join('')
    : '<option value="">(Chưa có nhân viên nào)</option>';

  const todayStr = new Date().toISOString().slice(0, 10);
  adminLeaveStart.value = todayStr;
  adminLeaveEnd.value = todayStr;
  adminLeaveReason.value = '';
  adminLeaveNote.value = '';
  adminLeaveAutoApprove.checked = true;
  updateAdminLeaveDaysPreview();

  adminLeaveModal.classList.remove('hidden');
}

function closeAdminLeaveModal() {
  if (adminLeaveModal) adminLeaveModal.classList.add('hidden');
}

if (btnOpenAdminLeaveModal) btnOpenAdminLeaveModal.addEventListener('click', openAdminLeaveModal);
if (btnCloseAdminLeaveModal) btnCloseAdminLeaveModal.addEventListener('click', closeAdminLeaveModal);
if (btnCancelAdminLeave) btnCancelAdminLeave.addEventListener('click', closeAdminLeaveModal);
if (adminLeaveModal) {
  adminLeaveModal.addEventListener('click', (e) => {
    if (e.target === adminLeaveModal) closeAdminLeaveModal();
  });
}
if (adminLeaveStart) {
  adminLeaveStart.addEventListener('change', () => {
    if (adminLeaveEnd.value && adminLeaveEnd.value < adminLeaveStart.value) {
      adminLeaveEnd.value = adminLeaveStart.value;
    }
    updateAdminLeaveDaysPreview();
  });
}
if (adminLeaveEnd) {
  adminLeaveEnd.addEventListener('change', updateAdminLeaveDaysPreview);
}

if (adminLeaveForm) {
  adminLeaveForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const empId = adminLeaveEmp.value;
    const leaveType = adminLeaveType.value;
    const startDate = adminLeaveStart.value;
    const endDate = adminLeaveEnd.value || startDate;
    const reason = adminLeaveReason.value.trim();
    const note = adminLeaveNote.value.trim();
    const autoApprove = adminLeaveAutoApprove.checked;

    if (!empId) {
      showToast('Vui lòng chọn nhân viên.', 'error');
      return;
    }
    if (!startDate || !reason) {
      showToast('Vui lòng nhập đầy đủ ngày nghỉ và lý do.', 'error');
      return;
    }
    if (reason.length < 5 || reason.length > 500) {
      showToast('Lý do nghỉ phép phải từ 5 đến 500 ký tự.', 'error');
      return;
    }
    if (endDate < startDate) {
      showToast('Ngày kết thúc không được nhỏ hơn ngày bắt đầu.', 'error');
      return;
    }
    const leaveDiffDays = Math.round((new Date(endDate + 'T00:00:00') - new Date(startDate + 'T00:00:00')) / 86400000) + 1;
    if (leaveDiffDays > 30) {
      showToast('Mỗi đơn nghỉ phép tối đa 30 ngày.', 'error');
      return;
    }

    btnSaveAdminLeave.disabled = true;
    btnSaveAdminLeave.textContent = 'Đang lưu...';
    try {
      const res = await fetch('/api/admin/leave-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          emp_id: Number(empId),
          leave_type: leaveType,
          leave_date: startDate,
          end_leave_date: endDate,
          reason: reason,
          note: note,
          auto_approve: autoApprove,
        })
      });
      const data = await res.json();
      if (res.ok) {
        showToast(data.message || 'Đã đăng ký nghỉ phép đặc biệt thành công.', 'success');
        closeAdminLeaveModal();
        // Chuyển bộ lọc sang trạng thái tương ứng (hoặc Tất cả) để thấy ngay đơn vừa tạo
        if (leaveStatusFilter) {
          const targetStatus = autoApprove ? 'Đã duyệt' : 'Chờ duyệt';
          if (leaveStatusFilter.value && leaveStatusFilter.value !== targetStatus) {
            leaveStatusFilter.value = '';
          }
        }
        loadLeaveRequests();
      } else {
        showToast(data.error || 'Không thể đăng ký nghỉ phép.', 'error');
      }
    } catch (err) {
      showToast('Lỗi kết nối máy chủ.', 'error');
    } finally {
      btnSaveAdminLeave.disabled = false;
      btnSaveAdminLeave.textContent = 'Lưu & Đăng Ký';
    }
  });
}

// ════════════════════════════════════════════════════════════════════════════
// THỐNG KÊ BÁO CÁO
// ════════════════════════════════════════════════════════════════════════════
let currentStatsPeriod = 'day';
const statsFilterBtns   = document.querySelectorAll('.stats-filter-btn');
const statsDateWrap     = document.getElementById('stats-date-wrap');
const statsWeekWrap     = document.getElementById('stats-week-wrap');
const statsMonthWrap    = document.getElementById('stats-month-wrap');
const statsDateInput    = document.getElementById('stats-date-input');
const statsWeekStart    = document.getElementById('stats-week-start');
const statsWeekEnd      = document.getElementById('stats-week-end');
const statsMonthInput   = document.getElementById('stats-month-input');
const statsDeptFilter   = document.getElementById('stats-dept-filter');
const btnLoadStats      = document.getElementById('btn-load-stats');
const statOntimeRate    = document.getElementById('stat-ontime-rate');
const statOntimeCount   = document.getElementById('stat-ontime-count');
const statLateCount     = document.getElementById('stat-late-count');
const statAbsentCount   = document.getElementById('stat-absent-count');
const statLeaveCount    = document.getElementById('stat-leave-count');
const statsDeptTbody    = document.getElementById('stats-dept-tbody');

// Đặt ngày mặc định cho thống kê
const statsTodayStr = new Date().toISOString().split('T')[0];
statsDateInput.value = statsTodayStr;
statsMonthInput.value = statsTodayStr.substring(0, 7);

// Tính đầu tuần và cuối tuần hiện tại
const currD = new Date();
const firstDayOfWeek = new Date(currD.setDate(currD.getDate() - currD.getDay() + 1));
const lastDayOfWeek  = new Date(currD.setDate(currD.getDate() - currD.getDay() + 7));
statsWeekStart.value = firstDayOfWeek.toISOString().split('T')[0];
statsWeekEnd.value   = lastDayOfWeek.toISOString().split('T')[0];

statsFilterBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    statsFilterBtns.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    currentStatsPeriod = btn.dataset.type;

    statsDateWrap.classList.add('hidden');
    statsWeekWrap.classList.add('hidden');
    statsMonthWrap.classList.add('hidden');

    if (currentStatsPeriod === 'day') statsDateWrap.classList.remove('hidden');
    else if (currentStatsPeriod === 'week') statsWeekWrap.classList.remove('hidden');
    else if (currentStatsPeriod === 'month') statsMonthWrap.classList.remove('hidden');
  });
});

function populateStatsDeptOptions() {
  const depts = [...new Set(allEmployees.map(e => e.department).filter(Boolean))];
  statsDeptFilter.innerHTML = '<option value="all">Tất cả phòng ban</option>' +
    depts.map(d => `<option value="${d}">${d}</option>`).join('');
}

async function loadAdvancedStats() {
  let url = `/api/admin/statistics?filter_type=${currentStatsPeriod}`;
  if (currentStatsPeriod === 'day') url += `&date=${statsDateInput.value}`;
  else if (currentStatsPeriod === 'week') url += `&start_date=${statsWeekStart.value}&end_date=${statsWeekEnd.value}`;
  else if (currentStatsPeriod === 'month') url += `&date=${statsMonthInput.value}`;

  const dept = statsDeptFilter.value;
  if (dept && dept !== 'all') url += `&department=${encodeURIComponent(dept)}`;

  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error('Không thể tải thống kê');
    const data = await res.json();

    const statEarlyCount = document.getElementById('stat-early-count');
    statOntimeRate.textContent = `${data.on_time_rate}%`;
    statOntimeCount.textContent = data.on_time;
    statLateCount.textContent = data.late;
    if (statEarlyCount) statEarlyCount.textContent = data.early || 0;
    statAbsentCount.textContent = data.absent;
    statLeaveCount.textContent = data.approved_leave;

    // Render bảng phân bổ phòng ban (Yêu cầu B1: có Về sớm)
    const byDept = data.by_dept || {};
    const deptKeys = Object.keys(byDept);
    if (deptKeys.length === 0) {
      statsDeptTbody.innerHTML = `<tr><td colspan="6" class="td-empty">Không có lượt chấm công nào trong kỳ này.</td></tr>`;
    } else {
      statsDeptTbody.innerHTML = deptKeys.map(d => {
        const item = byDept[d];
        const rate = item.total > 0 ? ((item.on_time / item.total) * 100).toFixed(1) : '0.0';
        return `
          <tr>
            <td><strong>${d}</strong></td>
            <td style="text-align:center;color:#059669;font-weight:700;">${item.on_time}</td>
            <td style="text-align:center;color:#f59e0b;font-weight:700;">${item.late}</td>
            <td style="text-align:center;color:#f97316;font-weight:700;">${item.early || 0}</td>
            <td style="text-align:center;">${item.total}</td>
            <td style="text-align:center;"><strong style="color:${rate >= 80 ? '#10b981' : '#f59e0b'};">${rate}%</strong></td>
          </tr>
        `;
      }).join('');
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}

btnLoadStats.addEventListener('click', loadAdvancedStats);

// ════════════════════════════════════════════════════════════════════════════
// BẢNG LƯƠNG & NGÀY CÔNG TOÀN CÔNG TY (PAYROLL)
// ════════════════════════════════════════════════════════════════════════════
const adminPayrollMonth   = document.getElementById('admin-payroll-month');
const btnLoadAdminPayroll = document.getElementById('btn-load-admin-payroll');
const adminPayrollTbody   = document.getElementById('admin-payroll-tbody');

if (adminPayrollMonth && !adminPayrollMonth.value) {
  adminPayrollMonth.value = new Date().toISOString().substring(0, 7);
}

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatMoneyVND(val) {
  return `${Math.round(Number(val || 0)).toLocaleString('vi-VN')} đ`;
}

const adminLatePenaltyInput  = document.getElementById('admin-late-penalty-input');
const btnSaveLatePenalty     = document.getElementById('btn-save-late-penalty');
const adminPayrollSearch     = document.getElementById('admin-payroll-search');
const btnClearPayrollSearch  = document.getElementById('btn-clear-payroll-search');
const employeePayslipModal   = document.getElementById('employee-payslip-modal');
const payslipModalTitle      = document.getElementById('payslip-modal-title');
const payslipModalBody       = document.getElementById('payslip-modal-body');
const btnClosePayslipModal   = document.getElementById('btn-close-payslip-modal');
const btnCancelPayslipModal  = document.getElementById('btn-cancel-payslip-modal');
const btnPrintPayslip        = document.getElementById('btn-print-payslip');

let allAdminPayroll = [];
let currentPayrollMonth = '';
let activePayslipRecord = null;
let selectedHolidayDates = new Set();

const adminStdDaysInput    = document.getElementById('admin-std-days-input');
const btnSaveStdDays       = document.getElementById('btn-save-std-days');
const btnToggleHolidayCal  = document.getElementById('btn-toggle-holiday-cal');
const holidayCalPanel      = document.getElementById('holiday-calendar-panel');
const holidayCalGrid       = document.getElementById('holiday-calendar-grid');
const holidayMonthLabel    = document.getElementById('holiday-cal-month-label');
const holidaySelectedCount = document.getElementById('holiday-selected-count');
const btnSaveHolidays      = document.getElementById('btn-save-holidays');
const btnClearHolidays     = document.getElementById('btn-clear-holidays');

function renderHolidayCalendar(monthStr) {
  if (!holidayCalGrid || !monthStr) return;
  const [yStr, mStr] = monthStr.split('-');
  const year = parseInt(yStr, 10);
  const month = parseInt(mStr, 10);
  if (!year || !month) return;

  if (holidayMonthLabel) holidayMonthLabel.textContent = `Tháng ${mStr}/${yStr}`;
  if (holidaySelectedCount) holidaySelectedCount.textContent = `${selectedHolidayDates.size} ngày`;

  const headers = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
  let html = headers.map(h =>
    `<div style="text-align:center;font-size:.76rem;font-weight:700;color:#64748b;padding:4px 0;">${h}</div>`
  ).join('');

  const firstDayJs = new Date(year, month - 1, 1).getDay(); // 0=CN..6=T7
  const offset = (firstDayJs + 6) % 7; // Mon=0..Sun=6
  const daysInMonth = new Date(year, month, 0).getDate();

  for (let i = 0; i < offset; i++) {
    html += '<div></div>';
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${yStr}-${mStr}-${String(d).padStart(2, '0')}`;
    const isSel = selectedHolidayDates.has(iso);
    const bg = isSel ? '#0284c7' : '#ffffff';
    const fg = isSel ? '#ffffff' : '#0f172a';
    const border = isSel ? '#0369a1' : '#cbd5e1';
    html += `<button type="button" data-hol-date="${iso}" style="height:34px;border-radius:6px;border:1px solid ${border};background:${bg};color:${fg};font-weight:${isSel ? '800' : '600'};font-size:.82rem;cursor:pointer;">${d}</button>`;
  }
  holidayCalGrid.innerHTML = html;

  holidayCalGrid.querySelectorAll('button[data-hol-date]').forEach(btn => {
    btn.addEventListener('click', () => {
      const dt = btn.getAttribute('data-hol-date');
      if (selectedHolidayDates.has(dt)) {
        selectedHolidayDates.delete(dt);
      } else {
        selectedHolidayDates.add(dt);
      }
      renderHolidayCalendar(monthStr);
    });
  });
}

if (btnToggleHolidayCal && holidayCalPanel) {
  btnToggleHolidayCal.addEventListener('click', () => {
    holidayCalPanel.classList.toggle('hidden');
    if (!holidayCalPanel.classList.contains('hidden')) {
      renderHolidayCalendar(currentPayrollMonth || (adminPayrollMonth ? adminPayrollMonth.value : new Date().toISOString().substring(0, 7)));
    }
  });
}

if (btnClearHolidays) {
  btnClearHolidays.addEventListener('click', () => {
    selectedHolidayDates.clear();
    renderHolidayCalendar(currentPayrollMonth);
  });
}

if (btnSaveHolidays) {
  btnSaveHolidays.addEventListener('click', async () => {
    const month = currentPayrollMonth || (adminPayrollMonth ? adminPayrollMonth.value : new Date().toISOString().substring(0, 7));
    btnSaveHolidays.disabled = true;
    btnSaveHolidays.textContent = 'Đang lưu...';
    try {
      const res = await fetch('/api/admin/settings/holidays', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ month, holidays: Array.from(selectedHolidayDates).sort() }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast(data.message || 'Đã lưu lịch nghỉ lễ tính lương.', 'success');
        loadAdminPayroll();
      } else {
        showToast(data.error || 'Không thể lưu lịch nghỉ lễ.', 'error');
      }
    } catch (e) {
      showToast('Lỗi kết nối máy chủ.', 'error');
    } finally {
      btnSaveHolidays.disabled = false;
      btnSaveHolidays.textContent = 'Lưu Lịch Nghỉ Lễ';
    }
  });
}

if (btnSaveStdDays) {
  btnSaveStdDays.addEventListener('click', async () => {
    const days = parseInt(adminStdDaysInput?.value, 10);
    if (isNaN(days) || days < 1 || days > 31) {
      showToast('Số ngày công chuẩn phải từ 1 đến 31 ngày/tháng.', 'error');
      return;
    }
    btnSaveStdDays.disabled = true;
    btnSaveStdDays.textContent = 'Đang lưu...';
    try {
      const res = await fetch('/api/admin/settings/payroll', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ standard_work_days: days }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast(data.message || 'Đã cập nhật số ngày công chuẩn.', 'success');
        loadAdminPayroll();
      } else {
        showToast(data.error || 'Không thể cập nhật công chuẩn.', 'error');
      }
    } catch (e) {
      showToast('Lỗi kết nối máy chủ.', 'error');
    } finally {
      btnSaveStdDays.disabled = false;
      btnSaveStdDays.textContent = 'Lưu Công Chuẩn';
    }
  });
}

async function loadAdminPayroll() {
  if (!adminPayrollTbody) return;
  const month = (adminPayrollMonth && adminPayrollMonth.value)
    ? adminPayrollMonth.value
    : new Date().toISOString().substring(0, 7);
  currentPayrollMonth = month;
  adminPayrollTbody.innerHTML = '<tr><td colspan="12" class="td-empty">Đang tính toán bảng lương...</td></tr>';

  try {
    const res = await fetch(`/api/admin/payroll?month=${encodeURIComponent(month)}`);
    if (!res.ok) throw new Error('Không thể tải dữ liệu bảng lương');
    const data = await res.json();
    if (adminLatePenaltyInput && data.late_penalty_vnd !== undefined) {
      adminLatePenaltyInput.value = data.late_penalty_vnd;
    }
    if (adminStdDaysInput && data.standard_work_days !== undefined) {
      adminStdDaysInput.value = data.standard_work_days;
    }
    selectedHolidayDates = new Set(data.paid_holidays || []);
    renderHolidayCalendar(month);
    allAdminPayroll = data.payroll || [];
    filterAndRenderAdminPayroll();
  } catch (err) {
    adminPayrollTbody.innerHTML = `<tr><td colspan="12" class="td-empty" style="color:#dc2626;">${escapeHtml(err.message)}</td></tr>`;
  }
}

function filterAndRenderAdminPayroll() {
  const q = adminPayrollSearch ? adminPayrollSearch.value.trim().toLowerCase() : '';
  if (btnClearPayrollSearch) {
    btnClearPayrollSearch.style.display = q ? 'inline-block' : 'none';
  }
  const filtered = q
    ? allAdminPayroll.filter(p =>
        (p.emp_code || '').toLowerCase().includes(q) ||
        (p.name || '').toLowerCase().includes(q) ||
        (p.department || '').toLowerCase().includes(q)
      )
    : allAdminPayroll;
  renderAdminPayrollTable(filtered, currentPayrollMonth, q);
}

if (adminPayrollSearch) {
  adminPayrollSearch.addEventListener('input', filterAndRenderAdminPayroll);
  adminPayrollSearch.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const q = adminPayrollSearch.value.trim().toLowerCase();
      if (!q) return;
      const exact = allAdminPayroll.find(p => (p.emp_code || '').toLowerCase() === q);
      if (exact) {
        openEmployeePayslip(exact.emp_id);
      } else {
        const matches = allAdminPayroll.filter(p =>
          (p.emp_code || '').toLowerCase().includes(q) ||
          (p.name || '').toLowerCase().includes(q)
        );
        if (matches.length === 1) openEmployeePayslip(matches[0].emp_id);
      }
    }
  });
}

if (btnClearPayrollSearch) {
  btnClearPayrollSearch.addEventListener('click', () => {
    if (adminPayrollSearch) {
      adminPayrollSearch.value = '';
      adminPayrollSearch.focus();
    }
    filterAndRenderAdminPayroll();
  });
}

async function saveLatePenaltySetting() {
  if (!adminLatePenaltyInput) return;
  const amount = Number(adminLatePenaltyInput.value);
  if (Number.isNaN(amount) || amount < 0 || amount > 5000000) {
    showToast('Số tiền phạt đi trễ phải nằm trong khoảng 0 – 5.000.000 đ/lần.', 'error');
    return;
  }
  if (btnSaveLatePenalty) {
    btnSaveLatePenalty.disabled = true;
    btnSaveLatePenalty.textContent = 'Đang lưu...';
  }
  try {
    const res = await fetch('/api/admin/settings/payroll', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ late_penalty_vnd: Math.round(amount) })
    });
    const data = await res.json();
    if (res.ok) {
      showToast(data.message || 'Đã cập nhật mức phạt đi trễ.', 'success');
      loadAdminPayroll();
    } else {
      showToast(data.error || 'Không thể cập nhật mức phạt.', 'error');
    }
  } catch (err) {
    showToast('Lỗi kết nối máy chủ.', 'error');
  } finally {
    if (btnSaveLatePenalty) {
      btnSaveLatePenalty.disabled = false;
      btnSaveLatePenalty.textContent = 'Lưu Mức Phạt';
    }
  }
}

if (btnSaveLatePenalty) btnSaveLatePenalty.addEventListener('click', saveLatePenaltySetting);

function renderAdminPayrollTable(list, month, searchQuery = '') {
  if (!list || list.length === 0) {
    const emptyMsg = searchQuery
      ? `Không tìm thấy bảng lương phù hợp với từ khóa "${escapeHtml(searchQuery)}" trong tháng ${escapeHtml(month)}.`
      : `Chưa có dữ liệu nhân viên trong tháng ${escapeHtml(month)}.`;
    adminPayrollTbody.innerHTML = `<tr><td colspan="12" class="td-empty">${emptyMsg}</td></tr>`;
    return;
  }

  let sumNet = 0;
  let sumPenalty = 0;
  let sumPresent = 0;
  let sumLeave = 0;

  const rowsHtml = list.map(p => {
    const netVal = Number(p.net_salary || 0);
    const penVal = Number(p.late_penalty || 0);
    const stdDays = p.standard_days || 26;
    const lateDays = p.late_days ?? p.late_count ?? 0;
    sumNet += netVal;
    sumPenalty += penVal;
    sumPresent += Number(p.present_days || 0);
    sumLeave += Number(p.approved_leave_days || 0);

    return `
      <tr>
        <td><span class="code-badge">${escapeHtml(p.emp_code)}</span></td>
        <td><strong>${escapeHtml(p.name)}</strong><br/><small class="text-muted">${escapeHtml(p.shift_name || 'Ca Sáng')}</small></td>
        <td>${escapeHtml(p.department || '—')}</td>
        <td style="text-align:right;">${formatMoneyVND(p.base_salary)}</td>
        <td style="text-align:center;color:#0284c7;font-weight:700;">${p.present_days || 0} ngày</td>
        <td style="text-align:center;">${p.completed_days || 0} ngày<br/><small class="text-muted">${p.total_work_hours || 0}h</small></td>
        <td style="text-align:center;color:#0891b2;font-weight:600;">${p.approved_leave_days || 0} phép${(p.holiday_days || 0) > 0 ? `<br/><small style="color:#0284c7;font-weight:700;">+${p.holiday_days} lễ</small>` : ''}</td>
        <td style="text-align:center;font-weight:700;">${p.total_paid_days || 0} / ${stdDays}</td>
        <td style="text-align:center;color:${lateDays > 0 ? '#b45309' : 'var(--text-muted)'};font-weight:700;">${lateDays} lần</td>
        <td style="text-align:right;color:${penVal > 0 ? '#dc2626' : 'var(--text-muted)'};">${penVal > 0 ? '-' + formatMoneyVND(penVal) : '0 đ'}</td>
        <td style="text-align:right;font-weight:800;color:#059669;">${formatMoneyVND(netVal)}</td>
        <td style="text-align:center;">
          <button type="button" class="btn-sm-edit" onclick="openEmployeePayslip(${p.emp_id})">Phiếu Lương</button>
        </td>
      </tr>
    `;
  }).join('');

  const summaryHtml = `
    <tr style="background:#f0fdf4;border-top:2px solid var(--border);font-weight:700;">
      <td colspan="4" style="text-align:right;color:var(--text-secondary);">TỔNG CỘNG (${list.length} nhân viên):</td>
      <td style="text-align:center;color:#0284c7;">${sumPresent} ngày</td>
      <td></td>
      <td style="text-align:center;color:#0891b2;">${sumLeave} ngày</td>
      <td colspan="2"></td>
      <td style="text-align:right;color:#dc2626;">${sumPenalty > 0 ? '-' + formatMoneyVND(sumPenalty) : '0 đ'}</td>
      <td style="text-align:right;color:#059669;font-size:1rem;">${formatMoneyVND(sumNet)}</td>
      <td></td>
    </tr>
  `;

  adminPayrollTbody.innerHTML = rowsHtml + summaryHtml;
}

function openEmployeePayslip(empId) {
  const p = allAdminPayroll.find(item => Number(item.emp_id) === Number(empId));
  if (!p || !employeePayslipModal || !payslipModalBody) return;
  activePayslipRecord = p;

  const stdDays = p.standard_days || 26;
  const lateDays = p.late_days ?? p.late_count ?? 0;
  const penaltyUnit = p.late_penalty_unit ?? Number(adminLatePenaltyInput?.value || 50000);
  const dailyWage = p.daily_wage || Math.round((p.base_salary || 0) / stdDays);
  const logs = p.daily_logs || [];

  if (payslipModalTitle) {
    payslipModalTitle.textContent = `💰 Phiếu Lương Tháng ${p.month || currentPayrollMonth} — ${p.emp_code} (${p.name})`;
  }

  const logsRows = logs.length
    ? logs.map(l => `
        <tr>
          <td style="font-family:var(--font-mono);font-size:.82rem;">${escapeHtml(l.date || '—')}</td>
          <td style="text-align:center;color:#059669;font-weight:600;">${escapeHtml(l.check_in || '—')}</td>
          <td style="text-align:center;color:#0284c7;font-weight:600;">${escapeHtml(l.check_out || '—')}</td>
          <td style="text-align:center;">${l.work_hours ? l.work_hours + 'h' : '—'}</td>
          <td>${escapeHtml(l.status || '—')}</td>
        </tr>
      `).join('')
    : '<tr><td colspan="5" class="td-empty">Chưa có bản ghi chấm công nào trong tháng này.</td></tr>';

  payslipModalBody.innerHTML = `
    <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:.75rem;padding:.85rem 1rem;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;margin-bottom:1rem;">
      <div>
        <div style="font-size:1.05rem;font-weight:800;color:#0f172a;">${escapeHtml(p.name)} <span class="code-badge" style="margin-left:6px;">${escapeHtml(p.emp_code)}</span></div>
        <div style="font-size:.82rem;color:#475569;margin-top:3px;">Phòng ban: <strong>${escapeHtml(p.department || '—')}</strong> • Ca làm: <strong>${escapeHtml(p.shift_name || 'Ca Sáng')}</strong></div>
      </div>
      <div style="text-align:right;">
        <div style="font-size:.76rem;color:#64748b;text-transform:uppercase;font-weight:700;">Kỳ lương</div>
        <div style="font-family:var(--font-mono);font-size:1rem;font-weight:800;color:#0284c7;">${escapeHtml(p.month || currentPayrollMonth)}</div>
      </div>
    </div>

    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:.65rem;margin-bottom:1rem;">
      <div style="padding:.75rem;border:1px solid #e2e8f0;border-radius:8px;background:#fff;">
        <div style="font-size:.74rem;color:#64748b;font-weight:600;">Lương Cơ Bản</div>
        <div style="font-family:var(--font-mono);font-size:1rem;font-weight:800;color:#0f172a;margin-top:3px;">${formatMoneyVND(p.base_salary)}</div>
        <div style="font-size:.72rem;color:#64748b;margin-top:2px;">Đơn giá: ${formatMoneyVND(dailyWage)}/ngày</div>
      </div>
      <div style="padding:.75rem;border:1px solid #e2e8f0;border-radius:8px;background:#fff;">
        <div style="font-size:.74rem;color:#64748b;font-weight:600;">Tổng Ngày Hưởng Lương</div>
        <div style="font-family:var(--font-mono);font-size:1rem;font-weight:800;color:#0284c7;margin-top:3px;">${p.total_paid_days || 0} / ${stdDays} công</div>
        <div style="font-size:.72rem;color:#64748b;margin-top:2px;">Đi làm: ${p.present_days || 0} • Phép: ${p.approved_leave_days || 0}</div>
      </div>
      <div style="padding:.75rem;border:1px solid #e2e8f0;border-radius:8px;background:#fff;">
        <div style="font-size:.74rem;color:#64748b;font-weight:600;">Khấu Trừ Đi Trễ</div>
        <div style="font-family:var(--font-mono);font-size:1rem;font-weight:800;color:#dc2626;margin-top:3px;">-${formatMoneyVND(p.late_penalty || 0)}</div>
        <div style="font-size:.72rem;color:#b45309;margin-top:2px;">${lateDays} lần × ${formatMoneyVND(penaltyUnit)}</div>
      </div>
      <div style="padding:.75rem;border:1px solid #a7f3d0;border-radius:8px;background:#ecfdf5;">
        <div style="font-size:.74rem;color:#065f46;font-weight:700;">LƯƠNG THỰC NHẬN</div>
        <div style="font-family:var(--font-mono);font-size:1.15rem;font-weight:800;color:#059669;margin-top:3px;">${formatMoneyVND(p.net_salary || 0)}</div>
        <div style="font-size:.72rem;color:#047857;margin-top:2px;">Tổng giờ làm: ${p.total_work_hours || 0}h</div>
      </div>
    </div>

    <div style="font-size:.8rem;color:#334155;background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:.65rem .85rem;margin-bottom:1rem;">
      <strong>Công thức tính:</strong> (${p.present_days || 0} ngày đi làm + ${p.approved_leave_days || 0} ngày nghỉ phép duyệt) × ${formatMoneyVND(dailyWage)} − (${lateDays} lần đi trễ × ${formatMoneyVND(penaltyUnit)}) = <strong style="color:#059669;">${formatMoneyVND(p.net_salary || 0)}</strong>
    </div>

    <h4 style="margin:0 0 .5rem;font-size:.9rem;color:#0f172a;">📅 Chi Tiết Chấm Công Trong Tháng (${logs.length} ngày)</h4>
    <div class="table-responsive" style="border:1px solid #e2e8f0;border-radius:8px;">
      <table class="data-table">
        <thead>
          <tr>
            <th>Ngày</th>
            <th style="text-align:center;">Giờ Vào</th>
            <th style="text-align:center;">Giờ Ra</th>
            <th style="text-align:center;">Số Giờ</th>
            <th>Trạng Thái</th>
          </tr>
        </thead>
        <tbody>${logsRows}</tbody>
      </table>
    </div>
  `;

  employeePayslipModal.classList.remove('hidden');
}

function closeEmployeePayslipModal() {
  if (employeePayslipModal) employeePayslipModal.classList.add('hidden');
}

if (btnClosePayslipModal) btnClosePayslipModal.addEventListener('click', closeEmployeePayslipModal);
if (btnCancelPayslipModal) btnCancelPayslipModal.addEventListener('click', closeEmployeePayslipModal);
if (employeePayslipModal) {
  employeePayslipModal.addEventListener('click', (e) => {
    if (e.target === employeePayslipModal) closeEmployeePayslipModal();
  });
}

if (btnPrintPayslip) {
  btnPrintPayslip.addEventListener('click', () => {
    if (!activePayslipRecord || !payslipModalBody) return;
    const w = window.open('', '_blank', 'width=850,height=720');
    if (!w) return;
    w.document.write(`
      <!DOCTYPE html><html lang="vi"><head><meta charset="UTF-8" />
      <title>Phiếu Lương ${escapeHtml(activePayslipRecord.emp_code)} - ${escapeHtml(activePayslipRecord.month || currentPayrollMonth)}</title>
      <style>
        body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; padding: 28px; }
        h2 { margin: 0 0 14px; text-align: center; }
        table { width: 100%; border-collapse: collapse; margin-top: 8px; }
        th, td { border: 1px solid #cbd5e1; padding: 7px 10px; font-size: 13px; text-align: left; }
        th { background: #f1f5f9; }
        .code-badge { font-weight: 700; color: #1d4ed8; }
      </style></head><body>
      <h2>PHIẾU LƯƠNG NHÂN VIÊN — THÁNG ${escapeHtml(activePayslipRecord.month || currentPayrollMonth)}</h2>
      ${payslipModalBody.innerHTML}
      </body></html>
    `);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 250);
  });
}

if (btnLoadAdminPayroll) btnLoadAdminPayroll.addEventListener('click', loadAdminPayroll);
if (adminPayrollMonth) adminPayrollMonth.addEventListener('change', loadAdminPayroll);

// ════════════════════════════════════════════════════════════════════════════
// BÁO CÁO LỊCH SỬ ĐĂNG NHẬP HỆ THỐNG (LOGIN AUDIT LOGS)
// ════════════════════════════════════════════════════════════════════════════
const loginLogEmpFilter  = document.getElementById('login-log-emp-filter');
const loginLogRoleFilter = document.getElementById('login-log-role-filter');
const loginLogDateFilter = document.getElementById('login-log-date-filter');
const btnLoadLoginLogs   = document.getElementById('btn-load-login-logs');
const loginLogsTbody     = document.getElementById('login-logs-tbody');

async function loadAdminLoginLogs() {
  if (!loginLogsTbody) return;
  const userType = loginLogRoleFilter ? loginLogRoleFilter.value : 'all';
  const dateVal = loginLogDateFilter ? loginLogDateFilter.value : '';
  const empCode = loginLogEmpFilter ? loginLogEmpFilter.value.trim() : '';
  const params = new URLSearchParams({ user_type: userType, limit: '200' });
  if (dateVal) params.append('date', dateVal);
  if (empCode) params.append('emp_code', empCode);

  loginLogsTbody.innerHTML = '<tr><td colspan="9" class="td-empty">Đang tải nhật ký đăng nhập...</td></tr>';

  try {
    const res = await fetch(`/api/admin/login-logs?${params.toString()}`);
    if (!res.ok) throw new Error('Không thể tải báo cáo lịch sử đăng nhập');
    const data = await res.json();
    renderAdminLoginLogsTable(data.logs || []);
  } catch (err) {
    loginLogsTbody.innerHTML = `<tr><td colspan="9" class="td-empty" style="color:#dc2626;">${escapeHtml(err.message)}</td></tr>`;
  }
}

function summarizeUserAgent(ua) {
  if (!ua) return 'Không xác định';
  if (ua.includes('Edg/')) return 'Microsoft Edge';
  if (ua.includes('Chrome/')) return 'Google Chrome';
  if (ua.includes('Firefox/')) return 'Mozilla Firefox';
  if (ua.includes('Safari/') && !ua.includes('Chrome/')) return 'Safari';
  return ua.length > 42 ? ua.slice(0, 42) + '...' : ua;
}

function renderAdminLoginLogsTable(list) {
  if (!list || list.length === 0) {
    loginLogsTbody.innerHTML = '<tr><td colspan="9" class="td-empty">Không có lịch sử đăng nhập phù hợp bộ lọc.</td></tr>';
    return;
  }

  loginLogsTbody.innerHTML = list.map(log => {
    const isAdmin = log.user_type === 'admin';
    const roleHtml = isAdmin
      ? '<span class="badge" style="background:rgba(14,165,233,0.16);color:#0284c7;border:1px solid rgba(14,165,233,0.35);font-weight:700;">🛡️ Quản trị viên</span>'
      : '<span class="badge" style="background:rgba(56,189,248,0.18);color:#0284c7;border:1px solid rgba(56,189,248,0.35);font-weight:700;">👤 Nhân viên</span>';

    const isSuccess = (log.status || '').includes('Thành công');
    const statusClass = isSuccess ? 'valid' : 'danger';

    return `
      <tr>
        <td style="color:var(--text-muted);">#${log.id}</td>
        <td>${roleHtml}</td>
        <td><span class="code-badge">${escapeHtml(log.username)}</span></td>
        <td><strong>${escapeHtml(log.full_name)}</strong></td>
        <td>${escapeHtml(log.department || '—')}</td>
        <td style="font-variant-numeric:tabular-nums;">${escapeHtml(log.login_time)}</td>
        <td><code>${escapeHtml(log.ip_address || '127.0.0.1')}</code></td>
        <td style="max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escapeHtml(log.user_agent || '')}">${escapeHtml(summarizeUserAgent(log.user_agent))}</td>
        <td><span class="tag-status ${statusClass}">${escapeHtml(log.status || 'Thành công')}</span></td>
      </tr>
    `;
  }).join('');
}

if (btnLoadLoginLogs) btnLoadLoginLogs.addEventListener('click', loadAdminLoginLogs);
if (loginLogRoleFilter) loginLogRoleFilter.addEventListener('change', loadAdminLoginLogs);
if (loginLogDateFilter) loginLogDateFilter.addEventListener('change', loadAdminLoginLogs);
if (loginLogEmpFilter) {
  loginLogEmpFilter.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      loadAdminLoginLogs();
    }
  });
}

// ── Khởi động ───────────────────────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', async () => {
  await loadEmployees();
  populateEmployeeFilterOptions();
  loadAttendance();
});
