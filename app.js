// COARI - AI CREATIVE STUDIO
// Front-end COARI. Kunci publishable Supabase digunakan di browser; jangan letak service-role key di sini.
"use strict";

const SUPABASE_URL = "https://pmtnlbojrccnxufvcjtc.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_pSEtaO0eBAz2XGXUFMeFtQ_6JA0o1HX";
const STORAGE_BUCKET = "coari-files";

if (!window.supabase) {
  alert("COARI tidak dapat memuatkan pustaka Supabase. Semak sambungan internet dan cuba muat semula.");
  throw new Error("Supabase JS library tidak dimuatkan.");
}

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
let currentUser = null;
let projects = [];
let activeConversationId = null;
let conversations = [];
let latestGeneratedLyrics = "";

const $ = id => document.getElementById(id);
const showMessage = (id, text) => { const el = $(id); if (el) el.textContent = text; };
const safeText = value => String(value ?? "");

function setActiveTab(tabName) {
  document.querySelectorAll(".tab").forEach(tab => {
    const active = tab.dataset.tab === tabName;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
  });
  document.querySelectorAll(".panel").forEach(panel => {
    panel.classList.toggle("active", panel.id === tabName);
  });
  $("sidebar")?.classList.remove("open");
}

document.querySelectorAll(".tab").forEach(tab => {
  tab.addEventListener("click", () => setActiveTab(tab.dataset.tab));
});
$("menuToggle")?.addEventListener("click", () => $("sidebar")?.classList.toggle("open"));
$("newChatTop")?.addEventListener("click", createNewConversation);
$("sidebarNewChat")?.addEventListener("click", createNewConversation);

function addChatBubble(role, content) {
  const log = $("chatLog");
  if (!log) return;
  log.querySelector(".welcome-message")?.remove();
  const bubble = document.createElement("div");
  bubble.className = role === "user" ? "bubble user" : "bubble bot";
  bubble.textContent = safeText(content);
  log.appendChild(bubble);
  log.scrollTop = log.scrollHeight;
}

function showChatWelcome(message) {
  const log = $("chatLog");
  if (!log) return;
  log.innerHTML = "";
  const welcome = document.createElement("div");
  welcome.className = "welcome-message";
  const heading = document.createElement("h2");
  heading.textContent = "COARI AI";
  const paragraph = document.createElement("p");
  paragraph.textContent = message;
  welcome.append(heading, paragraph);
  log.appendChild(welcome);
}

function getSortedProjects() {
  const sorted = [...projects];
  const sort = $("projectSort")?.value || "newest";
  if (sort === "oldest") sorted.sort((a,b) => new Date(a.created_at) - new Date(b.created_at));
  else if (sort === "az") sorted.sort((a,b) => (a.title || "").localeCompare(b.title || "", "ms", {sensitivity:"base"}));
  else sorted.sort((a,b) => new Date(b.created_at) - new Date(a.created_at));
  return sorted;
}

async function loadProjectFiles(project, container) {
  if (!currentUser || !container) return;
  container.textContent = "Memuatkan fail...";
  const folder = `${currentUser.id}/${project.id}`;
  const {data, error} = await supabaseClient.storage.from(STORAGE_BUCKET).list(folder, {
    limit: 100, sortBy: {column:"created_at", order:"desc"}
  });
  container.innerHTML = "";
  if (error) { container.textContent = "Gagal memuatkan fail: " + error.message; return; }
  const files = (data || []).filter(file => file.name && !file.name.endsWith("/"));
  if (!files.length) { container.textContent = "Belum ada fail."; return; }

  files.forEach(file => {
    const path = `${folder}/${file.name}`;
    const row = document.createElement("div");
    row.className = "file-row";
    const name = document.createElement("span");
    name.textContent = file.name;
    const open = document.createElement("button");
    open.type = "button"; open.textContent = "Buka";
    open.addEventListener("click", async () => {
      const {data: signed, error: signedError} = await supabaseClient.storage.from(STORAGE_BUCKET).createSignedUrl(path, 60);
      if (signedError) { alert("Gagal membuka fail: " + signedError.message); return; }
      window.open(signed.signedUrl, "_blank", "noopener");
    });
    const remove = document.createElement("button");
    remove.type = "button"; remove.textContent = "Padam";
    remove.addEventListener("click", async () => {
      if (!confirm("Padam fail ini?")) return;
      const {error: removeError} = await supabaseClient.storage.from(STORAGE_BUCKET).remove([path]);
      if (removeError) { alert("Gagal memadam fail: " + removeError.message); return; }
      await loadProjectFiles(project, container);
    });
    row.append(name, open, remove);
    container.appendChild(row);
  });
}

function renderProjects() {
  const root = $("projectList");
  if (!root) return;
  root.innerHTML = "";
  if (!currentUser) { root.textContent = "Log masuk untuk melihat projek anda."; return; }

  const search = document.createElement("input");
  search.type = "search"; search.placeholder = "Cari projek anda...";
  search.setAttribute("aria-label", "Cari projek");
  root.appendChild(search);

  const list = document.createElement("div");
  root.appendChild(list);
  const cards = [];

  getSortedProjects().forEach(project => {
    const card = document.createElement("article");
    card.className = "project";
    const title = document.createElement("strong"); title.textContent = project.title || "Projek tanpa tajuk";
    const body = document.createElement("p"); body.textContent = project.body || "";
    const actions = document.createElement("div"); actions.className = "project-actions";
    const edit = document.createElement("button"); edit.type = "button"; edit.textContent = "Edit";
    edit.addEventListener("click", () => editProject(project));
    const remove = document.createElement("button"); remove.type = "button"; remove.textContent = "Padam";
    remove.addEventListener("click", () => deleteProject(project));
    actions.append(edit, remove);

    const filesHeading = document.createElement("h4"); filesHeading.textContent = "Fail Projek";
    const fileInput = document.createElement("input"); fileInput.type = "file"; fileInput.multiple = true;
    fileInput.accept = "image/*,.pdf,.doc,.docx,.txt,.xls,.xlsx,.ppt,.pptx";
    const upload = document.createElement("button"); upload.type = "button"; upload.textContent = "Upload Fail";
    const status = document.createElement("p");
    const fileList = document.createElement("div");
    upload.addEventListener("click", async () => {
      const selected = [...(fileInput.files || [])];
      if (!selected.length) { status.textContent = "Pilih fail dahulu."; return; }
      upload.disabled = true; upload.textContent = "Sedang upload...";
      let successes = 0;
      for (const file of selected) {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const path = `${currentUser.id}/${project.id}/${Date.now()}_${safeName}`;
        const {error} = await supabaseClient.storage.from(STORAGE_BUCKET).upload(path, file, {upsert:false});
        if (error) status.textContent = "Ralat upload: " + error.message;
        else successes++;
      }
      upload.disabled = false; upload.textContent = "Upload Fail"; fileInput.value = "";
      if (successes) status.textContent = `${successes} fail berjaya dimuat naik.`;
      await loadProjectFiles(project, fileList);
    });
    card.append(title, body, actions, filesHeading, fileInput, upload, status, fileList);
    card.dataset.search = `${project.title || ""} ${project.body || ""}`.toLowerCase();
    list.appendChild(card); cards.push(card);
    loadProjectFiles(project, fileList);
  });

  const noResult = document.createElement("p");
  noResult.className = "empty"; noResult.textContent = "Tiada projek dijumpai."; noResult.hidden = true;
  list.appendChild(noResult);
  if (!cards.length) { noResult.hidden = false; noResult.textContent = "Belum ada projek disimpan."; }
  search.addEventListener("input", () => {
    const keyword = search.value.trim().toLowerCase();
    let count = 0;
    cards.forEach(card => {
      const match = card.dataset.search.includes(keyword);
      card.hidden = !match; if (match) count++;
    });
    noResult.hidden = count !== 0;
  });
}

async function loadProjects() {
  if (!currentUser) { projects = []; renderProjects(); return; }
  const {data, error} = await supabaseClient.from("projects")
    .select("id, title, body, created_at")
    .eq("user_id", currentUser.id)
    .order("created_at", {ascending:false});
  if (error) { console.error("Gagal memuatkan projek:", error); showMessage("authMessage", "Gagal memuatkan projek: " + error.message); return; }
  projects = data || [];
  renderProjects();
}

async function saveProject(title, body) {
  if (!currentUser) { alert("Sila log masuk sebelum menyimpan projek."); return false; }
  const {data, error} = await supabaseClient.from("projects")
    .insert({user_id:currentUser.id, title, body})
    .select("id,title,body,created_at").single();
  if (error) { alert("Projek gagal disimpan: " + error.message); return false; }
  projects.unshift(data); renderProjects(); return true;
}

async function editProject(project) {
  if (!currentUser) return;
  const body = prompt("Ubah kandungan projek:", project.body || "");
  if (body === null) return;
  const {data, error} = await supabaseClient.from("projects")
    .update({body}).eq("id", project.id).eq("user_id", currentUser.id)
    .select("id,title,body,created_at").single();
  if (error) { alert("Gagal mengedit projek: " + error.message); return; }
  projects = projects.map(item => item.id === project.id ? data : item);
  renderProjects(); alert("Projek berjaya dikemaskini.");
}

async function deleteProject(project) {
  if (!currentUser || !confirm("Padam projek ini? Fail dalam Storage mungkin perlu dipadam berasingan.")) return;
  const {error} = await supabaseClient.from("projects").delete()
    .eq("id", project.id).eq("user_id", currentUser.id);
  if (error) { alert("Gagal memadam projek: " + error.message); return; }
  projects = projects.filter(item => item.id !== project.id);
  renderProjects(); alert("Projek berjaya dipadam.");
}

$("showNewProject")?.addEventListener("click", () => {
  if (!currentUser) { alert("Sila log masuk sebelum mencipta projek."); return; }
  $("newProjectForm")?.classList.remove("hidden"); $("newProjectTitle")?.focus();
});
$("cancelNewProject")?.addEventListener("click", () => {
  $("newProjectForm")?.classList.add("hidden");
  if ($("newProjectTitle")) $("newProjectTitle").value = "";
  if ($("newProjectBody")) $("newProjectBody").value = "";
});
$("saveNewProject")?.addEventListener("click", async () => {
  const title = $("newProjectTitle")?.value.trim();
  const body = $("newProjectBody")?.value.trim() || "";
  if (!title) { alert("Sila masukkan nama projek."); return; }
  const button = $("saveNewProject"); button.disabled = true; button.textContent = "Sedang menyimpan...";
  const ok = await saveProject(title, body);
  button.disabled = false; button.textContent = "Simpan Projek";
  if (ok) { $("newProjectTitle").value = ""; $("newProjectBody").value = ""; $("newProjectForm").classList.add("hidden"); }
});
$("projectSort")?.addEventListener("change", renderProjects);

async function createConversation(title = "Perbualan baharu") {
  if (!currentUser) return null;
  const {data, error} = await supabaseClient.from("conversations")
    .insert({user_id:currentUser.id, title}).select("id,title,updated_at").single();
  if (error) { alert("Gagal mencipta chat baharu: " + error.message); console.error(error); return null; }
  activeConversationId = data.id;
  await loadConversations();
  return data;
}

async function createNewConversation() {
  if (!currentUser) { alert("Sila log masuk dahulu."); setActiveTab("account"); return; }
  const conversation = await createConversation();
  if (!conversation) return;
  showChatWelcome("Chat baharu sudah tersedia. Apa yang ingin anda bincangkan?");
  setActiveTab("chat");
}

async function loadConversations() {
  const list = $("sidebarConversationList");
  if (!list) return;
  if (!currentUser) { conversations = []; list.textContent = "Log masuk untuk melihat sejarah."; return; }
  const {data, error} = await supabaseClient.from("conversations")
    .select("id,title,updated_at").eq("user_id", currentUser.id)
    .order("updated_at", {ascending:false});
  if (error) { console.error("Gagal memuatkan sejarah:", error); list.textContent = "Gagal memuatkan sejarah perbualan."; return; }
  conversations = data || []; list.innerHTML = "";
  if (!conversations.length) { list.textContent = "Belum ada perbualan."; return; }

  conversations.forEach(conversation => {
    const row = document.createElement("div"); row.className = "conversation-row";
    const open = document.createElement("button"); open.type = "button"; open.className = "conversation-open";
    open.textContent = conversation.title || "Perbualan baharu";
    open.addEventListener("click", () => { openConversation(conversation.id); $("sidebar")?.classList.remove("open"); });
    const remove = document.createElement("button"); remove.type = "button"; remove.className = "conversation-delete";
    remove.textContent = "🗑️"; remove.title = "Padam perbualan";
    remove.addEventListener("click", () => deleteConversation(conversation));
    row.append(open, remove); list.appendChild(row);
  });
}

async function saveChatMessage(role, content) {
  if (!currentUser || !activeConversationId) return;
  const {error} = await supabaseClient.from("chat_history").insert({
    user_id:currentUser.id, conversation_id:activeConversationId, role, content
  });
  if (error) throw error;
  await supabaseClient.from("conversations").update({updated_at:new Date().toISOString()})
    .eq("id", activeConversationId).eq("user_id", currentUser.id);
}

async function openConversation(conversationId) {
  if (!currentUser) return;
  activeConversationId = conversationId;
  const log = $("chatLog"); if (!log) return;
  log.innerHTML = "";
  const {data, error} = await supabaseClient.from("chat_history")
    .select("role,content,created_at").eq("user_id", currentUser.id)
    .eq("conversation_id", conversationId).order("created_at", {ascending:true});
  if (error) { console.error(error); addChatBubble("assistant", "Gagal membuka perbualan ini: " + error.message); return; }
  if (!data?.length) addChatBubble("assistant", "Perbualan ini masih kosong.");
  else data.forEach(message => addChatBubble(message.role, message.content));
  await loadConversations();
}

async function deleteConversation(conversation) {
  if (!currentUser || !confirm(`Padam perbualan "${conversation.title || "Perbualan baharu"}" dan semua mesejnya?`)) return;
  const {error} = await supabaseClient.from("conversations").delete()
    .eq("id", conversation.id).eq("user_id", currentUser.id);
  if (error) { alert("Gagal memadam perbualan: " + error.message); return; }
  if (activeConversationId === conversation.id) {
    activeConversationId = null;
    showChatWelcome("Perbualan dipadam. Tekan Chat Baharu untuk memulakan perbualan.");
  }
  await loadConversations();
}

async function loadChatHistory() {
  if (!currentUser) {
    activeConversationId = null; conversations = [];
    showChatWelcome("Log masuk untuk menggunakan COARI AI dan menyimpan sejarah perbualan.");
    await loadConversations(); return;
  }
  await loadConversations();
  if (conversations.length) await openConversation(conversations[0].id);
  else showChatWelcome("Hai! Saya COARI AI. Tekan Chat Baharu atau terus hantar mesej untuk bermula.");
}

$("chatForm")?.addEventListener("submit", async event => {
  event.preventDefault();
  const input = $("chatInput");
  const button = event.currentTarget.querySelector('button[type="submit"]');
  const question = input?.value.trim();
  if (!question) return;
  if (!currentUser) { alert("Sila log masuk untuk menggunakan AI Chat."); setActiveTab("account"); return; }

  if (!activeConversationId) {
    const created = await createConversation(question.slice(0,60));
    if (!created) return;
  }
  const isFirst = !conversations.some(c => c.id === activeConversationId && c.title !== "Perbualan baharu");
  if (isFirst) {
    await supabaseClient.from("conversations").update({title:question.slice(0,60)})
      .eq("id", activeConversationId).eq("user_id", currentUser.id);
  }

  addChatBubble("user", question); input.value = "";
  if (button) { button.disabled = true; button.textContent = "…"; }
  try {
    await saveChatMessage("user", question);
    const {data: history, error: historyError} = await supabaseClient.from("chat_history")
      .select("role,content,created_at").eq("user_id", currentUser.id)
      .eq("conversation_id", activeConversationId).order("created_at", {ascending:true});
    if (historyError) throw historyError;
    const messages = (history || []).slice(-30).map(m => ({role:m.role, content:m.content}));
    const {data, error} = await supabaseClient.functions.invoke("coari-ai", {body:{messages}});
    if (error) throw error;
    const answer = data?.response;
    if (!answer) throw new Error("AI tidak memberikan jawapan.");
    addChatBubble("assistant", answer);
    await saveChatMessage("assistant", answer);
    await loadConversations();
  } catch (error) {
    console.error("Ralat COARI AI:", error);
    addChatBubble("assistant", "Maaf, COARI AI belum dapat menjawab. Sila cuba lagi. Ralat: " + (error.message || "Tidak diketahui"));
  } finally {
    if (button) { button.disabled = false; button.textContent = "➤"; }
  }
});

function setupLyricsButtons(result) {
  let toolbar = $("lyricsActionButtons");
  if (toolbar) return toolbar;
  toolbar = document.createElement("div"); toolbar.id = "lyricsActionButtons"; toolbar.className = "project-actions";
  const makeButton = label => { const b = document.createElement("button"); b.type = "button"; b.textContent = label; return b; };
  const copy = makeButton("📋 Salin Lirik");
  const save = makeButton("💾 Simpan ke Projek");
  const share = makeButton("↗ Kongsi");
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(latestGeneratedLyrics);
      copy.textContent = "✓ Lirik disalin";
      setTimeout(() => copy.textContent = "📋 Salin Lirik", 1800);
    } catch { alert("Tidak dapat menyalin. Sila pilih dan salin teks lirik."); }
  });
  save.addEventListener("click", async () => {
    if (!currentUser) { alert("Sila log masuk sebelum menyimpan lirik."); return; }
    save.disabled = true;
    const ok = await saveProject($("songTitle")?.value.trim() || "Lirik lagu COARI", latestGeneratedLyrics);
    save.disabled = false; save.textContent = ok ? "✓ Disimpan" : "💾 Simpan ke Projek";
  });
  share.addEventListener("click", async () => {
    const title = $("songTitle")?.value.trim() || "Lirik lagu COARI";
    try {
      if (navigator.share) await navigator.share({title, text:title + "\n\n" + latestGeneratedLyrics});
      else { await navigator.clipboard.writeText(title + "\n\n" + latestGeneratedLyrics); alert("Lirik disalin untuk dikongsi."); }
    } catch (error) { if (error.name !== "AbortError") alert("Tidak dapat berkongsi sekarang."); }
  });
  toolbar.append(copy, save, share); result.insertAdjacentElement("afterend", toolbar); return toolbar;
}

$("createLyrics")?.addEventListener("click", async () => {
  const title = $("songTitle")?.value.trim() || "Tentukan tajuk sesuai";
  const style = $("songStyle")?.value;
  const mood = $("songMood")?.value;
  const idea = $("songIdea")?.value.trim();
  const result = $("lyricsResult"); const button = $("createLyrics");
  if (!idea) { result.textContent = "Sila masukkan idea atau cerita lagu dahulu."; result.classList.remove("hidden"); return; }
  if (!currentUser) { alert("Sila log masuk untuk menggunakan AI Music."); setActiveTab("account"); return; }
  const toolbar = setupLyricsButtons(result); toolbar.classList.add("hidden");
  button.disabled = true; button.textContent = "Sedang mencipta lirik...";
  result.textContent = "COARI AI sedang menulis lirik lagu anda..."; result.classList.remove("hidden");
  try {
    const prompt = `Tulis lirik lagu asli dalam Bahasa Melayu. Tajuk: ${title}. Gaya muzik: ${style}. Suasana: ${mood}. Idea cerita: ${idea}. Hasilkan Verse 1, Pre-Chorus, Chorus, Verse 2, Bridge dan Final Chorus. Pastikan lirik asli, puitis, sedap dinyanyikan dan jangan menyalin lirik lagu sedia ada.`;
    const {data, error} = await supabaseClient.functions.invoke("coari-ai", {body:{messages:[{role:"user",content:prompt}]}});
    if (error) throw error;
    if (!data?.response) throw new Error("Lirik tidak diterima daripada AI.");
    latestGeneratedLyrics = data.response; result.textContent = latestGeneratedLyrics; toolbar.classList.remove("hidden");
  } catch (error) {
    result.textContent = "Maaf, lirik gagal dijana. " + (error.message || "");
  } finally { button.disabled = false; button.textContent = "Bina Lirik Lagu"; }
});

$("makeVideo")?.addEventListener("click", async () => {
  const prompt = $("videoPrompt")?.value.trim(); const result = $("videoResult");
  if (!prompt) { result.textContent = "Sila tulis idea video dahulu."; result.classList.remove("hidden"); return; }
  result.textContent = "Prompt video anda:\n\n" + prompt; result.classList.remove("hidden");
  if (currentUser) await saveProject("Prompt video", prompt);
  else alert("Prompt dipaparkan. Log masuk jika mahu menyimpannya ke Projek.");
});

$("signup")?.addEventListener("click", async () => {
  const email = $("email")?.value.trim(); const password = $("password")?.value;
  if (!email || !password) { showMessage("authMessage", "Masukkan email dan kata laluan."); return; }
  if (password.length < 6) { showMessage("authMessage", "Kata laluan mesti sekurang-kurangnya 6 aksara."); return; }
  showMessage("authMessage", "Sedang mendaftar...");
  const {error} = await supabaseClient.auth.signUp({email, password});
  showMessage("authMessage", error ? "Ralat: " + error.message : "Pendaftaran berjaya! Semak email jika pengesahan diperlukan.");
});

$("login")?.addEventListener("click", async () => {
  const email = $("email")?.value.trim(); const password = $("password")?.value;
  if (!email || !password) { showMessage("authMessage", "Masukkan email dan kata laluan."); return; }
  showMessage("authMessage", "Sedang log masuk...");
  const {data, error} = await supabaseClient.auth.signInWithPassword({email, password});
  if (error) { showMessage("authMessage", "Ralat: " + error.message); return; }
  currentUser = data.user;
  await loadProjects(); await loadChatHistory();
  showMessage("authMessage", "Berjaya log masuk ke COARI!");
});

$("logout")?.addEventListener("click", async () => {
  const button = $("logout");
  if (button) { button.disabled = true; button.textContent = "Sedang log keluar..."; }
  const {error} = await supabaseClient.auth.signOut();
  if (button) { button.disabled = false; button.textContent = "Log Keluar"; }
  if (error) { showMessage("authMessage", "Gagal log keluar: " + error.message); return; }
  currentUser = null; activeConversationId = null; projects = []; conversations = [];
  await loadProjects(); await loadChatHistory();
  showMessage("authMessage", "Anda telah berjaya log keluar.");
});

supabaseClient.auth.onAuthStateChange((_event, session) => {
  currentUser = session?.user || null;
  // Elakkan panggilan Supabase bersarang ketika callback auth sedang berjalan.
  Promise.resolve().then(async () => {
    await loadProjects();
    await loadChatHistory();
  });
});

$("scrollDownBtn")?.addEventListener("click", () => {
  const log = $("chatLog");
  if (log) log.scrollTo({top:log.scrollHeight, behavior:"smooth"});
});
const chatLog = $("chatLog");
const scrollButton = $("scrollDownBtn");
function updateScrollButton() {
  if (!chatLog || !scrollButton) return;
  const distance = chatLog.scrollHeight - chatLog.scrollTop - chatLog.clientHeight;
  scrollButton.classList.toggle("visible", distance > 100);
}
chatLog?.addEventListener("scroll", updateScrollButton);
if (chatLog && scrollButton) {
  new MutationObserver(() => {
    chatLog.scrollTo({top:chatLog.scrollHeight, behavior:"smooth"});
    updateScrollButton();
  }).observe(chatLog, {childList:true, subtree:true});
}

async function startCOARI() {
  try {
    const {data, error} = await supabaseClient.auth.getSession();
    if (error) throw error;
    currentUser = data.session?.user || null;
    await loadProjects();
    await loadChatHistory();
  } catch (error) {
    console.error("COARI gagal dimulakan:", error);
    showMessage("authMessage", "COARI gagal dimulakan: " + error.message);
  }
}
startCOARI();
