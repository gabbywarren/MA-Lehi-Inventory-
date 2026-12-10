# Lehi MA Lab Supply Inventory & Ordering App

A mobile-first React + TypeScript + Tailwind CSS web app for the MTECH Lehi Campus Medical Assistant labs, seeded directly from `Copy of Lehi MA Supply Inventory & Ordering.xlsx` and built for Firebase Firestore real-time syncing across all 7 staff members.

## Quick Start (Runs Immediately in Local Campus Mode)

Because Firebase isn't configured yet, the app automatically boots in **Local Campus Mode** pre-seeded with all **238 items across all 10 Lehi lab categories**, saving edits in your browser so you can use and test every screen right away.

```bash
# If Node.js is installed globally:
npm install
npm run dev

# Or using the bundled local Node.js runtime in this folder:
PATH="$PWD/.tools/node/bin:$PATH" npm run dev
```

Open `http://localhost:5173` on your computer or lab iPad on the same network.

## Connecting Firebase Firestore Later (Live Multi-Device Sync)

When you're ready to enable real-time syncing across all 7 staff phones, iPads, and computers:

1. Create a free Firebase project at [console.firebase.google.com](https://console.firebase.google.com).
2. Enable **Authentication** → **Google** sign-in (and optionally **Email/Password** for a shared lab iPad account like `lehi-malab@mtec.edu`).
3. Create a **Cloud Firestore** database and deploy `firestore.rules` + `firestore.indexes.json`.
4. Copy `.env.example` to `.env.local` and paste your Firebase Web App config keys.
5. Seed Firestore with either:
   - **One-click inside the app:** Sign in and tap **"Seed 238 Items Now"** on the welcome banner, **or**
   - **CLI script:** Place your Firebase Admin `serviceAccountKey.json` in this folder and run:
     ```bash
     npm run import:firestore
     ```

## Useful Commands

- `npm run dev` — Start local development server
- `npm run build` — Type-check & create production bundle
- `npm run test` — Run Vitest unit & Excel import verification tests
- `npm run import:dry-run` — Preview Excel import summary without writing files
- `npm run import:seed-json` — Regenerate `src/data/seedSnapshot.json` from `Copy of Lehi MA Supply Inventory & Ordering.xlsx`
- `npm run import:firestore` — Seed Cloud Firestore directly from the Excel workbook
