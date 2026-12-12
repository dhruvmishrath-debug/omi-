---
name: omi-companion-pairing
description: Diagnose pairing and connection problems between the Omi phone companion and a computer host.
---

# Omi companion pairing

1. Identify the transport: QR over the same private Wi-Fi, manual address/key, USB port forwarding, or private HTTPS/VPN.
2. Check that the host is running, its port is listening, the QR/key has not expired, and the phone uses the matching address.
3. For local QR pairing, verify both devices can reach each other on the same network; guest Wi-Fi and client isolation can block device-to-device traffic.
4. For cross-network use, use a deliberately configured private HTTPS or VPN endpoint. Do not tell users that a local QR code works over mobile data by itself.
5. Check logs and HTTP status before changing timeouts. Preserve authentication and encrypted pairing checks.
6. Explain whether the connection provides chat only, workspace access, activity sync, or screen control; each capability may have separate settings.

When reporting success, distinguish host reachability from a full chat request and a completed screen-control action.
