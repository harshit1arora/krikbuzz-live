# Phase 24 · Voice Ask the Match

Open [the match centre](https://krikbuzz-live-7mjd.onrender.com/#match), go to Ask and sign in. Pick English or हिन्दी. Tap the microphone to start dictating one question, allow access, review or edit the text, then send. Tap the microphone again to cancel. The microphone also stops when you leave the tab, hide the page or reach the listening time limit.

Read aloud starts selected for a dictated question unless you previously saved a preference. Turn it off before sending to keep the answer silent. Listen to answer and Stop audio control playback. Device voice availability and autoplay rules vary. When speech is unavailable, type or select a suggested question. Voice recognition may use your browser vendor’s speech service. Krikbuzz receives question text when you submit and does not receive microphone audio.

| English                                | हिन्दी                    |
| -------------------------------------- | ------------------------ |
| What is the score?                     | स्कोर क्या है?              |
| Who is the top scorer?                 | सबसे ज्यादा रन किसने बनाए?  |
| How many runs in the first over?       | पहले ओवर में कितने रन बने?    |
| What happened on the last three balls? | पिछली तीन गेंदों पर क्या हुआ? |
| Who took wickets?                      | विकेट किसने लिए?           |
| Run rate                               | रन रेट क्या है?             |

## How it works

The authenticated POST /api/matches/:id/ask route still accepts a question alone. An optional language field takes en or hi. Without it, Devanagari selects Hindi. Answers are cached separately by language, question, match, cycle and delivery sequence. The server maps supported English and Hindi phrases to the same score queries. Model output can select between verified formulations. It cannot add statistics. Unsupported questions receive a refusal. Player names remain in the scorecard spelling.

## Tests

Run npm run check for server coverage. With Chrome and playwright-core installed as described in Phase 22, set BASE_URL to the deployment origin and run node tests/voice.mjs. It uses a disposable session with controlled browser speech events and stubbed authentication and match answers. It checks language selection, permission denial, review, playback, cancellation and mobile width. Device-specific microphone quality and installed voices require a physical-device check.

See [speech recognition](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition) and [device voices](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesis/getVoices).
