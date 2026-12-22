import initial from './catalog.js';

export const boards = {
  notice: { title:'공지사항', href:'notices.html', date:'공지 날짜', image:'첨부 이미지' },
  recruitment: { title:'행사 신청', href:'participation-guide.html', date:'행사 날짜', image:'모집 포스터' },
  activity: { title:'활동 기록', href:'activity-board.html', date:'활동 날짜', image:'활동 사진' },
  publication: { title:'책과 발간물', href:'publications-board.html', date:'발간 날짜', image:'표지 이미지' },
};

export const todayInKorea = () => new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'});
export const href = id => id.startsWith('local-') ? 'entry.html?id='+encodeURIComponent(id) : 'post-'+encodeURIComponent(id)+'.html';
export const pinned = (p,day) => Boolean(p.pinned && (!p.pinEnd || p.pinEnd >= day));

export function statusOf(post, day = todayInKorea()) {
  const info = post.recruitment || {};
  if (post.date < day) return '행사 종료';
  if (info.closed || info.deadline < day) return '모집 마감';
  if (info.opens > day) return '모집 예정';
  return '모집 중';
}

// A tombstone must win over a bundled article even after the trash expires.
export function published(records, seed = initial) {
  const all = new Map(seed.map(p => [p.id,p]));
  for (const post of records) all.set(post.id,post);
  return [...all.values()].filter(p => !p.deleted && Object.hasOwn(boards,p.kind)
    && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.id) && Array.isArray(p.paragraphs));
}

export function ordered(posts,kind,home=false,day=todayInKorea()) {
  return posts.filter(p => (!kind || p.kind===kind) && (!home || (p.feature!==false &&
    (kind!=='recruitment' || statusOf(p,day)==='모집 중')))).sort((a,b) => {
    const priority = !home || kind==='notice' ? Number(pinned(b,day))-Number(pinned(a,day)) : 0;
    const date = kind==='activity' ? b.date.localeCompare(a.date) : 0;
    return priority || date || String(b.publishedAt).localeCompare(String(a.publishedAt)) || b.id.localeCompare(a.id);
  });
}

export function matches(post,{query='',topic='',from='',to=''}) {
  if (topic && post.topic!==topic || from && post.date<from || to && post.date>to) return false;
  const value=[post.title,post.topic,post.summary,...post.paragraphs].join(' ').normalize().toLowerCase();
  return query.trim().normalize().toLowerCase().split(/\s+/).every(word=>value.includes(word));
}
export function pageOf(list,size,requested) {
  const pages=size ? Math.ceil(list.length/size) : 1;
  const page=Math.max(1,Math.min(pages,Number(requested)||1));
  return {page,pages,items:size ? list.slice((page-1)*size,page*size) : list};
}
