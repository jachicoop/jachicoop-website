// Scale the stage without changing the scroll distance or the height of the page.
export function setupHomeMotion(section, reducedMotion) {
  let pending = false;
  let previous = -1;
  function paint() {
    pending = false;
    const distance = Math.max(0, window.scrollY);
    const fraction = Math.min(1, distance / Math.max(200, innerHeight * .42));
    const scale = reducedMotion.matches ? 1 : 1 - .082 * fraction * (2 - fraction);
    if (scale === previous) return;
    previous = scale;
    section.style.setProperty('--frame-scale', scale.toFixed(5));
  }
  function schedule() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(paint);
  }
  paint();
  window.addEventListener('scroll', schedule, { passive:true });
  window.addEventListener('resize', schedule);
  reducedMotion.addEventListener('change', schedule);

  // Only animate content already in the viewport. It stays readable without JS.
  if (!('IntersectionObserver' in window)) return;
  const seen = new Set();
  const reveal = new IntersectionObserver(entries => {
    for (const {target, isIntersecting} of entries) {
      if (!isIntersecting) continue;
      reveal.unobserve(target);
      const key = target.closest('.section').id + ':' + (target.dataset.postId || target.querySelector('a')?.href);
      if (seen.has(key)) continue;
      seen.add(key);
      if (reducedMotion.matches || target.matches(':focus-within')) continue;
      target.classList.add('arrive');
      target.addEventListener('animationend', () => target.classList.remove('arrive'), {once:true});
    }
  });
  document.querySelectorAll('.home-page .section:not(.stories) > .wrap').forEach(el => reveal.observe(el));
  const feed = document.querySelector('[data-home-newest]');
  if (!feed) return;
  function observeCards() {
    [...feed.querySelectorAll('.story')].forEach((item, index) => {
      item.style.setProperty('--arrival-delay', Math.min(index, 3) * 65 + 'ms');
      reveal.observe(item);
    });
  }
  observeCards();
  new MutationObserver(records => {
    for (const record of records) {
      for (const node of record.removedNodes) if (node.nodeType === 1) reveal.unobserve(node);
    }
    observeCards();
  }).observe(feed, {childList:true});
}

// A slow zoom belongs to the active photo. The outgoing photo remains opaque
// under the fade so the backdrop never flashes between slides.
export function createPhotoMotion(section, reducedMotion, duration) {
  const caption = section.querySelector('.event-copy');
  let active, zoom, fade, entrance, outgoing;

  function finishFade() {
    fade?.cancel();
    fade = null;
    if (outgoing) {
      outgoing.hidden = true;
      outgoing.style.removeProperty('transform');
      outgoing = null;
    }
  }
  function reset() {
    finishFade();
    zoom?.cancel();
    entrance?.cancel();
    zoom = null;
    if (active) active.style.removeProperty('z-index');
    active = null;
  }
  reducedMotion.addEventListener('change', reset);
  function show(photos, index, animate) {
    const next = photos[index]?.hasAttribute('src') ? photos[index] : null;
    if (active === next && next) return;
    finishFade();
    const canMove = !reducedMotion.matches && !document.hidden;
    if (active) {
      active.style.removeProperty('z-index');
      if (canMove && animate && next && photos.includes(active)) {
        outgoing = active;
        outgoing.style.transform = getComputedStyle(active).transform;
      }
    }
    zoom?.cancel();
    entrance?.cancel();
    zoom = null;
    active = next;
    for (const photo of photos) {
      photo.hidden = photo !== active && photo !== outgoing;
      photo.setAttribute('aria-hidden', String(photo !== active));
    }
    if (active) active.style.zIndex = '1';
    if (!canMove) return;
    if (active) {
      zoom = active.animate([{ transform:'scale(1)' }, { transform:'scale(1.055)' }],
        { duration:duration + 800, fill:'forwards', easing:'linear' });
    }
    if (outgoing) {
      fade = active.animate([{opacity:0},{opacity:1}], { duration:800, easing:'ease-in-out' });
      const currentFade = fade;
      fade.onfinish = () => { if (currentFade === fade) finishFade(); };
    }
    if (animate) {
      entrance = caption.animate([{opacity:0, transform:'translateY(8px)'},{opacity:1, transform:'none'}],
        {duration:420, easing:'ease-out'});
    }
  }
  function setRunning(running) {
    if (!zoom || zoom.playState === 'finished') return;
    if (running && zoom.playState === 'paused') zoom.play();
    if (!running && zoom.playState === 'running') zoom.pause();
  }
  return {show, setRunning, reset};
}