
const SUPABASE_URL = "https://pmtnlbojrccnxufvcjtc.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_pSEtaO0eBAz2XGXUFMeFtQ_6JA0o1HX";

const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY
);

const STORAGE_BUCKET = "coari-files";

let currentUser = null;
let projects = [];
let activeConversationId = null;
let conversations = [];

// =====================================
// MENU UTAMA
// =====================================

const tabs = [...document.querySelectorAll(".tab")];
const panels = [...document.querySelectorAll(".panel")];

tabs.forEach(tab => {
  tab.addEventListener("click", () => {
    tabs.forEach(t => t.classList.toggle("active", t === tab));
    panels.forEach(p =>
      p.classList.toggle("active", p.id === tab.dataset.tab)
    );
    document.getElementById("sidebar")?.classList.remove("open");
  });
});

// SIDEBAR
document.getElementById("menuToggle")?.addEventListener("click", () => {
  document.getElementById("sidebar")?.classList.toggle("open");
});

document.getElementById("newChatTop")?.addEventListener("click", () => {
  createNewConversation();
});

document.getElementById("sidebarNewChat")?.addEventListener("click", () => {
  createNewConversation();
  document.getElementById("sidebar")?.classList.remove("open");
});

// =====================================
// PROJEK BAHARU
// =====================================

const showNewProject = document.getElementById("showNewProject");
const newProjectForm = document.getElementById("newProjectForm");
const newProjectTitle = document.getElementById("newProjectTitle");
const newProjectBody = document.getElementById("newProjectBody");
const saveNewProject = document.getElementById("saveNewProject");
const cancelNewProject = document.getElementById("cancelNewProject");

showNewProject?.addEventListener("click", () => {
  if (!currentUser) {
    alert("Sila log masuk sebelum mencipta projek.");
    return;
  }

  newProjectForm.classList.remove("hidden");
  newProjectTitle.focus();
});

cancelNewProject?.addEventListener("click", () => {
  newProjectForm.classList.add("hidden");
  newProjectTitle.value = "";
  newProjectBody.value = "";
});

saveNewProject?.addEventListener("click", async () => {
  const title = newProjectTitle.value.trim();
  const body = newProjectBody.value.trim();

  if (!title) {
    alert("Sila masukkan nama projek.");
    return;
  }

  saveNewProject.disabled = true;
  saveNewProject.textContent = "Sedang menyimpan...";

  const success = await saveProject(title, body);

  saveNewProject.disabled = false;
  saveNewProject.textContent = "Simpan Projek";

  if (success) {
    newProjectTitle.value = "";
    newProjectBody.value = "";
    newProjectForm.classList.add("hidden");
  }
});

// =====================================
// SUSUN DAN PAPAR PROJEK
// =====================================

function getSortedProjects() {
  const sort = document.getElementById("projectSort")?.value || "newest";
  const sorted = [...projects];

  if (sort === "oldest") {
    sorted.sort((a, b) =>
      new Date(a.created_at) - new Date(b.created_at)
    );
  } else if (sort === "az") {
    sorted.sort((a, b) =>
      (a.title || "").localeCompare(b.title || "", "ms", {
        sensitivity: "base"
      })
    );
  } else {
    sorted.sort((a, b) =>
      new Date(b.created_at) - new Date(a.created_at)
    );
  }

  return sorted;
}

function renderProjects() {
  const el = document.getElementById("projectList");
  if (!el) return;

  el.innerHTML = "";

  if (!currentUser) {
    el.textContent = "Log masuk untuk melihat projek anda.";
    return;
  }

  const search = document.createElement("input");
  search.type = "search";
  search.placeholder = "Cari projek anda...";
  search.style.width = "100%";
  search.style.padding = "12px";
  search.style.marginBottom = "12px";
  search.style.boxSizing = "border-box";

  el.append(search);

  const list = document.createElement("div");
  el.append(list);

  const sortedProjects = getSortedProjects();

  if (!sortedProjects.length) {
    list.textContent = "Belum ada projek disimpan.";
    return;
  }

  const cards = [];

  sortedProjects.forEach(p => {
    const d = document.createElement("div");
    d.className = "project";

    const b = document.createElement("strong");
    b.textContent = p.title;

    const q = document.createElement("p");
    q.textContent = p.body || "";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.textContent = "Edit";
    editBtn.addEventListener("click", () => editProject(p));

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.textContent = "Padam";
    deleteBtn.addEventListener("click", () => deleteProject(p));

    const fileSection = document.createElement("div");
    fileSection.style.marginTop = "15px";
    fileSection.style.paddingTop = "12px";
    fileSection.style.borderTop = "1px solid #444";

    const fileHeading = document.createElement("h4");
    fileHeading.textContent = "Fail Projek";

    const fileInput = document.createElement("input");
    fileInput.type = "file";
    fileInput.multiple = true;
    fileInput.accept = "image/*,.pdf,.doc,.docx,.txt,.xls,.xlsx,.ppt,.pptx";

    const uploadBtn = document.createElement("button");
    uploadBtn.type = "button";
    uploadBtn.textContent = "Upload Fail";

    const fileStatus = document.createElement("p");
    const fileList = document.createElement("div");

    uploadBtn.addEventListener("click", async () => {
      const selectedFiles = [...fileInput.files];

      if (!selectedFiles.length) {
        fileStatus.textContent = "Pilih fail dahulu.";
        return;
      }

      uploadBtn.disabled = true;
      uploadBtn.textContent = "Sedang upload...";

      let successCount = 0;

      for (const file of selectedFiles) {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const filePath =
          `${currentUser.id}/${p.id}/${Date.now()}_${safeName}`;

        const { error } = await supabaseClient.storage
          .from(STORAGE_BUCKET)
          .upload(filePath, file, { upsert: false });

        if (error) {
          fileStatus.textContent = "Ralat upload: " + error.message;
        } else {
          successCount++;
        }
      }

      uploadBtn.disabled = false;
      uploadBtn.textContent = "Upload Fail";
      fileInput.value = "";

      if (successCount > 0) {
        fileStatus.textContent =
          successCount + " fail berjaya dimuat naik.";
      }

      await loadProjectFiles(p, fileList);
    });

    fileSection.append(
      fileHeading,
      fileInput,
      uploadBtn,
      fileStatus,
      fileList
    );

    d.append(b, q, editBtn, deleteBtn, fileSection);

    d.dataset.search =
      ((p.title || "") + " " + (p.body || "")).toLowerCase();

    list.append(d);
    cards.push(d);

    loadProjectFiles(p, fileList);
  });

  const noResult = document.createElement("p");
  noResult.textContent = "Tiada projek dijumpai.";
  noResult.style.display = "none";
  list.append(noResult);

  search.addEventListener("input", () => {
    const keyword = search.value.trim().toLowerCase();
    let found = 0;

    cards.forEach(card => {
      const match = card.dataset.search.includes(keyword);
      card.style.display = match ? "" : "none";
      if (match) found++;
    });

    noResult.style.display = found === 0 ? "" : "none";
  });
}

// =====================================
// FAIL PROJEK
// =====================================

async function loadProjectFiles(project, container) {
  if (!currentUser) return;

  container.innerHTML = "";

  const folder = `${currentUser.id}/${project.id}`;

  const { data, error } = await supabaseClient.storage
    .from(STORAGE_BUCKET)
    .list(folder, {
      limit: 100,
      sortBy: { column: "created_at", order: "desc" }
    });

  if (error) {
    container.textContent =
      "Gagal memuatkan senarai fail: " + error.message;
    return;
  }

  if (!data || data.length === 0) {
    container.textContent = "Belum ada fail.";
    return;
  }

  data.forEach(file => {
    if (!file.name) return;

    const filePath = `${folder}/${file.name}`;
    const row = document.createElement("div");
    row.style.marginTop = "10px";

    const name = document.createElement("span");
    name.textContent = file.name + " ";

    const openBtn = document.createElement("button");
    openBtn.type = "button";
    openBtn.textContent = "Buka";

    openBtn.addEventListener("click", async () => {
      const { data: signedData, error: signedError } =
        await supabaseClient.storage
          .from(STORAGE_BUCKET)
          .createSignedUrl(filePath, 60);

      if (signedError) {
        alert("Gagal membuka fail: " + signedError.message);
        return;
      }

      window.open(signedData.signedUrl, "_blank");
    });

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.textContent = "Padam";

    removeBtn.addEventListener("click", async () => {
      if (!confirm("Padam fail ini?")) return;

      const { error: removeError } = await supabaseClient.storage
        .from(STORAGE_BUCKET)
        .remove([filePath]);

      if (removeError) {
        alert("Gagal memadam fail: " + removeError.message);
        return;
      }

      await loadProjectFiles(project, container);
    });

    row.append(name, openBtn, removeBtn);
    container.append(row);
  });
}

document.getElementById("projectSort")?.addEventListener("change", () => {
  renderProjects();
});

async function loadProjects() {
  if (!currentUser) {
    projects = [];
    renderProjects();
    return;
  }

  const { data, error } = await supabaseClient
    .from("projects")
    .select("id, title, body, created_at")
    .eq("user_id", currentUser.id)
    .order("created_at", { ascending: false });

  if (error) {
    console.error(error);
    return;
  }

  projects = data || [];
  renderProjects();
}

async function saveProject(title, body) {
  if (!currentUser) {
    alert("Sila log masuk sebelum menyimpan projek.");
    return false;
  }

  const { data, error } = await supabaseClient
    .from("projects")
    .insert({
      user_id: currentUser.id,
      title,
      body
    })
    .select()
    .single();

  if (error) {
    alert("Projek gagal disimpan: " + error.message);
    return false;
  }

  projects.unshift(data);
  renderProjects();
  alert("Projek berjaya disimpan!");
  return true;
}

async function editProject(p) {
  const newBody = prompt("Ubah kandungan projek:", p.body || "");

  if (newBody === null) return;

  const { data, error } = await supabaseClient
    .from("projects")
    .update({ body: newBody })
    .eq("id", p.id)
    .eq("user_id", currentUser.id)
    .select()
    .single();

  if (error) {
    alert("Gagal mengedit projek: " + error.message);
    return;
  }

  projects = projects.map(item =>
    item.id === p.id ? data : item
  );

  renderProjects();
  alert("Projek berjaya dikemaskini!");
}

async function deleteProject(p) {
  if (!confirm(
    "Adakah anda pasti mahu padam projek ini? Fail dalam projek juga perlu dipadam."
  )) return;

  const { error } = await supabaseClient
    .from("projects")
    .delete()
    .eq("id", p.id)
    .eq("user_id", currentUser.id);

  if (error) {
    alert("Gagal memadam projek: " + error.message);
    return;
  }

  projects = projects.filter(item => item.id !== p.id);
  renderProjects();
  alert("Projek berjaya dipadam. Semak Storage jika ada fail tertinggal.");
}

// =====================================
// PAPAR MESEJ CHAT
// =====================================

function addChatBubble(role, content) {
  const log = document.getElementById("chatLog");
  if (!log) return;

  log.querySelector(".welcome-message")?.remove();

  const bubble = document.createElement("div");
  bubble.className =
    role === "user" ? "bubble user" : "bubble bot";

  bubble.textContent = content;
  log.append(bubble);
  log.scrollTop = log.scrollHeight;
}

// =====================================
// SEJARAH CHAT DALAM SIDEBAR
// =====================================

function setupChatHistoryUI() {
  const list = document.getElementById("sidebarConversationList");
  if (!list) return;
}

// =====================================
// CIPTA PERBUALAN
// =====================================

async function createConversation(title = "Perbualan baharu") {
  if (!currentUser) return null;

  const { data, error } = await supabaseClient
    .from("conversations")
    .insert({
      user_id: currentUser.id,
      title
    })
    .select()
    .single();

  if (error) {
    console.error("Gagal mencipta perbualan:", error);
    alert("Gagal mencipta chat baharu: " + error.message);
    return null;
  }

  activeConversationId = data.id;
  await loadConversations();
  return data;
}

async function createNewConversation() {
  if (!currentUser) {
    alert("Sila log masuk dahulu.");
    return;
  }

  const log = document.getElementById("chatLog");

  if (activeConversationId) {
    const { data, error } = await supabaseClient
      .from("chat_history")
      .select("id")
      .eq("user_id", currentUser.id)
      .eq("conversation_id", activeConversationId)
      .limit(1);

    if (!error && (!data || data.length === 0)) {
      if (log) log.innerHTML = "";
      addChatBubble("assistant", "Hai! Saya COARI AI. Apa yang boleh saya bantu?");
      return;
    }
  }

  const conversation = await createConversation();
  if (!conversation) return;

  if (log) log.innerHTML = "";
  addChatBubble("assistant", "Hai! Saya COARI AI. Apa yang boleh saya bantu?");
}

// =====================================
// SIMPAN MESEJ CHAT
// =====================================

async function saveChatMessage(role, content) {
  if (!currentUser || !activeConversationId) return;

  const { error } = await supabaseClient
    .from("chat_history")
    .insert({
      user_id: currentUser.id,
      conversation_id: activeConversationId,
      role,
      content
    });

  if (error) {
    console.error("Gagal menyimpan chat:", error);
    return;
  }

  await supabaseClient
    .from("conversations")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", activeConversationId)
    .eq("user_id", currentUser.id);
}

// =====================================
// MUAT SEJARAH PERBUALAN
// =====================================

async function loadConversations() {
  const list = document.getElementById("sidebarConversationList");
  if (!list) return;

  if (!currentUser) {
    list.textContent = "Log masuk untuk melihat sejarah.";
    conversations = [];
    return;
  }

  setupChatHistoryUI();

  const { data, error } = await supabaseClient
    .from("conversations")
    .select("id, title, updated_at")
    .eq("user_id", currentUser.id)
    .order("updated_at", { ascending: false });

  if (error) {
    console.error("Gagal memuatkan perbualan:", error);
    list.textContent = "Gagal memuatkan sejarah perbualan.";
    return;
  }

  conversations = data || [];
  list.innerHTML = "";

  if (!conversations.length) {
    list.textContent = "Belum ada perbualan.";
    activeConversationId = null;
    return;
  }

  conversations.forEach(conversation => {
    const row = document.createElement("div");
    row.className = "conversation-row";

    const openButton = document.createElement("button");
    openButton.type = "button";
    openButton.textContent =
      conversation.title || "Perbualan baharu";
    openButton.className = "conversation-open";

    openButton.addEventListener("click", () => {
      openConversation(conversation.id);
      document.getElementById("sidebar")?.classList.remove("open");
    });

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.textContent = "🗑️";
    deleteButton.title = "Padam perbualan";
    deleteButton.className = "conversation-delete";

    deleteButton.addEventListener("click", () => {
      deleteConversation(conversation);
    });

    row.append(openButton, deleteButton);
    list.append(row);
  });
}

// =====================================
// PADAM PERBUALAN
// =====================================

async function deleteConversation(conversation) {
  if (!currentUser) return;

  const title = conversation.title || "Perbualan baharu";

  if (!confirm(
    `Padam perbualan "${title}"?\n\nSemua mesej dalam perbualan ini juga akan dipadam.`
  )) return;

  const { error } = await supabaseClient
    .from("conversations")
    .delete()
    .eq("id", conversation.id)
    .eq("user_id", currentUser.id);

  if (error) {
    alert("Gagal memadam perbualan: " + error.message);
    return;
  }

  if (activeConversationId === conversation.id) {
    activeConversationId = null;

    const log = document.getElementById("chatLog");
    if (log) log.innerHTML = "";

    addChatBubble("assistant", "Perbualan telah dipadam. Mulakan chat baharu.");
  }

  await loadConversations();
  alert("Perbualan berjaya dipadam.");
}

// =====================================
// BUKA PERBUALAN LAMA
// =====================================

async function openConversation(conversationId) {
  if (!currentUser) return;

  activeConversationId = conversationId;

  const log = document.getElementById("chatLog");
  if (!log) return;

  log.innerHTML = "";

  const { data, error } = await supabaseClient
    .from("chat_history")
    .select("role, content, created_at")
    .eq("user_id", currentUser.id)
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true });

  if (error) {
    console.error("Gagal membuka perbualan:", error);
    addChatBubble("assistant", "Gagal membuka perbualan ini.");
    return;
  }

  if (!data || !data.length) {
    addChatBubble("assistant", "Perbualan ini masih kosong.");
  } else {
    data.forEach(message =>
      addChatBubble(message.role, message.content)
    );
  }

  await loadConversations();
}

// =====================================
// MUAT SEJARAH CHAT
// =====================================

async function loadChatHistory() {
  if (!currentUser) {
    activeConversationId = null;
    conversations = [];

    const log = document.getElementById("chatLog");
    if (log) {
      log.innerHTML = "";
      addChatBubble(
        "assistant",
        "Log masuk untuk menyimpan sejarah perbualan anda."
      );
    }

    await loadConversations();
    return;
  }

  await loadConversations();

  if (conversations.length) {
    await openConversation(conversations[0].id);
  } else {
    const log = document.getElementById("chatLog");
    if (log) {
      log.innerHTML = "";
      addChatBubble(
        "assistant",
        "Hai! Saya COARI AI. Apa yang boleh saya bantu?"
      );
    }
  }
}

// =====================================
// AI CHAT
// =====================================

document.getElementById("chatForm")?.addEventListener("submit", async e => {
  e.preventDefault();

  const input = document.getElementById("chatInput");
  const submitButton = e.target.querySelector('button[type="submit"]');
  const question = input.value.trim();

  if (!question) return;

  if (!currentUser) {
    alert("Sila log masuk untuk menggunakan dan menyimpan sejarah chat.");
    return;
  }

  if (!activeConversationId) {
    const conversation = await createConversation(question.slice(0, 60));
    if (!conversation) return;
  }

  const isFirstMessage = !conversations.some(
    item => item.id === activeConversationId &&
    item.title !== "Perbualan baharu"
  );

  if (isFirstMessage) {
    await supabaseClient
      .from("conversations")
      .update({ title: question.slice(0, 60) })
      .eq("id", activeConversationId)
      .eq("user_id", currentUser.id);
  }

  addChatBubble("user", question);
  input.value = "";

  if (submitButton) {
    submitButton.disabled = true;
    submitButton.textContent = "Sedang berfikir...";
  }

  try {
    await saveChatMessage("user", question);

    const { data: chatMessages, error: historyError } =
      await supabaseClient
        .from("chat_history")
        .select("role, content, created_at")
        .eq("user_id", currentUser.id)
        .eq("conversation_id", activeConversationId)
        .order("created_at", { ascending: true });

    if (historyError) throw historyError;

    const conversationMessages = (chatMessages || [])
      .slice(-30)
      .map(message => ({
        role: message.role,
        content: message.content
      }));

    const { data, error } = await supabaseClient.functions.invoke(
      "coari-ai",
      { body: { messages: conversationMessages } }
    );

    if (error) throw error;

    const answer = data?.response;
    if (!answer) throw new Error("AI tidak memberikan jawapan.");

    addChatBubble("assistant", answer);
    await saveChatMessage("assistant", answer);
    await loadConversations();

  } catch (error) {
    console.error("Ralat COARI AI:", error);
    addChatBubble(
      "assistant",
      "Maaf, COARI AI belum dapat menjawab. Sila cuba lagi. Ralat: " +
      (error.message || "Tidak diketahui")
    );
  } finally {
    if (submitButton) {
      submitButton.disabled = false;
      submitButton.textContent = "➤";
    }
  }
});

// =====================================
// AI MUSIC - JANA LIRIK + BUTANG TINDAKAN
// =====================================

let latestGeneratedLyrics = "";

function setupLyricsActionButtons(result) {
  let toolbar = document.getElementById("lyricsActionButtons");
  if (toolbar) return toolbar;

  toolbar = document.createElement("div");
  toolbar.id = "lyricsActionButtons";
  toolbar.style.cssText = "display:none;flex-wrap:wrap;gap:10px;margin:14px 0;align-items:center;";

  function makeButton(label) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.style.cssText = "padding:11px 15px;border-radius:10px;border:1px solid #7760d8;background:#292044;color:#fff;font-weight:600;cursor:pointer;";
    return button;
  }

  const copyButton = makeButton("📋 Salin Lirik");
  const saveButton = makeButton("💾 Simpan ke Projek");
  const shareButton = makeButton("↗ Kongsi");

  copyButton.addEventListener("click", async () => {
    if (!latestGeneratedLyrics) return;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(latestGeneratedLyrics);
      } else {
        const temp = document.createElement("textarea");
        temp.value = latestGeneratedLyrics;
        temp.style.position = "fixed";
        temp.style.opacity = "0";
        document.body.appendChild(temp);
        temp.select();
        const copied = document.execCommand("copy");
        temp.remove();
        if (!copied) throw new Error("Salinan tidak berjaya");
      }
      copyButton.textContent = "✓ Lirik disalin";
      setTimeout(() => { copyButton.textContent = "📋 Salin Lirik"; }, 1800);
    } catch (error) {
      alert("Tidak dapat menyalin lirik. Sila cuba lagi.");
    }
  });

  saveButton.addEventListener("click", async () => {
    if (!latestGeneratedLyrics) return;
    if (!currentUser) {
      alert("Sila log masuk sebelum menyimpan lirik.");
      return;
    }
    const songTitle = document.getElementById("songTitle")?.value.trim();
    saveButton.disabled = true;
    saveButton.textContent = "Sedang menyimpan...";
    const saved = await saveProject(songTitle || "Lirik lagu COARI", latestGeneratedLyrics);
    saveButton.disabled = false;
    saveButton.textContent = saved ? "✓ Disimpan ke Projek" : "💾 Simpan ke Projek";
    if (saved) setTimeout(() => { saveButton.textContent = "💾 Simpan ke Projek"; }, 1800);
  });

  shareButton.addEventListener("click", async () => {
    if (!latestGeneratedLyrics) return;
    const songTitle = document.getElementById("songTitle")?.value.trim() || "Lirik lagu COARI";
    const shareText = songTitle + "\n\n" + latestGeneratedLyrics;
    try {
      if (navigator.share) {
        await navigator.share({ title: songTitle, text: shareText });
      } else if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(shareText);
        alert("Lirik disalin. Anda boleh tampal ke WhatsApp atau aplikasi lain.");
      } else {
        alert("Fungsi kongsi tidak disokong. Gunakan butang Salin Lirik.");
      }
    } catch (error) {
      if (error.name !== "AbortError") alert("Lirik tidak dapat dikongsi sekarang.");
    }
  });

  toolbar.append(copyButton, saveButton, shareButton);
  result.insertAdjacentElement("beforebegin", toolbar);
  return toolbar;
}

document.getElementById("createLyrics")?.addEventListener("click", async () => {
  const title = document.getElementById("songTitle")?.value.trim();
  const style = document.getElementById("songStyle")?.value;
  const mood = document.getElementById("songMood")?.value;
  const idea = document.getElementById("songIdea")?.value.trim();
  const result = document.getElementById("lyricsResult");
  const button = document.getElementById("createLyrics");

  if (!result || !button) return;
  const actionButtons = setupLyricsActionButtons(result);
  actionButtons.style.display = "none";
  latestGeneratedLyrics = "";

  if (!currentUser) {
    alert("Sila log masuk untuk menggunakan AI Music.");
    return;
  }

  if (!idea) {
    result.textContent = "Sila masukkan idea atau cerita lagu dahulu.";
    result.classList.remove("hidden");
    return;
  }

  button.disabled = true;
  button.textContent = "Sedang mencipta lirik...";
  result.textContent = "COARI AI sedang menulis lirik lagu anda...";
  result.classList.remove("hidden");

  try {
    const prompt =
      "Tulis lirik lagu asli dalam Bahasa Melayu. " +
      "Tajuk: " + (title || "Tentukan tajuk yang sesuai") + ". " +
      "Gaya muzik: " + style + ". " +
      "Suasana: " + mood + ". " +
      "Idea cerita: " + idea + ". " +
      "Hasilkan lirik lengkap dengan Verse 1, Pre-Chorus, Chorus, Verse 2, Bridge dan Final Chorus. " +
      "Pastikan lirik asli, puitis, sedap dinyanyikan dan sesuai dengan genre tersebut. " +
      "Jangan menyalin lirik lagu sedia ada.";

    const { data, error } = await supabaseClient.functions.invoke(
      "coari-ai",
      {
        body: {
          messages: [
            { role: "user", content: prompt }
          ]
        }
      }
    );

    if (error) throw error;
    const lyrics = data?.response;
    if (!lyrics) throw new Error("Lirik tidak diterima daripada AI.");

    latestGeneratedLyrics = lyrics;
    result.textContent = lyrics;
    actionButtons.style.display = "flex";

  } catch (error) {
    console.error("Ralat AI Music:", error);
    result.textContent =
      "Maaf, lirik gagal dijana. Sila cuba lagi. " +
      (error.message || "");
  } finally {
    button.disabled = false;
    button.textContent = "Bina Lirik Lagu";
  }
});


// =====================================
// AI VIDEO
// =====================================

document.getElementById("makeVideo")?.addEventListener("click", async () => {
  const input = document.getElementById("videoPrompt");
  const result = document.getElementById("videoResult");

  if (!input || !result) return;

  const prompt = input.value.trim();

  if (!prompt) {
    result.textContent = "Sila tulis idea video dahulu.";
    result.classList.remove("hidden");
    return;
  }

  result.textContent = "Prompt video anda:\n\n" + prompt;
  result.classList.remove("hidden");

  await saveProject("Prompt video", prompt);
});

// =====================================
// DAFTAR AKAUN
// =====================================

document.getElementById("signup")?.addEventListener("click", async () => {
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;
  const message = document.getElementById("authMessage");

  if (!email || !password) {
    message.textContent = "Masukkan email dan kata laluan.";
    return;
  }

  if (password.length < 6) {
    message.textContent = "Kata laluan mesti sekurang-kurangnya 6 aksara.";
    return;
  }

  message.textContent = "Sedang mendaftar...";

  const { error } = await supabaseClient.auth.signUp({
    email,
    password
  });

  message.textContent = error
    ? "Ralat: " + error.message
    : "Pendaftaran berjaya! Semak email jika pengesahan diperlukan.";
});

// =====================================
// LOG MASUK
// =====================================

document.getElementById("login")?.addEventListener("click", async () => {
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;
  const message = document.getElementById("authMessage");

  if (!email || !password) {
    message.textContent = "Masukkan email dan kata laluan.";
    return;
  }

  message.textContent = "Sedang log masuk...";

  const { data, error } = await supabaseClient.auth.signInWithPassword({
    email,
    password
  });

  if (error) {
    message.textContent = "Ralat: " + error.message;
    return;
  }

  currentUser = data.user;
  await loadProjects();
  await loadChatHistory();

  message.textContent = "Berjaya log masuk ke COARI!";
});

// =====================================
// PERUBAHAN SESI AKAUN
// =====================================

supabaseClient.auth.onAuthStateChange((_event, session) => {
  currentUser = session?.user || null;

  setTimeout(() => {
    loadProjects();
    loadChatHistory();
  }, 0);
});
// FUNGSI LOG KELUAR COARI
document.getElementById(“logout”)?.addEventListener(“click”, async () => {
const { error } = await supabaseClient.auth.signOut();

if (error) {
alert(“Gagal log keluar: “ + error.message);
return;
}

currentUser = null;
alert(“Anda telah berjaya log keluar.”);
});

// =====================================
// MULAKAN COARI
// =====================================

async function startCOARI() {
  const { data } = await supabaseClient.auth.getSession();

  currentUser = data.session?.user || null;

  await loadProjects();
  await loadChatHistory();
}

startCOARI();
