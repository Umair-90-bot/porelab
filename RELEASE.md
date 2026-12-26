# PoreLab release candidate

Use Node with the locked dependencies and Python 3 for the ZIP step.

1. Run `npm.cmd run test:logic` and `npm.cmd run build`.
2. Serve with `npm.cmd run preview -- --host 127.0.0.1`. The default URL is http://127.0.0.1:4173/index.html. Append `#perf` to show three-second render samples.
3. Run `python tools/package_release.py`. It creates a new timestamped ZIP under release, checks the SDK script order and compares the unpacked bytes with dist.
4. Run the [official SDK suite](https://developers.google.com/youtube/gaming/playables/test_suite) against the preview. Test audio, pause and resume, cloud persistence and readiness in the host. Keep the game private until approved.

## Save behavior

Each new visit starts a fresh treatment. Face, complexion, density, towel, audio preferences and highest completed extraction count persist. Finish records the best session. In Playables the SDK owns storage and global mute. Failed cloud loads disable writes to protect existing progress. Standalone play uses local preferences. Playables receives the positive integer best score after a successful save. Photo sharing is standalone only.

## Verification on 26 December 2026

- Brave allowed the official suite to load the loopback preview. Mandatory checks passed 6/6 and recommendations passed 2/2. Allow about 30 seconds for heap sampling and change a setting to exercise saving. Previously an offscreen frame could stall readiness until a treatment rendered. The interactive menu now signals readiness after loading preferences. The latest suite load took 0.97 seconds with an initial bundle of 183.11 KiB. Treatment assets load separately.
- Verified host pause and resume. The suite accepted a 133-byte save and integer score 29. A second suite session restored the score and towel preference. Highest observed suite JS heap was 150.22 MiB. This excludes GPU and other process memory.
- All eight logic suites passed. For a separate WebGL regression run, start npm.cmd run dev and open /tests/browser.html. This development page drives simulated gestures through the scene without host persistence. All seven tools passed along with 96 target checks, orbit limits, results photo and Web Audio signal and mute checks. The scenario averaged 50.4 fps with sampled heap up to 100.1 MiB.
- Production desktop samples showed 775 ms to menu, 47.8 to 49.2 fps and 38.4 to 42.3 MiB JS heap. Brave emulation at 375 x 667 showed 1291 ms to menu, 69.5 fps during prep and 74.4 fps on the face. Touch start and towel drag worked. Also checked 667 x 375 landscape where the tool dock scrolls and the region bar overlaps the upper head. All rendering used the laptop.
- No runtime errors observed after reload. React Three Fiber 9.8.2 still constructs deprecated Three.Clock internally. Recheck with the next compatible upstream release. Vite flags two chunks over 500 kB.
- Both meshes and embedded textures match Mint's CC0 files. See [model provenance](MODEL-LICENSES.md).

## Open checks

Verify sustained performance, touch, audio and interruptions on physical Android and iOS devices. Verify cross-device account persistence in the target host. Review extraction content and listing assets before submission. Suite results do not constitute certification.

- [SDK reference](https://developers.google.com/youtube/gaming/playables/reference/sdk)
- [Integration requirements](https://developers.google.com/youtube/gaming/playables/certification/requirements_integration)
- [Performance and stability](https://developers.google.com/youtube/gaming/playables/certification/requirements_stability)
- [Test suite guide and CSP](https://developers.google.com/youtube/gaming/playables/reference/test_suite_guide)
