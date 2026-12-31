"""Check repository documentation links and parse the JSON contracts offline."""
import json
import re
from pathlib import Path

for root in ["schemas", "configurations"]:
    for file in Path(root).glob("*.json"):
        json.loads(file.read_text())

for file in [*Path(".").glob("*.md"), *Path("docs").rglob("*.md")]:
    for link in re.findall(r"\]\(([^)#]+)", file.read_text()):
        if "://" not in link and not (file.parent / link).exists():
            raise SystemExit(f"{file}: missing {link}")

# Keep the v0.1 review complete without depending on a live GitHub connection.
spec = Path("docs/PRODUCT_SPECIFICATION.md").read_text()
report = Path("docs/RELEASE-0.1.0.md").read_text()
requirements = re.findall(r"^- ([A-Z]-\d+)\.", spec, re.M)
rows = re.findall(r"^\| ([A-Z]-\d+) \| ([^|]+) \| (.+) \|$", report, re.M)
if not requirements or sorted(requirements) != sorted(key for key, _, _ in rows):
    raise SystemExit("Release matrix must cover each v0.1 requirement once")

issues = set()
for key, references, evidence in rows:
    for pair in references.split(", "):
        match = re.fullmatch(
            r"\[#(\d+)\]\(https://github\.com/henrikvindshoj/Unravel/issues/\1\)"
            r" → \[#(\d+)\]\(https://github\.com/henrikvindshoj/Unravel/pull/\2\)",
            pair,
        )
        if not match or "../tests/" not in evidence:
            raise SystemExit(f"{key} needs an issue, merged PR and test reference")
        issues.add(int(match[1]))
if issues != set(range(1, 54)):
    raise SystemExit("Release matrix must reference implementation issues 1 through 53")
