import {el,button,modal} from './dom.js';
import {safeLink} from '../post-body.mjs';

const icons={
 bold:['굵게','B','M7 4h6a4 4 0 0 1 0 8H7zm0 8h7a4 4 0 0 1 0 8H7z'],
 italic:['기울임','I','M10 4h9M5 20h9M15 4L9 20'],
 strike:['취소선','Shift+X','M17 7c-2-5-12-4-10 1l2 2M4 12h16m-6 2c7 6-6 9-8 3'],
 underline:['밑줄','U','M6 4v7a6 6 0 0 0 12 0V4M4 21h16'],
 link:['링크','K','M9 15l6-6m-5-1 2-2a5 5 0 0 1 7 7l-3 3m-2 0-2 2a5 5 0 0 1-7-7l3-3'],
 unset:['서식 지우기','\\','M4 5h15M8 19l4-14m2 10 6 6m0-6-6 6'],
 left:['왼쪽 정렬','Shift+L','M3 5h18M3 10h12M3 15h18M3 20h9'],
 center:['가운데 정렬','Shift+E','M3 5h18M6 10h12M3 15h18M7 20h10'],
 right:['오른쪽 정렬','Shift+R','M3 5h18M9 10h12M3 15h18M12 20h9'],
 justify:['양쪽 정렬','Shift+J','M3 5h18M3 10h18M3 15h18M3 20h18'],
 photo:['사진·콜라주','','M3 4h18v16H3zM3 17l6-6 5 5 3-3 4 4M16 8h.5'],
};
export function iconButtons(form){
  const mod=/Mac|iPhone|iPad/.test(navigator.platform)?'⌘':'Ctrl+';
  for(const b of form.querySelectorAll('[data-format],[data-link],[data-unset],[data-text-alignment],[data-insert-body-photos]')){
    const key=b.dataset.format||b.dataset.textAlignment||('link' in b.dataset?'link':'unset' in b.dataset?'unset':'photo');
    const [name,shortcut,path]=icons[key];
    b.title=name+(shortcut?' ('+mod+shortcut+')':'');
    b.setAttribute('aria-label',name);
    b.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>';
  }
}
export function editLink(editor){
  if(editor.state.selection.empty && editor.isActive('link'))editor.commands.extendMarkRange('link');
  const {from,to}=editor.state.selection;
  const url=el('input');
  const d=modal('하이퍼링크');
  url.type='url';
  url.placeholder='https://';
  url.value=editor.getAttributes('link').href||'';
  const check=el('input');
  check.type='checkbox';
  check.checked=editor.getAttributes('link').target!=='_self';
  const label=el('label','새 탭에서 열기 ');
  label.prepend(check);
  const msg=el('p');
  const controls=el('div','','edit-shelf');
  controls.append(button('연결 해제',()=>{
    editor.chain().focus().unsetLink().run();
    d.close();
  }),button('적용',()=>{
    const href=safeLink(url.value);
    if(!href){msg.textContent='http:// 또는 https:// 주소를 입력해 주세요.';return;}
    const attrs={href,target:check.checked?'_blank':'_self'};
    if(from===to)editor.chain().focus().insertContent({type:'text',text:href,marks:[{type:'link',attrs}]}).run();
    else editor.chain().focus().setTextSelection({from,to}).setLink(attrs).run();
    d.close();
  }));
  d.append(url,label,msg,controls);
  url.onkeydown=e=>{if(e.key==='Enter')controls.lastChild.click();};
  d.showModal();
  url.focus();
}
export function shortcuts(editor,event){
  if(!(event.ctrlKey||event.metaKey)||event.altKey||event.isComposing)return false;
  const code=event.code;
  const align={KeyL:'left',KeyE:'center',KeyR:'right',KeyJ:'justify'}[code];
  if(code==='KeyK')editLink(editor);
  else if(code==='Backslash')editor.chain().focus().unsetAllMarks().unsetTextAlign().run();
  else if(event.shiftKey&&align)editor.commands.setTextAlign(align);
  else if(event.shiftKey&&code==='KeyX')editor.commands.toggleStrike();
  else if(code==='KeyY')editor.commands.redo();
  else return false;
  event.preventDefault();
  return true;
}
