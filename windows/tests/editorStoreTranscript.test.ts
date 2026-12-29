import { describe, expect, it } from 'vitest';
import { handleMcpCommandFromMain, useEditorStore } from '../src/store/editorStore';
import { MediaAsset, createDefaultProject, uid } from '../src/shared/types';

describe('editorStore transcript attachment', () => {
  it('tracks transcript attachment in dirty state, undo history, and MCP save acknowledgement', async () => {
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
    const savedTabId = tab.id;

    useEditorStore.getState().newTab();
    useEditorStore.getState().commit((current) => ({ ...current, name: 'another-dirty-project' }));
    await handleMcpCommandFromMain('__mark_saved', {
      file_path: 'C:\\temp\\transcript-test.editroom.json',
      tab_id: savedTabId,
    }, async () => null);
    tab = useEditorStore.getState().activeTab();
    expect(tab.dirty).toBe(true);
    const savedTab = useEditorStore.getState().tabs.find((item) => item.id === savedTabId);
    expect(savedTab?.dirty).toBe(false);
    expect(savedTab?.filePath).toBe('C:\\temp\\transcript-test.editroom.json');
  });
});
