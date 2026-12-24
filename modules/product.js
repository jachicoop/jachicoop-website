export function purchaseUrl(raw){
  try {
    const url=new URL(raw);
    if(url.protocol==='https:' && !url.username && !url.password && url.href.length<=2048)return url.href;
  } catch { /* Invalid or relative destination. */ }
  return '';
}

export function validProduct(item){
  const text=(value,max)=>typeof value==='string' && !!value.trim() && value.length<=max;
  return item && typeof item.id==='string' && /^[a-f0-9-]{36}$/.test(item.id)
    && text(item.title,100) && text(item.description,240)
    && text(item.image,2048) && /^https:\/\/ik\.imagekit\.io\//.test(item.image)
    && text(item.url,2048) && !!purchaseUrl(item.url)
    && Number.isInteger(item.position) && item.position>=0 && item.position<=99999
    && typeof item.visible==='boolean';
}
