# TogetherBooth

A complete, self-hosted realtime photobooth for two people in different locations.

## Features

- Five-character private room codes
- Browser camera and microphone access
- WebRTC peer-to-peer live video
- Socket.IO signaling and room presence
- Shared 3/5/10-second countdown
- Synchronized 2/3/4-frame capture
- Combined two-person photo strips
- Color themes, filters, captions, and stickers
- High-resolution PNG download
- Local private memories gallery
- Responsive mobile and desktop UI

## Run locally

```bash
npm install
npm start
```

Open `http://localhost:3000` on two devices. For camera access away from localhost, deploy behind HTTPS.

## Deploy

This app works on hosts that support a persistent Node.js process and WebSockets, such as Railway, Render, Fly.io, or a VPS.

1. Push the folder to a Git repository.
2. Set the start command to `npm start`.
3. Expose port from the `PORT` environment variable.
4. Use HTTPS in production.

## Important production note

The included public Google STUN servers are fine for an MVP, but reliable connections across restrictive networks require a TURN server. Add your TURN credentials in `public/app.js` under `rtcConfig`.

## Privacy

Live video is sent peer-to-peer through WebRTC when possible. Captured images are relayed through the Socket.IO server during the active session and are not persisted by the server. The memories gallery uses browser localStorage on the current device.
