// ===================================================
// FIREBASE
// ===================================================
// ⚠️ IMPORTANTE: este es un proyecto NUEVO — necesita su propio proyecto
// de Firebase (Firestore). Creá uno en https://console.firebase.google.com,
// activá Firestore, y reemplazá estos valores por los de tu proyecto real
// antes de deployar. Los valores de abajo son placeholders y NO van a andar.
const firebaseConfig = {
  apiKey: "AIzaSyBa9NNChd6EFBrHhQ7xVUz1ht_ju3hboAk",
  authDomain: "linkedin-macro.firebaseapp.com",
  projectId: "linkedin-macro",
  storageBucket: "linkedin-macro.firebasestorage.app",
  messagingSenderId: "731594359510",
  appId: "1:731594359510:web:20289d874dc15028c93f77"
};
firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();

function fbCards()  { return db.collection('cards'); }
function fbUsers()  { return db.collection('users'); }
function fbNotifs() { return db.collection('notifs'); }
function fbConfig() { return db.collection('config'); }

let unsubCards = null;

function startListening(){
  if(unsubCards) unsubCards();
  unsubCards = fbCards().onSnapshot(snap => {
    cards = snap.docs.map(d => ensureArrays({id: String(d.id), ...d.data()}));
    if(currentView==='board') renderBoard();
    else if(currentView==='calendar') renderCalendar();
    else if(currentView==='freq') renderFreq();
    checkGaps();
    runAlerts();
  }, err => console.error('Firestore:', err));
}

async function saveCard(card){
  const {id, ...data} = card;
  await fbCards().doc(String(id)).set(data);
}
async function saveCards(cardsArr){
  const batch = db.batch();
  cardsArr.forEach(c => { const {id,...d}=c; batch.set(fbCards().doc(String(id)),d); });
  await batch.commit();
}
async function deleteCardFromDB(id){
  await fbCards().doc(String(id)).delete();
}
async function persistUsers(){
  const batch = db.batch();
  Object.entries(USERS).forEach(([k,v]) => batch.set(fbUsers().doc(k), v));
  await batch.commit();
}
async function loadUsersFromDB(){
  const snap = await fbUsers().get();
  if(!snap.empty){
    snap.docs.forEach(d => { USERS[d.id] = d.data(); });
    if(USERS['juan']) USERS['juan'].admin = true;
  } else {
    await persistUsers();
  }
}
async function loadNotifs(){
  if(!currentUser) return [];
  try {
    const snap = await fbNotifs()
      .where('targetUser','==',currentUser.username)
      .orderBy('ts','desc').limit(50).get();
    return snap.docs.map(d => ({fbId:d.id, ...d.data()}));
  } catch(e){ return []; }
}
async function clearNotifs(){
  try {
    const snap = await fbNotifs().where('targetUser','==',currentUser.username).where('read','==',false).get();
    const batch = db.batch();
    snap.docs.forEach(d => batch.update(d.ref,{read:true}));
    await batch.commit();
  } catch(e){}
  renderNotifPanel();
}
async function openNotif(fbId, cid){
  if(fbId) try { await fbNotifs().doc(fbId).update({read:true}); } catch(e){}
  document.getElementById('notif-panel').classList.remove('open');
  renderNotifPanel();
  if(cid) openDetailModal(cid);
}
async function pushNotif(tu, type, text, cardId){
  try {
    await fbNotifs().add({targetUser:tu, type, text, cardId:cardId||null, read:false, ts:new Date().toISOString()});
  } catch(e){}
}
async function saveColLabels(labels){
  try { await fbConfig().doc('colLabels').set(labels); } catch(e){}
}
async function loadColLabelsFromDB(){
  try {
    const doc = await fbConfig().doc('colLabels').get();
    return doc.exists ? doc.data() : {};
  } catch(e){ return {}; }
}
async function initFirebase(){
  try {
    await Promise.all([
      loadUsersFromDB(),
      loadColLabelsFromDB().then(l => { COL_LABELS = l; })
    ]);
    const snap = await fbCards().get();
    if(snap.empty){
      const batch = db.batch();
      DEFAULT_CARDS.forEach(c => { const {id,...d}=c; batch.set(fbCards().doc(String(id)),d); });
      await batch.commit();
      cards = DEFAULT_CARDS.map(ensureArrays);
    } else {
      cards = snap.docs.map(d => ensureArrays({id:d.id, ...d.data()}));
    }
    rebuildPersonaFilter();
    document.getElementById('fb-loading').classList.add('hidden');
  } catch(err){
    console.error('Firebase init error:', err);
    document.getElementById('fb-loading').classList.add('hidden');
    showToast('Error conectando con Firebase.','');
  }
}

// -- CONSTANTS -----------------------------------------
// Arranca solo con Juan como administrador. Se pueden sumar usuarios
// nuevos desde el panel de administración (⚙ Usuarios), igual que en
// Tablero Macro RRSS.
let USERS={
  'juan': {pass:'linkedin2026', name:'Juan', initials:'JU', admin:true },
};
// "Canales" = perfiles de LinkedIn que maneja el equipo
const CANAL_LABEL={macro:'Macro',parma:'Parma',comite:'Comité Directivo'};
const CANAL_COLOR={macro:'#0039E3',parma:'#00A99D',comite:'#8E24AA'};
const PILAR_LABEL={liderazgo:'Liderazgo',cultura:'Cultura y equipo',marca_emp:'Marca empleadora',actualidad:'Actualidad del sector',logros:'Logros y resultados'};
const PILAR_COLOR={liderazgo:'rgba(21,101,192,0.6)',cultura:'rgba(27,94,32,0.6)',marca_emp:'rgba(191,54,12,0.6)',actualidad:'rgba(106,27,154,0.6)',logros:'rgba(136,14,79,0.6)'};
const PILAR_ACCENT={liderazgo:'#8FB4FF',cultura:'#8FDFAA',marca_emp:'#FFB08F',actualidad:'#D4A8FF',logros:'#FFB0D8'};
const FORMAT_LABEL={imagen:'Feed',carrusel:'Carrusel/Documento',video:'Video',articulo:'Artículo',encuesta:'Encuesta'};
const STATUSES=['briefing','producción','revisión','aprobado','publicado'];
const STATUS_LABEL={briefing:'Briefing',producción:'Producción',revisión:'Revisión',aprobado:'Aprobado',publicado:'Publicado'};
const MONTHS=['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
const DAYS_SHORT=['Dom','Lun','Mar','Mié','Jue','Vie','Sáb'];

// -- STATE ---------------------------------------------
// -- COLUMN LABELS ------------------------------------
function loadColLabels(){const s=localStorage.getItem('linkedin_col_labels');if(s)return JSON.parse(s);return{};}
function saveColLabels(l){localStorage.setItem('linkedin_col_labels',JSON.stringify(l));}
let COL_LABELS={};
function saveColLabelFromInput(status,val){const v=val.trim();if(!v)return;COL_LABELS[status]=v;saveColLabels(COL_LABELS);}

const today=new Date();today.setHours(0,0,0,0);
let calYear=today.getFullYear(),calMonth=today.getMonth();
let freqYear=today.getFullYear(),freqMonth=today.getMonth();
let calMode='month';
let calWeekStart=getWeekStart(today);
let currentView='board',dragId=null,currentUser=null;

function getWeekStart(d){const dt=new Date(d);const dow=dt.getDay();dt.setDate(dt.getDate()-dow);dt.setHours(0,0,0,0);return dt;}

// -- DATA ---------------------------------------------
function ensureArrays(c){
  if(!Array.isArray(c.canales))c.canales=c.canal?[c.canal]:['macro'];
  if(!Array.isArray(c.formatos))c.formatos=c.format?[c.format]:['imagen'];
  return c;
}
const DEFAULT_CARDS=[
    {id:1,title:'Historias de liderazgo: entrevista a gerente de Sucursales',canales:['macro'],pilar:'liderazgo',formatos:['video'],status:'aprobado',boceto:'2026-08-10',pub:'2026-08-14',persona:'juan',copy:'Conocé de cerca cómo piensan quienes lideran nuestros equipos. 🎥\n#Liderazgo #BancoMacro',link:'https://drive.google.com',aprobadoPor:'Juan',comentarios:[]},
    {id:2,title:'Cultura Parma: detrás de escena del equipo de innovación',canales:['parma'],pilar:'cultura',formatos:['carrusel'],status:'producción',boceto:'2026-08-12',pub:'2026-08-19',persona:'juan',copy:'',link:'',aprobadoPor:'',comentarios:[]},
    {id:3,title:'Marca empleadora: por qué elegir trabajar en Banco Macro',canales:['macro','comite'],pilar:'marca_emp',formatos:['articulo'],status:'briefing',boceto:'2026-08-15',pub:'2026-08-22',persona:'juan',copy:'',link:'',aprobadoPor:'',comentarios:[]},
    {id:4,title:'Actualidad del sector financiero: regulación 2026',canales:['comite'],pilar:'actualidad',formatos:['imagen'],status:'revisión',boceto:'2026-08-11',pub:'2026-08-18',persona:'juan',copy:'',link:'',aprobadoPor:'',comentarios:[]},
    {id:5,title:'Logros: Parma alcanza nuevo récord de originación',canales:['parma'],pilar:'logros',formatos:['imagen'],status:'aprobado',boceto:'2026-08-09',pub:'2026-08-16',persona:'juan',copy:'Un nuevo hito para el equipo de Parma. 🚀',link:'https://drive.google.com',aprobadoPor:'Juan',comentarios:[]},
    {id:6,title:'Encuesta: ¿qué beneficio valorás más como empleado?',canales:['macro'],pilar:'marca_emp',formatos:['encuesta'],status:'briefing',boceto:'2026-08-17',pub:'2026-08-25',persona:'juan',copy:'',link:'',aprobadoPor:'',comentarios:[]},
  ].map(ensureArrays);
let cards=[];


// -- USER MANAGEMENT -----------------------------------
function makeInitials(n){const p=n.trim().split(/\s+/);return p.length>=2?(p[0][0]+p[1][0]).toUpperCase():n.slice(0,2).toUpperCase();}
function personLabel(k){return USERS[k]?USERS[k].name:k;}
function personInitials(k){return USERS[k]?USERS[k].initials:k.slice(0,2).toUpperCase();}

function toggleAdminPanel(){
  document.getElementById('notif-panel').classList.remove('open');
  const p=document.getElementById('admin-panel');p.classList.toggle('open');
  if(p.classList.contains('open'))renderAdminPanel();
}
function renderAdminPanel(){
  const body=document.getElementById('admin-body');
  const rows=Object.keys(USERS).map(key=>{
    const u=USERS[key],ia=!!u.admin;
    return`<div class="admin-user-row"><div class="admin-user-av ${ia?'is-admin':''}">${u.initials}</div>
      <div class="admin-user-col">
        <input class="admin-user-name-input" id="admin-name-${key}" value="${u.name.replace(/"/g,'&quot;')}" ${ia?'disabled':''} onkeydown="if(event.key==='Enter')saveUser('${key}')"/>
        <div class="admin-pass-wrap">
          <span style="font-size:10px;color:var(--text-muted);margin-right:2px">Pass:</span>
          <input class="admin-pass-input" id="admin-pass-${key}" type="text" value="${u.pass}" ${ia?'disabled':''} onkeydown="if(event.key==='Enter')saveUser('${key}')"/>
          ${!ia?`<button class="admin-save-btn" onclick="saveUser('${key}')">OK</button>`:'<span style="font-size:10px;color:var(--m-blue-pale);font-weight:700;padding-left:4px">Admin</span>'}
        </div>
      </div>
      ${!ia?`<button class="admin-del-btn" onclick="deleteUser('${key}')">✕</button>`:''}
    </div>`;
  }).join('');
  body.innerHTML=rows+renderAdminPopupPanel()+`<div class="admin-add-section">
    <div class="admin-add-label">+ Nuevo usuario</div>
    <div class="admin-add-grid">
      <input class="admin-add-input" id="au-username" placeholder="usuario"/>
      <input class="admin-add-input" id="au-name" placeholder="Nombre visible"/>
      <input class="admin-add-input" id="au-pass" placeholder="Contraseña"/>
      <input class="admin-add-input" id="au-pass2" placeholder="Repetir contraseña"/>
      <button class="admin-add-btn" onclick="addUser()">Crear usuario</button>
    </div>
  </div>`;
}
function saveUser(key){
  const u=USERS[key];if(!u||u.admin)return;
  const n=document.getElementById(`admin-name-${key}`).value.trim();
  const p=document.getElementById(`admin-pass-${key}`).value.trim();
  if(!n||!p){showToast('Nombre y contraseña requeridos.','');return;}
  u.name=n;u.initials=makeInitials(n);u.pass=p;persistUsers();
  renderAdminPanel();rebuildPersonaFilter();
  if(currentView==='board')renderBoard();
  showToast(`Usuario ${n} actualizado.`,'success');
}
function deleteUser(key){
  if(USERS[key]?.admin)return;
  const n=USERS[key]?.name||key;
  if(!confirm(`¿Eliminar al usuario "${n}"?\nSus piezas quedarán asignadas a Juan.`))return;
  cards.forEach(c=>{if(c.persona===key)c.persona='juan';});saveCards(cards);
  delete USERS[key];persistUsers();renderAdminPanel();rebuildPersonaFilter();
  if(currentView==='board')renderBoard();
  showToast(`Usuario "${n}" eliminado.`,'info');
}
function addUser(){
  const u=document.getElementById('au-username').value.trim().toLowerCase().replace(/\s+/g,'_');
  const n=document.getElementById('au-name').value.trim();
  const p=document.getElementById('au-pass').value.trim();
  const p2=document.getElementById('au-pass2').value.trim();
  if(!u){showToast('Ingresá un nombre de usuario.','');return;}
  if(USERS[u]){showToast('Ese usuario ya existe.','');return;}
  if(!n||!p){showToast('Completá todos los campos.','');return;}
  if(p!==p2){showToast('Las contraseñas no coinciden.','');return;}
  USERS[u]={pass:p,name:n,initials:makeInitials(n),admin:false};persistUsers();
  ['au-username','au-name','au-pass','au-pass2'].forEach(i=>document.getElementById(i).value='');
  renderAdminPanel();rebuildPersonaFilter();showToast(`Usuario "${n}" creado.`,'success');
}
function rebuildPersonaFilter(){
  const sel=document.getElementById('f-persona');
  if(sel){
    const prev=sel.value;
    sel.innerHTML='<option value="">Todo el equipo</option>'+
      Object.entries(USERS).map(([k,u])=>`<option value="${k}">${u.name}</option>`).join('');
    if([...sel.options].some(o=>o.value===prev))sel.value=prev;
  }
  buildNewCardPersonaChips();
}

function buildNewCardPersonaChips(){
  const wrap=document.getElementById('nf-persona-wrap');
  if(!wrap)return;
  wrap.innerHTML=Object.entries(USERS).map(([k,u])=>
    '<button class="persona-chip" data-persona="'+k+'" onclick="event.stopPropagation();this.classList.toggle(\'active\')" type="button">'+u.name+'</button>'
  ).join('');
}

// -- NOTIFS --------------------------------------------
async function renderNotifPanel(){
  const list=document.getElementById('notif-list');
  const notifs=await loadNotifs();
  document.getElementById('notif-dot').classList.toggle('show',notifs.some(n=>!n.read));
  if(!notifs.length){list.innerHTML='<div class="notif-empty">Sin notificaciones nuevas</div>';return;}
  list.innerHTML=notifs.map(n=>
    '<div class="notif-item '+(n.read?'':'unread')+'" onclick="openNotif(\''+( n.fbId||n.id)+'\','+(n.cardId||'null')+')">'+'<div class="notif-icon">'+(n.type==='asignacion'?'👤':n.type==='aprobacion'?'✅':n.type==='rechazo'?'❌':'💬')+'</div><div><div class="notif-text">'+n.text+'</div><div class="notif-time">'+fmtRelTime(n.ts)+'</div></div></div>'
  ).join('');
}
function toggleNotifPanel(){
  document.getElementById('admin-panel').classList.remove('open');
  const p=document.getElementById('notif-panel');p.classList.toggle('open');
  if(p.classList.contains('open'))renderNotifPanel();
}
document.addEventListener('click',e=>{
  if(!e.target.closest('#notif-panel')&&!e.target.closest('#notif-btn'))document.getElementById('notif-panel').classList.remove('open');
  if(!e.target.closest('#admin-panel')&&!e.target.closest('#btn-admin'))document.getElementById('admin-panel').classList.remove('open');
});
function fmtRelTime(iso){
  const m=Math.floor((Date.now()-new Date(iso))/60000);
  if(m<1)return'ahora';if(m<60)return`hace ${m} min`;
  const h=Math.floor(m/60);if(h<24)return`hace ${h} h`;return`hace ${Math.floor(h/24)} d`;
}

// -- TOAST ---------------------------------------------
function showToast(msg,type='info',dur=3200){
  const tc=document.getElementById('toast-container');
  const t=document.createElement('div');t.className=`toast ${type}`;t.textContent=msg;tc.appendChild(t);
  setTimeout(()=>{t.style.opacity='0';t.style.transition='opacity 0.3s';setTimeout(()=>t.remove(),300);},dur);
}

// -- AUTH ----------------------------------------------
function doLogin(){
  const user=document.getElementById('login-user').value.trim().toLowerCase();
  const pass=document.getElementById('login-pass').value;
  if(USERS[user]&&USERS[user].pass===pass){
    currentUser={...USERS[user],username:user};
    document.getElementById('login-screen').style.display='none';
    document.getElementById('app').style.cssText='display:flex;flex-direction:column;';
    document.getElementById('topbar-avatar').textContent=currentUser.initials;
    document.getElementById('topbar-username').textContent=currentUser.name;
    document.getElementById('btn-admin').style.display=currentUser.admin?'flex':'none';
    startListening();renderCalendar();renderFreq();renderIA();checkGaps();runAlerts();renderNotifPanel();startPopupListener();setTimeout(checkReadyToPublish,3000);setInterval(checkReadyToPublish,1800000);
  } else {
    document.getElementById('login-error').style.display='block';
  }
}
document.getElementById('login-pass').addEventListener('keydown',e=>{if(e.key==='Enter')doLogin();});
document.getElementById('login-user').addEventListener('keydown',e=>{if(e.key==='Enter')document.getElementById('login-pass').focus();});
function doLogout(){
  if(unsubCards){unsubCards();unsubCards=null;}
  currentUser=null;
  cards=[];
  document.getElementById('login-screen').style.display='flex';
  document.getElementById('app').style.display='none';
  document.getElementById('login-user').value='';document.getElementById('login-pass').value='';
  document.getElementById('login-error').style.display='none';
  document.getElementById('btn-admin').style.display='none';
  document.getElementById('admin-panel').classList.remove('open');
}

// -- FILTERS -------------------------------------------
function getFiltered(){
  const canal=document.getElementById('f-canal').value;
  const pilar=document.getElementById('f-pilar').value;
  const persona=document.getElementById('f-persona').value;
  const now=new Date();now.setHours(0,0,0,0);
  const thisMonth=now.getFullYear()*100+now.getMonth();
  return cards.filter(c=>{
    if(c.status==='publicado'){
      const pub=new Date(c.pub+'T00:00:00');
      const cardMonth=pub.getFullYear()*100+pub.getMonth();
      if(cardMonth<thisMonth) return false;
    }
    return (!canal||c.canales.includes(canal))&&(!pilar||c.pilar===pilar)&&(!persona||c.persona===persona);
  });
}
function applyFilters(){
  if(currentView==='board')renderBoard();
  else if(currentView==='calendar')renderCalendar();
  else if(currentView==='freq')renderFreq();
  checkGaps();
}

// -- VIEWS ---------------------------------------------
function switchView(v){
  currentView=v;
  document.querySelectorAll('.tb-tab').forEach((b,i)=>b.classList.toggle('active',['board','calendar','freq','archivo','ia'][i]===v));
  ['board','calendar','freq','archivo','ia'].forEach(id=>{const el=document.getElementById('view-'+id);if(el)el.classList.toggle('active',id===v);});
  document.getElementById('filters-bar').style.display=v==='board'?'flex':'none';
  document.getElementById('gap-alert').classList.remove('show');
  if(v==='board'){renderBoard();checkGaps();}
  else if(v==='calendar'){renderCalendar();checkGaps();}
  else if(v==='freq')renderFreq();
  else if(v==='archivo')renderArchivo();
  else if(v==='ia')renderIA();
}

// -- BOARD ---------------------------------------------
function renderBoard(){
  const filtered=getFiltered().sort((a,b)=>new Date(a.pub+'T00:00:00')-new Date(b.pub+'T00:00:00')),board=document.getElementById('board');
  board.innerHTML='';
  STATUSES.forEach(status=>{
    const cc=filtered.filter(c=>c.status===status);
    const col=document.createElement('div');col.className='col';col.dataset.status=status;
    let colLabel=COL_LABELS[status]||STATUS_LABEL[status];
    let headerHtml;
    if(currentUser?.admin){headerHtml=`<div class="col-title-wrap"><input class="col-title-input" value="${colLabel}" onblur="saveColLabelFromInput('${status}',this.value)" onkeydown="if(event.key==='Enter')this.blur()" style="font-size:11px;font-weight:800;color:var(--gray-500);text-transform:uppercase;letter-spacing:0.1em;border:none;outline:none;background:transparent;font-family:var(--font);border-bottom:1.5px solid var(--m-blue);width:100%"/></div><span class="col-badge">${cc.length}</span><button class="col-min-btn" onclick="toggleCol(this)" title="Minimizar columna">▾</button>`;}
    else{headerHtml=`<div class="col-title-wrap"><span class="col-title">${colLabel}</span></div><span class="col-badge">${cc.length}</span><button class="col-min-btn" onclick="toggleCol(this)" title="Minimizar columna">▾</button>`;}
    col.innerHTML=`<div class="col-header">${headerHtml}</div><div class="col-cards" id="col-${status}"></div>`;
    const colEl=col.querySelector(`#col-${status}`);
    cc.forEach(card=>colEl.appendChild(makeCard(card)));
    col.addEventListener('dragover',e=>{e.preventDefault();col.classList.add('drag-over');});
    col.addEventListener('dragleave',()=>col.classList.remove('drag-over'));
    col.addEventListener('drop',e=>{
      e.preventDefault();col.classList.remove('drag-over');
      if(dragId!==null){const c=cards.find(x=>String(x.id)===String(dragId));if(c){c.status=status;saveCards(cards);renderBoard();checkGaps();}}
    });
    board.appendChild(col);
  });
  updateFilterStats(filtered);
}
function makeCard(card){
  const pubDate=new Date(card.pub+'T00:00:00');
  const isOverdue=pubDate<today&&card.status!=='publicado';
  const isApproved=!!card.aprobadoPor;
  const div=document.createElement('div');
  let bc='';if(isApproved&&card.status!=='publicado')bc=' card-approved';if(isOverdue)bc=' card-overdue';
  div.className='card'+bc;div.draggable=true;div.dataset.id=card.id;
  const cc=Array.isArray(card.comentarios)?card.comentarios.length:0;
  const pInit=personInitials(card.persona),pName=personLabel(card.persona);
  const canalTagsHtml=card.canales.map(c=>'<span class="tag tag-'+c+'">'+CANAL_LABEL[c]+'</span>').join('');
  const formatTagsHtml=card.formatos.map(f=>'<span class="tag tag-format">'+(FORMAT_LABEL[f]||f)+'</span>').join('');
  const pilarTagHtml='<span class="tag tag-'+card.pilar+'">'+(PILAR_LABEL[card.pilar]||card.pilar)+'</span>';
  const reprogBadge=card.reprogramado?'<span class="chip-sm reprog" title="Reprogramada">📅 Reprog.</span>':'';
  const repostBadge=card.isRepost?'<span class="chip-sm repost" title="Reposteo">↻</span>':'';
  const chipsHtml=repostBadge+reprogBadge+(cc>0?'<span class="chip-sm accent">💬 '+cc+'</span>':'')+(isApproved?'<span class="chip-sm green">✓</span>':'');
  div.innerHTML=
    '<div class="card-bar">'+
      '<div class="card-bar-title">'+card.title+'</div>'+
      '<div class="card-bar-av" title="'+pName+'">'+pInit+'</div>'+
      '<button class="card-toggle" onclick="event.stopPropagation();toggleCardExpand(this)">▾</button>'+
    '</div>'+
    '<div class="card-body">'+
      '<div class="card-title-full">'+card.title+'</div>'+
      '<div class="card-tags">'+canalTagsHtml+pilarTagHtml+formatTagsHtml+'</div>'+
      (card.brief?'<div class="card-brief">📋 '+card.brief+'</div>':'')+
      '<div class="card-date-row'+(isOverdue?' overdue':'')+'">📅 Pub: '+fmtDate(pubDate)+(isOverdue?' · VENCIDA':'')+'</div>'+
      (card.reprogramado?'<div class="card-date-row card-reprog-row">📅 Reprogramado: '+
        (card.fechaOriginal?'<span style="text-decoration:line-through;opacity:0.6;margin:0 4px">'+fmtDate(new Date(card.fechaOriginal+'T00:00:00'))+'</span> → '+fmtDate(pubDate):'nueva fecha pendiente')+
      '</div>':'')+
      '<div class="card-date-row">✏ Boceto: '+fmtDate(new Date(card.boceto+'T00:00:00'))+'</div>'+
      '<div class="card-footer-row">'+
        '<div class="card-chips">'+chipsHtml+'</div>'+
        '<button class="btn-detail" onclick="event.stopPropagation();openDetailModal(\'' + card.id + '\')" title="Abrir detalle">⤢</button>'+
      '</div>'+
    '</div>';
  div.addEventListener('click',()=>openDetailModal(card.id));
  div.addEventListener('dragstart',()=>{dragId=card.id;setTimeout(()=>div.classList.add('dragging'),0);});
  div.addEventListener('dragend',()=>{dragId=null;div.classList.remove('dragging');});
  return div;
}
function toggleCardExpand(btn){
  const body=btn.closest('.card').querySelector('.card-body');
  if(!body)return;
  const open=body.classList.toggle('open');
  btn.classList.toggle('open',open);
}

function updateFilterStats(filtered){
  const v=filtered.filter(c=>new Date(c.pub+'T00:00:00')<today&&c.status!=='publicado').length;
  document.getElementById('filters-stats').innerHTML=`
    <div class="stat-chip"><span class="stat-num">${filtered.length}</span> piezas</div>
    <div class="stat-chip"><span class="stat-num" style="color:rgba(255,214,0,0.9)">${filtered.filter(c=>['briefing','producción','revisión'].includes(c.status)).length}</span> en curso</div>
    ${v>0?`<div class="stat-chip"><span class="stat-num" style="color:var(--red)">${v}</span> vencidas</div>`:''}`;
}

// -- CALENDAR ------------------------------------------
function setCalMode(mode){
  calMode=mode;
  document.getElementById('cal-mode-month').classList.toggle('active',mode==='month');
  document.getElementById('cal-mode-week').classList.toggle('active',mode==='week');
  renderCalendar();
}

function renderCalendar(){
  const body=document.getElementById('cal-body');
  if(!body)return;
  body.innerHTML='';
  if(calMode==='week'){
    const ws=calWeekStart, we=new Date(ws);we.setDate(we.getDate()+6);
    document.getElementById('cal-period-label').textContent=fmtDate(ws)+' — '+fmtDate(we);
    const grid=document.createElement('div');
    grid.style.cssText='display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px';
    const maxC=Math.max(...Array.from({length:7},(_,i)=>{
      const d=new Date(ws);d.setDate(d.getDate()+i);
      return cards.filter(c=>new Date(c.pub+'T00:00:00').toDateString()===d.toDateString()).length;
    }),1);
    for(let i=0;i<7;i++){
      const d=new Date(ws);d.setDate(d.getDate()+i);
      const isToday=d.toDateString()===today.toDateString();
      const isWeekend=d.getDay()===0||d.getDay()===6;
      const calCanalFilterW=document.getElementById('cal-canal-filter')?.value||'';
      const calPilarFilterW=document.getElementById('cal-pilar-filter')?.value||'';
      const calSearchW=(document.getElementById('cal-search')?.value||'').toLowerCase().trim();
      const dc=cards.filter(c=>{
        if(new Date(c.pub+'T00:00:00').toDateString()!==d.toDateString()) return false;
        if(calCanalFilterW && !c.canales.includes(calCanalFilterW)) return false;
        if(calPilarFilterW && c.pilar!==calPilarFilterW) return false;
        if(calSearchW && !c.title.toLowerCase().includes(calSearchW)) return false;
        return true;
      }).sort((a,b)=>STATUSES.indexOf(a.status)-STATUSES.indexOf(b.status));
      const dateKey=toISODateLocal(d);
      const isGap=dc.length===0&&d>=today&&!isWeekend;
      const pct=Math.round(dc.length/maxC*100);
      const barColor=pct>70?'var(--red)':pct>35?'var(--yellow)':'var(--green)';
      const col=document.createElement('div');col.style.cssText='display:flex;flex-direction:column';
      const hdr=document.createElement('div');
      hdr.className='week-day-header'+(isToday?' is-today':'');
      hdr.innerHTML='<div class="week-day-name">'+DAYS_SHORT[d.getDay()]+'</div>'+
        '<div class="week-day-num">'+d.getDate()+'</div>'+
        '<div class="week-balance-bar"><div class="week-balance-fill" style="width:'+pct+'%;background:'+barColor+'"></div></div>';
      col.appendChild(hdr);
      const wrap=document.createElement('div');wrap.className='week-day-cards';
      // Efemérides en semana
      const efems=getEfemForDay(d.getMonth()+1, d.getDate(), d.getFullYear());
      efems.forEach(e=>{
        const c=EFEM_COLOR[e.tipo]||EFEM_COLOR.branding;
        const el=document.createElement('div');
        el.style.cssText='padding:4px 7px;border-radius:4px;background:'+c.bg+';border:1px solid '+c.border+';font-size:9px;color:'+c.text+';font-weight:600;line-height:1.3;margin-bottom:3px;cursor:default';
        el.title=e.nombre;
        el.textContent='★ '+e.nombre;
        wrap.appendChild(el);
      });
      if(isGap){
        const g=document.createElement('div');g.className='week-gap-badge';g.textContent='⚠ Sin publicación';wrap.appendChild(g);
      } else if(!dc.length){
        const e=document.createElement('div');e.className='week-empty';e.textContent='Sin piezas';wrap.appendChild(e);
      } else {
        dc.forEach(c=>{
          const wc=document.createElement('div');const cTags=c.canales.map(x=>'<span class="tag tag-'+x+'" style="font-size:9px;padding:1px 5px">'+CANAL_LABEL[x]+'</span>').join('');
          wc.className='week-card week-card-status-'+c.status;
          wc.draggable=true;
          wc.dataset.id=String(c.id);
          wc.style.cursor='grab';
          wc.innerHTML='<div class="week-card-status-bar"></div><div class="week-card-inner"><div class="week-card-title">'+c.title+'</div><div class="week-card-tags">'+cTags+'</div><div class="week-card-footer-status"><span class="status-badge s-'+c.status+'">'+STATUS_LABEL[c.status]+'</span></div></div>';
          wc.addEventListener('click',()=>openDetailModal(c.id));
          wc.addEventListener('dragstart',e=>{e.stopPropagation();dragId=c.id;wc.style.opacity='0.4';});
          wc.addEventListener('dragend',()=>{wc.style.opacity='';});
          wrap.appendChild(wc);
        });
      }
      wrap.addEventListener('dragover',e=>{e.preventDefault();wrap.style.background='rgba(0,57,227,0.06)';});
      wrap.addEventListener('dragleave',()=>{wrap.style.background='';});
      wrap.addEventListener('drop',e=>{
        e.preventDefault();wrap.style.background='';
        if(dragId===null)return;
        const card=cards.find(x=>String(x.id)===String(dragId));if(!card)return;
        const siblings=dc.filter(x=>String(x.id)!==String(dragId));
        const els=[...wrap.querySelectorAll('.week-card')].filter(el=>el.dataset.id!==String(dragId));
        let newStatus=siblings.length?siblings[siblings.length-1].status:STATUSES[0];
        for(let k=0;k<els.length;k++){
          const r=els[k].getBoundingClientRect();
          if(e.clientY < r.top+r.height/2){ newStatus=siblings[k].status; break; }
        }
        card.pub=dateKey;
        card.status=newStatus;
        saveCard(card);
        renderCalendar();checkGaps();
      });
      col.appendChild(wrap);grid.appendChild(col);
    }
    body.appendChild(grid);
    return;
  }
  // Month view
  document.getElementById('cal-period-label').textContent=MONTHS[calMonth]+' '+calYear;
  const grid=document.createElement('div');grid.className='cal-grid';
  DAYS_SHORT.forEach(d=>{
    const dn=document.createElement('div');dn.className='cal-day-name';dn.textContent=d;grid.appendChild(dn);
  });
  const firstDay=new Date(calYear,calMonth,1).getDay();
  const daysInMonth=new Date(calYear,calMonth+1,0).getDate();
  const daysInPrev=new Date(calYear,calMonth,0).getDate();
  for(let i=0;i<firstDay;i++){
    const cell=document.createElement('div');cell.className='cal-cell other-month';
    cell.innerHTML='<div class="cal-day-num">'+(daysInPrev-firstDay+1+i)+'</div>';grid.appendChild(cell);
  }
  for(let day=1;day<=daysInMonth;day++){
    const dt=new Date(calYear,calMonth,day);
    const isToday=dt.toDateString()===today.toDateString();
    const isWeekend=dt.getDay()===0||dt.getDay()===6;
    const calCanalFilter=document.getElementById('cal-canal-filter')?.value||'';
    const calPilarFilter=document.getElementById('cal-pilar-filter')?.value||'';
    const calSearch=(document.getElementById('cal-search')?.value||'').toLowerCase().trim();
    const dc=cards.filter(c=>{
      const p=new Date(c.pub+'T00:00:00');
      if(!(p.getFullYear()===calYear&&p.getMonth()===calMonth&&p.getDate()===day)) return false;
      if(calCanalFilter && !c.canales.includes(calCanalFilter)) return false;
      if(calPilarFilter && c.pilar!==calPilarFilter) return false;
      if(calSearch && !c.title.toLowerCase().includes(calSearch)) return false;
      return true;
    });
    const isGap=dc.length===0&&dt>=today&&!isWeekend;
    const cell=document.createElement('div');
    cell.className='cal-cell'+(isToday?' today':'')+(isGap?' gap-day':'');
    const numDiv=document.createElement('div');numDiv.className='cal-day-num';numDiv.textContent=day;cell.appendChild(numDiv);
    dc.forEach(c=>{
      const ev=document.createElement('div');
      const cls=c.canales.length>1?'multi':c.canales[0];
      const iconColor2={macro:'#0039E3',parma:'#00A99D',comite:'#8E24AA',multi:'#0039E3'}[cls]||'#0039E3';
      ev.className='cal-event-title';
      ev.style.borderLeftColor=iconColor2;
      ev.title=c.title+' — '+c.canales.map(x=>CANAL_LABEL[x]).join(', ');
      ev.dataset.id=String(c.id);
      ev.innerHTML='<span class="cal-ev-icon" style="color:'+iconColor2+'">'+( CANAL_ICON[cls]||CANAL_ICON.multi)+'</span><span class="cal-ev-text">'+c.title+'</span>';
      ev.addEventListener('click',e=>{e.stopPropagation();openDetailModal(c.id);});
      cell.appendChild(ev);
    });
    if(isGap){const dot=document.createElement('div');dot.className='cal-gap-dot';cell.appendChild(dot);}
    // Efemérides
    const efems=getEfemForDay(calMonth+1, day, calYear);
    efems.forEach(e=>{
      const c=EFEM_COLOR[e.tipo]||EFEM_COLOR.branding;
      const el=document.createElement('div');
      el.style.cssText='display:flex;align-items:flex-start;gap:3px;margin-top:2px;padding:2px 4px;border-radius:3px;background:'+c.bg+';border:1px solid '+c.border+';cursor:default';
      el.title=e.nombre;
      el.innerHTML='<span style="display:inline-block;width:5px;height:5px;border-radius:50%;background:'+c.dot+';flex-shrink:0;margin-top:3px"></span>'+
        '<span style="font-size:9px;color:'+c.text+';font-weight:600;line-height:1.3">'+e.nombre+'</span>';
      cell.appendChild(el);
    });
    grid.appendChild(cell);
  }
  const total=firstDay+daysInMonth,rem=total%7===0?0:7-(total%7);
  for(let i=1;i<=rem;i++){
    const cell=document.createElement('div');cell.className='cal-cell other-month';
    cell.innerHTML='<div class="cal-day-num">'+i+'</div>';grid.appendChild(cell);
  }
  body.appendChild(grid);
}

function calPrev(){
  if(calMode==='month'){calMonth--;if(calMonth<0){calMonth=11;calYear--;}}
  else{calWeekStart=new Date(calWeekStart);calWeekStart.setDate(calWeekStart.getDate()-7);}
  renderCalendar();checkGaps();
}
function calNext(){
  if(calMode==='month'){calMonth++;if(calMonth>11){calMonth=0;calYear++;}}
  else{calWeekStart=new Date(calWeekStart);calWeekStart.setDate(calWeekStart.getDate()+7);}
  renderCalendar();checkGaps();
}
function calToday(){
  const now=new Date();now.setHours(0,0,0,0);
  calYear=now.getFullYear();calMonth=now.getMonth();
  calWeekStart=getWeekStart(now);
  renderCalendar();checkGaps();
}

function checkGaps(){
  const dim=new Date(calYear,calMonth+1,0).getDate(),gaps=[];
  for(let d=1;d<=dim;d++){
    const dt=new Date(calYear,calMonth,d);if(dt<today||dt.getDay()===0||dt.getDay()===6)continue;
    if(!cards.some(c=>{const p=new Date(c.pub+'T00:00:00');return p.getFullYear()===calYear&&p.getMonth()===calMonth&&p.getDate()===d;}))gaps.push(d);
  }
  const alert=document.getElementById('gap-alert');
  if(gaps.length>0&&currentView!=='freq'){
    alert.classList.add('show');
    document.getElementById('gap-alert-text').textContent=`${gaps.length} día${gaps.length>1?'s':''} hábil${gaps.length>1?'es':''} sin publicación en ${MONTHS[calMonth]}: ${gaps.slice(0,10).join(', ')}${gaps.length>10?'...':''}`;
  } else alert.classList.remove('show');
}

// -- FREQ VIEW -----------------------------------------
function freqPrev(){freqMonth--;if(freqMonth<0){freqMonth=11;freqYear--;}renderFreq();}
function freqNext(){freqMonth++;if(freqMonth>11){freqMonth=0;freqYear++;}renderFreq();}
function renderFreq(){
  document.getElementById('freq-label').textContent=`${MONTHS[freqMonth]} ${freqYear}`;
  const monthCards=cards.filter(c=>{const p=new Date(c.pub+'T00:00:00');return p.getFullYear()===freqYear&&p.getMonth()===freqMonth;});
  const total=monthCards.length;
  const pub=monthCards.filter(c=>c.status==='publicado').length;
  const pendiente=monthCards.filter(c=>c.status!=='publicado').length;
  const pilarsUsed=new Set(monthCards.map(c=>c.pilar)).size;
  const totalPilares=Object.keys(PILAR_LABEL).length;
  document.getElementById('freq-summary').innerHTML=`
    <div class="freq-stat"><div class="freq-stat-num">${total}</div><div class="freq-stat-label">Piezas en el mes</div></div>
    <div class="freq-stat"><div class="freq-stat-num" style="color:var(--green)">${pub}</div><div class="freq-stat-label">Publicadas</div></div>
    <div class="freq-stat"><div class="freq-stat-num" style="color:var(--yellow)">${pendiente}</div><div class="freq-stat-label">Pendientes</div></div>
    <div class="freq-stat"><div class="freq-stat-num" style="color:var(--m-blue-pale)">${pilarsUsed}/${totalPilares}</div><div class="freq-stat-label">Pilares activos</div></div>`;
  const grid=document.getElementById('freq-grid');grid.innerHTML='';
  Object.entries(PILAR_LABEL).forEach(([key,label])=>{
    const pc=monthCards.filter(c=>c.pilar===key);
    const count=pc.length;
    const pct=total>0?Math.round(count/total*100):0;
    const byStatus={};
    STATUSES.forEach(s=>byStatus[s]=pc.filter(c=>c.status===s).length);
    const isLow=count===0&&total>0;
    const isHigh=pct>40&&total>3;
    const card=document.createElement('div');card.className='freq-card';
    card.innerHTML=`
      <div class="freq-card-header">
        <div>
          <div class="freq-pilar-name">${label}</div>
          <div style="font-size:10px;color:var(--text-muted);margin-top:2px;text-transform:uppercase;letter-spacing:0.06em;font-weight:600">${pct}% del total</div>
        </div>
        <div>
          <div class="freq-count-big" style="color:${PILAR_ACCENT[key]}">${count}</div>
          <div class="freq-count-sub">${count===1?'pieza':'piezas'}</div>
        </div>
      </div>
      <div class="freq-bar-wrap"><div class="freq-bar-fill" style="width:${Math.min(pct*2.5,100)}%;background:${PILAR_COLOR[key]}"></div></div>
      <div class="freq-status-row">
        ${STATUSES.filter(s=>byStatus[s]>0).map(s=>`<span class="freq-status-chip status-badge s-${s}">${STATUS_LABEL[s]} ${byStatus[s]}</span>`).join('')}
        ${count===0?'<span style="font-size:11px;color:var(--text-muted);font-style:italic">Sin piezas</span>':''}
      </div>
      ${isLow?'<div class="freq-alert">⚠ Sin cobertura este mes</div>':''}
      ${isHigh?'<div class="freq-alert">↑ Concentración alta — revisá balance</div>':''}
      ${count>0&&!isHigh?'<div class="freq-ok">✓ En rango</div>':''}`;
    grid.appendChild(card);
  });
}

// -- DETAIL MODAL --------------------------------------
function openDetailModal(id){
  const card=cards.find(c=>String(c.id)===String(id));if(!card)return;
  if(!Array.isArray(card.comentarios))card.comentarios=card.comentarios?[{autor:'Sistema',texto:card.comentarios,ts:new Date().toISOString()}]:[];
  const pubDate=new Date(card.pub+'T00:00:00'),bocDate=new Date(card.boceto+'T00:00:00');
  const isOverdue=pubDate<today&&card.status!=='publicado';
  const isApproved=!!card.aprobadoPor;
  const canalOpts=Object.entries(CANAL_LABEL).map(([k,v])=>
    `<span class="tag tag-opt tag-${k} ${card.canales.includes(k)?'active':''}" onclick="toggleMultiTag('${id}','canales','${k}')">${v}</span>`).join('');
  const formatOpts=Object.entries(FORMAT_LABEL).map(([k,v])=>
    `<span class="tag tag-opt tag-format ${card.formatos.includes(k)?'active':''}" onclick="toggleMultiTag('${id}','formatos','${k}')">${v}</span>`).join('');
  const commHtml=card.comentarios.length
    ?card.comentarios.map(c=>`<div class="comment-item"><div class="comment-meta"><strong>${c.autor}</strong><span>${fmtRelTime(c.ts)}</span></div><div class="comment-body">${c.texto}</div></div>`).join('')
    :'<div style="font-size:13px;color:var(--text-muted);font-style:italic">Sin comentarios todavía.</div>';
  document.getElementById('modal-detail-content').innerHTML=`
    <div class="modal-header">
      <div class="modal-title-wrap">
        <input class="edit-title-input" value="${card.title.replace(/"/g,'&quot;')}" onblur="updateCardField('${id}','title',this.value)"/>
        <div class="modal-tags" id="modal-tags-${id}">
          <span class="status-badge s-${card.status}">${STATUS_LABEL[card.status]}</span>
          ${isApproved?`<span class="tag" style="background:rgba(36,186,78,0.2);color:var(--green);border:1px solid rgba(36,186,78,0.3)">✓ ${card.aprobadoPor}</span>`:''}
          ${card.creadoPor?`<span style="font-size:10px;color:var(--app-text-3);font-weight:600">Creado por ${card.creadoPor}</span>`:''}
          <span class="save-indicator" id="save-ind-${id}">✓ Guardado</span>
        </div>
      </div>
      <button class="modal-close" onclick="document.getElementById('modal-detail').classList.remove('open')">✕</button>
    </div>
    <div class="modal-body">
      <div class="modal-field">
        <div class="modal-field-label">Etiquetas</div>
        <div class="tag-editor">
          <div class="tag-editor-row"><span class="tag-editor-label">Perfil</span><div class="tag-opts" id="canal-opts-${id}">${canalOpts}</div></div>
          <div class="tag-editor-row"><span class="tag-editor-label">Formato</span><div class="tag-opts" id="format-opts-${id}">${formatOpts}</div></div>
          <div class="tag-editor-row"><span class="tag-editor-label">Pilar</span><select class="pilar-select-inline" onchange="updateCardField('${id}','pilar',this.value)">${Object.entries(PILAR_LABEL).map(([k,v])=>'<option value="'+k+'" '+(k===card.pilar?'selected':'')+'>'+v+'</option>').join('')}</select></div>
        </div>
      </div>
      <div class="modal-grid">
        <div class="modal-field"><div class="modal-field-label">Entrega boceto</div><input type="date" class="edit-input" value="${card.boceto}" onchange="updateCardField('${id}','boceto',this.value)"/></div>
        <div class="modal-field"><div class="modal-field-label">Publicación</div><input type="date" class="edit-input ${isOverdue?'overdue':''}" value="${card.pub}" onchange="updateCardField('${id}','pub',this.value)"/></div>
        ${card.reprogramado?`<div class="modal-field">
          <div class="modal-field-label" style="color:#E65100">📅 Reprogramado</div>
          <div style="font-size:12px;color:#E65100;padding:4px 0">
            Fecha original: <strong>${card.fechaOriginal?fmtDate(new Date(card.fechaOriginal+'T00:00:00')):'no registrada'}</strong>
            &nbsp;→&nbsp; Cambiá la fecha de publicación arriba para registrar la nueva fecha.
          </div>
        </div>`:''}
        <div class="modal-field"><div class="modal-field-label">Asignado a</div>
          <div class="multi-persona-wrap" id="persona-wrap-${id}">
            ${Object.keys(USERS).map(k=>{
              const pList=Array.isArray(card.personas)&&card.personas.length?card.personas:(card.persona?[card.persona]:[]);
              const sel=pList.includes(k);
              return '<button class="persona-chip'+(sel?' active':'')+'" data-persona="'+k+'" onclick="event.stopPropagation();changePersona(\'' + id + '\',\''+k+'\')">'+USERS[k].name+'</button>';
            }).join('')}
          </div>
        </div>
        <div class="modal-field"><div class="modal-field-label">Estado</div>
          <select class="status-select" onchange="changeStatus('${id}',this.value)">
            ${STATUSES.map(s=>`<option value="${s}" ${s===card.status?'selected':''}>${STATUS_LABEL[s]}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="modal-field"><div class="modal-field-label">Brief</div><textarea class="edit-textarea" onblur="updateCardField('${id}','brief',this.value)" placeholder="Objetivo, contexto y referencias...">${card.brief||''}</textarea></div>
      <div class="modal-field">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:5px">
          <div class="modal-field-label">Copy</div>
        </div>
        <textarea class="edit-textarea" id="copy-textarea-${id}" onblur="updateCardField('${id}','copy',this.value)">${card.copy||''}</textarea>
      </div>
      <div class="copy-ia-wrap">
        <div class="copy-ia-label"><em>✦ IA</em> Generá opciones de copy con IA</div>
        <div class="copy-ia-tone" id="tone-wrap-${id}">
          <button class="tone-btn active" onclick="selectTone(this)">Informativo</button>
          <button class="tone-btn" onclick="selectTone(this)">Cercano</button>
          <button class="tone-btn" onclick="selectTone(this)">Urgente</button>
          <button class="tone-btn" onclick="selectTone(this)">Inspiracional</button>
        </div>
        <button class="copy-ia-btn" id="copy-ia-btn-${id}" onclick="generateCopy('${id}')">✦ Generar opciones</button>
        <div class="copy-ia-results" id="copy-ia-results-${id}"></div>
      </div>
      <div class="modal-field"><div class="modal-field-label">Link Drive</div>
        <input type="url" class="edit-input" value="${(card.link||'').replace(/"/g,'&quot;')}" placeholder="https://drive.google.com/..." onblur="updateCardField('${id}','link',this.value)"/>
        ${card.link?`<a href="${card.link}" target="_blank" class="link-btn" style="margin-top:6px;align-self:flex-start">↗ Abrir en Drive</a>`:''}
      </div>
      <div class="modal-field">
        <div class="modal-field-label">Comentarios (${card.comentarios.length})</div>
        <div id="comments-list-${id}">${commHtml}</div>
        <div class="comment-input-wrap">
          <textarea class="comment-input" id="comment-input-${id}" placeholder="Escribí un comentario..." rows="2"></textarea>
          <button class="btn-comment" onclick="addComment('${id}')">Enviar</button>
        </div>
      </div>
    </div>
    <div class="modal-footer">
      ${currentUser?.admin?`<button class="btn-delete" onclick="deleteCard('${id}')">🗑 Eliminar</button>`:''}
      <button class="btn-approve ${isApproved?'approved':'unapproved'}" id="btn-approve-${id}" onclick="toggleApprove('${id}')">${isApproved?'✓ Aprobado':'Aprobar pieza'}</button>
      <button class="btn-reprog ${card.reprogramado?'active':''}" id="btn-reprog-${id}" onclick="toggleReprogramado('${id}')">📅 ${card.reprogramado?'Reprogramada':'Reprogramar'}</button>
      <button class="btn-repost" onclick="createRepost('${id}')" title="Crear reposteo con nueva fecha">↻ Reposteo</button>
      <button class="btn-secondary" onclick="document.getElementById('modal-detail').classList.remove('open')">Cerrar</button>
    </div>`;
  document.getElementById('modal-detail').classList.add('open');
}
function flashSaved(id){const ind=document.getElementById(`save-ind-${id}`);if(ind){ind.classList.add('show');setTimeout(()=>ind.classList.remove('show'),1800);}}
function updateCardField(id,field,value){const c=cards.find(x=>String(x.id)===String(id));if(!c)return;c[field]=value;saveCard(c);if(!document.getElementById('modal-detail').classList.contains('open')){renderBoard();checkGaps();}flashSaved(id);}
function toggleMultiTag(id,field,value){
  const card=cards.find(c=>String(c.id)===String(id));if(!card)return;
  const arr=card[field],idx=arr.indexOf(value);
  if(idx>=0){if(arr.length===1)return;arr.splice(idx,1);}else arr.push(value);
  saveCards(cards);renderBoard();
  const isCanalF=field==='canales';
  const container=document.getElementById(isCanalF?`canal-opts-${id}`:`format-opts-${id}`);
  if(!container)return;
  if(isCanalF)container.innerHTML=Object.entries(CANAL_LABEL).map(([k,v])=>`<span class="tag tag-opt tag-${k} ${card.canales.includes(k)?'active':''}" onclick="toggleMultiTag('${id}','canales','${k}')">${v}</span>`).join('');
  else container.innerHTML=Object.entries(FORMAT_LABEL).map(([k,v])=>`<span class="tag tag-opt tag-format ${card.formatos.includes(k)?'active':''}" onclick="toggleMultiTag('${id}','formatos','${k}')">${v}</span>`).join('');
  flashSaved(id);
}
function changeStatus(id,s){const c=cards.find(x=>String(x.id)===String(id));if(c){c.status=s;saveCard(c);renderBoard();checkGaps();}}
function changePersona(id,np){
  const card=cards.find(c=>String(c.id)===String(id));if(!card)return;
  const prev=card.persona;
  if(!Array.isArray(card.personas)) card.personas=card.persona?[card.persona]:[];
  if(np===''){
    card.personas=[];card.persona='';
  } else if(card.personas.includes(np)){
    card.personas=card.personas.filter(p=>p!==np);
    card.persona=card.personas[0]||'';
  } else {
    card.personas.push(np);
    card.persona=card.personas[0]||np;
  }
  saveCard(card);
  const wrap=document.getElementById('persona-wrap-'+id);
  if(wrap){
    wrap.querySelectorAll('.persona-chip').forEach(btn=>{
      btn.classList.toggle('active', card.personas.includes(btn.dataset.persona));
    });
  }
  renderBoard();
  if(card.persona&&card.persona!==prev){
    const who=currentUser?currentUser.name:'Alguien';
    pushNotif(card.persona,'asignacion',`<strong>${who}</strong> te asignó la pieza: "${card.title}"`,card.id);
    showToast(`Asignado a ${USERS[card.persona]?.name||card.persona} — notificado.`,'success');
    renderNotifPanel();
  }
}

function toggleApprove(id){
  const card=cards.find(c=>String(c.id)===String(id));if(!card)return;
  const btn=document.getElementById(`btn-approve-${id}`),tagArea=document.getElementById(`modal-tags-${id}`);
  if(card.aprobadoPor){
    card.aprobadoPor='';saveCard(card);renderBoard();
    btn.className='btn-approve unapproved';btn.textContent='Aprobar pieza';
    const badge=tagArea.querySelector('.tag[style]');if(badge)badge.remove();
    showToast('Aprobación removida.','info');
  } else {
    card.aprobadoPor=currentUser?currentUser.name:'Usuario';saveCard(card);renderBoard();
    btn.className='btn-approve approved';btn.textContent='✓ Aprobado';
    const badge=document.createElement('span');badge.className='tag';
    badge.style.cssText='background:rgba(36,186,78,0.2);color:var(--green);border:1px solid rgba(36,186,78,0.3)';
    badge.textContent=`✓ ${card.aprobadoPor}`;tagArea.insertBefore(badge,tagArea.querySelector('.save-indicator'));
    showToast(`Pieza aprobada por ${card.aprobadoPor}.`,'success');
  }
}
function deleteCard(id){if(!currentUser?.admin){showToast('Solo el administrador puede eliminar piezas.','');return;}
  const card=cards.find(c=>String(c.id)===String(id));if(!card)return;
  if(!confirm(`¿Eliminar la pieza "${card.title}"?\nEsta acción no se puede deshacer.`))return;
  cards=cards.filter(c=>String(c.id)!==String(id));deleteCardFromDB(id);
  document.getElementById('modal-detail').classList.remove('open');
  renderBoard();checkGaps();showToast('Pieza eliminada.','info');
}
function addComment(id){
  const card=cards.find(c=>String(c.id)===String(id));if(!card)return;
  const input=document.getElementById(`comment-input-${id}`),texto=input.value.trim();if(!texto)return;
  if(!Array.isArray(card.comentarios))card.comentarios=[];
  const comment={autor:currentUser?currentUser.name:'Usuario',texto,ts:new Date().toISOString()};
  card.comentarios.push(comment);saveCard(card);input.value='';
  if(card.persona&&card.persona!==currentUser?.username){
    pushNotif(card.persona,'comentario',`<strong>${comment.autor}</strong> comentó en "${card.title}": ${texto.slice(0,60)}${texto.length>60?'...':''}`,card.id);
    showToast(`Comentario enviado — ${USERS[card.persona]?.name||card.persona} notificado.`,'success');
  } else showToast('Comentario agregado.','info');
  const listEl=document.getElementById(`comments-list-${id}`);
  if(listEl)listEl.innerHTML=card.comentarios.map(c=>`<div class="comment-item"><div class="comment-meta"><strong>${c.autor}</strong><span>${fmtRelTime(c.ts)}</span></div><div class="comment-body">${c.texto}</div></div>`).join('');
  renderBoard();renderNotifPanel();
}
function closeDetailModal(e){if(e.target.id==='modal-detail')document.getElementById('modal-detail').classList.remove('open');}

// -- NEW CARD ------------------------------------------
function buildMultiOpts(containerId,entries){
  const container=document.getElementById(containerId);if(!container)return;
  container.innerHTML=entries.map(([k,v])=>`<span class="multi-check-opt tag-${k}" data-key="${k}" onclick="this.classList.toggle('sel')">${v}</span>`).join('');
}
function getSelectedKeys(containerId){return[...document.querySelectorAll(`#${containerId} .sel`)].map(el=>el.dataset.key);}
function toggleNfOptional(){
  const section=document.getElementById('nf-optional-section');
  const toggleBtn=document.getElementById('nf-optional-toggle');
  const icon=document.getElementById('nf-optional-icon');
  const open=section.classList.toggle('open');
  toggleBtn.classList.toggle('open',open);
  if(icon) icon.textContent=open?'▾':'▸';
}

function openNewModal(){
  const ts=today.toISOString().split('T')[0];
  ['nf-title','nf-copy','nf-link','nf-comments','nf-brief'].forEach(i=>document.getElementById(i).value='');
  document.getElementById('nf-boceto').value=ts;document.getElementById('nf-pub').value=ts;
  buildMultiOpts('nf-canal-opts',Object.entries(CANAL_LABEL));
  buildMultiOpts('nf-format-opts',Object.entries(FORMAT_LABEL));
  rebuildPersonaFilter();
  buildNewCardPersonaChips();
  document.getElementById('modal-new').classList.add('open');
  document.getElementById('nf-title').focus();
}
function closeNewModal(e){if(e.target.id==='modal-new')document.getElementById('modal-new').classList.remove('open');}
function saveNewCard(){
  const title=document.getElementById('nf-title').value.trim();if(!title){showToast('Ingresá un título.','');return;}
  const canales=getSelectedKeys('nf-canal-opts');const formatos=getSelectedKeys('nf-format-opts');
  if(!canales.length){showToast('Seleccioná al menos un perfil.','');return;}
  if(!formatos.length){showToast('Seleccioná al menos un formato.','');return;}
  const activeChips=[...document.querySelectorAll('#nf-persona-wrap .persona-chip.active')];const personas=activeChips.map(b=>b.dataset.persona);const persona=personas[0]||'';
  const comm=document.getElementById('nf-comments').value.trim();
  const c={id:Date.now(),title,canales,formatos,pilar:document.getElementById('nf-pilar').value,
    status:document.getElementById('nf-status').value,boceto:document.getElementById('nf-boceto').value,
    pub:document.getElementById('nf-pub').value,persona,brief:document.getElementById('nf-brief').value,copy:document.getElementById('nf-copy').value,
    link:document.getElementById('nf-link').value,aprobadoPor:'',
    creadoPor:currentUser?.username||'',
    comentarios:comm?[{autor:currentUser?currentUser.name:'Usuario',texto:comm,ts:new Date().toISOString()}]:[]};
  cards.push(c);saveCard(c);
  if(persona&&persona!==currentUser?.username){
    pushNotif(persona,'asignacion',`<strong>${currentUser?.name||'Alguien'}</strong> te asignó una nueva pieza: "${title}"`,c.id);
    showToast(`Pieza creada — ${USERS[persona]?.name||persona} notificado.`,'success');
  } else showToast('Pieza creada correctamente.','success');
  document.getElementById('modal-new').classList.remove('open');
  renderBoard();checkGaps();renderNotifPanel();
}

// -- HELPERS -------------------------------------------
function fmtDate(dt){return dt.toLocaleDateString('es-AR',{day:'2-digit',month:'2-digit'});}
function toISODateLocal(dt){return dt.getFullYear()+'-'+String(dt.getMonth()+1).padStart(2,'0')+'-'+String(dt.getDate()).padStart(2,'0');}


// ===================================================
// GROQ IA MODULE
// ===================================================
const GROQ_KEY = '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';
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';

let iaYear = today.getFullYear();
let iaMonth = today.getMonth();

function renderIA(){
  document.getElementById('ia-month-label').textContent = MONTHS[iaMonth] + ' ' + iaYear;
}
function iaPrevMonth(){ iaMonth--; if(iaMonth<0){iaMonth=11;iaYear--;} renderIA(); }
function iaNextMonth(){ iaMonth++; if(iaMonth>11){iaMonth=0;iaYear++;} renderIA(); }

function iaGetMonthCards(){
  return cards.filter(c => {
    const p = new Date(c.pub+'T00:00:00');
    return p.getFullYear()===iaYear && p.getMonth()===iaMonth;
  });
}

function iaBuildContext(monthCards){
  const total = monthCards.length;
  const byPilar = {};
  const byCanal = {};
  const byPersona = {};
  const byStatus = {};
  monthCards.forEach(c => {
    byPilar[c.pilar] = (byPilar[c.pilar]||0) + 1;
    c.canales.forEach(ch => { byCanal[ch] = (byCanal[ch]||0) + 1; });
    byPersona[c.persona] = (byPersona[c.persona]||0) + 1;
    byStatus[c.status] = (byStatus[c.status]||0) + 1;
  });
  const pilarLines = Object.entries(byPilar).map(([k,v]) => `  - ${PILAR_LABEL[k]||k}: ${v} pieza${v>1?'s':''}`).join('\n');
  const canalLines = Object.entries(byCanal).map(([k,v]) => `  - ${CANAL_LABEL[k]||k}: ${v} pieza${v>1?'s':''}`).join('\n');
  const personaLines = Object.entries(byPersona).map(([k,v]) => `  - ${personLabel(k)}: ${v} pieza${v>1?'s':''}`).join('\n');
  const statusLines = Object.entries(byStatus).map(([k,v]) => `  - ${STATUS_LABEL[k]||k}: ${v}`).join('\n');
  const pilaresSinCobertura = Object.keys(PILAR_LABEL).filter(p => !byPilar[p]).map(p => PILAR_LABEL[p]);
  return `
Mes: ${MONTHS[iaMonth]} ${iaYear}
Total de piezas: ${total}

Por pilar:
${pilarLines||'  (sin piezas)'}

Pilares sin cobertura: ${pilaresSinCobertura.join(', ')||'ninguno'}

Por perfil de LinkedIn:
${canalLines||'  (sin piezas)'}

Por estado:
${statusLines||'  (sin piezas)'}

Por persona:
${personaLines||'  (sin asignaciones)'}

Perfiles de LinkedIn: Macro, Parma, Comité Directivo
Pilares disponibles: Liderazgo, Cultura y equipo, Marca empleadora, Actualidad del sector, Logros y resultados
Formatos disponibles: Feed, Carrusel/Documento, Video, Artículo, Encuesta
`;
}

async function callGemini(prompt){
  const res = await fetch(GROQ_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + GROQ_KEY
    },
    body: JSON.stringify({
      model: 'llama-3.1-8b-instant',
      messages: [
        {role:'system', content:'Sos un asistente de marketing para las cuentas de LinkedIn de Banco Macro (perfiles Macro, Parma y Comité Directivo). Respondés siempre en español rioplatense.'},
        {role:'user', content: prompt}
      ],
      temperature: 0.7,
      max_tokens: 1500
    })
  });
  if(!res.ok){
    const err = await res.json().catch(()=>({}));
    const msg = err?.error?.message || 'Error '+res.status;
    console.error('Groq error:', res.status, msg);
    throw new Error(msg);
  }
  const data = await res.json();
  return data.choices?.[0]?.message?.content || 'Sin respuesta.';
}

function iaSetLoading(btnId, loading){
  const btn = document.getElementById(btnId);
  if(!btn) return;
  btn.disabled = loading;
  btn.classList.toggle('loading', loading);
  btn.textContent = loading ? 'Analizando...' : btn.dataset.label || btn.textContent;
}

function iaShowResult(resultId, bodyId, text){
  document.getElementById(resultId).classList.add('show');
  document.getElementById(bodyId).textContent = text;
}

function iaCopy(resultId){
  const body = document.getElementById(resultId).querySelector('.ia-result-body');
  if(!body) return;
  navigator.clipboard.writeText(body.textContent).then(()=>showToast('Copiado al portapapeles','success'));
}

async function iaResumen(){
  const btn = document.getElementById('btn-resumen');
  btn.dataset.label = 'Generar resumen';
  iaSetLoading('btn-resumen', true);
  try {
    const monthCards = iaGetMonthCards();
    const context = iaBuildContext(monthCards);
    const prompt = `Sos analista de contenidos de LinkedIn para Banco Macro Argentina. Analizá el siguiente calendario editorial y escribí un resumen ejecutivo en español, claro y directo, de 150-200 palabras. Destacá: estado general del mes, pilares con buena cobertura, pilares con poca o ninguna presencia, y el balance entre los perfiles (Macro, Parma, Comité Directivo). Usá un tono profesional pero accesible.

Datos del calendario:
${context}`;
    const result = await callGemini(prompt);
    iaShowResult('result-resumen', 'body-resumen', result);
  } catch(e){
    iaShowResult('result-resumen', 'body-resumen', 'Error al conectar con la IA. Verificá tu conexión e intentá de nuevo.');
  } finally {
    iaSetLoading('btn-resumen', false);
    document.getElementById('btn-resumen').textContent = 'Generar resumen';
  }
}

async function iaSugerencias(){
  const btn = document.getElementById('btn-sugerencias');
  btn.dataset.label = 'Generar sugerencias';
  iaSetLoading('btn-sugerencias', true);
  try {
    const monthCards = iaGetMonthCards();
    const context = iaBuildContext(monthCards);
    const prompt = `Sos estratega de contenidos de LinkedIn para Banco Macro Argentina. Basándote en el calendario editorial del mes, sugerí entre 4 y 6 ideas concretas de contenido para cubrir los pilares con menos presencia o los perfiles menos usados. Para cada idea indicá: pilar, perfil sugerido (Macro, Parma o Comité Directivo), formato y una descripción breve de la pieza en una oración. Respondé en español, en formato de lista clara.

Datos del calendario:
${context}`;
    const result = await callGemini(prompt);
    iaShowResult('result-sugerencias', 'body-sugerencias', result);
  } catch(e){
    iaShowResult('result-sugerencias', 'body-sugerencias', 'Error al conectar con la IA. Verificá tu conexión e intentá de nuevo.');
  } finally {
    iaSetLoading('btn-sugerencias', false);
    document.getElementById('btn-sugerencias').textContent = 'Generar sugerencias';
  }
}

async function iaReporte(){
  const btn = document.getElementById('btn-reporte');
  btn.dataset.label = 'Generar reporte';
  iaSetLoading('btn-reporte', true);
  try {
    const monthCards = iaGetMonthCards();
    const context = iaBuildContext(monthCards);
    const prompt = `Sos analista de contenidos de LinkedIn para Banco Macro Argentina. Generá un reporte ejecutivo mensual en español, estructurado y listo para compartir con dirección. El reporte debe incluir:

1. Resumen ejecutivo (2-3 oraciones)
2. Cobertura por pilar (qué pilares tienen presencia y cuáles están ausentes)
3. Distribución por perfil (Macro, Parma, Comité Directivo)
4. Estado de producción (cuántas piezas están publicadas, aprobadas, en curso)
5. Carga del equipo
6. Recomendaciones para el próximo mes (2-3 puntos concretos)

Usá un tono profesional. Formato claro con títulos y bullets donde corresponda.

Datos del calendario:
${context}`;
    const result = await callGemini(prompt);
    iaShowResult('result-reporte', 'body-reporte', result);
  } catch(e){
    iaShowResult('result-reporte', 'body-reporte', 'Error al conectar con la IA. Verificá tu conexión e intentá de nuevo.');
  } finally {
    iaSetLoading('btn-reporte', false);
    document.getElementById('btn-reporte').textContent = 'Generar reporte';
  }
}

function selectTone(btn){
  const wrap = btn.closest('.copy-ia-tone');
  wrap.querySelectorAll('.tone-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
}

async function generateCopy(cardId){
  const card = cards.find(c => String(c.id)===String(cardId));
  if(!card) return;

  const btn = document.getElementById('copy-ia-btn-'+cardId);
  const resultsEl = document.getElementById('copy-ia-results-'+cardId);
  const toneWrap = document.getElementById('tone-wrap-'+cardId);
  const activeTone = toneWrap?.querySelector('.tone-btn.active')?.textContent || 'Informativo';

  btn.disabled = true;
  btn.textContent = '✦ Generando...';
  resultsEl.classList.remove('show');
  resultsEl.innerHTML = '';

  const canales = card.canales.map(c => CANAL_LABEL[c]||c).join(', ');
  const formatos = card.formatos.map(f => FORMAT_LABEL[f]||f).join(', ');
  const pilar = PILAR_LABEL[card.pilar] || card.pilar;

  const prompt = `Sos redactor creativo para las cuentas de LinkedIn de Banco Macro Argentina. Escribí 3 opciones de copy para una publicación de LinkedIn con estas características:

- Perfil: ${canales}
- Formato: ${formatos}
- Pilar de contenido: ${pilar}
- Tono: ${activeTone}
${card.brief ? '- Brief: ' + card.brief : ''}
${card.title ? '- Título de la pieza: ' + card.title : ''}

Requisitos:
- Cada opción debe estar lista para publicar, sin placeholders
- Adaptá el largo y el estilo al formato (Feed: hasta 3000 caracteres con gancho en la primera línea; Artículo: extenso y estructurado con subtítulos; Encuesta: pregunta breve + hasta 4 opciones; Video/Carrusel: copy de acompañamiento breve)
- Tono profesional, propio de LinkedIn corporativo
- Terminá con hashtags apropiados para LinkedIn (#BancoMacro y relacionados)
- Separar cada opción con "---"
- No numeres las opciones ni agregues títulos, solo el copy listo`;

  try {
    const result = await callGemini(prompt);
    const options = result.split('---').map(o => o.trim()).filter(o => o.length > 10);
    
    resultsEl.innerHTML = options.map((opt, i) => 
      '<div class="copy-option">' +
        '<div class="copy-option-label">Opción ' + (i+1) + '</div>' +
        '<div>' + opt.replace(/\n/g, '<br>') + '</div>' +
        '<button class="copy-use-btn" onclick="useCopyOption(' + cardId + ', this)">Usar este copy</button>' +
      '</div>'
    ).join('');
    
    resultsEl.classList.add('show');
  } catch(e){
    resultsEl.innerHTML = '<div style="font-size:12px;color:var(--red-text);padding:8px">Error al conectar con la IA. Intentá de nuevo.</div>';
    resultsEl.classList.add('show');
  } finally {
    btn.disabled = false;
    btn.textContent = '✦ Generar opciones';
  }
}

function useCopyOption(cardId, btn){
  const optionText = btn.previousElementSibling.textContent;
  const textarea = document.getElementById('copy-textarea-'+cardId);
  if(textarea){
    textarea.value = optionText;
    updateCardField(cardId, 'copy', optionText);
    showToast('Copy aplicado a la card.', 'success');
    textarea.scrollIntoView({behavior:'smooth', block:'center'});
    textarea.focus();
  }
}


// ===================================================
// ALERTAS INTELIGENTES
// ===================================================
function toggleAlertBanner(){
  const body = document.getElementById('alert-banner-body');
  const toggle = document.getElementById('alert-banner-toggle');
  body.classList.toggle('open');
  toggle.classList.toggle('open', body.classList.contains('open'));
}

function runAlerts(){
  const banner = document.getElementById('alert-banner');
  const list = document.getElementById('alert-items-list');
  const countEl = document.getElementById('alert-count');
  const alerts = [];
  const now = new Date(); now.setHours(0,0,0,0);

  const vencidas = cards.filter(c => {
    const pub = new Date(c.pub+'T00:00:00');
    return pub < now && c.status !== 'publicado';
  });
  vencidas.forEach(c => {
    const pub = new Date(c.pub+'T00:00:00');
    const dias = Math.round((now - pub) / 86400000);
    alerts.push({
      color: 'red',
      text: `<strong>${c.title}</strong> venció hace ${dias} día${dias>1?'s':''} y todavía está en <em>${STATUS_LABEL[c.status]}</em>.`,
      action: () => openDetailModal(c.id),
      actionLabel: 'Ver card'
    });
  });

  const gapDays = [];
  for(let i=0; i<10; i++){
    const d = new Date(now); d.setDate(d.getDate()+i);
    if(d.getDay()===0 || d.getDay()===6) continue;
    const hasPub = cards.some(c => {
      const p = new Date(c.pub+'T00:00:00');
      return p.toDateString() === d.toDateString();
    });
    if(!hasPub) gapDays.push(d);
    if(gapDays.length >= 3) break;
  }
  if(gapDays.length > 0){
    const fechas = gapDays.map(d => d.toLocaleDateString('es-AR',{weekday:'short',day:'2-digit',month:'2-digit'})).join(', ');
    alerts.push({
      color: 'yellow',
      text: `<strong>Sin publicaciones</strong> en los próximos días hábiles: ${fechas}.`,
      action: () => switchView('calendar'),
      actionLabel: 'Ver calendario'
    });
  }

  const sinAsignar = cards.filter(c => c.status === 'briefing' && !c.persona);
  sinAsignar.forEach(c => {
    alerts.push({
      color: 'yellow',
      text: `<strong>${c.title}</strong> está en Briefing sin persona asignada.`,
      action: () => openDetailModal(c.id),
      actionLabel: 'Asignar'
    });
  });

  const cargaUmbral = 4;
  Object.keys(USERS).forEach(u => {
    const enCurso = cards.filter(c =>
      c.persona === u && ['briefing','producción','revisión'].includes(c.status)
    );
    if(enCurso.length > cargaUmbral){
      alerts.push({
        color: 'yellow',
        text: `<strong>${USERS[u].name}</strong> tiene ${enCurso.length} piezas en curso simultáneamente.`,
        action: () => { document.getElementById('f-persona').value = u; switchView('board'); applyFilters(); },
        actionLabel: 'Ver piezas'
      });
    }
  });

  const aprobSinFecha = cards.filter(c => {
    if(c.status !== 'aprobado') return false;
    const pub = new Date(c.pub+'T00:00:00');
    const diffDias = Math.round((pub - now) / 86400000);
    return diffDias > 14;
  });
  aprobSinFecha.forEach(c => {
    const pub = new Date(c.pub+'T00:00:00');
    const diff = Math.round((pub - now) / 86400000);
    alerts.push({
      color: 'blue',
      text: `<strong>${c.title}</strong> está aprobada pero su publicación es en ${diff} días. ¿Adelantamos?`,
      action: () => openDetailModal(c.id),
      actionLabel: 'Ver card'
    });
  });

  const endOfWeek = new Date(now); endOfWeek.setDate(endOfWeek.getDate()+7);
  const canalesActivos = new Set();
  cards.forEach(c => {
    const pub = new Date(c.pub+'T00:00:00');
    if(pub >= now && pub <= endOfWeek) c.canales.forEach(ch => canalesActivos.add(ch));
  });
  const canalesSinSemana = Object.keys(CANAL_LABEL).filter(k => !canalesActivos.has(k));
  if(canalesSinSemana.length > 0 && cards.length > 0){
    const nombres = canalesSinSemana.map(k => CANAL_LABEL[k]).join(', ');
    alerts.push({
      color: 'blue',
      text: `Sin publicaciones esta semana en: <strong>${nombres}</strong>.`,
      action: () => switchView('calendar'),
      actionLabel: 'Ver semana'
    });
  }

  countEl.textContent = alerts.length;
  if(alerts.length === 0){
    banner.classList.remove('show');
    return;
  }
  banner.classList.add('show');
  list.innerHTML = alerts.map(a =>
    '<div class="alert-item">' +
      '<div class="alert-dot ' + a.color + '"></div>' +
      '<div class="alert-text">' + a.text + '</div>' +
      (a.action ? '<button class="alert-action" id="alert-action-' + alerts.indexOf(a) + '">' + a.actionLabel + '</button>' : '') +
    '</div>'
  ).join('');

  alerts.forEach((a, i) => {
    const btn = document.getElementById('alert-action-' + i);
    if(btn && a.action) btn.addEventListener('click', a.action);
  });
}

async function iaAlertas(){
  const btn = document.getElementById('alert-ia-btn');
  const resultEl = document.getElementById('alert-ia-result');
  btn.disabled = true;
  btn.textContent = '✦ Analizando...';
  resultEl.classList.remove('show');

  const now = new Date(); now.setHours(0,0,0,0);
  const vencidas = cards.filter(c => new Date(c.pub+'T00:00:00') < now && c.status !== 'publicado');
  const enCurso = cards.filter(c => ['briefing','producción','revisión'].includes(c.status));
  const proxSemana = cards.filter(c => {
    const p = new Date(c.pub+'T00:00:00');
    const diff = Math.round((p - now)/86400000);
    return diff >= 0 && diff <= 7;
  });

  const cargaPersonas = Object.entries(USERS).map(([k,u]) => {
    const n = cards.filter(c => c.persona===k && ['briefing','producción','revisión'].includes(c.status)).length;
    return `${u.name}: ${n} piezas en curso`;
  }).join(', ');

  const prompt = `Sos coordinador de contenidos de LinkedIn para Banco Macro Argentina. Analizá la siguiente situación del equipo y dá recomendaciones concretas y accionables en español. Sé directo y específico. Máximo 200 palabras.

Situación actual:
- Piezas vencidas sin publicar: ${vencidas.length} (${vencidas.map(c=>c.title).slice(0,3).join(', ')}${vencidas.length>3?'...':''})
- Piezas en producción esta semana: ${proxSemana.length}
- Total en curso: ${enCurso.length}
- Carga por persona: ${cargaPersonas}

Indicá: qué atender primero, cómo redistribuir si hay sobrecarga, y qué riesgo tiene el calendario actual.`;

  try {
    const result = await callGemini(prompt);
    resultEl.textContent = result;
    resultEl.classList.add('show');
  } catch(e){
    resultEl.textContent = 'Error al conectar con la IA.';
    resultEl.classList.add('show');
  } finally {
    btn.disabled = false;
    btn.textContent = '✦ Analizar con IA y sugerir acciones';
  }
}


// ===================================================
// EFEMÉRIDES
// ===================================================
const EFEMERIDES = [
  // FERIADOS / BRANDING NACIONAL
  {m:5,d:1,  nombre:"Día del Trabajador",                        tipo:"feriado",       pilar:"branding"},
  {m:5,d:25, nombre:"Revolución de Mayo",                        tipo:"feriado",       pilar:"branding"},
  {m:6,d:20, nombre:"Paso a la Inmortalidad del Gral. Belgrano", tipo:"feriado",       pilar:"branding"},
  {m:7,d:9,  nombre:"Día de la Independencia",                   tipo:"feriado",       pilar:"branding"},
  {m:8,d:17, nombre:"Paso a la Inmortalidad del Gral. San Martín",tipo:"feriado",      pilar:"branding"},
  {m:11,d:6, nombre:"Día del Bancario",                          tipo:"feriado",       pilar:"branding"},
  {m:11,d:20,nombre:"Día de la Soberanía Nacional",              tipo:"feriado",       pilar:"branding"},
  {m:12,d:8, nombre:"Inmaculada Concepción",                     tipo:"feriado",       pilar:"branding"},
  {m:12,d:25,nombre:"Navidad",                                   tipo:"feriado",       pilar:"branding"},
  {m:12,d:31,nombre:"Fin de Año",                                tipo:"branding",      pilar:"branding"},
  // INCLUSIÓN / DEI
  {m:6,d:14, nombre:"Día del Donante de Sangre",                 tipo:"dei",           pilar:"cultura"},
  {m:6,d:29, nombre:"Día Internacional del Orgullo LGBT",        tipo:"dei",           pilar:"cultura"},
  {m:7,d:26, nombre:"Día de los Abuelos",                        tipo:"dei",           pilar:"cultura"},
  {m:10,d:1, nombre:"Día de las Personas Mayores",               tipo:"dei",           pilar:"cultura"},
  {m:10,d:12,nombre:"Día de la Diversidad Cultural",             tipo:"dei",           pilar:"cultura"},
  {m:10,d:15,nombre:"Día de la Mujer Rural",                     tipo:"dei",           pilar:"cultura"},
  {m:11,d:1, nombre:"Marcha del Orgullo",                        tipo:"dei",           pilar:"cultura"},
  {m:11,d:19,nombre:"Día de la Mujer Emprendedora",              tipo:"dei",           pilar:"cultura"},
  {m:12,d:3, nombre:"Día Intl. de las Personas con Discapacidad",tipo:"dei",           pilar:"cultura"},
  // BRANDING EMOCIONAL / INDIVIDUOS
  {m:2,d:14, nombre:"San Valentín",                              tipo:"branding",      pilar:"branding"},
  {m:6,d:15, nombre:"Día de la Paternidad",                      tipo:"branding",      pilar:"branding"},
  {m:7,d:20, nombre:"Día del Amigo",                             tipo:"branding",      pilar:"branding"},
  {m:8,d:10, nombre:"Día de la Niñez",                           tipo:"branding",      pilar:"branding"},
  {m:9,d:11, nombre:"Día del Cliente",                           tipo:"branding",      pilar:"branding"},
  {m:10,d:19,nombre:"Día de la Madre",                           tipo:"branding",      pilar:"branding"},
  {m:10,d:31,nombre:"Día Mundial del Ahorro",                    tipo:"branding",      pilar:"branding"},
  {m:11,d:11,nombre:"Día del Deportista Argentino",              tipo:"deporte",       pilar:"branding"},
  // EMPRESAS / EMPLEO
  {m:4,d:16, nombre:"Día del Emprendedor",                       tipo:"negocios",      pilar:"marca_emp"},
  {m:6,d:27, nombre:"Día de las PyMEs",                          tipo:"negocios",      pilar:"actualidad"},
  {m:9,d:20, nombre:"Día del Jubilado",                          tipo:"negocios",      pilar:"actualidad"},
  {m:10,d:7, nombre:"Día Mundial del Inversionista",             tipo:"negocios",      pilar:"actualidad"},
  // MEDIOAMBIENTE / RSE
  {m:7,d:3,  nombre:"Día Libre de Bolsas Plásticas",             tipo:"medioambiente", pilar:"cultura"},
  {m:8,d:16, nombre:"Día de la Capa de Ozono",                   tipo:"medioambiente", pilar:"cultura"},
  {m:9,d:21, nombre:"Semana de la Movilidad Sustentable",        tipo:"medioambiente", pilar:"cultura"},
  {m:9,d:22, nombre:"Día Mundial sin Automóvil",                 tipo:"medioambiente", pilar:"cultura"},
  {m:9,d:27, nombre:"Día de la Conciencia Ambiental",            tipo:"medioambiente", pilar:"cultura"},
  {m:10,d:24,nombre:"Día Intl. contra el Cambio Climático",      tipo:"medioambiente", pilar:"cultura"},
  {m:12,d:5, nombre:"Día Mundial del Suelo",                     tipo:"medioambiente", pilar:"cultura"},
  // REGIONAL NOA/NEA
  {m:6,d:17, nombre:"Paso a la Inmortalidad de Güemes (Salta)",  tipo:"regional",      pilar:"branding"},
  {m:8,d:23, nombre:"Éxodo Jujeño (Jujuy)",                      tipo:"regional",      pilar:"branding"},
  {m:11,d:30,nombre:"Día de la Bandera de Misiones",             tipo:"regional",      pilar:"branding"},
  // VARIABLES (tercer domingo)
  {m:6,d:-1, nombre:"Día del Padre (3er domingo de junio)",       tipo:"branding",      pilar:"branding", variable:true},
  {m:8,d:-1, nombre:"Día del Niño (3er domingo de agosto)",       tipo:"branding",      pilar:"branding", variable:true},
  {m:10,d:-1,nombre:"Día de la Madre (3er domingo de octubre)",   tipo:"branding",      pilar:"branding", variable:true},
];

// Colors per tipo
const EFEM_COLOR = {
  feriado:      {bg:'#FFEBEE',border:'#EF9A9A',text:'#B71C1C',dot:'#E53935'},
  dei:          {bg:'#F3E5F5',border:'#CE93D8',text:'#6A1B9A',dot:'#8E24AA'},
  branding:     {bg:'#E3F2FD',border:'#90CAF9',text:'#1565C0',dot:'#1E88E5'},
  deporte:      {bg:'#E8F5E9',border:'#A5D6A7',text:'#1B5E20',dot:'#43A047'},
  negocios:     {bg:'#E0F2F1',border:'#80CBC4',text:'#004D40',dot:'#00897B'},
  medioambiente:{bg:'#E0F7FA',border:'#80DEEA',text:'#006064',dot:'#00ACC1'},
  regional:     {bg:'#FFF3E0',border:'#FFCC80',text:'#E65100',dot:'#FB8C00'},
};

function getEfemForDay(month, day, year){
  const fixed = EFEMERIDES.filter(e => !e.variable && e.m === month && e.d === day);
  const variable = EFEMERIDES.filter(e => e.variable && e.m === month);
  const result = [...fixed];
  variable.forEach(e => {
    let sundays = 0;
    for(let d=1; d<=31; d++){
      const dt = new Date(year, month-1, d);
      if(dt.getMonth() !== month-1) break;
      if(dt.getDay() === 0){
        sundays++;
        if(sundays === 3){
          if(d === day) result.push(e);
          break;
        }
      }
    }
  });
  return result;
}

function efemDotHtml(tipo){
  const c = EFEM_COLOR[tipo] || EFEM_COLOR.branding;
  return '<span style="display:inline-block;width:6px;height:6px;border-radius:50%;background:'+c.dot+';flex-shrink:0;margin-top:4px"></span>';
}

function toggleCol(btn){
  const col=btn.closest('.col');
  const isMin=col.classList.toggle('minimized');
  btn.textContent=isMin?'▸':'▾';
  btn.title=isMin?'Expandir columna':'Minimizar columna';
}

function getArchived(){
  const now=new Date();now.setHours(0,0,0,0);
  const thisMonth=now.getFullYear()*100+now.getMonth();
  return cards.filter(c=>{
    if(c.status!=='publicado') return false;
    const pub=new Date(c.pub+'T00:00:00');
    const cardMonth=pub.getFullYear()*100+pub.getMonth();
    return cardMonth<thisMonth;
  }).sort((a,b)=>new Date(b.pub)-new Date(a.pub));
}

function renderArchivo(){
  const body=document.getElementById('archivo-body');
  if(!body)return;
  const archived=getArchived();
  if(!archived.length){
    body.innerHTML='<div style="padding:40px;text-align:center;color:var(--app-text-3);font-size:14px">No hay piezas archivadas</div>';
    return;
  }
  const byMonth={};
  archived.forEach(c=>{
    const pub=new Date(c.pub+'T00:00:00');
    const key=MONTHS[pub.getMonth()]+' '+pub.getFullYear();
    if(!byMonth[key]) byMonth[key]=[];
    byMonth[key].push(c);
  });
  body.innerHTML=Object.entries(byMonth).map(([month,mCards])=>
    '<div class="archivo-month">'+
      '<div class="archivo-month-header" onclick="toggleArchivoMonth(this)">'+
        '<span>'+month+'</span>'+
        '<span class="archivo-month-count">'+mCards.length+' piezas</span>'+
        '<span class="archivo-toggle">▾</span>'+
      '</div>'+
      '<div class="archivo-month-cards">'+
        mCards.map(c=>
          '<div class="archivo-card" onclick="openDetailModal(\''+ c.id +'\')">'+
            '<div class="archivo-card-title">'+c.title+'</div>'+
            '<div class="archivo-card-meta">'+
              c.canales.map(x=>'<span class="tag tag-'+x+'" style="font-size:9px">'+CANAL_LABEL[x]+'</span>').join('')+
              '<span class="tag tag-'+c.pilar+'" style="font-size:9px">'+(PILAR_LABEL[c.pilar]||c.pilar)+'</span>'+
              '<span style="font-size:10px;color:var(--app-text-3)">'+fmtDate(new Date(c.pub+'T00:00:00'))+'</span>'+
            '</div>'+
          '</div>'
        ).join('')+
      '</div>'+
    '</div>'
  ).join('');
}

function toggleArchivoMonth(header){
  const el=header.nextElementSibling;
  const toggle=header.querySelector('.archivo-toggle');
  const open=el.classList.toggle('open');
  toggle.style.transform=open?'rotate(180deg)':'';
}


// ===================================================
// SISTEMA DE POPUPS
// ===================================================
let popupListener = null;

function fbPopups(){ return db.collection('popups'); }

function showPopup(data){
  if(currentUser?.admin && data.type === 'admin_msg') return;
  const overlay  = document.getElementById('popup-overlay');
  const icon     = document.getElementById('popup-icon');
  const title    = document.getElementById('popup-title');
  const msg      = document.getElementById('popup-msg');
  const sub      = document.getElementById('popup-sub');
  const link     = document.getElementById('popup-link');
  const actions  = document.getElementById('popup-actions');
  actions.style.display = 'none';
  actions.innerHTML = '';
  if(data.type === 'admin_msg'){
    icon.textContent  = '💬';
    title.textContent = 'Mensaje de Juan';
    msg.textContent   = data.message;
    sub.textContent   = '';
    link.style.display = 'none';
  } else if(data.type === 'ready_to_publish'){
    icon.textContent  = '🚀';
    title.textContent = '¡Lista para publicar!';
    msg.textContent   = data.cardTitle;
    sub.textContent   = 'Hoy es el día de publicación — está aprobada y tiene el material listo.';
    if(data.driveLink){ link.style.display='inline-flex'; link.href=data.driveLink; }
    else { link.style.display='none'; }
  }
  overlay.classList.add('open');
}

function closePopup(){
  document.getElementById('popup-overlay').classList.remove('open');
}

function startPopupListener(){
  if(!currentUser) return;
  if(popupListener) popupListener();
  const seenKey = 'linkedin_seen_popups_' + currentUser.username;
  const seen = new Set(JSON.parse(localStorage.getItem(seenKey)||'[]'));
  popupListener = fbPopups()
    .where('targetUser','==', currentUser.username)
    .where('shown','==', false)
    .onSnapshot(snap => {
      snap.docs.forEach(doc => {
        if(seen.has(doc.id)) return;
        seen.add(doc.id);
        localStorage.setItem(seenKey, JSON.stringify([...seen]));
        showPopup(doc.data());
        fbPopups().doc(doc.id).update({shown: true}).catch(()=>{});
      });
    });
}

async function sendAdminPopup(targetUser, message){
  if(!currentUser?.admin){ showToast('Solo el administrador puede enviar mensajes.',''); return; }
  await fbPopups().add({
    type: 'admin_msg', targetUser, message,
    from: currentUser.name, shown: false, ts: new Date().toISOString()
  });
  showToast('Mensaje enviado a ' + (USERS[targetUser]?.name||targetUser) + '.', 'success');
}

function checkReadyToPublish(){
  if(!currentUser) return;
  const todayD = new Date(); todayD.setHours(0,0,0,0);
  const readyCards = cards.filter(c => {
    if(c.status !== 'aprobado') return false;
    if(!c.link) return false;
    const pub = new Date(c.pub+'T00:00:00');
    return pub.toDateString() === todayD.toDateString();
  });
  readyCards.forEach(c => {
    const targets = Array.isArray(c.personas)&&c.personas.length ? c.personas : (c.persona ? [c.persona] : []);
    for(const tu of targets){
      if(tu === currentUser.username){
        const todayKey = todayD.toISOString().split('T')[0];
        const sentKey = 'linkedin_pub_notif_'+c.id+'_'+todayKey;
        if(localStorage.getItem(sentKey)) continue;
        localStorage.setItem(sentKey, '1');
        showPopup({type:'ready_to_publish', cardTitle:c.title, driveLink:c.link});
      }
    }
  });
}

function renderAdminPopupPanel(){
  return '<div class="admin-popup-section">'+
    '<div class="admin-add-label" style="margin-bottom:8px">✉ Enviar mensaje popup</div>'+
    '<select id="popup-target" class="admin-add-input" style="grid-column:1/-1;width:100%;margin-bottom:6px">'+
      Object.entries(USERS).filter(([k,u])=>!u.admin).map(([k,u])=>'<option value="'+k+'">'+u.name+'</option>').join('')+
    '</select>'+
    '<textarea id="popup-message" class="admin-add-input" style="grid-column:1/-1;width:100%;min-height:70px;resize:vertical" placeholder="Escribí el mensaje..."></textarea>'+
    '<button class="admin-add-btn" style="grid-column:1/-1;margin-top:4px" onclick="sendAdminPopup(document.getElementById(&quot;popup-target&quot;).value, document.getElementById(&quot;popup-message&quot;).value.trim())">Enviar mensaje</button>'+
  '</div>';
}

// ===================================================
// REPOSTEOS
// ===================================================
function toggleReprogramado(id){
  const card = cards.find(c => String(c.id)===String(id));
  if(!card) return;
  card.reprogramado = !card.reprogramado;
  if(card.reprogramado){
    if(!card.fechaOriginal) card.fechaOriginal = card.pub;
  } else {
    card.fechaOriginal = '';
  }
  saveCard(card);
  openDetailModal(id);
  renderBoard();
  showToast(card.reprogramado ? 'Pieza marcada como reprogramada. Cambiá la fecha de publicación.' : 'Marca de reprogramada removida.', 'info');
}

async function createRepost(originalId){
  const original = cards.find(c => String(c.id) === String(originalId));
  if(!original) return;
  const fechaInput = prompt('¿Fecha de reposteo? (YYYY-MM-DD)', new Date().toISOString().split('T')[0]);
  if(!fechaInput) return;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(fechaInput)){
    showToast('Formato de fecha inválido. Usá YYYY-MM-DD',''); return;
  }
  const repostId = Date.now();
  const repost = {
    ...Object.fromEntries(Object.entries(original).filter(([k])=>k!=='id')),
    id: repostId,
    title: original.title + ' — Reposteo',
    pub: fechaInput, boceto: fechaInput,
    status: 'aprobado',
    isRepost: true, originalId: String(originalId),
    comentarios: [],
  };
  cards.push(repost);
  await saveCard(repost);
  document.getElementById('modal-detail').classList.remove('open');
  showToast('Reposteo creado para el ' + fechaInput, 'success');
  renderBoard();
  if(currentView === 'calendar') renderCalendar();
}


const CANAL_ICON = {
  macro:  '<span style="font-size:8px;font-weight:800;flex-shrink:0;line-height:1">M</span>',
  parma:  '<span style="font-size:8px;font-weight:800;flex-shrink:0;line-height:1">P</span>',
  comite: '<span style="font-size:7px;font-weight:800;letter-spacing:-0.5px;flex-shrink:0;line-height:1">CD</span>',
  multi: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="flex-shrink:0"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>'
};

// -- INIT ----------------------------------------------
initFirebase();
