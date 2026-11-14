# OpenDesign batches: Loyalty System

Source spec: [specs/loyalty-system.md](../specs/loyalty-system.md)

Visual blockers being resolved, from the Stage 7
[critic report](../reviews/loyalty-system/critic_report.md):

| Finding | Topic |
|---|---|
| B1 | idea per surface |
| B2 | states |
| B3 | gates |
| M1 | accent contrast |
| M2 | type and numbers |
| M3 | copy |
| M4 | imagery |

## How the work is split

The batches follow the Stage 8 scope ruling. The core loop comes first.
Surfaces for the gated modules (SFA, gifts, migration) come later and stay
light.

Each project has one design system. Every batch repeats the same palette,
type and tab pattern. There are three projects, one per audience:

| Project | Platform |
|---|---|
| Shop app | Flutter, mobile 390x844 |
| Rep app | Flutter, mobile 390x844 |
| Admin and distributor portal | Next.js, desktop 1440x900, down to 390 |

## Shop app project

### Status (2026-11-14)

*   **Batch 1: done.** 7 screens. Two quality fixes were applied:
    *   the voucher code was clipped;
    *   the Trang chủ gaps were missing.
*   **Batch 2: done.**
    *   OpenDesign restarted twice during this batch, so it was re-run as
        two runs (2a and 2b).
    *   It added screens 8 to 13.
    *   One quality fix was applied: brand names on Tài khoản were wrapping.
*   **Batch 3: done.** The rep app has 6 screens. Two quality fixes were
    applied:
    *   a button label was not centred;
    *   a status icon had no gap before its text.
*   **Batch 4: done.** The admin core has 7 screens. Two quality fixes were
    applied, both for content overflowing its container:
    *   the ledger table was clipped;
    *   a simulation tile was too narrow for its value.
*   **Batch 5: done.** 5 more admin and portal screens. Two quality fixes were applied:
    *   the pending-redemption copy said points were refunded after 6 checks, which contradicts the spec; it now says points are held for 24 hours and the case then goes to Support;
    *   a portal column was clipped.
*   **Stage 6: done.** `DESIGN.md`, `tokens.json` and `tailwind.config.js` for each surface.
*   **Stage 7: done.** All 31 screens are exported here, each with a screenshot in `screens/`.

QA screenshots are in `../research/qa-*.png`.

### Batch 1: shop app core loop (run 1)

1. Đăng nhập (phone, then 6-digit code)
2. Chọn nhãn hàng (brand switcher)
3. Trang chủ (balance, progress to target, expiring points, ways to earn)
    *   variant: first morning, before any batch has run
    *   variant: negative balance, redemption locked
4. Lịch sử điểm (ledger by day, explanation bottom sheet)
    *   variant: empty
5. Đổi quà (e-voucher catalogue, PIN confirm)
    *   variant: loading
6. Đổi quà, đang xử lý (PENDING)
7. Ví quà (voucher with QR code)

### Batch 2: shop app support and edges (run 2, same project)

1. Khiếu nại (complaint linked to a ledger entry)
2. Thông báo (notification list: earned, deducted with reason, expiring
   soon, voucher issued or pending)
3. Tài khoản (profile, linked brands, PIN reset, biometric toggle, sign out)
4. Network error and stale-data states across Trang chủ and Ví quà
5. Đổi quà thất bại (partner confirmed failure, points released)
6. Physical gift order status (gated module: light, for the later release)

## Rep app project

### Batch 3: rep app (run 3, new project, same tokens)

1. Tuyến hôm nay (today's route list, offline banner)
2. Check-in (map placeholder, 50 m rule, outside-radius exception with
   reason and photo)
3. Chi tiết điểm bán (balance, tier, target gap with "as of" time, suggested
   products)
4. Tạo đơn hàng (order entry, offline save)
5. Đồng bộ (sync queue, retry, conflict-free list)
6. Kích hoạt điểm bán (activate a shop: phone match, one-time code
   confirmation)

## Admin and distributor portal project

### Batch 4: admin core (run 4, new project, desktop)

1. Dashboard (points issued, redeemed and outstanding; budget use; late
   files; reconciliation status)
2. Campaign list
3. Campaign editor (segmented rule-type cards, simulation result, budget)
4. Approval queue (maker-checker)
5. Intake (files per distributor, processing report, unmapped, conflict and
   invalid queues)
6. Shop ledger (signed entries with explanation, properties rail)
7. Reconciliation report

### Batch 5: admin operations and portal (run 5, same project)

1. Redemptions (including the PENDING queue)
2. Support cases and adjustment request (maker-checker)
3. Settings (roles, branding with accent contrast check, feature switches)
4. Distributor portal (upload, processing report, mapping requests)
5. Admin at 390px (dashboard and approval queue, phone layout)

## Acceptance per batch

A batch is accepted when all of these hold:

*   at least 80% of its screens are acceptable;
*   the text is in Vietnamese;
*   the palette is correct and only one filled button is used;
*   status is shown with an icon plus text;
*   no item from the research notes' avoid list appears;
*   the console shows no errors.
