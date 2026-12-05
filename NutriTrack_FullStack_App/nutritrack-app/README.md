# NutriTrack — Nutrition and Weekly Weight Tracker

Full-stack React + Vite / Node.js + Express / SQLite application based on the supplied light-blue-and-white PowerPoint prototype.

## Features
- Account registration and login (bcrypt password hashing, JWT authentication)
- USDA FoodData Central food search (server-side API proxy)
- Food logging with serving size (grams), breakfast/lunch/dinner/snack, deletion
- Daily calories, protein, carbs and fat dashboard
- Editable nutrition goals
- Food log history by date
- Favorite foods
- Weekly weight check-ins with an interactive trend chart and history
- Mobile-responsive design

## Requirements
- Node.js 22+ (recommended)
- Free USDA FoodData Central API key: https://fdc.nal.usda.gov/api-key-signup/

## Local setup

```bash
cd nutritrack-app
npm install
npm run install:all
cp server/.env.example server/.env
```

Edit `server/.env` and set `JWT_SECRET` to a long random string and `USDA_API_KEY` to your USDA key. `DEMO_KEY` may be rate-limited.

```bash
npm run dev
```

Open **http://localhost:5173**. Express API runs on **http://localhost:4000** and Vite proxies `/api` requests to it.

## Production / hosting

```bash
npm run build
NODE_ENV=production JWT_SECRET='your-strong-random-secret' USDA_API_KEY='your-key' npm start
```

The Express server serves the built frontend from `client/dist` on `PORT` (default 4000). Use a Node-compatible host with **persistent disk storage** for `server/data/nutritrack.db` or set `DATABASE_PATH` to a persistent volume path. Ephemeral hosting storage will lose user data on redeploy. Configure HTTPS in production, restrict `CLIENT_ORIGIN` if frontend and backend are deployed separately, and never commit `.env`.

**Deployment status:** Source is prepared for deployment; no live URL is included. You must deploy it to your own hosting account.

## API routes

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/auth/register` | Register |
| POST | `/api/auth/login` | Login |
| GET | `/api/me` | Current user |
| GET, PUT | `/api/goals` | Read/update daily goals |
| GET, POST | `/api/logs` | Read/add food entries |
| PUT, DELETE | `/api/logs/:id` | Update/delete food entries |
| GET | `/api/history` | Aggregate recent days |
| GET | `/api/foods/search?q=...` | USDA food search |
| GET, POST | `/api/weights` | Read/add or update a date's weight |
| DELETE | `/api/weights/:id` | Delete weight entry |
| GET, POST | `/api/favorites` | Read/save favorites |
| DELETE | `/api/favorites/:id` | Remove favorite |
| GET | `/api/health` | Health check |

All endpoints except register/login/health require `Authorization: Bearer <token>`.

## Prototype mapping
- Prototype login → Auth page
- Prototype dashboard → Dashboard with macro progress bars
- Prototype search + serving selection → Add Food page
- Prototype goal editing → Goals page
- Prototype history → History page + date-filtered dashboard
- New feature → Weight Progress page with weekly check-ins and chart

## Heuristic evaluation (required for class)

The team must actually run an evaluation with another group and document findings. Suggested evaluator tasks:
1. Register and log in.
2. Search for chicken breast, set 100 g, and add it to Lunch; verify the dashboard updates.
3. Change protein goal from 160 g to 180 g; verify the new goal on the dashboard.
4. View an earlier date's food log.
5. Add weight check-ins for two different weeks and inspect the trend chart.

Evaluate navigation clarity, visibility of system status, consistency, error prevention, labels, mobile layout, and feedback after saving. **Record actual problems found, severity, fixes, and before/after screenshots**. Do not claim an evaluation or revision happened unless it actually did.

## Team role suggestion (assign real members)
- UX/UI lead: design system, responsiveness, heuristic evaluation and revision
- Frontend lead: React screens, state management, accessibility
- Backend/database lead: Express API, SQLite schema, auth
- Integration/testing/deployment lead: USDA integration, testing, deployment, video

A 3-person team can combine the last role with another.

## Important limitations
- USDA data types vary: nutrient data is normalized from reported values; for branded foods, check label serving units. The UI treats displayed nutrition as per 100 g estimates; some USDA branded records may instead use different reported bases.
- Weight is stored in kilograms; one record per calendar date. The interface encourages weekly check-ins but does not restrict users to exactly one entry per week.
- This app is a tracker, not medical or dietary advice.
- Authentication uses bearer tokens in localStorage for classroom simplicity. For a public production app, prefer secure HTTP-only cookies, CSRF protection, email verification, password reset, and stricter CORS controls.
