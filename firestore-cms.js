import {validProduct} from './modules/product.js';
const SDK_ROOT = 'https://www.gstatic.com/firebasejs/13.4.0/';
const publishLimit = 900 * 1024;

function cmsError(message, status) {
  return Object.assign(new Error(message), { status });
}

function explainError(error) {
  if (error.status) return error;
  switch (error.code) {
    case 'auth/invalid-credential':
    case 'auth/invalid-email':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      return cmsError('이메일 또는 비밀번호를 확인해 주세요.', 401);
    case 'auth/operation-not-allowed':
      return cmsError('Firebase에서 이메일/비밀번호 로그인을 켜 주세요.', 503);
    case 'permission-denied':
      return cmsError('권한을 확인할 수 없습니다. Firebase의 Firestore 규칙과 관리자 설정을 확인해 주세요.', 403);
    case 'auth/too-many-requests':
    case 'resource-exhausted':
      return cmsError('요청 한도에 도달했습니다. 잠시 후 다시 시도해 주세요.', 429);
    default:
      return cmsError('Firebase에 연결할 수 없습니다. 프로젝트 설정을 확인하거나 잠시 후 다시 시도해 주세요.', 503);
  }
}

async function loadSdk() {
  const [app, auth, store] = await Promise.all([
    import(SDK_ROOT + 'firebase-app.js'),
    import(SDK_ROOT + 'firebase-auth.js'),
    import(SDK_ROOT + 'firebase-firestore.js'),
  ]);
  return { ...app, ...auth, ...store };
}

export async function connectFirestore(config, sdk) {
  const client = sdk ?? await loadSdk();
  const app = client.initializeApp(config);
  const database = client.getFirestore(app);
  const auth = client.initializeAuth(app, { persistence: client.browserSessionPersistence });
  const reference = (collection, id) => client.doc(database, collection, id);
  const hero = reference('cmsSettings', 'hero');
  await auth.authStateReady();

  async function hasAdmin(user = auth.currentUser) {
    if (!user) return false;
    return (await client.getDocFromServer(reference('cmsAdmins', user.uid))).data()?.enabled === true;
  }

  function postFrom(document) {
    const record = document.data();
    return record ? { ...record.data, _revision: record.revision } : null;
  }

  async function readContent(postId) {
    if (postId) {
      if (postId.length > 1500 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(postId)) {
        return { posts: [], slides: null, slidesRevision: null };
      }
      const post = postFrom(await client.getDocFromServer(reference('cmsPosts', postId)));
      return { posts: post ? [post] : [], slides: null, slidesRevision: null };
    }
    const [posts, slides] = await Promise.all([
      client.getDocsFromServer(client.collection(database, 'cmsPosts')),
      client.getDocFromServer(hero),
    ]);
    return {
      posts: posts.docs.map(postFrom),
      slides: slides.data()?.data.slides ?? null,
      slidesRevision: slides.data()?.revision ?? null,
    };
  }

  async function save(target, data, expected, draftId) {
    if (!auth.currentUser) throw cmsError('관리자 로그인이 필요합니다.', 401);
    if (new TextEncoder().encode(JSON.stringify(data)).byteLength > publishLimit) {
      throw cmsError('저장할 내용이 너무 큽니다. 사진을 HTTPS 링크로 연결한 뒤 다시 저장해 주세요.', 400);
    }
    const revision = crypto.randomUUID();
    return client.runTransaction(database, async (transaction) => {
      const current = (await transaction.get(target)).data()?.revision ?? null;
      if (current !== expected) throw cmsError('다른 곳에서 내용이 바뀌었습니다. 화면을 새로고침한 뒤 다시 편집해 주세요.', 409);
      await removeDraft(transaction,draftId);
      transaction.set(target, { revision, data });
      return { revision };
    });
  }

  // Keep the tombstone after expiry: deleting it would resurrect a seed HTML post.
  async function changeTrash(id, action, body) {
    const source = reference('cmsPosts', id);
    const bin = reference('cmsTrash', id);
    return client.runTransaction(database, async tx => {
      const current = (await tx.get(source)).data();
      const archived = (await tx.get(bin)).data();
      const revision = crypto.randomUUID();
      if (action === 'archive') {
        const post = current?.data ?? body.original;
        if (post?.id !== id || post.deleted || (current?.revision ?? null) !== body.expected) {
          throw cmsError('게시글이 변경되었습니다. 새로고침해 주세요.', 409);
        }
        const expiresAt = client.Timestamp.fromMillis(Date.now() + 30 * 86400000);
        await removeDraft(tx,body.draftId);
        tx.set(bin, { post, revision, expiresAt });
        tx.set(source, { revision, data: { id, deleted: true } });
        return;
      }
      if (!archived || archived.revision !== body.revision || current?.revision !== archived.revision) {
        throw cmsError('이미 변경된 항목입니다.', 409);
      }
      if (action === 'restore') {
        if (archived.expiresAt.toMillis() <= Date.now()) throw cmsError('복구 기간이 지났습니다.', 410);
        tx.set(source, { revision, data: archived.post });
      }
      tx.delete(bin);
    });
  }

  const chunkRef = key => client.doc(database,'cmsAdmins',auth.currentUser.uid,'draftParts',key);
  function removeParts(tx,old) {
    for (const photo of old?.photos||[]) for (const key of photo.parts) tx.delete(chunkRef(key));
  }

  async function removeDraft(tx,id) {
    if (!id) return;
    const ref=client.doc(database,'cmsAdmins',auth.currentUser.uid,'drafts',id);
    const old=(await tx.get(ref)).data();
    if (!old) return;
    removeParts(tx,old);
    tx.delete(ref);
  }

  async function privateData(path, method, body) {
    const uid = auth.currentUser?.uid;
    if (!uid) throw cmsError('로그인 후 이용해 주세요.', 401);
    const drafts = client.collection(database, 'cmsAdmins', uid, 'drafts');
    if (path === '/api/drafts') {

      if (method === 'GET') return (await client.getDocsFromServer(drafts)).docs.map(d => d.data());
      const target = client.doc(drafts, body.id);
      if (method === 'DELETE') return client.runTransaction(database,tx=>removeDraft(tx,body.id));
      if (method === 'LOAD') {
        const item=(await client.getDocFromServer(target)).data();
        if (!item) throw cmsError('임시저장본이 없습니다.',404);
        for (const photo of item.photos) {
          const parts=[];
          for (const key of photo.parts) {
            const chunk=await client.getDocFromServer(chunkRef(key));
            parts.push(chunk.data().bytes.toUint8Array());
          }
          photo.file=new File(parts,photo.name,{type:photo.type});
        }
        item.doc=JSON.parse(item.doc);
        return item;
      }
      // Keep each file part below Firestore's document limit. No public ImageKit
      // upload takes place just because the author saved an unpublished draft.
      const byteCount = body.photos.reduce((size, photo) => size + photo.file.size, 0);
      const tooLarge = () => cmsError('사진 포함 8MB를 넘으면 이 브라우저에서만 이어 쓸 수 있습니다.', 413);
      if (byteCount > 8000000) throw tooLarge();
      const chunks=[];
      const photos=[];
      for(const {src,file} of body.photos){
        const parts=[];
        for(let i=0;i<file.size;i+=640000){
          const key=crypto.randomUUID();
          const bytes=client.Bytes.fromUint8Array(new Uint8Array(await file.slice(i,i+640000).arrayBuffer()));
          chunks.push({key,bytes});
          parts.push(key);
        }
        photos.push({src,name:file.name||'photo',type:file.type,parts});
      }
      const record={...body,photos,doc:JSON.stringify(body.doc)};
      if (byteCount + new TextEncoder().encode(JSON.stringify(record)).length > 8000000) throw tooLarge();
      return client.runTransaction(database,async tx=>{
        const old=(await tx.get(target)).data();
        if (old?.time>body.time) throw cmsError('새로운 임시저장본이 있습니다.',409);
        removeParts(tx,old);
        for(const {key,bytes} of chunks) tx.set(chunkRef(key),{bytes});
        tx.set(target,record);
      });
    }
    if (method !== 'GET') return changeTrash(body.id, method === 'POST' ? 'restore' : 'purge', body);
    const list = await client.getDocsFromServer(client.collection(database, 'cmsTrash'));
    const valid = [];
    for (const d of list.docs) {
      const { post, revision, expiresAt } = d.data();
      if (expiresAt.toMillis() <= Date.now()) {
        await changeTrash(d.id, 'purge', {revision});
      } else valid.push({ id:d.id, title:post.title, revision, until:expiresAt.toMillis() });
    }
    return valid;
  }

  async function products(method, body) {
    const collection=client.collection(database,'cmsProducts');
    const admin=await hasAdmin();
    if(method==='GET'){
      const source=admin ? collection : client.query(collection,client.where('data.visible','==',true));
      const result=await client.getDocsFromServer(source);
      return result.docs.map(postFrom);
    }
    if(!admin)throw cmsError('관리자 권한이 필요합니다.',403);
    if(method!=='PUT' || !validProduct(body.product))throw cmsError('상품 정보를 확인해 주세요.',400);
    return save(reference('cmsProducts',body.product.id),body.product,body.expected);
  }

  async function request(path, { method = 'GET', body, postId } = {}) {
    try {
      if (path === '/api/session' && method === 'GET') return { isAdmin: await hasAdmin(), uid: auth.currentUser?.uid };
      if (path === '/api/session' && method === 'POST') {
        const { user } = await client.signInWithEmailAndPassword(auth, body.email, body.password);
        try {
          if (!await hasAdmin(user)) throw cmsError('이 계정에는 길잡이 관리자 권한이 없습니다.', 403);
        } catch (error) {
          await client.signOut(auth);
          throw error;
        }
        return { isAdmin: true };
      }
      if (path === '/api/session' && method === 'DELETE') {
        await client.signOut(auth);
        return { isAdmin: false };
      }
      if (path === '/api/products') return await products(method, body);
      if (path === '/api/trash' || path === '/api/drafts') return await privateData(path, method, body);
      if (path === '/api/content' && method === 'GET') return await readContent(postId);
      if (path === '/api/imagekit-upload' && method === 'POST') {
        if (!auth.currentUser) throw cmsError('관리자 로그인이 필요합니다.', 401);
        const token = await auth.currentUser.getIdToken();
        const response = await fetch(path, {
          method,
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(15000),
        });
        const result = await response.json().catch(() => null);
        if (!response.ok || !result?.token || !result.fields) {
          throw cmsError(result?.message || '사진 업로드 기능에 연결할 수 없습니다.', response.ok ? 503 : response.status);
        }
        return result;
      }
      if (path === '/api/post' && method === 'POST') {
        const { _revision, ...post } = body.post;
        return await save(reference('cmsPosts', post.id), post, body.expected, body.draftId);
      }
      if (path === '/api/post' && method === 'DELETE') {
        if (body.original) return await changeTrash(body.id, 'archive', body);
        return await save(reference('cmsPosts', body.id), { id: body.id, deleted: true }, body.expected);
      }
      if (path === '/api/slides' && method === 'PUT') {
        if (body.slides.length > 50) throw cmsError('메인 슬라이드는 최대 50개까지 저장할 수 있습니다.', 400);
        return await save(hero, { slides: body.slides }, body.expected);
      }
      throw cmsError('지원하지 않는 요청입니다.', 404);
    } catch (error) {
      throw explainError(error);
    }
  }

  return { request };
}
