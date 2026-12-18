"""The code column of the City's boundary files (places.area_code). On December 17, 2026 the
City dropped AREA_SHORT_CODE from its 158-neighbourhood file and kept AREA_LONG_CODE, which
had always held the same values; the ward file still has both.

    python -m unittest discover -s pipeline/tests
"""
import sys
import unittest
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from places import area_code  # noqa: E402


class AreaCode(unittest.TestCase):
    def test_reads_the_long_code_when_the_short_code_is_gone(self):
        g = pd.DataFrame({"AREA_LONG_CODE": ["174", "001"], "AREA_NAME": ["South Eglinton-Davisville", "West Humber-Clairville"]})
        self.assertEqual(area_code(g).tolist(), ["174", "001"])
        self.assertEqual(area_code(g).astype(int).tolist(), [174, 1])

    def test_reads_the_short_code_when_both_agree(self):
        g = pd.DataFrame({"AREA_SHORT_CODE": ["07", "12"], "AREA_LONG_CODE": ["07", "12"]})
        self.assertEqual(area_code(g).tolist(), ["07", "12"])

    def test_stops_when_the_two_codes_differ(self):
        g = pd.DataFrame({"AREA_SHORT_CODE": ["07", "12"], "AREA_LONG_CODE": ["07", "0712"]})
        with self.assertRaises(SystemExit):
            area_code(g)

    def test_stops_when_neither_code_is_there(self):
        with self.assertRaises(SystemExit):
            area_code(pd.DataFrame({"AREA_ID": [2502366], "AREA_NAME": ["South Eglinton-Davisville"]}))


if __name__ == "__main__":
    unittest.main()
