# Releasing Quiet Type with in-app updates

Installed copies of Quiet Type check
`https://github.com/musahyderr/quiet-type/releases/latest/download/latest.json` when they start
(unless the user turned update checks off). If that file names a newer version, the footer shows
**Update available**, and one click downloads the installer, checks its signature and restarts the app.
This works on Windows, on Mac (Apple silicon and Intel), and on Linux for people who use the
AppImage.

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
   For the Mac files, see [Getting the Mac files](#getting-the-mac-files) below. You can't build them
   on this PC, so GitHub builds them for you.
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

5. Run the script on the installer. Windows only:

   ```powershell
   python scripts/make_update_manifest.py "D:\orbit-build\voice-target\release\bundle\nsis\Quiet Type_0.10.3_x64-setup.exe" --notes "What changed"
   ```

   With the Mac files too (if they're in `Downloads\mac`, as in the Mac steps below), it's one long command:

   ```powershell
   python scripts/make_update_manifest.py "D:\orbit-build\voice-target\release\bundle\nsis\Quiet Type_0.10.3_x64-setup.exe" --notes "What changed" --mac "$env:USERPROFILE\Downloads\mac\quiet-type-aarch64-apple-darwin\macos\quiet-type-aarch64-apple-darwin.app.tar.gz" --mac "$env:USERPROFILE\Downloads\mac\quiet-type-x86_64-apple-darwin\macos\quiet-type-x86_64-apple-darwin.app.tar.gz" --dmg "$env:USERPROFILE\Downloads\mac\quiet-type-aarch64-apple-darwin\dmg\Quiet Type_0.10.3_aarch64.dmg" --dmg "$env:USERPROFILE\Downloads\mac\quiet-type-x86_64-apple-darwin\dmg\Quiet Type_0.10.3_x64.dmg"
   ```

   It signs a copy of each file (`QuietType-<version>-x64-setup.exe`,
   `QuietType-<version>-mac-apple-silicon.app.tar.gz`, `QuietType-<version>-mac-intel.app.tar.gz`),
   checks each signature matches the public key in `tauri.conf.json`, copies the two `.dmg` files
   under clear names (`QuietType-<version>-mac-apple-silicon.dmg`, `QuietType-<version>-mac-intel.dmg`),
   writes `latest.json`, and prints a `gh release upload` command. You type the key password once
   for each signed file.

6. Run the printed command. It uploads all the files to the release.
7. Check: open an older installed copy, and the footer should say **Update available**.

The script stops with a plain message, before signing anything, if the public key is still empty,
if you give it the `.msi` (that would install a second copy next to the first), if any file's
version doesn't match `tauri.conf.json`, or if you give it two Mac files for the same kind of Mac.
It reads the version and the kind of Mac (Apple silicon or Intel) from inside each `.app.tar.gz`,
so a mixed-up file can't slip in.

## Getting the Mac files

GitHub builds the Mac app for free on its own Macs every time you push to `main`. You download the
result from the website.

1. Make sure the version number is already raised (step 1 above) and pushed. The Mac files must come
   from the same version as the Windows installer.
2. On github.com, open the repo, then the **Actions** tab, then **Main Branch Build** on the left.
   - If you pushed to `main`, a run has started by itself.
   - For another branch, click **Run workflow**, pick the branch, and click the green **Run workflow**.
3. Wait until the run has a green tick (about an hour; the Mac jobs are the slow ones). If a Mac job
   shows a red cross, open it to see why; Windows users can still get this version without the Mac
   files.
4. Open the run and scroll down to **Artifacts**. Download these two (you must be signed in; they're
   kept for 30 days):
   - `quiet-type-aarch64-apple-darwin`: Apple-silicon Macs (M1 and newer)
   - `quiet-type-x86_64-apple-darwin`: older Intel Macs
5. Each download is a `.zip`. Make a folder `Downloads\mac` and unzip both into it (right-click >
   **Extract All**), each into a folder with its own name. Each has a `dmg` folder with the `.dmg`
   (what people download to install) and a `macos` folder with the `.app.tar.gz` (what installed
   copies download to update themselves).
6. Go on with step 5 of **Every release**, using the long command.

The Mac app is **not signed by Apple** (that costs $99 a year), so nothing about it is secret and the
cloud build needs no key. Your update key still signs the update files, on your laptop.

## Getting the Linux files

The same **Main Branch Build** run also builds Linux (x64 only for now). In its **Artifacts**, download:

- `quiet-type-ubuntu-22.04-x86_64-unknown-linux-gnu`: the `.deb` (Ubuntu, Debian, Mint and similar)
- `quiet-type-ubuntu-24.04-x86_64-unknown-linux-gnu`: the `.AppImage` (runs on most Linux systems)
  and an `.rpm` (Fedora and similar)

Unzip them into `Downloads\linux` the same way, then add these to the long command in step 5 (if
a file isn't where the command says, look inside its unzipped folder and fix the path):

```powershell
--appimage "$env:USERPROFILE\Downloads\linux\quiet-type-ubuntu-24.04-x86_64-unknown-linux-gnu\appimage\Quiet Type_0.10.3_amd64.AppImage" --deb "$env:USERPROFILE\Downloads\linux\quiet-type-ubuntu-22.04-x86_64-unknown-linux-gnu\Quiet Type_0.10.3_amd64.deb"
```

The script signs the AppImage (it's also the file Linux copies update themselves from) and adds
`linux-x86_64` to `latest.json`. People who installed the `.deb` update by downloading the new
`.deb`. The script doesn't handle the `.rpm` yet; upload it by hand with `gh release upload` if you
want to offer it.

On Linux the key that locks the history is kept in an owner-only file, not yet in the system's
keyring as on Windows and Mac.

## What Mac users must do the first time

Because Apple hasn't signed it, macOS blocks the app the first time. Put this on the download page:

1. Download the `.dmg` for your Mac. To check which kind you have: Apple menu > **About This Mac**.
   "Chip: Apple M…" means **Apple silicon**; "Processor: Intel" means **Intel**.
2. Open the `.dmg` and drag **Quiet Type** into **Applications**.
3. Open Quiet Type from Applications. macOS says it can't check it for malware. Click **Done** (or
   **OK**), not Move to Trash.
4. Open **System Settings > Privacy & Security**, scroll down to the message about Quiet Type, and
   click **Open Anyway**. Enter your Mac password, then click **Open Anyway** again.
5. When Quiet Type asks, allow the **Microphone**, and turn Quiet Type on under
   **System Settings > Privacy & Security > Accessibility** (needed to type the words for you).
6. macOS may ask whether Quiet Type can use its own entry in your **Keychain** (where it keeps the
   key that locks your history). Click **Always Allow**. If you click Deny, history isn't saved
   until the next start, when it asks again.

This happens only once. In-app updates don't need Open Anyway again. Because the app isn't signed by
Apple, though, macOS may treat each updated copy as new: it can ask the Keychain question again, and
if dictation stops typing after an update, turn Quiet Type off and on again under **Accessibility**.

The default shortcut on Mac is **Option+Space** (on Windows it's Right Ctrl). It can be changed in
Settings.

## Good to know

- Copies installed from **v0.10.2 or older have no updater**. Their users need to download the next
  version by hand once. After that, updates come through the app.
- The update check contacts only `github.com` and sends only the app's version. It's listed in
  `security/network-allowlist.json` and written to the app's privacy log.
- `.github/workflows/release.yml` isn't used for releases. It still carries Handy's macOS and Linux
  jobs and doesn't make `latest.json`. Mac files come from **Main Branch Build** instead.
- Copies of the Mac app older than the first version that has a public key in `tauri.conf.json` can't
  update in the app, just like old Windows copies.
