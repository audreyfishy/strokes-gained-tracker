"""
World Handicap System (WHS) スコアリングサービス

USGA Rules of Handicapping に準拠したスコア調整機能を提供
- Net Double Bogey による最大ホールスコアの計算
- 調整後グロススコア (Adjusted Gross Score) の自動計算
"""
from decimal import Decimal, ROUND_HALF_UP
from typing import List, Dict, Optional, Tuple
from datetime import datetime


class WHSScoringService:
    """
    WHS準拠のスコアリングサービス
    
    主な機能:
    - Net Double Bogey: 各ホールの最大スコア = Par + 2 + Strokes Received
    - Adjusted Gross Score: ホールごとの最大スコアを適用した合計スコア
    """
    
    @staticmethod
    def calculate_strokes_received(
        course_handicap: int,
        stroke_allocation: int,
        holes_played: int = 18
    ) -> int:
        """
        特定ホールで受け取るストローク数を計算
        
        Args:
            course_handicap: コースハンディキャップ
            stroke_allocation: ホールのストローク配分（難易度順位, 1-18）
            holes_played: プレーホール数（9または18）
        
        Returns:
            そのホールで受け取るストローク数 (0, 1, 2, ...)
        """
        if course_handicap <= 0:
            return 0
        
        # 18ホールの場合
        if holes_played == 18:
            # ハンディキャップが18以下: 各ホール0または1
            # ハンディキャップが19-36: 各ホール1または2
            # ハンディキャップが37以上: 各ホール2以上
            base_strokes = course_handicap // 18
            extra_strokes = course_handicap % 18
            
            # ストローク配分が extra_strokes 以下なら+1
            if stroke_allocation <= extra_strokes:
                return base_strokes + 1
            return base_strokes
        
        # 9ホールの場合（簡易実装）
        else:
            adjusted_handicap = course_handicap // 2
            base_strokes = adjusted_handicap // 9
            extra_strokes = adjusted_handicap % 9
            
            # 9ホールの場合、配分を9で割った余りで判定
            hole_allocation = (stroke_allocation - 1) % 9 + 1
            if hole_allocation <= extra_strokes:
                return base_strokes + 1
            return base_strokes
    
    @staticmethod
    def calculate_max_hole_score(
        par: int,
        strokes_received: int
    ) -> int:
        """
        Net Double Bogey による最大ホールスコアを計算
        
        Formula: Par + 2 + Strokes Received
        
        Args:
            par: ホールのパー
            strokes_received: そのホールで受け取るストローク数
        
        Returns:
            最大ホールスコア
        """
        return par + 2 + strokes_received
    
    @staticmethod
    def calculate_adjusted_hole_score(
        actual_score: int,
        par: int,
        strokes_received: int
    ) -> int:
        """
        ホールの調整後スコアを計算
        
        Args:
            actual_score: 実際のホールスコア
            par: ホールのパー
            strokes_received: そのホールで受け取るストローク数
        
        Returns:
            調整後ホールスコア（最大スコアを超えない）
        """
        max_score = WHSScoringService.calculate_max_hole_score(par, strokes_received)
        return min(actual_score, max_score)
    
    @staticmethod
    def calculate_adjusted_gross_score(
        hole_scores: List[Dict],
        course_handicap: int,
        holes_played: int = 18
    ) -> Tuple[int, List[Dict]]:
        """
        調整後グロススコア (Adjusted Gross Score) を計算
        
        WHS規則に従い、各ホールの最大スコアを適用
        
        Args:
            hole_scores: ホールスコアのリスト
                [
                    {
                        "hole_number": 1,
                        "par": 4,
                        "score": 7,
                        "stroke_allocation": 5  # optional, default to hole_number
                    },
                    ...
                ]
            course_handicap: コースハンディキャップ
            holes_played: プレーホール数
        
        Returns:
            (adjusted_gross_score, adjusted_hole_details)
            adjusted_hole_details: 各ホールの調整情報
                [
                    {
                        "hole_number": 1,
                        "par": 4,
                        "actual_score": 7,
                        "strokes_received": 1,
                        "max_score": 7,  # par + 2 + strokes_received
                        "adjusted_score": 7,
                        "was_adjusted": False
                    },
                    ...
                ]
        """
        adjusted_total = 0
        adjusted_details = []
        
        for hole in hole_scores:
            hole_number = hole.get("hole_number", 1)
            par = hole.get("par", 4)
            actual_score = hole.get("score", par)
            
            # ストローク配分（デフォルトはホール番号）
            stroke_allocation = hole.get("stroke_allocation", hole_number)
            
            # このホールで受け取るストローク数
            strokes_received = WHSScoringService.calculate_strokes_received(
                course_handicap,
                stroke_allocation,
                holes_played
            )
            
            # 最大ホールスコア
            max_score = WHSScoringService.calculate_max_hole_score(par, strokes_received)
            
            # 調整後スコア
            adjusted_score = min(actual_score, max_score)
            was_adjusted = adjusted_score < actual_score
            
            adjusted_total += adjusted_score
            
            adjusted_details.append({
                "hole_number": hole_number,
                "par": par,
                "actual_score": actual_score,
                "strokes_received": strokes_received,
                "max_score": max_score,
                "adjusted_score": adjusted_score,
                "was_adjusted": was_adjusted
            })
        
        return adjusted_total, adjusted_details
    
    @staticmethod
    def calculate_default_stroke_allocation(hole_number: int, holes_played: int = 18) -> int:
        """
        デフォルトのストローク配分を返す
        
        実際のコースデータがない場合、ホール番号をそのまま使用
        （理想的にはコースデータから取得すべき）
        
        Args:
            hole_number: ホール番号 (1-18)
            holes_played: プレーホール数
        
        Returns:
            ストローク配分（難易度順位）
        """
        # 簡易実装: 奇数ホール（難）→偶数ホール（易）の順
        # 実際のコースでは各ホールの難易度に基づいて設定される
        if holes_played == 18:
            # 奇数ホールを先に（1,3,5...17 → 2,4,6...18）
            if hole_number % 2 == 1:
                return (hole_number + 1) // 2
            else:
                return 9 + hole_number // 2
        else:
            # 9ホールの場合
            return hole_number
    
    @staticmethod
    def needs_esc_adjustment(
        hole_scores: List[Dict],
        course_handicap: int
    ) -> bool:
        """
        ESC調整が必要かどうかを判定
        
        Args:
            hole_scores: ホールスコアのリスト
            course_handicap: コースハンディキャップ
        
        Returns:
            調整が必要な場合 True
        """
        for hole in hole_scores:
            par = hole.get("par", 4)
            actual_score = hole.get("score", par)
            stroke_allocation = hole.get("stroke_allocation", hole.get("hole_number", 1))
            
            strokes_received = WHSScoringService.calculate_strokes_received(
                course_handicap,
                stroke_allocation,
                len(hole_scores)
            )
            
            max_score = WHSScoringService.calculate_max_hole_score(par, strokes_received)
            
            if actual_score > max_score:
                return True
        
        return False
