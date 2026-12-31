import { collageNode, configureGroup, clearCovers } from './modules/collage.js';
import { iconButtons, editLink, shortcuts } from './modules/toolbar.js';
import { imagesOf, safeLink } from './post-body.mjs';
import {copyFormattingToolbar,followTextSelection,textFormattingTools} from './modules/selection.js';
import { Editor, Node as TiptapNode } from '@tiptap/core';
import {tableFromClipboard, photoFiles} from './modules/paste.js';
import Image from '@tiptap/extension-image';
import { TextAlign } from '@tiptap/extension-text-align';
import { BackgroundColor, Color, FontFamily, FontSize, TextStyle } from '@tiptap/extension-text-style';
import StarterKit from '@tiptap/starter-kit';
import { photoAlignments, photoUrl, photoWidth, renderPostBody, textAlignments, textColor, textFontFamily, textFontSize } from './post-body.mjs';

const textCommands = { bold:'toggleBold', underline:'toggleUnderline', italic:'toggleItalic', strike:'toggleStrike' };

// Only the structural table elements are allowed. Clipboard CSS and event handlers are discarded.
const tableNodes=[
  TiptapNode.create({name:'table',group:'block',content:'tableRow+',isolating:true,
    parseHTML:()=>[{tag:'table'}],
    renderHTML:()=>['div',{class:'post-table'},['table',['tbody',0]]]}),
  TiptapNode.create({name:'tableRow',content:'(tableHeader | tableCell)+',
    parseHTML:()=>[{tag:'tr'}],renderHTML:()=>['tr',0]}),
  ...['th','td'].map(tag=>TiptapNode.create({
    name:tag==='th'?'tableHeader':'tableCell',content:'paragraph+',isolating:true,
    addAttributes:()=>({colspan:{default:1,parseHTML:el=>el.colSpan},rowspan:{default:1,parseHTML:el=>el.rowSpan}}),
    parseHTML:()=>[{tag}],renderHTML:({HTMLAttributes})=>[tag,HTMLAttributes,0]
  })),
];

function initialContent(original, previousHtml) {
  // Re-parsing HTML would discard the collage attributes.
  if (original?.bodyDocument?.type==='doc') return original.bodyDocument;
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
  const toolbar = form.querySelector('[data-post-text-formatting]');
  iconButtons(form);
  const selectionToolbar = copyFormattingToolbar(toolbar);
  const textToolbars = [toolbar, selectionToolbar].map(textFormattingTools);
  const textAlignmentButtons = [...form.querySelectorAll('[data-text-alignment]')];
  const blocks = [...form.querySelectorAll('[data-block]')];
  const photoTools = form.querySelector('[data-selected-photo]');
  const widths = photoTools.querySelector('[data-photo-width]');
  const photoAlt = photoTools.querySelector('[data-photo-alt]');
  const coverButton = photoTools.querySelector('[data-set-cover-photo]');
  const alignments = [...photoTools.querySelectorAll('[data-photo-alignment]')];
  const drafts = new Map();
  let position = null;
  let preparing = false;

  function updateTools(editor) {
    for (const button of blocks) button.setAttribute('aria-pressed',String(editor.isActive(button.dataset.block)));
    for (const button of textAlignmentButtons) {
      button.setAttribute('aria-pressed', String(editor.isActive({ textAlign: button.dataset.textAlignment })));
    }
    const textStyle = editor.getAttributes('textStyle');
    const family = textFontFamily(textStyle.fontFamily);
    for (const { format, font, fontSize, colorTools } of textToolbars) {
      for (const button of format) button.setAttribute('aria-pressed', String(editor.isActive(button.dataset.format)));
      if (document.activeElement !== font) font.value = family === 'sans-serif' ? '' : family;
      if (document.activeElement !== fontSize) fontSize.value = textFontSize(textStyle.fontSize).slice(0, -2);
      for (const { attribute, picker } of colorTools) {
        const current = textColor(textStyle[attribute]);
        if (current && document.activeElement !== picker) picker.value = current;
      }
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
        blockquote: false, code: false, codeBlock: false, heading: {levels:[2]},
        horizontalRule: false,
        link: { openOnClick:false, autolink:true, linkOnPaste:true, defaultProtocol:'https',
          isAllowedUri:value=>Boolean(safeLink(value)) },
      }),
      TextStyle, FontFamily, FontSize, Color, BackgroundColor,
      TextAlign.configure({ types: ['paragraph','heading'], alignments: [...textAlignments], defaultAlignment: 'left' }),
      ...tableNodes,
      imageExtension(drafts), collageNode(drafts),
    ],
    content: initialContent(original, previousHtml),
    editorProps: {
      attributes: {
        role: 'textbox', 'aria-multiline': 'true', 'aria-required': 'true',
        'aria-labelledby': 'editor-body-label', 'aria-describedby': 'editor-body-help',
      },
      handleKeyDown: (_,event)=>shortcuts(editor,event),
      handlePaste(view,event) {
        const table=tableFromClipboard(event.clipboardData);
        if(table) {
          editor.chain().focus().insertContent([table,{type:'paragraph'}]).run();
          return true;
        }
        const files=photoFiles(event.clipboardData);
        if(!files.length)return false;
        void addPhotos(files,view.state.selection.to);
        return true;
      },
      handleDrop(view,event,_slice,moved) {
        if(moved)return false;
        const files=photoFiles(event.dataTransfer);
        if(!files.length)return false;
        const hit=view.posAtCoords({left:event.clientX,top:event.clientY});
        void addPhotos(files,hit?.pos ?? view.state.selection.to);
        return true;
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
  for (const b of blocks) {
    b.onmousedown=e=>e.preventDefault();
    b.onclick=()=>{
      const chain=editor.chain().focus();
      if(b.dataset.block==='heading')chain.toggleHeading({level:2}).run();
      if(b.dataset.block==='bulletList')chain.toggleBulletList().run();
      if(b.dataset.block==='orderedList')chain.toggleOrderedList().run();
    };
  }

  for (const tools of [toolbar,selectionToolbar]) {
    for (const b of tools.querySelectorAll('[data-link],[data-unset]')) b.onmousedown=e=>e.preventDefault();
    tools.querySelector('[data-link]').onclick=()=>editLink(editor);
    tools.querySelector('[data-unset]').onclick=()=>editor.chain().focus().unsetAllMarks().unsetTextAlign().run();
  }
  for (const button of [...textAlignmentButtons, ...alignments, coverButton, insert]) {
    button.addEventListener('mousedown', (event) => event.preventDefault());
  }
  for (const button of textAlignmentButtons) {
    button.addEventListener('click', () => editor.chain().focus().setTextAlign(button.dataset.textAlignment).run());
  }
  for (const { format, font, fontSize, colorTools, extraStyles } of textToolbars) {
    extraStyles.hidden = false;
    for (const button of format) {
      button.addEventListener('mousedown', (event) => event.preventDefault());
      button.addEventListener('click', () => editor.chain().focus()[textCommands[button.dataset.format]]().run());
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
      apply.addEventListener('mousedown', (event) => event.preventDefault());
      clear.addEventListener('mousedown', (event) => event.preventDefault());
      picker.addEventListener('change', applyColor);
      apply.addEventListener('click', applyColor);
      clear.addEventListener('click', () => editor.chain().focus()[unset]().run());
    }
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
  photoAlt.addEventListener('input', () => {
    const {from,node} = editor.state.selection;
    if (node?.type.name === 'image') {
      // Updating an image replaces the node. Keep it selected while the input has focus.
      editor.chain().updateAttributes('image', {alt:photoAlt.value.trim()}).setNodeSelection(from).run();
    }
  });
  coverButton.addEventListener('click', () => {
    const { node, from } = editor.state.selection;
    if (node?.type.name !== 'image') return;
    const cover = node.attrs.cover !== true;
    if (cover) clearCovers(editor);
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
  picker.addEventListener('change', () => {
    const files = [...picker.files];
    picker.value = '';
    void addPhotos(files,position);
  });
  async function addPhotos(files,atPosition) {
    if (!files.length || preparing) return;
    position=atPosition;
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
            attrs: { src, alt: '', alignment: 'inline', width: Math.max(60,Math.round(mount.clientWidth*0.65)) },
          });
          const img = new window.Image();
          img.src = src;
          await img.decode().catch(()=>{});
          if(img.naturalHeight>0)photos.at(-1).attrs.ratio=img.naturalWidth/img.naturalHeight;
        } catch (error) {
          URL.revokeObjectURL(src);
          failed++;
          reason ||= error.message;
        }
      }
      if (photos.length) {
        const at = position ?? editor.state.selection.to;
        if (photos.length === 1) {
          delete photos[0].attrs.ratio;
          editor.chain().focus().setTextSelection(at).insertContent(photos).run();
        }
        else configureGroup(editor,drafts,at,{photos:photos.map(p=>p.attrs)});
      }
      status.textContent = [
        photos.length ? `사진 ${photos.length}장을 준비했습니다.` : '',
        failed ? `사진 ${failed}장을 넣지 못했습니다. ${reason}` : '',
      ].filter(Boolean).join(' ');
    } finally {
      position = null;
      preparing = insert.disabled = false;
    }
  }
  updateTools(editor);
  mount.after(selectionToolbar);
  followTextSelection(editor, selectionToolbar, mount);

  function read() {
    if (preparing) throw new Error('사진 확인이 끝난 뒤 저장해 주세요.');
    const bodyDocument = structuredClone(editor.getJSON());
    const paragraphs = editor.getText({ blockSeparator: '\n', textSerializers: { image: () => ' ' } })
      .split(/\n+/).map((line) => line.trim()).filter(Boolean);
    if (paragraphs.join('\n').length > 6000) throw new Error('본문은 최대 6,000자까지 쓸 수 있습니다.');
    if (JSON.stringify(bodyDocument).length > 100000) throw new Error('본문의 서식과 사진을 조금 줄여 주세요.');
    return { bodyDocument, paragraphs };
  }

  async function save({ bodyDocument }, reportProgress) {
    const photos = imagesOf(bodyDocument).map(attrs=>({attrs}));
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

  return {
    read, save, editor, drafts, isEmpty:()=>editor.isEmpty,
    snapshot:()=>editor.getJSON(),
    preview:()=>renderPostBody(editor.getJSON(),drafts),
    restore(doc){ editor.commands.setContent(doc); },
    insertText(lines){
      editor.chain().focus().insertContentAt(editor.state.doc.content.size,lines.map(text=>({
        type:'paragraph',content:text?[{type:'text',text}]:[],
      }))).run();
    },
  };
}
