# Dockerfile cho Website Chấm công Khuôn mặt & Quản trị Nhân sự (CPU-ready, gọn nhẹ)
FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

# Thư viện hệ thống tối thiểu cho OpenCV headless & Pillow
RUN apt-get update && apt-get install -y --no-install-recommends \
    libglib2.0-0 \
    libgomp1 \
    && rm -rf /var/lib/apt/lists/*

# 1. Cài PyTorch & Torchvision bản CPU (nhẹ hơn bản CUDA ~4 GB)
RUN pip install --no-cache-dir \
    torch torchvision \
    --index-url https://download.pytorch.org/whl/cpu

# 2. Cài các thư viện runtime của ứng dụng Web + OpenCV headless
COPY requirements-docker.txt .
RUN pip install --no-cache-dir -r requirements-docker.txt \
    && pip install --no-cache-dir --no-deps facenet-pytorch

# 3. Copy mã nguồn, mô hình và dữ liệu vận hành (đã lọc qua .dockerignore)
COPY app.py database.py ./
COPY src/ ./src/
COPY static/ ./static/
COPY templates/ ./templates/
COPY models/best_model.pth ./models/best_model.pth
COPY external/InsightFace_Pytorch/ ./external/InsightFace_Pytorch/
COPY data/ ./data/

# Đảm bảo tồn tại thư mục dữ liệu runtime
RUN mkdir -p /app/data/face_db /app/data/avatars

EXPOSE 5000

CMD ["python", "app.py"]
