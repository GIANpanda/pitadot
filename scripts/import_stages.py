#!/usr/bin/env python3
"""Explicitly-triggered Google Drive -> GitHub Pages PitaDot stage importer.

Security properties:
- Reads ONLY the specified Drive folder; never performs a timer/poll loop.
- Validates ALL pending PNGs before it renames ANY Drive file.
- Uses immutable Drive file IDs to keep stage numbers stable after renames.
- Reuses an already-assigned stageNNN filename after interrupted executions.
- Stage pack is generated locally. GitHub Actions commits and deploys it separately.
"""
from __future__ import annotations

import argparse
from dataclasses import dataclass
import hashlib
import io
import json
import os
from pathlib import Path
import re
import shutil
import sys
from typing import Any

from PIL import Image, UnidentifiedImageError

STAGE_RE = re.compile(r"^stage(\d{3,})\.png$", re.IGNORECASE)
MAX_SIDE = 128
MAX_COLORS = 62
DEFAULT_BG = "#EEF4FF"


class StageImportError(Exception):
    pass


@dataclass(frozen=True)
class InspectedPNG:
    width: int
    height: int
    colors: int
    stones: int
    sha256: str
    pixel_sha256: str


def inspect_png(payload: bytes) -> InspectedPNG:
    try:
        im = Image.open(io.BytesIO(payload))
        if im.format != "PNG":
            raise StageImportError("PNGではない画像です")
        im.load()
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise StageImportError(f"PNGを読み込めません: {exc}") from exc
    w, h = im.size
    if not (2 <= w <= MAX_SIDE and 2 <= h <= MAX_SIDE):
        raise StageImportError(f"画像サイズ {w}x{h} は 2～{MAX_SIDE} の範囲外です。拡大画像ではなく原寸で書き出してください")
    rgba = im.convert("RGBA")
    raw = rgba.tobytes()
    alpha = raw[3::4]
    if any(a not in (0, 255) for a in alpha):
        raise StageImportError("半透明ピクセルがあります。アルファを0か255にしてください")
    colors = {raw[i:i + 3] for i in range(0, len(raw), 4) if raw[i + 3] == 255}
    if not colors:
        raise StageImportError("移動対象の不透明ピクセルがありません")
    if len(colors) > MAX_COLORS:
        raise StageImportError(f"使用色 {len(colors)} 色は上限 {MAX_COLORS} 色を超えています")
    return InspectedPNG(w, h, len(colors), sum(a == 255 for a in alpha),
                        hashlib.sha256(payload).hexdigest(), hashlib.sha256(raw).hexdigest())


def load_json(path: Path, default: dict[str, Any]) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else default


def stage_filename(number: int) -> str:
    return f"stage{number:03d}.png"


def list_drive_images(api: Any, folder_id: str) -> list[dict[str, Any]]:
    found: list[dict[str, Any]] = []
    token = None
    while True:
        result = api.files().list(
            q=f"'{folder_id}' in parents and trashed = false",
            fields="nextPageToken,files(id,name,mimeType,createdTime,md5Checksum,capabilities(canRename))",
            pageSize=1000,
            pageToken=token,
            supportsAllDrives=True,
            includeItemsFromAllDrives=True,
        ).execute()
        found.extend(f for f in result.get("files", []) if f.get("name", "").lower().endswith(".png"))
        token = result.get("nextPageToken")
        if not token:
            break
    return sorted(found, key=lambda f: (f.get("createdTime", ""), f["id"]))


def download_file(api: Any, file_id: str) -> bytes:
    # Google API client streams a private Drive file into memory. The bytes are never logged.
    from googleapiclient.http import MediaIoBaseDownload
    out = io.BytesIO()
    downloader = MediaIoBaseDownload(out, api.files().get_media(fileId=file_id))
    done = False
    while not done:
        _, done = downloader.next_chunk()
    return out.getvalue()


def rename_drive_file(api: Any, file_id: str, new_name: str) -> None:
    api.files().update(fileId=file_id, body={"name": new_name}, fields="id,name",
                       supportsAllDrives=True).execute()


def resolve_background(config: dict[str, Any], stage_no: int, previous: str | None) -> str:
    default = config.get("default_background", DEFAULT_BG)
    color = config.get("background_by_stage", {}).get(str(stage_no), previous or default)
    if not isinstance(color, str) or not re.fullmatch(r"#[0-9a-fA-F]{6}", color):
        raise StageImportError(f"stage{stage_no:03d} の背景色が #RRGGBB 形式ではありません")
    return color.upper()


def build_plan(
    drive_files: list[dict[str, Any]],
    old_registry: dict[str, Any],
    fetch_bytes: Any,
    *,
    reset: bool,
    settings: dict[str, Any],
) -> tuple[list[dict[str, Any]], dict[str, bytes], list[tuple[str, str]], list[str]]:
    """Pure planning (no Drive mutations); returns records, to-write bytes, renames, messages."""
    if not reset:
        old = list(old_registry.get("stages", []))
    else:
        old = []
    records = [dict(r) for r in old]
    by_id = {r["drive_id"]: r for r in records}
    if len(by_id) != len(old):
        raise StageImportError("registry内に同じDriveファイルIDが重複しています")
    used_numbers = {r["number"] for r in old}
    if len(used_numbers) != len(old):
        raise StageImportError("registry内にステージ番号の重複があります")
    next_number = max(used_numbers, default=0) + 1
    contents: dict[str, bytes] = {}
    renames: list[tuple[str, str]] = []
    messages: list[str] = []
    # A remote file ID is the stable identity even after the file is renamed or replaced.
    for remote in drive_files:
        file_id = remote["id"]
        old_record = by_id.get(file_id)
        current_name = remote["name"]
        digest_remote = remote.get("md5Checksum")
        if old_record and digest_remote and digest_remote == old_record.get("drive_md5") and current_name == old_record.get("filename"):
            old_record["bg"] = resolve_background(settings, old_record["number"], old_record.get("bg"))
            messages.append(f"SKIP  {old_record['filename']} unchanged")
            continue
        payload = fetch_bytes(file_id)
        info = inspect_png(payload)
        prior_sha = old_record.get("sha256") if old_record else None
        if old_record:
            stage_no = old_record["number"]
            record = old_record
        else:
            match = STAGE_RE.fullmatch(current_name)
            proposed = int(match.group(1)) if match else None
            # Handle partial prior failures: a Drive rename may have succeeded while the GitHub commit failed.
            if proposed is not None and proposed >= next_number and proposed not in used_numbers:
                stage_no = proposed
            else:
                stage_no = next_number
            if stage_no in used_numbers:
                raise StageImportError(f"stage{stage_no:03d} が重複しています")
            used_numbers.add(stage_no)
            next_number = max(next_number, stage_no + 1)
            record = {"drive_id": file_id, "number": stage_no,
                      "original_name": current_name, "filename": stage_filename(stage_no)}
            records.append(record)
            by_id[file_id] = record
        record.update({
            "filename": stage_filename(stage_no),
            "sha256": info.sha256,
            "pixel_sha256": info.pixel_sha256,
            "drive_md5": digest_remote,
            "width": info.width,
            "height": info.height,
            "color_count": info.colors,
            "stones": info.stones,
            "bg": resolve_background(settings, stage_no, record.get("bg")),
        })
        if not old_record or info.sha256 != prior_sha:
            contents[record["filename"]] = payload
            messages.append(f"IMPORT {record['filename']}: {info.width}x{info.height}, {info.colors} colors, {info.stones} stones")
        if current_name != record["filename"]:
            if remote.get("capabilities", {}).get("canRename") is False:
                raise StageImportError(f"{current_name} を改名する権限がありません")
            renames.append((file_id, record["filename"]))
    records.sort(key=lambda r: r["number"])
    nums = [r["number"] for r in records]
    if nums != list(range(1, len(nums) + 1)):
        raise StageImportError(f"ステージ番号に欠番があります: {nums}。途中失敗時はDriveの番号とregistryを確認してください")
    pixels_seen: dict[str, str] = {}
    for r in records:
        digest = r.get("pixel_sha256")
        if digest and digest in pixels_seen:
            raise StageImportError(f"同一ドット絵の重複: {pixels_seen[digest]} と {r['filename']}")
        if digest:
            pixels_seen[digest] = r["filename"]
    if not records:
        raise StageImportError("Google Driveの指定フォルダにPNGがありません")
    return records, contents, renames, messages


def write_pack(repo: Path, records: list[dict[str, Any]], contents: dict[str, bytes],
               *, reset: bool, version: int) -> None:
    stages_dir = repo / "docs" / "stages"
    stages_dir.mkdir(parents=True, exist_ok=True)
    if reset:
        for p in stages_dir.glob("stage*.png"):
            p.unlink()
    for filename, payload in contents.items():
        (stages_dir / filename).write_bytes(payload)
    for r in records:
        if not (stages_dir / r["filename"]).exists():
            raise StageImportError(f"見つからない画像: {r['filename']}")
    pack = {"version": 2, "packId": f"pitadot-main-{version}", "mode": "replace",
            "stages": [{"id": f"stage{r['number']:03d}",
                        "image": f"stages/{r['filename']}?v={r['sha256'][:12]}", "bg": r["bg"]} for r in records]}
    reg = {"version": 1, "pack_version": version, "stages": records}
    (repo / "docs" / "stages.json").write_text(json.dumps(pack, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (repo / "data" / "stage_registry.json").write_text(json.dumps(reg, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--repo", type=Path, default=Path(__file__).resolve().parents[1])
    p.add_argument("--action", choices=("import_new", "replace_all"), default="import_new")
    p.add_argument("--dry-run", action="store_true")
    p.add_argument("--phase", choices=("prepare", "rename_only"), default="prepare")
    args = p.parse_args()
    folder_id = os.getenv("GOOGLE_DRIVE_FOLDER_ID", "").strip()
    if not folder_id:
        raise StageImportError("GitHub Actions の GOOGLE_DRIVE_FOLDER_ID が未設定です")
    # The official google-github-actions/auth action exports short-lived ADC credentials.
    # No downloaded service-account JSON key is required or supported by this importer.
    try:
        import google.auth
        from google.auth.exceptions import DefaultCredentialsError, RefreshError
        from googleapiclient.discovery import build
        credentials, _project = google.auth.default(
            scopes=["https://www.googleapis.com/auth/drive"]
        )
        drive = build("drive", "v3", credentials=credentials, cache_discovery=False)
    except (DefaultCredentialsError, RefreshError) as exc:
        raise StageImportError(
            "Workload Identity認証に失敗しました。GitHubの認証ステップ、プロバイダ名、"
            "サービスアカウントのWorkload Identityユーザー権限を確認してください"
        ) from exc
    repo = args.repo.resolve()
    rename_plan_path = repo / "data" / ".pending_drive_renames.json"
    if args.phase == "rename_only":
        if args.dry_run:
            raise StageImportError("rename_onlyとdry-runは組み合わせられません")
        if not rename_plan_path.exists():
            raise StageImportError("検証済みのリネーム計画がありません")
        plan = json.loads(rename_plan_path.read_text(encoding="utf-8"))
        for row in plan["renames"]:
            remote = drive.files().get(fileId=row["drive_id"],
                fields="id,name,capabilities(canRename)", supportsAllDrives=True).execute()
            if remote["name"] == row["new_name"]:
                continue  # recover after partial rename
            if remote["name"] != row["old_name"]:
                raise StageImportError(f"リネーム前にファイル名が変更されました: {row['old_name']}")
            if remote.get("capabilities", {}).get("canRename") is False:
                raise StageImportError(f"{remote['name']} を改名する権限がありません")
            rename_drive_file(drive, row["drive_id"], row["new_name"])
            print(f"DRIVE RENAME {row['new_name']}")
        rename_plan_path.unlink()
        return 0
    settings = load_json(repo / "config" / "stage_settings.json", {})
    registry = load_json(repo / "data" / "stage_registry.json", {"version": 1, "pack_version": 1, "stages": []})
    remote = list_drive_images(drive, folder_id)
    reset = args.action == "replace_all"
    records, contents, renames, messages = build_plan(
        remote, registry, lambda fid: download_file(drive, fid), reset=reset, settings=settings)
    version = registry.get("pack_version", 1) + (1 if reset and registry.get("stages") else 0)
    print("\n".join(messages))
    print(f"TOTAL {len(records)} stages / NEW_OR_CHANGED {len(contents)} / RENAME {len(renames)}")
    if args.dry_run:
        print("DRY RUN: Driveもリポジトリも変更していません")
        return 0
    # Write files for the browser-based route test BEFORE changing any Drive names.
    write_pack(repo, records, contents, reset=reset, version=version)
    before = {r["id"]: r["name"] for r in remote}
    rename_plan_path.write_text(json.dumps({"renames": [
        {"drive_id": fid, "old_name": before[fid], "new_name": new_name}
        for fid, new_name in renames
    ]}, ensure_ascii=False, indent=2), encoding="utf-8")
    print("PREPARED: after browser validation run --phase rename_only")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except StageImportError as error:
        print(f"取り込み中止: {error}", file=sys.stderr)
        raise SystemExit(1)
