import { parse, type DefaultTreeAdapterTypes } from 'parse5';
import type { PreparedRuntimeConfig } from './config';
import { matchRecoveryRule } from './coordinator';

/** @internal Check statically known script and stylesheet URLs in generated HTML. */
export function getBuildAssetWarning(
  config: PreparedRuntimeConfig,
  html: string,
): string | undefined {
  const urls = htmlAssetUrls(html);
  const example = urls[0];
  if (
    !example ||
    urls.some((url) => !/^(?:https?:\/\/|\/)/i.test(url) || matchRecoveryRule(config, url))
  ) {
    return;
  }

  const sample = example.split(/[?#]/)[0];
  return `Script and stylesheet URLs in the generated HTML are outside all configured rules[].base prefixes. Example URL ${JSON.stringify(sample)}.`;
}

function htmlAssetUrls(html: string): string[] {
  const urls: string[] = [];
  const nodes = parse(html).childNodes.slice().reverse();
  while (nodes.length) {
    const node = nodes.pop()!;
    if (!('tagName' in node)) continue;
    const url = assetUrl(node);
    if (url && isNetworkReference(url)) urls.push(url);
    for (let index = node.childNodes.length - 1; index >= 0; index--) {
      nodes.push(node.childNodes[index]);
    }
  }
  return urls;
}

function isNetworkReference(url: string): boolean {
  const scheme = /^[a-z][\da-z+.-]*:/i.exec(url.trimStart());
  return !scheme || /^https?:$/i.test(scheme[0]);
}

function assetUrl({ tagName, attrs }: DefaultTreeAdapterTypes.Element): string | undefined {
  if (tagName === 'script' && !attrs.some(({ name }) => name === 'data-rf-config')) {
    return attrs.find(({ name }) => name === 'src')?.value;
  }
  if (tagName === 'link') {
    const rel = attrs.find(({ name }) => name === 'rel')?.value;
    if (rel?.toLowerCase().split(/\s+/).includes('stylesheet')) {
      return attrs.find(({ name }) => name === 'href')?.value;
    }
  }
}
