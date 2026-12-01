NVDA Controller Client 3.0, from NV Access: https://download.nvaccess.org/releases/2026.3.1/nvda_2026.3.1_controllerClient.zip
Signed by NV Access Limited. Licensed under the GNU LGPL 2.1 (license.txt). Reader loads it only to speak messages through NVDA when NVDA is running.

- `x64/nvdaControllerClient.dll`: for the x64 build.
- `arm64/nvdaControllerClient.dll`: for the ARM64 build (Windows on ARM).

The DLL must match Reader's processor type, not NVDA's. Each installer carries only its own copy (package.json, extraResources, `${arch}`).
