import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { parse } from '@vue/compiler-dom';
import { LogOut } from '@lucide/vue';
import Button from '../../src/components/ui/Button.vue';
import Input from '../../src/components/ui/Input.vue';
import { walk } from '../../scripts/compliance/lib.mjs';

const MIRRORED = new Set(['ArrowLeft', 'ArrowRight', 'ChevronLeft', 'ChevronRight', 'LogOut']);

interface AstNode {
  type: number;
  tag?: string;
  props?: Array<{
    type: number;
    name?: string;
    arg?: { content?: string };
    value?: { content?: string };
    exp?: { content?: string };
  }>;
  children?: AstNode[];
}

function walkAst(node: AstNode, visit: (node: AstNode) => void) {
  visit(node);
  for (const child of node.children ?? []) walkAst(child, visit);
}

function templateAst(source: string) {
  const start = source.indexOf('<template>');
  const end = source.lastIndexOf('</template>');
  const template = source.slice(start + '<template>'.length, end);
  return parse(template) as AstNode;
}

function hasDirIconClass(node: AstNode): boolean {
  return (node.props ?? []).some((prop) => {
    if (prop.type === 6 && prop.name === 'class') {
      return /\bdir-icon\b/.test(prop.value?.content ?? '');
    }
    if (prop.type === 7 && prop.arg?.content === 'class') {
      return /\bdir-icon\b/.test(prop.exp?.content ?? '');
    }
    return false;
  });
}

function iconComponentExpression(node: AstNode): string | null {
  for (const prop of node.props ?? []) {
    if (
      (prop.type === 7 && prop.arg?.content === 'icon-component') ||
      (prop.type === 6 && prop.name === 'icon-component')
    ) {
      return prop.exp?.content ?? prop.value?.content ?? '';
    }
  }
  return null;
}

function iconPropsExpression(node: AstNode): string | null {
  for (const prop of node.props ?? []) {
    if (prop.type === 7 && prop.arg?.content === 'icon-props') {
      return prop.exp?.content ?? '';
    }
  }
  return null;
}

describe('directional icon mirroring allowlist', () => {
  const vueFiles = walk('src', ['.vue']);

  it('adds .dir-icon to every usage of the five mirrored icons only', () => {
    for (const file of vueFiles) {
      const ast = templateAst(file.text);
      walkAst(ast, (node) => {
        if (node.type !== 1 || !node.tag) return;
        const tag = node.tag;

        if (MIRRORED.has(tag)) {
          expect(
            hasDirIconClass(node),
            `${file.path}: <${tag}> must carry class="dir-icon"`
          ).toBe(true);
        } else if (hasDirIconClass(node)) {
          throw new Error(`${file.path}: <${tag}> is not in the mirrored icon set`);
        }

        const iconExpression = iconComponentExpression(node);
        if (iconExpression) {
          const mentionsMirrored = [...MIRRORED].some((name) =>
            new RegExp(`\\b${name}\\b`).test(iconExpression)
          );
          const propsExpression = iconPropsExpression(node) ?? '';
          if (mentionsMirrored) {
            expect(
              propsExpression.includes('dir-icon'),
              `${file.path}: icon-component ${iconExpression} must pass dir-icon through icon-props`
            ).toBe(true);
          } else {
            expect(
              propsExpression.includes('dir-icon'),
              `${file.path}: non-mirrored icon-component ${iconExpression} must not receive dir-icon`
            ).toBe(false);
          }
        }
      });
    }
  });

  it('uses the composable scale property and never scaleX mirroring', () => {
    for (const file of walk('src', ['.css', '.vue', '.ts'])) {
      expect(file.text, `${file.path} must not use scaleX mirroring`).not.toMatch(
        /scaleX\s*\(\s*-1\s*\)/
      );
      expect(file.text, `${file.path} must not use scaleX mirroring`).not.toMatch(
        /scaleX\s*\(/
      );
    }
  });

  it('keeps the .dir-icon class when Button renders iconComponent', () => {
    const mirrored = mount(Button, {
      props: {
        iconOnly: true,
        iconComponent: LogOut,
        iconProps: { class: 'dir-icon' }
      }
    });
    const mirroredSvg = mirrored.get('svg');
    expect(mirroredSvg.classes()).toContain('dir-icon');
    expect(mirroredSvg.classes()).toContain('button__icon');

    const plain = mount(Input, { props: { type: 'password', modelValue: 'secret' } });
    expect(plain.get('svg').classes()).not.toContain('dir-icon');
  });
});
