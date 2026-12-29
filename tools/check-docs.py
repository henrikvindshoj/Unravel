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
