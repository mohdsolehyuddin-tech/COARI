
/* =========================================
   COARI V11 — APP.JS
   AI CREATIVE STUDIO
========================================= */

"use strict";

/* =========================================
   1. SUPABASE CONFIGURATION
========================================= */

const SUPABASE_URL = "https://pmtnlbojrccnxufvcjtc.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_pSEtaO0eBAz2XGXUFMeFtQ_6JA0o1HX";
const STORAGE_BUCKET = "coari-files";

const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY
);

/* =========================================
   2. GLOBAL DATA
========================================= */

let currentUser = null;
let projects = [];
let conversations = [];
let activeConversationId = null;
let latestGeneratedLyrics = "";
let selectedAttachments = [];
let editorMedia = [];
let recognition = null;
let isRecording = false;
let isSending = false;

/* =========================================
   3. ELEMENT HELPER
========================================= */

const $ = (id) => document.getElementById(id);

function showMessage(element, message, isError = false) {
  if (!element) return;

  element.textContent = message;
  element.style.color = isError ? "#ff7777" : "#b9b0ca";
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function formatDate(value) {
  if (!value) return "";

  return new Date(value).toLocaleString("ms-MY", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

/* COARI — FORMAT MASA DAN TARIKH CHAT */

function formatChatTimestamp(value) {
  const date = value ? new Date(value) : new Date();

  if (Number.isNaN(date.getTime())) return "";

  const time = date.toLocaleTimeString("ms-MY", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true
  });

  const day = date.toLocaleDateString("ms-MY", {
    day: "numeric",
    month: "short",
    year: "numeric"
  });

  return `${time} · ${day}`;
}

function makeId() {
  return crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

/* =========================================
   GOOGLE SEARCH — GROUNDING HELPERS
========================================= */

function packGroundingAnswer(answer, grounding) {
  if (!grounding) return answer;

  try {
    const bytes = new TextEncoder().encode(
      JSON.stringify(grounding)
    );

    let binary = "";

    bytes.forEach((byte) => {
      binary += String.fromCharCode(byte);
    });

    const encoded = btoa(binary);

    return `${answer}\n\n<!--COARI_GROUNDING:${encoded}-->`;
  } catch (error) {
    console.error("GROUNDING_PACK_ERROR", error);
    return answer;
  }
}

function unpackGroundingAnswer(content) {
  const original = String(content || "");

  const match = original.match(
    /\n?<!--COARI_GROUNDING:([A-Za-z0-9+/=]+)-->\s*$/
  );

  if (!match) {
    return {
      text: original,
      grounding: null
    };
  }

  try {
    const binary = atob(match[1]);

    const bytes = Uint8Array.from(
      binary,
      (char) => char.charCodeAt(0)
    );

    const grounding = JSON.parse(
      new TextDecoder().decode(bytes)
    );

    return {
      text: original.replace(match[0], "").trimEnd(),
      grounding
    };
  } catch (error) {
    console.error("GROUNDING_UNPACK_ERROR", error);

    return {
      text: original,
      grounding: null
    };
  }
}

function renderGroundingPanel(container, grounding) {
  if (!grounding) return;

  const chunks = grounding.groundingChunks || [];
  const searchHTML =
    grounding.searchEntryPoint?.renderedContent;

  if (!chunks.length && !searchHTML) return;

  const panel = document.createElement("div");
  panel.className = "coari-grounding-panel";
  panel.style.marginTop = "14px";
  panel.style.paddingTop = "10px";
  panel.style.borderTop = "1px solid #444";

  const heading = document.createElement("div");
  heading.textContent = "Sumber web";
  heading.style.fontWeight = "600";
  heading.style.marginBottom = "8px";

  panel.appendChild(heading);

  chunks.forEach((chunk) => {
    const web = chunk.web;
    if (!web?.uri) return;

    try {
      const url = new URL(web.uri);

      if (!["https:", "http:"].includes(url.protocol)) return;

      const link = document.createElement("a");
      link.href = url.href;
      link.textContent = web.title || url.hostname;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.style.display = "block";
      link.style.marginBottom = "7px";

      panel.appendChild(link);
    } catch (_) {}
  });

  if (searchHTML) {
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-same-origin");
    frame.srcdoc = searchHTML;
    frame.title = "Cadangan Google Search";
    frame.style.width = "100%";
    frame.style.height = "110px";
    frame.style.border = "0";

    panel.appendChild(frame);
  }

  container.appendChild(panel);
}

/* =========================================
   4. NAVIGATION TABS
========================================= */

function openTab(tabName) {
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.tab === tabName);
  });

  document.querySelectorAll(".panel").forEach((panel) => {
    panel.classList.toggle("active", panel.id === tabName);
  });

  $("sidebar")?.classList.remove("open");
}

document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    openTab(tab.dataset.tab);
  });
});


/* COARI — LOGIN ICON NAVIGATION */

const loginTopBtn = $("loginTopBtn");

loginTopBtn?.addEventListener("click", () => {
  openTab("account");
});


$("menuToggle")?.addEventListener("click", () => {
  $("sidebar")?.classList.toggle("open");
});

document.addEventListener("click", (event) => {
  const sidebar = $("sidebar");
  const menuButton = $("menuToggle");

  if (
    sidebar &&
    sidebar.classList.contains("open") &&
    !sidebar.contains(event.target) &&
    !menuButton?.contains(event.target)
  ) {
    sidebar.classList.remove("open");
  }
});

/* =========================================
   5. PASSWORD SHOW / HIDE
========================================= */

$("togglePassword")?.addEventListener("click", () => {
  const passwordInput = $("password");
  const toggleButton = $("togglePassword");

  if (!passwordInput || !toggleButton) return;

  const isHidden = passwordInput.type === "password";

  passwordInput.type = isHidden ? "text" : "password";

  const label = isHidden
    ? "Sembunyikan kata laluan"
    : "Tunjukkan kata laluan";

  toggleButton.setAttribute("aria-label", label);
  toggleButton.setAttribute("title", label);

  toggleButton.innerHTML = isHidden
    ? `<svg viewBox="0 0 24 24" width="22" height="22"
        fill="none" stroke="currentColor" stroke-width="1.8"
        stroke-linecap="round" stroke-linejoin="round"
        aria-hidden="true">
        <path d="M3 3l18 18"/>
        <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8"/>
        <path d="M9.9 5.2A10.8 10.8 0 0 1 12 5
        c6.5 0 10 7 10 7a16 16 0 0 1-3.1 3.8"/>
        <path d="M6.2 6.2C3.5 8 2 12 2 12s3.5 7 10 7
        c1.3 0 2.5-.3 3.5-.8"/>
      </svg>`
    : `<svg viewBox="0 0 24 24" width="22" height="22"
        fill="none" stroke="currentColor" stroke-width="1.8"
        stroke-linecap="round" stroke-linejoin="round"
        aria-hidden="true">
        <path d="M2 12s3.5-7 10-7 10 7 10 7
        -3.5 7-10 7S2 12 2 12Z"/>
        <circle cx="12" cy="12" r="3"/>
      </svg>`;
});

/* =========================================
   6. CHAT COMPOSER — V11
========================================= */

function updateComposer() {
  const input = $("chatInput");
  const camera = $("cameraControl");
  const voice = $("voiceBtn");
  const send = $("sendBtn");

  if (!input) return;

  const hasText = input.value.trim().length > 0;

  // Ada teks: sembunyikan kamera dan voice.
  camera?.classList.toggle("hidden", hasText);
  voice?.classList.toggle("hidden", hasText);

  // Ada teks: tunjukkan butang hantar.
  send?.classList.toggle("hidden", !hasText);

  // Semasa AI sedang memproses, elakkan penghantaran berganda.
  if (send) {
    send.disabled = isSending || !hasText;
  }
}

function resizeChatInput() {
  const input = $("chatInput");
  if (!input) return;

  // Reset dahulu supaya ketinggian dikira semula dengan tepat.
  input.style.height = "auto";

  const minHeight = 26;
  const maxHeight = 150;

  const newHeight = Math.min(
    Math.max(input.scrollHeight, minHeight),
    maxHeight
  );

  input.style.height = `${newHeight}px`;

  // Apabila mencapai ketinggian maksimum, teks boleh diskrol.
  input.style.overflowY =
    input.scrollHeight > maxHeight ? "auto" : "hidden";
}

$("chatInput")?.addEventListener("input", () => {
  updateComposer();
  resizeChatInput();
});

$("chatInput")?.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    $("chatForm")?.requestSubmit();
  }
});

// Tetapkan keadaan composer ketika COARI mula dibuka.
updateComposer();
resizeChatInput();

/* =========================================
   7. CHAT DISPLAY
========================================= */

function scrollChatToBottom() {
  const chatLog = $("chatLog");
  if (!chatLog) return;

  chatLog.scrollTop = chatLog.scrollHeight;
}

function scrollChatToMessageTop(message) {
  const chatLog = $("chatLog");
  if (!chatLog || !message) return;

  const chatRect = chatLog.getBoundingClientRect();
  const messageRect = message.getBoundingClientRect();

  chatLog.scrollTop += messageRect.top - chatRect.top;
}

/* COARI — SAFE MARKDOWN RENDERER */

function renderCoariMarkdown(content) {
  if (!window.marked || !window.DOMPurify) {
    return null;
  }

  const html = window.marked.parse(content || "", {
    gfm: true,
    breaks: true
  });

  return window.DOMPurify.sanitize(html);
}

/* COARI — CODE BLOCK COPY BUTTON */

function addCoariCodeButtons(container) {
  if (!container) return;

  if (window.hljs) {
    container.querySelectorAll("pre code").forEach((code) => {
      if (!code.classList.contains("hljs")) {
        window.hljs.highlightElement(code);
      }
    });
  }

  const codeBlocks = container.querySelectorAll("pre > code");

  codeBlocks.forEach((code) => {
    const pre = code.parentElement;

    if (
      !pre ||
      pre.parentElement.classList.contains("coari-code-block")
    ) {
      return;
    }

    const wrapper = document.createElement("div");
    wrapper.className = "coari-code-block";

    const header = document.createElement("div");
    header.className = "coari-code-header";

    const language = document.createElement("span");
    language.className = "coari-code-language";

    const className = Array.from(code.classList)
      .find((name) => name.startsWith("language-"));

    language.textContent = className
      ? className.replace("language-", "").toUpperCase()
      : "CODE";

    const copyButton = document.createElement("button");
    copyButton.type = "button";
    copyButton.className = "coari-code-copy";
    copyButton.title = "Salin kod";
    copyButton.setAttribute("aria-label", "Salin kod");

    const copyIcon = `
      <svg viewBox="0 0 24 24" width="14" height="14"
           fill="none" stroke="currentColor" stroke-width="1.8"
           stroke-linecap="round" stroke-linejoin="round">
        <rect x="8" y="8" width="13" height="13" rx="2"/>
        <path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>
      </svg>
    `;

    const checkIcon = `
      <svg viewBox="0 0 24 24" width="14" height="14"
           fill="none" stroke="currentColor" stroke-width="2"
           stroke-linecap="round" stroke-linejoin="round">
        <path d="m5 12 5 5L20 7"/>
      </svg>
    `;

    copyButton.innerHTML = copyIcon;

    copyButton.addEventListener("click", async () => {
      try {
        await copyText(code.textContent);
        copyButton.innerHTML = checkIcon;

        setTimeout(() => {
          copyButton.innerHTML = copyIcon;
        }, 1500);
      } catch (error) {
        console.error("Gagal menyalin kod:", error);
      }
    });

    header.appendChild(language);
    header.appendChild(copyButton);

    pre.parentNode.insertBefore(wrapper, pre);
    wrapper.appendChild(header);
    wrapper.appendChild(pre);
  });
}

/* COARI — ADD CHAT MESSAGE */


function addChatMessage(
  role,
  content,
  save = false,
  autoScroll = true,
  createdAt = null
) {
  const chatLog = $("chatLog");
  if (!chatLog) return null;

  chatLog.querySelector(".welcome-message")?.remove();

  const bubble = document.createElement("div");
  bubble.className = `bubble ${role === "user" ? "user" : "bot"}`;

  let displayContent = content;
  let groundingData = null;

  if (role !== "user") {
    const unpacked = unpackGroundingAnswer(content);
    displayContent = unpacked.text;
    groundingData = unpacked.grounding;
  }

  if (role === "user") {
    bubble.textContent = displayContent;
  } else {
    const formatted = renderCoariMarkdown(displayContent);

    if (formatted !== null) {
      bubble.innerHTML = formatted;
      addCoariCodeButtons(bubble);
    } else {
      bubble.textContent = displayContent;
    }

    if (groundingData) {
      renderGroundingPanel(bubble, groundingData);
    }
  }

  chatLog.appendChild(bubble);

  const messageTime = document.createElement("div");
  messageTime.className = "message-time";
  messageTime.textContent = formatChatTimestamp(createdAt || new Date());

  messageTime.style.fontSize = "10px";
  messageTime.style.opacity = "0.65";
  messageTime.style.lineHeight = "1.4";
  messageTime.style.marginTop = "3px";
  messageTime.style.marginBottom = "0px";
  messageTime.style.padding = "0 4px";
  messageTime.style.alignSelf = role === "user" ? "flex-end" : "flex-start";
  messageTime.style.textAlign = role === "user" ? "right" : "left";

  chatLog.appendChild(messageTime);

  if (role !== "user") {
    const actions = document.createElement("div");
    actions.className = "message-actions";

    actions.style.setProperty("margin-top", "0px", "important");
    actions.style.setProperty("padding-top", "0px", "important");
    actions.style.display = "flex";
    actions.style.alignItems = "center";
    actions.style.gap = "10px";

    const coariGradientId =
      "coari-gradient-" + Math.random().toString(36).slice(2);

    actions.innerHTML = `
      <button class="coari-action-btn" type="button" data-action="like" aria-label="Like">
        <svg viewBox="0 0 24 24" width="20" height="20">
          <defs>
            <linearGradient id="${coariGradientId}" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#a855f7"/>
              <stop offset="55%" stop-color="#3b82f6"/>
              <stop offset="100%" stop-color="#22d3ee"/>
            </linearGradient>
          </defs>
          <path d="M7 10v11H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3Zm0 0 5-8 1 1v5h6a2 2 0 0 1 2 2l-2 9a2 2 0 0 1-2 2H7" fill="none" stroke="url(#${coariGradientId})" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </button>

      <button class="coari-action-btn" type="button" data-action="dislike" aria-label="Dislike">
        <svg viewBox="0 0 24 24" width="20" height="20">
          <path d="M7 14V3H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h3Zm0 0 5 8 1-1v-5h6a2 2 0 0 0 2-2l-2-9a2 2 0 0 0-2-2H7" fill="none" stroke="url(#${coariGradientId})" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </button>

      <button class="coari-action-btn" type="button" data-action="read" aria-label="Read aloud">
        <svg viewBox="0 0 24 24" width="20" height="20">
          <path d="M11 5 6 9H2v6h4l5 4V5Zm4 4a5 5 0 0 1 0 6m3-9a9 9 0 0 1 0 12" fill="none" stroke="url(#${coariGradientId})" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </button>

      <button class="coari-action-btn" type="button" data-action="share" aria-label="Share">
        <svg viewBox="0 0 24 24" width="20" height="20">
          <path d="M12 16V3m-5 5 5-5 5 5M5 13v7h14v-7" fill="none" stroke="url(#${coariGradientId})" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </button>

      <button class="coari-action-btn" type="button" data-action="copy" aria-label="Copy">
        <svg viewBox="0 0 24 24" width="20" height="20">
          <rect x="8" y="8" width="13" height="13" rx="2" fill="none" stroke="url(#${coariGradientId})" stroke-width="1.8"/>
          <path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" fill="none" stroke="url(#${coariGradientId})" stroke-width="1.8" stroke-linecap="round"/>
        </svg>
      </button>
    `;

    
actions.querySelector('[data-action="copy"]')
  .addEventListener("click", async () => {
    const copyContent = bubble.cloneNode(true);

    copyContent.querySelectorAll(
      "button, .message-actions, .message-time"
    ).forEach(element => element.remove());

    function convertToWhatsAppBold(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        return node.textContent;
      }

      if (node.nodeType !== Node.ELEMENT_NODE) {
        return "";
      }

      const tag = node.tagName.toLowerCase();

      const content = Array.from(node.childNodes)
        .map(convertToWhatsAppBold)
        .join("");

      if (
        ["strong", "b", "h1", "h2", "h3", "h4", "h5", "h6"]
          .includes(tag)
      ) {
        return `*${content.trim()}*`;
      }

      if (tag === "li") {
        return "• " + content.trim() + "\n";
      }

      if (tag === "p" || tag === "div" || tag === "blockquote") {
        return content + "\n\n";
      }

      if (tag === "br") {
        return "\n";
      }

      return content;
    }

    const plainText = copyContent.innerText ||
      copyContent.textContent || "";

    const whatsappText = Array.from(copyContent.childNodes)
      .map(convertToWhatsAppBold)
      .join("")
      .trim();

    try {
      await navigator.clipboard.writeText(whatsappText);
      alert("Teks berjaya disalin.");
    } catch (error) {
      alert("Salinan gagal. Sila cuba semula.");
    }
  });


    const likeBtn = actions.querySelector('[data-action="like"]');
    const dislikeBtn = actions.querySelector('[data-action="dislike"]');

    likeBtn.addEventListener("click", () => {
      likeBtn.classList.toggle("active");
      dislikeBtn.classList.remove("active");
    });

    dislikeBtn.addEventListener("click", () => {
      dislikeBtn.classList.toggle("active");
      likeBtn.classList.remove("active");
    });

    actions.querySelector('[data-action="read"]')
      .addEventListener("click", () => {
        speakText(displayContent);
      });

    actions.querySelector('[data-action="share"]')
      .addEventListener("click", async () => {
        const shareContent = bubble.innerText || bubble.textContent || "";

        if (navigator.share) {
          try {
            await navigator.share({
              title: "COARI",
              text: shareContent.trim()
            });
          } catch (error) {
            if (error.name !== "AbortError") {
              copyText(shareContent.trim());
            }
          }
        } else {
          copyText(shareContent.trim());
        }
      });

    chatLog.appendChild(actions);
  }

  if (autoScroll) {
    scrollChatToBottom();
  }

  updateScrollDownButton();

  return bubble;
}


/* =========================================
   8. COPY TEXT
========================================= */


async function copyText(text) {
  const plainText = String(text ?? "");

  try {
    await navigator.clipboard.writeText(plainText);
    alert("Teks berjaya disalin.");
  } catch (error) {
    const temporary = document.createElement("textarea");
    temporary.value = plainText;
    document.body.appendChild(temporary);
    temporary.select();

    const success = document.execCommand("copy");
    temporary.remove();

    alert(success
      ? "Teks berjaya disalin."
      : "Tidak berjaya menyalin teks.");
  }
}



/* =========================================
   9. READ ALOUD
========================================= */

function speakText(text) {
  if (!("speechSynthesis" in window)) {
    alert("Pelayar ini tidak menyokong bacaan suara.");
    return;
  }

  window.speechSynthesis.cancel();

  const speech = new SpeechSynthesisUtterance(text);
  speech.lang = "ms-MY";
  speech.rate = 1;
  speech.pitch = 1;

  window.speechSynthesis.speak(speech);
}

/* =========================================
   10. SCROLL DOWN BUTTON
========================================= */

function updateScrollDownButton() {
  const chatLog = $("chatLog");
  const button = $("scrollDownBtn");

  if (!chatLog || !button) return;

  const distance =
    chatLog.scrollHeight -
    chatLog.scrollTop -
    chatLog.clientHeight;

  button.classList.toggle("visible", distance > 100);
}

$("chatLog")?.addEventListener("scroll", updateScrollDownButton);

$("scrollDownBtn")?.addEventListener("click", scrollChatToBottom);

if ($("chatLog")) {
  const observer = new MutationObserver(updateScrollDownButton);

  observer.observe($("chatLog"), {
    childList: true,
    subtree: true
  });
}

/* =========================================
   11. ATTACHMENTS
========================================= */

function renderAttachmentPreview() {
  const preview = $("attachmentPreview");
  if (!preview) return;

  preview.innerHTML = "";

  if (selectedAttachments.length === 0) {
    preview.classList.add("hidden");
    return;
  }

  preview.classList.remove("hidden");

  selectedAttachments.forEach((file, index) => {
    const item = document.createElement("div");
    item.style.display = "flex";
    item.style.alignItems = "center";
    item.style.justifyContent = "space-between";
    item.style.gap = "8px";
    item.style.marginBottom = "5px";

    const name = document.createElement("span");
    name.textContent = `${file.name} (${Math.round(file.size / 1024)} KB)`;

    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "✕";
    remove.setAttribute("aria-label", `Buang ${file.name}`);

    remove.addEventListener("click", () => {
      selectedAttachments.splice(index, 1);
      renderAttachmentPreview();
    });

    item.append(name, remove);
    preview.appendChild(item);
  });
}

$("attachBtn")?.addEventListener("click", () => {
  $("attachmentInput")?.click();
});

$("attachmentInput")?.addEventListener("change", (event) => {
  const files = Array.from(event.target.files || []);

  selectedAttachments.push(...files);
  renderAttachmentPreview();

  event.target.value = "";
});

$("cameraInput")?.addEventListener("change", (event) => {
  const files = Array.from(event.target.files || []);

  selectedAttachments.push(...files);
  renderAttachmentPreview();

  event.target.value = "";
});

/* =========================================
   12. MICROPHONE SPEECH RECOGNITION
========================================= */

function setupMicrophone() {
  const SpeechRecognition =
    window.SpeechRecognition ||
    window.webkitSpeechRecognition;

  if (!SpeechRecognition) {
    showMessage(
      $("authMessage"),
      "Pelayar ini tidak menyokong pengecaman suara.",
      true
    );
    return;
  }

  recognition = new SpeechRecognition();
  recognition.lang = "ms-MY";
  recognition.continuous = false;
  recognition.interimResults = false;

  recognition.onstart = () => {
    isRecording = true;
    $("micBtn")?.classList.add("recording");
    $("micBtn")?.setAttribute("aria-label", "Sedang merakam");
  };

  recognition.onresult = (event) => {
    const transcript = event.results[0][0].transcript;
    const input = $("chatInput");

    if (input) {
      input.value = `${input.value} ${transcript}`.trim();
      updateComposer();
      resizeChatInput();
    }
  };

  recognition.onerror = () => {
    isRecording = false;
    $("micBtn")?.classList.remove("recording");
    $("micBtn")?.setAttribute("aria-label", "Mikrofon");
  };

  recognition.onend = () => {
    isRecording = false;
    $("micBtn")?.classList.remove("recording");
    $("micBtn")?.setAttribute("aria-label", "Mikrofon");
  };
}

setupMicrophone();

$("micBtn")?.addEventListener("click", () => {
  if (!recognition) {
    alert("Fungsi mikrofon tidak tersedia pada pelayar ini.");
    return;
  }

  try {
    if (isRecording) {
      recognition.stop();
    } else {
      recognition.start();
    }
  } catch (error) {
    console.error("Microphone error:", error);
  }
});

/* =========================================
   13. VOICE MODE
========================================= */

$("voiceBtn")?.addEventListener("click", () => {
  const input = $("chatInput");

  if (!input) return;

  const text = input.value.trim();

  if (text) {
    speakText(text);
  } else {
    alert("Tulis mesej dahulu untuk menggunakan bacaan suara.");
  }
});

/* =========================================
   14. CONVERSATION DATABASE
========================================= */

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
    console.error("Create conversation:", error);
    alert("Tidak berjaya mencipta perbualan: " + error.message);
    return null;
  }

  return data;
}

async function saveChatMessage(conversationId, role, content) {
  if (!currentUser || !conversationId) return false;

  const { data, error } = await supabaseClient
    .from("messages")
    .insert({
      conversation_id: conversationId,
      user_id: currentUser.id,
      role,
      content
    })
    .select("created_at")
    .single();

  if (error) {
    console.error("Save message:", error);
    return false;
  }

  return data;
}

async function loadConversations() {
  const list = $("sidebarConversationList");
  if (!list) return;

  list.innerHTML = "";

  if (!currentUser) {
    list.innerHTML = `<p class="empty">Log masuk untuk melihat sejarah.</p>`;
    return;
  }

  const { data, error } = await supabaseClient
    .from("conversations")
    .select("*")
    .eq("user_id", currentUser.id)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Load conversations:", error);
    list.innerHTML = `<p class="empty">Gagal memuatkan sejarah perbualan.</p>`;
    return;
  }

  conversations = data || [];

  if (conversations.length === 0) {
    list.innerHTML = `<p class="empty">Belum ada perbualan.</p>`;
    return;
  }

  conversations.forEach((conversation) => {
    const row = document.createElement("div");
    row.className = "conversation-row";

    const openButton = document.createElement("button");
    openButton.type = "button";
    openButton.className = "conversation-open";
    openButton.textContent = conversation.title || "Perbualan baharu";
    openButton.addEventListener("click", () => {
      openConversation(conversation.id);
    });

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "conversation-delete";
    deleteButton.textContent = "🗑";
    deleteButton.title = "Padam perbualan";
    deleteButton.addEventListener("click", () => {
      deleteConversation(conversation.id);
    });

    row.append(openButton, deleteButton);
    list.appendChild(row);
  });
}

async function openConversation(conversationId) {
  if (!currentUser) return;

  const { data, error } = await supabaseClient
    .from("messages")
    .select("*")
    .eq("conversation_id", conversationId)
    .eq("user_id", currentUser.id)
    .order("created_at", { ascending: true });

  if (error) {
    alert("Gagal membuka perbualan: " + error.message);
    return;
  }

  activeConversationId = conversationId;
  renderConversationMessages(data || []);
  openTab("chat");
}

async function deleteConversation(conversationId) {
  if (!currentUser) return;

  if (!confirm("Padam perbualan ini?")) return;

  const { error } = await supabaseClient
    .from("conversations")
    .delete()
    .eq("id", conversationId)
    .eq("user_id", currentUser.id);

  if (error) {
    alert("Gagal memadam perbualan: " + error.message);
    return;
  }

  if (activeConversationId === conversationId) {
    activeConversationId = null;
    resetChat();
  }

  await loadConversations();
}

function resetChat() {
  activeConversationId = null;

  if ($("chatLog")) {
    $("chatLog").innerHTML = `
      <div class="welcome-message">
        <h2>Hai! Saya COARI AI.</h2>
        <p>Apa yang ingin anda hasilkan hari ini?</p>
      </div>
    `;
  }

  if ($("chatInput")) {
    $("chatInput").value = "";
    resizeChatInput();
  }

  selectedAttachments = [];
  renderAttachmentPreview();
  updateComposer();
}

async function createNewConversation() {
  resetChat();
  $("chatInput")?.focus();
  $("sidebar")?.classList.remove("open");
}

$("newChatTop")?.addEventListener("click", createNewConversation);
$("sidebarNewChat")?.addEventListener("click", createNewConversation);

/* =========================================
   15. AI CHAT
========================================= */


/* =========================================
   15. AI CHAT — COARI
========================================= */

async function askCOARI(messages, onToken, onGrounding, enableSearch = false) {
  const COARI_WORKER_URL =
    "https://coari-ai-chat-api.coari-studio.workers.dev";

  const response = await fetch(COARI_WORKER_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      messages,
      enableSearch
    })
  });

  if (!response.ok) {
    let errorMessage = "COARI AI gagal menjawab.";

    try {
      const errorData = await response.json();
      errorMessage = errorData.error || errorMessage;
    } catch (_) {}

    throw new Error(errorMessage);
  }

  if (!response.body) {
    throw new Error("Streaming tidak tersedia pada pelayar ini.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();

  let buffer = "";
  let fullAnswer = "";

  function processEvent(eventText) {
    const lines = eventText.split(/\r?\n/);

    for (const line of lines) {
      if (!line.startsWith("data:")) continue;

      const rawData = line.slice(5).trim();

      if (!rawData || rawData === "[DONE]") continue;

      let payload;

      try {
        payload = JSON.parse(rawData);
      } catch (_) {
        continue;
      }

      if (
        payload.coariGrounding &&
        typeof onGrounding === "function"
      ) {
        onGrounding(payload.coariGrounding);
      }

      if (payload.error) {
        throw new Error(payload.error);
      }

      const chunk =
        payload.response ||
        payload.choices?.[0]?.delta?.content ||
        payload.choices?.[0]?.message?.content ||
        "";

      if (typeof chunk === "string" && chunk) {
        fullAnswer += chunk;

        if (typeof onToken === "function") {
          onToken(chunk);
        }
      }
    }
  }

  try {
    while (true) {
      const { value, done } = await reader.read();

      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      const events = buffer.split(/\r?\n\r?\n/);
      buffer = events.pop() || "";

      for (const eventText of events) {
        processEvent(eventText);
      }
    }

    buffer += decoder.decode();

    if (buffer.trim()) {
      processEvent(buffer);
    }

  } finally {
    reader.releaseLock();
  }

  if (!fullAnswer) {
    throw new Error("COARI AI tidak memberikan jawapan.");
  }

  return fullAnswer;
}


/* =========================================
   CHAT FORM SUBMISSION
========================================= */

$("chatForm")?.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (isSending) return;

  const input = $("chatInput");
  const sendButton = $("sendBtn");

  const userText = input?.value.trim();
  if (!userText) return;

  if (!currentUser) {
    alert("Sila log masuk ke akaun COARI dahulu.");
    openTab("account");
    return;
  }

  isSending = true;
  updateComposer();

  if (sendButton) {
    sendButton.disabled = true;
  }

  input.value = "";
  resizeChatInput();
  updateComposer();

  addChatMessage("user", userText);

  let streamingBubble = null;

  try {
    if (!activeConversationId) {
      const title = userText.length > 45
        ? userText.slice(0, 45) + "..."
        : userText;

      const conversation = await createConversation(title);

      if (!conversation) {
        throw new Error("Perbualan baharu tidak dapat dicipta.");
      }

      activeConversationId = conversation.id;
    }

    await saveChatMessage(
      activeConversationId,
      "user",
      userText
    );

    /* Ambil 30 mesej paling terkini */

    const { data: history, error: historyError } =
      await supabaseClient
        .from("messages")
        .select("role, content, created_at")
        .eq("conversation_id", activeConversationId)
        .eq("user_id", currentUser.id)
        .order("created_at", { ascending: false })
        .limit(30);

    if (historyError) throw historyError;

    /* Susun mesej dari lama ke baharu
       dan bersihkan metadata Google Search */

    const cleanHistory = (history || [])
      .reverse()
      .map((message) => {
        if (message.role !== "assistant") {
          return message;
        }

        return {
          ...message,
          content: unpackGroundingAnswer(message.content).text
        };
      });

    streamingBubble = document.createElement("div");
    streamingBubble.className = "bubble bot";
    streamingBubble.classList.add("coari-thinking");
    streamingBubble.textContent = "";

    $("chatLog")?.appendChild(streamingBubble);
    scrollChatToMessageTop(streamingBubble);

    let streamingContent = "";
    let groundingData = null;

    const answer = await askCOARI(
      cleanHistory.length
        ? cleanHistory
        : [{ role: "user", content: userText }],

      (chunk) => {
        streamingContent += chunk;

        if (streamingBubble.classList.contains("coari-thinking")) {
          streamingBubble.classList.remove("coari-thinking");
        }

        const formatted = renderCoariMarkdown(streamingContent);

        if (formatted !== null) {
          streamingBubble.innerHTML = formatted;
          addCoariCodeButtons(streamingBubble);
        } else {
          streamingBubble.textContent = streamingContent;
        }

        updateScrollDownButton();
      },

      (metadata) => {
        groundingData = metadata;
      },

      true
    );

    streamingBubble.remove();
    streamingBubble = null;

    const answerToSave = groundingData
      ? packGroundingAnswer(answer, groundingData)
      : answer;

    addChatMessage("assistant", answerToSave, false, false);

    await saveChatMessage(
      activeConversationId,
      "assistant",
      answerToSave
    );

    await loadConversations();

  } catch (error) {
    console.error("COARI AI error:", error);

    streamingBubble?.remove();
    streamingBubble = null;

    addChatMessage(
      "assistant",
      "Maaf, COARI menghadapi masalah ketika memproses permintaan ini. Sila cuba sekali lagi."
    );

    alert("Ralat AI Chat: " + (error.message || error));

  } finally {
    isSending = false;
    updateComposer();
    input.focus();
  }
});


/* =========================================
   16. PROJECTS DATABASE
========================================= */

async function loadProjects() {
  const projectList = $("projectList");
  if (!projectList) return;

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
    console.error("Load projects:", error);
    projectList.innerHTML = `<p class="empty">Gagal memuatkan projek.</p>`;
    return;
  }

  projects = data || [];
  renderProjects();
}

function renderProjects() {
  const projectList = $("projectList");
  if (!projectList) return;

  projectList.innerHTML = "";

  let sorted = [...projects];
  const sort = $("projectSort")?.value || "newest";

  if (sort === "oldest") {
    sorted.sort((a, b) =>
      new Date(a.created_at) - new Date(b.created_at)
    );
  } else if (sort === "az") {
    sorted.sort((a, b) =>
      (a.title || "").localeCompare(b.title || "")
    );
  } else {
    sorted.sort((a, b) =>
      new Date(b.created_at) - new Date(a.created_at)
    );
  }

  if (sorted.length === 0) {
    projectList.innerHTML = `<p class="empty">Belum ada projek.</p>`;
    return;
  }

  sorted.forEach((project) => {
    const card = document.createElement("div");
    card.className = "project";

    const heading = document.createElement("h3");
    heading.textContent = project.title || "Projek tanpa tajuk";

    const body = document.createElement("p");
    body.textContent = project.body || "";

    const date = document.createElement("small");
    date.textContent = formatDate(project.created_at);

    const actions = document.createElement("div");
    actions.className = "message-actions";

    const filesButton = document.createElement("button");
    filesButton.type = "button";
    filesButton.textContent = "Fail projek";
    filesButton.addEventListener("click", () => {
      showProjectFiles(project.id);
    });

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.textContent = "Padam";
    deleteButton.addEventListener("click", () => {
      deleteProject(project.id);
    });

    actions.append(filesButton, deleteButton);
    card.append(heading, body, date, actions);
    projectList.appendChild(card);
  });
}

$("projectSort")?.addEventListener("change", renderProjects);

async function saveProject(title, body) {
  if (!currentUser) {
    alert("Sila log masuk dahulu.");
    return null;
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
    console.error("Save project:", error);
    alert("Gagal menyimpan projek: " + error.message);
    return null;
  }

  await loadProjects();
  return data;
}

$("showNewProject")?.addEventListener("click", () => {
  $("newProjectForm")?.classList.remove("hidden");
});

$("cancelNewProject")?.addEventListener("click", () => {
  $("newProjectForm")?.classList.add("hidden");
});

$("saveNewProject")?.addEventListener("click", async () => {
  const title = $("newProjectTitle")?.value.trim();
  const body = $("newProjectBody")?.value.trim();

  if (!title) {
    alert("Masukkan nama projek dahulu.");
    return;
  }

  const saved = await saveProject(title, body);

  if (saved) {
    $("newProjectTitle").value = "";
    $("newProjectBody").value = "";
    $("newProjectForm")?.classList.add("hidden");
    alert("Projek berjaya disimpan.");
  }
});

async function deleteProject(projectId) {
  if (!currentUser) return;

  if (!confirm("Adakah anda mahu memadam projek ini?")) return;

  const { error } = await supabaseClient
    .from("projects")
    .delete()
    .eq("id", projectId)
    .eq("user_id", currentUser.id);

  if (error) {
    alert("Gagal memadam projek: " + error.message);
    return;
  }

  await loadProjects();
}

/* =========================================
   17. PROJECT FILE STORAGE
========================================= */

async function uploadProjectFile(projectId, file) {
  if (!currentUser) throw new Error("Sila log masuk dahulu.");

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const filePath = `${currentUser.id}/${projectId}/${Date.now()}-${safeName}`;

  const { data, error } = await supabaseClient.storage
    .from(STORAGE_BUCKET)
    .upload(filePath, file, {
      upsert: false,
      contentType: file.type || "application/octet-stream"
    });

  if (error) throw error;

  return data;
}

async function showProjectFiles(projectId) {
  if (!currentUser) return;

  const folder = `${currentUser.id}/${projectId}`;

  const { data, error } = await supabaseClient.storage
    .from(STORAGE_BUCKET)
    .list(folder, {
      limit: 100,
      sortBy: { column: "created_at", order: "desc" }
    });

  if (error) {
    alert("Gagal mendapatkan fail projek: " + error.message);
    return;
  }

  if (!data || data.length === 0) {
    alert("Belum ada fail dalam projek ini.");
    return;
  }

  const fileNames = data
    .filter((file) => file.name)
    .map((file) => file.name);

  const chosen = prompt(
    "Fail projek:\n\n" +
    fileNames.map((name, index) => `${index + 1}. ${name}`).join("\n") +
    "\n\nMasukkan nombor fail untuk dibuka:"
  );

  if (!chosen) return;

  const index = Number(chosen) - 1;
  const file = data[index];

  if (!file) {
    alert("Pilihan fail tidak sah.");
    return;
  }

  const filePath = `${folder}/${file.name}`;

  const { data: signed, error: signedError } =
    await supabaseClient.storage
      .from(STORAGE_BUCKET)
      .createSignedUrl(filePath, 60 * 60);

  if (signedError) {
    alert("Gagal membuka fail: " + signedError.message);
    return;
  }

  window.open(signed.signedUrl, "_blank");
}

/* =========================================
   18. AI MUSIC — GENERATE LYRICS
========================================= */

$("createLyrics")?.addEventListener("click", async () => {
  const title = $("songTitle")?.value.trim();
  const style = $("songStyle")?.value;
  const mood = $("songMood")?.value;
  const idea = $("songIdea")?.value.trim();
  const result = $("lyricsResult");
  const button = $("createLyrics");

  if (!idea) {
    alert("Masukkan idea atau cerita lagu dahulu.");
    return;
  }

  button.disabled = true;
  button.textContent = "Sedang mencipta lirik...";

  result?.classList.remove("hidden");
  if (result) result.textContent = "COARI sedang menghasilkan lirik lagu anda...";

  try {
    const prompt = `
Cipta lirik lagu dalam Bahasa Melayu.

Tajuk: ${title || "Cadangkan tajuk yang sesuai"}
Gaya muzik: ${style}
Suasana: ${mood}
Idea cerita: ${idea}

Hasilkan lirik lengkap dengan susunan:
Verse 1
Pre-Chorus
Chorus
Verse 2
Pre-Chorus
Chorus
Bridge
Final Chorus

Pastikan lirik asli, puitis, mempunyai maksud mendalam
dan sesuai dinyanyikan.
`;

    const lyrics = await askCOARI([
      { role: "user", content: prompt }
    ]);

    latestGeneratedLyrics = lyrics;

    result.innerHTML = "";
    const text = document.createElement("div");
    text.textContent = lyrics;

    const actions = document.createElement("div");
    actions.className = "message-actions";

    const copyButton = document.createElement("button");
    copyButton.type = "button";
    copyButton.textContent = "Salin Lirik";
    copyButton.addEventListener("click", () => copyText(lyrics));

    const saveButton = document.createElement("button");
    saveButton.type = "button";
    saveButton.textContent = "Simpan ke Projek";
    saveButton.addEventListener("click", async () => {
      const saved = await saveProject(
        title || "Lirik Lagu COARI",
        lyrics
      );

      if (saved) alert("Lirik berjaya disimpan ke Projek.");
    });

    actions.append(copyButton, saveButton);
    result.append(text, actions);

  } catch (error) {
    console.error("Lyrics error:", error);
    if (result) {
      result.textContent = "Gagal menghasilkan lirik: " + error.message;
    }
  } finally {
    button.disabled = false;
    button.textContent = "Bina Lirik Lagu";
  }
});

/* =========================================
   19. AI VIDEO — GENERATE PROMPT
========================================= */

$("makeVideo")?.addEventListener("click", async () => {
  const promptInput = $("videoPrompt");
  const result = $("videoResult");
  const button = $("makeVideo");
  const idea = promptInput?.value.trim();

  if (!idea) {
    alert("Ceritakan video yang anda mahu hasilkan dahulu.");
    return;
  }

  button.disabled = true;
  button.textContent = "Sedang membina prompt...";

  result?.classList.remove("hidden");
  if (result) result.textContent = "COARI sedang menyediakan prompt video...";

  try {
    const prompt = `
Bina prompt video AI yang terperinci berdasarkan idea berikut:

${idea}

Sediakan:
1. Visual dan suasana
2. Subjek utama
3. Pergerakan kamera
4. Pencahayaan
5. Gaya visual
6. Pergerakan dan aksi
7. Tempoh dan nisbah video yang dicadangkan

Tulis prompt akhir yang boleh digunakan dalam penjana video AI.
`;

    const videoPrompt = await askCOARI([
      { role: "user", content: prompt }
    ]);

    result.innerHTML = "";

    const text = document.createElement("div");
    text.textContent = videoPrompt;

    const actions = document.createElement("div");
    actions.className = "message-actions";

    const copyButton = document.createElement("button");
    copyButton.type = "button";
    copyButton.textContent = "Salin Prompt";
    copyButton.addEventListener("click", () => copyText(videoPrompt));

    const saveButton = document.createElement("button");
    saveButton.type = "button";
    saveButton.textContent = "Simpan ke Projek";
    saveButton.addEventListener("click", async () => {
      const saved = await saveProject("Prompt Video COARI", videoPrompt);
      if (saved) alert("Prompt video berjaya disimpan.");
    });

    actions.append(copyButton, saveButton);
    result.append(text, actions);

  } catch (error) {
    console.error("Video prompt error:", error);
    if (result) {
      result.textContent = "Gagal membina prompt: " + error.message;
    }
  } finally {
    button.disabled = false;
    button.textContent = "Bina Prompt Video";
  }
});

/* =========================================
   20. AI EDITOR — IMPORT MEDIA
========================================= */

function clearEditorMedia() {
  editorMedia.forEach((item) => {
    if (item.url) URL.revokeObjectURL(item.url);
  });

  editorMedia = [];
}

function renderEditorMedia() {
  const preview = $("editorPreview");
  if (!preview) return;

  preview.innerHTML = "";

  if (editorMedia.length === 0) {
    preview.innerHTML = `<p class="empty">Belum ada media dipilih.</p>`;
    return;
  }

  editorMedia.forEach((item) => {
    const wrapper = document.createElement("div");

    let mediaElement;

    if (item.file.type.startsWith("video/")) {
      mediaElement = document.createElement("video");
      mediaElement.controls = true;
    } else {
      mediaElement = document.createElement("img");
      mediaElement.alt = item.file.name;
    }

    mediaElement.src = item.url;

    const name = document.createElement("small");
    name.textContent = item.file.name;

    wrapper.append(mediaElement, name);
    preview.appendChild(wrapper);
  });
}

$("editorFiles")?.addEventListener("change", (event) => {
  const files = Array.from(event.target.files || []);

  clearEditorMedia();

  files.forEach((file) => {
    if (
      file.type.startsWith("image/") ||
      file.type.startsWith("video/")
    ) {
      editorMedia.push({
        file,
        url: URL.createObjectURL(file)
      });
    }
  });

  renderEditorMedia();
  event.target.value = "";
});

$("saveEditProject")?.addEventListener("click", async () => {
  if (!currentUser) {
    alert("Sila log masuk dahulu.");
    openTab("account");
    return;
  }

  const text = $("editorText")?.value.trim() || "";
  const files = editorMedia.map((item) => item.file);

  if (!text && files.length === 0) {
    alert("Import media atau masukkan teks dahulu.");
    return;
  }

  const project = await saveProject(
    "Bahan AI Editor",
    text || "Media yang diimport melalui AI Editor."
  );

  if (!project) return;

  try {
    for (const file of files) {
      await uploadProjectFile(project.id, file);
    }

    alert("Bahan berjaya disimpan ke Projek.");

  } catch (error) {
    console.error("Editor upload error:", error);
    alert("Projek disimpan, tetapi ada fail yang gagal dimuat naik: " + error.message);
  }
});

/* =========================================
   21. ACCOUNT — SIGN UP
========================================= */

$("signup")?.addEventListener("click", async () => {
  const email = $("email")?.value.trim();
  const password = $("password")?.value;

  if (!email || !password) {
    showMessage($("authMessage"), "Masukkan email dan kata laluan.", true);
    return;
  }

  if (password.length < 6) {
    showMessage($("authMessage"), "Kata laluan mestilah sekurang-kurangnya 6 aksara.", true);
    return;
  }

  const { data, error } = await supabaseClient.auth.signUp({
    email,
    password
  });

  if (error) {
    showMessage($("authMessage"), error.message, true);
    return;
  }

  if (data.session) {
    showMessage($("authMessage"), "Akaun berjaya didaftarkan dan anda telah log masuk.");
  } else {
    showMessage(
      $("authMessage"),
      "Pendaftaran berjaya. Semak email anda jika pengesahan email diperlukan."
    );
  }
});

/* =========================================
   22. ACCOUNT — LOGIN
========================================= */

$("login")?.addEventListener("click", async () => {
  const email = $("email")?.value.trim();
  const password = $("password")?.value;

  if (!email || !password) {
    showMessage($("authMessage"), "Masukkan email dan kata laluan.", true);
    return;
  }

  const { error } = await supabaseClient.auth.signInWithPassword({
    email,
    password
  });

  if (error) {
    showMessage($("authMessage"), error.message, true);
    return;
  }

  showMessage($("authMessage"), "Log masuk berjaya.");
});

/* =========================================
   23. ACCOUNT — LOGOUT
========================================= */

$("logout")?.addEventListener("click", async () => {
  const { error } = await supabaseClient.auth.signOut();

  if (error) {
    showMessage($("authMessage"), error.message, true);
    return;
  }

  showMessage($("authMessage"), "Anda telah log keluar.");
});

/* =========================================
   24. UPDATE ACCOUNT DISPLAY
========================================= */

function updateAccountDisplay() {
  const profile = $("accountProfile");

  if (!profile) return;

  if (currentUser) {
    profile.textContent = `Log masuk sebagai: ${currentUser.email}`;
  } else {
    profile.textContent = "Log masuk untuk mengurus akaun dan projek anda.";
  }
}

/* =========================================
   25. AUTH STATE
========================================= */

async function handleAuthChange(user) {
  currentUser = user || null;

  updateAccountDisplay();

  if (currentUser) {
    await loadConversations();
    await loadProjects();
  } else {
    conversations = [];
    projects = [];
    activeConversationId = null;

    if ($("sidebarConversationList")) {
      $("sidebarConversationList").innerHTML =
        `<p class="empty">Log masuk untuk melihat sejarah.</p>`;
    }

    renderProjects();
    resetChat();
  }
}

supabaseClient.auth.onAuthStateChange((event, session) => {
  const user = session?.user || null;

  setTimeout(() => {
    handleAuthChange(user);
  }, 0);
});

/* =========================================
   26. START COARI
========================================= */

async function startCOARI() {
  try {
    const { data, error } = await supabaseClient.auth.getSession();

    if (error) throw error;

    await handleAuthChange(data.session?.user || null);

    console.log("COARI V11 started successfully.");

  } catch (error) {
    console.error("COARI startup error:", error);
    showMessage(
      $("authMessage"),
      "COARI gagal memulakan sesi: " + error.message,
      true
    );
  }
}

startCOARI();

/* =========================================
   27. CLEANUP
========================================= */

window.addEventListener("beforeunload", () => {
  clearEditorMedia();
  window.speechSynthesis?.cancel();
});


/* =========================================
   COARI — PROFILE PHOTO SYSTEM
========================================= */

(function () {
  const uploadInput = document.getElementById("profileUpload");
  const profileImage = document.getElementById("profileImage");
  const profilePlaceholder = document.getElementById("profilePlaceholder");

  if (!uploadInput || !profileImage || !profilePlaceholder) return;

  function showProfilePhoto(url) {
    if (url) {
      profileImage.src = url;
      profileImage.style.display = "block";
      profilePlaceholder.style.display = "none";
    } else {
      profileImage.removeAttribute("src");
      profileImage.style.display = "none";
      profilePlaceholder.style.display = "flex";
    }
  }

  async function loadProfilePhoto(user) {
    if (!user) {
      showProfilePhoto(null);
      return;
    }

    const path = user.user_metadata?.avatar_path;

    if (!path) {
      showProfilePhoto(null);
      return;
    }

    const { data, error } = await supabaseClient
      .storage
      .from(STORAGE_BUCKET)
      .createSignedUrl(path, 604800);

    if (error) {
      console.error("Profile photo error:", error.message);
      showProfilePhoto(null);
      return;
    }

    showProfilePhoto(data.signedUrl);
  }

  uploadInput.addEventListener("change", async function () {
    const file = uploadInput.files?.[0];
    if (!file) return;

    if (!currentUser) {
      alert("Sila log masuk dahulu.");
      uploadInput.value = "";
      return;
    }

    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp"
    ];

    if (!allowedTypes.includes(file.type)) {
      alert("Sila pilih gambar JPG, PNG atau WEBP.");
      uploadInput.value = "";
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      alert("Saiz gambar maksimum ialah 5MB.");
      uploadInput.value = "";
      return;
    }

    const extension = file.type.split("/")[1];
    const filePath =
      currentUser.id + "/profile/avatar-" +
      Date.now() + "." + extension;

    try {
      const { error: uploadError } = await supabaseClient
        .storage
        .from(STORAGE_BUCKET)
        .upload(filePath, file, {
          contentType: file.type,
          upsert: false
        });

      if (uploadError) throw uploadError;

      const { data: updateData, error: updateError } =
        await supabaseClient.auth.updateUser({
          data: { avatar_path: filePath }
        });

      if (updateError) throw updateError;

      await loadProfilePhoto(updateData.user);

      alert("Gambar profil berjaya disimpan!");
    } catch (error) {
      console.error("Profile upload error:", error);
      alert("Gambar belum berjaya disimpan: " + error.message);
    } finally {
      uploadInput.value = "";
    }
  });

  supabaseClient.auth.onAuthStateChange(function (event, session) {
    if (event === "SIGNED_OUT") {
      showProfilePhoto(null);
    } else if (session?.user) {
      loadProfilePhoto(session.user);
    }
  });

  supabaseClient.auth.getSession().then(function ({ data }) {
    loadProfilePhoto(data.session?.user || null);
  });
})();


/* COARI — ENLARGE PROFILE PHOTO */

(function () {
  const profileImage = document.getElementById("profileImage");
  const overlay = document.getElementById("profilePreviewOverlay");
  const previewImage = document.getElementById("profilePreviewImage");

  if (!profileImage || !overlay || !previewImage) return;

  profileImage.addEventListener("click", function (event) {
    event.stopPropagation();

    if (!profileImage.src) return;

    previewImage.src = profileImage.src;
    overlay.classList.add("active");
  });

  overlay.addEventListener("click", function () {
    overlay.classList.remove("active");
    previewImage.src = "";
  });
})();
