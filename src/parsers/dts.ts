import fs from 'node:fs';
import path from 'node:path';
import type { ApiRecord } from '../core/types.ts';

function getJsDoc(node: import('typescript').Node, ts: typeof import('typescript')): string {
  const fullText = node.getSourceFile().getFullText();
  const ranges = ts.getLeadingCommentRanges(fullText, node.getFullStart());
  if (!ranges) return '';
  for (const range of ranges) {
    const comment = fullText.slice(range.pos, range.end);
    if (comment.startsWith('/**')) {
      return comment
        .replace(/^\/\*\*\s*/, '')
        .replace(/\s*\*\/$/, '')
        .replace(/^\s*\*\s?/gm, '')
        .replace(/\s+/g, ' ')
        .trim();
    }
  }
  return '';
}

function getDefaultFromJsDoc(jsDoc: string): string | null {
  const match = jsDoc.match(/\(default\s+([^)]+)\)/i);
  return match ? match[1].trim() : null;
}

export async function parseComponentDts(
  dtsPath: string,
  componentSlug: string,
): Promise<{ apis: ApiRecord[] }> {
  const ts = await import('typescript');
  const content = fs.readFileSync(dtsPath, 'utf8');
  const sourceFile = ts.createSourceFile(dtsPath, content, ts.ScriptTarget.Latest, true);
  const apis: ApiRecord[] = [];

  function extractMembers(
    iface: import('typescript').InterfaceDeclaration,
    owner: string,
    propKind: ApiRecord['kind'],
    methodKind: ApiRecord['kind'],
  ) {
    for (const member of iface.members) {
      if (ts.isPropertySignature(member) && member.name) {
        const name = member.name.getText(sourceFile).replace(/['"]/g, '');
        if (name === 'on' && propKind === 'parameter') continue;

        // Flatten nested object literals in AppMethods / AppParams (e.g. sheet.create, dialog.alert)
        if ((propKind === 'app_method' || propKind === 'app_param') && member.type && ts.isTypeLiteralNode(member.type)) {
          for (const nested of member.type.members) {
            if (ts.isMethodSignature(nested) && nested.name) {
              const childName = nested.name.getText(sourceFile).replace(/['"]/g, '');
              const params = nested.parameters
                .map((p) => {
                  const pName = p.name.getText(sourceFile);
                  const pType = p.type ? p.type.getText(sourceFile).replace(/\s+/g, ' ') : 'any';
                  return `${pName}${p.questionToken ? '?' : ''}: ${pType}`;
                })
                .join(', ');
              const ret = nested.type ? nested.type.getText(sourceFile).replace(/\s+/g, ' ') : 'void';
              const desc = getJsDoc(nested, ts);
              apis.push({
                component_slug: componentSlug,
                kind: methodKind,
                name: `${name}.${childName}`,
                signature: `${name}.${childName}(${params}): ${ret}`,
                type: ret,
                default_value: null,
                description: desc,
                owner: `${owner}.${name}`,
              });
            } else if (ts.isPropertySignature(nested) && nested.name) {
              const childName = nested.name.getText(sourceFile).replace(/['"]/g, '');
              const type = nested.type ? nested.type.getText(sourceFile).replace(/\s+/g, ' ') : 'any';
              const desc = getJsDoc(nested, ts);
              apis.push({
                component_slug: componentSlug,
                kind: propKind,
                name: `${name}.${childName}`,
                signature: `${name}.${childName}${nested.questionToken ? '?' : ''}: ${type}`,
                type,
                default_value: getDefaultFromJsDoc(desc),
                description: desc,
                owner: `${owner}.${name}`,
              });
            }
          }
          continue;
        }

        const type = member.type ? member.type.getText(sourceFile).replace(/\s+/g, ' ') : 'any';
        const desc = getJsDoc(member, ts);
        apis.push({
          component_slug: componentSlug,
          kind: propKind,
          name,
          signature: `${name}${member.questionToken ? '?' : ''}: ${type}`,
          type,
          default_value: getDefaultFromJsDoc(desc),
          description: desc,
          owner,
        });
      } else if (ts.isMethodSignature(member) && member.name) {
        const name = member.name.getText(sourceFile).replace(/['"]/g, '');
        const params = member.parameters
          .map((p) => {
            const pName = p.name.getText(sourceFile);
            const pType = p.type ? p.type.getText(sourceFile).replace(/\s+/g, ' ') : 'any';
            return `${pName}${p.questionToken ? '?' : ''}: ${pType}`;
          })
          .join(', ');
        const ret = member.type ? member.type.getText(sourceFile).replace(/\s+/g, ' ') : 'void';
        const desc = getJsDoc(member, ts);
        apis.push({
          component_slug: componentSlug,
          kind: methodKind,
          name,
          signature: `${name}(${params}): ${ret}`,
          type: ret,
          default_value: null,
          description: desc,
          owner,
        });
      }
    }
  }

  function extractEvents(iface: import('typescript').InterfaceDeclaration, owner: string, kind: ApiRecord['kind']) {
    for (const member of iface.members) {
      if ((ts.isPropertySignature(member) || ts.isMethodSignature(member)) && member.name) {
        const name = member.name.getText(sourceFile).replace(/['"]/g, '');
        const type = ts.isPropertySignature(member) && member.type
          ? member.type.getText(sourceFile).replace(/\s+/g, ' ')
          : member.getText(sourceFile).replace(/\s+/g, ' ');
        const desc = getJsDoc(member, ts);
        apis.push({
          component_slug: componentSlug,
          kind,
          name,
          signature: `${name}: ${type}`,
          type,
          default_value: null,
          description: desc,
          owner,
        });
      }
    }
  }

  function visitNode(node: import('typescript').Node) {
    if (ts.isModuleDeclaration(node) && node.body && ts.isModuleBlock(node.body)) {
      const nsName = node.name.getText(sourceFile);
      for (const stmt of node.body.statements) {
        if (!ts.isInterfaceDeclaration(stmt)) continue;
        const ifaceName = stmt.name.text;
        const owner = `${nsName}.${ifaceName}`;
        if (ifaceName === 'Parameters') {
          extractMembers(stmt, owner, 'parameter', 'parameter');
        } else if (ifaceName === 'Events') {
          extractEvents(stmt, owner, 'event');
        } else if (ifaceName === 'DomEvents') {
          extractEvents(stmt, owner, 'dom_event');
        } else if (ifaceName === 'AppMethods') {
          extractMembers(stmt, owner, 'app_method', 'app_method');
        } else if (ifaceName === 'AppParams') {
          extractMembers(stmt, owner, 'app_param', 'app_param');
        } else if (ifaceName === 'AppEvents') {
          extractEvents(stmt, owner, 'app_event');
        } else if (ifaceName.toLowerCase() === nsName.toLowerCase()) {
          extractMembers(stmt, owner, 'instance_property', 'instance_method');
        }
      }
    } else if (ts.isInterfaceDeclaration(node)) {
      const ifaceName = node.name.text;
      if (ifaceName === 'Framework7Parameters') {
        extractMembers(node, ifaceName, 'parameter', 'parameter');
      } else if (ifaceName === 'Framework7Events') {
        extractEvents(node, ifaceName, 'app_event');
      } else if (ifaceName === 'Framework7') {
        extractMembers(node, ifaceName, 'instance_property', 'instance_method');
      }
    }
  }

  ts.forEachChild(sourceFile, visitNode);
  return { apis };
}

export async function parseAllComponentDts(
  coreDir: string,
  dirNames: string[],
  dirToSlug: (dir: string) => string,
): Promise<ApiRecord[]> {
  const allApis: ApiRecord[] = [];
  for (const dir of dirNames) {
    const compDir = path.join(coreDir, 'components', dir);
    const candidates = [
      path.join(compDir, `${dir}.d.ts`),
      path.join(compDir, `${dir}-class.d.ts`),
    ];
    const target = candidates.find((c) => fs.existsSync(c));
    if (!target) continue;
    const { apis } = await parseComponentDts(target, dirToSlug(dir));
    allApis.push(...apis);
  }
  return allApis;
}
