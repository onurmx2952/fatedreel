/* All telemetry comes from the PC's authenticated ArduPilot bridge. */
import { OceanCamera } from './camera.js';
const $ = id => document.getElementById(id);
const scenario=await fetch(new URL('./scenario.json',import.meta.url),{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('scenario');return r.json();}).catch(()=>({start:{latitude:36.84934,longitude:28.26510}}));
const map = L.map('map').setView([scenario.start.latitude,scenario.start.longitude],16);
L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,attribution:'Esri, Maxar, Earthstar Geographics'}).addTo(map);
const track = L.polyline([],{color:'#b7ff3c',weight:3}).addTo(map);
let marker, targetMarker, homeMarker, lastState, connected=false, busy=false, firstFix=true,lastPolicy;
let endpoint='',key='',lastSeen=0;
let manualPacket=false,wasManual=false;
let oceanCamera,lastNetwork;
try{oceanCamera=new OceanCamera($('camera-stage'),$('camera-status'));}catch(e){$('camera-status').textContent='Bu tarayıcıda 3B kamera açılamadı. Harita görünümünü kullan.';}
const controls=()=>document.querySelectorAll('[data-control]');
function notice(message,error=false){$('notice').textContent=message;$('notice').className=error?'error':'success';}
function enable(value){controls().forEach(el=>el.disabled=!value||busy);const radioOK=lastState?.network?.available!==false&&!lastState?.link_test;const active=!!lastState?.manual?.active;document.querySelectorAll('#rudder,#manual-throttle,#rudder-left,#rudder-center,#rudder-right,#manual-stop').forEach(el=>el.disabled=!value||busy||!radioOK||!active);$('manual-start').disabled=!value||busy||!radioOK||active;if(value&&!radioOK)document.querySelectorAll('#goto,[data-command],#save-policy,#policy').forEach(el=>el.disabled=true);}
enable(false);
function stale(message){connected=false;enable(false);oceanCamera?.disconnect();$('connection-guide').hidden=false;$('connection-guide-title').textContent=message;$('radio-status').textContent='Şebeke bilgisi güncel değil';$('connection').textContent=message;$('connection').className='';$('telemetry').textContent='Telemetri güncel değil';$('mode').textContent='ÇEVRİMDIŞI';['speed','throttle','satellites','heading'].forEach(id=>$(id).textContent='—');$('gps').textContent='—';$('armed').textContent='Motor durumu bilinmiyor';}
async function api(path,data){
  const response=await fetch(endpoint+path,{method:data?'POST':'GET',headers:{Authorization:'Bearer '+key,...(data?{'Content-Type':'application/json'}:{})},body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(22000),cache:'no-store',referrerPolicy:'no-referrer'});
  const json=await response.json();if(!response.ok){const error=Error(response.status===401?'Oturum anahtarı geçersiz veya yenilenmiş. PC’deki güncel özel bağlantıyı kullan.':json.error||'Bağlantı hatası');error.status=response.status;throw error;}return json;
}
function render(s){
  lastState=s;lastSeen=Date.now();
  if(s.error){stale('SITL hatası');notice(s.error,true);return;}
  if(!s.ready){stale('SITL hazırlanıyor');return;}
  if(s.telemetry_age>3||s.position_age>3){stale('SITL verisi kesildi');return;}
  connected=true;enable(true);$('connection').textContent='PC bağlı · canlı telemetri';$('connection').className='online';
  $('connection-guide').hidden=true;
  if($('notice').textContent==='PC bağlantısı kurulduğunda kontroller açılır.')notice('Bağlantı hazır. Haritadan bir hedef seç.');
  if(lastPolicy!==s.failsafe_action){$('policy').value=String(s.failsafe_action);lastPolicy=s.failsafe_action;}
  oceanCamera?.update(s);
  const radio=s.network;
  if(radio){
    const config=radio.profile+':'+radio.esim.enabled;
    if(lastNetwork!==config){$('network-profile').value=radio.profile;$('esim-enabled').checked=radio.esim.enabled;lastNetwork=config;}
    $('radio-signal').textContent=radio.rssi_dbm==null?'Yok':radio.rssi_dbm+' dBm';
    $('radio-latency').textContent=radio.available?radio.latency_ms+' ms':'—';
    $('radio-loss').textContent=radio.heartbeat_dropped+' / '+radio.heartbeat_received;
    $('radio-status').textContent=!radio.esim.enabled?'eSIM test profili kapalı':!radio.available?'Kapsama dışı · kesinti kuralı devrede':radio.profile==='weak'?'Zayıf 4G · 800 ms ek gecikme, yaklaşık %33 heartbeat kaybı':'4G test bağlantısı açık';
    if(!radio.available||s.link_test){$('connection').textContent='PC bağlı · test gözlemi';$('connection').className='';document.querySelectorAll('#goto,[data-command],#save-policy,#policy').forEach(el=>el.disabled=true);}
  }
  $('mode').textContent=s.mode;$('armed').textContent=s.armed?'Motor etkin':'Motor devre dışı';
  const manual=s.manual;
  $('manual-state').textContent=manual?.active?'Etkin · MANUAL':'Kapalı';
  if(!!manual?.active!==wasManual){manualValues(0,0);wasManual=!!manual?.active;}
  $('rudder-feedback').textContent=manual?.rudder_pwm!=null?`Dümen çıkışı ${manual.rudder_pwm} µs · motor ${manual.motor_pwm} µs`:'Dümen geri bildirimi bekleniyor.';
  $('speed').textContent=s.speed==null?'—':s.speed.toFixed(2);$('throttle').textContent=s.throttle??'—';$('satellites').textContent=s.satellites??'—';$('heading').textContent=s.heading??'—';$('gps').textContent=s.gps_fix>=3?'3D FIX':'Konum aranıyor';
  $('coordinates').textContent=s.lat.toFixed(6)+'° N / '+s.lon.toFixed(6)+'° E';$('telemetry').textContent='Güncellendi · '+new Date().toLocaleTimeString('tr-TR');
  $('link-state').textContent=s.link_test?'Kesinti testi sürüyor':s.operator_link?'Operatör bağlantısı açık':'Operatör heartbeat bekleniyor';$('cut').textContent=s.link_test?'Yeniden bağlan':'Kesintiyi dene';
  const point=[s.lat,s.lon];
  if(!marker){marker=L.marker(point,{icon:L.divIcon({className:'',html:'<div class="boat-pin"></div>',iconSize:[26,38],iconAnchor:[13,19]})}).addTo(map);marker.bindTooltip('Tekne 001');}
  marker.setLatLng(point);const pin=marker.getElement()?.querySelector('.boat-pin');if(pin)pin.style.transform=`rotate(${s.heading||0}deg)`;
  track.setLatLngs(s.track.map(p=>[p.lat,p.lon]));
  if(s.home){if(!homeMarker)homeMarker=L.circleMarker(s.home,{radius:7,color:'#f4f6f5',weight:2,fillColor:'#55777b',fillOpacity:1}).addTo(map).bindTooltip('Başlangıç');else homeMarker.setLatLng(s.home);}
  if(firstFix){map.setView(point,15);firstFix=false;}
  const list=$('events');list.replaceChildren();for(const event of [...s.events].reverse()){const li=document.createElement('li');li.textContent=String(event.t.toFixed(1)).padStart(6)+' s  '+event.text;list.append(li);}
}
let polling=false;
async function poll(){if(!endpoint||!key||polling)return;polling=true;try{await api('/heartbeat',{});render(await api('/state'));}catch(e){stale(e.status===401?'Güncel oturum bağlantısı gerekli':'PC bağlantısı kurulamadı');$('connection-guide-message').textContent=e.status===401?e.message:'PC’nin ve Okyanus köprüsünün açık olduğunu kontrol et. Eski bağlantı yerine PC’deki güncel özel oturum bağlantısını kullan.';notice(e.message,true);}finally{polling=false;}}
setInterval(poll,1000);
setInterval(()=>{if(connected&&Date.now()-lastSeen>3500)stale('Telemetri bekleniyor');},500);
async function command(name,values={}){
  if(!connected||busy)return;busy=true;enable(false);notice('Komut gönderiliyor…');
  try{const result=await api('/command',{command:name,...values});notice(result.message);await poll();}
  catch(e){notice(e.message,true);}finally{busy=false;enable(connected);}
}
function choose(lat,lon){$('lat').value=lat.toFixed(6);$('lon').value=lon.toFixed(6);if(!targetMarker)targetMarker=L.marker([lat,lon]).addTo(map).bindTooltip('Seçilen hedef');else targetMarker.setLatLng([lat,lon]);}
map.on('click',e=>choose(e.latlng.lat,e.latlng.lng));
$('center').onclick=()=>{if(lastState?.lat)map.setView([lastState.lat,lastState.lon],17);};
$('target-form').onsubmit=e=>{e.preventDefault();command('goto',{lat:Number($('lat').value),lon:Number($('lon').value)});};
document.querySelectorAll('[data-command]').forEach(b=>b.onclick=()=>command(b.dataset.command));
$('cut').onclick=()=>command(lastState?.link_test?'reconnect':'cut');
$('save-policy').onclick=()=>command('policy',{action:Number($('policy').value)});
$('apply-network').onclick=()=>command('network',{profile:$('network-profile').value,esim_enabled:$('esim-enabled').checked});
function manualValues(steering,throttle){$('rudder').value=steering;$('manual-throttle').value=throttle;$('rudder-value').textContent=steering===0?'Orta · %0':`${steering<0?'Sol':'Sağ'} · %${Math.abs(steering)}`;$('manual-throttle-value').textContent='%'+throttle;$('rudder-needle').style.transform=`rotate(${steering*.45}deg)`;}
function updateManualLabels(){manualValues(Number($('rudder').value),Number($('manual-throttle').value));}
$('rudder').oninput=updateManualLabels;$('manual-throttle').oninput=updateManualLabels;
$('rudder-left').onclick=()=>manualValues(Math.max(-100,Number($('rudder').value)-25),Number($('manual-throttle').value));
$('rudder-right').onclick=()=>manualValues(Math.min(100,Number($('rudder').value)+25),Number($('manual-throttle').value));
$('rudder-center').onclick=()=>manualValues(0,Number($('manual-throttle').value));
$('manual-start').onclick=()=>{manualValues(0,0);command('manual_start');};
$('manual-stop').onclick=()=>{manualValues(0,0);command('hold');};
setInterval(async()=>{if(!connected||busy||manualPacket||!lastState?.manual?.active)return;manualPacket=true;try{await api('/command',{command:'manual',steering:Number($('rudder').value),throttle:Number($('manual-throttle').value)});}catch(e){manualValues(0,0);notice(e.message,true);}finally{manualPacket=false;}},500);
document.addEventListener('visibilitychange',()=>{if(document.hidden){manualValues(0,0);if(lastState?.manual?.active)command('hold');}});
$('show-pairing').onclick=()=>{$('pairing').open=true;$('pairing').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'center'});$('endpoint').focus({preventScroll:true});};
function setView(view){const camera=view==='camera';$('camera-stage').hidden=!camera;$('map').hidden=camera;$('view-camera').setAttribute('aria-selected',String(camera));$('view-map').setAttribute('aria-selected',String(!camera));if(camera)oceanCamera?.resize();else map.invalidateSize();}
$('view-camera').onclick=()=>setView('camera');$('view-map').onclick=()=>setView('map');
for(const view of ['bow','chase'])$('camera-'+view).onclick=()=>{oceanCamera?.setView(view);$('camera-bow').setAttribute('aria-pressed',String(view==='bow'));$('camera-chase').setAttribute('aria-pressed',String(view==='chase'));};
function connect(url,token){
  let parsed;try{parsed=new URL(url);}catch{notice('Geçerli bir HTTPS adresi gir.',true);return;}
  if(parsed.protocol!=='https:'||parsed.username||parsed.password||parsed.pathname!=='/'||parsed.search||parsed.hash){notice('Köprü adresi yalnızca HTTPS sunucu adresi olmalı.',true);return;}
  if(token.length<32){notice('Oturum anahtarı eksik.',true);return;}
  endpoint=parsed.origin;key=token;sessionStorage.setItem('okyanus-session',JSON.stringify({endpoint,key}));$('endpoint').value=endpoint;$('key').value=key;$('pairing').open=false;firstFix=true;lastNetwork=undefined;poll();
}
$('connect-form').onsubmit=e=>{e.preventDefault();connect($('endpoint').value,$('key').value);};
$('disconnect').onclick=()=>{endpoint='';key='';sessionStorage.removeItem('okyanus-session');$('key').value='';stale('Bağlantı kapatıldı');notice('Operatör heartbeat durdu. Araç kesinti kuralını uygulayacak.');};
const fragment=new URLSearchParams(location.hash.slice(1));
if(fragment.has('bridge')){const url=fragment.get('bridge'),token=fragment.get('key')||'';history.replaceState(null,'',location.pathname+location.search);connect(url,token);}
else{try{const saved=JSON.parse(sessionStorage.getItem('okyanus-session'));if(saved)connect(saved.endpoint,saved.key);else $('pairing').open=true;}catch{$('pairing').open=true;}}
