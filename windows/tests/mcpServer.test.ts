import { describe, expect, it } from 'vitest';
import { EditroomMCPServer, MCP_TOOL_DEFINITIONS } from '../electron/mcpServer';
import { createDefaultProject } from '../src/shared/types';
import { addTitleClip } from '../src/shared/timelineOps';

describe('EditroomMCPServer', () => {
  it('publishes structured transcript import and explicit cache refresh parameters', () => {
    const importTool = MCP_TOOL_DEFINITIONS.find((tool) => tool.name === 'import_transcript');
    const characterImportTool = MCP_TOOL_DEFINITIONS.find((tool) => tool.name === 'import_character_transcript');
    const funAsrTool = MCP_TOOL_DEFINITIONS.find((tool) => tool.name === 'transcribe_with_funasr');
    const transcriptTool = MCP_TOOL_DEFINITIONS.find((tool) => tool.name === 'get_transcript');
    expect(importTool?.inputSchema.required).toEqual(['asset_id', 'transcript']);
    expect(importTool?.inputSchema.properties.transcript.properties.segments.items.properties.words.items.required)
      .toEqual(['word', 'start', 'end']);
    expect(transcriptTool?.inputSchema.properties.force_refresh.type).toBe('boolean');
    expect(transcriptTool?.inputSchema.properties.words.type).toBe('boolean');
    expect(transcriptTool?.annotations?.readOnlyHint).toBe(false);
    expect(characterImportTool?.inputSchema.required).toEqual(['asset_id', 'language', 'char_json']);
    expect(characterImportTool?.description).toContain('Intl.Segmenter');
    expect(funAsrTool?.inputSchema.required).toEqual(['asset_id']);
    expect(funAsrTool?.description).toContain('127.0.0.1:8765');
  });

  it('handles initialize, tools/list, and tools/call over HTTP JSON-RPC', async () => {
    let project = createDefaultProject('MCPTest');

    const srv = new EditroomMCPServer(async (name, args) => {
      if (name === 'get_project') {
        return [{ type: 'text', text: JSON.stringify({ name: project.name, clips: project.clips.length }) }];
      }
      if (name === 'add_title') {
        const res = addTitleClip(project, String(args.text || 'Hello'), { start: 0, duration: 2 });
        project = res.project;
        return [{ type: 'text', text: JSON.stringify({ id: res.clip.id }) }];
      }
      throw new Error(`Unknown tool: ${name}`);
    });

    const port = await srv.start(0);
    try {
      const endpoint = `http://127.0.0.1:${port}/mcp`;

      const initRes = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: { protocolVersion: '2025-03-26', clientInfo: { name: 'VitestClient' } },
        }),
      });
      const initJson: any = await initRes.json();
      expect(initJson.result.serverInfo.name).toBe('Editroom');

      const listRes = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
      });
      const listJson: any = await listRes.json();
      expect(listJson.result.tools.length).toBeGreaterThan(25);

      const callRes = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 3,
          method: 'tools/call',
          params: { name: 'add_title', arguments: { text: 'MCP Works' } },
        }),
      });
      const callJson: any = await callRes.json();
      expect(callJson.result.isError).toBe(false);
      expect(project.clips).toHaveLength(1);
      expect(project.clips[0].text.string).toBe('MCP Works');
    } finally {
      await srv.stop();
    }
  });
});
