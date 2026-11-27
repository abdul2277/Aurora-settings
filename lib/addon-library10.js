/* Tenth batch: fun, desk and little-tool add-ons. Plain JS only, no permissions needed. */
const { def } = require('./addon-library'); const R = String.raw;

def('x10_magic8', 'magic-8-ball', 'Magic 8-ball', '🎱', 'Ask a question, shake the ball, and get an answer. Just for fun.', [],
  `<h3>Magic 8-ball</h3><p><input id="q" class="filter" placeholder="Ask a yes or no question"></p><p style="text-align:center"><button id="go">Shake</button></p><p id="a" class="big" style="text-align:center;min-height:2em"></p>`,
  R`var ans=['It is certain.','Without a doubt.','Yes, definitely.','Most likely.','Signs point to yes.','Ask again later.','Cannot predict now.','Don\'t count on it.','My sources say no.','Very doubtful.'];
document.getElementById('go').onclick=function(){var a=document.getElementById('a');a.textContent='...';setTimeout(function(){a.textContent=ans[Math.floor(Math.random()*ans.length)]},400)};`);

def('x10_chessclock', 'chess-clock', 'Chess clock', '♟️', 'Two-player clock with a move timer. Set the time per player, then tap your side to pass the turn.', [],
  `<h3>Chess clock</h3><p>Minutes per player: <input id="m" type="number" value="5" min="1" max="180" style="width:70px"> <button id="reset">Set up</button></p><div style="display:grid;grid-template-columns:1fr 1fr;gap:12px"><button id="pa" class="big" style="padding:30px;border-radius:14px">White<br><span id="ta">05:00</span></button><button id="pb" class="big" style="padding:30px;border-radius:14px">Black<br><span id="tb">05:00</span></button></div><p class="muted" id="st">Tap a side to start.</p>`,
  R`var left={a:0,b:0},turn=null,last=0,run=false;
function fmt(ms){var s=Math.max(0,Math.ceil(ms/1000));return('0'+Math.floor(s/60)).slice(-2)+':'+('0'+s%60).slice(-2)}
function paint(){document.getElementById('ta').textContent=fmt(left.a);document.getElementById('tb').textContent=fmt(left.b)}
function setup(){var m=Math.max(1,Number(document.getElementById('m').value)||5)*60000;left={a:m,b:m};turn=null;run=false;paint();document.getElementById('st').textContent='Tap a side to start.'}
function tick(){if(run&&turn){var now=Date.now();left[turn]-=now-last;last=now;if(left[turn]<=0){left[turn]=0;run=false;document.getElementById('st').textContent=(turn==='a'?'Black':'White')+' wins on time!'}paint()}requestAnimationFrame(tick)}
function press(side){if(left.a===0||left.b===0)return;var other=side==='a'?'b':'a';turn=other;last=Date.now();run=true;document.getElementById('st').textContent=(other==='a'?'White':'Black')+' is thinking';paint()}
document.getElementById('pa').onclick=function(){press('a')};document.getElementById('pb').onclick=function(){press('b')};document.getElementById('reset').onclick=setup;setup();tick();`);

def('x10_fidget', 'fidget-spinner', 'Fidget spinner', '🌀', 'A spinning toy you can flick. Drag it to spin it faster. Good for a quick break from the screen.', [],
  `<h3>Fidget spinner</h3><p class="muted">Click and flick the spinner, or just tap it to give it a push.</p><canvas id="cv" width="420" height="340" style="width:100%;max-width:420px;border-radius:14px;background:#11131c;cursor:grab"></canvas>`,
  R`var cv=document.getElementById('cv'),x=cv.getContext('2d'),ang=0,vel=0,drag=null,lastA=0;
function ctr(){return{x:cv.width/2,y:cv.height/2}}
function pa(e){var r=cv.getBoundingClientRect(),c=ctr();return Math.atan2((e.clientY-r.top)*cv.height/r.height-c.y,(e.clientX-r.left)*cv.width/r.width-c.x)}
cv.addEventListener('pointerdown',function(e){drag=true;lastA=pa(e);cv.setPointerCapture(e.pointerId)});
cv.addEventListener('pointermove',function(e){if(!drag)return;var a=pa(e),d=a-lastA;if(d>Math.PI)d-=2*Math.PI;if(d<-Math.PI)d+=2*Math.PI;vel=d*60*.5;ang+=d;lastA=a});
cv.addEventListener('pointerup',function(){drag=false});
function lobe(c,r,a){x.beginPath();x.moveTo(c.x,c.y);x.arc(c.x,c.y,r,a-0.35,a+0.35);x.closePath();x.fill()}
function frame(){if(!drag){ang+=vel*0.016;vel*=0.992}var c=ctr();x.clearRect(0,0,cv.width,cv.height);x.fillStyle='#6fb8ff';
for(var i=0;i<3;i++){lobe(c,110,ang+i*2.094)}x.fillStyle='#11131c';x.beginPath();x.arc(c.x,c.y,26,0,6.283);x.fill();x.fillStyle='#ffd166';x.beginPath();x.arc(c.x,c.y,12,0,6.283);x.fill();requestAnimationFrame(frame)}
frame();`);

def('x10_zengarden', 'zen-garden', 'Zen sand garden', '🪨', 'Rake patterns into a calm sand garden. Drag to draw grooves. Clear the sand and start again.', [],
  `<h3>Zen sand garden</h3><p class="muted">Drag across the sand to rake it.</p><canvas id="cv" width="560" height="360" style="width:100%;max-width:560px;border-radius:14px;cursor:crosshair"></canvas><p><button id="c">Smooth the sand</button></p>`,
  R`var cv=document.getElementById('cv'),x=cv.getContext('2d'),down=false,lx=0,ly=0;
function sand(){x.fillStyle='#e9dcc0';x.fillRect(0,0,cv.width,cv.height)}
sand();
function p(e){var r=cv.getBoundingClientRect();return[(e.clientX-r.left)*cv.width/r.width,(e.clientY-r.top)*cv.height/r.height]}
cv.addEventListener('pointerdown',function(e){down=true;var q=p(e);lx=q[0];ly=q[1];cv.setPointerCapture(e.pointerId)});
cv.addEventListener('pointermove',function(e){if(!down)return;var q=p(e);x.strokeStyle='rgba(120,100,70,.35)';x.lineWidth=2;x.beginPath();x.moveTo(lx,ly);x.lineTo(q[0],q[1]);x.stroke();x.strokeStyle='rgba(255,255,255,.45)';x.lineWidth=1;x.beginPath();x.moveTo(lx+2,ly+2);x.lineTo(q[0]+2,q[1]+2);x.stroke();lx=q[0];ly=q[1]});
cv.addEventListener('pointerup',function(){down=false});
document.getElementById('c').onclick=sand;`);

def('x10_ruler', 'screen-ruler', 'Screen ruler', '📏', 'A ruler on the screen with centimetre and inch marks. Good for a rough size check (not exact print sizes).', [],
  `<h3>Screen ruler</h3><p class="muted">On most screens the scale is only roughly accurate. Use it for quick checks, not for printing.</p><div id="rl" style="position:relative;height:70px;overflow:hidden;border-radius:10px;background:#f7f4ea;color:#222;font:11px sans-serif"></div><p><label>Show <select id="u"><option value="cm">centimetres</option><option value="in">inches</option></select></label></p>`,
  R`var rl=document.getElementById('rl');function draw(){rl.innerHTML='';var step=document.getElementById('u').value==='in'?96:37.8,w=rl.clientWidth||600;for(var i=0,n=0;i*step<w;i++,n++){var t=document.createElement('div');var major=document.getElementById('u').value==='in'?(i%4===0):(i%5===0);t.style.cssText='position:absolute;left:'+(i*step)+'px;bottom:0;width:1px;background:#222;height:'+(major?34:16)+'px';rl.appendChild(t);if(major&&i>0){var l=document.createElement('span');l.textContent=document.getElementById('u').value==='in'?(i/4)+'"':(i/5)+' cm';l.style.cssText='position:absolute;left:'+(i*step+3)+'px;top:6px';rl.appendChild(l)}}}
document.getElementById('u').addEventListener('change',draw);window.addEventListener('resize',draw);draw();`);

def('x10_protractor', 'protractor', 'Protractor', '📐', 'Drag the arm to measure any angle from 0 to 180 degrees.', [],
  `<h3>Protractor</h3><p class="muted">Drag the arm around the half-circle.</p><canvas id="cv" width="420" height="240" style="width:100%;max-width:420px;border-radius:14px;background:#14202e;cursor:pointer"></canvas><p class="big" id="deg" style="text-align:center"></p>`,
  R`var cv=document.getElementById('cv'),x=cv.getContext('2d'),ox=210,oy=220,R=190,deg=45,drag=false;
function draw(){x.clearRect(0,0,cv.width,cv.height);x.strokeStyle='#8fb8d8';x.lineWidth=2;x.beginPath();x.arc(ox,oy,R,Math.PI,2*Math.PI);x.stroke();x.beginPath();x.moveTo(ox-R,oy);x.lineTo(ox+R,oy);x.stroke();
for(var d=0;d<=180;d+=5){var a=(180-d)*Math.PI/180,len=d%10===0?18:8;x.beginPath();x.moveTo(ox+Math.cos(a)*(R-len),oy-Math.sin(a)*(R-len));x.lineTo(ox+Math.cos(a)*R,oy-Math.sin(a)*R);x.stroke();if(d%30===0){x.fillStyle='#cfe6ff';x.fillText(d+'°',ox+Math.cos(a)*(R-32)-8,oy-Math.sin(a)*(R-32))}}
var a=deg*Math.PI/180;x.strokeStyle='#ffd166';x.lineWidth=3;x.beginPath();x.moveTo(ox,oy);x.lineTo(ox+Math.cos(a)*(R-10),oy-Math.sin(a)*(R-10));x.stroke();document.getElementById('deg').textContent=Math.round(deg)+'°'}
function pos(e){var r=cv.getBoundingClientRect(),px=(e.clientX-r.left)*cv.width/r.width,py=(e.clientY-r.top)*cv.height/r.height;deg=Math.max(0,Math.min(180,Math.atan2(oy-py,px-ox)*180/Math.PI));draw()}
cv.addEventListener('pointerdown',function(e){drag=true;pos(e);cv.setPointerCapture(e.pointerId)});cv.addEventListener('pointermove',function(e){if(drag)pos(e)});cv.addEventListener('pointerup',function(){drag=false});draw();`);

def('x10_pidigits', 'pi-digits', 'Pi digits finder', 'π', 'The first 100 digits of pi, and a finder that tells you where any sequence of digits first appears.', [],
  `<h3>Pi digits finder</h3><p><input id="q" class="filter" placeholder="Type digits, e.g. 314 or 999"></p><p id="res" class="big"></p><div id="pi" style="font:14px monospace;word-break:break-all;line-height:1.6;opacity:.9"></div>`,
  R`var D='3.14159265358979323846264338327950288419716939937510'+'58209749445923078164062862089986280348253421170679';
document.getElementById('pi').textContent=D;
document.getElementById('q').addEventListener('input',function(){var q=this.value.replace(/[^0-9]/g,''),r=document.getElementById('res');if(!q){r.textContent='';return}var i=D.replace('.','').indexOf(q);r.textContent=i<0?'Not in the first 100 digits.':'Found at position '+(i+1)+' after the decimal point (roughly).'});`);

def('x10_simon', 'simon-says', 'Simon says', '🟢', 'Repeat the growing pattern of colours. How long can you remember?', [],
  `<h3>Simon says</h3><p id="st" class="muted">Press Start, then repeat the pattern.</p><div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;max-width:300px;margin:auto"><button data-i="0" style="height:110px;border-radius:14px;background:#2e7d32;border:0"></button><button data-i="1" style="height:110px;border-radius:14px;background:#c62828;border:0"></button><button data-i="2" style="height:110px;border-radius:14px;background:#1565c0;border:0"></button><button data-i="3" style="height:110px;border-radius:14px;background:#f9a825;border:0"></button></div><p style="text-align:center"><button id="go">Start</button> Score: <b id="sc">0</b></p>`,
  R`var seq=[],pos=0,busy=true,base=['#2e7d32','#c62828','#1565c0','#f9a825'],lit=['#66bb6a','#ef5350','#42a5f5','#ffe082'];
var btns=[].slice.call(document.querySelectorAll('[data-i]'));
function flash(i,on){btns[i].style.background=on?lit[i]:base[i]}
function play(){busy=true;document.getElementById('st').textContent='Watch...';var k=0;(function next(){if(k>=seq.length){busy=false;pos=0;document.getElementById('st').textContent='Your turn';return}var i=seq[k++];flash(i,true);setTimeout(function(){flash(i,false);setTimeout(next,250)},450)})()}
function over(){document.getElementById('st').textContent='Wrong! Final score '+seq.length+'. Press Start.';seq=[];busy=true}
btns.forEach(function(b){b.onclick=function(){if(busy)return;var i=Number(b.dataset.i);flash(i,true);setTimeout(function(){flash(i,false)},200);if(seq[pos]!==i){over();document.getElementById('sc').textContent='0';return}pos++;if(pos===seq.length){seq.push(Math.floor(Math.random()*4));document.getElementById('sc').textContent=seq.length-1;setTimeout(play,700)}}});
document.getElementById('go').onclick=function(){seq=[Math.floor(Math.random()*4)];document.getElementById('sc').textContent='0';setTimeout(play,300)};`);

def('x10_heartbeat', 'heartbeat-monitor', 'Heartbeat monitor', '💓', 'A glowing heartbeat line on a monitor. Set the speed in beats per minute and watch it pulse.', [],
  `<h3>Heartbeat monitor</h3><p>Beats per minute: <input id="bpm" type="range" min="30" max="180" value="72"> <span id="bv">72</span></p><canvas id="cv" width="560" height="200" style="width:100%;max-width:560px;border-radius:12px;background:#031a0f"></canvas><p class="muted">A calm demo, not a medical device.</p>`,
  R`var cv=document.getElementById('cv'),x=cv.getContext('2d'),t=0;
function beat(p){var v=p%1;if(v<.05)return v*4;if(v<.12)return .2-(v-.05)*2.2*1;if(v<.2)return -.05;if(v<.28)return(v-.2)*-6;if(v<.36)return -.6+(v-.28)*8.5;if(v<.44)return(.44-v)*5;return 0}
function frame(){var bpm=Number(document.getElementById('bpm').value);document.getElementById('bv').textContent=bpm;var w=cv.width,h=cv.height;x.fillStyle='rgba(3,26,15,.18)';x.fillRect(0,0,w,h);x.strokeStyle='#38f58a';x.lineWidth=2.5;x.shadowColor='#38f58a';x.shadowBlur=10;x.beginPath();
for(var i=0;i<w;i+=2){var ph=(i/w)*4+t*bpm/60/6;var y=h*.55-beat(ph)*h*.5;i?x.lineTo(i,y):x.moveTo(i,y)}x.stroke();t+=1;requestAnimationFrame(frame)}
frame();`);

def('x10_fortune', 'fortune-cookie', 'Fortune cookie', '🥠', 'Crack open a fortune cookie for a short, cheerful message.', [],
  `<h3>Fortune cookie</h3><p style="text-align:center;font-size:54px" id="ck">🥠</p><p style="text-align:center"><button id="go">Crack it open</button></p><p id="msg" class="big" style="text-align:center;min-height:3em"></p>`,
  R`var F=['Small steps still move you forward.','A good question is half the answer.','Someone is thinking kindly of you today.','Your next idea is better than you think.','Take a break. The work will wait for you.','Good tools make good work; so do good breaks.','You will find what you were looking for, just not where you expected.','Today is a good day to finish something small.','Say thank you. It costs nothing and means a lot.','Plan less, try more, and learn fast.'];
document.getElementById('go').onclick=function(){var c=document.getElementById('ck');c.animate([{transform:'rotate(0)'},{transform:'rotate(-12deg) scale(1.15)'},{transform:'rotate(8deg)'},{transform:'rotate(0)'}],{duration:500});setTimeout(function(){document.getElementById('msg').textContent=F[Math.floor(Math.random()*F.length)]},250)};`);
