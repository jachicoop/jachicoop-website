import { createPhotoMotion, setupHomeMotion } from './home-motion.js?v=1222b';
import catalog from './catalog.js';
import { href, published } from './posts.js';

const builtInPosts = new Map(catalog.map(post => [href(post.id), post]));
const slideFields = ['title', 'date', 'place', 'alt', 'post'];
const requiredSlideFields = ['title', 'date', 'place'];
const legacySlideKey = 'jachicoop-preview-hero-v2';

function slideHttpsUrl(value) {
  if (typeof value !== 'string' || value.length > 1200) return '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}

function slideImageSource(value) {
  if (typeof value !== 'string') return '';
  if (value.length <= 700000 && /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(value)) return value;
  if (/^[a-z0-9_-]+\.(?:png|jpe?g|webp)$/i.test(value)) return value;
  return slideHttpsUrl(value);
}

function normalizeSlide(slide, builtInPosts) {
  if (!slide || !requiredSlideFields.every((name) => typeof slide[name] === 'string' && slide[name].trim())) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(slide.date)) return null;
  const post = typeof slide.post === 'string' && (/^post-[a-z0-9-]+\.html$/.test(slide.post) || /^entry\.html\?id=local-[a-z0-9-]+$/.test(slide.post))
    ? slide.post
    : '';
  const builtIn = builtInPosts.get(post);
  let imageOverride = slideImageSource(slide.imageOverride);
  let alt = typeof slide.alt === 'string' ? slide.alt : '';
  if (!Object.hasOwn(slide, 'imageOverride')) {
    const oldImage = slideImageSource(slide.image);
    // A stored copy of the original post image keeps following that post after import.
    if (oldImage !== slideImageSource(builtIn?.image)) imageOverride = oldImage;
    else if (alt === builtIn?.alt) alt = '';
  }
  const normalized = { title: slide.title, date: slide.date, place: slide.place, imageOverride, alt, post };
  if (Number.isSafeInteger(slide.registeredAt) && slide.registeredAt > 0) normalized.registeredAt = slide.registeredAt;
  return normalized;
}

window.jachicoopLegacySlides = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(legacySlideKey));
    if (!Array.isArray(saved) || !saved.length) return null;
    const normalized = saved.map((slide) => normalizeSlide(slide, builtInPosts));
    return normalized.every(Boolean) ? normalized : null;
  } catch {
    return null;
  }
};

export function startCarousel(adminServer,isAdminMode,watchPhoto) {
  setupCarousel(document.querySelector('.hero-carousel'),adminServer,isAdminMode,watchPhoto);
}

function setupCarousel(section,adminServer,isAdminMode,watchPhoto) {
  const defaults = JSON.parse(document.querySelector('#hero-slides').textContent);
  const editor = document.querySelector('#slide-editor');
  const form = document.querySelector('#edit-slides');
  const editorStatus = document.querySelector('#editor-status');
  const [previous, next] = section.querySelectorAll('.slide-arrow');
  const photos = [...section.querySelectorAll('[data-slide-image]')];
  // Static links and images are usable while the public settings are loading.
  // A fetched post (including a removed cover) always wins over this snapshot.
  const initialPhotos = new Map(defaults.map((slide,i) => [slide.post, photos[i]?.getAttribute('src')]));
  const title = section.querySelector('#slide-title');
  const meta = section.querySelector('#slide-meta');
  const photoLink = section.querySelector('.slide-photo-link');
  let hovering = false;
  const status = section.querySelector('#slide-status');
  const dots = section.querySelector('.slide-dots');
  const controls = section.querySelector('.slide-controls');
  const stage = section.querySelector('.hero-photo');
  const number = section.querySelector('[data-current]');
  const total = section.querySelector('[data-total]');
  const playback = section.querySelector('.slide-playback');
  const editorTrigger = document.querySelector('[data-open-editor]');
  const fields = form.querySelector('[data-slide-fields]');
  const closeEditor = editor.querySelector('[data-close-editor]');
  const deleteButton = form.querySelector('[data-delete-slide]');
  const removeImage = form.querySelector('[data-existing-slide-image]');
  const resetButton = editor.querySelector('[data-reset-slides]');
  const attachment = window.jachicoopImages.setup(form.querySelector('[data-image-attachment]'), adminServer, syncImageControls);
  const knownPosts = new Map();
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let current = 0;
  let editingRevision = null;
  let displayedRevision = null;
  let saving = false;
  let playing = !reducedMotion.matches;
  let countdown;
  const interval = 6500;
  setupHomeMotion(section, reducedMotion);
  const motion = createPhotoMotion(section, reducedMotion, interval);

  // A linked slide must disappear together with the article, including its caption.
  function visibleSlides(items) {
    const gone = new Set(adminServer.content.posts.filter(p => p.deleted).map(p => p.id));
    return items.filter(slide => !gone.has(slide.post?.replace(/^post-|^entry\.html\?id=|\.html$/g, '')));
  }

  function serverSlides() {
    const saved = adminServer?.content.slides;
    if (Array.isArray(saved)) {
      const normalized = saved.map((slide) => normalizeSlide(slide, builtInPosts));
      if (normalized.every(Boolean)) return visibleSlides(normalized).sort((a, b) => (b.registeredAt ?? 0) - (a.registeredAt ?? 0));
    }
    return visibleSlides(defaults).map((slide) => ({...slide}));
  }

  let slides = serverSlides();

  async function persist(updated) {
    try {
      const saved = await adminServer.request('/api/slides', { method: 'PUT', body: { expected: editingRevision, slides: updated } });
      slides = updated;
      editingRevision = saved.revision;
      displayedRevision = saved.revision;
    } catch (error) {
      if (error.status === 401 || error.status === 403) void adminServer.reloadSession().catch(() => {});
      throw error;
    }
    await adminServer.reload().catch(() => {});
  }

  function syncSlides() {
    // Keep the official slogan visible even if all linked articles were removed.
    section.querySelector('.slide-caption').hidden = !slides.length;
    while (photos.length > slides.length) photos.pop().remove();
    slides.forEach((slide, index) => {
      let photo = photos[index];
      if (!photo) {
        photo = document.createElement('img');
        photo.setAttribute('data-slide-image', '');
        photo.width = 940;
        photo.height = 626;
        photo.hidden = true;
        stage.append(photo);
        photos.push(photo);
        watchPhoto(photo);
      }
      const linked = knownPosts.get(slide.post);
      const source = slide.imageOverride || (linked ? linked.image : initialPhotos.get(slide.post)) || '';
      if ((photo.getAttribute('src') ?? '') !== source) {
        photo.classList.remove('photo-unavailable');
        if (source) photo.src = source;
        else photo.removeAttribute('src');
      }
      photo.alt = source ? (slide.alt || (!slide.imageOverride && linked?.alt) || `${slide.title} 이미지`) : '';
      let dot = dots.children[index];
      if (!dot) {
        dot = document.createElement('button');
        dot.type = 'button';
        dot.dataset.slide = String(index);
        dot.append(document.createElement('span'));
        dots.append(dot);
      }
      dot.setAttribute('aria-label', `${slide.title} 보기`);
    });
    while (dots.children.length > slides.length) dots.lastElementChild.remove();
    controls.hidden = slides.length < 2;
    total.textContent = String(slides.length).padStart(2, '0');
    dots.classList.toggle('many', slides.length > 5);
  }

  // Treat the photo and caption as one destination. Keep unlinked titles readable.
  function setDestination(url) {
    for (const link of [photoLink, title]) {
      if (url) link.href = url;
      else link.removeAttribute('href');
    }
    photoLink.hidden = !url;
  }

  function syncPlayback() {
    const action = playing ? '자동 재생 일시정지' : '자동 재생 시작';
    playback.setAttribute('aria-label', action);
    playback.title = action;
    playback.toggleAttribute('data-paused', !playing);
    const running = playing && !document.hidden && !editor.open && !hovering && slides.length > 1;
    motion.setRunning(running);
    if (!countdown || countdown.playState === 'finished') return;
    if (running && countdown.playState === 'paused') countdown.play();
    if (!running && countdown.playState === 'running') countdown.pause();
  }

  function restartCountdown() {
    if (countdown) {
      countdown.onfinish = null;
      countdown.cancel();
      countdown = null;
    }
    if (slides.length > 1) {
      const progress = dots.children[current].firstElementChild;
      countdown = progress.animate([{transform:'scaleX(0)'}, {transform:'scaleX(1)'}], {duration:interval});
      countdown.onfinish = () => render(current + 1, false);
    }
    syncPlayback();
  }

  function render(index, announce = true, animate = true) {
    if (!slides.length) {
      current = 0;
      motion.reset();
      restartCountdown();
      setDestination('');
      title.textContent = meta.textContent = status.textContent = '';
      return;
    }
    current = ((index % slides.length) + slides.length) % slides.length;
    const slide = slides[current];
    number.textContent = String(current + 1).padStart(2, '0');
    motion.show(photos, current, animate);
    title.textContent = slide.title;
    meta.textContent = `${slide.place} · ${slide.date.replaceAll('-', '.')}`;
    const pending = adminServer.contentStatus !== 'ready' && initialPhotos.has(slide.post);
    setDestination(knownPosts.has(slide.post) || pending ? slide.post : '');
    [...dots.children].forEach((dot, i) => {
      dot.classList.toggle('slide-progress', i === current);
      if (i === current) dot.setAttribute('aria-current', 'true');
      else dot.removeAttribute('aria-current');
    });
    // Scroll only the selector, never the whole page, on automatic changes.
    if (dots.classList.contains('many')) {
      const step = dots.children[current].offsetWidth;
      dots.scrollLeft = step * (current + .5) - dots.clientWidth / 2;
    }
    restartCountdown();
    if (announce) status.textContent = `${slides.length}개 중 ${current + 1}번째 행사. ${slide.title}`;
  }

  function reloadSlides() {
    const nextRevision = adminServer?.content.slidesRevision ?? null;
    const changed = nextRevision !== displayedRevision;
    displayedRevision = nextRevision;
    slides = serverSlides();
    syncSlides();
    render(changed ? 0 : Math.min(current, slides.length - 1), false, false);
  }

  previous.addEventListener('click', () => render(current - 1));
  next.addEventListener('click', () => render(current + 1));
  playback.addEventListener('click', () => {
    playing = !playing;
    if (playing) hovering = false;
    syncPlayback();
  });
  reducedMotion.addEventListener('change', () => {
    if (reducedMotion.matches) playing = false;
    syncPlayback();
  });
  // Don't advance to a different article between aiming at the photo and clicking it.
  section.addEventListener('pointerenter', event => {
    if (event.pointerType === 'mouse') {
      hovering = true;
      syncPlayback();
    }
  });
  section.addEventListener('pointerleave', () => {
    hovering = false;
    syncPlayback();
  });
  section.addEventListener('focusin', event => {
    if (event.target.matches(':focus-visible')) {
      playing = false;
      syncPlayback();
    }
  });
  document.addEventListener('visibilitychange', syncPlayback);
  dots.addEventListener('click', (event) => {
    const dot = event.target.closest('button[data-slide]');
    if (dot) render(Number(dot.dataset.slide));
  });
  section.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      render(current + (event.key === 'ArrowLeft' ? -1 : 1));
    }
  });

  function syncPostChoices() {
    const chooser = form.elements.post;
    const selected = chooser.value;
    knownPosts.clear();
    for (const post of published(adminServer.content.posts)) {
      knownPosts.set(href(post.id), { ...post, image: slideImageSource(post.image) });
    }
    const choices = [...knownPosts].map(([href, post]) => new Option(post.title, href));
    chooser.replaceChildren(new Option('연결 안 함', ''), ...choices);
    chooser.value = knownPosts.has(selected) ? selected : '';
  }

  function syncImageControls() {
    const currentEdit = slides[Number(form.elements.slide.value)];
    removeImage.hidden = attachment.selected || !currentEdit?.imageOverride;
    if (removeImage.hidden) form.elements.removeImage.checked = false;
  }

  function populate(index) {
    if (!slides.length) index = 'new';
    const options = slides.map((slide, i) => new Option(slide.title, String(i)));
    options.push(new Option('새 슬라이드', 'new'));
    const picker = form.elements.slide;
    picker.replaceChildren(...options);
    picker.value = String(index);
    const selected = index === 'new' ? null : slides[index];
    slideFields.forEach((name) => { form.elements[name].value = selected?.[name] ?? ''; });
    if (!knownPosts.has(form.elements.post.value)) form.elements.post.value = '';
    form.elements.removeImage.checked = false;
    deleteButton.hidden = !selected;
    attachment.reset();
    editorStatus.textContent = '';
  }

  editorTrigger?.addEventListener('click', async () => {
    if (!isAdminMode() || editor.open) return;
    await adminServer.reloadSession().catch(() => {});
    if (!isAdminMode() || editor.open) return;
    await adminServer.reload().catch(() => {});
    if (!isAdminMode() || editor.open) return;
    syncPostChoices();
    reloadSlides();
    editingRevision = adminServer.content.slidesRevision ?? null;
    populate(current);
    editor.showModal();
    syncPlayback();
  });
  editor.querySelector('[data-new-slide]').addEventListener('click', () => {
    populate('new');
    form.elements.title.focus();
  });
  closeEditor.addEventListener('click', () => editor.close());
  editor.addEventListener('cancel', (event) => {
    if (saving) event.preventDefault();
  });
  editor.addEventListener('close', () => {
    attachment.reset();
    reloadSlides();
    if (editorTrigger && !editorTrigger.hidden) editorTrigger.focus({preventScroll: true});
  });
  form.elements.slide.addEventListener('change', () => {
    const chosen = form.elements.slide.value;
    populate(chosen === 'new' ? 'new' : Number(chosen));
  });
  async function saveEdit(update) {
    if (!isAdminMode() || !editor.open || saving) return;
    fields.disabled = closeEditor.disabled = saving = true;
    editorStatus.textContent = '저장하는 중입니다.';
    try {
      await update();
    } catch (error) {
      editorStatus.textContent = error.message;
    } finally {
      fields.disabled = closeEditor.disabled = saving = false;
    }
  }

  async function applySlides(updated, index, message) {
    await persist(updated);
    if (!editor.open) {
      reloadSlides();
      return;
    }
    syncSlides();
    render(index);
    populate(index);
    editorStatus.textContent = message;
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!isAdminMode() || !editor.open || saving) return;
    const values = Object.fromEntries(slideFields.map((name) => [name, form.elements[name].value.trim()]));
    const slide = normalizeSlide(values, builtInPosts);
    if (!slide) {
      editorStatus.textContent = '행사 이름과 날짜, 장소를 확인해 주세요.';
      return;
    }
    const adding = form.elements.slide.value === 'new';
    const index = adding ? 0 : Number(form.elements.slide.value);
    const original = adding ? null : slides[index];
    const previousImage = form.elements.removeImage.checked ? '' : original?.imageOverride ?? '';
    await saveEdit(async () => {
      if (adding && slides.length >= 50) throw new Error('메인 슬라이드는 최대 50개까지 저장할 수 있습니다.');
      if (slide.post && !knownPosts.has(slide.post)) throw new Error('연결할 게시글을 다시 선택해 주세요.');
      slide.imageOverride = await attachment.save() || previousImage;
      if (adding) slide.registeredAt = Math.max(Date.now(), (slides[0]?.registeredAt ?? 0) + 1);
      else if (original?.registeredAt) slide.registeredAt = original.registeredAt;
      const updated = [...slides];
      updated.splice(index, adding ? 0 : 1, slide);
      await applySlides(updated, index, adding ? '새 슬라이드를 첫 번째에 추가했습니다.' : '저장했습니다.');
    });
  });
  deleteButton.addEventListener('click', () => {
    if (!isAdminMode() || saving) return;
    const index = Number(form.elements.slide.value);
    const slide = slides[index];
    if (!slide || !window.confirm(`‘${slide.title}’ 슬라이드를 홈페이지에서 삭제할까요?`)) return;
    const updated = slides.filter((_, i) => i !== index);
    void saveEdit(() => applySlides(updated, Math.max(0, Math.min(index, updated.length - 1)), '슬라이드를 삭제했습니다.'));
  });
  resetButton.addEventListener('click', () => {
    if (!isAdminMode() || !editor.open || saving) return;
    if (!window.confirm('직접 만든 슬라이드가 모두 사라지고 홈페이지에 기본 슬라이드가 표시됩니다. 이 작업은 되돌릴 수 없습니다.\n\n기본 설정으로 복원할까요?')) return;
    void saveEdit(() => applySlides(defaults.map((slide) => ({...slide})), 0, '기본 설정으로 복원했습니다.'));
  });
  window.addEventListener('jachicoop-session', () => {
    if (!isAdminMode() && editor.open) editor.close();
  });
  window.addEventListener('jachicoop-content', () => {
    syncPostChoices();
    if (!editor.open) reloadSlides();
  });

  syncPostChoices();
  reloadSlides();
}
