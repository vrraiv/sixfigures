"""city_layers.affordable reads the HousingTO 2020-2030 columns (where 17 projects split a
whole total between affordable and RGI by a share), rounds per neighbourhood and status,
records excluded columns in detail, and stops if a column is missing or non-numeric.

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


def sample_rows():
    return [
        {
            "Project ID": "P0118",
            "Address": "1111 / 1117 Danforth Ave",
            "Development Status": " Started Construction ",
            "Net New Affordable Homes Approved Since 2020": 13.2,
            "Rent-Controlled Market Homes Approved Since 2020": 0,
            "RGI Homes Approved Since 2020": 26.8,
            "Supportive Homes Approved Since 2020": 0.0,
            "Affordable Homes Approved Prior to 2020": None,
            "Market Rental Homes Under Purpose-Built Rental Program": None,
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
            "Market Rental Homes Under Purpose-Built Rental Program": 157.0,
            "geometry": json.dumps({"type": "MultiPoint", "coordinates": [[-79.20, 43.75]]}),
        },
    ]


def fake_in_toronto(pts):
    out = pts.copy()
    out["DAUID"] = [f"3520000{i + 1}" for i in range(len(pts))]
    out["nbhd_id"] = [66, 140][:len(pts)]
    return out


class AffordablePipeline(unittest.TestCase):
    def setUp(self):
        self.dir = Path(self.enterContext(tempfile.TemporaryDirectory()))

    def test_parses_housing_to_columns_rounds_rows_and_excludes_other_columns(self):
        csv_path = self.dir / "toronto_affordable_pipeline_4326.csv"
        pd.DataFrame(sample_rows()).to_csv(csv_path, index=False)

        with mock.patch.object(city_layers, "in_toronto", side_effect=fake_in_toronto):
            aff, detail = city_layers.affordable(csv_path)

        self.assertEqual(len(detail), 2)
        p118 = aff[aff.nbhd_id == 66].iloc[0]
        self.assertEqual(p118.status, "Started Construction")
        self.assertEqual(int(p118.affordable), 13)
        self.assertEqual(int(p118.rgi), 27)
        self.assertEqual(int(p118.affordable + p118.rgi), 40)

        p055 = aff[aff.nbhd_id == 140].iloc[0]
        # Prior-to-2020 (87) and Purpose-Built Rental market (157) stay out of `aff`, but are kept in `detail`.
        self.assertEqual(int(p055.affordable), 0)
        self.assertEqual(int(p055.market_rent_controlled), 198)
        self.assertEqual(round(float(detail.prior_2020_affordable.sum())), 87)
        self.assertEqual(round(float(detail.purpose_built_market.sum())), 157)

    def test_succeeds_when_optional_left_out_column_is_dropped(self):
        csv_path = self.dir / "toronto_affordable_pipeline_4326.csv"
        rows = sample_rows()
        for r in rows:
            del r["Market Rental Homes Under Purpose-Built Rental Program"]
        pd.DataFrame(rows).to_csv(csv_path, index=False)
        with mock.patch.object(city_layers, "in_toronto", side_effect=fake_in_toronto):
            aff, detail = city_layers.affordable(csv_path)
        self.assertEqual(len(detail), 2)
        self.assertNotIn("purpose_built_market", detail.columns)
        self.assertEqual(round(float(detail.prior_2020_affordable.sum())), 87)

    def test_stops_on_non_numeric_cell(self):
        csv_path = self.dir / "toronto_affordable_pipeline_4326.csv"
        rows = sample_rows()
        rows[0]["Net New Affordable Homes Approved Since 2020"] = "TBD"
        pd.DataFrame(rows).to_csv(csv_path, index=False)
        with mock.patch.object(city_layers, "in_toronto", side_effect=fake_in_toronto):
            with self.assertRaises(SystemExit) as stop:
                city_layers.affordable(csv_path)
        self.assertIn("non-numeric values", str(stop.exception))

    def test_stops_when_layout_changes(self):
        csv_path = self.dir / "toronto_affordable_pipeline_4326.csv"
        pd.DataFrame([{"Project ID": "P1", "Status": "Occupied"}]).to_csv(csv_path, index=False)
        with self.assertRaises(SystemExit) as stop:
            city_layers.affordable(csv_path)
        self.assertIn("missing columns", str(stop.exception))


if __name__ == "__main__":
    unittest.main()
