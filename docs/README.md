# Download Omi

Open index.html locally to preview or serve this folder as a static site. After review, GitHub Pages can serve the main branch's docs directory. The PR does not enable hosting or publish packages.

The page checks the latest 50 release entries in the public GitHub API. Only stable tags like v1.0.0 qualify. Each platform gets the first matching uploaded, nonempty asset on this repository. Unavailable packages stay disabled. If the API is offline or rate limited, use the Releases link.

| Target | Exact asset convention |
| --- | --- |
| Apple silicon | Omi-macOS-arm64.dmg |
| Windows x64 | Omi-Setup-1.0.0.exe (replace the three version numbers as appropriate) |
| Android | Omi-Android.apk |

Maintainers must verify publisher signatures, Apple notarization, device compatibility, OAuth configuration, update behavior and clean installs before promoting a stable release. Publish checksums alongside packages. Filename checks cannot verify signatures. Keep local previews out of stable releases. Do not upload private configuration or signing materials.

Test discovery with the Node tests in windows/omi-desktop/startup.test.cjs. Verify one real download per platform after publishing.
