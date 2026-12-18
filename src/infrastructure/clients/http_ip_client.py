import os

import requests
from pydantic import IPvAnyAddress

from application.ports import IpProvider
from infrastructure.logger import Logger

HTTP_TIMEOUT = (5, 10)  # (connect, read) seconds

PROVIDER_URLS = {
    "ipify": "https://api.ipify.org",
    "ifconfig_me": "https://ifconfig.me/ip",
    "icanhazip": "https://icanhazip.com",
    "ipinfo": "https://ipinfo.io/ip",
    "checkip": "https://checkip.amazonaws.com",
    "ipify_v6": "https://api6.ipify.org",
    "icanhazip_v6": "https://ipv6.icanhazip.com",
}

DEFAULT_PROVIDER = "ipify"

USER_AGENT = "ovh-dyndns-client"


class HttpIpProvider(IpProvider):
    """Retrieve the current public IP from a plain-text HTTP endpoint.

    All supported providers answer a GET request with the caller's public IP
    as plain text. The IP family (IPv4/IPv6) is determined by the endpoint.
    """

    def __init__(self, url: str, name: str):
        self.url = url
        self.name = name
        self.logger = Logger().get_logger()

    def get_public_ip(self) -> IPvAnyAddress:
        """Fetch and validate the current public IP address.

        Raises:
            RuntimeError: If the IP could not be retrieved or is invalid.
        """
        try:
            response = requests.get(
                self.url,
                timeout=HTTP_TIMEOUT,
                headers={"User-Agent": USER_AGENT},
            )
            response.raise_for_status()
            ip = IPvAnyAddress(response.text.strip())
            self.logger.info(f"Retrieved public IP: {ip} from {self.name}")
            return ip
        except (requests.RequestException, ValueError) as e:
            self.logger.error(f"Failed to retrieve public IP from {self.name}: {e}")
            raise RuntimeError(f"Unable to fetch IP from {self.name}") from e


def create_ip_provider() -> IpProvider:
    """Build the provider selected by the ``IP_PROVIDER`` environment variable."""
    name = (os.getenv("IP_PROVIDER") or DEFAULT_PROVIDER).strip().lower()
    try:
        url = PROVIDER_URLS[name]
    except KeyError:
        valid = ", ".join(sorted(PROVIDER_URLS))
        raise ValueError(f"Unknown IP_PROVIDER {name!r}. Valid values: {valid}") from None
    return HttpIpProvider(url=url, name=name)
