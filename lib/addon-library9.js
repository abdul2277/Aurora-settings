/* Ninth batch: visual, maths and everyday tools. Pure logic is plain JS, no permissions needed. */
const { def } = require('./addon-library'); const R = String.raw;

def('x9_colorblind', 'color-blind-simulator', 'Colour-blind preview', '👁️', 'See how your colours look to people with red-green or blue-yellow colour blindness. Approximate preview.', [],
  `<h3>Colour-blind preview</h3><p class="muted">Pick colours, then see roughly how they look with each type of colour blindness. This is an approximation, not a medical test.</p><p>Colours: <input id="a" type="color" value="#e53935"> <input id="b" type="color" value="#43a047"> <input id="c" type="color" value="#1e88e5"> <input id="d" type="color" value="#fdd835"></p><div id="rows"></div>`,
  R`var M={Normal:null,Protanopia:[[.567,.433,0],[.558,.442,0],[0,.242,.758]],Deuteranopia:[[.625,.375,0],[.7,.3,0],[0,.3,.7]],Tritanopia:[[.95,.05,0],[0,.433,.567],[0,.475,.525]],Achromatopsia:[[.299,.587,.114],[.299,.587,.114],[.299,.587,.114]]};
function h2(v){return('0'+Math.round(Math.max(0,Math.min(255,v))).toString(16)).slice(-2)}
function sim(c,m){if(!M[m])return c;var r=parseInt(c.slice(1,3),16),g=parseInt(c.slice(3,5),16),b=parseInt(c.slice(5,7),16),x=M[m];return'#'+h2(x[0][0]*r+x[0][1]*g+x[0][2]*b)+h2(x[1][0]*r+x[1][1]*g+x[1][2]*b)+h2(x[2][0]*r+x[2][1]*g+x[2][2]*b)}
function draw(){var cs=['a','b','c','d'].map(function(i){return document.getElementById(i).value}),out=document.getElementById('rows');out.innerHTML='';Object.keys(M).forEach(function(m){var row=document.createElement('div');row.style.cssText='display:flex;gap:8px;align-items:center;margin:6px 0';var lab=document.createElement('b');lab.textContent=m;lab.style.width='130px';row.appendChild(lab);cs.forEach(function(c){var s=document.createElement('span');s.style.cssText='display:inline-block;width:56px;height:40px;border-radius:8px;background:'+sim(c,m);row.appendChild(s)});out.appendChild(row)})}
['a','b','c','d'].forEach(function(i){document.getElementById(i).addEventListener('input',draw)});draw();`);

def('x9_checksum', 'checksum-calculator', 'Text checksum', '🔐', 'Get the SHA-1 and SHA-256 fingerprint of any text, instantly and offline.', [],
  `<h3>Text checksum</h3><p class="muted">Paste text. The fingerprint changes completely if one letter changes. Good for comparing two texts or checking a copied value.</p><textarea id="t" rows="6" style="width:100%" placeholder="Type or paste text here"></textarea><p id="o" class="muted">Waiting for text...</p>`,
  R`function hex(buf){return Array.from(new Uint8Array(buf)).map(function(b){return('0'+b.toString(16)).slice(-2)}).join('')}
async function go(){var t=document.getElementById('t').value,o=document.getElementById('o');if(!t){o.textContent='Waiting for text...';return}
try{var enc=new TextEncoder().encode(t);var s1=hex(await crypto.subtle.digest('SHA-1',enc)),s2=hex(await crypto.subtle.digest('SHA-256',enc));o.innerHTML='<b>SHA-256</b><br><code style="word-break:break-all">'+s2+'</code><br><br><b>SHA-1</b><br><code style="word-break:break-all">'+s1+'</code>'}catch(e){o.textContent='Could not compute: '+e.message}}
document.getElementById('t').addEventListener('input',go);`);

def('x9_gravity', 'gravity-sandbox', 'Gravity sandbox', '🌍', 'Click to drop bouncing balls into a little world with gravity. Drag the slider to change how strong gravity is.', [],
  `<h3>Gravity sandbox</h3><p>Click the box to drop a ball. Gravity: <input id="g" type="range" min="0" max="2" step="0.05" value="0.6"> <button id="c">Clear</button></p><canvas id="cv" width="560" height="340" style="width:100%;max-width:560px;border-radius:12px;background:#0b1020;cursor:crosshair"></canvas>`,
  R`var cv=document.getElementById('cv'),x=cv.getContext('2d'),balls=[];
function col(){return'hsl('+Math.floor(Math.random()*360)+',80%,60%)'}
cv.addEventListener('click',function(e){var r=cv.getBoundingClientRect();balls.push({x:(e.clientX-r.left)*cv.width/r.width,y:(e.clientY-r.top)*cv.height/r.height,vx:(Math.random()-.5)*4,vy:0,r:8+Math.random()*10,c:col()})});
document.getElementById('c').onclick=function(){balls=[]};
function step(){var g=Number(document.getElementById('g').value)*0.5;balls.forEach(function(b){b.vy+=g;b.x+=b.vx;b.y+=b.vy;if(b.y+b.r>cv.height){b.y=cv.height-b.r;b.vy*=-0.78}if(b.y-b.r<0){b.y=b.r;b.vy*=-0.8}if(b.x+b.r>cv.width){b.x=cv.width-b.r;b.vx*=-0.85}if(b.x-b.r<0){b.x=b.r;b.vx*=-0.85}b.vx*=0.999});
x.clearRect(0,0,cv.width,cv.height);balls.forEach(function(b){x.beginPath();x.arc(b.x,b.y,b.r,0,6.283);x.fillStyle=b.c;x.fill()});requestAnimationFrame(step)}
step();`);

def('x9_sierpinski', 'sierpinski-triangle', 'Sierpinski triangle', '🔺', 'A fractal triangle made of smaller and smaller triangles. Pick how deep to go and watch the pattern appear.', [],
  `<h3>Sierpinski triangle</h3><p>Depth: <input id="d" type="range" min="0" max="7" value="4"> <span id="dv">4</span></p><canvas id="cv" width="560" height="500" style="width:100%;max-width:560px;border-radius:12px;background:#0b1020"></canvas>`,
  R`var cv=document.getElementById('cv'),x=cv.getContext('2d');
function tri(ax,ay,bx,by,cx,cy,n){if(n===0){x.beginPath();x.moveTo(ax,ay);x.lineTo(bx,by);x.lineTo(cx,cy);x.closePath();x.fillStyle='hsl('+(n*40+200)+',70%,60%)';x.fill();return}
var mab=[(ax+bx)/2,(ay+by)/2],mbc=[(bx+cx)/2,(by+cy)/2],mca=[(cx+ax)/2,(cy+ay)/2];tri(ax,ay,mab[0],mab[1],mca[0],mca[1],n-1);tri(mab[0],mab[1],bx,by,mbc[0],mbc[1],n-1);tri(mca[0],mca[1],mbc[0],mbc[1],cx,cy,n-1)}
function draw(){var n=Number(document.getElementById('d').value);document.getElementById('dv').textContent=n;x.clearRect(0,0,cv.width,cv.height);tri(280,20,20,480,540,480,n)}
document.getElementById('d').addEventListener('input',draw);draw();`);

def('x9_lottery', 'lottery-picker', 'Lottery number picker', '🎱', 'Pick unique random numbers, like a lottery draw. Choose how many numbers and the range.', [],
  `<h3>Lottery number picker</h3><p>Pick <input id="n" type="number" value="6" min="1" max="50" style="width:70px"> numbers from 1 to <input id="m" type="number" value="49" min="1" max="1000" style="width:80px"> <button id="go">Draw</button></p><p id="res" class="big"></p><p class="muted">Every number appears at most once. This is random, not a prediction: each draw is independent of the last.</p>`,
  R`document.getElementById('go').onclick=function(){var n=Math.floor(Number(document.getElementById('n').value)),m=Math.floor(Number(document.getElementById('m').value)),r=document.getElementById('res');if(!(n>=1&&m>=n)){r.textContent='Choose a count that is at least 1 and no bigger than the range.';return}
var pool=[];for(var i=1;i<=m;i++)pool.push(i);for(var k=0;k<n;k++){var j=k+Math.floor(Math.random()*(m-k)),t=pool[k];pool[k]=pool[j];pool[j]=t}
r.textContent=pool.slice(0,n).sort(function(a,b){return a-b}).join('  ')};`);

def('x9_coinflip', 'coin-flip', 'Coin flip', '🪙', 'Flip a coin and keep score: heads, tails, and your longest streak.', [],
  `<h3>Coin flip</h3><div id="coin" style="width:120px;height:120px;border-radius:50%;margin:10px auto;display:grid;place-items:center;font:700 36px sans-serif;background:radial-gradient(circle at 35% 30%,#ffe27a,#c99a2e);color:#5a3d00;box-shadow:0 8px 24px rgba(0,0,0,.3)">?</div><p style="text-align:center"><button id="f">Flip</button> <button id="r">Reset</button></p><p id="s" style="text-align:center" class="muted"></p>`,
  R`var h=0,t=0,cur=null,best=0,run=0;
function show(){document.getElementById('s').textContent='Heads '+h+' · Tails '+t+' · Current streak '+run+' · Best streak '+best}
document.getElementById('f').onclick=function(){var side=Math.random()<.5?'H':'T';var c=document.getElementById('coin');c.textContent=side==='H'?'H':'T';c.animate([{transform:'rotateY(0)'},{transform:'rotateY(1080deg)'}],{duration:600});
if(side===cur){run++}else{run=1;cur=side}if(run>best)best=run;if(side==='H')h++;else t++;show()};
document.getElementById('r').onclick=function(){h=t=run=best=0;cur=null;document.getElementById('coin').textContent='?';show()};show();`);

def('x9_binclock', 'binary-clock', 'Binary clock', '💡', 'The time as lit-up binary dots, one column per digit. Each column is one digit: 8, 4, 2, 1.', [],
  `<h3>Binary clock</h3><p class="muted">Each column is one digit of the time. A lit dot is worth 8, 4, 2 or 1 from top to bottom.</p><div id="bc" style="display:flex;gap:14px;justify-content:center;padding:14px"></div><p id="tx" style="text-align:center" class="muted"></p>`,
  R`var box=document.getElementById('bc');
function col(d,bits){var c=document.createElement('div');c.style.cssText='display:grid;gap:8px;justify-items:center';for(var i=bits-1;i>=0;i--){var dot=document.createElement('span');var on=(d>>i)&1;dot.style.cssText='display:block;width:22px;height:22px;border-radius:50%;background:'+(on?'#4cc2ff':'#1c2433')+';box-shadow:'+(on?'0 0 12px #4cc2ff':'none');c.appendChild(dot)}return c}
function tick(){var n=new Date(),h=n.getHours(),m=n.getMinutes(),s=n.getSeconds();box.innerHTML='';[Math.floor(h/10),h%10,Math.floor(m/10),m%10,Math.floor(s/10),s%10].forEach(function(d,i){box.appendChild(col(d,i%2===0&&i<2?3:i<4?3:3))});document.getElementById('tx').textContent=('0'+h).slice(-2)+':'+('0'+m).slice(-2)+':'+('0'+s).slice(-2)}
tick();setInterval(tick,1000);`);

def('x9_asciitable', 'ascii-table', 'ASCII table', '🔤', 'Look up any printable character: decimal, hex and binary codes. Type to search.', [],
  `<h3>ASCII table</h3><input id="q" class="filter" placeholder="Search: a letter, a number like 65, or hex like 41"><div id="tb" style="max-height:340px;overflow:auto;margin-top:8px"></div>`,
  R`var names={32:'space',127:'DEL'};var all=[];for(var c=32;c<=126;c++)all.push(c);
function show(){var q=document.getElementById('q').value.trim().toLowerCase(),t=document.getElementById('tb');var list=all.filter(function(c){if(!q)return true;var ch=String.fromCharCode(c).toLowerCase();return ch===q||String(c)===q||c.toString(16)===q.replace(/^0x/,'')});
var html='<table style="width:100%;border-collapse:collapse"><tr><th align=left>Char</th><th align=left>Dec</th><th align=left>Hex</th><th align=left>Binary</th></tr>';list.forEach(function(c){var ch=names[c]||String.fromCharCode(c);html+='<tr><td><b>'+(ch==='<'?'&lt;':ch==='&'?'&amp;':ch)+'</b></td><td>'+c+'</td><td>0x'+c.toString(16).toUpperCase()+'</td><td>'+c.toString(2).padStart(8,'0')+'</td></tr>'});t.innerHTML=html+'</table>'}
document.getElementById('q').addEventListener('input',show);show();`);

def('x9_fibonacci', 'fibonacci-explorer', 'Fibonacci explorer', '🌀', 'Build the Fibonacci numbers and see how the ratio of neighbours closes in on the golden ratio.', [],
  `<h3>Fibonacci explorer</h3><p>How many numbers: <input id="n" type="range" min="5" max="40" value="15"> <span id="nv">15</span></p><div id="out" style="font-family:monospace;font-size:13px;max-height:320px;overflow:auto"></div><p class="muted">The golden ratio is about 1.6180339887. Each ratio of neighbours gets closer to it.</p>`,
  R`function draw(){var n=Number(document.getElementById('n').value);document.getElementById('nv').textContent=n;var f=[0,1];for(var i=2;i<=n;i++)f.push(f[i-1]+f[i-2]);var phi=(1+Math.sqrt(5))/2;var html='<table style="width:100%"><tr><th align=left>#</th><th align=left>Fibonacci</th><th align=left>Ratio to previous</th><th align=left>Off by</th></tr>';
for(var k=2;k<=n;k++){var r=f[k]/f[k-1];html+='<tr><td>'+k+'</td><td>'+f[k]+'</td><td>'+(k>2?r.toFixed(10):'-')+'</td><td>'+(k>2?Math.abs(r-phi).toExponential(2):'-')+'</td></tr>'}document.getElementById('out').innerHTML=html+'</table>'}
document.getElementById('n').addEventListener('input',draw);draw();`);

def('x9_hexrgb', 'hex-rgb-converter', 'Colour converter', '🎨', 'Convert one colour between HEX, RGB and HSL. Change any one value and the others update.', [],
  `<h3>Colour converter</h3><p>HEX <input id="hx" value="#4cc2ff" style="width:120px"> RGB <input id="rg" value="76, 194, 255" style="width:140px"> HSL <input id="hs" value="200, 100%, 65%" style="width:140px"></p><p><span id="sw" style="display:inline-block;width:120px;height:60px;border-radius:12px"></span></p><p class="muted" id="msg"></p>`,
  R`function clamp(v){return Math.max(0,Math.min(255,Math.round(v)))}
function fromRgb(r,g,b){return'#'+[r,g,b].map(function(v){return('0'+clamp(v).toString(16)).slice(-2)}).join('')}
function toRgb(h){h=h.replace('#','');if(h.length===3)h=h.split('').map(function(c){return c+c}).join('');if(!/^[0-9a-f]{6}$/i.test(h))return null;return[0,2,4].map(function(i){return parseInt(h.substr(i,2),16)})}
function toHsl(r,g,b){r/=255;g/=255;b/=255;var mx=Math.max(r,g,b),mn=Math.min(r,g,b),h=0,s=0,l=(mx+mn)/2;if(mx!==mn){var d=mx-mn;s=l>.5?d/(2-mx-mn):d/(mx+mn);h=mx===r?(g-b)/d+(g<b?6:0):mx===g?(b-r)/d+2:(r-g)/d+4;h*=60}return[Math.round(h),Math.round(s*100),Math.round(l*100)]}
function fromHsl(h,s,l){s/=100;l/=100;var c=(1-Math.abs(2*l-1))*s,x=c*(1-Math.abs((h/60)%2-1)),m=l-c/2,p=h<60?[c,x,0]:h<120?[x,c,0]:h<180?[0,c,x]:h<240?[0,x,c]:h<300?[x,0,c]:[c,0,x];return p.map(function(v){return(v+m)*255})}
function set(src){var rgb=null;var msg=document.getElementById('msg');try{if(src==='hx')rgb=toRgb(document.getElementById('hx').value);else if(src==='rg'){var a=document.getElementById('rg').value.split(/[ ,]+/).map(Number);if(a.length===3&&a.every(function(v){return!isNaN(v)}))rgb=a.map(clamp)}else{var b=document.getElementById('hs').value.match(/[0-9.]+/g);if(b&&b.length===3)rgb=fromHsl(Number(b[0])%360,Number(b[1]),Number(b[2])).map(clamp)}}catch(e){rgb=null}
if(!rgb){msg.textContent='Could not read that colour. Try #RRGGBB, R, G, B or H, S%, L%.';return}msg.textContent='';var hx=fromRgb(rgb[0],rgb[1],rgb[2]),hs=toHsl(rgb[0],rgb[1],rgb[2]);
if(src!=='hx')document.getElementById('hx').value=hx;if(src!=='rg')document.getElementById('rg').value=rgb.join(', ');if(src!=='hs')document.getElementById('hs').value=hs[0]+', '+hs[1]+'%, '+hs[2]+'%';document.getElementById('sw').style.background=hx}
['hx','rg','hs'].forEach(function(k){document.getElementById(k==='hs'?'hs':k).addEventListener('change',function(){set(k)})});set('hx');`);
