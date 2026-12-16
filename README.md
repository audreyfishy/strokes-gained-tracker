# SG Tracker

[![CI](https://github.com/audreyfishy/strokes-gained-tracker/actions/workflows/ci.yml/badge.svg)](https://github.com/audreyfishy/strokes-gained-tracker/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

A golf performance tracker built around **Strokes Gained** analysis.
Players log every shot of a round; the app computes Strokes Gained against a
tour-level baseline and breaks it down into Off-the-Tee, Approach,
Around-the-Green and Putting. Teams can share rounds, compare players and keep
a practice journal.

ストロークスゲインド（Strokes Gained）分析を中心にした、ゴルフのパフォーマンス記録アプリです。
ショット単位で入力したラウンドから SG を計算し、ティーショット・アプローチ・グリーン周り・パッティングに分けて表示します。
グループでのラウンド共有、選手比較、練習日誌にも対応しています。

![Round scorecard with Strokes Gained per hole, and Strokes Gained by distance band](docs/images/screenshots.png)

<sub>Generated demo data. The interface is in Japanese.</sub>

## Features

- Shot-by-shot round entry (lie + distance), up to 18 holes
- Strokes Gained per shot, per hole and per round, by category
- Stats and trends over time, distance-band breakdowns
- Groups: shared rounds, rankings, member comparison, comments and likes
- Practice journal and training log (enabled per group)
- Shareable read-only round links

## Tech stack

| Area | Tech |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS, Chart.js |
| Backend | FastAPI (Python 3.11+) |
| Database | Cloud Firestore |
| Auth | Firebase Authentication |
| Hosting | Firebase Hosting + Cloud Run (optional) |

## Getting started

You need Node.js 20.19+ (or 22.12+) and Python 3.11+.

### Try it locally without a Firebase project

This runs against the Firestore emulator (needs Java 11+) with generated demo
data and no login. Run each block in its own terminal.

```bash
cd frontend
npx firebase-tools@13 emulators:start --only firestore --project demo-sgtracker
```

```bash
cd backend
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env            # set both project IDs to demo-sgtracker and
                                # uncomment FIRESTORE_EMULATOR_HOST
uvicorn app.main:app --port 8000
```

```bash
cd backend && source venv/bin/activate
python -m scripts.seed_demo
```

```bash
cd frontend
npm ci
cp .env.example .env.local
echo "VITE_E2E_BYPASS_AUTH=1" >> .env.local
npm run dev                     # http://localhost:5173/app
```

### Use your own Firebase project

Enable Firestore and Authentication in the project, then:

#### Backend

```bash
cd backend
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env            # fill in your Firebase project values
# Credentials: run `gcloud auth application-default login`,
# or set FIREBASE_CREDENTIALS_PATH to a service-account key.
uvicorn app.main:app --reload --port 8000
```

API docs: http://localhost:8000/api/docs

#### Frontend

```bash
cd frontend
npm ci
cp .env.example .env.local      # fill in your Firebase web app config
npm run dev
```

App: http://localhost:5173

## Configuration

| Variable | Where | Purpose |
|---|---|---|
| `FIREBASE_*`, `GCP_PROJECT_ID` | backend | Your Firebase / GCP project |
| `SECRET_KEY` | backend | Required by the settings loader. Set a random value and never commit it |
| `FIRESTORE_ENV` | backend | Collection prefix (`dev` → `dev_*`, empty → `prod_*`) |
| `ADMIN_EMAIL` | backend | Optional app-wide admin. Empty means no app admin |
| `SMTP_*` | backend | Optional, for feedback / notification emails |
| `VITE_FIREBASE_*` | frontend | Firebase web app config |
| `VITE_ADMIN_EMAIL` | frontend | Optional, same as `ADMIN_EMAIL` |
| `VITE_JOURNAL_GROUP_NAME` | frontend | Optional. Members of this group see the practice journal |
| `VITE_SITE_URL` | frontend | Optional. Public URL used for canonical and share links |
| `VITE_GA_MEASUREMENT_ID` | frontend | Optional. Google Analytics stays off when empty |

> [!WARNING]
> `FIRESTORE_ENV=dev` lets any caller act as any user through the `X-Dev-User`
> header. It is for local development only. Set `FIRESTORE_ENV=prod` on every
> server that is reachable from outside, and never ship a frontend built with
> `VITE_E2E_BYPASS_AUTH`.

`frontend/index.html` and `frontend/public/` (`landing.html`, `sitemap.xml`,
`robots.txt`, privacy policy, terms) describe the original hosted site. Replace
them when you deploy your own.

## Data

- `backend/data/sg_reference_data.json`: expected-strokes baseline used for SG.
- `backend/data/courses.json`: three sample course layouts showing the format.
  The course database used by the hosted service is not included.
- `backend/data/pga_sg_leaders.json`: static placeholder figures for the
  comparison view. They are not official or current PGA TOUR statistics.
- No user data is included in this repository.

## How Strokes Gained is categorised

- Off-the-Tee: the first shot on par 4 and par 5 holes
- Putting: shots from the green
- Around-the-Green: shots from 30 yards or closer
- Approach: everything else, including tee shots on par 3s

See [docs/SG_CALCULATION_SPEC.md](docs/SG_CALCULATION_SPEC.md) for details.

## Tests

```bash
cd backend && pytest
cd frontend && npx tsc --noEmit && npm run build
```

Browser tests that need a running app and a test account are in
[backend/tests/e2e](backend/tests/e2e/README.md).

## Contributing

Issues and pull requests are welcome. Please do not include real player data,
credentials or `.env` files in issues or PRs.

## Security

If you find a security problem, please open a GitHub security advisory
(Security → Report a vulnerability) instead of a public issue.

## License

[MIT](LICENSE)
