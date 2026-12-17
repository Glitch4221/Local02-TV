(() => {
  const $ = id => document.getElementById(id);
  const config = window.LOCAL02_CONFIG || {};
  const configured = config.supabaseUrl && config.supabaseAnonKey &&
    !config.supabaseUrl.includes("YOUR_") && !config.supabaseAnonKey.includes("YOUR_");
  const client = configured && window.supabase ? window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey) : null;
  const MAX_VIDEO = 200 * 1024 * 1024, MAX_IMAGE = 5 * 1024 * 1024;
  let videos = [], profile = null, authMode = "login";
  const show = (id, yes) => $(id).classList.toggle("hidden", !yes);
  const msg = (id, value) => { $(id).textContent = value || ""; };
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const initials = name => (name || "U").trim().slice(0,1).toUpperCase();
  if (!client) { msg("authMessage", "Setup needed: add your Supabase URL and publishable/anon key in config.js."); $("authSubmit").disabled = true; return; }

  function setAuthMode(mode) {
    authMode = mode;
    $("loginTab").classList.toggle("active", mode === "login");
    $("signupTab").classList.toggle("active", mode === "signup");
    $("authHeading").textContent = mode === "login" ? "Log in to Local02-TV" : "Create your Local02-TV account";
    $("authSubmit").textContent = mode === "login" ? "Log in" : "Sign up";
    $("authName").classList.toggle("hidden", mode !== "signup");
    $("authName").parentElement.classList.toggle("hidden", mode !== "signup");
    $("passwordInput").autocomplete = mode === "login" ? "current-password" : "new-password";
    msg("authMessage", mode === "signup" ? "Friends-only tip: the owner must enable sign-ups in Supabase, or invite your account first." : "");
  }
  $("loginTab").addEventListener("click", () => setAuthMode("login"));
  $("signupTab").addEventListener("click", () => setAuthMode("signup"));

  async function loadProfile() {
    const { data: { user } } = await client.auth.getUser();
    if (!user) return;
    let { data, error } = await client.from("profiles").select("id,display_name,avatar_path").eq("id", user.id).maybeSingle();
    if (error) { msg("profileMessage", "Profile table setup needed: " + error.message); }
    if (!data) {
      const display_name = user.user_metadata?.display_name || (user.email || "New creator").split("@")[0];
      const result = await client.from("profiles").upsert({id:user.id, display_name}).select().single();
      data = result.data;
    }
    profile = data || {id:user.id, display_name:(user.email || "Your channel").split("@")[0], avatar_path:null};
    $("profileNameDisplay").textContent = profile.display_name;
    $("channelNameInput").value = profile.display_name;
    $("sideChannelName").textContent = profile.display_name;
    $("profileEmail").textContent = user.email || "";
    const letter = initials(profile.display_name);
    $("profileAvatar").src = $("sideAvatar").src = "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="100%" height="100%" fill="#b52b62"/><text x="50%" y="56%" text-anchor="middle" font-size="58" fill="white" font-family="Arial">${letter}</text></svg>`);
    if (profile.avatar_path) {
      const {data: signed} = await client.storage.from("local02-avatars").createSignedUrl(profile.avatar_path, 1800);
      if (signed?.signedUrl) $("profileAvatar").src = $("sideAvatar").src = signed.signedUrl;
    }
  }
  async function updateSession(session) {
    const on = !!session;
    show("authPanel", !on); show("appPanel", on); show("signOutButton", on);
    $("accountLabel").textContent = on ? (session.user.email || "Signed in") : "Not signed in";
    if (on) { await loadProfile(); await loadVideos(); }
  }
  async function refreshSession() { const {data:{session}} = await client.auth.getSession(); await updateSession(session); }

  $("authForm").addEventListener("submit", async e => {
    e.preventDefault(); $("authSubmit").disabled = true;
    const email = $("emailInput").value.trim(), password = $("passwordInput").value;
    msg("authMessage", authMode === "login" ? "Logging in…" : "Creating account…");
    let result;
    if (authMode === "login") result = await client.auth.signInWithPassword({email,password});
    else result = await client.auth.signUp({email,password,options:{data:{display_name:$("authName").value.trim() || email.split("@")[0]}}});
    if (result.error) msg("authMessage", result.error.message);
    else if (authMode === "signup" && !result.data.session) msg("authMessage", "Account request received. Check your email to confirm, then log in. If sign-ups are disabled, ask the owner for an invite.");
    else { msg("authMessage", "Success!"); await refreshSession(); }
    $("authSubmit").disabled = false;
  });
  $("signOutButton").addEventListener("click", async () => { await client.auth.signOut(); videos=[]; await updateSession(null); });

  async function loadVideos() {
    $("videoGrid").innerHTML = '<div class="empty-state">Loading videos…</div>';
    const {data,error} = await client.from("videos").select("id,title,description,storage_path,thumbnail_path,created_at,owner_id").order("created_at",{ascending:false});
    if (error) { $("videoGrid").innerHTML = `<div class="empty-state">Could not load videos: ${esc(error.message)}. Did you run the v0.3 migration?</div>`; return; }
    videos = data || []; renderVideos(videos);
  }
  async function renderVideos(list) {
    if (!list.length) { $("videoGrid").innerHTML='<div class="empty-state">No videos yet. Upload the first one!</div>'; return; }
    const cards = await Promise.all(list.map(async v => {
      const {data:videoUrl} = await client.storage.from("local02-videos").createSignedUrl(v.storage_path,1800);
      let thumbUrl = "";
      if (v.thumbnail_path) { const {data:t} = await client.storage.from("local02-thumbnails").createSignedUrl(v.thumbnail_path,1800); thumbUrl=t?.signedUrl || ""; }
      const fallback = videoUrl?.signedUrl ? `<video muted preload="metadata" src="${esc(videoUrl.signedUrl)}#t=1"></video>` : '<span>Preview unavailable</span>';
      return `<article class="video-card" data-id="${esc(v.id)}"><div class="thumb">${thumbUrl ? `<img src="${esc(thumbUrl)}" alt="">` : fallback}<span class="play-mark">▶</span></div><div class="video-meta"><div class="video-avatar">${esc(initials(profile?.display_name))}</div><div><h3>${esc(v.title)}</h3><p>${esc(profile?.display_name || "Local02 creator")}</p><p>${new Date(v.created_at).toLocaleDateString()}</p></div></div></article>`;
    }));
    $("videoGrid").innerHTML=cards.join("");
    document.querySelectorAll(".video-card").forEach(el=>el.addEventListener("click",()=>openVideo(el.dataset.id)));
  }
  async function openVideo(id) {
    const v=videos.find(x=>x.id===id); if(!v)return;
    const {data,error}=await client.storage.from("local02-videos").createSignedUrl(v.storage_path,1800);
    if(error || !data?.signedUrl) return alert("Couldn't open this video. Refresh and try again.");
    const {data:{user}}=await client.auth.getUser();
    if(!user) return;
    // One counted view per signed-in account per video.
    await client.from("video_views").upsert({video_id:id,user_id:user.id},{onConflict:"video_id,user_id",ignoreDuplicates:true});
    const overlay=document.createElement("div"); overlay.className="video-view";
    overlay.innerHTML=`<div class="video-view-card">
      <button class="small-button close-view">Close ×</button>
      <video controls autoplay playsinline src="${esc(data.signedUrl)}"></video>
      <h2>${esc(v.title)}</h2><p>${esc(v.description||"")}</p>
      <div class="engagement-bar">
        <span class="view-total" id="viewTotal">Loading views…</span>
        <button class="reaction-button" id="likeButton" type="button">👍 <span id="likeCount">0</span></button>
        <button class="reaction-button" id="dislikeButton" type="button">👎 <span id="dislikeCount">0</span></button>
      </div>
      <section class="comments-area">
        <h3>Comments</h3>
        <form id="commentForm" class="comment-form">
          <textarea id="commentInput" maxlength="1000" rows="2" placeholder="Write a comment…" required></textarea>
          <button class="primary" type="submit">Comment</button>
        </form>
        <p id="commentMessage" class="message" role="status"></p>
        <div id="commentList" class="comment-list">Loading comments…</div>
      </section>
    </div>`;
    overlay.addEventListener("click",e=>{if(e.target===overlay||e.target.closest(".close-view"))overlay.remove();});
    document.body.appendChild(overlay);

    async function refreshEngagement(){
      const [{count:views},{data:reactions},{data:mine}] = await Promise.all([
        client.from("video_views").select("*",{count:"exact",head:true}).eq("video_id",id),
        client.from("video_reactions").select("reaction").eq("video_id",id),
        client.from("video_reactions").select("reaction").eq("video_id",id).eq("user_id",user.id).maybeSingle()
      ]);
      const rows=reactions||[];
      $("viewTotal").textContent=`${views||0} views`;
      $("likeCount").textContent=rows.filter(x=>x.reaction==="like").length;
      $("dislikeCount").textContent=rows.filter(x=>x.reaction==="dislike").length;
      $("likeButton").classList.toggle("selected",mine?.reaction==="like");
      $("dislikeButton").classList.toggle("selected",mine?.reaction==="dislike");
    }
    async function refreshComments(){
      const {data,error}=await client.from("video_comments")
        .select("id,body,created_at,user_id")
        .eq("video_id",id).order("created_at",{ascending:false}).limit(100);
      if(error){$("commentList").textContent="Could not load comments: "+error.message;return;}
      if(!data?.length){$("commentList").textContent="No comments yet. Start the conversation!";return;}

      // Load display names separately; video_comments.user_id intentionally references auth.users.
      const userIds=[...new Set(data.map(c=>c.user_id).filter(Boolean))];
      const {data:profiles}=await client.from("profiles")
        .select("id,display_name").in("id",userIds);
      const names=new Map((profiles||[]).map(p=>[p.id,p.display_name]));

      $("commentList").innerHTML=data.map(c=>`<article class="comment">
        <div><b>${esc(names.get(c.user_id)||"Local02 user")}</b><small>${new Date(c.created_at).toLocaleString()}</small></div>
        <p>${esc(c.body)}</p>
        ${c.user_id===user.id?`<button class="delete-comment" data-comment="${esc(c.id)}" type="button">Delete</button>`:""}
      </article>`).join("");
      $("commentList").querySelectorAll(".delete-comment").forEach(btn=>btn.addEventListener("click",async()=>{
        const {error}=await client.from("video_comments").delete().eq("id",btn.dataset.comment);
        if(error) msg("commentMessage",error.message); else refreshComments();
      }));
    }
    async function setReaction(reaction){
      const {data:existing}=await client.from("video_reactions").select("id,reaction").eq("video_id",id).eq("user_id",user.id).maybeSingle();
      let result;
      if(existing?.reaction===reaction) result=await client.from("video_reactions").delete().eq("id",existing.id);
      else result=await client.from("video_reactions").upsert({video_id:id,user_id:user.id,reaction},{onConflict:"video_id,user_id"});
      if(result.error) alert("Reaction failed: "+result.error.message);
      await refreshEngagement();
    }
    $("likeButton").addEventListener("click",()=>setReaction("like"));
    $("dislikeButton").addEventListener("click",()=>setReaction("dislike"));
    $("commentForm").addEventListener("submit",async e=>{
      e.preventDefault(); const body=$("commentInput").value.trim(); if(!body)return;
      const button=$("commentForm").querySelector("button");button.disabled=true;
      const {error}=await client.from("video_comments").insert({video_id:id,user_id:user.id,body});
      button.disabled=false;
      if(error) msg("commentMessage",error.message);
      else{$("commentInput").value="";msg("commentMessage","Comment posted.");refreshComments();}
    });
    refreshEngagement(); refreshComments();
  }

  $("editProfileButton").addEventListener("click",()=>show("profilePanel",true));
  $("closeProfileButton").addEventListener("click",()=>show("profilePanel",false));
  $("profileForm").addEventListener("submit",async e=>{
    e.preventDefault(); const {data:{user}}=await client.auth.getUser(); if(!user)return;
    const name=$("channelNameInput").value.trim(); if(!name)return;
    $("profileSaveButton").disabled=true; msg("profileMessage","Saving channel…");
    let avatar_path=profile?.avatar_path || null, file=$("avatarFileInput").files[0];
    if(file) {
      if(file.size>MAX_IMAGE || !file.type.startsWith("image/")) {msg("profileMessage","Choose a PNG, JPG, or WebP image under 5 MB.");$("profileSaveButton").disabled=false;return;}
      const ext=file.name.split(".").pop().toLowerCase().replace(/[^a-z0-9]/g,"") || "png";
      avatar_path=`${user.id}/${crypto.randomUUID()}.${ext}`;
      const up=await client.storage.from("local02-avatars").upload(avatar_path,file,{contentType:file.type});
      if(up.error){msg("profileMessage",up.error.message);$("profileSaveButton").disabled=false;return;}
    }
    const {data,error}=await client.from("profiles").upsert({id:user.id,display_name:name,avatar_path}).select().single();
    if(error) msg("profileMessage",error.message); else {profile=data; await loadProfile(); msg("profileMessage","Channel saved!"); show("profilePanel",false);}
    $("profileSaveButton").disabled=false;
  });
  $("showUploadButton").addEventListener("click",()=>show("uploadPanel",true));
  $("closeUploadButton").addEventListener("click",()=>show("uploadPanel",false));
  $("uploadForm").addEventListener("submit",async e=>{
    e.preventDefault(); const file=$("videoFileInput").files[0], title=$("titleInput").value.trim(), thumb=$("thumbnailFileInput").files[0];
    if(!file||!title)return;
    if(file.size>MAX_VIDEO){msg("uploadMessage","Video is over the 200 MB limit.");return;}
    if(!file.type.startsWith("video/")){msg("uploadMessage","Choose a video file.");return;}
    if(thumb && (thumb.size>MAX_IMAGE || !thumb.type.startsWith("image/"))){msg("uploadMessage","Thumbnail must be an image under 5 MB.");return;}
    const {data:{user}}=await client.auth.getUser(); if(!user){msg("uploadMessage","Please log in again.");return;}
    $("uploadSubmit").disabled=true; $("progressBar").style.width="15%"; msg("uploadMessage","Uploading video…");
    const ext=(file.name.split(".").pop()||"mp4").toLowerCase().replace(/[^a-z0-9]/g,"");
    const path=`${user.id}/${crypto.randomUUID()}.${ext}`;
    const up=await client.storage.from("local02-videos").upload(path,file,{contentType:file.type});
    if(up.error){msg("uploadMessage",up.error.message);$("uploadSubmit").disabled=false;$("progressBar").style.width="0";return;}
    let thumbnail_path=null;
    if(thumb){
      const te=(thumb.name.split(".").pop()||"png").toLowerCase().replace(/[^a-z0-9]/g,"");
      thumbnail_path=`${user.id}/${crypto.randomUUID()}.${te}`;
      const tu=await client.storage.from("local02-thumbnails").upload(thumbnail_path,thumb,{contentType:thumb.type});
      if(tu.error){await client.storage.from("local02-videos").remove([path]);msg("uploadMessage","Thumbnail upload failed: "+tu.error.message);$("uploadSubmit").disabled=false;return;}
    }
    const {error}=await client.from("videos").insert({owner_id:user.id,title,description:$("descriptionInput").value.trim(),storage_path:path,thumbnail_path});
    if(error){await client.storage.from("local02-videos").remove([path]);if(thumbnail_path)await client.storage.from("local02-thumbnails").remove([thumbnail_path]);msg("uploadMessage",error.message);}
    else{$("progressBar").style.width="100%";msg("uploadMessage","Upload complete!");$("uploadForm").reset();await loadVideos();setTimeout(()=>{show("uploadPanel",false);$("progressBar").style.width="0";msg("uploadMessage","");},1000);}
    $("uploadSubmit").disabled=false;
  });
  function filterVideos(){const term=$("searchInput").value.trim().toLowerCase();renderVideos(videos.filter(v=>(v.title+" "+(v.description||"")).toLowerCase().includes(term)));}
  $("searchButton").addEventListener("click",filterVideos); $("searchInput").addEventListener("keydown",e=>{if(e.key==="Enter")filterVideos();});

  client.auth.onAuthStateChange((_event,session)=>{setTimeout(()=>updateSession(session),0);});
  setAuthMode("login"); refreshSession();
})();