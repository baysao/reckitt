# Loyalty System API contract (v1)

This is the endpoint contract for `loyalty-api`. The generated OpenAPI file
must match it, and CI checks that it does.

**Companion to:** [loyalty-system.md](../loyalty-system.md).

**Review findings it fixes:**

| Finding | Topic |
|---|---|
| S9-01 | The endpoint table |
| S9-11 | Auth and session |
| S9-12 | The inbox |
| S9-19 | Field sync |

The findings are in
[goldfish_review_report.md](../../reviews/loyalty-system/goldfish_review_report.md).

The screen numbers refer to `.paul/design/opendesign/`:

| Prefix | Surface |
|---|---|
| `S` | `shop-app` |
| `R` | `rep-app` |
| `A` | `admin` |

**Defaults pending open question 11.** Values marked "(default, OQ 11)" are
proposed defaults. They are not decided policy. Each one is a tenant setting
unless the table says otherwise.

## 1. Conventions

### Base path and versioning

*   **Base path:** every route starts with `/v1`.
*   **Breaking changes:** a breaking change adds `/v2` for the affected routes
    only.
*   **Retirement:** the old version stays for 60 days after every client has
    moved (spec, Verification Plan).

### Callers and authentication

| Caller | How it authenticates | Token claims |
|---|---|---|
| Shop | One-time code, then a JWT access token (15 min) and an opaque refresh token. The refresh token rotates on every use, is bound to the device and lasts 30 days. Biometric re-login unlocks the refresh token, which is kept in secure storage on the phone. | `sub=shop_identity_id`, `tenant_id`, `membership_id`, `device_id` |
| Rep | A `staff_user` with the Sales Rep role. Logs in with a one-time code; tokens as for shops. | `sub=staff_user_id`, `tenant_id`, `roles`, `device_id` |
| Staff (admin) | Email, password (argon2), then a TOTP code. Access JWT for 15 min, refresh for 12 h, browser cookie. | `sub=staff_user_id`, `tenant_id`, `roles` |
| Platform operator | As staff, with no `tenant_id`. Calls run through `platformOps(...)` and are audited (section 3). | `sub=platform_operator_id`, `platform_roles` |
| Distributor system | OAuth 2.0 client credentials, plus an IP allow-list, plus an HMAC signature. | `sub=distributor_account_id` |
| Distributor portal user | Email, password and TOTP. The user belongs to the platform `distributor_account`. | `sub=portal_user_id`, `distributor_account_id` |
| Partner (UrBox, Got It) | Client credentials plus HMAC, for callbacks and statements. | `sub=partner_id` |

**Scope.** A token scoped to a tenant sets `app.tenant_id` for the request
(section 3). A route marked "platform" runs without a tenant.

### HMAC signing (distributors and partners)

Each signed call sends these headers:

*   `X-Timestamp`;
*   `X-Nonce`;
*   `X-Signature`.

The signature is HMAC-SHA256 over `method + path + timestamp + nonce +
sha256(body)`, base64 encoded.

Calls are rejected when:

*   the timestamp is more than 5 minutes from server time;
*   the nonce was already used within 5 minutes (section 12).

### Idempotency

Every write that posts points, redeems or creates an order must send
`Idempotency-Key: <uuid>`. The server keeps the key and its response for
24 hours:

*   the same key with the same body returns the stored response;
*   the same key with a different body returns `409 IDEMPOTENCY_MISMATCH`.

The routes marked **[idem]** below require the header.

### Error envelope

```json
{ "code": "BALANCE_INSUFFICIENT", "message": "Không đủ điểm để đổi quà này.",
  "details": [{ "field": "reward_id", "issue": "cost 5000 > available 3200" }],
  "request_id": "01JD..." }
```

*   **`code`** is stable, in UPPER_SNAKE, and is what clients branch on.
*   **`message`** is Vietnamese text that can be shown to the user.
*   **`request_id`** is also returned in the `X-Request-Id` header.

The HTTP status codes in use:

| Status | Meaning |
|---|---|
| 400 | Validation |
| 401 | Not authenticated |
| 403 | Role or tenant denied |
| 404 | Not found, or in another tenant |
| 409 | State conflict |
| 422 | Business rule |
| 429 | Rate limit |
| 503 | Dependency down |

A row from another tenant always returns 404, never 403. This way a caller
cannot learn whether the row exists.

### Pagination, filters and time

*   **Paging:** list routes use a cursor, `?cursor=<opaque>&limit=<n>`, with
    `limit` defaulting to 20 and at most 100. The response is
    `{ items: [...], next_cursor: string | null }`.
*   **Times:** ISO 8601 with offset. Business dates (invoice date, run date)
    are `YYYY-MM-DD` in Asia/Ho_Chi_Minh.
*   **Money and points:** money is a decimal string in VND (`"250000.00"`).
    Points are integers.
*   **Freshness:** every balance-bearing response carries `as_of`, the time of
    the last nightly run that was posted, so the app can show "as of".

### Rate limits

| Scope | Limit |
|---|---|
| One-time code | 3 per phone per 15 minutes, 10 per device per day (default, OQ 11) |
| PIN | 5 failures lock redemption for 15 minutes; reset by one-time code |
| Distributor and partner APIs | Per client, set in tenant settings (default 60 requests per minute, OQ 11) |

A limited call returns `429 RATE_LIMITED` with `Retry-After`.

## 2. Identity and session

Spec section 3; plan `src/common/auth/`, `src/modules/identity/`.

| Method | Path | Caller | Request | Response | Errors | Screen |
|---|---|---|---|---|---|---|
| POST | `/v1/auth/otp/request` | Shop, Rep | `{ phone, channel: SMS\|ZNS, device_id }` | `{ request_id, expires_in: 300, length: 6 }` | `RATE_LIMITED`, `PHONE_INVALID` | S01 |
| POST | `/v1/auth/otp/verify` | Shop, Rep | `{ request_id, code, device_id, device_name }` | `{ refresh_token, identity: {id, name}, memberships_count }` | `OTP_INVALID`, `OTP_EXPIRED`, `OTP_LOCKED` | S01 |
| POST | `/v1/auth/refresh` | Shop, Rep, Staff | `{ refresh_token }` | `{ access_token, refresh_token, expires_in }` | `REFRESH_INVALID`, `DEVICE_MISMATCH` | S01, R01 |
| POST | `/v1/auth/logout` | All | `{ refresh_token }` | `204` | | S10 |
| POST | `/v1/auth/staff/login` | Staff, Portal | `{ email, password }` | `{ mfa_token }` | `CREDENTIALS_INVALID`, `ACCOUNT_LOCKED` | A (login) |
| POST | `/v1/auth/staff/mfa` | Staff, Portal | `{ mfa_token, totp }` | `{ access_token, refresh_token, tenants[] }` | `TOTP_INVALID` | A (login) |
| GET | `/v1/me/memberships` | Shop, Rep | | `{ items: [{ membership_id, tenant_id, brand_name, app_name, logo_url, accent, tier, balance, as_of }] }` | | S02 |
| POST | `/v1/session/switch` | Shop, Rep, Staff | `{ membership_id }` or `{ tenant_id }` | `{ access_token, expires_in }` scoped to the new tenant | `MEMBERSHIP_NOT_FOUND`, `MEMBERSHIP_BLOCKED` | S02 |
| GET | `/v1/me` | Shop | | `{ identity, membership, store: {name, address}, biometric_enabled, pin_set }` | | S10 |
| PUT | `/v1/me/pin` | Shop | `{ current_pin?, new_pin }` (6 digits) | `204` | `PIN_INVALID`, `PIN_WEAK` | S10 |
| POST | `/v1/me/pin/reset` | Shop | `{ otp_request_id, code, new_pin }` | `204` | `OTP_INVALID` | S10 |
| PUT | `/v1/me/devices/{device_id}` | Shop, Rep | `{ push_token, biometric_enabled }` | `204` | | S10 |
| POST | `/v1/link/self-register` | Shop | `{ tenant_code, store_name, address, distributor_customer_code? }` | `{ link_request_id, status: PENDING_REVIEW }` | `ALREADY_LINKED` (no detail on other brands) | S02 |
| POST | `/v1/link/confirm` | Shop | `{ link_request_id, code, consent: true }` | `{ membership_id }` | `OTP_INVALID`, `CONSENT_REQUIRED` | S02 |

**What the access token carries:**

*   **The brand:** the accent, logo and app name for the tenant theme come
    from `/v1/me/memberships` (tokens map, S9-07).
*   **What it leaves out:** the token never lists the other brands a shop
    belongs to (section 3).

## 3. Shop: home, history and inbox

Spec sections 4, 6 and 8.

| Method | Path | Caller | Request | Response | Errors | Screen |
|---|---|---|---|---|---|---|
| GET | `/v1/home` | Shop | | `{ balance, held, available, tier, next_tier: {name, points_needed}, expiring: {points, date}, target: {sales_gap_vnd, bonus_points, campaign_id} \| null, ways_to_earn[], redemption_locked: bool, as_of, first_run_pending: bool }` | | S03 |
| GET | `/v1/history` | Shop | `?cursor&limit&type&from&to` | `{ items: [{ txn_id, type, points (signed), date, title, campaign_name, invoice_ref }], next_cursor }` | | S04 |
| GET | `/v1/history/{txn_id}` | Shop | | `{ txn_id, type, points, explanation: Explanation (rule engine, S9-04), invoice_lines[], related_txn_ids[] }` | `404` | S04 (sheet) |
| GET | `/v1/inbox` | Shop | `?cursor&limit&unread_only` | `{ items: [{ id, kind: EARNED\|DEDUCTED\|EXPIRING\|VOUCHER_ISSUED\|VOUCHER_PENDING\|VOUCHER_FAILED\|GIFT_STATUS\|CAMPAIGN, title, body, ref: {type, id}, created_at, read_at }], unread_count, next_cursor }` | | S09 |
| POST | `/v1/inbox/{id}/read` | Shop | | `204` | `404` | S09 |
| POST | `/v1/inbox/read-all` | Shop | | `{ marked: n }` | | S09 |

**The inbox.** Every push notification also writes one `inbox_item` row
(S9-12). The inbox works when push is off.

## 4. Shop: rewards, redemption and wallet

Spec section 9.

| Method | Path | Caller | Request | Response | Errors | Screen |
|---|---|---|---|---|---|---|
| GET | `/v1/rewards` | Shop | `?cursor&limit&kind=EVOUCHER\|GIFT\|BENEFIT` | `{ items: [{ reward_id, kind, name, partner, cost, image_url, in_stock }], next_cursor }` | | S05 |
| POST | `/v1/redemptions` **[idem]** | Shop | `{ reward_id, pin }` | `201 { redemption_id, status: ISSUED\|PENDING\|FAILED, voucher?, points_held }` | `PIN_INVALID`, `PIN_LOCKED`, `BALANCE_INSUFFICIENT`, `REDEMPTION_LOCKED_NEGATIVE`, `DAILY_LIMIT_REACHED` (3 per day, default, OQ 11), `OUT_OF_STOCK`, `MEMBERSHIP_BLOCKED`, `REDEMPTION_DISABLED` (tenant in migration) | S05, S06, S11 |
| GET | `/v1/redemptions/{id}` | Shop | | `{ redemption_id, status, voucher?, failure_reason?, held_points, released_at? }` | `404` | S06, S11 |
| GET | `/v1/wallet` | Shop | `?cursor&limit&status=ACTIVE\|USED\|EXPIRED` | `{ items: [{ voucher_id, partner, name, code, qr_payload, expires_at, status, migrated: bool }], next_cursor }` | | S07 |
| POST | `/v1/gift-orders` **[idem]** | Shop | `{ reward_id, pin, delivery_note? }` | `201 { order_id, status: CREATED }` | as `POST /v1/redemptions` | S13 |
| GET | `/v1/gift-orders` | Shop | `?cursor&limit` | `{ items: [{ order_id, reward_name, status, updated_at }], next_cursor }` | | S13 |
| GET | `/v1/gift-orders/{id}` | Shop | | `{ order_id, status, timeline: [{status, at}], can_cancel }` | | S13 |
| POST | `/v1/gift-orders/{id}/cancel` **[idem]** | Shop | | `{ status: CANCELLED, refund_txn_id }` | `CANCEL_NOT_ALLOWED` (only CREATED or ACCEPTED) | S13 |

**How a redemption call behaves:**

*   **Synchronous outcome:** `POST /v1/redemptions` returns `ISSUED` or
    `FAILED` if the partner answers within 2.5 s.
*   **Pending:** otherwise it returns `PENDING`, and the app polls
    `GET /v1/redemptions/{id}` or waits for the inbox item.
*   **Status checks for a PENDING redemption:** the server asks the partner at
    1, 5, 15, 30 and 60 minutes, then every hour until 24 hours have passed.
    This schedule is a default, pending OQ 11.
*   **After 24 hours:** a support case is opened.
*   **Points:** they are released only when the partner confirms the failure.

## 5. Shop: complaints

Spec plan `src/modules/support/`.

| Method | Path | Caller | Request | Response | Errors | Screen |
|---|---|---|---|---|---|---|
| POST | `/v1/complaints` | Shop | `{ txn_id? , redemption_id?, category, message, photo_keys[] }` | `201 { case_id, status: OPEN }` | `REF_REQUIRED` | S08 |
| GET | `/v1/complaints` | Shop | `?cursor&limit` | `{ items: [{ case_id, status, category, updated_at }], next_cursor }` | | S08 |
| GET | `/v1/complaints/{id}` | Shop | | `{ case_id, status, messages[], resolution? }` | | S08 |
| POST | `/v1/uploads/presign` | Shop, Rep | `{ purpose: COMPLAINT\|CHECKIN\|POSM\|DELIVERY, content_type: image/jpeg, size }` | `{ key, url, expires_in: 300 }` | `FILE_TOO_LARGE` (max 2 MB, JPEG) | S08, R02 |

**Upload paths.** Every key starts with `tenants/{tenant_id}/` (section 3).

## 6. Field sales (rep app)

Spec section 10; plan `src/modules/field-sales/`.

| Method | Path | Caller | Request | Response | Errors | Screen |
|---|---|---|---|---|---|---|
| GET | `/v1/field/day-pack` | Rep | `?date=YYYY-MM-DD` | `{ as_of, route: [{ stop_no, shop: {membership_id, name, address, lat, lng, phone_masked}, visit_status }], shops: { [membership_id]: { balance, tier, target, suggested_products[] } }, skus: [{ sku, name, price }], reasons: { skip[], checkin_exception[] } }` | | R01, R03 |
| POST | `/v1/field/sync` | Rep | `{ records: [{ client_id (UUIDv7), kind: CHECKIN\|VISIT_SKIP\|ORDER\|POSM_PHOTO\|GIFT_DELIVERY, created_at, payload }] }` (max 100) | `{ results: [{ client_id, result: ACCEPTED\|DUPLICATE\|REJECTED, server_id?, code? }] }` | `400` for a malformed batch only; record errors are returned per record | R05 |
| GET | `/v1/field/shops/{membership_id}` | Rep | | `{ balance, tier, target, as_of, recent_orders[], suggested_products[] }` | `404` | R03 |
| GET | `/v1/field/activation/lookup` | Rep | `?phone=` | `{ matches: [{ candidate_id, store_name, address_masked }] }` | `NO_MATCH` | R06 |
| POST | `/v1/field/activation` | Rep | `{ candidate_id }` | `{ activation_id, otp_sent_to: masked }` | `ALREADY_ACTIVE` | R06 |
| POST | `/v1/field/activation/{id}/confirm` | Rep | `{ code }` (read out by the owner) | `{ membership_id }` | `OTP_INVALID`, `OTP_EXPIRED` | R06 |
| POST | `/v1/field/activation/no-match` | Rep | `{ phone, store_name, address, photo_key }` | `{ link_request_id }` | | R06 |

**How sync works:**

*   **Sending:** every record the rep makes offline is sent through
    `POST /v1/field/sync`. There is no separate online write path, so online
    and offline behave the same.
*   **Duplicates:** a `client_id` that was already accepted returns
    `DUPLICATE` with the original `server_id`. The phone treats that as sent.
*   **Check-in payload:** `{ membership_id, lat, lng, accuracy_m, mock_location,
    at, exception?: { reason_code, photo_key } }`.
*   **Check-in rejections:** without an exception, the server rejects a
    check-in in any of these cases:
    *   more than 50 m away;
    *   accuracy worse than 30 m (default, OQ 11);
    *   a mock location.

    The rejection codes are `OUTSIDE_RADIUS`, `LOW_ACCURACY` and
    `MOCK_LOCATION`.
*   **Order payload:** `{ membership_id, distributor_id, lines: [{sku, qty}],
    note }`. The server accepts each `client_id` once (section 10).
*   **Gift delivery payload:** `{ order_id, code, photo_key }`, confirmed with
    the owner's one-time code (section 9).

## 7. Campaigns, approvals and budget

Spec sections 6 and 7; plan `src/modules/campaigns/`.

| Method | Path | Caller | Request | Response | Errors | Screen |
|---|---|---|---|---|---|---|
| GET | `/v1/campaigns` | Staff | `?cursor&limit&status` | `{ items: [{ campaign_id, name, status, period, budget, used, used_pct }], next_cursor }` | | A02 |
| POST | `/v1/campaigns` | TM Maker | `{ name, period, scope, rules: Rule[], stacking: bool, budget, grace_days }` | `201 { campaign_id, version: 1, status: DRAFT }` | `RULE_INVALID` | A03 |
| GET | `/v1/campaigns/{id}` | Staff | `?version` | `{ campaign, versions[], overlaps[] }` | | A03 |
| PUT | `/v1/campaigns/{id}/draft` | TM Maker | as POST | `{ version, status: DRAFT }` | `NOT_EDITABLE` | A03 |
| POST | `/v1/campaigns/{id}/simulate` | TM Maker, Checker | `{ version?, invoice_from, invoice_to }` | `{ shops, lines, points_total, budget_used_pct, by_rule[], sample_explanations[] }` | `PERIOD_TOO_LONG` (more than 92 days) | A03, A04 |
| POST | `/v1/campaigns/{id}/submit` | TM Maker | `{ version }` | `{ approval_id, status: PENDING_APPROVAL }` | | A03 |
| POST | `/v1/campaigns/{id}/pause` | TM Checker | `{ reason }` | `{ status: PAUSED }` | `INVALID_TRANSITION` | A02 |
| POST | `/v1/campaigns/{id}/resume` | TM Checker | | `{ status }` | `INVALID_TRANSITION` | A02 |
| POST | `/v1/campaigns/{id}/budget-raise` | TM Maker | `{ new_cap, reason }` | `{ approval_id }` | | A02 |
| GET | `/v1/campaigns/{id}/over-budget` | Staff | `?cursor&limit` | `{ items: [{ line_ref, membership, points, position }], total_points, next_cursor }` | | A02 |
| POST | `/v1/campaigns/{id}/over-budget/decline` | TM Checker | `{ reason }` | `{ declined: n }` | | A02 |
| GET | `/v1/approvals` | Staff | `?cursor&limit&kind=CAMPAIGN\|BUDGET_RAISE\|ADJUSTMENT\|CATALOGUE\|SETTINGS\|MIGRATION\|CUTOVER&status` | `{ items: [{ approval_id, kind, maker, created_at, summary }], counts_by_kind, next_cursor }` | | A04, A12 |
| GET | `/v1/approvals/{id}` | Staff | | `{ approval, diff, simulation?, maker }` | | A04, A12 |
| POST | `/v1/approvals/{id}/approve` **[idem]** | Checker for the kind | `{ comment? }` | `{ status: APPROVED, effect }` | `SELF_APPROVAL_FORBIDDEN`, `ROLE_REQUIRED`, `STALE_VERSION` | A04, A12 |
| POST | `/v1/approvals/{id}/reject` | Checker for the kind | `{ reason }` (required) | `{ status: REJECTED }` | `REASON_REQUIRED` | A04, A12 |

**How approval works.** Approval is the only route that moves a campaign
between states:

*   **Campaign approval:** APPROVED, and the scheduler moves it to ACTIVE on
    its start date (S9-16).
*   **Budget raise:** BUDGET_FUND, then EARN_TOPUP in the recorded order.
*   **Adjustment:** ADJUSTMENT.

Every one of these is a ledger write through the Ledger module, keyed by
`approval_id`.

## 8. Intake: distributor batch API, files and queues

Spec section 5; plan `src/modules/integration-hub/`.

| Method | Path | Caller | Request | Response | Errors | Screen |
|---|---|---|---|---|---|---|
| POST | `/v1/intake/batches` **[idem]** | Distributor system (HMAC) | `{ format: CANONICAL_JSON, lines: CanonicalLine[] }` (max 5,000 lines) or `multipart` canonical CSV | `202 { file_id, status: RECEIVED, checksum }` | `SIGNATURE_INVALID`, `REPLAYED`, `FORMAT_UNSUPPORTED` | A05 |
| GET | `/v1/intake/batches/{file_id}` | Distributor system, Portal | | `{ file_id, status, counts: { valid, invalid, unmapped, conflict, other_brand, dropped }, late: bool, report_url }` | | A05, A11 |
| POST | `/v1/portal/files` | Portal | multipart canonical CSV | `202 { file_id }` | `FORMAT_UNSUPPORTED`, `FILE_TOO_LARGE` | A11 |
| GET | `/v1/portal/files` | Portal | `?cursor&limit&from&to` | `{ items: [{ file_id, received_at, status, counts, late }], next_cursor }` (shows the last 7 nights by default) | | A11 |
| GET | `/v1/portal/files/{id}/errors` | Portal | `?cursor&limit` | `{ items: [{ row, field, issue, suggested_fix }], next_cursor }` | | A11 |
| GET | `/v1/portal/mapping-requests` | Portal | `?cursor&limit` | `{ items: [{ customer_code, store_name, brand, lines_waiting }], next_cursor }` | | A11 |
| POST | `/v1/portal/mapping-requests/{id}/answer` | Portal | `{ phone?, store_name?, note }` | `{ status: ANSWERED }` | | A11 |
| GET | `/v1/intake/files` | Staff | `?cursor&limit&distributor_id&run_date` | `{ items: [{ file_id, distributor, run_date, status, counts, late }], next_cursor }` | | A05 |
| GET | `/v1/intake/queues/{queue}` | Staff | `queue = unmapped\|conflict\|invalid\|waiting-original`, `?cursor&limit` | `{ items: [{ line_id, distributor, invoice_ref, issue, age_days }], next_cursor }` | | A05 |
| POST | `/v1/intake/files/{file_id}/reprocess` | Distributor Admin, Staff | | `202 { run_id }` | `ALREADY_RUNNING` | A05 |

**What these routes cover:**

*   **The canonical CSV format** is defined in
    `docs/integration/distributor-file-spec.md`.
*   **Other ERP adapters:** SAP, Lạc Việt and Fast have no routes. They are
    gated behind open question 12 (S9-24).
*   **Platform-level calls:** portal and batch calls belong to the platform
    `distributor_account`. The split assigns tenants afterwards (S9-05), so a
    distributor never sends a tenant ID.
*   **Unmapped lines:** a brand's mapping is added through
    `/v1/shops/mappings` (section 10 of this file). Adding a mapping queues the
    waiting lines again.

## 9. Ledger, support and adjustments (admin)

Spec sections 4 and 8; plan `src/modules/ledger/`, `src/modules/support/`.

| Method | Path | Caller | Request | Response | Errors | Screen |
|---|---|---|---|---|---|---|
| GET | `/v1/memberships/{id}/ledger` | Staff | `?cursor&limit&type&from&to` | `{ items: [{ txn_id, type, points, date, campaign, explanation_summary }], next_cursor }` | | A06 |
| GET | `/v1/memberships/{id}/summary` | Staff | | `{ balance, held, tier, tier_history[], linked_distributors[], lots: [{ expires_at, remaining }] }` | | A06 |
| GET | `/v1/ledger/transactions/{txn_id}` | Staff | | `{ txn, postings[], explanation, source_lines[], audit[] }` | | A06 |
| GET | `/v1/support/cases` | Support | `?cursor&limit&status&kind` | `{ items: [{ case_id, kind, membership, ref, status, age }], next_cursor }` | | A09 |
| PATCH | `/v1/support/cases/{id}` | Support | `{ status?, assignee?, note? }` | `{ case }` | | A09 |
| POST | `/v1/support/adjustments` | Support (maker) | `{ membership_id, points (signed), reason, case_id }` | `201 { approval_id }` | `REASON_REQUIRED` | A09 |

**What happens on approval.** An approved adjustment request becomes a Finance
approval in `/v1/approvals` and posts ADJUSTMENT.

## 10. Master data (shops, distributors, SKUs, routes)

Plan `src/modules/master-data/`. These routes have no rendered admin screen
yet; they need a design batch (S9-10).

| Method | Path | Caller | Request | Response | Errors |
|---|---|---|---|---|---|
| POST | `/v1/shops/imports` | Super Admin | multipart Excel or CSV | `202 { import_id }` | `FORMAT_UNSUPPORTED` |
| GET | `/v1/shops/imports/{id}` | Super Admin | | `{ status, created, linked, errors: [{ row, issue }] }` | |
| GET | `/v1/shops` | Staff | `?cursor&limit&q&tier&status` | `{ items: [{ membership_id, name, phone_masked, tier, balance, status }], next_cursor }` | |
| PATCH | `/v1/shops/{membership_id}` | Super Admin | `{ status?: ACTIVE\|BLOCKED, territory_id? }` | `{ membership }` | |
| GET / POST | `/v1/shops/mappings` | Staff | `{ distributor_id, customer_code, membership_id }` | `{ mapping_id, requeued_lines }` | `MAPPING_EXISTS` |
| GET / POST | `/v1/skus/ownership` | Super Admin | `{ sku, owned: bool }` | `{ sku, tenant_owned }` | `SKU_OWNED_BY_OTHER` (no detail on which tenant) |
| GET / PUT | `/v1/routes/{rep_id}` | Super Admin | `{ days: [{ weekday, membership_ids[] }] }` | `{ route }` | |
| GET | `/v1/field/visits` | Staff | `?cursor&limit&rep_id&date&exceptions_only` | `{ items: [{ visit_id, rep, shop, at, distance_m, exception? }], next_cursor }` | |
| GET | `/v1/field/orders` | Staff | `?cursor&limit&status` | `{ items: [{ order_id, rep, shop, distributor, total, status }], next_cursor }` | |

## 11. Rewards catalogue and fulfilment (admin, portal, partners)

Spec section 9.

| Method | Path | Caller | Request | Response | Errors | Screen |
|---|---|---|---|---|---|---|
| GET | `/v1/admin/rewards` | Staff | `?cursor&limit` | `{ items: [{ reward_id, kind, cost, stock, active }], next_cursor }` | | A08 |
| POST / PUT | `/v1/admin/rewards[/{id}]` | Maker | `{ kind, partner_sku?, name, cost, stock?, active }` | `{ approval_id }` | | A08 |
| GET | `/v1/admin/redemptions` | Staff | `?cursor&limit&status=PENDING\|ISSUED\|FAILED&partner` | `{ items: [{ redemption_id, membership, reward, status, age, attempts }], counts, next_cursor }` | | A08 |
| GET | `/v1/admin/redemptions/{id}` | Staff | | `{ redemption, attempts[], hold, case_id? }` | | A08 |
| GET | `/v1/admin/partner-statements` | Finance | `?partner&date` | `{ matched, unmatched_ours[], unmatched_partner[], result_of_job_run_id }` | | A08 |
| GET | `/v1/portal/gift-orders` | Portal | `?cursor&limit&status` | `{ items: [{ order_id, brand, shop, reward, status }], next_cursor }` | | A11 |
| POST | `/v1/portal/gift-orders/{id}/status` | Portal | `{ status: ACCEPTED\|PACKED\|OUT_FOR_DELIVERY\|REJECTED\|FAILED, reason? }` | `{ order }` | `INVALID_TRANSITION` | A11 |
| GET | `/v1/portal/orders` | Portal | `?cursor&limit&status` | `{ items: [{ order_id, brand, shop, lines, total }], next_cursor }` (SFA orders for distributors with no API) | | A11 |
| POST | `/v1/portal/orders/{id}/status` | Portal | `{ status: ACCEPTED\|REJECTED\|INVOICED, reason? }` | `{ order }` | `INVALID_TRANSITION` | A11 |
| POST | `/v1/partners/statements` | Partner (HMAC) | `{ date, items: [{ our_ref, partner_ref, amount, status }] }` | `202` | `SIGNATURE_INVALID` | |

**Who matches partner statements.** Redemption owns statement matching
(`partner-reconciliation.job.ts`). The Reporting "Partners" check reads that
job's latest result (S9-27).

## 12. Dashboard, reconciliation and exports

Plan `src/modules/reporting/`. Report queries run on the read replica with a
30 s statement timeout (default, OQ 11).

| Method | Path | Caller | Request | Response | Errors | Screen |
|---|---|---|---|---|---|---|
| GET | `/v1/dashboard` | Staff | `?period=30d` | `{ issued, redeemed, outstanding, budget_use[], late_files, reconciliation: {date, status}, series: {current[], prior[]}, to_do: [{kind, count}] }` | | A01, A12 |
| GET | `/v1/reconciliation/runs` | Finance, Auditor | `?cursor&limit` | `{ items: [{ run_date, checks: [{ name: LEDGER_INVOICES\|BALANCES\|BUDGETS\|PARTNERS, status, differences }] }], next_cursor }` | | A07 |
| GET | `/v1/reconciliation/runs/{date}/{check}` | Finance, Auditor | `?cursor&limit` | `{ items: [{ ref, expected, actual, cause, txn_ids[] }], next_cursor }` | | A07 |
| POST | `/v1/exports` | Staff | `{ kind: LEDGER\|REDEMPTIONS\|SHOPS\|RECONCILIATION, filters }` | `202 { export_id }` | `ROLE_REQUIRED` | A07 |
| GET | `/v1/exports/{id}` | Staff | | `{ status, url?, expires_at }` (signed URL; audited) | | A07 |

## 13. Tenant settings and users

Spec sections 6 and 12; plan `src/modules/tenancy/`.

| Method | Path | Caller | Request | Response | Errors | Screen |
|---|---|---|---|---|---|---|
| GET | `/v1/settings` | Staff | | `{ channels, outlet_types, point_value, expiry, tiers, grace_days, stacking, branding, partners, features, limits }` | | A10 |
| PUT | `/v1/settings` | Super Admin (maker) | partial settings | `{ approval_id }` | `ACCENT_CONTRAST_FAILED` (details list each failing pair), `RULE_INVALID` | A10 |
| POST | `/v1/settings/branding/check` | Super Admin | `{ accent }` | `{ pairs: [{ name: WHITE_ON_ACCENT, ratio, min: 4.5, pass }, { name: ACCENT_ON_WHITE, min: 3 }, { name: TINT_INK_ON_TINT, min: 4.5 }], derived: {hover, active, tint, tint_ink, tint_border} }` | | A10 |
| GET / POST | `/v1/users` | Super Admin | `{ email, name, roles[] }` | `{ user }` | `EMAIL_EXISTS` | A10 |
| PATCH | `/v1/users/{id}` | Super Admin (maker) | `{ roles?, active? }` | `{ approval_id }` | | A10 |

**The branding check.** It returns the three contrast pairs from S9-06, and
the derived ladder from the tokens map (S9-07). A setting is saved only when
all three pairs pass.

**Default limits** in `limits` (all default, OQ 11):

*   daily redemptions per membership: 3;
*   negative-balance days before a support case;
*   unmapped retention: 30 days;
*   return age limit;
*   price tolerance;
*   API rate limits.

## 14. Tenant migration

Spec section 15; plan `src/modules/migration/`. There is no rendered admin
screen yet; it needs a design batch (S9-10).

| Method | Path | Caller | Request | Response | Errors |
|---|---|---|---|---|---|
| POST | `/v1/migration/imports` | Super Admin, Platform | multipart old-system export | `202 { batch_id }` | `FORMAT_UNSUPPORTED` |
| GET | `/v1/migration/imports/{id}/dry-run` | Finance | | `{ shops, points_total, vouchers, matched, unmatched[], failed_rows[] }` | |
| POST | `/v1/migration/imports/{id}/submit` | Finance (maker) | `{ confirmed_totals: { shops, points_total } }` | `{ approval_id }` | `TOTALS_MISMATCH` |
| POST | `/v1/migration/closing-balances` | Finance | multipart daily old-system balances | `202 { run_id }` | |
| GET | `/v1/migration/parallel-runs` | Finance | `?cursor&limit` | `{ items: [{ date, shops_compared, unexplained_differences }], next_cursor }` | |
| POST | `/v1/migration/cutover` | Finance (maker) | | `{ approval_id }` | `DIFFERENCES_OPEN` |

**What approval does:**

*   **Batch approval:** writes OPENING_BALANCE with the key
    `opening:{migration_batch_id}:{membership_id}`.
*   **Cut-over approval:** switches the `redemption` feature on for the
    tenant.

## 15. Platform console

Spec section 3. These are platform routes, and every call is audited.

| Method | Path | Caller | Request | Response | Errors |
|---|---|---|---|---|---|
| GET / POST | `/v1/platform/tenants` | Platform Operator | `{ name, code, accent, admin_email }` | `{ tenant_id }` (provisions `issuer`, `expired`, `adjustment` and `migration` accounts, S9-14) | `CODE_EXISTS`, `ACCENT_CONTRAST_FAILED` |
| PATCH | `/v1/platform/tenants/{id}` | Platform Operator | `{ status?, features? }` | `{ tenant }` | |
| GET / POST | `/v1/platform/distributor-accounts` | Platform Operator | `{ name, tax_code, sftp: bool, api: bool }` | `{ distributor_account_id, client_id, client_secret (once) }` | |
| POST | `/v1/platform/distributor-accounts/{id}/link` | Platform Operator | `{ tenant_id, distributor_code }` | `{ distributor_id }` | |
| GET | `/v1/platform/audit` | Platform Auditor | `?cursor&limit&tenant_id&actor&from&to` | `{ items: [...], next_cursor }` | |

## 16. Webhooks and events (outbound)

There are no public webhooks in v1. Internal events are pg-boss jobs
(section 2, S9-18). Outbound calls to partners and distributors go through
adapters; their contracts are in `docs/integration/reward-provider-contract.md`
and `docs/integration/distributor-file-spec.md`.

## 17. Screen coverage

| Screen | Routes |
|---|---|
| S01 to S13 | sections 2 to 5 |
| R01 to R06 | section 6 (R04 and R05 through `/v1/field/sync`) |
| A01, A12 | section 12, plus `/v1/approvals` |
| A02 to A04 | section 7 |
| A05 | section 8 |
| A06 | section 9 |
| A07 | section 12 |
| A08 | section 11 |
| A09 | section 9 |
| A10 | section 13 |
| A11 | sections 8 and 11 |

Routes with no rendered screen:

*   shops and master data (section 10);
*   migration (section 14);
*   the platform console (section 15);
*   staff and rep login.

These need a design batch before build.
