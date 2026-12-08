# Remote Me for Windows

## Install and connect

1. On a Windows x64 computer, run `Remote-Me-Setup-0.1.0-x64.exe` and open **Remote Me** from Start. The installer installs for the current Windows user. Share unsigned builds through a trusted channel and verify their checksum before running them.
2. Connect to the Tailscale network that can reach your MeshCentral gateway.
3. Enter the gateway's HTTPS origin, for example `https://my-gateway.example.ts.net`, and select **Сохранить и открыть**. Use the root address your administrator provided.
4. Sign in to MeshCentral inside the Remote Me window. Use the gateway's device controls to open the remote Windows desktop or request power operations. MeshCentral handles the remote session and reconnects within that page.

Remote Me reopens the saved address automatically. Use **Изменить адрес** to switch gateways or **Повторить попытку** if the page fails to load. Session cookies and browser storage are kept in a separate local profile for each gateway origin. MeshCentral controls how long a login remains valid. The gateway must use a certificate trusted by Windows.

## Build the installer

From this directory in PowerShell on Windows x64 with Node.js 22.12 or later and npm installed, run the following commands.

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run package:win
Get-FileHash -Algorithm SHA256 .\dist\Remote-Me-Setup-0.1.0-x64.exe
```

The installer is written to `dist/Remote-Me-Setup-0.1.0-x64.exe`. The build produces a local artifact with signing available through electron-builder. A build run without a signing certificate is unsigned. To open the development client after restoring dependencies, run `npm.cmd start`.
