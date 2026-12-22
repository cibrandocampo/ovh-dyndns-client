"""Swagger UI, ReDoc and the OpenAPI schema are only served with `ENABLE_API_DOCS=1`."""

import os
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from api.main import create_app

DOCS_PATHS = ("/docs", "/redoc", "/openapi.json", "/docs/oauth2-redirect")


def _client(enable_api_docs=None):
    """Build an app with `ENABLE_API_DOCS` set to the given value, or unset.

    The variable is cleared first: the dev container sets it to `1`.
    """
    with patch.dict(os.environ):
        os.environ.pop("ENABLE_API_DOCS", None)
        if enable_api_docs is not None:
            os.environ["ENABLE_API_DOCS"] = enable_api_docs
        return TestClient(create_app())


class TestApiDocs(unittest.TestCase):
    def test_docs_are_not_served_by_default(self):
        client = _client()
        for path in DOCS_PATHS:
            with self.subTest(path=path):
                self.assertEqual(client.get(path).status_code, 404)

    def test_docs_are_served_when_enabled(self):
        client = _client("1")
        for path in DOCS_PATHS:
            with self.subTest(path=path):
                self.assertEqual(client.get(path).status_code, 200)

    def test_only_the_literal_1_enables_the_docs(self):
        """Matches `DISABLE_SCHEDULER`: other truthy strings do not count."""
        client = _client("true")
        self.assertEqual(client.get("/openapi.json").status_code, 404)


if __name__ == "__main__":
    unittest.main()
