import {el,formattedBody,setupBodyEditor} from './modules/legacy-body.js';
import { href as detailHref, ordered, boards, todayInKorea, statusOf, recruitmentNotice, pinned, published } from './modules/posts.js';
import { boardView } from './modules/board.js?v=1222b';
import { renderPostBody, setPhotoSource } from './post-body.mjs';
import { manualSummary, postText, recruitmentDateError } from './modules/post-fields.js';
import { setupAttachments, readAttachments } from './modules/attachments.js';
import catalog from './modules/catalog.js';
'use strict';

(() => {
  const storagePrefix = 'jachicoop-preview-post:';
  const postIdFormat = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  const server = window.jachicoopServer;
  const isAdmin = () => Boolean(server?.isAdmin);
  const params = new URLSearchParams(location.search);

  function httpsUrl(value) {
    try {
      const url = new URL(value);
      if (url.protocol === 'https:' && !url.username && !url.password) return url.href;
    } catch {
      return '';
    }
    return '';
  }

  function safeImage(value) {
    if (typeof value !== 'string') return '';
    const uploaded = /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=]+$/i;
    if (value.length <= 700000 && uploaded.test(value)) return value;
    if (/^[a-z0-9_-]+\.(?:png|jpe?g|webp)$/i.test(value)) return value;
    return httpsUrl(value);
  }

  function dateLabel(value) {
    return typeof value === 'string' ? value.slice(0, 10).replaceAll('-', '.') : '';
  }

  function readLegacyPosts() {
    const posts = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key?.startsWith(storagePrefix)) continue;
        let post;
        try {
          post = JSON.parse(localStorage.getItem(key));
        } catch {
          continue;
        }
        if (!post || typeof post.id !== 'string' || !postIdFormat.test(post.id) || key !== storagePrefix + post.id) continue;
        if (post.deleted === true || (Object.hasOwn(boards, post.kind)
          && typeof post.title === 'string' && typeof post.topic === 'string' && typeof post.summary === 'string'
          && typeof post.date === 'string' && typeof post.publishedAt === 'string'
          && Array.isArray(post.paragraphs) && post.paragraphs.every((text) => typeof text === 'string'))) {
          posts.push(post);
        }
      }
    } catch {
      // Public content remains available when the browser blocks storage.
    }
    return posts;
  }

  const readPostEntries = () => Array.isArray(server?.content?.posts) ? server.content.posts : [];
  const readPosts = () => readPostEntries().filter((post) => !post.deleted);
  const deletedPostIds = (entries = readPostEntries()) => new Set(entries.filter((post) => post.deleted).map((post) => post.id));
  window.jachicoopPosts = readPosts;
  window.jachicoopDeletedPostIds = deletedPostIds;
  window.jachicoopLegacyPosts = readLegacyPosts;

  function newId(prefix) {
    return `${prefix}-${crypto.getRandomValues(new Uint32Array(3)).join('-')}`;
  }

  function attachmentsFor(post) {
    if (!Array.isArray(post?.attachments)) return [];
    return post.attachments
      .filter((item) => typeof item?.name === 'string' && httpsUrl(item.url))
      .map(({ name, url }) => ({ name, url: httpsUrl(url) }));
  }

  function recruitmentBadge(status) {
    return el('span', 'recruitment-status '+(status === '모집 중' ? 'is-open':'is-closed'), status);
  }

  function photoFor(post, source, width, height, sizes) {
    const photo = el('img');
    photo.alt = typeof post.alt === 'string' ? post.alt : post.title;
    photo.width = width;
    photo.height = height;
    photo.loading = 'lazy';
    photo.referrerPolicy = 'no-referrer';
    setPhotoSource(photo, source, sizes);
    photo.addEventListener('error', () => { photo.hidden = true; });
    return photo;
  }

  function cardFor(post) {
    const card = el('article', 'story');
    Object.assign(card.dataset, {
      boardPost: '', postId: post.id, publishedAt: post.publishedAt, date: post.date,
      topic: post.topic, search: [post.title, post.topic, post.summary, ...post.paragraphs].join(' '),
    });
    const link = el('a', 'story-card');
    link.href = detailHref(post.id);
    link.setAttribute('aria-label', post.title);
    const photo = safeImage(post.image);
    const coverStyle = !photo ? 'story-type' : (post.kind === 'activity' ? '' : 'document-media');
    const cover = el('span', `story-media ${coverStyle}`.trim());
    const sizes = 'auto, (max-width: 570px) calc(100vw - 40px), (max-width: 1240px) 33vw, 400px';
    cover.append(photo ? photoFor(post, photo, 680, 420, sizes) : el('span', '', boards[post.kind].title));
    const copy = el('div', 'story-copy');
    const meta = el('p', 'meta');
    const date = el('time', '', dateLabel(post.date));
    date.dateTime = post.date;
    const tags = el('span', 'meta-tags');
    if (pinned(post,todayInKorea())) tags.append(el('span','pin-tag','고정'));
    tags.append(el('span', '', post.topic));
    if (post.kind === 'recruitment') tags.append(recruitmentBadge(statusOf(post)));
    meta.append(tags, date);
    copy.append(meta, el('h3', '', post.title), el('p', '', post.summary));
    link.append(cover, copy);
    card.append(link);
    return card;
  }

  const newest = document.querySelector('[data-home-newest]');

  // Rank all eligible posts before limiting the list so other events can fill spare slots.
  function showHome(entries) {
    const ready = server.contentStatus === 'ready';
    const loading = server.contentStatus === 'loading';
    const posts = ready ? published(entries) : [];
    const recent = ordered(posts, null, true).slice(0, Number(newest.dataset.limit));

    newest.setAttribute('aria-busy', String(loading));
    if (recent.length) {
      newest.replaceChildren(...recent.map(cardFor));
    } else {
      const fallback = loading ? '최근 글을 불러오는 중입니다.' : '글을 불러오지 못했습니다. 위의 게시판에서 확인해 주세요.';
      newest.replaceChildren(el('p', '', ready ? '등록된 글이 없습니다.' : fallback));
    }

    for (const row of document.querySelectorAll('.resources [data-feed]')) {
      const kind = row.dataset.feed;
      const latest = ordered(posts, kind, true).slice(0, kind === 'publication' ? 2 : 1);
      row.replaceChildren(...latest.map(post => {
        const link = el('a', 'resource-item', post.title);
        link.href = detailHref(post.id);
        const cover = kind === 'publication' && safeImage(post.image);
        if (cover) {
          const photo = photoFor(post, cover, 96, 128, '96px');
          photo.alt = '';
          link.prepend(photo);
        }
        return link;
      }));
    }
  }

  const grid = document.querySelector('[data-local-board]');
  const showBoard = grid && boardView(grid,cardFor);

  function addFacts(body, facts, closed) {
    const list = el('dl', 'entry-facts');
    for (const [label, value] of facts) {
      if (typeof value !== 'string' || !value) continue;
      const fact = el('div');
      fact.append(el('dt', '', label), el('dd', '', value));
      list.append(fact);
    }
    if (typeof closed === 'string') {
      const fact = el('div');
      const value = el('dd');
      value.append(recruitmentBadge(closed));
      fact.append(el('dt', '', '모집 상태'), value);
      list.append(fact);
    }
    if (list.children.length) body.append(list);
  }

  function appendLink(actions, rawUrl, label, style = 'text-link', allowLocal = false) {
    const url = httpsUrl(rawUrl) || (allowLocal && /^[a-z0-9_-]+\.(?:pdf|png|jpe?g|webp)$/i.test(rawUrl) ? rawUrl : '');
    if (!url) return;
    const link = el('a', style, label);
    link.href = url;
    link.rel = 'noreferrer';
    actions.append(link);
    return link;
  }

  const entryPage = document.querySelector('[data-local-post]');
  const initialEntry = entryPage?.cloneNode(true);
  const initialTitle = document.title;
  let entryChanged = false;

  function drawAttachments(body, attachments) {
    if (!attachments.length) return;
    const section = el('section', 'post-attachments');
    const items = el('ul');
    for (const { url, name } of attachments) {
      const item = el('li');
      appendLink(item, url, `${name} 열기`, 'button button-outline button-small');
      items.append(item);
    }
    section.append(el('h2', '', '첨부파일'), items);
    body.append(section);
  }

  function drawDeletedEntry(page) {
    entryChanged = true;
    document.title = '삭제된 게시글 | 길잡이';
    page.querySelector('[data-entry-title]').textContent = '삭제된 게시글';
    const crumb = page.querySelector('[data-entry-crumb]');
    if (crumb) crumb.textContent = '삭제된 게시글';
    page.querySelector('[data-entry-meta]').hidden = true;
    page.querySelector('[data-entry-summary]').hidden = true;
    page.querySelector('[data-entry-edit]')?.remove();
    page.querySelector('[data-entry-body]').replaceChildren(el('p', '', '이 게시글은 삭제되었습니다.'));
  }

  function drawEntry(page, post) {
    if (!page || !post) return;
    entryChanged = true;
    const board = boards[post.kind];
    document.title = `${post.title} | 길잡이`;
    page.querySelector('[data-entry-title]').textContent = post.title;
    const crumb = page.querySelector('[data-entry-crumb]');
    if (crumb) crumb.textContent = post.title;
    const boardLink = page.querySelector('[data-entry-board]');
    boardLink.href = board.href;
    boardLink.textContent = board.title;
    const meta = page.querySelector('[data-entry-meta]');
    meta.replaceChildren(el('span'), ` ${post.topic} · ${dateLabel(post.date)}`);
    meta.hidden = false;
    const summary = page.querySelector('[data-entry-summary]');
    summary.textContent = manualSummary(post);
    summary.hidden = !summary.textContent;
    const body = page.querySelector('[data-entry-body]');
    const nav = page.querySelector('[data-post-nav]');
    nav.querySelector('[data-post-back]').href = board.href;
    if (!nav.querySelector('[data-entry-edit]')) {
      const edit = el('a', 'button button-outline button-small', '글 수정');
      edit.href = `admin-posts.html?edit=${encodeURIComponent(post.id)}`;
      edit.dataset.entryEdit = '';
      edit.dataset.adminOnly = '';
      edit.hidden = !isAdmin();
      nav.append(edit);
    }
    body.replaceChildren();
    drawContent(body,post);
  }

  function drawContent(body,post,previewHtml) {
    const board = boards[post.kind];
    const image = safeImage(post.image);
    if (image && post.coverFromBody !== true) {
      const figure = el('figure', 'post-photo');
      figure.append(photoFor(post, image, 960, 540));
      if (post.kind !== 'activity') figure.append(el('figcaption', '', board.image));
      body.append(figure);
    }

    const actions = el('div', 'detail-actions');
    if (post.kind === 'recruitment') {
      const info = post.recruitment ?? {};
      const closed = statusOf(post);
      addFacts(body, [
        ['행사 일정', [dateLabel(post.date), info.eventTime].filter(Boolean).join(' ')],
        ['장소', info.place], ['대상', info.audience], ['신청 마감일', dateLabel(info.deadline)],
      ], closed);
      const notice = recruitmentNotice(closed);
      if (notice) body.append(el('p', 'application-notice', notice));
      if (closed === '모집 중' && httpsUrl(info.applicationUrl)) {
        const application = el('div', 'post-application');
        appendLink(application, info.applicationUrl, '신청하기', 'button');
        body.append(application);
      }
    } else if (post.kind === 'publication') {
      const info = post.publication ?? {};
      addFacts(body, [
        [info.dateLabel || '발간일', dateLabel(post.date)], ['발행처', info.publisher], ['열람 안내', info.accessText],
      ]);
      appendLink(actions, info.fileUrl, '발간물 열기', 'button', true);
      appendLink(actions, info.previewUrl, info.previewLabel || '미리 읽기', 'text-link', true);
      if (info.previewLabel === '표지 크게 보기') {
        const download = appendLink(actions, info.previewUrl, '표지 이미지 내려받기 ↓', 'text-link', true);
        if (download) download.download = '';
      }
    }
    const rendered = previewHtml ?? renderPostBody(post.bodyDocument, undefined, {responsive:true});
    const rich = !rendered && typeof post.bodyHtml === 'string' && formattedBody(post.bodyHtml, undefined, {responsive:true});
    if (rendered || rich?.textContent?.trim() || (post.photoOnly && rich?.querySelector('img'))) {
      const container = el('div', 'rich-body');
      if (rendered) container.innerHTML = rendered;
      else container.append(rich);
      body.append(container);
    } else if (!post.photoOnly) {
      for (const paragraph of post.paragraphs) body.append(el('p', '', paragraph));
    }
    drawAttachments(body, attachmentsFor(post));
    appendLink(actions, post.sourceUrl, post.sourceLabel || '관련 자료 보기');
    if (actions.children.length) body.append(actions);
  }

  async function setupEditor(form, enhancedBody) {
    const field = form.elements;
    const status = form.querySelector('[data-editor-status]');
    const submit = form.querySelector('button[type="submit"]');
    // A failed editor import must never send draft fields as a URL query.
    form.addEventListener('submit', event => event.preventDefault());
    const deleteButton = form.querySelector('[data-editor-delete]');
    const deleteDialog = form.parentElement.querySelector('[data-delete-dialog]');
    const saveDialog = form.parentElement.querySelector('[data-save-dialog]');
    const saveTitle = saveDialog.querySelector('h2');
    const savePhase = saveDialog.querySelector('[role="status"]');
    const requested = params.get('board');
    const editId = params.get('edit');

    const saved = editId && readPostEntries().find((post) => post.id === editId);
    const original = editId && !saved?.deleted && (saved || catalog.find((post) => post.id === editId));
    const expected = original?._revision ?? null;
    if (editId && !original) {
      form.remove();
      document.querySelector('[data-editor-missing]').hidden = false;
      return;
    }
    let bodyEditor;
    if (enhancedBody) {
      const mount = form.querySelector('#editor-body');
      const defaultMount = mount.cloneNode(false);
      const previousHtml = el('div');
      if (typeof original?.bodyHtml === 'string') previousHtml.append(formattedBody(original.bodyHtml));
      try {
        bodyEditor = enhancedBody(form, original, previousHtml.innerHTML, server);
      } catch (error) {
        console.error('Unable to start post editor', error);
        mount.replaceWith(defaultMount);
      }
    }
    if (!bodyEditor && form.querySelector('[data-selected-photo]')) {
      form.querySelector('[data-body-photo-status]').textContent = '사진 편집 도구를 불러오지 못했습니다. 기본 편집기로 글을 쓸 수 있습니다.';
    }
    if (!bodyEditor && original?.bodyDocument) {
      form.querySelector('[data-body-photo-status]').textContent='편집기를 불러오지 못했습니다. 서식 보호를 위해 수정을 중지했습니다. 연결을 확인한 뒤 새로고침해 주세요.';
      return;
    }
    bodyEditor ??= setupBodyEditor(form, original, server);
    if (Object.hasOwn(boards, requested)) field.kind.value = requested;
    field.date.value = field.kind.value === 'recruitment' ? '' : todayInKorea();
    if (original) {
      submit.textContent = '수정 내용 게시';
      document.querySelector('[data-editor-title]').textContent = '게시글 수정';
      document.title = '게시글 수정 | 길잡이';
      field.kind.value = original.kind;
      for (const key of ['title', 'topic', 'date']) field[key].value = original[key] || '';
      field.summary.value = manualSummary(original);
      if (original.recruitment) {
        for (const key of ['place', 'audience', 'deadline', 'eventTime', 'applicationUrl']) {
          field[key].value = original.recruitment[key] || '';
        }
      }
      if (original.publication) {
        field.publisher.value = original.publication.publisher || field.publisher.defaultValue;
        field.accessText.value = original.publication.accessText || '';
        for (const key of ['fileUrl', 'previewUrl']) field[key].value = httpsUrl(original.publication[key]);
      }
      const back = form.querySelector('[data-editor-back]');
      back.textContent = '게시글로 돌아가기';
    }

    field.pinned.checked = Boolean(original?.pinned);
    field.pinEnd.value = original?.pinEnd || '';
    field.feature.checked = original?.feature !== false;
    field.opens.value = original?.recruitment?.opens || '';
    field.closed.checked = Boolean(original?.recruitment?.closed);

    const restoreAttachments = setupAttachments(form,attachmentsFor(original || {}));
    let currentKind = field.kind.value;
    const dates = new Map(Object.entries(original?.boardDates || {}));
    if (original) dates.set(original.kind, original.date);
    const moveNote = form.querySelector('[data-move-note]');
    function updateTopics() {
      const counts = new Map();
      for (const post of published(readPostEntries())) {
        const tag = typeof post.topic==='string' ? post.topic.trim() : '';
        if (post.kind===field.kind.value && tag && tag.length<=30) counts.set(tag,(counts.get(tag)||0)+1);
      }
      const sorted = [...counts.keys()].sort((a,b)=>counts.get(b)-counts.get(a)||a.localeCompare(b,'ko'));
      form.querySelector('#board-topics').replaceChildren(...sorted.map(t=>new Option(t,t)));
      form.querySelector('[data-topic-hints]').replaceChildren(...sorted.slice(0,4).map(tag=>{
        const choice=el('button','',tag);
        choice.type='button';
        choice.onclick=()=>{
          field.topic.value=tag;
          field.topic.dispatchEvent(new Event('input',{bubbles:true}));
        };
        return choice;
      }));
    }
    window.addEventListener('jachicoop-content',updateTopics);
    const dateFields = [field.date, field.opens, field.deadline];
    function clearDateError() {
      for (const input of dateFields) {
        input.removeAttribute('aria-invalid');
        input.removeAttribute('aria-describedby');
      }
      form.querySelector('#posting-date-error')?.remove();
    }
    function markDateError(input, reason) {
      clearDateError();
      const note = el('small', 'posting-date-error', reason);
      note.id = 'posting-date-error';
      note.setAttribute('role', 'alert');
      input.after(note);
      input.setAttribute('aria-invalid', 'true');
      input.setAttribute('aria-describedby', note.id);
      input.focus({preventScroll:true});
      input.scrollIntoView({block:'center'});
    }
    for (const input of dateFields) {
      input.addEventListener('input', clearDateError);
      input.addEventListener('invalid', event => {
        if (currentKind !== 'recruitment') return;
        // Native tooltips cover the inline explanation on narrow screens.
        event.preventDefault();
        if (form.querySelector('input:invalid, select:invalid, textarea:invalid') !== input) return;
        if (input.validity.badInput) markDateError(input, '연도, 월, 일을 모두 입력해 주세요.');
        else if (input.validity.valueMissing) markDateError(input,
          input === field.date ? '행사 날짜를 입력해 주세요.' : '신청 마감일을 입력해 주세요.');
      });
    }
    function updateFields(restored) {
      clearDateError();
      if (restored) restoreAttachments(!Object.hasOwn(restored,'attachmentNames'));
      const kind = field.kind.value;
      currentKind = kind;
      const board = boards[kind];
      updateTopics();
      const moving = original && original.kind !== kind;
      moveNote.hidden = !moving;
      moveNote.textContent = moving ? `수정 내용을 게시하면 ‘${boards[original.kind].title}’에서 ‘${board.title}’으로 옮겨집니다. 글 주소는 그대로입니다. 날짜와 태그를 확인해 주세요.` : '';
      for (const section of form.querySelectorAll('[data-editor-kind]')) {
        const visible = section.dataset.editorKind === kind;
        section.hidden = !visible;
        section.disabled = !visible;
      }
      form.querySelector('[data-editor-date-label]').textContent = board.date;
      form.querySelector('[data-editor-back]').href = original ? detailHref(original.id) : board.href;
    }

    function showStatus(message) {
      status.textContent = message;
      status.hidden = false;
      status.focus();
    }

    // Draft restoration calls updateFields directly and retains the saved date.
    field.kind.addEventListener('change', () => {
      dates.set(currentKind, field.date.value);
      field.date.value = dates.get(field.kind.value) ?? (field.kind.value === 'recruitment' ? '' : original?.date || todayInKorea());
      updateFields();
    });
    saveDialog.addEventListener('cancel', (event) => event.preventDefault());
    updateFields();
    const { setupWorkspace } = await import('./modules/workspace.js');
    const workspace = await setupWorkspace(form,bodyEditor,server,original,updateFields,drawContent);
    submit.disabled = false;
    if (original) deleteButton.hidden = false;
    deleteButton.addEventListener('click', () => {
      if (!isAdmin() || !original || submit.disabled) return;
      deleteDialog.returnValue = '';
      deleteDialog.showModal();
    });
    deleteDialog.addEventListener('close', async () => {
      if (deleteDialog.returnValue !== 'delete' || !isAdmin() || !original) return;
      deleteButton.disabled = true;
      submit.disabled = true;
      try {
        await server.request('/api/post', {
          method: 'DELETE', body: { id: original.id, original, expected, draftId:workspace.key },
        });
        await workspace.discard();
        location.assign(boards[original.kind].href);
      } catch (error) {
        showStatus(error.message);
        deleteButton.disabled = false;
        submit.disabled = false;
      }
    });
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!isAdmin() || submit.disabled) return;
      if (field.kind.value === 'recruitment') {
        const issue = recruitmentDateError({date:field.date.value, opens:field.opens.value, deadline:field.deadline.value});
        if (issue) {
          const [name, reason] = issue;
          markDateError(field[name], reason);
          return;
        }
      }
      if (!workspace.canSave()) return;
      const values = new FormData(form);
      const text = (name) => String(values.get(name) ?? '').trim();
      const checkedLink = (name, label, existing = '') => {
        const raw = text(name);
        const valid = httpsUrl(raw);
        if (raw && !valid) throw new Error(`${label}은 https:// 주소를 넣어 주세요.`);
        return valid || (existing && !httpsUrl(existing) ? existing : '');
      };
      submit.disabled = true;
      form.inert = true;
      status.hidden = true;
      let saveError;
      try {
        const kind = text('kind');
        const title = text('title');
        const topic = text('topic');
        const body = bodyEditor.read();
        if (!Object.hasOwn(boards, kind) || !title || !topic) {
          throw new Error('게시판, 제목, 태그를 확인해 주세요.');
        }
        const id = original?.id || newId('local');
        const post = {
          ...original,
          id, kind, title, shortTitle: title, date: text('date'), publishedAt: original?.publishedAt || new Date().toISOString(), topic,
          ...postText(body, text('summary'), bodyEditor.drafts, original),
          pinned: field.pinned.checked, pinEnd: text("pinEnd"), feature: field.feature.checked,
        };
        if (kind === 'recruitment') {
          post.recruitment = {
            ...original?.recruitment,
            place: text('place'), audience: text('audience'), deadline: text('deadline'), eventTime: text('eventTime'),
            applicationUrl: checkedLink('applicationUrl', '신청 링크'),
            opens: text('opens'), closed: field.closed.checked,
          };
          if (!post.recruitment.place || !post.recruitment.audience) throw new Error('장소와 대상을 확인해 주세요.');
        } else if (kind === 'publication') {
          post.publication = {
            ...original?.publication,
            publisher: text('publisher'), accessText: text('accessText'),
            fileUrl: checkedLink('fileUrl', '열람 파일 주소', original?.publication?.fileUrl),
            previewUrl: checkedLink('previewUrl', '미리보기 주소', original?.publication?.previewUrl),
          };
          if (!post.publication.publisher) throw new Error('발행처를 확인해 주세요.');
        }

        post.attachments = readAttachments(form);
        if (!isAdmin()) return;
        if (original && kind !== original.kind) {
          if (!window.confirm(`‘${title}’ 글을 ‘${boards[original.kind].title}’에서 ‘${boards[kind].title}’으로 옮기고 수정 내용을 공개할까요?\n\n글 주소는 유지됩니다. 이전 게시판의 전용 정보는 보관되지만 새 게시판 화면에는 나오지 않습니다.`)) return;
          post.boardDates = {...original.boardDates,[original.kind]:original.date,[kind]:post.date};
        }
        if (!original && !window.confirm(`‘${title}’ 글을 ${boards[kind].title} 게시판에 바로 공개할까요?\n\n공개하지 않고 보관하려면 취소한 뒤 임시저장을 눌러 주세요.`)) return;
        const reportProgress = (message) => { savePhase.textContent = message; };
        saveTitle.textContent = original ? '게시글 수정 중입니다' : '게시글 등록 중입니다';
        reportProgress('본문을 저장하고 있습니다.');
        saveDialog.showModal();
        await workspace.flush();
        const { cover, ...savedBody } = await bodyEditor.save(body, reportProgress);
        Object.assign(post, savedBody);
        if (!savedBody.bodyDocument) delete post.bodyDocument;
        if (!isAdmin()) return;
        post.coverFromBody = Boolean(cover || !original || original.coverFromBody === true);
        post.image = cover?.url ?? (post.coverFromBody ? '' : safeImage(original?.image));
        post.alt = post.image ? (cover?.alt || (!post.coverFromBody && original?.alt) || `${title} ${boards[kind].image}`) : '';
        reportProgress(original ? '수정한 게시글을 저장하고 있습니다.' : '게시글을 등록하고 있습니다.');
        await server.request('/api/post', { method: 'POST', body: { post, expected, draftId:workspace.key } });
        await workspace.discard();
        location.assign(detailHref(id));
      } catch (error) {
        saveError = error.message;
      } finally {
        saveDialog.close();
        form.inert = false;
        submit.disabled = false;
      }
      if (saveError) showStatus(saveError);
    });
  }

  function refresh() {
    const entries = readPostEntries();
    const deleted = deletedPostIds(entries);
    const posts = entries.filter((post) => !post.deleted);
    if (newest) showHome(entries);
    if (showBoard && server.contentStatus === 'ready') showBoard(published(entries));
    if (showBoard && server.contentStatus === 'unavailable') {
      document.querySelector('[data-board-count]').textContent='게시글을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.';
    }
    if (entryPage) {
      const id = entryPage.dataset.seedPost || params.get('id');
      const post = posts.find((item) => item.id === id);
      if (deleted.has(id)) drawDeletedEntry(entryPage);
      else if (post) drawEntry(entryPage, post);
      else if (entryChanged && initialEntry) {
        document.title = initialTitle;
        entryPage.replaceChildren(...[...initialEntry.childNodes].map((node) => node.cloneNode(true)));
        entryChanged = false;
      }
      const empty = entryPage.querySelector('[data-entry-empty]');
      if (empty && id) {
        if (server?.contentStatus === 'ready') empty.textContent = '게시글을 찾을 수 없습니다.';
        if (server?.contentStatus === 'unavailable') empty.textContent = '게시글을 불러오지 못했습니다. 잠시 후 새로고침해 주세요.';
      }
    }
    window.dispatchEvent(new Event('preview-posts-updated'));
  }

  const form = document.querySelector('[data-post-editor]');
  let contentReady = false;
  let editorReady = false;
  async function setupAuthorizedEditor() {
    if (!form || !contentReady || editorReady || !isAdmin()) return;
    if (server.contentStatus !== 'ready') {
      form.querySelector('[data-body-photo-status]').textContent='게시글 조회 실패. 연결을 확인하고 새로고침해 주세요.';
      return;
    }
    editorReady = true;
    const enhanced = form.querySelector('[data-selected-photo]')
      ? await import('./tiptap-post-editor.mjs?v=1217').catch((error) => {
        console.error('Unable to load post editor', error);
        return null;
      })
      : null;
    if (isAdmin()) {
      try { await setupEditor(form, enhanced?.setupTiptapBody); }
      catch (error) { console.error(error); form.querySelector('[data-editor-status]').hidden=false;
        form.querySelector('[data-editor-status]').textContent='작성 도구를 열지 못했습니다. 새로고침해 주세요.'; }
    }
    else editorReady = false;
  }
  server?.ready.then(() => {
    contentReady = true;
    setupAuthorizedEditor();
  }).catch(() => {});
  window.addEventListener('jachicoop-content',setupAuthorizedEditor);
  window.addEventListener('jachicoop-auth', () => {
    if (editorReady && !isAdmin()) location.replace('admin-posts.html');
    else setupAuthorizedEditor();
  });
  if (entryPage) {
    entryPage.addEventListener('click', (event) => {
      if (!event.target.closest('[data-post-back]')) return;
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || history.length < 2 || !document.referrer) return;
      const previous = new URL(document.referrer);
      if (previous.pathname.endsWith('/admin-posts.html')) return;
      if (previous.protocol === location.protocol && ['http:', 'https:', 'file:'].includes(previous.protocol)
        && new URL('./', previous).href === new URL('./', location.href).href && previous.href !== location.href) {
        event.preventDefault();
        history.back();
      }
    });
  }
  if (showBoard || entryPage || newest) {
    refresh();
    if(server.contentStatus==='loading')server?.ready.then(()=>{
      if(server.contentStatus!=='ready')refresh();
    });
    window.addEventListener('jachicoop-content', refresh);
  }
})();
