# Rewards and restrictors

What can be bought is in `core/rewards/rewards.json`.
What opens for that time is in `restrictors/`, with one file for each reward that has a restrictor.
Nobody can make or change either of them in the app, and neither can the robot.

| Reward | Opens |
| --- | --- |
| Youtube | The site, its players on other pages, and its apps. YouTube Music stays open. |
| Instagram | The site and its apps. |
| Minecraft | The Java and Bedrock editions on the computer, and the app on the phone. Launchers stay open. |
| Fun Times | A list that is kept as digests in `restrictors/fun.txt`, and what the resolver in `restrictors/sort.go` adds to it. Pages on this computer are known by the words in `restrictors/words.txt`, whatever their files, folders and ports are called. |
| Wife, Netflix, RedPill AI | Nothing is restricted. What is left of them is changed by hand. |

To change a price, edit the JSON.
To add a reward, give it a `key` of its own that never changes, because purchases hang on it.
A reward that is taken out leaves the market, and stays visible until what is left of it is used up.

## Set up a device

Update the server first and then each app.
Sign in to the same server everywhere.
Everything below is under the shield in Rewards, which also shows what is missing.

**Windows**

Press **Turn on**, and let Windows do it as an administrator.
There is nothing to install in any browser.

- It puts a helper into `C:\Program Files\Questline`, where only an administrator can change or remove it.
  What it remembers about used time is there too.
- The helper runs from every login on with the rights of an administrator, whether or not the app is open or still there.
  When it ends, Windows starts it again within a minute.
- It sees the address of the page in every browser window, also in private windows, in full screen and in web apps, the way a screen reader does.
  It goes by how a window is made and not by its name, so it also sees a browser that it has never heard of, as long as it is made of Chromium.
- Without time left it closes the tab, and the whole window if that doesn't help.
- It makes Windows ask it for the addresses of YouTube and Instagram.
  Without time left they have none, in any program, and neither do they while the helper isn't running.
  If somebody takes that out, it puts it back.
- It updates itself from the releases, and never from the app.

Firefox was not tried.
Its tabs can't be closed one by one, so the window goes.

**Android**

It doesn't use the accessibility service.

1. **Sites** starts a VPN that stays on the phone, and that everything else here needs.
   Only questions for addresses go through it, and the traffic of the sites that are restricted, which stays encrypted.
   It can't run together with another VPN.
   With **Private DNS** set to a provider, Android doesn't ask it, so that has to be off or automatic.
2. **Apps** needs usage access, which tells which app is in front.
3. **Closing apps** needs the permission to appear on top, because Android only lets apps with it go to the home screen.

Android may grey out 2 and 3 for an app that isn't from a store.
Then open the info of the Questline app, and choose **Allow restricted settings** in its menu.

In the settings of Android, under VPN, make it **always on**.
Then Android starts it with the phone and brings it back by itself.

## What counts as use

- An app or a game counts while it is in front.
  On the phone that includes split screen and the small window of a video.
- A page counts while it is in front or plays something, also behind other windows or in another tab.
  Another tab is known by its title, which only works for YouTube and Instagram.
- On the phone a site counts from one time that it is asked for something to the next, if that isn't more than a minute and a half later.
  A page that is left open and does nothing doesn't count.
- Nothing counts while the computer or the phone is locked.
- Two devices at once count once.

Each device measures by itself, several times a second, and tells the server which reward was used from when to when.
The server adds up what it didn't know yet, so telling it twice costs nothing.
Without a server the device goes on with the time that it knows about, and tells later.
The shield also works then, even if the app was started without a server, and an emergency opens only this device.
Buying needs the server.
Before it closes something, it asks the server whether more was bought in the meantime.

These escape: sound from a phone app in the background, and a browser on the phone that looks up addresses on its own.
Videos in the browser version of Google Drive come from where those of YouTube do, so on the phone they need its time too.

## What leaves the device

- The server hears the name of a reward and when it was used. It never hears what was open.
- Hosts that aren't in a list are looked up at 1.1.1.3, which sorts them. Names from the own network aren't.

## Turn it off

On the phone, disconnect the VPN in the settings.
On Windows, open PowerShell as an administrator and run this:

```powershell
& "$env:ProgramFiles\Questline\Restrictors.ps1" -Remove
```

Whoever is the administrator of a computer can always turn it off. It only takes more than a click.
