# Releasing Quiet Type with in-app updates

Installed copies of Quiet Type check
`https://github.com/musahyderr/quiet-type/releases/latest/download/latest.json` when they start
(unless the user turned update checks off). If that file names a newer version, the footer shows
**Update available**, and one click downloads the installer, checks its signature and restarts the app.

The signature is how the app knows an update really came from you. You sign each installer with a
**private key** that stays on your computer. The app carries the matching **public key** and refuses
any installer that wasn't signed with your private key.

## Once: make your update key

1. In PowerShell, in the repo folder, make a folder for the key, then make the key:

   ```powershell
   New-Item -ItemType Directory -Force "$env:USERPROFILE\.quiet-type"
   ```

   ```powershell
   bun tauri signer generate -w "$env:USERPROFILE\.quiet-type\update.key"
   ```

   It asks for a password. Choose a strong one. It writes two files:
   - `update.key` is the **private key. Never share it, commit it or upload it anywhere.**
   - `update.key.pub` is the public key. It's safe to publish.

2. Back up `update.key` and its password somewhere safe outside this computer, such as a USB stick
   or a password manager. **If you lose either one, installed copies can never be updated in the app
   again.** People would have to download a new version by hand.

3. Open `update.key.pub` in Notepad, copy its one line, and paste it between the quotes of
   `"pubkey": ""` in `src-tauri/tauri.conf.json`. Commit that change. Every installer built after
   this point can update itself.

## Every release

1. Raise the version in `package.json`, `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json`
   (for example `0.10.3`). Installed copies only update to a **higher** version.
2. Build the installer as usual. It lands in
   `D:\orbit-build\voice-target\release\bundle\nsis\Quiet Type_<version>_x64-setup.exe`.
3. Create the GitHub release `v<version>` and **publish** it (not a draft or a pre-release, because
   only the release marked Latest is checked).
4. In a new PowerShell window, tell the signer where your key is:

   ```powershell
   $env:TAURI_SIGNING_PRIVATE_KEY_PATH = "$env:USERPROFILE\.quiet-type\update.key"
   ```

   ```powershell
   $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = Read-Host "Update key password"
   ```

   These settings last only until that window closes.

5. Run the script on the installer:

   ```powershell
   python scripts/make_update_manifest.py "D:\orbit-build\voice-target\release\bundle\nsis\Quiet Type_0.10.3_x64-setup.exe" --notes "What changed"
   ```

   It signs a copy named `QuietType-<version>-x64-setup.exe`, checks the signature matches the public
   key in `tauri.conf.json`, writes `latest.json`, and prints a `gh release upload` command.

6. Run the printed command. It uploads both files to the release.
7. Check: open an older installed copy, and the footer should say **Update available**.

The script stops with a plain message if the public key is still empty, if you give it the `.msi`
(that would install a second copy next to the first), or if the installer's version doesn't match
`tauri.conf.json`.

## Good to know

- Copies installed from **v0.10.2 or older have no updater**. Their users need to download the next
  version by hand once. After that, updates come through the app.
- The update check contacts only `github.com` and sends only the app's version. It's listed in
  `security/network-allowlist.json` and written to the app's privacy log.
- `.github/workflows/release.yml` isn't used for releases. It still carries Handy's macOS and Linux
  jobs and doesn't make `latest.json`.
