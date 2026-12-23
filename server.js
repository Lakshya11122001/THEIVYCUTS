const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto'),{Readable}=require('stream');
const R=__dirname,PUB=path.join(R,'public'),UP=path.join(R,'uploads'),DT=path.join(R,'data');
const cf=path.join(DT,'config.json'),uf=path.join(DT,'users.json'),ct=path.join(DT,'content.json'),PORT=process.env.PORT||3000;
[UP,DT].forEach(d=>fs.mkdirSync(d,{recursive:true}));
const rd=f=>JSON.parse(fs.readFileSync(f)),wr=(f,o)=>{fs.writeFileSync(f+'.tmp',JSON.stringify(o,null,1));fs.renameSync(f+'.tmp',f)};
const mk=(user,pw)=>{const salt=crypto.randomBytes(16).toString('hex');return{user,salt,hash:crypto.scryptSync(pw,salt,32).toString('hex')}};
const ok=(c,pw)=>crypto.timingSafeEqual(crypto.scryptSync(pw,c.salt,32),Buffer.from(c.hash,'hex'));
const newId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,5);
const ROLES=['admin','editor','uploader'];
// First run: your existing login becomes the first admin
if(!fs.existsSync(uf)){let c;try{c=rd(cf)}catch(e){}
 wr(uf,[{...(c&&c.hash?c:mk('admin','admin123')),role:'admin',active:true}])}
// First run: add categories to your existing content
if(!fs.existsSync(ct))wr(ct,{videos:[],posts:[]});
{const c=rd(ct);if(!c.cats){
 if(fs.statSync(ct).size)fs.copyFileSync(ct,ct+'.backup');
 c.cats=[{id:'v',name:'Videos',sub:'Tap a video to watch it with sound',type:'videos',cols:4},
  {id:'m',name:'Healthcare posts',sub:'Social content for hospitals, clinics and doctors',type:'posts',cols:4},
  {id:'o',name:'Other posts',sub:'Events, announcements, hiring and more',type:'posts',cols:4}];
 c.videos.forEach(x=>x.c='v');c.posts.forEach(x=>{if(x.c!=='m')x.c='o'});wr(ct,c)}}
const M={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif','.mp4':'video/mp4','.webm':'video/webm','.mov':'video/quicktime'};
const S=new Map(),F={};
const token=q=>(/(?:^|;\s*)t=([a-f0-9]+)/.exec(q.headers.cookie||'')||[])[1];
// Looked up on every request, so blocking or changing a role takes effect at once
const who=q=>{const x=S.get(token(q));if(!x||x.exp<Date.now())return null;return rd(uf).find(u=>u.user===x.user&&u.active)||null};
const catIn=b=>({name:String(b.name||'').trim().slice(0,60),sub:String(b.sub||'').trim().slice(0,140),cols:[2,3,4].includes(+b.cols)?+b.cols:4});
const body=async q=>{const c=[];for await(const x of q)c.push(x);return JSON.parse(Buffer.concat(c).toString()||'{}')};
const json=(s,o,c=200)=>{s.writeHead(c,{'Content-Type':'application/json'});s.end(JSON.stringify(o))};
const rm=x=>[x.s,x.p].forEach(f=>{if(f&&f.startsWith('uploads/'))fs.unlink(path.join(R,f),()=>{})});
function serve(q,s,file){
 fs.stat(file,(e,st)=>{
  if(e||!st.isFile()){s.writeHead(404);return s.end('Not found')}
  const t=M[path.extname(file).toLowerCase()]||'application/octet-stream',r=q.headers.range;
  if(r){const m=/bytes=(\d*)-(\d*)/.exec(r),a=+m[1]||0,b=m[2]?+m[2]:st.size-1;
   s.writeHead(206,{'Content-Type':t,'Content-Range':`bytes ${a}-${b}/${st.size}`,'Accept-Ranges':'bytes','Content-Length':b-a+1});
   fs.createReadStream(file,{start:a,end:b}).pipe(s)}
  else{s.writeHead(200,{'Content-Type':t,'Content-Length':st.size,'Accept-Ranges':'bytes'});fs.createReadStream(file).pipe(s)}
 })}
http.createServer(async(q,s)=>{
 try{
  const p=new URL(q.url,'http://x').pathname;
  if(p==='/api/content'){const c=rd(ct),cats=c.cats.filter(x=>!x.h),show=x=>!x.h&&cats.some(k=>k.id===x.c);
   return json(s,{cats,videos:c.videos.filter(show),posts:c.posts.filter(show)})}
  if(p==='/api/me'){const u=who(q);return json(s,{ok:!!u,user:u&&u.user,role:u&&u.role})}
  if(p==='/api/login'&&q.method==='POST'){
   const ip=q.socket.remoteAddress,f=F[ip]=F[ip]||{n:0,t:0};
   if(f.n>=5&&Date.now()-f.t<60000)return json(s,{error:'Too many attempts. Wait a minute and try again.'},429);
   const b=await body(q),u=rd(uf).find(x=>x.user===String(b.username||''));
   if(u&&ok(u,String(b.password||''))){
    if(!u.active)return json(s,{error:'This account is not authorized. Ask your admin.'},403);
    f.n=0;const t=crypto.randomBytes(24).toString('hex');S.set(t,{user:u.user,exp:Date.now()+12*36e5});
    s.setHeader('Set-Cookie','t='+t+'; Path=/; HttpOnly; SameSite=Strict');return json(s,{ok:1,user:u.user,role:u.role})}
   f.n++;f.t=Date.now();return json(s,{error:'Incorrect username or password.'},401)}
  if(p.startsWith('/api/')){
   const me=who(q);
   if(!me)return json(s,{error:'Please log in'},401);
   const no=(m,c=400)=>json(s,{error:m},c),done=()=>json(s,{ok:1});
   if(p==='/api/admin/content')return json(s,rd(ct));
   if(p==='/api/users'&&me.role==='admin'&&q.method==='GET')return json(s,rd(uf).map(({user,role,active})=>({user,role,active})));
   if(q.method!=='POST')return no('Not found',404);
   if(p==='/api/logout'){S.delete(token(q));return done()}
   if(p==='/api/add'){
    const fd=await new Response(Readable.toWeb(q),{headers:{'content-type':q.headers['content-type']}}).formData();
    const type=fd.get('type')==='video'?'videos':'posts',cat=String(fd.get('cat'));
    if(!rd(ct).cats.some(k=>k.id===cat&&k.type===type))return no('Choose a category first.');
    const save=async f=>{const e=path.extname(f.name||'').toLowerCase();if(!/^\.(png|jpe?g|webp|gif|mp4|webm|mov)$/.test(e))throw new Error('File type not allowed');
     const n=Date.now()+'-'+Math.random().toString(36).slice(2,7)+e;fs.writeFileSync(path.join(UP,n),Buffer.from(await f.arrayBuffer()));return 'uploads/'+n};
    const items=[];
    if(type==='videos'){const po=fd.get('poster');items.push({id:newId(),c:cat,s:await save(fd.get('file')),p:po&&po.size?await save(po):''})}
    else for(const f of fd.getAll('file'))items.push({id:newId(),c:cat,s:await save(f)});
    const c=rd(ct);c[type].push(...items);wr(ct,c);return done()}
   if(p==='/api/account'){
    const b=await body(q),all=rd(uf),g=all.find(x=>x.user===me.user);
    if(!ok(g,String(b.current||'')))return no('Current password is incorrect.',401);
    const u=String(b.user||'').trim()||g.user,pw=String(b.password||'')||String(b.current);
    if(!/^[\w.-]{3,30}$/.test(u)||pw.length<6)return no('Username needs 3-30 letters or numbers and password 6+.');
    if(u!==g.user&&all.some(x=>x.user===u))return no('That username is taken.');
    Object.assign(g,mk(u,pw));wr(uf,all);S.get(token(q)).user=u;return done()}
   const b=await body(q);
   const need=p.startsWith('/api/cat/')||p.startsWith('/api/users/')?['admin']:['admin','editor'];
   if(!need.includes(me.role))return no('Your role does not allow this.',403);
   if(p.startsWith('/api/users/')){
    const all=rd(uf),name=String(b.user||'').trim(),u=all.find(x=>x.user===name),pw=String(b.password||'');
    if(p==='/api/users/add'){
     if(!/^[\w.-]{3,30}$/.test(name)||pw.length<6)return no('Username needs 3-30 letters or numbers and password 6+.');
     if(u)return no('That username is taken.');
     if(!ROLES.includes(b.role))return no('Choose a role.');
     all.push({...mk(name,pw),role:b.role,active:b.active===true});wr(uf,all);return done()}
    if(!u)return no('User not found.',404);
    if(u.user===me.user)return no('You cannot change your own access here.');
    if(p==='/api/users/role'&&ROLES.includes(b.role))u.role=b.role;
    else if(p==='/api/users/active')u.active=b.active===true;
    else if(p==='/api/users/password'){if(pw.length<6)return no('Password needs 6+ characters.');Object.assign(u,mk(u.user,pw))}
    else if(p==='/api/users/delete')all.splice(all.indexOf(u),1);
    else return no('Not found',404);
    if(p==='/api/users/password'||p==='/api/users/delete')for(const [t,x] of S)if(x.user===name)S.delete(t);
    wr(uf,all);return done()}
   const c=rd(ct);
   if(p.startsWith('/api/cat/')){
    const k=c.cats.find(x=>x.id===b.id);
    if(p==='/api/cat/add'){const n=catIn(b);if(!n.name)return no('Enter a category name.');
     c.cats.push({id:newId(),type:b.type==='videos'?'videos':'posts',...n});wr(ct,c);return done()}
    if(!k)return no('Category not found.',404);
    if(p==='/api/cat/edit'){const n=catIn(b);if(!n.name)return no('Enter a category name.');Object.assign(k,n)}
    else if(p==='/api/cat/hide')k.h=!k.h;
    else if(p==='/api/cat/move'){const i=c.cats.indexOf(k),j=i+(b.dir<0?-1:1);if(c.cats[j]){c.cats[i]=c.cats[j];c.cats[j]=k}}
    else if(p==='/api/cat/delete'){if(c[k.type].some(x=>x.c===k.id))return no('Delete the items in this category first.');c.cats.splice(c.cats.indexOf(k),1)}
    else return no('Not found',404);
    wr(ct,c);return done()}
   if(p==='/api/hide'){['videos','posts'].forEach(k=>c[k].forEach(x=>{if(x.id===b.id)x.h=!x.h}));wr(ct,c);return done()}
   if(p==='/api/delete'){['videos','posts'].forEach(k=>{c[k]=c[k].filter(x=>{if(x.id!==b.id)return true;rm(x);return false})});wr(ct,c);return done()}
   if(p==='/api/clear'){const k=c.cats.find(x=>x.id===b.c);if(!k)return no('Category not found.',404);
    c[k.type]=c[k.type].filter(x=>{if(x.c!==k.id)return true;rm(x);return false});wr(ct,c);return done()}
   return no('Not found',404)}
  const f=p==='/'?'index.html':p==='/admin'?'admin.html':decodeURIComponent(p.slice(1));
  const up=f.startsWith('uploads/'),root=up?UP:PUB,full=path.normalize(path.join(root,up?f.slice(8):f));
  if(!full.startsWith(root+path.sep)){s.writeHead(403);return s.end('Forbidden')}
  serve(q,s,full)
 }catch(e){json(s,{error:e.message},500)}
}).listen(PORT,'0.0.0.0',()=>console.log('Website: http://localhost:'+PORT+'\nAdmin:   http://localhost:'+PORT+'/admin\nFirst-time login: admin / admin123 (change it in Admin > Account)'));
