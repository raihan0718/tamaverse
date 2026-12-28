(() => {
  'use strict';
  const ADMIN_TELEGRAM_ID = '8906658395';
  const db = () => window.TAMAVERSE_SUPABASE_CLIENT;
  const isAdmin = () => String(window.TAMAVERSE_TELEGRAM_ID || window.Telegram?.WebApp?.initDataUnsafe?.user?.id || '') === ADMIN_TELEGRAM_ID;
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const format = value => Number(value || 0).toLocaleString('id-ID');
  const itemNames = {food:'Apple',energy:'Energy Potion',snack:'Health Potion',training:'Training Manual',rename_card:'Rename Card',rename_pet_card:'Rename Pet Card',frame_legendary:'Royal Frame',frame_celestial:'Celestial Frame',frame_christmas_limited:'Celestial Glacier Limited'};
  const itemOptions = '<option value="food">Apple</option><option value="energy">Energy Potion</option><option value="snack">Health Potion</option><option value="training">Training Manual</option><option value="rename_card">Rename Card</option><option value="rename_pet_card">Rename Pet Card</option><option value="frame_legendary">Royal Frame</option><option value="frame_celestial">Celestial Frame</option><option value="frame_christmas_limited">Celestial Glacier Limited</option>';
  const dbCall = async (name,args={}) => {
    if (!db() || !window.TAMAVERSE_USER_ID || typeof window.ensureTamaverseAuth !== 'function') throw new Error('Akun Telegram belum siap. Muat ulang Tamaverse dari Telegram.');
    await window.ensureTamaverseAuth();
    const {data,error}=await db().rpc(name,args);
    if(error) throw error;
    return data;
  };
  const notify = message => typeof window.showToast==='function' ? window.showToast(message) : alert(message);
  const getShareUrl = code => 'https://t.me/TamaverseGameBot?startapp=giveaway_'+encodeURIComponent(code);
  const rewardLabel = reward => reward.reward_type==='diamonds' ? format(reward.quantity ?? reward.diamonds)+' 💎' : format(reward.quantity ?? reward.item_quantity)+' × '+(itemNames[reward.item_key]||reward.item_key);
  const rewardsLabel = rewards => (Array.isArray(rewards)?rewards:[]).map(rewardLabel).join(' + ') || 'Hadiah belum tersedia';
  const expiryDefault = () => {const d=new Date(Date.now()+7*86400000);d.setMinutes(d.getMinutes()-d.getTimezoneOffset());return d.toISOString().slice(0,16);};

  function rewardRowMarkup(index){
    return `<div class="card giveaway-reward-row" data-reward-row style="padding:12px;display:grid;gap:8px">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px"><b>Hadiah <span data-reward-number>${index+1}</span></b><button class="button secondary" type="button" data-giveaway-action="remove-reward" style="padding:6px 10px">Hapus</button></div>
      <label class="muted-label">JENIS HADIAH</label>
      <select class="text-input giveaway-reward-type"><option value="diamonds">💎 Diamonds</option><option value="item">🎒 Item / Frame</option></select>
      <div data-reward-item-fields hidden><label class="muted-label">PILIH ITEM / FRAME</label><select class="text-input giveaway-item-key">${itemOptions}</select></div>
      <label class="muted-label">JUMLAH PER PEMENANG</label>
      <input class="text-input giveaway-reward-quantity" type="number" min="1" max="100000" step="1" value="10" required>
    </div>`;
  }

  function panelMarkup(){
    return `
      <section id="tamaverseGiveawayAdmin" class="card" style="margin-top:18px;padding:18px">
        <div class="eyebrow">TAMAVERSE ADMIN</div><h2 style="margin:4px 0 8px">🎁 Giveaway Manager</h2>
        <p class="subtle">Satu giveaway bisa berisi beberapa hadiah sekaligus. Setiap akun hanya bisa klaim sekali; kuota dan kedaluwarsa bisa diatur.</p>
        <form id="tamaverseGiveawayForm" style="display:grid;gap:10px;margin-top:14px">
          <label class="muted-label" for="giveawayTitle">NAMA GIVEAWAY</label>
          <input class="text-input" id="giveawayTitle" maxlength="80" value="Tamaverse Giveaway" required>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px"><b>Daftar Hadiah</b><button class="button secondary" type="button" data-giveaway-action="add-reward">+ Tambah Hadiah</button></div>
          <div id="giveawayRewardRows" style="display:grid;gap:10px">${rewardRowMarkup(0)}</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
            <div><label class="muted-label" for="giveawayLimit">KUOTA PEMENANG</label><input class="text-input" id="giveawayLimit" type="number" min="1" max="1000000" step="1" value="20" required></div>
            <div><label class="muted-label" for="giveawayExpiry">KEDALUWARSA</label><input class="text-input" id="giveawayExpiry" type="datetime-local" value="${expiryDefault()}" required></div>
          </div>
          <button class="button full" id="giveawayCreateButton" type="submit">Buat Link Giveaway</button>
        </form>
        <div id="tamaverseGiveawayCreated" hidden style="margin-top:14px"></div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:20px"><h3 style="margin:0">Riwayat Giveaway</h3><button class="button secondary" type="button" data-giveaway-action="refresh">Refresh</button></div>
        <div id="tamaverseGiveawayList" style="display:grid;gap:10px;margin-top:10px"><p class="subtle">Memuat giveaway...</p></div>
      </section>`;
  }

  function renumberRewardRows(){
    const rows=[...document.querySelectorAll('#giveawayRewardRows [data-reward-row]')];
    rows.forEach((row,index)=>{const number=row.querySelector('[data-reward-number]');if(number)number.textContent=String(index+1);const remove=row.querySelector('[data-giveaway-action="remove-reward"]');if(remove)remove.hidden=rows.length===1;});
  }
  function readRewards(){
    const rows=[...document.querySelectorAll('#giveawayRewardRows [data-reward-row]')];
    if(!rows.length||rows.length>50)throw new Error('Jumlah hadiah harus 1 sampai 50.');
    return rows.map(row=>{
      const type=row.querySelector('.giveaway-reward-type').value;
      const quantity=Number(row.querySelector('.giveaway-reward-quantity').value);
      const itemKey=type==='item'?row.querySelector('.giveaway-item-key').value:null;
      if(!Number.isSafeInteger(quantity)||quantity<1||quantity>(type==='diamonds'?100000:10000))throw new Error('Jumlah hadiah tidak valid.');
      if((itemKey==='frame_legendary'||itemKey==='frame_celestial'||itemKey==='frame_christmas_limited')&&quantity!==1)throw new Error('Frame hanya bisa diberikan 1 per pemenang.');
      return type==='diamonds'?{reward_type:'diamonds',quantity}:{reward_type:'item',item_key:itemKey,quantity};
    });
  }

  async function loadGiveaways(){
    const host=document.getElementById('tamaverseGiveawayList');if(!host)return;
    host.innerHTML='<p class="subtle">Memuat giveaway...</p>';
    try{
      const rows=await dbCall('tamaverse_list_giveaways');
      const activeRows=(Array.isArray(rows)?rows:[]).filter(row=>
        row.is_active===true &&
        new Date(row.expires_at)>new Date() &&
        Number(row.claimed_count||0)<Number(row.quota||0)
      );
      if(!activeRows.length){host.innerHTML='<p class="subtle">Belum ada giveaway aktif.</p>';return;}
      host.innerHTML=activeRows.map(row=>{
        const url=getShareUrl(row.code),expired=new Date(row.expires_at).toLocaleString('id-ID');
        const status=!row.is_active?'Dibatalkan':new Date(row.expires_at)<=new Date()?'Kedaluwarsa':row.claimed_count>=row.quota?'Kuota habis':'Aktif';
        return `<article class="card" style="padding:12px">
          <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start"><div><b>${escapeHtml(row.title)}</b><div class="subtle" style="font-size:12px;margin-top:3px">${escapeHtml(rewardsLabel(row.rewards))}</div><div class="subtle" style="font-size:12px;margin-top:3px">${format(row.claimed_count)} / ${format(row.quota)} klaim</div></div><span class="pill">${status}</span></div>
          <div class="subtle" style="font-size:12px;margin:7px 0">Berlaku sampai: ${escapeHtml(expired)}</div>
          <div style="font-size:12px;overflow-wrap:anywhere;padding:8px;border-radius:10px;background:rgba(150,120,180,.09)">${escapeHtml(url)}</div>
          <div style="display:flex;gap:8px;margin-top:9px;flex-wrap:wrap"><button class="button secondary" type="button" data-giveaway-action="copy" data-url="${escapeHtml(url)}">Salin Link</button>${row.is_active?'<button class="button danger" type="button" data-giveaway-action="deactivate" data-id="'+escapeHtml(row.id)+'">Nonaktifkan</button>':''}</div>
        </article>`;
      }).join('');
    }catch(error){host.innerHTML='<p class="subtle">Gagal memuat: '+escapeHtml(error.message||error)+'</p>';}
  }

  function mountAdminPanel(){
    if(!isAdmin()||!document.querySelector('.profile-page')||document.getElementById('tamaverseGiveawayAdmin'))return;
    const profile=document.querySelector('.profile-page'),wrap=document.createElement('div');wrap.innerHTML=panelMarkup();
    profile.insertBefore(wrap.firstElementChild,profile.querySelector('.profile-reset-button')||null);
    renumberRewardRows();loadGiveaways();
  }
  function showClaimSuccessPopup(rewards){
    document.getElementById('tamaverseGiveawayClaimSuccess')?.remove();
    const overlay=document.createElement('div');overlay.id='tamaverseGiveawayClaimSuccess';
    overlay.style.cssText='position:fixed;inset:0;z-index:99998;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(18,12,28,.68);backdrop-filter:blur(5px)';
    const rewardMarkup=(Array.isArray(rewards)?rewards:[]).map(reward=>'<div class="card" style="padding:9px;text-align:left">'+escapeHtml(rewardLabel(reward))+'</div>').join('');
    overlay.innerHTML='<section role="dialog" aria-modal="true" aria-labelledby="giveawayClaimSuccessTitle" class="card" style="width:min(100%,360px);max-height:80vh;overflow:auto;padding:22px;text-align:center;border:1px solid rgba(190,150,230,.45);box-shadow:0 18px 60px rgba(0,0,0,.3)"><div style="font-size:38px;margin-bottom:8px">🎉</div><h2 id="giveawayClaimSuccessTitle" style="margin:0 0 8px">Claim berhasil!</h2><p class="subtle" style="margin:0 0 14px">Semua hadiah giveaway sudah berhasil masuk ke inventory kamu.</p><div style="display:grid;gap:7px;margin-bottom:18px">'+rewardMarkup+'</div><button type="button" class="button full" data-giveaway-action="close-claim-success">mengerti</button></section>';
    document.body.appendChild(overlay);
  }
  function showAlreadyClaimedPopup(){
    if(document.getElementById('tamaverseGiveawayAlreadyClaimed'))return;
    const overlay=document.createElement('div');overlay.id='tamaverseGiveawayAlreadyClaimed';
    overlay.style.cssText='position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(18,12,28,.68);backdrop-filter:blur(5px)';
    overlay.innerHTML='<section role="dialog" aria-modal="true" aria-labelledby="giveawayAlreadyTitle" class="card" style="width:min(100%,360px);padding:22px;text-align:center;border:1px solid rgba(190,150,230,.45);box-shadow:0 18px 60px rgba(0,0,0,.3)"><div style="font-size:34px;margin-bottom:8px">🎁</div><h2 id="giveawayAlreadyTitle" style="margin:0 0 8px">Sudah claim link ini</h2><p class="subtle" style="margin:0 0 18px">ID kamu sudah pernah mengambil hadiah dari giveaway ini. Satu ID hanya bisa claim satu kali.</p><button type="button" class="button full" data-giveaway-action="close-already-claimed">mengerti</button></section>';
    document.body.appendChild(overlay);
  }
  function mountClaimPanel(code){
    if(!code||document.getElementById('tamaverseGiveawayClaim'))return;
    if(!document.body)return;
    const panel=document.createElement('div');panel.id='tamaverseGiveawayClaim';
    panel.style.cssText='position:fixed;inset:0;z-index:99997;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(18,12,28,.68);backdrop-filter:blur(5px)';
    panel.innerHTML='<section role="dialog" aria-modal="true" aria-labelledby="tamaverseGiveawayTitle" class="card" style="width:min(100%,380px);max-height:82vh;overflow:auto;padding:20px;border:1px solid rgba(190,150,230,.45);box-shadow:0 18px 60px rgba(0,0,0,.3)"><div class="eyebrow">TAMAVERSE · COMMUNITY GIFT</div><h2 id="tamaverseGiveawayTitle" style="margin:5px 0">🎁 Giveaway</h2><p class="subtle" id="tamaverseGiveawayDescription">Memeriksa hadiah...</p><div id="tamaverseGiveawayPreviewRewards" style="display:grid;gap:7px;margin:12px 0"></div><button class="button full" type="button" data-giveaway-action="claim" data-code="'+escapeHtml(code)+'" disabled>Memuat hadiah...</button><p class="subtle" id="tamaverseGiveawayClaimStatus" style="margin-top:8px"></p></section>';
    document.body.appendChild(panel);loadClaimPreview(code);
  }
  async function loadClaimPreview(code){
    const panel=document.getElementById('tamaverseGiveawayClaim');if(!panel)return;
    const button=panel.querySelector('[data-giveaway-action="claim"]'),desc=document.getElementById('tamaverseGiveawayDescription');
    try{
      const row=await dbCall('tamaverse_get_giveaway',{p_code:code});
      desc.textContent=row.title+' · '+format(row.claimed_count)+'/'+format(row.quota)+' klaim';
      document.getElementById('tamaverseGiveawayPreviewRewards').innerHTML=(row.rewards||[]).map(reward=>'<div class="card" style="padding:8px">'+escapeHtml(rewardLabel(reward))+'</div>').join('');
      if(row.already_claimed){panel.remove();return;}
      if(!row.is_active||row.expired||row.sold_out){button.textContent=row.sold_out?'Kuota giveaway habis':row.expired?'Giveaway kedaluwarsa':'Giveaway nonaktif';return;}
      button.disabled=false;button.textContent='Klaim Semua Hadiah';
    }catch(error){desc.textContent='Tidak dapat memuat hadiah. '+(error.message||'');button.textContent='Coba muat ulang';button.disabled=false;}
  }
  async function refreshInventory(){
    const client=db();if(!client||!window.TAMAVERSE_USER_ID)return;
    const owner=window.TAMAVERSE_USER_ID;
    const [inv,prem]=await Promise.all([
      client.from('inventory').select('*').eq('owner_id',owner).maybeSingle(),
      client.from('premium_inventory').select('rename_card_count,rename_pet_card_count,owned_frames').eq('owner_id',owner).maybeSingle()
    ]);
    if(inv.error)throw inv.error;
    if(inv.data){
      window.state=window.state||{};window.state.items=window.state.items||{};window.state.player=window.state.player||{};
      window.state.player.coins=Number(inv.data.coins??window.state.player.coins??0);
      window.state.player.diamonds=Number(inv.data.diamonds??window.state.player.diamonds??0);
      for(const key of ['food','snack','energy','training'])window.state.items[key]=Number(inv.data[key]??window.state.items[key]??0);
    }
    if(prem.error)throw prem.error;
    if(prem.data)window.TAMAVERSE_PREMIUM_INVENTORY={rename_card_count:Number(prem.data.rename_card_count||0),rename_pet_card_count:Number(prem.data.rename_pet_card_count||0),owned_frames:prem.data.owned_frames||['common']};
    window.save?.();window.render?.();
  }
  async function claim(code,button){
    const status=document.getElementById('tamaverseGiveawayClaimStatus');button.disabled=true;button.textContent='Memproses semua hadiah...';
    try{
      const result=await dbCall('tamaverse_claim_giveaway',{p_code:code});await refreshInventory();
      document.getElementById('tamaverseGiveawayClaim')?.remove();
      showClaimSuccessPopup(result.rewards||[]);
    }catch(error){
      const message=String(error?.message||error||'');
      if(message.includes('GIVEAWAY_ALREADY_CLAIMED')){
        document.getElementById('tamaverseGiveawayClaim')?.remove();return;
      }
      if(status)status.textContent=message||'Klaim gagal. Coba lagi.';
      button.disabled=false;button.textContent='Coba Klaim Lagi';
    }
  }

  document.addEventListener('change',event=>{
    const row=event.target.closest?.('[data-reward-row]');if(!row)return;
    const quantity=row.querySelector('.giveaway-reward-quantity');
    if(event.target.classList.contains('giveaway-reward-type')){
      const isItem=event.target.value==='item';row.querySelector('[data-reward-item-fields]').hidden=!isItem;
      quantity.max=isItem?'10000':'100000';quantity.value=isItem?'1':'10';
      if(isItem){const key=row.querySelector('.giveaway-item-key').value;const frame=key==='frame_legendary'||key==='frame_celestial'||key==='frame_christmas_limited';quantity.max=frame?'1':'10000';if(frame)quantity.value='1';}
    }else if(event.target.classList.contains('giveaway-item-key')){
      const key=event.target.value,frame=key==='frame_legendary'||key==='frame_celestial'||key==='frame_christmas_limited';quantity.max=frame?'1':'10000';if(frame)quantity.value='1';
    }
  });
  document.addEventListener('submit',async event=>{
    if(event.target?.id!=='tamaverseGiveawayForm')return;
    event.preventDefault();
    const button=document.getElementById('giveawayCreateButton'),created=document.getElementById('tamaverseGiveawayCreated');
    const title=document.getElementById('giveawayTitle').value.trim(),quota=Number(document.getElementById('giveawayLimit').value),expiry=new Date(document.getElementById('giveawayExpiry').value);
    if(title.length<3||!Number.isSafeInteger(quota)||quota<1||quota>1000000||!Number.isFinite(expiry.getTime())||expiry.getTime()<=Date.now()){notify('Periksa nama, kuota, dan waktu kedaluwarsa.');return;}
    let rewards;try{rewards=readRewards();}catch(error){notify(error.message);return;}
    button.disabled=true;button.textContent='Membuat giveaway...';
    try{
      const row=await dbCall('tamaverse_create_multi_reward_giveaway',{p_title:title,p_rewards:rewards,p_quota:quota,p_expires_at:expiry.toISOString()});
      const url=getShareUrl(row.code);created.hidden=false;
      created.innerHTML='<article class="card" style="padding:12px"><b>Link giveaway berhasil dibuat!</b><p class="subtle">'+escapeHtml(rewardsLabel(row.rewards))+' · kuota '+format(row.quota)+' pemenang</p><input class="text-input" readonly value="'+escapeHtml(url)+'"><button class="button full" type="button" data-giveaway-action="copy" data-url="'+escapeHtml(url)+'" style="margin-top:8px">Salin Link untuk Dibagikan</button></article>';
      event.target.reset();document.getElementById('giveawayTitle').value='Tamaverse Giveaway';document.getElementById('giveawayExpiry').value=expiryDefault();
      document.getElementById('giveawayRewardRows').innerHTML=rewardRowMarkup(0);renumberRewardRows();await loadGiveaways();
    }catch(error){notify('Gagal membuat giveaway: '+(error.message||error));}
    finally{button.disabled=false;button.textContent='Buat Link Giveaway';}
  });
  document.addEventListener('click',async event=>{
    const button=event.target.closest('[data-giveaway-action]');if(!button)return;
    const action=button.dataset.giveawayAction;
    if(action==='close-already-claimed'){document.getElementById('tamaverseGiveawayAlreadyClaimed')?.remove();}
    else if(action==='close-claim-success'){document.getElementById('tamaverseGiveawayClaimSuccess')?.remove();}
    else if(action==='add-reward'){
      const host=document.getElementById('giveawayRewardRows');if(!host)return;
      if(host.querySelectorAll('[data-reward-row]').length>=50){notify('Maksimal 50 hadiah dalam satu giveaway.');return;}
      host.insertAdjacentHTML('beforeend',rewardRowMarkup(host.querySelectorAll('[data-reward-row]').length));renumberRewardRows();
    }else if(action==='remove-reward'){
      const host=document.getElementById('giveawayRewardRows');if(host?.querySelectorAll('[data-reward-row]').length>1){button.closest('[data-reward-row]').remove();renumberRewardRows();}
    }else if(action==='copy'){
      const url=button.dataset.url||'';try{await navigator.clipboard.writeText(url);notify('Link giveaway berhasil disalin.');}catch(_){notify('Salin link ini secara manual: '+url);}
    }else if(action==='refresh')loadGiveaways();
    else if(action==='deactivate'){
      button.disabled=true;
      try{await dbCall('tamaverse_update_giveaway',{p_giveaway_id:button.dataset.id,p_quota:1000000,p_expires_at:new Date(Date.now()+365*86400000).toISOString(),p_is_active:false});await loadGiveaways();notify('Giveaway dinonaktifkan.');}
      catch(error){notify('Gagal menonaktifkan: '+(error.message||error));button.disabled=false;}
    }else if(action==='claim')await claim(button.dataset.code,button);
  });
  const observer=new MutationObserver(()=>mountAdminPanel());
  window.addEventListener('DOMContentLoaded',()=>{const root=document.getElementById('mainContent');if(root)observer.observe(root,{childList:true});mountAdminPanel();});
  window.addEventListener('load',async()=>{
    const params=new URLSearchParams(window.location.search);const startParam=window.Telegram?.WebApp?.initDataUnsafe?.start_param||params.get('tgWebAppStartParam')||'';const code=params.get('giveaway')||(startParam.startsWith('giveaway_')?startParam.slice('giveaway_'.length):'');if(!code||!/^[a-f0-9]{64}$/i.test(code))return;
    try{if(window.TAMAVERSE_AUTH_READY)await window.TAMAVERSE_AUTH_READY;mountClaimPanel(code.toLowerCase());}
    catch(_){mountClaimPanel(code.toLowerCase());const status=document.getElementById('tamaverseGiveawayClaimStatus');if(status)status.textContent='Login belum berhasil. Coba buka ulang link setelah akun terverifikasi.';}
  });
})();