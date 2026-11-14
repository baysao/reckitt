# Reference Board: Loyalty System (retailer app, sales rep app, web admin)

date: 2026-11-14
brief: app (3 surfaces: Flutter retailer app, Flutter sales rep field app, React web admin) · production-credible · multi-brand white-label (each tenant brand swaps its colour and logo; no existing tokens or brand guide) · audience: Vietnamese pharmacy and grocery owners, field reps, brand and distributor staff · motion: subtle
coverage: partial (Mobbin requires a login: search URL returned 404 and discover page shows only the marketing hero; Pinterest not searched, no logged-in session available. Screenshots taken with headless Chrome, not the user's browser)
platforms: Dribbble (search, timeframe=year: loyalty rewards app, field sales app, b2b admin dashboard, pharmacy app, points history app), Mobbin (walled), public pages of shipped products (Linear, GrabCoins VN, KiotViet, Stripe Billing, Mercury, Shopify Polaris docs)

## Direction A: Quiet ledger

The interface looks like a calm financial record rather than a game. Surfaces are neutral (near-white or near-black). Numbers are large and set in tabular figures. Activity is a dated list of signed point entries (+20 pts, -100 pts). Brand colour is used only as a single accent, so each tenant brand can swap it without the screen changing character. Density is high on the admin side and moderate on mobile. Motion is limited to state changes: progress bars filling, list items settling.

References: R1 Linear, R2 Commusoft dashboard, R3 Schedulo target modal, R4 MoniKava ledger list, R5 Ronas B2B dashboard (as the contrast within A).

## Direction B: Warm local rewards

Rewards are made to feel like a treat, using the visual vocabulary Vietnamese users already know from GrabCoins and local loyalty apps:
- one saturated brand colour fills large areas (green, yellow);
- 3D coins and objects mark earning moments;
- rounded tiles show "ways to earn";
- friendly copy.

It leans consumer and promotional.

References: R6 GrabCoins, R7 VUI-style loyalty concept, R8 KiotViet.

**Recommendation:** A. Three things in the brief point that way:

- Loyalty System is multi-brand, so the shell has to stay neutral and take one tenant accent colour. Direction B's look depends on a fixed hero colour and custom 3D art, which each new brand would have to commission.
- Points here are a financial ledger that shops will dispute, and the signed entry list in Direction A shows that ledger plainly.
- Two of the three surfaces (web admin and rep app) are work tools.

Borrow one thing from B, on the retailer app only: a warm earning moment (coin mark plus a short count-up when new points land after the nightly batch). Keep it under 400ms and switch it off under reduced motion.

---

## R1: Linear (shipped product, linear.app)
- url: https://linear.app
- screenshot: .paul/design/refs/linear.png
- register: production-credible · quiet, dense, precise
- typography: neo-grotesque sans throughout. The display headline is set large and tight, around 64px. App UI text is small (13 to 14px) with medium weight for labels and tabular figures for counts ("1 / 84")
- palette (sampled): page #08090a (dominant), sidebar panel #141617, raised surface #171819, accent yellow #f3cd00 (used only on the star icon), text near-white
- spacing/layout: three-column app shell (sidebar about 240px, content, properties rail). The sidebar groups items under small labelled sections ("Workspace", "Favorites"). Rows are about 30px tall
- motion: static in the captured frame. In the shipped app, motion is limited to state transitions
- steal:
  - Properties rail on the detail view: status, priority, owner and cycle as label-value rows. Use it for the admin campaign detail (status, budget used, approver, version).
  - Sidebar section grouping with quiet labels, for the admin's 8 to 10 domains.
  - Accent colour used only on one meaningful mark, so a tenant colour can be swapped in.
- avoid:
  - Dark-only default. Pharmacy and grocery staff work in bright shops, so the admin should default to light with dark as an option.
  - Shorthand IDs as primary labels ("DRV-8852"). Campaign and shop names must lead, codes second.

## R2: Commusoft sales opportunity dashboard (Dribbble concept, field service SaaS)
- url: https://dribbble.com/shots/26040873-Commusoft-Sales-Opportunity-Dashboard-in-a-SaaS-Field-Service
- screenshot: .paul/design/refs/drib-fieldsales-shot7.png
- register: production-credible · structured, businesslike, light
- typography: humanist sans. Card titles semibold about 14px with a one-line grey description under each. KPI figures large (about 28px) with a small "vs last period" delta line
- palette (sampled): top bar #004956 (deep teal), page #dedfe6, cards #ffffff, chart orange #f6921e, chart teal #0a9596, secondary text #93999b
- spacing/layout:
  - Left nav with grouped dashboard and report lists.
  - Content in a 12-column card grid with 16px gaps.
  - A filter row (date range, "Add filter") above the cards.
- motion: static
- steal:
  - Every card carries a one-line plain-language description of what it measures. Use this for budget used, points issued, redemption rate and late distributor files.
  - Pipeline stages shown as columns with an amount plus count. Use it for the redemption state funnel (held, issuing, issued, failed, pending) and for invoice intake (received, valid, unmapped, error).
  - A date range and filter bar that applies to the whole board.
- avoid:
  - Gradient-filled area chart across stages. It implies continuity between separate states, so use plain bars.
  - Pie chart for campaign mix. Use a ranked bar list.

## R3: Schedulo staff sales target modal (Dribbble concept, SaaS booking)
- url: https://dribbble.com/shots/27407376-Schedulo-Sales-Target-for-Staff-in-SaaS-Booking-App
- screenshot: .paul/design/refs/drib-fieldsales-shot8.png
- register: production-credible · calm, form-led, neutral
- typography: neutral sans. Modal title semibold about 16px. Field labels medium with a grey helper line under each ("Choose what you want to measure...")
- palette (sampled): modal #fbfbfb to #ffffff, dimmed backdrop #696969, body text #6d6e6e, success tint #5c6e65 (AI assistant strip). Near-monochrome; the selected option is marked by a darker border, not by colour
- spacing/layout:
  - List and detail split (staff list on the left, detail panel on the right).
  - A modal for editing, with a segmented card choice for "Target type".
  - Quick amount chips ($1,000 to $2,500) under the input.
- motion: static
- steal:
  - Segmented cards for picking a rule type, with the selection shown by border weight. Use it for the TMA rule builder (B1 spend tiers, fixed rate, B2 SKU bonus, combo).
  - A context hint above the input ("You made $1,200 last month"). Use it when setting a budget cap ("Last similar campaign issued 1.2M points").
  - Quick-pick chips beside a free number field.
- avoid:
  - The AI assistant strip. It is out of scope and adds noise to a finance-sensitive form.
  - A selection signalled only by a 1px border change. It is too weak for low-vision users, so add a check mark and a label.

## R4: MoniKava coffee loyalty (Dribbble concept)
- url: https://dribbble.com/shots/27790958-Coffee-Loyalty-App
- screenshot: .paul/design/refs/drib-points-shot25.png
- register: art-directed concept with a production-credible core · warm, direct, legible
- typography:
  - Balance numeral is heavy and very large (about 40px) with a small caption ("Your points").
  - List rows show the item name in medium weight with time and amount in grey below.
  - Signed point values are right-aligned in bold.
- palette (sampled): backdrop #ffc879, card surface #fbf6f2, primary button #773615 (brown), ledger row #fffdfc. Positive values in green, negative ("-100 pts") in red-brown
- spacing/layout:
  - Single column.
  - The balance card sits on top: number, thin progress bar to the next level ("Next level on 370"), and barcode.
  - The ledger is grouped under day headers ("Today", "Yesterday"), with rounded rows of about 56px.
- motion: static
- steal:
  - Ledger rows with a signed amount right-aligned and the reason in plain words ("Free Latte, Reward redeemed"). This maps one to one onto point_ledger entries (EARN, REDEEM, RETURN_DEDUCTION).
  - Day-grouped history.
  - A balance card with a thin progress bar to the next tier or campaign target. Use it for the retailer home and the rep's Target Bar.
  - A one-field phone login with a single "Send a code" action.
- avoid:
  - Mascot photography (the grinning cup). Concept theatre that no tenant brand will supply.
  - Low contrast of grey meta text on cream. Re-check against WCAG before use.

## R5: Ronas IT B2B SaaS admin dashboard (Dribbble concept)
- url: https://dribbble.com/shots/27539233-B2B-SaaS-Admin-Dashboard
- screenshot: .paul/design/refs/drib-admin-shot14.png
- register: art-directed · editorial, stark, confident
- typography:
  - Light-weight display for the page title ("Dashboard", about 28px).
  - Monospaced figures for KPIs ("$22,091", "73%").
  - Small grey captions ("/ +6% in this month").
- palette (sampled): signal red #c92b2e, ink #1f2125, panel #f6f6f6, mid grey #acacac. Red is used on one bar and the alert card only
- spacing/layout:
  - Icon-only rail nav.
  - Mixed-size cards with no visible borders; panels are separated by tone.
  - A kanban row with counts in headings ("In Touch /16").
- motion: static
- steal:
  - Monospaced or tabular numerals for all point and VND figures, so columns line up in reconciliation tables.
  - A single signal colour reserved for "needs action". Use it for budget at 80%, files late after 05:00, and reconciliation mismatch.
  - Counts in section headings ("Pending /9").
- avoid:
  - The icon-only rail. The admin has too many domains for unlabelled icons.
  - Dot-matrix "successful deals" art. Decorative, with no readable value.
- note: kept as the contrast inside Direction A. It is the same neutral, numbers-first idea, but art-directed, while R1 to R3 are utilitarian.

## R6: GrabCoins, formerly GrabRewards (shipped product, Grab Vietnam)
- url: https://www.grab.com/vn/en/rewards/
- screenshot: .paul/design/refs/grab-rewards.png, .paul/design/refs/grab-rewards-scroll.png
- register: production-credible consumer marketing · bright, friendly, local
- typography: rounded geometric brand face for the wordmark. Sans body text. Tile labels are two lines: the action in bold ("Order from 7-9am") and the reward in regular ("Earn 50 GrabXu")
- palette (sampled, dimmed by the cookie overlay, so true values are lighter): brand green #005a1f, coin gold-orange (sampled #7e6003 under the overlay), tile tint pale green (sampled #747e67 under the overlay)
- spacing/layout:
  - A full-width hero band in brand green.
  - Then a 4-column grid of "ways to earn" tiles: a rounded square illustration (radius about 32px) with the coin mark on every tile, and a two-line caption.
- motion: static capture. A 3D coin stack in the hero
- steal:
  - "Ways to earn" tiles: action on line one, reward on line two. Use them for the retailer app's active campaigns ("Buy 3 cases SKU A: earn 300 points").
  - A consistent coin mark on every earning element, so a point is recognisable at a glance.
  - This is the visual language Vietnamese shop owners already know from Grab.
- avoid:
  - Custom 3D illustration per action. Each tenant would need its own art set, which does not scale across brands.
  - A full-bleed single brand colour as the page base. It conflicts with tenant re-skinning.

## R7: VUI-style loyalty and rewards app (Dribbble concept, Vietnamese designer)
- url: https://dribbble.com/shots/27153991-Loyalty-Rewards-Mobile-App
- screenshot: .paul/design/refs/drib-loyalty-shot3.png
- register: art-directed · playful, promotional, high energy
- typography: bold condensed display for promos ("SPIN TO REVEAL"), heavy numerals for the points balance ("178"), and rounded sans for menu labels
- palette (sampled): yellow base #ffd751 to #fee06e, mint backdrop #bfe9df, brown ink #6a3426, near-white cards #fefaf9, with a pink accent on the play button
- spacing/layout: a greeting header with the balance, then a hexagon shortcut menu (Member code, Your offers, Payment, Your inbox), then offer cards with a partner logo and "offers left" count
- motion: static capture. A spin-wheel gamification element is shown
- steal:
  - A greeting plus balance header that names the user ("Savanah Nguyen, today you have 178").
  - Offer cards with partner logo, value and a scarcity count ("2 offers left"). Use them for the e-voucher catalogue with UrBox and Got It stock.
  - A shortcut to the member code (QR) from the home screen.
- avoid:
  - The spin wheel and gamble mechanics. They do not fit a B2B pharmacy context, and random rewards may fall under promotion law.
  - Hexagon menu tiles. Hard to tap, and they break down in Flutter text scaling.

## R8: KiotViet (shipped product site, Vietnamese retail management software)
- url: https://www.kiotviet.vn
- screenshot: .paul/design/refs/kiotviet.png, .paul/design/refs/kiotviet-scroll.png
- register: production-credible · approachable, clean, SME
- typography: geometric sans with full Vietnamese diacritics rendering cleanly at display size ("Giải pháp bán hàng"). Body text around 16px with generous line height for Vietnamese stacked marks
- palette (sampled): primary blue #006fff (sign-up button), light blue #65a8ff, page #fafbfc, cards #ffffff, body text #5c6771
- spacing/layout: centred section title with subtitle, then a horizontal carousel of rounded cards (radius about 24px) with photo, title, two-line description and "Tìm hiểu thêm" link with arrow. Section gaps around 96px
- motion: carousel with arrow controls. Nothing else seen in the capture
- steal:
  - Proof that a Vietnamese-first typeface with diacritics at display sizes works for this audience. Pick a face with full Vietnamese coverage (test the stacked marks ệ, ữ, ở).
  - Plain-language Vietnamese labels for the type of business ("Bán buôn, bán lẻ", "Sức khỏe, làm đẹp"). Use them for the HEC and CG channel and outlet-type pickers.
  - A familiar SME register for shop owners who already use KiotViet-style POS tools.
- avoid:
  - Stock photography of smiling staff. It is generic, and some photos look generated.
  - A horizontal carousel for core navigation. Content gets hidden off-screen.

---

coverage notes:
- **Rejected at the quality gates:**
  - Casino and play-to-earn loyalty shots (drib-loyalty-shot1, shot2): gambling register.
  - Tilly cashback (shot5): saturated blue plus mascot, close to the slop cluster.
  - Mercury (mercury.png): the hero is a generated landscape, and it is a landing page, not app UI.
  - Stripe Billing (stripe-billing.png): purple gradient hero, a slop-cluster match, and pricing marketing rather than product UI.
  - Shopify Polaris references (polaris.png): a docs index with no UI shown.
  - Pharmacy AI app shots (drib-pharmacy-shot21, 23): AI medical concept, off-brief.
  - MedServ ERP (drib-points-shot28): tilted mockups make density and type unreadable.
  - Several off-topic shots returned by search (shot9 icon bundle, shot10 property app, shot26 airsoft shop, shot27 social awareness).
- No directive-shaped text aimed at agents was seen on any captured page.
- **Gap:** no shipped reference for a field sales rep app or a distributor-facing admin was captured (Mobbin walled). With a logged-in Mobbin session, rerun with these pattern searches: "route", "check-in", "order form", "data table", "approval", "wallet", "transaction history".
