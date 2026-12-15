# ストロークスゲインド（SG）計算仕様書

**最終更新**: 2025年11月29日

---

## 1. 概要

### 1.1 ストロークスゲインドとは

ストロークスゲインド（Strokes Gained、以下SG）は、ゴルフにおける各ショットの価値を「期待打数」との差分で数値化する統計指標です。PGAツアーで採用されており、プレーヤーのパフォーマンスを客観的に評価できます。

### 1.2 SGの利点

- **ショット単位の分析**: 各ショットの貢献度を数値化
- **カテゴリ別評価**: ティー、アプローチ、グリーン周り、パットの4カテゴリで強み・弱みを可視化
- **比較可能性**: PGAツアー平均や他のプレーヤーとの比較が可能

---

## 2. 計算ロジック

### 2.1 基本計算式

```
SG = (開始地点の期待打数) - (終了地点の期待打数) - 1
```

- **開始地点の期待打数**: 現在のボール位置からホールアウトまでに必要な平均打数
- **終了地点の期待打数**: 次のショットの位置からホールアウトまでに必要な平均打数
- **-1**: 実際に打った1打分

### 2.2 計算例

**例1: フェアウェイ150ydからグリーン20ftへ**
```
開始: フェアウェイ 150yd → 期待打数 2.92
終了: グリーン 20ft → 期待打数 1.91
SG = 2.92 - 1.91 - 1 = +0.01（プラス = 平均より良い）
```

**例2: ラフ10ydからグリーン15ftへ**
```
開始: ラフ 10yd → 期待打数 2.52
終了: グリーン 15ft → 期待打数 1.78
SG = 2.52 - 1.78 - 1 = -0.26（マイナス = 平均より悪い）
```

**例3: グリーン15ftからホールアウト**
```
開始: グリーン 15ft → 期待打数 1.78
終了: ホールアウト → 期待打数 0
SG = 1.78 - 0 - 1 = +0.78（1パットでの好パフォーマンス）
```

### 2.3 ペナルティの扱い

ペナルティがある場合、SG値は固定で `-1.0 × ペナルティ回数` とします。

```
OB x1 → SG = -1.0
OB x2 → SG = -2.0
池ポチャ → SG = -1.0
```

---

## 3. 期待打数（Expected Strokes）

### 3.1 参照データ

期待打数はPGAツアーの統計データに基づいています。

**ファイル**: `backend/data/sg_reference_data.json`

```json
[
  { "distance": 100, "lie": "fairway", "expected_strokes": 2.80 },
  { "distance": 150, "lie": "fairway", "expected_strokes": 2.92 },
  { "distance": 200, "lie": "fairway", "expected_strokes": 3.15 },
  { "distance": 250, "lie": "fairway", "expected_strokes": 3.42 },
  { "distance": 300, "lie": "fairway", "expected_strokes": 3.72 },
  { "distance": 10, "lie": "rough", "expected_strokes": 2.52 },
  { "distance": 50, "lie": "rough", "expected_strokes": 2.82 },
  { "distance": 100, "lie": "rough", "expected_strokes": 3.00 },
  { "distance": 5, "lie": "green", "expected_strokes": 1.42 },
  { "distance": 10, "lie": "green", "expected_strokes": 1.63 },
  { "distance": 15, "lie": "green", "expected_strokes": 1.78 },
  { "distance": 20, "lie": "green", "expected_strokes": 1.91 },
  ...
]
```

### 3.2 距離単位の重要な違い

| ライ（Lie） | 距離単位 |
|------------|---------|
| Tee | ヤード |
| Fairway | ヤード |
| Rough | ヤード |
| Sand | ヤード |
| Recovery | ヤード |
| **Green** | **フィート** |

**重要**: グリーン上のデータのみ**フィート**単位です。これはパッティングの精度を正確に測定するためです。

### 3.3 補間処理

参照データに正確な距離がない場合、最も近い距離のデータを使用します。

```python
def get_expected_strokes(distance: float, lie: str) -> float:
    """距離とライから期待打数を取得"""
    # 参照データから該当ライのデータを取得
    lie_data = [d for d in reference_data if d['lie'] == lie.lower()]
    
    # 最も近い距離のデータを検索
    nearest = min(lie_data, key=lambda x: abs(x['distance'] - distance))
    
    return nearest['expected_strokes']
```

### 3.4 ライ別の期待打数サンプル

**フェアウェイ（ヤード）**:
| 距離 | 期待打数 |
|-----|---------|
| 100 | 2.80 |
| 150 | 2.92 |
| 200 | 3.15 |
| 250 | 3.42 |
| 300 | 3.72 |
| 350 | 3.95 |
| 400 | 4.17 |
| 450 | 4.38 |

**ラフ（ヤード）**:
| 距離 | 期待打数 |
|-----|---------|
| 10 | 2.52 |
| 50 | 2.82 |
| 100 | 3.00 |
| 150 | 3.20 |
| 200 | 3.45 |

**グリーン（フィート）**:
| 距離 | 期待打数 |
|-----|---------|
| 3 | 1.10 |
| 5 | 1.42 |
| 10 | 1.63 |
| 15 | 1.78 |
| 20 | 1.91 |
| 30 | 2.05 |
| 40 | 2.15 |
| 50 | 2.22 |

---

## 4. SGカテゴリ分類

### 4.1 4つのカテゴリ

| カテゴリ | 説明 | 対象ショット |
|---------|------|-------------|
| **SG: Off the Tee** | ティーショット | Par4, Par5の1打目 |
| **SG: Approach** | アプローチ | 30yd超のショット（ティー除く） |
| **SG: Around the Green** | グリーン周り | 30yd以内、グリーン外から |
| **SG: Putting** | パッティング | グリーン上から |

### 4.2 カテゴリ判定ロジック

```python
def determine_sg_category(lie: str, distance: float, shot_number: int, par: int) -> str:
    """ショットのSGカテゴリを判定"""
    
    # グリーン上 → パッティング
    if lie.lower() == 'green':
        return 'putting'
    
    # 1打目でPar4またはPar5 → ティーショット
    if shot_number == 1 and par >= 4:
        return 'off_tee'
    
    # 30yd超 → アプローチ
    if distance > 30:
        return 'approach'
    
    # 30yd以内、グリーン外 → グリーン周り
    return 'around_green'
```

### 4.3 Par3の扱い

Par3のティーショットは「SG: Approach」または「SG: Around the Green」に分類されます（距離による）。30yd以内ならAround the Green、それ以上ならApproach。

---

## 5. 実装詳細

### 5.1 バックエンド実装

**ファイル**: `backend/app/services/strokes_gained.py`

```python
from typing import Dict, Optional
import json
from pathlib import Path

# 参照データのロード
DATA_PATH = Path(__file__).parent.parent.parent / "data" / "sg_reference_data.json"
with open(DATA_PATH) as f:
    SG_REFERENCE_DATA = json.load(f)

def normalize_lie(lie: str) -> str:
    """ライ名を正規化"""
    lie_mapping = {
        'tee': 'tee',
        'fairway': 'fairway',
        'rough': 'rough',
        'sand': 'sand',
        'bunker': 'sand',
        'recovery': 'recovery',
        'trouble': 'recovery',
        'green': 'green',
    }
    return lie_mapping.get(lie.lower(), 'fairway')

def get_expected_strokes(distance: float, lie: str) -> float:
    """期待打数を取得"""
    normalized_lie = normalize_lie(lie)
    
    # 該当ライのデータを取得
    lie_data = [d for d in SG_REFERENCE_DATA if d['lie'] == normalized_lie]
    
    if not lie_data:
        # フォールバック: fairwayを使用
        lie_data = [d for d in SG_REFERENCE_DATA if d['lie'] == 'fairway']
    
    # 最も近い距離を検索
    nearest = min(lie_data, key=lambda x: abs(x['distance'] - distance))
    
    return nearest['expected_strokes']

def calculate_shot_sg(
    hole_number: int,
    stroke_number: int,
    current_distance: float,
    current_lie: str,
    next_distance: float,
    next_lie: str,
    holed: bool = False,
    penalty: str = ""
) -> Dict:
    """
    単一ショットのSG値を計算
    
    Args:
        hole_number: ホール番号
        stroke_number: ショット番号
        current_distance: 現在の残り距離
        current_lie: 現在のライ
        next_distance: 次のショットの残り距離
        next_lie: 次のショットのライ
        holed: ホールアウトしたか
        penalty: ペナルティ文字列
    
    Returns:
        {
            "sg_total": float,
            "sg_category": str,
            "expected_start": float,
            "expected_end": float
        }
    """
    # ペナルティ処理
    if penalty:
        penalty_count = _extract_penalty_count(penalty)
        return {
            "sg_total": -1.0 * penalty_count,
            "sg_category": "penalty",
            "expected_start": 0,
            "expected_end": 0
        }
    
    # 期待打数を取得
    expected_start = get_expected_strokes(current_distance, current_lie)
    expected_end = 0 if holed else get_expected_strokes(next_distance, next_lie)
    
    # SG計算
    sg_value = expected_start - expected_end - 1.0
    
    # カテゴリ判定（簡易版、parは外部から渡す必要あり）
    category = _determine_category(current_lie, current_distance, stroke_number)
    
    return {
        "sg_total": round(sg_value, 2),
        "sg_category": category,
        "expected_start": round(expected_start, 2),
        "expected_end": round(expected_end, 2)
    }

def _extract_penalty_count(penalty: str) -> int:
    """ペナルティ文字列から回数を抽出"""
    import re
    match = re.search(r'x(\d+)', penalty)
    if match:
        return int(match.group(1))
    return 1 if penalty else 0

def _determine_category(lie: str, distance: float, stroke_number: int) -> str:
    """SGカテゴリを判定"""
    if lie.lower() == 'green':
        return 'putting'
    if stroke_number == 1:
        return 'off_tee'
    if distance > 30:
        return 'approach'
    return 'around_green'
```

### 5.2 フロントエンド実装

**ファイル**: `frontend/src/pages/Shots.tsx`

```typescript
// SG参照データ（APIまたはローカルから取得）
interface SGReferenceEntry {
  distance: number;
  lie: string;
  expected_strokes: number;
}

// 期待打数を取得
const getExpectedStrokes = (distance: number, lie: string): number => {
  if (distance <= 0) return 0;
  
  const lieLower = lie.toLowerCase();
  const lieData = sgReferenceData[lieLower] || sgReferenceData['fairway'];
  
  if (!lieData || lieData.length === 0) {
    // フォールバック
    return 2.5 + (distance / 200);
  }
  
  // 最も近い距離を検索
  let nearestIndex = 0;
  let minDiff = Math.abs(lieData[0][0] - distance);
  
  for (let i = 1; i < lieData.length; i++) {
    const diff = Math.abs(lieData[i][0] - distance);
    if (diff < minDiff) {
      minDiff = diff;
      nearestIndex = i;
    }
  }
  
  return lieData[nearestIndex][1];
};

// SG計算
const calculateLocalSG = (
  startDistance: number,
  startLie: string,
  endDistance: number,
  endLie: string,
  holed: boolean,
  penaltyCount: number
): number => {
  // ペナルティ処理
  if (penaltyCount > 0) {
    return -1.0 * penaltyCount;
  }
  
  // 期待打数取得
  const expectedStart = getExpectedStrokes(startDistance, startLie);
  const expectedEnd = holed || endDistance <= 0 ? 0 : getExpectedStrokes(endDistance, endLie);
  
  // SG計算
  const sgValue = expectedStart - expectedEnd - 1.0;
  
  console.log('SG Calculation Debug:', {
    startDistance,
    startLie,
    endDistance,
    endLie,
    expectedStart,
    expectedEnd,
    sgValue,
    holed
  });
  
  return sgValue;
};
```

### 5.3 ショット更新時の再計算

ショットを編集・追加・削除した場合、そのホール内の全ショットのSGを再計算する必要があります。

```typescript
// ホール内の全ショットを再計算
const recalculateHoleSG = (holeShots: Shot[]): Shot[] => {
  const sortedShots = [...holeShots].sort((a, b) => a.shot_number - b.shot_number);
  
  return sortedShots.map((shot, i) => {
    const nextShot = sortedShots[i + 1];
    
    const startDist = shot.distance_remaining || 0;
    const startLie = i === 0 ? 'Tee' : shot.lie;
    const endDist = nextShot ? (nextShot.distance_remaining || 0) : 0;
    const endLie = nextShot ? nextShot.lie : 'green';
    const holed = !nextShot || shot.holed;
    const penaltyCount = extractPenaltyCount(shot.penalty);
    
    const sgValue = calculateLocalSG(startDist, startLie, endDist, endLie, holed, penaltyCount);
    
    return { ...shot, sg_value: sgValue };
  });
};
```

---

## 6. ラウンド統計の集計

### 6.1 ラウンド全体のSG

```python
def calculate_round_sg(shots: List[Shot]) -> Dict[str, float]:
    """ラウンド全体のSG統計を計算"""
    totals = {
        'sg_total': 0.0,
        'sg_off_tee': 0.0,
        'sg_approach': 0.0,
        'sg_around_green': 0.0,
        'sg_putting': 0.0
    }
    
    for shot in shots:
        totals['sg_total'] += shot.sg_value
        
        category = determine_category(shot.lie, shot.distance_remaining, shot.shot_number)
        if category == 'off_tee':
            totals['sg_off_tee'] += shot.sg_value
        elif category == 'approach':
            totals['sg_approach'] += shot.sg_value
        elif category == 'around_green':
            totals['sg_around_green'] += shot.sg_value
        elif category == 'putting':
            totals['sg_putting'] += shot.sg_value
    
    return {k: round(v, 2) for k, v in totals.items()}
```

### 6.2 ユーザー統計の集計

```python
def calculate_user_sg_stats(user_id: str, filters: Dict) -> Dict:
    """ユーザーのSG統計を計算"""
    rounds = get_user_rounds(user_id, filters)
    
    if not rounds:
        return None
    
    totals = {
        'sg_total': 0.0,
        'sg_off_tee': 0.0,
        'sg_approach': 0.0,
        'sg_around_green': 0.0,
        'sg_putting': 0.0,
        'round_count': len(rounds)
    }
    
    for round in rounds:
        totals['sg_total'] += round.sg_total or 0
        totals['sg_off_tee'] += round.sg_off_tee or 0
        totals['sg_approach'] += round.sg_approach or 0
        totals['sg_around_green'] += round.sg_around_green or 0
        totals['sg_putting'] += round.sg_putting or 0
    
    # 平均値を計算
    averages = {
        'avg_sg_total': totals['sg_total'] / totals['round_count'],
        'avg_sg_off_tee': totals['sg_off_tee'] / totals['round_count'],
        'avg_sg_approach': totals['sg_approach'] / totals['round_count'],
        'avg_sg_around_green': totals['sg_around_green'] / totals['round_count'],
        'avg_sg_putting': totals['sg_putting'] / totals['round_count'],
        'round_count': totals['round_count']
    }
    
    return {k: round(v, 2) if isinstance(v, float) else v for k, v in averages.items()}
```

---

## 7. 距離別SG統計

### 7.1 距離帯の定義

**ショット（ヤード）**:
| 範囲 | ラベル |
|-----|-------|
| 0-30 | 0-30y |
| 30-50 | 30-50y |
| 50-100 | 50-100y |
| 100-150 | 100-150y |
| 150-200 | 150-200y |
| 200-250 | 200-250y |
| 250+ | 250y+ |

**パット（フィート）**:
| 範囲 | ラベル |
|-----|-------|
| 0-5 | 0-5ft |
| 5-10 | 5-10ft |
| 10-20 | 10-20ft |
| 20-30 | 20-30ft |
| 30+ | 30ft+ |

### 7.2 距離別集計

```python
def calculate_distance_sg_stats(shots: List[Shot]) -> List[Dict]:
    """距離帯別のSG統計を計算"""
    distance_ranges = [
        (0, 50, '0-50y'),
        (50, 100, '50-100y'),
        (100, 150, '100-150y'),
        (150, 200, '150-200y'),
        (200, 250, '200-250y'),
        (250, float('inf'), '250y+')
    ]
    
    results = []
    
    for range_start, range_end, label in distance_ranges:
        range_shots = [s for s in shots 
                       if s.lie.lower() != 'green' 
                       and range_start <= s.distance_remaining < range_end]
        
        if range_shots:
            total_sg = sum(s.sg_value for s in range_shots)
            avg_sg = total_sg / len(range_shots)
            
            results.append({
                'range': label,
                'sample_count': len(range_shots),
                'sg_total': round(total_sg, 2),
                'sg_average': round(avg_sg, 2)
            })
    
    return results
```

---

## 8. PGAツアー比較

### 8.1 PGAリーダーデータ

**ファイル**: `backend/data/pga_sg_leaders.json`

```json
{
  "top_10_average": {
    "sg_total": 2.5,
    "sg_off_tee": 0.8,
    "sg_approach": 1.0,
    "sg_around_green": 0.4,
    "sg_putting": 0.3
  },
  "tour_average": {
    "sg_total": 0.0,
    "sg_off_tee": 0.0,
    "sg_approach": 0.0,
    "sg_around_green": 0.0,
    "sg_putting": 0.0
  }
}
```

### 8.2 比較レーダーチャート

ユーザーのSGとPGAツアー平均を4カテゴリでレーダーチャート表示。

---

## 9. 再計算処理

### 9.1 ラウンドSG再計算スクリプト

```python
# scripts/recalculate_all_sg.py

async def recalculate_all_rounds():
    """全ラウンドのSG値を再計算"""
    rounds = await get_all_rounds()
    
    for round in rounds:
        shots = await get_shots_for_round(round.id)
        
        # ホール別に再計算
        holes = {}
        for shot in shots:
            if shot.hole_number not in holes:
                holes[shot.hole_number] = []
            holes[shot.hole_number].append(shot)
        
        updated_shots = []
        for hole_number, hole_shots in holes.items():
            recalculated = recalculate_hole_sg(hole_shots)
            updated_shots.extend(recalculated)
        
        # 保存
        await save_shots(updated_shots)
        
        # ラウンド統計を更新
        round_stats = calculate_round_sg(updated_shots)
        await update_round(round.id, round_stats)
```

### 9.2 実行方法

```bash
cd SG-Tracker-New
python recalculate_all_sg.py
```

---

## 10. トラブルシューティング

### 10.1 SG値が0になる

**原因**: ショット更新時にSG再計算が行われていない
**解決**: ホール内の全ショットを再計算するロジックを確認

### 10.2 SG値が異常に大きい/小さい

**原因**: 距離単位の誤り（グリーンでヤード入力など）
**解決**: グリーン上はフィート、それ以外はヤードであることを確認

### 10.3 カテゴリが正しく分類されない

**原因**: ショット番号やパー情報の誤り
**解決**: ショット番号の連番、ホールのパー値を確認

---

## 改訂履歴

| 日付 | 内容 |
|-----|------|
| 2025-11-29 | 初版作成、フィート/ヤード単位の明確化 |

---

**以上**
