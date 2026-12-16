(() => {
  const $ = (id) => document.getElementById(id);
  const config = window.LOCAL02_CONFIG || {};
  const configured = config.supabaseUrl && config.supabaseAnonKey &&
    !config.supabaseUrl.includes("YOUR_") && !config.supabaseAnonKey.includes("YOUR_");
  const client = configured && window.supabase
    ? window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey)
    : null;
  const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
  const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
  let allVideos = [];
  let currentUser = null;
  let currentProfile = null;

  const show = (id, visible) => $(id).classList.toggle("hidden", !visible);
  const setMessage = (id, message) => { $(id).textContent = message || ""; };
  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[c]));

  if (!client) {
    $("authMessage").textContent = "Setup needed: add your Supabase URL and publishable/anon key in config.js.";
    $("loginForm").querySelector("button").disabled = true;
    return;
  }

  async function refreshSession() {
    const { data: { session } } = await client.auth.getSession();
    await updateSession(session);
  }

  async function updateSession(session) {
    const signedIn = !!session;
    currentUser = session?.user || null;
    show("authPanel", !signedIn);
    show("appPanel", signedIn);
    show("signOutButton", signedIn);
    $("accountLabel").textContent = signedIn ? (session.user.email || "Signed in") : "Not signed in";
    if (signedIn) {
      await loadProfile();
      await loadVideos();
    } else {
      currentProfile = null;
      allVideos = [];
    }
  }

  $("loginForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    setMessage("authMessage", "Signing in…");
    const { error } = await client.auth.signInWithPassword({
      email: $("emailInput").value.trim(),
      password: $("passwordInput").value
    });
    setMessage("authMessage", error ? error.message : "Signed in!");
    if (!error) await refreshSession();
  });

  $("signOutButton").addEventListener("click", async () => {
    await client.auth.signOut();
    await updateSession(null);
  });

  $("showUploadButton").addEventListener("click", () => show("uploadPanel", true));
  $("closeUploadButton").addEventListener("click", () => show("uploadPanel", false));
  $("editProfileButton").addEventListener("click", () => {
    $("channelNameInput").value = currentProfile?.channel_name || "GooberThe_Guy02";
    show("profilePanel", true);
  });
  $("closeProfileButton").addEventListener("click", () => show("profilePanel", false));

  async function getSignedImage(path, bucket) {
    if (!path) return null;
    const { data } = await client.storage.from(bucket).createSignedUrl(path, 60 * 30);
    return data?.signedUrl || null;
  }

  async function loadProfile() {
    const { data, error } = await client.from("profiles")
      .select("id,channel_name,avatar_path")
      .eq("id", currentUser.id).maybeSingle();
    if (error) {
      setMessage("profileMessage", "Profile table setup needed: " + error.message);
      currentProfile = null;
      return;
    }
    currentProfile = data;
    if (!data) {
      const { data: inserted, error: insertError } = await client.from("profiles").insert({
        id: currentUser.id, channel_name: "GooberThe_Guy02"
      }).select().single();
      if (!insertError) currentProfile = inserted;
    }
    const name = currentProfile?.channel_name || "GooberThe_Guy02";
    $("channelName").textContent = name;
    $("channelNameInput").value = name;
    const avatarUrl = await getSignedImage(currentProfile?.avatar_path, "local02-avatars");
    $("channelAvatar").innerHTML = avatarUrl ? `<img src="${escapeHtml(avatarUrl)}" alt="Channel profile picture">` : "G";
  }

  $("profileForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!currentUser) return;
    const name = $("channelNameInput").value.trim();
    const imageFile = $("avatarFileInput").files[0];
    if (!name) { setMessage("profileMessage", "Please enter a channel name."); return; }
    if (imageFile && imageFile.size > MAX_IMAGE_BYTES) {
      setMessage("profileMessage", "Profile picture must be 5 MB or smaller."); return;
    }
    if (imageFile && !["image/png","image/jpeg","image/webp"].includes(imageFile.type)) {
      setMessage("profileMessage", "Use a PNG, JPG, or WebP image."); return;
    }
    $("profileSaveButton").disabled = true;
    setMessage("profileMessage", "Saving profile…");
    let avatarPath = currentProfile?.avatar_path || null;
    if (imageFile) {
      const ext = imageFile.type === "image/png" ? "png" : imageFile.type === "image/webp" ? "webp" : "jpg";
      const nextPath = `${currentUser.id}/${crypto.randomUUID()}.${ext}`;
      const { error: uploadError } = await client.storage.from("local02-avatars")
        .upload(nextPath, imageFile, { contentType: imageFile.type, upsert: false });
      if (uploadError) {
        setMessage("profileMessage", uploadError.message);
        $("profileSaveButton").disabled = false; return;
      }
      avatarPath = nextPath;
    }
    const { data, error } = await client.from("profiles").upsert({
      id: currentUser.id, channel_name: name, avatar_path: avatarPath
    }).select().single();
    if (error) {
      setMessage("profileMessage", error.message);
    } else {
      currentProfile = data;
      await loadProfile();
      setMessage("profileMessage", "Profile saved!");
      $("avatarFileInput").value = "";
      setTimeout(() => show("profilePanel", false), 900);
    }
    $("profileSaveButton").disabled = false;
  });

  async function loadVideos() {
    $("videoGrid").innerHTML = '<div class="empty-state">Loading videos…</div>';
    const { data, error } = await client.from("videos")
      .select("id,title,description,storage_path,thumbnail_path,created_at,owner_id")
      .order("created_at", { ascending: false });
    if (error) {
      $("videoGrid").innerHTML = '<div class="empty-state">Could not load videos: ' + escapeHtml(error.message) + '</div>';
      return;
    }
    allVideos = data || [];
    renderVideos(allVideos);
  }

  async function renderVideos(videos) {
    if (!videos.length) {
      $("videoGrid").innerHTML = '<div class="empty-state">No videos yet. Upload the first one!</div>';
      return;
    }
    const cards = await Promise.all(videos.map(async (video) => {
      const thumbUrl = await getSignedImage(video.thumbnail_path, "local02-thumbnails");
      const videoUrl = video.thumbnail_path ? null : await getSignedImage(video.storage_path, "local02-videos");
      const thumb = thumbUrl
        ? `<img src="${escapeHtml(thumbUrl)}" alt="">`
        : videoUrl
          ? `<video preload="metadata" src="${escapeHtml(videoUrl)}#t=0.5"></video><span class="play-mark">▶</span>`
          : '<span class="fallback-thumb">▶</span>';
      return `<article class="video-card" data-id="${escapeHtml(video.id)}">
        <div class="thumb">${thumb}</div>
        <div class="video-meta"><div class="video-avatar">${currentProfile?.avatar_path ? '<span>G</span>' : 'G'}</div><div><h3>${escapeHtml(video.title)}</h3><p>${escapeHtml(currentProfile?.channel_name || "GooberThe_Guy02")}</p><p>${new Date(video.created_at).toLocaleDateString()}</p></div></div>
      </article>`;
    }));
    $("videoGrid").innerHTML = cards.join("");
    document.querySelectorAll(".video-card").forEach(card => {
      card.addEventListener("click", () => openVideo(card.dataset.id));
    });
  }

  async function openVideo(id) {
    const video = allVideos.find(item => item.id === id);
    if (!video) return;
    const { data, error } = await client.storage.from("local02-videos")
      .createSignedUrl(video.storage_path, 60 * 30);
    if (error || !data?.signedUrl) return alert("Couldn't open this video. Please refresh and try again.");
    const overlay = document.createElement("div");
    overlay.className = "video-view";
    overlay.innerHTML = `<div class="video-view-card"><button class="small-button close-view">Close ×</button><video controls autoplay playsinline src="${escapeHtml(data.signedUrl)}"></video><h2>${escapeHtml(video.title)}</h2><p>${escapeHtml(video.description || "")}</p></div>`;
    overlay.addEventListener("click", (event) => { if (event.target === overlay || event.target.closest(".close-view")) overlay.remove(); });
    document.body.appendChild(overlay);
  }

  $("uploadForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const file = $("videoFileInput").files[0];
    const thumbFile = $("thumbnailFileInput").files[0];
    const title = $("titleInput").value.trim();
    if (!file || !title) return;
    if (file.size > MAX_VIDEO_BYTES) { setMessage("uploadMessage", "Video is over the 100 MB limit."); return; }
    if (!file.type.startsWith("video/")) { setMessage("uploadMessage", "Please choose a video file."); return; }
    if (thumbFile && thumbFile.size > MAX_IMAGE_BYTES) { setMessage("uploadMessage", "Thumbnail must be 5 MB or smaller."); return; }
    if (thumbFile && !["image/png","image/jpeg","image/webp"].includes(thumbFile.type)) { setMessage("uploadMessage", "Thumbnail must be PNG, JPG, or WebP."); return; }
    const { data: { user } } = await client.auth.getUser();
    if (!user) { setMessage("uploadMessage", "Please sign in again."); return; }
    const ext = (file.name.split(".").pop() || "mp4").toLowerCase().replace(/[^a-z0-9]/g, "");
    const path = `${user.id}/${crypto.randomUUID()}.${ext}`;
    $("uploadSubmit").disabled = true;
    $("progressBar").style.width = "15%";
    setMessage("uploadMessage", "Uploading video…");
    const { error: storageError } = await client.storage.from("local02-videos")
      .upload(path, file, { contentType: file.type, upsert: false });
    if (storageError) {
      setMessage("uploadMessage", storageError.message); $("uploadSubmit").disabled = false; $("progressBar").style.width = "0"; return;
    }
    let thumbnailPath = null;
    if (thumbFile) {
      const thumbExt = thumbFile.type === "image/png" ? "png" : thumbFile.type === "image/webp" ? "webp" : "jpg";
      thumbnailPath = `${user.id}/${crypto.randomUUID()}.${thumbExt}`;
      const { error: thumbError } = await client.storage.from("local02-thumbnails")
        .upload(thumbnailPath, thumbFile, { contentType: thumbFile.type, upsert: false });
      if (thumbError) {
        await client.storage.from("local02-videos").remove([path]);
        setMessage("uploadMessage", "Thumbnail upload failed: " + thumbError.message);
        $("uploadSubmit").disabled = false; $("progressBar").style.width = "0"; return;
      }
    }
    $("progressBar").style.width = "80%";
    const { error: dbError } = await client.from("videos").insert({
      owner_id: user.id, title, description: $("descriptionInput").value.trim(),
      storage_path: path, thumbnail_path: thumbnailPath
    });
    if (dbError) {
      await client.storage.from("local02-videos").remove([path]);
      if (thumbnailPath) await client.storage.from("local02-thumbnails").remove([thumbnailPath]);
      setMessage("uploadMessage", "Video record failed: " + dbError.message);
    } else {
      $("progressBar").style.width = "100%";
      setMessage("uploadMessage", "Upload complete!");
      $("uploadForm").reset();
      await loadVideos();
      setTimeout(() => { show("uploadPanel", false); $("progressBar").style.width = "0"; setMessage("uploadMessage", ""); }, 1200);
    }
    $("uploadSubmit").disabled = false;
  });

  function filterVideos() {
    const term = $("searchInput").value.trim().toLowerCase();
    renderVideos(allVideos.filter(v => (v.title + " " + (v.description || "")).toLowerCase().includes(term)));
  }
  $("searchButton").addEventListener("click", filterVideos);
  $("searchInput").addEventListener("keydown", e => { if (e.key === "Enter") filterVideos(); });

  client.auth.onAuthStateChange((_event, session) => {
    setTimeout(() => updateSession(session), 0);
  });
  refreshSession();
})();
