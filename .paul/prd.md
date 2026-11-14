# PRD V4: Reckitt Digital Loyalty & Trade Ecosystem (Greenfield)

## Thông tin tài liệu

| Mục | Nội dung |
|-----|----------|
| Phiên bản | 4.0 (Draft for review) |
| Ngày cập nhật | 2026-11-14 |
| Trạng thái | Chờ review của Trade Marketing, Finance, IT, Legal |
| Tài liệu gốc | `prd-v3-original.md` (PRD V3) |
| Người soạn | [Điền tên PM] |
| Người duyệt | [Head of Trade Marketing], [Finance Controller], [Reckitt IT Lead], [Legal & Compliance] |

### Change Log

| Phiên bản | Ngày | Thay đổi chính |
|-----------|------|----------------|
| 3.0 | (không rõ) | Bản gốc: kiến trúc, 6 phân hệ, RBAC, effort 463 man-days, lộ trình 14 tuần |
| 4.0 | 2026-11-14 | Bổ sung Problem Statement, Personas, Success Metrics nghiệp vụ, User Stories có Acceptance Criteria, Out of Scope, Rủi ro, Câu hỏi mở. Sửa các mâu thuẫn kỹ thuật (timeout đổi quà, thứ tự Rule Engine, khóa điểm tạm giữ, idempotency hash, cách tính trả hàng combo/bậc thang). Bổ sung phân hệ Onboarding Nhà bán lẻ, Hạng hội viên, Master Data, Tuân thủ pháp lý Việt Nam |

### Quy ước đánh dấu

- **[Giả định A-xx]**: điều hợp lý nhưng chưa được xác nhận. Tổng hợp tại mục 12.
- **[Câu hỏi mở Q-xx]**: chưa biết, cần quyết định hoặc khảo sát. Tổng hợp tại mục 11.
- **[Thay đổi so với V3]**: điểm V4 sửa hoặc khác bản V3, kèm lý do.
- Mức ưu tiên yêu cầu: **P0** (bắt buộc cho Go-live), **P1** (cần có trong 14 tuần), **P2** (có thể dời sang giai đoạn sau).

### Mục lục

1. Tóm tắt điều hành
2. Bài toán (Problem Statement)
3. Người dùng mục tiêu & Personas
4. Bối cảnh chiến lược
5. Tổng quan giải pháp & Kiến trúc
6. Chỉ số thành công
7. Yêu cầu chức năng theo phân hệ (User Stories & Acceptance Criteria)
8. Yêu cầu phi chức năng, Bảo mật & Tuân thủ
9. Ngoài phạm vi
10. Phụ thuộc, Rủi ro, Nguồn lực & Lộ trình
11. Câu hỏi mở
12. Tự đánh giá PRD
13. Phụ lục: Thuật ngữ, Mô hình dữ liệu, Ma trận RBAC

---

## 1. Tóm tắt điều hành

Reckitt Việt Nam xây mới (Greenfield) một nền tảng tự chủ công nghệ gồm 6 phân hệ: Quản trị chiến dịch thương mại (TMA), Tự động hóa bán hàng đi tuyến (SFA), Cổng tiếp nhận hóa đơn ERP Nhà phân phối, Core Loyalty Engine với Sổ cái điểm bất biến, Đổi quà đa kênh, và Ứng dụng cho Nhà bán lẻ / Web Admin. Nền tảng phục vụ hơn **30.000 Nhà bán lẻ** thuộc hai kênh **HEC** (nhà thuốc, phòng khám, đại lý sỉ y tế) và **CG** (tạp hóa GT, cửa hàng tiện lợi MT).

Mục tiêu: thay thế việc chạy chương trình khuyến mãi thủ công, phân tán theo từng Nhà phân phối bằng một luồng khép kín: **Trade Marketing cấu hình scheme → hóa đơn NPP tự động tính điểm D-1 → Nhà bán lẻ đổi quà thời gian thực → Finance đối soát trên một sổ cái duy nhất, không sai lệch.**

Kết quả kỳ vọng (chi tiết mục 6): tăng độ phủ chương trình, rút thời gian trả thưởng từ hàng tuần xuống D+1, kiểm soát ngân sách theo thời gian thực, và 0 sai lệch điểm khi đối soát.

Ngân sách: **463 man-days**, **12 nhân sự**, **14 tuần (7 sprint)**.

---

## 2. Bài toán (Problem Statement)

### 2.1 Ai gặp vấn đề?

| Nhóm | Vấn đề hiện tại |
|------|-----------------|
| Trade Marketing Reckitt | Thiết kế scheme trên Excel, gửi NPP qua email; không biết ngân sách đã tiêu bao nhiêu cho tới khi NPP gửi báo cáo cuối kỳ **[Giả định A-01]** |
| Finance Reckitt | Đối soát thưởng thủ công giữa nhiều NPP, nhiều định dạng; rủi ro chi trùng hoặc chi sai |
| Nhà bán lẻ (HEC & CG) | Không biết mình đã tích được bao nhiêu, nhận thưởng chậm, không tin tưởng vào cách tính |
| Sales Rep | Không có dữ liệu điểm và mốc thưởng tại điểm bán để tư vấn nâng giá trị đơn |
| NPP | Phải tự tính và trả thưởng hộ Reckitt, tốn nhân lực, dễ tranh chấp |

### 2.2 Vấn đề là gì?

Dữ liệu bán hàng (hóa đơn NPP), cấu hình khuyến mãi (Trade Marketing) và trả thưởng (NPP, đối tác voucher) nằm ở các hệ thống và file rời rạc. Không có một nguồn sự thật duy nhất cho câu hỏi: *"Nhà bán lẻ X được bao nhiêu điểm, từ hóa đơn nào, theo scheme nào, đã đổi gì, còn lại bao nhiêu?"*

### 2.3 Vì sao đau?

- **Tài chính:** chi thưởng không kiểm soát theo thời gian thực; chỉ phát hiện vượt ngân sách sau khi đã chi.
- **Gian lận và sai sót:** nạp trùng hóa đơn, hàng trả lại vẫn giữ điểm, không có audit trail.
- **Tăng trưởng:** Nhà bán lẻ không thấy tiến độ mốc thưởng nên chương trình không thay đổi được hành vi mua.
- **Vận hành:** NPP và Sales Rep mất thời gian vào tính toán thay vì bán hàng.

### 2.4 Bằng chứng

PRD V3 chưa có dữ liệu bằng chứng. Cần bổ sung trước khi trình duyệt:

- **[Câu hỏi mở Q-01]** Số liệu hiện trạng: ngân sách trade promotion năm trước, tỷ lệ vượt ngân sách, số vụ tranh chấp thưởng, thời gian trả thưởng trung bình.
- **[Câu hỏi mở Q-02]** Phỏng vấn tối thiểu 5 chủ nhà thuốc, 5 chủ tạp hóa, 3 NPP, 3 Sales Rep để xác nhận các nỗi đau ở mục 2.1.
- **[Câu hỏi mở Q-03]** Hiện có chương trình loyalty nào đang chạy (kể cả do bên thứ ba vận hành) cần chuyển đổi dữ liệu và số dư điểm sang hệ thống mới không?

---

## 3. Người dùng mục tiêu & Personas

### 3.1 Personas chính

| Persona | Mô tả | Mục tiêu | Nỗi đau | Kênh sử dụng |
|---------|-------|----------|---------|--------------|
| **P1. Chủ nhà thuốc HEC** | Dược sĩ chủ nhà thuốc tư nhân, 35-55 tuổi, dùng smartphone thành thạo vừa phải | Tối ưu lợi nhuận, cập nhật kiến thức chuyên môn (chứng chỉ đào tạo liên tục) | Thưởng chậm, khó tra cứu, ít ưu đãi phù hợp nghề | Retailer App |
| **P2. Chủ tạp hóa GT** | Chủ tiệm gia đình, mức độ số hóa thấp, có thể dùng chung điện thoại với người thân | Quà thiết thực (hàng, voucher), thao tác đơn giản | Ngại cài app, quên mật khẩu, nghi ngờ cách tính | Retailer App, hỗ trợ qua Sales Rep |
| **P3. Sales Rep** | Nhân viên Reckitt hoặc NPP, 25-40 tuổi, thăm 20-40 điểm bán/ngày **[Giả định A-02]** | Đạt KPI doanh số và độ phủ | Không có dữ liệu loyalty tại điểm bán, sóng yếu ở vùng ven | Sales Rep App |
| **P4. Trade Marketing Executive (Maker)** | Thiết kế và vận hành scheme | Ra scheme nhanh, đo được hiệu quả | Excel thủ công, phụ thuộc NPP báo cáo | Web Admin |
| **P5. Trade Marketing Manager / Finance (Checker)** | Duyệt scheme, kiểm soát ngân sách, đối soát | Không vượt ngân sách, số liệu khớp 100% | Không thấy chi tiêu thời gian thực | Web Admin |
| **P6. NPP Admin** | Kế toán hoặc quản lý kho của NPP | Nạp hóa đơn đúng hạn, ít việc tay | Mỗi hãng một định dạng, phải trả thưởng hộ | Web Admin (NPP Portal), SFTP/API |

### 3.2 Personas phụ

- **Reckitt IT / Super Admin:** cấu hình kết nối, giám sát hệ thống.
- **Customer Support (CSKH):** xử lý khiếu nại điểm, khóa/mở tài khoản. **[Thay đổi so với V3]** V3 không có vai trò này, nhưng 30.000 điểm bán chắc chắn phát sinh khiếu nại.
- **Kiểm toán nội bộ / bên ngoài:** chỉ đọc Audit Log và báo cáo đối soát.

### 3.3 Jobs-to-be-Done

- *Khi tôi nhập hàng từ NPP, tôi muốn thấy ngay điểm mình được cộng và còn thiếu bao nhiêu để lên mốc, để quyết định nhập thêm hay không.* (P1, P2)
- *Khi tôi tới một điểm bán, tôi muốn biết họ còn thiếu gì để đạt mốc thưởng, để tư vấn đơn hàng có lý do thuyết phục.* (P3)
- *Khi tôi ra một scheme mới, tôi muốn biết nó có chồng chéo scheme khác và sẽ tiêu bao nhiêu ngân sách, để duyệt mà không sợ vượt.* (P4, P5)

---

## 4. Bối cảnh chiến lược

### 4.1 Mục tiêu kinh doanh

- **[Câu hỏi mở Q-04]** Liên kết dự án với OKR cụ thể của Reckitt Việt Nam (ví dụ: tăng trưởng sell-in kênh HEC, mở rộng độ phủ GT, giảm chi phí trade spend trên doanh thu).
- Tự chủ công nghệ và dữ liệu: dữ liệu giao dịch cấp điểm bán thuộc về Reckitt, không phụ thuộc nền tảng loyalty bên thứ ba.

### 4.2 Vì sao Greenfield và vì sao bây giờ?

- Cần một sổ cái tài chính có kiểm soát (maker-checker, audit, idempotent) mà các giải pháp rời rạc hiện tại không đáp ứng.
- **[Câu hỏi mở Q-05]** Đã đánh giá phương án mua (SaaS loyalty/DMS có sẵn) so với xây mới chưa? PRD nên ghi lại lý do chọn xây mới (chi phí 3 năm, quyền sở hữu dữ liệu, mức độ tùy biến).
- **[Câu hỏi mở Q-06]** V3 gọi phân hệ SFA là "Newspage SFA". Nếu Newspage là tên một sản phẩm SFA/DMS thương mại có sẵn thì mâu thuẫn với định hướng Greenfield. Cần xác nhận: xây mới hoàn toàn, hay tích hợp Newspage?

### 4.3 Bối cảnh cạnh tranh

- **[Câu hỏi mở Q-07]** Các hãng FMCG/dược phẩm khác đang chạy chương trình loyalty cho nhà thuốc và tạp hóa tại Việt Nam với mức thưởng thế nào? Cần để định giá điểm (mục 7.4.5) cho cạnh tranh.

---

## 5. Tổng quan giải pháp & Kiến trúc

### 5.1 Mô tả giải pháp

Một nền tảng duy nhất, nơi:

1. **Trade Marketing** tạo chiến dịch và quy tắc tính điểm trên Web Admin, qua duyệt 2 bước, hệ thống tự cảnh báo xung đột và kiểm soát ngân sách.
2. **NPP** đẩy hóa đơn bán và hóa đơn trả hàng D-1 qua SFTP hoặc API; hệ thống chuẩn hóa, kiểm tra và tính điểm trước 06:00 sáng.
3. **Core Loyalty Engine** ghi mọi biến động điểm vào một sổ cái chỉ ghi thêm, không thể cộng trùng.
4. **Nhà bán lẻ** xem điểm, lịch sử theo từng hóa đơn và đổi quà (E-voucher UrBox/Got It, sản phẩm vật lý giao qua NPP, ưu đãi phi vật lý) trên app.
5. **Sales Rep** đi tuyến, check-in GPS, đặt hàng và tư vấn dựa trên tiến độ mốc thưởng của từng điểm bán.

### 5.2 Kiến trúc phân tầng

Kiến trúc **Modular Monolith** (một codebase NestJS chia module theo domain, ranh giới rõ, sẵn sàng tách Microservices khi cần).

**[Thay đổi so với V3]** V3 vừa chọn Modular Monolith vừa nói "HPA tầng Microservices". V4 thống nhất: triển khai thành **các deployment tách theo vai trò từ cùng một codebase** (API, Batch Worker, Redemption Worker, Notification Worker), mỗi deployment scale độc lập bằng HPA. Không tách database theo service trong giai đoạn này.

| Tầng | Thành phần | Ghi chú |
|------|-----------|---------|
| UI | Retailer App (Flutter, iOS/Android); Sales Rep App (Flutter, offline-first); Web Admin & NPP Portal (Next.js + Tailwind) | |
| Gateway | API Gateway: JWT (người dùng), OAuth 2.0 Client Credentials (hệ thống), WAF, TLS 1.3, Rate limiting, Traffic log | |
| Core Business | Module TMA, SFA, ERP Integration Hub, Loyalty Engine & Ledger, Redemption, Identity & Master Data, Notification, Reporting | Module Identity & Master Data và Notification là **mới ở V4** |
| Async | BullMQ trên Redis: nạp hóa đơn D-1, retry đổi quà, push notification, tổng hợp báo cáo | |
| Data | PostgreSQL 16 HA (master data, ledger, holds); Redis 7 (cache, rate limit, lock phụ trợ, session); S3-compatible (ảnh POSM, tài liệu, file D-1 gốc) ; Read replica cho báo cáo | Read replica cho báo cáo là **mới ở V4**, tránh báo cáo nặng làm chậm giao dịch |

### 5.3 Các luồng dữ liệu cốt lõi

**Luồng 1: Đồng bộ scheme**
```
[Trade Mkt Maker] → (Scheme Builder) → [Checker duyệt] → (Phiên bản scheme bất biến lưu PostgreSQL)
  → (Publish event) → [Loyalty Engine nạp cache Redis]
```
Scheme đã duyệt là bất biến; mọi chỉnh sửa tạo phiên bản mới và phải duyệt lại. Ledger lưu `scheme_version` để truy vết.

**Luồng 2: Hóa đơn D-1**
```
[NPP ERP] →(SFTP/API, trước 02:00)→ [Integration Hub: lưu file gốc S3, kiểm tra định dạng]
  → [Chuẩn hóa + đối chiếu Master Data] → [BullMQ, phân vùng theo retailer]
  → [Rule Engine] → [Ledger + Balance (một transaction)] → [Push notification]
  → [Báo cáo xử lý gửi NPP Admin trước 06:00]
```

**Luồng 3: Đổi E-voucher thời gian thực**
```
[Retailer App] →(PIN)→ [Redemption API] → [Tạo HOLD trong PostgreSQL]
  → [Gọi UrBox/Got It với mã tham chiếu idempotent]
      ├─ Thành công → [Ghi REDEEM vào Ledger, giải phóng HOLD] → [Hiển thị mã trong Ví quà]
      ├─ Lỗi xác định (hết hàng, từ chối) → [Hủy HOLD, điểm khả dụng trở lại]
      └─ Timeout / không rõ → [Trạng thái PENDING] → [Worker tra cứu trạng thái đối tác] → chốt hoặc hủy
```

**Luồng 4: Hóa đơn trả hàng**
```
[NPP Credit Note] → [Integration Hub] → [Tra cứu hóa đơn gốc trong Ledger]
  → [Tính lại điểm theo Rule B4] → [Ghi RETURN_DEDUCTION (số âm)] → [Kiểm tra số dư âm → khóa đổi quà nếu < 0]
```

---

## 6. Chỉ số thành công

**[Thay đổi so với V3]** V3 chỉ có SLA kỹ thuật. Hệ thống đạt 5.000 RPS vẫn có thể thất bại nếu Nhà bán lẻ không dùng. V4 tách 3 nhóm chỉ số.

### 6.1 Chỉ số chính (North Star)

**Tỷ lệ Nhà bán lẻ hoạt động hằng tháng (Monthly Active Earning Retailers):** % Nhà bán lẻ đã đăng ký có ít nhất 1 giao dịch EARN trong tháng và mở app ít nhất 1 lần.

- Hiện trạng: chưa có **[Câu hỏi mở Q-01]**
- Mục tiêu đề xuất: ≥ 60% sau 3 tháng go-live **[Giả định A-03]**

### 6.2 Chỉ số phụ

| Chỉ số | Mục tiêu đề xuất | Thời điểm đo |
|--------|------------------|--------------|
| Tỷ lệ đăng ký (Nhà bán lẻ kích hoạt tài khoản / tổng 30.000 điểm bán mục tiêu) | ≥ 50% sau 3 tháng, ≥ 80% sau 6 tháng **[Giả định A-04]** | Hằng tuần |
| Tỷ lệ đổi quà (điểm đã đổi / điểm đã phát hành) | 40-70% trong năm đầu **[Giả định A-05]** | Hằng tháng |
| Uplift sell-in của Nhà bán lẻ tham gia so với nhóm đối chứng cùng vùng | Cần Trade Marketing đặt mục tiêu **[Câu hỏi mở Q-04]** | Theo chiến dịch |
| Thời gian từ hóa đơn tới khi điểm hiển thị trên app | ≤ D+1, 06:00 | Hằng ngày |
| Tỷ lệ Sales Rep check-in đúng tuyến MCP | ≥ 90% | Hằng tuần |
| % hóa đơn NPP nạp đúng hạn và hợp lệ | ≥ 98% | Hằng ngày |

### 6.3 Chỉ số bảo vệ (Guardrails, không được xấu đi)

| Chỉ số | Ngưỡng |
|--------|--------|
| Sai lệch đối soát Ledger với tổng hóa đơn hợp lệ | 0 |
| Điểm phát hành vượt Budget Cap chiến dịch | 0 điểm (sau khi tính độ trễ batch, xem 7.1.4) |
| Giao dịch đổi quà bị trừ điểm nhưng không nhận được quà sau 24 giờ | 0 |
| Khiếu nại điểm trên 1.000 Nhà bán lẻ hoạt động / tháng | ≤ 5 **[Giả định A-06]** |
| Tỷ lệ crash app (crash-free sessions) | ≥ 99,5% |

### 6.4 SLA kỹ thuật

| Chỉ số | Ngưỡng cam kết | Giải pháp |
|--------|----------------|-----------|
| Latency API | p95 ≤ 200ms cho request đọc/ghi thông thường | Redis cache cấu hình scheme và số dư; read replica cho báo cáo |
| Latency đổi E-voucher | p95 ≤ 3s từ lúc xác nhận PIN tới khi có kết quả hoặc trạng thái PENDING | Xem 7.5.1: timeout gọi đối tác 2,5s, phần còn lại xử lý bất đồng bộ |
| Batch D-1 | 100% file nhận trước 02:00 xử lý xong trước 06:00 | Worker pool BullMQ, phân vùng theo retailer |
| Độ chính xác Ledger | 0 cộng trùng, 0 sai lệch | UNIQUE(idempotency_hash) + transaction có khóa dòng số dư |
| Uptime | 99,9%/tháng (≈ 43,8 phút downtime/tháng) cho API giao dịch | Kubernetes Multi-AZ, PostgreSQL HA |
| RPO / RTO | RPO ≤ 5 phút, RTO ≤ 1 giờ **[Giả định A-07]** | Sao lưu liên tục (PITR), runbook failover đã diễn tập |
| Tải đỉnh | 5.000 RPS | HPA. **[Giả định A-08]**: với 30.000 người dùng, 5.000 RPS tương đương mỗi người gửi 1 request mỗi 6 giây cùng lúc, cao hơn nhiều so với nhu cầu thực tế. Đề nghị xác nhận lại kịch bản đỉnh (ví dụ: push notification mở chiến dịch tới toàn bộ Nhà bán lẻ) để không đầu tư hạ tầng thừa |

**Ước lượng khối lượng batch [Giả định A-09]:** 30.000 điểm bán × trung bình 1 hóa đơn / 3 ngày × 10 dòng ≈ 100.000 dòng/ngày; cuối tháng gấp 5 lần ≈ 500.000 dòng. Trong cửa sổ 4 giờ, cần khoảng 35 dòng/giây: không phải thách thức về hiệu năng. Thách thức thật là **chất lượng dữ liệu NPP** (mã khách hàng, mã SKU, file nộp trễ).

---

## 7. Yêu cầu chức năng theo phân hệ

Mỗi yêu cầu có mã, mức ưu tiên, User Story và Acceptance Criteria (AC). AC viết theo dạng kiểm thử được.

### 7.0 Phân hệ 0 (mới ở V4): Identity, Onboarding & Master Data

**[Thay đổi so với V3]** V3 không mô tả cách Nhà bán lẻ đăng ký và cách mã khách hàng của từng NPP được liên kết với một Nhà bán lẻ duy nhất. Thiếu phần này, Luồng 2 không thể cộng điểm cho đúng người.

**F-MD-01 (P0): Master Data Nhà bán lẻ**
- Mỗi Nhà bán lẻ có một `retailer_id` duy nhất toàn hệ thống, kèm: tên, kênh (HEC/CG), phân loại (nhà thuốc, chuỗi, phòng khám, đại lý sỉ, GT, MT), địa chỉ, tọa độ GPS, vùng/tỉnh, mã số thuế (nếu có), giấy phép kinh doanh dược (HEC), trạng thái.
- Bảng ánh xạ `npp_customer_mapping (npp_code, npp_customer_code) → retailer_id`. Một Nhà bán lẻ có thể mua từ nhiều NPP.
- AC:
  - Given một dòng hóa đơn có `npp_customer_code` chưa ánh xạ, When batch chạy, Then dòng đó vào hàng chờ "Chưa ánh xạ", không bị loại bỏ, và được tính điểm lại tự động khi ánh xạ được bổ sung trong vòng **[Câu hỏi mở Q-08: bao nhiêu ngày?]**.
  - NPP Admin và Sales Rep thấy danh sách dòng chưa ánh xạ thuộc địa bàn của mình.

**F-MD-02 (P0): Master Data Sản phẩm & NPP**
- Danh mục SKU chuẩn Reckitt (mã, tên, ngành hàng, thương hiệu, kênh, đơn vị tính, quy đổi thùng/hộp) và bảng ánh xạ mã SKU riêng của NPP nếu khác.
- Danh mục NPP: mã, địa bàn phụ trách, phương thức kết nối (SFTP/API), thông tin kỹ thuật.
- **[Câu hỏi mở Q-09]** Nguồn master data chính thức là hệ thống nào của Reckitt (SAP?) và đồng bộ theo cơ chế nào?

**F-ONB-01 (P0): Đăng ký & kích hoạt tài khoản Nhà bán lẻ**
- User Story: *Là chủ nhà thuốc, tôi muốn kích hoạt tài khoản bằng số điện thoại đã đăng ký với NPP, để không phải khai báo lại thông tin.*
- Hai cách kích hoạt: (a) tự đăng ký trên app bằng số điện thoại + OTP, hệ thống khớp với master data; (b) Sales Rep kích hoạt tại điểm bán trên Sales Rep App, chủ điểm bán xác nhận OTP.
- AC:
  - Số điện thoại khớp đúng 1 Nhà bán lẻ: kích hoạt ngay.
  - Không khớp: tạo yêu cầu chờ duyệt, Sales Rep phụ trách địa bàn xác minh (ảnh mặt tiền, giấy phép) trong vòng 3 ngày làm việc.
  - Một Nhà bán lẻ có 1 tài khoản chủ và tối đa **[Câu hỏi mở Q-10]** tài khoản phụ (nhân viên) chỉ được xem, không được đổi quà.
  - Phải đồng ý Điều khoản chương trình và Thông báo xử lý dữ liệu cá nhân trước khi kích hoạt (xem 8.3).

**F-ONB-02 (P1): Đổi số điện thoại & chuyển nhượng điểm bán**
- Khi đổi chủ cửa hàng hoặc mất số, CSKH xử lý theo quy trình có xác minh và maker-checker; số dư điểm đi theo `retailer_id`, không đi theo số điện thoại.

### 7.1 Phân hệ 1: TMA (Trade Management)

**F-TMA-01 (P0): Quản lý chiến dịch**
- User Story: *Là Trade Marketing Executive, tôi muốn tạo chiến dịch với phạm vi áp dụng rõ ràng, để điểm chỉ được cộng cho đúng đối tượng.*
- Trường thông tin: mã, tên, mô tả, kênh (HEC/CG/cả hai), phân loại điểm bán, vùng/tỉnh, danh sách NPP, ngày bắt đầu/kết thúc (giờ Việt Nam, UTC+7), **thời gian ân hạn nhận hóa đơn trễ** (mới ở V4, ví dụ 7 ngày sau ngày kết thúc), ngân sách cap, quy tắc cộng dồn với chiến dịch khác, banner và nội dung hiển thị trên app.
- Vòng đời: `DRAFT → PENDING_APPROVAL → APPROVED (scheduled) → ACTIVE → PAUSED → ENDED → CLOSED` (CLOSED khi hết thời gian ân hạn, chốt sổ chiến dịch).
- AC:
  - Hóa đơn có ngày nằm trong thời gian chiến dịch nhưng nạp trong thời gian ân hạn vẫn được tính điểm.
  - Chiến dịch đã ACTIVE không được sửa quy tắc; chỉ được Pause, kéo dài ngày kết thúc, hoặc tăng ngân sách (đều qua Checker).

**F-TMA-02 (P0): Bộ cấu hình quy tắc tính điểm**

| Mã | Quy tắc | Đơn vị tính | Ví dụ |
|----|---------|-------------|-------|
| B1 | Doanh số: bậc thang hoặc tỷ lệ cố định | Hóa đơn (sau khi loại dòng bị B3 loại trừ) | Hóa đơn ≥ 500.000đ: 50 điểm; ≥ 1.000.000đ: 120 điểm. Hoặc 1 điểm / 10.000đ |
| B2 | Thưởng SKU chiến lược & Combo | Hóa đơn (combo) hoặc dòng (SKU) | 3 thùng Strepsils + 2 thùng Dettol 500ml: +300 điểm |
| B3 | Danh sách loại trừ / chỉ áp dụng (blacklist/whitelist) SKU và điểm bán | Dòng / Nhà bán lẻ | Nạp Excel loại trừ SKU biên lợi nhuận thấp, chuỗi MT đặc thù |
| B4 | Khấu trừ khi trả hàng | Dòng | Xem F-ERP-02 |
| B5 | Hệ số hạng hội viên (**mới ở V4**; V3 nhảy từ B4 sang B6 và đề cập multiplier 1,2x-1,5x ở F-RED-03 mà không có quy tắc) | Kết quả B1 + B2 | Hạng Vàng ×1,2; Kim Cương ×1,5 |
| B6 | Hạn mức tích điểm theo ngày/tuần/tháng của Nhà bán lẻ | Nhà bán lẻ | Tối đa 5.000 điểm/tháng/chiến dịch |

- Bậc thang B1 tính theo **giá trị trước thuế** hay sau thuế phải cấu hình rõ cho từng chiến dịch. **[Câu hỏi mở Q-11]** Mặc định đề xuất: trước thuế, sau chiết khấu.
- Upload Excel B3: có file mẫu, kiểm tra từng dòng, báo lỗi theo số dòng, không áp dụng một phần khi file có lỗi.
- **Chạy thử (Simulation, P1, mới ở V4):** Maker chọn một tập hóa đơn lịch sử (ví dụ tháng trước) để xem chiến dịch sẽ phát bao nhiêu điểm, cho bao nhiêu Nhà bán lẻ. Checker thấy kết quả này khi duyệt. Đây là công cụ chính để đặt Budget Cap có cơ sở.

**F-TMA-03 (P0): Duyệt Maker-Checker & kiểm tra xung đột**
- Maker và Checker phải là hai người khác nhau; hệ thống chặn tự duyệt.
- Kiểm tra xung đột: cảnh báo khi chiến dịch mới trùng thời gian + trùng phạm vi (kênh, vùng, NPP, SKU) với chiến dịch đang chạy. Checker phải ghi lý do khi duyệt chiến dịch có cảnh báo.
- **[Câu hỏi mở Q-12]** Chính sách cộng dồn mặc định: một dòng hóa đơn được tính điểm bởi nhiều chiến dịch cùng lúc hay chỉ chiến dịch có lợi nhất? Đề xuất: cho phép cộng dồn chỉ khi cả hai chiến dịch đánh dấu "cho phép cộng dồn".
- Mọi thao tác ghi Audit Log (người, thời điểm, giá trị trước/sau).

**F-TMA-04 (P0): Kiểm soát ngân sách**
- Theo dõi ngân sách đã phát hành theo thời gian thực (sau mỗi batch và mỗi giao dịch).
- 80%: gửi email + thông báo trong Web Admin cho Trade Manager và Finance.
- 100%: tự động Pause, các hóa đơn mới không được tính theo chiến dịch này.
- **[Thay đổi so với V3]** Quy tắc xử lý hóa đơn làm vượt cap: hóa đơn cuối cùng được cộng **phần còn lại** của ngân sách (không vượt), các hóa đơn sau vào trạng thái "Vượt ngân sách" để Trade Manager quyết định tăng cap hoặc từ chối. Thứ tự xét: theo `invoice_date`, rồi `invoice_number`, để kết quả có thể tái lập khi chạy lại.
- Ngân sách tính bằng điểm; nếu cấu hình bằng VND thì quy đổi theo tỷ giá điểm (xem 7.4.5).

### 7.2 Phân hệ 2: SFA (Sales Force Automation)

**F-SFA-01 (P0): Lịch trình tuyến & GPS check-in**
- Quản lý MCP (Master Coverage Plan) theo Sales Rep, theo ngày trong tuần; import từ Excel và chỉnh sửa trên Web Admin.
- Check-in yêu cầu vị trí trong bán kính **50m** từ tọa độ điểm bán.
- AC:
  - Ngoài 50m: không cho check-in, hoặc cho check-in kèm lý do + ảnh và đánh dấu "ngoại lệ" để quản lý duyệt **[Câu hỏi mở Q-13]**.
  - Phát hiện vị trí giả lập (mock location) trên Android: chặn và ghi log.
  - Tọa độ điểm bán sai được Sales Rep đề xuất cập nhật, quản lý duyệt (không tự ghi đè).
- Danh sách công việc tại điểm bán: kiểm tồn, chụp ảnh POSM (lưu S3 kèm GPS, thời gian), xem điểm loyalty, gợi ý đơn hàng.

**F-SFA-02 (P0): Đặt hàng tại điểm bán**
- Sales Rep tạo đơn, chọn NPP phụ trách (mặc định theo địa bàn), đơn đẩy qua API tới NPP để duyệt và xuất hóa đơn.
- Trạng thái đơn: `DRAFT → SUBMITTED → ACCEPTED / REJECTED (kèm lý do) → INVOICED`.
- **Offline (mới chi tiết ở V4):** tạo đơn, check-in, chụp ảnh khi mất mạng; đồng bộ khi có mạng; mỗi đơn có `client_order_id` để không tạo trùng khi gửi lại. Dữ liệu điểm loyalty hiển thị offline kèm nhãn "Cập nhật lúc HH:mm".
- **[Câu hỏi mở Q-14]** Bao nhiêu NPP có API nhận đơn? Với NPP không có API, đơn được gửi bằng cách nào (NPP Portal, email, file)?
- Đơn SFA chỉ là đơn đặt; **điểm chỉ được cộng từ hóa đơn NPP** (Luồng 2), không cộng từ đơn đặt. Ghi rõ để tránh hiểu nhầm.

**F-SFA-03 (P1): Trợ lý Loyalty cho Sales Rep**
- Hiển thị: số dư điểm, hạng, lịch sử đổi quà gần nhất, chiến dịch đang tham gia.
- Target Bar: *"Nhà thuốc An Đức còn thiếu 250.000đ doanh số trong tháng để đạt mốc 1.000 điểm VIP"*. Số liệu tính đến hóa đơn D-1 gần nhất; ghi rõ thời điểm cập nhật.
- Gợi ý SKU theo quy tắc (SKU còn thiếu trong combo, SKU đang có thưởng), không dùng mô hình AI ở giai đoạn này.

**F-SFA-04 (P1): Xác nhận giao quà vật lý**
- Sales Rep hoặc nhân viên giao hàng NPP mở đơn quà, Nhà bán lẻ xác nhận bằng OTP hoặc ký trên màn hình, kèm ảnh giao nhận.

### 7.3 Phân hệ 3: ERP NPP Integration Hub

**F-ERP-01 (P0): Tiếp nhận hóa đơn bán D-1**
- Kênh: SFTP (CSV/XML theo mẫu chuẩn) hoặc REST API Batch, hạn chót **02:00** hằng ngày.
- File gốc được lưu S3 nguyên trạng (bằng chứng đối soát), có checksum.
- Trường dữ liệu chuẩn:

| Trường | Kiểu | Bắt buộc | Ghi chú |
|--------|------|----------|---------|
| npp_code | string | Có | |
| retailer_code | string | Có | Mã khách hàng **trên ERP của NPP**, hệ thống ánh xạ sang `retailer_id` (F-MD-01). V3 ghi "mã trên hệ thống SFA", không thực tế vì ERP NPP không biết mã SFA |
| invoice_series | string | Có | **Mới ở V4.** Ký hiệu hóa đơn điện tử. Số hóa đơn chỉ duy nhất trong cùng ký hiệu |
| invoice_number | string | Có | |
| invoice_date | datetime | Có | `YYYY-MM-DD HH:mm:ss`, giờ Việt Nam |
| invoice_type | enum | Có | **Mới ở V4.** `SALE`, `RETURN`, `ADJUSTMENT` |
| original_invoice_ref | string | Có nếu RETURN/ADJUSTMENT | **Mới ở V4.** Ký hiệu + số hóa đơn gốc |
| line_item_id | int | Có | |
| sku_code | string | Có | |
| quantity | decimal | Có | |
| unit_price | decimal | Có | Ghi rõ trước hay sau thuế (trường `price_includes_vat`) |
| discount_amount | decimal | Không | **Mới ở V4** |
| vat_rate | decimal | Có | **Mới ở V4** |
| total_amount | decimal | Có | |

- Kiểm tra: định dạng, trường bắt buộc, `total_amount ≈ quantity × unit_price - discount` (sai số cấu hình được), SKU tồn tại, ngày hóa đơn không ở tương lai.
- AC:
  - File lỗi định dạng toàn bộ: từ chối, báo NPP Admin trong 15 phút.
  - Dòng lỗi riêng lẻ: các dòng hợp lệ vẫn xử lý; dòng lỗi vào hàng chờ sửa, báo cáo theo số dòng.
  - Nạp lại cùng file hoặc cùng dòng: không phát sinh điểm thêm (idempotent, F-COR-03).
  - **Hóa đơn đã nạp bị gửi lại với số tiền khác:** không ghi đè, không cộng thêm; đánh dấu "Xung đột dữ liệu" và yêu cầu NPP gửi hóa đơn điều chỉnh (`ADJUSTMENT`) theo đúng quy định hóa đơn điện tử. **[Thay đổi so với V3]** V3 chỉ chống trùng, chưa xử lý trường hợp sửa hóa đơn, dẫn tới việc bản sửa bị bỏ qua âm thầm.
  - File nộp sau 02:00 được xử lý ở chu kỳ kế tiếp hoặc chạy bổ sung theo yêu cầu NPP Admin; không tính vào SLA 06:00.
- Báo cáo xử lý cho từng NPP trước 06:00: số dòng nhận, hợp lệ, lỗi, chưa ánh xạ, điểm đã cộng.

**F-ERP-02 (P0): Hóa đơn trả hàng & khấu trừ điểm (Rule B4)**
- Tra cứu hóa đơn gốc qua `original_invoice_ref`. Không tìm thấy: vào hàng chờ, không tự trừ.
- Trả toàn phần: ghi `RETURN_DEDUCTION` bằng đúng 100% điểm đã cộng cho hóa đơn đó (mọi quy tắc).
- Trả một phần:
  - Điểm theo tỷ lệ cố định (B1 dạng tỷ lệ) và SKU đơn lẻ (B2 dạng SKU): trừ theo tỷ lệ giá trị dòng bị trả.
  - **[Thay đổi so với V3] Bậc thang B1 và Combo B2: tính lại** toàn bộ hóa đơn sau trả hàng và trừ phần chênh lệch. Ví dụ: hóa đơn 1.000.000đ được 120 điểm; trả 600.000đ, còn 400.000đ dưới bậc 500.000đ, nên trừ cả 120 điểm (không phải 72 điểm theo tỷ lệ). Combo bị phá vỡ do trả hàng thì trừ toàn bộ điểm combo. Lý do: trừ theo tỷ lệ cho phép mua lớn để lên bậc rồi trả bớt hàng mà vẫn giữ thưởng.
  - **[Câu hỏi mở Q-15]** Trade Marketing và Finance cần xác nhận quy tắc này.
- Trả hàng cho hóa đơn thuộc chiến dịch đã CLOSED vẫn được khấu trừ. Trả hàng cho hóa đơn quá **[Câu hỏi mở Q-16: N tháng]** xử lý thủ công qua CSKH.

**F-ERP-03 (P1): Đồng bộ đơn quà vật lý 0đ**
- Nhận đơn quà từ Phân hệ Đổi quà, gửi sang NPP phụ trách địa bàn (API hoặc NPP Portal).
- Trạng thái: `CREATED → SENT_TO_NPP → ACCEPTED → PACKED → OUT_FOR_DELIVERY → DELIVERED / FAILED`.
- SLA giao quà: **[Câu hỏi mở Q-17]**, đề xuất ≤ 14 ngày. Quá hạn: cảnh báo NPP Admin và Trade Marketing.
- NPP từ chối hoặc giao thất bại 2 lần: hoàn điểm (`REFUND`) và thông báo Nhà bán lẻ.

### 7.4 Phân hệ 4: Core Loyalty Engine & Ledger

**F-COR-01 (P0): Rule Engine**

**[Thay đổi so với V3]** V3 kiểm tra hạn mức B6 *trước* khi tính điểm, nhưng chưa tính thì không biết có vượt hạn mức không; V3 cũng thiếu bước ngân sách và hệ số hạng. Thứ tự đề xuất:

1. **Xác định Nhà bán lẻ:** ánh xạ được `retailer_id`, tài khoản không bị khóa vì gian lận.
2. **Chọn chiến dịch đủ điều kiện:** ngày hóa đơn trong thời gian chiến dịch, đúng kênh, vùng, NPP, phân loại điểm bán; chiến dịch không Pause.
3. **Loại trừ B3:** bỏ dòng có SKU hoặc Nhà bán lẻ thuộc danh sách loại trừ.
4. **Tính điểm cơ sở:** B1 trên tổng các dòng còn lại; B2 cho SKU và combo.
5. **Nhân hệ số hạng B5** theo hạng của Nhà bán lẻ **tại ngày hóa đơn**.
6. **Áp hạn mức B6:** cắt phần vượt hạn mức ngày/tuần/tháng.
7. **Áp ngân sách chiến dịch** (F-TMA-04).
8. **Phân bổ và ghi Ledger:** điểm cấp hóa đơn (B1 bậc thang, combo) được phân bổ về từng dòng theo tỷ lệ giá trị để phục vụ trả hàng; ghi các bút toán `EARN` trong một transaction.

- Mỗi bút toán lưu `scheme_id`, `scheme_version`, `rule_id` và bản tóm tắt cách tính (input, bậc áp dụng, hệ số, phần bị cắt) để CSKH giải thích cho Nhà bán lẻ.
- Làm tròn: điểm là số nguyên, làm tròn xuống ở bước cuối cùng của mỗi quy tắc **[Giả định A-10]**.

**F-COR-02 (P0): Ledger chỉ ghi thêm**
- Bảng `point_ledger` cấm UPDATE và DELETE: thực thi bằng phân quyền DB (role ứng dụng chỉ có INSERT, SELECT) và trigger chặn, không chỉ bằng quy ước code.
- Mọi sửa sai thực hiện bằng bút toán bù (`ADJUSTMENT`), qua maker-checker.
- Schema chi tiết: Phụ lục 13.2.
- **[Thay đổi so với V3]** Bổ sung loại giao dịch `ADJUSTMENT` (điều chỉnh thủ công, V3 có nhắc tới ở Audit Log nhưng không có trong enum) và các cột `npp_code`, `invoice_series`, `reference_type`, `reference_id`, `scheme_version`, `created_by`.

**F-COR-03 (P0): Chống cộng trùng tuyệt đối**
- `idempotency_hash = SHA256(canonical_string)`, với `canonical_string` nối bằng ký tự `|` các trường đã chuẩn hóa (trim, viết hoa):
  - EARN / RETURN_DEDUCTION: `npp_code | invoice_series | invoice_number | line_item_id | scheme_id | rule_id | transaction_type`
  - REDEEM / REFUND: `redemption_id | transaction_type`
  - EXPIRE: `retailer_id | expiry_batch_id | transaction_type`
  - ADJUSTMENT: `adjustment_request_id`
- **[Thay đổi so với V3]** (a) thêm `invoice_series` vì số hóa đơn điện tử chỉ duy nhất trong một ký hiệu; (b) dùng `|` thay `-` vì mã NPP hoặc số hóa đơn có thể chứa dấu `-` dẫn tới hai bộ giá trị khác nhau cho cùng một chuỗi; (c) thêm `scheme_id` để một dòng được cộng hợp lệ từ hai chiến dịch cộng dồn; (d) định nghĩa hash cho các loại giao dịch không có hóa đơn.
- Đảm bảo bởi `UNIQUE(idempotency_hash)`. INSERT trùng bị DB từ chối, worker ghi nhận là "đã xử lý" (không phải lỗi).
- **Số dư và tính đúng đắn khi đồng thời:** mỗi bút toán ghi trong một transaction cùng với việc khóa dòng số dư của Nhà bán lẻ (`SELECT ... FOR UPDATE` trên bảng `retailer_balance`), nên `balance_after` luôn đúng thứ tự. **[Thay đổi so với V3]** Redis Redlock không còn là cơ chế bảo đảm tính đúng; chỉ dùng như lớp phụ để tránh hai worker xử lý cùng một file. Lý do: lock phân tán có thể hết hạn giữa chừng, còn khóa dòng trong PostgreSQL gắn liền với transaction.
- Đối soát hằng ngày (P0): tổng `points_amount` theo Nhà bán lẻ bằng `retailer_balance.balance`; tổng EARN theo chiến dịch bằng ngân sách đã dùng. Lệch thì cảnh báo P1 cho IT và Finance.

**F-COR-04 (P0): Số dư âm**
- Cho phép số dư âm khi trả hàng sau khi điểm đã được đổi.
- Số dư < 0: khóa đổi quà, app hiển thị lý do và số điểm cần bù.
- Bù tự động: các bút toán EARN tiếp theo cộng dồn vào số dư như bình thường, nên số dư tự trở về dương. Không cần bút toán "offset" riêng. **[Thay đổi so với V3]** V3 mô tả "trích trừ bù" như một cơ chế riêng; trong mô hình sổ cái, đây là hệ quả tự nhiên, ghi rõ để tránh xây thêm logic thừa.
- Số dư âm kéo dài quá **[Câu hỏi mở Q-18: N ngày]** hoặc vượt **[ngưỡng]**: đưa vào danh sách rà soát gian lận cho CSKH.

**F-COR-05 (P0, mới ở V4): Giá trị điểm và hết hạn**
- **[Câu hỏi mở Q-19]** Tỷ giá quy đổi 1 điểm = ? VND (bắt buộc để định giá quà, đặt ngân sách bằng VND và hạch toán chi phí).
- **[Câu hỏi mở Q-20]** Chính sách hết hạn: ví dụ điểm hết hạn sau 12 tháng kể từ tháng tích (FIFO). V3 có loại giao dịch `EXPIRE` nhưng chưa có quy tắc.
- Nhắc trước khi hết hạn: push notification 30 ngày và 7 ngày trước.

**F-COR-06 (P1, mới ở V4): Hạng hội viên**
- Hạng xét theo doanh số hoặc điểm tích lũy trong kỳ (ví dụ 3 hoặc 6 tháng gần nhất), mặc định: Thành viên, Bạc, Vàng, Kim Cương **[Câu hỏi mở Q-21: tiêu chí và chu kỳ xét hạng]**.
- Nâng hạng bằng đổi điểm (F-RED-03) có thời hạn, hết hạn thì xét lại theo doanh số.
- Lịch sử hạng được lưu để Rule Engine dùng đúng hạng tại ngày hóa đơn.

**F-COR-07 (P0, mới ở V4): Điều chỉnh điểm thủ công**
- CSKH hoặc Trade Marketing tạo yêu cầu (lý do, chứng từ đính kèm), Finance duyệt. Không vai trò nào, kể cả Super Admin, được tự tạo và tự duyệt.

### 7.5 Phân hệ 5: Đổi quà đa kênh

**F-RED-01 (P0): E-voucher UrBox & Got It**

User Story: *Là chủ tạp hóa, tôi muốn đổi điểm lấy voucher và nhận mã ngay, để dùng liền mà không phải chờ.*

Quy trình và trạng thái:

| Bước | Hành động | Trạng thái |
|------|-----------|------------|
| 1 | Nhà bán lẻ chọn voucher, nhập PIN (hoặc biometric) | |
| 2 | Kiểm tra: số dư khả dụng = số dư - các HOLD đang hiệu lực ≥ giá điểm; tài khoản không bị khóa; trong hạn mức đổi/ngày | `INITIATED` |
| 3 | Ghi HOLD vào bảng `point_holds` (PostgreSQL), hạn 15 phút | `HELD` |
| 4 | Gọi API đối tác với `partner_request_id = redemption_id` (idempotent phía đối tác), timeout 2,5s | `ISSUING` |
| 5a | Đối tác trả mã thành công: ghi `REDEEM` vào Ledger và đóng HOLD trong cùng transaction, hiển thị mã | `ISSUED` |
| 5b | Đối tác trả lỗi xác định (hết hàng, sai sản phẩm, từ chối): đóng HOLD, không ghi Ledger | `FAILED` |
| 5c | Timeout hoặc lỗi mạng: app hiển thị "Đang xử lý, chúng tôi sẽ thông báo khi có mã"; worker tra trạng thái đối tác theo `partner_request_id` (lặp với backoff, tối đa 24 giờ) rồi chuyển sang 5a hoặc 5b | `PENDING` |

**[Thay đổi so với V3] (quan trọng):**
- V3 lưu điểm tạm giữ **chỉ trong Redis**. Nếu Redis mất dữ liệu hoặc failover, HOLD biến mất và Nhà bán lẻ có thể đổi cùng số điểm hai lần. V4 lưu HOLD trong PostgreSQL; Redis chỉ cache.
- V3 đặt timeout 5 giây trong khi SLA là dưới 3 giây, hai con số mâu thuẫn. V4: timeout đồng bộ 2,5s, phần sau chuyển bất đồng bộ.
- V3 hoàn điểm ngay khi timeout. Timeout **không có nghĩa là thất bại**: đối tác có thể đã phát mã và đã thu tiền Reckitt. Hoàn điểm ngay dẫn tới Nhà bán lẻ vừa có mã vừa được hoàn điểm. V4 chỉ hoàn khi xác nhận thất bại.
- Đối soát hằng ngày với từng đối tác: danh sách mã đã phát phía đối tác khớp với các giao dịch `ISSUED`.
- Ví quà tặng: lưu mã, hạn dùng, hướng dẫn sử dụng, hiển thị QR/Barcode; mã voucher mã hóa khi lưu trữ.
- **[Câu hỏi mở Q-22]** Hợp đồng UrBox / Got It: mô hình trả trước (ký quỹ) hay trả sau, hạn mức tín dụng, cảnh báo khi số dư ký quỹ thấp.

**F-RED-02 (P1): Đổi sản phẩm vật lý Reckitt**
- Xác nhận đổi: ghi `REDEEM` → sinh đơn quà 0đ → gửi NPP phụ trách (F-ERP-03) → giao kèm chuyến hàng gần nhất → Nhà bán lẻ xác nhận nhận hàng (F-SFA-04).
- Quản lý tồn kho quà theo NPP: không cho đổi khi NPP phụ trách hết quà.
- Nhà bán lẻ được hủy khi đơn chưa `PACKED`: hoàn điểm.
- **[Câu hỏi mở Q-23]** Hàng quà xuất từ kho NPP được Reckitt hoàn trả cho NPP theo cơ chế nào (bù hàng, cấn trừ công nợ)? Cần báo cáo đối soát quà cho Finance.

**F-RED-03 (P2): Ưu đãi phi vật lý**
- Khóa đào tạo HEC (chỉ Nhà bán lẻ kênh HEC): đổi điểm lấy vé, quản lý số chỗ, gửi thông tin tham dự, ghi nhận hoàn thành.
- Nâng hạng hội viên (F-COR-06).
- Gói bảo hiểm, phần mềm quản lý cửa hàng: cung cấp mã kích hoạt từ đối tác (cơ chế như voucher, nhập kho mã trước).
- **[Giả định A-11]** Ưu đãi phi vật lý có thể dời sang sau go-live mà không ảnh hưởng mục tiêu chính; đề xuất P2 để giảm tải Sprint 5.

### 7.6 Phân hệ 6: Trải nghiệm người dùng

**F-UI-01 (P0): Retailer App (Flutter)**

| Màn hình / chức năng | Yêu cầu chính |
|----------------------|---------------|
| Đăng nhập | Số điện thoại + OTP (SMS hoặc Zalo ZNS **[Câu hỏi mở Q-24]**); sau lần đầu cho phép vân tay/FaceID; PIN 6 số riêng cho đổi quà |
| Trang chủ | Số dư điểm khả dụng (và điểm đang giữ nếu có), hạng, điểm sắp hết hạn, Target Bar các chiến dịch đang tham gia, banner |
| Lịch sử điểm | Lọc theo thời gian, chiến dịch, loại giao dịch; mở từng hóa đơn xem từng dòng và cách tính |
| Đổi quà | Danh mục theo loại, lọc theo số điểm đủ đổi, chi tiết điều kiện sử dụng |
| Ví quà | Mã voucher QR/Barcode, hạn dùng, trạng thái đơn quà vật lý |
| Thông báo | Cộng điểm, trừ điểm trả hàng (kèm lý do), chiến dịch mới/sắp kết thúc, điểm sắp hết hạn, trạng thái đơn quà |
| Hỗ trợ | Gửi khiếu nại gắn với một giao dịch cụ thể, theo dõi trạng thái xử lý |

- Ngôn ngữ: tiếng Việt (mặc định). Hỗ trợ cỡ chữ hệ thống lớn; thiết bị tối thiểu Android 8 / iOS 14 **[Giả định A-12]**.
- Mọi con số điểm hiển thị kèm thời điểm cập nhật, vì dữ liệu hóa đơn là D-1.

**F-UI-02 (P0): Web Admin & NPP Portal (Next.js)**
- Dashboard: điểm phát hành, điểm đã đổi, tỷ lệ đổi, theo kênh, vùng, NPP, chiến dịch; tiến độ ngân sách.
- Trung tâm TMA: tạo chiến dịch, cấu hình quy tắc, upload Excel, chạy thử, duyệt.
- Danh mục quà và kho voucher, tồn kho quà vật lý theo NPP.
- Vận hành Integration Hub: trạng thái file D-1 từng NPP, hàng chờ lỗi, hàng chờ chưa ánh xạ, chạy bổ sung.
- CSKH: tra cứu Nhà bán lẻ, xem sổ cái, xử lý khiếu nại, tạo yêu cầu điều chỉnh.
- Tài khoản & RBAC theo vai trò và theo khu vực (Phụ lục 13.3).
- Báo cáo: đối soát tài chính theo chiến dịch/tháng, đối soát đối tác voucher, đối soát quà vật lý theo NPP, hiệu quả chiến dịch; xuất Excel/CSV (mỗi lần xuất ghi Audit Log).

---

## 8. Yêu cầu phi chức năng, Bảo mật & Tuân thủ

### 8.1 Bảo mật
- Mã hóa dữ liệu lưu trữ AES-256 (PostgreSQL, S3, backup); mã hóa thêm ở mức trường cho số điện thoại, CCCD/giấy phép (nếu thu thập), mã voucher.
- TLS 1.3 cho mọi kết nối.
- Kết nối hệ thống (NPP, UrBox, Got It): OAuth 2.0 Client Credentials + API Key + IP whitelist + ký request HMAC-SHA256 kèm timestamp và nonce để chống phát lại (replay).
- SFTP: xác thực bằng khóa, mỗi NPP một thư mục riêng, quét mã độc file nhận.
- Web Admin: SSO doanh nghiệp cho nhân viên Reckitt **[Câu hỏi mở Q-25: Azure AD?]**; MFA bắt buộc cho Super Admin, Finance, Trade Manager.
- Chống gian lận: giới hạn OTP theo số điện thoại và thiết bị, phát hiện thiết bị root/jailbreak và vị trí giả, giới hạn đổi quà/ngày.
- Kiểm thử xâm nhập (pentest) độc lập trước go-live.

### 8.2 Audit Log
- Ghi 100%: tạo/sửa/duyệt chiến dịch, điều chỉnh điểm, thay đổi phân quyền, đăng nhập Admin, xuất báo cáo, thay đổi cấu hình kết nối.
- Lưu ở kho riêng chỉ ghi thêm (WORM storage hoặc schema riêng không có quyền UPDATE/DELETE), sao lưu tự động.
- Thời gian lưu trữ: **[Giả định A-13]** tối thiểu 10 năm cho dữ liệu sổ cái và audit liên quan tài chính, theo yêu cầu lưu trữ chứng từ kế toán; Legal xác nhận.

### 8.3 Tuân thủ pháp lý Việt Nam (mới ở V4)

**[Thay đổi so với V3]** V3 không có phần pháp lý. Các mục dưới đây có thể chặn go-live nếu phát hiện muộn; cần Legal xác nhận trước Sprint 2.

| Chủ đề | Tác động tới sản phẩm | Hành động |
|--------|----------------------|-----------|
| Bảo vệ dữ liệu cá nhân (Luật Bảo vệ dữ liệu cá nhân và Nghị định 13/2023/NĐ-CP) | Cần đồng ý rõ ràng khi thu thập, thông báo xử lý dữ liệu, quyền rút đồng ý và xóa dữ liệu, hồ sơ đánh giá tác động | **[Câu hỏi mở Q-26]** Legal xác nhận các văn bản áp dụng hiện hành và nghĩa vụ hồ sơ |
| Lưu trữ dữ liệu tại Việt Nam (Luật An ninh mạng, Nghị định 53/2022/NĐ-CP) | Ảnh hưởng tới lựa chọn AWS/Azure region | **[Câu hỏi mở Q-27]** Có phải đặt hạ tầng hoặc bản sao dữ liệu tại Việt Nam không? |
| Khuyến mại (Luật Thương mại, Nghị định 81/2018/NĐ-CP) | Chương trình tích điểm có thể phải thông báo/đăng ký với Sở Công Thương; ảnh hưởng thời gian ra chiến dịch | **[Câu hỏi mở Q-28]** Thêm bước "đã đăng ký" vào quy trình duyệt chiến dịch nếu bắt buộc |
| Sản phẩm dinh dưỡng cho trẻ nhỏ (Nghị định 100/2014/NĐ-CP) | Hạn chế khuyến mại sản phẩm dinh dưỡng thay thế sữa mẹ cho trẻ dưới 24 tháng. Nếu một số SKU Enfa thuộc nhóm này, có thể **không được** gắn vào scheme tích điểm | **[Câu hỏi mở Q-29]** Legal lập danh sách SKU bị cấm; hệ thống đưa vào B3 loại trừ cố định toàn hệ thống, không cho Maker bỏ chọn |
| Thuốc và quảng cáo dược (kênh HEC) | Giới hạn với khuyến mại thuốc; nội dung đào tạo HEC phải tuân thủ | **[Câu hỏi mở Q-30]** Legal rà soát danh mục SKU HEC đủ điều kiện |
| Thuế với quà tặng cho Nhà bán lẻ | Giá trị quà có thể phát sinh nghĩa vụ hóa đơn/thuế | **[Câu hỏi mở Q-31]** Finance xác định chứng từ cần xuất; báo cáo hỗ trợ |
| SMS Brandname | Đăng ký brandname với nhà mạng mất vài tuần | Khởi động từ Sprint 1 |

### 8.4 Vận hành & quan sát hệ thống
- Log tập trung, metrics, tracing; dashboard cho batch D-1 (tiến độ theo NPP), đổi quà (tỷ lệ thành công theo đối tác), lag hàng đợi.
- Cảnh báo: batch chưa xong lúc 05:00, tỷ lệ lỗi đối tác > 5% trong 5 phút, lệch đối soát, số dư ký quỹ đối tác thấp.
- Môi trường: Dev, Staging (dữ liệu ẩn danh), Production. Sandbox của UrBox/Got It trên Staging.

---

## 9. Ngoài phạm vi (giai đoạn 14 tuần)

| Hạng mục | Lý do |
|----------|-------|
| Loyalty cho người tiêu dùng cuối (B2C) | Đối tượng là Nhà bán lẻ (B2B) |
| Nhà bán lẻ tự đặt hàng trên Retailer App (B2B e-commerce) | Đặt hàng qua Sales Rep hoặc NPP; cân nhắc giai đoạn 2 |
| Thay thế ERP / DMS của NPP (tồn kho, công nợ, giao hàng) | Chỉ tích hợp; NPP giữ hệ thống của mình |
| Tính điểm thời gian thực theo từng hóa đơn (không phải D-1) | Phụ thuộc năng lực ERP NPP; kiến trúc sẵn sàng mở rộng |
| Gợi ý đơn hàng bằng AI/ML | Giai đoạn này dùng quy tắc; cần dữ liệu lịch sử trước |
| Thanh toán, ví tiền, quy đổi điểm ra tiền mặt | Rủi ro pháp lý (trung gian thanh toán) |
| Hỗ trợ ngôn ngữ ngoài tiếng Việt | Không có nhu cầu đã xác định |
| Ưu đãi phi vật lý (đào tạo HEC, bảo hiểm, phần mềm) | Đề xuất P2, dời sau go-live nếu thiếu nguồn lực (xem 10.4) |
| Chuyển đổi dữ liệu chương trình cũ | Chưa xác định có tồn tại (Q-03); nếu có, cần bổ sung effort |

---

## 10. Phụ thuộc, Rủi ro, Nguồn lực & Lộ trình

### 10.1 Phụ thuộc

| Phụ thuộc | Bên chịu trách nhiệm | Cần có trước |
|-----------|----------------------|--------------|
| Master data Nhà bán lẻ, SKU, NPP, bảng ánh xạ mã khách hàng NPP | Reckitt Sales Ops + NPP | Sprint 2 |
| Khảo sát năng lực kỹ thuật từng NPP (ERP, SFTP/API, người phụ trách) | PM + Reckitt Sales Ops | Sprint 1 |
| Hợp đồng và sandbox API UrBox, Got It | Reckitt Procurement | Sprint 4 |
| SMS Brandname / Zalo ZNS | Reckitt IT | Sprint 3 |
| Tài khoản Apple Developer, Google Play của Reckitt | Reckitt IT | Sprint 3 (thời gian duyệt app store 1-7 ngày) |
| Tài khoản cloud, region, chính sách bảo mật | Reckitt IT | Tuần 1 |
| Xác nhận pháp lý (mục 8.3) | Legal | Sprint 2 |
| Nội dung chương trình: điều khoản, tỷ giá điểm, danh mục quà | Trade Marketing + Finance | Sprint 3 |

### 10.2 Rủi ro

| # | Rủi ro | Khả năng | Tác động | Giảm thiểu |
|---|--------|----------|----------|------------|
| R1 | Dữ liệu NPP không chuẩn (mã khách hàng, SKU, file trễ) làm điểm cộng sai hoặc thiếu | Cao | Cao | Khảo sát NPP sớm, file mẫu + công cụ kiểm tra file cho NPP, hàng chờ chưa ánh xạ, pilot với 2-3 NPP |
| R2 | Khối lượng frontend/mobile quá lớn so với 120 man-days (2 app Flutter + Web Admin + NPP Portal) | Cao | Cao | Thư viện component dùng chung, dời F-RED-03 sang P2, cân nhắc thêm 1 mobile dev hoặc 20-30 man-days |
| R3 | Nhà bán lẻ GT không tự cài và kích hoạt app | Cao | Cao | Kích hoạt qua Sales Rep (F-ONB-01), KPI kích hoạt cho Sales Rep, thưởng điểm chào mừng |
| R4 | Rào cản pháp lý (Enfa, khuyến mại thuốc, đăng ký khuyến mại) phát hiện muộn | Trung bình | Rất cao | Legal review trước Sprint 2 (mục 8.3) |
| R5 | Không có thời gian ổn định: UAT Sprint 6, stress test và go-live toàn quốc cùng Sprint 7 | Cao | Cao | Go-live theo đợt: pilot trước, mở rộng toàn quốc sau tuần 14 (10.4) |
| R6 | API đối tác voucher chậm hoặc lỗi | Trung bình | Trung bình | Trạng thái PENDING, đối soát hằng ngày, có 2 đối tác để chuyển đổi |
| R7 | Gian lận: hóa đơn khống từ NPP để rút quà | Trung bình | Cao | Hạn mức B6, cảnh báo bất thường (tăng đột biến theo Nhà bán lẻ/NPP), đối chiếu sell-in Reckitt → NPP |
| R8 | Ngân sách vượt do quy tắc cấu hình sai | Trung bình | Cao | Chạy thử (simulation), maker-checker, auto-pause 100% |

### 10.3 Nguồn lực (463 man-days, 12 người, 14 tuần)

| Vị trí | Số người | Man-days | Năng lực tối đa (70 ngày × người) | Mức phân bổ |
|--------|----------|----------|-----------------------------------|-------------|
| Project Manager / Scrum Master | 1 | 45 | 70 | 64% |
| Solution Architect / Lead Tech | 1 | 50 | 70 | 71% |
| Senior Backend (NodeJS/NestJS) | 3 | 140 | 210 | 67% |
| Senior Frontend/Mobile (Flutter/React) | 3 | 120 | 210 | 57% |
| QA/QC | 2 | 65 | 140 | 46% |
| DevOps & Infrastructure | 2 | 43 | 140 | 31% |
| **Tổng** | **12** | **463** | **840** | **55%** |

Nhận xét:
- Tổng man-days và số người khớp với V3. Mức phân bổ 55% hợp lý nếu đội làm song song dự án khác; nếu đội làm toàn thời gian thì 463 man-days là ước lượng thấp so với năng lực sẵn có, và ngược lại nếu chỉ có 463 man-days thật thì lịch 14 tuần phụ thuộc nhiều vào việc không ai bị kéo sang việc khác.
- **[Câu hỏi mở Q-32]** Đội làm toàn thời gian hay bán thời gian?
- Frontend/Mobile là điểm nghẽn: khoảng 40 man-days mỗi người cho 2 app Flutter và 2 cổng web (R2).
- Thiếu vai trò **UI/UX Designer** và **Business Analyst**. Với 6 phân hệ và nhiều quy tắc nghiệp vụ, đề xuất bổ sung (hoặc xác nhận PM kiêm nhiệm) **[Câu hỏi mở Q-33]**.

### 10.4 Lộ trình 7 Sprint (điều chỉnh)

| Sprint | Tuần | Nội dung V3 | Điều chỉnh V4 |
|--------|------|-------------|---------------|
| 1 | 01-02 | Hạ tầng cloud, K8s, PostgreSQL HA, Redis; schema Ledger và idempotency | Thêm: khảo sát NPP, chốt pháp lý cần làm, đăng ký SMS Brandname, thiết kế UX luồng chính, module Identity & Master Data |
| 2 | 03-04 | TMA Scheme Builder, Rule B1-B3, Maker-Checker, kiểm tra xung đột | Thêm: Rule Engine lõi chạy trên dữ liệu mẫu, B5, B6, ngân sách |
| 3 | 05-06 | Sales Rep App: đặt hàng, GPS, MCP, Target Bar | Thêm: khung Retailer App (đăng nhập, trang chủ, lịch sử điểm) chạy song song, không đợi tới Sprint 6 |
| 4 | 07-08 | Integration Hub SFTP/API, trả hàng B4, số dư âm | Thêm: kết nối thật với 2-3 NPP pilot, đối soát hằng ngày |
| 5 | 09-10 | UrBox, Got It, quà vật lý, đào tạo HEC, nâng hạng | Ưu tiên E-voucher và quà vật lý; ưu đãi phi vật lý chuyển P2 |
| 6 | 11-12 | Hoàn thiện Retailer App, Web Admin, UAT | Thêm: pentest, nộp app store, đào tạo CSKH và NPP |
| 7 | 13-14 | Stress test, chuyển giao, go-live toàn quốc | **Go-live pilot**: 1 vùng, 2-3 NPP, khoảng 500-1.000 Nhà bán lẻ, có hypercare. Mở rộng toàn quốc theo đợt sau tuần 14 khi pilot đạt tiêu chí (0 lệch đối soát trong 2 chu kỳ D-1 liên tiếp, tỷ lệ đổi quà thành công ≥ 99%) |

**[Câu hỏi mở Q-34]** Ban dự án có chấp nhận go-live theo đợt thay vì toàn quốc ở tuần 14 không? Nếu bắt buộc toàn quốc, cần thêm ít nhất 2 tuần ổn định hoặc giảm phạm vi.

### 10.5 Sản phẩm bàn giao
- Mã nguồn (backend, 2 app Flutter, web) và quyền sở hữu repository.
- Hạ tầng dạng code (IaC), pipeline CI/CD.
- Tài liệu: kiến trúc, API (OpenAPI), đặc tả file D-1 cho NPP, runbook vận hành và xử lý sự cố, hướng dẫn người dùng theo vai trò.
- Báo cáo kiểm thử: chức năng, tải (5.000 RPS hoặc mức đã xác nhận lại), bảo mật/pentest, UAT có chữ ký.
- Đào tạo: Trade Marketing, Finance, CSKH, NPP Admin, Sales Rep.
- **[Câu hỏi mở Q-35]** Bảo hành và hỗ trợ sau go-live: thời gian, SLA xử lý sự cố.

---

## 11. Câu hỏi mở

| Mã | Câu hỏi | Chủ trì | Hạn | Trạng thái |
|----|---------|---------|-----|------------|
| Q-01 | Số liệu hiện trạng: ngân sách trade, tỷ lệ vượt, tranh chấp, thời gian trả thưởng | Trade Marketing + Finance | Trước Sprint 1 | Mở |
| Q-02 | Phỏng vấn Nhà bán lẻ, NPP, Sales Rep | PM | Sprint 1 | Mở |
| Q-03 | Có chương trình loyalty cũ cần chuyển đổi số dư không | Trade Marketing | Trước Sprint 1 | Mở |
| Q-04 | OKR và mục tiêu uplift doanh số | Head of Trade Marketing | Sprint 1 | Mở |
| Q-05 | Lý do chọn xây mới thay vì mua | Sponsor | Trước Sprint 1 | Mở |
| Q-06 | "Newspage SFA" là xây mới hay sản phẩm có sẵn | Sponsor + IT | Trước Sprint 1 | Mở |
| Q-07 | Mức thưởng của đối thủ | Trade Marketing | Sprint 3 | Mở |
| Q-08 | Thời gian giữ dòng hóa đơn chưa ánh xạ | Trade Marketing + Finance | Sprint 3 | Mở |
| Q-09 | Nguồn master data chính thức | Reckitt IT | Sprint 1 | Mở |
| Q-10 | Số tài khoản phụ mỗi Nhà bán lẻ | Trade Marketing | Sprint 2 | Mở |
| Q-11 | B1 tính trước hay sau thuế, trước hay sau chiết khấu | Finance | Sprint 2 | Mở |
| Q-12 | Chính sách cộng dồn giữa các chiến dịch | Trade Marketing | Sprint 2 | Mở |
| Q-13 | Cho phép check-in ngoại lệ ngoài 50m không | Sales Ops | Sprint 3 | Mở |
| Q-14 | NPP không có API nhận đơn thì gửi đơn SFA thế nào | PM + Sales Ops | Sprint 2 | Mở |
| Q-15 | Quy tắc tính lại khi trả hàng bậc thang/combo | Trade Marketing + Finance | Sprint 3 | Mở |
| Q-16 | Giới hạn thời gian trả hàng được khấu trừ tự động | Finance | Sprint 3 | Mở |
| Q-17 | SLA giao quà vật lý | Sales Ops + NPP | Sprint 4 | Mở |
| Q-18 | Ngưỡng số dư âm cần rà soát gian lận | Finance | Sprint 4 | Mở |
| Q-19 | Tỷ giá 1 điểm = ? VND | Finance | Sprint 2 | Mở |
| Q-20 | Chính sách hết hạn điểm | Trade Marketing + Finance | Sprint 2 | Mở |
| Q-21 | Tiêu chí và chu kỳ xét hạng | Trade Marketing | Sprint 3 | Mở |
| Q-22 | Mô hình thanh toán với UrBox, Got It | Procurement + Finance | Sprint 3 | Mở |
| Q-23 | Cơ chế hoàn trả hàng quà cho NPP | Finance + Sales Ops | Sprint 4 | Mở |
| Q-24 | OTP qua SMS, Zalo ZNS hay cả hai | Reckitt IT | Sprint 2 | Mở |
| Q-25 | SSO cho nhân viên Reckitt | Reckitt IT | Sprint 2 | Mở |
| Q-26 | Nghĩa vụ bảo vệ dữ liệu cá nhân | Legal | Sprint 2 | Mở |
| Q-27 | Yêu cầu lưu trữ dữ liệu tại Việt Nam | Legal + IT | Tuần 1 | Mở |
| Q-28 | Nghĩa vụ đăng ký khuyến mại | Legal | Sprint 2 | Mở |
| Q-29 | SKU dinh dưỡng trẻ em bị cấm khuyến mại | Legal | Sprint 2 | Mở |
| Q-30 | SKU HEC đủ điều kiện tích điểm | Legal + Medical Affairs | Sprint 2 | Mở |
| Q-31 | Chứng từ và thuế với quà tặng | Finance | Sprint 4 | Mở |
| Q-32 | Đội làm toàn thời gian hay bán thời gian | PM | Trước Sprint 1 | Mở |
| Q-33 | Bổ sung UI/UX Designer, BA | Sponsor | Trước Sprint 1 | Mở |
| Q-34 | Chấp nhận go-live theo đợt | Sponsor | Sprint 2 | Mở |
| Q-35 | Bảo hành và SLA hỗ trợ sau go-live | Sponsor + Procurement | Sprint 5 | Mở |

---

## 12. Tự đánh giá PRD

### Phần mạnh nhất
**Mục 7.4 (Ledger & Rule Engine).** Thiết kế sổ cái chỉ ghi thêm, idempotency và đối soát đã cụ thể tới mức kiểm thử được; các lỗ hổng của V3 (hash va chạm, HOLD trong Redis, hoàn điểm khi timeout, thứ tự kiểm tra hạn mức) đã được xử lý.

### Phần yếu nhất
**Mục 2 và 6 (Bằng chứng và chỉ số kinh doanh).** Chưa có dữ liệu hiện trạng, nên mọi mục tiêu ở mục 6 đều là đề xuất. Chưa thể chứng minh giá trị kinh doanh với ban lãnh đạo.

### Giả định cần kiểm chứng

| Mã | Giả định | Mục | Rủi ro nếu sai | Cách kiểm chứng |
|----|----------|-----|----------------|-----------------|
| A-01 | Trade Marketing hiện vận hành scheme thủ công | 2.1 | Bài toán bị phóng đại | Phỏng vấn Trade Marketing |
| A-02 | Sales Rep thăm 20-40 điểm/ngày | 3.1 | Sai thiết kế MCP, tải SFA | Dữ liệu tuyến hiện tại |
| A-03 | 60% Nhà bán lẻ hoạt động sau 3 tháng | 6.1 | Mục tiêu không thực tế | Benchmark ngành, pilot |
| A-04 | 50% kích hoạt sau 3 tháng | 6.2 | Kế hoạch onboarding thiếu nguồn lực | Pilot 1 vùng |
| A-05 | Tỷ lệ đổi quà 40-70% | 6.2 | Sai dự phòng chi phí quà | Finance mô hình hóa |
| A-06 | ≤ 5 khiếu nại / 1.000 Nhà bán lẻ | 6.3 | Thiếu nhân sự CSKH | Pilot |
| A-07 | RPO 5 phút, RTO 1 giờ | 6.4 | Chi phí hạ tầng sai | IT xác nhận |
| A-08 | 5.000 RPS là kịch bản đỉnh thực | 6.4 | Đầu tư hạ tầng và stress test thừa | Mô hình hóa tải theo kịch bản push |
| A-09 | Khoảng 100.000 dòng hóa đơn/ngày | 6.4 | Thiết kế batch sai | Số liệu từ 3-5 NPP |
| A-10 | Điểm làm tròn xuống | 7.4 | Tranh chấp với Nhà bán lẻ | Finance xác nhận |
| A-11 | Ưu đãi phi vật lý có thể dời sau go-live | 7.5 | Thiếu điểm hấp dẫn cho kênh HEC | Phỏng vấn chủ nhà thuốc |
| A-12 | Android 8 / iOS 14 trở lên đủ phủ | 7.6 | Loại một phần Nhà bán lẻ GT | Khảo sát thiết bị khi kích hoạt pilot |
| A-13 | Lưu trữ 10 năm | 8.2 | Sai chi phí lưu trữ, rủi ro tuân thủ | Legal |

### Bước tiếp theo đề xuất
Trước khi trình duyệt chính thức: (1) Legal trả lời Q-26 đến Q-30, vì có thể loại bỏ một phần SKU hoặc thay đổi quy trình duyệt chiến dịch; (2) Finance chốt Q-19, Q-20, Q-15 (giá trị điểm, hết hạn, trả hàng), vì quyết định thiết kế ledger; (3) khảo sát năng lực kỹ thuật của NPP (R1), vì đây là rủi ro lớn nhất cho tiến độ.

---

## 13. Phụ lục

### 13.1 Thuật ngữ

| Thuật ngữ | Nghĩa |
|-----------|-------|
| NPP | Nhà phân phối |
| HEC | Health & Essential Care: kênh nhà thuốc, chuỗi, bệnh viện, phòng khám, đại lý sỉ y tế |
| CG | Consumer Goods: kênh GT (tạp hóa truyền thống) và MT (cửa hàng tiện lợi, siêu thị nhỏ) |
| TMA | Trade Management Application |
| SFA | Sales Force Automation |
| MCP | Master Coverage Plan: lịch tuyến của Sales Rep |
| POSM | Point of Sale Materials: vật phẩm trưng bày |
| D-1 | Dữ liệu ngày hôm trước, xử lý trong đêm |
| Scheme | Chiến dịch khuyến mãi kèm quy tắc tính điểm |
| Ledger | Sổ cái điểm, chỉ ghi thêm |
| HOLD | Điểm tạm giữ trong lúc chờ đối tác phát voucher |
| Maker-Checker | Một người tạo, một người khác duyệt |

### 13.2 Mô hình dữ liệu Ledger

**Bảng `point_ledger` (chỉ INSERT)**

| Trường | Kiểu | Mô tả & ràng buộc |
|--------|------|-------------------|
| transaction_id | UUID | Khóa chính |
| retailer_id | VARCHAR(50) | Index; FK master data |
| transaction_type | ENUM | `EARN`, `REDEEM`, `RETURN_DEDUCTION`, `EXPIRE`, `REFUND`, `ADJUSTMENT` |
| points_amount | BIGINT | Dương: EARN, REFUND, ADJUSTMENT tăng. Âm: REDEEM, RETURN_DEDUCTION, EXPIRE, ADJUSTMENT giảm. CHECK khác 0 |
| balance_after | BIGINT | Số dư sau giao dịch, tính trong cùng transaction có khóa dòng `retailer_balance` |
| reference_type | ENUM | `INVOICE_LINE`, `REDEMPTION`, `EXPIRY_BATCH`, `ADJUSTMENT_REQUEST` |
| reference_id | VARCHAR(100) | ID đối tượng nguồn |
| npp_code | VARCHAR(50) | Null nếu không từ hóa đơn |
| invoice_series | VARCHAR(20) | Null nếu không từ hóa đơn |
| invoice_number | VARCHAR(100) | Null nếu không từ hóa đơn |
| line_item_id | INT | Null nếu không từ hóa đơn |
| original_transaction_id | UUID | Với RETURN_DEDUCTION, REFUND: trỏ tới bút toán gốc |
| scheme_id | VARCHAR(50) | |
| scheme_version | INT | |
| rule_id | VARCHAR(50) | |
| calculation_detail | JSONB | Tóm tắt cách tính để giải thích |
| idempotency_hash | CHAR(64) | UNIQUE (F-COR-03) |
| created_by | VARCHAR(50) | `SYSTEM` hoặc user ID (ADJUSTMENT) |
| created_at | TIMESTAMPTZ | Mặc định `now()` |

Chỉ mục đề xuất: `(retailer_id, created_at)`, `(npp_code, invoice_series, invoice_number)`, `(scheme_id, created_at)`. Cân nhắc partition theo tháng của `created_at` khi dữ liệu lớn.

**Bảng `retailer_balance` (projection, được UPDATE)**: `retailer_id` (PK), `balance`, `held_points`, `redemption_locked` (bool, true khi balance < 0), `last_transaction_id`, `updated_at`. Có thể dựng lại toàn bộ từ `point_ledger`.

**Bảng `point_holds`**: `hold_id`, `retailer_id`, `redemption_id` (UNIQUE), `points`, `status` (`ACTIVE`, `CAPTURED`, `RELEASED`, `EXPIRED`), `expires_at`, `created_at`.

**Bảng `redemptions`**: `redemption_id`, `retailer_id`, `reward_id`, `channel` (`EVOUCHER`, `PHYSICAL`, `PRIVILEGE`), `partner`, `partner_request_id`, `status`, `voucher_code_encrypted`, `created_at`, `updated_at`.

### 13.3 Ma trận RBAC

**[Thay đổi so với V3]** Tách Trade Marketing thành Maker và Checker (V3 cho một vai trò "Tạo & Duyệt", mâu thuẫn với maker-checker); thêm Finance, CSKH, Kiểm toán; giới hạn Super Admin không được tự điều chỉnh điểm.

| Vai trò | TMA | SFA | Hóa đơn NPP | Điểm & Đổi quà | Báo cáo & Hệ thống |
|---------|-----|-----|-------------|----------------|--------------------|
| Super Admin (Reckitt IT) | Cấu hình hệ thống, không duyệt chiến dịch | Giám sát | Cấu hình kết nối NPP | Xem; tạo yêu cầu điều chỉnh nhưng không tự duyệt | Toàn quyền hệ thống, quản lý tài khoản, xem Audit Log |
| Trade Marketing Executive (Maker) | Tạo, sửa nháp, chạy thử, gửi duyệt | Xem báo cáo hiệu quả | Xem tổng hợp | Quản lý danh mục quà (gửi duyệt) | Báo cáo chiến dịch |
| Trade Marketing Manager (Checker) | Duyệt, Pause, tăng ngân sách | Xem báo cáo hiệu quả | Xem tổng hợp | Duyệt danh mục quà | Báo cáo chiến dịch & BI |
| Finance | Đồng duyệt chiến dịch vượt ngưỡng ngân sách **[Câu hỏi mở: ngưỡng]** | Không | Xem chi tiết | Duyệt điều chỉnh điểm | Báo cáo đối soát, xuất dữ liệu |
| CSKH | Xem | Không | Xem theo Nhà bán lẻ | Xem sổ cái, xử lý khiếu nại, tạo yêu cầu điều chỉnh | Không |
| Sales Rep | Không | Đặt đơn, check-in, kích hoạt Nhà bán lẻ | Xem hóa đơn điểm bán phụ trách | Xem điểm, tư vấn, xác nhận giao quà | KPI cá nhân |
| NPP Admin | Không | Nhận và duyệt đơn | Nạp, xem kết quả, sửa dòng lỗi, ánh xạ mã khách hàng | Xử lý đơn quà vật lý | Doanh số vùng phụ trách |
| Retailer (chủ) | Không | Không | Xem hóa đơn của mình | Đổi quà | Số dư, ví quà |
| Retailer (tài khoản phụ) | Không | Không | Xem hóa đơn của mình | Chỉ xem | Số dư |
| Kiểm toán | Xem | Không | Xem | Xem | Xem Audit Log và báo cáo, chỉ đọc |

Mọi quyền xem dữ liệu bị giới hạn theo khu vực (vùng/tỉnh/NPP) được gán cho tài khoản, trừ vai trò cấp quốc gia.
