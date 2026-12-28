# Download Omi

The [public site](https://omi-workspace-delta.vercel.app) uses the docs directory on Vercel. Serve this folder on localhost to preview. Never include local-preview in public assets. See [live AI setup](../web-api/README.md) for Railway prerequisites.

The page checks the latest 50 release entries in the public GitHub API. Only stable tags like v1.0.0 qualify. Each platform gets the first matching uploaded, nonempty asset on this repository. Unavailable packages stay disabled. If the API is offline or rate limited, use the Releases link.

| Target | Exact asset convention |
| --- | --- |
| Apple silicon | Omi-macOS-arm64.dmg |
| Windows x64 | Omi-Setup-1.0.0.exe (replace the three version numbers as appropriate) |
| Android | Omi-Android.apk |

Maintainers must verify publisher signatures, Apple notarization, device compatibility, OAuth configuration, update behavior and clean installs before promoting a stable release. Publish checksums alongside packages. Filename checks cannot verify signatures. Keep local previews out of stable releases. Do not upload private configuration or signing materials.

Test discovery with the Node tests in windows/omi-desktop/startup.test.cjs. Verify one real download per platform after publishing.

## Website preview

The overview and platform guides use HTML demo interfaces with sample responses. Sample mode keeps text in the current tab. If configured, optional live mode sends typed questions to Groq through the Railway service. Khushi uses the existing 8 × 11 sprite sheet. Click for actions, drag to move or focus the Mini and use the arrow keys. Escape dismisses its controls. Reduced motion is respected.

A loopback server may also offer a local preview from `docs/local-preview/Omi-macOS-arm64-preview.dmg`. This ignored file is for local verification only. Keep it out of deployments. Public hosts use stable GitHub releases exclusively.
