import { Editor } from '@tiptap/core';
import Image from '@tiptap/extension-image';
import { TextAlign } from '@tiptap/extension-text-align';
import { BackgroundColor, Color, FontFamily, FontSize, TextStyle } from '@tiptap/extension-text-style';
import StarterKit from '@tiptap/starter-kit';
import { photoAlignments, photoUrl, photoWidth, renderPostBody, textAlignments, textColor, textFontFamily, textFontSize } from './post-body.mjs';

const textCommands = { bold: 'toggleBold', underline: 'toggleUnderline' };

function initialContent(original, previousHtml) {
  const container = document.createElement('template');
  container.innerHTML = renderPostBody(original?.bodyDocument) || previousHtml;
  for (const span of container.content.querySelectorAll('[data-font]')) {
    const family = textFontFamily(span.dataset.font);
    if (family) span.style.fontFamily = family;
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
        cover: {
          default: false,
          parseHTML: (element) => element.hasAttribute('data-photo-cover'),
          renderHTML: ({ cover }) => cover ? { 'data-photo-cover': '' } : {},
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
  const textAlignmentButtons = [...form.querySelectorAll('[data-text-alignment]')];
  const font = form.querySelector('[data-editor-font]');
  const extraStyles = form.querySelector('[data-extra-text-styles]');
  const fontSize = extraStyles.querySelector('[data-font-size]');
  const colorTools = [
    { attribute: 'color', field: 'text-color', set: 'setColor', unset: 'unsetColor' },
    { attribute: 'backgroundColor', field: 'text-background', set: 'setBackgroundColor', unset: 'unsetBackgroundColor' },
  ].map((tool) => ({
    ...tool,
    picker: extraStyles.querySelector(`[data-${tool.field}]`),
    apply: extraStyles.querySelector(`[data-apply-${tool.field}]`),
    clear: extraStyles.querySelector(`[data-clear-${tool.field}]`),
  }));
  const photoTools = form.querySelector('[data-selected-photo]');
  const widths = photoTools.querySelector('[data-photo-width]');
  const photoAlt = photoTools.querySelector('[data-photo-alt]');
  const coverButton = photoTools.querySelector('[data-set-cover-photo]');
  const alignments = [...photoTools.querySelectorAll('[data-photo-alignment]')];
  const drafts = new Map();
  let position = null;
  let preparing = false;

  function updateTools(editor) {
    for (const button of format) button.setAttribute('aria-pressed', String(editor.isActive(button.dataset.format)));
    for (const button of textAlignmentButtons) {
      button.setAttribute('aria-pressed', String(editor.isActive({ textAlign: button.dataset.textAlignment })));
    }
    const textStyle = editor.getAttributes('textStyle');
    if (document.activeElement !== font) {
      const family = textFontFamily(textStyle.fontFamily);
      font.value = family === 'Pretendard Variable' ? '' : family;
    }
    if (document.activeElement !== fontSize) fontSize.value = textFontSize(textStyle.fontSize).slice(0, -2);
    for (const { attribute, picker } of colorTools) {
      const current = textColor(textStyle[attribute]);
      if (current && document.activeElement !== picker) picker.value = current;
    }
    const selected = editor.state.selection.node;
    photoTools.hidden = selected?.type.name !== 'image';
    if (photoTools.hidden) return;
    if (document.activeElement !== widths) widths.value = photoWidth(selected.attrs.width) ?? '';
    if (document.activeElement !== photoAlt) photoAlt.value = selected.attrs.alt ?? '';
    coverButton.setAttribute('aria-pressed', String(selected.attrs.cover === true));
    coverButton.textContent = selected.attrs.cover ? '대표 이미지 지정 해제' : '대표 이미지로 지정';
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
      TextStyle, FontFamily, FontSize, Color, BackgroundColor,
      TextAlign.configure({ types: ['paragraph'], alignments: [...textAlignments], defaultAlignment: 'left' }),
      imageExtension(drafts),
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
  extraStyles.hidden = false;

  const colorButtons = colorTools.flatMap(({ apply, clear }) => [apply, clear]);
  for (const button of [...format, ...textAlignmentButtons, ...colorButtons, ...alignments, coverButton, insert]) {
    button.addEventListener('mousedown', (event) => event.preventDefault());
  }
  for (const button of format) {
    button.addEventListener('click', () => editor.chain().focus()[textCommands[button.dataset.format]]().run());
  }
  for (const button of textAlignmentButtons) {
    button.addEventListener('click', () => editor.chain().focus().setTextAlign(button.dataset.textAlignment).run());
  }
  font.addEventListener('change', () => {
    const family = textFontFamily(font.value);
    if (family) editor.chain().focus().setFontFamily(family).run();
    else editor.chain().focus().unsetFontFamily().run();
  });
  fontSize.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    fontSize.blur();
  });
  fontSize.addEventListener('change', () => {
    if (!fontSize.value && !fontSize.validity.badInput) {
      editor.chain().focus().unsetFontSize().run();
      return;
    }
    const size = textFontSize(`${fontSize.value}px`);
    if (size) editor.chain().focus().setFontSize(size).run();
    else fontSize.value = textFontSize(editor.getAttributes('textStyle').fontSize).slice(0, -2);
  });
  for (const { picker, apply, clear, set, unset } of colorTools) {
    function applyColor() {
      const color = textColor(picker.value);
      if (color) editor.chain().focus()[set](color).run();
    }
    picker.addEventListener('change', applyColor);
    apply.addEventListener('click', applyColor);
    clear.addEventListener('click', () => editor.chain().focus()[unset]().run());
  }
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
  photoAlt.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    photoAlt.blur();
  });
  photoAlt.addEventListener('change', () => {
    if (editor.state.selection.node?.type.name === 'image') {
      editor.commands.updateAttributes('image', { alt: photoAlt.value.trim() });
    }
  });
  coverButton.addEventListener('click', () => {
    const { node, from } = editor.state.selection;
    if (node?.type.name !== 'image') return;
    const cover = node.attrs.cover !== true;
    editor.chain().focus().command(({ tr }) => {
      tr.doc.descendants((photo, position) => {
        if (photo.type.name !== 'image') return;
        const selected = cover && position === from;
        if (photo.attrs.cover !== selected) tr.setNodeMarkup(position, undefined, { ...photo.attrs, cover: selected });
      });
      return true;
    }).setNodeSelection(from).run();
    status.textContent = cover ? '이 사진을 대표 이미지로 지정했습니다.' : '본문 첫 사진을 대표 이미지로 사용합니다.';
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

  async function save({ bodyDocument }, reportProgress) {
    const photos = (bodyDocument.content ?? []).flatMap((node) => node.content ?? []).filter((node) => node.type === 'image');
    for (const [index, image] of photos.entries()) {
      const draft = drafts.get(image.attrs.src);
      if (draft && !draft.url) {
        const message = `본문 사진을 업로드하고 있습니다. (${index + 1}/${photos.length})`;
        status.textContent = message;
        reportProgress(message);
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
    const coverPhoto = photos.find((photo) => photo.attrs.cover === true) ?? photos[0];
    const cover = coverPhoto ? { url: coverPhoto.attrs.src, alt: coverPhoto.attrs.alt } : null;
    return { bodyDocument, bodyHtml, bodyPhotos: [], cover };
  }

  return { read, save };
}
