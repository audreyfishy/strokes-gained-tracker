# SG Tracker

A golf performance tracker built around **Strokes Gained** analysis.
Players log every shot of a round; the app computes Strokes Gained against a
tour-level baseline and breaks it down into Off-the-Tee, Approach,
Around-the-Green and Putting. Teams can share rounds, compare players and keep
a practice journal.

ストロークスゲインド（Strokes Gained）分析を中心にした、ゴルフのパフォーマンス記録アプリです。
ショット単位で入力したラウンドから SG を計算し、ティーショット・アプローチ・グリーン周り・パッティングに分けて表示します。
グループでのラウンド共有、選手比較、練習日誌にも対応しています。

## Features

- Shot-by-shot round entry (lie + distance), 9 to 72 holes
- Strokes Gained per shot, per hole and per round, by category
- Stats and trends over time, distance-band breakdowns
- Groups: shared rounds, rankings, member comparison, comments and likes
- Practice journal and training log (enabled per group)
- Shareable read-only round links

## Tech stack

| Area | Tech |
|---|---|
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, Chart.js |
| Backend | FastAPI (Python 3.11+) |
| Database | Cloud Firestore |
| Auth | Firebase Authentication |
| Hosting | Firebase Hosting + Cloud Run (optional) |

## Getting started

You need Node.js 18+, Python 3.11+ and a Firebase project of your own
(Firestore + Authentication enabled).

### Backend

```bash
cd backend
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env            # fill in your Firebase project values
# Credentials: either put a service-account key at FIREBASE_CREDENTIALS_PATH
# or run `gcloud auth application-default login`.
uvicorn app.main:app --reload --port 8000
```

API docs: http://localhost:8000/api/docs

### Frontend

```bash
cd frontend
npm install
cp .env.example .env.local      # fill in your Firebase web app config
npm run dev
```

App: http://localhost:5173

## Configuration

| Variable | Where | Purpose |
|---|---|---|
| `FIREBASE_*`, `GCP_PROJECT_ID` | backend | Your Firebase / GCP project |
| `SECRET_KEY` | backend | Random secret for token signing. Never commit it |
| `FIRESTORE_ENV` | backend | Collection prefix (`dev` → `dev_*`, empty → `prod_*`) |
| `ADMIN_EMAIL` | backend | Optional app-wide admin. Empty means no app admin |
| `SMTP_*` | backend | Optional, for feedback / notification emails |
| `VITE_FIREBASE_*` | frontend | Firebase web app config |
| `VITE_ADMIN_EMAIL` | frontend | Optional, same as `ADMIN_EMAIL` |
| `VITE_JOURNAL_GROUP_NAME` | frontend | Optional. Members of this group see the practice journal |

## Data

- `backend/data/sg_reference_data.json`: expected-strokes baseline used for SG.
- `backend/data/courses.json`: a **small sample** of course layouts. The full
  course database used by the hosted service is not included; add your own
  courses in the same format.
- No user data is included in this repository.

## How Strokes Gained is categorised

- Off-the-Tee: the first shot on par 4 and par 5 holes
- Putting: shots from the green
- Around-the-Green: shots from 30 yards or closer
- Approach: everything else, including tee shots on par 3s

See [docs/SG_CALCULATION_SPEC.md](docs/SG_CALCULATION_SPEC.md) for details.

## Contributing

Issues and pull requests are welcome. Please do not include real player data,
credentials or `.env` files in issues or PRs.

## Security

If you find a security problem, please open a GitHub security advisory
(Security → Report a vulnerability) instead of a public issue.

## License

[MIT](LICENSE)
