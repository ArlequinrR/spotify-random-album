# Random Album

<img src="Record.png" alt="Black vinyl record with a green label" width="80" align="right">

Pick a random album from your Spotify library in one click. See the cover, title and artist, then click the cover to open the album in Spotify. If you have at least two saved albums, you won't get the same one twice in a row.

## What you need

- Windows with Chrome or Microsoft Edge
- Spotify Premium and at least one saved album

## First launch

1. Select **Code → Download ZIP** on GitHub and extract the folder.
2. Open the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard), create an app and select **Web API**.
3. Add this exact **Redirect URI** and save your changes.

   ```text
   http://127.0.0.1:8765/callback
   ```

4. Copy your app's **Client ID**. Keep your Client Secret private.
5. Double-click `Open.cmd` in the extracted folder. Choose **Connect to Spotify**, paste your Client ID and approve read access to your library.

## Everyday use

Open `Open.cmd` and click **Pick an album**. For a desktop shortcut, create a shortcut to `Open.vbs` and choose `Record.ico` under **Properties → Change Icon**.

The app runs locally and stores your session in your browser profile. **Disconnect** clears the saved session. The local server stops within five minutes of closing the app.

If Spotify reports an invalid redirect URI, check that the address above matches exactly, including the port and `/callback`.
