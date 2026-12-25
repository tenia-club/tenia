// 로고 악어가 노래하며 걷는 그림. 로고(icons/logo.jpg)에서 글자·얼굴·팔을 떼어 쓰고 다리·꼬리·라켓은 그린다
const W=492,H=610,GROUND=566,LW=4.6; let sprite,BG,live,lg,letters=[],marks=[];
// 핸드폰이 그림 기억을 비우면 캔버스 설정도 처음 값으로 돌아간다. 표시해 둔 값이 사라졌으면 조각 그림을 다시 준비해야 한다
const MARK=7, mark=c=>{const g=c.getContext('2d');g.miterLimit=MARK;marks.push(g);return g};
export const wiped=()=>marks.some(g=>g.isContextLost?.()||g.miterLimit!==MARK);
export async function load(){
  const i=new Image; i.src=new URL('../../icons/logo.jpg',import.meta.url); await i.decode();
  letters=[];marks=[];
  const mk=()=>{const c=document.createElement('canvas');c.width=W;c.height=H;return c};
  const c=mk(),g=c.getContext('2d',{willReadFrequently:true}); g.drawImage(i,0,0);
  const d=g.getImageData(0,0,W,H),p=d.data; BG=[p[4*(20*W+20)],p[4*(20*W+20)+1],p[4*(20*W+20)+2]];
  // const tg=textLayer.getContext('2d'); tg.fillStyle=`rgb(${BG})`; tg.fillRect(0,0,W,H); tg.drawImage(i,0,0,W,225,0,0,W,225);
  // 하늘색 성분을 투명으로 바꾼다
  for(let k=0;k<p.length;k+=4){ let cy=(p[k+2]-p[k])/(BG[2]-BG[0]); cy=Math.max(0,Math.min(1,(cy-.06)/.88)); const a=1-cy;
    for(let j=0;j<3;j++) p[k+j]=a>.02?Math.max(0,Math.min(255,(p[k+j]-cy*BG[j])/a)):0; p[k+3]=Math.round(a*255); }
  g.putImageData(d,0,0); cutLetters(d,mk);
  sprite=mk(); const s=mark(sprite); s.beginPath();
  [[60,226],[420,226],[420,440],[400,470],[380,481],[366,479],[350,473.5],[331,466],[321,462],[312,467.5],[290,469],[281,460],[278.5,440],[276,415],[271,390],[267,365],[267,352],[60,352]].forEach((q,n)=>n?s.lineTo(...q):s.moveTo(...q));
  s.closePath(); s.clip(); s.drawImage(c,0,0);
  live=mk(); lg=mark(live);
}
const cap=(x1,y1,r1,x2,y2,r2)=>{const P=new Path2D,a=Math.atan2(y2-y1,x2-x1),d=Math.hypot(x2-x1,y2-y1),b=Math.acos(Math.max(-1,Math.min(1,(r1-r2)/Math.max(d,1e-6))));
  P.arc(x1,y1,r1,a+b,a-b+2*Math.PI);P.arc(x2,y2,r2,a-b,a+b);P.closePath();return P};
const FOOT=[[-34,2],[-68,11],[-56,14],[-69,17],[-54,18],[-72,24],[14,23],[20,21.5],[24,17],[25,11],[24,3],[19,-8]];
const rot=([x,y],a)=>[x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a)];
const sm=t=>t*t*(3-2*t), mix=(a,b,t)=>a+(b-a)*t;
function pose(p){ // 앞으로(왼쪽) 내딛고, 바닥에서 뒤로 밀고, 들어서 다시 앞으로
  const F=-68,B=36,S=.58; let x,lift=0,pitch;
  if(p<S){const t=p/S;x=mix(F,B,t);pitch=t<.2?mix(.42,0,sm(t/.2)):t>.68?mix(0,-.6,sm((t-.68)/.32)):0}
  else{const t=(p-S)/(1-S);x=mix(B,F,sm(t));lift=15*Math.sin(Math.PI*t);pitch=mix(-.6,.42,sm(t))}
  return{x,lift,pitch}}
function leg(hx,hy,p){
  const o=pose(p),f=FOOT.map(q=>rot(q,o.pitch)),ax=hx+20+o.x,ay=GROUND-Math.max(...f.map(q=>q[1]))-o.lift;
  const L1=38,L2=38,dx=ax-hx,dy=ay-hy,d=Math.min(Math.hypot(dx,dy),L1+L2-.5),a=Math.atan2(dy,dx),b=Math.acos((L1*L1+d*d-L2*L2)/(2*L1*d));
  const kx=hx+L1*Math.cos(a+b),ky=hy+L1*Math.sin(a+b);
  const foot=new Path2D; f.forEach((q,i)=>i?foot.lineTo(ax+q[0],ay+q[1]):foot.moveTo(ax+q[0],ay+q[1]));foot.closePath();
  return[cap(hx,hy,42,kx,ky,25),cap(kx,ky,25,ax,ay-2,18),foot]}
const union=(g,ps)=>{g.lineJoin='round';g.lineCap='round';g.strokeStyle='#000';g.lineWidth=LW*2;ps.forEach(p=>g.stroke(p));g.fillStyle='#fff';ps.forEach(p=>g.fill(p))};
const line=(g,d,w=LW)=>{g.lineWidth=w;g.strokeStyle='#000';g.stroke(new Path2D(d))};
function croc(g,t){
  const w=2*Math.PI*t; wave(w); t=((t%1)+1)%1;
  const bob=-8*Math.cos(2*w+.5)-3, tilt=.035*Math.sin(w), at=f=>{g.save();g.translate(270,480+bob);g.rotate(tilt);g.translate(-270,-480);f();g.restore()};
  g.lineJoin=g.lineCap='round';
  at(()=>{g.save();g.translate(318,490);g.rotate(.13*Math.sin(2*w-.6));g.translate(-318,-490);
    g.fillStyle='#000';for(const d of['M333 474Q340 469 345 472Q347 478 345.500 488Z','M356 494Q364 488 369 491Q371 498 369.500 506Z','M381 510Q389 506 394 509Q398 514 397 520Z','M406 521Q411 516 414 518L420 525Z'])g.fill(new Path2D(d));
    const T=new Path2D('M316 462C345 492 378 520 418 525L476 529C420 543 370 545 345 534C325 526 312 517 300 508Z');g.fillStyle='#fff';g.fill(T);g.strokeStyle='#000';g.lineWidth=LW;g.stroke(T);g.restore()});
  union(g,leg(238,488+bob,(t+.5)%1));
  const torso=new Path2D('M254 334L246.500 338C224 372 211 405 211 445C211 488 230 514 262 516C290 516 308 502 316 480C325 455 325 430 312 345Z');
  g.save();const m=new DOMMatrix().translate(270,480+bob).rotate(tilt*180/Math.PI).translate(-270,-480),tp=new Path2D;tp.addPath(torso,m);
  // 몸통은 테두리 안쪽에 맞춰 조금 줄여 선 굵기를 맞춘다
  union(g,[tp,...leg(266,486+bob,t)]);g.restore();
  at(()=>{
    // 목도리 끝
    const sw=5*Math.sin(2*w-.8);g.fillStyle='#fff';
    const sc=`M262 350C255 370 256 400 258 420Q262 455 ${270+sw*.6} 482Q${271+sw*.7} 487 ${276+sw*.7} 486.500L${297+sw*.7} 482.500Q${302+sw*.7} 481 ${301+sw*.6} 476L296 460`;
    g.fill(new Path2D(sc));line(g,sc);
    for(const[x,y]of[[276,488],[284,487],[292,485],[299,483]])line(g,`M${x+sw*.7} ${y}Q${x+2+sw} ${y+7} ${x+2+sw*1.7} ${y+14}`,3.6);
    // 라켓 두 개
    const R=(cx,cy,rx,ry,a)=>{g.beginPath();g.ellipse(cx,cy,rx,ry,a,0,7);g.lineWidth=9;g.stroke()};
    R(209,411,48.500,36,.28);R(190,444,60,42.500,0);
    line(g,'M262 423L281 438',6);line(g,'M256 433L281 446',7);line(g,'M249 462L281 452',7);
    for(const d of['M177 390L190 397','M187 384L213 399','M204 382L247 406','M222 402L249 419','M193 411L239 437','M175 412L238 447','M153 422L236 458','M146 430L229 466','M142 439L221 472','M143 451L208 476','M150 463L191 478'])line(g,d,1.9);
    g.drawImage(live,0,0)});
}


// 글자를 한 자씩 떼어 낸다
function cutLetters(d,mk){
  const lab=new Int16Array(W*225),p=d.data; let n=0;
  for(let k=0;k<W*225;k++){ if(lab[k]||p[4*k+3]<20)continue; n++; const st=[k]; lab[k]=n; let x0=W,x1=0,y0=H,y1=0,px=[];
    while(st.length){const q=st.pop(),x=q%W,y=(q-x)/W;px.push(q);x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
      for(const[a,b]of[[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]]){const X=x+a,Y=y+b;if(X<0||Y<0||X>=W||Y>=225)continue;const z=Y*W+X;if(!lab[z]&&p[4*z+3]>=20){lab[z]=n;st.push(z)}}}
    if(px.length<60)continue; const c=mk(),g=mark(c),o=g.createImageData(W,H); for(const q of px){o.data[4*q+3]=p[4*q+3]} g.putImageData(o,0,0);
    letters.push({c,x0,y0,w:x1-x0+1,h:y1-y0+1,big:y0<150}); }
  letters.sort((a,b)=>(b.big-a.big)||a.x0-b.x0); letters.forEach((l,i)=>l.i=i);
}
// 바람에 날리는 목도리 끝
function wave(w){ lg.clearRect(0,0,W,H); lg.drawImage(sprite,0,0); lg.clearRect(332,285,80,74);
  for(let x=332;x<412;x+=2){const k=(x-332)/80; lg.drawImage(sprite,x,285,2,74,x,285+9*k*Math.sin(2*w-3*k),2,74)} }
function note(g,x,y,z,a,two){ g.save();g.translate(x,y);g.scale(z,z);g.rotate(.18);g.globalAlpha=a;g.fillStyle=g.strokeStyle='#0e2e45';g.lineWidth=3.4;g.lineCap=g.lineJoin='round';
  const head=(X)=>{g.beginPath();g.ellipse(X,0,7.5,5.5,-.35,0,7);g.fill();g.beginPath();g.moveTo(X+6.5,-2);g.lineTo(X+6.5,-30);g.stroke()};
  head(0); if(two){head(22);g.lineWidth=6;g.beginPath();g.moveTo(6.5,-29);g.lineTo(28.5,-29);g.stroke()} else {g.beginPath();g.moveTo(6.5,-30);g.quadraticCurveTo(10,-20,18,-17);g.stroke()} g.restore(); }
export function render(g,sec,VW,VH){
  g.fillStyle=`rgb(${BG})`;g.fillRect(0,0,VW,VH);
  const sc=Math.min(VH*.5/340,VW*.62/393), beat=1.0, gy=VH*.9;
  g.strokeStyle='#fff';g.lineWidth=Math.max(3,5*sc);g.beginPath();g.moveTo(0,gy+3*sc);g.lineTo(VW,gy+3*sc);g.stroke();
  // 글자
  const ts=Math.min(VH*.3/155,VW*.72/340), tx=VW/2-230*ts, ty=Math.max(VH*.06,(gy-400*sc-160*ts)*.6)-62*ts;
  for(const l of letters){const ph=2*Math.PI*sec/(beat*2)-l.i*.7, cx=l.x0+l.w/2, cy=l.y0+l.h; const A=l.big?1:.6;
    g.save();g.translate(tx+cx*ts,ty+(cy-6*A*Math.sin(ph))*ts);g.rotate(.075*A*Math.sin(ph+1));const sq=1+.03*A*Math.sin(ph*2);g.scale(ts/sq,ts*sq);g.translate(-cx,-cy);g.drawImage(l.c,0,0);g.restore()}
  // 악어: 발이 미끄러지지 않게 걸음 폭만큼만 나아간다
  const v=104/.58*sc/beat, span=VW+400*sc+60, X=VW+30-((v*sec+span*.3)%span)-85*sc;
  g.save();g.translate(X,gy-GROUND*sc);g.scale(sc,sc);croc(g,sec/beat);g.restore();
  // 음표
  for(let i=0;i<3;i++){const T=2.7,u=((sec+i*.9)%T)/T;
    note(g,X+(80-85*u+9*Math.sin(u*8+i*2))*sc,gy-(262+82*u)*sc,sc*(.7+.35*u),Math.sin(Math.PI*u)**.6,i===1)}
}
