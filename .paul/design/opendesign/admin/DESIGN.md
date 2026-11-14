---
version: alpha
name: Loyalty System admin (Achromatic ledger)
description: Desktop web admin and distributor portal. The chrome holds no colour; the tenant accent marks only the main data element.
colors:
  primary: "#141414"
  primary-hover: "#333333"
  primary-active: "#000000"
  on-primary: "#ffffff"
  secondary: "#e5e5e5"
  secondary-hover: "#d6d6d6"
  on-secondary: "#0a0a0a"
  accent: "#b8336a"
  series-prior: "#8f8f8f"
  track: "#eeeeee"
  ground: "#f8f8f8"
  surface: "#ffffff"
  raised: "#eeeeee"
  border: "#e6e6e6"
  border-strong: "#c9c9c9"
  rule: "#f0f0f0"
  text: "#0a0a0a"
  text-2: "#3d3d3d"
  muted: "#6b6b6b"
  positive: "#2e7d32"
  negative: "#c4242a"
  warning: "#92400e"
  pill-positive-bg: "#dcfae5"
  pill-positive-ink: "#04250e"
  pill-negative-bg: "#ffedea"
  pill-negative-ink: "#831c1e"
  pill-warning-bg: "#fffbeb"
  pill-warning-ink: "#92400e"
  pill-neutral-bg: "#eeeeee"
  pill-neutral-ink: "#3d3d3d"
typography:
  lead:
    fontFamily: Be Vietnam Pro
    fontSize: 40px
    fontWeight: 600
    lineHeight: 1.2
    fontFeature: '"tnum" 1'
  h1:
    fontFamily: Be Vietnam Pro
    fontSize: 24px
    fontWeight: 600
    lineHeight: 1.2
  xl:
    fontFamily: Be Vietnam Pro
    fontSize: 20px
    fontWeight: 600
    lineHeight: 1.2
  lg:
    fontFamily: Be Vietnam Pro
    fontSize: 18px
    fontWeight: 500
    lineHeight: 1.5
  body:
    fontFamily: Be Vietnam Pro
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.5
  sm:
    fontFamily: Be Vietnam Pro
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.5
  xs:
    fontFamily: Be Vietnam Pro
    fontSize: 13px
    fontWeight: 500
    lineHeight: 1.5
  figure:
    fontFamily: Be Vietnam Pro
    fontSize: 16px
    fontWeight: 600
    lineHeight: 1.5
    fontFeature: '"tnum" 1'
rounded:
  bar: 4px
  control: 6px
  card: 8px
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
    rounded: "{rounded.control}"
    height: 40px
  button-secondary:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.on-secondary}"
    rounded: "{rounded.control}"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.card}"
  chart-current:
    backgroundColor: "{colors.accent}"
  chart-prior:
    backgroundColor: "{colors.series-prior}"
  budget-bar-fill:
    backgroundColor: "{colors.accent}"
    rounded: "{rounded.bar}"
  budget-bar-track:
    backgroundColor: "{colors.track}"
    rounded: "{rounded.bar}"
  card-hairline:
    backgroundColor: "{colors.border}"
  pill-positive:
    backgroundColor: "{colors.pill-positive-bg}"
    textColor: "{colors.pill-positive-ink}"
  pill-negative:
    backgroundColor: "{colors.pill-negative-bg}"
    textColor: "{colors.pill-negative-ink}"
  pill-warning:
    backgroundColor: "{colors.pill-warning-bg}"
    textColor: "{colors.pill-warning-ink}"
  pill-neutral:
    backgroundColor: "{colors.pill-neutral-bg}"
    textColor: "{colors.pill-neutral-ink}"
  sidebar:
    width: 240px
  properties-rail:
    width: 320px
---

# Loyalty System admin and distributor portal

Screens: `01` to `12` in this folder, with screenshots in `screens/`.

| Screens | Surface |
|---|---|
| `01` to `10` | Brand admin |
| `11` | Distributor portal |
| `12` | Admin at 390px |

These tokens are copied from `assets/theme.css`, and that file wins if the
two ever differ.

## Overview

The admin is a working tool for Trade Marketing makers and checkers, Finance
and Support. It follows the "Calm frame, dense contents" principle from the
Linear taste study:

*   real-size tables with tabular, right-aligned numbers;
*   a properties rail for detail views;
*   one lead number on the dashboard (`18.420.300 điểm`).

The approval rules are visible in the interface. Every screen that changes
money or rules names the maker, the checker, and why the maker cannot approve
their own request.

## Colors

*   **The chrome holds no colour.** The primary action is near-black
    **#141414**. Secondary actions are grey **#e5e5e5**.
*   **The tenant accent** (sample **#b8336a**) appears only on the main data
    element of a screen:
    *   the current-period line on the dashboard chart;
    *   budget-used bars.

    The prior period is grey **#8f8f8f**.
*   **Status pills** always pair an icon with text:
    *   positive: **#dcfae5** with **#04250e**;
    *   negative: **#ffedea** with **#831c1e**;
    *   warning: **#fffbeb** with **#92400e**;
    *   neutral: **#eeeeee** with **#3d3d3d**.

## Typography

The typeface is **Be Vietnam Pro** at 400, 500 and 600.

*   **Lead number:** 40px.
*   **Page title:** 24px.
*   **Body:** 16px.
*   **Table and secondary text:** 14px.
*   **Labels and pills:** 13px.
*   **Bold:** only on money and counts.
*   **Figures:** every figure is tabular. Figures in tables are right-aligned.

## Layout

*   **Desktop frame:** 1440x900, with a 240px labelled sidebar (no icon-only
    navigation) and a 64px top bar. The top bar holds the tenant, a period
    listbox and the user.
*   **Content:** maximum width 1200px. Detail views add a 320px properties
    rail.
*   **Phone layout** (`12`): the sidebar becomes a menu button. Approve and
    reject sit at the bottom. Nothing scrolls sideways at 390px.

## Elevation & Depth

Surfaces are flat. Cards use 1px hairline borders (**#e6e6e6**). Tables use
row rules (**#f0f0f0**). Nothing has a drop shadow.

## Shapes

*   **Bars:** 4px.
*   **Inputs, buttons and pills:** 6px.
*   **Cards:** 8px.

## Components

*   **Dashboard** (`01`):
    *   the lead number;
    *   four supporting tiles, each with a one-line description;
    *   a 30-day chart with a labelled y-axis;
    *   a "Cần xử lý" list with counts.
*   **Campaigns** (`02`, `03`):
    *   status pills, including "Hết ngân sách" (budget exhausted);
    *   rule-type selection as segmented cards, where the selected card shows
        a border, a check icon and a label;
    *   a budget hint;
    *   simulation results.
*   **Approvals** (`04`):
    *   a queue with counts;
    *   a diff of what changes;
    *   the simulation result;
    *   "Phê duyệt" as the primary action. "Từ chối" requires a reason.
*   **Distributor intake** (`05`):
    *   a status timeline for each distributor file;
    *   counts of valid, unmapped, conflicting, invalid and other-brand lines;
    *   a flag for files submitted after the 02:00 deadline.
*   **Shop ledger** (`06`):
    *   signed entries, each with an expandable explanation;
    *   a properties rail showing balance, held points, tier and linked
        distributors.
*   **Reconciliation** (`07`):
    *   the four daily checks;
    *   a failing check shown with its cause and links to the affected
        entries.
*   **Redemptions** (`08`):
    *   a pending queue, where points are held for up to 24 hours and a case
        then goes to Support;
    *   a partner statement line.
*   **Support** (`09`):
    *   cases;
    *   adjustment requests that go to Finance.
*   **Settings** (`10`):
    *   roles;
    *   the brand accent, with a live contrast check (4.5:1 for white text on
        the accent, 3:1 for the accent on white). A failing colour is shown
        as an example.
    *   feature switches;
    *   default rules.
*   **Distributor portal** (`11`):
    *   file upload;
    *   the last 7 nights;
    *   errors per row, with a suggested fix;
    *   mapping requests;
    *   the gift order queue.

## Do's and Don'ts

| Do | Don't |
|---|---|
| Use a near-black primary button. | Use a brand-coloured primary button. |
| Keep the accent on the main data element. | Tint cards or KPI tiles with the accent. |
| Label every chart's y-axis. | Use pie charts or decorative dot-matrix art. |
| State the maker-checker rule next to the action. | Allow anyone to approve their own request. |
| Fit every table inside its card at 1440px. | Clip columns at the card edge. |
