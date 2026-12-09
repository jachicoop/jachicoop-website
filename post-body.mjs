export const photoAlignments = new Set(['inline', 'left', 'center', 'right']);
export const textAlignments = new Set(['left', 'center', 'right']);
export const textFonts = new Set([
  'Pretendard Variable', 'MaruBuri', 'Gowun Dodum', 'Jua', 'sans-serif', 'serif', 'monospace',
]);
const tags = { bold: 'strong', italic: 'em', strike: 's', underline: 'u' };

const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);

export function photoUrl(src) {
  if (typeof src !== 'string' || !src.startsWith('https://ik.imagekit.io/')) return '';
  try {
    return new URL(src).href;
  } catch {
    return '';
  }
}

export function photoWidth(value) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+$/.test(value))) return null;
  const width = Number(value);
  return Number.isInteger(width) && width >= 20 && width <= 4096 ? width : null;
}

export function textFontSize(value) {
  return typeof value === 'string' && /^(?:[1-6][0-9]|7[0-2])px$/.test(value) ? value : '';
}

export function textFontFamily(value) {
  if (typeof value !== 'string') return '';
  const font = value.trim().replace(/^(['"])(.*)\1$/, '$2');
  return textFonts.has(font) ? font : '';
}

export function textColor(value) {
  if (typeof value !== 'string') return '';
  const color = value.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(color)) return color;
  if (/^#[0-9a-f]{3}$/.test(color)) return `#${[...color.slice(1)].map((digit) => digit.repeat(2)).join('')}`;
  const rgb = /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/.exec(color);
  if (!rgb) return '';
  const channels = rgb.slice(1).map(Number);
  return channels.every((channel) => channel <= 255)
    ? `#${channels.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`
    : '';
}

function renderTextStyle(text, attrs = {}) {
  const family = textFontFamily(attrs.fontFamily);
  const font = family ? ` data-font="${family}"` : '';
  const size = textFontSize(attrs.fontSize);
  const color = textColor(attrs.color);
  const background = textColor(attrs.backgroundColor);
  const rules = [
    size && `font-size: ${size}`,
    color && `color: ${color}`,
    background && `background-color: ${background}`,
  ].filter(Boolean);
  const style = rules.length ? ` style="${rules.join('; ')}"` : '';
  return font || style ? `<span${font}${style}>${text}</span>` : text;
}

function render(node, depth = 0) {
  if (!node || depth > 10) return '';
  const content = () => Array.isArray(node.content)
    ? node.content.map((child) => render(child, depth + 1)).join('') : '';
  switch (node.type) {
    case 'doc':
      return content();
    case 'paragraph': {
      const alignment = node.attrs?.textAlign;
      const style = textAlignments.has(alignment) ? ` style="text-align: ${alignment}"` : '';
      return `<p${style}>${content() || '<br>'}</p>`;
    }
    case 'hardBreak':
      return '<br>';
    case 'image': {
      const attrs = node.attrs ?? {};
      const src = photoUrl(attrs.src);
      if (!src) return '';
      const alignment = photoAlignments.has(attrs.alignment) ? attrs.alignment : 'left';
      const width = photoWidth(attrs.width);
      const widthStyle = width ? ` width="${width}" style="width:${width}px"` : '';
      const cover = attrs.cover === true ? ' data-photo-cover=""' : '';
      return `<img class="body-photo" src="${escape(src)}" alt="${escape(String(attrs.alt ?? '').slice(0, 150))}" data-photo-align="${alignment}"${widthStyle}${cover} loading="lazy" decoding="async">`;
    }
    case 'text': {
      let text = escape(node.text);
      if (!Array.isArray(node.marks)) return text;
      for (const mark of node.marks.slice(0, 8)) {
        if (Object.hasOwn(tags, mark?.type)) text = `<${tags[mark.type]}>${text}</${tags[mark.type]}>`;
        if (mark?.type === 'textStyle') text = renderTextStyle(text, mark.attrs ?? {});
      }
      return text;
    }
    default:
      return '';
  }
}

export function renderPostBody(document) {
  return document?.type === 'doc' ? render(document) : '';
}
