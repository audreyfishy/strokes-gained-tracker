"""
ハンディキャップ計算サービス

R&A/USGA World Handicap System (WHS) に基づく計算
"""
from decimal import Decimal, ROUND_HALF_UP
from typing import List, Dict, Optional, Tuple
from datetime import datetime, timedelta

from ..models.rounds import Round
from ..repositories.rounds import RoundRepository
from ..repositories.users import UserRepository
from .whs_scoring import WHSScoringService


class HandicapService:
    """
    ハンディキャップ計算サービス
    
    World Handicap System (WHS) に準拠:
    - Score Differential = (113 / Slope Rating) × (Adjusted Gross Score - Course Rating)
    - Handicap Index = 直近20ラウンドのうち最良8個の平均 × 0.96
    """
    
    # WHS定数
    STANDARD_SLOPE = 113  # 標準スロープレーティング
    MIN_ROUNDS_FOR_HANDICAP = 3  # ハンディキャップ計算に必要な最小ラウンド数
    MAX_ROUNDS_TO_CONSIDER = 20  # 考慮する最大ラウンド数
    
    # ラウンド数に応じて使用するスコアディファレンシャルの数
    DIFFERENTIALS_TO_USE = {
        3: 1,   # 3ラウンド → 最良1個
        4: 1,   # 4ラウンド → 最良1個
        5: 1,   # 5ラウンド → 最良1個
        6: 2,   # 6ラウンド → 最良2個
        7: 2,   # 7ラウンド → 最良2個
        8: 2,   # 8ラウンド → 最良2個
        9: 3,   # 9ラウンド → 最良3個
        10: 3,  # 10ラウンド → 最良3個
        11: 3,  # 11ラウンド → 最良3個
        12: 4,  # 12ラウンド → 最良4個
        13: 4,  # 13ラウンド → 最良4個
        14: 4,  # 14ラウンド → 最良4個
        15: 5,  # 15ラウンド → 最良5個
        16: 5,  # 16ラウンド → 最良5個
        17: 6,  # 17ラウンド → 最良6個
        18: 6,  # 18ラウンド → 最良6個
        19: 7,  # 19ラウンド → 最良7個
        20: 8,  # 20ラウンド → 最良8個
    }
    
    # 3ラウンド未満の場合の調整
    ADJUSTMENT_FOR_LOW_ROUNDS = {
        3: Decimal("-2.0"),
        4: Decimal("-1.0"),
        5: Decimal("0.0"),
        6: Decimal("0.0"),
    }
    
    def __init__(self, round_repository: RoundRepository, user_repository: UserRepository):
        self.round_repository = round_repository
        self.user_repository = user_repository
        self.whs_scoring_service = WHSScoringService()
    
    @staticmethod
    def calculate_score_differential(
        adjusted_gross_score: int,
        course_rating: Decimal,
        slope_rating: int,
        pcc_adjustment: Decimal = Decimal("0.0")
    ) -> Decimal:
        """
        スコアディファレンシャルを計算
        
        Formula: (113 / Slope Rating) × (Adjusted Gross Score - Course Rating - PCC)
        
        Args:
            adjusted_gross_score: 調整後グロススコア
            course_rating: コースレーティング
            slope_rating: スロープレーティング
            pcc_adjustment: PCC調整値（Playing Conditions Calculation）
        
        Returns:
            スコアディファレンシャル (小数点1位まで)
        """
        if slope_rating <= 0:
            slope_rating = HandicapService.STANDARD_SLOPE
        
        differential = (
            Decimal(HandicapService.STANDARD_SLOPE) / Decimal(slope_rating)
        ) * (Decimal(adjusted_gross_score) - course_rating - pcc_adjustment)
        
        # 小数点1位で四捨五入
        return differential.quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)
    
    @staticmethod
    def calculate_adjusted_gross_score(
        gross_score: int,
        course_handicap: int,
        holes_played: int = 18
    ) -> int:
        """
        調整後グロススコアを計算 (Equitable Stroke Control - ESC)
        
        ネットダブルボギー方式:
        各ホールの最大スコア = パー + 2 + (そのホールでのストロークアローワンス)
        
        簡易版では、総スコアに対して最大調整を適用
        
        Args:
            gross_score: グロススコア
            course_handicap: コースハンディキャップ
            holes_played: プレーホール数
        
        Returns:
            調整後グロススコア
        """
        # 簡易ESC: コースハンディキャップに基づく最大スコア
        # 本来は各ホールごとに計算するが、ここでは総スコアで調整
        
        # コースパー72として計算
        course_par = 72 if holes_played == 18 else 36
        
        # 最大調整: パー + コースハンディキャップ + 調整値
        # コースハンディキャップが高いほど、調整幅が大きくなる
        if course_handicap <= 9:
            max_adjustment = course_par + course_handicap + 36  # 例: 72 + 9 + 36 = 117
        elif course_handicap <= 18:
            max_adjustment = course_par + course_handicap + 40  # 例: 72 + 18 + 40 = 130
        elif course_handicap <= 27:
            max_adjustment = course_par + course_handicap + 44
        else:
            max_adjustment = course_par + course_handicap + 48
        
        return min(gross_score, max_adjustment)
    
    async def calculate_adjusted_gross_score_from_holes(
        self,
        round_id: str,
        course_handicap: int
    ) -> Optional[Tuple[int, Dict]]:
        """
        各ホールのスコアからWHS準拠の調整後グロススコアを計算
        
        Args:
            round_id: ラウンドID
            course_handicap: コースハンディキャップ
        
        Returns:
            (調整後グロススコア, 詳細情報) のタプル、計算不可の場合はNone
        """
        # round_holesコレクションからホールデータを取得
        from ..repositories.round_holes import RoundHoleRepository
        from google.cloud import firestore
        
        db = firestore.client()
        round_hole_repo = RoundHoleRepository(db)
        
        # ホールデータを取得
        holes_data = await round_hole_repo.list(
            filters=[("round_id", "==", round_id)],
            order_by="hole_number"
        )
        
        if not holes_data:
            return None
        
        # ホールスコアを準備
        hole_scores = []
        for hole in holes_data:
            hole_dict = {
                "hole_number": hole.hole_number,
                "par": hole.par,
                "strokes": hole.strokes,
            }
            # stroke_allocationがある場合は使用
            if hasattr(hole, "stroke_allocation") and hole.stroke_allocation is not None:
                hole_dict["stroke_allocation"] = hole.stroke_allocation
            
            hole_scores.append(hole_dict)
        
        # WHS計算サービスを使用してAGSを計算
        ags, details = self.whs_scoring_service.calculate_adjusted_gross_score(
            hole_scores=hole_scores,
            course_handicap=course_handicap
        )
        
        return ags, details
    
    @staticmethod
    def calculate_course_handicap(
        handicap_index: Decimal,
        slope_rating: int,
        course_rating: Decimal,
        par: int
    ) -> int:
        """
        コースハンディキャップを計算
        
        Formula: Handicap Index × (Slope Rating / 113) + (Course Rating - Par)
        
        Args:
            handicap_index: ハンディキャップインデックス
            slope_rating: スロープレーティング
            course_rating: コースレーティング
            par: コースパー
        
        Returns:
            コースハンディキャップ (整数、四捨五入)
        """
        if slope_rating <= 0:
            slope_rating = HandicapService.STANDARD_SLOPE
        
        course_handicap = (
            handicap_index * (Decimal(slope_rating) / Decimal(HandicapService.STANDARD_SLOPE))
            + (course_rating - Decimal(par))
        )
        
        # 四捨五入して整数に
        return int(course_handicap.quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    
    def calculate_handicap_index(
        self,
        score_differentials: List[Decimal]
    ) -> Optional[Decimal]:
        """
        ハンディキャップインデックスを計算
        
        Args:
            score_differentials: スコアディファレンシャルのリスト（新しい順）
        
        Returns:
            ハンディキャップインデックス、ラウンド数不足の場合はNone
        """
        num_rounds = len(score_differentials)
        
        if num_rounds < self.MIN_ROUNDS_FOR_HANDICAP:
            return None
        
        # 使用するディファレンシャル数を決定
        num_to_use = self.DIFFERENTIALS_TO_USE.get(
            min(num_rounds, self.MAX_ROUNDS_TO_CONSIDER),
            8  # 20以上は8個
        )
        
        # 最良のディファレンシャルを選択
        sorted_differentials = sorted(score_differentials[:self.MAX_ROUNDS_TO_CONSIDER])
        best_differentials = sorted_differentials[:num_to_use]
        
        # 平均を計算
        average = sum(best_differentials) / Decimal(num_to_use)
        
        # 調整を適用（低ラウンド数の場合）
        adjustment = self.ADJUSTMENT_FOR_LOW_ROUNDS.get(num_rounds, Decimal("0.0"))
        
        # 96%ルールを適用（20ラウンド以上の場合）
        if num_rounds >= 20:
            average = average * Decimal("0.96")
        
        # 調整を適用
        handicap_index = average + adjustment
        
        # 最小0.0制約を削除（プラスハンディキャップ計算のため）
        # handicap_index = max(Decimal("0.0"), handicap_index)
        return handicap_index.quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)
    
    async def get_user_handicap(
        self,
        user_id: str,
        include_details: bool = False
    ) -> Dict:
        """
        ユーザーのハンディキャップを計算
        
        Args:
            user_id: ユーザーID
            include_details: 詳細情報を含めるか
        
        Returns:
            {
                "handicap_index": Decimal or None,
                "rounds_count": int,
                "last_updated": datetime,
                "details": [...] (include_detailsがTrueの場合)
            }
        """
        # 有効なラウンドを取得（コースレーティングとスロープがあるもの）
        rounds = await self.round_repository.list(
            filters=[
                ("user_id", "==", user_id),
                ("status", "==", "completed"),
                ("include_in_stats", "==", True),
            ],
            order_by="-played_at",
            limit=self.MAX_ROUNDS_TO_CONSIDER
        )
        
        # コースレーティングとスロープがあるラウンドのみ抽出
        valid_rounds = [
            r for r in rounds
            if r.course_rating and r.slope_rating and r.total_strokes > 0
        ]
        
        if len(valid_rounds) < self.MIN_ROUNDS_FOR_HANDICAP:
            return {
                "handicap_index": None,
                "rounds_count": len(valid_rounds),
                "last_updated": datetime.utcnow(),
                "message": f"ハンディキャップ計算には{self.MIN_ROUNDS_FOR_HANDICAP}ラウンド以上必要です",
                "details": [] if include_details else None
            }
        
        # 各ラウンドのスコアディファレンシャルを計算
        differentials = []
        details = []
        
        for round_data in valid_rounds:
            # 調整後グロススコア（ESCなしの場合は総打数を使用）
            adjusted_score = round_data.adjusted_gross_score or round_data.total_strokes
            
            differential = self.calculate_score_differential(
                adjusted_score,
                round_data.course_rating,
                round_data.slope_rating
            )
            differentials.append(differential)
            
            if include_details:
                details.append({
                    "round_id": round_data.id,
                    "played_at": round_data.played_at,
                    "course_name": round_data.course_name,
                    "score": round_data.total_strokes,
                    "adjusted_score": adjusted_score,
                    "course_rating": float(round_data.course_rating),
                    "slope_rating": round_data.slope_rating,
                    "differential": float(differential),
                    "used_for_handicap": False  # 後で更新
                })
        
        # ハンディキャップインデックスを計算
        handicap_index = self.calculate_handicap_index(differentials)
        
        # 使用されたディファレンシャルをマーク
        if include_details and handicap_index is not None:
            num_to_use = self.DIFFERENTIALS_TO_USE.get(
                min(len(differentials), self.MAX_ROUNDS_TO_CONSIDER),
                8
            )
            sorted_details = sorted(details, key=lambda x: x["differential"])
            for i in range(num_to_use):
                if i < len(sorted_details):
                    sorted_details[i]["used_for_handicap"] = True
        
        return {
            "handicap_index": float(handicap_index) if handicap_index else None,
            "rounds_count": len(valid_rounds),
            "last_updated": datetime.utcnow(),
            "details": details if include_details else None
        }
    
    async def update_round_differential(self, round_id: str) -> Optional[Decimal]:
        """
        ラウンドのスコアディファレンシャルを計算・更新
        
        Args:
            round_id: ラウンドID
        
        Returns:
            計算されたスコアディファレンシャル、計算不可の場合はNone
        """
        round_data = await self.round_repository.get(round_id)
        if not round_data:
            return None
        
        if not round_data.course_rating or not round_data.slope_rating:
            return None
        
        if round_data.total_strokes <= 0:
            return None
        
        adjusted_score = round_data.adjusted_gross_score or round_data.total_strokes
        
        differential = self.calculate_score_differential(
            adjusted_score,
            round_data.course_rating,
            round_data.slope_rating
        )
        
        return differential
