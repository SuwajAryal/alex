# Alex · English speaking practice

Alex is a downloadable voice practice app for English conversation and IELTS Speaking. Run it on your computer, choose a voice provider, and connect with your own API key.

**[Download Alex for Windows (ZIP)](https://codeload.github.com/SuwajAryal/alex/zip/refs/heads/main)**

![Alex dashboard with conversation, mock interview, and clip discussion modes](docs/previews/alex.jpg)

*Alex’s local dashboard before connecting a voice provider.*

## Quick start

1. Install [Node.js LTS](https://nodejs.org/en/download/) (22 or newer). You do not need to install any project packages.
2. Download and extract the ZIP. Open the extracted folder and double-click **Start Alex.cmd**.
3. Keep the launcher window open. If Alex does not open in your browser, visit [the local dashboard](http://127.0.0.1:8766/).
4. Choose a provider and load your own key under **Voice setup**. Select a practice mode, start a call, and allow microphone access.

You can also run `node server.mjs` from the extracted folder and open the local dashboard yourself.

## Choose a provider

| Provider | What to use |
| --- | --- |
| **Gemini Live** | A [Gemini API key](https://aistudio.google.com/apikey). For free usage, use an eligible Free Tier project with billing disabled. Usage limits apply. Gemini also reads question sheets, analyzes listening clips, and generates written IELTS feedback. |
| **OpenAI Realtime Mini** | An [OpenAI API key](https://platform.openai.com/api-keys) with Realtime API access and API billing. This is a paid voice option. |

You can load both keys and choose the provider before each call. Keys entered in the dashboard stay in memory until you close Alex.

## Practice modes

- **Casual chat.** Talk like friends, get occasional corrections, and practise useful words and phrases. Set a call limit or practise without a timer.
- **IELTS mock.** Take a timed three-part interview. Use Alex’s rotating topics, upload an image or PDF, or paste a screenshot. To use text, paste a sheet with Part 1, Part 2 and Part 3 headings into **Paste question text**, then select **Use these questions**. The app parses pasted text on your computer and sends the questions to your chosen voice provider during the mock. In Part 2, read the cue card and select **Start one-minute preparation** when ready. With a Gemini key loaded, saved mocks can get feedback and estimated bands for the four IELTS Speaking criteria when the evidence supports them.
- **Discuss a clip.** Paste a direct HTTPS audio link or choose an audio file up to 12 MB. Prepare it with Gemini, listen in the player, then discuss the ideas with Alex. If a site blocks direct browser access, download the clip first and choose the file.

## Recordings and privacy

Choose **End and save call** to keep a compressed recording and timestamped transcript. Reopen the call from **Practice history** and select a transcript turn to replay that excerpt. Older recordings have approximate timestamps.

Your chosen provider processes call audio and transcription. Gemini receives the materials used for sheet reading, clip analysis, or IELTS feedback. Alex saves practice history in the local `history/` folder, which Git ignores.


## Share your hosted Alex

1. Start Alex and load your API keys in **Voice setup** on your local dashboard at `http://127.0.0.1:8766/`. You can also supply `GEMINI_API_KEY` and `OPENAI_API_KEY` as server environment variables.
2. Point your HTTPS reverse proxy or tunnel at the guest listener, `http://127.0.0.1:8767`. Preserve the original public `Host` header. The browser needs HTTPS for microphone access. Keep the launcher and your proxy or tunnel running.
3. Open **Share Alex** on your local dashboard. Enter your public address, for example `https://alex.example.com`, and select **Create sharing link**.
4. Select **Copy link** and send the invitation to your visitors. They open it, allow microphone access, and use the available practice modes with your API allowance.

Each visitor gets a signed browser cookie and a separate practice history. Visitors can replay their own recordings and get feedback. Your existing history stays on the local dashboard. Other visitors' transcripts, recordings, feedback and conversation context are isolated by the server. Sharing a browser profile shares that profile's visitor history. Clearing cookies or using a different browser starts a separate history.

The host controls API keys. Visitors receive provider connection credentials required for voice calls, while your permanent API keys stay on the server. Gemini is required for uploaded question sheets, clip preparation and generated feedback. Anyone holding the invitation can use your configured API allowance. **Replace link and sign out visitors** invalidates the previous link and visitor cookies. **Turn off sharing** blocks guest access. Existing provider voice connections can continue until they disconnect.

The local dashboard listens only on loopback. Forward public traffic exclusively to the guest port. For hosting where the proxy is on a different machine or in another container, set `HOST=0.0.0.0` for the guest listener. `PORT` changes the local dashboard port and `PUBLIC_PORT` changes the guest port. Use separate ports. The local dashboard remains accessible from the host machine or through a private SSH port forward.

Keep the `history/` directory on persistent storage. It contains recordings, visitor histories, and `.sharing.json`, which holds the invitation and cookie signing secret. API keys entered in Voice setup must be reloaded after restarting Alex.

Run the sharing privacy checks with `node --test sharing.test.mjs`. They use a temporary copy and make no paid API calls.
