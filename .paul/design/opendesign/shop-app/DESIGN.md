---
version: alpha
name: Loyalty System shop app (Accent ladder)
description: Light, quiet ledger for Vietnamese pharmacy and grocery owners. One tenant accent on small marks only; pale tints carry areas.
colors:
  primary: "#b8336a"
  primary-hover: "#9f2c5c"
  primary-active: "#85244c"
  on-primary: "#ffffff"
  tint: "#fdf2f7"
  tint-ink: "#6b1d3e"
  ground: "#f9fafb"
  surface: "#ffffff"
  raised: "#f3f4f6"
  border: "#e5e7eb"
  border-strong: "#6b7280"
  text: "#111827"
  muted: "#5f6672"
  positive: "#247b50"
  negative: "#c4242a"
  warning: "#92400e"
typography:
  display:
    fontFamily: Be Vietnam Pro
    fontSize: 36px
    fontWeight: 600
    lineHeight: 1.25
    fontFeature: '"tnum" 1'
  heading:
    fontFamily: Be Vietnam Pro
    fontSize: 24px
    fontWeight: 600
    lineHeight: 1.25
  title:
    fontFamily: Be Vietnam Pro
    fontSize: 20px
    fontWeight: 600
    lineHeight: 1.25
  body:
    fontFamily: Be Vietnam Pro
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.5
  body-strong:
    fontFamily: Be Vietnam Pro
    fontSize: 16px
    fontWeight: 500
    lineHeight: 1.5
  caption:
    fontFamily: Be Vietnam Pro
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.5
  amount:
    fontFamily: Be Vietnam Pro
    fontSize: 16px
    fontWeight: 600
    lineHeight: 1.5
    fontFeature: '"tnum" 1'
rounded:
  bar: 4px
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
  "16": 64px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.full}"
    height: 48px
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.full}"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.card}"
  row-selected:
    backgroundColor: "{colors.tint}"
    textColor: "{colors.tint-ink}"
  progress-track:
    backgroundColor: "{colors.tint}"
    rounded: "{rounded.bar}"
  progress-fill:
    backgroundColor: "{colors.primary}"
    rounded: "{rounded.bar}"
  card-hairline:
    backgroundColor: "{colors.border}"
  control-border:
    backgroundColor: "{colors.border-strong}"
  status-positive:
    textColor: "{colors.positive}"
  status-negative:
    textColor: "{colors.negative}"
  status-warning:
    textColor: "{colors.warning}"
---

# Loyalty System shop app

Screens: `01` to `13` in this folder, with screenshots in `screens/`. These
tokens are copied from `assets/theme.css`, and that file wins if the two ever
differ.

## Overview

This is a quiet ledger for shop owners who check their points between
customers. Each screen answers one question in the shop's own numbers: how
many points I have, why they changed, and what I can redeem. The balance is
the only large element on the home screen. Every balance carries the time it
was last updated ("Cập nhật lúc 06:00, 14/11"), because points arrive in a
nightly batch.

There is one place for warmth. A coin mark and a count-up of at most 400ms
appear when new points arrive. Reduced-motion settings switch the count-up
off.

The app is light only. Shop counters are brightly lit, and a dark theme was
rejected (spec section 14).

## Colors

There is one tenant accent: sample brand A, raspberry **#b8336a**. At runtime
it is replaced by each brand's own colour. That colour must pass these
contrast checks against the admin's live contrast check (admin `10-cai-dat`):

*   4.5:1 for white text on the accent;
*   3:1 for the accent on white.

Where the full accent may appear:

*   the single filled button on a screen;
*   the active tab icon;
*   progress fills.

Pale tint **#fdf2f7**, with ink **#6b1d3e**, covers selected rows, chips and
progress tracks.

Everything else is neutral. Status always pairs an icon with text:

*   positive **#247b50**, written with a "+" sign;
*   negative **#c4242a**, written with a "-" sign;
*   warning **#92400e**.

Sample brands B and C use teal **#0f6b6b** and blue **#2a4fc7**. They show
that switching the accent works.

## Typography

There is one family, **Be Vietnam Pro**, chosen for complete Vietnamese
stacked diacritics (ệ, ữ, ở). It uses three weights: 400, 500 and 600.

*   **Sizes:** caption 14px (never smaller), body 16px, title 20px, heading
    24px, display 36px.
*   **Numbers:** every number uses tabular figures.
*   **Money:** written `1.250.000 ₫`.
*   **Points:** written `5.240 điểm`.
*   **Dates:** written `14/11/2026`.

## Layout

*   **Screen size:** phone at 390x844.
*   **Navigation:** a bottom tab bar with 4 tabs (Trang chủ, Lịch sử, Đổi
    quà, Ví quà).
*   **Spacing:** a 4px grid. Blocks are 16px apart. Section gaps are 24px or
    larger.
*   **Touch targets:** 44px minimum. Primary buttons are 48px tall.

## Elevation & Depth

Surfaces are flat, with no drop shadows on cards. Depth comes from 1px
hairline borders (**#e5e7eb**) and the change from ground (**#f9fafb**) to
surface (**#ffffff**). Inputs and secondary buttons use a stronger border
(**#6b7280**), so a field's edge is visible.

## Shapes

*   **Bars:** 4px.
*   **Inputs and chips:** 8px.
*   **Cards:** 12px.
*   **Pill shape:** only on buttons.

## Components

*   **Balance card:** the number, the "updated at" time, then a progress bar
    to the target. The target uses one wording everywhere: "Còn 250.000 ₫
    doanh số để nhận thêm 1.000 điểm".
*   **Ledger row:**
    *   The reason is written in plain words on the left.
    *   The signed amount sits on the right, in tabular figures.
    *   Rows are grouped under day headers.
    *   Tapping a row opens a bottom sheet explaining the calculation.
*   **Voucher card:**
    *   It shows the partner, value, points cost and stock.
    *   Confirming opens a 6-digit PIN pad.
    *   A redemption can be PENDING. The screen then says "Đang xử lý" and
        shows the points as held, with no success animation.
*   **Status banner:**
    *   Full hairline border, icon plus text.
    *   It is never a coloured bar on one side.
    *   Used for offline states and the negative balance.
*   **Picker:** a listbox, never a native select.

The states covered by these screens are:

*   first morning, before any nightly batch (`03`);
*   negative balance, with redemption locked (`03`);
*   empty ledger (`04`);
*   loading catalogue (`05`);
*   pending redemption (`06`);
*   failed redemption (`11`);
*   offline, on Trang chủ and Ví quà (`12`);
*   empty notifications (`09`);
*   complaint submitted (`08`).

## Do's and Don'ts

| Do | Don't |
|---|---|
| Use one filled button per screen. | Put two filled buttons side by side. |
| Show the time on every balance. | Show a number that does not say when it was last updated. |
| Pair status with an icon and text. | Use colour alone to show status. |
| Show a pending redemption as held points. | Show success before the partner confirms. |
| Use a listbox for choices. | Use a native `<select>`. |
| Give cards full hairline borders. | Give cards a coloured border on one side. |
| Use the sample data's real shop and partner names. | Use lorem ipsum, mascots, 3D coins per action, spin wheels or emoji. |
