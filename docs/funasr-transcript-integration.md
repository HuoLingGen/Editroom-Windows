# Fun-ASR structured transcript integration

This fork adds a local-only path from the Fun-ASR service to Editroom's existing word-highlight caption pipeline.

## Requirements

- Fun-ASR service listening on `http://127.0.0.1:8765`.
- The service must report healthy at `GET /health`.
- Import the source audio/video asset into Editroom first. Its source duration and audio track are used to validate timestamps.

The Editroom MCP tool `transcribe_with_funasr` first uses Editroom's configured FFmpeg binary to extract mono 16 kHz WAV audio (so both audio assets and videos with audio are supported), then streams that WAV to the fixed loopback endpoint `/v1/audio/transcriptions` using multipart form fields `file`, `model=whisper-1`, `response_format=char_json`, `temperature=0`, and an optional language. It does not accept a configurable URL and therefore cannot be pointed at a remote host. Uploads are streamed (not read fully into memory), limited to 1 GiB, and the request timeout is 30 minutes.

## Recommended workflow

1. Call `list_media` and select an audio asset or a video asset with audio.
2. Call `transcribe_with_funasr` with its `asset_id` and `language: "zh"` (or the appropriate language code).
3. The returned `char_json.characters` timing is mapped to language-aware tokens with `Intl.Segmenter`. The character times originate from Fun-ASR; token boundaries are inferred by the runtime and are not model-emitted word timestamps.
4. Call `set_captions` for the target audio clip(s), with `highlight: true`, to generate timeline captions from the asset transcript.
5. Save the Editroom project to persist the imported transcript and captions.

The transcript import itself only attaches data to the media asset; it does not create, move, or delete timeline clips/captions. Caption generation is a separate explicit step.

## Other MCP tools

- `import_character_transcript`: attach an externally obtained Fun-ASR-compatible `{ text, characters }` `char_json` payload. The concatenated character text must exactly match `text`.
- `import_transcript`: attach an already tokenized `{ language, segments: [{ start, end, text, words: [{ word, start, end }] }] }` payload.
- `get_transcript`: `words: true` includes word/token timestamps in the response. `force_refresh: true` reruns the configured Whisper backend and bypasses both the in-memory asset transcript and the on-disk transcript cache. It does not invoke Fun-ASR; use `transcribe_with_funasr` for that.

## Timestamp and text behavior

- All timestamps are seconds relative to the original media asset, not the timeline position.
- Import rejects mismatched character text, invalid/non-monotonic timestamps, words outside their segment, and timestamps beyond the asset duration.
- Chinese/Japanese/Korean caption tokens are concatenated without artificial spaces; English tokens retain spaces.
- The CJK tokenization is language-aware but still an inference from character alignment. Review the generated captions before export, especially for names, abbreviations, mixed-language text, or unusual vocabulary.
- The existing SRT/whisper-cpp path remains compatible and still cannot recover real Chinese word boundaries from a sentence-level SRT cue.

## Validation performed

- Fun-ASR service `/health`: `status=ok`, `local_only=true`.
- The Editroom-side streaming client successfully posted a 30-second WAV to the local service and received 54 character records in `char_json`.
- The FFmpeg extraction helper compiles, but its direct child-process invocation could not be exercised inside the DSH sandbox (`spawn EPERM`). It still needs a packaged Electron runtime test with the configured FFmpeg binary.
- Conversion produced 2 ASR segments and 35 inferred word/token records.
- Passing that transcript through `generateCaptionsFromClips` produced 7 captions; concatenated caption text exactly matched the recognized source text, each caption retained word timing, and `captionStyle.highlight` remained enabled.
- A follow-up source audit found that `attachTranscript` previously bypassed the store's `commit` helper. This could leave the project marked clean and omit transcript attachment from undo history. It now uses `commit`, so transcript imports participate in dirty tracking and undo/redo. A dedicated store regression test was added; TypeScript typecheck passes, but Vitest execution remains blocked by the sandbox limitation below.
- The same audit found that MCP `save_project` wrote the project JSON but did not acknowledge the save to the renderer store. It now calls the internal `__mark_saved` command only after the file write succeeds, clearing the dirty flag and updating the file path for the exact tab that was saved. The tab ID is captured with the project snapshot so switching tabs during the acknowledgement cannot mark a different project clean. The store regression test covers this case. This is source/typecheck evidence; an Electron file-write/reopen test remains outstanding.
- The renderer's `WebGLCompositor` reads the active caption cue and compares the playhead against each stored word's start/end when `captionStyle.highlight` is enabled. This confirms the source-level highlight path; it is not a substitute for a live Electron playback test.
- Electron TypeScript build and both renderer/Electron typechecks pass.
- Full `npm run build` did not complete: Vite could not start its esbuild child process in the DSH sandbox (`spawn EPERM`). No production renderer bundle or installer is claimed.
- Vitest itself could not start in the DSH sandbox because Vite/esbuild child-process creation returned `EPERM`; direct Node smoke assertions were used for the new runtime paths. This is not reported as a successful Vitest run.

## Safety boundary

This work is in a separate upstream checkout. It has not modified the installed `D:\\app\\Editroom` package, its `app.asar`, the user's existing project, media, or timeline. The new MCP tools are not available in the installed application until this fork is built and deployed deliberately.
