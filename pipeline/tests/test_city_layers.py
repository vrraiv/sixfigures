"""city_layers.affordable reads the HousingTO 2020-2030 columns (including fractional
pro-rated block counts) and stops if the City renames or drops a column.

    python -m unittest discover -s pipeline/tests
"""
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import city_layers  # noqa: E402


class AffordablePipeline(unittest.TestCase):
    def setUp(self):
        self.dir = Path(self.enterContext(tempfile.TemporaryDirectory()))

    def test_parses_housing_to_columns_and_fractional_counts(self):
        csv_path = self.dir / "toronto_affordable_pipeline_4326.csv"
        pd.DataFrame([
            {
                "Project ID": "P0118",
                "Address": "1111 / 1117 Danforth Ave",
                "Development Status": " Started Construction ",
                "Net New Affordable Homes Approved Since 2020": 13.2,
                "Rent-Controlled Market Homes Approved Since 2020": 0,
                "RGI Homes Approved Since 2020": 26.8,
                "Supportive Homes Approved Since 2020": 0.0,
                "Affordable Homes Approved Prior to 2020": None,
                "geometry": json.dumps({"type": "MultiPoint", "coordinates": [[-79.33, 43.68]]}),
            },
            {
                "Project ID": "P0055",
                "Address": "80 Dale Avenue",
                "Development Status": "Approved OPAs and Zoning By-Law Amendments",
                "Net New Affordable Homes Approved Since 2020": 0.0,
                "Rent-Controlled Market Homes Approved Since 2020": 198,
                "RGI Homes Approved Since 2020": 0.0,
                "Supportive Homes Approved Since 2020": 0.0,
                "Affordable Homes Approved Prior to 2020": 87.0,
                "geometry": json.dumps({"type": "MultiPoint", "coordinates": [[-79.20, 43.75]]}),
            },
        ]).to_csv(csv_path, index=False)

        def fake_in_toronto(pts):
            out = pts.copy()
            out["DAUID"] = ["35200001", "35200002"]
            out["nbhd_id"] = [66, 140]
            return out

        with mock.patch.object(city_layers, "in_toronto", side_effect=fake_in_toronto):
            aff, detail = city_layers.affordable(csv_path)

        self.assertEqual(len(detail), 2)
        p118 = aff[aff.nbhd_id == 66].iloc[0]
        self.assertEqual(p118.status, "Started Construction")
        self.assertAlmostEqual(p118.affordable, 13.2)
        self.assertAlmostEqual(p118.rgi, 26.8)
        p055 = aff[aff.nbhd_id == 140].iloc[0]
        self.assertEqual(p055.affordable, 0.0)
        self.assertEqual(p055.market_rent_controlled, 198.0)

    def test_stops_when_layout_changes(self):
        csv_path = self.dir / "toronto_affordable_pipeline_4326.csv"
        pd.DataFrame([{"Project ID": "P1", "Status": "Occupied"}]).to_csv(csv_path, index=False)
        with self.assertRaises(SystemExit) as stop:
            city_layers.affordable(csv_path)
        self.assertIn("missing columns", str(stop.exception))


if __name__ == "__main__":
    unittest.main()
