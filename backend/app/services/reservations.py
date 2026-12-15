"""Reservation helper service for Rolex boutique booking flows.

This service only automates browser navigation and form prefill. CAPTCHA and OTP
steps stay manual by design.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from threading import Lock
from typing import Any, Optional
from uuid import uuid4
import re

import httpx

try:
    from bs4 import BeautifulSoup
    from selenium import webdriver
    from selenium.common.exceptions import TimeoutException
    from selenium.webdriver.common.by import By
    from selenium.webdriver.support import expected_conditions as EC
    from selenium.webdriver.support.ui import Select, WebDriverWait
except Exception as exc:  # pragma: no cover - runtime dependency guarded in API
    BeautifulSoup = None  # type: ignore
    webdriver = None  # type: ignore[assignment]
    By = None  # type: ignore[assignment]
    EC = None  # type: ignore[assignment]
    Select = None  # type: ignore[assignment]
    WebDriverWait = None  # type: ignore[assignment]
    TimeoutException = Exception  # type: ignore[assignment]
    SELENIUM_IMPORT_ERROR = exc
else:
    SELENIUM_IMPORT_ERROR = None


class ReservationError(Exception):
    pass


@dataclass
class ReservationProfile:
    last_name: str
    first_name: str
    last_kana_name: str
    first_kana_name: str
    birthday: str
    phone_number: str
    email: str


@dataclass
class ReservationTimeOption:
    capacity_id: str
    label: str
    note: Optional[str] = None


@dataclass
class ReservationDateOption:
    value: str
    label: str
    times: list[ReservationTimeOption]


@dataclass
class ReservationSession:
    session_id: str
    site_key: str
    site_label: str
    selected_date_value: str
    selected_time_id: str
    selected_time_label: str
    profile: ReservationProfile
    status: str = "initializing"
    step: str = "created"
    current_url: str = ""
    browser_title: str = ""
    detail: str = ""
    created_at: datetime = field(default_factory=datetime.utcnow)
    updated_at: datetime = field(default_factory=datetime.utcnow)
    driver: Any = field(default=None, repr=False, compare=False)
    lock: Lock = field(default_factory=Lock, repr=False, compare=False)

    def to_dict(self) -> dict[str, Any]:
        return {
            "session_id": self.session_id,
            "site_key": self.site_key,
            "site_label": self.site_label,
            "selected_date_value": self.selected_date_value,
            "selected_time_id": self.selected_time_id,
            "selected_time_label": self.selected_time_label,
            "profile": {
                "last_name": self.profile.last_name,
                "first_name": self.profile.first_name,
                "last_kana_name": self.profile.last_kana_name,
                "first_kana_name": self.profile.first_kana_name,
                "birthday": self.profile.birthday,
                "phone_number": self.profile.phone_number,
                "email": self.profile.email,
            },
            "status": self.status,
            "step": self.step,
            "current_url": self.current_url,
            "browser_title": self.browser_title,
            "detail": self.detail,
            "created_at": self.created_at.isoformat(),
            "updated_at": self.updated_at.isoformat(),
        }


@dataclass(frozen=True)
class ReservationSiteConfig:
    key: str
    label: str
    initial_url: str
    start_mode: str


SITE_CONFIGS: dict[str, ReservationSiteConfig] = {
    "shinjuku": ReservationSiteConfig(
        key="shinjuku",
        label="ロレックスブティック レキシア 新宿",
        initial_url="https://reservation.rolexboutique-lexia.jp/shinjuku/reservation",
        start_mode="lexia",
    ),
    "ginza": ReservationSiteConfig(
        key="ginza",
        label="ロレックスブティック レキシア 銀座本店",
        initial_url="https://reservation.rolexboutique-lexia.jp/ginza/reservation",
        start_mode="lexia",
    ),
    "omotesando": ReservationSiteConfig(
        key="omotesando",
        label="ロレックスブティック 表参道",
        initial_url="https://reservation.rolexboutique-omotesando-tokyo.jp/omotesando/reservation/distinction/select",
        start_mode="omotesando",
    ),
}


class ReservationManager:
    def __init__(self) -> None:
        self._sessions: dict[str, ReservationSession] = {}
        self._sessions_lock = Lock()

    def list_sites(self) -> list[dict[str, str]]:
        return [
            {
                "key": config.key,
                "label": config.label,
                "initial_url": config.initial_url,
            }
            for config in SITE_CONFIGS.values()
        ]

    def fetch_slots(self, site_key: str) -> list[ReservationDateOption]:
        config = self._get_site_config(site_key)
        html = self._load_slot_page(config)
        return self._parse_slots(html)

    def start_session(
        self,
        site_key: str,
        selected_date_value: str,
        selected_time_id: str,
        profile: ReservationProfile,
    ) -> ReservationSession:
        config = self._get_site_config(site_key)
        if webdriver is None or WebDriverWait is None or Select is None:
            raise ReservationError(
                "Selenium が利用できません。backend の依存関係を確認してください。"
            ) from SELENIUM_IMPORT_ERROR

        slots = self.fetch_slots(site_key)
        selected_slot = self._resolve_selected_slot(slots, selected_date_value, selected_time_id)

        session = ReservationSession(
            session_id=str(uuid4()),
            site_key=config.key,
            site_label=config.label,
            selected_date_value=selected_date_value,
            selected_time_id=selected_time_id,
            selected_time_label=selected_slot.label,
            profile=profile,
            status="preparing_browser",
            step="browser_launch",
        )

        driver = self._create_driver()
        session.driver = driver
        self._register_session(session)

        try:
            self._navigate_to_booking_form(session, config, selected_date_value, selected_time_id, profile)
            session.status = "awaiting_manual_captcha"
            session.step = "captcha_required"
            session.detail = "ブラウザで CAPTCHA を完了し、サイト側の確認ボタンを押してください。"
            self._sync_session_snapshot(session)
            return session
        except Exception as exc:
            session.status = "failed"
            session.step = "failed"
            session.detail = str(exc)
            self._sync_session_snapshot(session)
            self.close_session(session.session_id)
            raise ReservationError(str(exc)) from exc

    def get_session(self, session_id: str) -> ReservationSession:
        session = self._get_session(session_id)
        self._refresh_session_state(session)
        return session

    def advance_session(self, session_id: str) -> ReservationSession:
        session = self._get_session(session_id)
        self._refresh_session_state(session)
        return session

    def submit_otp(self, session_id: str, otp_code: str) -> ReservationSession:
        session = self._get_session(session_id)
        driver = self._require_driver(session)

        with session.lock:
            self._refresh_session_state(session)
            if session.status not in {"awaiting_otp", "otp_ready"}:
                raise ReservationError("OTP 入力画面がまだ表示されていません。")

            otp_input = self._find_otp_input(driver)
            if otp_input is None:
                raise ReservationError("OTP 入力欄が見つかりません。")

            otp_input.clear()
            otp_input.send_keys(otp_code)

            submit_button = self._find_submit_button(driver)
            if submit_button is None:
                raise ReservationError("OTP 送信用のボタンが見つかりません。")

            submit_button.click()
            self._wait_for_page_change(driver)
            self._refresh_session_state(session)
            return session

    def close_session(self, session_id: str) -> None:
        with self._sessions_lock:
            session = self._sessions.pop(session_id, None)

        if not session:
            return

        driver = session.driver
        if driver is not None:
            try:
                driver.quit()
            except Exception:
                pass

    def _get_site_config(self, site_key: str) -> ReservationSiteConfig:
        config = SITE_CONFIGS.get(site_key)
        if not config:
            raise ReservationError(f"未知の予約サイトです: {site_key}")
        return config

    def _register_session(self, session: ReservationSession) -> None:
        with self._sessions_lock:
            self._sessions[session.session_id] = session

    def _get_session(self, session_id: str) -> ReservationSession:
        with self._sessions_lock:
            session = self._sessions.get(session_id)

        if not session:
            raise ReservationError("予約セッションが見つかりません。")
        return session

    def _sync_session_snapshot(self, session: ReservationSession) -> None:
        session.updated_at = datetime.utcnow()
        try:
            driver = session.driver
            if driver is not None:
                session.current_url = driver.current_url or session.current_url
                session.browser_title = driver.title or session.browser_title
        except Exception:
            pass

    def _create_driver(self):
        options = webdriver.ChromeOptions()
        options.add_argument("--start-maximized")
        options.add_argument("--lang=ja-JP")
        return webdriver.Chrome(options=options)

    def _load_slot_page(self, config: ReservationSiteConfig) -> str:
        with httpx.Client(follow_redirects=True, timeout=20.0, headers={"User-Agent": "Mozilla/5.0"}) as client:
            if config.start_mode == "omotesando":
                first_html = client.get(config.initial_url).text
                token = self._extract_csrf_token(first_html)
                response = client.post(
                    "https://reservation.rolexboutique-omotesando-tokyo.jp/omotesando/reservation",
                    data={"_token": token, "is_selected": "true", "func_distinction": "1"},
                )
                return response.text

            first_html = client.get(config.initial_url).text
            token = self._extract_csrf_token(first_html)
            response = client.post(
                config.initial_url,
                data={"_token": token, "is_selected": "true", "func_distinction": "1"},
            )
            return response.text

    def _extract_csrf_token(self, html: str) -> str:
        soup = BeautifulSoup(html, "html.parser")
        token_input = soup.find("input", {"name": "_token"})
        if not token_input or not token_input.get("value"):
            raise ReservationError("CSRF トークンを取得できませんでした。")
        return token_input["value"]

    def _parse_slots(self, html: str) -> list[ReservationDateOption]:
        soup = BeautifulSoup(html, "html.parser")
        date_select = soup.find("select", {"id": "first"})
        time_select = soup.find("select", {"id": "secondHidden"})

        if not date_select or not time_select:
            raise ReservationError("空き枠の選択肢を取得できませんでした。")

        grouped: dict[str, ReservationDateOption] = {}
        for option in date_select.find_all("option"):
            date_value = option.get("value", "")
            if not date_value:
                continue
            grouped[date_value] = ReservationDateOption(
                value=date_value,
                label=option.get_text(" ", strip=True),
                times=[],
            )

        for option in time_select.find_all("option"):
            capacity_id = option.get("value", "")
            if not capacity_id:
                continue
            date_value = " ".join(option.get("class", []))
            slot = grouped.get(date_value)
            if not slot:
                continue
            slot.times.append(
                ReservationTimeOption(
                    capacity_id=capacity_id,
                    label=option.get_text(" ", strip=True),
                )
            )

        return [slot for slot in grouped.values() if slot.times]

    def _resolve_selected_slot(
        self,
        slots: list[ReservationDateOption],
        selected_date_value: str,
        selected_time_id: str,
    ) -> ReservationTimeOption:
        for date_option in slots:
            if date_option.value != selected_date_value:
                continue
            for time_option in date_option.times:
                if time_option.capacity_id == selected_time_id:
                    return time_option
        raise ReservationError("選択した日時が空き枠一覧に見つかりません。")

    def _navigate_to_booking_form(
        self,
        session: ReservationSession,
        config: ReservationSiteConfig,
        selected_date_value: str,
        selected_time_id: str,
        profile: ReservationProfile,
    ) -> None:
        driver = self._require_driver(session)
        wait = WebDriverWait(driver, 20)

        driver.get(config.initial_url)

        if config.start_mode == "omotesando":
            first_select = wait.until(EC.presence_of_element_located((By.ID, "first")))
            Select(first_select).select_by_value("1")
            driver.find_element(By.CSS_SELECTOR, "button[type='submit']").click()

        wait.until(EC.presence_of_element_located((By.ID, "first")))

        first_element = driver.find_element(By.ID, "first")
        Select(first_element).select_by_value(selected_date_value)
        driver.execute_script(
            "arguments[0].dispatchEvent(new Event('change', { bubbles: true }));",
            first_element,
        )

        wait.until(lambda current_driver: self._time_option_exists(current_driver, selected_time_id))
        second_element = driver.find_element(By.ID, "second")
        Select(second_element).select_by_value(selected_time_id)

        submit_button = wait.until(EC.element_to_be_clickable((By.CSS_SELECTOR, "button[name='register'], button[type='submit']")))
        submit_button.click()

        wait.until(EC.presence_of_element_located((By.ID, "form")))
        self._fill_customer_form(driver, profile)

    def _fill_customer_form(self, driver: Any, profile: ReservationProfile) -> None:
        wait = WebDriverWait(driver, 20)
        wait.until(EC.presence_of_element_located((By.ID, "last_name")))

        self._set_input_value(driver, "last_name", profile.last_name)
        self._set_input_value(driver, "first_name", profile.first_name)
        self._set_input_value(driver, "last_kananame", profile.last_kana_name)
        self._set_input_value(driver, "first_kananame", profile.first_kana_name)
        
        birthday = re.sub(r"\D", "", profile.birthday)
        self._set_input_value(driver, "birthday", birthday)

        phone_number = re.sub(r"\D", "", profile.phone_number)
        self._set_input_value(driver, "phone_number", phone_number)
        self._set_input_value(driver, "email01", profile.email)
        self._set_input_value(driver, "email02", profile.email)
        driver.execute_script("document.getElementById('phone_country_code').value = '81';")

        for checkbox_id in ("check01", "check02"):
            checkbox = driver.find_element(By.ID, checkbox_id)
            if not checkbox.is_selected():
                checkbox.click()

    def _set_input_value(self, driver: Any, element_id: str, value: str) -> None:
        element = driver.find_element(By.ID, element_id)
        element.clear()
        element.send_keys(value)

    def _refresh_session_state(self, session: ReservationSession) -> None:
        driver = session.driver
        if driver is None:
            return

        with session.lock:
            try:
                session.current_url = driver.current_url or session.current_url
                session.browser_title = driver.title or session.browser_title
                page_text = driver.page_source
            except Exception as exc:
                session.status = "failed"
                session.step = "driver_error"
                session.detail = str(exc)
                session.updated_at = datetime.utcnow()
                return

            if self._page_contains_success(page_text):
                session.status = "completed"
                session.step = "completed"
                session.detail = "予約完了ページを確認しました。"
            elif self._page_contains_otp_input(driver, page_text):
                session.status = "awaiting_otp"
                session.step = "otp_required"
                session.detail = "OTP の入力待ちです。"
            else:
                session.status = session.status or "awaiting_manual_captcha"
                session.step = session.step or "captcha_required"
                if not session.detail:
                    session.detail = "CAPTCHA と最終確認はブラウザ上で手動操作してください。"

            session.updated_at = datetime.utcnow()

    def _page_contains_success(self, page_text: str) -> bool:
        return any(marker in page_text for marker in ("予約完了", "受付完了", "完了しました"))

    def _page_contains_otp_input(self, driver: Any, page_text: str) -> bool:
        lowered = page_text.lower()
        if not any(marker in lowered for marker in ("otp", "verification", "auth code", "code")):
            return False
        return self._find_otp_input(driver) is not None

    def _otp_input_candidates(self, driver: Any) -> list[Any]:
        candidates = []
        selectors = [
            "input[name*='otp' i]",
            "input[id*='otp' i]",
            "input[name*='code' i]",
            "input[id*='code' i]",
            "input[type='tel']",
            "input[type='text']",
        ]
        for selector in selectors:
            try:
                candidates.extend(driver.find_elements(By.CSS_SELECTOR, selector))
            except Exception:
                continue
        return candidates

    def _find_otp_input(self, driver: Any) -> Any:
        for candidate in self._otp_input_candidates(driver):
            try:
                if candidate.is_displayed():
                    return candidate
            except Exception:
                continue
        return None

    def _find_submit_button(self, driver: Any) -> Any:
        for selector in ("button[type='submit']", "input[type='submit']"):
            try:
                candidates = driver.find_elements(By.CSS_SELECTOR, selector)
            except Exception:
                continue
            for candidate in candidates:
                try:
                    if candidate.is_displayed():
                        return candidate
                except Exception:
                    continue
        return None

    def _wait_for_page_change(self, driver: Any) -> None:
        wait = WebDriverWait(driver, 20)
        try:
            wait.until(lambda current_driver: current_driver.page_source is not None)
        except TimeoutException:
            pass

    def _time_option_exists(self, driver: Any, selected_time_id: str) -> bool:
        try:
            options = driver.find_elements(By.CSS_SELECTOR, "#second option")
        except Exception:
            return False
        for option in options:
            try:
                if option.get_attribute("value") == selected_time_id:
                    return True
            except Exception:
                continue
        return False

    def _require_driver(self, session: ReservationSession) -> Any:
        driver = session.driver
        if driver is None:
            raise ReservationError("ブラウザセッションがありません。")
        return driver


reservation_manager = ReservationManager()