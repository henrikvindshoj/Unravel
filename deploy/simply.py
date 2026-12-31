"""Publish the tested Unravel static artifact to a dedicated Simply site."""
import ftplib
import io
import os
from pathlib import Path
import re
import ssl
import sys
import urllib.request
from urllib.error import HTTPError
from uuid import uuid4

SITES = {"TEST": "test-unravel", "PROD": "unravel"}
ROOT = Path("apps/web/dist")
REQUIRED = {"index.html", "vanilla.html", "LICENSE.txt", "icon-licenses.txt",
            "third-party-licenses.md"}


def destination(stage, directory):
    name = SITES.get(stage)
    if not name or directory not in ("/" + name, "/" + name + "/"):
        raise ValueError("Invalid environment or directory")
    return "/" + name, f"https://{name}.vindshoej.dk/"


def build(root):
    files = {}
    if root.is_symlink():
        raise ValueError("Invalid root")
    for item in root.rglob("*"):
        key = item.relative_to(root).as_posix()
        if item.is_symlink():
            raise ValueError("Symlink in build")
        if key == "assets" and item.is_dir():
            continue
        if key not in REQUIRED and not re.fullmatch(r"assets/[\w-]+\.(js|css|html)", key):
            raise ValueError("Unexpected build entry")
        files[key] = item.read_bytes()
    if not REQUIRED.issubset(files) or not all(files.values()) or not any(
            key.endswith(".js") for key in files):
        raise ValueError("Incomplete artifact")
    return dict(sorted(files.items(), key=lambda pair: (
        pair[0] == "index.html", pair[0] == "vanilla.html", pair[0])))


class Direct(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def preflight(site):
    try:
        with urllib.request.build_opener(Direct()).open(
                site.replace("https:", "http:"), timeout=20):
            pass
    except HTTPError as error:
        if error.code in (301, 302, 307, 308) and error.headers.get("Location") == site:
            return
        raise
    raise ValueError("Enable forced HTTPS")


def check(url, expected, mime=None):
    req = urllib.request.Request(url, headers={"Cache-Control": "no-cache"})
    with urllib.request.build_opener(Direct()).open(req, timeout=30) as response:
        if response.status != 200 or response.read(len(expected) + 1) != expected:
            raise ValueError("Unexpected public content")
        if mime and response.headers.get_content_type() not in mime:
            raise ValueError("Unexpected public content type")


def verify(site, files):
    types = {".js": {"text/javascript", "application/javascript"},
             ".css": {"text/css"}, ".html": {"text/html"}}
    for key, data in files.items():
        check(site + key, data, types.get(Path(key).suffix))
    check(site, files["index.html"], types[".html"])
    check(site + "?banking", files["index.html"], types[".html"])


def publish(ftp, directory, site, files):
    ftp.cwd(directory)
    nonce = uuid4().hex
    probe = "unravel-" + nonce + ".txt"
    proof = uuid4().bytes.hex().encode()
    ftp.storbinary("STOR " + probe, io.BytesIO(proof))
    try:
        check(site + probe, proof)
    finally:
        ftp.delete(probe)
    try:
        ftp.mkd("assets")
    except ftplib.error_perm:
        ftp.cwd(directory + "/assets")
        ftp.cwd(directory)
    staged = {}
    try:
        for i, (name, data) in enumerate(files.items()):
            temp = f"unravel-{nonce}-{i}.tmp"
            staged[name] = temp
            ftp.storbinary("STOR " + temp, io.BytesIO(data))
        for name in files:
            ftp.rename(staged[name], name)
            del staged[name]
    finally:
        for temp in staged.values():
            try:
                ftp.delete(temp)
            except ftplib.all_errors:
                pass


def main():
    files = build(ROOT)
    if sys.argv[1:] == ["--check"]:
        return
    if sys.argv[1:]:
        raise ValueError("Unknown arguments")
    stage = os.environ["UNRAVEL_TARGET"]
    directory, site = destination(stage, os.environ["SIMPLY_REMOTE_DIR"])
    print("Checking HTTPS redirect and certificate for", site, flush=True)
    preflight(site)
    # Require a working site or placeholder before opening FTPS.
    with urllib.request.build_opener(Direct()).open(
            urllib.request.Request(site, method="HEAD"), timeout=30):
        pass
    if stage == "PROD":
        print("Checking TEST still serves this exact build", flush=True)
        verify(destination("TEST", "/test-unravel")[1], files)
    user, password = os.environ["SIMPLY_FTP_USERNAME"], os.environ["SIMPLY_FTP_PASSWORD"]
    if not user or not password:
        raise ValueError("Missing environment secrets")
    print("Checking folder mapping and publishing over FTPS", flush=True)
    with ftplib.FTP_TLS(context=ssl.create_default_context(), timeout=30) as ftp:
        ftp.connect("ftp.simply.com", 21)
        ftp.login(user, password)
        ftp.prot_p()
        publish(ftp, directory, site, files)
    print("Verifying all public files", flush=True)
    verify(site, files)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        # Server responses may include account information.
        sys.exit(f"Deployment failed ({type(error).__name__}). See docs/SIMPLY.md.")
