import os
import unittest
from unittest.mock import MagicMock, patch

import requests

from infrastructure.clients.http_ip_client import (
    DEFAULT_PROVIDER,
    HTTP_TIMEOUT,
    PROVIDER_URLS,
    USER_AGENT,
    HttpIpProvider,
    create_ip_provider,
)


class TestHttpIpProvider(unittest.TestCase):
    """Unit tests for ``HttpIpProvider.get_public_ip``."""

    @patch("infrastructure.clients.http_ip_client.requests.get")
    @patch("infrastructure.clients.http_ip_client.Logger.get_logger")
    def test_get_public_ip_success(self, mock_get_logger, mock_get):
        """Successful retrieval returns the parsed IP and is logged."""
        mock_response = MagicMock(text="192.0.2.1")
        mock_response.raise_for_status = MagicMock()
        mock_get.return_value = mock_response

        client = HttpIpProvider(url="https://example.test/ip", name="example")
        result = client.get_public_ip()

        self.assertEqual(str(result), "192.0.2.1")
        mock_get.assert_called_once_with(
            "https://example.test/ip",
            timeout=HTTP_TIMEOUT,
            headers={"User-Agent": USER_AGENT},
        )
        mock_get_logger.return_value.info.assert_called_with("Retrieved public IP: 192.0.2.1 from example")

    @patch("infrastructure.clients.http_ip_client.requests.get")
    @patch("infrastructure.clients.http_ip_client.Logger.get_logger")
    def test_get_public_ip_strips_whitespace(self, mock_get_logger, mock_get):
        """Trailing whitespace from the upstream response must not break IP parsing."""
        mock_response = MagicMock(text="10.0.0.1\n")
        mock_response.raise_for_status = MagicMock()
        mock_get.return_value = mock_response

        client = HttpIpProvider(url="https://example.test/ip", name="example")
        result = client.get_public_ip()
        self.assertEqual(str(result), "10.0.0.1")

    @patch("infrastructure.clients.http_ip_client.requests.get")
    @patch("infrastructure.clients.http_ip_client.Logger.get_logger")
    def test_get_public_ip_accepts_ipv6(self, mock_get_logger, mock_get):
        """An IPv6 response is parsed and returned as-is."""
        mock_response = MagicMock(text="2001:db8::1\n")
        mock_response.raise_for_status = MagicMock()
        mock_get.return_value = mock_response

        client = HttpIpProvider(url="https://example.test/ip", name="example")
        result = client.get_public_ip()
        self.assertEqual(str(result), "2001:db8::1")

    @patch("infrastructure.clients.http_ip_client.requests.get")
    @patch("infrastructure.clients.http_ip_client.Logger.get_logger")
    def test_get_public_ip_raises_on_request_exception(self, mock_get_logger, mock_get):
        """Network errors from ``requests`` are wrapped in ``RuntimeError``."""
        mock_get.side_effect = requests.RequestException("Network error")

        client = HttpIpProvider(url="https://example.test/ip", name="example")
        with self.assertRaises(RuntimeError):
            client.get_public_ip()
        mock_get_logger.return_value.error.assert_called_with(
            "Failed to retrieve public IP from example: Network error"
        )

    @patch("infrastructure.clients.http_ip_client.requests.get")
    @patch("infrastructure.clients.http_ip_client.Logger.get_logger")
    def test_get_public_ip_raises_on_timeout(self, mock_get_logger, mock_get):
        """A read timeout must bubble up as a RuntimeError, not freeze the scheduler."""
        mock_get.side_effect = requests.Timeout("read timed out")

        client = HttpIpProvider(url="https://example.test/ip", name="example")
        with self.assertRaises(RuntimeError):
            client.get_public_ip()

    @patch("infrastructure.clients.http_ip_client.requests.get")
    @patch("infrastructure.clients.http_ip_client.Logger.get_logger")
    def test_get_public_ip_raises_on_invalid_ip(self, mock_get_logger, mock_get):
        """Non-IP responses (HTML error page, garbage) are also handled cleanly."""
        mock_response = MagicMock(text="not-an-ip")
        mock_response.raise_for_status = MagicMock()
        mock_get.return_value = mock_response

        client = HttpIpProvider(url="https://example.test/ip", name="example")
        with self.assertRaises(RuntimeError):
            client.get_public_ip()


class TestCreateIpProvider(unittest.TestCase):
    """Unit tests for environment-based provider selection."""

    @patch("infrastructure.clients.http_ip_client.Logger.get_logger")
    def test_default_provider_when_unset(self, mock_get_logger):
        """Without IP_PROVIDER the historical ipify endpoint is used."""
        with patch.dict(os.environ, {}, clear=False):
            os.environ.pop("IP_PROVIDER", None)
            provider = create_ip_provider()
        self.assertIsInstance(provider, HttpIpProvider)
        self.assertEqual(provider.name, DEFAULT_PROVIDER)
        self.assertEqual(provider.url, PROVIDER_URLS[DEFAULT_PROVIDER])

    @patch("infrastructure.clients.http_ip_client.Logger.get_logger")
    def test_default_provider_when_empty(self, mock_get_logger):
        """An empty variable is treated as unset."""
        with patch.dict(os.environ, {"IP_PROVIDER": ""}):
            provider = create_ip_provider()
        self.assertEqual(provider.name, DEFAULT_PROVIDER)
        self.assertEqual(provider.url, PROVIDER_URLS[DEFAULT_PROVIDER])

    @patch("infrastructure.clients.http_ip_client.Logger.get_logger")
    def test_each_configured_provider_resolves_to_its_url(self, mock_get_logger):
        """Every name in the registry builds a provider pointing at its URL."""
        for name, url in PROVIDER_URLS.items():
            with self.subTest(provider=name):
                with patch.dict(os.environ, {"IP_PROVIDER": name}):
                    provider = create_ip_provider()
                self.assertIsInstance(provider, HttpIpProvider)
                self.assertEqual(provider.name, name)
                self.assertEqual(provider.url, url)

    @patch("infrastructure.clients.http_ip_client.Logger.get_logger")
    def test_provider_name_is_normalized(self, mock_get_logger):
        """Case and surrounding whitespace in the env value are ignored."""
        with patch.dict(os.environ, {"IP_PROVIDER": "  IfConfig_Me  "}):
            provider = create_ip_provider()
        self.assertEqual(provider.name, "ifconfig_me")
        self.assertEqual(provider.url, PROVIDER_URLS["ifconfig_me"])

    def test_ipv6_providers_point_to_ipv6_only_endpoints(self):
        """The IPv6 provider names map to IPv6-only endpoints."""
        self.assertEqual(PROVIDER_URLS["ipify_v6"], "https://api6.ipify.org")
        self.assertEqual(PROVIDER_URLS["icanhazip_v6"], "https://ipv6.icanhazip.com")

    @patch("infrastructure.clients.http_ip_client.Logger.get_logger")
    def test_unknown_provider_raises(self, mock_get_logger):
        """A typo fails fast at startup and lists the valid values."""
        with patch.dict(os.environ, {"IP_PROVIDER": "does-not-exist"}):
            with self.assertRaises(ValueError) as ctx:
                create_ip_provider()
        self.assertIn("does-not-exist", str(ctx.exception))
        for name in PROVIDER_URLS:
            self.assertIn(name, str(ctx.exception))


if __name__ == "__main__":
    unittest.main()
