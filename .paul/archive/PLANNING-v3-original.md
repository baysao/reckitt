### ĐẶC TẢ YÊU CẦU SẢN PHẨM (PRD V3): NỀN TẢNG TOÀN DIỆN LOYALTY SYSTEM & TRADE ECOSYSTEM (XÂY MỚI HOÀN CHỈNH GREENFIELD)

#### 1\. TỔNG QUAN HỆ THỐNG VÀ MỤC TIÊU PHẠM VI GREENFIELD

##### 1.1 Bối cảnh Chiến lược và Định hướng Greenfield

Nền tảng Quản trị Thương mại và Tích điểm Số toàn diện Loyalty System được thiết kế và định hướng phát triển theo mô hình Greenfield xây mới hoàn toàn. Thay vì chỉ xây dựng một ứng dụng tích điểm bề nổi phụ thuộc vào hạ tầng bên thứ ba, dự án quy hoạch một hệ sinh thái khép kín tự chủ 100% công nghệ. Nền tảng này tích hợp trọn vẹn từ khâu quản lý chiến dịch thương mại (Trade Management), tự động hóa bán hàng đi tuyến (Sales Force Automation), xử lý hóa đơn bán hàng từ hệ thống ERP của các Nhà phân phối, đến động cơ tính điểm bất biến và phân hệ đổi quà đa kênh thời gian thực.  
Hệ thống chịu trách nhiệm vận hành nghiệp vụ cho mạng lưới rộng lớn gồm hơn 30.000 Nhà bán lẻ trên toàn quốc, thuộc hai kênh phân phối trọng yếu của các Nhãn hàng (Brand) vận hành trên Loyalty System:

* **Kênh HEC (Health & Essential Care):**  Bao gồm khối Nhà thuốc tư nhân, Nhà thuốc chuỗi, Bệnh viện, Phòng khám và các Đại lý Bán sỉ sản phẩm y tế (như sản phẩm sát khuẩn, thuốc ngậm họng, chăm sóc sức khỏe...).  
* **Kênh CG (Consumer Goods):**  Bao gồm Kênh truyền thống GT (Tiệm tạp hóa, Đại lý GT) và Kênh hiện đại MT (Cửa hàng tiện lợi, siêu thị nhỏ) phân phối các ngành hàng tiêu dùng và dinh dưỡng (như sữa dinh dưỡng, chất tẩy rửa...).

##### 1.2 Các Chỉ số Hiệu năng & Cam kết Chất lượng Dịch vụ (KPIs & SLAs)

Hệ thống được thiết kế để đáp ứng các tiêu chuẩn kỹ thuật khắt khe, bảo đảm khả năng vận hành liên tục, chính xác tuyệt đối trong bài toán tài chính tích điểm và tối ưu hóa trải nghiệm người dùng cuối.  
Chỉ số / Tiêu chuẩn,Ngưỡng cam kết (SLA / Target),Giải pháp Kiến trúc Kỹ thuật Đáp ứng  
Thời gian phản hồi API (Latency),≤ 200ms cho 95% request thường; ≤ 3s cho giao dịch Đổi quà UrBox/Got It,Cấu hình Redis Caching tầng Gateway và cơ chế bất đồng bộ cho API bên thứ ba  
Tốc độ Xử lý Hóa đơn Batch (D-1),Xử lý 100% hóa đơn của 30.000 điểm bán hoàn tất trước 06:00 AM hằng ngày,Xử lý song song đa luồng (Multi-threading worker pools) với BullMQ và Redis  
Độ chính xác Sổ cái Điểm (Ledger),"100% không sai lệch, 0% rủi ro cộng trùng điểm (Idempotent 100%)",Ràng buộc UNIQUE(HashKey) tầng PostgreSQL DB và Distributed Lock Redis  
Mức độ Sẵn sàng Hệ thống (Uptime),99.9% Uptime (Thời gian downtime không quá 8.76 giờ/năm),"Hạ tầng Kubernetes Multi-AZ Deployment, PostgreSQL High Availability (HA) Cluster"  
Tải trọng Tối đa (Peak Load),Đáp ứng 5.000 Requests/Second (RPS) vào khung giờ cao điểm,Tự động mở rộng Pods (Horizontal Pod Autoscaler \- HPA) tầng Microservices

##### 1.3 Ngân sách Effort và Lộ trình Triển khai Tổng thể

Phạm vi mở rộng xây mới toàn bộ hệ thống (bao gồm TMA, SFA, ERP Connector, Core Engine, Multi-channel Redemption) được xác lập với ngân sách nguồn lực là  **463 man-days**  (kết hợp 428 man-days cơ sở và 35 man-days mở rộng scope Greenfield). Toàn bộ khối lượng công việc được triển khai trong thời gian  **14 tuần**  bởi đội ngũ chuyên trách 12 nhân sự.

#### 2\. KIẾN TRÚC KỸ THUẬT VÀ MÔ HÌNH LUỒNG DỮ LIỆU

##### 2.1 Cấu trúc Phân tầng Kỹ thuật (Layered Architecture Blueprint)

Nền tảng áp dụng kiến trúc  **Modular Monolith**  kết hợp khả năng sẵn sàng chuyển đổi  **Microservices-ready** . Cấu trúc hệ thống được chia làm 5 tầng tách biệt, bảo đảm tính độc lập dữ liệu và khả năng mở rộng linh hoạt theo tải trọng.

* **Tầng Giao diện Người dùng (UI Layer):**  
* Ứng dụng Di động cho Nhà bán lẻ (Retailer App): Xây dựng trên framework  **Flutter** , phát hành đồng thời trên iOS và Android.  
* Ứng dụng Di động cho Đại diện Kinh doanh (Sales Rep App): Xây dựng trên framework  **Flutter** , tối ưu hóa giao diện thao tác nhanh tại điểm bán và chế độ làm việc offline tạm thời.  
* Web Admin & TMA Portal: Xây dựng trên  **ReactJS / Next.js**  kết hợp Tailwind CSS, phục vụ ban quản trị Nhãn hàng (Brand Admin) và Quản trị viên Nhà phân phối.  
* **Tầng Cổng Kết nối Central Gateway (API Gateway Layer):**  
* Đảm nhiệm xác thực tập trung qua JWT / OAuth 2.0 Client Credentials.  
* Tích hợp Web Application Firewall (WAF), mã hóa kết nối chuẩn TLS 1.3, phân luồng Rate Limiting chống tấn công DDoS và ghi nhận Traffic Audit Logs.  
* **Tầng Nghiệp vụ Lõi (Core Business Services Layer):**  
* Bao gồm các mô-đun độc lập: Phân hệ TMA (Campaign & Rule Builder), Phân hệ SFA (Route & Order Engine), Phân hệ ERP NPP Engine (Invoice Receiver & Reversal), Core Loyalty Engine (Rule Execution & Append-only Ledger), Phân hệ Đổi quà Đa kênh (UrBox, Got It, Physical Products & Non-physical Privileges).  
* **Tầng Hàng đợi Bất đồng bộ (Async Messaging & Queue Layer):**  
* Sử dụng  **BullMQ**  trên nền tảng  **Redis Cluster**  để quản lý các tác vụ xử lý hàng loạt như nạp hóa đơn D-1, đẩy thông báo PUSH notification, retry tự động API đổi quà và xử lý dữ liệu báo cáo BI.  
* **Tầng Lưu trữ & Bảo mật Dữ liệu (Data & Security Layer):**  
* Cơ sở dữ liệu quan hệ  **PostgreSQL 16** : Lưu trữ Master Data, thông tin tài khoản và Sổ cái điểm bất biến (Point Ledger).  
* Cụm bộ nhớ đệm  **Redis 7 Cluster** : Cache cấu hình scheme, quản lý Distributed Lock cho giao dịch idempotency và lưu trữ phiên đăng nhập.  
* Bộ lưu trữ đối tượng  **S3 Compatible Storage** : Lưu trữ ảnh hóa đơn, tài liệu đào tạo HEC, tài nguyên POSM và hợp đồng điểm bán.

##### 2.2 Sơ đồ Các Luồng Dữ liệu Nghiệp vụ Nòng cốt (Core Data Flow Pipelines)

LUỒNG 1: TẠO VÀ ĐỒNG BỘ NGUYÊN TẮC KHUYẾN MÃI (TMA SCHEME SYNC)  
\[Trade Marketing\] ──\> (TMA Scheme Builder) ──\> \[Maker-Checker Approval\] ──\> (Redis Cache & Event Bus) ──\> \[Loyalty Rule Engine\]

LUỒNG 2: XỬ LÝ HÓA ĐƠN VÀ TÍNH ĐIỂM HẰNG NGÀY (INVOICE D-1 BATCH)  
\[NPP ERP (SAP/Lạc Việt)\] ──(SFTP/API D-1)──\> \[Integration Hub Receiver\] ──\> \[BullMQ Queue\] ──\> \[Rule Engine Validation\] ──\> \[PostgreSQL Ledger (Append-only)\]

LUỒNG 3: ĐỔI QUÀ VOUCHER ĐIỆN TỬ THỜI GIAN THỰC (REAL-TIME E-VOUCHER REDEMPTION)  
\[Retailer App\] ──(OTP Confirm)──\> \[Loyalty Gateway\] ──(Point Lock)──\> \[UrBox / Got It API\] ──(Code Issued)──\> \[Ledger Finalized & E-gift Display\]

LUỒNG 4: KHẤU TRỪ ĐIỂM HÓA ĐƠN TRẢ HÀNG (RETURN INVOICE REVERSAL)  
\[NPP ERP Return Invoice\] ──\> \[Integration Hub\] ──\> \[Ledger Original Lookup\] ──\> \[Proportional Point Deduction\] ──\> \[Write Negative Entry to Ledger\]

#### 3\. ĐẶC TẢ CHI TIẾT 6 PHÂN HỆ NGHIỆP VỤ NÒNG CỐT

##### 3.1 Phân hệ 1: TMA (Trade Management Application: Greenfield)

Phân hệ TMA đóng vai trò là "Bộ não điều phối chiến dịch" do phòng Trade Marketing trực tiếp vận hành.

* **F-TMA-01: Quản lý Chiến dịch & Scheme Khuyến mãi (Campaign & Scheme Management):**  
* Cho phép tạo chiến dịch khuyến mãi chi tiết với các trường thông tin: Mã chiến dịch, Tên chiến dịch, Mô tả, Kênh áp dụng (HEC / CG), Khu vực địa lý áp dụng (Vùng/Tỉnh/Thành), Danh sách Nhà phân phối tham gia, Ngày bắt đầu, Ngày kết thúc.  
* Thiết lập Hạn mức Ngân sách (Budget Cap): Quy định tổng số điểm hoặc tổng giá trị quà tặng tối đa được phép phát hành cho toàn chiến dịch.  
* **F-TMA-02: Bộ Cấu hình Quy tắc Điểm Linh hoạt (Flexible Rule Configurator Engine):**  
* Quy tắc Tích điểm Doanh số (Rule B1): Cho phép cấu hình tích điểm theo bậc thang doanh số hóa đơn (ví dụ: Đơn hàng ≥ 500.000đ tặng 50 điểm, ≥ 1.000.000đ tặng 120 điểm) hoặc theo tỷ lệ cố định (ví dụ: 1 điểm cho mỗi 10.000đ mua hàng).  
* Quy tắc Thưởng SKU & Combo SKU (Rule B2): Cấu hình thưởng thêm điểm khi hóa đơn chứa các SKU chiến lược hoặc đạt đủ cơ cấu bộ Combo (ví dụ: Mua 3 thùng SKU A \+ 2 thùng SKU B 500ml nhận thêm 300 điểm thưởng).  
* Quy tắc Danh sách Loại trừ (Rule B3 \- Blacklist/Whitelist): Cho phép nạp danh sách Excel loại trừ các SKU giá vốn thấp hoặc loại trừ các điểm bán thuộc chuỗi MT đặc thù không tham gia chương trình.  
* **F-TMA-03: Quy trình Phê duyệt Đa tầng (Maker-Checker Approval Workflow):**  
* Áp dụng quy trình duyệt 2 bước bắt buộc: Nhân viên Trade Marketing cấu hình chiến dịch (Maker), Quản lý Trade Marketing hoặc Bộ phận Tài chính kiểm tra và phê duyệt (Checker).  
* Hệ thống tự động thực hiện kiểm tra xung đột quy tắc (Rule Conflict Check) để cảnh báo nếu chiến dịch mới trùng lấp thời gian hoặc chồng chéo tỷ lệ điểm với các chiến dịch đang chạy.  
* **F-TMA-04: Kiểm soát Ngân sách & Cảnh báo Tự động (Budget Control & Alerting):**  
* Theo dõi tiến độ tiêu nạp ngân sách điểm theo thời gian thực.  
* Tự động gửi cảnh báo qua Email/Notification cho Trade Manager khi chiến dịch đạt 80% ngân sách cap. Tự động tạm dừng (Pause) tính điểm đối với các hóa đơn mới khi chiến dịch đạt 100% ngân sách cap.

##### 3.2 Phân hệ 2: Newspage SFA (Sales Force Automation: Greenfield)

Phân hệ SFA là công cụ tác nghiệp di động toàn diện cho đội ngũ đại diện kinh doanh (Sales Rep) của Nhãn hàng khi thực hiện thăm điểm bán trên tuyến.

* **F-SFA-01: Quản lý Lịch trình & Đi tuyến Điểm bán (Route Planning & GPS Check-in):**  
* Quản lý danh sách tuyến bán hàng hằng ngày (MCP \- Master Coverage Plan) của từng Sales Rep.  
* Tích hợp định vị GPS Geofencing: Yêu cầu Sales Rep check-in trong bán kính tối đa 50m tính từ tọa độ Nhà thuốc hoặc Tiệm tạp hóa.  
* Cung cấp danh sách công việc cần hoàn thành tại điểm bán: Kiểm tồn kho, Chụp ảnh trưng bày POSM, Kiểm tra số dư điểm Loyalty, Gợi ý đơn hàng mới.  
* **F-SFA-02: Đặt hàng tại Điểm bán & Đẩy Đơn về ERP NPP (Field Order Creation):**  
* Cho phép Sales Rep tạo đơn đặt hàng trực tiếp trên app di động khi tư vấn cho chủ nhà thuốc / tạp hóa.  
* Đơn hàng sau khi tạo được tự động gửi qua API đến Phân hệ ERP của Nhà phân phối phụ trách địa bàn để nhân viên kho NPP phê duyệt và xuất hóa đơn.  
* **F-SFA-03: Trợ lý Tư vấn Loyalty cho Sales Rep (Rep Loyalty Advisor & Target Bar):**  
* Tự động đồng bộ số dư điểm chốt, hạng hội viên hiện tại và lịch sử đổi quà của điểm bán đang ghé thăm.  
* Hiển thị thanh tiến độ đạt mốc thưởng chiến dịch (Target Bar), ví dụ:  *"Nhà thuốc An Đức còn thiếu 250.000đ doanh số trong tháng để đạt mốc thưởng 1.000 điểm VIP"* . Gợi ý danh sách SKU khuyến mãi phù hợp để Sales Rep tư vấn nâng giá trị đơn hàng.

##### 3.3 Phân hệ 3: Phân hệ ERP Nhà phân phối & Xử lý Hóa đơn (NPP Subsystem & Invoice Engine)

Mô-đun trung gian chịu trách nhiệm thu gom, chuẩn hóa và xử lý dữ liệu giao dịch mua/trả hàng từ các hệ thống ERP (SAP, Lạc Việt, Fast...) của các Nhà phân phối độc lập.

* **F-ERP-01: Tiếp nhận & Chuẩn hóa Hóa đơn Bán hàng D-1 (Sales Invoice Ingestion Engine):**  
* Hỗ trợ hai phương thức nạp dữ liệu: Đẩy file định kỳ hằng ngày qua thư mục bảo mật  **SFTP**  (file CSV/XML) hoặc gọi trực tiếp qua  **REST API Batch Gateway**  trước 02:00 AM hằng ngày.  
* Cấu trúc dữ liệu hóa đơn bắt buộc chuẩn hóa bao gồm các trường:  
* npp\_code: Mã Nhà phân phối cấp hàng.  
* retailer\_code: Mã Khách hàng / Nhà bán lẻ trên hệ thống SFA.  
* invoice\_number: Số hóa đơn GTGT hoặc số chứng từ bán hàng.  
* invoice\_date: Ngày xuất hóa đơn (YYYY-MM-DD HH:mm:ss).  
* line\_item\_id: Thứ tự dòng sản phẩm trong hóa đơn.  
* sku\_code: Mã sản phẩm chuẩn của Nhãn hàng.  
* quantity: Số lượng sản phẩm bán ra.  
* unit\_price: Đơn giá bán chưa thuế / sau thuế.  
* total\_amount: Thành tiền dòng sản phẩm.  
* **F-ERP-02: Xử lý Hóa đơn Trả hàng & Tính Khấu trừ Điểm (Return Invoice Processing Engine):**  
* Tiếp nhận dữ liệu hóa đơn trả hàng (Return Invoice / Credit Note) từ NPP.  
* Áp dụng Quy tắc Khấu trừ điểm (Rule B4):  
* **Trả hàng toàn phần (100% Return):**  Hệ thống tra cứu hóa đơn bán gốc trong Sổ cái Ledger và sinh ra giao dịch âm trừ đúng 100% số điểm đã cộng trước đó.  
* **Trả hàng một phần (Partial Return):**  Hệ thống tính toán tỷ lệ giá trị mặt hàng bị trả lại so với tổng đơn gốc để thực hiện khấu trừ số điểm thưởng tương ứng theo tỷ lệ.  
* **F-ERP-03: Đồng bộ Đơn hàng Đổi quà Vật lý 0đ (Physical Reward Order Fulfillment Sync):**  
* Tiếp nhận các đơn đặt hàng đổi quà sản phẩm vật lý (đơn 0đ) từ Phân hệ Loyalty.  
* Chuyển thông tin đơn quà về ERP của Nhà phân phối phụ trách địa bàn để xuất kho sản phẩm của Nhãn hàng và phân công Sales Rep/giao hàng vận chuyển tới nhà bán lẻ kèm chuyến hàng thương mại gần nhất.

##### 3.4 Phân hệ 4: Core Loyalty Engine & Sổ cái Ledger Bất biến (Immutable PostgreSQL Ledger)

Động cơ tính điểm trung tâm áp dụng các nguyên tắc kế toán tài chính khắt khe nhất nhằm bảo đảm dữ liệu sổ cái tuyệt đối không bị sai lệch hoặc thao túng.

* **F-COR-01: Động cơ Quy tắc Tính điểm Tự động (Dynamic Rule Engine Execution):**  
* Quy trình kiểm tra tuần tự 5 bước của Rule Engine khi nhận dữ liệu dòng hóa đơn:  
* Kiểm tra Ngày hóa đơn có nằm trong thời gian hiệu lực của chiến dịch TMA?  
* Kiểm tra Mã Nhà bán lẻ và Mã SKU có nằm trong Danh sách Loại trừ (Rule B3)?  
* Kiểm tra Hạn mức tích điểm tối đa theo ngày/tuần/tháng của Nhà bán lẻ (Rule B6 Caps)?  
* Áp dụng công thức tính điểm thưởng Doanh số (Rule B1) và Điểm thưởng Combo SKU (Rule B2).  
* Phát hành lệnh ghi nhận giao dịch vào Sổ cái Point Ledger.  
* **F-COR-02: Thiết kế Cơ sở Dữ liệu Sổ cái Bất biến (Append-only Ledger Database Schema):**  
* Bảng dữ liệu point\_ledger trên PostgreSQL được thiết kế theo nguyên tắc chỉ ghi thêm (Append-only). Tuyệt đối cấm các câu lệnh UPDATE hoặc DELETE trên bảng này.  
* Cấu trúc bảng point\_ledger chi tiết:

Tên Trường (Field Name),Kiểu Dữ liệu (Data Type),Mô tả Nghiệp vụ & Ràng buộc  
transaction\_id,UUID,Khóa chính tự động sinh (Primary Key)  
retailer\_id,VARCHAR(50),Mã Nhà bán lẻ (Index)  
invoice\_number,VARCHAR(100),Mã số hóa đơn GTGT gốc  
line\_item\_id,INT,Số dòng sản phẩm trong hóa đơn  
scheme\_id,VARCHAR(50),Mã chiến dịch TMA áp dụng  
rule\_id,VARCHAR(50),Mã quy tắc tính điểm áp dụng  
transaction\_type,ENUM,"EARN (Cộng điểm), REDEEM (Trừ điểm đổi quà), RETURN\_DEDUCTION (Trừ điểm trả hàng), EXPIRE (Điểm hết hạn), REFUND (Hoàn điểm lỗi)"  
points\_amount,BIGINT,"Số điểm biến động (Số dương đối với cộng/hoàn điểm, số âm đối với trừ điểm/trả hàng)"  
balance\_after,BIGINT,Số dư điểm chốt ngay sau khi giao dịch hoàn tất  
idempotency\_hash,VARCHAR(64),Chuỗi Hash duy nhất chống cộng trùng (UNIQUE CONSTRAINT)  
created\_at,TIMESTAMPTZ,Thời điểm ghi nhận giao dịch vào cơ sở dữ liệu

* **F-COR-03: Cơ chế Chống Cộng trùng Điểm Tuyệt đối (100% Idempotent Handling):**  
* Thuật toán tạo chuỗi Hash duy nhất: idempotency\_hash \= SHA256(npp\_code \+ "-" \+ invoice\_number \+ "-" \+ line\_item\_id \+ "-" \+ rule\_id \+ "-" \+ transaction\_type).  
* Cơ chế xử lý: Ràng buộc UNIQUE(idempotency\_hash) ở tầng Database kết hợp với  **Distributed Lock (Redis Redlock)**  trong thời gian xử lý. Nếu một dòng hóa đơn bị nạp lại nhiều lần do lỗi mạng hoặc chạy re-run file D-1, câu lệnh INSERT sẽ bị từ chối ở tầng DB mà không sinh thêm bất kỳ điểm trùng nào.  
* **F-COR-04: Cơ chế Giải quyết Số dư Điểm Âm (Negative Balance Resolution Protocol):**  
* Khi xuất hiện hóa đơn trả hàng làm phát sinh điểm âm, nhưng Nhà bán lẻ đã sử dụng hết điểm trước đó (Current Balance \< 0):  
* Hệ thống chấp nhận lưu trạng thái số dư âm trên Sổ cái Ledger.  
* Khóa tạm thời chức năng Đổi quà (Redemption Lock) trên App di động của Nhà bán lẻ.  
* Tự động thực hiện cơ chế trích trừ bù điểm âm (Auto-offsetting) vào các hóa đơn mua hàng phát sinh tiếp theo của Nhà bán lẻ cho đến khi số dư điểm tổng chuyển về số dương.

##### 3.5 Phân hệ 5: Đa kênh Đổi quà & Tích hợp Đối tác (Multi-Channel Redemption Engine)

Phân hệ đổi quà hỗ trợ 3 hình thức phần thưởng phong phú, đáp ứng nhu cầu đa dạng của các chủ nhà thuốc và tiệm tạp hóa.

* **F-RED-01: Tích hợp API Real-time với UrBox & Got It (E-Voucher Redemption):**  
* Tích hợp trực tiếp qua kết nối REST API bảo mật với hai đối tác E-voucher hàng đầu Việt Nam là UrBox và Got It.  
* **Quy trình Đổi quà 3 Bước Real-time (SLA \< 3 giây):**  
* **Khóa điểm Tạm giữ (Point Hold):**  Khi Nhà bán lẻ chọn voucher và nhập mã PIN/OTP trên App, hệ thống tạo bản ghi tạm giữ số điểm tương ứng trong Redis Cache.  
* **Gọi API Cấp Code Đối tác:**  System gửi REST API request đăng ký cấp E-voucher tới UrBox/Got It.  
* **Chốt giao dịch (Commit Transaction):**  Nếu đối tác phản hồi mã Voucher thành công (HTTP 200 OK), hệ thống chốt trừ điểm chính thức trên PostgreSQL Ledger và hiển thị mã E-voucher (mã Barcode/QR Code) trực tiếp trên App Nhà bán lẻ.  
* **Xử lý Ngoại lệ (Auto Rollback & Retry):**  Nếu API đối tác bị timeout (sau 5 giây) hoặc trả về lỗi hết tồn kho (Out of Stock), hệ thống tự động giải phóng số điểm tạm giữ, hoàn điểm 100% về tài khoản Nhà bán lẻ và ghi log nhật ký sự cố.  
* **F-RED-02: Đổi Sản phẩm Vật lý của Nhãn hàng (Giao qua Nhà phân phối):**  
* Cho phép Nhà bán lẻ dùng điểm tích lũy để đổi lấy các gói quà tặng sản phẩm vật lý của Nhãn hàng (như thùng, lô, hộp sản phẩm...).  
* **Luồng xử lý đơn quà 0đ:**  Khi xác nhận đổi quà vật lý, hệ thống trừ điểm trên Ledger \-\> Sinh đơn hàng quà tặng 0đ \-\> Đẩy thông tin đơn sang Phân hệ SFA và ERP của Nhà phân phối phụ trách địa bàn \-\> Nhà phân phối đóng gói sản phẩm và phân công nhân viên giao kèm đơn hàng mua gần nhất \-\> Nhà bán lẻ ký nhận trên App SFA để hoàn tất đơn đổi quà.  
* **F-RED-03: Ưu đãi Phi vật lý & Đặc quyền Thương hiệu (Non-Physical Privileges):**  
* **Chương trình Đào tạo Y Dược Chuyên sâu (HEC Training Academy):**  Nhà thuốc HEC có thể dùng điểm đổi vé tham dự các khóa đào tạo trực tuyến/trực tiếp do Nhãn hàng phối hợp với các Đại học Y Dược tổ chức (cấp chứng chỉ cập nhật kiến thức chuyên môn Dược).  
* **Đặc quyền Hạng Hội viên (Tier Status Upgrade):**  Đổi điểm để nâng cấp tốc độ lên hạng Hội viên VIP (Vàng/Kim Cương), mở khóa các đặc quyền: Được nhân hệ số điểm thưởng (Multiplier 1.2x \- 1.5x) trong các chiến dịch tiếp theo, ưu tiên thời gian giao hàng và tài trợ vật phẩm trưng bày POSM cao cấp.  
* **Gói Dịch vụ & Bảo hiểm:**  Đổi điểm lấy các gói bảo hiểm tài sản/sức khỏe cho chủ nhà thuốc hoặc các gói phần mềm quản lý nhà thuốc/tạp hóa do Nhãn hàng hợp tác tài trợ.

##### 3.6 Phân hệ 6: Trải nghiệm Người dùng (Mobile Retailer App & Admin Web Portal)

* **F-UI-01: App Mobile Nhà bán lẻ (Retailer App \- Flutter):**  
* **Đăng nhập & Xác thực:**  Đăng nhập qua Số điện thoại \+ OTP SMS / Biometric (Vân tay, FaceID).  
* **Trang chủ Loyalty:**  Hiển thị nổi bật Số dư điểm chốt, Hạng hội viên, Thanh tiến độ mốc thưởng chiến dịch đang diễn ra và Banner chiến dịch khuyến mãi mới nhất.  
* **Tra cứu Sổ cái Điểm:**  Cho phép xem chi tiết nhật ký biến động điểm theo từng hóa đơn, từng dòng sản phẩm và từng chương trình tích điểm.  
* **Kho Voucher & Đổi quà:**  Tìm kiếm và đổi quà thời gian thực (E-voucher, Sản phẩm vật lý, Khóa học HEC). Lưu trữ danh sách E-voucher đã đổi trong "Ví quà tặng" với mã QR/Barcode tiện dụng.  
* **Thông báo Push Notification:**  Nhận thông báo thời gian thực khi được cộng điểm hóa đơn mới, thông báo chiến dịch sắp kết thúc hoặc nhắc nhở điểm sắp hết hạn.  
* **F-UI-02: Web Admin Portal (Brand & NPP Admin \- ReactJS):**  
* **Dashboard Phân tích Tổng quan:**  Biểu đồ theo dõi tổng điểm phát hành, tổng điểm đã đổi, tỷ lệ đổi quà theo từng kênh (HEC vs CG), từng vùng địa lý và từng Nhà phân phối.  
* **Trung tâm Cấu hình TMA & Scheme:**  Màn hình trực quan cho phép tạo chiến dịch, cài đặt quy tắc tính điểm, nạp file Excel loại trừ và thực hiện quy trình duyệt Maker-Checker.  
* **Quản lý Danh mục Quà tặng & Kho Voucher:**  Quản lý danh mục E-voucher UrBox/Got It, cấu hình hạn mức đổi sản phẩm vật lý và theo dõi tồn kho quà tặng.  
* **Quản lý Tài khoản & Phân quyền RBAC:**  Phân quyền người dùng chi tiết theo từng vai trò và khu vực quản lý.  
* **Xuất Báo cáo & Tra cứu Audit Log:**  Trích xuất báo cáo đối soát tài chính, báo cáo hiệu quả chiến dịch và xem nhật ký thao tác người dùng hệ thống.

#### 4\. MA TRẬN PHÂN QUYỀN (RBAC) VÀ TIÊU CHUẨN AN TOÀN BẢO MẬT

##### 4.1 Ma trận Phân quyền Truy cập (Role-Based Access Control Matrix)

Hệ thống thiết lập ma trận phân quyền chặt chẽ cho 5 nhóm người dùng chính, bảo đảm tính riêng tư dữ liệu và tuân thủ nguyên tắc quyền tối thiểu (Least Privilege).  
Phân nhóm Vai trò (Role),Chức năng Phân hệ TMA,Chức năng Phân hệ SFA,Xử lý Hóa đơn NPP,Đổi quà & Quản lý Điểm,Báo cáo & Quản trị System  
Super Admin (Loyalty System IT),Toàn quyền cấu hình/duyệt,Toàn quyền giám sát,Toàn quyền cấu hình kết nối,Toàn quyền điều chỉnh,Toàn quyền hệ thống & Audit Logs  
Trade Marketing (Nhãn hàng),Tạo & Duyệt Scheme,Xem báo cáo hiệu quả,Xem dữ liệu hóa đơn tổng hợp,Quản lý Danh mục Quà & Ngân sách,Xem Báo cáo Chiến dịch & BI  
Sales Rep (Nhãn hàng/NPP),Không có quyền,Tạo đơn / GPS Check-in,Xem hóa đơn điểm bán phụ trách,Xem điểm & Tư vấn cho điểm bán,Xem Báo cáo KPI Cá nhân  
NPP Admin (Nhà phân phối),Không có quyền,Tiếp nhận & Duyệt đơn,Nạp / Xác nhận Hóa đơn D-1,Phê duyệt & Giao đơn quà vật lý,Xem Báo cáo Doanh số Vùng  
Retailer (Nhà bán lẻ),Không có quyền,Không có quyền,Xem lịch sử hóa đơn mua hàng,Đổi quà (E-voucher/Hàng/Phi vật lý),Xem Số dư Điểm & Ví Voucher

##### 4.2 An toàn Bảo mật & Tuân thủ Bảo vệ Dữ liệu

* **Mã hóa Dữ liệu (Data Encryption):**  
* Mã hóa toàn bộ dữ liệu lưu trữ (Data-at-rest) bằng thuật toán  **AES-256**  trên PostgreSQL DB và S3 Storage.  
* Mã hóa toàn bộ dữ liệu trên đường truyền (Data-in-transit) bằng TLS 1.3 và HTTPS.  
* **Bảo vệ Kết nối API (API Security):**  
* Áp dụng chuẩn  **OAuth 2.0 Client Credentials**  kết hợp API Key và IP Whitelisting cho tất cả kết nối giữa Integration Hub với hệ thống ERP NPP, UrBox và Got It.  
* Tích hợp cơ chế Ký số Request (HMAC-SHA256 Signature) ngăn chặn nguy cơ giả mạo dữ liệu giao dịch.  
* **Hệ thống Lịch sử Kiểm toán (Audit Log Engine):**  
* Ghi nhận 100% các hành vi tác động hệ thống: Tạo/Sửa/Duyệt chiến dịch TMA, thay đổi số dư điểm thủ công (Manual Adjustment), đăng nhập Admin và xuất báo cáo dữ liệu.  
* Nhật ký Audit Log được lưu trữ riêng biệt trên cơ sở dữ liệu chỉ đọc (Read-only) và được sao lưu tự động để phục vụ kiểm toán tài chính hằng năm.

#### 5\. KẾ HOẠCH PHÁT TRIỂN, PHÂN BỔ NGUỒN LỰC VÀ LỘ TRÌNH 14 TUẦN

##### 5.1 Phân bổ Nguồn lực Kỹ thuật Chi tiết (Effort Breakdown: 463 Man-days)

Tổng ngân sách nguồn lực  **463 man-days**  được phân bổ tối ưu cho đội ngũ 12 nhân sự chuyên trách nhằm hoàn thành trọn vẹn 6 phân hệ Greenfield trong 14 tuần làm việc.  
Vị trí Nhân sự chuyên trách,Số lượng,Trách nhiệm Kỹ thuật & Nghiệp vụ Nòng cốt,Tổng Man-days  
Project Manager / Scrum Master,1,"Quản lý tiến độ dự án, tổ chức Sprint, điều phối giữa Nhãn hàng, NPP, UrBox & Got It",45  
Solution Architect / Lead Tech,1,"Thiết kế Kiến trúc Tổng thể, Thiết kế Database Ledger, Security & Algorithms",50  
Senior Backend Engineers (NodeJS/NestJS),3,"Phát triển Phân hệ TMA, SFA Backend, ERP Engine, Core Ledger, UrBox/Got It APIs",140  
Senior Frontend/Mobile Engineers (Flutter/React),3,"Xây dựng App Retailer (Flutter), App Sales Rep (Flutter) và Web Admin Portal (ReactJS)",120  
QA / QC Engineers,2,"Kiểm thử Chức năng (Manual Test), Automation Test, Stress Test 5.000 RPS & Security Test",65  
DevOps & Infrastructure Specialist,2,"Thiết lập hạ tầng CI/CD, Kubernetes Cluster, PostgreSQL HA Cluster, WAF & Monitoring",43  
TỔNG CỘNG NGUỒN LỰC,12,Hoàn thành toàn bộ hệ thống Greenfield trong 14 tuần triển khai,463

##### 5.2 Lộ trình Triển khai 14 Tuần theo 7 Sprints (Implementation Roadmap)

* **Sprint 1 (Tuần 01 \- 02): Khởi tạo Hạ tầng & Kiến trúc Core Ledger Base**  
* Khởi tạo môi trường Cloud (AWS/Azure), thiết lập Kubernetes Cluster, PostgreSQL HA Cluster và Redis Cluster.  
* Xây dựng Cơ sở dữ liệu Sổ cái Bất biến point\_ledger và cơ chế Chống cộng trùng Idempotency Hash.  
* **Sprint 2 (Tuần 03 \- 04): Phát triển Phân hệ TMA Built-in & Rule Engine Lõi**  
* Xây dựng giao diện Web Admin cho TMA Scheme Builder và Bộ cấu hình quy tắc (Rule Configurator B1, B2, B3).  
* Phát triển luồng phê duyệt Maker-Checker và kiểm tra xung đột chiến dịch.  
* **Sprint 3 (Tuần 05 \- 06): Phát triển Phân hệ SFA Built-in & Trợ lý Loyalty**  
* Phát triển ứng dụng di động Flutter cho Sales Rep: Đặt hàng tại điểm bán, GPS Check-in và Lịch trình đi tuyến (MCP).  
* Tích hợp thanh tiến độ Target Bar và thông tin điểm Loyalty trên giao diện Sales Rep.  
* **Sprint 4 (Tuần 07 \- 08): Phát triển Phân hệ ERP NPP Engine & Xử lý Hóa đơn D-1**  
* Xây dựng cổng tiếp nhận dữ liệu hóa đơn bán/trả hàng qua SFTP và REST API Batch.  
* Phát triển công cụ xử lý khấu trừ điểm hóa đơn trả hàng (Rule B4) và cơ chế xử lý điểm âm.  
* **Sprint 5 (Tuần 09 \- 10): Tích hợp Đổi quà Đa kênh (UrBox, Got It, Quà Vật lý NPP & Ưu đãi HEC)**  
* Tích hợp REST API Real-time với UrBox và Got It (Quy trình 3 bước: Lock \-\> Issue \-\> Commit).  
* Xây dựng luồng xử lý đơn quà sản phẩm vật lý 0đ chuyển sang ERP NPP và mô-đun đăng ký khóa học HEC / Nâng hạng VIP.  
* **Sprint 6 (Tuần 11 \- 12): Hoàn thiện App Retailer, Web Admin & Kiểm thử UAT**  
* Hoàn thiện toàn bộ giao diện App Retailer (Flutter) và Web Admin Portal (ReactJS).  
* Tổ chức kiểm thử người dùng (UAT) với sự tham gia của đại diện phòng Trade Marketing của Nhãn hàng, Nhà phân phối và Nhà thuốc thử nghiệm.  
* **Sprint 7 (Tuần 13 \- 14): Kiểm thử Tải trọng (Stress Test), Chuyển giao System & Golive**  
* Thực hiện kiểm thử tải trọng (Stress Test / Performance Test) đạt ngưỡng 5.000 RPS.  
* Đóng gói mã nguồn, chuyển giao tài liệu vận hành Kỹ thuật & Golive chính thức toàn quốc.

#### 6\. KẾT LUẬN VÀ SẢN PHẨM BÀN GIAO

Bản PRD V3 này đóng vai trò là tài liệu đặc tả kỹ thuật tiêu chuẩn cao nhất cho dự án Xây dựng Nền tảng Quản trị Thương mại và Tích điểm Số Loyalty System. Việc hiện thực hóa chính xác các phân hệ chức năng, kiến trúc Sổ cái bất biến và cơ chế đổi quà đa kênh trong tài liệu sẽ mang lại cho Loyalty System một hệ thống công nghệ hoàn toàn tự chủ, bảo đảm an toàn tài chính tuyệt đối và thúc đẩy mạnh mẽ tăng trưởng doanh số trên mạng lưới 30.000 nhà bán lẻ toàn quốc.  

---
**Graduated:** 2026-11-14
**Location:** C:/Users/Dell/project/reckitt (root project)
**README:** C:/Users/Dell/project/reckitt/README.md
