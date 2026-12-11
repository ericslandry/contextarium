export const HOST_COPY = {
  generic: {
    emptyBody: 'Ask your AI assistant to visualize something from this session, load an example, or import a workspace.',
    exportNarrateHtml: 'Want a natural neural voice instead? Run <code>runtime/narrate.py</code> on the exported HTML (or <code>/cx-narrate</code> where supported). Note: sends beat text to Microsoft Edge cloud TTS (<code>edge-tts</code>).',
    noBeatsSpeechHint: 'Add Story Beats first to enable browser voice narration.',
  },
  'copilot-app': {
    emptyBody: 'Ask Copilot or run /cx-brief in chat to visualize something, load an example, or import a workspace.',
    exportNarrateHtml: 'Want a natural neural voice instead? Run <code>/cx-narrate</code> in chat (asks confirmation before sending beat text to Microsoft Edge cloud TTS).',
    noBeatsSpeechHint: 'Add Story Beats first (e.g. /cx-brief) to enable browser voice narration.',
  },
  vscode: {
    emptyBody: 'Ask @contextarium in Copilot Chat (for example, @contextarium /brief), load an example, or import a workspace.',
    exportNarrateHtml: 'Want a natural neural voice instead? Export Silent HTML above, then run <code>python runtime/narrate.py</code> (sends beat text to Microsoft Edge cloud TTS).',
    noBeatsSpeechHint: 'Add Story Beats first (e.g. @contextarium /brief) to enable browser voice narration.',
  },
  antigravity: {
    emptyBody: 'Run /cx-brief in Antigravity chat, load an example, or import a workspace.',
    exportNarrateHtml: 'Want a natural neural voice instead? Run <code>/cx-narrate</code> in chat (asks confirmation before sending beat text to Microsoft Edge cloud TTS).',
    noBeatsSpeechHint: 'Add Story Beats first (e.g. /cx-brief) to enable browser voice narration.',
  },
  mcp: {
    emptyBody: 'Ask your AI assistant over MCP to visualize a topic, load an example, or import a workspace.',
    exportNarrateHtml: 'Want a natural neural voice instead? Export Silent HTML above, then run <code>python runtime/narrate.py</code> (sends beat text to Microsoft Edge cloud TTS).',
    noBeatsSpeechHint: 'Add Story Beats first to enable browser voice narration.',
  },
};

export function createHostCopy(ctx) {
  const validThemes = new Set(['dark', 'light', 'high-contrast', 'high-contrast-light']);
  if (ctx.queryHost && Object.hasOwn(HOST_COPY, ctx.queryHost)) {
    ctx.activeHost = ctx.queryHost;
  }

  const initialTheme = new URLSearchParams(location.search).get('theme');
  if (initialTheme && validThemes.has(initialTheme) && initialTheme !== 'dark') {
    document.documentElement.dataset.theme = initialTheme;
  }

  const hostCopy = () => HOST_COPY[ctx.activeHost] ?? HOST_COPY.generic;

  const applyHostCopy = () => {
    const copy = hostCopy();
    if (ctx.dom.exportNarrateNote) ctx.dom.exportNarrateNote.innerHTML = copy.exportNarrateHtml;
    if (ctx.dom.empty.dataset.state !== 'drafting') ctx.dom.emptyBody.textContent = copy.emptyBody;
  };

  const applyTheme = theme => {
    const next = validThemes.has(theme) ? theme : 'dark';
    if (next === 'dark') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = next;
    ctx.actions.redraw?.();
  };

  Object.assign(ctx.actions, { hostCopy, applyHostCopy, applyTheme });
  return { hostCopy, applyHostCopy, applyTheme };
}
