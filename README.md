# KHG Deal Desk

Price list, deal calculator and deal approvals for Kundan Hyundai – built on the KHG ERP stack
(Node.js + PostgreSQL + React). All prices come from one engine (`shared/engine.js`) that is a line-by-line
port of `KHG_Price_List_Calculator.xlsx`; the test suite checks it against all 246 variants of that workbook
(2,952 values, 0 differences).

## What it does
| Screen | Who | What |
|---|---|---|
| **New deal** | everyone | Pick model → fuel → transmission → variant, tick Hyundai offers, insurance, RTO type, EW/SOT/RMK, GPS, 3M, accessories, finance, and type the **total discount**. The deal sheet (Particulars / Discount / Net price) splits it into HMIL scheme, festival bonus, exchange, corporate, **Free Insurance** and **Cash Discount**, plus the TCS saving. Customer PDF in one click. |
| **Deals & approvals** | SC: own deals · Manager: all | Deals within the target margin are approved automatically; the rest wait for a manager (Approve / Reject with remarks). Then Booked → Delivered or Lost. Conversion and earnings summary. |
| **Price list** | everyone | Model-wise on-road price list (individual & corporate) with Excel export. Managers also see DM, insurance payout and the maximum discount at zero margin. |
| **Admin** | Admin edits · Manager views | Monthly updates (upload Hyundai FPS price list, scheme circular, accessories), Hyundai offers grid, all rates (RTO, TCS, insurance tariff, add-on matrix by insurer, payout %, policy practice), variants, users, change log. |

### Rules built in
* **Insurance in the price list** = highest premium of all 11 HIIB insurers for the same 7-cover pack (+ Battery Protect on EVs); the policy is issued at the practice OD discount (small car 80 %, big car 10 %, taxi = insurer max) and the gap is "Free Insurance".
* **RTO** is always on Hyundai's stated ex-showroom; only **TCS** drops with the discount.
* **Discount routing**: Hyundai offers stay on the invoice → as much as possible as Free Insurance → the rest is Cash Discount off the ex-showroom before GST.
* **Kitty** = offers + free-insurance room + (DM first, then EW/SOT/accessory margin − our share of offers) × (1 + GST). **Insurance payout is kept out of the deal** and shown at the bottom (managers only).
* Sales consultants never receive DM, margins, payout or the kitty build-up from the server, and cannot change the policy discount or DM.

## Run it
### With Docker (easiest)
```bash
docker compose up -d --build        # app on http://localhost:4000
```
First start loads the price list and creates `admin / ChangeMe@123` – sign in and change it (top-right → your name).

### Without Docker
Needs Node.js 20+ and PostgreSQL 14+.
```bash
createdb khg_dealdesk                       # or create it in pgAdmin
cp server/.env.example server/.env          # set DATABASE_URL and JWT_SECRET
npm run setup && npm run build
npm run seed                                # tables + data + admin user
npm start                                   # http://localhost:4000
```
Development: `npm run dev:server` and `npm run dev:client` (Vite on :5173 proxies /api).

## Monthly routine (Admin → Monthly updates)
1. **Hyundai price list** – upload the Field Price Structure .xlsx → *Check file* shows every price change, new spec codes and variants missing from the file → *Apply*.
2. **Offers circular** – Admin → Hyundai offers → *Download Excel*, change amounts, upload back (or edit the grid). Switch the festival bonus on/off there.
3. **Rates** – change anything in Rates & insurance (RTO %, insurer add-on %, payout %, target margin…) and *Save*. Every price and deal recalculates at once; old deals keep the snapshot they were saved with.

## Project layout
```
shared/engine.js          pricing + deal engine (used by the server)
shared/test/engine.test.mjs  checks the engine against the Excel workbook
server/src                Express API, PostgreSQL schema, seed, auth (JWT), Excel import/export
server/seed/seed.json     data extracted from KHG_Price_List_Calculator.xlsx
server/test/api.test.mjs  API smoke test (roles, approvals, rate changes)
client/src                React app (Vite)
tools/extract_seed.py     rebuild seed.json from a newer workbook
```

## Still to confirm
* Finance payout %, basic-kit margin % and EW commission % are 0 until you enter them in Rates.
* EV insurance practice (10 % OD discount, 85 % payout) is assumed the same as big cars.
* Bayon has no insurer-wise add-on rates yet (uses the default 1 %).

## Hosted version (no server)
`VITE_HOSTED=1 npm --prefix client run build` builds `client/dist-hosted/index.html` – the same app as one page that runs the
engine in the browser and keeps deals, rates, offers and roles in the claude.ai artifact database (`client/src/hosted/backend.js`).
Identity comes from claude.ai sign-in: the owner is admin; the admin sets everyone else's role under Admin → Users.
In this mode role limits are enforced in the page, not by a server – for full security use the Node/PostgreSQL version.
