from __future__ import annotations

import json
import math
from abc import ABC, abstractmethod
from datetime import date, timedelta
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from django.conf import settings


class TrackerUnavailableError(Exception):
    """Raised when an attendance provider is disabled, unreachable, or gated."""

    def __init__(self, message: str, code: str = "tracker_unavailable") -> None:
        super().__init__(message)
        self.code = code


class AttendanceProvider(ABC):
    """Abstract base class for student attendance data providers."""

    name: str = "base"

    @abstractmethod
    def fetch_student_attendance(self, reg_no: str) -> dict[str, Any]:
        """Fetch attendance summary, subject-wise, daily, and period-wise records."""
        raise NotImplementedError


def _compute_skippable(attended: int, held: int, threshold: float = 0.75) -> int:
    if held <= 0 or (attended / held) < threshold:
        return 0
    return max(0, math.floor(attended / threshold - held))


def _compute_needed(attended: int, held: int, threshold: float = 0.75) -> int:
    if held <= 0 or (attended / held) >= threshold:
        return 0
    # Solve (attended + x) / (held + x) >= threshold => x >= (threshold * held - attended) / (1 - threshold)
    return max(0, math.ceil((threshold * held - attended) / (1.0 - threshold)))


class DemoAttendanceProvider(AttendanceProvider):
    """Deterministic demo provider returning realistic institutional sample attendance."""

    name = "demo"

    _SUBJECT_TEMPLATES = [
        ("CS301", "Data Structures & Algorithms", 38, 44),
        ("CS302", "Database Management Systems", 34, 42),
        ("CS303", "Operating Systems", 29, 40),
        ("CS304", "Computer Networks", 33, 38),
        ("CS305L", "Algorithms & Coding Lab", 22, 24),
    ]

    def fetch_student_attendance(self, reg_no: str) -> dict[str, Any]:
        clean_reg_no = (reg_no or "").strip()
        if not clean_reg_no:
            raise ValueError("Registration number is required to fetch attendance.")

        # Small deterministic offset per reg_no so different students see distinct realistic values
        seed_offset = sum(ord(ch) for ch in clean_reg_no) % 3

        subject_wise: list[dict[str, Any]] = []
        total_attended = 0
        total_held = 0

        for idx, (code, subject, base_attended, base_held) in enumerate(self._SUBJECT_TEMPLATES):
            attended = base_attended + (seed_offset if idx % 2 == 0 else 0)
            held = base_held + (seed_offset if idx % 2 == 0 else 0)
            pct = round((attended / held) * 100, 1) if held > 0 else 0.0
            subject_wise.append(
                {
                    "code": code,
                    "subject": subject,
                    "attended": attended,
                    "held": held,
                    "pct": pct,
                    "skippable": _compute_skippable(attended, held),
                    "needed_for_75": _compute_needed(attended, held),
                }
            )
            total_attended += attended
            total_held += held

        overall_pct = round((total_attended / total_held) * 100, 1) if total_held > 0 else 0.0
        skippable = _compute_skippable(total_attended, total_held)

        today = date.today()
        daily_history: list[dict[str, Any]] = []
        for days_ago in range(6, -1, -1):
            day = today - timedelta(days=days_ago)
            if day.weekday() == 6:  # Sunday
                continue
            held_day = 6
            attended_day = 5 if (days_ago + seed_offset) % 3 == 0 else 6
            daily_history.append(
                {
                    "date": day.isoformat(),
                    "attended": attended_day,
                    "held": held_day,
                    "pct": round((attended_day / held_day) * 100, 1),
                    "status": "PRESENT" if attended_day == held_day else "PARTIAL",
                }
            )

        period_wise: list[dict[str, Any]] = [
            {
                "period": idx + 1,
                "code": item["code"],
                "subject": item["subject"],
                "status": "PRESENT" if idx != 2 else "ABSENT",
                "date": today.isoformat(),
            }
            for idx, item in enumerate(subject_wise)
        ]

        return {
            "verified_reg_no": clean_reg_no,
            "provider": self.name,
            "is_demo": True,
            "overall_pct": overall_pct,
            "attended": total_attended,
            "held": total_held,
            "skippable": skippable,
            "subject_wise": subject_wise,
            "daily_history": daily_history,
            "period_wise": period_wise,
        }


class PlaywrightAttendanceProvider(AttendanceProvider):
    """External Playwright tracker connector.

    Disabled by default (`ATTENDANCE_PLAYWRIGHT_ENABLED=False`). Never bypasses
    OTP, CAPTCHA, or access controls, and never exposes credentials.
    """

    name = "playwright"
    tracker_url = "https://attendancetracker-six.vercel.app/"

    def is_enabled(self) -> bool:
        return bool(getattr(settings, "ATTENDANCE_PLAYWRIGHT_ENABLED", False))

    def fetch_student_attendance(self, reg_no: str) -> dict[str, Any]:
        clean_reg_no = (reg_no or "").strip()
        if not clean_reg_no:
            raise ValueError("Registration number is required to fetch attendance.")

        if not self.is_enabled():
            raise TrackerUnavailableError(
                "External Playwright attendance tracker is disabled by default "
                "(ATTENDANCE_PLAYWRIGHT_ENABLED=False).",
                code="playwright_disabled",
            )

        # Verify tracker reachability without bypassing any auth/OTP/CAPTCHA gates
        try:
            req = Request(self.tracker_url, method="HEAD", headers={"User-Agent": "VignanMastery/1.0"})
            with urlopen(req, timeout=5) as resp:
                status_code = getattr(resp, "status", 200)
                if status_code >= 400:
                    raise TrackerUnavailableError(
                        f"External attendance tracker returned HTTP {status_code}.",
                        code="tracker_http_error",
                    )
        except TrackerUnavailableError:
            raise
        except (URLError, TimeoutError, OSError) as exc:
            raise TrackerUnavailableError(
                "External attendance tracker is currently unreachable.",
                code="tracker_unreachable",
            ) from exc

        try:
            from playwright.sync_api import sync_playwright  # type: ignore
        except ImportError as exc:
            raise TrackerUnavailableError(
                "Playwright runtime is not installed on this server.",
                code="playwright_not_installed",
            ) from exc

        # Interactive/authenticated scraping is only permitted when no OTP/CAPTCHA gate blocks access.
        with sync_playwright() as p:  # pragma: no cover - requires live browser & tracker
            browser = p.chromium.launch(headless=True)
            try:
                page = browser.new_page()
                page.goto(self.tracker_url, timeout=10000, wait_until="domcontentloaded")
                content_lower = page.content().lower()
                if any(marker in content_lower for marker in ("captcha", "recaptcha", "turnstile", "otp")):
                    raise TrackerUnavailableError(
                        "External tracker requires interactive verification (OTP/CAPTCHA); "
                        "automated access is not permitted.",
                        code="tracker_gated",
                    )
                raise TrackerUnavailableError(
                    "External tracker session requires authenticated portal integration.",
                    code="tracker_auth_required",
                )
            finally:
                browser.close()


class RosyTrackerAttendanceProvider(AttendanceProvider):
    """Live attendance extractor using https://attendancetracker-rosy-three.vercel.app/api/attendance (no password)."""

    name = "rosy_tracker"
    api_url = "https://attendancetracker-rosy-three.vercel.app/api/attendance"

    def fetch_student_attendance(self, reg_no: str, refresh: bool = False) -> dict[str, Any]:
        clean_reg_no = (reg_no or "").strip().upper()
        if not clean_reg_no:
            raise ValueError("Registration number is required to fetch attendance.")

        payload_bytes = json.dumps({"rollNo": clean_reg_no, "refresh": bool(refresh)}).encode("utf-8")
        req = Request(
            self.api_url,
            data=payload_bytes,
            method="POST",
            headers={
                "Content-Type": "application/json",
                "Accept": "application/json",
                "User-Agent": "VignanMastery/2.0",
            },
        )
        try:
            with urlopen(req, timeout=8) as resp:
                raw = resp.read().decode("utf-8")
                data = json.loads(raw)
        except (HTTPError, URLError, TimeoutError, OSError, json.JSONDecodeError):
            fallback = DemoAttendanceProvider().fetch_student_attendance(clean_reg_no)
            fallback["provider"] = "demo_fallback"
            return fallback

        overall = data.get("overall") if isinstance(data, dict) else None
        if not isinstance(overall, dict) or overall.get("total") is None:
            fallback = DemoAttendanceProvider().fetch_student_attendance(clean_reg_no)
            fallback["provider"] = "demo_fallback"
            return fallback

        attended = int(overall.get("attended") or 0)
        held = int(overall.get("total") or 0)
        overall_pct = round(float(overall.get("percentage") or (attended / held * 100 if held else 0.0)), 2)

        subject_wise: list[dict[str, Any]] = []
        for idx, subj in enumerate(data.get("subjects") or [], start=1):
            s_att = int(subj.get("attended") or 0)
            s_held = int(subj.get("total") or 0)
            s_pct = round(float(subj.get("percentage") or (s_att / s_held * 100 if s_held else 0.0)), 2)
            s_name = str(subj.get("name") or f"Subject {idx}").strip()
            subject_wise.append(
                {
                    "code": s_name[:12],
                    "subject": s_name,
                    "attended": s_att,
                    "held": s_held,
                    "pct": s_pct,
                    "skippable": _compute_skippable(s_att, s_held),
                    "needed_for_75": _compute_needed(s_att, s_held),
                }
            )

        daywise = data.get("daywise") or {}
        daily_history: list[dict[str, Any]] = []
        for day_row in daywise.get("recentDays") or []:
            p_cnt = int(day_row.get("presentCount") or 0)
            a_cnt = int(day_row.get("absentCount") or 0)
            day_held = p_cnt + a_cnt
            day_pct = round((p_cnt / day_held) * 100, 1) if day_held > 0 else 0.0
            daily_history.append(
                {
                    "date": str(day_row.get("date") or ""),
                    "attended": p_cnt,
                    "held": day_held,
                    "pct": day_pct,
                    "status": "PRESENT" if a_cnt == 0 and p_cnt > 0 else ("PARTIAL" if p_cnt > 0 else "ABSENT"),
                }
            )

        latest_day = daywise.get("latestDay") or {}
        latest_date = str(latest_day.get("date") or "")
        period_wise: list[dict[str, Any]] = []
        for idx, mark in enumerate(latest_day.get("periods") or [], start=1):
            status_str = "PRESENT" if mark == "P" else ("ABSENT" if mark == "A" else "UNMARKED")
            period_wise.append(
                {
                    "period": idx,
                    "code": f"P{idx}",
                    "subject": f"Period {idx}",
                    "status": status_str,
                    "date": latest_date,
                }
            )

        return {
            "verified_reg_no": str(data.get("rollNo") or clean_reg_no).strip(),
            "provider": self.name,
            "is_demo": False,
            "overall_pct": overall_pct,
            "attended": attended,
            "held": held,
            "skippable": _compute_skippable(attended, held),
            "subject_wise": subject_wise,
            "daily_history": daily_history,
            "period_wise": period_wise,
        }


def get_attendance_provider(provider_name: str | None = None) -> AttendanceProvider:
    """Resolve the active AttendanceProvider from SystemConfig or Django settings."""
    resolved_name = (provider_name or "").strip().lower()

    if not resolved_name:
        config_provider = ""
        try:
            from institution.models import SystemConfig

            config_provider = (SystemConfig.get_solo().attendance_provider or "").strip().lower()
        except Exception:
            config_provider = ""

        settings_provider = (getattr(settings, "ATTENDANCE_PROVIDER", "demo") or "demo").strip().lower()
        if config_provider and config_provider != "demo":
            resolved_name = config_provider
        else:
            resolved_name = settings_provider or config_provider or "demo"

    if resolved_name == "demo":
        return DemoAttendanceProvider()
    if resolved_name == "rosy_tracker":
        return RosyTrackerAttendanceProvider()
    if resolved_name == "playwright":
        return PlaywrightAttendanceProvider()

    raise TrackerUnavailableError(
        f"Unsupported attendance provider configured: '{resolved_name}'.",
        code="unsupported_provider",
    )
