"""Encrypted phone pairing over a private IPv4 network."""

import base64
import ipaddress
import json
import secrets
import socket
import threading
import time

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM


def private_address(value=None):
    if not value:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as route:
            route.connect(("192.0.2.1", 9))
            value = route.getsockname()[0]
    address = ipaddress.IPv4Address(value)
    if not any(address in ipaddress.IPv4Network(network)
               for network in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")):
        raise ValueError("Connect the computer to a private Wi-Fi or Ethernet network first.")
    return str(address)


class WirelessPairing:
    def __init__(self):
        self.key = secrets.token_bytes(32)
        self.cipher = AESGCM(self.key)
        self.expires = time.monotonic() + 120
        self.phone = None
        self.recent = {}
        self.lock = threading.Lock()

    def code(self, ip, port):
        return f"omi-pair:1:{ip}:{port}:{self.key.hex()}"

    def open_request(self, body):
        try:
            packet = base64.b64decode(body["packet"], validate=True)
            nonce = packet[:12]
            payload = json.loads(self.cipher.decrypt(nonce, packet[12:], b"omi/request/1"))
            phone, sent, route, data = (payload[key] for key in ("phone", "time", "route", "data"))
        except (AttributeError, InvalidTag, KeyError, TypeError, ValueError):
            raise PermissionError("Wireless request could not be verified.") from None
        if not (isinstance(phone, str) and phone.isascii() and len(phone) == 32 and type(sent) is int
                and isinstance(route, str) and (data is None or isinstance(data, dict))):
            raise PermissionError("Wireless request could not be verified.")
        now = int(time.time())
        if abs(now - sent) > 90:
            raise PermissionError("Check the date and time on both devices.")
        with self.lock:
            self.recent = {seen: expiry for seen, expiry in self.recent.items() if expiry >= now}
            if nonce in self.recent:
                raise PermissionError("Duplicate wireless request.")
            if len(self.recent) >= 4000:
                raise PermissionError("Too many wireless requests. Try again shortly.")
            if self.phone is None:
                if time.monotonic() >= self.expires or route != "/api/status" or data is not None:
                    raise PermissionError("Generate a new pairing code on the computer.")
                self.phone = phone
            if not secrets.compare_digest(self.phone, phone):
                raise PermissionError("This pairing code has already been used.")
            self.recent[nonce] = sent + 90
        return route, data, nonce

    def seal_reply(self, nonce, status, result):
        iv = secrets.token_bytes(12)
        payload = json.dumps({"status": status, "result": result}, ensure_ascii=False).encode()
        return {"packet": base64.b64encode(iv + self.cipher.encrypt(iv, payload, b"omi/reply/1" + nonce)).decode()}
