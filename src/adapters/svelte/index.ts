import type { FrameworkAdapter } from '../types.ts';
import { auditSvelteFile } from './audit.ts';
import { detectSvelteProject } from './detect.ts';
import {
  renderSvelteActions,
  renderSvelteComponent,
  renderSvelteCrud,
  renderSvelteDialog,
  renderSvelteForm,
  renderSvelteList,
  renderSveltePage,
  renderSveltePopover,
  renderSveltePopup,
  renderSvelteSheet,
  renderSvelteStore,
} from './templates.ts';

export const svelteAdapter: FrameworkAdapter = {
  id: 'svelte',
  aliases: [],
  label: 'Framework7 Svelte (Svelte 5)',
  detectProject: detectSvelteProject,
  renderPage: renderSveltePage,
  renderComponent: renderSvelteComponent,
  renderSheet: renderSvelteSheet,
  renderPopup: renderSveltePopup,
  renderDialog: renderSvelteDialog,
  renderActions: renderSvelteActions,
  renderPopover: renderSveltePopover,
  renderForm: (spec) => renderSvelteForm(spec),
  renderList: renderSvelteList,
  renderStore: renderSvelteStore,
  renderCrud: renderSvelteCrud,
  auditFile: auditSvelteFile,
};
