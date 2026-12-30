#!/usr/bin/env python3
"""Normalize a fnOS .fpk after fnpack so permissions and line endings survive.

fnpack on Windows builds tar headers from Go's os.FileInfo, which reports the
fixed 0666/0777 modes and rewrites the manifest with CRLF. fnOS runs
``cmd/main`` and the callback scripts directly, so a 0666 ``cmd/main`` makes
the app impossible to start. This script rewrites the outer archive and the
nested ``app.tgz`` with the Unix modes/line endings expected on fnOS and
refreshes the manifest checksum (md5 of ``app.tgz``).

The normalization mirrors the fnOS conventions used by the ``mys`` project
(tools/fix_fnos_fpk.py): cmd/* and directories 0755, other files 0644,
manifest LF, checksum matching app.tgz.

Usage:
    python scripts/fix-fnos-fpk.py dist-fpk/zxstudy.fpk
    python scripts/fix-fnos-fpk.py --check dist-fpk/zxstudy.fpk
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import io
import json
import re
import sys
import tarfile
from pathlib import Path

EXECUTABLE_OUTER_PREFIXES = ("cmd/",)

REQUIRED_OUTER_FILES = (
    "manifest",
    "app.tgz",
    "cmd/main",
    "cmd/install_init",
    "cmd/install_callback",
    "cmd/upgrade_init",
    "cmd/upgrade_callback",
    "cmd/uninstall_init",
    "cmd/uninstall_callback",
    "cmd/config_init",
    "cmd/config_callback",
    "config/privilege",
    "config/resource",
    "ICON.PNG",
    "ICON_256.PNG",
)

REQUIRED_APP_FILES = (
    "server.cjs",
    "package.json",
    "bank.db",
    "renderer/index.html",
    "ui/config",
    "ui/images/icon_64.png",
    "ui/images/icon_256.png",
    "node_modules/better-sqlite3/build/Release/better_sqlite3.node",
    "node_modules/sherpa-onnx-linux-x64/sherpa-onnx.node",
)

REQUIRED_MANIFEST_KEYS = (
    "appname",
    "version",
    "display_name",
    "desc",
    "platform",
    "source",
    "maintainer",
    "distributor",
    "desktop_uidir",
    "desktop_applaunchname",
    "install_dep_apps",
    "os_min_version",
    "ctl_stop",
)


def _is_dir(member: tarfile.TarInfo) -> bool:
    return member.isdir()


def _normalize_name(name: str) -> str:
    while name.startswith("./"):
        name = name[2:]
    return name


def _tar_gz_bytes(build) -> bytes:
    raw = io.BytesIO()
    with gzip.GzipFile(filename="", mode="wb", fileobj=raw, mtime=0, compresslevel=9) as gz:
        with tarfile.open(fileobj=gz, mode="w", format=tarfile.USTAR_FORMAT) as tar:
            build(tar)
    return raw.getvalue()


def _copy_member(tar: tarfile.TarFile, member: tarfile.TarInfo, *, mode: int, data: bytes | None = None) -> None:
    info = tarfile.TarInfo(member.name)
    info.type = member.type
    info.mode = mode
    info.mtime = int(member.mtime)
    info.uid = member.uid
    info.gid = member.gid
    info.uname = member.uname
    info.gname = member.gname
    if member.issym() or member.islnk():
        info.linkname = member.linkname
        tar.addfile(info)
    elif member.isdir():
        info.size = 0
        tar.addfile(info)
    elif member.isfile():
        assert data is not None
        info.size = len(data)
        tar.addfile(info, io.BytesIO(data))
    else:
        raise SystemExit(f"unsupported tar member type: {member.name}")


def _normalize_app_tgz(data: bytes) -> bytes:
    entries: list[tuple[tarfile.TarInfo, bytes | None]] = []
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as inner:
        for member in inner.getmembers():
            payload = inner.extractfile(member).read() if member.isfile() else None
            entries.append((member, payload))

    def build(tar: tarfile.TarFile) -> None:
        for member, payload in entries:
            mode = 0o755 if member.isdir() else 0o644
            if member.issym() or member.islnk():
                mode = 0o777
            _copy_member(tar, member, mode=mode, data=payload)

    return _tar_gz_bytes(build)


def _format_manifest(text: str) -> str:
    lines: list[str] = []
    for raw in text.replace("\r\n", "\n").replace("\r", "\n").split("\n"):
        if not raw.strip():
            continue
        if raw.lstrip().startswith("#"):
            lines.append(raw.rstrip())
            continue
        key, sep, value = raw.partition("=")
        if not sep:
            raise SystemExit(f"manifest 行格式不合法：{raw!r}")
        lines.append(f"{key.strip():<21} = {value.strip()}")
    return "\n".join(lines) + "\n"


def normalize_manifest(text: str, app_tgz: bytes) -> str:
    text = _format_manifest(text)
    checksum = hashlib.md5(app_tgz).hexdigest()
    line = f"{'checksum':<21} = {checksum}"
    if re.search(r"(?m)^checksum\s*=.*$", text):
        text = re.sub(r"(?m)^checksum\s*=.*$", line, text, count=1)
    else:
        if text and not text.endswith("\n"):
            text += "\n"
        text += line + "\n"
    if not text.endswith("\n"):
        text += "\n"
    return text


def rewrite_fpk(path: Path) -> None:
    with tarfile.open(path, "r:gz") as outer:
        entries: list[tuple[tarfile.TarInfo, bytes | None]] = []
        for member in outer.getmembers():
            payload = outer.extractfile(member).read() if member.isfile() else None
            entries.append((member, payload))

    app_member = next((item for item in entries if _normalize_name(item[0].name) == "app.tgz"), None)
    if app_member is None:
        raise SystemExit(f"{path} 缺少 app.tgz")
    manifest_member = next((item for item in entries if _normalize_name(item[0].name) == "manifest"), None)
    if manifest_member is None:
        raise SystemExit(f"{path} 缺少 manifest")

    app_bytes = _normalize_app_tgz(app_member[1] or b"")
    manifest_text = (manifest_member[1] or b"").decode("utf-8-sig")
    manifest_bytes = normalize_manifest(manifest_text, app_bytes).encode("utf-8")

    def build(tar: tarfile.TarFile) -> None:
        for member, payload in entries:
            name = _normalize_name(member.name)
            if member.isdir():
                mode = 0o755
            elif name.startswith(EXECUTABLE_OUTER_PREFIXES):
                mode = 0o755
            else:
                mode = 0o644
            if name == "app.tgz":
                payload = app_bytes
            elif name == "manifest":
                payload = manifest_bytes
            elif name.startswith(EXECUTABLE_OUTER_PREFIXES) and payload is not None:
                # Windows 检出若把 shell 脚本转成 CRLF，shebang 会带 \r；打包时统一回 LF。
                payload = payload.replace(b"\r\n", b"\n")
            _copy_member(tar, member, mode=mode, data=payload)

    out = _tar_gz_bytes(build)
    path.write_bytes(out)
    print(f"[fix-fnos] normalized {path} ({len(out)} bytes)")


def _parse_manifest(text: str) -> dict[str, str]:
    fields: dict[str, str] = {}
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        key, sep, value = line.partition("=")
        if not sep:
            raise ValueError(f"manifest 行格式不合法：{raw!r}")
        fields[key.strip()] = value.strip()
    return fields


def _check_json_config(members: dict[str, tarfile.TarInfo], archive: tarfile.TarFile) -> list[str]:
    problems: list[str] = []
    for name in ("config/privilege", "config/resource"):
        try:
            data = json.loads(archive.extractfile(members[name]).read().decode("utf-8"))
        except Exception as exc:  # noqa: BLE001
            problems.append(f"{name} 不是合法 JSON：{exc}")
            continue
        if name == "config/privilege":
            if data.get("defaults", {}).get("run-as") != "package":
                problems.append("config/privilege defaults.run-as 应为 package")
            if data.get("username") != "zxstudy" or data.get("groupname") != "zxstudy":
                problems.append("config/privilege username/groupname 应为 zxstudy")
        elif data != {}:
            problems.append("config/resource 应为 {}")
    return problems


def _check_inner_app(app_bytes: bytes) -> list[str]:
    problems: list[str] = []
    with tarfile.open(fileobj=io.BytesIO(app_bytes), mode="r:gz") as inner:
        inner_members = {_normalize_name(m.name): m for m in inner.getmembers()}
        for name in REQUIRED_APP_FILES:
            if name not in inner_members:
                problems.append(f"app.tgz 缺少 {name}")
        for name, member in sorted(inner_members.items()):
            if member.isdir():
                if member.mode != 0o755:
                    problems.append(f"app.tgz/{name}/ mode={oct(member.mode)}（期望 0o755）")
            elif member.isfile():
                if member.mode != 0o644:
                    problems.append(f"app.tgz/{name} mode={oct(member.mode)}（期望 0o644）")
        if "ui/config" in inner_members:
            try:
                ui = json.loads(inner.extractfile(inner_members["ui/config"]).read().decode("utf-8"))
                entry = ui[".url"]["zxstudy.main"]
                expected = {
                    "type": "iframe",
                    "protocol": "",
                    "gatewayPrefix": "/app/zxstudy",
                    "gatewaySocket": "app.sock",
                    "url": "/app/zxstudy",
                    "allUsers": True,
                }
                for key, value in expected.items():
                    if entry.get(key) != value:
                        problems.append(f"app/ui/config zxstudy.main.{key}={entry.get(key)!r}（期望 {value!r}）")
            except Exception as exc:  # noqa: BLE001
                problems.append(f"app.tgz/ui/config 不合法：{exc}")
        if "package.json" in inner_members:
            try:
                pkg = json.loads(inner.extractfile(inner_members["package.json"]).read().decode("utf-8"))
                if pkg.get("name") != "zx-study":
                    problems.append("app.tgz/package.json name 应为 zx-study")
            except Exception as exc:  # noqa: BLE001
                problems.append(f"app.tgz/package.json 不合法：{exc}")
    return problems


def check_fpk(path: Path) -> list[str]:
    problems: list[str] = []
    with tarfile.open(path, "r:gz") as outer:
        members = {_normalize_name(m.name): m for m in outer.getmembers()}
        for name in REQUIRED_OUTER_FILES:
            if name not in members:
                problems.append(f"缺少 {name}")
        if "wizard" not in members or not members["wizard"].isdir():
            problems.append("缺少 wizard/ 目录")
        if problems:
            return problems
        for name, member in sorted(members.items()):
            if name == "wizard" or not name:
                pass
            if member.isdir():
                if member.mode != 0o755:
                    problems.append(f"{name}/ mode={oct(member.mode)}（期望 0o755）")
                continue
            if not member.isfile():
                continue
            if name.startswith(EXECUTABLE_OUTER_PREFIXES):
                if member.mode != 0o755:
                    problems.append(f"{name} mode={oct(member.mode)}（期望 0o755）")
                payload = outer.extractfile(member).read()
                if b"\r" in payload:
                    problems.append(f"{name} 含 CRLF")
                if not payload.startswith(b"#!/bin/bash\n"):
                    problems.append(f"{name} 缺少 #!/bin/bash 头")
            elif member.mode != 0o644:
                problems.append(f"{name} mode={oct(member.mode)}（期望 0o644）")

        manifest_raw = outer.extractfile(members["manifest"]).read()
        if b"\r" in manifest_raw:
            problems.append("manifest 含 CRLF")
        manifest_text = manifest_raw.decode("utf-8")
        fields = _parse_manifest(manifest_text)
        for key in REQUIRED_MANIFEST_KEYS:
            if not fields.get(key):
                problems.append(f"manifest 缺少字段 {key}")
        if fields.get("appname") != "zxstudy":
            problems.append(f"manifest appname={fields.get('appname')!r}（期望 zxstudy）")
        if fields.get("desktop_uidir") != "ui":
            problems.append("manifest desktop_uidir 应为 ui")
        if fields.get("install_dep_apps") != "nodejs_v22":
            problems.append("manifest install_dep_apps 应为 nodejs_v22")
        if "service_port" in fields:
            problems.append("统一网关应用不应声明 service_port")

        app_bytes = outer.extractfile(members["app.tgz"]).read()
        match = re.search(r"(?m)^checksum\s*=\s*(\S+)", manifest_text)
        actual = hashlib.md5(app_bytes).hexdigest()
        if match is None:
            problems.append("manifest 缺少 checksum")
        elif match.group(1) != actual:
            problems.append(f"manifest checksum={match.group(1)} 与 app.tgz md5={actual} 不一致")
        for line in manifest_text.splitlines():
            if line.strip() and not line.strip().startswith("#"):
                if not re.match(r"^[a-z_]+\s+= ", line):
                    problems.append(f"manifest 行未按 mys 风格对齐：{line!r}")

        problems.extend(_check_json_config(members, outer))
        problems.extend(_check_inner_app(app_bytes))
    return problems


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("fpk", type=Path)
    parser.add_argument("--check", action="store_true", help="只检查，不修改")
    args = parser.parse_args(argv)
    if not args.fpk.is_file():
        print(f"[fix-fnos] 找不到 {args.fpk}", file=sys.stderr)
        return 1
    if args.check:
        problems = check_fpk(args.fpk)
    else:
        rewrite_fpk(args.fpk)
        problems = check_fpk(args.fpk)
    if problems:
        for item in problems:
            print(f"[fix-fnos] {item}", file=sys.stderr)
        return 1
    print("[fix-fnos] check ok: cmd/* executable, manifest LF+checksum, app.tgz modes, gateway entry")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
