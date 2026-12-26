# J.A.R.V.I.S.

The photo is the interface. `public/interface.png` is never edited: animation, live text and invisible buttons sit on top of it.

## Start

1. Install [Node.js 22](https://nodejs.org) or newer.
2. In this folder, copy `.env.example` to `.env` and fill in `GROQ_API_KEY`, `FISH_API_KEY` and `FISH_MODEL_ID`.
3. Run `npm start` and open http://localhost:3000. There is nothing to install.

Keys stay on the server and are never sent to the browser. Restart after changing `.env`.

## Connect Gmail and Google Calendar

1. In [Google Cloud Console](https://console.cloud.google.com), create a project and enable the **Gmail API** and **Google Calendar API**.
2. Set up the OAuth consent screen: External, and add your own address as a test user.
3. Create an OAuth client ID of type **Web application** with this redirect URI: `http://localhost:3000/auth/google/callback`
4. Put the ID and secret in `.env`, restart, then open Settings (the octagon) and choose **Connect Google**.

While the Google app is in "Testing", Google ends the sign-in after 7 days and you connect again. Publishing the app to "Production" avoids that; Google then shows an "unverified app" warning, which is expected for your own app.

## How it behaves

- Tap the mic and talk. It sends by itself after about 1.3 seconds of silence. Tap again to send sooner, or to stop a reply. Esc also stops.
- Sending email, adding calendar events and deleting a goal by voice always wait for **Approve** on screen.
- Goals tick off per day, week (from Monday) or month, then reset. Delete one-off goals when they are finished. The streak counts days with at least one goal completed.
- On your computer, data is in `data/` (goals, conversation, Google sign-in). It is git-ignored. Do not share it.
- What you say goes to Groq. Replies go to Fish Audio. Emails and events go to Groq only when you ask about them.

## Put it online and use it on your phone (Netlify)

1. Go to [app.netlify.com/start](https://app.netlify.com/start), sign in with GitHub and pick the `veyl` repository.
2. **Branch to deploy:** `claude/vibrant-maxwell-8z3zjd`. Leave the build settings alone; `netlify.toml` fills them in.
3. Add these environment variables, then deploy:
   - `JARVIS_PASSWORD`: your choice, 12 or more characters
   - `GROQ_API_KEY`, `FISH_API_KEY`, `FISH_MODEL_ID`
4. Open the `https://….netlify.app` address on your phone, enter the password and allow the microphone.
5. Add it to your home screen: Share > Add to Home Screen on iPhone, menu > Install app on Android.

After changing a variable on Netlify, trigger a new deploy. Goals, conversation and the Google sign-in are kept in Netlify Blobs, private to your site.

For Gmail and Calendar, also add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, and add `https://your-site.netlify.app/auth/google/callback` to the Google client's redirect URIs.

GitHub Pages can't run this. On any other Node host, set `HOST=0.0.0.0`, `PUBLIC_URL` (https), `JARVIS_PASSWORD`, and `DATA_DIR` on a disk that is kept.

## Tests

`npm test` runs against mock services and needs no keys.
