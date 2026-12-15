"""Firestore のコレクション名を環境プレフィックスに基づいて解決するヘルパ

目的: 同一 Firestore を使った dev/prod の擬似分離のため、
コレクション名に環境プレフィックス（例: dev_, prod_）を付与する。
環境変数 `FIRESTORE_ENV` に `dev` や `prod` を設定すると、
自動的に `dev_<base>` のようなコレクション名が返る。
"""
from __future__ import annotations

import os
from typing import Optional


def collection_name(base: str, env: Optional[str] = None) -> str:
    """与えられたベース名に環境プレフィックスを付与して返す。

    Args:
        base: ベースのコレクション名（例: "rounds"）
        env: 明示的に指定する環境文字列（省略時は環境変数 FIRESTORE_ENV を参照）

    Returns:
        実際に Firestore にアクセスするコレクション名（例: "dev_rounds" または "prod_rounds"）
    """
    if env is None:
        env = os.getenv("FIRESTORE_ENV", "").strip()

    # os.getenv で取れなかった場合、pydantic-settings (.env) を試す
    if not env:
        try:
            from app.config import get_settings
            settings = get_settings()
            env = settings.firestore_env or ""
        except Exception:
            pass

    if not env:
        env = "prod"

    env_clean = env.strip().strip("_")
    result = f"{env_clean}_{base}"
    return result
    return result


def collection_ref(db, base: str, env: Optional[str] = None):
    """指定した Firestore クライアントから環境プレフィックスを考慮したコレクション参照を返す。

    Args:
        db: Firestore client
        base: ベースのコレクション名
        env: 明示的な環境（省略時は FIRESTORE_ENV を参照）

    Returns:
        CollectionReference
    """
    name = collection_name(base, env=env)
    return db.collection(name)
