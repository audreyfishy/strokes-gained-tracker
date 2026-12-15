"""
コースデータサービス（JSONファイルから読み込み）
"""
import json
import os
from typing import List, Optional, Dict, Any
from pykakasi import kakasi
import re

# JSONファイルのパス
COURSES_JSON_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.dirname(__file__))),
    "data",
    "courses.json"
)

# ローマ字→ひらがな変換マップ
ROMAJI_TO_HIRAGANA = {
    'a': 'あ', 'i': 'い', 'u': 'う', 'e': 'え', 'o': 'お',
    'ka': 'か', 'ki': 'き', 'ku': 'く', 'ke': 'け', 'ko': 'こ',
    'sa': 'さ', 'shi': 'し', 'su': 'す', 'se': 'せ', 'so': 'そ', 'si': 'し',
    'ta': 'た', 'chi': 'ち', 'tsu': 'つ', 'te': 'て', 'to': 'と', 'ti': 'ち', 'tu': 'つ',
    'na': 'な', 'ni': 'に', 'nu': 'ぬ', 'ne': 'ね', 'no': 'の',
    'ha': 'は', 'hi': 'ひ', 'fu': 'ふ', 'he': 'へ', 'ho': 'ほ', 'hu': 'ふ',
    'ma': 'ま', 'mi': 'み', 'mu': 'む', 'me': 'め', 'mo': 'も',
    'ya': 'や', 'yu': 'ゆ', 'yo': 'よ',
    'ra': 'ら', 'ri': 'り', 'ru': 'る', 're': 'れ', 'ro': 'ろ',
    'wa': 'わ', 'wo': 'を', 'n': 'ん',
    'ga': 'が', 'gi': 'ぎ', 'gu': 'ぐ', 'ge': 'げ', 'go': 'ご',
    'za': 'ざ', 'ji': 'じ', 'zu': 'ず', 'ze': 'ぜ', 'zo': 'ぞ', 'zi': 'じ',
    'da': 'だ', 'di': 'ぢ', 'du': 'づ', 'de': 'で', 'do': 'ど',
    'ba': 'ば', 'bi': 'び', 'bu': 'ぶ', 'be': 'べ', 'bo': 'ぼ',
    'pa': 'ぱ', 'pi': 'ぴ', 'pu': 'ぷ', 'pe': 'ぺ', 'po': 'ぽ',
    'kya': 'きゃ', 'kyu': 'きゅ', 'kyo': 'きょ',
    'sha': 'しゃ', 'shu': 'しゅ', 'sho': 'しょ',
    'cha': 'ちゃ', 'chu': 'ちゅ', 'cho': 'ちょ', 'tya': 'ちゃ', 'tyu': 'ちゅ', 'tyo': 'ちょ',
    'nya': 'にゃ', 'nyu': 'にゅ', 'nyo': 'にょ',
    'hya': 'ひゃ', 'hyu': 'ひゅ', 'hyo': 'ひょ',
    'mya': 'みゃ', 'myu': 'みゅ', 'myo': 'みょ',
    'rya': 'りゃ', 'ryu': 'りゅ', 'ryo': 'りょ',
    'gya': 'ぎゃ', 'gyu': 'ぎゅ', 'gyo': 'ぎょ',
    'ja': 'じゃ', 'ju': 'じゅ', 'jo': 'じょ',
    'bya': 'びゃ', 'byu': 'びゅ', 'byo': 'びょ',
    'pya': 'ぴゃ', 'pyu': 'ぴゅ', 'pyo': 'ぴょ',
}

def romaji_to_hiragana(text: str) -> str:
    """ローマ字をひらがなに変換"""
    result = ''
    remaining = text.lower()
    
    while remaining:
        matched = False
        # 長い文字列から順にマッチング
        for length in [3, 2, 1]:
            if len(remaining) >= length:
                substr = remaining[:length]
                if substr in ROMAJI_TO_HIRAGANA:
                    result += ROMAJI_TO_HIRAGANA[substr]
                    remaining = remaining[length:]
                    matched = True
                    break
        if not matched:
            result += remaining[0]
            remaining = remaining[1:]
    
    return result


class CourseDataService:
    """コースデータを管理するサービス"""

    def __init__(self):
        self._courses: List[Dict[str, Any]] = []
        # 新しいpykakasiのAPI
        self._kks = kakasi()
        self._load_courses()

    def _load_courses(self):
        """JSONファイルからコースデータを読み込む"""
        if not os.path.exists(COURSES_JSON_PATH):
            # Cloud Run本番でここが原因の500になりやすいので、ログに詳細を残す
            pwd = os.getcwd()
            here = os.path.dirname(__file__)
            raise FileNotFoundError(
                "Course data file not found: "
                f"{COURSES_JSON_PATH} (cwd={pwd}, service_file_dir={here})"
            )

        with open(COURSES_JSON_PATH, 'r', encoding='utf-8') as f:
            self._courses = json.load(f)

        print(f"[CourseDataService] Loaded {len(self._courses)} courses from JSON")

    def _normalize_for_search(self, text: str) -> str:
        """検索用にテキストをひらがなに正規化"""
        if not text:
            return ""
        # まずローマ字をひらがなに変換
        if re.match(r'^[a-zA-Z]+$', text):
            return romaji_to_hiragana(text)
        # それ以外（日本語）はpykakasiで変換（新API）
        result = self._kks.convert(text)
        # 新APIは辞書のリストを返すので、'hira'フィールドを結合
        return ''.join([item['hira'] for item in result]).lower()

    def _calculate_match_score(self, query: str, query_normalized: str, course_name: str, course_name_normalized: str) -> int:
        """
        検索クエリとコース名のマッチング度をスコアリング
        スコアが高いほど優先度が高い
        """
        query_lower = query.lower()
        course_name_lower = course_name.lower()
        
        # 1. 完全一致（最優先）
        if query_lower == course_name_lower or query_normalized == course_name_normalized:
            return 1000
        
        # 2. 前方一致
        if course_name_lower.startswith(query_lower) or course_name_normalized.startswith(query_normalized):
            return 500
        
        # 3. 単語の先頭一致（例: "長太郎" が "〇〇長太郎カントリークラブ" にマッチ）
        if query in course_name or query_normalized in course_name_normalized:
            # クエリがコース名の中で早く出現するほどスコアが高い
            idx = course_name.find(query) if query in course_name else course_name_normalized.find(query_normalized)
            return max(200, 300 - idx)  # 前に出現するほど高スコア（最低200点保証）
        
        # 4. 部分一致
        if query_lower in course_name_lower or query_normalized in course_name_normalized:
            return 100
        
        return 0

    def search_courses(self, query: str = "", limit: int = 20) -> List[Dict[str, Any]]:
        """
        コースを検索（ローマ字、ひらがな、カタカナ、漢字に対応）
        関連度の高い順にソートして返す

        Args:
            query: 検索キーワード（コース名、都道府県で検索）
            limit: 取得件数

        Returns:
            コースリスト（関連度順）
        """
        if not query:
            # クエリがない場合は全件返す（limit適用）
            return self._courses[:limit]

        # 検索キーワードをひらがなに正規化
        query_normalized = self._normalize_for_search(query)
        query_lower = query.lower()
        
        scored_results = []

        for course in self._courses:
            course_name = course.get("name", "")
            course_name_lower = course_name.lower()
            course_name_normalized = self._normalize_for_search(course_name)
            
            short_name = course.get("short_name", "")
            short_name_normalized = self._normalize_for_search(short_name) if short_name else ""
            
            prefecture = course.get("prefecture", "")
            prefecture_normalized = self._normalize_for_search(prefecture) if prefecture else ""
            
            # マッチング判定とスコアリング
            score = 0
            
            # コース名でのマッチング（最優先）
            name_score = self._calculate_match_score(query, query_normalized, course_name, course_name_normalized)
            if name_score > 0:
                score = name_score
            
            # 略称でのマッチング
            if short_name and score == 0:
                short_score = self._calculate_match_score(query, query_normalized, short_name, short_name_normalized)
                if short_score > 0:
                    score = short_score - 50  # コース名より優先度を下げる
            
            # 都道府県でのマッチング（最低優先度）
            if prefecture and score == 0:
                if query_lower in prefecture.lower() or query_normalized in prefecture_normalized:
                    score = 10
            
            if score > 0:
                scored_results.append((score, course))

        # スコア順にソート（降順）
        scored_results.sort(key=lambda x: x[0], reverse=True)
        
        # スコアを除いてコース情報のみを返す
        return [course for _, course in scored_results[:limit]]

    def get_course_by_id(self, course_id: str) -> Optional[Dict[str, Any]]:
        """
        IDでコースを取得

        Args:
            course_id: コースID

        Returns:
            コース情報（見つからない場合はNone）
        """
        for course in self._courses:
            if course.get("id") == course_id:
                return course
        return None

    def get_loop_tees(self, course_id: str, loop_id: str) -> List[Dict[str, Any]]:
        """
        特定のループのティー一覧を取得

        Args:
            course_id: コースID
            loop_id: ループID

        Returns:
            ティー一覧
        """
        course = self.get_course_by_id(course_id)
        if not course:
            return []

        for loop in course.get("loops", []):
            if loop.get("id") == loop_id:
                return loop.get("tees", [])

        return []


def get_course_data_service() -> CourseDataService:
    """コースデータサービスのインスタンスを取得"""
    # 毎回新しいインスタンスを返す（JSONは初回読み込み時のみ）
    return CourseDataService()
