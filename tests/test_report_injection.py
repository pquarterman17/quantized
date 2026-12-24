"""Names and notes in an exported report are text: no element or handler of
theirs reaches the HTML page, a figure's inline SVG included."""

from __future__ import annotations

from html.parser import HTMLParser

from fastapi.testclient import TestClient

from quantized.app import create_app

HOSTILE = "</title></svg>--><script>x()</script><img src=x onerror=x()>\"'& --!> <!--"


class _Tags(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.tags: set[str] = set()
        self.attrs: set[str] = set()
        self.urls: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.tags.add(tag)
        for name, value in attrs:
            self.attrs.add(name)
            if name in ("href", "src", "xlink:href"):
                self.urls.append(value or "")


def test_a_hostile_report_exports_as_inert_html() -> None:
    report = {
        "schema_version": 1,
        "title": HOSTILE,
        "source_refs": [{"id": "a", "name": HOSTILE}],
        "sections": [
            {
                "title": HOSTILE,
                "blocks": [
                    {"type": "text", "text": HOSTILE},
                    {"type": "table", "columns": [HOSTILE], "rows": [[HOSTILE]]},
                    {
                        "type": "figure",
                        "name": HOSTILE,
                        "caption": HOSTILE,
                        "spec": {
                            "dataset": {
                                "time": [0, 1],
                                "values": [[1], [2]],
                                "labels": [HOSTILE],
                                "units": [HOSTILE],
                                "metadata": {},
                            },
                            "fmt": "svg",
                            "title": HOSTILE,
                            "x_label": HOSTILE,
                        },
                    },
                ],
            }
        ],
    }
    res = TestClient(create_app()).post(
        "/api/report/export", json={"report": report, "format": "html"}
    )
    assert res.status_code == 200, res.text
    assert "X-Report-Warnings" not in res.headers  # the figure really is inlined
    assert "sandbox" in res.headers["content-security-policy"]
    page = _Tags()
    page.feed(res.text)
    assert "svg" in page.tags
    assert not page.tags & {"script", "iframe", "object", "embed", "foreignobject", "a", "img"}
    assert not {a for a in page.attrs if a.startswith("on")}
    assert all(u.startswith(("#", "data:image/")) for u in page.urls), page.urls
    assert "<script" not in res.text
    assert "default-src 'none'" in res.text
