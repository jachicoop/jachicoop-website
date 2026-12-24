// The contact and application controls stay visible, even without JS.
if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion:reduce)').matches) {
  const observer=new IntersectionObserver(entries=>{
    for(const entry of entries) {
      if(!entry.isIntersecting)continue;
      entry.target.classList.add('arrived');
      observer.unobserve(entry.target);
    }
  },{rootMargin:'0px 0px -4% 0px'});
  document.querySelectorAll('[data-appear]').forEach(section=>observer.observe(section));
}
