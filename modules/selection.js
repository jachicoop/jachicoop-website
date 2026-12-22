import {posToDOMRect} from '@tiptap/core';

export function copyFormattingToolbar(toolbar) {
  const menu = toolbar.cloneNode(true);
  menu.hidden = true;
  menu.removeAttribute('data-post-text-formatting');
  menu.classList.add('post-selection-formatting');
  menu.setAttribute('role', 'group');
  menu.setAttribute('aria-label', '선택한 글자 서식');
  for (const control of menu.querySelectorAll('[data-insert-body-photos], [data-body-photo-files]')) control.remove();
  for (const control of menu.querySelectorAll('[id]')) control.id += '-selection';
  for (const label of menu.querySelectorAll('label[for]')) label.htmlFor += '-selection';
  return menu;
}

export function followTextSelection(editor, menu, mount) {
  const lifecycle = new AbortController();
  const { signal } = lifecycle;
  const viewport = window.visualViewport;
  const header = document.querySelector('.site-header');
  let frame = 0;
  let dragging = false;

  function updatePosition() {
    frame = 0;
    const { selection, doc } = editor.state;
    const focused = editor.view.hasFocus() || menu.contains(document.activeElement);
    if (dragging || !focused || selection.empty || selection.node || !doc.textBetween(selection.from, selection.to).trim()) {
      menu.hidden = true;
      return;
    }

    const offsetTop = viewport?.offsetTop ?? 0;
    const offsetLeft = viewport?.offsetLeft ?? 0;
    const left = offsetLeft + 8;
    const right = offsetLeft + (viewport?.width ?? window.innerWidth) - 8;
    const top = Math.max(offsetTop, header?.getBoundingClientRect().bottom ?? 0) + 8;
    const bottom = offsetTop + (viewport?.height ?? window.innerHeight) - 8;
    const selected = posToDOMRect(editor.view, selection.from, selection.to);
    const box = mount.getBoundingClientRect();
    if (bottom <= top || selected.bottom < Math.max(box.top,top) || selected.top > Math.min(box.bottom,bottom)) {
      menu.hidden = true;
      return;
    }

    menu.style.setProperty('--selection-width', `${right - left}px`);
    menu.style.maxHeight = `${bottom - top}px`;
    menu.hidden = false;
    const { width, height } = menu.getBoundingClientRect();
    const x = (selected.left + selected.right - width) / 2;
    const above = selected.top - height - 8;
    const below = selected.bottom + 8;
    const y = above >= top ? above : below;
    menu.style.left = `${Math.max(left, Math.min(x, right - width))}px`;
    menu.style.top = `${Math.max(top, Math.min(y, bottom - height))}px`;
  }

  function schedulePosition() {
    if (!frame) frame = requestAnimationFrame(updatePosition);
  }

  function stopDragging() {
    if (!dragging) return;
    dragging = false;
    schedulePosition();
  }

  mount.addEventListener('pointerdown', () => {
    dragging = true;
    schedulePosition();
  }, { signal });
  window.addEventListener('pointerup', stopDragging, { signal });
  window.addEventListener('pointercancel', stopDragging, { signal });
  window.addEventListener('scroll', schedulePosition, { signal, passive: true, capture: true });
  window.addEventListener('resize', schedulePosition, { signal, passive: true });
  viewport?.addEventListener('resize', schedulePosition, { signal, passive: true });
  viewport?.addEventListener('scroll', schedulePosition, { signal, passive: true });
  menu.addEventListener('focusin', schedulePosition, { signal });
  menu.addEventListener('focusout', schedulePosition, { signal });
  menu.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    editor.commands.focus(editor.state.selection.head);
    menu.hidden = true;
  }, { signal });
  editor.on('selectionUpdate', schedulePosition);
  editor.on('update', schedulePosition);
  editor.on('focus', schedulePosition);
  editor.on('blur', schedulePosition);
  editor.on('destroy', () => {
    lifecycle.abort();
    cancelAnimationFrame(frame);
    menu.remove();
  });
}

export function textFormattingTools(toolbar) {
  const extraStyles = toolbar.querySelector('[data-extra-text-styles]');
  return {
    format: [...toolbar.querySelectorAll('[data-format]')],
    font: toolbar.querySelector('[data-editor-font]'),
    fontSize: extraStyles.querySelector('[data-font-size]'),
    extraStyles,
    colorTools: [
      { attribute: 'color', field: 'text-color', set: 'setColor', unset: 'unsetColor' },
      { attribute: 'backgroundColor', field: 'text-background', set: 'setBackgroundColor', unset: 'unsetBackgroundColor' },
    ].map((tool) => ({
      ...tool,
      picker: extraStyles.querySelector(`[data-${tool.field}]`),
      apply: extraStyles.querySelector(`[data-apply-${tool.field}]`),
      clear: extraStyles.querySelector(`[data-clear-${tool.field}]`),
    })),
  };
}
