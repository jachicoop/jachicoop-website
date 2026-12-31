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

export function recruitmentNotice(status) {
  return status==='행사 종료' || status==='모집 마감' ? '신청이 끝난 행사입니다.' : '';
}

// A tombstone must win over a bundled article even after the trash expires.
export function published(records, seed = initial) {
  const all = new Map(seed.map(p => [p.id,p]));
  for (const post of records) all.set(post.id,post);
  return [...all.values()].filter(p => !p.deleted && Object.hasOwn(boards,p.kind)
    && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.id) && Array.isArray(p.paragraphs));
}

function homePriority(post, day) {
  if (post.kind!=='recruitment') return 0;
  return statusOf(post,day)==='모집 중' ? 1 : -1;
}

export function ordered(posts,kind,home=false,day=todayInKorea()) {
  const byDate = kind==='activity' || (!home && (kind==='notice' || kind==='recruitment'));
  return posts.filter(p => (!kind || p.kind===kind) && (!home || p.feature!==false)).sort((a,b) => {
    if (home) {
      const rank = homePriority(b,day) - homePriority(a,day);
      if (rank) return rank;
    }
    const priority = !home || kind==='notice' ? Number(pinned(b,day))-Number(pinned(a,day)) : 0;
    const date = byDate ? String(b.date ?? '').localeCompare(String(a.date ?? '')) : 0;
    return priority || date || String(b.publishedAt).localeCompare(String(a.publishedAt)) || b.id.localeCompare(a.id);
  });
}

// Ignore spaces and middle dots within each field, never across two fields.
function compactText(text) {
  return String(text ?? '').normalize().toLowerCase().replace(/[\s·ㆍ]+/gu,'');
}
export function searchScore(post,query) {
  const title=compactText(post.title);
  const phrase=compactText(query);
  if (!phrase) return 0;
  if (title === phrase) return 5;
  if (title.startsWith(phrase)) return 4;
  if (title.includes(phrase)) return 3;
  const details=[post.topic,post.summary,...post.paragraphs].map(compactText);
  if (details.includes(phrase)) return 2;
  const words=query.trim().split(/\s+/).map(compactText).filter(Boolean);
  return words.every(word=>title.includes(word)||details.some(text=>text.includes(word))) ? 1 : 0;
}
export function matches(post,{query='',topic='',from='',to='',openOnly=false},day) {
  if (openOnly && (post.kind!=='recruitment' || statusOf(post,day)!=='모집 중')) return false;
  if (topic && post.topic!==topic || from && post.date<from || to && post.date>to) return false;
  return !query.trim() || searchScore(post,query)>0;
}
export function pageOf(list,size,requested) {
  const pages=size ? Math.ceil(list.length/size) : 1;
  const page=Math.max(1,Math.min(pages,Number(requested)||1));
  return {page,pages,items:size ? list.slice((page-1)*size,page*size) : list};
}
