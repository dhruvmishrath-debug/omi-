import base64
import json
import secrets
import time
import unittest

try:
    from wireless import WirelessPairing, private_address
except ModuleNotFoundError as error:
    if error.name != "cryptography":
        raise
    WirelessPairing = None


@unittest.skipIf(WirelessPairing is None, "Install the optional wireless requirements")
class WirelessPairingTests(unittest.TestCase):
    def setUp(self):
        self.pairing = WirelessPairing()
        self.phone = secrets.token_hex(16)

    def packet(self, path, *, phone=None, sent=None):
        nonce = secrets.token_bytes(12)
        data = {
            "phone": phone or self.phone,
            "time": sent if sent is not None else int(time.time()),
            "route": path,
            "data": None,
        }
        packet = nonce + self.pairing.cipher.encrypt(nonce, json.dumps(data).encode(), b"omi/request/1")
        return nonce, {"packet": base64.b64encode(packet).decode()}

    def test_one_phone_and_replay_protection(self):
        nonce, packet = self.packet("/api/status")
        self.assertEqual(self.pairing.open_request(packet), ("/api/status", None, nonce))
        with self.assertRaisesRegex(PermissionError, "Duplicate"):
            self.pairing.open_request(packet)
        _, other = self.packet("/api/status", phone=secrets.token_hex(16))
        with self.assertRaisesRegex(PermissionError, "already been used"):
            self.pairing.open_request(other)
        _, history = self.packet("/api/history")
        self.pairing.expires = 0
        self.assertEqual(self.pairing.open_request(history)[0], "/api/history")

    def test_expiry_tampering_and_private_addresses(self):
        self.pairing.expires = 0
        _, packet = self.packet("/api/status")
        with self.assertRaisesRegex(PermissionError, "new pairing code"):
            self.pairing.open_request(packet)
        _, stale = self.packet("/api/status", sent=0)
        with self.assertRaisesRegex(PermissionError, "date and time"):
            self.pairing.open_request(stale)
        invalid = bytearray(base64.b64decode(packet["packet"]))
        invalid[-1] ^= 1
        with self.assertRaisesRegex(PermissionError, "could not be verified"):
            self.pairing.open_request({"packet": base64.b64encode(invalid).decode()})
        self.assertEqual(private_address("192.168.1.2"), "192.168.1.2")
        with self.assertRaises(ValueError):
            private_address("1.2.3.4")

    def test_reply_authentication_context(self):
        nonce, packet = self.packet("/api/status")
        self.pairing.open_request(packet)
        reply = self.pairing.seal_reply(nonce, 200, {"text": "Connected"})
        data = base64.b64decode(reply["packet"])
        self.assertEqual(json.loads(self.pairing.cipher.decrypt(data[:12], data[12:], b"omi/reply/1" + nonce)),
                         {"status": 200, "result": {"text": "Connected"}})
