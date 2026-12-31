export const photoAlignments = new Set(['inline', 'left', 'center', 'right']);
export const textAlignments = new Set(['left', 'center', 'right','justify']);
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

// Keep the original src for zoom, downloads and future edits. Only readers
// receive size candidates. Signed and already transformed URLs are left alone.
export function imageCandidates(src) {
  const original = photoUrl(src);
  if (!original) return '';
  const url = new URL(original);
  if (url.searchParams.has('tr') || url.searchParams.has('ik-s') ||
      url.pathname.includes('/tr:') || !/^\/[\w-]+\/.+/.test(url.pathname)) return '';
  return [96,192,320,400,480,640,800,960,1200,1600,2048].map(width => {
    const resized = original.replace(/^(https:\/\/ik\.imagekit\.io\/[\w-]+\/)/, '$1tr:w-'+width+'/');
    return resized.replaceAll(',', '%2C')+' '+width+'w';
  }).join(', ');
}

const bodySize = '(max-width: 800px) calc(100vw - 40px), 760px';
export function imageAttributes(src, sizes=bodySize) {
  const candidates = imageCandidates(src);
  return candidates ? ' sizes="'+escape(sizes)+'" srcset="'+escape(candidates)+'"' : '';
}

export function setPhotoSource(photo,src,sizes=bodySize) {
  const candidates = imageCandidates(src);
  if (candidates) {
    photo.sizes = sizes;
    photo.srcset = candidates;
  }
  photo.src = src;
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

export function safeLink(value) {
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return '';
    return url.href;
  } catch { return ''; }
}

export function imagesOf(doc) {
  const result = [];
  function visit(node) {
    if (node?.type === 'image' && node.attrs) result.push(node.attrs);
    if (node?.type === 'collage' && Array.isArray(node.attrs?.photos)) result.push(...node.attrs.photos);
    if (Array.isArray(node?.content)) node.content.forEach(visit);
  }
  visit(doc);
  return result;
}

// The server never passes a blob map. Object URLs are valid only in an editor preview.
function source(url, local) {
  return local?.has(url) ? url : photoUrl(url);
}
export function renderCollage(attrs, local, responsive=false) {
  if (!Array.isArray(attrs?.photos)) return '';
  const {photos,layout} = attrs;
  const clamp = (n, fallback, min=0,max=100) => Math.min(max,Math.max(min,Number.isFinite(+n)?+n:fallback));
  const cols = layout==='two'?2:layout==='three'||layout==='mix'?3:
    layout==='grid'?Math.ceil(Math.sqrt(photos.length)):
    photos.length===2 || photos.length===4 || photos.filter(p=>p?.ratio>1.3).length>photos.length/2 ? 2:3;
  const rules = [
    '--columns:'+Math.min(4,cols), 'gap:'+clamp(attrs.gap,6,0,24)+'px',
    'width:'+clamp(attrs.width,90,25)+'%',
    'margin-inline:'+({left:'0 auto',right:'auto 0'}[attrs.alignment]||'auto'),
  ];
  const items = photos.map(p=>{
    const src=source(p?.src,local);
    if(!src)return '';
    const sizes = layout==='single' || layout==='mix' ? bodySize : '(max-width: 800px) '+Math.ceil(100/cols)+'vw, '+Math.ceil(760/cols)+'px';
    const extra = responsive ? imageAttributes(src, 'auto, '+sizes) : '';
    return '<img loading="lazy"'+extra+' src="'+escape(src)+'" alt="'+escape(p.alt)+'" style="object-position:'+clamp(p.x,50)+'% '+clamp(p.y,50)+'%">';
  }).join('');
  const mode=layout==='mix'?' mix':layout==='single'?' individual':'';
  return items?'<span class="collage'+mode+'" style="'+escape(rules.join(';'))+'">'+items+'</span>':'';
}

function render(node, depth = 0, local, responsive) {
  if (!node || depth > 10) return '';
  const content = () => Array.isArray(node.content)
    ? node.content.map((child) => render(child, depth + 1, local, responsive)).join('') : '';
  switch (node.type) {
    case 'doc':
      return content();
    case 'bulletList': return '<ul>'+content()+'</ul>';
    case 'orderedList': {
      const start = node.attrs?.start;
      const attr = Number.isSafeInteger(start) && start !== 1 ? ' start="'+start+'"' : '';
      return '<ol'+attr+'>'+content()+'</ol>';
    }
    case 'listItem': return '<li>'+content()+'</li>';
    case 'table': return '<div class="post-table"><table><tbody>'+content()+'</tbody></table></div>';
    case 'tableRow': return '<tr>'+content()+'</tr>';
    case 'tableHeader':
    case 'tableCell': {
      const tag=node.type==='tableHeader'?'th':'td';
      let attrs='';
      for(const key of ['colspan','rowspan']){
        const value=node.attrs?.[key];
        if(Number.isInteger(value) && value>1 && value<=1000)attrs+=' '+key+'="'+value+'"';
      }
      return '<'+tag+attrs+'>'+content()+'</'+tag+'>';
    }
    case 'heading':
    case 'paragraph': {
      const alignment = node.attrs?.textAlign;
      const style = textAlignments.has(alignment) ? ` style="text-align: ${alignment}"` : '';
      const tag = node.type==='heading' ? 'h2' : 'p';
      return `<${tag}${style}>${content() || '<br>'}</${tag}>`;
    }
    case 'hardBreak':
      return '<br>';
    case 'collage': return renderCollage(node.attrs,local,responsive);
    case 'image': {
      const attrs = node.attrs ?? {};
      const src = source(attrs.src,local);
      if (!src) return '';
      const alignment = photoAlignments.has(attrs.alignment) ? attrs.alignment : 'left';
      const width = photoWidth(attrs.width);
      const widthStyle = width ? ` width="${width}" style="width:${width}px"` : '';
      const cover = attrs.cover === true ? ' data-photo-cover=""' : '';
      const extra = responsive ? imageAttributes(src, width ? 'auto, '+bodySize : bodySize) : '';
      return `<img class="body-photo"${extra} src="${escape(src)}" alt="${escape(String(attrs.alt ?? '').slice(0, 150))}" data-photo-align="${alignment}"${widthStyle}${cover} loading="lazy" decoding="async">`;
    }
    case 'text': {
      let text = escape(node.text);
      if (!Array.isArray(node.marks)) return text;
      for (const mark of node.marks.slice(0, 8)) {
        if (Object.hasOwn(tags, mark?.type)) text = `<${tags[mark.type]}>${text}</${tags[mark.type]}>`;
        if (mark?.type === 'link' && safeLink(mark.attrs?.href)) {
          const target = mark.attrs.target === '_self' ? '_self':'_blank';
          text = '<a href="'+escape(safeLink(mark.attrs.href))+'" target="'+target+'" rel="noopener noreferrer">'+text+'</a>';
        }
        if (mark?.type === 'textStyle') text = renderTextStyle(text, mark.attrs ?? {});
      }
      return text;
    }
    default:
      return '';
  }
}

export function renderPostBody(document, local, {responsive=false}={}) {
  return document?.type === 'doc' ? render(document, 0, local, responsive) : '';
}
