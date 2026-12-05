# Quiet Hunt — desktop preview
A private macOS Apple Silicon prototype for trying one Mersenne candidate on your own computer. This is an independent local experiment, not a GIMPS client, a public Prime Hunt submission path, or a payout mechanism.

Choose a prime exponent yourself or use **Pick me a candidate**. Click **Set candidate**, then explicitly **Enable Quiet Hunt**. The worker starts only after five minutes of idle time (or when the screen is locked), on wall power and outside serious/critical macOS thermal conditions. It uses 12 ms work slices with approximately 9× rest time, so the target is about 10% of a single core, not an operating-system-enforced hard cap. One bounded BigInt squaring can overrun an individual slice slightly. It does not use the GPU, override sleep, start at login, contact a server, or auto-arm on relaunch. Closing the window leaves the app in the menu bar when supported. Pause and Quit retain progress.

The exact Lucas–Lehmer test is implemented for prime exponents from 2 to 150,000. That is a deliberate local-preview limit, far below record GIMPS assignments. A local checksum detects corruption in checkpoints; it is not a remotely verifiable primality certificate or proof of novelty. The random picker looks for prime exponents, not checked or unassigned work. Use the link to the official GIMPS client for real distributed assignments.

## Build
Install Node.js 22+ on macOS. From this folder: `npm ci`, `npm test`, `npm start`. To make an Apple Silicon app bundle: `npm run package:mac`. This preview is not Developer ID signed or notarized for public distribution. The downloadable source package is an alternative for developers when Gatekeeper doesn't accept the preview. Do not disable Gatekeeper to run it.
