import { createBackdrop, interpolateCamera, planFlight } from './environment.mjs';
import { createSpatialState } from './spatial/state.mjs';
import { createHostCopy } from './spatial/host-copy.mjs';
import { createCameraController } from './spatial/camera.mjs';
import { createLinkRenderer } from './spatial/links.mjs';
import { createPanelManager } from './spatial/panels.mjs';
import { createStoryController } from './spatial/story.mjs';
import { createQuickJump } from './spatial/quick-jump.mjs';
import { bindGestures } from './spatial/gestures.mjs';
import { createLiveTransport } from './spatial/live.mjs';

const ctx = createSpatialState({ createBackdrop });

createHostCopy(ctx);
createCameraController(ctx, { interpolateCamera, planFlight });
createLinkRenderer(ctx);
createPanelManager(ctx);
createStoryController(ctx);
createQuickJump(ctx);
bindGestures(ctx);
createLiveTransport(ctx);

ctx.actions.bindStoryControls();
ctx.actions.bindQuickJump();
ctx.actions.bindUiActions();
ctx.actions.updateHistory();

if (ctx.standaloneDoc) {
  const { dom } = ctx;
  dom.byId('follow').hidden = true;
  dom.byId('menu-follow-sep').hidden = true;
  dom.byId('import').hidden = true;
  dom.byId('export-html').hidden = true;
  if (dom.byId('menu-clear-sep')) dom.byId('menu-clear-sep').hidden = true;
  if (dom.byId('clear-canvas')) dom.byId('clear-canvas').hidden = true;
  if (dom.emptyActions) dom.emptyActions.hidden = true;
  if (dom.loadExampleBtn) dom.loadExampleBtn.hidden = true;
  if (dom.emptyImportBtn) dom.emptyImportBtn.hidden = true;
  dom.byId('demo').hidden = true;
  ctx.actions.showActivity('', 'idle');
  ctx.actions.reconcile({ generation: 0, revision: 0, ...ctx.standaloneDoc });
} else {
  ctx.actions.applyHostCopy();
  ctx.actions.connect();
}
