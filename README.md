# GestureCanvas MVP

Ứng dụng web gọn nhẹ nhận diện cử chỉ tay bằng **MediaPipe Hand Landmarker** trực tiếp trên trình duyệt và kích hoạt hiệu ứng trực quan 60fps trên **HTML5 Canvas 2D**. Hỗ trợ dùng webcam máy tính hoặc chiếu camera điện thoại qua **WebRTC P2P** bằng mã QR.

## Chạy trên máy local (2 lệnh)

```bash
npm install
npm run dev
```

Mở trình duyệt tại `http://localhost:5173`. Server signaling WebSocket (`/ws`) đã được tích hợp sẵn vào Vite dev server (và có thể chạy riêng bằng `node server.js`).

## 4 cử chỉ cố định

- **Xòe tay (Open Palm):** Hạt sáng tỏa ra xung quanh lòng bàn tay.
- **Nắm tay (Fist):** Hút toàn bộ hạt về tâm bàn tay.
- **Giơ 1 ngón trỏ (Pointing Up):** Vẽ vệt sáng neon đi theo đầu ngón trỏ.
- **Chữ V (Victory - 2 ngón):** Bắn các vòng tròn sóng xung kích nhiều màu.

## Lưu ý HTTPS khi mở camera trên điện thoại

Trình duyệt điện thoại (iOS Safari / Android Chrome) chỉ cho phép truy cập camera (`getUserMedia`) khi mở qua **HTTPS** (trừ `localhost`).

Khi test bằng điện thoại thật:
- Cách nhanh nhất: tạo tunnel HTTPS tạm tới cổng `5173` bằng **Cloudflare Tunnel** hoặc **ngrok**:
  ```bash
  cloudflared tunnel --url http://localhost:5173
  ```
  Sau đó mở URL `https://...` đó trên máy tính rồi bấm **Kết nối điện thoại** để quét mã QR.
- Hoặc bật HTTPS local trong Vite bằng `@vitejs/plugin-basic-ssl`.

## Cấu trúc thư mục

```text
gesture-canvas/
├── server.js          # WebSocket signaling server (tích hợp trong Vite hoặc chạy độc lập)
├── src/
│   ├── main.tsx       # Route `/` (Stage) và `/phone` (Sender)
│   ├── App.tsx        # Màn hình chính (Canvas, badge cử chỉ, nút webcam/QR)
│   ├── PhonePage.tsx  # Trang điện thoại (Bắt đầu Camera, đổi cam trước/sau, trạng thái)
│   ├── handTracker.ts # MediaPipe Hand Landmarker + phân loại 4 cử chỉ + vẽ khung xương
│   ├── effects.ts     # Engine hiệu ứng HTML5 Canvas 2D
│   └── webrtc.ts      # Kết nối WebRTC P2P + WebSocket signaling client
└── README.md
```
