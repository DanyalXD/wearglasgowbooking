import { firebaseConfig } from "../../firebase-config.js";

const FIREBASE_VERSION = "11.2.0";
const FIREBASE_BASE = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}`;
const ACCOUNT_ADMIN_ENABLED = false;
const DEFAULT_ROOMS = [
  { id:"daylight", name:"Daylight Studio", color:"#d57942", softColor:"#faeadf", capacity:10, size:"850 sq ft", description:"Warm natural light, seamless backdrop and a relaxed shooting space." },
  { id:"cyclorama", name:"The Cyclorama", color:"#4f83a6", softColor:"#e4eff5", capacity:18, size:"1,200 sq ft", description:"Large infinity cove for fashion, product and video productions." },
  { id:"podcast", name:"Podcast Suite", color:"#8564a1", softColor:"#eee7f3", capacity:6, size:"380 sq ft", description:"Sound-treated suite with a flexible conversational setup." }
];
const state = { user:null, rooms:DEFAULT_ROOMS, bookings:[], weekStart:startOfWeek(new Date()), mode:"week", isAdmin:false, firebaseReady:false };
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const refs = {
  grid:$("#calendarGrid"), loading:$("#calendarLoading"), dateRange:$("#dateRange"), weekLabel:$("#weekLabel"),
  roomFilter:$("#roomFilter"), legend:$("#roomLegend"), bookingList:$("#bookingList"), roomCards:$("#roomCards"),
  bookingModal:$("#bookingModal"), authModal:$("#authModal"), bookingForm:$("#bookingForm"), authForm:$("#authForm")
};
let api = {};
let authApi = null;

function startOfWeek(date){ const d=new Date(date); d.setHours(0,0,0,0); const day=(d.getDay()+6)%7; d.setDate(d.getDate()-day); return d; }
function addDays(date,n){ const d=new Date(date); d.setDate(d.getDate()+n); return d; }
function localDate(date){ return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`; }
function formatTime(date){ return new Intl.DateTimeFormat("en-GB",{hour:"2-digit",minute:"2-digit",hour12:false}).format(date); }
function escapeHTML(value=""){ const el=document.createElement("div"); el.textContent=value; return el.innerHTML; }
function roomById(id){ return state.rooms.find(room=>room.id===id) || DEFAULT_ROOMS[0]; }
function initials(name="Guest"){ return name.split(/\s+/).slice(0,2).map(part=>part[0]).join("").toUpperCase(); }
function configured(){ return firebaseConfig.apiKey && !firebaseConfig.apiKey.startsWith("YOUR_"); }
function showError(target,message){ target.textContent=message; target.classList.toggle("hidden",!message); }
function toast(message,type="success"){ const item=document.createElement("div"); item.className=`toast ${type}`; item.textContent=message; $("#toastContainer").append(item); setTimeout(()=>item.remove(),3500); }
function firebaseMessage(error){ const code=error?.code || ""; const messages={"auth/invalid-credential":"That email or password is incorrect.","auth/email-already-in-use":"An account already uses that email.","auth/weak-password":"Choose a password with at least 6 characters.","auth/popup-closed-by-user":"The sign-in window was closed.","permission-denied":"You do not have permission to do that."}; return messages[code] || error?.message?.replace(/^Firebase:\s*/i,"") || "Something went wrong. Please try again."; }

async function initFirebase(){
  if(!configured()){
    refs.loading.classList.add("hidden");
    renderAll();
    console.info("Add your Firebase web configuration to firebase-config.js to enable sign-in and live bookings.");
    return;
  }
  try{
    const [appModule,authModule,storeModule]=await Promise.all([import(`${FIREBASE_BASE}/firebase-app.js`),import(`${FIREBASE_BASE}/firebase-auth.js`),import(`${FIREBASE_BASE}/firebase-firestore.js`)]);
    const app=appModule.initializeApp(firebaseConfig);
    authApi=authModule;
    api={...storeModule,auth:authModule.getAuth(app),db:storeModule.getFirestore(app)};
    state.firebaseReady=true;
    authApi.onAuthStateChanged(api.auth,async user=>{
      state.user=user;
      state.isAdmin=false;
      updateUser();
      renderRooms();
      if(!user){
        loadBookings();
        renderMyBookings();
        return;
      }
      loadBookings();
      try{
        const [token,adminDoc]=await Promise.all([
          authApi.getIdTokenResult(user),
          api.getDoc(api.doc(api.db,"admins",user.uid))
        ]);
        state.isAdmin=token.claims.admin===true||adminDoc.exists();
      }catch(error){
        console.warn("Admin status could not be checked",error);
        state.isAdmin=false;
      }
      updateUser();
      renderRooms();
    });
    await loadRooms();
    await loadBookings();
  }catch(error){ console.error(error); toast("Firebase could not connect. Check your configuration.","error"); }
  finally{ refs.loading.classList.add("hidden"); renderAll(); }
}

async function loadRooms(){
  const snap=await api.getDocs(api.collection(api.db,"rooms"));
  if(!snap.empty){ const allCustom=snap.docs.map(doc=>({id:doc.id,...doc.data()})); const customIds=new Set(allCustom.map(room=>room.id)); const custom=allCustom.filter(room=>room.active!==false); state.rooms=[...DEFAULT_ROOMS.filter(room=>!customIds.has(room.id)),...custom]; }
  populateRooms();
}
async function loadBookings(){
  if(!state.firebaseReady) return;
  refs.loading.classList.remove("hidden");
  try{
    const from=state.mode==="day"?localDate(state.weekStart):localDate(state.weekStart);
    const to=localDate(addDays(state.weekStart,state.mode==="day"?1:7));
    const q=api.query(api.collection(api.db,"bookings"),api.where("date",">=",from),api.where("date","<",to),api.orderBy("date"));
    const snap=await api.getDocs(q);
    state.bookings=snap.docs.map(doc=>({id:doc.id,...doc.data(),startAt:doc.data().startAt?.toDate?.()||new Date(doc.data().startAt),endAt:doc.data().endAt?.toDate?.()||new Date(doc.data().endAt)}));
    renderCalendar(); renderMyBookings(); renderApprovals();
  }catch(error){ console.error(error); toast(firebaseMessage(error),"error"); }
  finally{ refs.loading.classList.add("hidden"); }
}

function populateRooms(){
  const current=refs.roomFilter.value;
  refs.roomFilter.innerHTML='<option value="all">All rooms</option>'+state.rooms.map(room=>`<option value="${room.id}">${escapeHTML(room.name)}</option>`).join("");
  refs.roomFilter.value=state.rooms.some(room=>room.id===current)?current:"all";
  $("#bookingRoom").innerHTML=state.rooms.map(room=>`<option value="${room.id}">${escapeHTML(room.name)} · up to ${room.capacity}</option>`).join("");
  refs.legend.innerHTML=state.rooms.map(room=>`<span class="legend-item"><i class="legend-dot" style="background:${room.color}"></i>${escapeHTML(room.name)}</span>`).join("");
  renderRooms();
}
function renderAll(){ populateRooms(); updateDates(); renderCalendar(); renderMyBookings(); updateUser(); }
function updateDates(){
  const end=addDays(state.weekStart,state.mode==="day"?0:6), opts={day:"numeric",month:"short"};
  refs.dateRange.textContent=state.mode==="day"?new Intl.DateTimeFormat("en-GB",{weekday:"long",day:"numeric",month:"long"}).format(state.weekStart):`${new Intl.DateTimeFormat("en-GB",opts).format(state.weekStart)} – ${new Intl.DateTimeFormat("en-GB",{...opts,year:"numeric"}).format(end)}`;
  refs.weekLabel.textContent=state.mode==="day"?"Day view":`Week ${weekNumber(state.weekStart)}`;
}
function weekNumber(date){ const d=new Date(Date.UTC(date.getFullYear(),date.getMonth(),date.getDate())); d.setUTCDate(d.getUTCDate()+4-(d.getUTCDay()||7)); return Math.ceil((((d-new Date(Date.UTC(d.getUTCFullYear(),0,1)))/86400000)+1)/7); }
function renderCalendar(){
  const days=state.mode==="day"?1:7, today=localDate(new Date()), filter=refs.roomFilter.value;
  refs.grid.style.setProperty("--columns",days); refs.grid.classList.toggle("day-mode",days===1); refs.grid.innerHTML='<div class="time-head"></div>';
  for(let day=0;day<days;day++){ const date=addDays(state.weekStart,day); refs.grid.insertAdjacentHTML("beforeend",`<div class="calendar-head ${localDate(date)===today?"today":""}" style="grid-column:${day+2};grid-row:1"><span>${new Intl.DateTimeFormat("en-GB",{weekday:"short"}).format(date)}</span><strong>${date.getDate()}</strong></div>`); }
  for(let slot=0;slot<30;slot++){
    const hour=7+Math.floor(slot/2), minute=slot%2?30:0, row=slot+2;
    refs.grid.insertAdjacentHTML("beforeend",`<div class="time-label" style="grid-column:1;grid-row:${row}">${minute===0?String(hour).padStart(2,"0")+":00":""}</div>`);
    for(let day=0;day<days;day++) refs.grid.insertAdjacentHTML("beforeend",`<div class="grid-cell ${minute?"half":""}" data-date="${localDate(addDays(state.weekStart,day))}" data-time="${String(hour).padStart(2,"0")}:${String(minute).padStart(2,"0")}" style="grid-column:${day+2};grid-row:${row}"></div>`);
  }
  state.bookings.filter(b=>{ const status=b.status||"approved"; const canSee=status==="approved"||(!state.user?false:state.isAdmin||b.userId===state.user.uid); return status!=="rejected"&&canSee&&(filter==="all"||b.roomId===filter); }).forEach(booking=>{
    const day=Math.round((new Date(`${booking.date}T00:00:00`)-state.weekStart)/86400000); if(day<0||day>=days)return;
    const start=booking.startAt, end=booking.endAt, startSlot=((start.getHours()-7)*2)+(start.getMinutes()/30), span=Math.max(1,(end-start)/1800000);
    const room=roomById(booking.roomId), status=booking.status||"approved", block=document.createElement("div"); block.className=`booking-block ${status}`;
    block.style.cssText=`grid-column:${day+2};grid-row:${startSlot+2}/span ${span};color:${room.color};background:${room.softColor}`;
    block.innerHTML=`<strong>${escapeHTML(booking.title)}</strong><small>${formatTime(start)} · ${escapeHTML(room.name)}${status==="pending"?" · Pending approval":""}</small>`; block.addEventListener("click",()=>openBooking(booking)); refs.grid.append(block);
  });
  if(today>=localDate(state.weekStart)&&today<=localDate(addDays(state.weekStart,days-1))){ const now=new Date(), slot=((now.getHours()-7)*2)+(now.getMinutes()/30); if(slot>=0&&slot<=30){ const day=Math.round((new Date(`${today}T00:00:00`)-state.weekStart)/86400000); const line=document.createElement("div");line.className="current-line";line.style.cssText=`grid-column:${day+2};grid-row:${Math.floor(slot)+2};transform:translateY(${(slot%1)*36}px)`;refs.grid.append(line); } }
  $$(".grid-cell").forEach(cell=>cell.addEventListener("dblclick",()=>openBooking(null,cell.dataset)));
}

function renderMyBookings(){
  if(!state.user){ refs.bookingList.innerHTML=emptyState("♙","Sign in to see your bookings","Your upcoming reservations will appear here.","Sign in"); refs.bookingList.querySelector("button")?.addEventListener("click",openAuth); return; }
  const mine=state.bookings.filter(b=>b.userId===state.user.uid).sort((a,b)=>a.startAt-b.startAt);
  if(!mine.length){ refs.bookingList.innerHTML=emptyState("◫","No bookings this week","Choose a time in the calendar to reserve a room.","New booking"); refs.bookingList.querySelector("button")?.addEventListener("click",()=>openBooking()); return; }
  refs.bookingList.innerHTML=mine.map(b=>{const room=roomById(b.roomId),status=b.status||"approved";return `<article class="booking-row" data-id="${b.id}"><div class="booking-date"><span>${new Intl.DateTimeFormat("en-GB",{month:"short"}).format(b.startAt)}</span><strong>${b.startAt.getDate()}</strong></div><div class="booking-info"><strong>${escapeHTML(b.title)}</strong><p>${formatTime(b.startAt)}–${formatTime(b.endAt)} · ${b.guests||1} guest${b.guests===1?"":"s"}</p></div><span class="status-pill ${status}">${status}</span><span class="room-pill" style="color:${room.color};background:${room.softColor}">${escapeHTML(room.name)}</span><button class="icon-button">Edit</button></article>`}).join("");
  $$(".booking-row").forEach(row=>row.querySelector("button").addEventListener("click",()=>openBooking(mine.find(b=>b.id===row.dataset.id))));
}
function renderApprovals(){
  const section=$("#approvalSection"), list=$("#approvalList");
  section.classList.toggle("hidden",!state.isAdmin);
  if(!state.isAdmin) return;
  const pending=state.bookings.filter(b=>b.status==="pending").sort((a,b)=>a.startAt-b.startAt);
  if(!pending.length){ list.innerHTML='<div class="empty-state small"><h3>Nothing waiting</h3><p>New booking requests will appear here.</p></div>'; return; }
  list.innerHTML=pending.map(b=>{ const room=roomById(b.roomId); return `<article class="booking-row"><div class="booking-date"><span>${new Intl.DateTimeFormat("en-GB",{month:"short"}).format(b.startAt)}</span><strong>${b.startAt.getDate()}</strong></div><div class="booking-info"><strong>${escapeHTML(b.title)}</strong><p>${escapeHTML(b.userName||"Member")} · ${formatTime(b.startAt)}–${formatTime(b.endAt)} · ${escapeHTML(room.name)}</p></div><div class="approval-actions"><button class="danger-button" data-reject-booking="${b.id}">Reject</button><button class="primary-button" data-approve-booking="${b.id}">Approve</button></div></article>`; }).join("");
  $$('[data-approve-booking]').forEach(btn=>btn.addEventListener("click",()=>reviewBooking(btn.dataset.approveBooking,"approved")));
  $$('[data-reject-booking]').forEach(btn=>btn.addEventListener("click",()=>reviewBooking(btn.dataset.rejectBooking,"rejected")));
}
async function reviewBooking(id,status){
  if(!state.isAdmin) return;
  const buttons=$$(`[data-approve-booking="${id}"],[data-reject-booking="${id}"]`);
  buttons.forEach(button=>button.disabled=true);
  try{
    await api.updateDoc(api.doc(api.db,"bookings",id),{status,reviewedBy:state.user.uid,reviewedAt:api.serverTimestamp(),updatedAt:api.serverTimestamp()});
    toast(status==="approved"?"Booking approved.":"Booking rejected.");
    await loadBookings();
  }catch(error){
    toast(firebaseMessage(error),"error");
    buttons.forEach(button=>button.disabled=false);
  }
}
function emptyState(icon,title,text,button){ return `<div class="empty-state"><span>${icon}</span><h3>${title}</h3><p>${text}</p><button class="primary-button">${button}</button></div>`; }
function renderRooms(){
  refs.roomCards.innerHTML=state.rooms.map(room=>`<article class="room-card" style="--room-color:${room.color};--room-soft:${room.softColor}"><div class="room-visual"><div class="room-shape"></div><span class="room-monogram">${escapeHTML(room.name.split(" ").map(x=>x[0]).join("").slice(0,2))}</span></div><div class="room-card-body"><h3>${escapeHTML(room.name)}</h3><p>${escapeHTML(room.description||"A flexible studio space for your next production.")}</p><div class="room-meta"><span>Up to ${room.capacity}</span><span>${escapeHTML(room.size||"Flexible")}</span></div><div class="room-card-actions"><button class="primary-button" data-room="${room.id}">Book this room</button>${state.isAdmin?`<button class="secondary-button" data-edit-room="${room.id}">Edit</button>`:""}</div></div></article>`).join("");
  $$('[data-room]').forEach(btn=>btn.addEventListener("click",()=>openBooking(null,null,btn.dataset.room)));
  $$('[data-edit-room]').forEach(btn=>btn.addEventListener("click",()=>openRoomEditor(roomById(btn.dataset.editRoom))));
}
function updateUser(){ const user=state.user; renderApprovals(); $("#accountsNav").classList.toggle("hidden",!ACCOUNT_ADMIN_ENABLED||!state.isAdmin); $("#newRoomButton").classList.toggle("hidden",!state.isAdmin); if((!ACCOUNT_ADMIN_ENABLED||!state.isAdmin) && !$("#accountsView").classList.contains("hidden")) changeView("calendar"); $("#userName").textContent=user?.displayName||user?.email?.split("@")[0]||"Guest"; $("#userEmail").textContent=user?.email||"Sign in to book"; $("#userAvatar").textContent=initials(user?.displayName||user?.email||"Guest"); $("#signInMenu").classList.toggle("hidden",!!user); $("#signOutMenu").classList.toggle("hidden",!user); }

function openBooking(booking=null,slot=null,roomId=null){
  if(!state.user){ openAuth(); return; }
  const form=refs.bookingForm; form.reset(); showError($("#bookingError"),""); $("#bookingId").value=booking?.id||""; $("#modalTitle").textContent=booking?"Edit booking":"Book a studio"; $("#saveBooking").textContent=booking?"Save changes":"Confirm booking"; $("#deleteBooking").classList.toggle("hidden",!booking);
  const date=slot?.date||booking?.date||localDate(new Date()); const start=slot?.time|| (booking?`${String(booking.startAt.getHours()).padStart(2,"0")}:${String(booking.startAt.getMinutes()).padStart(2,"0")}`:"09:00");
  $("#bookingTitle").value=booking?.title||""; $("#bookingRoom").value=roomId||booking?.roomId||state.rooms[0]?.id; $("#bookingDate").value=date; $("#bookingGuests").value=booking?.guests||1; $("#bookingStart").value=start; $("#bookingEnd").value=booking?`${String(booking.endAt.getHours()).padStart(2,"0")}:${String(booking.endAt.getMinutes()).padStart(2,"0")}`:incrementTime(start,60); $("#bookingNotes").value=booking?.notes||"";
  refs.bookingModal.classList.remove("hidden"); setTimeout(()=>$("#bookingTitle").focus(),50);
}
function incrementTime(time,minutes){ const [h,m]=time.split(":").map(Number), total=h*60+m+minutes; return `${String(Math.floor(total/60)).padStart(2,"0")}:${String(total%60).padStart(2,"0")}`; }
function openAuth(){ if(!configured()){ toast("Add your Firebase configuration first — see README.md.","error"); return; } if(!state.firebaseReady||!authApi){ toast("Firebase Authentication is still loading. Please wait a moment and try again.","error"); return; } refs.authModal.classList.remove("hidden"); showError($("#authError"),""); }
function closeModals(){ refs.bookingModal.classList.add("hidden"); refs.authModal.classList.add("hidden"); $("#roomModal").classList.add("hidden"); }

async function saveBooking(event){
  event.preventDefault(); if(!state.firebaseReady||!state.user)return;
  const id=$("#bookingId").value, date=$("#bookingDate").value, startAt=new Date(`${date}T${$("#bookingStart").value}:00`), endAt=new Date(`${date}T${$("#bookingEnd").value}:00`), room=roomById($("#bookingRoom").value), guests=Number($("#bookingGuests").value);
  if(endAt<=startAt)return showError($("#bookingError"),"The end time must be after the start time.");
  if(startAt.getHours()<7||endAt.getHours()>22||endAt.getHours()===22&&endAt.getMinutes()>0)return showError($("#bookingError"),"Bookings must be between 07:00 and 22:00.");
  if(guests>room.capacity)return showError($("#bookingError"),`${room.name} holds up to ${room.capacity} people.`);
  const button=$("#saveBooking"); button.disabled=true; button.textContent="Checking availability…"; showError($("#bookingError"),"");
  try{
    const overlapQuery=api.query(api.collection(api.db,"bookings"),api.where("roomId","==",room.id),api.where("date","==",date)); const overlapSnap=await api.getDocs(overlapQuery);
    const conflict=overlapSnap.docs.some(doc=>{ if(doc.id===id)return false; const b=doc.data(); if(b.status==="rejected") return false; const start=b.startAt.toDate(), end=b.endAt.toDate(); return startAt<end&&endAt>start; });
    if(conflict)throw new Error("That room is already booked during this time. Please choose another slot.");
    const existing=state.bookings.find(booking=>booking.id===id); const payload={title:$("#bookingTitle").value.trim(),roomId:room.id,date,startAt:api.Timestamp.fromDate(startAt),endAt:api.Timestamp.fromDate(endAt),guests,notes:$("#bookingNotes").value.trim(),userId:state.user.uid,userName:state.user.displayName||state.user.email,status:existing?.status||(id||state.isAdmin?"approved":"pending"),updatedAt:api.serverTimestamp()};
    if(id) await api.updateDoc(api.doc(api.db,"bookings",id),payload); else await api.addDoc(api.collection(api.db,"bookings"),{...payload,createdAt:api.serverTimestamp()});
    closeModals(); toast(id?"Booking updated.":state.isAdmin?"Room booked successfully.":"Booking submitted for approval."); await loadBookings();
  }catch(error){ showError($("#bookingError"),firebaseMessage(error)); }
  finally{ button.disabled=false; button.textContent=id?"Save changes":"Confirm booking"; }
}
async function deleteBooking(){ const id=$("#bookingId").value;if(!id||!confirm("Delete this booking?"))return; try{ await api.deleteDoc(api.doc(api.db,"bookings",id));closeModals();toast("Booking deleted.");await loadBookings(); }catch(error){showError($("#bookingError"),firebaseMessage(error));} }
function openRoomEditor(room=null){
  if(!state.isAdmin) return;
  $("#roomForm").reset(); showError($("#roomError"),"");
  $("#roomId").value=room?.id||"";
  $("#roomModalTitle").textContent=room?"Edit studio room":"Add a studio room";
  $("#saveRoomButton").textContent=room?"Save changes":"Create room";
  $("#deleteRoomButton").classList.toggle("hidden",!room);
  $("#roomName").value=room?.name||"";
  $("#roomDescription").value=room?.description||"";
  $("#roomCapacity").value=room?.capacity||4;
  $("#roomSize").value=room?.size||"";
  $("#roomColor").value=room?.color||"#4f83a6";
  $("#roomSoftColor").value=room?.softColor||"#e4eff5";
  $("#roomModal").classList.remove("hidden");
}
async function saveRoom(event){
  event.preventDefault();
  if(!state.user||!state.isAdmin) return;
  const button=$("#saveRoomButton"), existingId=$("#roomId").value; button.disabled=true; showError($("#roomError"),"");
  try{
    const name=$("#roomName").value.trim();
    const id=existingId||name.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,50);
    if(!id) throw new Error("Enter a valid room name.");
    const data={name,description:$("#roomDescription").value.trim(),capacity:Number($("#roomCapacity").value),size:$("#roomSize").value.trim(),color:$("#roomColor").value,softColor:$("#roomSoftColor").value,active:true,updatedBy:state.user.uid,updatedAt:api.serverTimestamp()};
    if(!existingId){ data.createdBy=state.user.uid; data.createdAt=api.serverTimestamp(); }
    await api.setDoc(api.doc(api.db,"rooms",id),data,{merge:true});
    $("#roomModal").classList.add("hidden"); toast(existingId?"Room updated successfully.":"Room created successfully."); await loadRooms(); renderCalendar();
  }catch(error){ showError($("#roomError"),firebaseMessage(error)); }
  finally{ button.disabled=false; }
}
async function deleteRoom(){
  const id=$("#roomId").value;
  if(!id||!state.isAdmin||!confirm("Remove this room from future bookings? Existing booking records will be kept.")) return;
  try{ await api.setDoc(api.doc(api.db,"rooms",id),{active:false,updatedBy:state.user.uid,updatedAt:api.serverTimestamp()},{merge:true}); $("#roomModal").classList.add("hidden"); toast("Room removed."); await loadRooms(); renderCalendar(); }
  catch(error){ showError($("#roomError"),firebaseMessage(error)); }
}
async function handleAuth(event){ event.preventDefault(); if(!state.firebaseReady||!authApi){ showError($("#authError"),"Firebase Authentication is not ready. Refresh the page and try again."); return; } const email=$("#authEmail").value,password=$("#authPassword").value,button=$("#authSubmit");button.disabled=true;showError($("#authError"),"");try{ await authApi.signInWithEmailAndPassword(api.auth,email,password);closeModals();toast("Welcome back."); }catch(error){showError($("#authError"),firebaseMessage(error));}finally{button.disabled=false;} }
async function createUser(event){ event.preventDefault(); const button=$("#createUserButton"); button.disabled=true; showError($("#createUserError"),""); try{ const call=api.httpsCallable(api.functions,"createStudioUser"); await call({displayName:$("#newUserName").value.trim(),email:$("#newUserEmail").value.trim(),password:$("#newUserPassword").value}); event.target.reset(); toast("Account created successfully."); }catch(error){ showError($("#createUserError"),firebaseMessage(error)); }finally{ button.disabled=false; } }
function changeView(view){ if(!["calendar","bookings","rooms"].includes(view)&&!(view==="accounts"&&ACCOUNT_ADMIN_ENABLED&&state.isAdmin)) view="calendar"; $$(".nav-item").forEach(item=>item.classList.toggle("active",item.dataset.view===view)); ["calendar","bookings","rooms","accounts"].forEach(name=>$(`#${name}View`).classList.toggle("hidden",name!==view)); $("#pageTitle").textContent={calendar:"Book a room",bookings:"My bookings",rooms:"Studio rooms",accounts:"User accounts"}[view]; $("#sidebar").classList.remove("open"); try{ localStorage.setItem("wearGlasgowActiveView",view); }catch(error){ console.warn("Page preference could not be saved",error); } }

$("#previousWeek").addEventListener("click",()=>navigate(-1)); $("#nextWeek").addEventListener("click",()=>navigate(1)); $("#todayButton").addEventListener("click",()=>{state.weekStart=state.mode==="day"?new Date():startOfWeek(new Date());state.weekStart.setHours(0,0,0,0);updateDates();loadBookings();});
function navigate(direction){ state.weekStart=addDays(state.weekStart,direction*(state.mode==="day"?1:7));updateDates();loadBookings(); }
$$('[data-calendar-mode]').forEach(btn=>btn.addEventListener("click",()=>{state.mode=btn.dataset.calendarMode;$$('[data-calendar-mode]').forEach(b=>b.classList.toggle("active",b===btn));state.weekStart=state.mode==="day"?new Date():startOfWeek(state.weekStart);state.weekStart.setHours(0,0,0,0);updateDates();loadBookings();}));
refs.roomFilter.addEventListener("change",renderCalendar); $("#newRoomButton").addEventListener("click",()=>openRoomEditor()); $("#roomForm").addEventListener("submit",saveRoom); $("#deleteRoomButton").addEventListener("click",deleteRoom); $$('[data-close-room]').forEach(btn=>btn.addEventListener("click",closeModals)); $("#newBookingButton").addEventListener("click",()=>openBooking()); refs.bookingForm.addEventListener("submit",saveBooking); $("#deleteBooking").addEventListener("click",deleteBooking); $$('[data-close-modal]').forEach(btn=>btn.addEventListener("click",closeModals)); $$('[data-close-auth]').forEach(btn=>btn.addEventListener("click",closeModals));
refs.authForm.addEventListener("submit",handleAuth); $("#createUserForm").addEventListener("submit",createUser); $$(".nav-item").forEach(item=>item.addEventListener("click",()=>changeView(item.dataset.view))); $("#menuButton").addEventListener("click",()=>$("#sidebar").classList.toggle("open"));
$("#userMenuButton").addEventListener("click",()=>$("#userPopover").classList.toggle("hidden")); $("#signInMenu").addEventListener("click",()=>{ $("#userPopover").classList.add("hidden");openAuth(); }); $("#signOutMenu").addEventListener("click",async()=>{await authApi.signOut(api.auth);$("#userPopover").classList.add("hidden");toast("Signed out.");});
$$('.modal-backdrop').forEach(modal=>modal.addEventListener("click",event=>{if(event.target===modal)closeModals();})); document.addEventListener("keydown",event=>{if(event.key==="Escape")closeModals();});

renderAll();
let initialView="calendar";
try{ initialView=localStorage.getItem("wearGlasgowActiveView")||"calendar"; }catch(error){ console.warn("Page preference could not be read",error); }
changeView(initialView);
initFirebase();
