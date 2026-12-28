# Three-reply Groq demo

Use web-api as the Railway service root with the Dockerfile, one replica, health path /health and a generated Railway domain. Set SITE_ORIGIN to the exact production HTTPS origin without a trailing slash. Use a private GROQ_API_KEY only from a verified free-only account and set FREE_TIER_CONFIRMED=yes after checking billing. Without these settings the service stays disabled. Set OMI_API_ORIGIN on Vercel to the Railway HTTPS origin and redeploy the docs project. Keep credentials out of Git and frontend variables.

The demo is optional. Only a typed submission with live mode selected goes to Groq. Each request is independent. The server stores a random browser identifier and counters in SQLite, with a three-reply quota per browser per UTC day and a global maximum of 30 attempts per UTC day. Failed provider attempts retain their global slot. Clearing browser storage creates a new identifier. Quotas reset on ephemeral disk replacement. For persistence use DB_PATH on a writable persistent volume. No volume or paid service is provisioned by this code. These limits cannot enforce provider billing or identify individuals.

Run node --test server.test.mjs with Node 24+. The tests use synthetic responses.
