"""
Strokes Gained 計算サービス
Mark Broadie の "Every Shot Counts" の手法に基づく
"""
import json
import os
from typing import Optional, Dict, List
from bisect import bisect_left

# SG参照データのキャッシュ
_sg_reference_data: Optional[Dict[str, List[tuple]]] = None


def normalize_lie(lie: str) -> str:
    """
    ライの表記を正規化

    Args:
        lie: ライの種類 (日本語または英語)

    Returns:
        正規化されたライ ('tee', 'fairway', 'rough', 'sand', 'recovery', 'green')
    """
    lie = lie.lower().strip()

    # 日本語から英語へのマッピング
    mapping = {
        'ティーショット': 'tee',
        'ティー': 'tee',
        'tee': 'tee',
        'フェアウェイ': 'fairway',
        'fairway': 'fairway',
        'ラフ': 'rough',
        'rough': 'rough',
        'バンカー': 'sand',
        'sand': 'sand',
        'トラブル': 'recovery',
        'リカバリー': 'recovery',
        'recovery': 'recovery',
        'グリーン': 'green',
        'green': 'green',
    }

    return mapping.get(lie, 'fairway')


def load_sg_reference_data() -> Dict[str, List[tuple]]:
    """
    SG参照データをJSONファイルから読み込む
    Returns:
        Dict[lie_type, List[(distance, expected_strokes)]]
    """
    global _sg_reference_data

    if _sg_reference_data is not None:
        return _sg_reference_data

    # JSONファイルのパス
    data_path = os.path.join(
        os.path.dirname(os.path.dirname(os.path.dirname(__file__))),
        'data',
        'sg_reference_data.json'
    )

    with open(data_path, 'r', encoding='utf-8') as f:
        raw_data = json.load(f)

    # ライ別にグループ化し、距離でソート
    grouped_data: Dict[str, List[tuple]] = {}
    for entry in raw_data:
        lie = entry['lie']
        distance = entry['distance']
        expected_strokes = entry['expected_strokes']

        if lie not in grouped_data:
            grouped_data[lie] = []

        grouped_data[lie].append((distance, expected_strokes))

    # 各ライのデータを距離でソート
    for lie in grouped_data:
        grouped_data[lie].sort(key=lambda x: x[0])

    _sg_reference_data = grouped_data
    return _sg_reference_data


def get_expected_strokes(distance: float, lie: str) -> float:
    """
    指定された距離とライから期待打数を取得

    Args:
        distance: 残り距離 (ヤード、ただしグリーン上はフィート)
        lie: ライの種類 ('tee', 'fairway', 'rough', 'sand', 'recovery', 'green')

    Returns:
        期待打数
    
    Note:
        グリーン上の参照データはフィート単位です。
        入力がグリーン上の場合、距離はフィート単位で渡されることを想定しています。
    """
    sg_data = load_sg_reference_data()

    # ライの正規化 (日本語対応)
    lie = normalize_lie(lie)
    
    if lie not in sg_data:
        # デフォルトはフェアウェイ
        lie = 'fairway'

    lie_data = sg_data[lie]

    # ホールアウト (距離0)
    if distance <= 0:
        return 0.0

    # 最も近い距離のデータを見つける (線形補間)
    distances = [d for d, _ in lie_data]
    strokes = [s for _, s in lie_data]

    # 二分探索で挿入位置を見つける
    idx = bisect_left(distances, distance)

    # 境界チェック
    if idx == 0:
        # 最小距離より小さい場合
        return strokes[0]
    elif idx >= len(distances):
        # 最大距離より大きい場合
        return strokes[-1]
    else:
        # 線形補間
        d1, s1 = distances[idx - 1], strokes[idx - 1]
        d2, s2 = distances[idx], strokes[idx]

        # 線形補間の計算
        ratio = float((distance - d1) / (d2 - d1))
        expected = float(s1) + (float(s2) - float(s1)) * ratio

        return expected


def calculate_sg(
    start_distance: float,
    start_lie: str,
    end_distance: float,
    end_lie: str,
    holed: bool = False
) -> float:
    """
    Strokes Gained を計算

    SG = 開始時の期待打数 - (実際の打数 + 終了時の期待打数)

    Args:
        start_distance: ショット前の残り距離 (yards)
        start_lie: ショット前のライ
        end_distance: ショット後の残り距離 (yards)
        end_lie: ショット後のライ
        holed: ホールアウトしたか

    Returns:
        Strokes Gained 値 (プラスが良いスコア)
    """
    # 開始時の期待打数
    expected_start = get_expected_strokes(start_distance, start_lie)

    # 終了時の期待打数
    if holed or end_distance <= 0:
        expected_end = 0.0
    else:
        expected_end = get_expected_strokes(end_distance, end_lie)

    # 実際の打数は1打
    actual_strokes = 1.0

    # SG = 期待打数の減少 - 実際の打数
    sg = (expected_start - expected_end) - actual_strokes

    return sg


def calculate_shot_sg(
    hole_number: int,
    stroke_number: int,
    current_distance: float,
    current_lie: str,
    next_distance: float,
    next_lie: str,
    holed: bool = False,
    penalty: str = ""
) -> Dict[str, float]:
    """
    ショットのSGを計算し、カテゴリ別に分類

    Args:
        hole_number: ホール番号
        stroke_number: 打数
        current_distance: 現在の残り距離
        current_lie: 現在のライ
        next_distance: 次の残り距離
        next_lie: 次のライ
        holed: ホールアウトしたか
        penalty: ペナルティ (文字列、空文字列でない場合はペナルティあり)

    Returns:
        {
            'sg_total': 総SG,
            'sg_off_tee': ティーショットSG,
            'sg_approach': アプローチSG,
            'sg_around_green': アラウンド・ザ・グリーンSG,
            'sg_putting': パッティングSG
        }
    """
    # ペナルティの場合はSGをマイナス1
    if penalty and penalty.strip():
        return {
            'sg_total': -1.0,
            'sg_off_tee': 0.0,
            'sg_approach': 0.0,
            'sg_around_green': 0.0,
            'sg_putting': 0.0
        }

    # 基本のSG計算
    # グリーン上の参照データはft単位、それ以外はyards単位
    # 入力データも同様の単位で記録されている前提で、変換なしでそのまま計算する
    sg_total = calculate_sg(
        start_distance=current_distance,
        start_lie=current_lie,
        end_distance=next_distance,
        end_lie=next_lie,
        holed=holed
    )

    # カテゴリ別に分類
    sg_off_tee = 0.0
    sg_approach = 0.0
    sg_around_green = 0.0
    sg_putting = 0.0

    # ティーショット (第1打)
    if stroke_number == 1 and current_lie in ['tee', 'ティーショット']:
        sg_off_tee = sg_total

    # パッティング (グリーン上から)
    elif current_lie == 'green' or current_lie == 'グリーン':
        sg_putting = sg_total

    # アラウンド・ザ・グリーン (グリーン周り、30ヤード以内)
    elif current_distance <= 30:
        sg_around_green = sg_total

    # アプローチ (それ以外のショット)
    else:
        sg_approach = sg_total

    return {
        'sg_total': sg_total,
        'sg_off_tee': sg_off_tee,
        'sg_approach': sg_approach,
        'sg_around_green': sg_around_green,
        'sg_putting': sg_putting
    }
