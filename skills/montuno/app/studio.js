// The live panels: what is under the red line, what was done and by whom, facts about the video, and Claude's pointer.
const Studio=(()=>{
  const clean=c=>String(c.text??c.label??c.media??'').replace(/[*\n]+/g,' ').replace(/\.\w{2,4}$/,'').trim(),pop0=(c,extra)=>{sel=c.id;if(T<c.start||T>=end(c))T=q(c.start+Math.min(c.dur/2,.8));render();reveal(c.id);extra?.()};
  const nowL=el('div',{id:'nowL'}),nowI=el('span',{className:'inf'}),logL=el('div',{id:'logL'}),logI=el('span',{className:'inf'}),h=(t,i)=>el('div',{className:'ph'},el('h2',{textContent:t}),i);
  const side=el('aside',{id:'side'},el('section',{id:'nowP',className:'panel'},h('At the red line',nowI),nowL),el('section',{id:'logP',className:'panel'},h('What was done',logI),logL));side.setAttribute('aria-label','What is happening');for(const[k,t]of[['c','Drag to resize the tools'],['d','Drag to resize the settings']]){const v=el('div',{className:'vg '+k});v.setAttribute('role','separator');v.setAttribute('aria-orientation','vertical');v.setAttribute('aria-label',t);side.append(v);grips([v])}$('bin').after(side);
  const shi=el('span',{id:'shi'});$('stage').prepend(el('div',{id:'sh',className:'ph'},el('h2',{textContent:'Preview'}),shi));
  const saved=el('span',{id:'saved'}),who=el('div',{className:'who'});$('name').replaceWith(who);who.append(NAME,saved);
  const mode=el('span',{id:'mode',textContent:'PAUSED'});$('time').after(mode);
  const inf={};for(const t of['media','text','audio','motion']){inf[t]=el('span',{className:'inf'});document.querySelector(`.pane[data-t=${t}] .ph h2`).after(inf[t])}
  const cur=el('div',{id:'cur'});cur.innerHTML='<svg viewBox="0 0 20 20"><path d="M3 2l14 7-6.200 1.800L8 17z" fill="#ff8a3d" stroke="#fff" stroke-width="1.300" stroke-linejoin="round"/></svg><b>Claude</b>';cur.setAttribute('aria-hidden','true');document.body.append(cur);

  /* what is under the red line */
  let nk='';function now(){if(!P)return;mode.textContent=playing?'PLAYING 1X':'PAUSED';shi.textContent=`${P.width} x ${P.height}, ${P.fps} fps`;curve();if(!side.offsetWidth)return;
    const at=T<total()?T:Math.max(0,T-1/P.fps),l=P.tracks.flatMap(t=>t.off?[]:P.clips.filter(c=>c.track===t.id&&at>=c.start-1e-4&&at<end(c)-1e-4).map(c=>[c,t])),k=l.map(([c])=>c.id+clean(c)+c.track).join()+sel+P.tracks.map(t=>t.name).join();if(k===nk)return;nk=k;nowI.textContent=l.length===1?'1 piece':`${l.length} pieces`;
    const had=document.activeElement?.closest?.('#nowL')&&document.activeElement.dataset.id;nowL.replaceChildren(...(l.length?l.map(([c,t])=>{const b=el('button',{className:'lr'+(c.id===sel?' on':''),title:`Change "${clean(c)}"`,onclick:()=>pop0(c)},el('i'),el('span',{textContent:t.name}),el('b',{textContent:clean(c)}));b.dataset.id=c.id;b.style.setProperty('--tc',hue(t));return b}):[el('p',{className:'hint',style:'padding:2px 6px',textContent:'Nothing here. Move the red line over a clip.'})]));if(had)nowL.querySelector(`[data-id="${had}"]`)?.focus()}

  /* what was done: the steps the server records */
  let n=0,curS=null,prevS=null,log=[],lt=0,busy=null;const line=(a,s,b)=>({who:s.by==='you'?'you':'claude',id:s.put?.[0]?.id,note:s.ask?`asked "${s.ask}"`:s.note||Build.describe(a,b)});
  function read(){clearTimeout(lt);lt=setTimeout(()=>{busy=(busy||Promise.resolve()).then(pull).catch(()=>{})},250)}
  async function pull(){const r=await api('GET','api/steps'+(n?`?since=${n-1}`:''));if(!r.ok)return;const d=r.data,first=!curS;let fresh=0;
    if(d.base){curS=d.base;prevS=null;log=[];fresh=n?0:d.total}else{const same=d.total===n;if(prevS)curS=prevS;log.pop();if(!same)fresh=d.total-n;else fresh=0}
    d.steps.forEach((s,i)=>{prevS=curS;const b=s.ask?curS:Shared.after(curS,s);if(d.steps.length-i<=80)log.push(line(curS,s,b));curS=b});n=d.total;log=log.slice(-80);show(first?0:fresh)}
  function show(fresh){const x=chatS;logI.textContent=x.working?'Claude is working':x.linked?'Claude is ready':n?`${n} step${n>1?'s':''}`:'';if(fresh==null)return;
    logL.replaceChildren(...(log.length?log.map((s,i)=>{const c=s.id&&get(s.id),b=el(c?'button':'div',{className:`lg ${s.who}${i>=log.length-fresh?' new':''}`,...(c?{onclick:()=>{const c=get(s.id);if(c)pop0(c)},title:'Show this clip'}:{})},el('b',{textContent:s.who==='you'?'You':'Claude'}),el('span',{textContent:s.note}));return b}):[el('p',{className:'hint',style:'padding:2px 6px',textContent:'Every change you or Claude makes is listed here from now on.'})]));logL.scrollTop=logL.scrollHeight}

  function all(){if(!P)return;document.body.classList.toggle('wide',P.width>P.height);saved.textContent=(off?'not saved':dirty?'saving':'saved')+`, ${P.clips.length} piece${P.clips.length===1?'':'s'}`;const k=t=>P.clips.filter(c=>trackOf(c)?.kind===t).length,m=[...M.values()],v=m.filter(x=>x.kind!=='audio').length,a=m.length-v;
    inf.media.textContent=v+' file'+(v===1?'':'s');inf.audio.textContent=a+' file'+(a===1?'':'s');inf.text.textContent=k('text')+' piece'+(k('text')===1?'':'s');inf.motion.textContent=P.clips.filter(c=>c.motionIn||c.motionOut||c.drift||c.trans).length+' moving';nk='';now();show()}

  /* settings when nothing is selected: the video itself */
  const KEYS=['color','accent','bgColor','badgeColor'];
  let made={};function done(){return api('GET','api/exports').then(r=>{if(r.ok){made=r.data;if(!sel&&P)renderInsp()}}).catch(()=>{})}
  // on a narrow page the frame shape lives here instead of the top bar
  const shapeAt=()=>{const a=$('shape'),s=a.cloneNode(true);s.removeAttribute('id');s.className='nar';s.hidden=true;s.style.cssText='width:100%;grid-column:1/-1';s.setAttribute('aria-label','Frame shape');s.value=a.value;s.onchange=()=>{a.value=s.value;a.onchange({target:a})};return s};
  function video(){const cols=new Map();for(const c of P?.clips||[])if(trackOf(c)?.kind==='text')for(const k of KEYS){const v=(c[k]||'').toLowerCase();if(/^#[0-9a-f]{6}$/.test(v)&&(k!=='bgColor'||c.bg)&&(k!=='badgeColor'||c.badge)&&(k!=='accent'||/\*/.test(c.text)))cols.set(v,(cols.get(v)||0)+1)}
    const n=t=>P.clips.filter(c=>trackOf(c)?.kind===t).length,sw=el('div',{className:'sw'},...[...cols].sort((a,b)=>b[1]-a[1]).slice(0,10).map(([v,k])=>{const i=el('input',{type:'color',value:v,title:`Change ${v} everywhere (${k} place${k>1?'s':''})`});i.setAttribute('aria-label',i.title);i.onchange=()=>{const to=i.value.toLowerCase();if(to===v)return;edit(()=>{for(const c of P.clips)if(!trackOf(c).lock)for(const x of KEYS)if((c[x]||'').toLowerCase()===v)c[x]=to});say(`Changed ${v} to ${to} everywhere. Undo reverses it`)};return i}));
    const card=(t,...k)=>el('div',{className:'card'},el('h3',{textContent:t}),...k),kv=o=>el('dl',{className:'kv'},...Object.entries(o).flatMap(([a,b])=>[el('dt',{textContent:a}),el('dd',{textContent:b})]));
    return[el('p',{className:'hint',textContent:'Click a clip, or click words and pictures in the preview, to change them. Drag to move. Pull a corner to resize.'}),...(P?[card('This video',shapeAt(),kv({Length:tc(total()),Shape:`${P.width} x ${P.height}`,'Pictures and video':n('video'),Text:n('text'),Sound:n('audio'),Tracks:P.tracks.length}))]:[]),...(cols.size?[card('Text colours',sw,el('p',{className:'hint',style:'grid-column:1/-1;font-size:11.5px',textContent:'Click a colour to change it in the whole video.'}))]:[]),
      ...(made.files?.length?[card('Finished videos',...made.files.map(f=>el('a',{className:'fin',href:'exports/'+encodeURIComponent(f.name),target:'_blank',title:f.name},el('span',{textContent:new Date(f.at).toLocaleString([],{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'})}),el('small',{textContent:(f.size/1e6).toFixed(f.size<1e7?1:0)+' MB'}))),el('p',{className:'hint',style:'font-size:11.5px;overflow-wrap:anywhere;grid-column:1/-1',textContent:'Saved in '+made.folder}))]:[]),
      el('div',{className:'card'},...[['Watch it build','bBuild'],['Safe area','bSafe'],['Help','bHelp']].map(([t,id])=>el('button',{type:'button',className:'wide nar',hidden:true,textContent:t,onclick:()=>$(id).click()})),el('button',{type:'button',className:'wide',textContent:'Keyboard shortcuts',onclick:()=>$('bKeys').onclick()}),el('button',{type:'button',className:'wide',textContent:'Layout and second screen',onclick:()=>$('bView').onclick()}))]}

  /* the motion of the selected clip, drawn as a curve */
  let cc=null;function motion(c,card,field){field('Comes in','motionIn',{type:'seg',def:'',options:[['','None'],['fade','Fade'],['up','Up'],['zoom','Zoom'],['pop','Pop']]});if(c.motionIn||c.motionOut){cc=el('canvas',{className:'curve'});cc.setAttribute('aria-hidden','true');cc.id0=c.id;card.append(cc);field('Seconds it takes','motionDur',{type:'slide',min:.1,max:2,step:.05,def:.6})}}
  function curve(){const c=cc?.isConnected&&get(cc.id0);if(!c)return;const w=cc.clientWidth,h=cc.clientHeight,r=devicePixelRatio||1;if(!w)return;cc.width=w*r;cc.height=h*r;const g=cc.getContext('2d');g.scale(r,r);const d=mdur(c),X=t=>8+(w-16)*t,Y=v=>h-14-(h-30)*v,f=p=>c.motionIn==='pop'?1+2.70158*(p-1)**3+1.70158*(p-1)**2:1-(1-p)**3,a=c.motionIn?d/c.dur:0,b=c.motionOut?d/c.dur:0;
    g.strokeStyle='#ffffff14';g.beginPath();for(let i=1;i<4;i++){g.moveTo(X(i/4),0);g.lineTo(X(i/4),h)}g.stroke();g.strokeStyle='#ff8a3d';g.lineWidth=2;g.beginPath();for(let i=0;i<=120;i++){const t=i/120,v=t<a?f(t/a):t>1-b?f((1-t)/b):1;i?g.lineTo(X(t),Y(v)):g.moveTo(X(t),Y(v))}g.stroke();const at=(T-c.start)/c.dur;if(at>=0&&at<=1){g.fillStyle='#ff5148';g.fillRect(X(at)-.75,0,1.5,h)}}

  /* while Claude edits, the timeline keeps the whole video in view and the red line goes to the change, unless the user is busy */
  let used=0;for(const n of['pointerdown','keydown','wheel'])addEventListener(n,()=>{used=Date.now()},{capture:true,passive:true});
  const fol=$('fol');try{fol.checked=localStorage.follow!=='0'}catch{}fol.onchange=()=>{try{localStorage.follow=fol.checked?1:0}catch{}};
  function follow(l){const f=document.activeElement;if(dragging)return;if(fitted)fit();
    if(!fol.checked||playing||!l.length||Date.now()-used<4000||document.querySelector('dialog[open]')||(f?.matches('input:not([type=range]):not([type=checkbox]),textarea')&&f.value))return;
    const s=l.filter(c=>{const t=trackOf(c);return t&&t.kind!=='audio'&&!t.off}).sort((a,b)=>a.start-b.start);if(s.length&&!s.some(c=>T>=c.start&&T<end(c)))seek(s[0].start+Math.min(s[0].dur*.6,1.2));reveal((s[0]||l[0]).id)}

  /* Claude's pointer goes to each clip it changed */
  let trip=0;async function point(l){if(!l.length||matchMedia('(prefers-reduced-motion:reduce)').matches||document.hidden)return;const me=++trip,tl=$('tl');l=[...l].sort((a,b)=>a.start-b.start);if(l.length>7){const s=(l.length-1)/6;l=Array.from({length:7},(_,i)=>l[Math.round(i*s)])}
    if(!cur.classList.contains('on')){const r=$('say').getBoundingClientRect();cur.style.transform=`translate(${r.width?r.right-30:innerWidth/2}px,${r.width?r.top:innerHeight/2}px)`;await new Promise(r=>setTimeout(r,30))}cur.classList.add('on');
    for(const c of l){const e=clipEls.get(c.id);if(me!==trip)return;if(!e)continue;const r=e.getBoundingClientRect(),b=tl.getBoundingClientRect(),x=cl(r.left+Math.min(r.width/2,60),b.left+HEAD,b.right-70),y=cl(r.top+r.height/2,b.top+30,b.bottom-34);cur.style.transform=`translate(${x}px,${y}px)`;await new Promise(r=>setTimeout(r,430))}
    await new Promise(r=>setTimeout(r,500));if(me===trip)cur.classList.remove('on')}
  return{now,all,read,done,video,motion,point,follow,get log(){return log},get total(){return n}};
})();
