---
version: alpha
name: Loyalty System rep app (Accent ladder, field)
description: The shop app's system tuned for one-handed outdoor use by field sales reps; offline-first states are first-class.
colors:
  primary: "#b8336a"
  primary-hover: "#a02c5c"
  primary-active: "#87244d"
  on-primary: "#ffffff"
  tint: "#fdf2f7"
  tint-ink: "#6b1d3e"
  tint-border: "#f1c9db"
  ground: "#f9fafb"
  surface: "#ffffff"
  raised: "#f3f4f6"
  border: "#e5e7eb"
  border-control: "#7d838d"
  text: "#111827"
  muted: "#5f6672"
  positive: "#247b50"
  negative: "#c4242a"
  warning: "#92400e"
typography:
  display:
    fontFamily: Be Vietnam Pro
    fontSize: 40px
    fontWeight: 600
    lineHeight: 1.2
    fontFeature: '"tnum" 1'
  headline:
    fontFamily: Be Vietnam Pro
    fontSize: 24px
    fontWeight: 600
    lineHeight: 1.2
  title:
    fontFamily: Be Vietnam Pro
    fontSize: 20px
    fontWeight: 600
    lineHeight: 1.35
  lead:
    fontFamily: Be Vietnam Pro
    fontSize: 18px
    fontWeight: 500
    lineHeight: 1.35
  body:
    fontFamily: Be Vietnam Pro
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.5
  caption:
    fontFamily: Be Vietnam Pro
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.5
rounded:
  track: 4px
  control: 8px
  card: 12px
  full: 999px
spacing:
  "1": 4px
  "2": 8px
  "3": 12px
  "4": 16px
  "5": 20px
  "6": 24px
  "8": 32px
  "10": 40px
  "12": 48px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.full}"
    height: 48px
  tab-bar:
    height: 56px
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.card}"
  sync-online:
    textColor: "{colors.text}"
  sync-offline:
    textColor: "{colors.warning}"
  tab-active:
    textColor: "{colors.primary}"
  card-hairline:
    backgroundColor: "{colors.border}"
  control-border:
    backgroundColor: "{colors.border-control}"
  row-selected:
    backgroundColor: "{colors.tint}"
    textColor: "{colors.tint-ink}"
  status-positive:
    textColor: "{colors.positive}"
  status-negative:
    textColor: "{colors.negative}"
---

# Loyalty System rep app

Screens: `01` to `06` in this folder, with screenshots in `screens/`. These
tokens are copied from `assets/theme.css`, and that file wins if the two ever
differ.

## Overview

This app shares a system with the shop app, tuned for a rep standing outside
a shop with one hand free and a weak signal.

*   **Sync state:** the header always shows it, as icon plus text ("Đã đồng
    bộ 06:42", or "Ngoại tuyến, 3 mục chờ gửi").
*   **Offline work:** every action still works offline. Records are queued
    and sent exactly once.
*   **Points:** the rep sees a shop's points but never calculates them on the
    phone.

## Colors

The colours are the same as the shop app's: one tenant accent (sample
**#b8336a**), the tint **#fdf2f7** with ink **#6b1d3e**, and a neutral base.
Inputs use **#7d838d** for their border, so it stays visible in sunlight.

## Typography

The typeface is **Be Vietnam Pro** at 400, 500 and 600, with tabular figures
for every number.

*   **Display:** 40px, for distance ("Cách 35 m") and route progress
    ("3/8").
*   **Body:** 16px.
*   **Captions:** 14px minimum.

## Layout

*   **Screen size:** phone at 390x844.
*   **Tab bar:** 4 tabs (Tuyến, Đơn hàng, Đồng bộ, Tài khoản), 56px tall.
*   **Touch targets:** 48px minimum.
*   **Spacing:** a 4px grid.

## Elevation & Depth

Surfaces are flat, with 1px hairlines. The map placeholder in check-in is a
flat SVG: street lines, a shop pin, the rep's dot and the 50 m radius. It has
no map tiles and no shadows.

## Shapes

*   **Tracks:** 4px.
*   **Controls:** 8px.
*   **Cards:** 12px.
*   **Pill shape:** primary buttons only.

## Components

*   **Route row:** the shop name and address, with the visit status as icon
    plus text. The status is one of Chưa ghé, Đã check-in, Đã đặt hàng, or
    Bỏ qua (with a reason).
*   **Check-in:** it shows the distance and accuracy.
    *   Within 50 m, the rep presses "Check-in".
    *   Outside 50 m, the button becomes "Check-in ngoại lệ", which requires a
        reason (from a listbox) and a photo.
    *   If a fake location is detected, check-in is blocked and the screen
        says how to fix it.
*   **Shop detail:** balance, tier, the "data as of" time, the target gap
    ("Còn 250.000 ₫ doanh số để nhận thêm 1.000 điểm"), and suggested
    products, each with its reason.
*   **Order entry:** quantity steppers and a running total. Offline, the
    order is saved on the phone and marked "Chờ gửi".
*   **Sync queue:** each item is Chờ gửi, Đang gửi, Đã gửi or Lỗi (with a
    retry button). The screen states that each item is sent only once.
*   **Shop activation:** the rep enters the owner's phone number, sees the
    matching shop, and enters the code the owner reads out. A separate
    "no match" state is shown when nothing is found.

## Do's and Don'ts

| Do | Don't |
|---|---|
| Show the sync state on every screen. | Hide whether an action has reached the server. |
| Keep every action usable offline, with a client ID. | Block a rep because the signal is weak. |
| Use 48px targets. | Use 32px icon buttons. |
| Present a check-in exception as a deliberate path with a reason. | Silently accept a check-in from outside the radius. |
