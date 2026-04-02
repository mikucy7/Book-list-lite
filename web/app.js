const state = {
  settings: {},
  shelves: [],
  books: [],
  sessions: [],
};

const uiState = {
  scrollY: 0,
  selectedBookId: "",
  undoTimer: null,
  undoSnapshot: null,
};

const elements = {
  libraryName: document.getElementById("library-name"),
  welcomeNote: document.getElementById("welcome-note"),
  overviewText: document.getElementById("overview-text"),
  overviewShelfCount: document.getElementById("overview-shelf-count"),
  overviewBookCount: document.getElementById("overview-book-count"),
  shelfList: document.getElementById("shelf-list"),
  archivedShelfSection: document.getElementById("archived-shelf-section"),
  archivedShelfList: document.getElementById("archived-shelf-list"),
  bookDetail: document.getElementById("book-detail"),
  notePanelMeta: document.getElementById("note-panel-meta"),
  sessionList: document.getElementById("session-list"),
  searchInput: document.getElementById("search-input"),
  shelfCountText: document.getElementById("shelf-count-text"),
  archivedCountText: document.getElementById("archived-count-text"),
  settingsForm: document.getElementById("settings-form"),
  backgroundFile: document.getElementById("background-file"),
  shelfDialog: document.getElementById("shelf-dialog"),
  shelfForm: document.getElementById("shelf-form"),
  bookDialog: document.getElementById("book-dialog"),
  bookForm: document.getElementById("book-form"),
  sessionDialog: document.getElementById("session-dialog"),
  sessionForm: document.getElementById("session-form"),
  undoToast: document.getElementById("undo-toast"),
  undoMessage: document.getElementById("undo-message"),
  undoButton: document.getElementById("undo-button"),
};

function generateId(prefix) {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatDate(value) {
  if (!value) return "未记录";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function cloneStateSnapshot() {
  return JSON.parse(JSON.stringify(state));
}

function toLocalInputValue(date = new Date()) {
  const offset = date.getTimezoneOffset();
  const local = new Date(date.getTime() - offset * 60000);
  return local.toISOString().slice(0, 16);
}

function isTruthy(value) {
  return value === true || value === "true" || value === "1";
}

function sortedShelves() {
  return [...state.shelves].sort((a, b) => {
    const byArchive = Number(a.is_archived) - Number(b.is_archived);
    if (byArchive !== 0) return byArchive;
    const byOrder = (a.sort_order || 0) - (b.sort_order || 0);
    if (byOrder !== 0) return byOrder;
    return a.title.localeCompare(b.title, "zh-CN");
  });
}

function booksForShelf(shelfId) {
  return state.books.filter((book) => book.shelf_id === shelfId);
}

function filteredBooks() {
  const search = elements.searchInput.value.trim().toLowerCase();
  const statusRank = {
    在读: 0,
    想读: 1,
    搁置: 2,
    已读: 3,
  };

  return [...state.books]
    .filter((book) => {
      const haystack = [book.title, book.notes].join(" ").toLowerCase();
      return !search || haystack.includes(search);
    })
    .sort((a, b) => {
      const byStatus = (statusRank[a.status] ?? 99) - (statusRank[b.status] ?? 99);
      if (byStatus !== 0) return byStatus;

      const aTime = new Date(a.last_read_at || a.created_at || 0).getTime();
      const bTime = new Date(b.last_read_at || b.created_at || 0).getTime();
      if (aTime !== bTime) return bTime - aTime;

      return a.title.localeCompare(b.title, "zh-CN");
    });
}

function shelfStats(shelfId) {
  const books = booksForShelf(shelfId);
  const finished = books.filter((book) => book.status === "已读").length;
  const reading = books.filter((book) => book.status === "在读").length;
  const completion = books.length ? Math.round((finished / books.length) * 100) : 0;
  return {
    total: books.length,
    finished,
    reading,
    completion,
    allFinished: books.length > 0 && finished === books.length,
  };
}

async function fetchState() {
  const response = await fetch("/api/state");
  const data = await response.json();
  Object.assign(state, data);
  if (uiState.selectedBookId && !state.books.some((book) => book.id === uiState.selectedBookId)) {
    uiState.selectedBookId = "";
  }
  renderAll();
}

async function saveState(options = {}) {
  uiState.scrollY = window.scrollY;
  const response = await fetch("/api/state", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(state),
  });
  const data = await response.json();
  Object.assign(state, data);
  renderAll();
  requestAnimationFrame(() => {
    window.scrollTo({ top: uiState.scrollY, behavior: "instant" });
  });
}

function renderAll() {
  renderTheme();
  renderHeader();
  renderOverview();
  renderShelves();
  renderBookDetail();
  renderSessions();
  hydrateForms();
}

function renderTheme() {
  document.body.dataset.theme = state.settings.theme || "amber";
  document.documentElement.style.setProperty("--overlay", state.settings.background_overlay ?? 0.5);
  if (state.settings.background_image) {
    document.documentElement.style.setProperty("--background-image", `url("${state.settings.background_image}")`);
  } else {
    document.documentElement.style.setProperty(
      "--background-image",
      "radial-gradient(circle at top, rgba(255, 235, 207, 0.8), rgba(244, 234, 220, 0.32) 46%, rgba(239, 226, 209, 0.9) 100%)"
    );
  }
}

function renderHeader() {
  elements.libraryName.textContent = state.settings.library_name || "我的阅读书房";
  elements.welcomeNote.textContent = state.settings.welcome_note || "";
}

function computeOverview() {
  const activeShelves = state.shelves.filter((shelf) => !shelf.is_archived).length;
  const archivedShelves = state.shelves.filter((shelf) => shelf.is_archived).length;
  const books = state.books.length;
  return {
    activeShelves,
    archivedShelves,
    books,
  };
}

function renderOverview() {
  const overview = computeOverview();
  elements.overviewShelfCount.textContent = `${overview.activeShelves}`;
  elements.overviewBookCount.textContent = `${overview.books}`;
  elements.overviewText.textContent = `活动书单 ${overview.activeShelves} 个，书目 ${overview.books} 本`;
  if (overview.archivedShelves > 0) {
    elements.overviewText.textContent += `，已归档 ${overview.archivedShelves} 个`;
  }
}

function renderShelves() {
  const visibleBooks = filteredBooks();
  const activeShelves = sortedShelves().filter((shelf) => !shelf.is_archived);
  const archivedShelves = sortedShelves().filter((shelf) => shelf.is_archived);
  const filterActive = Boolean(elements.searchInput.value.trim());

  elements.shelfCountText.textContent = `活动书单 ${activeShelves.length} 个`;
  elements.archivedCountText.textContent = `已归档 ${archivedShelves.length} 个`;

  const activeMarkup = activeShelves
    .map((shelf) => renderShelfCard(shelf, visibleBooks, filterActive))
    .filter(Boolean)
    .join("");

  elements.shelfList.innerHTML = activeMarkup || `<div class="empty-state">当前没有活动书单，点“新建书单”开始整理。</div>`;

  if (archivedShelves.length) {
    elements.archivedShelfList.innerHTML = archivedShelves
      .map((shelf) => renderShelfCard(shelf, visibleBooks, filterActive))
      .filter(Boolean)
      .join("");
  } else {
    elements.archivedShelfList.innerHTML = `<div class="empty-state small">还没有归档书单。</div>`;
  }
}

function renderShelfCard(shelf, visibleBooks, filterActive) {
  const allBooks = booksForShelf(shelf.id);
  const shelfVisibleBooks = visibleBooks.filter((book) => book.shelf_id === shelf.id);
  const stats = shelfStats(shelf.id);

  if (filterActive && shelfVisibleBooks.length === 0) {
    return "";
  }

  const bodyContent = shelfVisibleBooks.length
    ? shelfVisibleBooks.map((book) => renderBookCard(book)).join("")
    : `<div class="empty-state small">这个书单里还没有书，可以直接在这里新增。</div>`;

  const archiveButton = !shelf.is_archived
    ? `<button class="shelf-light yellow" data-action="archive-shelf" data-id="${shelf.id}" ${
        stats.allFinished ? "" : 'disabled title="书单内所有书都读完后才能归档"'
      } aria-label="归档书单" title="归档书单">a</button>`
    : `<button class="shelf-light green" data-action="restore-shelf" data-id="${shelf.id}" aria-label="恢复书单" title="恢复书单">r</button>`;

  return `
    <article class="shelf-card ${shelf.collapsed ? "is-collapsed" : ""}" data-shelf-id="${shelf.id}">
      <div class="shelf-head">
        <div>
          <div class="shelf-title-row">
            <h3>${escapeHtml(shelf.title)}</h3>
            <span class="chip">${allBooks.length} 本</span>
            <span class="chip">${stats.finished} 本已完成</span>
            <span class="chip">${stats.completion}% 完成</span>
            ${shelf.is_archived ? `<span class="chip">已归档</span>` : ""}
          </div>
          ${shelf.description ? `<p class="muted shelf-description">${escapeHtml(shelf.description)}</p>` : ""}
          <div class="book-meta">
            <span>建立：${formatDate(shelf.created_at)}</span>
            <span>在读：${stats.reading}</span>
            ${shelf.archived_at ? `<span>归档：${formatDate(shelf.archived_at)}</span>` : ""}
          </div>
        </div>
        <div class="shelf-actions">
          <button class="shelf-icon-button toggle-button" data-action="toggle-shelf" data-id="${shelf.id}" aria-label="${shelf.collapsed ? "展开书单" : "收起书单"}" title="${shelf.collapsed ? "展开书单" : "收起书单"}">${shelf.collapsed ? "▸" : "▾"}</button>
          <button class="shelf-icon-button" data-action="new-book-in-shelf" data-id="${shelf.id}" aria-label="新建书目" title="新建书目">+</button>
          <button class="shelf-light green" data-action="edit-shelf" data-id="${shelf.id}" aria-label="编辑书单" title="编辑书单">e</button>
          ${archiveButton}
          <button class="shelf-light red" data-action="delete-shelf" data-id="${shelf.id}" aria-label="删除书单" title="删除书单">x</button>
        </div>
      </div>
      ${shelf.collapsed ? "" : `<div class="shelf-body">${bodyContent}</div>`}
    </article>
  `;
}

function renderBookCard(book) {
  const isSelected = uiState.selectedBookId === book.id;
  return `
    <article class="book-item status-${escapeHtml(book.status)} ${isSelected ? "is-selected" : ""}" data-book-id="${book.id}" tabindex="0" role="button" aria-pressed="${isSelected}">
      <div class="book-head">
        <div class="book-main">
          <div class="book-title-row">
            <h4>${escapeHtml(book.title)}</h4>
            <span class="chip">${escapeHtml(book.status)}</span>
          </div>
          <div class="book-meta compact">
            <span>加入书单：${formatDate(book.created_at)}</span>
            <span>上次阅读：${formatDate(book.last_read_at)}</span>
          </div>
        </div>
        <div class="traffic-actions" aria-label="书目操作">
          <button class="traffic-light green" aria-label="编辑书目" title="编辑书目" data-action="edit-book" data-id="${book.id}"></button>
          <button class="traffic-light yellow" aria-label="记录阅读" title="记录阅读" data-action="log-session" data-id="${book.id}"></button>
          <button class="traffic-light red" aria-label="删除书目" title="删除书目" data-action="delete-book" data-id="${book.id}"></button>
        </div>
      </div>
      ${book.notes ? `<p class="muted note-block">${escapeHtml(book.notes).replace(/\n/g, "<br />")}</p>` : ""}
    </article>
  `;
}

function renderBookDetail() {
  const selectedBook = state.books.find((book) => book.id === uiState.selectedBookId);

  if (!selectedBook) {
    elements.notePanelMeta.textContent = "点一本书查看对应时间和阅读笔记";
    elements.bookDetail.innerHTML = `
      <div class="empty-state small">
        选择一本书后，这里会显示它的阅读状态、关键时间和书目备注。
      </div>
    `;
    return;
  }

  const shelf = state.shelves.find((item) => item.id === selectedBook.shelf_id);
  elements.notePanelMeta.textContent = `${selectedBook.title} 的阅读记录`;
  elements.bookDetail.innerHTML = `
    <article class="book-detail-card">
      <div class="book-title-row">
        <h3>${escapeHtml(selectedBook.title)}</h3>
        <span class="chip">${escapeHtml(selectedBook.status)}</span>
      </div>
      <div class="book-meta">
        <span>所属书单：${escapeHtml(shelf?.title || "未分类")}</span>
        <span>加入书单：${formatDate(selectedBook.created_at)}</span>
        <span>开始阅读：${formatDate(selectedBook.reading_started_at)}</span>
        <span>上次阅读：${formatDate(selectedBook.last_read_at)}</span>
        <span>完成时间：${formatDate(selectedBook.finished_at)}</span>
      </div>
      ${
        selectedBook.notes
          ? `<p class="muted note-block">${escapeHtml(selectedBook.notes).replace(/\n/g, "<br />")}</p>`
          : `<p class="muted note-block">这本书还没有单独备注。</p>`
      }
    </article>
  `;
}

function renderSessions() {
  const selectedBookId = uiState.selectedBookId;
  const sessions = [...state.sessions]
    .filter((session) => session.note && session.note.trim())
    .filter((session) => !selectedBookId || session.book_id === selectedBookId)
    .sort((a, b) => new Date(b.date) - new Date(a.date))
    .slice(0, 50);

  if (!selectedBookId && !state.sessions.length) {
    elements.sessionList.innerHTML = `<div class="empty-state">还没有阅读笔记。点黄色按钮记录后，会按时间排序显示在这里。</div>`;
    return;
  }

  if (!sessions.length) {
    elements.sessionList.innerHTML = `<div class="empty-state">${
      selectedBookId ? "这本书还没有阅读笔记。" : "已有阅读记录，但还没有填写笔记内容。"
    }</div>`;
    return;
  }

  elements.sessionList.innerHTML = sessions
    .map((session) => {
      const book = state.books.find((item) => item.id === session.book_id);
      return `
        <details class="session-item note-entry">
          <summary class="session-head">
            <div>
              <h3>${escapeHtml(book?.title || "已删除书目")}</h3>
              <p class="muted">${formatDate(session.date)}</p>
            </div>
            <strong>查看</strong>
          </summary>
          <p class="muted note-block">${escapeHtml(session.note)}</p>
          <div class="book-actions">
            <button class="text-button danger" data-action="delete-session" data-id="${session.id}">删除记录</button>
          </div>
        </details>
      `;
    })
    .join("");
}

function hydrateForms() {
  elements.settingsForm.elements.library_name.value = state.settings.library_name || "";
  elements.settingsForm.elements.welcome_note.value = state.settings.welcome_note || "";
  elements.settingsForm.elements.theme.value = state.settings.theme || "amber";
  elements.settingsForm.elements.background_overlay.value = state.settings.background_overlay ?? 0.5;

  const activeShelves = sortedShelves().filter((shelf) => !shelf.is_archived);
  const shelfOptions = activeShelves
    .map((shelf) => `<option value="${shelf.id}">${escapeHtml(shelf.title)}</option>`)
    .join("");
  elements.bookForm.elements.shelf_id.innerHTML = shelfOptions;

  elements.sessionForm.elements.book_id.innerHTML = state.books
    .map((book) => `<option value="${book.id}">${escapeHtml(book.title)}</option>`)
    .join("");
}

function openShelfDialog(shelf) {
  elements.shelfForm.reset();
  document.getElementById("shelf-dialog-title").textContent = shelf ? "编辑书单" : "新建书单";
  if (shelf) {
    Object.entries(shelf).forEach(([key, value]) => {
      if (elements.shelfForm.elements[key]) {
        elements.shelfForm.elements[key].value = String(value ?? "");
      }
    });
    elements.shelfForm.elements.collapsed.value = shelf.collapsed ? "true" : "false";
  } else {
    elements.shelfForm.elements.collapsed.value = "false";
  }
  elements.shelfDialog.showModal();
}

function openBookDialog(book, preferredShelfId = "") {
  elements.bookForm.reset();
  document.getElementById("book-dialog-title").textContent = book ? "编辑书目" : "新建书目";
  hydrateForms();
  if (book) {
    Object.entries(book).forEach(([key, value]) => {
      if (elements.bookForm.elements[key]) {
        elements.bookForm.elements[key].value = value ?? "";
      }
    });
  } else if (preferredShelfId) {
    elements.bookForm.elements.shelf_id.value = preferredShelfId;
  } else {
    const firstShelf = sortedShelves().find((shelf) => !shelf.is_archived);
    if (firstShelf) {
      elements.bookForm.elements.shelf_id.value = firstShelf.id;
    }
  }
  elements.bookDialog.showModal();
}

function openSessionDialog(bookId = "") {
  elements.sessionForm.reset();
  hydrateForms();
  elements.sessionForm.elements.date.value = toLocalInputValue();
  if (bookId) {
    elements.sessionForm.elements.book_id.value = bookId;
  }
  elements.sessionDialog.showModal();
}

function setUndoSnapshot(snapshot, message, restoreSelector = "") {
  if (uiState.undoTimer) {
    window.clearTimeout(uiState.undoTimer);
  }
  uiState.undoSnapshot = { snapshot, restoreSelector };
  elements.undoMessage.textContent = message;
  elements.undoToast.hidden = false;
  uiState.undoTimer = window.setTimeout(() => {
    uiState.undoSnapshot = null;
    elements.undoToast.hidden = true;
    uiState.undoTimer = null;
  }, 8000);
}

function clearUndoSnapshot() {
  if (uiState.undoTimer) {
    window.clearTimeout(uiState.undoTimer);
  }
  uiState.undoSnapshot = null;
  uiState.undoTimer = null;
  elements.undoToast.hidden = true;
}

document.getElementById("refresh-button").addEventListener("click", fetchState);
document.getElementById("export-button").addEventListener("click", async () => {
  try {
    const response = await fetch("/api/export-markdown", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(state),
    });
    const payload = await response.json();
    if (!response.ok) {
      throw new Error(payload?.message || "导出失败");
    }
    window.alert(`Markdown 已导出到：\n${payload.export_dir}\n\n总览文件：\n${payload.overview_file}`);
  } catch (error) {
    console.error(error);
    window.alert("导出 Markdown 失败，请稍后再试。");
  }
});
document.getElementById("new-shelf-button").addEventListener("click", () => openShelfDialog());
elements.undoButton.addEventListener("click", async () => {
  if (!uiState.undoSnapshot) return;
  const { snapshot, restoreSelector } = uiState.undoSnapshot;
  clearUndoSnapshot();
  Object.assign(state, snapshot);
  await saveState({ restoreSelector });
});

elements.searchInput.addEventListener("input", renderShelves);

elements.shelfForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const formData = new FormData(elements.shelfForm);
  const payload = Object.fromEntries(formData.entries());
  const current = state.shelves.find((item) => item.id === payload.id);
  const shelf = {
    ...(current || {}),
    id: payload.id || generateId("shelf"),
    title: payload.title.trim(),
    description: payload.description.trim(),
    collapsed: isTruthy(payload.collapsed),
    is_archived: current?.is_archived || false,
    archived_at: current?.archived_at || "",
    created_at: current?.created_at || new Date().toISOString(),
    sort_order: current?.sort_order || state.shelves.length + 1,
  };
  if (current) {
    state.shelves = state.shelves.map((item) => (item.id === shelf.id ? shelf : item));
  } else {
    state.shelves.push(shelf);
  }
  elements.shelfDialog.close();
  await saveState({ restoreSelector: `[data-shelf-id="${shelf.id}"]` });
});

elements.bookForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const formData = new FormData(elements.bookForm);
  const payload = Object.fromEntries(formData.entries());
  const current = state.books.find((item) => item.id === payload.id);
  const book = {
    ...(current || {}),
    id: payload.id || generateId("book"),
    shelf_id: payload.shelf_id,
    title: payload.title.trim(),
    status: payload.status,
    target_finish: payload.target_finish,
    notes: payload.notes.trim(),
    created_at: current?.created_at || new Date().toISOString(),
    sort_order: current?.sort_order || state.books.length + 1,
  };
  if (current) {
    state.books = state.books.map((item) => (item.id === book.id ? book : item));
  } else {
    state.books.push(book);
  }
  elements.bookDialog.close();
  await saveState({ restoreSelector: `[data-book-id="${book.id}"]` });
});

elements.sessionForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const formData = new FormData(elements.sessionForm);
  const payload = Object.fromEntries(formData.entries());
  state.sessions.push({
    id: generateId("session"),
    book_id: payload.book_id,
    date: payload.date ? new Date(payload.date).toISOString() : new Date().toISOString(),
    note: payload.note.trim(),
    created_at: new Date().toISOString(),
  });
  elements.sessionDialog.close();
  await saveState({ restoreSelector: `[data-book-id="${payload.book_id}"]` });
});

elements.settingsForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const formData = new FormData(elements.settingsForm);
  state.settings = {
    ...state.settings,
    library_name: formData.get("library_name")?.toString().trim() || "我的阅读书房",
    welcome_note: formData.get("welcome_note")?.toString().trim() || "",
    theme: formData.get("theme")?.toString() || "amber",
    background_overlay: Number(formData.get("background_overlay") || 0.5),
  };
  await saveState();
});

elements.backgroundFile.addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  state.settings.background_image = dataUrl;
  await saveState();
});

document.addEventListener("click", async (event) => {
  const closeButton = event.target.closest(".dialog-close");
  if (closeButton) {
    closeButton.closest("dialog")?.close();
    return;
  }

  const clickedBook = event.target.closest(".book-item");
  if (clickedBook && !event.target.closest("[data-action]")) {
    uiState.selectedBookId = uiState.selectedBookId === clickedBook.dataset.bookId ? "" : clickedBook.dataset.bookId;
    renderAll();
    return;
  }

  const button = event.target.closest("[data-action]");
  if (!button) return;
  const { action, id } = button.dataset;

  if (action === "toggle-shelf") {
    state.shelves = state.shelves.map((item) => (item.id === id ? { ...item, collapsed: !item.collapsed } : item));
    renderShelves();
    saveState({ restoreSelector: `[data-shelf-id="${id}"]` }).catch((error) => {
      console.error(error);
      fetchState().catch(console.error);
    });
    return;
  }

  if (action === "edit-shelf") {
    openShelfDialog(state.shelves.find((item) => item.id === id));
    return;
  }

  if (action === "new-book-in-shelf") {
    openBookDialog(null, id);
    return;
  }

  if (action === "archive-shelf") {
    const stats = shelfStats(id);
    if (!stats.allFinished) {
      window.alert("这个书单还没有全部读完，暂时不能归档。");
      return;
    }
    state.shelves = state.shelves.map((item) =>
      item.id === id ? { ...item, is_archived: true, collapsed: true, archived_at: new Date().toISOString() } : item
    );
    await saveState({ restoreSelector: `[data-shelf-id="${id}"]` });
    return;
  }

  if (action === "restore-shelf") {
    state.shelves = state.shelves.map((item) =>
      item.id === id ? { ...item, is_archived: false, collapsed: false, archived_at: "" } : item
    );
    await saveState({ restoreSelector: `[data-shelf-id="${id}"]` });
    return;
  }

  if (action === "delete-shelf") {
    const shelf = state.shelves.find((item) => item.id === id);
    const shelfBookIds = booksForShelf(id).map((book) => book.id);
    const confirmText = shelfBookIds.length
      ? `删除书单“${shelf?.title || ""}”会同时删除其中 ${shelfBookIds.length} 本书和对应阅读记录，确定继续吗？`
      : `确定删除书单“${shelf?.title || ""}”吗？`;
    if (!window.confirm(confirmText)) return;
    const snapshot = cloneStateSnapshot();
    state.shelves = state.shelves.filter((item) => item.id !== id);
    state.books = state.books.filter((item) => item.shelf_id !== id);
    state.sessions = state.sessions.filter((item) => !shelfBookIds.includes(item.book_id));
    await saveState();
    setUndoSnapshot(snapshot, `已删除书单“${shelf?.title || ""}”`, "");
    return;
  }

  if (action === "edit-book") {
    openBookDialog(state.books.find((item) => item.id === id));
    return;
  }

  if (action === "log-session") {
    openSessionDialog(id);
    return;
  }

  if (action === "delete-book") {
    const book = state.books.find((item) => item.id === id);
    if (!window.confirm(`确定删除《${book?.title || "这本书"}》吗？`)) return;
    const snapshot = cloneStateSnapshot();
    state.books = state.books.filter((item) => item.id !== id);
    state.sessions = state.sessions.filter((item) => item.book_id !== id);
    if (uiState.selectedBookId === id) {
      uiState.selectedBookId = "";
    }
    await saveState();
    setUndoSnapshot(snapshot, `已删除《${book?.title || "这本书"}》`, `[data-shelf-id="${book?.shelf_id || ""}"]`);
    return;
  }

  if (action === "delete-session") {
    if (!window.confirm("确定删除这条阅读笔记吗？")) return;
    const snapshot = cloneStateSnapshot();
    state.sessions = state.sessions.filter((item) => item.id !== id);
    await saveState();
    setUndoSnapshot(snapshot, "已删除这条阅读笔记", uiState.selectedBookId ? `[data-book-id="${uiState.selectedBookId}"]` : "");
  }
});

[elements.shelfDialog, elements.bookDialog, elements.sessionDialog].forEach((dialog) => {
  dialog.addEventListener("click", (event) => {
    const rect = dialog.getBoundingClientRect();
    const inside =
      event.clientX >= rect.left &&
      event.clientX <= rect.right &&
      event.clientY >= rect.top &&
      event.clientY <= rect.bottom;
    if (!inside) {
      dialog.close();
    }
  });
});

fetchState().catch((error) => {
  console.error(error);
  elements.shelfList.innerHTML = `<div class="empty-state">程序启动失败，请确认本地服务正在运行。</div>`;
});
