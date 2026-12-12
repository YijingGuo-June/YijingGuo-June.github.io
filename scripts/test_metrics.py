"""Offline regression tests. Run with python3 -B -m unittest discover -s scripts."""
import json
import unittest
from unittest.mock import patch

import update_metrics as metrics


def article(title, identifier, citations):
    return f"""
    <tr><td><a class="gsc_a_at" href="/citations?user={metrics.PROFILE}&amp;citation_for_view={identifier}">
    {title}</a></td><td>{citations}</td></tr>"""


TOTAL = """
<tr><td><a class="gsc_rsb_f gs_ibl">Citations</a></td>
<td class="gsc_rsb_std">1,234</td><td class="gsc_rsb_std">987</td></tr>"""
CITED = '<a class="gsc_a_ac gs_ibl" href="/scholar?hl=en&amp;cites=11111111111111111111">27</a>'
ZERO = '<a class="gsc_a_ac gs_ibl" href=""></a>'
ID = metrics.PROFILE + ":abc-123"
PANO = article(metrics.TITLES["panovggt"].lower(), ID, CITED)


class MetricsTests(unittest.TestCase):
    def test_total_title_match_and_integer_precision(self):
        total, papers = metrics.parse_scholar(TOTAL + PANO, {})
        self.assertEqual(total, 1234)
        self.assertEqual(papers["panovggt"], {
            "citations": 27, "scholarId": ID, "citedBy": "11111111111111111111"
        })

    def test_stable_id_and_confirmed_zero(self):
        previous = {"pvgt": {"scholarId": ID}}
        _, papers = metrics.parse_scholar(TOTAL + article("Updated title", ID, ZERO), previous)
        self.assertEqual(papers["pvgt"], {"citations": 0, "scholarId": ID})

    def test_do_not_infer_zero_or_match_another_profile(self):
        for invalid in ["Captcha", TOTAL, PANO, TOTAL + PANO.replace(ID, "SomeoneElse:abc"),
                        TOTAL + PANO.replace(">27<", "><"), TOTAL + PANO.replace(CITED, "")]:
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                metrics.parse_scholar(invalid, {})

    def test_one_source_blocked_other_updates(self):
        data = {"scholar": {"citations": 77}, "papers": {
            "pvgt": {"repo": metrics.REPOS["pvgt"], "stars": 8, "starsUpdated": "old"}
        }}
        def stars(repo):
            if repo == metrics.REPOS["pvgt"]:
                raise ValueError
            return 0 if repo == metrics.REPOS["panovggt"] else 12

        with patch.object(metrics, "download", side_effect=OSError), \
                patch.object(metrics, "fetch_stars", side_effect=stars), patch("builtins.print"):
            self.assertTrue(metrics.refresh(data, "today"))
        self.assertEqual(data["scholar"], {"citations": 77})
        self.assertEqual(data["papers"]["pvgt"]["starsUpdated"], "old")
        self.assertEqual(data["papers"]["panovggt"]["stars"], 0)
        self.assertEqual(data["papers"]["stateweaver"]["stars"], 12)

    def test_partial_profile_keeps_other_papers_and_dates(self):
        cached = {"citations": 19, "scholarUpdated": "old"}
        data = {"scholar": {}, "papers": {"aerialgo": cached.copy()}}
        with patch.object(metrics, "download", return_value=TOTAL + PANO), \
                patch.object(metrics, "fetch_stars", side_effect=OSError), patch("builtins.print"):
            self.assertTrue(metrics.refresh(data, "today"))
        self.assertEqual(data["papers"]["aerialgo"], cached)
        self.assertEqual(data["papers"]["panovggt"]["scholarUpdated"], "today")
        self.assertNotIn("stars", data["papers"]["panovggt"])

    def test_all_failed_preserves_snapshot(self):
        data = json.loads(metrics.SNAPSHOT.read_text())
        original = json.dumps(data)
        with patch.object(metrics, "download", side_effect=OSError), patch("builtins.print"):
            self.assertFalse(metrics.refresh(data, "today"))
        self.assertEqual(json.dumps(data), original)

    def test_invalid_repository_or_count(self):
        repo = metrics.REPOS["pvgt"]
        for name, stars in [(repo, True), (repo, -1), (repo, None), ("other/project", 999)]:
            result = json.dumps({"full_name": name, "stargazers_count": stars})
            with patch.object(metrics, "download", return_value=result), self.assertRaises(ValueError):
                metrics.fetch_stars(repo)
