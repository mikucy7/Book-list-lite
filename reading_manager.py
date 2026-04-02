from __future__ import annotations

import json
import os
import re
import shutil
import uuid
import webbrowser
from datetime import datetime
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parent
WEB_DIR = ROOT / "web"
DATA_DIR = ROOT / "data"
STATE_PATH = DATA_DIR / "reading_state.json"
EXPORT_DIR = ROOT / "export" / "markdown"
HOST = "127.0.0.1"
PORT = 8765


BOOK_SEEDS: list[dict[str, str]] = [
    {"title": "约翰·克利斯朵夫", "group": "读客3个圈文库"},
    {"title": "尤利西斯", "group": "读客3个圈文库"},
    {"title": "春琴抄", "group": "读客3个圈文库"},
    {"title": "战争与和平", "group": "读客3个圈文库"},
    {"title": "复活", "group": "读客3个圈文库"},
    {"title": "我是猫", "group": "读客3个圈文库"},
    {"title": "再见，吾爱", "group": "读客3个圈文库"},
    {"title": "魔山", "group": "读客3个圈文库"},
    {"title": "卡拉马佐夫兄弟", "group": "读客3个圈文库"},
    {"title": "理想国", "group": "读客3个圈文库"},
    {"title": "傲慢与偏见", "group": "读客3个圈文库"},
    {"title": "幸福之路", "group": "读客3个圈文库"},
    {"title": "双城记", "group": "读客3个圈文库"},
    {"title": "枪炮病菌与钢铁", "group": "额外书目"},
    {"title": "白鹿原", "group": "额外书目"},
    {"title": "荷马史诗", "group": "额外书目"},
    {"title": "马克思选集", "group": "额外书目"},
    {"title": "资本论", "group": "额外书目"},
    {"title": "毛泽东选集", "group": "额外书目"},
    {"title": "曼昆经济学原理", "group": "额外书目"},
    {"title": "浮士德", "group": "额外书目"},
    {"title": "程序员的自我修养", "group": "额外书目"},
    {"title": "人月神话", "group": "额外书目"},
    {"title": "冰与火之歌", "group": "额外书目"},
    {"title": "历史的终结", "group": "额外书目"},
    {"title": "生活的意义与价值", "group": "额外书目"},
    {"title": "苔依丝", "group": "额外书目"},
    {"title": "创造进化论", "group": "额外书目"},
    {"title": "巴比特", "group": "额外书目"},
    {"title": "犟妹子", "group": "额外书目"},
    {"title": "神曲", "group": "额外书目"},
    {"title": "蒂博一家", "group": "额外书目"},
    {"title": "大地", "group": "额外书目"},
    {"title": "少女西丽娅", "group": "额外书目"},
    {"title": "荒原狼", "group": "额外书目"},
    {"title": "喧哗与骚动", "group": "额外书目"},
    {"title": "蛇结", "group": "额外书目"},
    {"title": "太阳照常升起", "group": "额外书目"},
    {"title": "丧钟为谁而鸣", "group": "额外书目"},
    {"title": "日内瓦医生", "group": "额外书目"},
    {"title": "苍蝇", "group": "额外书目"},
    {"title": "静静的顿河", "group": "额外书目"},
    {"title": "婚礼的华盖", "group": "额外书目"},
    {"title": "玉米人", "group": "额外书目"},
    {"title": "巨匠与杰作", "group": "额外书目"},
    {"title": "猎人笔记", "group": "额外书目"},
    {"title": "围城", "group": "额外书目"},
    {"title": "酒吧长谈", "group": "额外书目"},
    {"title": "生命中不能承受之轻", "group": "额外书目"},
    {"title": "如果在冬夜，一个旅人", "group": "额外书目"},
    {"title": "我们的祖先三部曲", "group": "额外书目"},
]


def now_local() -> datetime:
    return datetime.now().astimezone()


def now_iso() -> str:
    return now_local().replace(microsecond=0).isoformat()


def parse_datetime(value: Any) -> datetime | None:
    if not value:
        return None
    if isinstance(value, datetime):
        return value
    if isinstance(value, str):
        try:
            return datetime.fromisoformat(value)
        except ValueError:
            if len(value) == 10:
                try:
                    return datetime.fromisoformat(f"{value}T00:00:00")
                except ValueError:
                    return None
    return None


def clamp(number: float, low: float, high: float) -> float:
    return max(low, min(high, number))


def to_int(value: Any) -> int | None:
    if value in ("", None):
        return None
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return None


def to_float(value: Any) -> float | None:
    if value in ("", None):
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def to_bool(value: Any, default: bool = False) -> bool:
    if value is None:
        return default
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        return value.lower() in {"1", "true", "yes", "on"}
    return bool(value)


def to_text(value: Any, default: str = "") -> str:
    if value is None:
        return default
    return str(value).strip()


def make_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:10]}"


def seed_library() -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    created_at = now_iso()
    classic_shelf_id = make_id("shelf")
    extra_shelf_id = make_id("shelf")
    shelves = [
        {
            "id": classic_shelf_id,
            "title": "《读客》3个圈文库书目",
            "description": "原始文档中的第一类书目。",
            "is_archived": False,
            "collapsed": False,
            "created_at": created_at,
            "updated_at": created_at,
            "archived_at": "",
            "sort_order": 1,
        },
        {
            "id": extra_shelf_id,
            "title": "额外书目",
            "description": "原始文档中空行后的第二类书目。",
            "is_archived": False,
            "collapsed": False,
            "created_at": created_at,
            "updated_at": created_at,
            "archived_at": "",
            "sort_order": 2,
        },
    ]
    books: list[dict[str, Any]] = []
    for index, item in enumerate(BOOK_SEEDS, start=1):
        shelf_id = classic_shelf_id if item["group"] == "读客3个圈文库" else extra_shelf_id
        books.append(
            {
                "id": make_id("book"),
                "shelf_id": shelf_id,
                "title": item["title"],
                "status": "想读",
                "target_finish": "",
                "reading_started_at": "",
                "finished_at": "",
                "created_at": created_at,
                "updated_at": created_at,
                "notes": "",
                "sort_order": index,
            }
        )
    return shelves, books


def default_state() -> dict[str, Any]:
    now = now_iso()
    shelves, books = seed_library()
    return {
        "settings": {
            "theme": "amber",
            "background_image": "",
            "background_overlay": 0.5,
            "library_name": "我的阅读书房",
            "welcome_note": "按书单整理每一本书，自动记录时间、进度和归档状态。",
            "updated_at": now,
        },
        "shelves": shelves,
        "books": books,
        "sessions": [],
    }


def ensure_storage() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    WEB_DIR.mkdir(parents=True, exist_ok=True)


def load_state() -> dict[str, Any]:
    ensure_storage()
    if not STATE_PATH.exists():
        with STATE_PATH.open("w", encoding="utf-8") as file:
            json.dump(default_state(), file, ensure_ascii=False, indent=2)
    with STATE_PATH.open("r", encoding="utf-8") as file:
        return json.load(file)


def save_state(state: dict[str, Any]) -> None:
    ensure_storage()
    with STATE_PATH.open("w", encoding="utf-8") as file:
        json.dump(state, file, ensure_ascii=False, indent=2)


def format_export_datetime(value: Any) -> str:
    parsed = parse_datetime(value)
    if not parsed:
        return "未记录"
    return parsed.strftime("%Y-%m-%d %H:%M")


def sanitize_filename(name: str) -> str:
    cleaned = re.sub(r'[<>:"/\\|?*]+', " ", to_text(name))
    cleaned = re.sub(r"\s+", " ", cleaned).strip().strip(".")
    return cleaned or "未命名"


def sorted_shelves_for_export(shelves: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return sorted(
        shelves,
        key=lambda item: (item["is_archived"], item["sort_order"], item["title"]),
    )


def sorted_books_for_export(books: list[dict[str, Any]]) -> list[dict[str, Any]]:
    status_rank = {
        "在读": 0,
        "想读": 1,
        "搁置": 2,
        "已读": 3,
    }

    def time_key(item: dict[str, Any]) -> float:
        parsed = parse_datetime(item.get("last_read_at") or item.get("created_at"))
        return parsed.timestamp() if parsed else 0.0

    return sorted(
        books,
        key=lambda item: (
            status_rank.get(item["status"], 99),
            -time_key(item),
            item["title"],
        ),
    )


def markdown_quote(text: str) -> str:
    cleaned = to_text(text)
    if not cleaned:
        return "（无）"
    return "\n".join(f"> {line}" if line else ">" for line in cleaned.splitlines())


def ensure_unique_path(path: Path, used_paths: set[str]) -> Path:
    candidate = path
    counter = 2
    while str(candidate).lower() in used_paths:
        candidate = path.with_name(f"{path.stem}_{counter}{path.suffix}")
        counter += 1
    used_paths.add(str(candidate).lower())
    return candidate


def build_book_markdown(
    book: dict[str, Any],
    shelf: dict[str, Any],
    sessions: list[dict[str, Any]],
    overview_path: Path,
    book_path: Path,
) -> str:
    lines = [
        f"# {book['title']}",
        "",
        f"- 所属书单：{shelf['title']}",
        f"- 阅读状态：{book['status'] or '未记录'}",
        f"- 加入书单时间：{format_export_datetime(book.get('created_at'))}",
        f"- 开始阅读时间：{format_export_datetime(book.get('reading_started_at'))}",
        f"- 上次阅读时间：{format_export_datetime(book.get('last_read_at'))}",
        f"- 完成时间：{format_export_datetime(book.get('finished_at'))}",
        "",
    ]

    if to_text(book.get("notes")):
        lines.extend(
            [
                "## 书目备注",
                "",
                markdown_quote(book["notes"]),
                "",
            ]
        )

    lines.extend(["## 阅读笔记", ""])
    if sessions:
        for session in sessions:
            lines.extend(
                [
                    f"### {format_export_datetime(session.get('date'))}",
                    "",
                    markdown_quote(session.get("note")),
                    "",
                ]
            )
    else:
        lines.extend(["暂时还没有阅读笔记。", ""])

    relative_overview = Path(os.path.relpath(overview_path, start=book_path.parent)).as_posix()
    lines.extend(
        [
            "## 返回",
            "",
            f"[返回书单总览]({relative_overview})",
            "",
        ]
    )
    return "\n".join(lines).strip() + "\n"


def export_markdown_library(state: dict[str, Any]) -> dict[str, Any]:
    if EXPORT_DIR.exists():
        shutil.rmtree(EXPORT_DIR)
    EXPORT_DIR.mkdir(parents=True, exist_ok=True)

    overview_path = EXPORT_DIR / "00_书单总览.md"
    overview_lines = [
        f"# {state['settings'].get('library_name') or '我的阅读书房'}",
        "",
        "## 书单内容",
        "",
    ]

    used_paths: set[str] = set()
    active_shelves = [item for item in sorted_shelves_for_export(state["shelves"]) if not item["is_archived"]]
    archived_shelves = [item for item in sorted_shelves_for_export(state["shelves"]) if item["is_archived"]]

    exported_books = 0

    def export_shelf_group(shelves: list[dict[str, Any]], archived: bool = False) -> None:
        nonlocal exported_books
        if archived and shelves:
            overview_lines.extend(["## 已归档书单", ""])

        for shelf in shelves:
            shelf_name = shelf["title"]
            heading = f"### {shelf_name}" if archived else f"## {shelf_name}"
            overview_lines.extend([heading, ""])

            shelf_books = sorted_books_for_export(
                [book for book in state["books"] if book["shelf_id"] == shelf["id"]]
            )
            shelf_dir_name = f"{shelf['sort_order']:02d}_{sanitize_filename(shelf_name)}"
            if archived:
                shelf_dir_name = f"已归档_{shelf_dir_name}"
            shelf_dir = EXPORT_DIR / shelf_dir_name
            shelf_dir.mkdir(parents=True, exist_ok=True)

            if not shelf_books:
                overview_lines.extend(["- （空）", ""])
                continue

            for index, book in enumerate(shelf_books, start=1):
                filename = f"{index:02d}_{sanitize_filename(book['title'])}.md"
                book_path = ensure_unique_path(shelf_dir / filename, used_paths)
                book_sessions = sorted(
                    [item for item in state["sessions"] if item["book_id"] == book["id"]],
                    key=lambda item: parse_datetime(item.get("date")) or datetime.min,
                    reverse=True,
                )
                book_path.write_text(
                    build_book_markdown(book, shelf, book_sessions, overview_path, book_path),
                    encoding="utf-8",
                )
                relative_path = book_path.relative_to(EXPORT_DIR).as_posix()
                overview_lines.append(f"- [{book['title']}]({relative_path})")
                exported_books += 1

            overview_lines.append("")

    export_shelf_group(active_shelves)
    export_shelf_group(archived_shelves, archived=True)

    overview_path.write_text("\n".join(overview_lines).strip() + "\n", encoding="utf-8")
    return {
        "status": "ok",
        "export_dir": str(EXPORT_DIR),
        "overview_file": str(overview_path),
        "shelf_count": len(state["shelves"]),
        "book_count": exported_books,
    }


def normalize_sessions(raw_sessions: Any) -> list[dict[str, Any]]:
    normalized: list[dict[str, Any]] = []
    for item in raw_sessions or []:
        record_id = to_text(item.get("id")) or make_id("session")
        date_value = to_text(item.get("date")) or now_iso()
        normalized.append(
            {
                "id": record_id,
                "book_id": to_text(item.get("book_id")),
                "date": date_value,
                "note": to_text(item.get("note")),
                "created_at": to_text(item.get("created_at")) or date_value,
            }
        )
    normalized.sort(key=lambda item: item["date"], reverse=True)
    return normalized


def collect_book_start_dates(sessions: list[dict[str, Any]]) -> dict[str, str]:
    book_map: dict[str, str] = {}
    ordered = sorted(sessions, key=lambda item: item["date"])
    for session in ordered:
        book_id = session["book_id"]
        if not book_id:
            continue
        if book_id not in book_map:
            book_map[book_id] = session["date"]
    return book_map


def collect_book_last_read_dates(sessions: list[dict[str, Any]]) -> dict[str, str]:
    book_map: dict[str, str] = {}
    for session in sorted(sessions, key=lambda item: item["date"], reverse=True):
        book_id = session["book_id"]
        if not book_id:
            continue
        if book_id not in book_map:
            book_map[book_id] = session["date"]
    return book_map


def normalize_shelf(shelf: dict[str, Any], index: int) -> dict[str, Any]:
    return {
        "id": to_text(shelf.get("id")) or make_id("shelf"),
        "title": to_text(shelf.get("title")) or f"书单 {index}",
        "description": to_text(shelf.get("description")),
        "is_archived": to_bool(shelf.get("is_archived")),
        "collapsed": to_bool(shelf.get("collapsed")),
        "created_at": to_text(shelf.get("created_at")) or now_iso(),
        "updated_at": now_iso(),
        "archived_at": to_text(shelf.get("archived_at")),
        "sort_order": to_int(shelf.get("sort_order")) or index,
    }


def build_fallback_shelf(title: str, description: str, index: int) -> dict[str, Any]:
    return normalize_shelf(
        {
            "title": title,
            "description": description,
            "sort_order": index,
        },
        index,
    )


def normalize_book(
    book: dict[str, Any],
    reading_started_by_session: str | None,
    last_read_by_session: str | None,
    valid_shelf_ids: set[str],
    fallback_shelf_id: str,
) -> dict[str, Any]:
    created_at = to_text(book.get("created_at")) or now_iso()
    status = to_text(book.get("status")) or "想读"

    reading_started_at = to_text(book.get("reading_started_at"))
    if not reading_started_at and reading_started_by_session:
        reading_started_at = reading_started_by_session
    if not reading_started_at and status in {"在读", "已读", "搁置"}:
        reading_started_at = now_iso()

    if status not in {"想读", "在读", "已读", "搁置"}:
        status = "想读"
    finished_at = to_text(book.get("finished_at"))

    if status == "已读":
        if not finished_at:
            finished_at = now_iso()
        if not reading_started_at:
            reading_started_at = finished_at
    elif status == "在读":
        if not reading_started_at:
            reading_started_at = now_iso()
        finished_at = ""
    elif status == "想读":
        finished_at = ""
    elif status == "搁置":
        finished_at = ""

    shelf_id = to_text(book.get("shelf_id"))
    if shelf_id not in valid_shelf_ids:
        shelf_id = fallback_shelf_id

    return {
        "id": to_text(book.get("id")) or make_id("book"),
        "shelf_id": shelf_id,
        "title": to_text(book.get("title")) or "未命名书籍",
        "status": status,
        "target_finish": to_text(book.get("target_finish")),
        "reading_started_at": reading_started_at,
        "last_read_at": to_text(book.get("last_read_at")) or (last_read_by_session or ""),
        "finished_at": finished_at,
        "created_at": created_at,
        "updated_at": now_iso(),
        "notes": to_text(book.get("notes")),
        "sort_order": to_int(book.get("sort_order")) or 9999,
    }


def normalize_state(raw_state: dict[str, Any]) -> dict[str, Any]:
    sessions = normalize_sessions(raw_state.get("sessions"))
    reading_started_map = collect_book_start_dates(sessions)
    last_read_map = collect_book_last_read_dates(sessions)

    raw_shelves = raw_state.get("shelves") or []
    raw_books = raw_state.get("books") or []

    if not raw_shelves and raw_books:
        created_at = now_iso()
        classic_shelf_id = make_id("shelf")
        extra_shelf_id = make_id("shelf")
        raw_shelves = [
            {
                "id": classic_shelf_id,
                "title": "《读客》3个圈文库书目",
                "description": "从原始文档第一类自动迁移。",
                "is_archived": False,
                "collapsed": False,
                "created_at": created_at,
                "updated_at": created_at,
                "archived_at": "",
                "sort_order": 1,
            },
            {
                "id": extra_shelf_id,
                "title": "额外书目",
                "description": "从原始文档第二类自动迁移。",
                "is_archived": False,
                "collapsed": False,
                "created_at": created_at,
                "updated_at": created_at,
                "archived_at": "",
                "sort_order": 2,
            },
        ]
        migrated_books: list[dict[str, Any]] = []
        for book in raw_books:
            source = to_text(book.get("source"))
            target_shelf_id = classic_shelf_id if source == "读客3个圈文库" else extra_shelf_id
            migrated_books.append({key: value for key, value in {**book, "shelf_id": target_shelf_id}.items() if key not in {"source", "category"}})
        raw_books = migrated_books

    if (
        len(raw_shelves) == 1
        and to_text(raw_shelves[0].get("title")) == "导入书单"
        and raw_books
    ):
        created_at = to_text(raw_shelves[0].get("created_at")) or now_iso()
        classic_shelf_id = make_id("shelf")
        extra_shelf_id = make_id("shelf")
        raw_shelves = [
            {
                "id": classic_shelf_id,
                "title": "《读客》3个圈文库书目",
                "description": "从原始文档第一类自动迁移。",
                "is_archived": False,
                "collapsed": False,
                "created_at": created_at,
                "updated_at": created_at,
                "archived_at": "",
                "sort_order": 1,
            },
            {
                "id": extra_shelf_id,
                "title": "额外书目",
                "description": "从原始文档第二类自动迁移。",
                "is_archived": False,
                "collapsed": False,
                "created_at": created_at,
                "updated_at": created_at,
                "archived_at": "",
                "sort_order": 2,
            },
        ]
        migrated_books: list[dict[str, Any]] = []
        for book in raw_books:
            source = to_text(book.get("source"))
            target_shelf_id = classic_shelf_id if source == "读客3个圈文库" else extra_shelf_id
            migrated_books.append({key: value for key, value in {**book, "shelf_id": target_shelf_id}.items() if key not in {"source", "category"}})
        raw_books = migrated_books

    shelves = [normalize_shelf(shelf, index) for index, shelf in enumerate(raw_shelves, start=1)]
    if not shelves:
        title = "导入书单" if raw_books else "默认书单"
        description = "从旧数据自动迁移。" if raw_books else "新建的默认书单。"
        shelves = [build_fallback_shelf(title, description, 1)]
    shelves.sort(key=lambda item: (item["is_archived"], item["sort_order"], item["title"]))

    valid_shelf_ids = {shelf["id"] for shelf in shelves}
    fallback_shelf_id = shelves[0]["id"]

    books = [
        normalize_book(
            book,
            reading_started_map.get(to_text(book.get("id"))),
            last_read_map.get(to_text(book.get("id"))),
            valid_shelf_ids,
            fallback_shelf_id,
        )
        for book in raw_books
    ]
    books.sort(key=lambda item: (item["shelf_id"], item["sort_order"], item["title"]))

    settings = raw_state.get("settings") or {}

    return {
        "settings": {
            "theme": to_text(settings.get("theme")) or "amber",
            "background_image": to_text(settings.get("background_image")),
            "background_overlay": clamp(to_float(settings.get("background_overlay")) or 0.5, 0.15, 0.85),
            "library_name": to_text(settings.get("library_name")) or "我的阅读书房",
            "welcome_note": to_text(settings.get("welcome_note")) or "按书单整理每一本书，自动记录时间、进度和归档状态。",
            "updated_at": now_iso(),
        },
        "shelves": shelves,
        "books": books,
        "sessions": sessions,
    }


class ReadingHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, directory=str(WEB_DIR), **kwargs)

    def do_GET(self) -> None:
        if self.path == "/api/state":
            self.send_json(load_state())
            return
        if self.path == "/health":
            self.send_json({"status": "ok"})
            return
        super().do_GET()

    def do_POST(self) -> None:
        if self.path not in {"/api/state", "/api/export-markdown"}:
            self.send_error(HTTPStatus.NOT_FOUND, "Unknown endpoint")
            return
        content_length = int(self.headers.get("Content-Length", "0"))
        raw_body = self.rfile.read(content_length)
        payload: dict[str, Any]
        if raw_body:
            try:
                payload = json.loads(raw_body.decode("utf-8"))
            except json.JSONDecodeError:
                self.send_error(HTTPStatus.BAD_REQUEST, "Invalid JSON")
                return
        else:
            payload = load_state()

        normalized = normalize_state(payload)

        if self.path == "/api/state":
            save_state(normalized)
            self.send_json(normalized)
            return

        save_state(normalized)
        self.send_json(export_markdown_library(normalized))

    def send_json(self, payload: dict[str, Any]) -> None:
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


def main() -> None:
    ensure_storage()
    normalized = normalize_state(load_state())
    save_state(normalized)
    server = ThreadingHTTPServer((HOST, PORT), ReadingHandler)
    url = f"http://{HOST}:{PORT}"
    print(f"Reading manager running at {url}")
    try:
        webbrowser.open(url)
    except Exception:
        pass
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
