# Restrictors

Update the shared server and each Questline client. Sign in to the same server everywhere. Device enforcement requires a one-time opt-in on each device.

## Set up a device

- **Windows** — In the release app, open Rewards, select the shield and choose **Enable on this PC**. This registers a visible, limited-user task in Windows Task Scheduler. It runs at sign-in, even on battery, and stays running after tray Quit. It checks the foreground executable, minimizes locked windows and asks them to close normally. Save your work first. Protected, elevated or unresponsive apps may ignore the request.
- **Chrome, Edge, Brave and compatible Chromium browsers** — Click **Extension folder** in the shield panel. In each browser profile, open Extensions, turn on Developer mode, choose **Load unpacked** and select that folder. Allow incognito separately if needed. The panel reports whether at least one browser is connected. A locked tab returns to its previous address when time is bought, within the same browser session.
- **Android** — Open the shield and tap **Accessibility**. Review and enable **Questline Restrictors**. It checks the foreground package and, in supported browsers, the displayed address bar. A locked match sends the phone Home. Browser detection depends on the address bar being available. Fullscreen pages, embedded browsers and background playback can escape detection. Include the Android app package when restricting a service like YouTube.

The Windows helper and extension communicate over loopback. Extension tab URLs stay in the browser. The Android service uses the local app bridge. Both report matching rule IDs to the server. The robot receives the approved target identifiers in the chat where it proposed them.

## Try it

1. Make a one-minute time reward named YouTube. Ask the robot “Make a YouTube restrictor for the website and Android app and attach it to my YouTube reward.” Check the targets before approving. If the robot left it unattached, choose the reward under the shield and press the tick.
2. Try opening YouTube without time. Buy a minute on either device and check that both unlock. Switch away on both and check that the countdown stops. Use both at once and check that a minute lasts a minute.
3. After time expires, press the life ring in Rewards. All connected devices get the same ten-minute break. The countdown survives server restarts. Pressing again during a break cannot extend it. After expiry, another break is available.
4. Quit the Windows tray app. The helper should still apply the same rules. Reopen Questline to buy time.

Each restrictor accepts one time reward. Binding, switching or detaching locks changes for seven days. Remove or replace an unlocked rule under the shield. Manually editable stock stays separate. Only purchases while attached buy access. Unspent access stays with the reward if detached.

Usage is sampled in short intervals. Leaving a site or app can consume a few extra seconds. Offline devices keep known rules and close access after a brief grace period. A previously received emergency deadline still applies. New purchases and emergency requests need the server.

## Turn off device enforcement

Remove the extension from each browser and switch off the Android accessibility service. On Windows, run the following from PowerShell as the user who enabled it. This stops and unregisters the task. The server keeps your rules and time.

```powershell
& "$env:APPDATA\Questline\Restrictors.ps1" -Remove
```

This is a personal commitment tool. A device owner can disable the local components. No system service, browser policy or administrator lock is installed.
