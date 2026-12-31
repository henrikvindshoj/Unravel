import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import simply


class Deployment(unittest.TestCase):
    def test_isolation(self):
        for stage, folder in simply.SITES.items():
            self.assertEqual(simply.destination(stage, "/" + folder + "/"),
                             ("/" + folder, f"https://{folder}.vindshoej.dk/"))
        for path in ("/", "/unravel", "/test-unravel/..", "/git-note", None):
            with self.assertRaises(ValueError):
                simply.destination("TEST", path)

    def test_artifact(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for name in simply.REQUIRED:
                (root / name).write_bytes(b"app")
            with self.assertRaises(ValueError):
                simply.build(root)
            (root / "assets").mkdir()
            (root / "assets/app.js").write_bytes(b"app")
            self.assertEqual(list(simply.build(root))[-2:], ["vanilla.html", "index.html"])
            for name in (".env", "assets/app.php"):
                (root / name).touch()
                with self.assertRaises(ValueError):
                    simply.build(root)
                (root / name).unlink()
            (root / "assets/link.js").symlink_to(root / "index.html")
            with self.assertRaises(ValueError):
                simply.build(root)

    @patch("simply.check")
    def test_wrong_mapping(self, check):
        ftp = Mock()
        check.side_effect = ValueError()
        with self.assertRaises(ValueError):
            simply.publish(ftp, "/test-unravel", "https://example.test/", {"index.html": b"x"})
        ftp.delete.assert_called_once()
        ftp.rename.assert_not_called()
        self.assertEqual(ftp.storbinary.call_count, 1)

    @patch("simply.check")
    def test_failed_staging(self, check):
        ftp = Mock()
        ftp.storbinary.side_effect = [None, None, OSError()]
        with self.assertRaises(OSError):
            simply.publish(ftp, "/unravel", "https://example.test/",
                           {"assets/app.js": b"x", "index.html": b"y"})
        ftp.rename.assert_not_called()
        self.assertEqual(ftp.delete.call_count, 3)
