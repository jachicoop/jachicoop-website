export const photoAlignments = new Set(['inline', 'left', 'center', 'right']);
export const textAlignments = new Set(['left', 'center', 'right']);
const fonts = new Set(['sans-serif', 'serif', 'monospace']);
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
        if (mark?.type === 'textStyle' && fonts.has(mark.attrs?.fontFamily)) {
          text = `<span data-font="${mark.attrs.fontFamily}">${text}</span>`;
        }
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
