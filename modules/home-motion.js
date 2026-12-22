// Scale the stage without changing the scroll distance or the height of the page.
export function setupHomeMotion(section, reducedMotion) {
  const compact = matchMedia('(max-width: 900px)');
  let pending = false;
  let previous = -1;
  function paint() {
    pending = false;
    const distance = Math.max(0, window.scrollY);
    const fraction = Math.min(1, distance / Math.max(200, innerHeight * .42));
    const scale = reducedMotion.matches || compact.matches ? 1 : 1 - .042 * fraction * (2 - fraction);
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
  document.querySelectorAll('.home-page .field-photo, .home-page .about-copy, .home-page .resources').forEach(el => reveal.observe(el));
  const feed = document.querySelector('[data-home-newest]');
  if (!feed) return;
  function observeCards() {
    [...feed.querySelectorAll('.story')].forEach((item, index) => {
      item.style.setProperty('--arrival-delay', Math.min(index, 3) * 42 + 'ms');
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

// Keep the visible composition intact if another click interrupts the dissolve.
// A photo already in the stack can be revealed by fading the layers above it.
export function createPhotoMotion(section, reducedMotion, duration) {
  const caption = section.querySelector('.event-copy');
  const dissolve = 1000;
  const layers = [];
  let active, entrance;
  function clear(photo) {
    photo.hidden = true;
    for (const prop of ['opacity','transform','z-index']) photo.style.removeProperty(prop);
  }
  function settle() {
    for (const layer of layers) {
      if (layer.fade) {
        layer.fade.onfinish = null;
        layer.fade.cancel();
      }
      if (layer.photo === active) {
        layer.fade = null;
        layer.photo.style.opacity = '1';
        layer.photo.style.zIndex = '1';
      } else {
        layer.zoom?.cancel();
        clear(layer.photo);
      }
    }
    const top = layers.find(layer => layer.photo === active);
    layers.length = 0;
    if (top) layers.push(top);
  }
  function reset() {
    active = null;
    entrance?.cancel();
    settle();
  }
  reducedMotion.addEventListener('change', () => {
    entrance?.cancel();
    settle();
    layers[0]?.zoom?.cancel();
    if (layers.length) layers[0].zoom = null;
  });
  function show(photos, index, animate) {
    const next = photos[index]?.hasAttribute('src') ? photos[index] : null;
    const moving = !reducedMotion.matches && !document.hidden;
    const blend = moving && animate && next && active && layers.every(l => photos.includes(l.photo));
    if (next === active && next && animate) return;
    if (!blend) reset();
    active = next;
    for (const photo of photos) {
      photo.setAttribute('aria-hidden', String(photo !== active));
      if (photo !== active && !layers.some(l => l.photo === photo)) photo.hidden = true;
    }
    if (!next) return;
    // Read all animated values before cancelling any animation.
    const opacity = layers.map(l => getComputedStyle(l.photo).opacity);
    let target = layers.findIndex(l => l.photo === active);
    if (target < 0) {
      target = layers.length;
      layers.push({photo:active});
      opacity.push(blend ? '0' : '1');
    }
    next.hidden = false;
    layers.forEach((layer,i) => {
      const {photo,fade,zoom} = layer;
      if (fade) {
        fade.onfinish = null;
        fade.cancel();
        layer.fade = null;
      }
      if (i !== target) zoom?.pause();
      photo.style.zIndex = String(i+1);
      photo.style.opacity = opacity[i];
      if (blend && i >= target) {
        layer.fade = photo.animate([{opacity:opacity[i]}, {opacity:i === target ? 1 : 0}],
          {duration:dissolve, easing:'cubic-bezier(.42,0,.22,1)', fill:'forwards'});
      }
    });
    const layer = layers[target];
    if (layer.fade) {
      const fade = layer.fade;
      fade.onfinish = () => { if (layer.fade === fade) settle(); };
    }
    if (!moving) return;
    if (!layer.zoom) {
      layer.zoom = next.animate([{transform:'scale(1)'}, {transform:'scale(1.035)'}],
        {duration, fill:'forwards', easing:'linear'});
    }
    entrance?.cancel();
    if (animate) {
      entrance = caption.animate([{opacity:0,transform:'translateY(5px)'},{opacity:1,transform:'none'}],
        {duration:520,delay:100,fill:'backwards',easing:'cubic-bezier(.2,.65,.25,1)'});
    }
  }
  function setRunning(running) {
    const zoom = layers.find(l => l.photo === active)?.zoom;
    if (!zoom || zoom.playState === 'finished') return;
    if (running && zoom.playState === 'paused') zoom.play();
    if (!running && zoom.playState === 'running') zoom.pause();
  }
  return {show, setRunning, reset};
}
