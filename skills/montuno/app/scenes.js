// Scenes that are still being made: their pictures on the timeline and in the preview as they arrive, how far each one is, and "Watch live".
// The server follows the renderer's files (making.js) and gives this page small copies.
const Scenes=(()=>{
  let W={},live=null,mine=-1,put=-1,cur='',curAt=0,asked=0,changed=Date.now(),loaded=0,soonT=0,bare=false,began=null,ended=null;const seen=new Set();const pics=new Map(),last=new Map();
  const of=c=>c?.making?W[c.making.key]:null,name=c=>c.label||'A scene',plural=(n,w)=>`${n} ${w}${n===1?'':'s'}`,
    visible=c=>{const t=trackOf(c);return t&&!t.off},opened=()=>{const k=new Set();return(P?.clips||[]).filter(c=>c.making&&!k.has(c.making.key)&&k.add(c.making.key)).sort((a,b)=>a.start-b.start)};
  const soon=()=>{if(!soonT)soonT=setTimeout(()=>{soonT=0;if(P&&!dragging)renderTimeline();refresh()},90)};
  const urlOf=x=>`cache/${x[1]}?${x[2]}`;
  function pic(x){const u=urlOf(x);let i=pics.get(u);if(!i){i=new Image();i.onload=()=>{loaded++;soon()};i.onerror=()=>{i.bad=true};i.src=u;pics.set(u,i);if(pics.size>600)pics.delete(pics.keys().next().value)}return i}
  // the picture nearest to a moment: the one that would be on screen, or the closest there is so far
  function near(c,t){const l=of(c)?.pics;if(!l?.length)return null;const s=(c.in||0)+t-c.start;let a=0,b=l.length-1;while(a<b){const m=(a+b+1)>>1;if(l[m][0]<=s+.02)a=m;else b=m-1}const x=l[a],y=l[a+1];return y&&s-x[0]>.4&&y[0]-s<s-x[0]?y:x}
  const shot=(c,t)=>{const x=near(c,t),i=x&&pic(x);if(i?.naturalWidth){const r={e:i,w:i.naturalWidth,h:i.naturalHeight};last.set(c.making.key,r);return r}return x?last.get(c.making.key):null};
  /* what the preview draws: its newest picture, or a card with its name. Nothing when it is a layer over something else */
  function src(c,t,under){if(playing)for(const x of of(c)?.pics||[]){const d=x[0]-(c.in||0)-(t-c.start);if(d>0&&d<1.5)pic(x)}const r=shot(c,t);if(r)return r;if(c.media||under)return null;bare=true;return card(c)}
  // titles in dark ink need a light card under them
  const inky=c=>{const l=P.clips.filter(x=>x.text&&!x.bg&&visible(x)&&x.start<end(c)&&end(x)>c.start);return l.filter(x=>Shared.lum(/^#[0-9a-f]{6}$/i.test(x.color)?x.color:'#ffffff')<.2).length*2>l.length};
  let cardC=null,cardK='';function card(c){const w=Math.round(P.width/2),h=Math.round(P.height/2),dark=inky(c),k=[name(c),w,h,dark,document.fonts?.status].join();if(k===cardK)return{e:cardC,w,h};cardK=k;cardC=el('canvas',{width:w,height:h});const g=cardC.getContext('2d'),u=Math.min(w,h)/100;
    g.fillStyle=dark?'#dcd6cc':'#1d1c20';g.fillRect(0,0,w,h);g.strokeStyle=dark?'#0000000a':'#ffffff08';g.lineWidth=u*3;for(let x=-h;x<w;x+=u*9){g.beginPath();g.moveTo(x,h);g.lineTo(x+h,0);g.stroke()}
    g.textAlign='center';g.textBaseline='middle';const f=s=>`700 ${s}px Archivo,-apple-system,"Helvetica Neue",Arial,sans-serif`,lines=[''];g.font=f(u*8.5);for(const x of name(c).split(/\s+/)){const t=lines.at(-1)?lines.at(-1)+' '+x:x;if(!lines.at(-1)||g.measureText(t).width<w*.8)lines[lines.length-1]=t;else lines.push(x)}
    const l=lines.slice(0,4),y=h/2-(l.length-1)*u*5;g.fillStyle=dark?'#2a2730':'#f3f0ec';l.forEach((t,i)=>g.fillText(t,w/2,y+i*u*10));g.fillStyle=dark?'#a8430a':'#ff8a3d';g.font=f(u*4.2);g.fillText('Being made',w/2,y-u*11);return{e:cardC,w,h}}
  const ready=t=>(P?.clips||[]).every(c=>{if(!c.making||!visible(c)||t<c.start||t>=end(c))return true;const x=near(c,t),i=x&&pic(x);return!i||i.complete});
  // how wide the finished picture will be: a picture shaped like the frame is a full frame, even when it is a small test
  const wide=(c,w,h)=>Math.abs(w/h/(P.width/P.height)-1)<.03?P.width:w;

  /* the clip on the timeline fills up from its own pictures; what is missing stays striped */
  const sig=c=>{const i=of(c);return i?[i.pics.length,i.at,loaded].join():'-'};
  function strip(cv,c,m,w,h){if(m?.status==='ready')paint(cv,c,m,w,h);else{cv.width=Math.min(8000,Math.max(1,Math.round(w)));cv.height=h;cv.style.width=w+'px'}const l=of(c)?.pics;if(!l?.length||trackOf(c).kind==='audio')return;
    const g=cv.getContext('2d'),k=w/cv.width,i0=l.map(x=>pics.get(urlOf(x))).find(i=>i?.naturalWidth),r=i0?i0.naturalWidth/i0.naturalHeight:P.width/P.height,tw=Math.max(8,h*r)/k,wide=Math.max(0,(of(c).gap||.084)-tw*k/pps)+.002;let j=0;
    for(let x=0;x<cv.width;x+=tw){const t0=(c.in||0)+x*k/pps,t1=t0+tw*k/pps;while(j<l.length&&l[j][0]<t0-wide)j++;if(j>=l.length)break;if(l[j][0]>=t1)continue;const i=pic(l[j]);if(i.naturalWidth)g.drawImage(i,x,0,tw,h)}}
  const share=i=>i?i.stage==='draw'?i.all?i.done/i.all:0:i.stage==='join'||i.stage==='in'?1:0:0,pct=c=>{const i=of(c),s=share(i);return s?Math.max(1,Math.min(99,Math.floor(s*100)))+'%':''};
  const title=c=>name(c)+(pct(c)?`  ${pct(c)}`:'');

  /* one row above the timeline says what is being made, in every tab and every size */
  const ago=t=>Math.round((Date.now()-t)/60e3),long=s=>s<8?'a few seconds left':s<90?`about ${Math.round(s/5)*5} s left`:`about ${Math.round(s/60)} min left`;
  const words=(i,c)=>!i||i.stage==='wait'&&!c?.making.frames.length?'Being made':i.error?'The finished file cannot be used yet':i.stage==='draw'?(i.all?`${i.done} of ${i.all} pictures`:`${plural(i.done,'picture')} so far`)+(i.left!=null?', '+long(i.left):ago(i.at)>=2?`, no new one for ${ago(i.at)} min`:''):i.stage==='test'?plural(i.pics.length,'test picture'):i.stage==='join'?'All pictures are there, joining them':i.stage==='in'?'Finished, putting it in':'No picture yet';
  const bIcon=el('span',{className:'mi'},icon('spark')),bName=el('b'),bText=el('span',{className:'mt2'}),bMore=el('span',{className:'mm'}),bGo=el('button',{type:'button',className:'mg'}),row=el('div',{id:'mk',hidden:true},bIcon,el('button',{type:'button',className:'mw',title:'Go to this scene'},bName,bText,bMore),bGo);row.setAttribute('role','status');$('panel').prepend(row);
  const now=()=>{const l=opened();return l.find(c=>c.making.key===cur&&of(c))||[...l].filter(c=>of(c)?.at).sort((a,b)=>of(b).at-of(a).at)[0]||l[0]};
  function bar(){if(!P)return;const l=opened();if(l.length){ended=null;for(const c of l){seen.add(c.making.key);began=Math.min(began??c.start,c.start)}}else if(began!==null){ended={from:began,many:seen.size};began=null;seen.clear()}
    const c=now(),i=of(c),any=l.some(c=>of(c)?.pics.length),blind=!l.length&&P.clips.length>0&&!P.clips.some(c=>trackOf(c).kind!=='audio'),help=!any&&(l.length||blind)&&(chatS.linked||chatS.working)&&Date.now()-changed>(blind?60e3:120e3);
    const on=!!l.length||!!help;if(row.hidden===on){row.hidden=!on;$('panel').classList.toggle('mk',on);if(P)renderTimeline()}if(!on)return;
    bName.textContent=l.length?name(c):'No picture yet';bText.textContent=l.length?words(i,c):'Claude may still be drawing it';bMore.textContent=l.length>1?`${l.length-1} more scene${l.length>2?'s':''}`:'';row.style.setProperty('--p',share(i));row.classList.toggle('busy2',!!i&&Date.now()-i.at<20e3);
    const w=help?asked&&Date.now()-asked<120e3?'Asked':'Show me what you have':any?'Watch live':'';bGo.hidden=!w;bGo.textContent=w;bGo.disabled=w==='Asked';bGo.classList.toggle('on',w==='Watch live'&&!!live);if(w==='Watch live')bGo.setAttribute('aria-pressed',!!live);else bGo.removeAttribute('aria-pressed');bGo.title=w==='Watch live'?live?'The red line follows the newest picture. Click to stop':'The red line follows the newest picture':w?'Asks Claude to put its work on the timeline now':'';
    const n=$('mkI');if(n){const c=get(sel);n.textContent=c?.making?words(of(c),c)+'.':''}}
  row.querySelector('.mw').onclick=()=>{const c=now();if(!c)return;sel=c.id;seek(Math.min(end(c)-1/P.fps,Math.max(c.start,T>=c.start&&T<end(c)?T:c.start)));render();reveal(c.id,T)};
  bGo.onclick=async()=>{if(bGo.textContent==='Watch live'){live=!live;if(live){mine=T;newest()}return bar()}asked=Date.now();bar();setTab('claude');view='chat';renderTalk();const r=await api('POST','api/chat',{text:'Show me what you have so far, and keep it filling in while you work.',how:true,playhead:+T.toFixed(3)}).catch(()=>null);if(!r?.ok){asked=0;say('Not sent: the editor server is not running',true);bar()}};

  /* the red line goes along with the newest picture, until the user goes somewhere else */
  let used=0;for(const n of['pointerdown','keydown','wheel'])addEventListener(n,()=>{used=Date.now()},{capture:true,passive:true});
  const free=()=>!playing&&!dragging&&!document.hidden&&!Build.open&&!document.querySelector('dialog[open]');
  const newer=(a,b)=>(a[2]-b[2]+1e8)%1e8<5e7,latest=l=>l.reduce((a,b)=>newer(b,a)?b:a),been=new Map(); // when a picture was made: a number that starts over after a day
  function go(c,x){been.set(c.making.key,x);const t=c.start+x[0]-(c.in||0);if(t<c.start-.05||t>=end(c))return;seek(Math.max(c.start,t));mine=put=T;reveal(c.id,T)}
  function newest(){const c=now(),l=of(c)?.pics;if(l?.length)go(c,latest(l))}
  function follow(fresh){if(!fresh.length)return;if(live&&T!==mine)live=false;if(live===null&&$('fol').checked&&free()&&Date.now()-used>4000){live=true;mine=T}if(!live||!free())return;
    let f=fresh.find(x=>x[0].making.key===cur);if(f)curAt=Date.now();else{if(cur&&Date.now()-curAt<12e3&&opened().some(c=>c.making.key===cur))return;f=fresh[0];cur=f[0].making.key;curAt=Date.now()}const b=been.get(cur);if(!b||newer(f[1],b))go(...f)} // the copies come in a mixed order: never back to an older picture
  // Claude's own jumps keep "Watch live" on. `put`: where the editor, not the user, has left the red line
  const moved=fn=>{const was=live&&T===mine,at=T;fn();if(T!==at)put=T;if(was)mine=T};
  async function load(){const r=await api('GET','api/making').catch(()=>null);if(!r?.ok)return;const old=W;W=r.data;if(!P)return;const fresh=[];
    for(const c of opened()){const i=of(c),k=new Set((old[c.making.key]?.pics||[]).map(x=>x[1]+x[2])),n=(i?.pics||[]).filter(x=>!k.has(x[1]+x[2]));if(n.length&&old[c.making.key])fresh.push([c,latest(n)])}
    if(!Build.open)follow(fresh);soon();bar();nowText()}
  function nowText(){Studio.now()}
  const tag=()=>{const at=T<total()?T:Math.max(0,T-1/P.fps),c=P.clips.find(c=>c.making&&visible(c)&&trackOf(c).kind==='video'&&at>=c.start-1e-4&&at<end(c)-1e-4);if(!c)return'';const i=of(c);return i?.pics.length?i.stage==='test'?'test picture, not final':'being made, not final':c.media?'':'being made'};
  function edited(){changed=Date.now();if(live&&T!==mine)live=false;bar()}

  // what to say when a finished scene is in place. After the last one, play starts where this work began, unless the user has gone somewhere else
  function done(n){const e=ended;if(!e||opened().length)return`"${n}" is finished and in place`;const all=e.many>1,ours=!playing&&(T===put||live&&T===mine);if(ours&&T>e.from){parked=T;parkFrom=e.from}
    return ours||!playing&&T<=e.from?all?'All scenes are finished. Press play to watch them':`"${n}" is finished. Press play to watch it`:all?'All scenes are finished':`"${n}" is finished and in place`}

  /* exporting while a scene is missing: ask first */
  function missing(again){const l=P.clips.filter(c=>c.making&&!c.media&&visible(c));if(!l.length)return false;const n=[...new Set(l.map(name))];say(`Not finished yet: ${n.slice(0,3).join(', ')}${n.length>3?` and ${n.length-3} more`:''}. `,true,true);$('msg').append(el('button',{type:'button',textContent:n.length>1?'Export without them':'Export without it',onclick:()=>{say('');again()}}));sayT=setTimeout(()=>say(''),15000);return true}
  const card2=(c,sec,put)=>{sec('Being made');put(el('p',{id:'mkI',className:'hint',style:'grid-column:1/-1',textContent:words(of(c),c)+'.'}));put(el('p',{className:'hint',style:'grid-column:1/-1;font-size:11.5px',textContent:c.media?'The new version takes the place of this one by itself.':'You can already move it, trim it and give it motion. The finished scene comes in by itself.'}))};
  setInterval(()=>{if(P)bar()},5000);
  return{load,src,shot,ready,wide,sig,strip,title,pct,bar,done,edited,moved,missing,tag,panel:card2,get bare(){return bare},set bare(v){bare=v},get live(){return live},get all(){return W}};
})();
