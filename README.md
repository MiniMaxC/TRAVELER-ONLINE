# Traveler Online

A local 2–6 player travel game for desktop and tablet. Start in London, buy tickets, collect souvenirs and race home. Everyone shares one screen. No accounts or backend.

## Play

Choose New journey and enter the passenger names. Settings offers three animation speeds, optional handover privacy, effect volume and local music playback. Click cities for fares. Zoom and drag the atlas to explore. The most recent journey is saved in this browser on this device. Starting another replaces it. Settings and local music reset on reload.

## Develop

Use Node 22. Run `npm install`, `npm run dev`, `npm test` and `npm run build`. Deploy the contents of dist to a static host. For GitHub Pages select GitHub Actions as the publishing source in Settings → Pages and run Build and publish Traveler.

The engine and game data are from MiniMaxC/Travel-GO-Online at d8a91b0. The starter decks and unverified routes remain as supplied. Artwork is original. The dice animation shows the engine roll. The map is schematic, with SVG pieces and a CSS perspective camera. No network multiplayer or computer opponents.
