# Omi website

Vercel builds the docs root with `node build.cjs`. Serve the resulting public directory for static testing. The build copies an allowlist of site files and reconstructs the Windows installer from repository-sized parts. Every installer is checked against packages/manifest.json. Never ship local-preview or signing materials.

Preview buttons link directly to same-origin files. The Mac preview is ad hoc signed and lacks Apple notarisation. The Windows preview is unsigned. Verify both SHA-256 digests against the original build and test installation before updating these files. Keep the Android link unavailable until signed and tested with Google login.

The trial uses the same-origin Vercel API when GROQ_API_KEY is present in Production. Redeploy after updating it. For a custom domain set OMI_SITE_ORIGIN to the exact HTTPS origin without a trailing slash. Keep these settings out of client code. Each opted-in question goes to Groq. The three-reply allowance uses browser storage and a cookie. It is not an account-wide limit.
