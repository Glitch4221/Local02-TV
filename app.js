
(() => {
  const $ = id => document.getElementById(id);
  const config = window.LOCAL02_CONFIG || {};

  const configured = config.supabaseUrl &&
    config.supabaseAnonKey &&
    !config.supabaseUrl.includes("YOUR_") &&
    !config.supabaseAnonKey.includes("YOUR_");

  const client = configured && window.supabase
    ? window.supabase.createClient(
        config.supabaseUrl,
        config.supabaseAnonKey
      )
    : null;

  const MAX_VIDEO = 100 * 1024 * 1024;
  const MAX_IMAGE = 5 * 1024 * 1024;

  let videos = [];
  let profile = null;
  let authMode = "login";
  let currentIngressId = null;

  const show = (id, yes) =>
    $(id).classList.toggle("hidden", !yes);

  const msg = (id, value) => {
    $(id).textContent = value || "";
  };

  const esc = value =>
    String(value ?? "").replace(/[&<>"']/g, c => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[c]));

  const initials = name =>
    (name || "U").trim().slice(0, 1).toUpperCase();

  if (!client) {
    msg(
      "authMessage",
      "Setup needed: add your Supabase URL and publishable/anon key in config.js."
    );
    $("authSubmit").disabled = true;
    return;
  }

  // AUTHENTICATION

  function setAuthMode(mode) {
    authMode = mode;

    $("loginTab").classList.toggle("active", mode === "login");
    $("signupTab").classList.toggle("active", mode === "signup");

    $("authHeading").textContent =
      mode === "login"
        ? "Log in to Local02-TV"
        : "Create your Local02-TV account";

    $("authSubmit").textContent =
      mode === "login" ? "Log in" : "Sign up";

    $("authName").classList.toggle("hidden", mode !== "signup");
    $("authName").parentElement.classList.toggle(
      "hidden",
      mode !== "signup"
    );

    $("passwordInput").autocomplete =
      mode === "login" ? "current-password" : "new-password";

    msg(
      "authMessage",
      mode === "signup"
        ? "Friends-only tip: the owner must enable sign-ups in Supabase, or invite your account first."
        : ""
    );
  }

  $("loginTab").addEventListener(
    "click",
    () => setAuthMode("login")
  );

  $("signupTab").addEventListener(
    "click",
    () => setAuthMode("signup")
  );

  // PROFILE

  async function loadProfile() {
    const {
      data: { user }
    } = await client.auth.getUser();

    if (!user) return;

    let {
      data,
      error
    } = await client
      .from("profiles")
      .select("id,display_name,avatar_path")
      .eq("id", user.id)
      .maybeSingle();

    if (error) {
      msg(
        "profileMessage",
        "Profile table setup needed: " + error.message
      );
    }

    if (!data) {
      const display_name =
        user.user_metadata?.display_name ||
        (user.email || "New creator").split("@")[0];

      const result = await client
        .from("profiles")
        .upsert({
          id: user.id,
          display_name
        })
        .select()
        .single();

      data = result.data;
    }

    profile = data || {
      id: user.id,
      display_name:
        (user.email || "Your channel").split("@")[0],
      avatar_path: null
    };

    $("profileNameDisplay").textContent =
      profile.display_name;

    $("channelNameInput").value =
      profile.display_name;

    $("sideChannelName").textContent =
      profile.display_name;

    $("profileEmail").textContent =
      user.email || "";

    const letter = initials(profile.display_name);

    $("profileAvatar").src =
      $("sideAvatar").src =
      "data:image/svg+xml," +
      encodeURIComponent(`
        <svg xmlns="http://www.w3.org/2000/svg"
             width="120" height="120">
          <rect width="100%" height="100%" fill="#b52b62"/>
          <text x="50%" y="56%"
                text-anchor="middle"
                font-size="58"
                fill="white"
                font-family="Arial">${letter}</text>
        </svg>
      `);

    if (profile.avatar_path) {
      const { data: signed } = await client.storage
        .from("local02-avatars")
        .createSignedUrl(profile.avatar_path, 1800);

      if (signed?.signedUrl) {
        $("profileAvatar").src =
          $("sideAvatar").src = signed.signedUrl;
      }
    }
  }

  async function updateSession(session) {
    const on = !!session;

    show("authPanel", !on);
    show("appPanel", on);
    show("signOutButton", on);

    $("accountLabel").textContent =
      on ? (session.user.email || "Signed in") : "Not signed in";

    if (on) {
      await loadProfile();
      await loadVideos();
    }
  }

  async function refreshSession() {
    const {
      data: { session }
    } = await client.auth.getSession();

    await updateSession(session);
  }

  $("authForm").addEventListener("submit", async e => {
    e.preventDefault();

    $("authSubmit").disabled = true;

    const email = $("emailInput").value.trim();
    const password = $("passwordInput").value;

    msg(
      "authMessage",
      authMode === "login"
        ? "Logging in…"
        : "Creating account…"
    );

    let result;

    if (authMode === "login") {
      result = await client.auth.signInWithPassword({
        email,
        password
      });
    } else {
      result = await client.auth.signUp({
        email,
        password,
        options: {
          data: {
            display_name:
              $("authName").value.trim() ||
              email.split("@")[0]
          }
        }
      });
    }

    if (result.error) {
      msg("authMessage", result.error.message);
    } else if (
      authMode === "signup" &&
      !result.data.session
    ) {
      msg(
        "authMessage",
        "Account request received. Check your email to confirm, then log in. If sign-ups are disabled, ask the owner for an invite."
      );
    } else {
      msg("authMessage", "Success!");
      await refreshSession();
    }

    $("authSubmit").disabled = false;
  });

  $("signOutButton").addEventListener("click", async () => {
    await client.auth.signOut();
    videos = [];
    await updateSession(null);
  });

  // VIDEO LOADING

  async function loadVideos() {
    $("videoGrid").innerHTML =
      '<div class="empty-state">Loading videos…</div>';

    const { data, error } = await client
      .from("videos")
      .select(
        "id,title,description,storage_path,thumbnail_path,created_at,owner_id"
      )
      .order("created_at", {
        ascending: false
      });

    if (error) {
      $("videoGrid").innerHTML =
        `<div class="empty-state">
          Could not load videos: ${esc(error.message)}.
          Did you run the v0.3 migration?
        </div>`;
      return;
    }

    videos = data || [];
    await renderVideos(videos);
  }

  // FIXED CREATOR ATTRIBUTION

  async function renderVideos(list) {
    if (!list.length) {
      $("videoGrid").innerHTML =
        '<div class="empty-state">No videos yet. Upload the first one!</div>';
      return;
    }

    // Get the actual owners of all videos.
    // Do NOT use the currently logged-in user's profile
    // as the creator of every video.

    const ownerIds = [
      ...new Set(
        list
          .map(v => v.owner_id)
          .filter(Boolean)
      )
    ];

    const creatorById = new Map();

    if (ownerIds.length) {
      const {
        data: creators,
        error: creatorError
      } = await client
        .from("profiles")
        .select("id,display_name,avatar_path")
        .in("id", ownerIds);

      if (creatorError) {
        console.warn(
          "Could not load video creator profiles:",
          creatorError.message
        );
      } else {
        (creators || []).forEach(creator => {
          creatorById.set(creator.id, creator);
        });
      }
    }

    const cards = await Promise.all(
      list.map(async v => {
        const creator =
          creatorById.get(v.owner_id) || null;

        const creatorName =
          creator?.display_name || "Local02 creator";

        const { data: videoUrl } = await client.storage
          .from("local02-videos")
          .createSignedUrl(v.storage_path, 1800);

        let thumbUrl = "";

        if (v.thumbnail_path) {
          const { data: thumbnail } = await client.storage
            .from("local02-thumbnails")
            .createSignedUrl(v.thumbnail_path, 1800);

          thumbUrl = thumbnail?.signedUrl || "";
        }

        let avatarMarkup =
          `<div class="video-avatar">${esc(
            initials(creatorName)
          )}</div>`;

        if (creator?.avatar_path) {
          const { data: avatar } = await client.storage
            .from("local02-avatars")
            .createSignedUrl(
              creator.avatar_path,
              1800
            );

          if (avatar?.signedUrl) {
            avatarMarkup =
              `<img class="video-avatar"
                    src="${esc(avatar.signedUrl)}"
                    alt="${esc(creatorName)}">`;
          }
        }

        const fallback = videoUrl?.signedUrl
          ? `<video muted preload="metadata"
                   src="${esc(videoUrl.signedUrl)}#t=1"></video>`
          : "<span>Preview unavailable</span>";

        return `
          <article class="video-card"
                   data-id="${esc(v.id)}">

            <div class="thumb">
              ${
                thumbUrl
                  ? `<img src="${esc(thumbUrl)}" alt="">`
                  : fallback
              }
              <span class="play-mark">▶</span>
            </div>

            <div class="video-meta">
              ${avatarMarkup}

              <div>
                <h3>${esc(v.title)}</h3>
                <p>${esc(creatorName)}</p>
                <p>${new Date(v.created_at).toLocaleDateString()}</p>
              </div>
            </div>
          </article>
        `;
      })
    );

    $("videoGrid").innerHTML = cards.join("");

    document.querySelectorAll(".video-card").forEach(el => {
      el.addEventListener("click", () => {
        openVideo(el.dataset.id);
      });
    });
  }

  // VIDEO PLAYBACK

  async function openVideo(id) {
    const v = videos.find(x => x.id === id);
    if (!v) return;

    const {
      data,
      error
    } = await client.storage
      .from("local02-videos")
      .createSignedUrl(v.storage_path, 1800);

    if (error || !data?.signedUrl) {
      return alert(
        "Couldn't open this video. Refresh and try again."
      );
    }

    const overlay = document.createElement("div");
    overlay.className = "video-view";

    overlay.innerHTML = `
      <div class="video-view-card">
        <button class="small-button close-view">
          Close ×
        </button>

        <video controls autoplay playsinline
               src="${esc(data.signedUrl)}"></video>

        <h2>${esc(v.title)}</h2>
        <p>${esc(v.description || "")}</p>
      </div>
    `;

    overlay.addEventListener("click", e => {
      if (
        e.target === overlay ||
        e.target.closest(".close-view")
      ) {
        overlay.remove();
      }
    });

    document.body.appendChild(overlay);
  }

  // EDIT PROFILE

  $("editProfileButton").addEventListener("click", () => {
    show("profilePanel", true);
  });

  $("closeProfileButton").addEventListener("click", () => {
    show("profilePanel", false);
  });

  $("profileForm").addEventListener("submit", async e => {
    e.preventDefault();

    const {
      data: { user }
    } = await client.auth.getUser();

    if (!user) return;

    const name = $("channelNameInput").value.trim();
    if (!name) return;

    $("profileSaveButton").disabled = true;
    msg("profileMessage", "Saving channel…");

    let avatar_path =
      profile?.avatar_path || null;

    const file = $("avatarFileInput").files[0];

    if (file) {
      if (
        file.size > MAX_IMAGE ||
        !file.type.startsWith("image/")
      ) {
        msg(
          "profileMessage",
          "Choose a PNG, JPG, or WebP image under 5 MB."
        );

        $("profileSaveButton").disabled = false;
        return;
      }

      const ext = file.name
        .split(".")
        .pop()
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "") || "png";

      avatar_path =
        `${user.id}/${crypto.randomUUID()}.${ext}`;

      const up = await client.storage
        .from("local02-avatars")
        .upload(avatar_path, file, {
          contentType: file.type
        });

      if (up.error) {
        msg("profileMessage", up.error.message);
        $("profileSaveButton").disabled = false;
        return;
      }
    }

    const {
      data,
      error
    } = await client
      .from("profiles")
      .upsert({
        id: user.id,
        display_name: name,
        avatar_path
      })
      .select()
      .single();

    if (error) {
      msg("profileMessage", error.message);
    } else {
      profile = data;
      await loadProfile();
      msg("profileMessage", "Channel saved!");
      show("profilePanel", false);
    }

    $("profileSaveButton").disabled = false;
  });

  // VIDEO UPLOADS

  $("showUploadButton").addEventListener("click", () => {
    show("uploadPanel", true);
  });

  $("closeUploadButton").addEventListener("click", () => {
    show("uploadPanel", false);
  });

  $("uploadForm").addEventListener("submit", async e => {
    e.preventDefault();

    const file = $("videoFileInput").files[0];
    const title = $("titleInput").value.trim();
    const thumb = $("thumbnailFileInput").files[0];

    if (!file || !title) return;

    if (file.size > MAX_VIDEO) {
      msg("uploadMessage", "Video is over the 100 MB limit.");
      return;
    }

    if (!file.type.startsWith("video/")) {
      msg("uploadMessage", "Choose a video file.");
      return;
    }

    if (
      thumb &&
      (
        thumb.size > MAX_IMAGE ||
        !thumb.type.startsWith("image/")
      )
    ) {
      msg(
        "uploadMessage",
        "Thumbnail must be an image under 5 MB."
      );
      return;
    }

    const {
      data: { user }
    } = await client.auth.getUser();

    if (!user) {
      msg("uploadMessage", "Please log in again.");
      return;
    }

    $("uploadSubmit").disabled = true;
    $("progressBar").style.width = "15%";
    msg("uploadMessage", "Uploading video…");

    const ext = (
      file.name.split(".").pop() || "mp4"
    ).toLowerCase().replace(/[^a-z0-9]/g, "");

    const path =
      `${user.id}/${crypto.randomUUID()}.${ext}`;

    const up = await client.storage
      .from("local02-videos")
      .upload(path, file, {
        contentType: file.type
      });

    if (up.error) {
      msg("uploadMessage", up.error.message);
      $("uploadSubmit").disabled = false;
      $("progressBar").style.width = "0";
      return;
    }

    let thumbnail_path = null;

    if (thumb) {
      const te = (
        thumb.name.split(".").pop() || "png"
      ).toLowerCase().replace(/[^a-z0-9]/g, "");

      thumbnail_path =
        `${user.id}/${crypto.randomUUID()}.${te}`;

      const tu = await client.storage
        .from("local02-thumbnails")
        .upload(thumbnail_path, thumb, {
          contentType: thumb.type
        });

      if (tu.error) {
        await client.storage
          .from("local02-videos")
          .remove([path]);

        msg(
          "uploadMessage",
          "Thumbnail upload failed: " + tu.error.message
        );

        $("uploadSubmit").disabled = false;
        return;
      }
    }

    const { error } = await client
      .from("videos")
      .insert({
        owner_id: user.id,
        title,
        description: $("descriptionInput").value.trim(),
        storage_path: path,
        thumbnail_path
      });

    if (error) {
      await client.storage
        .from("local02-videos")
        .remove([path]);

      if (thumbnail_path) {
        await client.storage
          .from("local02-thumbnails")
          .remove([thumbnail_path]);
      }

      msg("uploadMessage", error.message);
    } else {
      $("progressBar").style.width = "100%";
      msg("uploadMessage", "Upload complete!");

      $("uploadForm").reset();

      await loadVideos();

      setTimeout(() => {
        show("uploadPanel", false);
        $("progressBar").style.width = "0";
        msg("uploadMessage", "");
      }, 1000);
    }

    $("uploadSubmit").disabled = false;
  });

  // VIDEO SEARCH

  function filterVideos() {
    const term =
      $("searchInput").value.trim().toLowerCase();

    renderVideos(
      videos.filter(v =>
        (v.title + " " + (v.description || ""))
          .toLowerCase()
          .includes(term)
      )
    );
  }

  $("searchButton").addEventListener(
    "click",
    filterVideos
  );

  $("searchInput").addEventListener(
    "keydown",
    e => {
      if (e.key === "Enter") filterVideos();
    }
  );

  // OBS LIVEKIT INGRESS

  const liveForm = $("liveForm");

  if (liveForm) {
    liveForm.addEventListener("submit", async e => {
      e.preventDefault();

      const title = $("liveTitle").value.trim();
      const protocol = $("liveProtocol").value;

      if (!title) return;

      $("createLiveButton").disabled = true;

      msg(
        "liveMessage",
        "Creating secure OBS connection…"
      );

      show("obsSettings", false);

      const {
        data,
        error
      } = await client.functions.invoke(
        "livekit-ingress",
        {
          body: {
            title,
            protocol
          }
        }
      );

      $("createLiveButton").disabled = false;

      if (error || !data?.url) {
        msg(
          "liveMessage",
          error?.message ||
          data?.error ||
          "Could not create the OBS connection. Check Edge Function deployment and secrets."
        );

        return;
      }

      currentIngressId = data.ingressId;

      $("obsServer").value = data.url;
      $("obsKey").value = data.streamKey || "";

      show("obsKeyWrap", protocol === "rtmp");
      show("obsSettings", true);

      msg(
        "liveMessage",
        "Connection created. Open OBS and enter the settings below."
      );
    });

    $("copyObsSettings").addEventListener(
      "click",
      async () => {
        const protocol =
          $("liveProtocol").value.toUpperCase();

        const text =
          protocol === "RTMP"
            ? `Service: Custom
Server: ${$("obsServer").value}
Stream Key: ${$("obsKey").value}`
            : `Service: WHIP
WHIP Server: ${$("obsServer").value}`;

        try {
          await navigator.clipboard.writeText(text);
          msg("liveMessage", "OBS settings copied.");
        } catch {
          msg(
            "liveMessage",
            "Clipboard unavailable. Copy the fields manually."
          );
        }
      }
    );

    $("endLiveButton").addEventListener(
      "click",
      async () => {
        if (!currentIngressId) return;

        $("endLiveButton").disabled = true;

        const { error } = await client.functions.invoke(
          "livekit-end-ingress",
          {
            body: {
              ingressId: currentIngressId
            }
          }
        );

        $("endLiveButton").disabled = false;

        if (error) {
          msg(
            "liveMessage",
            "Could not end the connection: " + error.message
          );
          return;
        }

        currentIngressId = null;

        show("obsSettings", false);

        msg(
          "liveMessage",
          "Broadcast connection ended."
        );
      }
    );
  }

  // SESSION INITIALIZATION

  client.auth.onAuthStateChange(
    (_event, session) => {
      setTimeout(
        () => updateSession(session),
        0
      );
    }
  );

  setAuthMode("login");
  refreshSession();
})();
