
/* =========================================
   COARI - AI CREATIVE STUDIO
   Main Application
========================================= */

const SUPABASE_URL = "https://pmtnlbojrccnxufvcjtc.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_pSEtaO0eBAz2XGXUFMeFtQ_6JA0o1HX";

const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY
);

const $ = (id) => document.getElementById(id);

let currentUser = null;
let activeConversationId = null;
let chatMessages = [];
let isSending = false;

/* =========================================
   TAB NAVIGATION
========================================= */

document.querySelectorAll(".tab").forEach(button => {
  button.addEventListener("click", () => {
    const tabName = button.dataset.tab;

    document.querySelectorAll(".tab").forEach(tab => {
      tab.classList.toggle("active", tab === button);
    });

    document.querySelectorAll(".panel").forEach(panel => {
      panel.classList.toggle("active", panel.id === tabName);
    });

    $("sidebar")?.classList.remove("open");

    if (tabName === "projects") loadProjects();
    if (tabName === "account") updateAccountStatus();
  });
});

/* =========================================
   SIDEBAR
========================================= */

$("menuBtn")?.addEventListener("click", () => {
  $("sidebar")?.classList.toggle("open");
});

document.addEventListener("click", event => {
  const sidebar = $("sidebar");
  const menu = $("menuBtn");

  if (
    sidebar &&
    window.innerWidth <= 760 &&
    sidebar.classList.contains("open") &&
    !sidebar.contains(event.target) &&
    !menu?.contains(event.target)
  ) {
    sidebar.classList.remove("open");
  }
});

/* =========================================
   CHAT DISPLAY
========================================= */

function formatMessage(element, content) {
  element.replaceChildren();

  const lines = String(content ?? "").split("\n");

  lines.forEach((line, index) => {
    if (index > 0) element.appendChild(document.createElement("br"));

    const heading = line.match(/^#{1,3}\s+(.+)/);

    if (heading) {
      const strong = document.createElement("strong");
      strong.textContent = heading[1];
      element.appendChild(strong);
      return;
    }

    const parts = line.split(/(\*\*.*?\*\*)/g);

    parts.forEach(part => {
      if (part.startsWith("**") && part.endsWith("**") && part.length >= 4) {
        const strong = document.createElement("strong");
        strong.textContent = part.slice(2, -2);
        element.appendChild(strong);
      } else {
        const text = document.createTextNode(
          part.replace(/\*\*/g, "")
        );
        element.appendChild(text);
      }
    });
  });
}

function addChatBubble(role, content) {
  const chatLog = $("chatLog");
  if (!chatLog) return;

  const welcome = chatLog.querySelector(".welcome-message");
  if (welcome) welcome.remove();

  const bubble = document.createElement("div");
  bubble.className = `bubble ${role === "user" ? "user" : "bot"}`;

  formatMessage(bubble, content);

  chatLog.appendChild(bubble);
  chatLog.scrollTop = chatLog.scrollHeight;

  updateScrollButton();

  return bubble;
}

/* =========================================
   SCROLL BUTTON
========================================= */

function updateScrollButton() {
  const log = $("chatLog");
  const button = $("scrollDownBtn");

  if (!log || !button) return;

  const distance =
    log.scrollHeight - log.scrollTop - log.clientHeight;

  button.classList.toggle("visible", distance > 120);
}

$("chatLog")?.addEventListener("scroll", updateScrollButton);

$("scrollDownBtn")?.addEventListener("click", () => {
  $("chatLog")?.scrollTo({
    top: $("chatLog").scrollHeight,
    behavior: "smooth"
  });
});

if ($("chatLog")) {
  new MutationObserver(() => {
    updateScrollButton();
  }).observe($("chatLog"), {
    childList: true,
    subtree: true
  });
}

/* =========================================
   CONVERSATION HISTORY
========================================= */

async function createNewConversation() {
  if (!currentUser) {
    activeConversationId = null;
    chatMessages = [];
    clearChat();
    return;
  }

  const { data, error } = await supabaseClient
    .from("conversations")
    .insert({
      user_id: currentUser.id,
      title: "Perbualan baharu",
      updated_at: new Date().toISOString()
    })
    .select()
    .single();

  if (error) {
    console.error("Conversation error:", error);
    return;
  }

  activeConversationId = data.id;
  chatMessages = [];
  clearChat();
  loadConversations();
}

function clearChat() {
  const log = $("chatLog");
  if (!log) return;

  log.innerHTML = `
    <div class="welcome-message">
      <h2>Selamat datang ke COARI</h2>
      <p>Idea anda bermula di sini.</p>
    </div>
  `;
}

async function saveChatMessage(role, content) {
  if (!currentUser || !activeConversationId) return;

  const { error } = await supabaseClient
    .from("chat_history")
    .insert({
      user_id: currentUser.id,
      conversation_id: activeConversationId,
      role,
      content,
      updated_at: new Date().toISOString()
    });

  if (error) console.error("Save chat error:", error);

  await supabaseClient
    .from("conversations")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", activeConversationId)
    .eq("user_id", currentUser.id);
}

async function loadConversations() {
  if (!currentUser) return;

  const list = $("sidebarConversationList");
  if (!list) return;

  const { data, error } = await supabaseClient
    .from("conversations")
    .select("id,title,updated_at")
    .eq("user_id", currentUser.id)
    .order("updated_at", { ascending: false });

  if (error) {
    console.error(error);
    return;
  }

  list.replaceChildren();

  (data || []).forEach(conversation => {
    const row = document.createElement("div");
    row.className = "conversation-row";

    const openButton = document.createElement("button");
    openButton.className = "conversation-open";
    openButton.textContent = conversation.title || "Perbualan";
    openButton.addEventListener("click", () => {
      openConversation(conversation.id);
    });

    const deleteButton = document.createElement("button");
    deleteButton.className = "conversation-delete";
    deleteButton.textContent = "×";
    deleteButton.addEventListener("click", () => {
      deleteConversation(conversation.id);
    });

    row.append(openButton, deleteButton);
    list.appendChild(row);
  });
}

async function openConversation(id) {
  if (!currentUser) return;

  const { data, error } = await supabaseClient
    .from("chat_history")
    .select("role,content")
    .eq("user_id", currentUser.id)
    .eq("conversation_id", id)
    .order("updated_at", { ascending: true });

  if (error) {
    console.error(error);
    return;
  }

  activeConversationId = id;
  chatMessages = data || [];
  clearChat();

  chatMessages.forEach(message => {
    addChatBubble(message.role, message.content);
  });

  $("sidebar")?.classList.remove("open");

  document.querySelector('[data-tab="chat"]')?.click();
}

async function deleteConversation(id) {
  if (!currentUser) return;
  if (!confirm("Padam perbualan ini?")) return;

  const { error } = await supabaseClient
    .from("conversations")
    .delete()
    .eq("id", id)
    .eq("user_id", currentUser.id);

  if (error) {
    alert("Tidak berjaya memadam perbualan.");
    return;
  }

  await supabaseClient
    .from("chat_history")
    .delete()
    .eq("user_id", currentUser.id)
    .eq("conversation_id", id);

  if (activeConversationId === id) {
    activeConversationId = null;
    chatMessages = [];
    clearChat();
  }

  loadConversations();
}

$("newChatBtn")?.addEventListener("click", createNewConversation);
$("sidebarNewChat")?.addEventListener("click", createNewConversation);

/* =========================================
   AI CHAT
========================================= */

async function askCOARI(question) {
  const { data, error } = await supabaseClient.functions.invoke(
    "coari-ai",
    {
      body: {
        prompt: question,
        messages: chatMessages
      }
    }
  );

  if (error) throw error;

  const answer =
    data?.response ||
    data?.output ||
    data?.text ||
    "Maaf, COARI tidak menerima jawapan daripada AI.";

  return answer;
}

$("chatForm")?.addEventListener("submit", async event => {
  event.preventDefault();

  const input = $("chatInput");
  const question = input?.value.trim();

  if (!question || isSending) return;

  if (!currentUser) {
    alert("Sila log masuk ke akaun COARI dahulu.");
    return;
  }

  isSending = true;

  const sendButton = $("chatForm").querySelector(
    'button[type="submit"]'
  );

  if (sendButton) sendButton.disabled = true;

  input.value = "";

  addChatBubble("user", question);

  chatMessages.push({
    role: "user",
    content: question
  });

  if (!activeConversationId) {
    await createNewConversation();
    addChatBubble("user", question);
    chatMessages.push({
      role: "user",
      content: question
    });
  }

  await saveChatMessage("user", question);

  const loadingBubble = addChatBubble("assistant", "COARI sedang berfikir...");

  try {
    const answer = await askCOARI(question);

    loadingBubble?.remove();

    addChatBubble("assistant", answer);

    chatMessages.push({
      role: "assistant",
      content: answer
    });

    await saveChatMessage("assistant", answer);

    await loadConversations();

  } catch (error) {
    console.error("COARI AI error:", error);

    loadingBubble.textContent =
      "Maaf, berlaku masalah menghubungkan COARI AI. Sila cuba lagi.";

  } finally {
    isSending = false;
    if (sendButton) sendButton.disabled = false;
    input?.focus();
  }
});

/* =========================================
   MICROPHONE / VOICE INPUT
========================================= */

const SpeechRecognition =
  window.SpeechRecognition ||
  window.webkitSpeechRecognition;

let recognition = null;
let isRecording = false;

if (SpeechRecognition) {
  recognition = new SpeechRecognition();
  recognition.lang = "ms-MY";
  recognition.continuous = false;
  recognition.interimResults = false;

  recognition.onstart = () => {
    isRecording = true;
    $("micBtn")?.classList.add("recording");
    $("micStatus").textContent = "Sedang mendengar...";
  };

  recognition.onresult = event => {
    const transcript = event.results[0][0].transcript;
    $("chatInput").value = transcript;
    $("micStatus").textContent = "Suara berjaya ditukar kepada teks.";
  };

  recognition.onerror = () => {
    $("micStatus").textContent = "Mikrofon tidak dapat digunakan.";
  };

  recognition.onend = () => {
    isRecording = false;
    $("micBtn")?.classList.remove("recording");
  };
}

$("micBtn")?.addEventListener("click", () => {
  if (!recognition) {
    $("micStatus").textContent =
      "Pengecaman suara tidak disokong oleh pelayar ini.";
    return;
  }

  if (isRecording) {
    recognition.stop();
  } else {
    recognition.start();
  }
});

/* =========================================
   PROJECTS
========================================= */

async function saveProject(title, body) {
  if (!currentUser) return;

  const { error } = await supabaseClient
    .from("projects")
    .insert({
      user_id: currentUser.id,
      title,
      body
    });

  if (error) {
    console.error("Project save error:", error);
    return;
  }

  await loadProjects();
}

$("saveProjectBtn")?.addEventListener("click", async () => {
  const title = $("projectTitle").value.trim();
  const body = $("projectBody").value.trim();

  if (!title || !body) {
    alert("Masukkan nama dan penerangan projek.");
    return;
  }

  if (!currentUser) {
    alert("Sila log masuk dahulu.");
    return;
  }

  await saveProject(title, body);

  $("projectTitle").value = "";
  $("projectBody").value = "";

  alert("Projek berjaya disimpan.");
});

async function loadProjects() {
  if (!currentUser) return;

  const list = $("projectList");
  if (!list) return;

  const { data, error } = await supabaseClient
    .from("projects")
    .select("id,title,body,created_at")
    .eq("user_id", currentUser.id)
    .order("created_at", { ascending: false });

  if (error) {
    console.error(error);
    return;
  }

  list.replaceChildren();

  (data || []).forEach(project => {
    const card = document.createElement("div");
    card.className = "project";

    const heading = document.createElement("h3");
    heading.textContent = project.title;

    const description = document.createElement("p");
    description.textContent = project.body;

    const date = document.createElement("small");
    date.textContent = new Date(project.created_at).toLocaleString("ms-MY");

    const deleteButton = document.createElement("button");
    deleteButton.textContent = "Padam";
    deleteButton.addEventListener("click", async () => {
      if (!confirm("Padam projek ini?")) return;

      const { error: deleteError } = await supabaseClient
        .from("projects")
        .delete()
        .eq("id", project.id)
        .eq("user_id", currentUser.id);

      if (deleteError) {
        alert("Gagal memadam projek.");
        return;
      }

      loadProjects();
    });

    card.append(heading, description, date, deleteButton);
    list.appendChild(card);
  });

  if (!data?.length) {
    list.textContent = "Belum ada projek disimpan.";
  }
}

/* =========================================
   AI VIDEO PROMPT
========================================= */

$("generateVideoBtn")?.addEventListener("click", async () => {
  const prompt = $("videoPrompt").value.trim();

  if (!prompt) {
    alert("Masukkan idea video dahulu.");
    return;
  }

  const button = $("generateVideoBtn");
  button.disabled = true;
  button.textContent = "Sedang menjana...";

  try {
    const result = await askCOARI(
      "Bina prompt video yang terperinci berdasarkan idea ini. " + prompt
    );

    $("videoResult").textContent = result;

    if (currentUser) {
      await saveProject("Prompt video", result);
    }

  } catch (error) {
    console.error(error);
    $("videoResult").textContent = "Gagal menjana prompt video.";
  } finally {
    button.disabled = false;
    button.textContent = "Bina Prompt Video";
  }
});

/* =========================================
   AI MUSIC
========================================= */

$("generateMusicBtn")?.addEventListener("click", async () => {
  const title = $("musicTitle").value.trim();
  const prompt = $("musicPrompt").value.trim();

  if (!prompt) {
    alert("Masukkan tema lagu dahulu.");
    return;
  }

  const button = $("generateMusicBtn");
  button.disabled = true;
  button.textContent = "Sedang mencipta...";

  try {
    const request =
      "Cipta lirik lagu Bahasa Melayu yang lengkap. " +
      "Tajuk: " + (title || "Cadangkan tajuk") +
      ". Arahan dan tema: " + prompt +
      ". Susun dengan rangkap, korus dan bridge jika sesuai.";

    const result = await askCOARI(request);

    $("musicResult").textContent = result;

    if (currentUser) {
      await saveProject(title || "Lirik lagu", result);
    }

  } catch (error) {
    console.error(error);
    $("musicResult").textContent = "Gagal mencipta lirik lagu.";
  } finally {
    button.disabled = false;
    button.textContent = "Cipta Lirik";
  }
});

/* =========================================
   ACCOUNT
========================================= */

async function updateAccountStatus() {
  const status = $("accountStatus");
  if (!status) return;

  if (currentUser) {
    status.textContent =
      "Log masuk sebagai " + currentUser.email;
  } else {
    status.textContent = "Anda belum log masuk.";
  }
}

$("signupBtn")?.addEventListener("click", async () => {
  const email = $("authEmail").value.trim();
  const password = $("authPassword").value;

  if (!email || !password) {
    alert("Masukkan e-mel dan kata laluan.");
    return;
  }

  const { error } = await supabaseClient.auth.signUp({
    email,
    password
  });

  if (error) {
    alert(error.message);
  } else {
    alert("Pendaftaran berjaya. Semak e-mel jika pengesahan diperlukan.");
  }
});

$("loginBtn")?.addEventListener("click", async () => {
  const email = $("authEmail").value.trim();
  const password = $("authPassword").value;

  const { error } = await supabaseClient.auth.signInWithPassword({
    email,
    password
  });

  if (error) {
    alert(error.message);
  } else {
    alert("Berjaya log masuk ke COARI!");
  }
});

$("logoutBtn")?.addEventListener("click", async () => {
  const { error } = await supabaseClient.auth.signOut();

  if (error) {
    alert(error.message);
  } else {
    alert("Anda telah log keluar.");
  }
});

/* =========================================
   START COARI
========================================= */

async function startCOARI() {
  const { data } = await supabaseClient.auth.getSession();

  currentUser = data.session?.user || null;

  supabaseClient.auth.onAuthStateChange((_event, session) => {
    currentUser = session?.user || null;

    updateAccountStatus();

    if (currentUser) {
      loadProjects();
      loadConversations();
    } else {
      $("projectList")?.replaceChildren();
      $("sidebarConversationList")?.replaceChildren();
    }
  });

  updateAccountStatus();

  if (currentUser) {
    await loadProjects();
    await loadConversations();
  }

  updateScrollButton();
}

startCOARI();
