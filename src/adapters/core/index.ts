import type { FrameworkAdapter } from '../types.ts';
import { auditCoreFile } from './audit.ts';
import { detectCoreProject } from './detect.ts';
import {
  renderCoreActions,
  renderCoreComponent,
  renderCoreCrud,
  renderCoreDialog,
  renderCoreForm,
  renderCoreList,
  renderCorePage,
  renderCorePopover,
  renderCorePopup,
  renderCoreSheet,
  renderCoreStore,
} from './templates.ts';

export const coreAdapter: FrameworkAdapter = {
  id: 'core',
  aliases: ['js', 'vanilla'],
  label: 'Framework7 Core (Vanilla JS)',
  detectProject: detectCoreProject,
  renderPage: renderCorePage,
  renderComponent: renderCoreComponent,
  renderSheet: renderCoreSheet,
  renderPopup: renderCorePopup,
  renderDialog: renderCoreDialog,
  renderActions: renderCoreActions,
  renderPopover: renderCorePopover,
  renderForm: renderCoreForm,
  renderList: renderCoreList,
  renderStore: renderCoreStore,
  renderCrud: renderCoreCrud,
  auditFile: auditCoreFile,
};
