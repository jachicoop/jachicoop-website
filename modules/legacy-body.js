// Older posts may only have bodyHtml. Never inject that markup without the allowlist.
import {photoUrl as bodyPhotoUrl, safeLink, renderPostBody, setPhotoSource} from '../post-body.mjs';
import {tableFromClipboard, photoFiles} from './paste.js';
import {iconButtons} from './toolbar.js';
export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (typeof text === 'string') node.textContent = text;
  return node;
}

const bodyTags = new Map([['P', 'p'], ['DIV', 'div'], ['BR', 'br'], ['B', 'strong'], ['STRONG', 'strong'], ['U', 'u'], ['EM', 'em'], ['S', 's'],['I','em'],['STRIKE','s'],['A','a']]);
for(const tag of ['h2','ul','ol','li','table','tbody','thead','tr','th','td'])bodyTags.set(tag.toUpperCase(),tag);
const bodyFonts = new Set([
  'Pretendard Variable', 'MaruBuri', 'Gowun Dodum', 'Jua', 'sans-serif', 'serif', 'monospace',
]);
const bodyFontSize = /^(?:[1-6][0-9]|7[0-2])px$/;
const bodyColor = /^(?:#[0-9a-f]{3}(?:[0-9a-f]{3})?|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\))$/i;
const bodyPhotoAlignments = new Set(['inline', 'left', 'center', 'right']);
const textAlignmentCommands = { left: 'justifyLeft', center: 'justifyCenter', right: 'justifyRight', justify:'justifyFull' };

export function formattedBody(markup, drafts, {responsive=false}={}) {
  const source = el('template');
  source.innerHTML = markup;
  const result = document.createDocumentFragment();

  function copy(parent, nodes) {
    for (const node of nodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        parent.append(node.textContent);
        continue;
      }
      if (node.nodeType !== Node.ELEMENT_NODE || node.namespaceURI !== 'http://www.w3.org/1999/xhtml') continue;
      if (node.hasAttribute('data-remove-body-photo') || ['SCRIPT', 'STYLE', 'TEMPLATE', 'IFRAME', 'OBJECT'].includes(node.tagName)) continue;
      if (node.tagName === 'IMG') {
        const raw = node.getAttribute('src');
        const src = drafts?.has(raw) ? raw : bodyPhotoUrl(raw);
        if (src) {
          const photo = el('img', 'body-photo');
          if (responsive) setPhotoSource(photo,src);
          else photo.src = src;
          photo.alt = node.alt.slice(0, 150);
          if (bodyPhotoAlignments.has(node.dataset.photoAlign)) photo.dataset.photoAlign = node.dataset.photoAlign;
          if (node.hasAttribute('data-photo-cover')) photo.dataset.photoCover = '';
          const width = Number(node.getAttribute('width'));
          if (Number.isInteger(width) && width >= 20 && width <= 4096) {
            photo.width = width;
            photo.style.width = `${width}px`;
          }
          photo.loading = 'lazy';
          photo.decoding = 'async';
          parent.append(photo);
        }
        continue;
      }
      const tag = bodyTags.get(node.tagName);
      const font = [node.dataset.font, node.getAttribute('face'), node.style.fontFamily]
        .map((value) => (value ?? '').trim().replace(/^(['"])(.*)\1$/, '$2'))
        .find((value) => bodyFonts.has(value));
      const { fontSize, color, backgroundColor } = node.style;
      const keepSize = bodyFontSize.test(fontSize);
      const keepColor = bodyColor.test(color);
      const keepBackground = bodyColor.test(backgroundColor);
      if (!tag && !font && !keepSize && !keepColor && !keepBackground) {
        copy(parent, node.childNodes);
        continue;
      }
      if (tag==='a' && !safeLink(node.getAttribute('href'))) { copy(parent,node.childNodes); continue; }
      const safe = el(tag || 'span');
      if(tag==='div' && node.classList.contains('post-table'))safe.className='post-table';
      if(tag==='td'||tag==='th'){
        if(node.colSpan>1)safe.colSpan=node.colSpan;
        if(node.rowSpan>1)safe.rowSpan=node.rowSpan;
      }
      if (tag==='a') {
        safe.href=safeLink(node.getAttribute('href'));
        safe.target='_blank';
        safe.rel='noopener noreferrer';
      }
      if (font) safe.dataset.font = font;
      if (keepSize) safe.style.fontSize = fontSize;
      if (keepColor) safe.style.color = color;
      if (keepBackground) safe.style.backgroundColor = backgroundColor;
      if (tag === 'p' || tag === 'div') {
        const alignment = node.style.textAlign || node.getAttribute('align');
        if (Object.hasOwn(textAlignmentCommands, alignment)) safe.style.textAlign = alignment;
      }
      copy(safe, node.childNodes);
      parent.append(safe);
    }
  }

  copy(result, source.content.childNodes);
  return result;
}

export function setupBodyEditor(form,original,server) {
  const editor = form.querySelector('#editor-body');
  const buttons = [...form.querySelectorAll('[data-format]')];
  const alignmentButtons = [...form.querySelectorAll('[data-text-alignment]')];
  const font = form.querySelector('[data-editor-font]');
  const insertPhotos = form.querySelector('[data-insert-body-photos]');
  const picker = form.querySelector('[data-body-photo-files]');
  const photoStatus = form.querySelector('[data-body-photo-status]');
  const drafts = new Map();
  let range;
  let photoRange;
  let preparing = false;
  const saved = typeof original?.bodyHtml === 'string' ? formattedBody(original.bodyHtml) : null;
  function loadBody(fragment) {
    for (const photo of fragment.querySelectorAll('img')) {
      const wrapper = editablePhoto(photo);
      photo.replaceWith(wrapper);
      wrapper.prepend(photo);
    }
    editor.replaceChildren(fragment);
    range = photoRange = null;
  }
  if (saved?.textContent?.trim() || saved?.querySelector('img')) {
    loadBody(saved);
  } else {
    for (const paragraph of original?.paragraphs ?? []) editor.append(el('p', '', paragraph));
  }

  function placeCaret(target) {
    editor.focus();
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(target);
    range = target.cloneRange();
  }

  function editablePhoto(photo) {
    const wrapper = el('span', 'editor-body-photo');
    wrapper.contentEditable = 'false';
    const remove = el('button', 'remove-body-photo', '사진 삭제');
    remove.type = 'button';
    remove.dataset.removeBodyPhoto = '';
    if (photo.alt) remove.setAttribute('aria-label', `본문 사진 삭제 (${photo.alt})`);
    remove.addEventListener('click', () => {
      const caret = document.createRange();
      caret.setStartBefore(wrapper);
      caret.collapse(true);
      const preview = photo.getAttribute('src');
      wrapper.remove();
      editor.dispatchEvent(new Event('input',{bubbles:true}));
      if (drafts.delete(preview)) URL.revokeObjectURL(preview);
      placeCaret(caret);
      photoStatus.textContent = '본문에서 사진을 뺐습니다.';
    });
    const alt=el('input');
    alt.type='text';
    alt.maxLength=150;
    alt.placeholder='사진 속 장면을 설명해 주세요';
    alt.setAttribute('aria-label','사진 설명');
    alt.value=photo.alt;
    alt.oninput=()=>{photo.alt=alt.value;};
    wrapper.append(alt,remove);
    return wrapper;
  }

  function rememberSelection() {
    const selection = window.getSelection();
    if (!selection.rangeCount) return;
    const selected = selection.getRangeAt(0);
    if (!editor.contains(selected.commonAncestorContainer)) return;
    range = selected.cloneRange();
    for (const button of buttons) button.setAttribute('aria-pressed', String(document.queryCommandState(button.dataset.format)));
    for (const button of alignmentButtons) {
      button.setAttribute('aria-pressed', String(document.queryCommandState(textAlignmentCommands[button.dataset.textAlignment])));
    }
  }

  function format(command, value) {
    editor.focus();
    if (range && editor.contains(range.commonAncestorContainer)) {
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    }
    document.execCommand('styleWithCSS', false, false);
    document.execCommand(command, false, value);
    rememberSelection();
  }

  iconButtons(form);
  for(const b of form.querySelectorAll('[data-block]')) {
    b.onmousedown=e=>e.preventDefault();
    b.onclick=()=>{
      if(b.dataset.block==='heading')format('formatBlock',document.queryCommandValue('formatBlock')==='h2'?'p':'h2');
      else format(b.dataset.block==='bulletList'?'insertUnorderedList':'insertOrderedList');
    };
  }
  form.querySelector('[data-link]').onclick=()=>{
    const url=prompt('연결할 주소를 입력하세요. 비우면 링크가 해제됩니다.');
    if(url===null)return;
    if(!url)return format('unlink');
    if(safeLink(url))format('createLink',safeLink(url));
    else alert('주소를 확인해 주세요.');
  };
  form.querySelector('[data-unset]').onclick=()=>format('removeFormat');
  document.addEventListener('selectionchange', rememberSelection);
  for (const button of buttons) {
    button.addEventListener('mousedown', (event) => event.preventDefault());
    button.addEventListener('click', () => format(button.dataset.format==='strike'?'strikeThrough':button.dataset.format));
  }
  for (const button of alignmentButtons) {
    button.addEventListener('mousedown', (event) => event.preventDefault());
    button.addEventListener('click', () => format(textAlignmentCommands[button.dataset.textAlignment]));
  }
  font.addEventListener('change', () => {
    if (!font.value || bodyFonts.has(font.value)) format('fontName', font.value || 'Noto Sans KR');
  });
  editor.addEventListener('paste', (event) => {
    if(event.target.closest('input'))return;
    event.preventDefault();
    const table=tableFromClipboard(event.clipboardData);
    if(table){
      document.execCommand('insertHTML',false,renderPostBody({type:'doc',content:[table,{type:'paragraph'}]}));
      return;
    }
    const files=photoFiles(event.clipboardData);
    if(files.length){
      rememberSelection();
      void addPhotos(files,range?.cloneRange());
      return;
    }
    document.execCommand('insertText', false, event.clipboardData?.getData('text/plain') ?? '');
  });
  editor.addEventListener('dragover',event=>event.preventDefault());
  editor.addEventListener('drop', event=>{
    event.preventDefault();
    const caret=document.caretRangeFromPoint?.(event.clientX,event.clientY);
    void addPhotos(photoFiles(event.dataTransfer),caret);
  });

  insertPhotos.addEventListener('mousedown', (event) => event.preventDefault());
  insertPhotos.addEventListener('click', () => {
    rememberSelection();
    photoRange = range?.cloneRange();
    picker.click();
  });
  picker.addEventListener('change', () => {
    const files = [...picker.files];
    picker.value = '';
    void addPhotos(files,photoRange);
  });
  async function addPhotos(files,at) {
    if (!files.length || preparing) return;
    preparing = insertPhotos.disabled = true;
    photoStatus.textContent = '사진을 확인하고 있습니다.';
    const inserted = document.createDocumentFragment();
    const errors = [];
    let added = 0;
    try {
      for (const file of files) {
        const preview = URL.createObjectURL(file);
        try {
          const prepared = await window.jachicoopImages.preparePhoto(file, preview);
          const photo = el('img', 'body-photo');
          photo.src = preview;
          photo.alt = '';
          const wrapper = editablePhoto(photo);
          wrapper.prepend(photo);
          drafts.set(preview, { file: prepared });
          inserted.append(wrapper);
          added++;
        } catch (error) {
          URL.revokeObjectURL(preview);
          errors.push(error.message);
        }
      }
      if (added) {
        const target = at ?? document.createRange();
        if (!at || !editor.contains(target.commonAncestorContainer)) target.selectNodeContents(editor);
        target.collapse(false);
        const last = inserted.lastChild;
        target.insertNode(inserted);
        editor.dispatchEvent(new Event('input', { bubbles: true }));
        target.setStartAfter(last);
        target.collapse(true);
        placeCaret(target);
      }
      photoStatus.textContent = [
        added ? `사진 ${added}장을 넣었습니다.` : '',
        errors.length ? `사진 ${errors.length}장을 넣지 못했습니다. ${errors[0]}` : '',
      ].filter(Boolean).join(' ');
    } finally {
      preparing = insertPhotos.disabled = false;
    }
  }

  function read() {
    if (preparing) throw new Error('사진 확인이 끝난 뒤 저장해 주세요.');
    const clean = el('div');
    clean.append(formattedBody(editor.innerHTML, drafts));
    const paragraphs = [];
    const photos = [];
    let text = '';
    function finishParagraph() {
      paragraphs.push(...text.split(/\n+/).map((line) => line.trim()).filter(Boolean));
      text = '';
    }
    function collect(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        text += node.textContent;
        return;
      }
      if (node.tagName === 'IMG') {
        finishParagraph();
        photos.push({ image: node, beforeParagraph: paragraphs.length });
        return;
      }
      const separatesText = ['P', 'DIV', 'BR', 'H2', 'LI', 'TH', 'TD'].includes(node.tagName);
      if (separatesText) finishParagraph();
      for (const child of node.childNodes) collect(child);
      if (separatesText) finishParagraph();
    }
    for (const child of clean.childNodes) collect(child);
    finishParagraph();
    if (paragraphs.join('\n').length > 6000) throw new Error('본문은 최대 6,000자까지 쓸 수 있습니다.');
    if (clean.innerHTML.length > 100000) throw new Error('본문의 서식과 사진을 조금 줄여 주세요.');
    return { clean, paragraphs, photos };
  }

  async function save({ clean, photos }, reportProgress) {
    const bodyPhotos = [];
    let selectedCover;
    for (const { image, beforeParagraph } of photos) {
      const src = image.getAttribute('src');
      const draft = drafts.get(src);
      if (draft && !draft.url) {
        const message = `본문 사진을 업로드하고 있습니다. (${bodyPhotos.length + 1}/${photos.length})`;
        photoStatus.textContent = message;
        reportProgress(message);
        try {
          draft.url = await window.jachicoopImages.uploadImage(draft.file, server);
        } catch (error) {
          photoStatus.textContent = error.message;
          throw error;
        }
      }
      const url = bodyPhotoUrl(draft?.url ?? src);
      if (!url) throw new Error('본문 사진의 주소를 확인할 수 없습니다.');
      image.src = url;
      bodyPhotos.push({ url, alt: image.alt, beforeParagraph });
      if (image.hasAttribute('data-photo-cover')) selectedCover ??= { url, alt: image.alt };
    }
    const bodyHtml = clean.innerHTML;
    if (bodyHtml.length > 100000) throw new Error('본문의 서식과 사진을 조금 줄여 주세요.');
    if (photos.length) photoStatus.textContent = '본문 사진을 모두 저장했습니다.';
    const cover = selectedCover ?? (bodyPhotos.length ? { url: bodyPhotos[0].url, alt: bodyPhotos[0].alt } : null);
    return { bodyHtml, bodyPhotos, cover };
  }

  return {
    read, save, drafts, isEmpty:()=>!editor.textContent.trim()&&!editor.querySelector('img,table'),
    snapshot:()=>({type:'legacy',html:editor.innerHTML}),
    preview:()=>read().clean.innerHTML,
    restore(doc) { loadBody(formattedBody(doc.html, drafts)); },
    insertText(lines) { for(const line of lines)editor.append(el('p','',line)); editor.dispatchEvent(new Event('input',{bubbles:true})); },
  };
}
