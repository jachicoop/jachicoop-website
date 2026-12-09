import { Editor } from 'https://cdn.jsdelivr.net/npm/@tiptap/core@3.35.2/+esm';
import Image from 'https://cdn.jsdelivr.net/npm/@tiptap/extension-image@3.35.2/+esm';
import { FontFamily, TextStyle } from 'https://cdn.jsdelivr.net/npm/@tiptap/extension-text-style@3.35.2/+esm';
import StarterKit from 'https://cdn.jsdelivr.net/npm/@tiptap/starter-kit@3.35.2/+esm';
import { photoAlignments, photoUrl, photoWidth, renderPostBody } from './post-body.mjs';

const fonts = new Set(['sans-serif', 'serif', 'monospace']);
const textCommands = { bold: 'toggleBold', underline: 'toggleUnderline' };

function initialContent(original, previousHtml) {
  const container = document.createElement('template');
  container.innerHTML = renderPostBody(original?.bodyDocument) || previousHtml;
  for (const span of container.content.querySelectorAll('[data-font]')) {
    if (fonts.has(span.dataset.font)) span.style.fontFamily = span.dataset.font;
  }
  if (container.content.textContent.trim() || container.content.querySelector('img')) return container.innerHTML;
  for (const text of original?.paragraphs ?? []) {
    const paragraph = document.createElement('p');
    paragraph.textContent = text;
    container.content.append(paragraph);
  }
  return container.innerHTML;
}

function imageExtension(drafts) {
  return Image.extend({
    addAttributes() {
      return {
        ...this.parent?.(),
        alignment: {
          default: 'left',
          parseHTML: (element) => photoAlignments.has(element.dataset.photoAlign) ? element.dataset.photoAlign : 'left',
          renderHTML: ({ alignment }) => ({ 'data-photo-align': photoAlignments.has(alignment) ? alignment : 'left' }),
        },
      };
    },
    parseHTML() {
      return [{
        tag: 'img[src]',
        getAttrs(element) {
          const src = element.getAttribute('src');
          return photoUrl(src) || drafts.has(src) ? null : false;
        },
      }];
    },
  }).configure({
    inline: true,
    HTMLAttributes: { class: 'body-photo' },
    resize: {
      enabled: true,
      directions: ['top-left', 'top-right', 'bottom-left', 'bottom-right'],
      minWidth: 28,
      minHeight: 12,
      alwaysPreserveAspectRatio: true,
    },
  });
}

export function setupTiptapBody(form, original, previousHtml, server) {
  const mount = form.querySelector('#editor-body');
  const insert = form.querySelector('[data-insert-body-photos]');
  const picker = form.querySelector('[data-body-photo-files]');
  const status = form.querySelector('[data-body-photo-status]');
  const format = [...form.querySelectorAll('[data-format]')];
  const font = form.querySelector('[data-editor-font]');
  const photoTools = form.querySelector('[data-selected-photo]');
  const widths = photoTools.querySelector('[data-photo-width]');
  const alignments = [...photoTools.querySelectorAll('[data-photo-alignment]')];
  const drafts = new Map();
  let position = null;
  let preparing = false;

  function updateTools(editor) {
    for (const button of format) button.setAttribute('aria-pressed', String(editor.isActive(button.dataset.format)));
    const selected = editor.state.selection.node;
    photoTools.hidden = selected?.type.name !== 'image';
    if (photoTools.hidden) return;
    if (document.activeElement !== widths) widths.value = photoWidth(selected.attrs.width) ?? '';
    for (const button of alignments) {
      button.setAttribute('aria-pressed', String(button.dataset.photoAlignment === selected.attrs.alignment));
    }
  }

  for (const attribute of ['contenteditable', 'role', 'aria-labelledby', 'aria-describedby', 'aria-required', 'aria-multiline']) {
    mount.removeAttribute(attribute);
  }
  mount.replaceChildren();
  const editor = new Editor({
    element: mount,
    extensions: [
      StarterKit.configure({
        blockquote: false, bulletList: false, code: false, codeBlock: false, heading: false,
        horizontalRule: false, link: false, orderedList: false, listItem: false, listKeymap: false,
      }),
      FontFamily, TextStyle, imageExtension(drafts),
    ],
    content: initialContent(original, previousHtml),
    editorProps: {
      attributes: {
        role: 'textbox', 'aria-multiline': 'true', 'aria-required': 'true',
        'aria-labelledby': 'editor-body-label', 'aria-describedby': 'editor-body-help',
      },
      handleClickOn(view, pos, node, nodePos, event) {
        if (node.type.name !== 'image' || event.target.tagName !== 'IMG') return false;
        editor.commands.setNodeSelection(nodePos);
        return true;
      },
    },
    onTransaction({ editor, transaction }) {
      if (position !== null) position = transaction.mapping.map(position);
      updateTools(editor);
    },
  });
  mount.classList.add('tiptap-body-editor');

  for (const button of [...format, ...alignments, insert]) {
    button.addEventListener('mousedown', (event) => event.preventDefault());
  }
  for (const button of format) {
    button.addEventListener('click', () => editor.chain().focus()[textCommands[button.dataset.format]]().run());
  }
  font.addEventListener('change', () => {
    if (fonts.has(font.value)) editor.chain().focus().setFontFamily(font.value).run();
    font.selectedIndex = 0;
  });
  for (const button of alignments) {
    button.addEventListener('click', () => {
      editor.chain().focus().updateAttributes('image', { alignment: button.dataset.photoAlignment }).run();
    });
  }
  widths.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    widths.blur();
  });
  widths.addEventListener('change', () => {
    const width = photoWidth(widths.value);
    if (widths.value && !width) {
      status.textContent = '사진 너비는 20~4,096px 사이의 숫자로 입력해 주세요.';
      widths.value = photoWidth(editor.state.selection.node?.attrs.width) ?? '';
      return;
    }
    editor.chain().focus().updateAttributes('image', { width, height: null }).run();
  });
  photoTools.querySelector('[data-remove-selected-photo]').addEventListener('click', () => {
    if (editor.state.selection.node?.type.name !== 'image') return;
    editor.chain().focus().deleteSelection().run();
  });

  insert.addEventListener('click', () => {
    position = editor.state.selection.to;
    picker.click();
  });
  picker.addEventListener('change', async () => {
    const files = [...picker.files];
    picker.value = '';
    if (!files.length || preparing) return;
    preparing = insert.disabled = true;
    status.textContent = '사진을 확인하고 있습니다.';
    const photos = [];
    let failed = 0;
    let reason = '';
    try {
      for (const file of files) {
        const src = URL.createObjectURL(file);
        try {
          const prepared = await window.jachicoopImages.preparePhoto(file, src);
          drafts.set(src, { file: prepared });
          photos.push({
            type: 'image',
            attrs: { src, alt: file.name.replace(/\.[^.]+$/, '').slice(0, 150), alignment: 'inline' },
          });
        } catch (error) {
          URL.revokeObjectURL(src);
          failed++;
          reason ||= error.message;
        }
      }
      if (photos.length) {
        const at = position ?? editor.state.selection.to;
        editor.chain().focus().setTextSelection(at).insertContent(photos).run();
      }
      status.textContent = [
        photos.length ? `사진 ${photos.length}장을 넣었습니다.` : '',
        failed ? `사진 ${failed}장을 넣지 못했습니다. ${reason}` : '',
      ].filter(Boolean).join(' ');
    } finally {
      position = null;
      preparing = insert.disabled = false;
    }
  });
  updateTools(editor);

  function read() {
    if (preparing) throw new Error('사진 확인이 끝난 뒤 저장해 주세요.');
    const bodyDocument = editor.getJSON();
    const paragraphs = editor.getText({ blockSeparator: '\n', textSerializers: { image: () => ' ' } })
      .split(/\n+/).map((line) => line.trim()).filter(Boolean);
    if (paragraphs.join('\n').length > 6000) throw new Error('본문은 최대 6,000자까지 쓸 수 있습니다.');
    if (JSON.stringify(bodyDocument).length > 100000) throw new Error('본문의 서식과 사진을 조금 줄여 주세요.');
    return { bodyDocument, paragraphs };
  }

  async function save({ bodyDocument }) {
    const photos = (bodyDocument.content ?? []).flatMap((node) => node.content ?? []).filter((node) => node.type === 'image');
    for (const [index, image] of photos.entries()) {
      const draft = drafts.get(image.attrs.src);
      if (draft && !draft.url) {
        status.textContent = `본문 사진을 저장하고 있습니다. (${index + 1}/${photos.length})`;
        try {
          draft.url = await window.jachicoopImages.uploadImage(draft.file, server);
        } catch (error) {
          status.textContent = error.message;
          throw error;
        }
      }
      const src = photoUrl(draft?.url ?? image.attrs.src);
      if (!src) throw new Error('본문 사진의 주소를 확인할 수 없습니다.');
      image.attrs.src = src;
    }
    const bodyHtml = renderPostBody(bodyDocument);
    if (bodyHtml.length > 100000) throw new Error('본문의 서식과 사진을 조금 줄여 주세요.');
    if (photos.length) status.textContent = '본문 사진을 모두 저장했습니다.';
    return { bodyDocument, bodyHtml, bodyPhotos: [] };
  }

  return { read, save };
}
