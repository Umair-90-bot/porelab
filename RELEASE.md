# PoreLab release candidate

Use Node with the locked dependencies and Python 3 for the ZIP step.

1. Run `npm.cmd run test:logic` and `npm.cmd run build`.
2. Serve with `npm.cmd run preview -- --host 127.0.0.1`. The default URL is http://127.0.0.1:4173/index.html. Append `#perf` to show three-second render samples.
3. Run `python tools/package_release.py`. It creates a new timestamped ZIP under release, checks the SDK script order and compares the unpacked bytes with dist.
4. Run the [official SDK suite](https://developers.google.com/youtube/gaming/playables/test_suite) against the preview. Test audio, pause and resume, cloud persistence and readiness in the host. Keep the game private until approved.

## Save behavior

Each new visit starts a fresh treatment. Face, complexion, density, towel, audio preferences and highest completed extraction count persist. Finish records the best session. In Playables the SDK owns storage and global mute. Failed cloud loads disable writes to protect existing progress. Standalone play uses local preferences. No leaderboard is enabled. Photo sharing is standalone only.

## Local verification

- Eight logic suites passed, including both GLBs, surface placement, tool gestures, cloth coverage, synthetic touch events and mocked SDK callbacks.
- Brave on Windows rendered both models, towel lift by Enter and mouse drag, regional zoom, a tweezer extraction, photos and a saved best of one after reload. The 375 by 667 emulated viewport started a session. Physical mobile testing remains open.
- During optimization, comparable male treatment samples went from 758,716 triangles and 36 draw calls to 173,078 and 29. Three-second samples were 37.2 and 42.5 fps respectively. Later changes added lid detail. These readings describe one local window and vary with load.
- Production reload showed no console errors. React Three Fiber still constructs the deprecated Three.Clock. Vite warns about a JavaScript chunk over 500 kB.
- Nine files total 3,853,028 bytes before ZIP compression. Models contain embedded JPEG diffuse, ORM and normal maps. Check commercial distribution rights for both GLBs before submission.

## Open checks

Verify live platform behavior, cold startup, peak heap, sustained mobile frame time, physical touch gestures and audio on Android and iOS. Review close-up extraction content and listing assets before submission. No upload or certification is implied by these checks.

- [SDK reference](https://developers.google.com/youtube/gaming/playables/reference/sdk)
- [Integration requirements](https://developers.google.com/youtube/gaming/playables/certification/requirements_integration)
- [Performance and stability](https://developers.google.com/youtube/gaming/playables/certification/requirements_stability)
- [Test suite guide and CSP](https://developers.google.com/youtube/gaming/playables/reference/test_suite_guide)
