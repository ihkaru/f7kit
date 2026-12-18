import type { AuditIssue, FrameworkId, ProjectConfig } from '../core/types.ts';
import type { F7Database } from '../core/db.ts';

export interface FormFieldSpec {
  name: string;
  label: string;
  type:
    | 'text'
    | 'email'
    | 'password'
    | 'number'
    | 'tel'
    | 'url'
    | 'date'
    | 'textarea'
    | 'select'
    | 'smart-select'
    | 'calendar'
    | 'toggle'
    | 'checkbox'
    | 'radio'
    | 'range'
    | 'stepper'
    | 'color-picker';
  required?: boolean;
  placeholder?: string;
  options?: string[];
  min?: number;
  max?: number;
  step?: number;
}

export interface FormSpec {
  name: string;
  title?: string;
  style?: ProjectConfig['style'];
  submitLabel?: string;
  fields: FormFieldSpec[];
}

export interface GeneratedArtifact {
  relPath: string;
  content: string;
  requiredModules?: string[];
}

export interface FrameworkAdapter {
  readonly id: FrameworkId;
  readonly aliases: string[];
  readonly label: string;
  detectProject(cwd: string): ProjectConfig;
  renderPage(opts: {
    name: string;
    title: string;
    layout: string;
    back: boolean;
    style: ProjectConfig['style'];
  }): GeneratedArtifact;
  renderComponent(opts: { name: string; title: string; style: ProjectConfig['style'] }): GeneratedArtifact;
  renderSheet(opts: { name: string; title: string; variant: string; style: ProjectConfig['style'] }): GeneratedArtifact;
  renderPopup(opts: { name: string; title: string; variant: string; style: ProjectConfig['style'] }): GeneratedArtifact;
  renderDialog(opts: { name: string }): GeneratedArtifact;
  renderActions(opts: { name: string; variant: string; style: ProjectConfig['style'] }): GeneratedArtifact;
  renderPopover(opts: { name: string; style: ProjectConfig['style'] }): GeneratedArtifact;
  renderForm(spec: FormSpec, style: ProjectConfig['style']): GeneratedArtifact;
  renderList(opts: { name: string; title: string; variant: string; style: ProjectConfig['style'] }): GeneratedArtifact;
  renderStore(opts: { name: string }): GeneratedArtifact;
  renderCrud(opts: { resource: string; fields: FormFieldSpec[]; style: ProjectConfig['style'] }): GeneratedArtifact[];
  auditFile(filePath: string, content: string, ctx: { db: F7Database | null; project: ProjectConfig }): AuditIssue[];
}
