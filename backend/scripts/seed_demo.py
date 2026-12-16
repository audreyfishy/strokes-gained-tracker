"""Fill a local dev server with made-up rounds so there is something to look at.

Needs the backend running with FIRESTORE_ENV=dev, ideally on the Firestore emulator.

    python -m scripts.seed_demo [--api http://localhost:8000] [--user test-dev-user] [--rounds 8]
"""
import argparse
import random
from datetime import datetime, timedelta

import httpx

from app.services.strokes_gained import calculate_shot_sg

PARS = [4, 5, 3, 4, 4, 3, 4, 5, 4, 4, 4, 3, 5, 4, 4, 3, 5, 4]
TEE_YARDS = {3: (140, 200), 4: (330, 440), 5: (480, 560)}
CLUBS = [(230, "3W"), (200, "5W"), (180, "5I"), (165, "6I"), (150, "7I"), (135, "8I"), (120, "9I"), (100, "PW"), (0, "SW")]


def club_for(distance: int) -> str:
    return next(name for limit, name in CLUBS if distance >= limit)


def play_hole(rng: random.Random, hole: int, par: int) -> list:
    """Simulate one hole. Distances are yards off the green and feet on it."""
    shots = []

    def hit(club, distance, lie, holed=False):
        shots.append({
            "hole_number": hole, "shot_number": len(shots) + 1, "club": club,
            "distance_remaining": max(1, round(distance)), "lie": lie, "holed": holed,
        })

    distance, lie = rng.randint(*TEE_YARDS[par]), "tee"
    while True:
        if lie == "tee" and par > 3:
            hit("DR", distance, lie)
            distance = max(40, distance - rng.gauss(245, 18))
            lie = rng.choices(["fairway", "rough", "sand"], [62, 33, 5])[0]
            continue
        hit(club_for(distance), distance, lie)
        if distance > 235:
            distance, lie = max(25, distance - rng.gauss(215, 15)), rng.choice(["fairway", "fairway", "rough"])
            continue
        miss = abs(rng.gauss(0, 0.075 if lie in ("tee", "fairway") else 0.11)) * distance + rng.uniform(0.5, 3)
        if miss > 12:
            distance, lie = miss, rng.choice(["rough", "rough", "fairway", "sand"])
            continue
        feet = miss * 3
        break
    while rng.random() > max(0.03, min(0.99, 1.12 - 0.075 * feet)):
        hit("PT", feet, "green")
        feet = max(1, abs(rng.gauss(0, 0.11)) * feet)
    hit("PT", feet, "green", holed=True)

    for shot, after in zip(shots, shots[1:] + [None]):
        shot["sg_value"] = calculate_shot_sg(
            hole, shot["shot_number"], shot["distance_remaining"], shot["lie"],
            after["distance_remaining"] if after else 0, after["lie"] if after else "green",
            holed=shot["holed"],
        )["sg_total"]
    return shots


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--api", default="http://localhost:8000")
    parser.add_argument("--user", default="test-dev-user")
    parser.add_argument("--rounds", type=int, default=8)
    args = parser.parse_args()

    rng = random.Random(18)
    with httpx.Client(base_url=args.api, headers={"X-Dev-User": args.user}, timeout=60) as api:
        # In dev mode this creates the user on first use.
        api.get("/core/user/me").raise_for_status()
        for i in range(args.rounds):
            shots = [s for hole, par in enumerate(PARS, 1) for s in play_hole(rng, hole, par)]
            total = len(shots)
            played_at = datetime.now() - timedelta(days=7 * (args.rounds - i))
            created = api.post("/api/v1/rounds", json={
                "round_name": f"Demo round {i + 1}", "course_name": "Demo Golf Club",
                "played_at": played_at.isoformat(), "course_par": sum(PARS),
                "total_strokes": total, "to_par": total - sum(PARS),
                "status": "draft", "visibility": "private",
                "hole_pars": {str(h): p for h, p in enumerate(PARS, 1)},
            })
            created.raise_for_status()
            round_id = created.json()["id"]
            api.post(f"/api/v1/rounds/{round_id}/shots/batch", json={"mode": "replace", "shots": shots}).raise_for_status()
            api.patch(f"/api/v1/rounds/{round_id}", json={"status": "completed"}).raise_for_status()
            result = api.post(f"/api/v1/rounds/{round_id}/recalculate").raise_for_status().json()
            print(f"{played_at:%Y-%m-%d}  {total} strokes  SG total {float(result['sg_total']):+.2f}")


if __name__ == "__main__":
    main()
