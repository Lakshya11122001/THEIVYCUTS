const fs=require('fs'),path=require('path');
const R=__dirname,OUT=path.join(R,'cloudflare-site');
const c=JSON.parse(fs.readFileSync(path.join(R,'data','content.json')));
if(!c.cats){c.cats=[{id:'v',name:'Videos',sub:'Tap a video to watch it with sound',type:'videos',cols:4},
 {id:'m',name:'Healthcare posts',sub:'Social content for hospitals, clinics and doctors',type:'posts',cols:4},
 {id:'o',name:'Other posts',sub:'Events, announcements, hiring and more',type:'posts',cols:4}];
 c.videos.forEach(x=>x.c='v');c.posts.forEach(x=>{if(x.c!=='m')x.c='o'})}
const cats=c.cats.filter(x=>!x.h),show=x=>!x.h&&cats.some(k=>k.id===x.c);
const D={cats,videos:c.videos.filter(show),posts:c.posts.filter(show)};
fs.rmSync(OUT,{recursive:true,force:true});fs.mkdirSync(path.join(OUT,'uploads'),{recursive:true});
for(const x of [...D.videos,...D.posts])for(const f of [x.s,x.p]){
 if(!f||!f.startsWith('uploads/'))continue;
 const from=path.join(R,f);
 if(!fs.existsSync(from)){console.log('MISSING: '+f);continue}
 if(fs.statSync(from).size>25*1024*1024)console.log('TOO BIG for Cloudflare (over 25 MB): '+f);
 fs.copyFileSync(from,path.join(OUT,f))}
let h=fs.readFileSync(path.join(R,'public','index.html'),'utf8');
if(!h.includes('window.__DATA__=null')){console.log('public/index.html is not the expected version.');process.exit(1)}
const json=JSON.stringify(D).replace(/</g,'\\u003c');
h=h.replace('window.__DATA__=null',()=>'window.__DATA__='+json).replace(/ · <a href="admin"[^>]*>Admin<\/a>/,'');
fs.writeFileSync(path.join(OUT,'index.html'),h);
console.log('Done. The website is in the "cloudflare-site" folder.');
