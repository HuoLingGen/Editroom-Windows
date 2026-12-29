import { describe, expect, it } from 'vitest';
import { useEditorStore } from '../src/store/editorStore';
import { MediaAsset, createDefaultProject, uid } from '../src/shared/types';

describe('editorStore transcript attachment', () => {
  it('marks the project dirty and records transcript attachment in undo history', () => {
    const asset: MediaAsset = {
      id: uid(),
      path: 'C:\\temp\\transcript-test.wav',
      name: 'transcript-test.wav',
      kind: 'audio',
      duration: 2,
      width: 0,
      height: 0,
      fps: 0,
      hasAudio: true,
    };
    const project = { ...createDefaultProject('transcript-test'), assets: [asset] };
    const store = useEditorStore.getState();
    store.loadProjectInTab(project, null);

    const transcript = {
      language: 'zh',
      segments: [{
        start: 0,
        end: 1,
        text: '你好',
        words: [{ word: '你好', start: 0, end: 1 }],
      }],
    };

    useEditorStore.getState().attachTranscript(asset.id, transcript);
    let tab = useEditorStore.getState().activeTab();
    expect(tab.dirty).toBe(true);
    expect(tab.past).toHaveLength(1);
    expect(tab.project.assets[0].transcript).toEqual(transcript);

    useEditorStore.getState().undo();
    tab = useEditorStore.getState().activeTab();
    expect(tab.project.assets[0].transcript).toBeUndefined();

    useEditorStore.getState().redo();
    tab = useEditorStore.getState().activeTab();
    expect(tab.project.assets[0].transcript).toEqual(transcript);
  });
});
