"""
カスタム例外クラス
"""
from typing import Any, Optional


class AppException(Exception):
    """アプリケーション例外のベースクラス"""

    def __init__(
        self,
        message: str,
        status_code: int = 500,
        details: Optional[Any] = None,
    ):
        self.message = message
        self.status_code = status_code
        self.details = details
        super().__init__(self.message)


class UnauthorizedException(AppException):
    """認証エラー (401)"""

    def __init__(self, message: str = "認証が必要です", details: Optional[Any] = None):
        super().__init__(message, status_code=401, details=details)


class ForbiddenException(AppException):
    """権限エラー (403)"""

    def __init__(
        self, message: str = "この操作を実行する権限がありません", details: Optional[Any] = None
    ):
        super().__init__(message, status_code=403, details=details)


class NotFoundException(AppException):
    """リソースが見つからない (404)"""

    def __init__(
        self, message: str = "リソースが見つかりません", details: Optional[Any] = None
    ):
        super().__init__(message, status_code=404, details=details)


class BadRequestException(AppException):
    """不正なリクエスト (400)"""

    def __init__(
        self, message: str = "不正なリクエストです", details: Optional[Any] = None
    ):
        super().__init__(message, status_code=400, details=details)


class ConflictException(AppException):
    """リソースの競合 (409)"""

    def __init__(
        self, message: str = "リソースが既に存在します", details: Optional[Any] = None
    ):
        super().__init__(message, status_code=409, details=details)
