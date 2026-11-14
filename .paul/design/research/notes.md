# Research notes: Loyalty System screens

Source: [reference board](../reference-board-loyalty-system.md) and the
[Linear taste file](../taste/linear.app.md). No new browsing was done; the
screenshots here are copies of `../refs/`.

## Direction

The direction is **Quiet ledger**: neutral light surfaces, numbers in ink,
one tenant accent colour. The accent is used for status and for the single
primary action only. On the shop app alone, one warm moment is allowed when
points arrive.

## Patterns to borrow

| Screenshot | Pattern to borrow |
|---|---|
| `linear.png` | **Properties rail** on a detail view: label and value rows for status, owner, budget and version. **Sidebar** with quiet section labels. **Accent** only on one meaningful mark. **Depth** from 1px hairlines, not shadows. |
| `drib-fieldsales-shot7.png` | Every dashboard card carries a **one-line plain description** of what it measures. **Pipeline stages** shown as columns with an amount and a count. A **filter bar** for the whole board. |
| `drib-fieldsales-shot8.png` | **Segmented cards** for choosing a rule type, with the selection shown by border plus check mark plus label. A **hint above the input** ("Last similar campaign issued 1.2M points"). **Quick-pick chips** for amounts. |
| `drib-points-shot25.png` | **Ledger rows**: reason in plain words on the left, signed amount on the right (+200, -120), grouped under day headers. A **balance card** with a thin progress bar to the next target. **One-field phone login** with a single "Send a code" action. |
| `drib-admin-shot14.png` | **Tabular, monospaced figures** for points and VND, so reconciliation columns line up. One **signal colour** reserved for "needs action". **Counts in section headings** ("Pending /9"). |
| `grab-rewards.png`, `grab-rewards-scroll.png` | **"Ways to earn" captions**: action on line one, reward on line two. A **consistent coin mark** on every earning element. This is visual language shop owners in Vietnam already know. |
| `drib-loyalty-shot3.png` | A **greeting plus balance header** ("Nhà thuốc An Khang, hôm nay bạn có 5.240 điểm"). **Offer cards** with partner logo, value and the number left in stock. A **shortcut to the member QR code**. |
| `kiotviet.png`, `kiotviet-scroll.png` | **Vietnamese typography** with stacked diacritics working at display size. Plain-language **business type labels** ("Nhà thuốc", "Tạp hóa"). An SME register that shop owners already use. |

## Patterns to avoid

*   **Dark-only defaults.** Shop counters are brightly lit, so the base is
    light.
*   **Mascots, 3D illustration sets per action, and full-bleed hero brand
    colour.** None of these scales across tenants.
*   **Spin wheels and gamble mechanics.** Random rewards may fall under
    promotion law.
*   **Hexagon menus.**
*   **Icon-only rail navigation in the admin.**
*   **Pie charts.**
*   **Gradient-filled stage charts.**
*   **Dot-matrix decoration.**
*   **Stock photography.**
*   **Purple or indigo gradients.**
*   **Glassmorphism.**
*   **Emoji.**

## Screen decisions carried in from the spec

*   **Locale.** Vietnamese, `vi-VN`. Money in VND is written `1.250.000 ₫`.
    Points are written `5.240 điểm`. Dates are written `14/11/2026`. Time
    zone is +07:00.
*   **Data timing.** Points arrive in a nightly batch. Every balance shows
    "Cập nhật lúc 06:00, 14/11".
*   **Redemption states.** A redemption can be PENDING ("Đang xử lý") and
    can be blocked by a negative balance.
*   **Multi-brand.** One shop app with a brand switcher. The tenant's accent
    colour is applied at runtime.
