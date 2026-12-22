export function el(tag,text='',cls='') {
  const element=document.createElement(tag);
  element.textContent=text;
  element.className=cls;
  return element;
}
export function button(label,action) {
  const b=el('button',label);
  b.type='button';
  b.addEventListener('click',action);
  return b;
}
export function anchor(label,url) {
  const a=el('a',label);
  a.href=url;
  return a;
}
export function modal(title,cls='') {
  const d=el('dialog','','popup '+cls);
  d.setAttribute('aria-label',title);
  const top=el('div','','popup-title');
  top.append(el('h2',title),button('닫기',()=>d.close()));
  d.append(top);
  d.addEventListener('close',()=>d.remove(),{once:true});
  document.body.append(d);
  return d;
}
