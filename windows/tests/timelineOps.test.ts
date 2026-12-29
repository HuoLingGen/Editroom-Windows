import { describe, expect, it } from 'vitest';
import {
  addClipFromAsset,
  closeGapsOnTrack,
  deleteClips,
  detachAudio,
  generateCaptionsFromClips,
  joinCaptionWords,
  setClipSpeed,
  setClipSpeedRamp,
  splitClip,
  trimClipHead,
  trimClipTail,
} from '../src/shared/timelineOps';
import { MediaAsset, createDefaultProject, uid } from '../src/shared/types';

function makeAsset(): MediaAsset {
  return {
    id: uid(),
    path: 'C:\\temp\\demo.mp4',
    name: 'demo.mp4',
    kind: 'video',
    duration: 10,
    width: 1920,
    height: 1080,
    fps: 30,
    hasAudio: true,
  };
}

describe('timelineOps', () => {
  it('joins Chinese caption tokens without inserting spaces while preserving English spaces', () => {
    expect(joinCaptionWords(['两小时', '手搓', '一个', 'AI', '播放器'])).toBe('两小时手搓一个AI播放器');
    expect(joinCaptionWords(['Build', 'a', 'caption'])).toBe('Build a caption');
  });

  it('generates Chinese captions with aligned word timestamps and highlighting', () => {
    const asset = {
      ...makeAsset(),
      kind: 'audio' as const,
      transcript: {
        language: 'zh',
        segments: [{
          start: 0,
          end: 2,
          text: '你好世界。',
          words: [
            { word: '你好', start: 0, end: 0.8 },
            { word: '世界。', start: 0.8, end: 2 },
          ],
        }],
      },
    };
    const project = { ...createDefaultProject(), assets: [asset] };
    const placed = addClipFromAsset(project, asset, { start: 0, duration: 3 });
    const generated = generateCaptionsFromClips(placed.project);
    expect(generated.captions).toHaveLength(1);
    expect(generated.captions[0].text).toBe('你好世界。');
    expect(generated.captions[0].words).toEqual(asset.transcript.segments[0].words);
    expect(generated.captionStyle.highlight).toBe(true);
  });

  it('adds linked video+audio clips and splits/trims/ripple-deletes cleanly', () => {
    let proj = createDefaultProject();
    const asset = makeAsset();
    proj = { ...proj, assets: [asset] };

    const added = addClipFromAsset(proj, asset, { start: 0, duration: 6 });
    proj = added.project;
    expect(proj.clips).toHaveLength(2);
    expect(proj.clips[0].linkID).toBeDefined();
    expect(proj.clips[0].linkID).toBe(proj.clips[1].linkID);

    // Split at 2s splits both linked clips into 4 clips
    const split = splitClip(proj, added.added[0].id, 2);
    proj = split.project;
    expect(proj.clips).toHaveLength(4);

    // Trim head of right clip from 2s to 3s
    const rightVideoId = split.rightIds[0];
    proj = trimClipHead(proj, rightVideoId, 3);
    const trimmed = proj.clips.find((c) => c.id === rightVideoId)!;
    expect(trimmed.start).toBeCloseTo(3, 3);
    expect(trimmed.duration).toBeCloseTo(3, 3);
    expect(trimmed.sourceStart).toBeCloseTo(3, 3);

    // Close gaps pulls right clip back to 2s
    proj = closeGapsOnTrack(proj, proj.videoTracks[0].id);
    expect(proj.clips.find((c) => c.id === rightVideoId)!.start).toBeCloseTo(2, 3);

    // Ripple delete left clip pulls right clip to 0s
    const leftVideo = proj.clips.find((c) => c.trackID === proj.videoTracks[0].id && c.start === 0)!;
    proj = deleteClips(proj, [leftVideo.id], true);
    expect(proj.clips.find((c) => c.id === rightVideoId)!.start).toBeCloseTo(0, 3);
  });

  it('supports detach audio, trim tail, speed, and speed ramp', () => {
    let proj = createDefaultProject();
    const asset = makeAsset();
    proj = { ...proj, assets: [asset] };
    const added = addClipFromAsset(proj, asset, { start: 0, duration: 8 });
    proj = added.project;

    proj = detachAudio(proj, added.added[0].id);
    expect(proj.clips.every((c) => c.linkID === undefined)).toBe(true);

    proj = trimClipTail(proj, added.added[0].id, 4);
    expect(proj.clips.find((c) => c.id === added.added[0].id)!.duration).toBeCloseTo(4, 3);

    proj = setClipSpeed(proj, added.added[0].id, 2);
    expect(proj.clips.find((c) => c.id === added.added[0].id)!.duration).toBeCloseTo(2, 3);

    proj = setClipSpeedRamp(proj, added.added[0].id, { speed: 0.5, around: 1, ease: 0.4 });
    const ramped = proj.clips.find((c) => c.id === added.added[0].id)!;
    expect(ramped.ramp).toBeDefined();
    expect(ramped.duration).toBeGreaterThan(2);
  });
});
